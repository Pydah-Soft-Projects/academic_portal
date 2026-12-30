import type { RowDataPacket } from "mysql2";
import { executeAcademic, queryAcademic, queryStudent } from "../db/pools.js";
import { getTimetablePlanner, loadSemesterDateRangesForPlans } from "./timetables.service.js";
import { ensureSessionsForDate } from "./class-sessions.service.js";
import { resolveSemesterWindow } from "./student-academic-dates.service.js";

export type DailyTimetableFilter = {
  collegeId: number;
  courseId?: number;
  branchId: number;
  batch?: string | null;
  semester: number;
  sectionName?: string | null;
  academicYear: string;
  timetableDate?: string;
};

export type PeriodOverrideBatch = {
  batchLabel: string;
  subjectId?: string | number | null;
  subjectCode?: string | null;
  subjectName?: string | null;
  customLabel?: string | null;
  hrmsEmployeeId?: string | null;
  facultyName?: string | null;
  roomLabel?: string | null;
};

export type RecordPeriodOverrideInput = {
  timetableDate: string; // YYYY-MM-DD
  collegeId: number;
  courseId: number;
  branchId: number;
  batch?: string | null;
  semester: number;
  sectionName?: string | null;
  academicYear: string;
  timingSlotId: number;
  slotLabel?: string | null;
  slotTime?: string | null;

  masterSubjectId?: number | null;
  masterSubjectCode?: string | null;
  masterSubjectName?: string | null;
  masterFacultyHrmsId?: string | null;
  masterFacultyName?: string | null;

  newSubjectId?: number | null;
  newSubjectCode?: string | null;
  newSubjectName?: string | null;
  newFacultyHrmsId?: string | null;
  newFacultyName?: string | null;

  remarks?: string | null;
  changeType?: "PERIOD_CHANGE" | "REVERTED_TO_MASTER" | "HOLIDAY";
  actorUserId?: number | null;
  actorName?: string | null;

  isSplit?: boolean;
  batchLabel?: string | null;
  splitDetails?: PeriodOverrideBatch[] | null;
};

export type DailyPeriodOverride = {
  slotId: number;
  slotLabel: string;
  slotTime: string;
  subjectId: string;
  subjectCode: string;
  subjectName: string;
  customLabel?: string;
  hrmsEmployeeId: string;
  facultyName: string;
  remarks: string | null;
  changedByName: string | null;
  changedAt: string;
  isSplit?: boolean;
  batches?: PeriodOverrideBatch[];
};

export type DailyActivityRow = {
  id: number;
  timetableDate: string;
  collegeId: number;
  courseId: number;
  branchId: number;
  batch: string;
  semester: number;
  sectionName: string | null;
  academicYear: string;
  timingSlotId: number;
  slotLabel: string;
  slotTime: string;
  masterSubjectId: number | null;
  masterSubjectCode: string | null;
  masterSubjectName: string | null;
  masterFacultyHrmsId: string | null;
  masterFacultyName: string | null;
  newSubjectId: number | null;
  newSubjectCode: string | null;
  newSubjectName: string | null;
  newFacultyHrmsId: string | null;
  newFacultyName: string | null;
  changeType: "PERIOD_CHANGE" | "REVERTED_TO_MASTER" | "HOLIDAY";
  remarks: string | null;
  changedByUserId: number | null;
  changedByName: string | null;
  createdAt: string;
  isSplit?: boolean;
  batchLabel?: string | null;
  splitDetails?: PeriodOverrideBatch[] | null;
};

async function columnExists(table: string, column: string): Promise<boolean> {
  try {
    const rows = await queryAcademic<(RowDataPacket & { c: number })[]>(
      `SELECT COUNT(*) as c FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?`,
      [table, column],
    );
    return Number(rows[0]?.c ?? 0) > 0;
  } catch {
    return false;
  }
}

let tableReady: Promise<void> | null = null;

export async function ensureDailyTimetableTable() {
  if (!tableReady) {
    tableReady = (async () => {
      await executeAcademic(`
        CREATE TABLE IF NOT EXISTS ap_daily_timetable_activities (
          id BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
          timetable_date DATE NOT NULL,
          college_id INT NOT NULL,
          course_id INT NOT NULL,
          branch_id INT NOT NULL,
          batch VARCHAR(50) NOT NULL,
          semester INT NOT NULL,
          section_name VARCHAR(50) NULL,
          academic_year VARCHAR(50) NOT NULL,
          timing_slot_id INT NOT NULL,
          slot_label VARCHAR(100) NULL,
          slot_time VARCHAR(100) NULL,
          
          master_subject_id INT NULL,
          master_subject_code VARCHAR(100) NULL,
          master_subject_name VARCHAR(255) NULL,
          master_faculty_hrms_id VARCHAR(100) NULL,
          master_faculty_name VARCHAR(255) NULL,
          
          new_subject_id INT NULL,
          new_subject_code VARCHAR(100) NULL,
          new_subject_name VARCHAR(255) NULL,
          new_faculty_hrms_id VARCHAR(100) NULL,
          new_faculty_name VARCHAR(255) NULL,
          
          change_type VARCHAR(50) NOT NULL DEFAULT 'PERIOD_CHANGE',
          remarks VARCHAR(500) NULL,
          changed_by_user_id INT NULL,
          changed_by_name VARCHAR(255) NULL,
          created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
          
          KEY idx_daily_scope (timetable_date, college_id, branch_id, semester, academic_year),
          KEY idx_slot (timing_slot_id),
          KEY idx_created_at (created_at)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
      `);

      if (!(await columnExists("ap_daily_timetable_activities", "is_split"))) {
        await executeAcademic(`ALTER TABLE ap_daily_timetable_activities ADD COLUMN is_split TINYINT(1) NOT NULL DEFAULT 0 AFTER change_type`);
      }
      if (!(await columnExists("ap_daily_timetable_activities", "batch_label"))) {
        await executeAcademic(`ALTER TABLE ap_daily_timetable_activities ADD COLUMN batch_label VARCHAR(100) NULL AFTER is_split`);
      }
      if (!(await columnExists("ap_daily_timetable_activities", "split_details"))) {
        await executeAcademic(`ALTER TABLE ap_daily_timetable_activities ADD COLUMN split_details LONGTEXT NULL AFTER batch_label`);
      }
    })();
  }
  await tableReady;
}

type ActivityDbRow = RowDataPacket & {
  id: number;
  timetable_date: string;
  college_id: number;
  course_id: number;
  branch_id: number;
  batch: string;
  semester: number;
  section_name: string | null;
  academic_year: string;
  timing_slot_id: number;
  slot_label: string | null;
  slot_time: string | null;
  master_subject_id: number | null;
  master_subject_code: string | null;
  master_subject_name: string | null;
  master_faculty_hrms_id: string | null;
  master_faculty_name: string | null;
  new_subject_id: number | null;
  new_subject_code: string | null;
  new_subject_name: string | null;
  new_faculty_hrms_id: string | null;
  new_faculty_name: string | null;
  change_type: "PERIOD_CHANGE" | "REVERTED_TO_MASTER" | "HOLIDAY";
  is_split?: number;
  batch_label?: string | null;
  split_details?: string | null;
  remarks: string | null;
  changed_by_user_id: number | null;
  changed_by_name: string | null;
  created_at: string;
};

function mapActivityRow(r: ActivityDbRow): DailyActivityRow {
  let parsedSplitDetails: PeriodOverrideBatch[] | null = null;
  if (r.split_details) {
    try {
      parsedSplitDetails = typeof r.split_details === "string" ? JSON.parse(r.split_details) : (r.split_details as unknown as PeriodOverrideBatch[]);
    } catch {}
  }

  return {
    id: r.id,
    timetableDate: r.timetable_date,
    collegeId: r.college_id,
    courseId: r.course_id,
    branchId: r.branch_id,
    batch: r.batch,
    semester: r.semester,
    sectionName: r.section_name,
    academicYear: r.academic_year,
    timingSlotId: r.timing_slot_id,
    slotLabel: r.slot_label || `Slot ${r.timing_slot_id}`,
    slotTime: r.slot_time || "",
    masterSubjectId: r.master_subject_id,
    masterSubjectCode: r.master_subject_code,
    masterSubjectName: r.master_subject_name,
    masterFacultyHrmsId: r.master_faculty_hrms_id,
    masterFacultyName: r.master_faculty_name,
    newSubjectId: r.new_subject_id,
    newSubjectCode: r.new_subject_code,
    newSubjectName: r.new_subject_name,
    newFacultyHrmsId: r.new_faculty_hrms_id,
    newFacultyName: r.new_faculty_name,
    changeType: r.change_type,
    isSplit: Boolean(r.is_split || (parsedSplitDetails && parsedSplitDetails.length > 0)),
    batchLabel: r.batch_label ?? null,
    splitDetails: parsedSplitDetails,
    remarks: r.remarks,
    changedByUserId: r.changed_by_user_id,
    changedByName: r.changed_by_name,
    createdAt: r.created_at,
  };
}

/**
 * Return the set of timing_slot_id (or period_slot_id) values that have active
 * attendance posted for a given date and class context.
 * A slot has active attendance posted when a non-cancelled/non-archived class session
 * has status = 'posted' or a corresponding row in ap_attendance_posts.
 */
export async function getPostedAttendanceSlotIdsForDate(filters: {
  timetableDate: string;
  collegeId: number;
  branchId: number;
  semester: number;
  batch?: string | null;
  sectionName?: string | null;
  slotIds?: number[];
}): Promise<number[]> {
  const batchParam = filters.batch && filters.batch !== "all" ? filters.batch.trim() : null;
  const secParam =
    filters.sectionName && filters.sectionName !== "all" ? filters.sectionName.trim() : null;

  const conds: string[] = [
    "cs.session_date = ?",
    "cs.college_id = ?",
    "cs.branch_id = ?",
    "cs.semester_number = ?",
    "COALESCE(cs.status, '') NOT IN ('cancelled', 'archived')",
    "(cs.status = 'posted' OR ap.id IS NOT NULL)",
  ];
  const params: unknown[] = [
    filters.timetableDate,
    filters.collegeId,
    filters.branchId,
    filters.semester,
  ];

  if (batchParam) {
    conds.push(
      "(p.batch = ? OR p.batch = CONCAT('Batch ', ?) OR p.batch = REPLACE(?, 'Batch ', ''))",
    );
    params.push(batchParam, batchParam, batchParam);
  }

  if (secParam) {
    conds.push(
      "(cs.section_name = ? OR cs.section_name = CONCAT('Section ', ?) OR cs.section_name = REPLACE(?, 'Section ', ''))",
    );
    params.push(secParam, secParam, secParam);
  }

  if (filters.slotIds && filters.slotIds.length > 0) {
    const placeholders = filters.slotIds.map(() => "?").join(",");
    conds.push(
      `(cs.timing_slot_id IN (${placeholders}) OR cs.period_slot_id IN (${placeholders}))`,
    );
    params.push(...filters.slotIds, ...filters.slotIds);
  }

  const rows = await queryAcademic<(RowDataPacket & { slot_id: number | null })[]>(
    `
    SELECT DISTINCT COALESCE(cs.timing_slot_id, cs.period_slot_id) AS slot_id
    FROM ap_class_sessions cs
    LEFT JOIN ap_timetable_plans p ON p.id = cs.plan_id
    LEFT JOIN ap_attendance_posts ap ON ap.class_session_id = cs.id
    WHERE ${conds.join(" AND ")}
    `,
    params,
  );

  return rows
    .map((r) => Number(r.slot_id))
    .filter((id) => Number.isFinite(id) && id > 0);
}

/**
 * Validate whether a timetableDate falls within the configured semester start/end dates
 * for the given class scope. If no semester dates are configured, returns valid: true.
 */
export async function validateDateWithinSemesterWindow(filters: {
  timetableDate: string;
  collegeId: number;
  courseId: number;
  semester: number;
  batch?: string | null;
  academicYear: string;
}): Promise<{
  valid: boolean;
  startDate: string | null;
  endDate: string | null;
  message?: string;
}> {
  const semMap = await loadSemesterDateRangesForPlans([
    {
      id: 1,
      college_id: filters.collegeId,
      course_id: filters.courseId,
      year_of_study: null,
      batch: filters.batch && filters.batch !== "all" ? filters.batch : "",
      semester_number: filters.semester,
      academic_year_label: filters.academicYear,
    },
  ]).catch(() => new Map<number, { startDate: string | null; endDate: string | null }>());

  const range = semMap.get(1) ?? { startDate: null, endDate: null };
  const outBefore = Boolean(range.startDate && filters.timetableDate < range.startDate);
  const outAfter = Boolean(range.endDate && filters.timetableDate > range.endDate);

  if (outBefore || outAfter) {
    const windowLabel =
      range.startDate && range.endDate
        ? `${range.startDate} to ${range.endDate}`
        : range.startDate
          ? `from ${range.startDate}`
          : `until ${range.endDate}`;
    return {
      valid: false,
      startDate: range.startDate,
      endDate: range.endDate,
      message: `Cannot edit timetable for ${filters.timetableDate} because it is outside the configured semester dates (${windowLabel}).`,
    };
  }

  return {
    valid: true,
    startDate: range.startDate,
    endDate: range.endDate,
  };
}

/**
 * Fetch current period overrides for a given day and class context.
 * Master timetable is completely untouched; overrides are computed from latest activity per slot.
 */
export async function getDailyTimetableData(filters: DailyTimetableFilter) {
  await ensureDailyTimetableTable();

  const conds: string[] = [
    "college_id = ?",
    "branch_id = ?",
    "semester = ?",
    "academic_year = ?",
  ];
  const params: unknown[] = [
    filters.collegeId,
    filters.branchId,
    filters.semester,
    filters.academicYear,
  ];

  if (filters.batch && filters.batch !== "all") {
    conds.push("(batch = ? OR batch IS NULL OR batch = '')");
    params.push(filters.batch);
  }

  if (filters.courseId) {
    conds.push("course_id = ?");
    params.push(filters.courseId);
  }

  if (filters.sectionName && filters.sectionName !== "all") {
    conds.push("(section_name = ? OR section_name IS NULL)");
    params.push(filters.sectionName);
  }

  // Get list of distinct dates that have activity for this class scope
  const dateRows = await queryAcademic<RowDataPacket[]>(
    `
    SELECT DISTINCT timetable_date
    FROM ap_daily_timetable_activities
    WHERE ${conds.join(" AND ")}
    ORDER BY timetable_date DESC
    LIMIT 100
    `,
    params,
  );
  const datesWithActivity: string[] = dateRows.map((r) => String(r.timetable_date).slice(0, 10));

  const overrides: Record<number, DailyPeriodOverride> = {};

  if (filters.timetableDate) {
    const dateConds = [...conds, "timetable_date = ?"];
    const dateParams = [...params, filters.timetableDate];

    // Read activities for this date ordered by id ASC so later updates take precedence
    const rows = await queryAcademic<ActivityDbRow[]>(
      `
      SELECT *
      FROM ap_daily_timetable_activities
      WHERE ${dateConds.join(" AND ")}
      ORDER BY id ASC
      `,
      dateParams,
    );

    for (const r of rows) {
      if (r.change_type === "REVERTED_TO_MASTER") {
        delete overrides[r.timing_slot_id];
      } else {
        const isSpecialClass = r.new_subject_id == null && Boolean(r.new_subject_name);
        let parsedSplitDetails: PeriodOverrideBatch[] | null = null;
        if (r.split_details) {
          try {
            parsedSplitDetails = typeof r.split_details === "string" ? JSON.parse(r.split_details) : (r.split_details as unknown as PeriodOverrideBatch[]);
          } catch {}
        }
        const isSplitSlot = Boolean(r.is_split || (parsedSplitDetails && parsedSplitDetails.length > 0));

        overrides[r.timing_slot_id] = {
          slotId: r.timing_slot_id,
          slotLabel: r.slot_label || "",
          slotTime: r.slot_time || "",
          subjectId: r.new_subject_id != null ? String(r.new_subject_id) : "",
          subjectCode: r.new_subject_code || "",
          subjectName: r.new_subject_name || "",
          customLabel: isSpecialClass && !isSplitSlot ? (r.new_subject_name || "") : undefined,
          hrmsEmployeeId: r.new_faculty_hrms_id || "",
          facultyName: r.new_faculty_name || "",
          remarks: r.remarks,
          changedByName: r.changed_by_name,
          changedAt: r.created_at,
          isSplit: isSplitSlot,
          batches: parsedSplitDetails || undefined,
        };
      }
    }
  }

  let postedAttendanceSlotIds: number[] = [];
  if (filters.timetableDate) {
    postedAttendanceSlotIds = await getPostedAttendanceSlotIdsForDate({
      timetableDate: filters.timetableDate,
      collegeId: filters.collegeId,
      branchId: filters.branchId,
      semester: filters.semester,
      batch: filters.batch,
      sectionName: filters.sectionName,
    });
  }

  return {
    date: filters.timetableDate ?? null,
    overrides,
    datesWithActivity,
    postedAttendanceSlotIds,
  };
}

