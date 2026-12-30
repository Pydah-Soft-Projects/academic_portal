import { Router } from "express";
import type { AuthedRequest } from "../middleware/auth.middleware.js";
import {
  ensureEntityScope,
  getAuthz,
  requirePermission,
  scopedFilters,
  statusFromAuthzError,
} from "../authz/require-permission.js";
import { queryAcademic } from "../db/pools.js";
import {
  applySlotToCombinedBranches,
  checkFacultySlotClash,
  cloneCombinedTimetable,
  combineTimetableSections,
  copyTimetablePlan,
  getCombinedBranchesOverview,
  getCombinedSubjects,
  compareSandboxPlanWithMaster,
  getSandboxOverview,
  getSandboxReports,
  listSandboxPublications,
  previewSandboxPublishToMaster,
  publishSandboxToMaster,
  getTimetablePlanScope,
  getTimetablePlanner,
  getTimetableOverview,
  getTimetablePlanPreview,
  getTimetableVersions,
  getTimingTemplateForFilters,
  getTimetableRoster,
  listFacultyOptions,
  listSubjectsForPlanner,
  listTimetableReportRows,
  listTimetableScopeVersions,
  updatePlanAttendanceMandatory,
  listTimetableSections,
  publishTimetablePlan,
  reviewTimetablePlan,
  revokeTimetablePlan,
  saveCombinedTimetable,
  saveSandboxTimetables,
  saveTimetableDraft,
} from "../services/timetables.service.js";
import {
  getTimingTemplateDetail,
  upsertTimingTemplate,
} from "../services/timing.service.js";
import { writeAuditLog } from "../services/audit.service.js";

export const timetablesRouter = Router();

function num(value: unknown) {
  if (typeof value !== "string" && typeof value !== "number") return undefined;
  if (value === "" || value === "all") return undefined;
  const n = Number(value);
  return Number.isFinite(n) ? n : undefined;
}

function str(value: unknown) {
  if (typeof value !== "string" || value === "" || value === "all") return undefined;
  return value;
}

function filtersFromQuery(req: AuthedRequest) {
  let queryBranchIds: number[] | undefined;
  if (typeof req.query.branchIds === "string") {
    queryBranchIds = req.query.branchIds
      .split(",")
      .map(Number)
      .filter((n) => Number.isFinite(n) && n > 0);
  } else if (Array.isArray(req.query.branchIds)) {
    queryBranchIds = (req.query.branchIds as string[])
      .map(Number)
      .filter((n) => Number.isFinite(n) && n > 0);
  }

  let branchSections: Record<number, string[]> | undefined;
  if (typeof req.query.branchSections === "string") {
    try {
      branchSections = JSON.parse(req.query.branchSections);
    } catch {
      // ignore JSON parse error
    }
  } else if (typeof req.query.branchSections === "object" && req.query.branchSections !== null) {
    branchSections = req.query.branchSections as Record<number, string[]>;
  }

  const scoped = scopedFilters(req, {
    collegeId: num(req.query.collegeId),
    branchId: num(req.query.branchId),
  });
  return {
    collegeId: scoped.collegeId,
    collegeIds: scoped.collegeIds,
    courseId: num(req.query.courseId),
    branchId: scoped.branchId,
    branchIds: scoped.branchIds ?? queryBranchIds,
    section: str(req.query.section),
    branchSections,
    batch: str(req.query.batch),
    year: num(req.query.year),
    semester: num(req.query.semester),
    academicYear: str(req.query.academicYear),
    effectiveDate: str(req.query.effectiveDate),
    preferPublished:
      req.query.preferPublished === "true"
        ? true
        : req.query.preferPublished === "false"
          ? false
          : undefined,
  };
}

function sendAuthzError(res: import("express").Response, error: unknown, next: import("express").NextFunction) {
  const status = statusFromAuthzError(error);
  if (status === 401 || status === 403) {
    res.status(status).json({ message: (error as Error).message || "Forbidden" });
    return;
  }
  next(error);
}

async function assertPlanInScope(req: AuthedRequest, planId: number) {
  const scope = await getTimetablePlanScope(planId);
  if (!scope) {
    throw Object.assign(new Error("Plan not found"), { status: 404 });
  }
  ensureEntityScope(req, scope);
}

timetablesRouter.get("/sections", requirePermission("timetable.view"), async (req: AuthedRequest, res, next) => {
  try {
    res.json({ data: await listTimetableSections(filtersFromQuery(req)) });
  } catch (error) {
    sendAuthzError(res, error, next);
  }
});

