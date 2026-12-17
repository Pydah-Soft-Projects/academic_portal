import { Router } from "express";
import type { AuthedRequest } from "../middleware/auth.middleware.js";
import {
  getAuthz,
  requirePermission,
  statusFromAuthzError,
} from "../authz/require-permission.js";
import {
  deleteFacultyLessonPlan,
  getFacultyLessonPlanById,
  listFacultyLessonPlans,
  listLessonPlansOverview,
  reviewFacultyLessonPlan,
  saveFacultyLessonPlan,
  type SaveLessonPlanInput,
} from "../services/lesson-plans.service.js";

export const lessonPlansRouter = Router();

function num(value: unknown): number | undefined {
  if (typeof value !== "string" && typeof value !== "number") return undefined;
  if (value === "" || value === "all") return undefined;
  const n = Number(value);
  return Number.isFinite(n) ? n : undefined;
}

function str(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  if (!trimmed || trimmed === "all") return undefined;
  return trimmed;
}

const LESSON_PLAN_VIEW_PERMISSIONS = [
  "lesson_plan.view",
  "lesson_plan.edit",
  "my_timetable.view",
  "dashboard.view",
  "timetable.view",
  "faculty.view",
  "workload.view",
] as const;

const LESSON_PLAN_OVERVIEW_PERMISSIONS = [
  "timetable.view",
  "combined_timetable.view",
  "faculty.view",
  "workload.view",
  "reports.view",
  "settings.view",
  "attendance_analytics.view",
  "lesson_plan.view",
] as const;

const LESSON_PLAN_EDIT_PERMISSIONS = [
  "lesson_plan.edit",
  "my_timetable.view",
  "dashboard.view",
  "timetable.view",
  "combined_timetable.view",
  "faculty.view",
  "workload.view",
  "reports.view",
  "settings.view",
] as const;

function handleRouteError(error: unknown, res: express.Response, next: express.NextFunction) {
  const status = statusFromAuthzError(error);
  if (status === 400 || status === 401 || status === 403 || status === 404) {
    res.status(status).json({ message: (error as Error).message || "Request failed" });
    return;
  }
  next(error);
}

import type express from "express";

lessonPlansRouter.get(
  "/",
  requirePermission(...LESSON_PLAN_VIEW_PERMISSIONS),
  async (req: AuthedRequest, res, next) => {
    try {
      const authz = getAuthz(req);
      const plans = await listFacultyLessonPlans(authz, {
        subjectId: num(req.query.subjectId),
        academicYear: str(req.query.academicYear),
      });
      res.json({ lessonPlans: plans });
    } catch (error) {
      handleRouteError(error, res, next);
    }
  },
);

lessonPlansRouter.get(
  "/overview",
  requirePermission(...LESSON_PLAN_OVERVIEW_PERMISSIONS),
  async (req: AuthedRequest, res, next) => {
    try {
      const authz = getAuthz(req);
      const overview = await listLessonPlansOverview(authz, {
        academicYear: str(req.query.academicYear),
        semester: num(req.query.semester),
        yearOfStudy: num(req.query.yearOfStudy),
        sectionName: str(req.query.sectionName),
        collegeId: num(req.query.collegeId),
        courseId: num(req.query.courseId),
        branchId: num(req.query.branchId),
      });
      res.json(overview);
    } catch (error) {
      handleRouteError(error, res, next);
    }
  },
);

lessonPlansRouter.get(
  "/:id",
  requirePermission(...LESSON_PLAN_VIEW_PERMISSIONS),
  async (req: AuthedRequest, res, next) => {
    try {
      const authz = getAuthz(req);
      const id = num(req.params.id);
      if (!id) {
        res.status(400).json({ message: "Invalid lesson plan id" });
        return;
      }
      const plan = await getFacultyLessonPlanById(authz, id);
      if (!plan) {
        res.status(404).json({ message: "Lesson plan not found" });
        return;
      }
      res.json({ lessonPlan: plan });
    } catch (error) {
      handleRouteError(error, res, next);
    }
  },
);

lessonPlansRouter.post(
  "/",
  requirePermission(...LESSON_PLAN_EDIT_PERMISSIONS),
  async (req: AuthedRequest, res, next) => {
    try {
      const authz = getAuthz(req);
      const body = (req.body ?? {}) as Partial<SaveLessonPlanInput>;
      const subjectId = num(body.subjectId);
      const subjectName = str(body.subjectName);

      if (!subjectId || !subjectName) {
        res.status(400).json({ message: "subjectId and subjectName are required." });
        return;
      }
      if (!Array.isArray(body.units) || body.units.length === 0) {
        res.status(400).json({ message: "At least one unit or experiment is required." });
        return;
      }

      const saved = await saveFacultyLessonPlan(authz, {
        id: num(body.id),
        subjectId,
        subjectCode: body.subjectCode ?? null,
        subjectName,
        collegeId: num(body.collegeId) ?? null,
        courseId: num(body.courseId) ?? null,
        courseName: body.courseName ?? null,
        branchId: num(body.branchId) ?? 0,
        branchName: body.branchName ?? null,
        yearOfStudy: num(body.yearOfStudy) ?? null,
        semesterNumber: num(body.semesterNumber) ?? null,
        sectionName: body.sectionName ?? null,
        batch: body.batch ?? null,
        academicYear: str(body.academicYear) ?? "2026-2027",
        facultyStaffLinkId: num(body.facultyStaffLinkId) ?? null,
        facultyHrmsId: str(body.facultyHrmsId) ?? req.authUser?.hrmsEmployeeId ?? null,
        facultyName: str(body.facultyName) ?? req.authUser?.displayName ?? null,
        planType: body.planType === "experiments" ? "experiments" : "units",
        unitCount: num(body.unitCount) ?? body.units.length,
        status: body.status === "pending_hod" ? "pending_hod" : "draft",
        units: body.units,
      });

      res.status(201).json({ lessonPlan: saved });
    } catch (error) {
      handleRouteError(error, res, next);
    }
  },
);

lessonPlansRouter.post(
  "/:id/review",
  requirePermission(...LESSON_PLAN_OVERVIEW_PERMISSIONS),
  async (req: AuthedRequest, res, next) => {
    try {
      const authz = getAuthz(req);
      const id = num(req.params.id);
      if (!id) {
        res.status(400).json({ message: "Invalid lesson plan id" });
        return;
      }
      const body = (req.body ?? {}) as { action?: string; remarks?: string };
      if (body.action !== "approve" && body.action !== "reject") {
        res.status(400).json({ message: "action must be 'approve' or 'reject'" });
        return;
      }

      const updated = await reviewFacultyLessonPlan(authz, id, {
        action: body.action,
        remarks: str(body.remarks) ?? null,
        reviewerName: req.authUser?.displayName ?? null,
      });
      res.json({ lessonPlan: updated });
    } catch (error) {
      handleRouteError(error, res, next);
    }
  },
);

lessonPlansRouter.delete(
  "/:id",
  requirePermission(...LESSON_PLAN_EDIT_PERMISSIONS),
  async (req: AuthedRequest, res, next) => {
    try {
      const authz = getAuthz(req);
      const id = num(req.params.id);
      if (!id) {
        res.status(400).json({ message: "Invalid lesson plan id" });
        return;
      }
      await deleteFacultyLessonPlan(authz, id);
      res.json({ deleted: true, id });
    } catch (error) {
      handleRouteError(error, res, next);
    }
  },
);
