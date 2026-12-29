import { Router } from "express";
import type { AuthedRequest } from "../middleware/auth.middleware.js";
import {
  getAuthz,
  requirePermission,
  scopedFilters,
  statusFromAuthzError,
} from "../authz/require-permission.js";
import { allowedCollegeNames } from "../authz/academic-entity-scope.js";
import {
  getTodayStaffSchedule,
  invalidateTodayStaffCache,
} from "../services/staff.service.js";
import {
  assignStaffInvigilations,
  cancelStaffInvigilation,
} from "../services/today-staff-exam.service.js";
import {
  getDailyTimetableData,
  getAllBatchesDailyTimetableData,
  getPostedAttendanceSlotIdsForDate,
  validateDateWithinSemesterWindow,
  listDailyTimetableActivities,
  recordDailyTimetableChange,
  getMasterVsChangedTimetableReport,
  declareDailyTimetableHoliday,
} from "../services/today-timetable.service.js";
import { invalidateDashboardCache } from "../services/principal-dashboard.service.js";

export const todayTimetableRouter = Router();

function num(value: unknown) {
  if (typeof value !== "string" && typeof value !== "number") return undefined;
  if (value === "" || value === "all") return undefined;
  const n = Number(value);
  return Number.isFinite(n) ? n : undefined;
}

function str(value: unknown) {
  if (typeof value !== "string" || value === "" || value === "all") return undefined;
  return value.trim();
}

function strList(value: unknown): string | undefined {
  if (Array.isArray(value)) {
    const items = value
      .map((v) => (typeof v === "string" ? v.trim() : ""))
      .filter((v) => v && v !== "all");
    return items.length > 0 ? items.join("||") : undefined;
  }
  return str(value);
}

function sendAuthzError(res: import("express").Response, error: unknown, next: import("express").NextFunction) {
  const status = statusFromAuthzError(error);
  if (status === 401 || status === 403) {
    res.status(status).json({ message: (error as Error).message || "Forbidden" });
    return;
  }
  next(error);
}

// GET /api/today-timetable/staff - Today's staff list with attendance status & period-wise slots/free periods
todayTimetableRouter.get(
  "/staff",
  requirePermission("today_timetable.view", "timetable.view", "faculty.view", "workload.view"),
  async (req: AuthedRequest, res, next) => {
    try {
      const names = await allowedCollegeNames(getAuthz(req));
      const collegeNames = names == null ? undefined : names;
      const availabilityRaw = str(req.query.availability);
      const availability = (
        availabilityRaw === "has_classes" ||
        availabilityRaw === "free_all_day" ||
        availabilityRaw === "has_free_periods"
          ? availabilityRaw
          : "all"
      ) as "all" | "has_classes" | "free_all_day" | "has_free_periods";

      const data = await getTodayStaffSchedule({
        date: str(req.query.date),
        search: str(req.query.search || req.query.q),
        college: str(req.query.college),
        department: strList(req.query.department),
        division: strList(req.query.division),
        designation: str(req.query.designation),
        status: str(req.query.status),
        availability,
        freeInPeriod: str(req.query.freeInPeriod),
        collegeNames,
        page: num(req.query.page),
        pageSize: num(req.query.pageSize),
      });

      res.json(data);
    } catch (error) {
      sendAuthzError(res, error, next);
    }
  },
);

// POST /api/today-timetable/staff/invigilation - Assign invigilation duty to staff for selected period(s)
todayTimetableRouter.post(
  "/staff/invigilation",
  requirePermission("today_timetable.edit", "timetable.edit"),
  async (req: AuthedRequest, res, next) => {
    try {
      const body = req.body || {};
      const assignmentDate = str(body.assignmentDate || body.date);
      const hrmsEmployeeId = str(body.hrmsEmployeeId);
      const facultyStaffLinkId = num(body.facultyStaffLinkId) ?? null;
      const periods = Array.isArray(body.periods) ? body.periods : [];
      const examId = num(body.examId) ?? null;
      const examName = str(body.examName) ?? "Exam Invigilation";
      const roomLabel = str(body.roomLabel) ?? null;
      const remarks = str(body.remarks) ?? null;

      if (!assignmentDate || !hrmsEmployeeId || periods.length === 0) {
        res.status(400).json({
          message: "assignmentDate, hrmsEmployeeId, and at least one period are required",
        });
        return;
      }

      const result = await assignStaffInvigilations({
        assignmentDate,
        hrmsEmployeeId,
        facultyStaffLinkId,
        periods,
        examId,
        examName,
        roomLabel,
        remarks,
        actorUserId: req.authUser?.id ?? null,
        actorName: req.authUser?.name ?? req.authUser?.username ?? null,
      });

      invalidateTodayStaffCache(assignmentDate);
      res.status(201).json(result);
    } catch (error) {
      sendAuthzError(res, error, next);
    }
  },
);