timetablesRouter.get("/roster", requirePermission("timetable.view"), async (req: AuthedRequest, res, next) => {
  try {
    res.json({ data: await getTimetableRoster(filtersFromQuery(req)) });
  } catch (error) {
    sendAuthzError(res, error, next);
  }
});

timetablesRouter.get("/overview", requirePermission("timetable.view"), async (req: AuthedRequest, res, next) => {
  try {
    const filters = filtersFromQuery(req);
    res.json({ data: await getTimetableOverview(filters) });
  } catch (error) {
    sendAuthzError(res, error, next);
  }
});

timetablesRouter.get("/timing", requirePermission("timetable.view"), async (req: AuthedRequest, res, next) => {
  try {
    const timing = await getTimingTemplateForFilters(filtersFromQuery(req));
    res.json({ timing });
  } catch (error) {
    sendAuthzError(res, error, next);
  }
});

timetablesRouter.get("/timing/:templateId", requirePermission("timetable.view"), async (req, res, next) => {
  try {
    const detail = await getTimingTemplateDetail(Number(req.params.templateId));
    if (!detail) {
      res.status(404).json({ message: "Timing template not found" });
      return;
    }
    res.json(detail);
  } catch (error) {
    next(error);
  }
});

timetablesRouter.post("/timing", requirePermission("timetable.edit"), async (req: AuthedRequest, res, next) => {
  try {
    scopedFilters(req, {
      collegeId: num(req.body?.collegeId),
      branchId: num(req.body?.branchId),
    });
    const created = await upsertTimingTemplate(req.body);
    res.status(201).json(created);
  } catch (error) {
    sendAuthzError(res, error, next);
  }
});

timetablesRouter.get("/combined/overview", requirePermission("combined_timetable.view", "timetable.view"), async (req: AuthedRequest, res, next) => {
  try {
    const collegeId = num(req.query.collegeId);
    const courseId = num(req.query.courseId);
    const academicYear = str(req.query.academicYear);
    const batch = str(req.query.batch);
    const year = num(req.query.year);
    const semester = num(req.query.semester);
    const section = str(req.query.section);
    let sections: string[] | undefined;
    if (typeof req.query.sections === "string") {
      sections = req.query.sections.split(",").map((s) => s.trim()).filter(Boolean);
    } else if (Array.isArray(req.query.sections)) {
      sections = (req.query.sections as string[]).map((s) => s.trim()).filter(Boolean);
    }
    let branchSections: Record<number, string[]> | undefined;
    if (typeof req.query.branchSections === "string") {
      try {
        branchSections = JSON.parse(req.query.branchSections);
      } catch {
        // ignore JSON parse error
      }
    } else if (typeof req.query.branchSections === "object" && req.query.branchSections !== null) {
      branchSections = req.query.branchSections as Record<number, string[]>;
    }

    let extraCourses: Array<{ courseId: number; year?: number | null; semester?: number | null }> | undefined;
    if (typeof req.query.extraCourses === "string") {
      try {
        const parsed = JSON.parse(req.query.extraCourses);
        if (Array.isArray(parsed)) extraCourses = parsed;
      } catch {
        // ignore JSON parse error
      }
    }

    if (!collegeId || !courseId || !academicYear || semester == null) {
      res.status(400).json({ message: "collegeId, courseId, academicYear, and semester are required." });
      return;
    }

    scopedFilters(req, { collegeId });

    const result = await getCombinedBranchesOverview({
      collegeId,
      courseId,
      academicYear,
      batch: batch ?? null,
      year: year ?? null,
      semester,
      section: section ?? null,
      sections: sections ?? null,
      branchSections: branchSections ?? null,
      extraCourses: extraCourses ?? null,
    });
    res.json(result);
  } catch (error) {
    sendAuthzError(res, error, next);
  }
});

