import type { RowDataPacket } from "mysql2";
import { executeAcademic, queryAcademic, queryExam } from "../db/pools.js";

let schemaReady: Promise<void> | null = null;

export async function ensureCombineSubjectsSchema(): Promise<void> {
  if (!schemaReady) {
    schemaReady = (async () => {
      await executeAcademic(`
        CREATE TABLE IF NOT EXISTS ap_combined_subject_groups (
          id BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
          group_name VARCHAR(255) NOT NULL,
          college_id BIGINT UNSIGNED NOT NULL,
          college_name VARCHAR(191) NULL,
          course_id BIGINT UNSIGNED NOT NULL,
          course_name VARCHAR(191) NULL,
          branch_id BIGINT UNSIGNED NOT NULL,
          branch_name VARCHAR(191) NULL,
          section_name VARCHAR(64) NULL,
          year_of_study TINYINT UNSIGNED NULL,
          semester_number TINYINT UNSIGNED NULL,
          academic_year VARCHAR(32) NOT NULL DEFAULT '2026-2027',
          subjects_json JSON NOT NULL,
          faculty_staff_link_id BIGINT UNSIGNED NULL,
          faculty_hrms_id VARCHAR(64) NULL,
          faculty_name VARCHAR(191) NULL,
          created_by BIGINT UNSIGNED NULL,
          created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
          updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
          INDEX idx_csg_scope (college_id, course_id, branch_id, section_name),
          INDEX idx_csg_faculty (faculty_hrms_id)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
      `);
    })().catch((err) => {
      schemaReady = null;
      throw err;
    });
  }
  return schemaReady;
}

export type SpecialSubjectOption = {
  key: string;
  subjectId: number | null;
  code: string;
  name: string;
  type: string;
  isSpecial: boolean;
  source: "preset" | "catalog" | "custom";
};

const SPECIAL_PRESETS: Array<{ code: string; name: string; type: string }> = [
  { code: "CRT", name: "CRT (Campus Recruitment Training)", type: "special" },
  { code: "LIB", name: "Library", type: "special" },
  { code: "GAMES", name: "Games & Sports", type: "special" },
  { code: "SEM", name: "Seminar", type: "special" },
  { code: "MENT", name: "Mentoring", type: "special" },
  { code: "SELF", name: "Self Study", type: "special" },
  { code: "CLUB", name: "Club Activities", type: "special" },
];

function isSpecialCatalogSubject(type: string | null | undefined, name: string, code: string): boolean {
  const t = String(type ?? "").trim().toLowerCase();
  const n = `${name} ${code}`.toLowerCase();
  if (t && t !== "theory" && t !== "lab" && t !== "practical") {
    return true;
  }
  return /\b(special|crt|library|sports|games|seminar|mentoring|self\s*study|club|activity|elective|audit|skill)\b/i.test(
    n,
  );
}

export async function listSpecialAndCatalogSubjects(): Promise<{
  specialClasses: SpecialSubjectOption[];
  allSubjects: SpecialSubjectOption[];
}> {
  let examSubjects: Array<{
    id: number;
    code: string;
    name: string;
    type: string | null;
  }> = [];

  try {
    const rows = await queryExam<
      (RowDataPacket & {
        id: number;
        code: string | null;
        name: string | null;
        type: string | null;
      })[]
    >(
      `
      SELECT id, code, name, type
      FROM subjects
      WHERE status = 'active' OR status IS NULL OR status = ''
      ORDER BY name ASC, code ASC
      LIMIT 1000
      `,
    );
    examSubjects = rows.map((r) => ({
      id: Number(r.id),
      code: String(r.code ?? "").trim(),
      name: String(r.name ?? "").trim(),
      type: r.type ? String(r.type).trim() : "theory",
    }));
  } catch {
    examSubjects = [];
  }

  const catalogOptions: SpecialSubjectOption[] = examSubjects
    .filter((s) => s.name)
    .map((s) => ({
      key: `sub_${s.id}`,
      subjectId: s.id,
      code: s.code || `SUB-${s.id}`,
      name: s.name,
      type: s.type || "theory",
      isSpecial: isSpecialCatalogSubject(s.type, s.name, s.code),
      source: "catalog" as const,
    }));

  const presetOptions: SpecialSubjectOption[] = SPECIAL_PRESETS.map((p) => ({
    key: `preset_${p.code.toLowerCase()}`,
    subjectId: null,
    code: p.code,
    name: p.name,
    type: p.type,
    isSpecial: true,
    source: "preset" as const,
  }));

  const specialFromCatalog = catalogOptions.filter((s) => s.isSpecial);
  // Deduplicate presets vs catalog by lowercased name
  const catalogNames = new Set(specialFromCatalog.map((s) => s.name.toLowerCase()));
  const specialClasses: SpecialSubjectOption[] = [
    ...specialFromCatalog,
    ...presetOptions.filter((p) => !catalogNames.has(p.name.toLowerCase())),
  ];

  return {
    specialClasses,
    allSubjects: [...specialClasses, ...catalogOptions.filter((s) => !s.isSpecial)],
  };
}

