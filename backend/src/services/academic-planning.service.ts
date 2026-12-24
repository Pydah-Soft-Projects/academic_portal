import type { RowDataPacket } from "mysql2";
import { executeAcademic, queryAcademic, queryStudent } from "../db/pools.js";

export type AcademicPlanningEventType =
  | "holiday"
  | "exam"
  | "college_event"
  | "other";

export type AcademicPlanningEvent = {
  id: number;
  academicYearId: number | null;
  academicYearLabel: string;
  collegeId: number | null;
  courseId: number;
  yearOfStudy: number;
  semesterNumber: number;
  batch: string | null;
  eventType: AcademicPlanningEventType;
  title: string;
  description: string | null;
  startDate: string;
  endDate: string;
  createdBy: number | null;
  updatedBy: number | null;
  createdAt: string;
  updatedAt: string;
};

export type AcademicPlanningSemesterInfo = {
  found: boolean;
  source: "student_database.semesters";
  semesterId: number | null;
  academicYearId: number | null;
  academicYearLabel: string | null;
  collegeId: number | null;
  courseId: number;
  courseName: string | null;
  yearOfStudy: number;
  semesterNumber: number;
  batch: string | null;
  startDate: string | null;
  endDate: string | null;
  message?: string;
};

type SemesterWindowRow = RowDataPacket & {
  id: number;
  college_id: number | null;
  course_id: number;
  course_name: string | null;
  academic_year_id: number | null;
  year_label: string | null;
  year_of_study: number;
  semester_number: number;
  batch: string | null;
  start_date: string | null;
  end_date: string | null;
};

type PlanningEventRow = RowDataPacket & {
  id: number;
  academic_year_id: number | null;
  academic_year_label: string;
  college_id: number | null;
  course_id: number;
  year_of_study: number;
  semester_number: number;
  batch: string | null;
  event_type: string;
  title: string;
  description: string | null;
  start_date: string;
  end_date: string;
  created_by: number | null;
  updated_by: number | null;
  created_at: string;
  updated_at: string;
};

const VALID_EVENT_TYPES = new Set<AcademicPlanningEventType>([
  "holiday",
  "exam",
  "college_event",
  "other",
]);

let schemaEnsured = false;