// DELETE /api/today-timetable/staff/invigilation/:id - Cancel an invigilation assignment
todayTimetableRouter.delete(
  "/staff/invigilation/:id",
  requirePermission("today_timetable.edit", "timetable.edit"),
  async (req: AuthedRequest, res, next) => {
    try {
      const id = num(req.params.id);
      if (!id) {
        res.status(400).json({ message: "Invalid invigilation ID" });
        return;
      }
      const date = str(req.query.date);
      const result = await cancelStaffInvigilation(id);
      invalidateTodayStaffCache(date);
      res.json(result);
    } catch (error) {
      sendAuthzError(res, error, next);
    }
  },
);

// GET /api/today-timetable/all-batches
todayTimetableRouter.get("/all-batches", requirePermission("today_timetable.view", "timetable.view"), async (req: AuthedRequest, res, next) => {
  try {
    const scoped = scopedFilters(req, {
      collegeId: num(req.query.collegeId),
      branchId: num(req.query.branchId),
    });

    const collegeId = scoped.collegeId;
    const courseId = num(req.query.courseId);
    const branchId = scoped.branchId;
    const academicYear = str(req.query.academicYear);
    const timetableDate = str(req.query.date);

    if (!academicYear) {
      res.json({
        date: timetableDate ?? null,
        academicYear: null,
        batches: [],
      });
      return;
    }

    const data = await getAllBatchesDailyTimetableData({
      collegeId,
      collegeIds: scoped.collegeIds,
      courseId,
      branchId,
      branchIds: scoped.branchIds,
      academicYear,
      timetableDate,
    });

    res.json(data);
  } catch (error) {
    sendAuthzError(res, error, next);
  }
});

// GET /api/today-timetable
todayTimetableRouter.get("/", requirePermission("today_timetable.view", "timetable.view"), async (req: AuthedRequest, res, next) => {
  try {
    const scoped = scopedFilters(req, {
      collegeId: num(req.query.collegeId),
      branchId: num(req.query.branchId),
    });

    const collegeId = scoped.collegeId;
    const courseId = num(req.query.courseId);
    const branchId = scoped.branchId;
    const batch = str(req.query.batch);
    const semester = num(req.query.semester);
    const academicYear = str(req.query.academicYear);
    const sectionName = str(req.query.section);
    const timetableDate = str(req.query.date);

    if (!collegeId || !courseId || !branchId || !semester || !academicYear) {
      res.json({
        date: timetableDate ?? null,
        overrides: {},
        datesWithActivity: [],
        postedAttendanceSlotIds: [],
      });
      return;
    }

    const data = await getDailyTimetableData({
      collegeId,
      courseId,
      branchId,
      batch: batch ?? "",
      semester,
      sectionName,
      academicYear,
      timetableDate,
    });

    res.json(data);
  } catch (error) {
    sendAuthzError(res, error, next);
  }
});