timetablesRouter.get("/combined/subjects", requirePermission("combined_timetable.view", "timetable.view"), async (req: AuthedRequest, res, next) => {
  try {
    const collegeId = num(req.query.collegeId);
    const courseId = num(req.query.courseId);
    const academicYear = str(req.query.academicYear);
    const batch = str(req.query.batch);
    const year = num(req.query.year);
    const semester = num(req.query.semester);

    let branchIds: number[] = [];
    if (typeof req.query.branchIds === "string") {
      branchIds = req.query.branchIds.split(",").map(Number).filter((n) => Number.isFinite(n) && n > 0);
    } else if (Array.isArray(req.query.branchIds)) {
      branchIds = (req.query.branchIds as string[]).map(Number).filter((n) => Number.isFinite(n) && n > 0);
    }

    let targets: Array<{ courseId: number; branchId: number; year?: number | null; semester?: number | null }> | undefined;
    if (typeof req.query.targets === "string") {
      try {
        const parsed = JSON.parse(req.query.targets);
        if (Array.isArray(parsed)) targets = parsed;
      } catch {
        // ignore JSON parse error
      }
    }

    if (!collegeId || !courseId || semester == null || (branchIds.length === 0 && (!targets || targets.length === 0))) {
      res.status(400).json({ message: "collegeId, courseId, semester, and branchIds (or targets) are required." });
      return;
    }

    scopedFilters(req, { collegeId });

    const subjects = await getCombinedSubjects({
      collegeId,
      courseId,
      academicYear: academicYear ?? null,
      batch: batch ?? null,
      year: year ?? null,
      semester,
      branchIds,
      targets: targets ?? null,
    });
    res.json({ data: subjects });
  } catch (error) {
    sendAuthzError(res, error, next);
  }
});

timetablesRouter.post("/combined/save", requirePermission("combined_timetable.edit", "combined_timetable.publish", "timetable.edit", "timetable.publish"), async (req: AuthedRequest, res, next) => {
  try {
    const body = req.body as {
      collegeId: number;
      courseId: number;
      branchIds: number[];
      targets?: Array<{
        courseId: number;
        branchId: number;
        year?: number | null;
        semester?: number | null;
        batch?: string | null;
        sections?: string[] | null;
      }> | null;
      academicYear: string;
      batch?: string | null;
      year?: number | null;
      semester: number;
      section?: string | null;
      sections?: string[] | null;
      sectionMode?: "all" | "custom" | null;
      branchSections?: Record<number, string[]> | null;
      notes?: string | null;
      assignments: unknown[];
      publish?: boolean;
    };

    scopedFilters(req, {
      collegeId: Number(body.collegeId),
    });

    const result = await saveCombinedTimetable({
      collegeId: Number(body.collegeId),
      courseId: Number(body.courseId),
      branchIds: (body.branchIds ?? []).map(Number),
      targets: Array.isArray(body.targets) ? body.targets : null,
      academicYear: String(body.academicYear),
      batch: body.batch ? String(body.batch) : null,
      year: body.year != null ? Number(body.year) : null,
      semester: Number(body.semester),
      section: body.section ? String(body.section) : null,
      sections: Array.isArray(body.sections) ? body.sections : (body.section && body.section !== "all" ? [body.section] : null),
      sectionMode: body.sectionMode ?? null,
      branchSections: body.branchSections ?? null,
      notes: body.notes ? String(body.notes) : null,
      assignments: (body.assignments ?? []) as never[],
      publish: Boolean(body.publish),
      actorUserId: req.authUser?.id,
      ipAddress: req.ip,
    });

    await writeAuditLog({
      actorUserId: req.authUser!.id,
      action: body.publish ? "timetable.combined_published" : "timetable.combined_draft_saved",
      entityType: "ap_timetable_plans",
      entityId: result.results[0]?.planId ?? 0,
      newValue: {
        collegeId: body.collegeId,
        courseId: body.courseId,
        branchIds: body.branchIds,
        academicYear: body.academicYear,
        semester: body.semester,
        results: result.results,
      },
      ipAddress: req.ip,
    });

    res.json(result);
  } catch (error) {
    sendAuthzError(res, error, next);
  }
});

timetablesRouter.post("/combined/clone", requirePermission("timetable.edit"), async (req: AuthedRequest, res, next) => {
  try {
    const body = req.body as {
      collegeId: number;
      courseId: number;
      sourceBranchId: number;
      sourceSection?: string | null;
      targetBranchIds: number[];
      academicYear: string;
      batch: string;
      year?: number | null;
      semester: number;
      publish?: boolean;
    };

    scopedFilters(req, {
      collegeId: Number(body.collegeId),
    });

    const result = await cloneCombinedTimetable({
      collegeId: Number(body.collegeId),
      courseId: Number(body.courseId),
      sourceBranchId: Number(body.sourceBranchId),
      sourceSection: body.sourceSection ? String(body.sourceSection) : null,
      targetBranchIds: (body.targetBranchIds ?? []).map(Number),
      academicYear: String(body.academicYear),
      batch: String(body.batch),
      year: body.year != null ? Number(body.year) : null,
      semester: Number(body.semester),
      publish: Boolean(body.publish),
      actorUserId: req.authUser?.id,
      ipAddress: req.ip,
    });

    await writeAuditLog({
      actorUserId: req.authUser!.id,
      action: "timetable.combined_cloned",
      entityType: "ap_timetable_plans",
      entityId: result.results[0]?.planId ?? 0,
      newValue: {
        collegeId: body.collegeId,
        sourceBranchId: body.sourceBranchId,
        targetBranchIds: body.targetBranchIds,
        results: result.results,
      },
      ipAddress: req.ip,
    });

    res.json(result);
  } catch (error) {
    sendAuthzError(res, error, next);
  }
});

