import type { ResultSetHeader, RowDataPacket } from "mysql2";
import { executeAcademic, getAcademicPool, queryAcademic, queryStudent } from "../db/pools.js";
import {
  enforceAcademicScope,
  hasAnyPermission,
  type AuthzContext,
} from "../authz/authorization.service.js";
import { resolveStaffLinkIdForUser } from "../authz/faculty-self-scope.js";

let lessonPlansSchemaReady: Promise<void> | null = null;

export async function ensureLessonPlansSchema(): Promise<void> {
  if (!lessonPlansSchemaReady) {
    lessonPlansSchemaReady = (async () => {
      await executeAcademic(`
        CREATE TABLE IF NOT EXISTS ap_lesson_plans (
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
          branch_id BIGINT UNSIGNED NOT NULL DEFAULT 0,
          branch_name VARCHAR(128) NULL,
          year_of_study TINYINT UNSIGNED NULL,
          semester_number TINYINT UNSIGNED NULL,
          section_name VARCHAR(64) NULL,
          batch VARCHAR(64) NULL,
          academic_year VARCHAR(32) NOT NULL DEFAULT '2026-2027',
          plan_type ENUM('units', 'experiments') NOT NULL DEFAULT 'units',
          unit_count INT UNSIGNED NOT NULL DEFAULT 5,
          status ENUM('draft', 'pending_hod', 'approved', 'rejected') NOT NULL DEFAULT 'draft',
          submitted_at DATETIME NULL,
          reviewed_by_user_id BIGINT UNSIGNED NULL,
          reviewed_by_name VARCHAR(191) NULL,
          reviewed_at DATETIME NULL,
          review_remarks VARCHAR(500) NULL,
          created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
          updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
          INDEX idx_lp_faculty_user (faculty_user_id),
          INDEX idx_lp_faculty_staff (faculty_staff_link_id),
          INDEX idx_lp_subject_class (subject_id, branch_id, year_of_study, semester_number, section_name, academic_year)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
      `);

      await executeAcademic(`
        CREATE TABLE IF NOT EXISTS ap_lesson_plan_units (
          id BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
          lesson_plan_id BIGINT UNSIGNED NOT NULL,
          unit_number INT UNSIGNED NOT NULL,
          unit_title VARCHAR(255) NOT NULL,
          topic_count INT UNSIGNED NOT NULL DEFAULT 0,
          created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
          updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
          INDEX idx_lp_units_plan (lesson_plan_id)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
      `);

      await executeAcademic(`
        CREATE TABLE IF NOT EXISTS ap_lesson_plan_topics (
          id BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
          lesson_plan_id BIGINT UNSIGNED NOT NULL,
          unit_id BIGINT UNSIGNED NOT NULL,
          topic_order INT UNSIGNED NOT NULL,
          topic_name VARCHAR(255) NOT NULL,
          slots_count DECIMAL(5,1) NOT NULL DEFAULT 1.0,
          notes VARCHAR(500) NULL,
          created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
          updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
          INDEX idx_lp_topics_unit (unit_id),
          INDEX idx_lp_topics_plan (lesson_plan_id)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
      `);
      // Ensure college_id / course_id and review workflow columns exist on pre-existing tables
      for (const colDef of [
        "ALTER TABLE ap_lesson_plans ADD COLUMN college_id BIGINT UNSIGNED NULL AFTER subject_name",
        "ALTER TABLE ap_lesson_plans ADD COLUMN course_id BIGINT UNSIGNED NULL AFTER college_id",
        "ALTER TABLE ap_lesson_plans ADD COLUMN status ENUM('draft', 'pending_hod', 'approved', 'rejected') NOT NULL DEFAULT 'draft' AFTER unit_count",
        "ALTER TABLE ap_lesson_plans ADD COLUMN submitted_at DATETIME NULL AFTER status",
        "ALTER TABLE ap_lesson_plans ADD COLUMN reviewed_by_user_id BIGINT UNSIGNED NULL AFTER submitted_at",
        "ALTER TABLE ap_lesson_plans ADD COLUMN reviewed_by_name VARCHAR(191) NULL AFTER reviewed_by_user_id",
        "ALTER TABLE ap_lesson_plans ADD COLUMN reviewed_at DATETIME NULL AFTER reviewed_by_name",
        "ALTER TABLE ap_lesson_plans ADD COLUMN review_remarks VARCHAR(500) NULL AFTER reviewed_at",
      ]) {
        try {
          await executeAcademic(colDef);
        } catch {
          // Column already exists
        }
      }
    })().catch((err) => {
      lessonPlansSchemaReady = null;
      throw err;
    });
  }
  return lessonPlansSchemaReady;
}

export type LessonPlanType = "units" | "experiments";
export type LessonPlanStatus = "draft" | "pending_hod" | "approved" | "rejected";

export type LessonPlanTopicDto = {
  id?: number;
  topicOrder: number;
  topicName: string;
  slotsCount: number;
  notes?: string | null;
};

export type LessonPlanUnitDto = {
  id?: number;
  unitNumber: number;
  unitTitle: string;
  topicCount: number;
  topics: LessonPlanTopicDto[];
};

export type LessonPlanDto = {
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
  planType: LessonPlanType;
  unitCount: number;
  status: LessonPlanStatus;
  submittedAt: string | null;
  reviewedByUserId: number | null;
  reviewedByName: string | null;
  reviewedAt: string | null;
  reviewRemarks: string | null;
  totalTopics: number;
  totalSlots: number;
  units: LessonPlanUnitDto[];
  createdAt: string;
  updatedAt: string;
};

export type SaveLessonPlanInput = {
  id?: number;
  subjectId: number;
  subjectCode?: string | null;
  subjectName: string;
  collegeId?: number | null;
  courseId?: number | null;
  courseName?: string | null;
  branchId?: number;
  branchName?: string | null;
  yearOfStudy?: number | null;
  semesterNumber?: number | null;
  sectionName?: string | null;
  batch?: string | null;
  academicYear?: string;
  facultyStaffLinkId?: number | null;
  facultyHrmsId?: string | null;
  facultyName?: string | null;
  planType: LessonPlanType;
  unitCount: number;
  status?: "draft" | "pending_hod";
  units: Array<{
    unitNumber: number;
    unitTitle: string;
    topicCount: number;
    topics: Array<{
      topicOrder: number;
      topicName: string;
      slotsCount: number;
      notes?: string | null;
    }>;
  }>;
};