// POST /api/today-timetable/override
todayTimetableRouter.post("/override", requirePermission("today_timetable.edit", "timetable.edit"), async (req: AuthedRequest, res, next) => {
  try {
    const body = req.body || {};
    const scoped = scopedFilters(req, {
      collegeId: num(body.collegeId),
      branchId: num(body.branchId),
    });

    const collegeId = scoped.collegeId;
    const courseId = num(body.courseId);
    const branchId = scoped.branchId;
    const batch = str(body.batch);
    const semester = num(body.semester);
    const academicYear = str(body.academicYear);
    const timetableDate = str(body.date || body.timetableDate);
    const timingSlotId = num(body.slotId || body.timingSlotId);

    if (!collegeId || !courseId || !branchId || !semester || !academicYear || !timetableDate || !timingSlotId) {
      res.status(400).json({ message: "Missing required parameters for daily timetable override" });
      return;
    }

    // Role or Permission validation: users with today_timetable.edit or standard leadership roles can change timetable
    const hasEditPermission = req.authz?.permissions?.includes("today_timetable.edit") || req.authz?.permissions?.includes("timetable.edit");
    const userRoleKeys = (req.authz?.roleKeys ?? []).map((k) => k.toLowerCase().replace(/[\s-]/g, "_"));
    const allowedRoles = ["super_admin", "superadmin", "principal", "vice_principal", "viceprincipal", "hod", "hods"];
    const canChange = Boolean(hasEditPermission) || allowedRoles.some((role) => userRoleKeys.includes(role));
    if (!canChange) {
      res.status(403).json({
        message: "You are not authorized to edit Today's Timetable. Access can be granted in User Management.",
      });
      return;
    }

    const targetSlotIds: number[] =
      Array.isArray(body.slotIds) && body.slotIds.length > 0
        ? (body.slotIds as unknown[])
            .map((id) => Number(id))
            .filter((id) => !isNaN(id) && id > 0)
        : timingSlotId
          ? [timingSlotId]
          : [];

    if (targetSlotIds.length === 0) {
      res.status(400).json({ message: "Invalid timing slot ID" });
      return;
    }

    // Validate against configured semester start/end dates
    const semCheck = await validateDateWithinSemesterWindow({
      timetableDate,
      collegeId,
      courseId,
      semester,
      batch,
      academicYear,
    });
    if (!semCheck.valid) {
      res.status(400).json({
        message: semCheck.message,
        semesterDates: { startDate: semCheck.startDate, endDate: semCheck.endDate },
      });
      return;
    }

    // Validate against active attendance posts: past or present slots with posted attendance cannot be changed
    const postedSlotIds = await getPostedAttendanceSlotIdsForDate({
      timetableDate,
      collegeId,
      branchId,
      semester,
      batch,
      sectionName: str(body.section || body.sectionName),
      slotIds: targetSlotIds,
    });
    if (postedSlotIds.length > 0) {
      res.status(400).json({
        message:
          "Cannot edit slot(s) because active attendance has already been posted for the selected period(s).",
        postedSlotIds,
      });
      return;
    }

    const isSplit = Boolean(body.isSplit);
    const rawBatches = Array.isArray(body.batches)
      ? body.batches
      : Array.isArray(body.splitDetails)
      ? body.splitDetails
      : null;

    const splitDetails = rawBatches
      ? (rawBatches as Array<Record<string, unknown>>).map((b) => ({
          batchLabel: str(b.batchLabel) || "Batch",
          subjectId: num(b.subjectId) ?? null,
          subjectCode: str(b.subjectCode) ?? null,
          subjectName: str(b.customLabel) || str(b.subjectName) || null,
          customLabel: str(b.customLabel) ?? null,
          hrmsEmployeeId: str(b.hrmsEmployeeId) ?? null,
          facultyName: str(b.facultyName) ?? null,
          roomLabel: str(b.roomLabel) ?? null,
        }))
      : null;

    let lastResult: unknown = null;
    for (const tSlotId of targetSlotIds) {
      lastResult = await recordDailyTimetableChange({
        timetableDate,
        collegeId,
        courseId,
        branchId,
        batch,
        semester,
        sectionName: str(body.section || body.sectionName),
        academicYear,
        timingSlotId: tSlotId,
        slotLabel: str(body.slotLabel),
        slotTime: str(body.slotTime),

        masterSubjectId: num(body.masterSubjectId),
        masterSubjectCode: str(body.masterSubjectCode),
        masterSubjectName: str(body.masterSubjectName),
        masterFacultyHrmsId: str(body.masterFacultyHrmsId),
        masterFacultyName: str(body.masterFacultyName),

        newSubjectId: num(body.newSubjectId),
        newSubjectCode: str(body.newSubjectCode),
        newSubjectName: str(body.newSubjectName),
        newFacultyHrmsId: str(body.newFacultyHrmsId),
        newFacultyName: str(body.newFacultyName),

        remarks: str(body.remarks),
        changeType: body.changeType === "REVERTED_TO_MASTER" ? "REVERTED_TO_MASTER" : "PERIOD_CHANGE",
        actorUserId: req.authUser?.id,
        actorName: req.authUser?.name || req.authUser?.username || "Authorized User",

        isSplit,
        splitDetails,
      });
    }

    invalidateDashboardCache();
    invalidateTodayStaffCache(timetableDate);
    res.json(lastResult ?? { success: true });
  } catch (error) {
    sendAuthzError(res, error, next);
  }
});