timetablesRouter.get("/planner", requirePermission("timetable.view"), async (req: AuthedRequest, res, next) => {
  try {
    res.json(await getTimetablePlanner(filtersFromQuery(req)));
  } catch (error) {
    sendAuthzError(res, error, next);
  }
});

timetablesRouter.get("/report", requirePermission("timetable.view"), async (req: AuthedRequest, res, next) => {
  try {
    res.json({ data: await listTimetableReportRows(filtersFromQuery(req)) });
  } catch (error) {
    sendAuthzError(res, error, next);
  }
});

timetablesRouter.get("/subjects", requirePermission("timetable.view"), async (req: AuthedRequest, res, next) => {
  try {
    res.json({ data: await listSubjectsForPlanner(filtersFromQuery(req)) });
  } catch (error) {
    sendAuthzError(res, error, next);
  }
});

timetablesRouter.get("/faculty", requirePermission("timetable.view", "faculty.view"), async (_req, res, next) => {
  try {
    res.json({ data: await listFacultyOptions() });
  } catch (error) {
    next(error);
  }
});

timetablesRouter.get("/faculty-clash-check", requirePermission("timetable.view", "timetable.edit"), async (req: AuthedRequest, res, next) => {
  try {
    const hrmsEmployeeId = str(req.query.hrmsEmployeeId) || "";
    const dayOfWeek = str(req.query.dayOfWeek) || "";
    const timingSlotId = num(req.query.timingSlotId) || 0;
    const collegeId = num(req.query.collegeId) || 0;
    const academicYear = str(req.query.academicYear) || "";
    const result = await checkFacultySlotClash({
      hrmsEmployeeId,
      dayOfWeek,
      timingSlotId,
      collegeId,
      courseId: num(req.query.courseId),
      branchId: num(req.query.branchId),
      academicYear,
      batch: str(req.query.batch),
      year: num(req.query.year),
      semester: num(req.query.semester),
      section: str(req.query.section) ?? null,
      excludePlanId: num(req.query.excludePlanId) ?? null,
    });
    res.json(result);
  } catch (error) {
    next(error);
  }
});

timetablesRouter.post("/combine-slot", requirePermission("timetable.edit", "combined_timetable.edit", "combined_timetable.publish", "timetable.publish"), async (req: AuthedRequest, res, next) => {
  try {
    const body = req.body as {
      collegeId: number;
      academicYear: string;
      batch?: string | null;
      year?: number | null;
      semester: number;
      dayOfWeek: string;
      timingSlotIds: number[];
      entries: unknown[];
      targets: Array<{ collegeId?: number | null; courseId: number; branchId: number; section?: string | null; year?: number | null; semester?: number | null }>;
      sourceBranchId?: number | null;
      sourceSection?: string | null;
      publish?: boolean;
    };

    if (!body.collegeId || !body.academicYear || body.semester == null || !body.dayOfWeek) {
      res.status(400).json({ message: "collegeId, academicYear, semester, and dayOfWeek are required." });
      return;
    }

    const targetsList = Array.isArray(body.targets) ? body.targets : [];
    scopedFilters(req, { collegeId: Number(body.collegeId) });
    for (const t of targetsList) {
      scopedFilters(req, {
        collegeId: t.collegeId != null ? Number(t.collegeId) : Number(body.collegeId),
        branchId: Number(t.branchId),
      });
    }

    const result = await applySlotToCombinedBranches({
      collegeId: Number(body.collegeId),
      academicYear: String(body.academicYear),
      batch: body.batch ? String(body.batch) : null,
      year: body.year != null ? Number(body.year) : null,
      semester: Number(body.semester),
      dayOfWeek: String(body.dayOfWeek),
      timingSlotIds: (body.timingSlotIds ?? []).map(Number),
      entries: (body.entries ?? []) as never[],
      targets: Array.isArray(body.targets) ? body.targets : [],
      sourceBranchId: body.sourceBranchId != null ? Number(body.sourceBranchId) : null,
      sourceSection: body.sourceSection ? String(body.sourceSection) : null,
      publish: Boolean(body.publish),
      actorUserId: req.authUser?.id,
      ipAddress: req.ip,
    });

    res.json(result);
  } catch (error) {
    sendAuthzError(res, error, next);
  }
});