/**
 * Synchronize all daily timetable activities / overrides for a given date into ap_class_sessions.
 * This ensures:
 * 1. Assigned faculty, subject, and status reflect the latest daily timetable changes.
 * 2. Classes appear immediately on staff's "My Timetable" and "Attendance Posting".
 * 3. Combined sections (or single section reassignments) correctly load students on staff attendance posting.
 */
export async function applyDailyTimetableOverridesForDate(timetableDate: string) {
  await ensureDailyTimetableTable();

  const activities = await queryAcademic<ActivityDbRow[]>(
    `
    SELECT *
    FROM ap_daily_timetable_activities
    WHERE timetable_date = ?
    ORDER BY id ASC
    `,
    [timetableDate],
  );

  if (!activities || activities.length === 0) {
    return;
  }

  // Deduplicate activities by unique slot so the latest activity for each slot is applied
  const activeBySlot = new Map<string, ActivityDbRow>();
  for (const act of activities) {
    const b = (act.batch || "").trim().toLowerCase();
    const s = (act.section_name || "").trim().toLowerCase();
    const key = `${act.college_id}_${act.branch_id}_${act.semester}_${b}_${s}_${act.timing_slot_id}`;
    activeBySlot.set(key, act);
  }

  for (const act of activeBySlot.values()) {
    const changeType = act.change_type || "PERIOD_CHANGE";

    if (changeType === "HOLIDAY") {
      const secName = act.section_name && act.section_name !== "all" ? act.section_name : null;
      await executeAcademic(
        `
        UPDATE ap_class_sessions cs
        JOIN ap_timetable_plans p ON p.id = cs.plan_id
        SET cs.status = 'holiday'
        WHERE cs.session_date = ?
          AND (cs.timing_slot_id = ? OR cs.period_slot_id = ?)
          AND cs.college_id = ?
          AND cs.branch_id = ?
          AND cs.semester_number = ?
          AND (? IS NULL OR p.batch = ? OR p.batch = CONCAT('Batch ', ?) OR p.batch = REPLACE(?, 'Batch ', ''))
          AND (? IS NULL OR cs.section_name = ? OR cs.section_name = CONCAT('Section ', ?) OR cs.section_name = REPLACE(?, 'Section ', ''))
          AND cs.status <> 'posted'
        `,
        [
          timetableDate,
          act.timing_slot_id,
          act.timing_slot_id,
          act.college_id,
          act.branch_id,
          act.semester,
          act.batch ? act.batch : null,
          act.batch ? act.batch : null,
          act.batch ? act.batch : null,
          act.batch ? act.batch : null,
          secName,
          secName,
          secName,
          secName,
        ],
      );
      continue;
    }

    const isRevert = changeType === "REVERTED_TO_MASTER";
    const secName = act.section_name && act.section_name !== "all" ? act.section_name : null;

    if (isRevert) {
      await executeAcademic(
        `
        UPDATE ap_class_sessions cs
        JOIN ap_timetable_plans p ON p.id = cs.plan_id
        LEFT JOIN ap_timetable_entries te ON te.id = cs.timetable_entry_id
        SET cs.faculty_staff_link_id = te.faculty_staff_link_id,
            cs.subject_id = te.subject_id,
            cs.subject_code = te.subject_code,
            cs.subject_name = COALESCE(te.custom_label, te.subject_name),
            cs.batch_label = te.batch_label,
            cs.status = IF(cs.status = 'posted', cs.status, 'scheduled')
        WHERE cs.session_date = ?
          AND (cs.timing_slot_id = ? OR cs.period_slot_id = ?)
          AND cs.college_id = ?
          AND cs.branch_id = ?
          AND cs.semester_number = ?
          AND (? IS NULL OR p.batch = ? OR p.batch = CONCAT('Batch ', ?) OR p.batch = REPLACE(?, 'Batch ', ''))
          AND (? IS NULL OR cs.section_name = ? OR cs.section_name = CONCAT('Section ', ?) OR cs.section_name = REPLACE(?, 'Section ', ''))
          AND cs.status <> 'posted'
        `,
        [
          timetableDate,
          act.timing_slot_id,
          act.timing_slot_id,
          act.college_id,
          act.branch_id,
          act.semester,
          act.batch ? act.batch : null,
          act.batch ? act.batch : null,
          act.batch ? act.batch : null,
          act.batch ? act.batch : null,
          secName,
          secName,
          secName,
          secName,
        ],
      );
      continue;
    }

    if (act.is_split && act.split_details) {
      let batches: PeriodOverrideBatch[] = [];
      try {
        batches = typeof act.split_details === "string" ? JSON.parse(act.split_details) : (act.split_details as unknown as PeriodOverrideBatch[]);
      } catch {}

      if (Array.isArray(batches) && batches.length > 0) {
        const sessRows = await queryAcademic<(RowDataPacket & { id: number; batch_label: string | null; plan_id: number })[]>(
          `
          SELECT cs.id, cs.batch_label, cs.plan_id
          FROM ap_class_sessions cs
          JOIN ap_timetable_plans p ON p.id = cs.plan_id
          WHERE cs.session_date = ?
            AND (cs.timing_slot_id = ? OR cs.period_slot_id = ?)
            AND cs.college_id = ?
            AND cs.branch_id = ?
            AND cs.semester_number = ?
            AND (? IS NULL OR p.batch = ? OR p.batch = CONCAT('Batch ', ?) OR p.batch = REPLACE(?, 'Batch ', ''))
            AND (? IS NULL OR cs.section_name = ? OR cs.section_name = CONCAT('Section ', ?) OR cs.section_name = REPLACE(?, 'Section ', ''))
            AND cs.status <> 'posted'
          ORDER BY cs.id ASC
          `,
          [
            timetableDate,
            act.timing_slot_id,
            act.timing_slot_id,
            act.college_id,
            act.branch_id,
            act.semester,
            act.batch ? act.batch : null,
            act.batch ? act.batch : null,
            act.batch ? act.batch : null,
            act.batch ? act.batch : null,
            secName,
            secName,
            secName,
            secName,
          ],
        );

        for (let bIdx = 0; bIdx < batches.length; bIdx++) {
          const b = batches[bIdx];
          const bLabel = b.batchLabel || `Batch ${bIdx + 1}`;
          const bSubId = b.subjectId ? Number(b.subjectId) : null;
          const bSubName = b.customLabel || b.subjectName || null;
          const bSubCode = b.subjectCode || null;
          const bHrmsId = b.hrmsEmployeeId || null;
          const bFacName = b.facultyName || null;

          let bStaffLinkId: number | null = null;
          if (bHrmsId) {
            const staffRows = await queryAcademic<(RowDataPacket & { id: number })[]>(
              `SELECT id FROM ap_staff_link WHERE hrms_employee_id = ? LIMIT 1`,
              [bHrmsId],
            );
            if (staffRows[0]) {
              bStaffLinkId = Number(staffRows[0].id);
            } else {
              const insertRes = await executeAcademic(
                `INSERT INTO ap_staff_link (hrms_employee_id, display_name) VALUES (?, ?)`,
                [bHrmsId, bFacName ?? null],
              );
              bStaffLinkId = Number(insertRes.insertId);
            }
          }

          const matchingSess = sessRows.find((s) => (s.batch_label || "").trim().toLowerCase() === bLabel.trim().toLowerCase()) || sessRows[bIdx];
          if (matchingSess) {
            await executeAcademic(
              `
              UPDATE ap_class_sessions
              SET faculty_staff_link_id = ?,
                  subject_id = ?,
                  subject_code = COALESCE(?, subject_code),
                  subject_name = COALESCE(?, subject_name),
                  batch_label = ?,
                  status = IF(status = 'posted', status, 'scheduled')
              WHERE id = ?
              `,
              [bStaffLinkId, bSubId, bSubCode, bSubName, bLabel, matchingSess.id],
            );
          } else if (sessRows[0]) {
            const baseSess = sessRows[0];
            await executeAcademic(
              `
              INSERT INTO ap_class_sessions (
                timetable_entry_id, plan_id, college_id, academic_year_label, semester_number,
                timing_template_id, session_date, day_of_week, start_time, end_time,
                period_slot_id, timing_slot_id, section_name, branch_id, subject_id,
                subject_code, subject_name, subject_type_snapshot, faculty_staff_link_id,
                room_label, batch_label, status
              )
              SELECT
                timetable_entry_id, plan_id, college_id, academic_year_label, semester_number,
                timing_template_id, session_date, day_of_week, start_time, end_time,
                period_slot_id, timing_slot_id, section_name, branch_id, ?,
                ?, ?, 'lab', ?,
                ?, ?, 'scheduled'
              FROM ap_class_sessions
              WHERE id = ?
              `,
              [bSubId, bSubCode, bSubName, bStaffLinkId, b.roomLabel ?? null, bLabel, baseSess.id],
            );
          }
        }
        continue;
      }
    }

    const targetHrmsId = act.new_faculty_hrms_id;
    const targetFacName = act.new_faculty_name;
    const targetSubjectId = act.new_subject_id;
    const targetSubjectCode = act.new_subject_code;
    const targetSubjectName = act.new_subject_name;

    let targetStaffLinkId: number | null = null;
    if (targetHrmsId) {
      const staffRows = await queryAcademic<(RowDataPacket & { id: number })[]>(
        `SELECT id FROM ap_staff_link WHERE hrms_employee_id = ? LIMIT 1`,
        [targetHrmsId],
      );
      if (staffRows[0]) {
        targetStaffLinkId = Number(staffRows[0].id);
      } else {
        const insertRes = await executeAcademic(
          `INSERT INTO ap_staff_link (hrms_employee_id, display_name) VALUES (?, ?)`,
          [targetHrmsId, targetFacName ?? null],
        );
        targetStaffLinkId = Number(insertRes.insertId);
      }
    }

    await executeAcademic(
      `
      UPDATE ap_class_sessions cs
      JOIN ap_timetable_plans p ON p.id = cs.plan_id
      SET cs.faculty_staff_link_id = ?,
          cs.subject_id = ?,
          cs.subject_code = COALESCE(?, cs.subject_code),
          cs.subject_name = COALESCE(?, cs.subject_name),
          cs.status = IF(cs.status = 'posted', cs.status, 'scheduled')
      WHERE cs.session_date = ?
        AND (cs.timing_slot_id = ? OR cs.period_slot_id = ?)
        AND cs.college_id = ?
        AND cs.branch_id = ?
        AND cs.semester_number = ?
        AND (? IS NULL OR p.batch = ? OR p.batch = CONCAT('Batch ', ?) OR p.batch = REPLACE(?, 'Batch ', ''))
        AND (? IS NULL OR cs.section_name = ? OR cs.section_name = CONCAT('Section ', ?) OR cs.section_name = REPLACE(?, 'Section ', ''))
        AND cs.status <> 'posted'
      `,
      [
        targetStaffLinkId,
        targetSubjectId ?? null,
        targetSubjectCode ?? null,
        targetSubjectName ?? null,
        timetableDate,
        act.timing_slot_id,
        act.timing_slot_id,
        act.college_id,
        act.branch_id,
        act.semester,
        act.batch ? act.batch : null,
        act.batch ? act.batch : null,
        act.batch ? act.batch : null,
        act.batch ? act.batch : null,
        secName,
        secName,
        secName,
        secName,
      ],
    );
  }
}

/**
 * Record a change or reversion for today's timetable.
 * NEVER modifies master timetable entries! Master timetable remains the permanent comparison benchmark.
 */
export async function recordDailyTimetableChange(input: RecordPeriodOverrideInput) {
  await ensureDailyTimetableTable();

  const changeType = input.changeType || "PERIOD_CHANGE";
  const isSplit = input.isSplit ? 1 : 0;
  const splitDetailsJson = input.splitDetails ? JSON.stringify(input.splitDetails) : null;
  const batchLabel = input.batchLabel ?? null;

  const result = await executeAcademic(
    `
    INSERT INTO ap_daily_timetable_activities (
      timetable_date,
      college_id,
      course_id,
      branch_id,
      batch,
      semester,
      section_name,
      academic_year,
      timing_slot_id,
      slot_label,
      slot_time,
      master_subject_id,
      master_subject_code,
      master_subject_name,
      master_faculty_hrms_id,
      master_faculty_name,
      new_subject_id,
      new_subject_code,
      new_subject_name,
      new_faculty_hrms_id,
      new_faculty_name,
      change_type,
      is_split,
      batch_label,
      split_details,
      remarks,
      changed_by_user_id,
      changed_by_name
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `,
    [
      input.timetableDate,
      input.collegeId,
      input.courseId,
      input.branchId,
      input.batch ?? "",
      input.semester,
      input.sectionName ?? null,
      input.academicYear,
      input.timingSlotId,
      input.slotLabel ?? null,
      input.slotTime ?? null,
      input.masterSubjectId ?? null,
      input.masterSubjectCode ?? null,
      input.masterSubjectName ?? null,
      input.masterFacultyHrmsId ?? null,
      input.masterFacultyName ?? null,
      input.newSubjectId ?? null,
      input.newSubjectCode ?? null,
      input.newSubjectName ?? null,
      input.newFacultyHrmsId ?? null,
      input.newFacultyName ?? null,
      changeType,
      isSplit,
      batchLabel,
      splitDetailsJson,
      input.remarks ?? null,
      input.actorUserId ?? null,
      input.actorName ?? null,
    ],
  );

  // Synchronize the override directly with ap_class_sessions so the assigned staff sees the class immediately
  try {
    // Ensure sessions exist for this date before attempting update
    try {
      await ensureSessionsForDate(input.timetableDate, {
        collegeId: input.collegeId,
        courseId: input.courseId,
        branchId: input.branchId,
        batch: input.batch ?? undefined,
        semester: input.semester,
        section: input.sectionName && input.sectionName !== "all" ? input.sectionName : undefined,
        academicYear: input.academicYear,
      });
    } catch (ensureErr) {
      console.warn("Could not ensure sessions before applying daily override:", ensureErr);
    }

    await applyDailyTimetableOverridesForDate(input.timetableDate);
  } catch (syncErr) {
    console.warn("Could not synchronize daily timetable override to ap_class_sessions:", syncErr);
  }

  return {
    activityId: result.insertId,
    success: true,
  };
}

/**
 * List activity details for observing previous changes.
 * Allows filtering by specific date or viewing all past changes for this class scope.
 */
export async function listDailyTimetableActivities(filters: {
  collegeId?: number;
  courseId?: number;
  branchId?: number;
  batch?: string;
  semester?: number;
  sectionName?: string | null;
  academicYear?: string;
  timetableDate?: string;
  limit?: number;
}) {
  await ensureDailyTimetableTable();

  const conds: string[] = [];
  const params: unknown[] = [];

  if (filters.collegeId) {
    conds.push("college_id = ?");
    params.push(filters.collegeId);
  }
  if (filters.courseId) {
    conds.push("course_id = ?");
    params.push(filters.courseId);
  }
  if (filters.branchId) {
    conds.push("branch_id = ?");
    params.push(filters.branchId);
  }
  if (filters.batch && filters.batch !== "all") {
    conds.push("batch = ?");
    params.push(filters.batch);
  }
  if (filters.semester) {
    conds.push("semester = ?");
    params.push(filters.semester);
  }
  if (filters.academicYear && filters.academicYear !== "all") {
    conds.push("academic_year = ?");
    params.push(filters.academicYear);
  }
  if (filters.sectionName && filters.sectionName !== "all") {
    conds.push("(section_name = ? OR section_name IS NULL)");
    params.push(filters.sectionName);
  }
  if (filters.timetableDate) {
    conds.push("timetable_date = ?");
    params.push(filters.timetableDate);
  }

  const whereClause = conds.length > 0 ? `WHERE ${conds.join(" AND ")}` : "";
  const limit = Math.min(Math.max(Number(filters.limit) || 50, 1), 200);

  const rows = await queryAcademic<ActivityDbRow[]>(
    `
    SELECT *
    FROM ap_daily_timetable_activities
    ${whereClause}
    ORDER BY timetable_date DESC, id DESC
    LIMIT ${limit}
    `,
    params,
  );

  return rows.map(mapActivityRow);
}