type PlanRow = RowDataPacket & {
  id: number;
  faculty_staff_link_id: number | null;
  faculty_user_id: number;
  faculty_hrms_id: string | null;
  faculty_name: string | null;
  subject_id: number;
  subject_code: string | null;
  subject_name: string;
  college_id?: number | null;
  course_id?: number | null;
  course_name: string | null;
  branch_id: number;
  branch_name: string | null;
  year_of_study: number | null;
  semester_number: number | null;
  section_name: string | null;
  batch: string | null;
  academic_year: string;
  plan_type: LessonPlanType;
  unit_count: number;
  status?: LessonPlanStatus;
  submitted_at?: string | null;
  reviewed_by_user_id?: number | null;
  reviewed_by_name?: string | null;
  reviewed_at?: string | null;
  review_remarks?: string | null;
  created_at: string;
  updated_at: string;
};

type UnitRow = RowDataPacket & {
  id: number;
  lesson_plan_id: number;
  unit_number: number;
  unit_title: string;
  topic_count: number;
};

type TopicRow = RowDataPacket & {
  id: number;
  lesson_plan_id: number;
  unit_id: number;
  topic_order: number;
  topic_name: string;
  slots_count: string | number;
  notes: string | null;
};

async function hydratePlans(planRows: PlanRow[]): Promise<LessonPlanDto[]> {
  if (planRows.length === 0) return [];
  const planIds = planRows.map((p) => p.id);
  const placeholders = planIds.map(() => "?").join(", ");

  const [unitRows, topicRows] = await Promise.all([
    queryAcademic<UnitRow[]>(
      `SELECT id, lesson_plan_id, unit_number, unit_title, topic_count
       FROM ap_lesson_plan_units
       WHERE lesson_plan_id IN (${placeholders})
       ORDER BY unit_number ASC, id ASC`,
      planIds,
    ),
    queryAcademic<TopicRow[]>(
      `SELECT id, lesson_plan_id, unit_id, topic_order, topic_name, slots_count, notes
       FROM ap_lesson_plan_topics
       WHERE lesson_plan_id IN (${placeholders})
       ORDER BY topic_order ASC, id ASC`,
      planIds,
    ),
  ]);

  const topicsByUnit = new Map<number, LessonPlanTopicDto[]>();
  for (const t of topicRows) {
    const list = topicsByUnit.get(t.unit_id) ?? [];
    list.push({
      id: Number(t.id),
      topicOrder: Number(t.topic_order),
      topicName: t.topic_name,
      slotsCount: Number(t.slots_count) || 0,
      notes: t.notes,
    });
    topicsByUnit.set(t.unit_id, list);
  }

  const unitsByPlan = new Map<number, LessonPlanUnitDto[]>();
  for (const u of unitRows) {
    const list = unitsByPlan.get(u.lesson_plan_id) ?? [];
    const topics = topicsByUnit.get(u.id) ?? [];
    list.push({
      id: Number(u.id),
      unitNumber: Number(u.unit_number),
      unitTitle: u.unit_title,
      topicCount: Number(u.topic_count) || topics.length,
      topics,
    });
    unitsByPlan.set(u.lesson_plan_id, list);
  }

  return planRows.map((p) => {
    const units = unitsByPlan.get(p.id) ?? [];
    let totalTopics = 0;
    let totalSlots = 0;
    for (const u of units) {
      totalTopics += u.topics.length;
      for (const t of u.topics) {
        totalSlots += Number(t.slotsCount) || 0;
      }
    }

    return {
      id: Number(p.id),
      facultyStaffLinkId: p.faculty_staff_link_id ? Number(p.faculty_staff_link_id) : null,
      facultyUserId: Number(p.faculty_user_id),
      facultyHrmsId: p.faculty_hrms_id,
      facultyName: p.faculty_name,
      subjectId: Number(p.subject_id),
      subjectCode: p.subject_code,
      subjectName: p.subject_name,
      collegeId: p.college_id != null ? Number(p.college_id) : null,
      courseId: p.course_id != null ? Number(p.course_id) : null,
      courseName: p.course_name,
      branchId: Number(p.branch_id),
      branchName: p.branch_name,
      yearOfStudy: p.year_of_study != null ? Number(p.year_of_study) : null,
      semesterNumber: p.semester_number != null ? Number(p.semester_number) : null,
      sectionName: p.section_name,
      batch: p.batch,
      academicYear: p.academic_year,
      planType: p.plan_type,
      unitCount: Number(p.unit_count),
      status: (p.status || "draft") as LessonPlanStatus,
      submittedAt: p.submitted_at ?? null,
      reviewedByUserId: p.reviewed_by_user_id != null ? Number(p.reviewed_by_user_id) : null,
      reviewedByName: p.reviewed_by_name ?? null,
      reviewedAt: p.reviewed_at ?? null,
      reviewRemarks: p.review_remarks ?? null,
      totalTopics,
      totalSlots: Math.round(totalSlots * 10) / 10,
      units,
      createdAt: p.created_at,
      updatedAt: p.updated_at,
    };
  });
}

export async function listFacultyLessonPlans(
  authz: AuthzContext,
  filters: {
    subjectId?: number;
    academicYear?: string;
  } = {},
): Promise<LessonPlanDto[]> {
  await ensureLessonPlansSchema();
  const staffLinkId = await resolveStaffLinkIdForUser(authz.userId);

  const where: string[] = [];
  const params: unknown[] = [];

  if (staffLinkId) {
    where.push("(faculty_user_id = ? OR faculty_staff_link_id = ?)");
    params.push(authz.userId, staffLinkId);
  } else {
    where.push("faculty_user_id = ?");
    params.push(authz.userId);
  }

  if (filters.subjectId) {
    where.push("subject_id = ?");
    params.push(filters.subjectId);
  }
  if (filters.academicYear) {
    where.push("academic_year = ?");
    params.push(filters.academicYear);
  }

  const rows = await queryAcademic<PlanRow[]>(
    `SELECT * FROM ap_lesson_plans
     WHERE ${where.join(" AND ")}
     ORDER BY updated_at DESC, id DESC`,
    params,
  );

  return hydratePlans(rows);
}