// POST /api/today-timetable/combine-override - Apply the same period override to additional branches/sections
todayTimetableRouter.post("/combine-override", requirePermission("today_timetable.edit", "timetable.edit", "combined_timetable.edit"), async (req: AuthedRequest, res, next) => {
  try {
    const body = req.body || {};
    const timetableDate = str(body.date || body.timetableDate);
    const collegeId = num(body.collegeId);
    const academicYear = str(body.academicYear);
    const fallbackSemester = num(body.semester);
    const fallbackBatch = str(body.batch);
    const targets = Array.isArray(body.targets)
      ? (body.targets as Array<{
          collegeId?: number | null;
          courseId: number;
          branchId: number;
          year?: number | null;
          semester?: number | null;
          section?: string | null;
        }>)
      : [];
    const sourceBranchId = num(body.sourceBranchId);
    const sourceSection = str(body.sourceSection);

    if (!timetableDate || !collegeId || targets.length === 0) {
      res.status(400).json({ message: "date, collegeId, and targets are required." });
      return;
    }

    scopedFilters(req, { collegeId });
    for (const t of targets) {
      scopedFilters(req, {
        collegeId: t.collegeId != null ? Number(t.collegeId) : collegeId,
        branchId: Number(t.branchId),
      });
    }

    const timingSlotId = num(body.slotId || body.timingSlotId);
    const targetSlotIds: number[] =
      Array.isArray(body.slotIds) && body.slotIds.length > 0
        ? (body.slotIds as unknown[])
            .map((id) => Number(id))
            .filter((id) => !isNaN(id) && id > 0)
        : timingSlotId
          ? [timingSlotId]
          : [];

    if (targetSlotIds.length === 0) {
      res.status(400).json({ message: "Invalid timing slot ID" });
      return;
    }

    const isSplit = Boolean(body.isSplit);
    const rawBatches = Array.isArray(body.batches)
      ? body.batches
      : Array.isArray(body.splitDetails)
      ? body.splitDetails
      : null;

    const splitDetails = rawBatches
      ? (rawBatches as Array<Record<string, unknown>>).map((b) => ({
          batchLabel: str(b.batchLabel) || "Batch",
          subjectId: num(b.subjectId) ?? null,
          subjectCode: str(b.subjectCode) ?? null,
          subjectName: str(b.customLabel) || str(b.subjectName) || null,
          customLabel: str(b.customLabel) ?? null,
          hrmsEmployeeId: str(b.hrmsEmployeeId) ?? null,
          facultyName: str(b.facultyName) ?? null,
          roomLabel: str(b.roomLabel) ?? null,
        }))
      : null;

    const { queryStudent } = await import("../db/pools.js");
    const branchIds = [...new Set(targets.map((t) => Number(t.branchId)).filter((id) => id > 0))];
    const branchRows = branchIds.length
      ? await queryStudent<Array<{ id: number; metadata?: string | unknown }>>(
          `SELECT id, metadata FROM course_branches WHERE id IN (${branchIds.map(() => "?").join(",")})`,
          branchIds,
        )
      : [];
    const branchSectionsMap = new Map<number, string[]>();
    for (const row of branchRows) {
      try {
        const meta = typeof row.metadata === "string" ? JSON.parse(row.metadata) : (row.metadata as Record<string, unknown> | null);
        const sectionsObj = meta?.sections as { enabled?: boolean; items?: Array<{ name?: string }> } | undefined;
        if (sectionsObj?.enabled && Array.isArray(sectionsObj.items)) {
          branchSectionsMap.set(
            Number(row.id),
            sectionsObj.items.map((i) => String(i.name || "").trim()).filter(Boolean),
          );
        }
      } catch {
        // ignore
      }
    }

    const resolvedTargetPlans: Array<{
      tCollegeId: number;
      cId: number;
      bId: number;
      tSem: number;
      tBatch: string | undefined;
      targetSections: (string | undefined)[];
    }> = [];

    for (const target of targets) {
      const tCollegeId = target.collegeId != null ? Number(target.collegeId) : collegeId;
      const bId = Number(target.branchId);
      const cId = Number(target.courseId);
      const tYear = target.year != null ? Number(target.year) : undefined;
      const tSem = target.semester != null ? Number(target.semester) : fallbackSemester;
      const tBatch =
        academicYear && tYear
          ? String(Number(academicYear.slice(0, 4)) - (tYear - 1))
          : fallbackBatch;

      const knownSections = branchSectionsMap.get(bId) ?? [];
      const reqSec = target.section?.trim();
      let targetSections: (string | undefined)[] = [undefined];
      if (reqSec && reqSec.toLowerCase() !== "all") {
        targetSections = [reqSec];
      } else if (knownSections.length > 0) {
        targetSections = knownSections;
      }

      if (sourceBranchId && bId === sourceBranchId && sourceSection) {
        const srcLower = sourceSection.toLowerCase();
        targetSections = targetSections.filter((s) => !s || s.toLowerCase() !== srcLower);
      }

      const semCheck = await validateDateWithinSemesterWindow({
        timetableDate,
        collegeId: tCollegeId,
        courseId: cId,
        semester: tSem ?? 1,
        batch: tBatch,
        academicYear: academicYear ?? "",
      });
      if (!semCheck.valid) {
        res.status(400).json({
          message: semCheck.message,
          semesterDates: { startDate: semCheck.startDate, endDate: semCheck.endDate },
        });
        return;
      }

      for (const sec of targetSections) {
        const postedSlotIds = await getPostedAttendanceSlotIdsForDate({
          timetableDate,
          collegeId: tCollegeId,
          branchId: bId,
          semester: tSem ?? 1,
          batch: tBatch,
          sectionName: sec ?? null,
          slotIds: targetSlotIds,
        });
        if (postedSlotIds.length > 0) {
          res.status(400).json({
            message:
              "Cannot edit combined slot(s) because active attendance has already been posted for one or more target sections.",
            postedSlotIds,
          });
          return;
        }
      }

      resolvedTargetPlans.push({
        tCollegeId,
        cId,
        bId,
        tSem: tSem ?? 1,
        tBatch,
        targetSections,
      });
    }

    let appliedCount = 0;
    for (const plan of resolvedTargetPlans) {
      for (const sec of plan.targetSections) {
        for (const tSlotId of targetSlotIds) {
          await recordDailyTimetableChange({
            timetableDate,
            collegeId: plan.tCollegeId,
            courseId: plan.cId,
            branchId: plan.bId,
            batch: plan.tBatch,
            semester: plan.tSem,
            sectionName: sec,
            academicYear: academicYear ?? "",
            timingSlotId: tSlotId,
            slotLabel: str(body.slotLabel),
            slotTime: str(body.slotTime),
            newSubjectId: num(body.newSubjectId),
            newSubjectCode: str(body.newSubjectCode),
            newSubjectName: str(body.newSubjectName),
            newFacultyHrmsId: str(body.newFacultyHrmsId),
            newFacultyName: str(body.newFacultyName),
            remarks: str(body.remarks) || "Combined slot across branches/sections",
            changeType: body.changeType === "REVERTED_TO_MASTER" ? "REVERTED_TO_MASTER" : "PERIOD_CHANGE",
            actorUserId: req.authUser?.id,
            actorName: req.authUser?.name || req.authUser?.username || "Authorized User",
            isSplit,
            splitDetails,
          });
          appliedCount++;
        }
      }
    }

    invalidateDashboardCache();
    invalidateTodayStaffCache(timetableDate);
    res.json({ success: true, appliedCount });
  } catch (error) {
    sendAuthzError(res, error, next);
  }
});