timetablesRouter.post("/draft", requirePermission("timetable.edit"), async (req: AuthedRequest, res, next) => {
  try {
    const body = req.body as {
      collegeId: number;
      courseId: number;
      branchId: number;
      academicYear: string;
      batch: string;
      year?: number | null;
      semester: number;
      section?: string | null;
      notes?: string | null;
      assignments: unknown[];
    };
    scopedFilters(req, {
      collegeId: Number(body.collegeId),
      branchId: Number(body.branchId),
    });
    const result = await saveTimetableDraft({
      ...body,
      assignments: (body.assignments ?? []) as never[],
      actorUserId: req.authUser?.id,
      ipAddress: req.ip,
    });
    res.json(result);
  } catch (error) {
    sendAuthzError(res, error, next);
  }
});

timetablesRouter.put("/draft/:planId", requirePermission("timetable.edit"), async (req: AuthedRequest, res, next) => {
  try {
    const body = req.body as {
      collegeId: number;
      courseId: number;
      branchId: number;
      academicYear: string;
      batch: string;
      year?: number | null;
      semester: number;
      section?: string | null;
      notes?: string | null;
      assignments: unknown[];
    };
    scopedFilters(req, {
      collegeId: Number(body.collegeId),
      branchId: Number(body.branchId),
    });
    const result = await saveTimetableDraft({
      ...body,
      assignments: (body.assignments ?? []) as never[],
      actorUserId: req.authUser?.id,
      ipAddress: req.ip,
    });
    res.json(result);
  } catch (error) {
    sendAuthzError(res, error, next);
  }
});

timetablesRouter.post("/:planId/review", requirePermission("timetable.edit"), async (req: AuthedRequest, res, next) => {
  try {
    await assertPlanInScope(req, Number(req.params.planId));
    res.json(await reviewTimetablePlan(Number(req.params.planId)));
  } catch (error) {
    const status = statusFromAuthzError(error);
    if (status === 401 || status === 403 || status === 404) {
      res.status(status).json({ message: (error as Error).message || "Forbidden" });
      return;
    }
    next(error);
  }
});

timetablesRouter.post("/:planId/publish", requirePermission("timetable.publish", "timetable.edit"), async (req: AuthedRequest, res, next) => {
  try {
    await assertPlanInScope(req, Number(req.params.planId));

    const authz = getAuthz(req);
    const hasPublishPerm = authz.permissions.includes("timetable.publish");
    const isHod = authz.roleKeys.includes("hod");
    if (!hasPublishPerm && !isHod) {
      res.status(403).json({ message: "Forbidden" });
      return;
    }

    const isApprover =
      authz.roleKeys.includes("principal") ||
      authz.roleKeys.includes("vice_principal") ||
      authz.roleKeys.includes("super_admin");

    // If caller is an HOD without high-level approver role and force is not provided,
    // verify if the plan has already been published (version_no > 1 means a prior published version exists)
    if (!isApprover && !req.body?.force) {
      const planRows = await queryAcademic<{ id: number; status: string; version_no: number | null }[]>(
        `SELECT id, status, version_no FROM ap_timetable_plans WHERE id = ? LIMIT 1`,
        [Number(req.params.planId)],
      );
      const currentPlan = planRows[0];
      if (currentPlan && (currentPlan.status === "published" || (currentPlan.version_no != null && currentPlan.version_no > 1))) {
        res.status(403).json({
          message: "Publishing changes to an already published master timetable requires Principal approval. Please submit a Time Table Request.",
          requiresPrincipalApproval: true,
        });
        return;
      }
    }

    const reasonCategory = req.body?.reasonCategory ? String(req.body.reasonCategory).trim() : null;
    const remarks = req.body?.remarks ? String(req.body.remarks).trim() : null;

    const published = await publishTimetablePlan(Number(req.params.planId), {
      actorUserId: req.authUser?.id,
      ipAddress: req.ip,
      force: Boolean(req.body?.force),
      reasonCategory,
      remarks,
    });
    await writeAuditLog({
      actorUserId: req.authUser!.id,
      action: "timetable.published",
      entityType: "ap_timetable_plans",
      entityId: Number(req.params.planId),
      newValue: {
        status: "published",
        reasonCategory,
        remarks,
      },
      ipAddress: req.ip,
    });
    res.json(published);
  } catch (error) {
    const err = error as Error & { review?: unknown; status?: number };
    if (err.review) {
      res.status(400).json({ message: err.message, review: err.review });
      return;
    }
    const status = statusFromAuthzError(error);
    if (status === 401 || status === 403 || status === 404) {
      res.status(status).json({ message: err.message || "Forbidden" });
      return;
    }
    next(error);
  }
});