function canManageAnyLessonPlan(authz: AuthzContext): boolean {
  return (
    Boolean(authz.scope?.isGlobal) ||
    hasAnyPermission(authz, [
      "timetable.view",
      "combined_timetable.view",
      "faculty.view",
      "workload.view",
      "reports.view",
      "settings.view",
      "attendance_analytics.view",
    ])
  );
}

function assertPlanInReviewerScope(
  authz: AuthzContext,
  entity: { collegeId?: number | null; branchId?: number | null },
) {
  const scoped = enforceAcademicScope(authz, {});
  if (
    scoped.collegeIds?.length &&
    entity.collegeId != null &&
    !scoped.collegeIds.includes(Number(entity.collegeId))
  ) {
    throw Object.assign(new Error("Forbidden"), { status: 403 });
  }
  if (
    scoped.branchIds?.length &&
    entity.branchId != null &&
    Number(entity.branchId) > 0 &&
    !scoped.branchIds.includes(Number(entity.branchId))
  ) {
    throw Object.assign(new Error("Forbidden"), { status: 403 });
  }
}

export async function getFacultyLessonPlanById(
  authz: AuthzContext,
  id: number,
): Promise<LessonPlanDto | null> {
  await ensureLessonPlansSchema();
  const staffLinkId = await resolveStaffLinkIdForUser(authz.userId);

  const rows = await queryAcademic<PlanRow[]>(
    `SELECT * FROM ap_lesson_plans WHERE id = ? LIMIT 1`,
    [id],
  );
  const row = rows[0];
  if (!row) return null;

  const isOwner =
    Number(row.faculty_user_id) === authz.userId ||
    (staffLinkId != null && Number(row.faculty_staff_link_id) === staffLinkId);
  if (!isOwner) {
    if (!canManageAnyLessonPlan(authz)) {
      throw Object.assign(new Error("Forbidden"), { status: 403 });
    }
    assertPlanInReviewerScope(authz, {
      collegeId: row.college_id != null ? Number(row.college_id) : null,
      branchId: Number(row.branch_id),
    });
  }

  const hydrated = await hydratePlans([row]);
  return hydrated[0] ?? null;
}