// POST /api/today-timetable/holiday
todayTimetableRouter.post("/holiday", requirePermission("today_timetable.edit", "timetable.edit", "attendance_calendar.edit"), async (req: AuthedRequest, res, next) => {
  try {
    const body = req.body || {};
    const timetableDate = str(body.date || body.timetableDate);
    const title = str(body.title);

    if (!timetableDate || !title) {
      res.status(400).json({ message: "Date and holiday title are required." });
      return;
    }

    // Role or Permission validation: users with today_timetable.edit or standard leadership roles
    const hasEditPermission =
      req.authz?.permissions?.includes("today_timetable.edit") ||
      req.authz?.permissions?.includes("timetable.edit") ||
      req.authz?.permissions?.includes("attendance_calendar.edit");
    const userRoleKeys = (req.authz?.roleKeys ?? []).map((k) => k.toLowerCase().replace(/[\s-]/g, "_"));
    const allowedRoles = ["super_admin", "superadmin", "principal", "vice_principal", "viceprincipal", "hod", "hods"];
    const canChange = Boolean(hasEditPermission) || allowedRoles.some((role) => userRoleKeys.includes(role));
    if (!canChange) {
      res.status(403).json({
        message: "You are not authorized to declare holidays. Access can be granted in User Management.",
      });
      return;
    }

    // Past date check:
    const now = new Date();
    const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
    if (timetableDate < todayStr) {
      res.status(400).json({
        message: "Past dates cannot be marked as holidays. Previous days are view-only.",
      });
      return;
    }

    const parseNumArray = (arr: unknown): number[] => {
      if (!Array.isArray(arr)) return [];
      return arr.map((item) => Number(item)).filter((n) => Number.isFinite(n) && n > 0);
    };

    const parseStrArray = (arr: unknown): string[] => {
      if (!Array.isArray(arr)) return [];
      return arr.map((item) => String(item).trim()).filter(Boolean);
    };

    const result = await declareDailyTimetableHoliday({
      timetableDate,
      academicYear: str(body.academicYear),
      title,
      remarks: str(body.remarks),
      holidayMode: body.holidayMode === "SLOTS" ? "SLOTS" : "FULL_DAY",
      slotIds: parseNumArray(body.slotIds),
      collegeIds: parseNumArray(body.collegeIds),
      courseIds: parseNumArray(body.courseIds),
      branchIds: parseNumArray(body.branchIds),
      years: parseNumArray(body.years),
      semesters: parseNumArray(body.semesters),
      sections: parseStrArray(body.sections),
      actorUserId: req.authUser?.id,
      actorName: req.authUser?.name || req.authUser?.username || "Authorized User",
    });

    invalidateDashboardCache();
    res.json(result);
  } catch (error) {
    sendAuthzError(res, error, next);
  }
});