timetablesRouter.get("/:planId/versions", requirePermission("timetable.view"), async (req: AuthedRequest, res, next) => {
  try {
    await assertPlanInScope(req, Number(req.params.planId));
    res.json({ data: await getTimetableVersions(Number(req.params.planId)) });
  } catch (error) {
    const status = statusFromAuthzError(error);
    if (status === 401 || status === 403 || status === 404) {
      res.status(status).json({ message: (error as Error).message || "Forbidden" });
      return;
    }
    next(error);
  }
});

timetablesRouter.get("/:planId/scope-versions", requirePermission("timetable.view"), async (req: AuthedRequest, res, next) => {
  try {
    await assertPlanInScope(req, Number(req.params.planId));
    res.json(await listTimetableScopeVersions(Number(req.params.planId)));
  } catch (error) {
    const status = statusFromAuthzError(error);
    if (status === 401 || status === 403 || status === 404) {
      res.status(status).json({ message: (error as Error).message || "Forbidden" });
      return;
    }
    next(error);
  }
});

timetablesRouter.get("/:planId/preview", requirePermission("timetable.view"), async (req: AuthedRequest, res, next) => {
  try {
    await assertPlanInScope(req, Number(req.params.planId));
    res.json(await getTimetablePlanPreview(Number(req.params.planId)));
  } catch (error) {
    const status = statusFromAuthzError(error);
    if (status === 401 || status === 403 || status === 404) {
      res.status(status).json({ message: (error as Error).message || "Forbidden" });
      return;
    }
    next(error);
  }
});

timetablesRouter.post("/:planId/revoke", requirePermission("timetable.publish", "timetable.edit"), async (req: AuthedRequest, res, next) => {
  try {
    const planId = Number(req.params.planId);
    await assertPlanInScope(req, planId);

    const body = (req.body ?? {}) as Record<string, unknown>;
    const targetPlanId = body.targetPlanId != null ? Number(body.targetPlanId) : undefined;
    if (targetPlanId != null && Number.isFinite(targetPlanId)) {
      await assertPlanInScope(req, targetPlanId);
    }

    const rawStatus = String(body.targetStatus ?? "draft").trim().toLowerCase();
    const targetStatus: "draft" | "published" = rawStatus === "published" ? "published" : "draft";
    const reason = typeof body.reason === "string" ? body.reason.trim() : null;

    const result = await revokeTimetablePlan({
      planId,
      targetPlanId: targetPlanId ?? null,
      targetStatus,
      reason,
      actorUserId: req.authUser?.id ?? null,
      ipAddress: req.ip,
    });

    await writeAuditLog({
      actorUserId: req.authUser!.id,
      action: targetStatus === "published" ? "timetable.revoked_to_published" : "timetable.revoked_to_draft",
      entityType: "ap_timetable_plans",
      entityId: result.planId,
      newValue: {
        fromPlanId: planId,
        targetPlanId: result.planId,
        versionNo: result.versionNo,
        status: result.status,
        reason,
      },
      ipAddress: req.ip,
    });

    res.json(result);
  } catch (error) {
    const status = statusFromAuthzError(error);
    if (status === 400 || status === 401 || status === 403 || status === 404) {
      res.status(status).json({ message: (error as Error).message || "Forbidden" });
      return;
    }
    next(error);
  }
});

timetablesRouter.post("/copy", requirePermission("timetable.edit"), async (req: AuthedRequest, res, next) => {
  try {
    const body = req.body as {
      sourcePlanId: number;
      target: {
        collegeId: number;
        courseId: number;
        branchId: number;
        academicYear: string;
        batch: string;
        year?: number | null;
        semester: number;
        section?: string | null;
      };
    };
    await assertPlanInScope(req, Number(body.sourcePlanId));
    scopedFilters(req, {
      collegeId: Number(body.target.collegeId),
      branchId: Number(body.target.branchId),
    });
    res.json(await copyTimetablePlan({
      ...body,
      actorUserId: req.authUser?.id,
      ipAddress: req.ip,
    }));
  } catch (error) {
    sendAuthzError(res, error, next);
  }
});