export type AllBatchesCohortResult = {
  collegeId: number;
  branchId: number;
  courseId?: number;
  batch: string;
  year: number;
  semester: number;
  section: string | null;
  yearSemLabel: string;
  batchLabel: string;
  planner: Awaited<ReturnType<typeof getTimetablePlanner>>;
  overrides: Record<number, DailyPeriodOverride>;
  datesWithActivity: string[];
  postedAttendanceSlotIds: number[];
};

export async function getAllBatchesDailyTimetableData(filters: {
  collegeId?: number;
  collegeIds?: number[];
  courseId?: number;
  branchId?: number;
  branchIds?: number[];
  academicYear: string;
  timetableDate?: string;
  semester?: number;
}) {
  await ensureDailyTimetableTable();

  let resolvedCourseId = filters.courseId;
  if (!resolvedCourseId && filters.branchId) {
    try {
      const bRows = await queryStudent<(RowDataPacket & { course_id: number })[]>(
        `SELECT course_id FROM course_branches WHERE id = ? LIMIT 1`,
        [filters.branchId],
      );
      if (bRows[0]?.course_id) {
        resolvedCourseId = bRows[0].course_id;
      }
    } catch (err) {
      console.warn("Could not query course_branches for courseId:", err);
    }
  }

  // 1. Fetch valid sections from student database to exclude phantom cohorts and discover active sections
  const branchValidSecs = new Map<string, Set<string>>();
  try {
    const secWhere: string[] = [
      "TRIM(COALESCE(s.student_status, '')) COLLATE utf8mb4_unicode_ci = 'Regular' COLLATE utf8mb4_unicode_ci",
    ];
    const secParams: unknown[] = [];
    if (filters.collegeId) {
      secWhere.push("s.college_id = ?");
      secParams.push(filters.collegeId);
    }
    if (filters.branchId) {
      secWhere.push("s.branch_id = ?");
      secParams.push(filters.branchId);
    } else if (filters.branchIds?.length) {
      secWhere.push(`s.branch_id IN (${filters.branchIds.map(() => "?").join(",")})`);
      secParams.push(...filters.branchIds);
    }

    const studentSecRows = await queryStudent<
      Array<RowDataPacket & { branch_id: number; batch: string; section_name: string }>
    >(
      `
      SELECT s.branch_id, TRIM(s.batch) as batch, COALESCE(NULLIF(TRIM(ss.section_name COLLATE utf8mb4_unicode_ci), ''), NULLIF(TRIM(s.section COLLATE utf8mb4_unicode_ci), '')) as section_name
      FROM students s
      LEFT JOIN student_sections ss ON ss.student_id = s.id
      WHERE ${secWhere.join(" AND ")}
      GROUP BY s.branch_id, TRIM(s.batch), section_name
      HAVING section_name IS NOT NULL AND section_name <> ''
      `,
      secParams,
    );
    for (const sr of studentSecRows) {
      const bKey = (sr.batch || "").trim().replace(/^batch\s*/i, "");
      const sKey = (sr.section_name || "").trim().toUpperCase().replace(/^(?:(?:SECTION|SEC)[\s.:_-]*)+/i, "");
      if (sr.branch_id && bKey && sKey) {
        const mapKey = `${sr.branch_id}|${bKey}`;
        if (!branchValidSecs.has(mapKey)) branchValidSecs.set(mapKey, new Set());
        branchValidSecs.get(mapKey)!.add(sKey);
      }
    }
  } catch (err) {
    console.warn("Could not query branch student sections:", err);
  }

  // 1b. Fetch active plans from ap_timetable_plans (strictly exclude superseded / archived)
  // 1. Fetch plans from ap_timetable_plans (prefer published, then any)
  const conds: string[] = ["academic_year_label = ?", "COALESCE(is_sandbox, 0) = 0"];
  const params: unknown[] = [filters.academicYear];

  if (filters.collegeId) {
    conds.push("college_id = ?");
    params.push(filters.collegeId);
  } else if (filters.collegeIds?.length) {
    conds.push(`college_id IN (${filters.collegeIds.map(() => "?").join(",")})`);
    params.push(...filters.collegeIds);
  }

  if (filters.courseId) {
    conds.push("course_id = ?");
    params.push(filters.courseId);
  }

  if (filters.branchId) {
    conds.push("branch_id = ?");
    params.push(filters.branchId);
  } else if (filters.branchIds?.length) {
    conds.push(`branch_id IN (${filters.branchIds.map(() => "?").join(",")})`);
    params.push(...filters.branchIds);
  }

  if (filters.semester) {
    conds.push("semester_number = ?");
    params.push(filters.semester);
  }

  conds.push("status = 'published'");

  const planRows = await queryAcademic<
    (RowDataPacket & {
      id: number;
      college_id: number;
      course_id: number;
      branch_id: number;
      batch: string;
      year_of_study: number | null;
      semester_number: number | null;
      section_name: string | null;
      status: string;
    })[]
  >(
    `
    SELECT id, college_id, course_id, branch_id, batch, year_of_study, semester_number, section_name, status
    FROM ap_timetable_plans
    WHERE ${conds.join(" AND ")}
    ORDER BY CASE WHEN status = 'published' THEN 0 ELSE 1 END, year_of_study DESC, batch DESC, section_name ASC
    `,
    params,
  );

  type CohortKey = {
    collegeId: number;
    courseId?: number;
    branchId: number;
    batch: string;
    year: number;
    semester: number;
    section: string | null;
  };

  const cohortsMap = new Map<string, CohortKey>();

  for (const p of planRows) {
    const b = String(p.batch || "").trim();
    if (!b) continue;
    const rawB = b.replace(/^batch\s*/i, "");
    const y = p.year_of_study != null ? Number(p.year_of_study) : 1;
    const s = p.semester_number != null ? Number(p.semester_number) : 1;
    const sec = p.section_name ? String(p.section_name).trim() : null;
    const cleanSec = sec ? sec.toUpperCase().replace(/^(?:(?:SECTION|SEC)[\s.:_-]*)+/i, "").trim() : null;

    const validSecsForBatch = branchValidSecs.get(`${p.branch_id}|${rawB}`);
    if (cleanSec && validSecsForBatch && !validSecsForBatch.has(cleanSec)) {
      continue; // Skip phantom cohort that has 0 students in the database!
    }

    const key = `${p.college_id}_${p.branch_id}_${b}_${y}_${s}_${sec || ""}`;
    if (!cohortsMap.has(key)) {
      cohortsMap.set(key, {
        collegeId: p.college_id,
        courseId: p.course_id,
        branchId: p.branch_id,
        batch: b,
        year: y,
        semester: s,
        section: sec,
      });
    }
  }

  // 2. Also check live students table to identify any active batches running in this academic year
  if (filters.collegeId && filters.branchId && resolvedCourseId) {
    try {
      const studentCohorts = await queryStudent<
        (RowDataPacket & {
          batch: string;
          current_year: number;
          current_semester: number;
        })[]
      >(
        `
        SELECT DISTINCT s.batch, s.current_year, s.current_semester
        FROM students s
        WHERE s.college_id = ?
          AND s.course_id = ?
          AND s.branch_id = ?
          AND s.batch IS NOT NULL AND s.batch != ''
          AND s.current_year IS NOT NULL
          AND s.current_semester IS NOT NULL
          AND TRIM(COALESCE(s.student_status, '')) COLLATE utf8mb4_unicode_ci = 'Regular' COLLATE utf8mb4_unicode_ci
        ORDER BY s.current_year DESC, s.batch DESC
        `,
        [filters.collegeId, resolvedCourseId, filters.branchId],
      );

      for (const sc of studentCohorts) {
        const b = String(sc.batch || "").trim();
        if (!b) continue;
        const rawB = b.replace(/^batch\s*/i, "");
        const y = Number(sc.current_year) || 1;
        const s = Number(sc.current_semester) || 1;
        const validSecsForBatch = branchValidSecs.get(`${filters.branchId}|${rawB}`);
        const targetSections: (string | null)[] =
          validSecsForBatch && validSecsForBatch.size > 0
            ? Array.from(validSecsForBatch).sort()
            : [null];

        for (const sec of targetSections) {
          const key = `${filters.collegeId}_${filters.branchId}_${b}_${y}_${s}_${sec || ""}`;
          if (!cohortsMap.has(key)) {
            cohortsMap.set(key, {
              collegeId: filters.collegeId,
              courseId: resolvedCourseId,
              branchId: filters.branchId,
              batch: b,
              year: y,
              semester: s,
              section: sec,
            });
          }
        }
      }
    } catch (err) {
      console.warn("Could not query students table for cohort fallback:", err);
    }
  }

  // 2b. Ensure every valid student section for an already-discovered (college, branch, batch, year, semester)
  // is also included even if that section has no published master timetable yet (shows empty slots).
  for (const existing of Array.from(cohortsMap.values())) {
    const rawB = existing.batch.replace(/^batch\s*/i, "");
    const validSecsForBatch = branchValidSecs.get(`${existing.branchId}|${rawB}`);
    if (!validSecsForBatch || validSecsForBatch.size === 0) continue;
    for (const sec of validSecsForBatch) {
      const key = `${existing.collegeId}_${existing.branchId}_${existing.batch}_${existing.year}_${existing.semester}_${sec}`;
      if (!cohortsMap.has(key)) {
        cohortsMap.set(key, {
          collegeId: existing.collegeId,
          courseId: existing.courseId,
          branchId: existing.branchId,
          batch: existing.batch,
          year: existing.year,
          semester: existing.semester,
          section: sec,
        });
      }
    }
  }

  // Filter cohorts by configured semester date windows for the target date
  const now = new Date();
  const todayLocal = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  const targetDate = (filters.timetableDate || "").slice(0, 10) || todayLocal;
  const semWindowCache = new Map<string, Awaited<ReturnType<typeof resolveSemesterWindow>>>();

  const activeCohorts: CohortKey[] = [];
  for (const cohort of cohortsMap.values()) {
    const cohortCourseId = cohort.courseId || resolvedCourseId;
    if (cohortCourseId && cohort.year && cohort.semester) {
      const winKey = `${cohort.collegeId}|${cohortCourseId}|${cohort.batch}|${cohort.year}|${cohort.semester}`;
      let win = semWindowCache.get(winKey);
      if (win === undefined) {
        win = await resolveSemesterWindow({
          collegeId: cohort.collegeId,
          courseId: cohortCourseId,
          batch: cohort.batch,
          yearOfStudy: cohort.year,
          semesterNumber: cohort.semester,
        }).catch(() => null);
        semWindowCache.set(winKey, win);
      }
      if (win && (targetDate < win.startDate || targetDate > win.endDate)) {
        continue;
      }
    }
    activeCohorts.push(cohort);
  }

  // Convert to array and sort: college first, then branch, then 4th year, 3rd, 2nd, 1st
  const sortedCohorts = activeCohorts.sort((a, b) => {
    if (a.collegeId !== b.collegeId) return a.collegeId - b.collegeId;
    if (a.branchId !== b.branchId) return a.branchId - b.branchId;
    if (b.year !== a.year) return b.year - a.year;
    if (b.batch !== a.batch) return b.batch.localeCompare(a.batch);
    return (a.section || "").localeCompare(b.section || "");
  });

  // Load planner and daily data for each cohort in parallel
  const batches: AllBatchesCohortResult[] = await Promise.all(
    sortedCohorts.map(async (cohort) => {
      const cohortCourseId = cohort.courseId || resolvedCourseId;
      const [planner, dailyData] = await Promise.all([
        getTimetablePlanner({
          collegeId: cohort.collegeId,
          courseId: cohortCourseId,
          branchId: cohort.branchId,
          batch: cohort.batch,
          year: cohort.year,
          semester: cohort.semester,
          section: cohort.section || undefined,
          statuses: ["published"],
          preferPublished: true,
          academicYear: filters.academicYear,
          effectiveDate: filters.timetableDate,
        }),
        getDailyTimetableData({
          collegeId: cohort.collegeId,
          courseId: cohortCourseId,
          branchId: cohort.branchId,
          batch: cohort.batch,
          semester: cohort.semester,
          sectionName: cohort.section,
          academicYear: filters.academicYear,
          timetableDate: filters.timetableDate,
        }),
      ]);

      const yearSemLabel = `${cohort.year}-${cohort.semester}`;
      const batchLabel = `Batch ${cohort.batch} · ${yearSemLabel}${cohort.section ? ` (Sec ${cohort.section})` : ""}`;

      return {
        collegeId: cohort.collegeId,
        branchId: cohort.branchId,
        courseId: cohortCourseId,
        batch: cohort.batch,
        year: cohort.year,
        semester: cohort.semester,
        section: cohort.section,
        yearSemLabel,
        batchLabel,
        planner,
        overrides: dailyData.overrides,
        datesWithActivity: dailyData.datesWithActivity,
        postedAttendanceSlotIds: dailyData.postedAttendanceSlotIds,
      };
    }),
  );

  return {
    date: filters.timetableDate ?? null,
    academicYear: filters.academicYear,
    batches: batches.filter((b) => b.planner.ready),
  };
}

export type MasterVsChangedReportFilter = {
  academicYear?: string;
  collegeId?: number;
  courseId?: number;
  branchId?: number;
  batch?: string;
  year?: number;
  semester?: number;
  sectionName?: string | null;
  startDate?: string;
  endDate?: string;
  staffHrmsId?: string;
  facultyName?: string;
  subjectCode?: string;
  limit?: number;
  includeStudents?: boolean;
};