export async function ensureAcademicPlanningSchema(): Promise<void> {
  if (schemaEnsured) return;
  await executeAcademic(`
    CREATE TABLE IF NOT EXISTS ap_academic_planning_events (
      id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
      academic_year_id BIGINT UNSIGNED NULL,
      academic_year_label VARCHAR(32) NOT NULL,
      college_id BIGINT UNSIGNED NULL,
      course_id BIGINT UNSIGNED NOT NULL,
      year_of_study INT NOT NULL,
      semester_number INT NOT NULL,
      batch VARCHAR(64) NULL,
      event_type VARCHAR(32) NOT NULL DEFAULT 'college_event',
      title VARCHAR(255) NOT NULL,
      description TEXT NULL,
      start_date DATE NOT NULL,
      end_date DATE NOT NULL,
      created_by BIGINT UNSIGNED NULL,
      updated_by BIGINT UNSIGNED NULL,
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      PRIMARY KEY (id),
      KEY idx_ap_planning_scope (academic_year_label, course_id, year_of_study, semester_number),
      KEY idx_ap_planning_dates (start_date, end_date)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);
  schemaEnsured = true;
}

function normalizeEventType(raw: unknown): AcademicPlanningEventType {
  const value = String(raw ?? "")
    .trim()
    .toLowerCase() as AcademicPlanningEventType;
  if (VALID_EVENT_TYPES.has(value)) return value;
  return "other";
}

function normalizeIsoDate(raw: unknown, label: string): string {
  const text = String(raw ?? "").trim().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) {
    throw Object.assign(new Error(`${label} must be in YYYY-MM-DD format`), {
      status: 400,
    });
  }
  return text;
}

function mapPlanningEvent(row: PlanningEventRow): AcademicPlanningEvent {
  return {
    id: Number(row.id),
    academicYearId: row.academic_year_id != null ? Number(row.academic_year_id) : null,
    academicYearLabel: String(row.academic_year_label),
    collegeId: row.college_id != null ? Number(row.college_id) : null,
    courseId: Number(row.course_id),
    yearOfStudy: Number(row.year_of_study),
    semesterNumber: Number(row.semester_number),
    batch: row.batch ?? null,
    eventType: normalizeEventType(row.event_type),
    title: String(row.title),
    description: row.description ?? null,
    startDate: String(row.start_date).slice(0, 10),
    endDate: String(row.end_date).slice(0, 10),
    createdBy: row.created_by != null ? Number(row.created_by) : null,
    updatedBy: row.updated_by != null ? Number(row.updated_by) : null,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

/**
 * Fetch semester start and end dates from SDMS (`student_database.semesters`)
 * matched by Academic Year, Course, Course Year, and Semester (and optional College/Batch).
 */
export async function resolvePlanningSemesterWindow(input: {
  academicYearLabel: string;
  academicYearId?: number | null;
  collegeId?: number | null;
  courseId: number;
  yearOfStudy: number;
  semesterNumber: number;
  batch?: string | null;
}): Promise<AcademicPlanningSemesterInfo> {
  const ayLabel = input.academicYearLabel.trim();
  const batch = input.batch?.trim() || null;

  const courseRows = await queryStudent<(RowDataPacket & { id: number; name: string; college_id: number })[]>(
    `SELECT id, name, college_id FROM courses WHERE id = ? LIMIT 1`,
    [input.courseId],
  );
  const course = courseRows[0];
  const effectiveCollegeId = input.collegeId ?? (course ? Number(course.college_id) : null);

  const rows = await queryStudent<SemesterWindowRow[]>(
    `
    SELECT
      sem.id,
      sem.college_id,
      sem.course_id,
      c.name AS course_name,
      sem.academic_year_id,
      ay.year_label,
      sem.year_of_study,
      sem.semester_number,
      sem.batch,
      DATE_FORMAT(sem.start_date, '%Y-%m-%d') AS start_date,
      DATE_FORMAT(sem.end_date, '%Y-%m-%d') AS end_date
    FROM semesters sem
    LEFT JOIN academic_years ay ON ay.id = sem.academic_year_id
    LEFT JOIN courses c ON c.id = sem.course_id
    WHERE sem.course_id = ?
      AND sem.year_of_study = ?
      AND sem.semester_number = ?
      AND sem.start_date IS NOT NULL
      AND sem.end_date IS NOT NULL
      AND (
        (? <> '' AND TRIM(COALESCE(ay.year_label, '')) COLLATE utf8mb4_unicode_ci = ? COLLATE utf8mb4_unicode_ci)
        OR (? IS NOT NULL AND sem.academic_year_id = ?)
      )
      AND (? IS NULL OR sem.college_id IS NULL OR sem.college_id = ?)
      AND (
        ? IS NULL
        OR sem.batch IS NULL
        OR TRIM(COALESCE(sem.batch, '')) = ''
        OR TRIM(COALESCE(sem.batch, '')) COLLATE utf8mb4_unicode_ci = TRIM(?) COLLATE utf8mb4_unicode_ci
      )
    ORDER BY
      (sem.college_id <=> ?) DESC,
      (CASE WHEN ? IS NOT NULL AND TRIM(COALESCE(sem.batch, '')) COLLATE utf8mb4_unicode_ci = TRIM(?) COLLATE utf8mb4_unicode_ci THEN 1 ELSE 0 END) DESC,
      sem.updated_at DESC
    LIMIT 1
    `,
    [
      input.courseId,
      input.yearOfStudy,
      input.semesterNumber,
      ayLabel,
      ayLabel,
      input.academicYearId ?? null,
      input.academicYearId ?? null,
      effectiveCollegeId,
      effectiveCollegeId,
      batch,
      batch ?? "",
      effectiveCollegeId,
      batch,
      batch ?? "",
    ],
  );

  const row = rows[0];
  if (!row || !row.start_date || !row.end_date) {
    return {
      found: false,
      source: "student_database.semesters",
      semesterId: null,
      academicYearId: input.academicYearId ?? null,
      academicYearLabel: ayLabel || null,
      collegeId: effectiveCollegeId,
      courseId: input.courseId,
      courseName: course?.name ?? null,
      yearOfStudy: input.yearOfStudy,
      semesterNumber: input.semesterNumber,
      batch,
      startDate: null,
      endDate: null,
      message:
        "Semester start and end dates are not configured in SDMS for this Academic Year, Course, Year, and Semester.",
    };
  }

  return {
    found: true,
    source: "student_database.semesters",
    semesterId: Number(row.id),
    academicYearId: row.academic_year_id != null ? Number(row.academic_year_id) : null,
    academicYearLabel: row.year_label ?? (ayLabel || null),
    collegeId: row.college_id != null ? Number(row.college_id) : effectiveCollegeId,
    courseId: Number(row.course_id),
    courseName: row.course_name ?? course?.name ?? null,
    yearOfStudy: Number(row.year_of_study),
    semesterNumber: Number(row.semester_number),
    batch: row.batch ?? null,
    startDate: String(row.start_date).slice(0, 10),
    endDate: String(row.end_date).slice(0, 10),
  };
}

export async function listAcademicPlanningEvents(input: {
  academicYearLabel: string;
  collegeId?: number | null;
  courseId: number;
  yearOfStudy: number;
  semesterNumber: number;
}): Promise<AcademicPlanningEvent[]> {
  await ensureAcademicPlanningSchema();

  const rows = await queryAcademic<PlanningEventRow[]>(
    `
    SELECT
      id,
      academic_year_id,
      academic_year_label,
      college_id,
      course_id,
      year_of_study,
      semester_number,
      batch,
      event_type,
      title,
      description,
      DATE_FORMAT(start_date, '%Y-%m-%d') AS start_date,
      DATE_FORMAT(end_date, '%Y-%m-%d') AS end_date,
      created_by,
      updated_by,
      DATE_FORMAT(created_at, '%Y-%m-%d %H:%i:%s') AS created_at,
      DATE_FORMAT(updated_at, '%Y-%m-%d %H:%i:%s') AS updated_at
    FROM ap_academic_planning_events
    WHERE academic_year_label = ?
      AND course_id = ?
      AND year_of_study = ?
      AND semester_number = ?
      AND (? IS NULL OR college_id IS NULL OR college_id = ?)
    ORDER BY start_date ASC, end_date ASC, id ASC
    `,
    [
      input.academicYearLabel.trim(),
      input.courseId,
      input.yearOfStudy,
      input.semesterNumber,
      input.collegeId ?? null,
      input.collegeId ?? null,
    ],
  );

  return rows.map(mapPlanningEvent);
}

export async function createAcademicPlanningEvent(input: {
  academicYearId?: number | null;
  academicYearLabel: string;
  collegeId?: number | null;
  courseId: number;
  yearOfStudy: number;
  semesterNumber: number;
  batch?: string | null;
  eventType: string;
  title: string;
  description?: string | null;
  startDate: string;
  endDate: string;
  actorUserId?: number | null;
}): Promise<AcademicPlanningEvent> {
  await ensureAcademicPlanningSchema();

  const academicYearLabel = input.academicYearLabel.trim();
  if (!academicYearLabel) {
    throw Object.assign(new Error("academicYearLabel is required"), { status: 400 });
  }
  const title = input.title.trim();
  if (!title) {
    throw Object.assign(new Error("Custom event name is required"), { status: 400 });
  }
  const startDate = normalizeIsoDate(input.startDate, "startDate");
  const endDate = normalizeIsoDate(input.endDate, "endDate");
  if (endDate < startDate) {
    throw Object.assign(new Error("End date must be on or after start date"), {
      status: 400,
    });
  }
  const eventType = normalizeEventType(input.eventType);
  const description = input.description?.trim() || null;

  const result = await executeAcademic(
    `
    INSERT INTO ap_academic_planning_events (
      academic_year_id,
      academic_year_label,
      college_id,
      course_id,
      year_of_study,
      semester_number,
      batch,
      event_type,
      title,
      description,
      start_date,
      end_date,
      created_by,
      updated_by
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `,
    [
      input.academicYearId ?? null,
      academicYearLabel,
      input.collegeId ?? null,
      input.courseId,
      input.yearOfStudy,
      input.semesterNumber,
      input.batch?.trim() || null,
      eventType,
      title,
      description,
      startDate,
      endDate,
      input.actorUserId ?? null,
      input.actorUserId ?? null,
    ],
  );

  const createdRows = await queryAcademic<PlanningEventRow[]>(
    `
    SELECT
      id,
      academic_year_id,
      academic_year_label,
      college_id,
      course_id,
      year_of_study,
      semester_number,
      batch,
      event_type,
      title,
      description,
      DATE_FORMAT(start_date, '%Y-%m-%d') AS start_date,
      DATE_FORMAT(end_date, '%Y-%m-%d') AS end_date,
      created_by,
      updated_by,
      DATE_FORMAT(created_at, '%Y-%m-%d %H:%i:%s') AS created_at,
      DATE_FORMAT(updated_at, '%Y-%m-%d %H:%i:%s') AS updated_at
    FROM ap_academic_planning_events
    WHERE id = ?
    LIMIT 1
    `,
    [result.insertId],
  );

  if (!createdRows[0]) {
    throw new Error("Failed to load created academic planning event");
  }
  return mapPlanningEvent(createdRows[0]);
}

export async function updateAcademicPlanningEvent(
  eventId: number,
  input: {
    eventType: string;
    title: string;
    description?: string | null;
    startDate: string;
    endDate: string;
    actorUserId?: number | null;
  },
): Promise<AcademicPlanningEvent> {
  await ensureAcademicPlanningSchema();

  const existing = await queryAcademic<PlanningEventRow[]>(
    `SELECT id FROM ap_academic_planning_events WHERE id = ? LIMIT 1`,
    [eventId],
  );
  if (!existing[0]) {
    throw Object.assign(new Error("Academic planning event not found"), {
      status: 404,
    });
  }

  const title = input.title.trim();
  if (!title) {
    throw Object.assign(new Error("Custom event name is required"), { status: 400 });
  }
  const startDate = normalizeIsoDate(input.startDate, "startDate");
  const endDate = normalizeIsoDate(input.endDate, "endDate");
  if (endDate < startDate) {
    throw Object.assign(new Error("End date must be on or after start date"), {
      status: 400,
    });
  }
  const eventType = normalizeEventType(input.eventType);
  const description = input.description?.trim() || null;

  await executeAcademic(
    `
    UPDATE ap_academic_planning_events
    SET
      event_type = ?,
      title = ?,
      description = ?,
      start_date = ?,
      end_date = ?,
      updated_by = ?
    WHERE id = ?
    `,
    [eventType, title, description, startDate, endDate, input.actorUserId ?? null, eventId],
  );

  const updatedRows = await queryAcademic<PlanningEventRow[]>(
    `
    SELECT
      id,
      academic_year_id,
      academic_year_label,
      college_id,
      course_id,
      year_of_study,
      semester_number,
      batch,
      event_type,
      title,
      description,
      DATE_FORMAT(start_date, '%Y-%m-%d') AS start_date,
      DATE_FORMAT(end_date, '%Y-%m-%d') AS end_date,
      created_by,
      updated_by,
      DATE_FORMAT(created_at, '%Y-%m-%d %H:%i:%s') AS created_at,
      DATE_FORMAT(updated_at, '%Y-%m-%d %H:%i:%s') AS updated_at
    FROM ap_academic_planning_events
    WHERE id = ?
    LIMIT 1
    `,
    [eventId],
  );

  if (!updatedRows[0]) {
    throw new Error("Failed to load updated academic planning event");
  }
  return mapPlanningEvent(updatedRows[0]);
}

export async function deleteAcademicPlanningEvent(eventId: number): Promise<void> {
  await ensureAcademicPlanningSchema();

  const existing = await queryAcademic<PlanningEventRow[]>(
    `SELECT id FROM ap_academic_planning_events WHERE id = ? LIMIT 1`,
    [eventId],
  );
  if (!existing[0]) {
    throw Object.assign(new Error("Academic planning event not found"), {
      status: 404,
    });
  }

  await executeAcademic(`DELETE FROM ap_academic_planning_events WHERE id = ?`, [
    eventId,
  ]);
}