// GET /api/today-timetable/activities
todayTimetableRouter.get("/activities", requirePermission("today_timetable.view", "timetable.view"), async (req: AuthedRequest, res, next) => {
  try {
    const scoped = scopedFilters(req, {
      collegeId: num(req.query.collegeId),
      branchId: num(req.query.branchId),
    });

    const activities = await listDailyTimetableActivities({
      collegeId: scoped.collegeId,
      courseId: num(req.query.courseId),
      branchId: scoped.branchId,
      batch: str(req.query.batch),
      semester: num(req.query.semester),
      sectionName: str(req.query.section),
      academicYear: str(req.query.academicYear),
      timetableDate: str(req.query.date),
      limit: num(req.query.limit) || 100,
    });

    res.json({ activities });
  } catch (error) {
    sendAuthzError(res, error, next);
  }
});

// GET /api/today-timetable/master-vs-changed-report
todayTimetableRouter.get(
  "/master-vs-changed-report",
  requirePermission("today_timetable.view", "timetable.view"),
  async (req: AuthedRequest, res, next) => {
    try {
      const scoped = scopedFilters(req, {
        collegeId: num(req.query.collegeId),
        branchId: num(req.query.branchId),
      });

      const report = await getMasterVsChangedTimetableReport({
        academicYear: str(req.query.academicYear),
        collegeId: scoped.collegeId,
        courseId: num(req.query.courseId),
        branchId: scoped.branchId,
        batch: str(req.query.batch),
        year: num(req.query.year),
        semester: num(req.query.semester),
        sectionName: str(req.query.sectionName) || str(req.query.section),
        startDate: str(req.query.startDate),
        endDate: str(req.query.endDate),
        staffHrmsId: str(req.query.staffHrmsId),
        facultyName: str(req.query.facultyName),
        subjectCode: str(req.query.subjectCode),
        limit: num(req.query.limit) || 5000,
        includeStudents: req.query.includeStudents === "true",
      });

      res.json(report);
    } catch (error) {
      sendAuthzError(res, error, next);
    }
  },
);
