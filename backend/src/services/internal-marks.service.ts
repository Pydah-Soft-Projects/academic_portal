import type { RowDataPacket, ResultSetHeader } from "mysql2";
import { queryAcademic, executeAcademic, queryStudent, queryExam, executeExam } from "../db/pools.js";

export type AccessLevel = "college" | "course" | "branch" | "individual";

export type AccessRule = {
  id: number;
  accessLevel: AccessLevel;
  collegeId: number | null;
  collegeName?: string;
  courseId: number | null;
  courseName?: string;
  branchId: number | null;
  branchName?: string;
  subjectId: number | null;
  subjectName?: string;
  subjectCode?: string;
  facultyStaffLinkId: number | null;
  facultyName?: string;
  academicYearLabel: string | null;
  isEnabled: boolean;
  createdBy: number | null;
  createdByName?: string;
  createdAt: string;
};

export type HierarchySubjectItem = {
  collegeId: number;
  collegeName: string;
  courseId: number;
  courseName: string;
  branchId: number;
  branchName: string;
  subjectId: number;
  subjectCode: string;
  subjectName: string;
  subjectType: string;
  credits: number;
  semester: number | null;
  year: number | null;
  regulationId?: number | null;
  regulationCode?: string | null;
  regulationName?: string | null;
  batch?: string | null;
  assignedFaculty: Array<{
    staffLinkId: number;
    displayName: string;
    employeeCode: string | null;
    departmentName: string | null;
    hrmsEmployeeId: string | null;
    accessStatus: "enabled" | "disabled";
    accessLevel: AccessLevel | "none";
    ruleId: number | null;
  }>;
  groupAccessStatus: "enabled" | "disabled" | "mixed";
  groupAccessLevel: AccessLevel | "none";
};

export type ApprovalConfigLevel = {
  id?: number;
  levelNumber: number;
  approverRoleKey: string;
  levelLabel: string;
  isActive: boolean;
};

export type InternalMarksStatus =
  | "draft"
  | "submitted"
  | "pending_approval"
  | "approved"
  | "rejected"
  | "returned"
  | "forwarded_to_ems"
  | "ems_sync_failed";

let schemaEnsured = false;

export async function ensureInternalMarksSchema() {
  if (schemaEnsured) return;

  await executeAcademic(`
    CREATE TABLE IF NOT EXISTS ap_internal_marks_access (
      id BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
      access_level ENUM('college', 'course', 'branch', 'individual') NOT NULL,
      college_id INT NULL,
      course_id INT NULL,
      branch_id INT NULL,
      subject_id INT NULL,
      faculty_staff_link_id BIGINT UNSIGNED NULL,
      academic_year_label VARCHAR(20) NULL,
      is_enabled TINYINT(1) NOT NULL DEFAULT 1,
      created_by BIGINT UNSIGNED NULL,
      updated_by BIGINT UNSIGNED NULL,
      created_at TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      KEY idx_im_access_scope (college_id, course_id, branch_id, subject_id, faculty_staff_link_id),
      KEY idx_im_access_level (access_level, is_enabled)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
  `);

  await executeAcademic(`
    CREATE TABLE IF NOT EXISTS ap_internal_marks_approval_configs (
      id BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
      college_id INT NULL,
      course_id INT NULL,
      branch_id INT NULL,
      level_number INT NOT NULL,
      approver_role_key VARCHAR(64) NOT NULL,
      level_label VARCHAR(100) NOT NULL,
      is_active TINYINT(1) NOT NULL DEFAULT 1,
      created_at TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      UNIQUE KEY uq_im_app_config (college_id, course_id, branch_id, level_number)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
  `);

  await executeAcademic(`
    CREATE TABLE IF NOT EXISTS ap_internal_marks_submissions (
      id BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
      college_id INT NOT NULL,
      course_id INT NOT NULL,
      branch_id INT NOT NULL,
      subject_id INT NOT NULL,
      academic_year_label VARCHAR(20) NOT NULL DEFAULT '2025-2026',
      semester_number TINYINT NULL,
      batch VARCHAR(32) NULL,
      section_name VARCHAR(64) NULL,
      faculty_staff_link_id BIGINT UNSIGNED NOT NULL,
      max_marks DECIMAL(5,2) NOT NULL DEFAULT 30.00,
      status ENUM('draft', 'submitted', 'pending_approval', 'approved', 'rejected', 'returned', 'forwarded_to_ems', 'ems_sync_failed') NOT NULL DEFAULT 'draft',
      current_approval_level INT NOT NULL DEFAULT 0,
      submitted_at DATETIME NULL,
      submitted_by BIGINT UNSIGNED NULL,
      ems_sync_status ENUM('not_synced', 'synced', 'failed') NOT NULL DEFAULT 'not_synced',
      ems_synced_at DATETIME NULL,
      ems_synced_by BIGINT UNSIGNED NULL,
      ems_sync_error TEXT NULL,
      created_at TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      KEY idx_im_sub_scope (college_id, course_id, branch_id, subject_id, faculty_staff_link_id),
      KEY idx_im_sub_status (status)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
  `);

  // Ensure ENUM column and EMS columns exist on existing ap_internal_marks_submissions table
  try {
    await executeAcademic(`
      ALTER TABLE ap_internal_marks_submissions
      MODIFY COLUMN status ENUM('draft', 'submitted', 'pending_approval', 'approved', 'rejected', 'returned', 'forwarded_to_ems', 'ems_sync_failed') NOT NULL DEFAULT 'draft'
    `);
  } catch {
    /* ignore */
  }

  try {
    await executeAcademic(`
      ALTER TABLE ap_internal_marks_submissions
      ADD COLUMN ems_sync_status ENUM('not_synced', 'synced', 'failed') NOT NULL DEFAULT 'not_synced',
      ADD COLUMN ems_synced_at DATETIME NULL,
      ADD COLUMN ems_synced_by BIGINT UNSIGNED NULL,
      ADD COLUMN ems_sync_error TEXT NULL
    `);
  } catch {
    /* ignore if columns already exist */
  }

  try {
    await executeAcademic(`
      ALTER TABLE ap_internal_marks_entries
      ADD COLUMN attendance_status ENUM('present', 'absent', 'not_eligible') NOT NULL DEFAULT 'present'
    `);
  } catch {
    /* ignore if column already exists */
  }

  try {
    await executeAcademic(`
      ALTER TABLE ap_internal_marks_entries
      ADD COLUMN component_marks JSON NULL
    `);
  } catch {
    /* ignore if column already exists */
  }

  await executeAcademic(`
    CREATE TABLE IF NOT EXISTS ap_internal_marks_entries (
      id BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
      submission_id BIGINT UNSIGNED NOT NULL,
      student_db_id INT NOT NULL,
      admission_number VARCHAR(100) NOT NULL,
      roll_number VARCHAR(100) NULL,
      student_name VARCHAR(255) NULL,
      marks_obtained DECIMAL(5,2) NULL,
      max_marks DECIMAL(5,2) NOT NULL DEFAULT 30.00,
      remarks VARCHAR(255) NULL,
      attendance_status ENUM('present', 'absent', 'not_eligible') NOT NULL DEFAULT 'present',
      component_marks JSON NULL,
      created_at TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      UNIQUE KEY uq_im_entry_student (submission_id, student_db_id),
      CONSTRAINT fk_im_entry_sub FOREIGN KEY (submission_id) REFERENCES ap_internal_marks_submissions(id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
  `);

  await executeAcademic(`
    CREATE TABLE IF NOT EXISTS ap_internal_marks_approvals (
      id BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
      submission_id BIGINT UNSIGNED NOT NULL,
      approval_level INT NOT NULL,
      approver_user_id BIGINT UNSIGNED NOT NULL,
      approver_role_key VARCHAR(64) NOT NULL,
      action ENUM('submit', 'approve', 'reject', 'return', 'revoke') NOT NULL,
      previous_status VARCHAR(50) NOT NULL,
      new_status VARCHAR(50) NOT NULL,
      comments TEXT NULL,
      created_at TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP,
      CONSTRAINT fk_im_app_sub FOREIGN KEY (submission_id) REFERENCES ap_internal_marks_submissions(id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
  `);

  await executeAcademic(`
    CREATE TABLE IF NOT EXISTS ap_assignment_cycle_windows (
      id BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
      scope_key VARCHAR(180) NULL,
      synthetic_exam_id INT NULL,
      ris_id INT NOT NULL,
      cycle_index INT NOT NULL,
      college_id INT NULL,
      course_id INT NULL,
      batch VARCHAR(50) NULL,
      year_of_study INT NULL,
      semester_number INT NULL,
      start_date DATE NULL,
      end_date DATE NULL,
      component_windows JSON NULL,
      updated_by BIGINT UNSIGNED NULL,
      created_at TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      UNIQUE KEY uq_ap_assign_win_exam (synthetic_exam_id),
      UNIQUE KEY uq_ap_assign_win_scope (scope_key)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
  `);

  try {
    await executeAcademic(`
      ALTER TABLE ap_assignment_cycle_windows
      MODIFY COLUMN synthetic_exam_id INT NULL
    `);
  } catch {
    /* ignore */
  }

  try {
    await executeAcademic(`
      ALTER TABLE ap_assignment_cycle_windows
      ADD COLUMN scope_key VARCHAR(180) NULL,
      ADD COLUMN college_id INT NULL,
      ADD COLUMN course_id INT NULL,
      ADD COLUMN batch VARCHAR(50) NULL,
      ADD COLUMN year_of_study INT NULL,
      ADD COLUMN semester_number INT NULL,
      ADD UNIQUE KEY uq_ap_assign_win_scope (scope_key)
    `);
  } catch {
    /* ignore if columns already exist */
  }

  try {
    await executeAcademic(`
      ALTER TABLE ap_assignment_cycle_windows
      ADD COLUMN component_windows JSON NULL
    `);
  } catch {
    /* ignore if column already exists */
  }

  await executeAcademic(`
    CREATE TABLE IF NOT EXISTS ap_assignment_subject_windows (
      id BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
      synthetic_exam_id INT NOT NULL,
      branch_id INT NOT NULL,
      subject_id INT NOT NULL,
      faculty_staff_link_id BIGINT UNSIGNED NOT NULL DEFAULT 0,
      section_name VARCHAR(32) NOT NULL DEFAULT '',
      component_windows JSON NULL,
      end_date DATE NULL,
      updated_by BIGINT UNSIGNED NULL,
      created_at TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      UNIQUE KEY uq_ap_assign_sub_win (synthetic_exam_id, branch_id, subject_id, faculty_staff_link_id, section_name)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
  `);

  try {
    await executeAcademic(`
      ALTER TABLE ap_assignment_subject_windows
      ADD COLUMN section_name VARCHAR(32) NOT NULL DEFAULT '',
      DROP INDEX uq_ap_assign_sub_win,
      ADD UNIQUE KEY uq_ap_assign_sub_win (synthetic_exam_id, branch_id, subject_id, faculty_staff_link_id, section_name)
    `);
  } catch {
    /* ignore if already migrated */
  }

  await executeAcademic(`
    CREATE TABLE IF NOT EXISTS ap_exam_notification_access_configs (
      id BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
      exam_id INT NOT NULL,
      start_date DATE NULL,
      days_count INT NULL,
      end_date DATE NULL,
      is_enabled TINYINT(1) NOT NULL DEFAULT 1,
      updated_by BIGINT UNSIGNED NULL,
      created_at TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      UNIQUE KEY uq_ap_exam_notif_cfg (exam_id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
  `);

  await executeAcademic(`
    CREATE TABLE IF NOT EXISTS ap_internal_marks_audit_logs (
      id BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
      actor_user_id BIGINT UNSIGNED NOT NULL,
      action VARCHAR(100) NOT NULL,
      entity_type VARCHAR(100) NOT NULL,
      entity_id BIGINT UNSIGNED NULL,
      college_id INT NULL,
      course_id INT NULL,
      branch_id INT NULL,
      subject_id INT NULL,
      faculty_staff_link_id BIGINT UNSIGNED NULL,
      details_json JSON NULL,
      ip_address VARCHAR(64) NULL,
      created_at TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP,
      KEY idx_im_audit_actor (actor_user_id),
      KEY idx_im_audit_entity (entity_type, entity_id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
  `);

  // Ensure DB Permissions exist in ap_permissions & ap_role_permissions
  try {
    await executeAcademic(`
      INSERT INTO ap_permissions (permission_key, module, action, display_name, description, is_active)
      VALUES
        ('internal_marks.view', 'internal_marks', 'view', 'View Internal Marks', 'View subjects, assigned faculty, internal marks access status, and student marks.', 1),
        ('internal_marks.edit', 'internal_marks', 'edit', 'Edit Internal Marks & Upload Access', 'Modify internal marks upload access rules, enter marks, submit, and approve submissions.', 1),
        ('internal_marks_mgmt.view', 'internal_marks_mgmt', 'view', 'View Internal Marks Management', 'View subject hierarchy, internal marks access status, access rules, approval workflows, and audit logs.', 1),
        ('internal_marks_mgmt.edit', 'internal_marks_mgmt', 'edit', 'Edit Internal Marks Access & Configs', 'Configure college/course/branch/faculty upload access rules, approval workflow levels, and system settings.', 1)
      ON DUPLICATE KEY UPDATE display_name = VALUES(display_name), description = VALUES(description), is_active = 1
    `);

    // Grant internal_marks.view and internal_marks.edit to academic & teaching staff
    await executeAcademic(`
      INSERT IGNORE INTO ap_role_permissions (role_id, permission_id)
      SELECT r.id, p.id
      FROM ap_roles r
      CROSS JOIN ap_permissions p
      WHERE p.permission_key IN ('internal_marks.view', 'internal_marks.edit')
        AND r.role_key IN ('super_admin', 'principal', 'vice_principal', 'hod', 'class_teacher', 'staff')
    `);

    // Grant internal_marks_mgmt.view and internal_marks_mgmt.edit to leadership / oversight roles
    await executeAcademic(`
      INSERT IGNORE INTO ap_role_permissions (role_id, permission_id)
      SELECT r.id, p.id
      FROM ap_roles r
      CROSS JOIN ap_permissions p
      WHERE p.permission_key IN ('internal_marks_mgmt.view', 'internal_marks_mgmt.edit')
        AND r.role_key IN ('super_admin', 'principal', 'vice_principal', 'hod')
    `);
  } catch (err) {
    console.warn("Could not seed internal_marks permissions:", err);
  }

  // Seed default approval workflow levels if missing
  try {
    const existingConfigs = await queryAcademic<RowDataPacket[]>(
      `SELECT id FROM ap_internal_marks_approval_configs LIMIT 1`
    );
    if (existingConfigs.length === 0) {
      await executeAcademic(`
        INSERT INTO ap_internal_marks_approval_configs (college_id, course_id, branch_id, level_number, approver_role_key, level_label, is_active)
        VALUES
          (NULL, NULL, NULL, 1, 'hod', 'HOD Approval', 1),
          (NULL, NULL, NULL, 2, 'principal', 'Principal Approval', 1)
      `);
    }
  } catch (err) {
    console.warn("Could not seed default approval configs:", err);
  }

  schemaEnsured = true;
}

/** Audit logger helper */
export async function logAudit(data: {
  actorUserId: number;
  action: string;
  entityType: string;
  entityId?: number | null;
  collegeId?: number | null;
  courseId?: number | null;
  branchId?: number | null;
  subjectId?: number | null;
  facultyStaffLinkId?: number | null;
  details?: Record<string, unknown>;
  ipAddress?: string | null;
}) {
  await executeAcademic(
    `
    INSERT INTO ap_internal_marks_audit_logs
      (actor_user_id, action, entity_type, entity_id, college_id, course_id, branch_id, subject_id, faculty_staff_link_id, details_json, ip_address)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `,
    [
      data.actorUserId,
      data.action,
      data.entityType,
      data.entityId ?? null,
      data.collegeId ?? null,
      data.courseId ?? null,
      data.branchId ?? null,
      data.subjectId ?? null,
      data.facultyStaffLinkId ?? null,
      data.details ? JSON.stringify(data.details) : null,
      data.ipAddress ?? null,
    ]
  );
}

function todayIsoIst(): string {
  return new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
}

function toIsoDateOnly(val: unknown): string | null {
  if (!val) return null;
  if (val instanceof Date) {
    return val.toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
  }
  const s = String(val).trim();
  const match = s.match(/^\d{4}-\d{2}-\d{2}/);
  return match ? match[0] : null;
}

function isDateWithinPeriod(
  today: string,
  startDate: string | null,
  endDate: string | null,
): boolean {
  if (!endDate) return false;
  if (today > endDate) return false;
  if (startDate && today < startDate) return false;
  return true;
}

function addDaysIso(isoDate: string, days: number): string {
  const [y, m, d] = isoDate.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return dt.toISOString().slice(0, 10);
}

function diffDaysIso(fromIso: string, toIso: string): number {
  const [y1, m1, d1] = fromIso.split("-").map(Number);
  const [y2, m2, d2] = toIso.split("-").map(Number);
  const t1 = Date.UTC(y1, m1 - 1, d1);
  const t2 = Date.UTC(y2, m2 - 1, d2);
  return Math.round((t2 - t1) / 86400000);
}

type ExamWindowConfigRow = {
  exam_id: number;
  start_date: string | null;
  days_count: number | null;
  end_date: string | null;
  is_enabled: number;
};

type ResolvedExamWindow = {
  startDate: string | null;
  endDate: string | null;
  daysCount: number | null;
  isEnabled: boolean;
  isOpen: boolean;
  windowStatus: "open" | "closed" | "upcoming" | "not_configured";
  daysRemaining: number | null;
  daysClosedAgo: number | null;
};

function resolveExamNotificationWindow(
  exam: {
    status?: string | null;
    applicationStartDate?: unknown;
    examinationStartDate?: unknown;
    publishedAt?: unknown;
    applicationEndDate?: unknown;
    examinationEndDate?: unknown;
  },
  config?: ExamWindowConfigRow | null,
  today: string = todayIsoIst(),
): ResolvedExamWindow {
  const startDate =
    (config?.start_date ? toIsoDateOnly(config.start_date) : null) ||
    toIsoDateOnly(exam.applicationStartDate) ||
    toIsoDateOnly(exam.examinationStartDate) ||
    toIsoDateOnly(exam.publishedAt);

  const daysCount =
    config?.days_count != null && Number(config.days_count) > 0
      ? Number(config.days_count)
      : null;

  let endDate: string | null = null;
  if (daysCount != null && startDate) {
    endDate = addDaysIso(startDate, daysCount - 1);
  } else if (config?.end_date) {
    endDate = toIsoDateOnly(config.end_date);
  } else {
    endDate = toIsoDateOnly(exam.applicationEndDate) || toIsoDateOnly(exam.examinationEndDate);
  }

  const isEnabled = config ? Number(config.is_enabled) === 1 : true;
  const isPublished = !exam.status || exam.status === "published" || exam.status === "approved";

  if (!endDate || !isEnabled || !isPublished) {
    return {
      startDate,
      endDate,
      daysCount,
      isEnabled,
      isOpen: false,
      windowStatus: !isEnabled ? "closed" : "not_configured",
      daysRemaining: null,
      daysClosedAgo: null,
    };
  }

  if (startDate && today < startDate) {
    return {
      startDate,
      endDate,
      daysCount,
      isEnabled,
      isOpen: false,
      windowStatus: "upcoming",
      daysRemaining: diffDaysIso(today, startDate),
      daysClosedAgo: null,
    };
  }

  if (today > endDate) {
    return {
      startDate,
      endDate,
      daysCount,
      isEnabled,
      isOpen: false,
      windowStatus: "closed",
      daysRemaining: 0,
      daysClosedAgo: diffDaysIso(endDate, today),
    };
  }

  return {
    startDate,
    endDate,
    daysCount,
    isEnabled,
    isOpen: true,
    windowStatus: "open",
    daysRemaining: diffDaysIso(today, endDate) + 1,
    daysClosedAgo: null,
  };
}

export async function upsertExamNotificationAccessConfig(
  actorUserId: number,
  input: {
    examId: number;
    startDate?: string | null;
    daysCount?: number | null;
    isEnabled?: boolean;
  },
) {
  await ensureInternalMarksSchema();
  const examId = Number(input.examId);
  if (!Number.isFinite(examId) || examId <= 0) {
    throw Object.assign(new Error("Invalid EMS exam ID"), { status: 400 });
  }

  const examRows = await queryExam<
    (RowDataPacket & {
      id: number;
      name: string;
      applicationStartDate: string | null;
      examinationStartDate: string | null;
      publishedAt: string | null;
    })[]
  >(
    `SELECT id, name,
            DATE_FORMAT(applicationStartDate, '%Y-%m-%d') AS applicationStartDate,
            DATE_FORMAT(examinationStartDate, '%Y-%m-%d') AS examinationStartDate,
            DATE_FORMAT(publishedAt, '%Y-%m-%d') AS publishedAt
     FROM exams WHERE id = ? LIMIT 1`,
    [examId],
  );
  const exam = examRows[0];
  if (!exam) {
    throw Object.assign(new Error("EMS exam notification not found"), { status: 404 });
  }

  const startDate =
    toIsoDateOnly(input.startDate) ||
    toIsoDateOnly(exam.applicationStartDate) ||
    toIsoDateOnly(exam.examinationStartDate) ||
    toIsoDateOnly(exam.publishedAt) ||
    todayIsoIst();

  const daysCount =
    input.daysCount != null && Number.isFinite(Number(input.daysCount)) && Number(input.daysCount) > 0
      ? Math.round(Number(input.daysCount))
      : null;

  const endDate = daysCount != null && startDate ? addDaysIso(startDate, daysCount - 1) : null;
  const isEnabled = input.isEnabled === false ? 0 : 1;

  await executeAcademic(
    `INSERT INTO ap_exam_notification_access_configs
       (exam_id, start_date, days_count, end_date, is_enabled, updated_by)
     VALUES (?, ?, ?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE
       start_date = VALUES(start_date),
       days_count = VALUES(days_count),
       end_date = VALUES(end_date),
       is_enabled = VALUES(is_enabled),
       updated_by = VALUES(updated_by)`,
    [examId, startDate, daysCount, endDate, isEnabled, actorUserId],
  );

  await logAudit({
    actorUserId,
    action: "UPDATE_EXAM_ACCESS_WINDOW",
    entityType: "exam_notification",
    entityId: examId,
    details: { examName: exam.name, startDate, daysCount, endDate, isEnabled: isEnabled === 1 },
  });

  return {
    examId,
    startDate,
    daysCount,
    endDate,
    isEnabled: isEnabled === 1,
  };
}

export async function upsertAssignmentCycleWindow(
  actorUserId: number,
  input: {
    syntheticExamId: number;
    startDate?: string | null;
    endDate?: string | null;
    componentWindows?: Record<string, { startDate?: string | null; endDate?: string | null }> | null;
  },
) {
  await ensureInternalMarksSchema();
  const idNum = Number(input.syntheticExamId);
  if (!Number.isFinite(idNum) || idNum >= 0) {
    throw Object.assign(new Error("Invalid assignment cycle ID"), { status: 400 });
  }
  const absVal = Math.abs(idNum);
  const risId = Math.floor(absVal / 100);
  const cycleIndex = (absVal % 100) - 1;

  let startDate = toIsoDateOnly(input.startDate);
  let endDate = toIsoDateOnly(input.endDate);
  let normalizedCompWindows: Record<string, { startDate: string | null; endDate: string | null }> | null = null;

  if (input.componentWindows && typeof input.componentWindows === "object") {
    normalizedCompWindows = {};
    const starts: string[] = [];
    const ends: string[] = [];
    for (const [code, win] of Object.entries(input.componentWindows)) {
      const s = toIsoDateOnly(win?.startDate);
      const e = toIsoDateOnly(win?.endDate);
      if (s && e && s > e) {
        throw Object.assign(new Error(`Start date cannot be after end date for ${code}`), { status: 400 });
      }
      normalizedCompWindows[code] = { startDate: s, endDate: e };
      if (s) starts.push(s);
      if (e) ends.push(e);
    }
    if (starts.length > 0) startDate = starts.sort()[0];
    if (ends.length > 0) endDate = ends.sort()[ends.length - 1];
  } else if (startDate && endDate && startDate > endDate) {
    throw Object.assign(new Error("Start date cannot be after end date"), { status: 400 });
  }

  const compWinJson = normalizedCompWindows ? JSON.stringify(normalizedCompWindows) : null;

  const updated = await executeAcademic(
    `UPDATE ap_assignment_cycle_windows
     SET start_date = ?, end_date = ?, component_windows = ?, updated_by = ?, updated_at = NOW()
     WHERE synthetic_exam_id = ?`,
    [startDate, endDate, compWinJson, actorUserId, idNum],
  );

  if (updated.affectedRows === 0) {
    await executeAcademic(
      `
      INSERT INTO ap_assignment_cycle_windows
        (synthetic_exam_id, ris_id, cycle_index, start_date, end_date, component_windows, updated_by)
      VALUES (?, ?, ?, ?, ?, ?, ?)
      ON DUPLICATE KEY UPDATE
        start_date = VALUES(start_date),
        end_date = VALUES(end_date),
        component_windows = VALUES(component_windows),
        updated_by = VALUES(updated_by),
        updated_at = NOW()
      `,
      [idNum, risId, cycleIndex, startDate, endDate, compWinJson, actorUserId],
    );
  }

  return {
    syntheticExamId: idNum,
    startDate,
    endDate,
    componentWindows: normalizedCompWindows,
    success: true,
  };
}

export async function upsertAssignmentSubjectWindow(
  actorUserId: number,
  input: {
    syntheticExamId: number;
    branchId: number;
    subjectId: number;
    facultyStaffLinkId?: number | null;
    sectionName?: string | null;
    componentWindows: Record<string, { startDate?: string | null; endDate?: string | null }>;
  },
) {
  await ensureInternalMarksSchema();
  const idNum = Number(input.syntheticExamId);
  if (!Number.isFinite(idNum) || idNum >= 0) {
    throw Object.assign(new Error("Invalid assignment cycle ID"), { status: 400 });
  }
  const branchId = Number(input.branchId);
  const subjectId = Number(input.subjectId);
  const facultyId = input.facultyStaffLinkId ? Number(input.facultyStaffLinkId) : 0;
  const secNorm = normalizeSectionParam(input.sectionName) ?? "";

  const normalized: ComponentWindowMap = {};
  const ends: string[] = [];
  for (const [code, win] of Object.entries(input.componentWindows || {})) {
    const e = toIsoDateOnly(win?.endDate);
    normalized[code] = { startDate: null, endDate: e };
    if (e) ends.push(e);
  }
  const maxEnd = ends.length > 0 ? ends.sort()[ends.length - 1] : null;
  const compWinJson = JSON.stringify(normalized);

  await executeAcademic(
    `
    INSERT INTO ap_assignment_subject_windows
      (synthetic_exam_id, branch_id, subject_id, faculty_staff_link_id, section_name, component_windows, end_date, updated_by)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    ON DUPLICATE KEY UPDATE
      component_windows = VALUES(component_windows),
      end_date = VALUES(end_date),
      updated_by = VALUES(updated_by),
      updated_at = NOW()
    `,
    [idNum, branchId, subjectId, facultyId, secNorm, compWinJson, maxEnd, actorUserId],
  );

  return {
    syntheticExamId: idNum,
    branchId,
    subjectId,
    facultyStaffLinkId: facultyId,
    sectionName: secNorm,
    endDate: maxEnd,
    componentWindows: normalized,
    success: true,
  };
}

type ResolvedAssignmentComponentWindow = {
  startDate: string | null;
  endDate: string | null;
  isOpen: boolean;
};