export async function saveFacultyLessonPlan(
  authz: AuthzContext,
  input: SaveLessonPlanInput,
): Promise<LessonPlanDto> {
  await ensureLessonPlansSchema();
  const ownStaffLinkId = await resolveStaffLinkIdForUser(authz.userId);
  const isAdmin = canManageAnyLessonPlan(authz);
  const staffLinkId =
    isAdmin && input.facultyStaffLinkId ? Number(input.facultyStaffLinkId) : ownStaffLinkId;
  const academicYear = (input.academicYear || "2026-2027").trim();
  const branchId = Number(input.branchId ?? 0) || 0;
  const yearOfStudy = input.yearOfStudy ?? null;
  const semesterNumber = input.semesterNumber ?? null;
  const sectionName = input.sectionName?.trim() || null;
  const batch = input.batch?.trim() || null;
  const planType: LessonPlanType = input.planType === "experiments" ? "experiments" : "units";
  const nextStatus: "draft" | "pending_hod" =
    input.status === "pending_hod" ? "pending_hod" : "draft";
  const unitCount = Math.max(1, Math.min(100, Number(input.unitCount) || input.units.length || 5));

  const pool = getAcademicPool();
  if (!pool) {
    throw new Error("Academic database pool is not configured");
  }

  const conn = await pool.getConnection();
  let savedPlanId = 0;

  try {
    await conn.beginTransaction();

    // Check if plan already exists by id or by (faculty + subject + class context + academicYear)
    let existingId: number | null = null;
    if (input.id) {
      const [existingRows] = await conn.query<PlanRow[]>(
        `SELECT id, faculty_user_id, faculty_staff_link_id FROM ap_lesson_plans WHERE id = ? LIMIT 1`,
        [input.id],
      );
      if (existingRows[0]) {
        const isOwner =
          Number(existingRows[0].faculty_user_id) === authz.userId ||
          (staffLinkId != null && Number(existingRows[0].faculty_staff_link_id) === staffLinkId);
        if (!isOwner) {
          if (!isAdmin) {
            throw Object.assign(new Error("Forbidden"), { status: 403 });
          }
          assertPlanInReviewerScope(authz, {
            collegeId: input.collegeId ?? null,
            branchId,
          });
        }
        existingId = Number(existingRows[0].id);
      }
    }

    if (!existingId) {
      const ownerWhere =
        isAdmin && input.facultyStaffLinkId
          ? "faculty_staff_link_id = ?"
          : staffLinkId
            ? "(faculty_user_id = ? OR faculty_staff_link_id = ?)"
            : "faculty_user_id = ?";
      const ownerParams =
        isAdmin && input.facultyStaffLinkId
          ? [Number(input.facultyStaffLinkId)]
          : staffLinkId
            ? [authz.userId, staffLinkId]
            : [authz.userId];

      const [dupRows] = await conn.query<PlanRow[]>(
        `SELECT id FROM ap_lesson_plans
         WHERE ${ownerWhere}
           AND subject_id = ?
           AND branch_id = ?
           AND (year_of_study <=> ?)
           AND (semester_number <=> ?)
           AND (section_name <=> ?)
           AND academic_year = ?
         LIMIT 1`,
        [
          ...ownerParams,
          input.subjectId,
          branchId,
          yearOfStudy,
          semesterNumber,
          sectionName,
          academicYear,
        ],
      );
      if (dupRows[0]) {
        existingId = Number(dupRows[0].id);
      }
    }

    if (existingId) {
      const [statusRows] = await conn.query<(RowDataPacket & { status: LessonPlanStatus })[]>(
        `SELECT status FROM ap_lesson_plans WHERE id = ? LIMIT 1`,
        [existingId],
      );
      if (statusRows[0]?.status === "approved") {
        throw Object.assign(
          new Error("This lesson plan is already approved by HOD and cannot be modified."),
          { status: 400 },
        );
      }

      await conn.execute(
        `UPDATE ap_lesson_plans
         SET faculty_staff_link_id = COALESCE(?, faculty_staff_link_id),
             faculty_hrms_id = COALESCE(?, faculty_hrms_id),
             faculty_name = COALESCE(?, faculty_name),
             subject_code = ?,
             subject_name = ?,
             college_id = COALESCE(?, college_id),
             course_id = COALESCE(?, course_id),
             course_name = ?,
             branch_name = ?,
             plan_type = ?,
             unit_count = ?,
             status = ?,
             submitted_at = CASE WHEN ? = 'pending_hod' THEN CURRENT_TIMESTAMP ELSE NULL END,
             review_remarks = CASE WHEN ? = 'pending_hod' THEN NULL ELSE review_remarks END,
             updated_at = CURRENT_TIMESTAMP
         WHERE id = ?`,
        [
          staffLinkId,
          input.facultyHrmsId ?? null,
          input.facultyName ?? null,
          input.subjectCode?.trim() || null,
          input.subjectName.trim(),
          input.collegeId ?? null,
          input.courseId ?? null,
          input.courseName?.trim() || null,
          input.branchName?.trim() || null,
          planType,
          unitCount,
          nextStatus,
          nextStatus,
          nextStatus,
          existingId,
        ],
      );
      savedPlanId = existingId;

      await conn.execute(`DELETE FROM ap_lesson_plan_topics WHERE lesson_plan_id = ?`, [savedPlanId]);
      await conn.execute(`DELETE FROM ap_lesson_plan_units WHERE lesson_plan_id = ?`, [savedPlanId]);
    } else {
      const [insertRes] = await conn.execute<ResultSetHeader>(
        `INSERT INTO ap_lesson_plans (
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
           plan_type,
           unit_count,
           status,
           submitted_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ${nextStatus === "pending_hod" ? "CURRENT_TIMESTAMP" : "NULL"})`,
        [
          staffLinkId,
          authz.userId,
          input.facultyHrmsId ?? null,
          input.facultyName ?? null,
          input.subjectId,
          input.subjectCode?.trim() || null,
          input.subjectName.trim(),
          input.collegeId ?? null,
          input.courseId ?? null,
          input.courseName?.trim() || null,
          branchId,
          input.branchName?.trim() || null,
          yearOfStudy,
          semesterNumber,
          sectionName,
          batch,
          academicYear,
          planType,
          unitCount,
          nextStatus,
        ],
      );
      savedPlanId = Number(insertRes.insertId);
    }

    for (const unit of input.units) {
      const unitNumber = Number(unit.unitNumber) || 1;
      const defaultTitle =
        planType === "experiments" ? `Experiment ${unitNumber}` : `Unit ${unitNumber}`;
      const unitTitle = (unit.unitTitle || "").trim() || defaultTitle;
      const topics = Array.isArray(unit.topics) ? unit.topics : [];
      const topicCount = Math.max(0, Number(unit.topicCount) || topics.length);

      const [unitRes] = await conn.execute<ResultSetHeader>(
        `INSERT INTO ap_lesson_plan_units (lesson_plan_id, unit_number, unit_title, topic_count)
         VALUES (?, ?, ?, ?)`,
        [savedPlanId, unitNumber, unitTitle, topicCount],
      );
      const unitId = Number(unitRes.insertId);

      for (let idx = 0; idx < topics.length; idx++) {
        const topic = topics[idx];
        const topicName = (topic.topicName || "").trim();
        if (!topicName) continue;
        const topicOrder = Number(topic.topicOrder) || idx + 1;
        const slotsCount = Math.max(0.5, Math.min(999, Number(topic.slotsCount) || 1));
        const notes = topic.notes?.trim() || null;

        await conn.execute(
          `INSERT INTO ap_lesson_plan_topics (lesson_plan_id, unit_id, topic_order, topic_name, slots_count, notes)
           VALUES (?, ?, ?, ?, ?, ?)`,
          [savedPlanId, unitId, topicOrder, topicName, slotsCount, notes],
        );
      }
    }

    await conn.commit();
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }

  const saved = await getFacultyLessonPlanById(authz, savedPlanId);
  if (!saved) {
    throw new Error("Failed to reload saved lesson plan");
  }
  return saved;
}

export async function deleteFacultyLessonPlan(authz: AuthzContext, id: number): Promise<void> {
  await ensureLessonPlansSchema();
  const existing = await getFacultyLessonPlanById(authz, id);
  if (!existing) {
    throw Object.assign(new Error("Lesson plan not found"), { status: 404 });
  }
  if (existing.status === "approved") {
    throw Object.assign(new Error("Approved lesson plans cannot be deleted."), { status: 400 });
  }
  await executeAcademic(`DELETE FROM ap_lesson_plan_topics WHERE lesson_plan_id = ?`, [id]);
  await executeAcademic(`DELETE FROM ap_lesson_plan_units WHERE lesson_plan_id = ?`, [id]);
  await executeAcademic(`DELETE FROM ap_lesson_plans WHERE id = ?`, [id]);
}

export async function reviewFacultyLessonPlan(
  authz: AuthzContext,
  id: number,
  input: {
    action: "approve" | "reject";
    remarks?: string | null;
    reviewerName?: string | null;
  },
): Promise<LessonPlanDto> {
  await ensureLessonPlansSchema();
  const rows = await queryAcademic<PlanRow[]>(
    `SELECT * FROM ap_lesson_plans WHERE id = ? LIMIT 1`,
    [id],
  );
  const row = rows[0];
  if (!row) {
    throw Object.assign(new Error("Lesson plan not found"), { status: 404 });
  }

  // Enforce academic scope for reviewers
  const scoped = enforceAcademicScope(authz, {});
  if (
    scoped.collegeIds?.length &&
    row.college_id != null &&
    !scoped.collegeIds.includes(Number(row.college_id))
  ) {
    throw Object.assign(new Error("Forbidden"), { status: 403 });
  }
  if (
    scoped.branchIds?.length &&
    Number(row.branch_id) > 0 &&
    !scoped.branchIds.includes(Number(row.branch_id))
  ) {
    throw Object.assign(new Error("Forbidden"), { status: 403 });
  }

  const nextStatus: LessonPlanStatus = input.action === "approve" ? "approved" : "rejected";
  const remarks = input.remarks?.trim() || null;

  await executeAcademic(
    `UPDATE ap_lesson_plans
     SET status = ?,
         reviewed_by_user_id = ?,
         reviewed_by_name = ?,
         reviewed_at = CURRENT_TIMESTAMP,
         review_remarks = ?,
         updated_at = CURRENT_TIMESTAMP
     WHERE id = ?`,
    [nextStatus, authz.userId, input.reviewerName ?? null, remarks, id],
  );

  const updatedRows = await queryAcademic<PlanRow[]>(
    `SELECT * FROM ap_lesson_plans WHERE id = ? LIMIT 1`,
    [id],
  );
  const hydrated = await hydratePlans(updatedRows);
  if (!hydrated[0]) {
    throw new Error("Failed to load reviewed lesson plan");
  }
  return hydrated[0];
}