export type CombinedSubjectItemPayload = {
  key: string;
  subjectId: number | null;
  code: string;
  name: string;
  type: string;
  isSpecial?: boolean;
};

export type CombinedSubjectGroupRecord = {
  id: number;
  groupName: string;
  collegeId: number;
  collegeName: string | null;
  courseId: number;
  courseName: string | null;
  branchId: number;
  branchName: string | null;
  sectionName: string | null;
  yearOfStudy: number | null;
  semesterNumber: number | null;
  academicYear: string;
  subjects: CombinedSubjectItemPayload[];
  facultyStaffLinkId: number | null;
  facultyHrmsId: string | null;
  facultyName: string | null;
  createdBy: number | null;
  createdAt: string;
  updatedAt: string;
};

type GroupRow = RowDataPacket & {
  id: number;
  group_name: string;
  college_id: number;
  college_name: string | null;
  course_id: number;
  course_name: string | null;
  branch_id: number;
  branch_name: string | null;
  section_name: string | null;
  year_of_study: number | null;
  semester_number: number | null;
  academic_year: string;
  subjects_json: string | CombinedSubjectItemPayload[];
  faculty_staff_link_id: number | null;
  faculty_hrms_id: string | null;
  faculty_name: string | null;
  created_by: number | null;
  created_at: string;
  updated_at: string;
};