async function resolveAssignmentComponentWindows(params: {
  examId: number;
  branchId?: number | null;
  subjectId?: number | null;
  facultyStaffLinkId?: number | null;
  section?: string | null;
  componentCodes?: string[];
}): Promise<Record<string, ResolvedAssignmentComponentWindow>> {
  const today = todayIsoIst();
  const normSec = normalizeSectionParam(params.section) ?? "";
  const facultyId = params.facultyStaffLinkId ? Number(params.facultyStaffLinkId) : 0;

  const [cycleRows, subWinRows] = await Promise.all([
    queryAcademic<
      (RowDataPacket & {
        start_date: string | null;
        end_date: string | null;
        component_windows: string | ComponentWindowMap | null;
      })[]
    >(
      `SELECT DATE_FORMAT(start_date, '%Y-%m-%d') AS start_date,
              DATE_FORMAT(end_date, '%Y-%m-%d') AS end_date,
              component_windows
       FROM ap_assignment_cycle_windows
       WHERE synthetic_exam_id = ?
       LIMIT 1`,
      [params.examId],
    ).catch(() => []),
    params.branchId && params.subjectId
      ? queryAcademic<
          (RowDataPacket & {
            faculty_staff_link_id: number;
            section_name: string;
            end_date: string | null;
            component_windows: string | ComponentWindowMap | null;
          })[]
        >(
          `SELECT faculty_staff_link_id,
                  COALESCE(section_name, '') AS section_name,
                  DATE_FORMAT(end_date, '%Y-%m-%d') AS end_date,
                  component_windows
           FROM ap_assignment_subject_windows
           WHERE synthetic_exam_id = ? AND branch_id = ? AND subject_id = ?
             AND faculty_staff_link_id IN (?, 0)
             AND COALESCE(section_name, '') IN (?, '')`,
          [params.examId, params.branchId, params.subjectId, facultyId, normSec],
        ).catch(() => [])
      : Promise.resolve([]),
  ]);

  const cycleRow = cycleRows[0];
  const cycleCompWin = parseComponentWindowsJson(cycleRow?.component_windows);
  const cycleFallbackStart = toIsoDateOnly(cycleRow?.start_date);
  const cycleFallbackEnd = toIsoDateOnly(cycleRow?.end_date);

  // Pick highest-precedence subject override:
  // 1. (facultyId, normSec)  2. (facultyId, '')  3. (0, normSec)  4. (0, '')
  const pickRow = (fId: number, sec: string) =>
    subWinRows.find(
      (r) =>
        Number(r.faculty_staff_link_id) === fId &&
        (normalizeSectionParam(r.section_name) ?? "") === sec,
    );

  const matchedSubRow =
    (facultyId > 0 && normSec ? pickRow(facultyId, normSec) : undefined) ||
    (facultyId > 0 ? pickRow(facultyId, "") : undefined) ||
    (normSec ? pickRow(0, normSec) : undefined) ||
    pickRow(0, "");

  const subCompWin = matchedSubRow ? parseComponentWindowsJson(matchedSubRow.component_windows) : {};
  const subFallbackEnd = matchedSubRow ? toIsoDateOnly(matchedSubRow.end_date) : null;

  const allCodes = new Set<string>([
    ...(params.componentCodes || []),
    ...Object.keys(cycleCompWin),
    ...Object.keys(subCompWin),
  ]);

  const resolved: Record<string, ResolvedAssignmentComponentWindow> = {};
  for (const code of allCodes) {
    const subEntry = subCompWin[code];
    const cycEntry = cycleCompWin[code];
    let startDate: string | null = null;
    let endDate: string | null = null;

    if (matchedSubRow) {
      if (subEntry) {
        startDate = subEntry.startDate ?? null;
        endDate = subEntry.endDate ?? null;
      } else if (Object.keys(subCompWin).length === 0 && subFallbackEnd) {
        endDate = subFallbackEnd;
      } else if (cycEntry) {
        startDate = cycEntry.startDate ?? null;
        endDate = cycEntry.endDate ?? null;
      }
    } else if (cycEntry) {
      startDate = cycEntry.startDate ?? null;
      endDate = cycEntry.endDate ?? null;
    } else if (Object.keys(cycleCompWin).length === 0 && cycleFallbackEnd) {
      startDate = cycleFallbackStart;
      endDate = cycleFallbackEnd;
    }

    resolved[code] = {
      startDate,
      endDate,
      isOpen: isDateWithinPeriod(today, startDate, endDate),
    };
  }

  return resolved;
}

async function hasActiveAutoWindowAccess(params: {
  collegeId: number;
  courseId: number;
  branchId: number;
  subjectId?: number;
  facultyStaffLinkId?: number;
  section?: string | null;
  examId?: number | null;
}): Promise<boolean> {
  const today = todayIsoIst();

  if (params.examId != null && params.examId < 0) {
    const resolved = await resolveAssignmentComponentWindows({
      examId: params.examId,
      branchId: params.branchId,
      subjectId: params.subjectId,
      facultyStaffLinkId: params.facultyStaffLinkId,
      section: params.section,
    });
    return Object.values(resolved).some((w) => w.isOpen);
  }

  const examWhere =
    params.examId != null && params.examId > 0
      ? `id = ? AND status IN ('published', 'approved')`
      : `(examCategory = 'INTERNAL' OR (examCategory IS NULL AND (name LIKE '%Mid%' OR name LIKE '%Internal%'))) AND status IN ('published', 'approved')`;
  const examParams = params.examId != null && params.examId > 0 ? [params.examId] : [];

  const examRows = await queryExam<
    (RowDataPacket & {
      id: number;
      college: string | null;
      course: string | null;
      branch: string | null;
      examinationStartDate: string | null;
      examinationEndDate: string | null;
      applicationStartDate: string | null;
      applicationEndDate: string | null;
      publishedAt: string | null;
    })[]
  >(
    `SELECT id, college, course, branch,
            DATE_FORMAT(examinationStartDate, '%Y-%m-%d') AS examinationStartDate,
            DATE_FORMAT(examinationEndDate, '%Y-%m-%d') AS examinationEndDate,
            DATE_FORMAT(applicationStartDate, '%Y-%m-%d') AS applicationStartDate,
            DATE_FORMAT(applicationEndDate, '%Y-%m-%d') AS applicationEndDate,
            DATE_FORMAT(publishedAt, '%Y-%m-%d') AS publishedAt
     FROM exams
     WHERE ${examWhere}
     ORDER BY id DESC
     LIMIT 30`,
    examParams,
  ).catch(() => []);

  const examIds = examRows.map((e) => Number(e.id)).filter((id) => id > 0);
  const cfgRows = examIds.length > 0
    ? await queryAcademic<(RowDataPacket & ExamWindowConfigRow)[]>(
        `SELECT exam_id,
                DATE_FORMAT(start_date, '%Y-%m-%d') AS start_date,
                days_count,
                DATE_FORMAT(end_date, '%Y-%m-%d') AS end_date,
                is_enabled
         FROM ap_exam_notification_access_configs
         WHERE exam_id IN (${examIds.map(() => "?").join(",")})`,
        examIds,
      ).catch(() => [])
    : [];
  const cfgByExamId = new Map(cfgRows.map((c) => [Number(c.exam_id), c]));

  const openExams = examRows.filter((e) => {
    const win = resolveExamNotificationWindow(
      e,
      cfgByExamId.get(Number(e.id)) ?? null,
      today,
    );
    return win.isOpen;
  });

  if (openExams.length > 0) {
    if (params.examId != null && params.examId > 0) {
      return true;
    }
    const [colRows, metaRows] = await Promise.all([
      queryStudent<(RowDataPacket & { name: string })[]>(
        `SELECT name FROM colleges WHERE id = ? LIMIT 1`,
        [params.collegeId],
      ).catch(() => []),
      queryStudent<(RowDataPacket & { courseName: string; branchName: string })[]>(
        `SELECT c.name AS courseName, cb.name AS branchName
         FROM course_branches cb
         JOIN courses c ON c.id = cb.course_id
         WHERE cb.id = ? AND c.id = ? LIMIT 1`,
        [params.branchId, params.courseId],
      ).catch(() => []),
    ]);
    const colName = colRows[0]?.name?.trim().toLowerCase() || "";
    const courseName = metaRows[0]?.courseName?.trim().toLowerCase() || "";
    const branchName = metaRows[0]?.branchName?.trim().toLowerCase() || "";

    for (const ex of openExams) {
      if (ex.college && colName && ex.college.trim().toLowerCase() !== colName) continue;
      if (ex.course && courseName) {
        const allowedCourses = ex.course.split(",").map((s) => s.trim().toLowerCase()).filter(Boolean);
        if (allowedCourses.length > 0 && !allowedCourses.includes(courseName)) continue;
      }
      if (ex.branch && branchName) {
        const allowedBranches = ex.branch.split(",").map((s) => s.trim().toLowerCase()).filter((s) => s && s !== "all");
        if (allowedBranches.length > 0 && !allowedBranches.includes(branchName)) continue;
      }
      return true;
    }
  }

  if (params.examId == null) {
    const openAssignWin = await queryAcademic<RowDataPacket[]>(
      `SELECT 1 FROM ap_assignment_cycle_windows
       WHERE end_date IS NOT NULL
         AND end_date >= ?
         AND (start_date IS NULL OR start_date <= ?)
       LIMIT 1`,
      [today, today],
    ).catch(() => []);
    if (openAssignWin.length > 0) return true;
  }

  return false;
}

/** Strict EMS-Notification-Driven Access Resolution (No manual fallback rules) */
export async function resolveFacultySubjectAccess(
  collegeId: number,
  courseId: number,
  branchId: number,
  subjectId: number,
  facultyStaffLinkId: number,
  examId?: number | null,
  section?: string | null,
): Promise<{
  isEnabled: boolean;
  accessLevel: AccessLevel | "none";
  ruleId: number | null;
}> {
  await ensureInternalMarksSchema();

  if (examId == null) {
    return { isEnabled: false, accessLevel: "none", ruleId: null };
  }

  const autoOpen = await hasActiveAutoWindowAccess({
    collegeId,
    courseId,
    branchId,
    subjectId,
    facultyStaffLinkId,
    section,
    examId,
  });

  return {
    isEnabled: autoOpen,
    accessLevel: autoOpen ? "college" : "none",
    ruleId: null,
  };
}

/** Superadmin & HOD Hierarchy Listing */
type ComponentWindowMap = Record<string, { startDate: string | null; endDate: string | null }>;

function parseComponentWindowsJson(raw: unknown): ComponentWindowMap {
  if (!raw) return {};
  if (typeof raw === "string") {
    try {
      const parsed = JSON.parse(raw) as ComponentWindowMap;
      return parsed && typeof parsed === "object" ? parsed : {};
    } catch {
      return {};
    }
  }
  if (typeof raw === "object") {
    return raw as ComponentWindowMap;
  }
  return {};
}

type NonMandatoryAssignmentItem = {
  id: number;
  name: string;
  regulationId: number;
  regulationCode: string | null;
  collegeId: number | null;
  collegeName: string | null;
  courseId: number | null;
  courseName: string | null;
  batch: string | null;
  yearOfStudy: number | null;
  semester: number | null;
  startDate: string | null;
  endDate: string | null;
  publishedAt: string | null;
  subjectType: string;
  components: RegulationComponentDef[];
  componentWindows: ComponentWindowMap;
};

type RisCycleDef = {
  id?: string;
  name?: string;
  code?: string;
  combinationRule?: string;
  scaledMaxMarks?: number;
  mandatory?: boolean;
  assessments?: Array<{ id?: string; name?: string; code?: string; maxMarks?: number }>;
};

function makeAssessmentCode(name: string, index: number): string {
  const clean = name.trim();
  const asgnMatch = clean.match(/^assignment\s*(\d+)$/i);
  if (asgnMatch) return `ASGN${asgnMatch[1]}`;
  const assessMatch = clean.match(/^assessment\s*(\d+)$/i);
  if (assessMatch) return `ASSESS${assessMatch[1]}`;
  const alnum = clean.toUpperCase().replace(/[^A-Z0-9]/g, "");
  return alnum ? alnum.slice(0, 12) : `C${index + 1}`;
}

function extractRisCycles(ris: {
  evaluationComponents?: string | Record<string, unknown> | null;
  customFormula?: string | null;
  remarks?: string | null;
}): RisCycleDef[] {
  let parsed: Record<string, unknown> | null = null;
  if (typeof ris.evaluationComponents === "string") {
    try {
      parsed = JSON.parse(ris.evaluationComponents) as Record<string, unknown>;
    } catch {
      parsed = null;
    }
  } else if (typeof ris.evaluationComponents === "object" && ris.evaluationComponents) {
    parsed = ris.evaluationComponents;
  }

  const cycles: RisCycleDef[] = Array.isArray(parsed?.cycles)
    ? [...(parsed!.cycles as RisCycleDef[])]
    : [];

  const existingNames = new Set(
    cycles
      .map((c) => String(c.name || "").trim().toLowerCase().replace(/[^a-z0-9]/g, ""))
      .filter(Boolean),
  );

  const formulaSource = ris.customFormula || ris.remarks || "";
  if (formulaSource) {
    const blockRegex = /([A-Za-z0-9 _-]+?):\s*\[([^\]]+)\]/g;
    let match: RegExpExecArray | null;
    while ((match = blockRegex.exec(formulaSource)) !== null) {
      const rawName = match[1].trim();
      const normName = rawName.toLowerCase().replace(/[^a-z0-9]/g, "");
      if (!normName || existingNames.has(normName)) continue;

      const inner = match[2].trim();
      const colonIdx = inner.indexOf(":");
      const ruleRaw = colonIdx >= 0 ? inner.slice(0, colonIdx).trim().toUpperCase() : "SUM";
      const compsRaw = colonIdx >= 0 ? inner.slice(colonIdx + 1).trim() : inner;

      const combinationRule = ruleRaw.includes("AVERAGE")
        ? "AVERAGE"
        : ruleRaw.includes("WEIGHTED")
          ? "WEIGHTED"
          : "SUM";

      const assessments: Array<{ id: string; name: string; code: string; maxMarks: number }> = [];
      const parts = compsRaw.split("+");
      for (let i = 0; i < parts.length; i++) {
        const compMatch = parts[i].trim().match(/^(.+?)\s*\((\d+(?:\.\d+)?)M\)$/i);
        if (!compMatch) continue;
        const compName = compMatch[1].trim();
        const maxMarks = Number(compMatch[2]);
        if (!Number.isFinite(maxMarks) || maxMarks <= 0) continue;
        assessments.push({
          id: `formula-c${cycles.length + 1}-${assessments.length + 1}`,
          name: compName,
          code: makeAssessmentCode(compName, assessments.length),
          maxMarks,
        });
      }

      if (assessments.length > 0) {
        existingNames.add(normName);
        cycles.push({
          id: `formula-cycle-${cycles.length + 1}`,
          name: rawName,
          code: `CYCLE${cycles.length + 1}`,
          combinationRule,
          mandatory: false,
          assessments,
        });
      }
    }
  }

  return cycles;
}

async function listNonMandatoryAssignmentNotifications(): Promise<NonMandatoryAssignmentItem[]> {
  const risAutoRows = await queryExam<
    (RowDataPacket & {
      id: number;
      regulationId: number | null;
      regulationCode: string | null;
      subjectType: string | null;
      courseId: number | null;
      courseName: string | null;
      yearOfStudy: number | null;
      evaluationComponents: string | Record<string, unknown> | null;
      customFormula: string | null;
      remarks: string | null;
      updatedAt: string | null;
    })[]
  >(
    `SELECT id, regulationId, regulationCode, subjectType, courseId, courseName, yearOfStudy,
            evaluationComponents, customFormula, remarks, updatedAt
     FROM regulation_internal_settings
     WHERE status = 'ACTIVE' AND regulationId IS NOT NULL
       AND (evaluationComponents IS NOT NULL OR customFormula IS NOT NULL)
     ORDER BY id DESC`,
  ).catch(() => []);

  const regIds = Array.from(
    new Set(risAutoRows.map((r) => Number(r.regulationId)).filter((id) => Number.isFinite(id) && id > 0)),
  );
  if (regIds.length === 0) return [];

  const [scopeRows, existingWindows, activeSemesterRows] = await Promise.all([
    queryExam<
      (RowDataPacket & {
        regulationId: number;
        collegeId: number;
        collegeName: string | null;
        courseId: number;
        courseName: string | null;
        batch: string | null;
        yearOfStudy: number | null;
        semester: number | null;
      })[]
    >(
      `SELECT DISTINCT regulationId, collegeId, collegeName, courseId, courseName, batch, yearOfStudy, semester
       FROM subject_mapping_entries
       WHERE regulationId IN (${regIds.map(() => "?").join(",")})
       ORDER BY collegeId, courseId, batch, yearOfStudy, semester`,
      regIds,
    ).catch(() => []),
    queryAcademic<
      (RowDataPacket & {
        id: number;
        scope_key: string | null;
        synthetic_exam_id: number | null;
        start_date: string | null;
        end_date: string | null;
        component_windows: string | ComponentWindowMap | null;
      })[]
    >(
      `SELECT id, scope_key, synthetic_exam_id,
              DATE_FORMAT(start_date, '%Y-%m-%d') AS start_date,
              DATE_FORMAT(end_date, '%Y-%m-%d') AS end_date,
              component_windows
       FROM ap_assignment_cycle_windows`,
    ).catch(() => []),
    queryStudent<
      (RowDataPacket & {
        college_id: number | null;
        course_id: number | null;
        year_of_study: number | null;
        semester_number: number | null;
        start_date: string | null;
        end_date: string | null;
      })[]
    >(
      `SELECT sem.college_id, sem.course_id, sem.year_of_study, sem.semester_number,
              DATE_FORMAT(sem.start_date, '%Y-%m-%d') AS start_date,
              DATE_FORMAT(sem.end_date, '%Y-%m-%d') AS end_date
       FROM semesters sem
       WHERE sem.start_date IS NOT NULL AND sem.end_date IS NOT NULL`,
    ).catch(() => []),
  ]);

  const todaySemStr = todayIsoIst();
  const datedCourseKeys = new Set<string>();
  const activeSemesterKeys = new Set<string>();
  for (const sem of activeSemesterRows) {
    if (sem.course_id == null || sem.year_of_study == null || sem.semester_number == null) continue;
    const ccKey = `${sem.college_id ?? ""}:${sem.course_id}`;
    datedCourseKeys.add(ccKey);
    if (sem.start_date && sem.end_date && todaySemStr >= sem.start_date && todaySemStr <= sem.end_date) {
      activeSemesterKeys.add(`${sem.college_id ?? ""}:${sem.course_id}:${sem.year_of_study}:${sem.semester_number}`);
      activeSemesterKeys.add(`:${sem.course_id}:${sem.year_of_study}:${sem.semester_number}`);
    }
  }

  const winByScope = new Map(
    existingWindows.filter((w) => w.scope_key).map((w) => [String(w.scope_key), w]),
  );

  const items: NonMandatoryAssignmentItem[] = [];

  for (const ris of risAutoRows) {
    const cycles = extractRisCycles(ris);

    const matchingScopes = scopeRows.filter((sc) => {
      if (Number(sc.regulationId) !== Number(ris.regulationId)) return false;
      if (ris.courseId != null && Number(sc.courseId) !== Number(ris.courseId)) return false;
      if (ris.yearOfStudy != null && Number(sc.yearOfStudy) !== Number(ris.yearOfStudy)) return false;
      if (sc.courseId != null && sc.yearOfStudy != null && sc.semester != null) {
        const ccKey = `${sc.collegeId ?? ""}:${sc.courseId}`;
        const ccWildcardKey = `:${sc.courseId}`;
        if (datedCourseKeys.has(ccKey) || datedCourseKeys.has(ccWildcardKey)) {
          const exactActive = activeSemesterKeys.has(`${sc.collegeId ?? ""}:${sc.courseId}:${sc.yearOfStudy}:${sc.semester}`);
          const wildActive = activeSemesterKeys.has(`:${sc.courseId}:${sc.yearOfStudy}:${sc.semester}`);
          if (!exactActive && !wildActive) return false;
        }
      }
      return true;
    });

    const scopesToUse =
      matchingScopes.length > 0
        ? matchingScopes
        : [
            {
              regulationId: Number(ris.regulationId),
              collegeId: null as unknown as number,
              collegeName: null,
              courseId: ris.courseId ?? (null as unknown as number),
              courseName: ris.courseName ?? null,
              batch: null,
              yearOfStudy: ris.yearOfStudy ?? null,
              semester: null,
            },
          ];

    for (let idx = 0; idx < cycles.length; idx++) {
      const cycle = cycles[idx];
      if (cycle.mandatory !== false) continue;
      const hasAssessments =
        Array.isArray(cycle.assessments) &&
        cycle.assessments.some((a) => Number(a.maxMarks) > 0);
      if (!hasAssessments) continue;

      const cycleComponents: RegulationComponentDef[] = Array.isArray(cycle.assessments)
        ? cycle.assessments
            .map((a, aIdx) => ({
              id: String(a.id || `comp-${aIdx + 1}`),
              name: String(a.name || `Component ${aIdx + 1}`),
              code: String(a.code || a.id || `C${aIdx + 1}`),
              maxMarks: Number(a.maxMarks) || 0,
            }))
            .filter((a) => a.maxMarks > 0)
        : [];
      const cycleName = cycle.name || `Cycle ${idx + 1}`;
      for (const sc of scopesToUse) {
        const scopeKey = `${ris.id}:${idx}:${sc.collegeId ?? ""}:${sc.courseId ?? ""}:${sc.batch ?? ""}:${sc.yearOfStudy ?? ""}:${sc.semester ?? ""}`;
        let win = winByScope.get(scopeKey);
        let syntheticId = win?.synthetic_exam_id != null ? Number(win.synthetic_exam_id) : null;

        if (!win || syntheticId == null || syntheticId >= 0) {
          const ins = await executeAcademic(
            `INSERT INTO ap_assignment_cycle_windows
               (scope_key, ris_id, cycle_index, college_id, course_id, batch, year_of_study, semester_number)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?)
             ON DUPLICATE KEY UPDATE id = LAST_INSERT_ID(id)`,
            [
              scopeKey,
              Number(ris.id),
              idx,
              sc.collegeId ?? null,
              sc.courseId ?? null,
              sc.batch ?? null,
              sc.yearOfStudy ?? null,
              sc.semester ?? null,
            ],
          );
          const rowId = Number(ins.insertId);
          syntheticId = -(10000 + rowId);
          await executeAcademic(
            `UPDATE ap_assignment_cycle_windows
             SET synthetic_exam_id = IF(synthetic_exam_id IS NULL OR synthetic_exam_id >= 0, ?, synthetic_exam_id)
             WHERE id = ?`,
            [syntheticId, rowId],
          );
          const refreshed = await queryAcademic<
            (RowDataPacket & { synthetic_exam_id: number; start_date: string | null; end_date: string | null })[]
          >(
            `SELECT synthetic_exam_id,
                    DATE_FORMAT(start_date, '%Y-%m-%d') AS start_date,
                    DATE_FORMAT(end_date, '%Y-%m-%d') AS end_date
             FROM ap_assignment_cycle_windows WHERE id = ? LIMIT 1`,
            [rowId],
          );
          if (refreshed[0]) {
            syntheticId = Number(refreshed[0].synthetic_exam_id);
            win = {
              id: rowId,
              scope_key: scopeKey,
              synthetic_exam_id: syntheticId,
              start_date: refreshed[0].start_date,
              end_date: refreshed[0].end_date,
            } as any;
            winByScope.set(scopeKey, win!);
          }
        }

        const parts = [
          ris.regulationCode || "REG",
          sc.courseName || null,
          sc.yearOfStudy != null || sc.semester != null
            ? `${sc.yearOfStudy != null ? `Year ${sc.yearOfStudy}` : ""}${sc.yearOfStudy != null && sc.semester != null ? " " : ""}${sc.semester != null ? `Sem ${sc.semester}` : ""}`
            : null,
          sc.batch || null,
          cycleName,
        ].filter(Boolean);

        items.push({
          id: syntheticId!,
          name: parts.join(" - "),
          regulationId: Number(ris.regulationId),
          regulationCode: ris.regulationCode ?? null,
          collegeId: sc.collegeId ?? null,
          collegeName: sc.collegeName ?? null,
          courseId: sc.courseId ?? null,
          courseName: sc.courseName ?? null,
          batch: sc.batch ?? null,
          yearOfStudy: sc.yearOfStudy != null ? Number(sc.yearOfStudy) : null,
          semester: sc.semester != null ? Number(sc.semester) : null,
          startDate: win?.start_date ?? null,
          endDate: win?.end_date ?? null,
          publishedAt: toIsoDateOnly(ris.updatedAt),
          subjectType: (ris.subjectType || "theory").trim().toLowerCase(),
          components: cycleComponents,
          componentWindows: parseComponentWindowsJson(win?.component_windows),
        });
      }
    }
  }

  return items;
}

export type NotificationPendingSubjectItem = {
  branchName: string;
  subjectCode: string;
  subjectName: string;
  facultyNames: string[];
  submissionStatus: string;
};

export type ExamNotificationAccessItem = {
  id: number;
  name: string;
  type: string;
  examCategory: string;
  regulationId: number | null;
  regulationCode: string | null;
  college: string | null;
  collegeId: number | null;
  course: string | null;
  courseIds: number[];
  branch: string | null;
  branchIds: number[];
  batch: string | null;
  yearOfStudy: number | null;
  semester: number | null;
  status: string;
  examinationStartDate: string | null;
  examinationEndDate: string | null;
  applicationEndDate: string | null;
  publishedAt: string | null;
  isAutoWindowOpen?: boolean;
  daysCount?: number | null;
  windowStartDate?: string | null;
  windowEndDate?: string | null;
  isEnabled?: boolean;
  windowStatus?: "open" | "closed" | "upcoming" | "not_configured";
  daysRemaining?: number | null;
  daysClosedAgo?: number | null;
  subjectCount?: number;
  postedCount?: number;
  pendingCount?: number;
  pendingSubjects?: NotificationPendingSubjectItem[];
  components?: RegulationComponentDef[];
  componentWindows?: ComponentWindowMap;
  accessSummary: {
    hasCollegeAccess: boolean;
    activeCourseCount: number;
    activeBranchCount: number;
    activeIndividualCount: number;
    hasAutoWindowAccess?: boolean;
    isAnyAccessEnabled: boolean;
  };
};