export async function getMasterVsChangedTimetableReport(filters: MasterVsChangedReportFilter) {
  await ensureDailyTimetableTable();

  // 0. Build branch lookup map for displaying branch codes (CSE, ECE, MEC...)
  const branchMap = new Map<number, { id: number; name: string; code: string }>();
  try {
    const branchRows = await queryStudent<Array<RowDataPacket & { id: number; name: string; code: string | null }>>(
      "SELECT id, name, code FROM course_branches",
    );
    for (const b of branchRows) {
      branchMap.set(b.id, {
        id: b.id,
        name: b.name,
        code: b.code || b.name,
      });
    }
  } catch (err) {
    console.warn("Could not load course_branches:", err);
  }

  // 0b. Build official section enrolled student strength map dynamically from student database
  const sectionStrengthMap = new Map<string, number>();
  const validBatchSectionsMap = new Map<string, Set<string>>();

  try {
    const studentStrengthRows = await queryStudent<
      Array<RowDataPacket & {
        branch_id: number | null;
        branch_code: string | null;
        batch: string | null;
        current_year: number | null;
        section_name: string | null;
        student_count: number;
      }>
    >(
      `
      SELECT 
        s.branch_id,
        b.code as branch_code,
        TRIM(s.batch) as batch,
        s.current_year,
        TRIM(s.section) as section_name,
        COUNT(DISTINCT s.id) as student_count
      FROM students s
      LEFT JOIN course_branches b ON b.id = s.branch_id
      WHERE TRIM(COALESCE(s.student_status, '')) COLLATE utf8mb4_unicode_ci = 'Regular'
        AND s.section IS NOT NULL AND TRIM(s.section) <> ''
      GROUP BY s.branch_id, b.code, TRIM(s.batch), s.current_year, TRIM(s.section)
      HAVING section_name IS NOT NULL AND section_name <> ''
      `
    );

    for (const r of studentStrengthRows) {
      const count = Number(r.student_count) || 0;
      if (count <= 0) continue;

      const bInfo = r.branch_id ? branchMap.get(r.branch_id) : undefined;
      const bCode = (r.branch_code || bInfo?.code || "").trim().toUpperCase();
      const bName = (bInfo?.name || "").trim().toUpperCase();
      const bId = r.branch_id ? String(r.branch_id) : "";
      const rawBatch = (r.batch || "").trim().replace(/^batch\s*/i, "");
      const yr = Number(r.current_year) || 0;
      const rawSec = (r.section_name || "").trim().toUpperCase().replace(/^(?:(?:SECTION|SEC)[\s.:_-]*)+/i, "");
      const secLetter = rawSec || "UNASSIGNED";

      if (secLetter !== "UNASSIGNED") {
        const branchKeys = Array.from(new Set([bCode, bName, bId].filter(Boolean)));
        for (const bk of branchKeys) {
          if (rawBatch) {
            const key = `${bk}__${rawBatch}__${secLetter}`;
            sectionStrengthMap.set(key, (sectionStrengthMap.get(key) || 0) + count);
            const bbKey = `${bk}__${rawBatch}`;
            sectionStrengthMap.set(bbKey, (sectionStrengthMap.get(bbKey) || 0) + count);

            if (!validBatchSectionsMap.has(bbKey)) validBatchSectionsMap.set(bbKey, new Set());
            validBatchSectionsMap.get(bbKey)!.add(secLetter);
          }
          if (yr) {
            const bySecKey = `${bk}__YEAR${yr}__${secLetter}`;
            sectionStrengthMap.set(bySecKey, (sectionStrengthMap.get(bySecKey) || 0) + count);
            const byKey = `${bk}__YEAR${yr}`;
            sectionStrengthMap.set(byKey, (sectionStrengthMap.get(byKey) || 0) + count);

            if (!validBatchSectionsMap.has(byKey)) validBatchSectionsMap.set(byKey, new Set());
            validBatchSectionsMap.get(byKey)!.add(secLetter);
          }
        }
      }
    }
  } catch (err) {
    console.warn("Could not load student strengths:", err);
  }

  function resolveEnrolledStrength(
    branchId?: number | null,
    branchCode?: string | null,
    batch?: string | null,
    sectionName?: string | null,
    yearOfStudy?: number | null,
  ): number {
    const bInfo = branchId ? branchMap.get(branchId) : undefined;
    const bCode = (branchCode || bInfo?.code || "").trim().toUpperCase();
    const bName = (bInfo?.name || "").trim().toUpperCase();
    const bId = branchId ? String(branchId) : "";
    const b = (batch || "").trim().replace(/^batch\s*/i, "");
    const sec = (sectionName || "").trim().toUpperCase().replace(/^(?:(?:SECTION|SEC)[\s.:_-]*)+/i, "") || "UNASSIGNED";
    const yr = yearOfStudy ? Number(yearOfStudy) : 0;

    const branchKeys = Array.from(new Set([bCode, bName, bId].filter(Boolean)));
    // 1. Batch + section
    for (const bk of branchKeys) {
      if (b && sec && sec !== "UNASSIGNED") {
        const val = sectionStrengthMap.get(`${bk}__${b}__${sec}`) || 0;
        if (val) return val;
      }
    }
    // 2. Year of study + section
    for (const bk of branchKeys) {
      if (yr && sec && sec !== "UNASSIGNED") {
        const val = sectionStrengthMap.get(`${bk}__YEAR${yr}__${sec}`) || 0;
        if (val) return val;
      }
    }
    return 0;
  }

  // 1. Build where conditions for activities
  const actConds: string[] = [];
  const actParams: unknown[] = [];

  if (filters.academicYear && filters.academicYear !== "all") {
    actConds.push("academic_year = ?");
    actParams.push(filters.academicYear);
  }
  if (filters.collegeId) {
    actConds.push("college_id = ?");
    actParams.push(filters.collegeId);
  }
  if (filters.courseId) {
    actConds.push("course_id = ?");
    actParams.push(filters.courseId);
  }
  if (filters.branchId) {
    actConds.push("branch_id = ?");
    actParams.push(filters.branchId);
  }
  if (filters.batch && filters.batch !== "all") {
    actConds.push("batch = ?");
    actParams.push(filters.batch);
  }
  if (filters.semester) {
    actConds.push("semester = ?");
    actParams.push(filters.semester);
  }
  if (filters.sectionName && filters.sectionName !== "all") {
    const sec = filters.sectionName.trim();
    actConds.push("(section_name = ? OR section_name = CONCAT('Section ', ?))");
    actParams.push(sec, sec);
  }
  if (filters.startDate) {
    actConds.push("timetable_date >= ?");
    actParams.push(filters.startDate);
  }
  if (filters.endDate) {
    actConds.push("timetable_date <= ?");
    actParams.push(filters.endDate);
  }
  if ((filters.staffHrmsId && filters.staffHrmsId !== "all") || filters.facultyName) {
    const staffClauses: string[] = [];
    if (filters.staffHrmsId && filters.staffHrmsId !== "all") {
      staffClauses.push("master_faculty_hrms_id = ? OR new_faculty_hrms_id = ?");
      actParams.push(filters.staffHrmsId, filters.staffHrmsId);
    }
    if (filters.facultyName) {
      staffClauses.push("LOWER(master_faculty_name) = LOWER(?) OR LOWER(new_faculty_name) = LOWER(?)");
      actParams.push(filters.facultyName.trim(), filters.facultyName.trim());
    }
    actConds.push(`(${staffClauses.join(" OR ")})`);
  }
  if (filters.subjectCode && filters.subjectCode !== "all") {
    actConds.push("(master_subject_code = ? OR new_subject_code = ?)");
    actParams.push(filters.subjectCode, filters.subjectCode);
  }

  const actWhere = actConds.length > 0 ? `WHERE ${actConds.join(" AND ")}` : "";

  // 2. Query all matching activities
  const limit = Math.min(Math.max(Number(filters.limit) || 300, 1), 10000);
  const activityRows = await queryAcademic<ActivityDbRow[]>(
    `
    SELECT *
    FROM ap_daily_timetable_activities
    ${actWhere}
    ORDER BY timetable_date DESC, id DESC
    LIMIT ${limit}
    `,
    actParams,
  );

  // 3. Query Master timetable entries matching scope
  const masterConds: string[] = ["p.status NOT IN ('superseded', 'archived')"];
  const masterParams: unknown[] = [];

  if (filters.academicYear && filters.academicYear !== "all") {
    masterConds.push("p.academic_year_label = ?");
    masterParams.push(filters.academicYear);
  }
  if (filters.collegeId) {
    masterConds.push("p.college_id = ?");
    masterParams.push(filters.collegeId);
  }
  if (filters.courseId) {
    masterConds.push("p.course_id = ?");
    masterParams.push(filters.courseId);
  }
  if (filters.branchId) {
    masterConds.push("p.branch_id = ?");
    masterParams.push(filters.branchId);
  }
  if (filters.batch && filters.batch !== "all") {
    masterConds.push("p.batch = ?");
    masterParams.push(filters.batch);
  }
  if (filters.year) {
    masterConds.push("p.year_of_study = ?");
    masterParams.push(filters.year);
  }
  if (filters.semester) {
    masterConds.push("p.semester_number = ?");
    masterParams.push(filters.semester);
  }
  if (filters.sectionName && filters.sectionName !== "all") {
    const sec = filters.sectionName.trim();
    masterConds.push("(p.section_name = ? OR p.section_name = CONCAT('Section ', ?))");
    masterParams.push(sec, sec);
  }
  if ((filters.staffHrmsId && filters.staffHrmsId !== "all") || filters.facultyName) {
    const staffClauses: string[] = [];
    if (filters.staffHrmsId && filters.staffHrmsId !== "all") {
      staffClauses.push("sl.hrms_employee_id = ?");
      masterParams.push(filters.staffHrmsId);
    }
    if (filters.facultyName) {
      staffClauses.push("LOWER(sl.display_name) = LOWER(?)");
      masterParams.push(filters.facultyName.trim());
    }
    masterConds.push(`(${staffClauses.join(" OR ")})`);
  }
  if (filters.subjectCode && filters.subjectCode !== "all") {
    masterConds.push("(e.subject_code = ? OR e.custom_label = ?)");
    masterParams.push(filters.subjectCode, filters.subjectCode);
  }

  const masterRows = await queryAcademic<
    (RowDataPacket & {
      college_id: number;
      course_id: number;
      branch_id: number;
      batch: string;
      semester_number: number;
      section_name: string | null;
      subject_code: string | null;
      subject_name: string | null;
      custom_label: string | null;
      entry_type: string | null;
      faculty_hrms_id: string | null;
      faculty_name: string | null;
      master_periods: number;
    })[]
  >(
    `
    SELECT 
      p.college_id, p.course_id, p.branch_id, p.batch, p.semester_number, p.section_name,
      COALESCE(e.subject_code, e.custom_label, 'SPECIAL') as subject_code,
      COALESCE(e.subject_name, e.custom_label, 'Special Period') as subject_name,
      e.custom_label,
      e.entry_type,
      sl.hrms_employee_id as faculty_hrms_id, sl.display_name as faculty_name,
      COUNT(*) as master_periods
    FROM ap_timetable_plans p
    INNER JOIN ap_timetable_entries e ON e.plan_id = p.id
    LEFT JOIN ap_timing_template_slots ts ON ts.id = COALESCE(e.timing_slot_id, e.period_slot_id)
    LEFT JOIN ap_staff_link sl ON sl.id = e.faculty_staff_link_id
    WHERE ${masterConds.join(" AND ")}
      AND (ts.slot_type IS NULL OR UPPER(ts.slot_type) NOT IN ('BREAK', 'LUNCH', 'RECESS', 'INTERVAL', 'TEA BREAK', 'LUNCH BREAK'))
      AND (e.entry_type IS NULL OR UPPER(e.entry_type) NOT IN ('BREAK', 'LUNCH', 'RECESS', 'INTERVAL'))
      AND (e.subject_name IS NULL OR (UPPER(e.subject_name) NOT LIKE '%BREAK%' AND UPPER(e.subject_name) NOT LIKE '%LUNCH%'))
      AND (e.subject_code IS NULL OR (UPPER(e.subject_code) NOT LIKE '%BREAK%' AND UPPER(e.subject_code) NOT LIKE '%LUNCH%'))
      AND (e.custom_label IS NULL OR (UPPER(e.custom_label) NOT LIKE '%BREAK%' AND UPPER(e.custom_label) NOT LIKE '%LUNCH%'))
      AND (ts.label IS NULL OR (UPPER(ts.label) NOT LIKE '%BREAK%' AND UPPER(ts.label) NOT LIKE '%LUNCH%'))
    GROUP BY p.college_id, p.course_id, p.branch_id, p.batch, p.semester_number, p.section_name,
             COALESCE(e.subject_code, e.custom_label, 'SPECIAL'),
             COALESCE(e.subject_name, e.custom_label, 'Special Period'),
             e.custom_label, e.entry_type,
             sl.hrms_employee_id, sl.display_name
    `,
    masterParams,
  );

  // 3b. Query day-specific master timetable schedule (strictly excluding lunch and normal breaks)
  const targetDayCodes = new Set<string>();
  const targetDateEntries: { dateStr: string; dayCode: string }[] = [];
  if (filters.startDate) {
    const start = new Date(filters.startDate + "T00:00:00");
    const end = filters.endDate ? new Date(filters.endDate + "T00:00:00") : start;
    const curr = new Date(start);
    const dayCodeMap = ["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"];
    let daysScanned = 0;
    while (curr <= end && daysScanned < 120) {
      const code = dayCodeMap[curr.getDay()];
      targetDayCodes.add(code);
      if (code === "THU") targetDayCodes.add("THUR");
      const yyyy = curr.getFullYear();
      const mm = String(curr.getMonth() + 1).padStart(2, "0");
      const dd = String(curr.getDate()).padStart(2, "0");
      targetDateEntries.push({ dateStr: `${yyyy}-${mm}-${dd}`, dayCode: code });
      curr.setDate(curr.getDate() + 1);
      daysScanned++;
    }
  }

  // Default to today's day of week if no date filter was provided
  if (targetDayCodes.size === 0) {
    const today = new Date();
    const dayCodeMap = ["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"];
    const todayCode = dayCodeMap[today.getDay()];
    targetDayCodes.add(todayCode);
    if (todayCode === "THU") targetDayCodes.add("THUR");
    const yyyy = today.getFullYear();
    const mm = String(today.getMonth() + 1).padStart(2, "0");
    const dd = String(today.getDate()).padStart(2, "0");
    targetDateEntries.push({ dateStr: `${yyyy}-${mm}-${dd}`, dayCode: todayCode });
  }

  const masterScheduleConds = [...masterConds];
  const masterScheduleParams = [...masterParams];

  const targetDayList = Array.from(targetDayCodes);
  masterScheduleConds.push(`e.day_of_week IN (${targetDayList.map(() => "?").join(", ")})`);
  masterScheduleParams.push(...targetDayList);

  const masterScheduleRows = await queryAcademic<
    (RowDataPacket & {
      id: number;
      college_id: number;
      course_id: number;
      branch_id: number;
      batch: string;
      year_of_study: number | null;
      semester_number: number;
      section_name: string | null;
      day_of_week: string;
      timing_slot_id: number | null;
      period_slot_id: number;
      subject_code: string | null;
      subject_name: string | null;
      custom_label: string | null;
      entry_type: string | null;
      slot_label: string | null;
      start_time: string | null;
      end_time: string | null;
      slot_type: string | null;
      faculty_name: string | null;
      faculty_hrms_id: string | null;
    })[]
  >(
    `
    SELECT
      e.id,
      p.college_id,
      p.course_id,
      p.branch_id,
      p.batch,
      p.year_of_study,
      p.semester_number,
      p.section_name,
      e.day_of_week,
      e.timing_slot_id,
      e.period_slot_id,
      COALESCE(e.subject_code, e.custom_label, 'SPECIAL') as subject_code,
      COALESCE(e.subject_name, e.custom_label, 'Special Period') as subject_name,
      e.custom_label,
      e.entry_type,
      COALESCE(ts.label, CONCAT('P', ts.slot_order)) as slot_label,
      ts.start_time,
      ts.end_time,
      ts.slot_type,
      sl.display_name as faculty_name,
      sl.hrms_employee_id as faculty_hrms_id
    FROM ap_timetable_plans p
    INNER JOIN ap_timetable_entries e ON e.plan_id = p.id
    LEFT JOIN ap_timing_template_slots ts ON ts.id = COALESCE(e.timing_slot_id, e.period_slot_id)
    LEFT JOIN ap_staff_link sl ON sl.id = e.faculty_staff_link_id
    WHERE ${masterScheduleConds.join(" AND ")}
      AND (ts.slot_type IS NULL OR UPPER(ts.slot_type) NOT IN ('BREAK', 'LUNCH', 'RECESS', 'INTERVAL', 'TEA BREAK', 'LUNCH BREAK'))
      AND (e.entry_type IS NULL OR UPPER(e.entry_type) NOT IN ('BREAK', 'LUNCH', 'RECESS', 'INTERVAL'))
      AND (e.subject_name IS NULL OR (UPPER(e.subject_name) NOT LIKE '%BREAK%' AND UPPER(e.subject_name) NOT LIKE '%LUNCH%'))
      AND (e.subject_code IS NULL OR (UPPER(e.subject_code) NOT LIKE '%BREAK%' AND UPPER(e.subject_code) NOT LIKE '%LUNCH%'))
      AND (e.custom_label IS NULL OR (UPPER(e.custom_label) NOT LIKE '%BREAK%' AND UPPER(e.custom_label) NOT LIKE '%LUNCH%'))
      AND (ts.label IS NULL OR (UPPER(ts.label) NOT LIKE '%BREAK%' AND UPPER(ts.label) NOT LIKE '%LUNCH%'))
    ORDER BY p.section_name ASC, ts.start_time ASC, ts.slot_order ASC, e.id ASC
    `,
    masterScheduleParams,
  );

  // 4. Query Class sessions & attendance posts
  const sessConds: string[] = [
    "(cs.status IS NULL OR cs.status NOT IN ('cancelled', 'archived'))",
    "(p.status IS NULL OR p.status NOT IN ('superseded', 'archived'))",
  ];
  const sessParams: unknown[] = [];

  if (filters.academicYear && filters.academicYear !== "all") {
    sessConds.push("cs.academic_year_label = ?");
    sessParams.push(filters.academicYear);
  }
  if (filters.collegeId) {
    sessConds.push("cs.college_id = ?");
    sessParams.push(filters.collegeId);
  }
  if (filters.branchId) {
    sessConds.push("cs.branch_id = ?");
    sessParams.push(filters.branchId);
  } else if (filters.courseId) {
    const branchRows = await queryStudent<Array<RowDataPacket & { id: number }>>(
      "SELECT id FROM course_branches WHERE course_id = ?",
      [filters.courseId],
    );
    const branchIds = branchRows.map((r) => r.id);
    if (branchIds.length > 0) {
      sessConds.push(`cs.branch_id IN (${branchIds.map(() => "?").join(", ")})`);
      sessParams.push(...branchIds);
    }
  }
  if (filters.batch && filters.batch !== "all") {
    sessConds.push("(cs.batch_label = ? OR p.batch = ?)");
    sessParams.push(filters.batch, filters.batch);
  }
  if (filters.year) {
    sessConds.push("p.year_of_study = ?");
    sessParams.push(filters.year);
  }
  if (filters.semester) {
    sessConds.push("(cs.semester_number = ? OR p.semester_number = ?)");
    sessParams.push(filters.semester, filters.semester);
  }
  if (filters.sectionName && filters.sectionName !== "all") {
    const sec = filters.sectionName.trim();
    sessConds.push("(cs.section_name = ? OR p.section_name = ? OR cs.section_name = CONCAT('Section ', ?) OR p.section_name = CONCAT('Section ', ?))");
    sessParams.push(sec, sec, sec, sec);
  }
  if (filters.startDate) {
    sessConds.push("cs.session_date >= ?");
    sessParams.push(filters.startDate);
  }
  if (filters.endDate) {
    sessConds.push("cs.session_date <= ?");
    sessParams.push(filters.endDate);
  }
  if ((filters.staffHrmsId && filters.staffHrmsId !== "all") || filters.facultyName) {
    const staffClauses: string[] = [];
    if (filters.staffHrmsId && filters.staffHrmsId !== "all") {
      staffClauses.push("sl.hrms_employee_id = ?");
      sessParams.push(filters.staffHrmsId);
    }
    if (filters.facultyName) {
      staffClauses.push("LOWER(sl.display_name) = LOWER(?)");
      sessParams.push(filters.facultyName.trim());
    }
    sessConds.push(`(${staffClauses.join(" OR ")})`);
  }
  if (filters.subjectCode && filters.subjectCode !== "all") {
    sessConds.push("(cs.subject_code = ? OR cs.subject_name = ?)");
    sessParams.push(filters.subjectCode, filters.subjectCode);
  }

  sessConds.push("(ts.slot_type IS NULL OR UPPER(ts.slot_type) NOT IN ('BREAK', 'LUNCH', 'RECESS', 'INTERVAL', 'TEA BREAK', 'LUNCH BREAK'))");
  sessConds.push("(ts.label IS NULL OR (UPPER(ts.label) NOT LIKE '%BREAK%' AND UPPER(ts.label) NOT LIKE '%LUNCH%'))");

  const sessWhere = sessConds.length > 0 ? `WHERE ${sessConds.join(" AND ")}` : "";

  const sessionRows = await queryAcademic<
    (RowDataPacket & {
      subject_code: string | null;
      subject_name: string | null;
      faculty_hrms_id: string | null;
      faculty_name: string | null;
      total_sessions: number;
      conducted_sessions: number;
      total_present: number;
      total_marked: number;
    })[]
  >(
    `
    SELECT 
      cs.subject_code, cs.subject_name,
      sl.hrms_employee_id as faculty_hrms_id, sl.display_name as faculty_name,
      COUNT(DISTINCT cs.id) as total_sessions,
      COUNT(DISTINCT ap.id) as conducted_sessions,
      SUM(COALESCE(ap.present_count, 0)) as total_present,
      SUM(COALESCE(ap.present_count, 0) + COALESCE(ap.absent_count, 0)) as total_marked
    FROM ap_class_sessions cs
    LEFT JOIN ap_timetable_plans p ON p.id = cs.plan_id
    LEFT JOIN ap_timing_template_slots ts ON ts.id = COALESCE(cs.timing_slot_id, cs.period_slot_id)
    LEFT JOIN ap_attendance_posts ap ON ap.class_session_id = cs.id
    LEFT JOIN ap_staff_link sl ON sl.id = cs.faculty_staff_link_id
    ${sessWhere}
    GROUP BY cs.subject_code, cs.subject_name, sl.hrms_employee_id, sl.display_name
    `,
    sessParams,
  );

  // 4b. Query period-by-period comparisons (Master vs Today)
  const compConds: string[] = [
    "(cs.status IS NULL OR cs.status NOT IN ('cancelled', 'archived'))",
    "(p.status IS NULL OR p.status NOT IN ('superseded', 'archived'))",
  ];
  const compParams: unknown[] = [];

  if (filters.academicYear && filters.academicYear !== "all") {
    compConds.push("cs.academic_year_label = ?");
    compParams.push(filters.academicYear);
  }
  if (filters.collegeId) {
    compConds.push("cs.college_id = ?");
    compParams.push(filters.collegeId);
  }
  if (filters.branchId) {
    compConds.push("cs.branch_id = ?");
    compParams.push(filters.branchId);
  } else if (filters.courseId) {
    const branchRows = await queryStudent<Array<RowDataPacket & { id: number }>>(
      "SELECT id FROM course_branches WHERE course_id = ?",
      [filters.courseId],
    );
    const branchIds = branchRows.map((r) => r.id);
    if (branchIds.length > 0) {
      compConds.push(`cs.branch_id IN (${branchIds.map(() => "?").join(", ")})`);
      compParams.push(...branchIds);
    }
  }
  if (filters.batch && filters.batch !== "all") {
    compConds.push("(cs.batch_label = ? OR p.batch = ?)");
    compParams.push(filters.batch, filters.batch);
  }
  if (filters.year) {
    compConds.push("p.year_of_study = ?");
    compParams.push(filters.year);
  }
  if (filters.semester) {
    compConds.push("(cs.semester_number = ? OR p.semester_number = ?)");
    compParams.push(filters.semester, filters.semester);
  }
  if (filters.sectionName && filters.sectionName !== "all") {
    const sec = filters.sectionName.trim();
    compConds.push("(cs.section_name = ? OR p.section_name = ? OR cs.section_name = CONCAT('Section ', ?) OR p.section_name = CONCAT('Section ', ?))");
    compParams.push(sec, sec, sec, sec);
  }
  if (filters.startDate) {
    compConds.push("cs.session_date >= ?");
    compParams.push(filters.startDate);
  }
  if (filters.endDate) {
    compConds.push("cs.session_date <= ?");
    compParams.push(filters.endDate);
  }
  if ((filters.staffHrmsId && filters.staffHrmsId !== "all") || filters.facultyName) {
    const staffClauses: string[] = [];
    if (filters.staffHrmsId && filters.staffHrmsId !== "all") {
      staffClauses.push("(sl.hrms_employee_id = ? OR sl_master.hrms_employee_id = ?)");
      compParams.push(filters.staffHrmsId, filters.staffHrmsId);
    }
    if (filters.facultyName) {
      staffClauses.push("(LOWER(sl.display_name) = LOWER(?) OR LOWER(sl_master.display_name) = LOWER(?))");
      compParams.push(filters.facultyName.trim(), filters.facultyName.trim());
    }
    compConds.push(`(${staffClauses.join(" OR ")})`);
  }
  if (filters.subjectCode && filters.subjectCode !== "all") {
    compConds.push("(cs.subject_code = ? OR te.subject_code = ? OR te.custom_label = ?)");
    compParams.push(filters.subjectCode, filters.subjectCode, filters.subjectCode);
  }

  compConds.push("(ts.slot_type IS NULL OR UPPER(ts.slot_type) NOT IN ('BREAK', 'LUNCH', 'RECESS', 'INTERVAL', 'TEA BREAK', 'LUNCH BREAK'))");
  compConds.push("(ts.label IS NULL OR (UPPER(ts.label) NOT LIKE '%BREAK%' AND UPPER(ts.label) NOT LIKE '%LUNCH%'))");

  const compWhere = compConds.length > 0 ? `WHERE ${compConds.join(" AND ")}` : "";

  const comparisonRows = await queryAcademic<
    (RowDataPacket & {
      id: number;
      timetable_entry_id: number | null;
      session_date: string;
      day_of_week: string;
      start_time: string;
      end_time: string;
      period_slot_id: number | null;
      slot_label: string | null;
      branch_id: number | null;
      batch: string | null;
      year_of_study: number | null;
      section_name: string | null;
      semester_number: number | null;
      actual_subject_code: string | null;
      actual_subject_name: string | null;
      actual_faculty_name: string | null;
      actual_faculty_hrms_id: string | null;
      master_subject_code: string | null;
      master_subject_name: string | null;
      master_faculty_name: string | null;
      master_faculty_hrms_id: string | null;
      attendance_post_id: number | null;
      present_count: number | null;
      absent_count: number | null;
    })[]
  >(
    `
    SELECT 
      cs.id,
      cs.timetable_entry_id,
      cs.session_date,
      cs.day_of_week,
      cs.start_time,
      cs.end_time,
      cs.period_slot_id,
      COALESCE(ts.label, CONCAT('P', ts.slot_order)) as slot_label,
      COALESCE(cs.branch_id, p.branch_id) as branch_id,
      COALESCE(p.batch, cs.batch_label) as batch,
      COALESCE(p.year_of_study, 0) as year_of_study,
      COALESCE(cs.section_name, p.section_name) as section_name,
      COALESCE(cs.semester_number, p.semester_number) as semester_number,
      COALESCE(cs.subject_code, te.subject_code, te.custom_label, 'SPECIAL') as actual_subject_code,
      COALESCE(cs.subject_name, te.subject_name, te.custom_label, 'Special Period') as actual_subject_name,
      sl.display_name as actual_faculty_name,
      sl.hrms_employee_id as actual_faculty_hrms_id,
      COALESCE(te.subject_code, te.custom_label, cs.subject_code, 'SPECIAL') as master_subject_code,
      COALESCE(te.subject_name, te.custom_label, cs.subject_name, 'Special Period') as master_subject_name,
      COALESCE(sl_master.display_name, sl.display_name) as master_faculty_name,
      COALESCE(sl_master.hrms_employee_id, sl.hrms_employee_id) as master_faculty_hrms_id,
      ap.id as attendance_post_id,
      ap.present_count,
      ap.absent_count
    FROM ap_class_sessions cs
    LEFT JOIN ap_timetable_plans p ON p.id = cs.plan_id
    LEFT JOIN ap_timetable_entries te ON te.id = cs.timetable_entry_id
    LEFT JOIN ap_timing_template_slots ts ON ts.id = COALESCE(cs.timing_slot_id, cs.period_slot_id)
    LEFT JOIN ap_staff_link sl_master ON sl_master.id = te.faculty_staff_link_id
    LEFT JOIN ap_staff_link sl ON sl.id = cs.faculty_staff_link_id
    LEFT JOIN ap_attendance_posts ap ON ap.class_session_id = cs.id
    ${compWhere}
    ORDER BY cs.session_date DESC, cs.start_time ASC
    LIMIT ${limit}
    `,
    compParams,
  );

  // Build activity lookup map for variance resolution
  const activityMap = new Map<string, ActivityDbRow>();
  for (const act of activityRows) {
    const d = String(act.timetable_date).slice(0, 10);
    const slot = act.timing_slot_id;
    const b = String(act.batch || "").trim().toLowerCase().replace(/^batch\s*/i, "");
    const sec = act.section_name ? String(act.section_name).trim().toUpperCase().replace(/^(?:(?:SECTION|SEC)[\s.:_-]*)+/i, "") : "";
    const br = act.branch_id ? String(act.branch_id) : "";
    if (sec) {
      if (br) activityMap.set(`${br}_${d}_${slot}_${b}_${sec}`, act);
      else activityMap.set(`${d}_${slot}_${b}_${sec}`, act);
    } else {
      if (br) activityMap.set(`${br}_${d}_${slot}_${b}`, act);
      else activityMap.set(`${d}_${slot}_${b}`, act);
    }
  }

  const comparisons = comparisonRows
    .map((r) => {
      const d = String(r.session_date).slice(0, 10);
      const slot = r.period_slot_id;
      const b = String(r.batch || "").trim().toLowerCase().replace(/^batch\s*/i, "");
      const sec = r.section_name ? String(r.section_name).trim().toUpperCase().replace(/^(?:(?:SECTION|SEC)[\s.:_-]*)+/i, "") : "";
      const bInfo = r.branch_id ? branchMap.get(Number(r.branch_id)) : undefined;
      const bCode = (bInfo?.code || "").trim().toUpperCase();
      const bName = (bInfo?.name || "").trim().toUpperCase();
      const bId = String(r.branch_id || "");
      const validSecs =
        validBatchSectionsMap.get(`${bCode}__${b}`) ||
        validBatchSectionsMap.get(`${bName}__${b}`) ||
        validBatchSectionsMap.get(`${bId}__${b}`) ||
        validBatchSectionsMap.get(`${bCode}__YEAR${r.year_of_study}`) ||
        validBatchSectionsMap.get(`${bName}__YEAR${r.year_of_study}`) ||
        validBatchSectionsMap.get(`${bId}__YEAR${r.year_of_study}`);

      if (sec && validSecs && validSecs.size > 0 && !validSecs.has(sec) && !r.attendance_post_id) {
        return null;
      }

      // Match exact branch and section first; only fall back to batch-wide match if the override was truly batch-wide
      const br = r.branch_id ? String(r.branch_id) : "";
      const matchedAct = sec
        ? (activityMap.get(`${br}_${d}_${slot}_${b}_${sec}`) ||
           (br ? activityMap.get(`${br}_${d}_${slot}_${b}`) : null) ||
           activityMap.get(`${d}_${slot}_${b}_${sec}`) ||
           activityMap.get(`${d}_${slot}_${b}`))
        : ((br ? activityMap.get(`${br}_${d}_${slot}_${b}`) : null) ||
           activityMap.get(`${d}_${slot}_${b}`));

      const masterSubjectCode = matchedAct?.master_subject_code || r.master_subject_code;
      const masterSubjectName = matchedAct?.master_subject_name || r.master_subject_name;
      const masterFacultyName = matchedAct?.master_faculty_name || r.master_faculty_name;
      const masterFacultyHrmsId = matchedAct?.master_faculty_hrms_id || r.master_faculty_hrms_id;

      const todaySubjectCode = matchedAct?.new_subject_code || r.actual_subject_code;
      const todaySubjectName = matchedAct?.new_subject_name || r.actual_subject_name;
      const todayFacultyName = matchedAct?.new_faculty_name || r.actual_faculty_name;
      const todayFacultyHrmsId = matchedAct?.new_faculty_hrms_id || r.actual_faculty_hrms_id;

      const isSubstitute = Boolean(
        todayFacultyHrmsId &&
          masterFacultyHrmsId &&
          todayFacultyHrmsId.trim() !== masterFacultyHrmsId.trim(),
      ) || Boolean(
        todayFacultyName &&
          masterFacultyName &&
          todayFacultyName.trim().toLowerCase() !== masterFacultyName.trim().toLowerCase(),
      );

      const isSwap = Boolean(
        todaySubjectCode &&
          masterSubjectCode &&
          todaySubjectCode.trim().toUpperCase() !== masterSubjectCode.trim().toUpperCase(),
      ) || Boolean(
        todaySubjectName &&
          masterSubjectName &&
          todaySubjectName.trim().toLowerCase() !== masterSubjectName.trim().toLowerCase(),
      );

      let varianceType: "UNCHANGED" | "FACULTY_SUBSTITUTE" | "SUBJECT_SWAP" | "BOTH" = "UNCHANGED";
      if (matchedAct?.change_type === "REVERTED_TO_MASTER") {
        varianceType = "UNCHANGED";
      } else if (isSubstitute && isSwap) {
        varianceType = "BOTH";
      } else if (isSubstitute) {
        varianceType = "FACULTY_SUBSTITUTE";
      } else if (isSwap) {
        varianceType = "SUBJECT_SWAP";
      }

      const totalMarked = (r.present_count || 0) + (r.absent_count || 0);
      const attendancePct =
        totalMarked > 0 ? Math.round(((r.present_count || 0) / totalMarked) * 100) : null;

      const codeFromSub = (masterSubjectCode || todaySubjectCode || "").match(/^[0-9]{2}([A-Za-z]{2,5})[0-9]/)?.[1]?.toUpperCase();
      const resolvedBranchCode = bInfo?.code || bInfo?.name || codeFromSub || "";

      return {
        id: r.id,
        date: d,
        dayOfWeek: r.day_of_week || "",
        time: `${r.start_time ? r.start_time.slice(0, 5) : ""} - ${r.end_time ? r.end_time.slice(0, 5) : ""}`,
        slotLabel: matchedAct?.slot_label || r.slot_label || (r.period_slot_id ? `P${r.period_slot_id}` : "Session"),
        branchId: Number(r.branch_id) || null,
        branchName: bInfo?.name || "",
        branchCode: resolvedBranchCode,
        batch: r.batch || "Regular",
        sectionName: r.section_name || null,
        semester: r.semester_number || 1,
        masterSubjectCode,
        masterSubjectName,
        masterFacultyName,
        masterFacultyHrmsId,
        todaySubjectCode,
        todaySubjectName,
        todayFacultyName,
        todayFacultyHrmsId,
        varianceType,
        isConducted: Boolean(r.attendance_post_id),
        presentCount: r.present_count || 0,
        absentCount: r.absent_count || 0,
        attendancePct,
        enrolledCount: resolveEnrolledStrength(r.branch_id, resolvedBranchCode, r.batch, r.section_name, r.year_of_study) || ((r.present_count || 0) + (r.absent_count || 0)),
      };
    })
    .filter((c): c is NonNullable<typeof c> => c !== null);

  // Merge scheduled master periods (including CRT, Library, Games, and special/custom classes)
  // so that every period of the day is counted and presented in the report
  const existingSessionKeys = new Set<string>();
  for (const r of comparisonRows) {
    const d = String(r.session_date).slice(0, 10);
    const slot = r.period_slot_id;
    const b = String(r.batch || "").trim().toLowerCase().replace(/^batch\s*/i, "");
    const sec = r.section_name ? String(r.section_name).trim().toUpperCase().replace(/^(?:(?:SECTION|SEC)[\s.:_-]*)+/i, "") : "";
    const br = r.branch_id ? String(r.branch_id) : "";
    if (r.timetable_entry_id) {
      existingSessionKeys.add(`${d}_te_${r.timetable_entry_id}`);
    }
    if (br) existingSessionKeys.add(`${br}_${d}_${slot}_${b}_${sec}`);
    existingSessionKeys.add(`${d}_${slot}_${b}_${sec}`);
  }

  for (const dateEntry of targetDateEntries) {
    const d = dateEntry.dateStr;
    for (const m of masterScheduleRows) {
      if (m.day_of_week === dateEntry.dayCode || (dateEntry.dayCode === "THU" && m.day_of_week === "THUR")) {
        const slot = m.period_slot_id || m.timing_slot_id;
        const b = String(m.batch || "").trim().toLowerCase().replace(/^batch\s*/i, "");
        const sec = m.section_name ? String(m.section_name).trim().toUpperCase().replace(/^(?:(?:SECTION|SEC)[\s.:_-]*)+/i, "") : "";
        const br = m.branch_id ? String(m.branch_id) : "";
        const bInfo = branchMap.get(Number(m.branch_id));
        const bCode = (bInfo?.code || "").trim().toUpperCase();
        const bName = (bInfo?.name || "").trim().toUpperCase();
        const bId = String(m.branch_id);
        const validSecs =
          validBatchSectionsMap.get(`${bCode}__${b}`) ||
          validBatchSectionsMap.get(`${bName}__${b}`) ||
          validBatchSectionsMap.get(`${bId}__${b}`) ||
          validBatchSectionsMap.get(`${bCode}__YEAR${m.year_of_study}`) ||
          validBatchSectionsMap.get(`${bName}__YEAR${m.year_of_study}`) ||
          validBatchSectionsMap.get(`${bId}__YEAR${m.year_of_study}`);

        // If section has 0 students enrolled in student db for this batch, skip phantom master entries!
        if (sec && validSecs && validSecs.size > 0 && !validSecs.has(sec)) {
          continue;
        }

        const key1 = `${d}_te_${m.id}`;
        const key2 = br ? `${br}_${d}_${slot}_${b}_${sec}` : `${d}_${slot}_${b}_${sec}`;

        if (!existingSessionKeys.has(key1) && !existingSessionKeys.has(key2)) {
          existingSessionKeys.add(key1);
          existingSessionKeys.add(key2);

          const br = m.branch_id ? String(m.branch_id) : "";
          const matchedAct = sec
            ? (activityMap.get(`${br}_${d}_${slot}_${b}_${sec}`) ||
               (br ? activityMap.get(`${br}_${d}_${slot}_${b}`) : null) ||
               activityMap.get(`${d}_${slot}_${b}_${sec}`) ||
               activityMap.get(`${d}_${slot}_${b}`))
            : ((br ? activityMap.get(`${br}_${d}_${slot}_${b}`) : null) ||
               activityMap.get(`${d}_${slot}_${b}`));

          const isSpecial = m.entry_type === "other" || Boolean(m.custom_label);
          const masterSubjectCode = m.subject_code || (m.custom_label ? m.custom_label.toUpperCase() : (isSpecial ? "SPECIAL" : "PERIOD"));
          const masterSubjectName = m.custom_label || m.subject_name || m.subject_code || (isSpecial ? "Special Period" : "Academic Class");
          const masterFacultyName = m.faculty_name || null;
          const masterFacultyHrmsId = m.faculty_hrms_id || null;

          const todaySubjectCode = matchedAct?.new_subject_code || masterSubjectCode;
          const todaySubjectName = matchedAct?.new_subject_name || masterSubjectName;
          const todayFacultyName = matchedAct?.new_faculty_name || masterFacultyName;
          const todayFacultyHrmsId = matchedAct?.new_faculty_hrms_id || masterFacultyHrmsId;

          const isSubstitute = Boolean(
            todayFacultyHrmsId &&
              masterFacultyHrmsId &&
              todayFacultyHrmsId.trim() !== masterFacultyHrmsId.trim(),
          ) || Boolean(
            todayFacultyName &&
              masterFacultyName &&
              todayFacultyName.trim().toLowerCase() !== masterFacultyName.trim().toLowerCase(),
          );

          const isSwap = Boolean(
            todaySubjectCode &&
              masterSubjectCode &&
              todaySubjectCode.trim().toUpperCase() !== masterSubjectCode.trim().toUpperCase(),
          ) || Boolean(
            todaySubjectName &&
              masterSubjectName &&
              todaySubjectName.trim().toLowerCase() !== masterSubjectName.trim().toLowerCase(),
          );

          let varianceType: "UNCHANGED" | "FACULTY_SUBSTITUTE" | "SUBJECT_SWAP" | "BOTH" = "UNCHANGED";
          if (matchedAct?.change_type === "REVERTED_TO_MASTER") {
            varianceType = "UNCHANGED";
          } else if (isSubstitute && isSwap) {
            varianceType = "BOTH";
          } else if (isSubstitute) {
            varianceType = "FACULTY_SUBSTITUTE";
          } else if (isSwap) {
            varianceType = "SUBJECT_SWAP";
          }

          const bInfo = branchMap.get(Number(m.branch_id));
          const start = m.start_time ? String(m.start_time).slice(0, 5) : "";
          const end = m.end_time ? String(m.end_time).slice(0, 5) : "";

          const codeFromSub = (masterSubjectCode || todaySubjectCode || "").match(/^[0-9]{2}([A-Za-z]{2,5})[0-9]/)?.[1]?.toUpperCase();
          const resolvedBranchCode = bInfo?.code || bInfo?.name || codeFromSub || "";

          comparisons.push({
            id: m.id + 1000000,
            date: d,
            dayOfWeek: m.day_of_week || "",
            time: start && end ? `${start} - ${end}` : "",
            slotLabel: matchedAct?.slot_label || m.slot_label || (m.period_slot_id ? `P${m.period_slot_id}` : "Session"),
            branchId: Number(m.branch_id) || null,
            branchName: bInfo?.name || "",
            branchCode: resolvedBranchCode,
            batch: m.batch || "Regular",
            sectionName: m.section_name || null,
            semester: m.semester_number || 1,
            masterSubjectCode,
            masterSubjectName,
            masterFacultyName,
            masterFacultyHrmsId,
            todaySubjectCode,
            todaySubjectName,
            todayFacultyName,
            todayFacultyHrmsId,
            varianceType,
            isConducted: false,
            presentCount: 0,
            absentCount: 0,
            attendancePct: null,
            enrolledCount: resolveEnrolledStrength(Number(m.branch_id), resolvedBranchCode, m.batch, m.section_name, Number(m.year_of_study) || 0),
          });
        }
      }
    }
  }

  comparisons.sort((a, b) => {
    if (a.date !== b.date) return b.date.localeCompare(a.date);
    const secA = (a.sectionName || "").toUpperCase();
    const secB = (b.sectionName || "").toUpperCase();
    if (secA !== secB) return secA.localeCompare(secB);
    return (a.time || "").localeCompare(b.time || "");
  });

  // If includeStudents requested (for particular staff PDF/Excel audit), load full student attendance roster
  if (filters.includeStudents && comparisons.length > 0) {
    const conductedSessionIds = comparisons
      .filter((c) => c.isConducted && c.id && c.id < 1000000)
      .map((c) => c.id);

    const sessionStudentsMap = new Map<number, Array<{
      studentDbId: number;
      rollNo: string;
      studentName: string;
      status: "present" | "absent" | "od" | "leave" | "pending";
      remarks?: string | null;
    }>>();

    if (conductedSessionIds.length > 0) {
      try {
        const marksRows = await queryAcademic<
          Array<RowDataPacket & {
            class_session_id: number;
            student_db_id: number;
            admission_number: string | null;
            status: string;
            remarks: string | null;
          }>
        >(
          `SELECT ap.class_session_id, aps.student_db_id, aps.admission_number, aps.status, aps.remarks
           FROM ap_attendance_posts ap
           INNER JOIN ap_attendance_post_students aps ON aps.attendance_post_id = ap.id
           WHERE ap.class_session_id IN (${conductedSessionIds.map(() => "?").join(",")})`,
          conductedSessionIds,
        );

        const studentIds = Array.from(new Set(marksRows.map((m) => m.student_db_id).filter(Boolean)));
        const studentMap = new Map<number, { name: string; pinNo: string | null; admissionNo: string | null }>();

        if (studentIds.length > 0) {
          const chunkSize = 500;
          for (let i = 0; i < studentIds.length; i += chunkSize) {
            const chunk = studentIds.slice(i, i + chunkSize);
            const sRows = await queryStudent<
              Array<RowDataPacket & {
                id: number;
                student_name: string;
                pin_no: string | null;
                admission_number: string | null;
              }>
            >(
              `SELECT s.id, s.student_name, s.pin_no, s.admission_number
               FROM students s
               WHERE s.id IN (${chunk.map(() => "?").join(",")})`,
              chunk,
            );
            for (const s of sRows) {
              studentMap.set(s.id, {
                name: s.student_name,
                pinNo: s.pin_no,
                admissionNo: s.admission_number,
              });
            }
          }
        }

        for (const m of marksRows) {
          if (!sessionStudentsMap.has(m.class_session_id)) {
            sessionStudentsMap.set(m.class_session_id, []);
          }
          const sInfo = studentMap.get(m.student_db_id);
          const rollNo = sInfo?.pinNo || sInfo?.admissionNo || m.admission_number || String(m.student_db_id);
          const studentName = sInfo?.name || `Student #${rollNo}`;
          const rawStatus = (m.status || "").toLowerCase();
          const normStatus: "present" | "absent" | "od" | "leave" | "pending" =
            rawStatus === "present" ? "present" : rawStatus === "absent" ? "absent" : rawStatus === "od" ? "od" : rawStatus === "leave" ? "leave" : "present";

          sessionStudentsMap.get(m.class_session_id)!.push({
            studentDbId: m.student_db_id,
            rollNo,
            studentName,
            status: normStatus,
            remarks: m.remarks || null,
          });
        }

        for (const [_, list] of sessionStudentsMap.entries()) {
          list.sort((a, b) => a.rollNo.localeCompare(b.rollNo) || a.studentName.localeCompare(b.studentName));
        }
      } catch (err) {
        console.warn("Failed to load conducted session students:", err);
      }
    }

    // For sessions that don't have attendance posts, load enrolled students from students table
    const unpostedSessions = comparisons.filter((c) => !sessionStudentsMap.has(c.id));
    if (unpostedSessions.length > 0) {
      try {
        const classKeys = new Set<string>();
        const sessionClassMap = new Map<number, string>();
        for (const c of unpostedSessions) {
          const b = (c.batch || "").trim().replace(/^batch\s*/i, "");
          const sec = (c.sectionName || "").trim().toUpperCase().replace(/^(?:(?:SECTION|SEC)[\s.:_-]*)+/i, "");
          const bCode = (c.branchCode || "").trim().toUpperCase();
          if (b && sec) {
            const key = `${c.branchId || bCode}__${b}__${sec}`;
            classKeys.add(key);
            sessionClassMap.set(c.id, key);
          }
        }

        if (classKeys.size > 0) {
          const classStudentsMap = new Map<string, Array<{
            studentDbId: number;
            rollNo: string;
            studentName: string;
            status: "pending";
          }>>();

          const unpostedBranchIds = Array.from(new Set(unpostedSessions.map((c) => c.branchId).filter(Boolean))) as number[];
          const unpostedBatches = Array.from(new Set(unpostedSessions.map((c) => (c.batch || "").trim().replace(/^batch\s*/i, "")).filter(Boolean)));

          if (unpostedBranchIds.length > 0 && unpostedBatches.length > 0) {
            const enrolledRows = await queryStudent<
              Array<RowDataPacket & {
                id: number;
                branch_id: number;
                batch: string;
                section: string;
                student_name: string;
                pin_no: string | null;
                admission_number: string | null;
              }>
            >(
              `SELECT s.id, s.branch_id, TRIM(s.batch) as batch, TRIM(s.section) as section, s.student_name, s.pin_no, s.admission_number
               FROM students s
               WHERE s.branch_id IN (${unpostedBranchIds.map(() => "?").join(",")})
                 AND s.batch IN (${unpostedBatches.map(() => "?").join(",")})
                 AND TRIM(COALESCE(s.student_status, '')) COLLATE utf8mb4_unicode_ci = 'Regular'
                 AND s.section IS NOT NULL AND TRIM(s.section) <> ''`,
              [...unpostedBranchIds, ...unpostedBatches],
            );

            for (const s of enrolledRows) {
              const bInfo = branchMap.get(s.branch_id);
              const bCode = (bInfo?.code || "").trim().toUpperCase();
              const secClean = (s.section || "").trim().toUpperCase().replace(/^(?:(?:SECTION|SEC)[\s.:_-]*)+/i, "");
              const bClean = (s.batch || "").trim().replace(/^batch\s*/i, "");
              const roll = s.pin_no || s.admission_number || String(s.id);
              const item = {
                studentDbId: s.id,
                rollNo: roll,
                studentName: s.student_name || `Student #${roll}`,
                status: "pending" as const,
              };

              const k1 = `${s.branch_id}__${bClean}__${secClean}`;
              if (!classStudentsMap.has(k1)) classStudentsMap.set(k1, []);
              classStudentsMap.get(k1)!.push(item);

              if (bCode) {
                const k2 = `${bCode}__${bClean}__${secClean}`;
                if (!classStudentsMap.has(k2)) classStudentsMap.set(k2, []);
                classStudentsMap.get(k2)!.push(item);
              }
            }

            for (const [_, list] of classStudentsMap.entries()) {
              list.sort((a, b) => a.rollNo.localeCompare(b.rollNo) || a.studentName.localeCompare(b.studentName));
            }

            for (const c of unpostedSessions) {
              const key = sessionClassMap.get(c.id);
              if (key && classStudentsMap.has(key)) {
                sessionStudentsMap.set(c.id, classStudentsMap.get(key)!);
              }
            }
          }
        }
      } catch (err) {
        console.warn("Failed to load enrolled students for unposted sessions:", err);
      }
    }

    // Attach student attendance records to comparison sessions
    comparisons.forEach((c) => {
      if (c.id && sessionStudentsMap.has(c.id)) {
        (c as any).students = sessionStudentsMap.get(c.id);
      }
    });
  }

  // 5. Build Aggregates
  let totalMasterPeriods = 0;
  for (const m of masterRows) {
    totalMasterPeriods += Number(m.master_periods) || 0;
  }

  let totalScheduledSessions = 0;
  let totalConductedSessions = 0;
  let sumPresent = 0;
  let sumMarked = 0;
  for (const s of sessionRows) {
    totalScheduledSessions += Number(s.total_sessions) || 0;
    totalConductedSessions += Number(s.conducted_sessions) || 0;
    sumPresent += Number(s.total_present) || 0;
    sumMarked += Number(s.total_marked) || 0;
  }

  const attendanceAvgPct =
    sumMarked > 0 ? Math.round((sumPresent / sumMarked) * 100) : 0;

  // Process activities
  let facultySubstitutionsCount = 0;
  let subjectSwapsCount = 0;
  let revertedCount = 0;

  const subjectMap = new Map<
    string,
    {
      subjectCode: string;
      subjectName: string;
      masterWeeklyPeriods: number;
      totalScheduled: number;
      totalConducted: number;
      timesChanged: number;
      timesSwappedOut: number;
      timesSwappedIn: number;
      facultyNames: Set<string>;
      totalPresent: number;
      totalMarked: number;
    }
  >();

  const facultyMap = new Map<
    string,
    {
      hrmsId: string;
      facultyName: string;
      masterAssignedPeriods: number;
      classesConducted: number;
      relievedCount: number;
      substituteTakenCount: number;
      subjects: Set<string>;
      totalPresent: number;
      totalAbsent: number;
      totalMarked: number;
    }
  >();

  // Initialize from Master Rows
  for (const m of masterRows) {
    const bCode = (branchMap.get(m.branch_id)?.code || "").trim().toUpperCase();
    const bId = String(m.branch_id);
    const b = (m.batch || "").trim().replace(/^batch\s*/i, "");
    const sec = m.section_name ? m.section_name.trim().toUpperCase().replace(/^(?:(?:SECTION|SEC)[\s.:_-]*)+/i, "") : "";
    const validSecs = validBatchSectionsMap.get(`${bCode}__${b}`) || validBatchSectionsMap.get(`${bId}__${b}`);
    if (sec && validSecs && validSecs.size > 0 && !validSecs.has(sec)) {
      continue; // Skip phantom section with 0 students!
    }

    const rawCode = m.subject_code || m.custom_label || "SPECIAL";
    if (rawCode) {
      const code = rawCode.trim();
      const existing = subjectMap.get(code) || {
        subjectCode: code,
        subjectName: m.subject_name?.trim() || m.custom_label?.trim() || code,
        masterWeeklyPeriods: 0,
        totalScheduled: 0,
        totalConducted: 0,
        timesChanged: 0,
        timesSwappedOut: 0,
        timesSwappedIn: 0,
        facultyNames: new Set<string>(),
        totalPresent: 0,
        totalMarked: 0,
      };
      existing.masterWeeklyPeriods += Number(m.master_periods) || 0;
      if (m.faculty_name) existing.facultyNames.add(m.faculty_name.trim());
      subjectMap.set(code, existing);
    }

    if (m.faculty_hrms_id) {
      const hrms = m.faculty_hrms_id.trim();
      const existing = facultyMap.get(hrms) || {
        hrmsId: hrms,
        facultyName: m.faculty_name?.trim() || `Staff #${hrms}`,
        masterAssignedPeriods: 0,
        classesConducted: 0,
        relievedCount: 0,
        substituteTakenCount: 0,
        subjects: new Set<string>(),
        totalPresent: 0,
        totalAbsent: 0,
        totalMarked: 0,
      };
      existing.masterAssignedPeriods += Number(m.master_periods) || 0;
      if (m.subject_name) existing.subjects.add(m.subject_name.trim());
      facultyMap.set(hrms, existing);
    }
  }

  // Incorporate Session Rows (Conducted Classes)
  for (const s of sessionRows) {
    if (s.subject_code) {
      const code = s.subject_code.trim();
      const existing = subjectMap.get(code) || {
        subjectCode: code,
        subjectName: s.subject_name?.trim() || code,
        masterWeeklyPeriods: 0,
        totalScheduled: 0,
        totalConducted: 0,
        timesChanged: 0,
        timesSwappedOut: 0,
        timesSwappedIn: 0,
        facultyNames: new Set<string>(),
        totalPresent: 0,
        totalMarked: 0,
      };
      existing.totalScheduled += Number(s.total_sessions) || 0;
      existing.totalConducted += Number(s.conducted_sessions) || 0;
      existing.totalPresent += Number(s.total_present) || 0;
      existing.totalMarked += Number(s.total_marked) || 0;
      if (s.faculty_name) existing.facultyNames.add(s.faculty_name.trim());
      subjectMap.set(code, existing);
    }

    if (s.faculty_hrms_id) {
      const hrms = s.faculty_hrms_id.trim();
      const existing = facultyMap.get(hrms) || {
        hrmsId: hrms,
        facultyName: s.faculty_name?.trim() || `Staff #${hrms}`,
        masterAssignedPeriods: 0,
        classesConducted: 0,
        relievedCount: 0,
        substituteTakenCount: 0,
        subjects: new Set<string>(),
        totalPresent: 0,
        totalAbsent: 0,
        totalMarked: 0,
      };
      existing.classesConducted += Number(s.conducted_sessions) || 0;
      existing.totalPresent = (existing.totalPresent || 0) + (Number(s.total_present) || 0);
      existing.totalMarked = (existing.totalMarked || 0) + (Number(s.total_marked) || 0);
      existing.totalAbsent = Math.max(0, existing.totalMarked - existing.totalPresent);
      if (s.subject_name) existing.subjects.add(s.subject_name.trim());
      facultyMap.set(hrms, existing);
    }
  }

  // Incorporate Daily Activities (Changes & Overrides)
  const recentChanges = activityRows.map((r) => {
    const isReverted = r.change_type === "REVERTED_TO_MASTER";
    const facChanged =
      !isReverted &&
      Boolean(
        r.new_faculty_hrms_id &&
          r.master_faculty_hrms_id &&
          r.new_faculty_hrms_id.trim() !== r.master_faculty_hrms_id.trim(),
      );
    const subChanged =
      !isReverted &&
      Boolean(
        r.new_subject_code &&
          r.master_subject_code &&
          r.new_subject_code.trim().toUpperCase() !==
            r.master_subject_code.trim().toUpperCase(),
      );

    if (isReverted) {
      revertedCount++;
    } else {
      if (facChanged) facultySubstitutionsCount++;
      if (subChanged) subjectSwapsCount++;
    }

    let varianceType: "FACULTY_SUBSTITUTE" | "SUBJECT_SWAP" | "BOTH" | "REVERTED" | "PERIOD_OVERRIDE" =
      "PERIOD_OVERRIDE";
    if (isReverted) varianceType = "REVERTED";
    else if (facChanged && subChanged) varianceType = "BOTH";
    else if (facChanged) varianceType = "FACULTY_SUBSTITUTE";
    else if (subChanged) varianceType = "SUBJECT_SWAP";

    if (r.master_subject_code) {
      const code = r.master_subject_code.trim();
      const sub = subjectMap.get(code);
      if (sub) {
        sub.timesChanged++;
        if (subChanged) sub.timesSwappedOut++;
      }
    }
    if (r.new_subject_code && subChanged) {
      const code = r.new_subject_code.trim();
      const sub = subjectMap.get(code) || {
        subjectCode: code,
        subjectName: r.new_subject_name?.trim() || code,
        masterWeeklyPeriods: 0,
        totalScheduled: 0,
        totalConducted: 0,
        timesChanged: 0,
        timesSwappedOut: 0,
        timesSwappedIn: 0,
        facultyNames: new Set<string>(),
        totalPresent: 0,
        totalMarked: 0,
      };
      sub.timesSwappedIn++;
      subjectMap.set(code, sub);
    }

    if (r.master_faculty_hrms_id && facChanged) {
      const hrms = r.master_faculty_hrms_id.trim();
      const fac = facultyMap.get(hrms);
      if (fac) fac.relievedCount++;
    }
    if (r.new_faculty_hrms_id && facChanged) {
      const hrms = r.new_faculty_hrms_id.trim();
      const fac = facultyMap.get(hrms) || {
        hrmsId: hrms,
        facultyName: r.new_faculty_name?.trim() || `Staff #${hrms}`,
        masterAssignedPeriods: 0,
        classesConducted: 0,
        relievedCount: 0,
        substituteTakenCount: 0,
        subjects: new Set<string>(),
        totalPresent: 0,
        totalAbsent: 0,
        totalMarked: 0,
      };
      fac.substituteTakenCount++;
      facultyMap.set(hrms, fac);
    }

    const bInfo = branchMap.get(Number(r.branch_id));

    return {
      id: r.id,
      timetableDate: String(r.timetable_date).slice(0, 10),
      collegeId: r.college_id,
      courseId: r.course_id,
      branchId: r.branch_id,
      branchName: bInfo?.name || "",
      branchCode: bInfo?.code || bInfo?.name || "",
      batch: r.batch,
      semester: r.semester,
      sectionName: r.section_name,
      slotLabel: r.slot_label || `Slot ${r.timing_slot_id}`,
      slotTime: r.slot_time || "",
      masterSubjectCode: r.master_subject_code,
      masterSubjectName: r.master_subject_name,
      masterFacultyHrmsId: r.master_faculty_hrms_id,
      masterFacultyName: r.master_faculty_name,
      newSubjectCode: r.new_subject_code,
      newSubjectName: r.new_subject_name,
      newFacultyHrmsId: r.new_faculty_hrms_id,
      newFacultyName: r.new_faculty_name,
      changeType: r.change_type,
      remarks: r.remarks,
      changedByName: r.changed_by_name,
      createdAt: r.created_at,
      varianceType,
    };
  });

  const totalChangesRecorded = activityRows.length;
  const overallChangeRatePct =
    totalScheduledSessions > 0
      ? Math.min(100, Math.round((totalChangesRecorded / totalScheduledSessions) * 100))
      : totalMasterPeriods > 0
        ? Math.min(100, Math.round((totalChangesRecorded / (totalMasterPeriods * 15)) * 100))
        : 0;

  const subjects = Array.from(subjectMap.values())
    .map((s) => {
      const turnoutPct =
        s.totalMarked > 0
          ? Math.round((s.totalPresent / s.totalMarked) * 100)
          : (s.totalConducted > 0 ? 100 : null);
      const totalScheduled = s.totalScheduled || s.totalConducted || 0;
      // In date range mode, if only 1 out of several scheduled classes had attendance posted,
      // calculate effective attendance delivery across the period instead of falsely claiming 100%:
      const effectiveAttendancePct =
        s.totalConducted > 0 && totalScheduled > 0 && turnoutPct != null
          ? Math.min(100, Math.round((s.totalConducted / totalScheduled) * turnoutPct))
          : (s.totalConducted > 0 && turnoutPct != null ? turnoutPct : 0);

      return {
        subjectCode: s.subjectCode,
        subjectName: s.subjectName,
        masterWeeklyPeriods: s.masterWeeklyPeriods,
        totalScheduled,
        totalConducted: s.totalConducted,
        timesChanged: s.timesChanged,
        timesSwappedOut: s.timesSwappedOut,
        timesSwappedIn: s.timesSwappedIn,
        facultyNames: Array.from(s.facultyNames),
        totalPresent: s.totalPresent || 0,
        totalAbsent: Math.max(0, (s.totalMarked || 0) - (s.totalPresent || 0)),
        totalMarked: s.totalMarked || 0,
        turnoutPct,
        attendancePct: effectiveAttendancePct,
      };
    })
    .sort((a, b) => b.timesChanged - a.timesChanged || b.masterWeeklyPeriods - a.masterWeeklyPeriods);

  const faculties = Array.from(facultyMap.values())
    .map((f) => {
      const turnoutPct =
        (f.totalMarked || 0) > 0
          ? Math.round(((f.totalPresent || 0) / f.totalMarked) * 100)
          : (f.classesConducted > 0 ? 100 : null);
      const netTeaching =
        f.masterAssignedPeriods > 0
          ? Math.max(0, f.masterAssignedPeriods - f.relievedCount + f.substituteTakenCount)
          : (f.classesConducted || f.substituteTakenCount);
      let enrolledSum = 0;
      const cleanHrms = (f.hrmsId || "").trim().toLowerCase();
      const cleanName = (f.facultyName || "").trim().toLowerCase();
      for (const c of comparisons) {
        const todayHrms = (c.todayFacultyHrmsId || "").trim().toLowerCase();
        const masterHrms = (c.masterFacultyHrmsId || "").trim().toLowerCase();
        const todayName = (c.todayFacultyName || "").trim().toLowerCase();
        const masterName = (c.masterFacultyName || "").trim().toLowerCase();
        const isMatch =
          (cleanHrms && (todayHrms === cleanHrms || masterHrms === cleanHrms)) ||
          (cleanName && (todayName === cleanName || masterName === cleanName));
        if (isMatch && (c as any).enrolledCount) {
          enrolledSum = Math.max(enrolledSum, Number((c as any).enrolledCount) || 0);
        }
      }
      const totalEnrolled = Math.max(enrolledSum, f.totalMarked || 0);

      return {
        hrmsId: f.hrmsId,
        facultyName: f.facultyName,
        masterAssignedPeriods: f.masterAssignedPeriods,
        classesConducted: f.classesConducted,
        relievedCount: f.relievedCount,
        substituteTakenCount: f.substituteTakenCount,
        netTeachingCount: netTeaching,
        subjects: Array.from(f.subjects),
        totalEnrolled,
        totalPresent: f.totalPresent || 0,
        totalAbsent: f.totalAbsent || 0,
        totalMarked: f.totalMarked || 0,
        attendancePct: turnoutPct,
      };
    })
    .sort(
      (a, b) =>
        b.substituteTakenCount + b.relievedCount - (a.substituteTakenCount + a.relievedCount) ||
        b.masterAssignedPeriods - a.masterAssignedPeriods,
    );

  // 5. Query catalog of faculties and subjects across the academic scope (unfiltered by staffHrmsId or subjectCode)
  const scopeMasterConds = ["p.status NOT IN ('superseded', 'archived')"];
  const scopeMasterParams: unknown[] = [];

  if (filters.academicYear && filters.academicYear !== "all") {
    scopeMasterConds.push("p.academic_year_label = ?");
    scopeMasterParams.push(filters.academicYear);
  }
  if (filters.collegeId) {
    scopeMasterConds.push("p.college_id = ?");
    scopeMasterParams.push(filters.collegeId);
  }
  if (filters.courseId) {
    scopeMasterConds.push("p.course_id = ?");
    scopeMasterParams.push(filters.courseId);
  }
  if (filters.branchId) {
    scopeMasterConds.push("p.branch_id = ?");
    scopeMasterParams.push(filters.branchId);
  }
  if (filters.batch && filters.batch !== "all") {
    scopeMasterConds.push("p.batch = ?");
    scopeMasterParams.push(filters.batch);
  }

  const [catalogSubjectRows, catalogFacultyRows] = await Promise.all([
    queryAcademic<Array<RowDataPacket & { subject_code: string | null; subject_name: string | null }>>(
      `
      SELECT DISTINCT 
        COALESCE(e.subject_code, e.custom_label) as subject_code, 
        COALESCE(e.subject_name, e.custom_label) as subject_name
      FROM ap_timetable_plans p
      JOIN ap_timetable_entries e ON e.plan_id = p.id
      LEFT JOIN ap_timing_template_slots ts ON ts.id = COALESCE(e.timing_slot_id, e.period_slot_id)
      WHERE ${scopeMasterConds.join(" AND ")}
        AND (ts.slot_type IS NULL OR UPPER(ts.slot_type) NOT IN ('BREAK', 'LUNCH', 'RECESS', 'INTERVAL', 'TEA BREAK', 'LUNCH BREAK'))
        AND (e.entry_type IS NULL OR UPPER(e.entry_type) NOT IN ('BREAK', 'LUNCH', 'RECESS', 'INTERVAL'))
        AND (e.subject_name IS NULL OR (UPPER(e.subject_name) NOT LIKE '%BREAK%' AND UPPER(e.subject_name) NOT LIKE '%LUNCH%'))
        AND (e.custom_label IS NULL OR (UPPER(e.custom_label) NOT LIKE '%BREAK%' AND UPPER(e.custom_label) NOT LIKE '%LUNCH%'))
        AND (ts.label IS NULL OR (UPPER(ts.label) NOT LIKE '%BREAK%' AND UPPER(ts.label) NOT LIKE '%LUNCH%'))
        AND (e.subject_code IS NOT NULL OR e.custom_label IS NOT NULL)
      ORDER BY subject_name ASC
      `,
      scopeMasterParams,
    ),
    queryAcademic<Array<RowDataPacket & { hrms_employee_id: string | null; display_name: string | null }>>(
      `
      SELECT DISTINCT sl.hrms_employee_id, sl.display_name
      FROM ap_timetable_plans p
      JOIN ap_timetable_entries e ON e.plan_id = p.id
      JOIN ap_staff_link sl ON sl.id = e.faculty_staff_link_id
      WHERE ${scopeMasterConds.join(" AND ")} AND sl.hrms_employee_id IS NOT NULL
      ORDER BY sl.display_name ASC
      `,
      scopeMasterParams,
    ),
  ]);

  const catalogSubjectsMap = new Map<string, string>();
  for (const row of catalogSubjectRows) {
    if (row.subject_code) {
      catalogSubjectsMap.set(row.subject_code.trim(), row.subject_name?.trim() || row.subject_code.trim());
    }
  }
  for (const act of activityRows) {
    if (act.master_subject_code) {
      catalogSubjectsMap.set(act.master_subject_code.trim(), act.master_subject_name?.trim() || act.master_subject_code.trim());
    }
    if (act.new_subject_code) {
      catalogSubjectsMap.set(act.new_subject_code.trim(), act.new_subject_name?.trim() || act.new_subject_code.trim());
    }
  }

  const catalogFacultiesMap = new Map<string, string>();
  for (const row of catalogFacultyRows) {
    if (row.hrms_employee_id) {
      catalogFacultiesMap.set(row.hrms_employee_id.trim(), row.display_name?.trim() || `Staff #${row.hrms_employee_id}`);
    }
  }
  for (const act of activityRows) {
    if (act.master_faculty_hrms_id) {
      catalogFacultiesMap.set(act.master_faculty_hrms_id.trim(), act.master_faculty_name?.trim() || `Staff #${act.master_faculty_hrms_id}`);
    }
    if (act.new_faculty_hrms_id) {
      catalogFacultiesMap.set(act.new_faculty_hrms_id.trim(), act.new_faculty_name?.trim() || `Staff #${act.new_faculty_hrms_id}`);
    }
  }

  const catalogSubjects = Array.from(catalogSubjectsMap.entries())
    .map(([subjectCode, subjectName]) => ({ subjectCode, subjectName }))
    .sort((a, b) => a.subjectName.localeCompare(b.subjectName));

  const catalogFaculties = Array.from(catalogFacultiesMap.entries())
    .map(([hrmsId, facultyName]) => ({ hrmsId, facultyName }))
    .sort((a, b) => a.facultyName.localeCompare(b.facultyName));

  // 5. Query available classes and their sections for the scope
  const classScopeConds: string[] = ["p.status NOT IN ('superseded', 'archived')"];
  const classScopeParams: unknown[] = [];
  if (filters.academicYear && filters.academicYear !== "all") {
    classScopeConds.push("p.academic_year_label = ?");
    classScopeParams.push(filters.academicYear);
  }
  if (filters.collegeId) {
    classScopeConds.push("p.college_id = ?");
    classScopeParams.push(filters.collegeId);
  }
  if (filters.courseId) {
    classScopeConds.push("p.course_id = ?");
    classScopeParams.push(filters.courseId);
  }
  if (filters.branchId) {
    classScopeConds.push("p.branch_id = ?");
    classScopeParams.push(filters.branchId);
  }
  const classRows = await queryAcademic<
    (RowDataPacket & {
      college_id: number;
      course_id: number;
      branch_id: number;
      batch: string;
      year_of_study: number | null;
      semester_number: number | null;
      section_names: string | null;
    })[]
  >(
    `
    SELECT 
      p.college_id,
      p.course_id,
      p.branch_id,
      p.batch,
      p.year_of_study,
      p.semester_number,
      GROUP_CONCAT(DISTINCT p.section_name ORDER BY p.section_name) as section_names
    FROM ap_timetable_plans p
    WHERE ${classScopeConds.join(" AND ")}
    GROUP BY p.college_id, p.course_id, p.branch_id, p.batch, p.year_of_study, p.semester_number
    ORDER BY p.year_of_study ASC, p.semester_number ASC, p.batch ASC
    `,
    classScopeParams,
  );

  const romanYears = ["I", "II", "III", "IV"];
  const catalogClasses = classRows
    .map((r) => {
      const y = r.year_of_study || 1;
      const s = r.semester_number || 1;
      const b = (r.batch || "").trim().replace(/^batch\s*/i, "");
      const bInfo = branchMap.get(r.branch_id);
      const bCode = (bInfo?.code || "").trim().toUpperCase();
      const bName = (bInfo?.name || "").trim().toUpperCase();
      const bId = String(r.branch_id);

      const validSecs =
        validBatchSectionsMap.get(`${bCode}__${b}`) ||
        validBatchSectionsMap.get(`${bName}__${b}`) ||
        validBatchSectionsMap.get(`${bId}__${b}`) ||
        validBatchSectionsMap.get(`${bCode}__YEAR${y}`) ||
        validBatchSectionsMap.get(`${bName}__YEAR${y}`) ||
        validBatchSectionsMap.get(`${bId}__YEAR${y}`);

      const rawSections = r.section_names
        ? r.section_names.split(",").map((x) => x.trim().toUpperCase().replace(/^(?:(?:SECTION|SEC)[\s.:_-]*)+/i, "")).filter(Boolean)
        : [];

      // Filter sections: ONLY keep sections that actually exist in the student database!
      let finalSections: string[] = [];
      if (validSecs && validSecs.size > 0) {
        finalSections = rawSections.filter((sec) => validSecs.has(sec));
        if (finalSections.length === 0) {
          finalSections = Array.from(validSecs).sort();
        }
      } else {
        finalSections = rawSections;
      }

      const yearRoman = romanYears[y - 1] || `${y}`;
      const label = `${yearRoman} Year (Batch ${b})`;
      return {
        key: `${r.college_id}_${r.course_id}_${r.branch_id}_${b}_${y}_${s}`,
        label,
        collegeId: r.college_id,
        courseId: r.course_id,
        branchId: r.branch_id,
        batch: b,
        year: y,
        semester: s,
        sections: Array.from(new Set(finalSections)).sort(),
      };
    })
    .filter((c) => c.sections.length > 0 || !validBatchSectionsMap.has(`${branchMap.get(c.branchId)?.code || c.branchId}__${c.batch}`));

  const masterScheduledPeriods = masterScheduleRows
    .filter((r) => {
      const bInfo = branchMap.get(Number(r.branch_id));
      const bCode = (bInfo?.code || "").trim().toUpperCase();
      const bName = (bInfo?.name || "").trim().toUpperCase();
      const bId = String(r.branch_id);
      const b = String(r.batch || "").trim().replace(/^batch\s*/i, "");
      const sec = r.section_name ? String(r.section_name).trim().toUpperCase().replace(/^(?:(?:SECTION|SEC)[\s.:_-]*)+/i, "") : "";
      const validSecs =
        validBatchSectionsMap.get(`${bCode}__${b}`) ||
        validBatchSectionsMap.get(`${bName}__${b}`) ||
        validBatchSectionsMap.get(`${bId}__${b}`) ||
        validBatchSectionsMap.get(`${bCode}__YEAR${r.year_of_study}`) ||
        validBatchSectionsMap.get(`${bName}__YEAR${r.year_of_study}`) ||
        validBatchSectionsMap.get(`${bId}__YEAR${r.year_of_study}`);

      if (sec && validSecs && validSecs.size > 0 && !validSecs.has(sec)) {
        return false;
      }
      return true;
    })
    .map((r) => {
    const bInfo = branchMap.get(Number(r.branch_id));
    const start = r.start_time ? String(r.start_time).slice(0, 5) : "";
    const end = r.end_time ? String(r.end_time).slice(0, 5) : "";
    const isSpecial = r.entry_type === "other" || Boolean(r.custom_label);
    const resolvedSubjectName = r.custom_label || r.subject_name || r.subject_code || (isSpecial ? "Special Period" : "Academic Class");
    const resolvedSubjectCode = r.subject_code || (r.custom_label ? r.custom_label.toUpperCase() : (isSpecial ? "SPECIAL" : "PERIOD"));
    const resolvedFaculty = r.faculty_name || null;

    return {
      id: r.id,
      dayOfWeek: r.day_of_week,
      slotLabel: r.slot_label || (r.period_slot_id ? `P${r.period_slot_id}` : "Session"),
      slotTime: start && end ? `${start} - ${end}` : "",
      branchId: r.branch_id,
      branchName: bInfo?.name || "",
      branchCode: bInfo?.code || bInfo?.name || "",
      batch: r.batch || "",
      semester: r.semester_number || 1,
      sectionName: r.section_name || null,
      subjectCode: resolvedSubjectCode,
      subjectName: resolvedSubjectName,
      facultyName: resolvedFaculty,
      facultyHrmsId: r.faculty_hrms_id || null,
      entryType: r.entry_type || (r.custom_label ? "other" : "theory"),
      customLabel: r.custom_label || null,
    };
  });

  return {
    summary: {
      totalMasterPeriods,
      totalMasterPeriodsScheduled: masterScheduleRows.length,
      totalScheduledSessions,
      totalConductedSessions,
      totalChangesRecorded,
      facultySubstitutionsCount,
      subjectSwapsCount,
      revertedCount,
      overallChangeRatePct,
      attendanceAvgPct,
    },
    subjects,
    faculties,
    recentChanges,
    comparisons,
    masterScheduledPeriods,
    catalogSubjects,
    catalogFaculties,
    catalogClasses,
    sectionStrengths: Object.fromEntries(sectionStrengthMap.entries()),
  };
}

