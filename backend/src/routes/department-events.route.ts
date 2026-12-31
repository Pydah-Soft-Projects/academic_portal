import { Router } from "express";
import multer from "multer";
import type { AuthedRequest } from "../middleware/auth.middleware.js";
import {
  getAuthz,
  requirePermission,
  statusFromAuthzError,
} from "../authz/require-permission.js";
import {
  createDepartmentEvent,
  createDepartmentEventsBulk,
  deleteDepartmentEvent,
  listDepartmentEvents,
  updateDepartmentEvent,
} from "../services/department-events.service.js";

export const departmentEventsRouter = Router();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 50 * 1024 * 1024,
  },
});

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

function parseYearsInput(value: unknown): number[] {
  if (Array.isArray(value)) {
    return value.map(Number).filter((n) => Number.isFinite(n) && n > 0);
  }
  if (typeof value === "string" && value.trim()) {
    try {
      const parsed = JSON.parse(value);
      if (Array.isArray(parsed)) {
        return parsed.map(Number).filter((n) => Number.isFinite(n) && n > 0);
      }
    } catch {
      return value
        .split(",")
        .map((v) => Number(v.trim()))
        .filter((n) => Number.isFinite(n) && n > 0);
    }
  }
  return [];
}

const VIEW_PERMISSIONS = [
  "dashboard.view",
  "timetable.view",
  "my_timetable.view",
  "attendance_calendar.view",
  "faculty.view",
  "lesson_plan.view",
] as const;

const MANAGE_PERMISSIONS = [
  "timetable.edit",
  "timetable.view",
  "attendance_calendar.edit",
  "materials.upload",
  "lesson_plan.edit",
  "settings.edit",
  "faculty.view",
] as const;

departmentEventsRouter.get(
  "/",
  requirePermission(...VIEW_PERMISSIONS),
  async (req: AuthedRequest, res, next) => {
    try {
      const authz = getAuthz(req);
      const events = await listDepartmentEvents(authz, {
        collegeId: num(req.query.collegeId),
        courseId: num(req.query.courseId),
        branchId: num(req.query.branchId),
        year: num(req.query.year),
        month: str(req.query.month),
        search: str(req.query.search),
      });
      res.json({ events });
    } catch (error) {
      const status = statusFromAuthzError(error);
      if (status === 401 || status === 403) {
        res.status(status).json({ message: (error as Error).message || "Forbidden" });
        return;
      }
      next(error);
    }
  },
);

departmentEventsRouter.post(
  "/",
  requirePermission(...MANAGE_PERMISSIONS),
  upload.single("file"),
  async (req: AuthedRequest, res, next) => {
    try {
      const authz = getAuthz(req);
      let targets: Array<{ collegeId: number; courseId?: number | null; branchId: number }> = [];
      if (typeof req.body.targets === "string" && req.body.targets.trim()) {
        try {
          const parsed = JSON.parse(req.body.targets);
          if (Array.isArray(parsed)) {
            targets = parsed
              .map((t: Record<string, unknown>) => ({
                collegeId: Number(t.collegeId),
                courseId: t.courseId != null ? Number(t.courseId) : null,
                branchId: Number(t.branchId),
              }))
              .filter((t) => t.collegeId > 0 && t.branchId > 0);
          }
        } catch {
          // ignore malformed JSON, fall back to single collegeId/branchId
        }
      }

      const filePayload = req.file
        ? {
            originalname: req.file.originalname,
            mimetype: req.file.mimetype,
            size: req.file.size,
            buffer: req.file.buffer,
          }
        : null;

      if (targets.length > 0) {
        const created = await createDepartmentEventsBulk(authz, {
          targets,
          targetYears: parseYearsInput(req.body.targetYears),
          title: String(req.body.title ?? ""),
          description: str(req.body.description) ?? null,
          eventDate: String(req.body.eventDate ?? ""),
          endDate: str(req.body.endDate) ?? null,
          postedByName: req.authUser?.name ?? null,
          file: filePayload,
        });
        res.status(201).json({ event: created[0], events: created });
        return;
      }

      const collegeId = num(req.body.collegeId);
      const branchId = num(req.body.branchId);
      if (!collegeId || !branchId) {
        res.status(400).json({ message: "collegeId and branchId (or targets) are required" });
        return;
      }
      const created = await createDepartmentEvent(authz, {
        collegeId,
        courseId: num(req.body.courseId) ?? null,
        branchId,
        targetYears: parseYearsInput(req.body.targetYears),
        title: String(req.body.title ?? ""),
        description: str(req.body.description) ?? null,
        eventDate: String(req.body.eventDate ?? ""),
        endDate: str(req.body.endDate) ?? null,
        postedByName: req.authUser?.name ?? null,
        file: filePayload,
      });
      res.status(201).json({ event: created });
    } catch (error) {
      const status = statusFromAuthzError(error);
      if (status === 400 || status === 401 || status === 403 || status === 404) {
        res.status(status).json({ message: (error as Error).message });
        return;
      }
      next(error);
    }
  },
);

departmentEventsRouter.put(
  "/:id",
  requirePermission(...MANAGE_PERMISSIONS),
  upload.single("file"),
  async (req: AuthedRequest, res, next) => {
    try {
      const authz = getAuthz(req);
      const id = Number(req.params.id);
      if (!id || Number.isNaN(id)) {
        res.status(400).json({ message: "Invalid event id" });
        return;
      }
      const updated = await updateDepartmentEvent(authz, id, {
        collegeId: num(req.body.collegeId),
        courseId: req.body.courseId !== undefined ? (num(req.body.courseId) ?? null) : undefined,
        branchId: num(req.body.branchId),
        targetYears:
          req.body.targetYears !== undefined ? parseYearsInput(req.body.targetYears) : undefined,
        title: req.body.title !== undefined ? String(req.body.title) : undefined,
        description:
          req.body.description !== undefined ? (str(req.body.description) ?? null) : undefined,
        eventDate: str(req.body.eventDate),
        endDate: req.body.endDate !== undefined ? (str(req.body.endDate) ?? null) : undefined,
        removeFile: req.body.removeFile === "true" || req.body.removeFile === true,
        file: req.file
          ? {
              originalname: req.file.originalname,
              mimetype: req.file.mimetype,
              size: req.file.size,
              buffer: req.file.buffer,
            }
          : null,
      });
      res.json({ event: updated });
    } catch (error) {
      const status = statusFromAuthzError(error);
      if (status === 400 || status === 401 || status === 403 || status === 404) {
        res.status(status).json({ message: (error as Error).message });
        return;
      }
      next(error);
    }
  },
);

departmentEventsRouter.delete(
  "/:id",
  requirePermission(...MANAGE_PERMISSIONS),
  async (req: AuthedRequest, res, next) => {
    try {
      const authz = getAuthz(req);
      const id = Number(req.params.id);
      if (!id || Number.isNaN(id)) {
        res.status(400).json({ message: "Invalid event id" });
        return;
      }
      await deleteDepartmentEvent(authz, id);
      res.json({ ok: true });
    } catch (error) {
      const status = statusFromAuthzError(error);
      if (status === 400 || status === 401 || status === 403 || status === 404) {
        res.status(status).json({ message: (error as Error).message });
        return;
      }
      next(error);
    }
  },
);