export async function listExamNotificationsForAccess(filters: {
  collegeId?: number;
  collegeIds?: number[];
}): Promise<ExamNotificationAccessItem[]> {
  await ensureInternalMarksSchema();

  const [examRows, colleges, courses, branches, regulations, cfgRows, report] = await Promise.all([
    queryExam<
      (RowDataPacket & {
        id: number;
        name: string;
        type: string;
        regulationId: number | null;
        college: string | null;
        course: string | null;
        branch: string | null;
        batch: string | null;
        yearOfStudy: number | null;
        semester: number | null;
        status: string;
        examinationStartDate: string | null;
        examinationEndDate: string | null;
        applicationStartDate: string | null;
        applicationEndDate: string | null;
        publishedAt: string | null;
        examCategory: string | null;
      })[]
    >(
      `
      SELECT
        id, name, type, regulationId, college, course, branch, batch,
        yearOfStudy, semester, status,
        DATE_FORMAT(examinationStartDate, '%Y-%m-%d') AS examinationStartDate,
        DATE_FORMAT(examinationEndDate, '%Y-%m-%d') AS examinationEndDate,
        DATE_FORMAT(applicationStartDate, '%Y-%m-%d') AS applicationStartDate,
        DATE_FORMAT(applicationEndDate, '%Y-%m-%d') AS applicationEndDate,
        DATE_FORMAT(publishedAt, '%Y-%m-%d') AS publishedAt,
        examCategory
      FROM exams
      WHERE (examCategory = 'INTERNAL' OR (examCategory IS NULL AND (name LIKE '%Mid%' OR name LIKE '%Internal%')))
        AND (status = 'published' OR status = 'approved' OR status = 'draft')
      ORDER BY id DESC
      LIMIT 40
      `,
    ),
    queryStudent<(RowDataPacket & { id: number; name: string })[]>(
      `SELECT id, name FROM colleges WHERE is_active = 1 OR is_active IS NULL`,
    ),
    queryStudent<(RowDataPacket & { id: number; name: string; college_id: number })[]>(
      `SELECT id, name, college_id FROM courses WHERE is_active = 1 OR is_active IS NULL`,
    ),
    queryStudent<(RowDataPacket & { id: number; name: string; course_id: number })[]>(
      `SELECT id, name, course_id FROM course_branches WHERE is_active = 1 OR is_active IS NULL`,
    ),
    queryExam<(RowDataPacket & { id: number; code: string })[]>(
      `SELECT id, code FROM regulations`,
    ),
    queryAcademic<(RowDataPacket & ExamWindowConfigRow)[]>(
      `SELECT exam_id,
              DATE_FORMAT(start_date, '%Y-%m-%d') AS start_date,
              days_count,
              DATE_FORMAT(end_date, '%Y-%m-%d') AS end_date,
              is_enabled
       FROM ap_exam_notification_access_configs`,
    ).catch(() => []),
    getInternalMarksPendingReport({
      collegeId: filters.collegeId,
      collegeIds: filters.collegeIds,
    }).catch(() => null),
  ]);

  const cfgByExamId = new Map(cfgRows.map((c) => [Number(c.exam_id), c]));
  const reportNotifMap = new Map(
    (report?.notifications || []).map((n) => [Number(n.id), n]),
  );

  const regMap = new Map(regulations.map((r) => [Number(r.id), r.code]));
  const collegeByName = new Map(colleges.map((c) => [c.name.trim().toLowerCase(), Number(c.id)]));

  const allowedCollegeSet = new Set<number>();
  if (filters.collegeId) allowedCollegeSet.add(filters.collegeId);
  if (filters.collegeIds) {
    for (const cid of filters.collegeIds) allowedCollegeSet.add(cid);
  }

  const results: ExamNotificationAccessItem[] = [];

  for (const e of examRows) {
    const colName = e.college ? e.college.trim().toLowerCase() : "";
    const resolvedCollegeId = colName ? collegeByName.get(colName) ?? null : null;

    if (allowedCollegeSet.size > 0 && resolvedCollegeId != null && !allowedCollegeSet.has(resolvedCollegeId)) {
      continue;
    }

    const courseTokens = (e.course || "")
      .split(",")
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean);
    const resolvedCourseIds = courses
      .filter(
        (c) =>
          (resolvedCollegeId == null || Number(c.college_id) === resolvedCollegeId) &&
          courseTokens.includes(c.name.trim().toLowerCase()),
      )
      .map((c) => Number(c.id));

    const branchTokens = (e.branch || "")
      .split(",")
      .map((s) => s.trim().toLowerCase())
      .filter((s) => s && s !== "all");
    const resolvedBranchIds = branches
      .filter(
        (b) =>
          (resolvedCourseIds.length === 0 || resolvedCourseIds.includes(Number(b.course_id))) &&
          (branchTokens.length === 0 || branchTokens.includes(b.name.trim().toLowerCase())),
      )
      .map((b) => Number(b.id));

    const today = todayIsoIst();
    const win = resolveExamNotificationWindow(
      e,
      cfgByExamId.get(Number(e.id)) ?? null,
      today,
    );
    const repNotif = reportNotifMap.get(Number(e.id));
    const pendingSubjects: NotificationPendingSubjectItem[] = (report?.subjects || [])
      .filter((s) => {
        const match = s.matchingExams.find((me) => Number(me.id) === Number(e.id));
        return match && match.postingStatus !== "posted";
      })
      .map((s) => {
        const match = s.matchingExams.find((me) => Number(me.id) === Number(e.id));
        return {
          branchName: s.branchName,
          subjectCode: s.subjectCode,
          subjectName: s.subjectName,
          facultyNames: s.assignedFaculty.map((f) => f.displayName),
          submissionStatus: match?.submission?.status || "not_started",
        };
      });

    results.push({
      id: Number(e.id),
      name: e.name,
      type: e.type,
      examCategory: e.examCategory || "INTERNAL",
      regulationId: e.regulationId != null ? Number(e.regulationId) : null,
      regulationCode: e.regulationId != null ? regMap.get(Number(e.regulationId)) ?? null : null,
      college: e.college,
      collegeId: resolvedCollegeId,
      course: e.course,
      courseIds: resolvedCourseIds,
      branch: e.branch,
      branchIds: resolvedBranchIds,
      batch: e.batch,
      yearOfStudy: e.yearOfStudy != null ? Number(e.yearOfStudy) : null,
      semester: e.semester != null ? Number(e.semester) : null,
      status: e.status,
      examinationStartDate: toIsoDateOnly(e.examinationStartDate),
      examinationEndDate: toIsoDateOnly(e.examinationEndDate),
      applicationEndDate: toIsoDateOnly(e.applicationEndDate),
      publishedAt: toIsoDateOnly(e.publishedAt),
      isAutoWindowOpen: win.isOpen,
      daysCount: win.daysCount,
      windowStartDate: win.startDate,
      windowEndDate: win.endDate,
      isEnabled: win.isEnabled,
      windowStatus: win.windowStatus,
      daysRemaining: win.daysRemaining,
      daysClosedAgo: win.daysClosedAgo,
      subjectCount: repNotif?.subjectCount ?? pendingSubjects.length,
      postedCount: repNotif?.postedCount ?? 0,
      pendingCount: repNotif?.pendingCount ?? pendingSubjects.length,
      pendingSubjects,
      accessSummary: {
        hasCollegeAccess: win.isOpen,
        activeCourseCount: 0,
        activeBranchCount: 0,
        activeIndividualCount: 0,
        hasAutoWindowAccess: win.isOpen,
        isAnyAccessEnabled: win.isOpen,
      },
    });
  }

  // Include non-mandatory (Academic Portal Auto-Upload) assignment cycles
  const assignItems = await listNonMandatoryAssignmentNotifications();
  const todayStr = todayIsoIst();
  for (const a of assignItems) {
    if (allowedCollegeSet.size > 0 && a.collegeId != null && !allowedCollegeSet.has(a.collegeId)) {
      continue;
    }
    const win = resolveExamNotificationWindow(
      {
        status: "published",
        applicationStartDate: a.startDate,
        applicationEndDate: a.endDate,
      },
      null,
      todayStr,
    );
    const repNotif = reportNotifMap.get(Number(a.id));
    const pendingSubjects: NotificationPendingSubjectItem[] = (report?.subjects || [])
      .filter((s) => {
        const match = s.matchingExams.find((me) => Number(me.id) === Number(a.id));
        return match && match.postingStatus !== "posted";
      })
      .map((s) => {
        const match = s.matchingExams.find((me) => Number(me.id) === Number(a.id));
        return {
          branchName: s.branchName,
          subjectCode: s.subjectCode,
          subjectName: s.subjectName,
          facultyNames: s.assignedFaculty.map((f) => f.displayName),
          submissionStatus: match?.submission?.status || "not_started",
        };
      });
    results.push({
      id: a.id,
      name: a.name,
      type: "portal-auto",
      examCategory: "ASSIGNMENT",
      regulationId: a.regulationId,
      regulationCode: a.regulationCode,
      college: a.collegeName,
      collegeId: a.collegeId,
      course: a.courseName,
      courseIds: a.courseId != null ? [a.courseId] : [],
      branch: null,
      branchIds: [],
      batch: a.batch,
      yearOfStudy: a.yearOfStudy,
      semester: a.semester,
      status: "published",
      examinationStartDate: a.startDate,
      examinationEndDate: a.endDate,
      applicationEndDate: a.endDate,
      publishedAt: a.publishedAt,
      isAutoWindowOpen: win.isOpen,
      daysCount: win.daysCount,
      windowStartDate: win.startDate,
      windowEndDate: win.endDate,
      isEnabled: win.isEnabled,
      windowStatus: win.windowStatus,
      daysRemaining: win.daysRemaining,
      daysClosedAgo: win.daysClosedAgo,
      subjectCount: repNotif?.subjectCount ?? pendingSubjects.length,
      postedCount: repNotif?.postedCount ?? 0,
      pendingCount: repNotif?.pendingCount ?? pendingSubjects.length,
      pendingSubjects,
      components: a.components,
      componentWindows: a.componentWindows,
      accessSummary: {
        hasCollegeAccess: win.isOpen,
        activeCourseCount: 0,
        activeBranchCount: 0,
        activeIndividualCount: 0,
        hasAutoWindowAccess: win.isOpen,
        isAnyAccessEnabled: win.isOpen,
      },
    });
  }

  return results;
}

export async function getSubjectFacultyHierarchy(filters: {
  collegeId?: number;
  collegeIds?: number[];
  courseId?: number;
  branchId?: number;
  branchIds?: number[];
  subjectId?: number;
  facultyId?: number;
  year?: number;
  semester?: number;
  regulationId?: number | "all" | "auto";
  examId?: number;
}): Promise<{
  data: HierarchySubjectItem[];
  activeRegulation: { id: number; code: string; name: string } | null;
  regulations: Array<{ id: number; code: string; name: string }>;
}> {
  await ensureInternalMarksSchema();

  // 1. Fetch colleges, courses, branches from student pool, and regulations from EMS pool
  const [colleges, courses, branches, regulations] = await Promise.all([
    queryStudent<(RowDataPacket & { id: number; name: string; code: string | null })[]>(
      `SELECT id, name, code FROM colleges WHERE is_active = 1 OR is_active IS NULL`
    ),
    queryStudent<(RowDataPacket & { id: number; name: string; code: string | null; college_id: number })[]>(
      `SELECT id, name, code, college_id FROM courses WHERE is_active = 1 OR is_active IS NULL`
    ),
    queryStudent<(RowDataPacket & { id: number; name: string; code: string | null; course_id: number })[]>(
      `SELECT id, name, code, course_id FROM course_branches WHERE is_active = 1 OR is_active IS NULL`
    ),
    queryExam<(RowDataPacket & { id: number; code: string; name: string })[]>(
      `SELECT id, code, name FROM regulations ORDER BY code`
    ),
  ]);

  const collegeMap = new Map(colleges.map((c) => [c.id, c]));
  const courseMap = new Map(courses.map((c) => [c.id, c]));
  const branchMap = new Map(branches.map((b) => [b.id, b]));

  // Auto-detect dominant regulation for regular enrolled students in this branch and year
  let activeRegulation: { id: number; code: string; name: string } | null = null;
  let detectedRegulationId: number | null = null;

  if (filters.branchId && filters.year) {
    try {
      const studentBatchRows = await queryStudent<(RowDataPacket & { batch: string })[]>(
        `
        SELECT TRIM(s.batch) AS batch, COUNT(*) AS cnt
        FROM students s
        WHERE s.branch_id = ?
          AND s.current_year = ?
          AND TRIM(COALESCE(s.batch, '')) <> ''
          AND (TRIM(COALESCE(s.student_status, '')) = 'Regular' OR s.student_status IS NULL)
        GROUP BY TRIM(s.batch)
        ORDER BY cnt DESC
        LIMIT 1
        `,
        [filters.branchId, filters.year]
      );
      const studentBatch = studentBatchRows[0]?.batch;
      if (studentBatch) {
        const regRows = await queryExam<(RowDataPacket & { regulationId: number })[]>(
          `
          SELECT sme.regulationId, COUNT(*) AS cnt
          FROM subject_mapping_entries sme
          WHERE sme.branchId = ? AND sme.batch = ? AND sme.regulationId IS NOT NULL
          GROUP BY sme.regulationId
          ORDER BY cnt DESC
          LIMIT 1
          `,
          [filters.branchId, studentBatch]
        );
        if (regRows[0]?.regulationId) {
          detectedRegulationId = Number(regRows[0].regulationId);
          const rObj = regulations.find((r) => Number(r.id) === detectedRegulationId);
          if (rObj) {
            activeRegulation = { id: Number(rObj.id), code: rObj.code, name: rObj.name };
          }
        }
      }
    } catch (err) {
      console.warn("Could not auto-detect student regulation:", err);
    }
  }

  // 2. Fetch subject curriculum mappings from exam pool
  const whereExam: string[] = ["1=1"];
  const paramsExam: unknown[] = [];

  let examCourseIds: number[] = [];
  let examBranchIds: number[] = [];
  let examCollegeId: number | undefined;
  let examYear: number | undefined;
  let examSemester: number | undefined;
  let examRegulationId: number | undefined;
  let examSubjectType: string | undefined;

  if (filters.examId) {
    if (filters.examId < 0) {
      const winRows = await queryAcademic<
        (RowDataPacket & {
          ris_id: number;
          college_id: number | null;
          course_id: number | null;
          year_of_study: number | null;
          semester_number: number | null;
        })[]
      >(
        `SELECT ris_id, college_id, course_id, year_of_study, semester_number
         FROM ap_assignment_cycle_windows
         WHERE synthetic_exam_id = ?
         LIMIT 1`,
        [filters.examId],
      ).catch(() => []);
      const win = winRows[0];
      if (win) {
        if (win.college_id != null) examCollegeId = Number(win.college_id);
        if (win.course_id != null) examCourseIds = [Number(win.course_id)];
        if (win.year_of_study != null) examYear = Number(win.year_of_study);
        if (win.semester_number != null) examSemester = Number(win.semester_number);
        const risRows = await queryExam<(RowDataPacket & { regulationId: number | null; subjectType: string | null })[]>(
          `SELECT regulationId, subjectType FROM regulation_internal_settings WHERE id = ? LIMIT 1`,
          [win.ris_id],
        ).catch(() => []);
        if (risRows[0]?.regulationId != null) {
          examRegulationId = Number(risRows[0].regulationId);
        }
        examSubjectType = (risRows[0]?.subjectType || "theory").trim().toLowerCase();
      }
    } else {
      const examRows = await queryExam<
        (RowDataPacket & {
          regulationId: number | null;
          college: string | null;
          course: string | null;
          branch: string | null;
          yearOfStudy: number | null;
          semester: number | null;
        })[]
      >(
        `SELECT regulationId, college, course, branch, yearOfStudy, semester FROM exams WHERE id = ? LIMIT 1`,
        [filters.examId],
      );
      const ex = examRows[0];
      if (ex) {
        if (ex.college) {
          const matchedCol = colleges.find((c) => c.name.trim().toLowerCase() === ex.college!.trim().toLowerCase());
          if (matchedCol) examCollegeId = Number(matchedCol.id);
        }
        if (ex.course) {
          const cTokens = ex.course.split(",").map((s) => s.trim().toLowerCase()).filter(Boolean);
          examCourseIds = courses
            .filter((c) => (!examCollegeId || Number(c.college_id) === examCollegeId) && cTokens.includes(c.name.trim().toLowerCase()))
            .map((c) => Number(c.id));
        }
        if (ex.branch) {
          const bTokens = ex.branch.split(",").map((s) => s.trim().toLowerCase()).filter((s) => s && s !== "all");
          if (bTokens.length > 0) {
            examBranchIds = branches
              .filter(
                (b) =>
                  (examCourseIds.length === 0 || examCourseIds.includes(Number(b.course_id))) &&
                  bTokens.includes(b.name.trim().toLowerCase()),
              )
              .map((b) => Number(b.id));
          }
        }
        if (ex.yearOfStudy != null) examYear = Number(ex.yearOfStudy);
        if (ex.semester != null) examSemester = Number(ex.semester);
        if (ex.regulationId != null) examRegulationId = Number(ex.regulationId);
      }
    }
  }

  const effectiveCollegeId = filters.collegeId ?? examCollegeId;
  if (effectiveCollegeId) {
    whereExam.push("sme.collegeId = ?");
    paramsExam.push(effectiveCollegeId);
  } else if (filters.collegeIds && filters.collegeIds.length > 0) {
    whereExam.push(`sme.collegeId IN (${filters.collegeIds.map(() => "?").join(",")})`);
    paramsExam.push(...filters.collegeIds);
  }
  if (filters.courseId) {
    whereExam.push("sme.courseId = ?");
    paramsExam.push(filters.courseId);
  } else if (examCourseIds.length > 0) {
    whereExam.push(`sme.courseId IN (${examCourseIds.map(() => "?").join(",")})`);
    paramsExam.push(...examCourseIds);
  }
  if (filters.branchId) {
    whereExam.push("sme.branchId = ?");
    paramsExam.push(filters.branchId);
  } else if (filters.branchIds && filters.branchIds.length > 0) {
    whereExam.push(`sme.branchId IN (${filters.branchIds.map(() => "?").join(",")})`);
    paramsExam.push(...filters.branchIds);
  } else if (examBranchIds.length > 0) {
    whereExam.push(`sme.branchId IN (${examBranchIds.map(() => "?").join(",")})`);
    paramsExam.push(...examBranchIds);
  }
  if (filters.subjectId) {
    whereExam.push("s.id = ?");
    paramsExam.push(filters.subjectId);
  }
  whereExam.push("(s.internalMarks IS NULL OR s.internalMarks > 0)");
  if (examSubjectType) {
    whereExam.push("LOWER(TRIM(s.type)) = ?");
    paramsExam.push(examSubjectType);
  }
  const effectiveYear = filters.year ?? examYear;
  if (effectiveYear) {
    whereExam.push("sme.yearOfStudy = ?");
    paramsExam.push(effectiveYear);
  }
  const effectiveSemester = filters.semester ?? examSemester;
  if (effectiveSemester) {
    whereExam.push("sme.semester = ?");
    paramsExam.push(effectiveSemester);
  }

  // Determine effective regulation filter
  let effectiveRegulationId: number | null = null;
  if (typeof filters.regulationId === "number" && Number.isFinite(filters.regulationId)) {
    effectiveRegulationId = filters.regulationId;
  } else if (filters.regulationId === "all") {
    effectiveRegulationId = null; // show all regulations
  } else if (examRegulationId != null) {
    effectiveRegulationId = examRegulationId;
  } else if (detectedRegulationId) {
    // Default to the students' active regulation
    effectiveRegulationId = detectedRegulationId;
  }

  if (effectiveRegulationId != null) {
    whereExam.push("sme.regulationId = ?");
    paramsExam.push(effectiveRegulationId);
  }

  const examSubjects = await queryExam<
    (RowDataPacket & {
      collegeId: number;
      collegeName: string | null;
      courseId: number;
      courseName: string | null;
      branchId: number;
      branchName: string | null;
      subjectId: number;
      code: string;
      name: string;
      type: string;
      credits: number | null;
      yearOfStudy: number | null;
      semester: number | null;
      regulationId: number | null;
      regulationCode: string | null;
      regulationName: string | null;
      batch: string | null;
    })[]
  >(
    `
    SELECT
      sme.collegeId,
      MAX(sme.collegeName) AS collegeName,
      sme.courseId,
      MAX(sme.courseName) AS courseName,
      sme.branchId,
      MAX(sme.branchName) AS branchName,
      s.id AS subjectId,
      s.code,
      s.name,
      s.type,
      MAX(s.credits) AS credits,
      MAX(sme.yearOfStudy) AS yearOfStudy,
      MAX(sme.semester) AS semester,
      MAX(sme.regulationId) AS regulationId,
      MAX(r.code) AS regulationCode,
      MAX(r.name) AS regulationName,
      MAX(sme.batch) AS batch
    FROM subject_mapping_entries sme
    INNER JOIN subjects s ON s.id = sme.subjectId
    LEFT JOIN regulations r ON r.id = sme.regulationId
    WHERE ${whereExam.join(" AND ")}
    GROUP BY
      sme.collegeId,
      sme.courseId,
      sme.branchId,
      s.id,
      s.code,
      s.name,
      s.type
    ORDER BY collegeName, courseName, branchName, yearOfStudy, semester, s.code
    `,
    paramsExam
  );

  // 3. Fetch faculty assignments from academic pool
  const facultyAssignments = await queryAcademic<
    (RowDataPacket & {
      subject_id: number;
      branch_id: number;
      faculty_staff_link_id: number;
      display_name: string;
      employee_code: string | null;
      department_name: string | null;
      hrms_employee_id: string | null;
      section_name: string | null;
    })[]
  >(
    `
    SELECT DISTINCT
      fa.subject_id,
      fa.branch_id,
      fa.faculty_staff_link_id,
      sl.display_name,
      sl.employee_code,
      sl.department_name,
      sl.hrms_employee_id,
      fa.section_name
    FROM ap_faculty_assignments fa
    INNER JOIN ap_staff_link sl ON sl.id = fa.faculty_staff_link_id
    UNION
    SELECT DISTINCT
      te.subject_id,
      tp.branch_id,
      te.faculty_staff_link_id,
      sl.display_name,
      sl.employee_code,
      sl.department_name,
      sl.hrms_employee_id,
      tp.section_name
    FROM ap_timetable_entries te
    INNER JOIN ap_timetable_plans tp ON tp.id = te.plan_id
    INNER JOIN ap_staff_link sl ON sl.id = te.faculty_staff_link_id
    WHERE te.subject_id IS NOT NULL AND te.faculty_staff_link_id IS NOT NULL
      AND tp.status = 'published'
    `
  );

  // 4. Fetch all active access rules to bulk resolve in memory
  const allRules = await queryAcademic<
    (RowDataPacket & {
      id: number;
      access_level: AccessLevel;
      is_enabled: number;
      college_id: number | null;
      course_id: number | null;
      branch_id: number | null;
      subject_id: number | null;
      faculty_staff_link_id: number | null;
    })[]
  >(`SELECT id, access_level, is_enabled, college_id, course_id, branch_id, subject_id, faculty_staff_link_id FROM ap_internal_marks_access`);

  const resolveAccessLocal = (
    cId: number,
    crId: number,
    bId: number,
    sId: number,
    fId: number
  ) => {
    // Individual
    const ind = allRules.find(
      (r) =>
        r.access_level === "individual" &&
        Number(r.subject_id) === sId &&
        Number(r.faculty_staff_link_id) === fId
    );
    if (ind) {
      return {
        isEnabled: Number(ind.is_enabled) === 1,
        accessLevel: "individual" as AccessLevel,
        ruleId: Number(ind.id),
      };
    }
    // Branch
    const br = allRules.find(
      (r) =>
        r.access_level === "branch" &&
        Number(r.college_id) === cId &&
        Number(r.course_id) === crId &&
        Number(r.branch_id) === bId
    );
    if (br) {
      return {
        isEnabled: Number(br.is_enabled) === 1,
        accessLevel: "branch" as AccessLevel,
        ruleId: Number(br.id),
      };
    }
    // Course
    const crs = allRules.find(
      (r) =>
        r.access_level === "course" &&
        Number(r.college_id) === cId &&
        Number(r.course_id) === crId
    );
    if (crs) {
      return {
        isEnabled: Number(crs.is_enabled) === 1,
        accessLevel: "course" as AccessLevel,
        ruleId: Number(crs.id),
      };
    }
    // College
    const clg = allRules.find(
      (r) =>
        r.access_level === "college" && Number(r.college_id) === cId
    );
    if (clg) {
      return {
        isEnabled: Number(clg.is_enabled) === 1,
        accessLevel: "college" as AccessLevel,
        ruleId: Number(clg.id),
      };
    }

    return { isEnabled: false, accessLevel: "none" as const, ruleId: null };
  };

  let assignCourseComponents: RegulationComponentDef[] = [];
  let assignCourseWindows: ComponentWindowMap = {};
  const assignSubjectWinMap = new Map<string, { endDate: string | null; componentWindows: ComponentWindowMap }>();

  if (filters.examId && filters.examId < 0) {
    const [regConfig, cycleWinRows, subWinRows] = await Promise.all([
      resolveRegulationComponentsForExam({ examId: filters.examId }),
      queryAcademic<(RowDataPacket & { component_windows: string | ComponentWindowMap | null })[]>(
        `SELECT component_windows FROM ap_assignment_cycle_windows WHERE synthetic_exam_id = ? LIMIT 1`,
        [filters.examId],
      ).catch(() => []),
      queryAcademic<
        (RowDataPacket & {
          branch_id: number;
          subject_id: number;
          faculty_staff_link_id: number;
          section_name: string;
          end_date: string | null;
          component_windows: string | ComponentWindowMap | null;
        })[]
      >(
        `SELECT branch_id, subject_id, faculty_staff_link_id, COALESCE(section_name, '') AS section_name,
                DATE_FORMAT(end_date, '%Y-%m-%d') AS end_date,
                component_windows
         FROM ap_assignment_subject_windows
         WHERE synthetic_exam_id = ?`,
        [filters.examId],
      ).catch(() => []),
    ]);
    assignCourseComponents = regConfig.components;
    assignCourseWindows = parseComponentWindowsJson(cycleWinRows[0]?.component_windows);
    for (const sw of subWinRows) {
      assignSubjectWinMap.set(`${sw.branch_id}:${sw.subject_id}:${sw.faculty_staff_link_id}:${sw.section_name || ""}`, {
        endDate: sw.end_date,
        componentWindows: parseComponentWindowsJson(sw.component_windows),
      });
    }
  }

  const seenSubjectKeys = new Set<string>();
  const results: Array<
    HierarchySubjectItem & {
      assignmentComponents?: RegulationComponentDef[];
      assignmentComponentWindows?: ComponentWindowMap;
      assignmentSectionWindows?: Record<string, ComponentWindowMap>;
      hasSubjectDateOverride?: boolean;
    }
  > = [];

  for (const item of examSubjects) {
    const itemKey = `${item.collegeId}-${item.courseId}-${item.branchId}-${item.subjectId}`;
    if (seenSubjectKeys.has(itemKey)) continue;
    seenSubjectKeys.add(itemKey);
    const cObj = collegeMap.get(item.collegeId);
    const crObj = courseMap.get(item.courseId);
    const bObj = branchMap.get(item.branchId);

    const cName = cObj ? cObj.name : item.collegeName || "College";
    const crName = crObj ? crObj.name : item.courseName || "Course";
    const bName = bObj ? bObj.name : item.branchName || "Branch";

    // Find assigned faculty for this subject and branch
    let assigned = facultyAssignments.filter(
      (fa) =>
        Number(fa.subject_id) === Number(item.subjectId) &&
        Number(fa.branch_id) === Number(item.branchId)
    );

    if (filters.facultyId) {
      assigned = assigned.filter(
        (fa) => Number(fa.faculty_staff_link_id) === Number(filters.facultyId)
      );
      if (assigned.length === 0) continue;
    }

    const subLevelWin = filters.examId && filters.examId < 0
      ? assignSubjectWinMap.get(`${item.branchId}:${item.subjectId}:0:`)
      : undefined;
    const effectiveSubWindows: ComponentWindowMap =
      subLevelWin?.componentWindows ?? assignCourseWindows;
    const todayStrH = todayIsoIst();
    const isWindowOpen = (w: ComponentWindowMap) =>
      Object.values(w).some((v) => v?.endDate && todayStrH <= v.endDate);

    const subSectionWinMap: Record<string, ComponentWindowMap> = {};
    if (filters.examId && filters.examId < 0) {
      for (const [k, v] of assignSubjectWinMap.entries()) {
        const prefix = `${item.branchId}:${item.subjectId}:0:`;
        if (k.startsWith(prefix)) {
          const secKey = k.slice(prefix.length);
          subSectionWinMap[secKey] = v.componentWindows;
        }
      }
    }

    const facMap = new Map<
      number,
      {
        fa: (typeof assigned)[number];
        sections: Set<string>;
      }
    >();
    for (const fa of assigned) {
      const fId = Number(fa.faculty_staff_link_id);
      if (!facMap.has(fId)) {
        facMap.set(fId, { fa, sections: new Set<string>() });
      }
      if (fa.section_name) {
        for (const part of String(fa.section_name).split(",")) {
          const norm = normalizeSectionParam(part);
          if (norm) facMap.get(fId)!.sections.add(norm);
        }
      }
    }

    const assignedMapped = Array.from(facMap.values()).map(({ fa, sections: secSet }) => {
      const fId = Number(fa.faculty_staff_link_id);
      const facWin =
        filters.examId && filters.examId < 0
          ? assignSubjectWinMap.get(`${item.branchId}:${item.subjectId}:${fId}:`)
          : undefined;
      const facSectionWinMap: Record<string, ComponentWindowMap> = {};
      if (filters.examId && filters.examId < 0) {
        for (const [k, v] of assignSubjectWinMap.entries()) {
          const prefix = `${item.branchId}:${item.subjectId}:${fId}:`;
          if (k.startsWith(prefix)) {
            const secKey = k.slice(prefix.length);
            facSectionWinMap[secKey] = v.componentWindows;
          }
        }
      }
      const effFacWin = facWin?.componentWindows ?? effectiveSubWindows;
      const acc =
        filters.examId && filters.examId < 0
          ? {
              isEnabled: isWindowOpen(effFacWin),
              accessLevel: (isWindowOpen(effFacWin) ? "college" : "none") as AccessLevel | "none",
              ruleId: null,
            }
          : resolveAccessLocal(
              item.collegeId,
              item.courseId,
              item.branchId,
              item.subjectId,
              fId,
            );
      return {
        staffLinkId: fId,
        displayName: fa.display_name,
        employeeCode: fa.employee_code,
        departmentName: fa.department_name,
        hrmsEmployeeId: fa.hrms_employee_id,
        sections: Array.from(secSet).sort(),
        accessStatus: acc.isEnabled ? ("enabled" as const) : ("disabled" as const),
        accessLevel: acc.accessLevel,
        ruleId: acc.ruleId,
        componentWindows: filters.examId && filters.examId < 0 ? effFacWin : undefined,
        sectionWindows: filters.examId && filters.examId < 0 ? facSectionWinMap : undefined,
        hasFacultyDateOverride: Boolean(facWin || Object.keys(facSectionWinMap).length > 0),
      };
    });

    let groupStatus: "enabled" | "disabled" | "mixed" = "disabled";
    let groupLevel: AccessLevel | "none" = "none";

    if (assignedMapped.length > 0) {
      const allEnabled = assignedMapped.every((a) => a.accessStatus === "enabled");
      const anyEnabled = assignedMapped.some((a) => a.accessStatus === "enabled");

      if (allEnabled) {
        groupStatus = "enabled";
        groupLevel = assignedMapped[0].accessLevel;
      } else if (anyEnabled) {
        groupStatus = "mixed";
        groupLevel = "individual";
      } else {
        groupStatus = "disabled";
        groupLevel = assignedMapped[0]?.accessLevel ?? "none";
      }
    } else {
      // Check branch/course/college access even if no faculty assigned yet
      const defaultAcc = resolveAccessLocal(
        item.collegeId,
        item.courseId,
        item.branchId,
        item.subjectId,
        0
      );
      groupStatus = defaultAcc.isEnabled ? "enabled" : "disabled";
      groupLevel = defaultAcc.accessLevel;
    }

    results.push({
      collegeId: item.collegeId,
      collegeName: cName,
      courseId: item.courseId,
      courseName: crName,
      branchId: item.branchId,
      branchName: bName,
      subjectId: item.subjectId,
      subjectCode: item.code,
      subjectName: item.name,
      subjectType: item.type,
      credits: Number(item.credits ?? 0),
      semester: item.semester,
      year: item.yearOfStudy,
      regulationId: item.regulationId != null ? Number(item.regulationId) : null,
      regulationCode: item.regulationCode || null,
      regulationName: item.regulationName || null,
      batch: item.batch || null,
      assignedFaculty: assignedMapped,
      groupAccessStatus: groupStatus,
      groupAccessLevel: groupLevel,
      ...(filters.examId && filters.examId < 0
        ? {
            assignmentComponents: assignCourseComponents,
            assignmentComponentWindows: effectiveSubWindows,
            assignmentSectionWindows: subSectionWinMap,
            hasSubjectDateOverride: Boolean(subLevelWin || Object.keys(subSectionWinMap).length > 0),
          }
        : {}),
    });
  }

  return {
    data: results,
    activeRegulation,
    regulations: regulations.map((r) => ({ id: Number(r.id), code: r.code, name: r.name })),
  };
}