timetablesRouter.post("/combine-sections", requirePermission("timetable.edit"), async (req: AuthedRequest, res, next) => {
  try {
    const body = req.body as {
      collegeId: number;
      courseId: number;
      branchId: number;
      academicYear: string;
      batch: string;
      year?: number | null;
      semester: number;
      mainSection: string;
      targetSections: string[];
      publish?: boolean;
    };
    scopedFilters(req, {
      collegeId: Number(body.collegeId),
      branchId: Number(body.branchId),
    });
    const result = await combineTimetableSections({
      ...body,
      actorUserId: req.authUser?.id,
      ipAddress: req.ip,
    });
    await writeAuditLog({
      actorUserId: req.authUser!.id,
      action: "timetable.combined_sections",
      entityType: "ap_timetable_plans",
      entityId: result.sourcePlanId,
      newValue: {
        mainSection: body.mainSection,
        targetSections: body.targetSections,
        results: result.results,
      },
      ipAddress: req.ip,
    });
    res.json(result);
  } catch (error) {
    sendAuthzError(res, error, next);
  }
});

timetablesRouter.post("/sandbox/overview", requirePermission("timetable.view", "combined_timetable.view"), async (req: AuthedRequest, res, next) => {
  try {
    const body = req.body as {
      targets?: Array<{
        key: string;
        collegeId: number;
        courseId: number;
        branchId: number;
        academicYear: string;
        year?: number | null;
        semester: number;
        section?: string | null;
        batch?: string | null;
      }>;
    };
    const targets = Array.isArray(body.targets) ? body.targets : [];
    for (const t of targets) {
      scopedFilters(req, {
        collegeId: Number(t.collegeId),
        branchId: Number(t.branchId),
      });
    }
    const data = await getSandboxOverview({ targets });
    res.json(data);
  } catch (error) {
    sendAuthzError(res, error, next);
  }
});

timetablesRouter.post("/sandbox/save", requirePermission("timetable.edit", "timetable.publish", "combined_timetable.edit", "combined_timetable.publish"), async (req: AuthedRequest, res, next) => {
  try {
    const body = req.body as {
      targets?: Array<{
        key: string;
        collegeId: number;
        courseId: number;
        branchId: number;
        academicYear: string;
        year?: number | null;
        semester: number;
        section?: string | null;
        batch?: string | null;
        notes?: string | null;
        assignments: unknown[];
      }>;
      publish?: boolean;
    };
    const targets = Array.isArray(body.targets) ? body.targets : [];
    for (const t of targets) {
      scopedFilters(req, {
        collegeId: Number(t.collegeId),
        branchId: Number(t.branchId),
      });
    }
    const result = await saveSandboxTimetables({
      targets: targets.map((t) => ({
        ...t,
        assignments: (t.assignments ?? []) as never[],
      })),
      publish: Boolean(body.publish),
      actorUserId: req.authUser?.id,
      ipAddress: req.ip,
    });
    await writeAuditLog({
      actorUserId: req.authUser!.id,
      action: body.publish ? "timetable.sandbox_published" : "timetable.sandbox_draft_saved",
      entityType: "ap_timetable_plans",
      entityId: result.results[0]?.planId ?? 0,
      newValue: {
        published: Boolean(body.publish),
        results: result.results,
      },
      ipAddress: req.ip,
    });
    res.json(result);
  } catch (error) {
    sendAuthzError(res, error, next);
  }
});

timetablesRouter.get("/sandbox/publications", requirePermission("timetable.view", "combined_timetable.view"), async (req: AuthedRequest, res, next) => {
  try {
    const collegeId = req.query.collegeId ? Number(req.query.collegeId) : null;
    const academicYear = req.query.academicYear ? String(req.query.academicYear) : null;
    if (collegeId) {
      scopedFilters(req, { collegeId });
    }
    const data = await listSandboxPublications({ collegeId, academicYear });
    res.json(data);
  } catch (error) {
    sendAuthzError(res, error, next);
  }
});

timetablesRouter.get("/sandbox/publications/:planId/compare", requirePermission("timetable.view", "combined_timetable.view"), async (req: AuthedRequest, res, next) => {
  try {
    const planId = Number(req.params.planId);
    await assertPlanInScope(req, planId);
    const data = await compareSandboxPlanWithMaster(planId);
    res.json(data);
  } catch (error) {
    sendAuthzError(res, error, next);
  }
});

