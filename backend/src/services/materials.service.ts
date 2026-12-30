import path from "node:path";
import type { RowDataPacket } from "mysql2";
import { executeAcademic, queryAcademic } from "../db/pools.js";
import type { AuthzContext } from "../authz/authorization.service.js";
import { resolveStaffLinkIdForUser } from "../authz/faculty-self-scope.js";
import {
  deleteFileFromS3,
  getMaterialSignedUrl,
  uploadFileToS3,
} from "./s3.service.js";

let materialsSchemaReady: Promise<void> | null = null;

export async function ensureMaterialsSchema(): Promise<void> {
  if (!materialsSchemaReady) {
    materialsSchemaReady = (async () => {
      await executeAcademic(`
        CREATE TABLE IF NOT EXISTS ap_subject_materials (
          id BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
          faculty_staff_link_id BIGINT UNSIGNED NULL,
          faculty_user_id BIGINT UNSIGNED NOT NULL,
          faculty_hrms_id VARCHAR(64) NULL,
          faculty_name VARCHAR(191) NULL,
          subject_id BIGINT UNSIGNED NOT NULL,
          subject_code VARCHAR(64) NULL,
          subject_name VARCHAR(255) NOT NULL,
          college_id BIGINT UNSIGNED NULL,
          course_id BIGINT UNSIGNED NULL,
          course_name VARCHAR(128) NULL,
          branch_id BIGINT UNSIGNED NOT NULL,
          branch_name VARCHAR(128) NULL,
          year_of_study TINYINT UNSIGNED NULL,
          semester_number TINYINT UNSIGNED NULL,
          section_name VARCHAR(64) NULL,
          batch VARCHAR(64) NULL,
          academic_year VARCHAR(32) NOT NULL DEFAULT '2026-2027',
          title VARCHAR(255) NOT NULL,
          description TEXT NULL,
          file_name VARCHAR(255) NOT NULL,
          mime_type VARCHAR(191) NOT NULL,
          file_size BIGINT UNSIGNED NOT NULL,
          s3_bucket VARCHAR(128) NOT NULL,
          s3_key VARCHAR(512) NOT NULL,
          s3_url VARCHAR(1024) NULL,
          created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
          updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
          INDEX idx_materials_faculty_user (faculty_user_id),
          INDEX idx_materials_faculty_staff (faculty_staff_link_id),
          INDEX idx_materials_subject_class (subject_id, branch_id, year_of_study, semester_number, section_name, academic_year)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
      `);
    })().catch((err) => {
      materialsSchemaReady = null;
      throw err;
    });
  }
  return materialsSchemaReady;
}

type MaterialRow = RowDataPacket & {
  id: number;
  faculty_staff_link_id: number | null;
  faculty_user_id: number;
  faculty_hrms_id: string | null;
  faculty_name: string | null;
  subject_id: number;
  subject_code: string | null;
  subject_name: string;
  college_id: number | null;
  course_id: number | null;
  course_name: string | null;
  branch_id: number;
  branch_name: string | null;
  year_of_study: number | null;
  semester_number: number | null;
  section_name: string | null;
  batch: string | null;
  academic_year: string;
  title: string;
  description: string | null;
  file_name: string;
  mime_type: string;
  file_size: number;
  s3_bucket: string;
  s3_key: string;
  s3_url: string | null;
  created_at: string;
  updated_at: string;
};

export type MaterialRecord = {
  id: number;
  facultyStaffLinkId: number | null;
  facultyUserId: number;
  facultyHrmsId: string | null;
  facultyName: string | null;
  subjectId: number;
  subjectCode: string | null;
  subjectName: string;
  collegeId: number | null;
  courseId: number | null;
  courseName: string | null;
  branchId: number;
  branchName: string | null;
  yearOfStudy: number | null;
  semesterNumber: number | null;
  sectionName: string | null;
  batch: string | null;
  academicYear: string;
  title: string;
  description: string | null;
  fileName: string;
  mimeType: string;
  fileSize: number;
  s3Bucket: string;
  s3Key: string;
  fileUrl: string;
  downloadUrl: string;
  createdAt: string;
  updatedAt: string;
};