/** Access Rules Management */
export async function listAccessRules(filters?: {
  collegeId?: number;
  courseId?: number;
  branchId?: number;
  activeOnly?: boolean;
}): Promise<AccessRule[]> {
  await ensureInternalMarksSchema();

  const where: string[] = ["1=1"];
  const params: unknown[] = [];

  if (filters?.activeOnly !== false) {
    where.push("a.is_enabled = 1");
  }

  if (filters?.collegeId) {
    where.push("a.college_id = ?");
    params.push(filters.collegeId);
  }
  if (filters?.courseId) {
    where.push("a.course_id = ?");
    params.push(filters.courseId);
  }
  if (filters?.branchId) {
    where.push("a.branch_id = ?");
    params.push(filters.branchId);
  }

  const rows = await queryAcademic<
    (RowDataPacket & {
      id: number;
      access_level: AccessLevel;
      college_id: number | null;
      course_id: number | null;
      branch_id: number | null;
      subject_id: number | null;
      faculty_staff_link_id: number | null;
      academic_year_label: string | null;
      is_enabled: number;
      created_by: number | null;
      created_at: string;
      creator_name: string | null;
      staff_name: string | null;
    })[]
  >(
    `
    SELECT
      a.id,
      a.access_level,
      a.college_id,
      a.course_id,
      a.branch_id,
      a.subject_id,
      a.faculty_staff_link_id,
      a.academic_year_label,
      a.is_enabled,
      a.created_by,
      a.created_at,
      u.name AS creator_name,
      sl.display_name AS staff_name
    FROM ap_internal_marks_access a
    LEFT JOIN ap_users u ON u.id = a.created_by
    LEFT JOIN ap_staff_link sl ON sl.id = a.faculty_staff_link_id
    WHERE ${where.join(" AND ")}
    ORDER BY a.id DESC
    `,
    params
  );

  const collegeIds = [...new Set(rows.map((r) => r.college_id).filter((id): id is number => id != null))];
  const courseIds = [...new Set(rows.map((r) => r.course_id).filter((id): id is number => id != null))];
  const branchIds = [...new Set(rows.map((r) => r.branch_id).filter((id): id is number => id != null))];
  const subjectIds = [...new Set(rows.map((r) => r.subject_id).filter((id): id is number => id != null))];

  const [colleges, courses, branches, subjects] = await Promise.all([
    collegeIds.length > 0
      ? queryStudent<(RowDataPacket & { id: number; name: string })[]>(
          `SELECT id, name FROM colleges WHERE id IN (${collegeIds.map(() => "?").join(",")})`,
          collegeIds
        )
      : [],
    courseIds.length > 0
      ? queryStudent<(RowDataPacket & { id: number; name: string })[]>(
          `SELECT id, name FROM courses WHERE id IN (${courseIds.map(() => "?").join(",")})`,
          courseIds
        )
      : [],
    branchIds.length > 0
      ? queryStudent<(RowDataPacket & { id: number; name: string })[]>(
          `SELECT id, name FROM course_branches WHERE id IN (${branchIds.map(() => "?").join(",")})`,
          branchIds
        )
      : [],
    subjectIds.length > 0
      ? queryExam<(RowDataPacket & { id: number; name: string; code: string })[]>(
          `SELECT id, name, code FROM subjects WHERE id IN (${subjectIds.map(() => "?").join(",")})`,
          subjectIds
        )
      : [],
  ]);

  const collegeMap = new Map(colleges.map((c) => [c.id, c.name]));
  const courseMap = new Map(courses.map((cr) => [cr.id, cr.name]));
  const branchMap = new Map(branches.map((b) => [b.id, b.name]));
  const subjectMap = new Map(subjects.map((s) => [s.id, { name: s.name, code: s.code }]));

  return rows.map((r) => {
    const sMeta = r.subject_id ? subjectMap.get(r.subject_id) : undefined;
    return {
      id: Number(r.id),
      accessLevel: r.access_level,
      collegeId: r.college_id ? Number(r.college_id) : null,
      courseId: r.course_id ? Number(r.course_id) : null,
      branchId: r.branch_id ? Number(r.branch_id) : null,
      subjectId: r.subject_id ? Number(r.subject_id) : null,
      facultyStaffLinkId: r.faculty_staff_link_id ? Number(r.faculty_staff_link_id) : null,
      facultyName: r.staff_name || undefined,
      collegeName: r.college_id ? collegeMap.get(r.college_id) : undefined,
      courseName: r.course_id ? courseMap.get(r.course_id) : undefined,
      branchName: r.branch_id ? branchMap.get(r.branch_id) : undefined,
      subjectName: sMeta?.name,
      subjectCode: sMeta?.code,
      academicYearLabel: r.academic_year_label,
      isEnabled: Number(r.is_enabled) === 1,
      createdBy: r.created_by ? Number(r.created_by) : null,
      createdByName: r.creator_name || undefined,
      createdAt: String(r.created_at),
    };
  });
}

export async function saveAccessRule(
  actorUserId: number,
  data: {
    accessLevel: AccessLevel;
    collegeId?: number | null;
    courseId?: number | null;
    branchId?: number | null;
    subjectId?: number | null;
    facultyStaffLinkId?: number | null;
    academicYearLabel?: string;
    isEnabled: boolean;
  }
) {
  await ensureInternalMarksSchema();

  const isEnabledVal = data.isEnabled ? 1 : 0;

  // Delete existing conflicting rule for exact same scope if exists
  if (data.accessLevel === "individual") {
    await executeAcademic(
      `
      DELETE FROM ap_internal_marks_access
      WHERE access_level = 'individual'
        AND subject_id = ?
        AND faculty_staff_link_id = ?
      `,
      [data.subjectId ?? 0, data.facultyStaffLinkId ?? 0]
    );
  } else {
    await executeAcademic(
      `
      DELETE FROM ap_internal_marks_access
      WHERE access_level = ?
        AND COALESCE(college_id, 0) = COALESCE(?, 0)
        AND COALESCE(course_id, 0) = COALESCE(?, 0)
        AND COALESCE(branch_id, 0) = COALESCE(?, 0)
        AND COALESCE(subject_id, 0) = COALESCE(?, 0)
        AND COALESCE(faculty_staff_link_id, 0) = COALESCE(?, 0)
      `,
      [
        data.accessLevel,
        data.collegeId ?? 0,
        data.courseId ?? 0,
        data.branchId ?? 0,
        data.subjectId ?? 0,
        data.facultyStaffLinkId ?? 0,
      ]
    );
  }

  const result = await executeAcademic(
    `
    INSERT INTO ap_internal_marks_access
      (access_level, college_id, course_id, branch_id, subject_id, faculty_staff_link_id, academic_year_label, is_enabled, created_by, updated_by)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `,
    [
      data.accessLevel,
      data.collegeId ?? null,
      data.courseId ?? null,
      data.branchId ?? null,
      data.subjectId ?? null,
      data.facultyStaffLinkId ?? null,
      data.academicYearLabel ?? "2025-2026",
      isEnabledVal,
      actorUserId,
      actorUserId,
    ]
  );

  await logAudit({
    actorUserId,
    action: data.isEnabled ? "access_granted" : "access_revoked",
    entityType: "access_rule",
    entityId: result.insertId,
    collegeId: data.collegeId,
    courseId: data.courseId,
    branchId: data.branchId,
    subjectId: data.subjectId,
    facultyStaffLinkId: data.facultyStaffLinkId,
    details: { accessLevel: data.accessLevel, isEnabled: data.isEnabled },
  });

  return { id: result.insertId, success: true };
}

export async function deleteAccessRule(actorUserId: number, ruleId: number) {
  await ensureInternalMarksSchema();

  const rules = await queryAcademic<RowDataPacket[]>(
    `SELECT * FROM ap_internal_marks_access WHERE id = ? LIMIT 1`,
    [ruleId]
  );
  const rule = rules[0];
  if (!rule) return { success: false, message: "Rule not found" };

  await executeAcademic(`DELETE FROM ap_internal_marks_access WHERE id = ?`, [
    ruleId,
  ]);

  await logAudit({
    actorUserId,
    action: "access_rule_deleted",
    entityType: "access_rule",
    entityId: ruleId,
    collegeId: rule.college_id,
    courseId: rule.course_id,
    branchId: rule.branch_id,
    subjectId: rule.subject_id,
    facultyStaffLinkId: rule.faculty_staff_link_id,
    details: { accessLevel: rule.access_level, isEnabled: rule.is_enabled },
  });

  return { success: true };
}

/** Faculty Side: Get assigned subjects for faculty with upload & submission status */
export async function getFacultyAssignedSubjects(
  userId: number,
  hrmsEmployeeId: string | null
) {
  await ensureInternalMarksSchema();

  // Resolve faculty_staff_link_id
  let staffLinkId: number | null = null;
  if (hrmsEmployeeId) {
    const staffRows = await queryAcademic<(RowDataPacket & { id: number })[]>(
      `SELECT id FROM ap_staff_link WHERE hrms_employee_id = ? LIMIT 1`,
      [hrmsEmployeeId]
    );
    if (staffRows[0]) staffLinkId = Number(staffRows[0].id);
  }

  if (!staffLinkId) {
    // Try user email or username match in ap_users -> ap_staff_link
    const uRows = await queryAcademic<(RowDataPacket & { hrms_employee_id: string | null })[]>(
      `SELECT hrms_employee_id FROM ap_users WHERE id = ? LIMIT 1`,
      [userId]
    );
    const empId = uRows[0]?.hrms_employee_id;
    if (empId) {
      const staffRows = await queryAcademic<(RowDataPacket & { id: number })[]>(
        `SELECT id FROM ap_staff_link WHERE hrms_employee_id = ? LIMIT 1`,
        [empId]
      );
      if (staffRows[0]) staffLinkId = Number(staffRows[0].id);
    }
  }

  if (!staffLinkId) {
    return { staffLinkId: null, subjects: [] };
  }

  // Get subjects assigned to this staff member
  const assignments = await queryAcademic<
    (RowDataPacket & {
      subject_id: number;
      branch_id: number;
      section_name: string | null;
    })[]
  >(
    `
    SELECT DISTINCT subject_id, branch_id, NULL AS section_name
    FROM ap_faculty_assignments
    WHERE faculty_staff_link_id = ?
    UNION
    SELECT DISTINCT te.subject_id, tp.branch_id, tp.section_name
    FROM ap_timetable_entries te
    INNER JOIN ap_timetable_plans tp ON tp.id = te.plan_id
    WHERE te.faculty_staff_link_id = ? AND te.subject_id IS NOT NULL
      AND tp.status = 'published'
    `,
    [staffLinkId, staffLinkId]
  );

  if (assignments.length === 0) {
    return {
      staffLinkId,
      subjects: [],
      notifications: [],
      assignmentSubjects: [],
      assignmentNotifications: [],
    };
  }

  // Fetch active / published internal exam notifications from exam database & non-mandatory assignment cycles
  const [activeExams, assignmentCycles] = await Promise.all([
    queryExam<
      (RowDataPacket & {
        id: number;
        name: string;
        type: string;
        college: string | null;
        course: string | null;
        branch: string | null;
        batch: string | null;
        yearOfStudy: number | null;
        semester: number | null;
        examinationStartDate: string | null;
        examinationEndDate: string | null;
        applicationEndDate: string | null;
        status: string;
      })[]
    >(
      `
      SELECT id, name, type, college, course, branch, batch, yearOfStudy, semester,
             examinationStartDate, examinationEndDate, applicationEndDate, status
      FROM exams
      WHERE (examCategory = 'INTERNAL' OR (examCategory IS NULL AND (name LIKE '%Mid%' OR name LIKE '%Internal%')))
        AND status IN ('published', 'approved')
      ORDER BY id DESC
      `
    ).catch(() => []),
    listNonMandatoryAssignmentNotifications().catch(() => []),
  ]);

  const activeExamSubjectsMap = await fetchExamSubjectsMap(activeExams.map((e) => Number(e.id)));

  function getMatchingAssignmentCycles(
    collegeId: number | null,
    courseId: number | null,
    yr: number | null,
    sem: number | null,
    subjectType?: string | null,
    internalMarks?: number | null,
  ) {
    const t = String(subjectType || "theory").trim().toLowerCase();
    if (!t.includes("theory")) return [];
    if (internalMarks != null && Number(internalMarks) <= 0) return [];
    return assignmentCycles.filter((a) => {
      if (a.collegeId != null && collegeId != null && Number(a.collegeId) !== Number(collegeId)) return false;
      if (a.courseId != null && courseId != null && Number(a.courseId) !== Number(courseId)) return false;
      if (a.yearOfStudy != null && yr != null && Number(a.yearOfStudy) !== Number(yr)) return false;
      if (a.semester != null && sem != null && Number(a.semester) !== Number(sem)) return false;
      return true;
    });
  }

  function getMatchingExams(
    courseName: string | null,
    branchName: string | null,
    year: number | null,
    sem: number | null,
    subjectId?: number | null
  ) {
    if (!activeExams || activeExams.length === 0) return [];
    const matches = activeExams.filter((e) => {
      if (subjectId != null) {
        const allowedSubjectIds = activeExamSubjectsMap.get(Number(e.id));
        if (allowedSubjectIds && allowedSubjectIds.size > 0 && !allowedSubjectIds.has(Number(subjectId))) {
          return false;
        }
      }
      if (year != null && e.yearOfStudy != null && Number(e.yearOfStudy) !== Number(year)) {
        return false;
      }
      if (sem != null && e.semester != null && Number(e.semester) !== Number(sem)) {
        return false;
      }
      if (courseName && e.course) {
        const c1 = courseName.toLowerCase().replace(/[^a-z0-9]/g, "");
        const c2 = e.course.toLowerCase().replace(/[^a-z0-9]/g, "");
        if (!c1.includes(c2) && !c2.includes(c1)) return false;
      }
      if (branchName && e.branch) {
        const b1 = branchName.toLowerCase().replace(/[^a-z0-9]/g, "");
        const branches = e.branch.toLowerCase().split(",").map((b) => b.replace(/[^a-z0-9]/g, "").trim());
        const matchesBranch = branches.some((b) => b.length > 0 && (b1.includes(b) || b.includes(b1)));
        if (!matchesBranch && branches.length > 0 && e.branch.trim() !== "") return false;
      }
      return true;
    });

    // Sort matching exams in chronological order (or id ascending) so Mid-1 comes before Mid-2
    matches.sort((a, b) => {
      if (a.examinationStartDate && b.examinationStartDate) {
        return String(a.examinationStartDate).localeCompare(String(b.examinationStartDate));
      }
      return Number(a.id) - Number(b.id);
    });

    return matches.map((match) => {
      const start = match.examinationStartDate ? String(match.examinationStartDate).split("T")[0] : null;
      const end = match.examinationEndDate ? String(match.examinationEndDate).split("T")[0] : null;
      const dates = start && end ? `${start} - ${end}` : start || end || "";
      const deadline = match.applicationEndDate ? String(match.applicationEndDate).split("T")[0] : null;

      return {
        id: Number(match.id),
        name: match.name,
        type: match.type,
        examDates: dates,
        deadline,
        status: match.status,
      };
    });
  }

  // Fetch subject details from exam database
  const subjectIds = [...new Set(assignments.map((a) => Number(a.subject_id)))];
  const placeholders = subjectIds.map(() => "?").join(",");

  const examSubjects = await queryExam<
    (RowDataPacket & {
      subjectId: number;
      code: string;
      name: string;
      type: string;
      collegeId: number;
      collegeName: string | null;
      courseId: number;
      courseName: string | null;
      branchId: number;
      branchName: string | null;
      semester: number | null;
      yearOfStudy: number | null;
      batch: string | null;
      internalMarks: number | null;
    })[]
  >(
    `
    SELECT
      sme.collegeId,
      MAX(sme.collegeName) AS collegeName,
      sme.courseId,
      MAX(sme.courseName) AS courseName,
      sme.branchId,
      MAX(sme.branchName) AS branchName,
      sme.subjectId,
      MAX(s.code) AS code,
      MAX(s.name) AS name,
      MAX(s.type) AS type,
      MAX(s.internalMarks) AS internalMarks,
      MAX(sme.semester) AS semester,
      COALESCE(MAX(sme.yearOfStudy), MAX(s.yearOfStudy)) AS yearOfStudy,
      MAX(sme.batch) AS batch
    FROM subject_mapping_entries sme
    INNER JOIN subjects s ON s.id = sme.subjectId
    WHERE sme.subjectId IN (${placeholders})
      AND (s.internalMarks IS NULL OR s.internalMarks > 0)
    GROUP BY
      sme.collegeId,
      sme.courseId,
      sme.branchId,
      sme.subjectId
    `,
    subjectIds
  );

  // Fetch existing submissions for this faculty
  const submissions = await queryAcademic<
    (RowDataPacket & {
      id: number;
      subject_id: number;
      branch_id: number;
      section_name: string | null;
      exam_id: number | null;
      status: InternalMarksStatus;
      current_approval_level: number;
      max_marks: number;
      updated_at: string;
    })[]
  >(
    `
    SELECT id, subject_id, branch_id, section_name, exam_id, status, current_approval_level, max_marks, updated_at
    FROM ap_internal_marks_submissions
    WHERE faculty_staff_link_id = ?
    `,
    [staffLinkId]
  );

  // Compute student counts per branch, year, and section from student_database
  const allBranchIds = [...new Set(assignments.map((a) => Number(a.branch_id)).filter(Boolean))];
  const studentCountRows = allBranchIds.length > 0
    ? await queryStudent<
        (RowDataPacket & {
          branch_id: number;
          current_year: number | null;
          section_name: string;
          count: number;
        })[]
      >(
        `
        SELECT
          s.branch_id,
          s.current_year,
          COALESCE(TRIM(ss.section_name), TRIM(s.section), '') AS section_name,
          COUNT(DISTINCT s.id) AS count
        FROM students s
        LEFT JOIN student_sections ss ON ss.student_id = s.id
        WHERE s.branch_id IN (${allBranchIds.map(() => "?").join(",")})
          AND (s.student_status IS NULL OR TRIM(s.student_status) NOT IN ('Discontinued', 'Admission Cancelled', 'Course Completed'))
        GROUP BY s.branch_id, s.current_year, COALESCE(TRIM(ss.section_name), TRIM(s.section), '')
        `,
        allBranchIds
      ).catch(() => [])
    : [];

  const sectionCountMap = new Map<string, number>();
  const branchYearCountMap = new Map<string, number>();

  for (const scr of studentCountRows) {
    const bId = Number(scr.branch_id);
    const yr = scr.current_year != null ? Number(scr.current_year) : 0;
    const sec = scr.section_name ? scr.section_name.trim().toUpperCase() : "";
    const cnt = Number(scr.count);

    if (sec) {
      const k = `${bId}-${yr}-${sec}`;
      sectionCountMap.set(k, (sectionCountMap.get(k) || 0) + cnt);
    }
    const byKey = `${bId}-${yr}`;
    branchYearCountMap.set(byKey, (branchYearCountMap.get(byKey) || 0) + cnt);
  }

  // Compute existing entered marks count per submission
  const submissionIds = submissions.map((s) => Number(s.id)).filter(Boolean);
  const entryCountMap = new Map<number, number>();

  if (submissionIds.length > 0) {
    const entryRows = await queryAcademic<
      (RowDataPacket & { submission_id: number; count: number })[]
    >(
      `
      SELECT submission_id, COUNT(*) AS count
      FROM ap_internal_marks_entries
      WHERE submission_id IN (${submissionIds.map(() => "?").join(",")})
        AND marks_obtained IS NOT NULL
      GROUP BY submission_id
      `,
      submissionIds
    ).catch(() => []);

    for (const er of entryRows) {
      entryCountMap.set(Number(er.submission_id), Number(er.count));
    }
  }

  const results = [];
  const assignedPairs = new Set(
    assignments.map((a) => `${a.subject_id}-${a.branch_id}`)
  );
  const processedPairs = new Set<string>();

  for (const item of examSubjects) {
    const pairKey = `${item.subjectId}-${item.branchId}`;
    if (!assignedPairs.has(pairKey)) {
      continue;
    }
    // Prevent duplicate entries if a subject is mapped multiple times across batches or regulations
    if (processedPairs.has(pairKey)) {
      continue;
    }
    processedPairs.add(pairKey);

    const relatedAssignments = assignments.filter(
      (a) =>
        Number(a.subject_id) === Number(item.subjectId) &&
        Number(a.branch_id) === Number(item.branchId)
    );
    const rawSections = relatedAssignments
      .flatMap((a) =>
        a.section_name
          ? String(a.section_name)
              .split(",")
              .map((s) => normalizeSectionParam(s))
          : [],
      )
      .filter((s): s is string => Boolean(s));
    const uniqueSections = [...new Set(rawSections)].sort();

    const defaultMaxMarks =
      item.internalMarks != null && Number(item.internalMarks) > 0
        ? Number(item.internalMarks)
        : 30;

    const matchingExams = getMatchingExams(
      item.courseName,
      item.branchName,
      item.yearOfStudy,
      item.semester,
      item.subjectId
    );

    if (matchingExams.length === 0) {
      continue;
    }

    // Each section is presented INDIVIDUALLY so faculty can view and post marks per section
    const sectionsToIterate: (string | null)[] = uniqueSections.length > 0 ? uniqueSections : [null];

    for (const sec of sectionsToIterate) {
      for (const examNotification of matchingExams) {
        const acc = await resolveFacultySubjectAccess(
          item.collegeId,
          item.courseId,
          item.branchId,
          item.subjectId,
          staffLinkId,
          examNotification.id,
          sec,
        );
        const sub = submissions.find(
          (s) =>
            Number(s.subject_id) === Number(item.subjectId) &&
            Number(s.branch_id) === Number(item.branchId) &&
            ((!s.section_name && !sec) || s.section_name === sec) &&
            (examNotification ? Number(s.exam_id) === Number(examNotification.id) : true)
        );

        let finalMaxMarks = sub ? Number(sub.max_marks) : defaultMaxMarks;
        if (sub && (sub.status === "draft" || sub.status === "returned") && defaultMaxMarks !== 30 && finalMaxMarks === 30) {
          finalMaxMarks = defaultMaxMarks;
        }

        const resolvedYear = item.yearOfStudy != null ? Number(item.yearOfStudy) : 0;
        let studentCount = 0;
        if (sec) {
          studentCount = sectionCountMap.get(`${item.branchId}-${resolvedYear}-${sec.toUpperCase()}`) || 0;
        }
        if (!studentCount) {
          studentCount = branchYearCountMap.get(`${item.branchId}-${resolvedYear}`) || 0;
        }

        const marksEnteredCount = sub ? (entryCountMap.get(Number(sub.id)) || 0) : 0;

        results.push({
          collegeId: item.collegeId,
          collegeName: item.collegeName || "College",
          courseId: item.courseId,
          courseName: item.courseName || "Course",
          branchId: item.branchId,
          branchName: item.branchName || "Branch",
          subjectId: item.subjectId,
          subjectCode: item.code,
          subjectName: item.name,
          subjectType: item.type,
          semester: item.semester,
          year: item.yearOfStudy,
          batch: item.batch || "",
          sections: sec ? [sec] : [],
          sectionName: sec || undefined,
          studentCount,
          marksEnteredCount,
          examNotification,
          accessStatus: acc.isEnabled ? ("enabled" as const) : ("disabled" as const),
          accessLevel: acc.accessLevel,
          submissionId: sub ? Number(sub.id) : null,
          submissionStatus: sub ? sub.status : ("draft" as const),
          currentApprovalLevel: sub ? Number(sub.current_approval_level) : 0,
          maxMarks: finalMaxMarks,
          lastUpdated: sub ? String(sub.updated_at) : null,
        });
      }
    }
  }

  const mappedSubjectIds = new Set(examSubjects.map((s) => Number(s.subjectId)));

  // Fallback for any assigned subjects not present in subject_mapping_entries
  // Exclude subjects that already belong to other mapped branches to avoid cross-branch duplicates from combined timetables
  const unmappedAssignments = assignments.filter((a) => {
    if (mappedSubjectIds.has(Number(a.subject_id))) {
      return false;
    }
    return !processedPairs.has(`${a.subject_id}-${a.branch_id}`);
  });

  if (unmappedAssignments.length > 0) {
    const missingSubjectIds = [...new Set(unmappedAssignments.map((a) => Number(a.subject_id)))];
    const missingBranchIds = [...new Set(unmappedAssignments.map((a) => Number(a.branch_id)))];

    try {
      const [subRows, branchRows, planMetaRows] = await Promise.all([
        queryExam<(RowDataPacket & { id: number; code: string; name: string; type: string; yearOfStudy: number | null; semester: number | null; internalMarks: number | null })[]>(
          `SELECT id, code, name, type, yearOfStudy, semester, internalMarks FROM subjects WHERE id IN (${missingSubjectIds.map(() => "?").join(",")})`,
          missingSubjectIds
        ),
        queryStudent<
          (RowDataPacket & {
            branchId: number;
            branchName: string;
            courseId: number;
            courseName: string;
            collegeId: number;
            collegeName: string;
          })[]
        >(
          `SELECT
            cb.id AS branchId,
            cb.name AS branchName,
            c.id AS courseId,
            c.name AS courseName,
            col.id AS collegeId,
            col.name AS collegeName
          FROM course_branches cb
          INNER JOIN courses c ON c.id = cb.course_id
          INNER JOIN colleges col ON col.id = c.college_id
          WHERE cb.id IN (${missingBranchIds.map(() => "?").join(",")})`,
          missingBranchIds
        ),
        queryAcademic<
          (RowDataPacket & {
            subject_id: number;
            branch_id: number;
            year_of_study: number | null;
            semester_number: number | null;
            batch: string | null;
          })[]
        >(
          `SELECT DISTINCT te.subject_id, tp.branch_id, tp.year_of_study, tp.semester_number, tp.batch
           FROM ap_timetable_entries te
           INNER JOIN ap_timetable_plans tp ON tp.id = te.plan_id
           WHERE te.faculty_staff_link_id = ? AND te.subject_id IN (${missingSubjectIds.map(() => "?").join(",")})
             AND (tp.status IS NULL OR tp.status NOT IN ('superseded', 'archived', 'cancelled'))`,
          [staffLinkId, ...missingSubjectIds]
        ),
      ]);

      const subMap = new Map(subRows.map((s) => [s.id, s]));
      const branchMap = new Map(branchRows.map((b) => [b.branchId, b]));

      for (const a of unmappedAssignments) {
        const pairKey = `${a.subject_id}-${a.branch_id}`;
        if (processedPairs.has(pairKey)) continue;
        processedPairs.add(pairKey);

        const sObj = subMap.get(Number(a.subject_id));
        const bObj = branchMap.get(Number(a.branch_id));
        if (!sObj || !bObj) continue;

        const planMeta = planMetaRows.find(
          (p) =>
            Number(p.subject_id) === Number(a.subject_id) &&
            Number(p.branch_id) === Number(a.branch_id)
        );

        const relatedAssignments = assignments.filter(
          (x) =>
            Number(x.subject_id) === Number(a.subject_id) &&
            Number(x.branch_id) === Number(a.branch_id)
        );
        const rawSections = relatedAssignments
          .map((x) => (x.section_name ? String(x.section_name).trim() : null))
          .filter((s): s is string => Boolean(s));
        const uniqueSections = [...new Set(rawSections)].sort();

        const defaultMaxMarks =
          sObj.internalMarks != null && Number(sObj.internalMarks) > 0
            ? Number(sObj.internalMarks)
            : 30;

        const resolvedYear = planMeta?.year_of_study ?? sObj.yearOfStudy ?? null;
        const resolvedSem = planMeta?.semester_number ?? sObj.semester ?? null;
        const resolvedBatch = planMeta?.batch || "";

        const matchingExams = getMatchingExams(
          bObj.courseName,
          bObj.branchName,
          resolvedYear,
          resolvedSem,
          sObj.subjectId
        );

        if (matchingExams.length === 0) {
          continue;
        }

        const sectionsToIterate: (string | null)[] = uniqueSections.length > 0 ? uniqueSections : [null];

        for (const sec of sectionsToIterate) {
          for (const examNotification of matchingExams) {
            const acc = await resolveFacultySubjectAccess(
              bObj.collegeId,
              bObj.courseId,
              bObj.branchId,
              sObj.id,
              staffLinkId,
              examNotification.id,
              sec,
            );
            const sub = submissions.find(
              (s) =>
                Number(s.subject_id) === Number(sObj.id) &&
                Number(s.branch_id) === Number(bObj.branchId) &&
                ((!s.section_name && !sec) || s.section_name === sec) &&
                (examNotification ? Number(s.exam_id) === Number(examNotification.id) : true)
            );

            let finalMaxMarks = sub ? Number(sub.max_marks) : defaultMaxMarks;
            if (sub && (sub.status === "draft" || sub.status === "returned") && defaultMaxMarks !== 30 && finalMaxMarks === 30) {
              finalMaxMarks = defaultMaxMarks;
            }

            const fallbackYr = resolvedYear != null ? Number(resolvedYear) : 0;
            let fallbackStudentCount = 0;
            if (sec) {
              fallbackStudentCount = sectionCountMap.get(`${bObj.branchId}-${fallbackYr}-${sec.toUpperCase()}`) || 0;
            }
            if (!fallbackStudentCount) {
              fallbackStudentCount = branchYearCountMap.get(`${bObj.branchId}-${fallbackYr}`) || 0;
            }

            const fallbackMarksCount = sub ? (entryCountMap.get(Number(sub.id)) || 0) : 0;

            results.push({
              collegeId: bObj.collegeId,
              collegeName: bObj.collegeName || "College",
              courseId: bObj.courseId,
              courseName: bObj.courseName || "Course",
              branchId: bObj.branchId,
              branchName: bObj.branchName || "Branch",
              subjectId: sObj.id,
              subjectCode: sObj.code,
              subjectName: sObj.name,
              subjectType: sObj.type,
              semester: resolvedSem,
              year: resolvedYear,
              batch: resolvedBatch,
              sections: sec ? [sec] : [],
              sectionName: sec || undefined,
              studentCount: fallbackStudentCount,
              marksEnteredCount: fallbackMarksCount,
              examNotification,
              accessStatus: acc.isEnabled ? ("enabled" as const) : ("disabled" as const),
              accessLevel: acc.accessLevel,
              submissionId: sub ? Number(sub.id) : null,
              submissionStatus: sub ? sub.status : ("draft" as const),
              currentApprovalLevel: sub ? Number(sub.current_approval_level) : 0,
              maxMarks: finalMaxMarks,
              lastUpdated: sub ? String(sub.updated_at) : null,
            });
          }
        }
      }
    } catch {
      // Ignore unmapped fallback query failures
    }
  }

  const assignedExamIds = new Set(
    results
      .map((r) => r.examNotification?.id)
      .filter((id): id is number => id != null)
  );
  const scopedExams = (activeExams || []).filter((e) => assignedExamIds.has(Number(e.id)));

  // Build faculty-scoped Assignment Cycle entries (examId < 0)
  const assignmentResults: Array<Record<string, unknown>> = [];
  const seenAssignEntryKeys = new Set<string>();

  for (const r of results) {
    const dedupKey = `${r.branchId}-${r.subjectId}-${r.sectionName || ""}`;
    if (seenAssignEntryKeys.has(dedupKey)) continue;
    seenAssignEntryKeys.add(dedupKey);

    const matchedCycles = getMatchingAssignmentCycles(
      r.collegeId,
      r.courseId,
      r.year,
      r.semester,
      r.subjectType,
      null,
    );
    for (const cyc of matchedCycles) {
      const compWins = await resolveAssignmentComponentWindows({
        examId: cyc.id,
        branchId: r.branchId,
        subjectId: r.subjectId,
        facultyStaffLinkId: staffLinkId,
        section: r.sectionName || null,
        componentCodes: cyc.components.map((c) => c.code),
      });
      const isAnyOpen = Object.values(compWins).some((w) => w.isOpen);
      const sub = submissions.find(
        (s) =>
          Number(s.subject_id) === Number(r.subjectId) &&
          Number(s.branch_id) === Number(r.branchId) &&
          ((!s.section_name && !r.sectionName) || s.section_name === (r.sectionName || null)) &&
          Number(s.exam_id) === Number(cyc.id),
      );
      const cycMaxMarks = cyc.components.reduce((sum, c) => sum + Number(c.maxMarks || 0), 0) || r.maxMarks;
      const dates =
        cyc.startDate && cyc.endDate
          ? `${cyc.startDate} - ${cyc.endDate}`
          : cyc.endDate || cyc.startDate || "";
      assignmentResults.push({
        ...r,
        maxMarks: sub ? Number(sub.max_marks) : cycMaxMarks,
        marksEnteredCount: sub ? entryCountMap.get(Number(sub.id)) || 0 : 0,
        submissionId: sub ? Number(sub.id) : null,
        submissionStatus: sub ? sub.status : ("draft" as const),
        currentApprovalLevel: sub ? Number(sub.current_approval_level) : 0,
        lastUpdated: sub ? String(sub.updated_at) : null,
        accessStatus: isAnyOpen ? ("enabled" as const) : ("disabled" as const),
        accessLevel: isAnyOpen ? ("college" as const) : ("none" as const),
        components: cyc.components,
        componentWindows: compWins,
        examNotification: {
          id: cyc.id,
          name: cyc.name,
          type: "portal-auto",
          examDates: dates,
          deadline: cyc.endDate,
          status: "published",
        },
      });
    }
  }

  const assignedCycleIds = new Set(
    assignmentResults
      .map((r) => (r.examNotification as { id?: number } | null)?.id)
      .filter((id): id is number => id != null),
  );
  const scopedAssignCycles = assignmentCycles.filter((c) => assignedCycleIds.has(Number(c.id)));

  return {
    staffLinkId,
    subjects: results,
    notifications: scopedExams.map((e) => {
      const start = e.examinationStartDate ? String(e.examinationStartDate).split("T")[0] : null;
      const end = e.examinationEndDate ? String(e.examinationEndDate).split("T")[0] : null;
      return {
        id: Number(e.id),
        name: e.name,
        type: e.type,
        course: e.course,
        branch: e.branch,
        yearOfStudy: e.yearOfStudy != null ? Number(e.yearOfStudy) : null,
        semester: e.semester != null ? Number(e.semester) : null,
        examDates: start && end ? `${start} - ${end}` : start || end || "",
        deadline: e.applicationEndDate ? String(e.applicationEndDate).split("T")[0] : null,
        status: e.status,
      };
    }),
    assignmentSubjects: assignmentResults,
    assignmentNotifications: scopedAssignCycles.map((c) => ({
      id: c.id,
      name: c.name,
      type: "portal-auto",
      course: c.courseName,
      branch: null,
      yearOfStudy: c.yearOfStudy,
      semester: c.semester,
      batch: c.batch,
      examDates: c.startDate && c.endDate ? `${c.startDate} - ${c.endDate}` : c.endDate || c.startDate || "",
      deadline: c.endDate,
      status: "published",
      components: c.components,
      componentWindows: c.componentWindows,
    })),
  };
}

