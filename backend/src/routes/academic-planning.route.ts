import { Router } from "express";
import type { AuthedRequest } from "../middleware/auth.middleware.js";
import {
  requirePermission,
  scopedFilters,
  statusFromAuthzError,
} from "../authz/require-permission.js";
import {
  createAcademicPlanningEvent,
  deleteAcademicPlanningEvent,
  listAcademicPlanningEvents,
  resolvePlanningSemesterWindow,
  updateAcademicPlanningEvent,
} from "../services/academic-planning.service.js";
import { writeAuditLog } from "../services/audit.service.js";

export const academicPlanningRouter = Router();

function requiredNumber(value: unknown, label: string): number {
  const n = Number(value);
  if (!Number.isFinite(n)) {
    throw Object.assign(new Error(`${label} is required`), { status: 400 });
  }
  return n;
}

function optionalNumber(value: unknown): number | undefined {
  if (value == null || value === "" || value === "all") return undefined;
  const n = Number(value);
  return Number.isFinite(n) ? n : undefined;
}

function optionalString(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  if (!trimmed || trimmed === "all") return undefined;
  return trimmed;
}

academicPlanningRouter.get(
  "/",
  requirePermission("attendance_calendar.view", "semester_dates.view"),
  async (req: AuthedRequest, res, next) => {
    try {
      const academicYearLabel = optionalString(req.query.academicYear) ?? "";
      if (!academicYearLabel) {
        res.status(400).json({ message: "academicYear is required" });
        return;
      }
      const academicYearId = optionalNumber(req.query.academicYearId);
      const collegeId = optionalNumber(req.query.collegeId);
      scopedFilters(req, { collegeId });
      const courseId = requiredNumber(req.query.courseId, "courseId");
      const yearOfStudy = requiredNumber(req.query.yearOfStudy, "yearOfStudy");
      const semesterNumber = requiredNumber(
        req.query.semesterNumber,
        "semesterNumber",
      );
      const batch = optionalString(req.query.batch) ?? null;

      const [semester, events] = await Promise.all([
        resolvePlanningSemesterWindow({
          academicYearLabel,
          academicYearId,
          collegeId,
          courseId,
          yearOfStudy,
          semesterNumber,
          batch,
        }),
        listAcademicPlanningEvents({
          academicYearLabel,
          collegeId,
          courseId,
          yearOfStudy,
          semesterNumber,
        }),
      ]);

      res.json({
        semester,
        events,
      });
    } catch (error) {
      const status = statusFromAuthzError(error);
      if (status === 400 || status === 401 || status === 403 || status === 404) {
        res
          .status(status)
          .json({ message: (error as Error).message || "Forbidden" });
        return;
      }
      next(error);
    }
  },
);

academicPlanningRouter.post(
  "/events",
  requirePermission("attendance_calendar.edit", "semester_dates.edit"),
  async (req: AuthedRequest, res, next) => {
    try {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const collegeId = optionalNumber(body.collegeId) ?? null;
      scopedFilters(req, { collegeId: collegeId ?? undefined });

      const created = await createAcademicPlanningEvent({
        academicYearId: optionalNumber(body.academicYearId) ?? null,
        academicYearLabel: String(body.academicYearLabel ?? body.academicYear ?? ""),
        collegeId,
        courseId: requiredNumber(body.courseId, "courseId"),
        yearOfStudy: requiredNumber(body.yearOfStudy, "yearOfStudy"),
        semesterNumber: requiredNumber(body.semesterNumber, "semesterNumber"),
        batch: optionalString(body.batch) ?? null,
        eventType: String(body.eventType ?? "college_event"),
        title: String(body.title ?? ""),
        description:
          typeof body.description === "string" ? body.description : null,
        startDate: String(body.startDate ?? ""),
        endDate: String(body.endDate ?? ""),
        actorUserId: req.authUser?.id ?? null,
      });

      await writeAuditLog({
        actorUserId: req.authUser!.id,
        action: "academic_planning.event_created",
        entityType: "ap_academic_planning_events",
        entityId: created.id,
        newValue: created,
        ipAddress: req.ip,
      });

      res.status(201).json({ data: created });
    } catch (error) {
      const status = statusFromAuthzError(error);
      if (status === 400 || status === 401 || status === 403 || status === 404) {
        res
          .status(status)
          .json({ message: (error as Error).message || "Forbidden" });
        return;
      }
      next(error);
    }
  },
);

academicPlanningRouter.put(
  "/events/:id",
  requirePermission("attendance_calendar.edit", "semester_dates.edit"),
  async (req: AuthedRequest, res, next) => {
    try {
      const eventId = requiredNumber(req.params.id, "id");
      const body = (req.body ?? {}) as Record<string, unknown>;
      const updated = await updateAcademicPlanningEvent(eventId, {
        eventType: String(body.eventType ?? "college_event"),
        title: String(body.title ?? ""),
        description:
          typeof body.description === "string" ? body.description : null,
        startDate: String(body.startDate ?? ""),
        endDate: String(body.endDate ?? ""),
        actorUserId: req.authUser?.id ?? null,
      });

      await writeAuditLog({
        actorUserId: req.authUser!.id,
        action: "academic_planning.event_updated",
        entityType: "ap_academic_planning_events",
        entityId: updated.id,
        newValue: updated,
        ipAddress: req.ip,
      });

      res.json({ data: updated });
    } catch (error) {
      const status = statusFromAuthzError(error);
      if (status === 400 || status === 401 || status === 403 || status === 404) {
        res
          .status(status)
          .json({ message: (error as Error).message || "Forbidden" });
        return;
      }
      next(error);
    }
  },
);

academicPlanningRouter.delete(
  "/events/:id",
  requirePermission("attendance_calendar.edit", "semester_dates.edit"),
  async (req: AuthedRequest, res, next) => {
    try {
      const eventId = requiredNumber(req.params.id, "id");
      await deleteAcademicPlanningEvent(eventId);

      await writeAuditLog({
        actorUserId: req.authUser!.id,
        action: "academic_planning.event_deleted",
        entityType: "ap_academic_planning_events",
        entityId: eventId,
        ipAddress: req.ip,
      });

      res.json({ deleted: true, id: eventId });
    } catch (error) {
      const status = statusFromAuthzError(error);
      if (status === 400 || status === 401 || status === 403 || status === 404) {
        res
          .status(status)
          .json({ message: (error as Error).message || "Forbidden" });
        return;
      }
      next(error);
    }
  },
);