function parseSubjectsJson(raw: unknown): CombinedSubjectItemPayload[] {
  if (Array.isArray(raw)) return raw as CombinedSubjectItemPayload[];
  if (typeof raw === "string") {
    try {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }
  return [];
}

function toGroupRecord(row: GroupRow): CombinedSubjectGroupRecord {
  return {
    id: Number(row.id),
    groupName: row.group_name,
    collegeId: Number(row.college_id),
    collegeName: row.college_name ?? null,
    courseId: Number(row.course_id),
    courseName: row.course_name ?? null,
    branchId: Number(row.branch_id),
    branchName: row.branch_name ?? null,
    sectionName: row.section_name ?? null,
    yearOfStudy: row.year_of_study != null ? Number(row.year_of_study) : null,
    semesterNumber: row.semester_number != null ? Number(row.semester_number) : null,
    academicYear: row.academic_year,
    subjects: parseSubjectsJson(row.subjects_json),
    facultyStaffLinkId:
      row.faculty_staff_link_id != null ? Number(row.faculty_staff_link_id) : null,
    facultyHrmsId: row.faculty_hrms_id ?? null,
    facultyName: row.faculty_name ?? null,
    createdBy: row.created_by != null ? Number(row.created_by) : null,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

async function resolveStaffLinkIdByHrms(hrmsId: string | null | undefined): Promise<number | null> {
  if (!hrmsId) return null;
  const rows = await queryAcademic<(RowDataPacket & { id: number })[]>(
    `SELECT id FROM ap_staff_link WHERE hrms_employee_id = ? LIMIT 1`,
    [hrmsId],
  );
  return rows[0]?.id != null ? Number(rows[0].id) : null;
}

export async function listCombinedSubjectGroups(filters: {
  collegeId?: number;
  courseId?: number;
  branchId?: number;
} = {}): Promise<CombinedSubjectGroupRecord[]> {
  await ensureCombineSubjectsSchema();

  const where: string[] = [];
  const params: unknown[] = [];

  if (filters.collegeId) {
    where.push("college_id = ?");
    params.push(filters.collegeId);
  }
  if (filters.courseId) {
    where.push("course_id = ?");
    params.push(filters.courseId);
  }
  if (filters.branchId) {
    where.push("branch_id = ?");
    params.push(filters.branchId);
  }

  const whereSql = where.length > 0 ? `WHERE ${where.join(" AND ")}` : "";
  const rows = await queryAcademic<GroupRow[]>(
    `SELECT * FROM ap_combined_subject_groups ${whereSql} ORDER BY created_at DESC, id DESC`,
    params,
  );
  return rows.map(toGroupRecord);
}

export async function createCombinedSubjectGroup(payload: {
  groupName: string;
  collegeId: number;
  collegeName?: string | null;
  courseId: number;
  courseName?: string | null;
  branchId: number;
  branchName?: string | null;
  sectionName?: string | null;
  yearOfStudy?: number | null;
  semesterNumber?: number | null;
  academicYear?: string | null;
  subjects: CombinedSubjectItemPayload[];
  facultyHrmsId?: string | null;
  facultyName?: string | null;
  createdBy?: number | null;
}): Promise<CombinedSubjectGroupRecord> {
  await ensureCombineSubjectsSchema();

  const staffLinkId = await resolveStaffLinkIdByHrms(payload.facultyHrmsId);

  const result = await executeAcademic(
    `
    INSERT INTO ap_combined_subject_groups (
      group_name,
      college_id,
      college_name,
      course_id,
      course_name,
      branch_id,
      branch_name,
      section_name,
      year_of_study,
      semester_number,
      academic_year,
      subjects_json,
      faculty_staff_link_id,
      faculty_hrms_id,
      faculty_name,
      created_by
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `,
    [
      payload.groupName,
      payload.collegeId,
      payload.collegeName ?? null,
      payload.courseId,
      payload.courseName ?? null,
      payload.branchId,
      payload.branchName ?? null,
      payload.sectionName ?? null,
      payload.yearOfStudy ?? null,
      payload.semesterNumber ?? null,
      payload.academicYear || "2026-2027",
      JSON.stringify(payload.subjects),
      staffLinkId,
      payload.facultyHrmsId ?? null,
      payload.facultyName ?? null,
      payload.createdBy ?? null,
    ],
  );

  const rows = await queryAcademic<GroupRow[]>(
    `SELECT * FROM ap_combined_subject_groups WHERE id = ? LIMIT 1`,
    [result.insertId],
  );
  return toGroupRecord(rows[0]);
}

export async function updateCombinedSubjectGroupFaculty(
  id: number,
  payload: {
    facultyHrmsId: string | null;
    facultyName: string | null;
  },
): Promise<CombinedSubjectGroupRecord | null> {
  await ensureCombineSubjectsSchema();
  const staffLinkId = await resolveStaffLinkIdByHrms(payload.facultyHrmsId);

  await executeAcademic(
    `
    UPDATE ap_combined_subject_groups
    SET faculty_staff_link_id = ?, faculty_hrms_id = ?, faculty_name = ?
    WHERE id = ?
    `,
    [staffLinkId, payload.facultyHrmsId, payload.facultyName, id],
  );

  const rows = await queryAcademic<GroupRow[]>(
    `SELECT * FROM ap_combined_subject_groups WHERE id = ? LIMIT 1`,
    [id],
  );
  return rows[0] ? toGroupRecord(rows[0]) : null;
}

export async function deleteCombinedSubjectGroup(id: number): Promise<boolean> {
  await ensureCombineSubjectsSchema();
  const result = await executeAcademic(
    `DELETE FROM ap_combined_subject_groups WHERE id = ?`,
    [id],
  );
  return result.affectedRows > 0;
}