/** Fetch students and existing internal marks for entry */
function normalizeSectionParam(sec?: string | null): string | null {
  if (!sec) return null;
  const s = sec.trim();
  if (s === "" || s.toLowerCase() === "all" || s.toLowerCase().includes("all / single") || s.toLowerCase() === "null" || s.toLowerCase() === "undefined") {
    return null;
  }
  const m = s.match(/(?:Section|Sec)?\s*([A-Za-z0-9]+)$/i);
  return m ? m[1].toUpperCase() : s.toUpperCase();
}

async function assertFacultyAssignedToSection(
  subjectId: number,
  branchId: number,
  facultyStaffLinkId: number,
  normSec: string | null,
) {
  if (!facultyStaffLinkId || facultyStaffLinkId <= 0) return;

  const [directRows, timetableRows] = await Promise.all([
    queryAcademic<RowDataPacket[]>(
      `SELECT 1 FROM ap_faculty_assignments
       WHERE faculty_staff_link_id = ? AND subject_id = ? AND branch_id = ?
       LIMIT 1`,
      [facultyStaffLinkId, subjectId, branchId],
    ),
    queryAcademic<(RowDataPacket & { section_name: string | null })[]>(
      `SELECT DISTINCT tp.section_name
       FROM ap_timetable_entries te
       INNER JOIN ap_timetable_plans tp ON tp.id = te.plan_id
       WHERE te.faculty_staff_link_id = ? AND te.subject_id = ? AND tp.branch_id = ?
         AND tp.status = 'published'`,
      [facultyStaffLinkId, subjectId, branchId],
    ),
  ]);

  // Branch-wide assignment in ap_faculty_assignments covers all sections in that branch/subject
  if (directRows.length > 0) return;

  if (timetableRows.length === 0) {
    throw Object.assign(
      new Error("Faculty is not assigned to this subject and branch."),
      { status: 403 },
    );
  }

  // If any timetable assignment is unsectioned (NULL), allow
  if (timetableRows.some((r) => !r.section_name || !r.section_name.trim())) {
    return;
  }

  const assignedSections = new Set<string>();
  for (const r of timetableRows) {
    for (const part of String(r.section_name || "").split(",")) {
      const normalized = normalizeSectionParam(part);
      if (normalized) assignedSections.add(normalized);
    }
  }

  if (!normSec) {
    throw Object.assign(
      new Error("Section is required when accessing marks for a sectioned subject."),
      { status: 400 },
    );
  }

  if (!assignedSections.has(normSec)) {
    throw Object.assign(
      new Error(`You are not assigned to Section ${normSec} for this subject.`),
      { status: 403 },
    );
  }
}

export type RegulationComponentDef = {
  id: string;
  name: string;
  code: string;
  maxMarks: number;
};

async function resolveRegulationComponentsForExam(params: {
  examId?: number | null;
  courseId?: number;
  yearOfStudy?: number | null;
  subjectType?: string | null;
}): Promise<{
  components: RegulationComponentDef[];
  combinationRule: string;
  cycleName: string | null;
  syntheticExamName: string | null;
  resolvedMaxMarks: number | null;
}> {
  if (!params.examId) {
    return { components: [], combinationRule: "SUM", cycleName: null, syntheticExamName: null, resolvedMaxMarks: null };
  }

  if (params.examId < 0) {
    const winRows = await queryAcademic<
      (RowDataPacket & { ris_id: number; cycle_index: number })[]
    >(
      `SELECT ris_id, cycle_index FROM ap_assignment_cycle_windows WHERE synthetic_exam_id = ? LIMIT 1`,
      [params.examId],
    ).catch(() => []);
    const absVal = Math.abs(params.examId);
    const risId = winRows[0] ? Number(winRows[0].ris_id) : Math.floor(absVal / 100);
    const cycleIdx = winRows[0] ? Number(winRows[0].cycle_index) : (absVal % 100) - 1;
    const risRows = await queryExam<
      (RowDataPacket & {
        regulationCode: string | null;
        evaluationComponents: string | Record<string, unknown> | null;
        customFormula: string | null;
        remarks: string | null;
      })[]
    >(
      `SELECT regulationCode, evaluationComponents, customFormula, remarks FROM regulation_internal_settings WHERE id = ? LIMIT 1`,
      [risId],
    ).catch(() => []);

    const ris = risRows[0];
    if (ris) {
      const cycles = extractRisCycles(ris);
      const targetCycle = cycles[cycleIdx];
      if (targetCycle) {
        const assessments = Array.isArray(targetCycle.assessments)
          ? targetCycle.assessments
              .map((a, idx) => ({
                id: String(a.id || `comp-${idx + 1}`),
                name: String(a.name || `Component ${idx + 1}`),
                code: String(a.code || a.id || `C${idx + 1}`),
                maxMarks: Number(a.maxMarks) || 0,
              }))
              .filter((a) => a.maxMarks > 0)
          : [];
        const combinationRule = String(targetCycle.combinationRule || "SUM").toUpperCase();
        const totalMaxMarks =
          assessments.length === 1
            ? assessments[0].maxMarks
            : combinationRule === "AVERAGE"
              ? Math.max(...assessments.map((a) => a.maxMarks), 0)
              : assessments.reduce((sum, a) => sum + a.maxMarks, 0);
        const cycleLabel = String(targetCycle.name || `Cycle ${cycleIdx + 1}`);
        return {
          components: assessments,
          combinationRule,
          cycleName: cycleLabel,
          syntheticExamName: `${ris.regulationCode || "REG"} - ${cycleLabel}`,
          resolvedMaxMarks: totalMaxMarks > 0 ? totalMaxMarks : null,
        };
      }
    }
    return { components: [], combinationRule: "SUM", cycleName: null, syntheticExamName: null, resolvedMaxMarks: null };
  }

  const examRows = await queryExam<
    (RowDataPacket & {
      id: number;
      name: string;
      regulationId: number | null;
      yearOfStudy: number | null;
    })[]
  >(`SELECT id, name, regulationId, yearOfStudy FROM exams WHERE id = ? LIMIT 1`, [
    params.examId,
  ]).catch(() => []);

  const exam = examRows[0];
  if (!exam?.regulationId) {
    return { components: [], combinationRule: "SUM", cycleName: null, syntheticExamName: null, resolvedMaxMarks: null };
  }

  const targetYear = params.yearOfStudy ?? exam.yearOfStudy ?? null;
  const normSubType = params.subjectType ? params.subjectType.trim().toLowerCase() : null;
  const risRows = await queryExam<
    (RowDataPacket & {
      maxInternalMarks: number | null;
      evaluationComponents: string | Record<string, unknown> | null;
    })[]
  >(
    `
    SELECT maxInternalMarks, includeAssignments, assignmentMarks, evaluationComponents
    FROM regulation_internal_settings
    WHERE regulationId = ?
      AND status = 'ACTIVE'
      AND (courseId IS NULL OR courseId = ?)
      AND (yearOfStudy IS NULL OR yearOfStudy = ?)
      AND (subjectType IS NULL OR (? IS NOT NULL AND LOWER(TRIM(subjectType)) = ?))
    ORDER BY (subjectType IS NOT NULL) DESC, (courseId IS NOT NULL) DESC, (yearOfStudy IS NOT NULL) DESC, id DESC
    LIMIT 1
    `,
    [exam.regulationId, params.courseId ?? null, targetYear, normSubType, normSubType],
  ).catch(() => []);

  const ris = risRows[0] as
    | (RowDataPacket & {
        maxInternalMarks: number | null;
        includeAssignments: number | null;
        assignmentMarks: number | null;
        evaluationComponents: string | Record<string, unknown> | null;
      })
    | undefined;
  if (!ris) {
    return { components: [], combinationRule: "SUM", cycleName: null, syntheticExamName: null, resolvedMaxMarks: null };
  }

  let parsed: Record<string, unknown> | null = null;
  if (ris.evaluationComponents) {
    if (typeof ris.evaluationComponents === "string") {
      try {
        parsed = JSON.parse(ris.evaluationComponents) as Record<string, unknown>;
      } catch {
        parsed = null;
      }
    } else if (typeof ris.evaluationComponents === "object") {
      parsed = ris.evaluationComponents;
    }
  }

  const cycles = Array.isArray(parsed?.cycles)
    ? (parsed!.cycles as Array<{
        id?: string;
        name?: string;
        code?: string;
        combinationRule?: string;
        scaledMaxMarks?: number;
        assessments?: Array<{
          id?: string;
          name?: string;
          code?: string;
          maxMarks?: number;
        }>;
      }>)
    : [];

  if (parsed?.architecture === "CYCLE_BASED" && cycles.length > 0) {
    const normExamName = String(exam.name || "").toLowerCase().replace(/[^a-z0-9]/g, "");
    const numMatch = String(exam.name || "").match(/(?:mid|internal|cycle|cie)\s*[-–]?\s*(\d+|i{1,3})\b/i);
    let requestedIdx = -1;
    if (numMatch) {
      const token = numMatch[1].toLowerCase();
      if (token === "1" || token === "i") requestedIdx = 0;
      else if (token === "2" || token === "ii") requestedIdx = 1;
      else if (token === "3" || token === "iii") requestedIdx = 2;
      else {
        const n = Number(token);
        if (Number.isFinite(n) && n >= 1) requestedIdx = n - 1;
      }
    }

    const matchedCycle =
      cycles.find((c) => {
        const cn = String(c.name || "").toLowerCase().replace(/[^a-z0-9]/g, "");
        const cc = String(c.code || "").toLowerCase().replace(/[^a-z0-9]/g, "");
        return (cn && normExamName.includes(cn)) || (cc && normExamName.includes(cc));
      }) ??
      (requestedIdx >= 0 && cycles[requestedIdx] ? cycles[requestedIdx] : cycles[0]);

    const assessments = Array.isArray(matchedCycle?.assessments)
      ? matchedCycle.assessments
          .map((a, idx) => ({
            id: String(a.id || `comp-${idx + 1}`),
            name: String(a.name || `Component ${idx + 1}`),
            code: String(a.code || a.id || `C${idx + 1}`),
            maxMarks: Number(a.maxMarks) || 0,
          }))
          .filter((a) => a.maxMarks > 0)
      : [];

    const combinationRule = String(matchedCycle?.combinationRule || "SUM").toUpperCase();

    if (assessments.length >= 1) {
      const totalMaxMarks =
        assessments.length === 1
          ? assessments[0].maxMarks
          : combinationRule === "AVERAGE"
            ? Math.max(...assessments.map((a) => a.maxMarks))
            : assessments.reduce((sum, a) => sum + a.maxMarks, 0);
      return {
        components: assessments,
        combinationRule,
        cycleName: matchedCycle?.name ? String(matchedCycle.name) : null,
        syntheticExamName: null,
        resolvedMaxMarks: totalMaxMarks > 0 ? totalMaxMarks : null,
      };
    }
  }

  const maxInternal = ris.maxInternalMarks != null ? Number(ris.maxInternalMarks) : null;
  const assignMax = ris.assignmentMarks != null ? Number(ris.assignmentMarks) : 0;
  if (ris.includeAssignments && assignMax > 0 && maxInternal != null && maxInternal > assignMax) {
    return {
      components: [
        { id: "mid", name: "Mid Exam", code: "MID", maxMarks: maxInternal - assignMax },
        { id: "asgn", name: "Assignment", code: "ASGN", maxMarks: assignMax },
      ],
      combinationRule: "SUM",
      cycleName: null,
      syntheticExamName: null,
      resolvedMaxMarks: maxInternal,
    };
  }

  return {
    components: [],
    combinationRule: "SUM",
    cycleName: null,
    syntheticExamName: null,
    resolvedMaxMarks: maxInternal,
  };
}