export type LessonPlanOverviewItem = {
  key: string;
  facultyStaffLinkId: number | null;
  facultyName: string;
  facultyHrmsId: string | null;
  facultyDepartment: string | null;
  subjectId: number;
  subjectCode: string | null;
  subjectName: string;
  slotType: string;
  weeklyPeriods: number;
  timetableActualSlots: number;
  timetableActualIsEstimated: boolean;
  hasSlotConflict: boolean;
  slotDifference: number;
  collegeId: number | null;
  courseId: number | null;
  branchId: number;
  yearOfStudy: number | null;
  semesterNumber: number | null;
  sectionName: string | null;
  batch: string | null;
  academicYear: string;
  status: "planned" | "pending";
  reviewStatus: LessonPlanStatus | null;
  lessonPlan: LessonPlanDto | null;
};

export type LessonPlanOverviewResponse = {
  summary: {
    totalAssignments: number;
    plannedCount: number;
    pendingCount: number;
    draftCount: number;
    pendingHodCount: number;
    approvedCount: number;
    rejectedCount: number;
    conflictCount: number;
    totalTopics: number;
    totalSlots: number;
    totalTimetableActualSlots: number;
  };
  items: LessonPlanOverviewItem[];
};

type OverviewAssignmentRow = RowDataPacket & {
  faculty_staff_link_id: number;
  faculty_name: string | null;
  faculty_hrms_id: string | null;
  faculty_department: string | null;
  subject_id: number;
  subject_code: string | null;
  subject_name: string | null;
  slot_type: string | null;
  weekly_periods: number;
  college_id: number | null;
  course_id: number | null;
  branch_id: number;
  year_of_study: number | null;
  semester_number: number | null;
  section_name: string | null;
  batch: string | null;
  academic_year_label: string | null;
};

const JS_DAY_TO_CODE: Record<number, string> = {
  1: "MON",
  2: "TUE",
  3: "WED",
  4: "THUR",
  5: "FRI",
  6: "SAT",
};

function normalizeDayCode(day: string | null | undefined): string {
  const upper = String(day ?? "").trim().toUpperCase();
  return upper === "THU" ? "THUR" : upper;
}

function toIsoDateOnly(val: unknown): string | null {
  if (!val) return null;
  if (val instanceof Date) {
    return Number.isNaN(val.getTime()) ? null : val.toISOString().slice(0, 10);
  }
  const s = String(val).trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? null : d.toISOString().slice(0, 10);
}

export function calculateTimetableActualSlots(
  dayPeriods: Map<string, number>,
  semStartRaw: unknown,
  semEndRaw: unknown,
  weeklyPeriods: number,
): { actualSlots: number; isEstimated: boolean } {
  if (weeklyPeriods <= 0) {
    return { actualSlots: 0, isEstimated: false };
  }
  const startIso = toIsoDateOnly(semStartRaw);
  const endIso = toIsoDateOnly(semEndRaw);
  if (startIso && endIso && startIso <= endIso && dayPeriods.size > 0) {
    const cur = new Date(`${startIso}T00:00:00Z`);
    const end = new Date(`${endIso}T00:00:00Z`);
    if (!Number.isNaN(cur.getTime()) && !Number.isNaN(end.getTime())) {
      let total = 0;
      while (cur <= end) {
        const utcDay = cur.getUTCDay();
        // Neglect Sundays (0); only count Monday–Saturday timetable days
        if (utcDay !== 0) {
          const code = JS_DAY_TO_CODE[utcDay];
          if (code) {
            total += dayPeriods.get(code) ?? 0;
          }
        }
        cur.setUTCDate(cur.getUTCDate() + 1);
      }
      return { actualSlots: total, isEstimated: false };
    }
  }
  return { actualSlots: weeklyPeriods * 16, isEstimated: true };
}

type DayScheduleRow = RowDataPacket & {
  faculty_staff_link_id: number;
  subject_id: number;
  branch_id: number;
  year_of_study: number | null;
  semester_number: number | null;
  section_name: string | null;
  academic_year_label: string | null;
  day_of_week: string | null;
  periods_on_day: number;
  sem_start_date: unknown;
  sem_end_date: unknown;
};

function overviewKey(input: {
  facultyStaffLinkId: number | null;
  subjectId: number;
  branchId: number;
  yearOfStudy: number | null;
  semesterNumber: number | null;
  sectionName: string | null;
  academicYear?: string | null;
}) {
  return [
    input.facultyStaffLinkId ?? "0",
    input.subjectId,
    input.branchId,
    input.yearOfStudy ?? "",
    input.semesterNumber ?? "",
    input.sectionName ?? "",
    input.academicYear ?? "",
  ].join("::");
}