timetablesRouter.post("/sandbox/preview-master-publish", requirePermission("timetable.edit", "timetable.publish", "combined_timetable.edit", "combined_timetable.publish"), async (req: AuthedRequest, res, next) => {
  try {
    const body = req.body as {
      targets?: Array<{
        key: string;
        collegeId: number;
        courseId: number;
        branchId: number;
        academicYear: string;
        year?: number | null;
        semester: number;
        section?: string | null;
        batch?: string | null;
        notes?: string | null;
        assignments: unknown[];
      }>;
    };
    const targets = Array.isArray(body.targets) ? body.targets : [];
    for (const t of targets) {
      scopedFilters(req, {
        collegeId: Number(t.collegeId),
        branchId: Number(t.branchId),
      });
    }
    const preview = await previewSandboxPublishToMaster({
      targets: targets.map((t) => ({
        ...t,
        assignments: (t.assignments ?? []) as never[],
      })),
    });
    res.json(preview);
  } catch (error) {
    sendAuthzError(res, error, next);
  }
});

timetablesRouter.post("/sandbox/publish-to-master", requirePermission("timetable.publish", "combined_timetable.publish", "timetable.edit", "combined_timetable.edit"), async (req: AuthedRequest, res, next) => {
  try {
    const body = req.body as {
      targets?: Array<{
        key: string;
        collegeId: number;
        courseId: number;
        branchId: number;
        academicYear: string;
        year?: number | null;
        semester: number;
        section?: string | null;
        batch?: string | null;
        notes?: string | null;
        assignments: unknown[];
      }>;
      force?: boolean;
    };
    const targets = Array.isArray(body.targets) ? body.targets : [];
    for (const t of targets) {
      scopedFilters(req, {
        collegeId: Number(t.collegeId),
        branchId: Number(t.branchId),
      });
    }
    const result = await publishSandboxToMaster({
      targets: targets.map((t) => ({
        ...t,
        assignments: (t.assignments ?? []) as never[],
      })),
      force: Boolean(body.force),
      actorUserId: req.authUser?.id,
      ipAddress: req.ip,
    });
    await writeAuditLog({
      actorUserId: req.authUser!.id,
      action: "timetable.sandbox_published_to_master",
      entityType: "ap_timetable_plans",
      entityId: result.results[0]?.masterPlanId ?? 0,
      newValue: {
        publishedToMaster: true,
        force: Boolean(body.force),
        results: result.results,
      },
      ipAddress: req.ip,
    });
    res.json(result);
  } catch (error) {
    const err = error as Error & { review?: unknown };
    if (err.review) {
      res.status(400).json({ message: err.message, review: err.review });
      return;
    }
    sendAuthzError(res, error, next);
  }
});

timetablesRouter.get("/sandbox/reports", requirePermission("timetable.view", "combined_timetable.view", "reports.view"), async (req: AuthedRequest, res, next) => {
  try {
    const collegeId = req.query.collegeId ? Number(req.query.collegeId) : null;
    const academicYear = req.query.academicYear ? String(req.query.academicYear) : null;
    const branchId = req.query.branchId ? Number(req.query.branchId) : null;
    const action = req.query.action ? String(req.query.action) : null;
    const search = req.query.search ? String(req.query.search) : null;
    if (collegeId || branchId) {
      scopedFilters(req, {
        ...(collegeId ? { collegeId } : {}),
        ...(branchId ? { branchId } : {}),
      });
    }
    const data = await getSandboxReports({ collegeId, academicYear, branchId, action, search });
    res.json(data);
  } catch (error) {
    sendAuthzError(res, error, next);
  }
});

timetablesRouter.patch("/plans/:planId/attendance-mandatory", requirePermission("timetable.edit"), async (req: AuthedRequest, res, next) => {
  try {
    const planId = Number(req.params.planId);
    if (!planId || Number.isNaN(planId)) {
      res.status(400).json({ message: "Invalid planId" });
      return;
    }
    const scope = await getTimetablePlanScope(planId);
    if (!scope) {
      res.status(404).json({ message: "Timetable plan not found" });
      return;
    }
    ensureEntityScope(req, {
      collegeId: scope.collegeId,
      branchId: scope.branchId,
    });
    const body = req.body as {
      subjectId?: number | null;
      subjectCode?: string | null;
      customLabel?: string | null;
      batchLabel?: string | null;
      attendanceMandatory: boolean;
    };
    const result = await updatePlanAttendanceMandatory({
      planId,
      subjectId: body.subjectId ?? null,
      subjectCode: body.subjectCode ?? null,
      customLabel: body.customLabel ?? null,
      batchLabel: body.batchLabel ?? null,
      attendanceMandatory: Boolean(body.attendanceMandatory),
    });
    res.json(result);
  } catch (error) {
    sendAuthzError(res, error, next);
  }
});