export async function getStudentsForMarksEntry(params: {
  collegeId: number;
  courseId: number;
  branchId: number;
  subjectId: number;
  facultyStaffLinkId: number;
  year?: number;
  semester?: number;
  batch?: string;
  section?: string;
  examId?: number;
  bypassFacultyAssignmentCheck?: boolean;
}) {
  await ensureInternalMarksSchema();

  const normSec = normalizeSectionParam(params.section);
  const rawSec = params.section ? params.section.trim() : normSec;

  // 1. Check access rule
  const acc = await resolveFacultySubjectAccess(
    params.collegeId,
    params.courseId,
    params.branchId,
    params.subjectId,
    params.facultyStaffLinkId,
    params.examId,
    normSec,
  );

  if (!params.bypassFacultyAssignmentCheck) {
    await assertFacultyAssignedToSection(
      params.subjectId,
      params.branchId,
      params.facultyStaffLinkId,
      normSec,
    );
  }

  // 2. Fetch subject info from EMS including internalMarks and type
  const subRows = await queryExam<
    (RowDataPacket & { code: string; name: string; type: string | null; internalMarks: number | null })[]
  >(`SELECT code, name, type, internalMarks FROM subjects WHERE id = ? LIMIT 1`, [
    params.subjectId,
  ]);
  const subjectMeta = subRows[0] || { code: "", name: "Subject", type: null, internalMarks: null };

  const isSecAOrSingle = !normSec || normSec === "A";

  // 3. Check existing submission
  // Check exact section match, or if section was passed as "A" / single section, also match submissions where section_name is NULL (for unsectioned branches like DAIM or legacy submissions)
  const subRowsDb = await queryAcademic<
    (RowDataPacket & {
      id: number;
      status: InternalMarksStatus;
      max_marks: number;
      current_approval_level: number;
      exam_id: number | null;
      section_name: string | null;
    })[]
  >(
    `
    SELECT id, status, max_marks, current_approval_level, exam_id, section_name
    FROM ap_internal_marks_submissions
    WHERE college_id = ? AND course_id = ? AND branch_id = ? AND subject_id = ?
      AND (
        (? IS NOT NULL AND (section_name = ? OR section_name = ?))
        OR (? IS NULL AND section_name IS NULL)
        ${isSecAOrSingle ? "OR section_name IS NULL" : ""}
      )
      ${params.examId ? "AND exam_id = ?" : ""}
    ORDER BY 
      CASE 
        WHEN ? IS NOT NULL AND exam_id = ? THEN 0
        WHEN ? IS NOT NULL AND (section_name = ? OR section_name = ?) THEN 1
        WHEN ? IS NULL AND section_name IS NULL THEN 1
        WHEN section_name IS NULL THEN 2
        ELSE 3
      END ASC,
      id DESC
    LIMIT 1
    `,
    [
      params.collegeId,
      params.courseId,
      params.branchId,
      params.subjectId,
      normSec,
      normSec,
      rawSec,
      normSec,
      ...(params.examId ? [params.examId] : []),
      params.examId || null,
      params.examId || null,
      normSec,
      normSec,
      rawSec,
      normSec,
    ]
  );

  let submissionId: number | null = subRowsDb[0] ? Number(subRowsDb[0].id) : null;
  let status: InternalMarksStatus = subRowsDb[0] ? subRowsDb[0].status : "draft";
  let examId: number | null = params.examId ?? (subRowsDb[0]?.exam_id ? Number(subRowsDb[0].exam_id) : null);

  const defaultMaxMarks =
    subjectMeta.internalMarks != null && Number(subjectMeta.internalMarks) > 0
      ? Number(subjectMeta.internalMarks)
      : 30;

  let maxMarks = subRowsDb[0] ? Number(subRowsDb[0].max_marks) : defaultMaxMarks;
  // If the draft was stored with old default 30 but EMS has a specific internalMarks (e.g. 40 or 20)
  if (subRowsDb[0] && (status === "draft" || status === "returned") && defaultMaxMarks !== 30 && maxMarks === 30) {
    maxMarks = defaultMaxMarks;
    if (submissionId) {
      await executeAcademic(
        `UPDATE ap_internal_marks_submissions SET max_marks = ? WHERE id = ?`,
        [defaultMaxMarks, submissionId]
      );
    }
  }

  // 4. Fetch existing entries if submission exists for this notification
  const subIdForEntries = submissionId;
  let existingEntries = new Map<
    number,
    {
      marks: number | null;
      remarks: string | null;
      attendanceStatus: "present" | "absent" | "not_eligible";
      componentMarks: Record<string, number | null> | null;
    }
  >();
  if (subIdForEntries) {
    const entryRows = await queryAcademic<
      (RowDataPacket & {
        student_db_id: number;
        marks_obtained: number | null;
        remarks: string | null;
        attendance_status?: "present" | "absent" | "not_eligible" | null;
        component_marks?: string | Record<string, number | null> | null;
      })[]
    >(
      `SELECT student_db_id, marks_obtained, remarks, attendance_status, component_marks FROM ap_internal_marks_entries WHERE submission_id = ?`,
      [subIdForEntries]
    );
    for (const er of entryRows) {
      let parsedCompMarks: Record<string, number | null> | null = null;
      if (er.component_marks) {
        if (typeof er.component_marks === "string") {
          try {
            parsedCompMarks = JSON.parse(er.component_marks) as Record<string, number | null>;
          } catch {
            parsedCompMarks = null;
          }
        } else if (typeof er.component_marks === "object") {
          parsedCompMarks = er.component_marks;
        }
      }
      existingEntries.set(Number(er.student_db_id), {
        marks: er.marks_obtained != null ? Number(er.marks_obtained) : null,
        remarks: er.remarks || null,
        attendanceStatus: (er.attendance_status as "present" | "absent" | "not_eligible") || "present",
        componentMarks: parsedCompMarks,
      });
    }
  }

  // Resolve target year from subject mapping, subjects table, or timetable plans if not explicitly passed
  let targetYear = params.year;

  if (!targetYear) {
    const smeRows = await queryExam<
      (RowDataPacket & { yearOfStudy: number | null })[]
    >(
      `SELECT yearOfStudy FROM subject_mapping_entries WHERE collegeId = ? AND courseId = ? AND branchId = ? AND subjectId = ? AND yearOfStudy IS NOT NULL LIMIT 1`,
      [params.collegeId, params.courseId, params.branchId, params.subjectId]
    );
    if (smeRows[0]?.yearOfStudy) {
      targetYear = Number(smeRows[0].yearOfStudy);
    }
  }

  if (!targetYear) {
    const smeSubRows = await queryExam<
      (RowDataPacket & { yearOfStudy: number | null })[]
    >(
      `SELECT yearOfStudy FROM subject_mapping_entries WHERE subjectId = ? AND yearOfStudy IS NOT NULL LIMIT 1`,
      [params.subjectId]
    );
    if (smeSubRows[0]?.yearOfStudy) {
      targetYear = Number(smeSubRows[0].yearOfStudy);
    }
  }

  if (!targetYear) {
    const subRows = await queryExam<
      (RowDataPacket & { yearOfStudy: number | null })[]
    >(
      `SELECT yearOfStudy FROM subjects WHERE id = ? LIMIT 1`,
      [params.subjectId]
    );
    if (subRows[0]?.yearOfStudy) {
      targetYear = Number(subRows[0].yearOfStudy);
    }
  }

  if (!targetYear) {
    const planRows = await queryAcademic<
      (RowDataPacket & { year_of_study: number | null })[]
    >(
      `SELECT tp.year_of_study
       FROM ap_timetable_entries te
       INNER JOIN ap_timetable_plans tp ON tp.id = te.plan_id
       WHERE te.subject_id = ? AND (tp.branch_id = ? OR tp.branch_id IS NULL)
       ORDER BY tp.id DESC LIMIT 1`,
      [params.subjectId, params.branchId]
    );
    if (planRows[0]?.year_of_study) {
      targetYear = Number(planRows[0].year_of_study);
    }
  }

  // Resolve target batch & semester from explicit param, EMS exam, or assignment cycle window
  let targetBatch = params.batch ? params.batch.trim() : "";
  let targetSemester = params.semester ?? null;
  if ((!targetBatch || !targetSemester) && examId != null && examId > 0) {
    const ebRows = await queryExam<(RowDataPacket & { batch: string | null; semester: number | null })[]>(
      `SELECT batch, semester FROM exams WHERE id = ? LIMIT 1`,
      [examId],
    ).catch(() => []);
    if (!targetBatch && ebRows[0]?.batch) targetBatch = String(ebRows[0].batch).trim();
    if (!targetSemester && ebRows[0]?.semester != null) targetSemester = Number(ebRows[0].semester);
  } else if (!targetBatch && examId != null && examId < 0) {
    const awRows = await queryAcademic<(RowDataPacket & { batch: string | null; semester: number | null })[]>(
      `SELECT batch FROM ap_assignment_cycle_windows WHERE synthetic_exam_id = ? LIMIT 1`,
      [examId],
    ).catch(() => []);
    if (awRows[0]?.batch) targetBatch = String(awRows[0].batch).trim();
  }
  if (!targetSemester) {
    const smeSemRows = await queryExam<(RowDataPacket & { semester: number | null })[]>(
      `SELECT semester FROM subject_mapping_entries WHERE collegeId = ? AND courseId = ? AND branchId = ? AND subjectId = ? AND semester IS NOT NULL LIMIT 1`,
      [params.collegeId, params.courseId, params.branchId, params.subjectId],
    ).catch(() => []);
    if (smeSemRows[0]?.semester != null) targetSemester = Number(smeSemRows[0].semester);
  }

  // 5. Query students from student database
  const whereStud: string[] = ["s.college_id = ?", "s.course_id = ?", "s.branch_id = ?"];
  const paramsStud: unknown[] = [params.collegeId, params.courseId, params.branchId];

  // When batch is known, filter by batch so promoted students are still included,
  // while excluding students detained in earlier semesters (below targetYear/targetSemester).
  const batchTokens = targetBatch
    ? targetBatch.split(",").map((b) => b.trim()).filter(Boolean)
    : [];
  if (batchTokens.length > 0) {
    whereStud.push(`TRIM(COALESCE(s.batch, '')) IN (${batchTokens.map(() => "?").join(",")})`);
    paramsStud.push(...batchTokens);
  } else if (targetYear) {
    whereStud.push("s.current_year = ?");
    paramsStud.push(targetYear);
  }

  if (targetYear && targetSemester) {
    whereStud.push(
      "(s.current_year IS NULL OR s.current_semester IS NULL OR (s.current_year * 10 + s.current_semester) >= ?)"
    );
    paramsStud.push(targetYear * 10 + targetSemester);
  } else if (targetYear) {
    whereStud.push("(s.current_year IS NULL OR s.current_year >= ?)");
    paramsStud.push(targetYear);
  }

  // Active student status filter (exclude discontinued, cancelled, graduated)
  whereStud.push(
    "(s.student_status IS NULL OR TRIM(s.student_status) NOT IN ('Discontinued', 'Admission Cancelled', 'Course Completed'))"
  );

  // Section filtering if specified (supports "A", "Section A", case-insensitive)
  if (normSec) {
    const secVariants = Array.from(
      new Set([
        normSec.toUpperCase(),
        `SECTION ${normSec.toUpperCase()}`,
        ...(rawSec ? [rawSec.toUpperCase()] : []),
      ]),
    );
    const placeholders = secVariants.map(() => "?").join(", ");
    whereStud.push(
      `(
        UPPER(TRIM(COALESCE(s.section, ''))) IN (${placeholders})
        OR UPPER(TRIM(COALESCE(ss.section_name, ''))) IN (${placeholders})
      )`
    );
    paramsStud.push(...secVariants, ...secVariants);
  }

  let studentRows = await queryStudent<
    (RowDataPacket & {
      id: number;
      admission_number: string;
      pin_no: string | null;
      student_name: string | null;
      section_name: string | null;
    })[]
  >(
    `
    SELECT
      s.id,
      s.admission_number,
      s.pin_no,
      s.student_name,
      COALESCE(MAX(ss.section_name COLLATE utf8mb4_unicode_ci), MAX(s.section COLLATE utf8mb4_unicode_ci)) AS section_name
    FROM students s
    LEFT JOIN student_sections ss ON ss.student_id = s.id
    WHERE ${whereStud.join(" AND ")}
    GROUP BY s.id, s.admission_number, s.pin_no, s.student_name
    ORDER BY
      CASE 
        WHEN s.pin_no IS NOT NULL AND TRIM(s.pin_no) != '' AND TRIM(s.pin_no) != '-' THEN 0 
        ELSE 1 
      END ASC,
      TRIM(s.pin_no) ASC,
      TRIM(s.admission_number) ASC
    LIMIT 1000
    `,
    paramsStud
  );

  // Fallback: only for unsectioned requests when no students matched (respecting batch/semester if provided)
  if (studentRows.length === 0 && targetYear && !normSec && !targetBatch && params.semester == null) {
    studentRows = await queryStudent<
      (RowDataPacket & {
        id: number;
        admission_number: string;
        pin_no: string | null;
        student_name: string | null;
        section_name: string | null;
      })[]
    >(
      `
      SELECT
        s.id,
        s.admission_number,
        s.pin_no,
        s.student_name,
        COALESCE(MAX(ss.section_name COLLATE utf8mb4_unicode_ci), MAX(s.section COLLATE utf8mb4_unicode_ci)) AS section_name
      FROM students s
      LEFT JOIN student_sections ss ON ss.student_id = s.id
      WHERE s.college_id = ? AND s.course_id = ? AND s.branch_id = ? AND s.current_year = ?
        AND (s.student_status IS NULL OR TRIM(s.student_status) NOT IN ('Discontinued', 'Admission Cancelled', 'Course Completed'))
      GROUP BY s.id, s.admission_number, s.pin_no, s.student_name
      ORDER BY
        CASE 
          WHEN s.pin_no IS NOT NULL AND TRIM(s.pin_no) != '' AND TRIM(s.pin_no) != '-' THEN 0 
          ELSE 1 
        END ASC,
        TRIM(s.pin_no) ASC,
        TRIM(s.admission_number) ASC
      LIMIT 1000
      `,
      [params.collegeId, params.courseId, params.branchId, targetYear]
    );
  }

  // If a submission exists, make sure any student records saved in ap_internal_marks_entries are included!
  // ONLY include students who actually belong to the filtered section!
  if (submissionId) {
    const entryRowsAll = await queryAcademic<
      (RowDataPacket & {
        student_db_id: number;
        roll_number: string | null;
        admission_number: string | null;
        student_name: string | null;
        marks_obtained: number | null;
        remarks: string | null;
        attendance_status: string | null;
      })[]
    >(
      `SELECT student_db_id, roll_number, admission_number, student_name, marks_obtained, remarks, attendance_status FROM ap_internal_marks_entries WHERE submission_id = ?`,
      [submissionId]
    );

    const existingStudentIds = new Set(studentRows.map((s) => Number(s.id)));
    const missingIds = entryRowsAll
      .map((er) => Number(er.student_db_id))
      .filter((id) => !existingStudentIds.has(id));

    if (missingIds.length > 0) {
      const extraStudents = await queryStudent<
        (RowDataPacket & {
          id: number;
          admission_number: string;
          pin_no: string | null;
          student_name: string | null;
          section: string | null;
          section_name: string | null;
          current_year: number | null;
          current_semester: number | null;
        })[]
      >(
        `
        SELECT s.id, s.admission_number, s.pin_no, s.student_name, s.section,
               s.current_year, s.current_semester,
               COALESCE(TRIM(ss.section_name), TRIM(s.section)) AS section_name
        FROM students s
        LEFT JOIN student_sections ss ON ss.student_id = s.id
        WHERE s.id IN (${missingIds.map(() => "?").join(",")})
        `,
        missingIds
      ).catch(() => []);

      const studentSecMap = new Map<
        number,
        { sec: string | null; name: string; adm: string; pin: string | null; year: number | null; sem: number | null }
      >();
      for (const es of extraStudents) {
        studentSecMap.set(Number(es.id), {
          sec: normalizeSectionParam(es.section_name || es.section),
          name: es.student_name || "Unknown",
          adm: es.admission_number || "",
          pin: es.pin_no || null,
          year: es.current_year != null ? Number(es.current_year) : null,
          sem: es.current_semester != null ? Number(es.current_semester) : null,
        });
      }

      for (const er of entryRowsAll) {
        const sId = Number(er.student_db_id);
        if (!existingStudentIds.has(sId)) {
          const info = studentSecMap.get(sId);
          const studentActualSec = info ? info.sec : null;

          // Exclude students detained/currently in an earlier semester than the exam
          if (
            info &&
            targetYear &&
            targetSemester &&
            info.year != null &&
            info.sem != null &&
            info.year * 10 + info.sem < targetYear * 10 + targetSemester
          ) {
            continue;
          }

          // Never leak students from another section into the requested section roster!
          if (normSec && studentActualSec && studentActualSec !== normSec) {
            continue;
          }

          studentRows.push({
            id: sId,
            admission_number: info?.adm || er.admission_number || er.roll_number || "",
            pin_no: info?.pin || er.roll_number || er.admission_number || null,
            student_name: info?.name || er.student_name || "Unknown",
            section_name: studentActualSec || normSec || null,
          } as any);
          existingStudentIds.add(sId);
        }
      }
    }
  }

  // Deduplicate by student id to ensure no double counts
  const seenStudentIds = new Set<number>();
  const uniqueStudentRows: typeof studentRows = [];
  for (const st of studentRows) {
    if (!seenStudentIds.has(Number(st.id))) {
      seenStudentIds.add(Number(st.id));
      uniqueStudentRows.push(st);
    }
  }

  // Strictly enforce section boundaries on the returned student roster
  const scopedStudentRows = normSec
    ? uniqueStudentRows.filter((st) => {
        const sSec = normalizeSectionParam(st.section_name);
        return !sSec || sSec === normSec;
      })
    : uniqueStudentRows;

  const studentList = scopedStudentRows.map((st) => {
    const prev = existingEntries.get(st.id);
    const validPin =
      st.pin_no &&
      st.pin_no.trim() !== "" &&
      st.pin_no.trim() !== "-" &&
      st.pin_no.trim().toLowerCase() !== "na" &&
      st.pin_no.trim().toLowerCase() !== "null"
        ? st.pin_no.trim()
        : null;

    return {
      studentDbId: st.id,
      admissionNumber: st.admission_number,
      rollNumber: validPin || st.admission_number,
      pinNo: validPin,
      studentName: st.student_name || "Student",
      sectionName: st.section_name || "",
      marksObtained: prev ? prev.marks : null,
      remarks: prev ? prev.remarks : "",
      attendanceStatus: prev?.attendanceStatus || "present",
      componentMarks: prev?.componentMarks ?? null,
    };
  });

  // Ensure strict natural PIN number order across students
  studentList.sort((a, b) => {
    const hasPinA = Boolean(a.pinNo);
    const hasPinB = Boolean(b.pinNo);
    if (hasPinA && !hasPinB) return -1;
    if (!hasPinA && hasPinB) return 1;

    const valA = (a.pinNo || a.admissionNumber || "").trim();
    const valB = (b.pinNo || b.admissionNumber || "").trim();
    return valA.localeCompare(valB, undefined, { numeric: true, sensitivity: "base" });
  });

  const uniqueSections = [
    ...new Set(studentList.map((s) => s.sectionName).filter(Boolean)),
  ].sort();

  // Match active exam notification for modal header
  const activeExams = await queryExam<
    (RowDataPacket & {
      id: number;
      name: string;
      type: string;
      college: string | null;
      course: string | null;
      branch: string | null;
      yearOfStudy: number | null;
      semester: number | null;
      examinationStartDate: string | null;
      examinationEndDate: string | null;
      applicationEndDate: string | null;
      status: string;
    })[]
  >(
    `SELECT id, name, type, college, course, branch, yearOfStudy, semester,
            examinationStartDate, examinationEndDate, applicationEndDate, status
     FROM exams
     WHERE (examCategory = 'INTERNAL' OR (examCategory IS NULL AND (name LIKE '%Mid%' OR name LIKE '%Internal%')))
       AND status IN ('published', 'approved', 'draft')
     ORDER BY id DESC`
  ).catch(() => []);

  const branchMeta = await queryStudent<
    (RowDataPacket & { courseName: string; branchName: string })[]
  >(
    `SELECT c.name as courseName, cb.name as branchName
     FROM course_branches cb
     JOIN courses c ON c.id = cb.course_id
     WHERE cb.id = ? LIMIT 1`,
    [params.branchId]
  ).catch(() => []);

  const courseName = branchMeta[0]?.courseName || "";
  const branchName = branchMeta[0]?.branchName || "";

  const explicitExamId = params.examId ?? examId;
  const matchedExam =
    (explicitExamId != null
      ? (activeExams || []).find((e) => Number(e.id) === Number(explicitExamId))
      : undefined) ??
    (explicitExamId == null
      ? (activeExams || []).find((e) => {
          if (targetYear != null && e.yearOfStudy != null && Number(e.yearOfStudy) !== Number(targetYear)) return false;
          if (params.semester != null && e.semester != null && Number(e.semester) !== Number(params.semester)) return false;
          if (courseName && e.course) {
            const c1 = courseName.toLowerCase().replace(/[^a-z0-9]/g, "");
            const c2 = e.course.toLowerCase().replace(/[^a-z0-9]/g, "");
            if (!c1.includes(c2) && !c2.includes(c1)) return false;
          }
          if (branchName && e.branch) {
            const b1 = branchName.toLowerCase().replace(/[^a-z0-9]/g, "");
            const branches = e.branch.toLowerCase().split(",").map((b) => b.replace(/[^a-z0-9]/g, "").trim());
            const matches = branches.some((b) => b.length > 0 && (b1.includes(b) || b.includes(b1)));
            if (!matches && branches.length > 0 && e.branch.trim() !== "") return false;
          }
          return true;
        })
      : undefined);

  const start = matchedExam?.examinationStartDate ? String(matchedExam.examinationStartDate).split("T")[0] : null;
  const end = matchedExam?.examinationEndDate ? String(matchedExam.examinationEndDate).split("T")[0] : null;
  const examDates = start && end ? `${start} - ${end}` : start || end || "";
  const examNotification = matchedExam
    ? {
        id: Number(matchedExam.id),
        name: matchedExam.name,
        type: matchedExam.type,
        examDates,
        deadline: matchedExam.applicationEndDate ? String(matchedExam.applicationEndDate).split("T")[0] : null,
        status: matchedExam.status,
      }
    : null;

  const resolvedExamId = examId ?? (examNotification ? examNotification.id : null);
  const regConfig = await resolveRegulationComponentsForExam({
    examId: resolvedExamId,
    courseId: params.courseId,
    yearOfStudy: targetYear ?? null,
    subjectType: subjectMeta.type,
  });

  const finalExamNotification =
    examNotification ??
    (resolvedExamId != null && resolvedExamId < 0 && regConfig.syntheticExamName
      ? {
          id: resolvedExamId,
          name: regConfig.syntheticExamName,
          type: "portal-auto",
          examDates: "",
          deadline: null,
          status: "published",
        }
      : null);

  if (regConfig.resolvedMaxMarks != null && (!subRowsDb[0] || status === "draft" || status === "returned")) {
    maxMarks = regConfig.resolvedMaxMarks;
  }

  let assignmentComponentWindows: Record<string, ResolvedAssignmentComponentWindow> | undefined;
  let effectiveUploadAccess = acc.isEnabled;
  if (resolvedExamId != null && resolvedExamId < 0) {
    assignmentComponentWindows = await resolveAssignmentComponentWindows({
      examId: resolvedExamId,
      branchId: params.branchId,
      subjectId: params.subjectId,
      facultyStaffLinkId: params.facultyStaffLinkId,
      section: normSec,
      componentCodes: regConfig.components.map((c) => c.code),
    });
    effectiveUploadAccess = Object.values(assignmentComponentWindows).some((w) => w.isOpen);
  }

  return {
    subjectId: params.subjectId,
    subjectCode: subjectMeta.code,
    subjectName: subjectMeta.name,
    collegeId: params.collegeId,
    courseId: params.courseId,
    branchId: params.branchId,
    facultyStaffLinkId: params.facultyStaffLinkId,
    uploadAccess: effectiveUploadAccess,
    accessLevel: effectiveUploadAccess ? acc.accessLevel : ("none" as AccessLevel | "none"),
    submissionId,
    examId: resolvedExamId,
    examNotification: finalExamNotification,
    status,
    maxMarks,
    components: regConfig.components,
    combinationRule: regConfig.combinationRule,
    cycleName: regConfig.cycleName,
    componentWindows: assignmentComponentWindows,
    sections: uniqueSections,
    students: studentList,
  };
}

/** Save Marks Draft */
export async function saveMarksDraft(
  actorUserId: number,
  data: {
    collegeId: number;
    courseId: number;
    branchId: number;
    subjectId: number;
    facultyStaffLinkId: number;
    academicYearLabel?: string;
    semesterNumber?: number;
    batch?: string;
    section?: string;
    examId?: number;
    maxMarks: number;
    focusedComponentCode?: string | null;
    bypassFacultyAssignmentCheck?: boolean;
    entries: Array<{
      studentDbId: number;
      admissionNumber: string;
      rollNumber?: string;
      studentName?: string;
      marksObtained: number | null;
      componentMarks?: Record<string, number | null> | null;
      remarks?: string;
      attendanceStatus?: "present" | "absent" | "not_eligible";
    }>;
  }
) {
  await ensureInternalMarksSchema();

  const normSec = normalizeSectionParam(data.section);
  const rawSec = data.section ? data.section.trim() : normSec;

  // Verify internal marks posting upload access permission
  const access = await resolveFacultySubjectAccess(
    data.collegeId,
    data.courseId,
    data.branchId,
    data.subjectId,
    data.facultyStaffLinkId,
    data.examId,
    normSec,
  );
  if (!access.isEnabled) {
    throw Object.assign(
      new Error("Internal marks posting is currently disabled/locked for this subject. Please contact your HOD or Examination Administrator."),
      { status: 403 }
    );
  }

  if (!data.bypassFacultyAssignmentCheck) {
    await assertFacultyAssignedToSection(
      data.subjectId,
      data.branchId,
      data.facultyStaffLinkId,
      normSec,
    );
  }

  // Validate that all submitted students belong to the target college/course/branch/section
  const submittedStudentIds = Array.from(
    new Set(
      data.entries
        .map((e) => Number(e.studentDbId))
        .filter((id) => Number.isFinite(id) && id > 0),
    ),
  );

  if (submittedStudentIds.length > 0) {
    const validRows = await queryStudent<
      (RowDataPacket & { id: number; section_name: string | null })[]
    >(
      `
      SELECT
        s.id,
        COALESCE(MAX(ss.section_name COLLATE utf8mb4_unicode_ci), MAX(s.section COLLATE utf8mb4_unicode_ci)) AS section_name
      FROM students s
      LEFT JOIN student_sections ss ON ss.student_id = s.id
      WHERE s.id IN (${submittedStudentIds.map(() => "?").join(", ")})
        AND s.college_id = ? AND s.course_id = ? AND s.branch_id = ?
      GROUP BY s.id
      `,
      [...submittedStudentIds, data.collegeId, data.courseId, data.branchId],
    );

    const validStudentSectionMap = new Map<number, string | null>();
    for (const r of validRows) {
      validStudentSectionMap.set(Number(r.id), normalizeSectionParam(r.section_name));
    }

    for (const sid of submittedStudentIds) {
      if (!validStudentSectionMap.has(sid)) {
        throw Object.assign(
          new Error("One or more students do not belong to the selected branch/course."),
          { status: 400 },
        );
      }
      if (normSec) {
        const studentSec = validStudentSectionMap.get(sid);
        if (studentSec !== normSec) {
          throw Object.assign(
            new Error(`Student ID ${sid} does not belong to Section ${normSec}.`),
            { status: 400 },
          );
        }
      }
    }
  }

  // 1. Ensure submission record exists (scoped by section, subject, and exam)
  const existingSub = await queryAcademic<
    (RowDataPacket & { id: number; status: InternalMarksStatus })[]
  >(
    `
    SELECT id, status FROM ap_internal_marks_submissions
    WHERE college_id = ? AND course_id = ? AND branch_id = ? AND subject_id = ? AND faculty_staff_link_id = ?
      AND (
        (? IS NOT NULL AND (section_name = ? OR section_name = ?))
        OR (? IS NULL AND section_name IS NULL)
      )
      AND (exam_id = ? OR (exam_id IS NULL AND ? IS NULL))
    ORDER BY id DESC
    LIMIT 1
    `,
    [
      data.collegeId,
      data.courseId,
      data.branchId,
      data.subjectId,
      data.facultyStaffLinkId,
      normSec,
      normSec,
      rawSec,
      normSec,
      data.examId ?? null,
      data.examId ?? null,
    ]
  );

  let submissionId: number;
  let currentStatus: InternalMarksStatus = "draft";

  if (existingSub[0]) {
    submissionId = Number(existingSub[0].id);
    currentStatus = existingSub[0].status;
    if (currentStatus === "approved") {
      throw Object.assign(new Error("Cannot modify marks after approval"), { status: 400 });
    }
    await executeAcademic(
      `UPDATE ap_internal_marks_submissions
       SET max_marks = ?,
           exam_id = COALESCE(?, exam_id),
           section_name = COALESCE(?, section_name),
           updated_at = NOW()
       WHERE id = ?`,
      [data.maxMarks, data.examId ?? null, normSec ?? null, submissionId]
    );
  } else {
    const res = await executeAcademic(
      `
      INSERT INTO ap_internal_marks_submissions
        (college_id, course_id, branch_id, subject_id, faculty_staff_link_id, academic_year_label, semester_number, batch, section_name, max_marks, status, exam_id)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'draft', ?)
      `,
      [
        data.collegeId,
        data.courseId,
        data.branchId,
        data.subjectId,
        data.facultyStaffLinkId,
        data.academicYearLabel ?? "2025-2026",
        data.semesterNumber ?? null,
        data.batch ?? null,
        normSec ?? null,
        data.maxMarks,
        data.examId ?? null,
      ]
    );
    submissionId = res.insertId;
  }

  // 2. For Assignments (examId < 0), enforce date-windowed components, mandatory values, and no absent/not_eligible
  const isAssignmentMode = data.examId != null && Number(data.examId) < 0;
  let assignmentOpenCodes = new Set<string>();
  let assignmentRule = "SUM";
  let assignmentComponents: RegulationComponentDef[] = [];
  const existingCompMarksByStudent = new Map<number, Record<string, number | null>>();

  if (isAssignmentMode) {
    const subMetaRows = await queryStudent<
      (RowDataPacket & { type: string | null; year: number | null })[]
    >(`SELECT type, year FROM subjects WHERE id = ? LIMIT 1`, [data.subjectId]).catch(() => []);
    const regConfig = await resolveRegulationComponentsForExam({
      examId: Number(data.examId),
      courseId: data.courseId,
      yearOfStudy: subMetaRows[0]?.year ?? null,
      subjectType: subMetaRows[0]?.type ?? null,
    });
    assignmentComponents = regConfig.components;
    assignmentRule = String(regConfig.combinationRule || "SUM").toUpperCase();
    const compWins = await resolveAssignmentComponentWindows({
      examId: Number(data.examId),
      branchId: data.branchId,
      subjectId: data.subjectId,
      facultyStaffLinkId: data.facultyStaffLinkId,
      section: normSec,
      componentCodes: assignmentComponents.map((c) => c.code),
    });
    const openComps = assignmentComponents.filter((c) => compWins[c.code]?.isOpen);
    if (openComps.length === 0) {
      throw Object.assign(
        new Error("Assignment entry is locked because no assignment date window is currently open."),
        { status: 403 },
      );
    }
    assignmentOpenCodes = new Set(openComps.map((c) => c.code));

    const focusedCode = data.focusedComponentCode ? String(data.focusedComponentCode).trim() : "";
    const requiredComps =
      focusedCode && openComps.some((c) => c.code === focusedCode)
        ? openComps.filter((c) => c.code === focusedCode)
        : openComps;

    for (const entry of data.entries) {
      const cm = entry.componentMarks || {};
      for (const comp of requiredComps) {
        const raw = cm[comp.code];
        if (raw === null || raw === undefined || String(raw).trim() === "") {
          continue;
        }
        const num = Number(raw);
        if (!Number.isFinite(num) || num < 0 || num > comp.maxMarks) {
          throw Object.assign(
            new Error(
              `Invalid marks for "${comp.name}" (must be between 0 and ${comp.maxMarks}).`,
            ),
            { status: 400 },
          );
        }
      }
    }

    if (existingSub[0]) {
      const existingEntries = await queryAcademic<
        (RowDataPacket & { student_db_id: number; component_marks: string | Record<string, number | null> | null })[]
      >(
        `SELECT student_db_id, component_marks FROM ap_internal_marks_entries WHERE submission_id = ?`,
        [submissionId],
      ).catch(() => []);
      for (const ee of existingEntries) {
        if (!ee.component_marks) continue;
        try {
          const parsed =
            typeof ee.component_marks === "string"
              ? JSON.parse(ee.component_marks)
              : ee.component_marks;
          if (parsed && typeof parsed === "object") {
            existingCompMarksByStudent.set(Number(ee.student_db_id), parsed);
          }
        } catch {
          // ignore malformed JSON
        }
      }
    }
  }

  // 3. Upsert entries
  for (const entry of data.entries) {
    const attStatus = isAssignmentMode
      ? "present"
      : entry.attendanceStatus === "absent" || entry.attendanceStatus === "not_eligible"
      ? entry.attendanceStatus
      : "present";

    let finalCompMarks: Record<string, number | null> | null =
      attStatus === "present" && entry.componentMarks && typeof entry.componentMarks === "object"
        ? entry.componentMarks
        : null;

    let marks =
      attStatus === "present" && entry.marksObtained != null && Number.isFinite(Number(entry.marksObtained))
        ? Math.max(0, Math.min(data.maxMarks, Number(entry.marksObtained)))
        : null;

    if (isAssignmentMode) {
      const prevCm = existingCompMarksByStudent.get(Number(entry.studentDbId)) || {};
      const mergedCm: Record<string, number | null> = {};
      const vals: number[] = [];
      for (const comp of assignmentComponents) {
        if (assignmentOpenCodes.has(comp.code)) {
          const v = Number(entry.componentMarks?.[comp.code]);
          mergedCm[comp.code] = Math.max(0, Math.min(comp.maxMarks, v));
          vals.push(mergedCm[comp.code]!);
        } else {
          const prevVal = prevCm[comp.code];
          mergedCm[comp.code] = prevVal != null && Number.isFinite(Number(prevVal)) ? Number(prevVal) : null;
          if (mergedCm[comp.code] != null) vals.push(mergedCm[comp.code]!);
        }
      }
      finalCompMarks = mergedCm;
      if (vals.length > 0) {
        const rawSum = vals.reduce((s, v) => s + v, 0);
        const total = assignmentRule === "AVERAGE" ? rawSum / vals.length : rawSum;
        marks = Math.round(total * 100) / 100;
      } else {
        marks = null;
      }
    }

    const compMarksJson = finalCompMarks ? JSON.stringify(finalCompMarks) : null;

    await executeAcademic(
      `
      INSERT INTO ap_internal_marks_entries
        (submission_id, student_db_id, admission_number, roll_number, student_name, marks_obtained, max_marks, remarks, attendance_status, component_marks)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON DUPLICATE KEY UPDATE
        marks_obtained = VALUES(marks_obtained),
        max_marks = VALUES(max_marks),
        remarks = VALUES(remarks),
        attendance_status = VALUES(attendance_status),
        component_marks = VALUES(component_marks),
        updated_at = NOW()
      `,
      [
        submissionId,
        entry.studentDbId,
        entry.admissionNumber,
        entry.rollNumber ?? entry.admissionNumber,
        entry.studentName ?? "",
        marks,
        data.maxMarks,
        entry.remarks ?? null,
        attStatus,
        compMarksJson,
      ]
    );
  }

  await logAudit({
    actorUserId,
    action: "marks_draft_saved",
    entityType: "submission",
    entityId: submissionId,
    collegeId: data.collegeId,
    courseId: data.courseId,
    branchId: data.branchId,
    subjectId: data.subjectId,
    facultyStaffLinkId: data.facultyStaffLinkId,
    details: { entryCount: data.entries.length, maxMarks: data.maxMarks },
  });

  return { submissionId, status: currentStatus, success: true };
}