export async function listLessonPlansOverview(
  authz: AuthzContext,
  filters: {
    academicYear?: string;
    semester?: number;
    yearOfStudy?: number;
    sectionName?: string;
    collegeId?: number;
    courseId?: number;
    branchId?: number;
  } = {},
): Promise<LessonPlanOverviewResponse> {
  await ensureLessonPlansSchema();
  const scoped = enforceAcademicScope(authz, {
    collegeId: filters.collegeId,
    branchId: filters.branchId,
  });

  const ttWhere: string[] = [
    "tp.status = 'published'",
    "COALESCE(tp.is_sandbox, 0) = 0",
    "te.subject_id IS NOT NULL",
    "te.faculty_staff_link_id IS NOT NULL",
    "te.entry_type IN ('theory', 'lab')",
  ];
  const ttParams: unknown[] = [];

  if (filters.academicYear) {
    ttWhere.push("tp.academic_year_label = ?");
    ttParams.push(filters.academicYear);
  }
  if (filters.semester) {
    ttWhere.push("tp.semester_number = ?");
    ttParams.push(filters.semester);
  }
  if (filters.yearOfStudy) {
    ttWhere.push("tp.year_of_study = ?");
    ttParams.push(filters.yearOfStudy);
  }
  if (filters.sectionName) {
    ttWhere.push("tp.section_name = ?");
    ttParams.push(filters.sectionName);
  }
  if (filters.courseId) {
    ttWhere.push("tp.course_id = ?");
    ttParams.push(filters.courseId);
  }
  if (scoped.collegeId != null) {
    ttWhere.push("tp.college_id = ?");
    ttParams.push(scoped.collegeId);
  } else if (scoped.collegeIds?.length) {
    ttWhere.push(`tp.college_id IN (${scoped.collegeIds.map(() => "?").join(", ")})`);
    ttParams.push(...scoped.collegeIds);
  }
  if (scoped.branchId != null) {
    ttWhere.push("tp.branch_id = ?");
    ttParams.push(scoped.branchId);
  } else if (scoped.branchIds?.length) {
    ttWhere.push(`tp.branch_id IN (${scoped.branchIds.map(() => "?").join(", ")})`);
    ttParams.push(...scoped.branchIds);
  }

  // Load all lesson plans in scope (validated via academic_year, no batch restriction)
  const lpWhere: string[] = ["1=1"];
  const lpParams: unknown[] = [];
  if (filters.academicYear) {
    lpWhere.push("academic_year = ?");
    lpParams.push(filters.academicYear);
  }
  if (filters.semester) {
    lpWhere.push("semester_number = ?");
    lpParams.push(filters.semester);
  }
  if (filters.yearOfStudy) {
    lpWhere.push("(year_of_study = ? OR year_of_study IS NULL)");
    lpParams.push(filters.yearOfStudy);
  }
  if (filters.sectionName) {
    lpWhere.push("(section_name = ? OR section_name IS NULL)");
    lpParams.push(filters.sectionName);
  }
  if (scoped.collegeId != null) {
    lpWhere.push("(college_id = ? OR college_id IS NULL)");
    lpParams.push(scoped.collegeId);
  } else if (scoped.collegeIds?.length) {
    lpWhere.push(`(college_id IN (${scoped.collegeIds.map(() => "?").join(", ")}) OR college_id IS NULL)`);
    lpParams.push(...scoped.collegeIds);
  }
  if (filters.courseId) {
    lpWhere.push("(course_id = ? OR course_id IS NULL)");
    lpParams.push(filters.courseId);
  }
  if (scoped.branchId != null) {
    lpWhere.push("(branch_id = ? OR branch_id = 0)");
    lpParams.push(scoped.branchId);
  } else if (scoped.branchIds?.length) {
    lpWhere.push(`(branch_id IN (${scoped.branchIds.map(() => "?").join(", ")}) OR branch_id = 0)`);
    lpParams.push(...scoped.branchIds);
  }

  type SemDateRow = RowDataPacket & {
    college_id: number | null;
    course_id: number | null;
    year_of_study: number | null;
    batch: string | null;
    semester_number: number | null;
    year_label: string | null;
    start_date: unknown;
    end_date: unknown;
  };

  const [assignmentRows, dayScheduleRows, planRows, semesterDateRows] = await Promise.all([
    queryAcademic<OverviewAssignmentRow[]>(
      `
      SELECT
        te.faculty_staff_link_id,
        COALESCE(sl.display_name, sl.hrms_employee_id, CONCAT('Staff #', te.faculty_staff_link_id)) AS faculty_name,
        sl.hrms_employee_id AS faculty_hrms_id,
        sl.department_name AS faculty_department,
        te.subject_id,
        te.subject_code,
        te.subject_name,
        CASE
          WHEN MAX(CASE WHEN LOWER(COALESCE(te.subject_type_snapshot, '')) = 'lab' OR te.entry_type = 'lab' THEN 1 ELSE 0 END) = 1 THEN 'lab'
          ELSE 'theory'
        END AS slot_type,
        COUNT(te.id) AS weekly_periods,
        tp.college_id,
        tp.course_id,
        tp.branch_id,
        tp.year_of_study,
        tp.semester_number,
        tp.section_name,
        MAX(tp.batch) AS batch,
        tp.academic_year_label
      FROM ap_timetable_entries te
      INNER JOIN ap_timetable_plans tp ON tp.id = te.plan_id
      LEFT JOIN ap_staff_link sl ON sl.id = te.faculty_staff_link_id
      WHERE ${ttWhere.join(" AND ")}
      GROUP BY
        te.faculty_staff_link_id,
        sl.display_name,
        sl.hrms_employee_id,
        sl.department_name,
        te.subject_id,
        te.subject_code,
        te.subject_name,
        tp.college_id,
        tp.course_id,
        tp.branch_id,
        tp.year_of_study,
        tp.semester_number,
        tp.section_name,
        tp.academic_year_label
      ORDER BY te.subject_name ASC, faculty_name ASC, tp.section_name ASC
      `,
      ttParams,
    ),
    queryAcademic<DayScheduleRow[]>(
      `
      SELECT
        te.faculty_staff_link_id,
        te.subject_id,
        tp.branch_id,
        tp.year_of_study,
        tp.semester_number,
        tp.section_name,
        tp.academic_year_label,
        te.day_of_week,
        COUNT(DISTINCT te.id) AS periods_on_day
      FROM ap_timetable_entries te
      INNER JOIN ap_timetable_plans tp ON tp.id = te.plan_id
      WHERE ${ttWhere.join(" AND ")}
      GROUP BY
        te.faculty_staff_link_id,
        te.subject_id,
        tp.branch_id,
        tp.year_of_study,
        tp.semester_number,
        tp.section_name,
        tp.academic_year_label,
        te.day_of_week
      `,
      ttParams,
    ).catch(() => [] as DayScheduleRow[]),
    queryAcademic<PlanRow[]>(
      `SELECT * FROM ap_lesson_plans WHERE ${lpWhere.join(" AND ")} ORDER BY updated_at DESC, id DESC`,
      lpParams,
    ),
    queryStudent<SemDateRow[]>(
      `
      SELECT s.college_id, s.course_id, s.year_of_study, s.batch, s.semester_number, ay.year_label, s.start_date, s.end_date
      FROM semesters s
      INNER JOIN academic_years ay ON ay.id = s.academic_year_id
      ${filters.academicYear ? "WHERE ay.year_label = ?" : ""}
      `,
      filters.academicYear ? [filters.academicYear] : [],
    ).catch(() => [] as SemDateRow[]),
  ]);

  const resolveSemDates = (row: {
    collegeId: number | null;
    courseId: number | null;
    yearOfStudy: number | null;
    batch: string | null;
    semesterNumber: number | null;
    academicYear: string;
  }): { semStart: unknown; semEnd: unknown } => {
    const ay = row.academicYear.trim().toLowerCase();
    const batchNorm = (row.batch ?? "").trim().toLowerCase();
    let best: SemDateRow | null = null;
    for (const s of semesterDateRows) {
      if (s.year_label && s.year_label.trim().toLowerCase() !== ay) continue;
      if (row.courseId != null && s.course_id != null && Number(s.course_id) !== row.courseId) continue;
      if (row.semesterNumber != null && s.semester_number != null && Number(s.semester_number) !== row.semesterNumber) continue;
      if (s.college_id != null && row.collegeId != null && Number(s.college_id) !== row.collegeId) continue;
      if (batchNorm) {
        if ((s.batch ?? "").trim().toLowerCase() !== batchNorm) continue;
      } else if (row.yearOfStudy != null && s.year_of_study != null && Number(s.year_of_study) !== row.yearOfStudy) {
        continue;
      }
      if (!best || (s.college_id != null && best.college_id == null)) {
        best = s;
      }
    }
    return { semStart: best?.start_date ?? null, semEnd: best?.end_date ?? null };
  };

  const scheduleMetaByKey = new Map<
    string,
    { dayPeriods: Map<string, number>; semStart: unknown; semEnd: unknown }
  >();
  for (const d of dayScheduleRows) {
    const effectiveAy = d.academic_year_label || filters.academicYear || "2026-2027";
    const k = overviewKey({
      facultyStaffLinkId: Number(d.faculty_staff_link_id),
      subjectId: Number(d.subject_id),
      branchId: Number(d.branch_id),
      yearOfStudy: d.year_of_study != null ? Number(d.year_of_study) : null,
      semesterNumber: d.semester_number != null ? Number(d.semester_number) : null,
      sectionName: d.section_name,
      academicYear: effectiveAy,
    });
    let entry = scheduleMetaByKey.get(k);
    if (!entry) {
      entry = { dayPeriods: new Map<string, number>(), semStart: null, semEnd: null };
      scheduleMetaByKey.set(k, entry);
    }
    const dayCode = normalizeDayCode(d.day_of_week);
    if (dayCode) {
      entry.dayPeriods.set(dayCode, (entry.dayPeriods.get(dayCode) ?? 0) + (Number(d.periods_on_day) || 0));
    }
  }
  for (const row of assignmentRows) {
    const effectiveAy = row.academic_year_label || filters.academicYear || "2026-2027";
    const k = overviewKey({
      facultyStaffLinkId: Number(row.faculty_staff_link_id),
      subjectId: Number(row.subject_id),
      branchId: Number(row.branch_id),
      yearOfStudy: row.year_of_study != null ? Number(row.year_of_study) : null,
      semesterNumber: row.semester_number != null ? Number(row.semester_number) : null,
      sectionName: row.section_name,
      academicYear: effectiveAy,
    });
    const entry = scheduleMetaByKey.get(k);
    if (entry && !entry.semStart && !entry.semEnd) {
      const { semStart, semEnd } = resolveSemDates({
        collegeId: row.college_id != null ? Number(row.college_id) : null,
        courseId: row.course_id != null ? Number(row.course_id) : null,
        yearOfStudy: row.year_of_study != null ? Number(row.year_of_study) : null,
        batch: row.batch ?? null,
        semesterNumber: row.semester_number != null ? Number(row.semester_number) : null,
        academicYear: effectiveAy,
      });
      entry.semStart = semStart;
      entry.semEnd = semEnd;
    }
  }

  const hydratedPlans = await hydratePlans(planRows);

  const planByExactKey = new Map<string, LessonPlanDto>();
  const matchedPlanIds = new Set<number>();
  for (const p of hydratedPlans) {
    const k = overviewKey({
      facultyStaffLinkId: p.facultyStaffLinkId,
      subjectId: p.subjectId,
      branchId: p.branchId,
      yearOfStudy: p.yearOfStudy,
      semesterNumber: p.semesterNumber,
      sectionName: p.sectionName,
      academicYear: p.academicYear,
    });
    if (!planByExactKey.has(k)) {
      planByExactKey.set(k, p);
    }
  }

  const items: LessonPlanOverviewItem[] = assignmentRows.map((row) => {
    const effectiveAy = row.academic_year_label || filters.academicYear || "2026-2027";
    const k = overviewKey({
      facultyStaffLinkId: Number(row.faculty_staff_link_id),
      subjectId: Number(row.subject_id),
      branchId: Number(row.branch_id),
      yearOfStudy: row.year_of_study != null ? Number(row.year_of_study) : null,
      semesterNumber: row.semester_number != null ? Number(row.semester_number) : null,
      sectionName: row.section_name,
      academicYear: effectiveAy,
    });
    const matchedPlan = planByExactKey.get(k) ?? null;
    if (matchedPlan) {
      matchedPlanIds.add(matchedPlan.id);
    }

    const weeklyPeriods = Number(row.weekly_periods) || 0;
    const schedMeta = scheduleMetaByKey.get(k);
    const { actualSlots: timetableActualSlots, isEstimated: timetableActualIsEstimated } =
      calculateTimetableActualSlots(
        schedMeta?.dayPeriods ?? new Map(),
        schedMeta?.semStart ?? null,
        schedMeta?.semEnd ?? null,
        weeklyPeriods,
      );
    const plannedSlots = matchedPlan ? matchedPlan.totalSlots : 0;
    const hasSlotConflict =
      matchedPlan != null && timetableActualSlots > 0 && plannedSlots < timetableActualSlots;
    const slotDifference = matchedPlan ? Math.round((plannedSlots - timetableActualSlots) * 10) / 10 : 0;

    return {
      key: k,
      facultyStaffLinkId: Number(row.faculty_staff_link_id),
      facultyName: row.faculty_name || `Staff #${row.faculty_staff_link_id}`,
      facultyHrmsId: row.faculty_hrms_id,
      facultyDepartment: row.faculty_department,
      subjectId: Number(row.subject_id),
      subjectCode: row.subject_code,
      subjectName: row.subject_name || `Subject #${row.subject_id}`,
      slotType: row.slot_type || "theory",
      weeklyPeriods,
      timetableActualSlots,
      timetableActualIsEstimated,
      hasSlotConflict,
      slotDifference,
      collegeId: row.college_id != null ? Number(row.college_id) : null,
      courseId: row.course_id != null ? Number(row.course_id) : null,
      branchId: Number(row.branch_id),
      yearOfStudy: row.year_of_study != null ? Number(row.year_of_study) : null,
      semesterNumber: row.semester_number != null ? Number(row.semester_number) : null,
      sectionName: row.section_name,
      batch: row.batch,
      academicYear: row.academic_year_label || filters.academicYear || "2026-2027",
      status: matchedPlan ? "planned" : "pending",
      reviewStatus: matchedPlan ? matchedPlan.status : null,
      lessonPlan: matchedPlan,
    };
  });

  // Resolve missing collegeId/courseId on unmatched plans from student DB branch hierarchy
  const unmatchedPlans = hydratedPlans.filter((p) => !matchedPlanIds.has(p.id));
  const branchScopeMeta = new Map<number, { courseId: number; collegeId: number }>();
  const branchIdsNeedingLookup = [
    ...new Set(
      unmatchedPlans
        .filter((p) => (p.collegeId == null || p.courseId == null) && p.branchId > 0)
        .map((p) => p.branchId),
    ),
  ];
  if (branchIdsNeedingLookup.length > 0) {
    const metaRows = await queryStudent<Array<RowDataPacket & { branch_id: number; course_id: number; college_id: number }>>(
      `SELECT cb.id AS branch_id, cb.course_id, c.college_id
       FROM course_branches cb
       INNER JOIN courses c ON c.id = cb.course_id
       WHERE cb.id IN (${branchIdsNeedingLookup.map(() => "?").join(", ")})`,
      branchIdsNeedingLookup,
    ).catch(() => []);
    for (const m of metaRows) {
      branchScopeMeta.set(Number(m.branch_id), {
        courseId: Number(m.course_id),
        collegeId: Number(m.college_id),
      });
    }
  }

  // Include any saved lesson plans that weren't matched to a current timetable row
  for (const p of unmatchedPlans) {
    const resolvedMeta = p.branchId > 0 ? branchScopeMeta.get(p.branchId) : undefined;
    const effectiveCollegeId = p.collegeId ?? resolvedMeta?.collegeId ?? null;
    const effectiveCourseId = p.courseId ?? resolvedMeta?.courseId ?? null;

    if (scoped.collegeId != null && effectiveCollegeId !== scoped.collegeId) {
      continue;
    }
    if (
      scoped.collegeId == null &&
      scoped.collegeIds?.length &&
      (effectiveCollegeId == null || !scoped.collegeIds.includes(effectiveCollegeId))
    ) {
      continue;
    }
    if (filters.courseId && effectiveCourseId !== filters.courseId) {
      continue;
    }

    const k = `plan::${p.id}`;
    items.push({
      key: k,
      facultyStaffLinkId: p.facultyStaffLinkId,
      facultyName: p.facultyName || p.facultyHrmsId || `User #${p.facultyUserId}`,
      facultyHrmsId: p.facultyHrmsId,
      facultyDepartment: p.branchName,
      subjectId: p.subjectId,
      subjectCode: p.subjectCode,
      subjectName: p.subjectName,
      slotType: p.planType === "experiments" ? "lab" : "theory",
      weeklyPeriods: 0,
      timetableActualSlots: 0,
      timetableActualIsEstimated: false,
      hasSlotConflict: false,
      slotDifference: 0,
      collegeId: effectiveCollegeId,
      courseId: effectiveCourseId,
      branchId: p.branchId,
      yearOfStudy: p.yearOfStudy,
      semesterNumber: p.semesterNumber,
      sectionName: p.sectionName,
      batch: p.batch,
      academicYear: p.academicYear,
      status: "planned",
      reviewStatus: p.status,
      lessonPlan: p,
    });
  }

  let plannedCount = 0;
  let pendingCount = 0;
  let draftCount = 0;
  let pendingHodCount = 0;
  let approvedCount = 0;
  let rejectedCount = 0;
  let conflictCount = 0;
  let totalTopics = 0;
  let totalSlots = 0;
  let totalTimetableActualSlots = 0;

  for (const item of items) {
    totalTimetableActualSlots += item.timetableActualSlots;
    if (item.hasSlotConflict) {
      conflictCount += 1;
    }
    if (item.status === "planned" && item.lessonPlan) {
      if (item.lessonPlan.status === "approved") {
        plannedCount += 1;
        approvedCount += 1;
        totalTopics += item.lessonPlan.totalTopics;
        totalSlots += item.lessonPlan.totalSlots;
      } else if (item.lessonPlan.status === "draft") {
        draftCount += 1;
      } else if (item.lessonPlan.status === "pending_hod") {
        pendingHodCount += 1;
      } else if (item.lessonPlan.status === "rejected") {
        rejectedCount += 1;
      }
    } else {
      pendingCount += 1;
    }
  }

  return {
    summary: {
      totalAssignments: items.length,
      plannedCount,
      pendingCount,
      draftCount,
      pendingHodCount,
      approvedCount,
      rejectedCount,
      conflictCount,
      totalTopics,
      totalSlots: Math.round(totalSlots * 10) / 10,
      totalTimetableActualSlots,
    },
    items,
  };
}