export type DeclareDailyHolidayInput = {
  timetableDate: string; // YYYY-MM-DD
  academicYear?: string;
  title: string;
  remarks?: string | null;
  holidayMode: "FULL_DAY" | "SLOTS";
  slotIds?: number[];
  collegeIds?: number[];
  courseIds?: number[];
  branchIds?: number[];
  years?: number[];
  semesters?: number[];
  sections?: string[];
  actorUserId?: number | null;
  actorName?: string | null;
};

export async function declareDailyTimetableHoliday(input: DeclareDailyHolidayInput) {
  await ensureDailyTimetableTable();

  // 1. Resolve matching timetable plans from ap_timetable_plans
  const conds: string[] = [];
  const params: unknown[] = [];

  if (input.academicYear && input.academicYear !== "all") {
    conds.push("p.academic_year_label = ?");
    params.push(input.academicYear);
  }

  if (input.collegeIds && input.collegeIds.length > 0) {
    conds.push(`p.college_id IN (${input.collegeIds.map(() => "?").join(", ")})`);
    params.push(...input.collegeIds);
  }

  if (input.courseIds && input.courseIds.length > 0) {
    conds.push(`p.course_id IN (${input.courseIds.map(() => "?").join(", ")})`);
    params.push(...input.courseIds);
  }

  if (input.branchIds && input.branchIds.length > 0) {
    conds.push(`p.branch_id IN (${input.branchIds.map(() => "?").join(", ")})`);
    params.push(...input.branchIds);
  }

  if (input.years && input.years.length > 0) {
    conds.push(`p.year_of_study IN (${input.years.map(() => "?").join(", ")})`);
    params.push(...input.years);
  }

  if (input.semesters && input.semesters.length > 0) {
    conds.push(`p.semester_number IN (${input.semesters.map(() => "?").join(", ")})`);
    params.push(...input.semesters);
  }

  if (input.sections && input.sections.length > 0) {
    conds.push(`(p.section_name IN (${input.sections.map(() => "?").join(", ")}) OR p.section_name IS NULL)`);
    params.push(...input.sections);
  }

  const whereClause = conds.length > 0 ? `WHERE ${conds.join(" AND ")}` : "";

  const plans = await queryAcademic<
    (RowDataPacket & {
      id: number;
      college_id: number;
      course_id: number;
      branch_id: number;
      batch: string;
      year_of_study: number | null;
      semester_number: number | null;
      section_name: string | null;
      timing_template_id: number | null;
      academic_year_label: string;
    })[]
  >(
    `
    SELECT p.id, p.college_id, p.course_id, p.branch_id, p.batch,
           p.year_of_study, p.semester_number, p.section_name,
           p.timing_template_id, p.academic_year_label
    FROM ap_timetable_plans p
    ${whereClause}
    `,
    params,
  );

  let affectedSlotsCount = 0;
  const timingTemplateSlotsCache = new Map<number, Array<{ id: number; label: string; startTime: string; endTime: string }>>();

  // Cache slot details if specific slot IDs were given
  const explicitSlotMap = new Map<number, { label: string; time: string }>();
  if (input.slotIds && input.slotIds.length > 0) {
    try {
      const slotRows = await queryAcademic<
        (RowDataPacket & { id: number; label: string; start_time: string; end_time: string })[]
      >(
        `SELECT id, label, start_time, end_time FROM ap_timing_template_slots WHERE id IN (${input.slotIds.map(() => "?").join(", ")})`,
        input.slotIds,
      );
      for (const sr of slotRows) {
        explicitSlotMap.set(sr.id, {
          label: sr.label || `Slot ${sr.id}`,
          time: `${sr.start_time}–${sr.end_time}`,
        });
      }
    } catch (e) {
      console.warn("Could not query ap_timing_template_slots:", e);
    }
  }

  const holidayLabel = input.title.trim();
  const remarksText = input.remarks?.trim() || `Holiday: ${holidayLabel}`;

  for (const plan of plans) {
    let targetSlots: Array<{ id: number; label: string; time: string }> = [];

    if (input.holidayMode === "SLOTS" && input.slotIds && input.slotIds.length > 0) {
      targetSlots = input.slotIds.map((sid) => ({
        id: sid,
        label: explicitSlotMap.get(sid)?.label || `Slot ${sid}`,
        time: explicitSlotMap.get(sid)?.time || "",
      }));
    } else {
      // FULL_DAY: retrieve all active assignable class slots for this template
      const templateId = plan.timing_template_id;
      if (templateId) {
        if (!timingTemplateSlotsCache.has(templateId)) {
          const tSlots = await queryAcademic<
            (RowDataPacket & { id: number; label: string; start_time: string; end_time: string })[]
          >(
            `
            SELECT id, label, start_time, end_time
            FROM ap_timing_template_slots
            WHERE template_id = ? AND is_assignable = 1 AND is_active = 1
            ORDER BY sort_order ASC, start_time ASC
            `,
            [templateId],
          );
          timingTemplateSlotsCache.set(
            templateId,
            tSlots.map((s) => ({
              id: s.id,
              label: s.label || `Slot ${s.id}`,
              startTime: s.start_time,
              endTime: s.end_time,
            })),
          );
        }
        const cached = timingTemplateSlotsCache.get(templateId) || [];
        targetSlots = cached.map((s) => ({
          id: s.id,
          label: s.label,
          time: `${s.startTime}–${s.endTime}`,
        }));
      }

      // If template had no slots or no template assigned, fallback to explicit slotIds if available
      if (targetSlots.length === 0 && input.slotIds && input.slotIds.length > 0) {
        targetSlots = input.slotIds.map((sid) => ({
          id: sid,
          label: explicitSlotMap.get(sid)?.label || `Slot ${sid}`,
          time: explicitSlotMap.get(sid)?.time || "",
        }));
      }
    }

    for (const tSlot of targetSlots) {
      await executeAcademic(
        `
        INSERT INTO ap_daily_timetable_activities (
          timetable_date,
          college_id,
          course_id,
          branch_id,
          batch,
          semester,
          section_name,
          academic_year,
          timing_slot_id,
          slot_label,
          slot_time,
          new_subject_name,
          change_type,
          remarks,
          changed_by_user_id,
          changed_by_name
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'HOLIDAY', ?, ?, ?)
        `,
        [
          input.timetableDate,
          plan.college_id,
          plan.course_id,
          plan.branch_id,
          plan.batch,
          plan.semester_number || 1,
          plan.section_name ?? null,
          plan.academic_year_label || input.academicYear || "2024-2025",
          tSlot.id,
          tSlot.label,
          tSlot.time,
          holidayLabel,
          remarksText,
          input.actorUserId ?? null,
          input.actorName ?? null,
        ],
      );
      affectedSlotsCount++;
    }
  }

  try {
    await applyDailyTimetableOverridesForDate(input.timetableDate);
  } catch (holidaySyncErr) {
    console.warn("Could not sync daily holiday to class sessions:", holidaySyncErr);
  }

  // Also if FULL_DAY holiday, sync with custom_holidays in student DB so calendar also reflects it
  if (input.holidayMode === "FULL_DAY") {
    try {
      const { createCustomHoliday } = await import("./attendance-calendar.service.js");
      let collegeNames: string[] = [];
      if (input.collegeIds && input.collegeIds.length > 0) {
        const cRows = await queryStudent<(RowDataPacket & { name: string })[]>(
          `SELECT name FROM colleges WHERE id IN (${input.collegeIds.map(() => "?").join(", ")})`,
          input.collegeIds,
        );
        collegeNames = cRows.map((r) => r.name);
      }
      await createCustomHoliday({
        holidayDate: input.timetableDate,
        title: holidayLabel,
        description: input.remarks || `Declared on Today Timetable for ${holidayLabel}`,
        targetColleges: collegeNames.length > 0 ? collegeNames : null,
        targetBatches: null,
        targetPrograms: null,
        createdBy: input.actorUserId ?? null,
      });
    } catch (calendarErr) {
      console.warn("Could not create calendar holiday in student DB:", calendarErr);
    }
  }

  return {
    success: true,
    affectedPlansCount: plans.length,
    affectedSlotsCount,
    title: holidayLabel,
    date: input.timetableDate,
    mode: input.holidayMode,
  };
}