/** Submit Marks for Approval */
export async function submitMarksForApproval(
  actorUserId: number,
  data: {
    submissionId: number;
    comments?: string;
    bypassFacultyAssignmentCheck?: boolean;
  }
) {
  await ensureInternalMarksSchema();

  const subs = await queryAcademic<
    (RowDataPacket & {
      id: number;
      college_id: number;
      course_id: number;
      branch_id: number;
      subject_id: number;
      faculty_staff_link_id: number;
      section_name: string | null;
      exam_id: number | null;
      status: InternalMarksStatus;
    })[]
  >(`SELECT * FROM ap_internal_marks_submissions WHERE id = ? LIMIT 1`, [
    data.submissionId,
  ]);

  const sub = subs[0];
  if (!sub) throw Object.assign(new Error("Submission not found"), { status: 404 });

  if (sub.status === "approved") {
    throw Object.assign(new Error("Submission is already approved"), { status: 400 });
  }

  if (!data.bypassFacultyAssignmentCheck) {
    await assertFacultyAssignedToSection(
      sub.subject_id,
      sub.branch_id,
      sub.faculty_staff_link_id,
      normalizeSectionParam(sub.section_name),
    );
  }

  // Verify internal marks posting upload access permission
  const access = await resolveFacultySubjectAccess(
    sub.college_id,
    sub.course_id,
    sub.branch_id,
    sub.subject_id,
    sub.faculty_staff_link_id,
    sub.exam_id,
    normalizeSectionParam(sub.section_name),
  );
  if (!access.isEnabled) {
    throw Object.assign(
      new Error("Internal marks posting is currently disabled/locked for this subject. Please contact your HOD or Examination Administrator."),
      { status: 403 }
    );
  }

  // Validate that entries exist
  const entries = await queryAcademic<RowDataPacket[]>(
    `SELECT id FROM ap_internal_marks_entries WHERE submission_id = ? LIMIT 1`,
    [data.submissionId]
  );

  if (entries.length === 0) {
    throw Object.assign(new Error("Cannot submit without any student marks entered"), {
      status: 400,
    });
  }

  const prevStatus = sub.status;
  const newStatus: InternalMarksStatus = "pending_approval";

  await executeAcademic(
    `
    UPDATE ap_internal_marks_submissions
    SET status = ?, current_approval_level = 1, submitted_at = NOW(), submitted_by = ?
    WHERE id = ?
    `,
    [newStatus, actorUserId, data.submissionId]
  );

  await executeAcademic(
    `
    INSERT INTO ap_internal_marks_approvals
      (submission_id, approval_level, approver_user_id, approver_role_key, action, previous_status, new_status, comments)
    VALUES (?, 1, ?, 'staff', 'submit', ?, ?, ?)
    `,
    [data.submissionId, actorUserId, prevStatus, newStatus, data.comments ?? "Submitted for approval"]
  );

  await logAudit({
    actorUserId,
    action: "marks_submitted",
    entityType: "submission",
    entityId: data.submissionId,
    collegeId: sub.college_id,
    courseId: sub.course_id,
    branchId: sub.branch_id,
    subjectId: sub.subject_id,
    facultyStaffLinkId: sub.faculty_staff_link_id,
    details: { previousStatus: prevStatus, newStatus },
  });

  return { success: true, submissionId: data.submissionId, status: newStatus };
}

/** Get Submissions for Approvers & Tracking */
export async function getInternalMarksSubmissions(filters: {
  collegeId?: number;
  courseId?: number;
  branchId?: number;
  subjectId?: number;
  status?: InternalMarksStatus;
  userRoleKeys?: string[];
}): Promise<Array<{
  id: number;
  collegeId: number;
  collegeName: string;
  courseId: number;
  courseName: string;
  branchId: number;
  branchName: string;
  subjectId: number;
  subjectCode: string;
  subjectName: string;
  facultyStaffLinkId: number;
  facultyName: string;
  maxMarks: number;
  status: InternalMarksStatus;
  currentApprovalLevel: number;
  submittedAt: string | null;
  submittedByName?: string;
  studentCount: number;
  approvalHistory: Array<{
    id: number;
    approvalLevel: number;
    approverName: string;
    approverRoleKey: string;
    action: string;
    previousStatus: string;
    newStatus: string;
    comments: string | null;
    createdAt: string;
  }>;
}>> {
  await ensureInternalMarksSchema();

  const where: string[] = ["1=1"];
  const params: unknown[] = [];

  if (filters.collegeId) {
    where.push("s.college_id = ?");
    params.push(filters.collegeId);
  }
  if (filters.courseId) {
    where.push("s.course_id = ?");
    params.push(filters.courseId);
  }
  if (filters.branchId) {
    where.push("s.branch_id = ?");
    params.push(filters.branchId);
  }
  if (filters.subjectId) {
    where.push("s.subject_id = ?");
    params.push(filters.subjectId);
  }
  if (filters.status) {
    where.push("s.status = ?");
    params.push(filters.status);
  }

  const [validEmsExams, validAssignRows] = await Promise.all([
    queryExam<(RowDataPacket & { id: number })[]>(
      `SELECT id FROM exams WHERE (examCategory = 'INTERNAL' OR (examCategory IS NULL AND (name LIKE '%Mid%' OR name LIKE '%Internal%'))) AND status IN ('published', 'approved', 'draft')`
    ).catch(() => []),
    queryAcademic<(RowDataPacket & { synthetic_exam_id: number })[]>(
      `SELECT synthetic_exam_id FROM ap_assignment_cycle_windows WHERE synthetic_exam_id IS NOT NULL`
    ).catch(() => []),
  ]);
  const validExamIdSet = new Set<number>([
    ...validEmsExams.map((e) => Number(e.id)),
    ...validAssignRows.map((a) => Number(a.synthetic_exam_id)),
  ]);

  const rawRows = await queryAcademic<
    (RowDataPacket & {
      id: number;
      exam_id: number | null;
      college_id: number;
      course_id: number;
      branch_id: number;
      subject_id: number;
      faculty_staff_link_id: number;
      max_marks: number;
      status: InternalMarksStatus;
      current_approval_level: number;
      submitted_at: string | null;
      submitted_by: number | null;
      ems_sync_status: "not_synced" | "synced" | "failed" | null;
      ems_synced_at: string | null;
      ems_synced_by: number | null;
      ems_sync_error: string | null;
      submitter_name: string | null;
      faculty_name: string | null;
      student_count: number;
    })[]
  >(
    `
    SELECT
      s.id,
      s.exam_id,
      s.college_id,
      s.course_id,
      s.branch_id,
      s.subject_id,
      s.faculty_staff_link_id,
      s.max_marks,
      s.status,
      s.current_approval_level,
      s.submitted_at,
      s.submitted_by,
      s.ems_sync_status,
      s.ems_synced_at,
      s.ems_synced_by,
      s.ems_sync_error,
      u.name AS submitter_name,
      sl.display_name AS faculty_name,
      (SELECT COUNT(*) FROM ap_internal_marks_entries e WHERE e.submission_id = s.id) AS student_count
    FROM ap_internal_marks_submissions s
    LEFT JOIN ap_users u ON u.id = s.submitted_by
    LEFT JOIN ap_staff_link sl ON sl.id = s.faculty_staff_link_id
    WHERE ${where.join(" AND ")}
    ORDER BY s.updated_at DESC
    `,
    params
  );

  const rows = rawRows.filter((r) => r.exam_id != null && validExamIdSet.has(Number(r.exam_id)));
  if (rows.length === 0) return [];

  // Load Subject names and College/Course/Branch names
  const [colleges, courses, branches] = await Promise.all([
    queryStudent<(RowDataPacket & { id: number; name: string })[]>(`SELECT id, name FROM colleges`),
    queryStudent<(RowDataPacket & { id: number; name: string })[]>(`SELECT id, name FROM courses`),
    queryStudent<(RowDataPacket & { id: number; name: string })[]>(`SELECT id, name FROM course_branches`),
  ]);

  const collegeMap = new Map(colleges.map((c) => [c.id, c.name]));
  const courseMap = new Map(courses.map((c) => [c.id, c.name]));
  const branchMap = new Map(branches.map((b) => [b.id, b.name]));

  const subjectIds = [...new Set(rows.map((r) => Number(r.subject_id)))];
  const subjectMap = new Map<number, { code: string; name: string }>();

  if (subjectIds.length > 0) {
    const sRows = await queryExam<
      (RowDataPacket & { id: number; code: string; name: string })[]
    >(
      `SELECT id, code, name FROM subjects WHERE id IN (${subjectIds.map(() => "?").join(",")})`,
      subjectIds
    );
    for (const sr of sRows) {
      subjectMap.set(sr.id, { code: sr.code, name: sr.name });
    }
  }

  // Load approval histories
  const submissionIds = rows.map((r) => Number(r.id));
  const historyMap = new Map<number, Array<{
    id: number;
    approvalLevel: number;
    approverName: string;
    approverRoleKey: string;
    action: string;
    previousStatus: string;
    newStatus: string;
    comments: string | null;
    createdAt: string;
  }>>();

  if (submissionIds.length > 0) {
    const hRows = await queryAcademic<
      (RowDataPacket & {
        id: number;
        submission_id: number;
        approval_level: number;
        approver_user_id: number;
        approver_role_key: string;
        action: string;
        previous_status: string;
        new_status: string;
        comments: string | null;
        created_at: string;
        approver_name: string | null;
      })[]
    >(
      `
      SELECT
        a.id,
        a.submission_id,
        a.approval_level,
        a.approver_user_id,
        a.approver_role_key,
        a.action,
        a.previous_status,
        a.new_status,
        a.comments,
        a.created_at,
        u.name AS approver_name
      FROM ap_internal_marks_approvals a
      LEFT JOIN ap_users u ON u.id = a.approver_user_id
      WHERE a.submission_id IN (${submissionIds.map(() => "?").join(",")})
      ORDER BY a.id ASC
      `,
      submissionIds
    );

    for (const hr of hRows) {
      const sId = Number(hr.submission_id);
      const list = historyMap.get(sId) || [];
      list.push({
        id: Number(hr.id),
        approvalLevel: Number(hr.approval_level),
        approverName: hr.approver_name || "Approver",
        approverRoleKey: hr.approver_role_key,
        action: hr.action,
        previousStatus: hr.previous_status,
        newStatus: hr.new_status,
        comments: hr.comments,
        createdAt: String(hr.created_at),
      });
      historyMap.set(sId, list);
    }
  }

  return rows.map((r) => {
    const subMeta = subjectMap.get(r.subject_id) || { code: "", name: "Subject" };
    return {
      id: Number(r.id),
      collegeId: r.college_id,
      collegeName: collegeMap.get(r.college_id) || "College",
      courseId: r.course_id,
      courseName: courseMap.get(r.course_id) || "Course",
      branchId: r.branch_id,
      branchName: branchMap.get(r.branch_id) || "Branch",
      subjectId: r.subject_id,
      subjectCode: subMeta.code,
      subjectName: subMeta.name,
      facultyStaffLinkId: r.faculty_staff_link_id,
      facultyName: r.faculty_name || "Faculty",
      maxMarks: Number(r.max_marks),
      status: r.status,
      currentApprovalLevel: Number(r.current_approval_level),
      submittedAt: r.submitted_at ? String(r.submitted_at) : null,
      submittedByName: r.submitter_name || undefined,
      studentCount: Number(r.student_count),
      emsSyncStatus: r.ems_sync_status || "not_synced",
      emsSyncedAt: r.ems_synced_at ? String(r.ems_synced_at) : null,
      emsSyncedBy: r.ems_synced_by ? Number(r.ems_synced_by) : null,
      emsSyncError: r.ems_sync_error || null,
      approvalHistory: historyMap.get(Number(r.id)) || [],
    };
  });
}

/** Process Approval Action (Approve / Reject / Return / Forward to EMS) */
export async function processApprovalAction(
  actorUserId: number,
  actorRoleKey: string,
  data: {
    submissionId: number;
    action: "approve" | "reject" | "return" | "forward_to_ems";
    comments?: string;
  }
) {
  await ensureInternalMarksSchema();

  if (data.action === "forward_to_ems") {
    return forwardSubmissionToEms(actorUserId, actorRoleKey, data.submissionId);
  }

  const subs = await queryAcademic<
    (RowDataPacket & {
      id: number;
      college_id: number;
      course_id: number;
      branch_id: number;
      subject_id: number;
      faculty_staff_link_id: number;
      status: InternalMarksStatus;
      current_approval_level: number;
    })[]
  >(`SELECT * FROM ap_internal_marks_submissions WHERE id = ? LIMIT 1`, [
    data.submissionId,
  ]);

  const sub = subs[0];
  if (!sub) throw Object.assign(new Error("Submission not found"), { status: 404 });

  const canReturn =
    data.action === "return" &&
    (sub.status === "pending_approval" || sub.status === "submitted" || sub.status === "approved");
  const canApproveOrReject =
    data.action !== "return" &&
    (sub.status === "pending_approval" || sub.status === "submitted");

  if (!canReturn && !canApproveOrReject) {
    throw Object.assign(
      new Error(`Cannot perform action on submission with status: ${sub.status}`),
      { status: 400 }
    );
  }

  const currentLevel = Number(sub.current_approval_level) || 1;

  // Get approval configurations for this college/course/branch
  const configs = await queryAcademic<
    (RowDataPacket & {
      level_number: number;
      approver_role_key: string;
      level_label: string;
    })[]
  >(
    `
    SELECT level_number, approver_role_key, level_label
    FROM ap_internal_marks_approval_configs
    WHERE is_active = 1
    ORDER BY level_number ASC
    `
  );

  const prevStatus = sub.status;
  let newStatus: InternalMarksStatus = prevStatus;
  let newLevel = currentLevel;

  if (data.action === "approve") {
    const nextConfig = configs.find((c) => Number(c.level_number) > currentLevel);
    if (nextConfig) {
      newLevel = Number(nextConfig.level_number);
      newStatus = "pending_approval";
    } else {
      newStatus = "approved";
    }
  } else if (data.action === "reject") {
    newStatus = "rejected";
  } else if (data.action === "return") {
    newStatus = "returned";
    newLevel = 0;
  }

  await executeAcademic(
    `
    UPDATE ap_internal_marks_submissions
    SET status = ?, current_approval_level = ?, updated_at = NOW()
    WHERE id = ?
    `,
    [newStatus, newLevel, data.submissionId]
  );

  await executeAcademic(
    `
    INSERT INTO ap_internal_marks_approvals
      (submission_id, approval_level, approver_user_id, approver_role_key, action, previous_status, new_status, comments)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `,
    [
      data.submissionId,
      currentLevel,
      actorUserId,
      actorRoleKey,
      data.action,
      prevStatus,
      newStatus,
      data.comments || `${data.action.toUpperCase()} by ${actorRoleKey}`,
    ]
  );

  if (data.action === "forward_to_ems" as any) {
    return forwardSubmissionToEms(actorUserId, actorRoleKey, data.submissionId);
  }

  await logAudit({
    actorUserId,
    action: `marks_${data.action}d`,
    entityType: "submission",
    entityId: data.submissionId,
    collegeId: sub.college_id,
    courseId: sub.course_id,
    branchId: sub.branch_id,
    subjectId: sub.subject_id,
    facultyStaffLinkId: sub.faculty_staff_link_id,
    details: {
      action: data.action,
      level: currentLevel,
      newLevel,
      newStatus,
      comments: data.comments,
    },
  });

  return { success: true, submissionId: data.submissionId, status: newStatus, level: newLevel };
}

/** Forward Submission to EMS (Final Authority Action - Idempotent) */
export async function forwardSubmissionToEms(
  actorUserId: number,
  actorRoleKey: string,
  submissionId: number
) {
  await ensureInternalMarksSchema();

  const subs = await queryAcademic<
    (RowDataPacket & {
      id: number;
      college_id: number;
      course_id: number;
      branch_id: number;
      subject_id: number;
      faculty_staff_link_id: number;
      max_marks: number;
      status: InternalMarksStatus;
      current_approval_level: number;
      ems_sync_status: "not_synced" | "synced" | "failed";
    })[]
  >(`SELECT * FROM ap_internal_marks_submissions WHERE id = ? LIMIT 1`, [
    submissionId,
  ]);

  const sub = subs[0];
  if (!sub) throw Object.assign(new Error("Submission not found"), { status: 404 });

  // Idempotency: If already synced to EMS, return clean success without duplicating
  if (sub.status === "forwarded_to_ems" && sub.ems_sync_status === "synced") {
    return {
      success: true,
      message: "Submission is already forwarded and synced to EMS.",
      status: "forwarded_to_ems",
      emsSyncStatus: "synced",
    };
  }

  // Fetch student entries for this submission
  const entries = await queryAcademic<
    (RowDataPacket & {
      id: number;
      student_db_id: number;
      admission_number: string;
      roll_number: string | null;
      student_name: string | null;
      marks_obtained: number | null;
      max_marks: number;
      remarks: string | null;
    })[]
  >(
    `SELECT * FROM ap_internal_marks_entries WHERE submission_id = ?`,
    [submissionId]
  );

  if (entries.length === 0) {
    throw Object.assign(new Error("No student marks entries found in submission"), {
      status: 400,
    });
  }

  // Fetch subject metadata from EMS (examination_portal) database
  const subRows = await queryExam<
    (RowDataPacket & { id: number; code: string; name: string })[]
  >(`SELECT id, code, name FROM subjects WHERE id = ? LIMIT 1`, [
    sub.subject_id,
  ]);

  const subjectMeta = subRows[0] || { code: "", name: "Subject" };
  const prevStatus = sub.status;

  try {
    // Upsert student internal marks idempotently in EMS database (student_marks table)
    for (const entry of entries) {
      const rollNumber = (entry.roll_number || entry.admission_number).trim();
      const studentName = entry.student_name || "Student";
      const attStatus = ((entry as any).attendance_status as string) || "present";
      const isAbsent = attStatus === "absent" || attStatus === "not_eligible" ? 1 : 0;
      const internalMarks = attStatus === "present" && entry.marks_obtained != null ? Number(entry.marks_obtained) : 0;
      const maxInternalMarks = Number(entry.max_marks || sub.max_marks || 30.00);
      let remarks = entry.remarks || "Internal Marks Forwarded";
      if (attStatus === "absent") {
        remarks = entry.remarks ? `${entry.remarks} (Absent)` : "Absent";
      } else if (attStatus === "not_eligible") {
        remarks = entry.remarks ? `${entry.remarks} (Not Eligible)` : "Not Eligible";
      }

      const existingEms = await queryExam<
        (RowDataPacket & { id: number })[]
      >(
        `SELECT id FROM student_marks WHERE studentRollNumber = ? AND subjectCode = ? LIMIT 1`,
        [rollNumber, subjectMeta.code]
      );

      if (existingEms[0]) {
        await executeExam(
          `
          UPDATE student_marks
          SET internalMarks = ?,
              maxInternalMarks = ?,
              isAbsent = ?,
              status = 'synced',
              remarks = ?,
              uploadedBy = ?,
              updatedAt = NOW()
          WHERE id = ?
          `,
          [
            internalMarks,
            maxInternalMarks,
            isAbsent,
            remarks,
            `AcademicPortal (${actorRoleKey})`,
            existingEms[0].id,
          ]
        );
      } else {
        await executeExam(
          `
          INSERT INTO student_marks
            (category, examId, studentRollNumber, studentName, subjectCode, subjectName, internalMarks, maxInternalMarks, isAbsent, status, remarks, uploadedBy, createdAt, updatedAt)
          VALUES ('internal', NULL, ?, ?, ?, ?, ?, ?, ?, 'synced', ?, ?, NOW(), NOW())
          `,
          [
            rollNumber,
            studentName,
            subjectMeta.code,
            subjectMeta.name,
            internalMarks,
            maxInternalMarks,
            isAbsent,
            remarks,
            `AcademicPortal (${actorRoleKey})`,
          ]
        );
      }
    }

    // Success -> Update local AP submission record status to forwarded_to_ems & ems_sync_status to synced
    await executeAcademic(
      `
      UPDATE ap_internal_marks_submissions
      SET status = 'forwarded_to_ems',
          ems_sync_status = 'synced',
          ems_synced_at = NOW(),
          ems_synced_by = ?,
          ems_sync_error = NULL,
          updated_at = NOW()
      WHERE id = ?
      `,
      [actorUserId, submissionId]
    );

    // Record approval action log
    await executeAcademic(
      `
      INSERT INTO ap_internal_marks_approvals
        (submission_id, approval_level, approver_user_id, approver_role_key, action, previous_status, new_status, comments)
      VALUES (?, ?, ?, ?, 'forward_to_ems', ?, 'forwarded_to_ems', ?)
      `,
      [
        submissionId,
        sub.current_approval_level,
        actorUserId,
        actorRoleKey,
        prevStatus,
        `Forwarded to EMS and synced (${entries.length} students)`,
      ]
    );

    // Record audit log
    await logAudit({
      actorUserId,
      action: "forwarded_to_ems",
      entityType: "submission",
      entityId: submissionId,
      collegeId: sub.college_id,
      courseId: sub.course_id,
      branchId: sub.branch_id,
      subjectId: sub.subject_id,
      facultyStaffLinkId: sub.faculty_staff_link_id,
      details: {
        syncedStudentCount: entries.length,
        subjectCode: subjectMeta.code,
      },
    });

    return {
      success: true,
      message: "Internal marks forwarded and synced to EMS successfully!",
      status: "forwarded_to_ems",
      emsSyncStatus: "synced",
      syncedCount: entries.length,
    };
  } catch (err) {
    const errorMsg = err instanceof Error ? err.message : "EMS Sync Failed";

    // Failure -> Keep submission local state marked with ems_sync_failed
    await executeAcademic(
      `
      UPDATE ap_internal_marks_submissions
      SET status = 'ems_sync_failed',
          ems_sync_status = 'failed',
          ems_sync_error = ?,
          updated_at = NOW()
      WHERE id = ?
      `,
      [errorMsg, submissionId]
    );

    // Record approval failure log
    await executeAcademic(
      `
      INSERT INTO ap_internal_marks_approvals
        (submission_id, approval_level, approver_user_id, approver_role_key, action, previous_status, new_status, comments)
      VALUES (?, ?, ?, ?, 'ems_sync_failed', ?, 'ems_sync_failed', ?)
      `,
      [
        submissionId,
        sub.current_approval_level,
        actorUserId,
        actorRoleKey,
        prevStatus,
        `EMS Sync Failed: ${errorMsg}`,
      ]
    );

    await logAudit({
      actorUserId,
      action: "ems_sync_failed",
      entityType: "submission",
      entityId: submissionId,
      collegeId: sub.college_id,
      courseId: sub.course_id,
      branchId: sub.branch_id,
      subjectId: sub.subject_id,
      facultyStaffLinkId: sub.faculty_staff_link_id,
      details: { error: errorMsg },
    });

    return {
      success: false,
      error: errorMsg,
      status: "ems_sync_failed",
      emsSyncStatus: "failed",
      canRetry: true,
    };
  }
}

/** Configurable Approval Levels API */
export async function getApprovalConfigs(collegeId?: number | null, activeOnly = false): Promise<ApprovalConfigLevel[]> {
  await ensureInternalMarksSchema();

  const whereClause = activeOnly
    ? `WHERE (college_id = ? OR (college_id IS NULL AND ? IS NULL)) AND is_active = 1`
    : `WHERE (college_id = ? OR (college_id IS NULL AND ? IS NULL))`;

  const rows = await queryAcademic<
    (RowDataPacket & {
      id: number;
      level_number: number;
      approver_role_key: string;
      level_label: string;
      is_active: number;
    })[]
  >(
    `
    SELECT id, level_number, approver_role_key, level_label, is_active
    FROM ap_internal_marks_approval_configs
    ${whereClause}
    ORDER BY level_number ASC
    `,
    [collegeId ?? null, collegeId ?? null]
  );

  if (rows.length === 0 && collegeId != null) {
    // Fall back to global default
    return getApprovalConfigs(null, activeOnly);
  }

  return rows.map((r) => ({
    id: Number(r.id),
    levelNumber: Number(r.level_number),
    approverRoleKey: r.approver_role_key,
    levelLabel: r.level_label,
    isActive: Number(r.is_active) === 1,
  }));
}

export async function saveApprovalConfigs(
  actorUserId: number,
  collegeId: number | null,
  levels: Array<{ levelNumber: number; approverRoleKey: string; levelLabel: string; isActive?: boolean }>
) {
  await ensureInternalMarksSchema();

  // Deactivate existing levels for this college scope
  await executeAcademic(
    `UPDATE ap_internal_marks_approval_configs SET is_active = 0 WHERE COALESCE(college_id, 0) = COALESCE(?, 0)`,
    [collegeId ?? 0]
  );

  for (const lvl of levels) {
    const activeVal = lvl.isActive !== false ? 1 : 0;
    await executeAcademic(
      `
      INSERT INTO ap_internal_marks_approval_configs
        (college_id, level_number, approver_role_key, level_label, is_active)
      VALUES (?, ?, ?, ?, ?)
      ON DUPLICATE KEY UPDATE
        approver_role_key = VALUES(approver_role_key),
        level_label = VALUES(level_label),
        is_active = VALUES(is_active)
      `,
      [collegeId ?? null, lvl.levelNumber, lvl.approverRoleKey, lvl.levelLabel, activeVal]
    );
  }

  await logAudit({
    actorUserId,
    action: "approval_config_updated",
    entityType: "approval_config",
    collegeId: collegeId ?? null,
    details: { levelCount: levels.length },
  });

  return { success: true };
}

/** Get Audit Trail Logs */
export async function getInternalMarksAuditLogs(filters?: {
  collegeId?: number;
  subjectId?: number;
  actorUserId?: number;
}) {
  await ensureInternalMarksSchema();

  const where: string[] = ["1=1"];
  const params: unknown[] = [];

  if (filters?.collegeId) {
    where.push("l.college_id = ?");
    params.push(filters.collegeId);
  }
  if (filters?.subjectId) {
    where.push("l.subject_id = ?");
    params.push(filters.subjectId);
  }
  if (filters?.actorUserId) {
    where.push("l.actor_user_id = ?");
    params.push(filters.actorUserId);
  }

  const rows = await queryAcademic<
    (RowDataPacket & {
      id: number;
      actor_user_id: number;
      action: string;
      entity_type: string;
      entity_id: number | null;
      college_id: number | null;
      subject_id: number | null;
      details_json: unknown;
      created_at: string;
      actor_name: string | null;
    })[]
  >(
    `
    SELECT
      l.id,
      l.actor_user_id,
      l.action,
      l.entity_type,
      l.entity_id,
      l.college_id,
      l.subject_id,
      l.details_json,
      l.created_at,
      u.name AS actor_name
    FROM ap_internal_marks_audit_logs l
    LEFT JOIN ap_users u ON u.id = l.actor_user_id
    WHERE ${where.join(" AND ")}
    ORDER BY l.id DESC
    LIMIT 200
    `,
    params
  );

  return rows.map((r) => ({
    id: Number(r.id),
    actorUserId: Number(r.actor_user_id),
    actorName: r.actor_name || "User",
    action: r.action,
    entityType: r.entity_type,
    entityId: r.entity_id ? Number(r.entity_id) : null,
    collegeId: r.college_id ? Number(r.college_id) : null,
    subjectId: r.subject_id ? Number(r.subject_id) : null,
    details: r.details_json,
    createdAt: String(r.created_at),
  }));
}