async function toMaterialRecord(row: MaterialRow): Promise<MaterialRecord> {
  let fileUrl = row.s3_url || "";
  let downloadUrl = row.s3_url || "";
  try {
    fileUrl = await getMaterialSignedUrl({
      key: row.s3_key,
      bucket: row.s3_bucket,
      fileName: row.file_name,
      download: false,
    });
    downloadUrl = await getMaterialSignedUrl({
      key: row.s3_key,
      bucket: row.s3_bucket,
      fileName: row.file_name,
      download: true,
    });
  } catch {
    // Fallback to stored s3_url if signing fails
  }

  return {
    id: Number(row.id),
    facultyStaffLinkId: row.faculty_staff_link_id != null ? Number(row.faculty_staff_link_id) : null,
    facultyUserId: Number(row.faculty_user_id),
    facultyHrmsId: row.faculty_hrms_id ?? null,
    facultyName: row.faculty_name ?? null,
    subjectId: Number(row.subject_id),
    subjectCode: row.subject_code ?? null,
    subjectName: row.subject_name,
    collegeId: row.college_id != null ? Number(row.college_id) : null,
    courseId: row.course_id != null ? Number(row.course_id) : null,
    courseName: row.course_name ?? null,
    branchId: Number(row.branch_id),
    branchName: row.branch_name ?? null,
    yearOfStudy: row.year_of_study != null ? Number(row.year_of_study) : null,
    semesterNumber: row.semester_number != null ? Number(row.semester_number) : null,
    sectionName: row.section_name ?? null,
    batch: row.batch ?? null,
    academicYear: row.academic_year,
    title: row.title,
    description: row.description ?? null,
    fileName: row.file_name,
    mimeType: row.mime_type,
    fileSize: Number(row.file_size),
    s3Bucket: row.s3_bucket,
    s3Key: row.s3_key,
    fileUrl,
    downloadUrl,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

async function getAssignedSubjectIdsForStaff(staffLinkId: number | null): Promise<number[]> {
  if (!staffLinkId) return [];
  const rows = await queryAcademic<(RowDataPacket & { subject_id: number })[]>(
    `
    SELECT DISTINCT te.subject_id
    FROM ap_timetable_entries te
    INNER JOIN ap_timetable_plans tp ON tp.id = te.plan_id
    WHERE te.faculty_staff_link_id = ?
      AND te.subject_id IS NOT NULL
      AND tp.status = 'published'
      AND COALESCE(tp.is_sandbox, 0) = 0
    `,
    [staffLinkId],
  );
  return rows.map((r) => Number(r.subject_id)).filter((id) => Number.isFinite(id) && id > 0);
}

export async function listFacultyMaterials(
  authz: AuthzContext,
  filters: {
    subjectId?: number;
    academicYear?: string;
  } = {},
): Promise<MaterialRecord[]> {
  await ensureMaterialsSchema();

  const staffLinkId = await resolveStaffLinkIdForUser(authz.userId);
  const isAdmin = authz.roles.some((r) =>
    ["super_admin", "principal", "vice_principal", "hod"].includes(r.roleKey),
  );

  const where: string[] = [];
  const params: unknown[] = [];

  if (!isAdmin) {
    const assignedSubjectIds = await getAssignedSubjectIdsForStaff(staffLinkId);
    if (assignedSubjectIds.length > 0) {
      const placeholders = assignedSubjectIds.map(() => "?").join(",");
      if (staffLinkId != null) {
        where.push(`(faculty_user_id = ? OR faculty_staff_link_id = ? OR subject_id IN (${placeholders}))`);
        params.push(authz.userId, staffLinkId, ...assignedSubjectIds);
      } else {
        where.push(`(faculty_user_id = ? OR subject_id IN (${placeholders}))`);
        params.push(authz.userId, ...assignedSubjectIds);
      }
    } else if (staffLinkId != null) {
      where.push("(faculty_user_id = ? OR faculty_staff_link_id = ?)");
      params.push(authz.userId, staffLinkId);
    } else {
      where.push("faculty_user_id = ?");
      params.push(authz.userId);
    }
  }

  if (filters.subjectId) {
    where.push("subject_id = ?");
    params.push(filters.subjectId);
  }
  if (filters.academicYear && filters.academicYear !== "all") {
    where.push("academic_year = ?");
    params.push(filters.academicYear);
  }

  const whereClause = where.length > 0 ? `WHERE ${where.join(" AND ")}` : "";

  const sql = `
    SELECT *
    FROM ap_subject_materials
    ${whereClause}
    ORDER BY created_at DESC, id DESC
  `;

  const rows = await queryAcademic<MaterialRow[]>(sql, params);
  return Promise.all(rows.map(toMaterialRecord));
}

function sanitizeFileName(name: string): string {
  const base = name.trim().replace(/[^a-zA-Z0-9._-]+/g, "_");
  return base || "material";
}

export async function uploadFacultyMaterial(
  authz: AuthzContext,
  user: { name?: string | null; hrmsEmployeeId?: string | null },
  payload: {
    subjectId: number;
    subjectCode?: string | null;
    subjectName: string;
    collegeId?: number | null;
    courseId?: number | null;
    courseName?: string | null;
    branchId: number;
    branchName?: string | null;
    yearOfStudy?: number | null;
    semesterNumber?: number | null;
    sectionName?: string | null;
    batch?: string | null;
    academicYear?: string | null;
    title: string;
    description?: string | null;
  },
  file: {
    originalname: string;
    mimetype: string;
    size: number;
    buffer: Buffer;
  },
): Promise<MaterialRecord> {
  await ensureMaterialsSchema();

  const staffLinkId = await resolveStaffLinkIdForUser(authz.userId);
  const academicYear = (payload.academicYear || "2026-2027").trim();
  const cleanTitle = payload.title.trim();
  const origExt = path.extname(file.originalname || "").trim();
  const renamedFileName =
    origExt && !cleanTitle.toLowerCase().endsWith(origExt.toLowerCase())
      ? `${cleanTitle}${origExt}`
      : cleanTitle;
  const safeName = sanitizeFileName(renamedFileName);
  const uniquePrefix = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const s3Key = `academic-portal/materials/${academicYear}/${payload.subjectId}/${payload.branchId}/${uniquePrefix}_${safeName}`;

  const uploaded = await uploadFileToS3({
    key: s3Key,
    body: file.buffer,
    contentType: file.mimetype || "application/octet-stream",
  });

  const result = await executeAcademic(
    `
      INSERT INTO ap_subject_materials (
        faculty_staff_link_id,
        faculty_user_id,
        faculty_hrms_id,
        faculty_name,
        subject_id,
        subject_code,
        subject_name,
        college_id,
        course_id,
        course_name,
        branch_id,
        branch_name,
        year_of_study,
        semester_number,
        section_name,
        batch,
        academic_year,
        title,
        description,
        file_name,
        mime_type,
        file_size,
        s3_bucket,
        s3_key,
        s3_url
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `,
    [
      staffLinkId,
      authz.userId,
      user.hrmsEmployeeId ?? null,
      user.name ?? null,
      payload.subjectId,
      payload.subjectCode ?? null,
      payload.subjectName,
      payload.collegeId ?? null,
      payload.courseId ?? null,
      payload.courseName ?? null,
      payload.branchId,
      payload.branchName ?? null,
      payload.yearOfStudy ?? null,
      payload.semesterNumber ?? null,
      payload.sectionName ?? null,
      payload.batch ?? null,
      academicYear,
      cleanTitle,
      payload.description ?? null,
      renamedFileName,
      file.mimetype || "application/octet-stream",
      file.size,
      uploaded.bucket,
      uploaded.key,
      uploaded.url,
    ],
  );

  const rows = await queryAcademic<MaterialRow[]>(
    `SELECT * FROM ap_subject_materials WHERE id = ? LIMIT 1`,
    [result.insertId],
  );

  return toMaterialRecord(rows[0]);
}

export async function getMaterialSignedDownload(
  authz: AuthzContext,
  materialId: number,
  download = false,
): Promise<{ url: string; fileName: string; mimeType: string } | null> {
  await ensureMaterialsSchema();

  const rows = await queryAcademic<MaterialRow[]>(
    `SELECT * FROM ap_subject_materials WHERE id = ? LIMIT 1`,
    [materialId],
  );
  const row = rows[0];
  if (!row) return null;

  const staffLinkId = await resolveStaffLinkIdForUser(authz.userId);
  const isOwner =
    Number(row.faculty_user_id) === authz.userId ||
    (staffLinkId != null && Number(row.faculty_staff_link_id) === staffLinkId);
  const isAdmin = authz.roles.some((r) =>
    ["super_admin", "principal", "vice_principal", "hod"].includes(r.roleKey),
  );
  const assignedSubjectIds = isOwner || isAdmin ? [] : await getAssignedSubjectIdsForStaff(staffLinkId);
  const hasSubject = assignedSubjectIds.includes(Number(row.subject_id));

  if (!isOwner && !isAdmin && !hasSubject) {
    throw Object.assign(new Error("Forbidden"), { status: 403 });
  }

  const url = await getMaterialSignedUrl({
    key: row.s3_key,
    bucket: row.s3_bucket,
    fileName: row.file_name,
    download,
  });

  return {
    url,
    fileName: row.file_name,
    mimeType: row.mime_type,
  };
}

export async function deleteFacultyMaterial(
  authz: AuthzContext,
  materialId: number,
): Promise<boolean> {
  await ensureMaterialsSchema();

  const rows = await queryAcademic<MaterialRow[]>(
    `SELECT * FROM ap_subject_materials WHERE id = ? LIMIT 1`,
    [materialId],
  );
  const row = rows[0];
  if (!row) return false;

  const staffLinkId = await resolveStaffLinkIdForUser(authz.userId);
  const isOwner =
    Number(row.faculty_user_id) === authz.userId ||
    (staffLinkId != null && Number(row.faculty_staff_link_id) === staffLinkId);
  const isAdmin = authz.roles.some((r) => r.roleKey === "super_admin");

  if (!isOwner && !isAdmin) {
    throw Object.assign(new Error("Forbidden"), { status: 403 });
  }

  await deleteFileFromS3({ key: row.s3_key, bucket: row.s3_bucket });
  await executeAcademic(`DELETE FROM ap_subject_materials WHERE id = ?`, [materialId]);
  return true;
}
