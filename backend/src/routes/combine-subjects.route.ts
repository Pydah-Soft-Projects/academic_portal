import { Router } from "express";
import type { AuthedRequest } from "../middleware/auth.middleware.js";
import {
  requirePermission,
  scopedFilters,
  statusFromAuthzError,
} from "../authz/require-permission.js";
import {
  createCombinedSubjectGroup,
  deleteCombinedSubjectGroup,
  listCombinedSubjectGroups,
  listSpecialAndCatalogSubjects,
  updateCombinedSubjectGroupFaculty,
  type CombinedSubjectItemPayload,
} from "../services/combine-subjects.service.js";

export const combineSubjectsRouter = Router();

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

combineSubjectsRouter.get(
  "/special-classes",
  requirePermission("combined_timetable.view", "timetable.view"),
  async (_req: AuthedRequest, res, next) => {
    try {
      res.json(await listSpecialAndCatalogSubjects());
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

combineSubjectsRouter.get(
  "/",
  requirePermission("combined_timetable.view", "timetable.view"),
  async (req: AuthedRequest, res, next) => {
    try {
      const scoped = scopedFilters(req, {
        collegeId: num(req.query.collegeId),
        branchId: num(req.query.branchId),
      });
      const data = await listCombinedSubjectGroups({
        collegeId: scoped.collegeId,
        courseId: num(req.query.courseId),
        branchId: scoped.branchId,
      });
      res.json({ data });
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

combineSubjectsRouter.post(
  "/",
  requirePermission(
    "combined_timetable.edit",
    "combined_timetable.publish",
    "timetable.edit",
    "timetable.publish",
  ),
  async (req: AuthedRequest, res, next) => {
    try {
      const body = req.body as {
        groupName?: string;
        collegeId?: number;
        collegeName?: string | null;
        courseId?: number;
        courseName?: string | null;
        branchId?: number;
        branchName?: string | null;
        sectionName?: string | null;
        yearOfStudy?: number | null;
        semesterNumber?: number | null;
        academicYear?: string | null;
        subjects?: CombinedSubjectItemPayload[];
        facultyHrmsId?: string | null;
        facultyName?: string | null;
      };

      const collegeId = num(body.collegeId);
      const courseId = num(body.courseId);
      const branchId = num(body.branchId);
      const subjects = Array.isArray(body.subjects) ? body.subjects : [];

      if (!collegeId || !courseId || !branchId) {
        res.status(400).json({ message: "collegeId, courseId, and branchId are required." });
        return;
      }
      if (subjects.length === 0) {
        res.status(400).json({ message: "Please select at least one special class / subject to combine." });
        return;
      }

      scopedFilters(req, { collegeId, branchId });

      const groupName =
        str(body.groupName) || subjects.map((s) => s.name || s.code).join(" + ");

      const created = await createCombinedSubjectGroup({
        groupName,
        collegeId,
        collegeName: str(body.collegeName) ?? null,
        courseId,
        courseName: str(body.courseName) ?? null,
        branchId,
        branchName: str(body.branchName) ?? null,
        sectionName: typeof body.sectionName === "string" && body.sectionName.trim() ? body.sectionName.trim() : "All",
        yearOfStudy: num(body.yearOfStudy) ?? null,
        semesterNumber: num(body.semesterNumber) ?? null,
        academicYear: str(body.academicYear) ?? "2026-2027",
        subjects,
        facultyHrmsId: str(body.facultyHrmsId) ?? null,
        facultyName: str(body.facultyName) ?? null,
        createdBy: req.authUser?.id ?? null,
      });

      res.status(201).json({ data: created });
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

combineSubjectsRouter.patch(
  "/:id",
  requirePermission(
    "combined_timetable.edit",
    "combined_timetable.publish",
    "timetable.edit",
    "timetable.publish",
  ),
  async (req: AuthedRequest, res, next) => {
    try {
      const id = num(req.params.id);
      if (!id) {
        res.status(400).json({ message: "Invalid id" });
        return;
      }
      const body = req.body as { facultyHrmsId?: string | null; facultyName?: string | null };
      const updated = await updateCombinedSubjectGroupFaculty(id, {
        facultyHrmsId: str(body.facultyHrmsId) ?? null,
        facultyName: str(body.facultyName) ?? null,
      });
      if (!updated) {
        res.status(404).json({ message: "Combined subject group not found" });
        return;
      }
      res.json({ data: updated });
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

combineSubjectsRouter.delete(
  "/:id",
  requirePermission(
    "combined_timetable.edit",
    "combined_timetable.publish",
    "timetable.edit",
    "timetable.publish",
  ),
  async (req: AuthedRequest, res, next) => {
    try {
      const id = num(req.params.id);
      if (!id) {
        res.status(400).json({ message: "Invalid id" });
        return;
      }
      const deleted = await deleteCombinedSubjectGroup(id);
      if (!deleted) {
        res.status(404).json({ message: "Combined subject group not found" });
        return;
      }
      res.json({ success: true });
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