export type ExamNotificationItem = {
  id: number;
  name: string;
  type: string;
  examCategory: string;
  college: string | null;
  course: string | null;
  branch: string | null;
  batch: string | null;
  yearOfStudy: number | null;
  semester: number | null;
  status: string;
  examinationStartDate: string | null;
  examinationEndDate: string | null;
  applicationStartDate: string | null;
  applicationEndDate: string | null;
  publishedAt: string | null;
  subjectCount?: number;
  postedCount?: number;
  pendingCount?: number;
  progressPercent?: number;
};

export type PendingReportSubjectItem = {
  collegeId: number;
  collegeName: string;
  courseId: number;
  courseName: string;
  branchId: number;
  branchName: string;
  subjectId: number;
  subjectCode: string;
  subjectName: string;
  subjectType: string;
  year: number | null;
  semester: number | null;
  sections: string[];
  studentCount?: number;
  sectionBreakdown: Array<{
    sectionName: string;
    studentCount?: number;
    assignedFaculty: Array<{
      staffLinkId: number;
      displayName: string;
      employeeCode: string | null;
      departmentName: string | null;
    }>;
    postingStatus: "pending" | "posted";
    submission: {
      id: number;
      status: string;
      maxMarks: number;
      updatedAt: string;
      submittedAt: string | null;
      studentCount: number;
    } | null;
  }>;
  assignedFaculty: Array<{
    staffLinkId: number;
    displayName: string;
    employeeCode: string | null;
    departmentName: string | null;
  }>;
  postingStatus: "pending" | "posted";
  submission: {
    id: number;
    status: string;
    maxMarks: number;
    updatedAt: string;
    submittedAt: string | null;
    studentCount: number;
  } | null;
  matchingExams: Array<{
    id: number;
    name: string;
    examCategory: string;
    startDate: string | null;
    endDate: string | null;
    postingStatus?: "pending" | "posted";
    submission?: {
      id: number;
      status: string;
      maxMarks: number;
      updatedAt: string;
      submittedAt: string | null;
      studentCount: number;
    } | null;
    sectionStatuses?: Record<
      string,
      {
        postingStatus: "pending" | "posted";
        submission: {
          id: number;
          status: string;
          maxMarks: number;
          updatedAt: string;
          submittedAt: string | null;
          studentCount: number;
        } | null;
      }
    >;
  }>;
};

async function fetchExamSubjectsMap(examIds: number[]): Promise<Map<number, Set<number>>> {
  const map = new Map<number, Set<number>>();
  const positiveIds = [...new Set(examIds.filter((id) => Number.isFinite(id) && id > 0))];
  if (positiveIds.length === 0) return map;
  try {
    const placeholders = positiveIds.map(() => "?").join(",");
    const rows = await queryExam<(RowDataPacket & { examId: number; subjectId: number })[]>(
      `SELECT examId, subjectId FROM exam_subjects WHERE examId IN (${placeholders})`,
      positiveIds
    );
    for (const r of rows) {
      const eId = Number(r.examId);
      const sId = Number(r.subjectId);
      if (!Number.isFinite(eId) || !Number.isFinite(sId)) continue;
      let set = map.get(eId);
      if (!set) {
        set = new Set<number>();
        map.set(eId, set);
      }
      set.add(sId);
    }
  } catch {
    // Fallback gracefully if exam_subjects is unavailable
  }
  return map;
}

export async function getInternalMarksPendingReport(filters: {
  collegeId?: number;
  collegeIds?: number[];
  courseId?: number;
  branchId?: number;
  branchIds?: number[];
  year?: number;
  semester?: number;
  examId?: number;
  statusFilter?: "all" | "pending" | "posted";
}): Promise<{
  summary: {
    totalSubjects: number;
    postedCount: number;
    pendingCount: number;
    completionPercentage: number;
  };
  notifications: ExamNotificationItem[];
  subjects: PendingReportSubjectItem[];
}> {
  await ensureInternalMarksSchema();

  // 1. Fetch published exams (notifications)
  const examRows = await queryExam<
    (RowDataPacket & {
      id: number;
      name: string;
      type: string;
      regulationId: number | null;
      college: string | null;
      course: string | null;
      branch: string | null;
      batch: string | null;
      yearOfStudy: number | null;
      semester: number | null;
      status: string;
      examinationStartDate: string | null;
      examinationEndDate: string | null;
      applicationStartDate: string | null;
      applicationEndDate: string | null;
      publishedAt: string | null;
      examCategory: string | null;
    })[]
  >(
    `
    SELECT
      id, name, type, regulationId, college, course, branch, batch,
      yearOfStudy, semester, status, examinationStartDate, examinationEndDate,
      applicationStartDate, applicationEndDate, publishedAt, examCategory
    FROM exams
    WHERE (examCategory = 'INTERNAL' OR (examCategory IS NULL AND (name LIKE '%Mid%' OR name LIKE '%Internal%')))
      AND (status = 'published' OR status = 'approved' OR status = 'draft')
    ORDER BY id DESC
    LIMIT 30
    `
  );

  const notifications: Array<ExamNotificationItem & { regulationId?: number | null }> = examRows.map((e) => ({
    id: Number(e.id),
    name: e.name,
    type: e.type,
    examCategory: e.examCategory || "INTERNAL",
    college: e.college,
    course: e.course,
    branch: e.branch,
    batch: e.batch,
    yearOfStudy: e.yearOfStudy != null ? Number(e.yearOfStudy) : null,
    semester: e.semester != null ? Number(e.semester) : null,
    status: e.status,
    examinationStartDate: e.examinationStartDate ? String(e.examinationStartDate).split("T")[0] : null,
    examinationEndDate: e.examinationEndDate ? String(e.examinationEndDate).split("T")[0] : null,
    applicationStartDate: e.applicationStartDate ? String(e.applicationStartDate).split("T")[0] : null,
    applicationEndDate: e.applicationEndDate ? String(e.applicationEndDate).split("T")[0] : null,
    publishedAt: e.publishedAt ? String(e.publishedAt).split("T")[0] : null,
    regulationId: e.regulationId != null ? Number(e.regulationId) : null,
  }));

  const examSubjectsMap = await fetchExamSubjectsMap(examRows.map((e) => Number(e.id)));

  const assignItems = await listNonMandatoryAssignmentNotifications();
  for (const a of assignItems) {
    notifications.push({
      id: a.id,
      name: a.name,
      type: "portal-auto",
      examCategory: "ASSIGNMENT",
      college: a.collegeName,
      course: a.courseName,
      branch: null,
      batch: a.batch,
      yearOfStudy: a.yearOfStudy,
      semester: a.semester,
      status: "published",
      examinationStartDate: a.startDate,
      examinationEndDate: a.endDate,
      applicationStartDate: a.startDate,
      applicationEndDate: a.endDate,
      publishedAt: a.publishedAt,
      regulationId: a.regulationId,
      collegeId: a.collegeId,
      courseId: a.courseId,
      subjectType: a.subjectType,
      components: a.components,
      componentWindows: a.componentWindows,
    } as any);
  }

  // Selected exam for targeted filtering
  let targetExam: ExamNotificationItem | undefined;
  if (filters.examId) {
    targetExam = notifications.find((n) => n.id === filters.examId);
  }

  // 2. Query mapped curriculum subjects (neglecting 0 internalMarks subjects)
  const whereExam: string[] = ["(s.internalMarks IS NULL OR s.internalMarks > 0)"];
  const paramsExam: unknown[] = [];

  if (filters.collegeId) {
    whereExam.push("sme.collegeId = ?");
    paramsExam.push(filters.collegeId);
  } else if (filters.collegeIds && filters.collegeIds.length > 0) {
    whereExam.push(`sme.collegeId IN (${filters.collegeIds.map(() => "?").join(",")})`);
    paramsExam.push(...filters.collegeIds);
  }
  if (filters.courseId) {
    whereExam.push("sme.courseId = ?");
    paramsExam.push(filters.courseId);
  }
  if (filters.branchId) {
    whereExam.push("sme.branchId = ?");
    paramsExam.push(filters.branchId);
  } else if (filters.branchIds && filters.branchIds.length > 0) {
    whereExam.push(`sme.branchId IN (${filters.branchIds.map(() => "?").join(",")})`);
    paramsExam.push(...filters.branchIds);
  }
  if (filters.year) {
    whereExam.push("sme.yearOfStudy = ?");
    paramsExam.push(filters.year);
  } else if (targetExam?.yearOfStudy) {
    whereExam.push("sme.yearOfStudy = ?");
    paramsExam.push(targetExam.yearOfStudy);
  }
  if (filters.semester) {
    whereExam.push("sme.semester = ?");
    paramsExam.push(filters.semester);
  } else if (targetExam?.semester) {
    whereExam.push("sme.semester = ?");
    paramsExam.push(targetExam.semester);
  }

  const subjectRows = await queryExam<
    (RowDataPacket & {
      collegeId: number;
      collegeName: string | null;
      courseId: number;
      courseName: string | null;
      branchId: number;
      branchName: string | null;
      subjectId: number;
      subjectCode: string;
      subjectName: string;
      subjectType: string;
      year: number | null;
      semester: number | null;
      regulationId: number | null;
    })[]
  >(
    `
    SELECT
      sme.collegeId,
      MAX(sme.collegeName) AS collegeName,
      sme.courseId,
      MAX(sme.courseName) AS courseName,
      sme.branchId,
      MAX(sme.branchName) AS branchName,
      sme.subjectId,
      MAX(s.code) AS subjectCode,
      MAX(s.name) AS subjectName,
      MAX(s.type) AS subjectType,
      MAX(sme.yearOfStudy) AS year,
      MAX(sme.semester) AS semester,
      MAX(sme.regulationId) AS regulationId
    FROM subject_mapping_entries sme
    INNER JOIN subjects s ON s.id = sme.subjectId
    WHERE ${whereExam.join(" AND ")}
    GROUP BY
      sme.collegeId,
      sme.courseId,
      sme.branchId,
      sme.subjectId
    ORDER BY collegeName, courseName, branchName, year, semester, subjectCode
    `,
    paramsExam
  );

  // 3. Query faculty assignments from academic DB (including sections)
  const facultyRows = await queryAcademic<
    (RowDataPacket & {
      subject_id: number;
      branch_id: number;
      staff_link_id: number;
      display_name: string;
      employee_code: string | null;
      department_name: string | null;
      section_name: string | null;
    })[]
  >(
    `
    SELECT DISTINCT
      te.subject_id,
      tp.branch_id,
      sl.id AS staff_link_id,
      sl.display_name,
      sl.employee_code,
      sl.department_name,
      tp.section_name
    FROM ap_timetable_entries te
    INNER JOIN ap_timetable_plans tp ON tp.id = te.plan_id
    INNER JOIN ap_staff_link sl ON sl.id = te.faculty_staff_link_id
    WHERE te.subject_id IS NOT NULL AND tp.status = 'published'
    UNION
    SELECT DISTINCT
      fa.subject_id,
      fa.branch_id,
      sl.id AS staff_link_id,
      sl.display_name,
      sl.employee_code,
      sl.department_name,
      fa.section_name
    FROM ap_faculty_assignments fa
    INNER JOIN ap_staff_link sl ON sl.id = fa.faculty_staff_link_id
    `
  );

  // Query distinct branch timetable sections
  const branchSectionsRows = await queryAcademic<
    (RowDataPacket & {
      branch_id: number;
      year_of_study: number | null;
      semester_number: number | null;
      section_name: string;
    })[]
  >(
    `
    SELECT DISTINCT branch_id, year_of_study, semester_number, section_name
    FROM ap_timetable_plans
    WHERE status = 'published' AND section_name IS NOT NULL AND TRIM(section_name) != ''
    `
  );

  const branchSectionMap = new Map<string, string[]>();
  for (const b of branchSectionsRows) {
    const key = `${b.branch_id}-${b.year_of_study}-${b.semester_number}`;
    if (!branchSectionMap.has(key)) {
      branchSectionMap.set(key, []);
    }
    const list = branchSectionMap.get(key)!;
    const sName = String(b.section_name).trim().toUpperCase();
    if (!list.includes(sName)) {
      list.push(sName);
    }
  }

  // Map faculty by `${subjectId}-${branchId}`
  const facultyMap = new Map<
    string,
    Array<{
      staffLinkId: number;
      displayName: string;
      employeeCode: string | null;
      departmentName: string | null;
    }>
  >();

  for (const f of facultyRows) {
    const key = `${f.subject_id}-${f.branch_id}`;
    if (!facultyMap.has(key)) {
      facultyMap.set(key, []);
    }
    const list = facultyMap.get(key)!;
    if (!list.some((existing) => existing.staffLinkId === Number(f.staff_link_id))) {
      list.push({
        staffLinkId: Number(f.staff_link_id),
        displayName: f.display_name,
        employeeCode: f.employee_code,
        departmentName: f.department_name,
      });
    }
  }

  // 4. Query submissions from academic DB
  const subRows = await queryAcademic<
    (RowDataPacket & {
      id: number;
      college_id: number;
      course_id: number;
      branch_id: number;
      subject_id: number;
      exam_id: number | null;
      section_name: string | null;
      status: string;
      max_marks: number;
      updated_at: string;
      submitted_at: string | null;
    })[]
  >(
    `
    SELECT
      id,
      college_id,
      course_id,
      branch_id,
      subject_id,
      exam_id,
      section_name,
      status,
      max_marks,
      updated_at,
      updated_at AS submitted_at
    FROM ap_internal_marks_submissions
    ORDER BY CASE WHEN status IN ('submitted', 'pending_approval', 'approved', 'forwarded_to_ems') THEN 0 ELSE 1 END ASC, id DESC
    `
  );

  const POSTED_STATUSES = new Set(["submitted", "pending_approval", "approved", "forwarded_to_ems"]);

  const subByExamMap = new Map<string, typeof subRows[0]>();
  const subAnyMap = new Map<string, typeof subRows[0]>();
  for (const s of subRows) {
    const examKey = `${s.college_id}-${s.course_id}-${s.branch_id}-${s.subject_id}-${s.exam_id ?? "null"}`;
    if (!subByExamMap.has(examKey)) {
      subByExamMap.set(examKey, s);
    }
    const anyKey = `${s.college_id}-${s.course_id}-${s.branch_id}-${s.subject_id}`;
    if (!subAnyMap.has(anyKey)) {
      subAnyMap.set(anyKey, s);
    }
  }

  const findSubForExam = (
    collegeId: number,
    courseId: number,
    branchId: number,
    subjectId: number,
    examId: number,
    _matchingCount: number
  ) => {
    return subByExamMap.get(`${collegeId}-${courseId}-${branchId}-${subjectId}-${examId}`);
  };

  const findSubForSectionAndExam = (
    collegeId: number,
    courseId: number,
    branchId: number,
    subjectId: number,
    sec: string,
    finalSectionsCount: number,
    examId: number | null,
    _matchingCount: number
  ) =>
    subRows.find(
      (subItem) =>
        Number(subItem.college_id) === Number(collegeId) &&
        Number(subItem.course_id) === Number(courseId) &&
        Number(subItem.branch_id) === Number(branchId) &&
        Number(subItem.subject_id) === Number(subjectId) &&
        (examId != null ? Number(subItem.exam_id) === Number(examId) : true) &&
        ((subItem.section_name && String(subItem.section_name).trim().toUpperCase() === sec) ||
          (!subItem.section_name && (sec === "A" || finalSectionsCount === 1)))
    );

  // Count student entries for submitted packages
  const entryCountRows = await queryAcademic<
    (RowDataPacket & {
      submission_id: number;
      cnt: number;
    })[]
  >(
    `
    SELECT submission_id, COUNT(*) AS cnt
    FROM ap_internal_marks_entries
    GROUP BY submission_id
    `
  );
  const entryCountMap = new Map<number, number>(
    entryCountRows.map((e) => [Number(e.submission_id), Number(e.cnt)])
  );

  // 4b. Query student counts per branch, year, and section from student database
  const allReportBranchIds = [...new Set(subjectRows.map((s) => Number(s.branchId)).filter(Boolean))];
  const studentCountRows = allReportBranchIds.length > 0
    ? await queryStudent<
        (RowDataPacket & {
          branch_id: number;
          current_year: number | null;
          section_name: string;
          count: number;
        })[]
      >(
        `
        SELECT
          s.branch_id,
          s.current_year,
          COALESCE(TRIM(ss.section_name), TRIM(s.section), '') AS section_name,
          COUNT(DISTINCT s.id) AS count
        FROM students s
        LEFT JOIN student_sections ss ON ss.student_id = s.id
        WHERE s.branch_id IN (${allReportBranchIds.map(() => "?").join(",")})
          AND (s.student_status IS NULL OR TRIM(s.student_status) NOT IN ('Discontinued', 'Admission Cancelled', 'Course Completed'))
        GROUP BY s.branch_id, s.current_year, COALESCE(TRIM(ss.section_name), TRIM(s.section), '')
        `,
        allReportBranchIds
      ).catch(() => [])
    : [];

  const sectionCountMap = new Map<string, number>();
  const branchYearCountMap = new Map<string, number>();

  for (const scr of studentCountRows) {
    const bId = Number(scr.branch_id);
    const yr = scr.current_year != null ? Number(scr.current_year) : 0;
    const sec = scr.section_name ? scr.section_name.trim().toUpperCase() : "";
    const cnt = Number(scr.count);

    if (sec) {
      const k = `${bId}-${yr}-${sec}`;
      sectionCountMap.set(k, (sectionCountMap.get(k) || 0) + cnt);
    }
    const byKey = `${bId}-${yr}`;
    branchYearCountMap.set(byKey, (branchYearCountMap.get(byKey) || 0) + cnt);
  }

  // 5. Assemble items
  const allItems: PendingReportSubjectItem[] = [];

  for (const s of subjectRows) {
    const subKey = `${s.collegeId}-${s.courseId}-${s.branchId}-${s.subjectId}`;
    const facKey = `${s.subjectId}-${s.branchId}`;
    const assignedFac = facultyMap.get(facKey) || [];
    if (assignedFac.length === 0) {
      continue;
    }

    // Find matching exams for this subject (strictly match course, term, and branch)
    const matching = notifications.filter((ex) => {
      if (ex.id < 0) {
        if (ex.regulationId != null && s.regulationId != null && Number(ex.regulationId) !== Number(s.regulationId)) {
          return false;
        }
        const targetType = ((ex as any).subjectType || "theory").trim().toLowerCase();
        if (String(s.subjectType || "").trim().toLowerCase() !== targetType) {
          return false;
        }
      } else {
        const allowedSubjectIds = examSubjectsMap.get(ex.id);
        if (allowedSubjectIds && allowedSubjectIds.size > 0 && !allowedSubjectIds.has(Number(s.subjectId))) {
          return false;
        }
      }

      // 1. Strict Course Match (e.g. B.Tech must not match M.Tech or Diploma)
      if (ex.course && s.courseName) {
        const normEx = ex.course.trim().toLowerCase().replace(/[^a-z0-9]/g, "");
        const normS = s.courseName.trim().toLowerCase().replace(/[^a-z0-9]/g, "");
        if (normEx !== normS) return false;
      }

      // 2. Year & Semester Match
      const matchYear = ex.yearOfStudy == null || Number(ex.yearOfStudy) === Number(s.year);
      if (!matchYear) return false;

      const matchSem = ex.semester == null || Number(ex.semester) === Number(s.semester);
      if (!matchSem) return false;

      // 3. Strict Branch Match against the notification's branch list
      if (ex.branch && s.branchName) {
        const targetBranches = ex.branch
          .split(",")
          .map((b) => b.trim().toLowerCase().replace(/[^a-z0-9]/g, ""))
          .filter(Boolean);
        const subBranch = s.branchName.trim().toLowerCase().replace(/[^a-z0-9]/g, "");
        if (!targetBranches.some((tb) => tb === subBranch)) return false;
      }
      return true;
    });

    // If targetExam specified, check if subject matches it
    if (targetExam) {
      const matchesTarget = matching.some((m) => m.id === targetExam!.id);
      if (!matchesTarget) {
        continue;
      }
    }

    const sub = targetExam
      ? findSubForExam(s.collegeId, s.courseId, s.branchId, s.subjectId, targetExam.id, matching.length)
      : subAnyMap.get(subKey);

    const isPosted = sub != null && POSTED_STATUSES.has(sub.status);

    const postingStatus: "pending" | "posted" = isPosted ? "posted" : "pending";

    // Status filter
    if (filters.statusFilter && filters.statusFilter !== "all") {
      if (filters.statusFilter !== postingStatus) {
        continue;
      }
    }

    // Compute sections and section-wise breakdown
    const branchKey = `${s.branchId}-${s.year}-${s.semester}`;
    const knownSections = branchSectionMap.get(branchKey) || [];

    const subjectFacultyRows = facultyRows.filter(
      (f) => Number(f.subject_id) === Number(s.subjectId) && Number(f.branch_id) === Number(s.branchId)
    );
    const facultySections = subjectFacultyRows
      .map((f) => (f.section_name ? String(f.section_name).trim().toUpperCase() : ""))
      .filter(Boolean);

    const mergedSec = Array.from(new Set([...knownSections, ...facultySections])).sort();
    const finalSections = mergedSec.length > 0 ? mergedSec : ["A"];

    const resolvedYear = s.year != null ? Number(s.year) : 0;
    let totalStudentsForSubject = 0;

    const sectionBreakdown = finalSections.map((sec) => {
      const secFacultyRows = subjectFacultyRows.filter(
        (f) => !f.section_name || String(f.section_name).trim().toUpperCase() === sec
      );
      const uniqueFac: typeof assignedFac = [];
      for (const f of secFacultyRows) {
        if (!uniqueFac.some((u) => u.staffLinkId === Number(f.staff_link_id))) {
          uniqueFac.push({
            staffLinkId: Number(f.staff_link_id),
            displayName: f.display_name,
            employeeCode: f.employee_code,
            departmentName: f.department_name,
          });
        }
      }
      const finalFac = uniqueFac.length > 0 ? uniqueFac : assignedFac;

      const subForSec = findSubForSectionAndExam(
        s.collegeId,
        s.courseId,
        s.branchId,
        s.subjectId,
        sec,
        finalSections.length,
        targetExam ? targetExam.id : null,
        matching.length
      );

      const isSecPosted = subForSec != null && POSTED_STATUSES.has(subForSec.status);

      let secStudentCount = sectionCountMap.get(`${s.branchId}-${resolvedYear}-${sec.toUpperCase()}`) || 0;
      if (!secStudentCount && finalSections.length === 1) {
        secStudentCount = branchYearCountMap.get(`${s.branchId}-${resolvedYear}`) || 0;
      }
      totalStudentsForSubject += secStudentCount;

      return {
        sectionName: sec,
        studentCount: secStudentCount,
        assignedFaculty: finalFac,
        postingStatus: (isSecPosted ? "posted" : "pending") as "pending" | "posted",
        submission: subForSec
          ? {
              id: Number(subForSec.id),
              status: subForSec.status,
              maxMarks: Number(subForSec.max_marks),
              updatedAt: String(subForSec.updated_at),
              submittedAt: subForSec.submitted_at ? String(subForSec.submitted_at) : null,
              studentCount: entryCountMap.get(Number(subForSec.id)) || 0,
            }
          : null,
      };
    });

    if (totalStudentsForSubject === 0) {
      totalStudentsForSubject = branchYearCountMap.get(`${s.branchId}-${resolvedYear}`) || 0;
    }

    allItems.push({
      collegeId: Number(s.collegeId),
      collegeName: s.collegeName || "Unknown College",
      courseId: Number(s.courseId),
      courseName: s.courseName || "Unknown Course",
      branchId: Number(s.branchId),
      branchName: s.branchName || "Unknown Branch",
      subjectId: Number(s.subjectId),
      subjectCode: s.subjectCode,
      subjectName: s.subjectName,
      subjectType: s.subjectType,
      year: s.year != null ? Number(s.year) : null,
      semester: s.semester != null ? Number(s.semester) : null,
      sections: finalSections,
      studentCount: totalStudentsForSubject,
      sectionBreakdown,
      assignedFaculty: assignedFac,
      postingStatus,
      submission: sub
        ? {
            id: Number(sub.id),
            status: sub.status,
            maxMarks: Number(sub.max_marks),
            updatedAt: String(sub.updated_at),
            submittedAt: sub.submitted_at ? String(sub.submitted_at) : null,
            studentCount: entryCountMap.get(Number(sub.id)) || 0,
          }
        : null,
      matchingExams: matching.map((m) => {
        const examSub = findSubForExam(s.collegeId, s.courseId, s.branchId, s.subjectId, m.id, matching.length);
        const isExamPosted = examSub != null && POSTED_STATUSES.has(examSub.status);
        const sectionStatuses: Record<
          string,
          {
            postingStatus: "pending" | "posted";
            submission: {
              id: number;
              status: string;
              maxMarks: number;
              updatedAt: string;
              submittedAt: string | null;
              studentCount: number;
            } | null;
          }
        > = {};
        for (const sec of finalSections) {
          const secSub = findSubForSectionAndExam(
            s.collegeId,
            s.courseId,
            s.branchId,
            s.subjectId,
            sec,
            finalSections.length,
            m.id,
            matching.length
          );
          const isExamSecPosted = secSub != null && POSTED_STATUSES.has(secSub.status);
          sectionStatuses[sec] = {
            postingStatus: isExamSecPosted ? "posted" : "pending",
            submission: secSub
              ? {
                  id: Number(secSub.id),
                  status: secSub.status,
                  maxMarks: Number(secSub.max_marks),
                  updatedAt: String(secSub.updated_at),
                  submittedAt: secSub.submitted_at ? String(secSub.submitted_at) : null,
                  studentCount: entryCountMap.get(Number(secSub.id)) || 0,
                }
              : null,
          };
        }
        return {
          id: m.id,
          name: m.name,
          examCategory: m.examCategory,
          startDate: m.examinationStartDate,
          endDate: m.examinationEndDate,
          postingStatus: (isExamPosted ? "posted" : "pending") as "pending" | "posted",
          submission: examSub
            ? {
                id: Number(examSub.id),
                status: examSub.status,
                maxMarks: Number(examSub.max_marks),
                updatedAt: String(examSub.updated_at),
                submittedAt: examSub.submitted_at ? String(examSub.submitted_at) : null,
                studentCount: entryCountMap.get(Number(examSub.id)) || 0,
              }
            : null,
          sectionStatuses,
        };
      }),
    });
  }

  const totalSubjects = allItems.length;
  const postedCount = allItems.filter((i) => i.postingStatus === "posted").length;
  const pendingCount = totalSubjects - postedCount;
  const completionPercentage = totalSubjects > 0 ? Math.round((postedCount / totalSubjects) * 100) : 0;

  // Compute exam-wise posting statistics
  for (const n of notifications) {
    const matchingSubs = allItems.filter((item) =>
      item.matchingExams.some((me) => me.id === n.id)
    );
    n.subjectCount = matchingSubs.length;
    n.postedCount = matchingSubs.filter((item) => {
      const me = item.matchingExams.find((m) => m.id === n.id);
      return me?.postingStatus === "posted";
    }).length;
    n.pendingCount = n.subjectCount - n.postedCount;
    n.progressPercent = n.subjectCount > 0 ? Math.round((n.postedCount / n.subjectCount) * 100) : 0;
  }

  const relevantNotifications =
    filters.collegeId ||
    (filters.collegeIds && filters.collegeIds.length > 0) ||
    filters.courseId ||
    filters.branchId ||
    (filters.branchIds && filters.branchIds.length > 0)
      ? notifications.filter((n) => (n.subjectCount ?? 0) > 0)
      : notifications;

  return {
    summary: {
      totalSubjects,
      postedCount,
      pendingCount,
      completionPercentage,
    },
    notifications: relevantNotifications,
    subjects: allItems,
  };
}
