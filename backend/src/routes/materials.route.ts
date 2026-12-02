import { Router } from "express";
import multer from "multer";
import type { AuthedRequest } from "../middleware/auth.middleware.js";
import {
  getAuthz,
  requirePermission,
  statusFromAuthzError,
} from "../authz/require-permission.js";
import {
  deleteFacultyMaterial,
  getMaterialSignedDownload,
  listFacultyMaterials,
  uploadFacultyMaterial,
} from "../services/materials.service.js";

export const materialsRouter = Router();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 50 * 1024 * 1024, // 50 MB max per material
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

const MATERIAL_VIEW_PERMISSIONS = [
  "materials.view",
  "materials.upload",
] as const;

const MATERIAL_UPLOAD_PERMISSIONS = [
  "materials.upload",
] as const;

/**
 * GET /api/materials
 * List materials uploaded by the logged-in faculty (with signed S3 URLs for fetching).
 */
materialsRouter.get(
  "/",
  requirePermission(...MATERIAL_VIEW_PERMISSIONS),
  async (req: AuthedRequest, res, next) => {
    try {
      const authz = getAuthz(req);
      const data = await listFacultyMaterials(authz, {
        subjectId: num(req.query.subjectId),
        branchId: num(req.query.branchId),
        yearOfStudy: num(req.query.yearOfStudy ?? req.query.year),
        semesterNumber: num(req.query.semesterNumber ?? req.query.semester),
        sectionName: str(req.query.sectionName ?? req.query.section),
        academicYear: str(req.query.academicYear),
      });
      res.json({ materials: data });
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

/**
 * POST /api/materials/upload
 * Upload a subject/class material file (any format) to S3 and record metadata.
 */
materialsRouter.post(
  "/upload",
  requirePermission(...MATERIAL_UPLOAD_PERMISSIONS),
  upload.single("file"),
  async (req: AuthedRequest, res, next) => {
    try {
      const authz = getAuthz(req);
      const file = req.file;
      if (!file) {
        res.status(400).json({ message: "File is required (multipart field 'file')." });
        return;
      }

      const subjectId = num(req.body.subjectId);
      const branchId = num(req.body.branchId);
      const subjectName = str(req.body.subjectName);
      const title = str(req.body.title) || file.originalname;

      if (!subjectId || !branchId || !subjectName) {
        res.status(400).json({
          message: "subjectId, subjectName, and branchId are required.",
        });
        return;
      }

      const created = await uploadFacultyMaterial(
        authz,
        {
          name: req.authUser?.name ?? null,
          hrmsEmployeeId: req.authUser?.hrmsEmployeeId ?? null,
        },
        {
          subjectId,
          subjectCode: str(req.body.subjectCode) ?? null,
          subjectName,
          collegeId: num(req.body.collegeId) ?? null,
          courseId: num(req.body.courseId) ?? null,
          courseName: str(req.body.courseName) ?? null,
          branchId,
          branchName: str(req.body.branchName) ?? null,
          yearOfStudy: num(req.body.yearOfStudy) ?? null,
          semesterNumber: num(req.body.semesterNumber) ?? null,
          sectionName: str(req.body.sectionName) ?? null,
          batch: str(req.body.batch) ?? null,
          academicYear: str(req.body.academicYear) ?? "2026-2027",
          title,
          description: str(req.body.description) ?? null,
        },
        file,
      );

      res.status(201).json({ material: created });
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

/**
 * GET /api/materials/:id/download
 * Fetch a fresh signed S3 URL (or redirect with ?redirect=true) for a stored material.
 */
materialsRouter.get(
  "/:id/download",
  requirePermission(...MATERIAL_VIEW_PERMISSIONS),
  async (req: AuthedRequest, res, next) => {
    try {
      const authz = getAuthz(req);
      const id = num(req.params.id);
      if (!id) {
        res.status(400).json({ message: "Invalid material id" });
        return;
      }
      const download = req.query.download === "1" || req.query.download === "true";
      const result = await getMaterialSignedDownload(authz, id, download);
      if (!result) {
        res.status(404).json({ message: "Material not found" });
        return;
      }
      if (req.query.redirect === "1" || req.query.redirect === "true") {
        res.redirect(result.url);
        return;
      }
      res.json(result);
    } catch (error: any) {
      if (error?.status === 403) {
        res.status(403).json({ message: error.message || "Forbidden" });
        return;
      }
      const status = statusFromAuthzError(error);
      if (status === 401 || status === 403) {
        res.status(status).json({ message: (error as Error).message || "Forbidden" });
        return;
      }
      next(error);
    }
  },
);

/**
 * DELETE /api/materials/:id
 * Delete a material from S3 and the database.
 */
materialsRouter.delete(
  "/:id",
  requirePermission(...MATERIAL_UPLOAD_PERMISSIONS),
  async (req: AuthedRequest, res, next) => {
    try {
      const authz = getAuthz(req);
      const id = num(req.params.id);
      if (!id) {
        res.status(400).json({ message: "Invalid material id" });
        return;
      }
      const deleted = await deleteFacultyMaterial(authz, id);
      if (!deleted) {
        res.status(404).json({ message: "Material not found" });
        return;
      }
      res.json({ success: true });
    } catch (error: any) {
      if (error?.status === 403) {
        res.status(403).json({ message: error.message || "Forbidden" });
        return;
      }
      const status = statusFromAuthzError(error);
      if (status === 401 || status === 403) {
        res.status(status).json({ message: (error as Error).message || "Forbidden" });
        return;
      }
      next(error);
    }
  },
);
