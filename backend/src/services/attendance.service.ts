import type { RowDataPacket } from "mysql2";
import {
  executeAcademic,
  getHrmsDb,
  queryAcademic,
  queryStudent,
  withAcademicTransaction,
} from "../db/pools.js";
import {
  ensureStaffLink,
  loadSemesterDateRangesForPlans,
  type PlanDateScope,
} from "./timetables.service.js";
import { ensureSessionsForDate } from "./class-sessions.service.js";
import {
  eachIsoDateInclusive,
  holidayAppliesToScope,
  isSunday,
  listCustomHolidays,
  type HolidayScope,
} from "./student-academic-dates.service.js";
import { listPublicHolidays } from "./nager-public-holidays.service.js";

export type AttendanceMark = "present" | "absent" | "od" | "leave";

const MARKS: AttendanceMark[] = ["present", "absent", "od", "leave"];
const POSTING_MARKS: AttendanceMark[] = ["present", "absent"];

function normalizePostingMark(status: AttendanceMark | string | null | undefined): AttendanceMark {
  if (!status) return "present";
  return status === "absent" ? "absent" : "present";
}

type SessionListRow = RowDataPacket & {
  id: number;
  plan_id: number;
  session_date: string;
  day_of_week: string;
  start_time: string | null;
  end_time: string | null;
  section_name: string | null;
  college_id: number | null;
  course_id: number | null;
  branch_id: number;
  batch: string | null;
  academic_year_label: string | null;
  year_of_study: number | null;
  semester_number: number | null;
  subject_id: number | null;
  subject_code: string | null;
  subject_name: string | null;
  subject_type_snapshot: string | null;
  faculty_staff_link_id: number | null;
  faculty_name: string | null;
  room_label: string | null;
  batch_label: string | null;
  student_ids: string | number[] | null;
  student_count: number | null;
  slot_label: string | null;
  status: string;
  post_id: number | null;
  present_count: number | null;
  absent_count: number | null;
  od_count: number | null;
  leave_count: number | null;
  lesson_plan_topic_id?: number | null;
  lesson_plan_topic_name?: string | null;
  lesson_plan_topic_completion?: string | null;
  lesson_plan_topic_notes?: string | null;
};

type StudentRow = RowDataPacket & {
  id: number;
  admission_number: string;
  pin_no: string | null;
  student_name: string | null;
  course: string | null;
  branch: string | null;
  current_year: number | null;
  current_semester: number | null;
  student_status?: string | null;
  stud_type?: string | null;
  has_photo?: number;
};

function todayIso() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function currentTimeIst(): string {
  const ist = new Date(Date.now() + 5.5 * 60 * 60 * 1000);
  const hh = String(ist.getUTCHours()).padStart(2, "0");
  const mm = String(ist.getUTCMinutes()).padStart(2, "0");
  const ss = String(ist.getUTCSeconds()).padStart(2, "0");
  return `${hh}:${mm}:${ss}`;
}

function formatTime12(t: string): string {
  const [hStr, mStr] = t.split(":");
  const h = Number(hStr);
  if (!Number.isFinite(h)) return t;
  const ampm = h >= 12 ? "PM" : "AM";
  const h12 = h % 12 || 12;
  return `${String(h12).padStart(2, "0")}:${mStr || "00"} ${ampm}`;
}

function asDate(value: string | null | undefined) {
  if (!value) return null;
  return String(value).slice(0, 10);
}

function asTime(value: string | null | undefined) {
  if (!value) return null;
  return String(value).slice(0, 5);
}

/**
 * Deduplicate class sessions that represent the same period slot on the same date
 * (e.g. when a superseded plan has a posted session and a newer published plan
 * generated a pending session for the same period).
 * Prefers posted sessions (post_id != null / status = 'posted'), then published plans.
 */
function deduplicateDaySessionsBySlot<
  T extends {
    id?: number;
    session_id?: number;
    session_date?: string | Date | null;
    college_id?: number | null;
    course_id?: number | null;
    branch_id?: number | null;
    year_of_study?: number | null;
    semester_number?: number | null;
    section_name?: string | null;
    start_time?: string | null;
    end_time?: string | null;
    slot_label?: string | null;
    batch_label?: string | null;
    status?: string | null;
    post_id?: number | null;
    plan_status?: string | null;
  },
>(rows: T[]): T[] {
  const map = new Map<string, T>();
  for (const row of rows) {
    const datePart = row.session_date
      ? row.session_date instanceof Date
        ? row.session_date.toISOString().slice(0, 10)
        : String(row.session_date).slice(0, 10)
      : "";
    const key = [
      datePart,
      row.college_id ?? "",
      row.course_id ?? "",
      row.branch_id ?? "",
      row.year_of_study ?? "",
      row.semester_number ?? "",
      (row.section_name || "").trim().toLowerCase(),
      (row.start_time || "").slice(0, 5),
      (row.end_time || "").slice(0, 5),
      (row.slot_label || "").trim().toLowerCase(),
      (row.batch_label || "").trim().toLowerCase(),
    ].join("|");

    const existing = map.get(key);
    if (!existing) {
      map.set(key, row);
      continue;
    }

    const rowPosted = Boolean(row.post_id) || row.status === "posted";
    const existingPosted = Boolean(existing.post_id) || existing.status === "posted";

    if (rowPosted && !existingPosted) {
      map.set(key, row);
    } else if (rowPosted === existingPosted) {
      const rowPub = row.plan_status === "published";
      const existingPub = existing.plan_status === "published";
      if (rowPub && !existingPub) {
        map.set(key, row);
      } else if (rowPub === existingPub) {
        const rowId = Number(row.id ?? row.session_id ?? 0);
        const existingId = Number(existing.id ?? existing.session_id ?? 0);
        if (rowId > existingId) {
          map.set(key, row);
        }
      }
    }
  }
  return Array.from(map.values());
}

export type AttendanceListFilters = {
  date?: string;
  startDate?: string;
  endDate?: string;
  collegeId?: number;
  collegeIds?: number[];
  courseId?: number;
  branchId?: number;
  branchIds?: number[];
  batch?: string;
  year?: number;
  semester?: number;
  section?: string;
  academicYear?: string;
  generate?: boolean;
  facultyStaffLinkId?: number;
  includeFacultyStaffLinkId?: number;
  currentStaffLinkId?: number | null;
};

function holidayScopeFromRow(row: {
  college_id?: number | null;
  course_id?: number | null;
  branch_id?: number | null;
  batch?: string | null;
  year_of_study?: number | null;
  semester_number?: number | null;
}): HolidayScope {
  return {
    collegeId: row.college_id,
    courseId: row.course_id,
    branchId: row.branch_id,
    batch: row.batch,
    yearOfStudy: row.year_of_study,
    semesterNumber: row.semester_number,
  };
}

async function ensurePosterUserId() {
  const existing = await queryAcademic<(RowDataPacket & { id: number })[]>(
    `SELECT id FROM ap_users WHERE username = 'academic_portal' LIMIT 1`,
  );
  if (existing[0]?.id) return Number(existing[0].id);
  const inserted = await executeAcademic(
    `INSERT INTO ap_users (name, username, is_active) VALUES (?, ?, 1)`,
    ["Academic Portal System", "academic_portal"],
  );
  return Number(inserted.insertId);
}

function mapSessionCard(
  row: SessionListRow,
  holiday: boolean,
  currentStaffLinkId?: number | null,
) {
  const posted = row.post_id != null;
  const isMySession =
    currentStaffLinkId != null &&
    row.faculty_staff_link_id != null &&
    Number(row.faculty_staff_link_id) === Number(currentStaffLinkId);
  return {
    id: Number(row.id),
    planId: Number(row.plan_id),
    date: asDate(row.session_date),
    dayOfWeek: row.day_of_week,
    startTime: asTime(row.start_time),
    endTime: asTime(row.end_time),
    slotLabel: row.slot_label,
    subjectId: row.subject_id,
    subjectCode: row.subject_code,
    subjectName: row.subject_name,
    subjectTypeSnapshot: row.subject_type_snapshot,
    section: row.section_name,
    collegeId: row.college_id,
    courseId: row.course_id,
    branchId: row.branch_id,
    batch: row.batch,
    batchLabel: row.batch_label ?? null,
    studentCount: row.student_count != null ? Number(row.student_count) : null,
    year: row.year_of_study,
    semester: row.semester_number,
    facultyStaffLinkId: row.faculty_staff_link_id,
    facultyName: row.faculty_name,
    roomLabel: row.room_label,
    sessionStatus: holiday ? "holiday" : posted ? "posted" : row.status,
    posted,
    holiday,
    isMySession,
    presentCount: Number(row.present_count ?? 0),
    absentCount: Number(row.absent_count ?? 0),
    odCount: Number(row.od_count ?? 0),
    leaveCount: Number(row.leave_count ?? 0),
  };
}

function mergeSessionCards(
  sessionCards: Array<
    ReturnType<typeof mapSessionCard> & {
      collegeName: string;
      courseName: string;
      branchName: string;
    }
  >,
) {
  const map = new Map<string, Array<(typeof sessionCards)[0]>>();

  for (const card of sessionCards) {
    if (!card.facultyStaffLinkId || !card.startTime || !card.date) {
      const uniqueKey = `single_${card.id}`;
      map.set(uniqueKey, [card]);
      continue;
    }

    const codeKey = (card.subjectCode || "").toLowerCase().trim();
    const subKey = codeKey
      ? `code_${codeKey}`
      : card.subjectId != null
        ? `id_${card.subjectId}`
        : `name_${(card.subjectName || "").toLowerCase().trim()}`;
    const batchKey = (card.batchLabel || "").trim().toLowerCase();
    const key = `${card.date}|${card.startTime}|${card.endTime || ""}|${card.facultyStaffLinkId}|${subKey}|${batchKey}`;

    const existing = map.get(key);
    if (existing) {
      existing.push(card);
    } else {
      map.set(key, [card]);
    }
  }

  const result: Array<
    (typeof sessionCards)[0] & {
      sessionIds: number[];
      sections: string[];
      branches: string[];
    }
  > = [];

  for (const group of map.values()) {
    if (group.length === 1) {
      const single = group[0];
      result.push({
        ...single,
        sessionIds: [single.id],
        sections: single.section ? [single.section] : [],
        branches: single.branchName ? [single.branchName] : [],
      });
      continue;
    }

    // Deduplicate cards with the exact same (branchId, section)
    const seenKeys = new Set<string>();
    const effectiveGroup: typeof group = [];
    for (const s of group) {
      const normKey = `${s.branchId ?? ""}|${(s.section || "").trim().toLowerCase()}`;
      if (seenKeys.has(normKey)) continue;
      seenKeys.add(normKey);
      effectiveGroup.push(s);
    }

    const primary = effectiveGroup.find((s) => Boolean(s.section && s.section.trim())) || effectiveGroup[0];
    const sessionIds = effectiveGroup.map((s) => s.id);
    const rawSections = effectiveGroup.map((s) => s.section).filter(Boolean) as string[];
    const uniqueSections = Array.from(new Set(rawSections));
    const combinedSection = uniqueSections.join(", ") || primary.section;

    const uniqueBranches = Array.from(
      new Set(effectiveGroup.map((s) => s.branchName).filter(Boolean)),
    ) as string[];
    const branchDisplayParts = effectiveGroup.map((s) =>
      s.section ? `${s.branchName} (${s.section})` : s.branchName,
    );
    const combinedBranchName =
      uniqueBranches.length > 1
        ? Array.from(new Set(branchDisplayParts)).join(" + ")
        : primary.branchName;

    const allPosted = effectiveGroup.every((s) => s.posted);
    const anyHoliday = effectiveGroup.some((s) => s.holiday);
    const anyIsMySession = effectiveGroup.some((s) => s.isMySession);

    const rooms = Array.from(new Set(effectiveGroup.map((s) => s.roomLabel).filter(Boolean))) as string[];
    const roomLabel = rooms.join(", ") || primary.roomLabel;

    const presentCount = effectiveGroup.reduce((sum, s) => sum + (s.presentCount || 0), 0);
    const absentCount = effectiveGroup.reduce((sum, s) => sum + (s.absentCount || 0), 0);
    const odCount = effectiveGroup.reduce((sum, s) => sum + (s.odCount || 0), 0);
    const leaveCount = effectiveGroup.reduce((sum, s) => sum + (s.leaveCount || 0), 0);

    result.push({
      ...primary,
      branchName: combinedBranchName,
      branches: uniqueBranches,
      section: uniqueBranches.length > 1 ? null : combinedSection,
      sections: uniqueSections,
      sessionIds,
      roomLabel,
      batchLabel: primary.batchLabel,
      studentCount: primary.studentCount,
      posted: allPosted,
      sessionStatus: anyHoliday ? "holiday" : allPosted ? "posted" : "scheduled",
      isMySession: anyIsMySession,
      presentCount,
      absentCount,
      odCount,
      leaveCount,
    });
  }

  return result;
}

export async function listAttendanceSessions(filters: AttendanceListFilters) {
  await ensureAttendanceTopicColumns();
  const date = filters.date || todayIso();
  const today = todayIso();
  if (!filters.startDate && date > today) {
    return {
      date,
      scheduled: 0,
      posted: 0,
      data: [],
      message: `Attendance posting is not allowed for future dates (${date}). Select today or a past date within the current semester.`,
    };
  }

  let generated = null as Awaited<ReturnType<typeof ensureSessionsForDate>> | null;

  if (filters.generate !== false && !filters.startDate) {
    generated = await ensureSessionsForDate(date, {
      collegeId: filters.collegeId,
      collegeIds: filters.collegeIds,
      courseId: filters.courseId,
      branchId: filters.branchId,
      branchIds: filters.branchIds,
      batch: filters.batch,
      year: filters.year,
      semester: filters.semester,
      section: filters.section,
      academicYear: filters.academicYear,
      facultyStaffLinkId: filters.facultyStaffLinkId,
      includeFacultyStaffLinkId: filters.includeFacultyStaffLinkId,
    });
  } else if (!filters.startDate) {
    try {
      const { applyDailyTimetableOverridesForDate } = await import("./today-timetable.service.js");
      await applyDailyTimetableOverridesForDate(date);
    } catch {}
  }

  const where = [
    "COALESCE(cs.status, '') NOT IN ('cancelled', 'archived')",
    "COALESCE(cs.attendance_mandatory, 1) = 1",
    "((p.status = 'published' AND COALESCE(p.is_sandbox, 0) = 0) OR ap.id IS NOT NULL)",
  ];
  const params: unknown[] = [];

  if (filters.startDate && filters.endDate) {
    where.push("cs.session_date BETWEEN ? AND ?");
    params.push(filters.startDate, filters.endDate);
  } else {
    where.push("cs.session_date = ?");
    params.push(date);
  }

  if (filters.facultyStaffLinkId != null) {
    where.push("cs.faculty_staff_link_id = ?");
    params.push(filters.facultyStaffLinkId);
  } else if (filters.includeFacultyStaffLinkId != null) {
    const scopeClauses: string[] = [];
    const scopeParams: unknown[] = [];

    if (filters.collegeId) {
      scopeClauses.push("cs.college_id = ?");
      scopeParams.push(filters.collegeId);
    } else if (filters.collegeIds?.length) {
      scopeClauses.push(`cs.college_id IN (${filters.collegeIds.map(() => "?").join(",")})`);
      scopeParams.push(...filters.collegeIds);
    }

    if (filters.branchId) {
      scopeClauses.push("cs.branch_id = ?");
      scopeParams.push(filters.branchId);
    } else if (filters.branchIds?.length) {
      scopeClauses.push(`cs.branch_id IN (${filters.branchIds.map(() => "?").join(",")})`);
      scopeParams.push(...filters.branchIds);
    }

    if (scopeClauses.length > 0) {
      where.push(`((${scopeClauses.join(" AND ")}) OR cs.faculty_staff_link_id = ?)`);
      params.push(...scopeParams, filters.includeFacultyStaffLinkId);
    } else {
      where.push("cs.faculty_staff_link_id = ?");
      params.push(filters.includeFacultyStaffLinkId);
    }
  } else {
    if (filters.collegeId) {
      where.push("cs.college_id = ?");
      params.push(filters.collegeId);
    } else if (filters.collegeIds?.length) {
      where.push(`cs.college_id IN (${filters.collegeIds.map(() => "?").join(",")})`);
      params.push(...filters.collegeIds);
    }
    if (filters.branchId) {
      where.push("cs.branch_id = ?");
      params.push(filters.branchId);
    } else if (filters.branchIds?.length) {
      where.push(`cs.branch_id IN (${filters.branchIds.map(() => "?").join(",")})`);
      params.push(...filters.branchIds);
    }
  }

  if (filters.courseId) {
    where.push("p.course_id = ?");
    params.push(filters.courseId);
  }

  if (filters.academicYear) {
    where.push("(p.academic_year_label = ? OR cs.academic_year_label = ?)");
    params.push(filters.academicYear, filters.academicYear);
  }

  if (filters.batch && filters.batch !== "all") {
    where.push("p.batch = ?");
    params.push(filters.batch);
  }

  if (filters.year != null && !isNaN(Number(filters.year))) {
    where.push("p.year_of_study = ?");
    params.push(filters.year);
  }

  if (filters.semester != null && !isNaN(Number(filters.semester))) {
    where.push("(p.semester_number = ? OR cs.semester_number = ?)");
    params.push(filters.semester, filters.semester);
  }

  if (filters.section && filters.section !== "all") {
    where.push("(cs.section_name = ? OR p.section_name = ?)");
    params.push(filters.section, filters.section);
  }

  const rows = await queryAcademic<SessionListRow[]>(
    `
    SELECT
      cs.id,
      cs.plan_id,
      cs.session_date,
      DATE_FORMAT(cs.session_date, '%Y-%m-%d') AS session_date_str,
      cs.day_of_week,
      cs.start_time,
      cs.end_time,
      COALESCE(NULLIF(TRIM(cs.section_name), ''), NULLIF(TRIM(p.section_name), '')) AS section_name,
      cs.college_id,
      p.course_id,
      cs.branch_id,
      p.batch,
      COALESCE(NULLIF(TRIM(p.academic_year_label), ''), cs.academic_year_label) AS academic_year_label,
      p.year_of_study,
      p.semester_number,
      cs.subject_id,
      cs.subject_code,
      cs.subject_name,
      cs.subject_type_snapshot,
      cs.faculty_staff_link_id,
      sl.display_name AS faculty_name,
      cs.room_label,
      COALESCE(cs.attendance_mandatory, 1) AS attendance_mandatory,
      COALESCE(cs.batch_label, te.batch_label) AS batch_label,
      COALESCE(cs.student_ids, te.student_ids) AS student_ids,
      COALESCE(cs.student_count, te.student_count) AS student_count,
      ts.label AS slot_label,
      p.status AS plan_status,
      cs.status,
      ap.id AS post_id,
      ap.present_count,
      ap.absent_count,
      ap.od_count,
      ap.leave_count,
      ap.lesson_plan_topic_id,
      ap.lesson_plan_topic_name,
      ap.lesson_plan_topic_completion,
      ap.lesson_plan_topic_notes
    FROM ap_class_sessions cs
    INNER JOIN ap_timetable_plans p ON p.id = cs.plan_id
    LEFT JOIN ap_timetable_entries te ON te.id = cs.timetable_entry_id
    LEFT JOIN ap_staff_link sl ON sl.id = cs.faculty_staff_link_id
    LEFT JOIN ap_timing_template_slots ts
      ON ts.id = COALESCE(cs.timing_slot_id, cs.period_slot_id)
    LEFT JOIN ap_attendance_posts ap ON ap.class_session_id = cs.id
    WHERE ${where.join(" AND ")}
    ORDER BY cs.session_date ASC, cs.start_time ASC, cs.id ASC
    `,
    params,
  );

  const collegeIds = Array.from(new Set(rows.map((r) => r.college_id).filter(Boolean)));
  const courseIds = Array.from(new Set(rows.map((r) => r.course_id).filter(Boolean)));
  const branchIds = Array.from(new Set(rows.map((r) => r.branch_id).filter(Boolean)));

  const planScopeMap = new Map<number, PlanDateScope>();
  for (const r of rows) {
    const planId = Number(r.plan_id);
    const collegeId = Number(r.college_id);
    const courseId = Number(r.course_id);
    if (!planId || !courseId || planScopeMap.has(planId)) continue;
    planScopeMap.set(planId, {
      id: planId,
      college_id: collegeId || 0,
      course_id: courseId,
      academic_year_label: r.academic_year_label ?? "",
      batch: r.batch ?? null,
      year_of_study: r.year_of_study ?? null,
      semester_number: r.semester_number ?? null,
    });
  }

  const [colleges, courses, branches, semesterDateRanges] = await Promise.all([
    collegeIds.length
      ? queryStudent<{ id: number; name: string }[]>(
          `SELECT id, name FROM colleges WHERE id IN (${collegeIds.map(() => "?").join(",")})`,
          collegeIds,
        )
      : [],
    courseIds.length
      ? queryStudent<{ id: number; name: string }[]>(
          `SELECT id, name FROM courses WHERE id IN (${courseIds.map(() => "?").join(",")})`,
          courseIds,
        )
      : [],
    branchIds.length
      ? queryStudent<{ id: number; name: string }[]>(
          `SELECT id, name FROM course_branches WHERE id IN (${branchIds.map(() => "?").join(",")})`,
          branchIds,
        )
      : [],
    loadSemesterDateRangesForPlans([...planScopeMap.values()]),
  ]);

  const collegeMap = new Map(colleges.map((c) => [c.id, c.name]));
  const courseMap = new Map(courses.map((c) => [c.id, c.name]));
  const branchMap = new Map(branches.map((b) => [b.id, b.name]));

  const holidays = await listCustomHolidays({ startDate: date, endDate: date });
  const currentStaffLinkId =
    filters.currentStaffLinkId !== undefined
      ? filters.currentStaffLinkId
      : filters.facultyStaffLinkId ?? filters.includeFacultyStaffLinkId;
  const filteredRows = rows.filter((row) => {
    const semRange = semesterDateRanges.get(Number(row.plan_id));
    if (semRange?.startDate && semRange?.endDate) {
      const sessionDateStr = String(row.session_date || date).slice(0, 10);
      if (sessionDateStr < semRange.startDate || sessionDateStr > semRange.endDate) {
        return false;
      }
    }
    return true;
  });

  const dedupedRows = deduplicateDaySessionsBySlot(filteredRows).filter((row) => {
    return !holidays.some((item) => holidayAppliesToScope(item, holidayScopeFromRow(row)));
  });

  const topicInfoBySessionId = new Map<
    number,
    { topicName: string | null; topicSaved: boolean; topicCompletion: string | null }
  >();

  const rowsNeedingTopicLookup: SessionListRow[] = [];
  for (const row of dedupedRows) {
    if (row.lesson_plan_topic_name?.trim()) {
      topicInfoBySessionId.set(Number(row.id), {
        topicName: row.lesson_plan_topic_name.trim(),
        topicSaved: true,
        topicCompletion: row.lesson_plan_topic_completion ?? null,
      });
    } else if (row.subject_id && row.branch_id) {
      rowsNeedingTopicLookup.push(row);
    }
  }

  if (rowsNeedingTopicLookup.length > 0) {
    try {
      const subjectIds = Array.from(
        new Set(rowsNeedingTopicLookup.map((r) => Number(r.subject_id)).filter((id) => id > 0)),
      );
      const branchIdsForLp = Array.from(
        new Set(rowsNeedingTopicLookup.map((r) => Number(r.branch_id)).filter((id) => id > 0)),
      );

      if (subjectIds.length > 0 && branchIdsForLp.length > 0) {
        const approvedPlans = await queryAcademic<
          (RowDataPacket & {
            id: number;
            subject_id: number;
            branch_id: number;
            year_of_study: number | null;
            semester_number: number | null;
            section_name: string | null;
            faculty_staff_link_id: number | null;
          })[]
        >(
          `
          SELECT id, subject_id, branch_id, year_of_study, semester_number, section_name, faculty_staff_link_id
          FROM ap_lesson_plans
          WHERE status = 'approved'
            AND subject_id IN (${subjectIds.map(() => "?").join(",")})
            AND branch_id IN (${branchIdsForLp.map(() => "?").join(",")})
          ORDER BY id DESC
          `,
          [...subjectIds, ...branchIdsForLp],
        );

        if (approvedPlans.length > 0) {
          const matchedPlanBySessionId = new Map<number, (typeof approvedPlans)[number]>();
          for (const row of rowsNeedingTopicLookup) {
            const cleanSec = row.section_name?.trim().toLowerCase() || "";
            const candidates = approvedPlans.filter(
              (lp) =>
                Number(lp.subject_id) === Number(row.subject_id) &&
                Number(lp.branch_id) === Number(row.branch_id) &&
                (lp.year_of_study == null || Number(lp.year_of_study) === Number(row.year_of_study)) &&
                (lp.semester_number == null || Number(lp.semester_number) === Number(row.semester_number)) &&
                (!lp.section_name?.trim() ||
                  (cleanSec !== "" && lp.section_name.trim().toLowerCase() === cleanSec)),
            );
            if (candidates.length === 0) continue;
            candidates.sort((a, b) => {
              const aSec = cleanSec && a.section_name?.trim().toLowerCase() === cleanSec ? 0 : 1;
              const bSec = cleanSec && b.section_name?.trim().toLowerCase() === cleanSec ? 0 : 1;
              if (aSec !== bSec) return aSec - bSec;
              const aFac =
                row.faculty_staff_link_id && Number(a.faculty_staff_link_id) === Number(row.faculty_staff_link_id)
                  ? 0
                  : 1;
              const bFac =
                row.faculty_staff_link_id && Number(b.faculty_staff_link_id) === Number(row.faculty_staff_link_id)
                  ? 0
                  : 1;
              if (aFac !== bFac) return aFac - bFac;
              return Number(b.id) - Number(a.id);
            });
            matchedPlanBySessionId.set(Number(row.id), candidates[0]!);
          }

          const matchedPlanIds = Array.from(
            new Set(Array.from(matchedPlanBySessionId.values()).map((p) => Number(p.id))),
          );

          if (matchedPlanIds.length > 0) {
            const targetDate = asDate(dedupedRows[0]?.session_date) || date;
            const [topicRows, priorCountRows] = await Promise.all([
              queryAcademic<
                (RowDataPacket & {
                  lesson_plan_id: number;
                  topic_name: string;
                  slots_count: number;
                })[]
              >(
                `
                SELECT t.lesson_plan_id, t.topic_name, t.slots_count
                FROM ap_lesson_plan_topics t
                INNER JOIN ap_lesson_plan_units u ON u.id = t.unit_id
                WHERE t.lesson_plan_id IN (${matchedPlanIds.map(() => "?").join(",")})
                ORDER BY u.unit_number ASC, t.topic_order ASC, t.id ASC
                `,
                matchedPlanIds,
              ),
              queryAcademic<
                (RowDataPacket & {
                  subject_id: number;
                  branch_id: number;
                  session_date: string;
                  start_time: string | null;
                  section_name: string | null;
                })[]
              >(
                `
                SELECT cs.subject_id, cs.branch_id, DATE_FORMAT(cs.session_date, '%Y-%m-%d') AS session_date,
                       cs.start_time, cs.section_name
                FROM ap_attendance_posts ap
                INNER JOIN ap_class_sessions cs ON cs.id = ap.class_session_id
                WHERE cs.subject_id IN (${subjectIds.map(() => "?").join(",")})
                  AND cs.branch_id IN (${branchIdsForLp.map(() => "?").join(",")})
                  AND cs.status <> 'cancelled'
                  AND cs.session_date <= ?
                `,
                [...subjectIds, ...branchIdsForLp, targetDate],
              ),
            ]);

            const topicsByPlanId = new Map<number, Array<{ topicName: string; slotsCount: number }>>();
            for (const t of topicRows) {
              const pid = Number(t.lesson_plan_id);
              const list = topicsByPlanId.get(pid) ?? [];
              list.push({
                topicName: String(t.topic_name),
                slotsCount: Math.max(1, Math.round(Number(t.slots_count || 1))),
              });
              topicsByPlanId.set(pid, list);
            }

            for (const row of rowsNeedingTopicLookup) {
              const lp = matchedPlanBySessionId.get(Number(row.id));
              if (!lp) continue;
              const topics = topicsByPlanId.get(Number(lp.id));
              if (!topics || topics.length === 0) continue;

              const rowDate = asDate(row.session_date) || targetDate;
              const rowStart = asTime(row.start_time) || "00:00:00";
              const cleanSec = row.section_name?.trim().toLowerCase() || "";

              let priorCount = 0;
              for (const pr of priorCountRows) {
                if (
                  Number(pr.subject_id) !== Number(row.subject_id) ||
                  Number(pr.branch_id) !== Number(row.branch_id)
                ) {
                  continue;
                }
                if (cleanSec && pr.section_name?.trim() && pr.section_name.trim().toLowerCase() !== cleanSec) {
                  continue;
                }
                const prTime = asTime(pr.start_time) || "00:00:00";
                if (pr.session_date < rowDate || (pr.session_date === rowDate && prTime < rowStart)) {
                  priorCount += 1;
                }
              }

              const slotIdx = priorCount + 1;
              let cumulative = 0;
              let picked = topics[topics.length - 1]!.topicName;
              for (const t of topics) {
                if (slotIdx <= cumulative + t.slotsCount) {
                  picked = t.topicName;
                  break;
                }
                cumulative += t.slotsCount;
              }
              topicInfoBySessionId.set(Number(row.id), {
                topicName: picked,
                topicSaved: false,
                topicCompletion: null,
              });
            }
          }
        }
      }
    } catch {
      // Non-fatal: continue returning sessions immediately
    }
  }

  const rawSessions = dedupedRows.map((row) => {
      const holiday = holidays.some((item) =>
        holidayAppliesToScope(item, holidayScopeFromRow(row)),
      );
      const card = mapSessionCard(row, holiday, currentStaffLinkId);
      const semRange = semesterDateRanges.get(Number(row.plan_id));
      const topicInfo = topicInfoBySessionId.get(Number(row.id));
      return {
        ...card,
        collegeName: collegeMap.get(Number(row.college_id)) ?? `College #${row.college_id}`,
        courseName: courseMap.get(Number(row.course_id)) ?? `Course #${row.course_id}`,
        branchName: branchMap.get(Number(row.branch_id)) ?? `Branch #${row.branch_id}`,
        semesterStartDate: semRange?.startDate ?? null,
        semesterEndDate: semRange?.endDate ?? null,
        lessonPlanTopicName: topicInfo?.topicName ?? null,
        lessonPlanTopicSaved: topicInfo?.topicSaved ?? false,
        lessonPlanTopicCompletion: topicInfo?.topicCompletion ?? null,
      };
    });

  const sessions = mergeSessionCards(rawSessions);

  const byCollegeMap = new Map<
    number,
    {
      collegeId: number;
      collegeName: string;
      totalSessions: number;
      pending: number;
      posted: number;
      branches: Map<
        number,
        {
          branchId: number;
          branchName: string;
          totalSessions: number;
          pending: number;
          posted: number;
        }
      >;
    }
  >();

  for (const s of sessions) {
    const cid = Number(s.collegeId);
    let col = byCollegeMap.get(cid);
    if (!col) {
      col = {
        collegeId: cid,
        collegeName: s.collegeName,
        totalSessions: 0,
        pending: 0,
        posted: 0,
        branches: new Map(),
      };
      byCollegeMap.set(cid, col);
    }
    col.totalSessions += 1;
    if (s.posted) col.posted += 1;
    else col.pending += 1;

    const bid = Number(s.branchId);
    let br = col.branches.get(bid);
    if (!br) {
      br = {
        branchId: bid,
        branchName: s.branchName,
        totalSessions: 0,
        pending: 0,
        posted: 0,
      };
      col.branches.set(bid, br);
    }
    br.totalSessions += 1;
    if (s.posted) br.posted += 1;
    else br.pending += 1;
  }

  const byCollege = Array.from(byCollegeMap.values()).map((col) => ({
    collegeId: col.collegeId,
    collegeName: col.collegeName,
    totalSessions: col.totalSessions,
    pending: col.pending,
    posted: col.posted,
    completionPct: col.totalSessions
      ? Math.round((col.posted / col.totalSessions) * 100)
      : 0,
    byBranch: Array.from(col.branches.values()).map((br) => ({
      branchId: br.branchId,
      branchName: br.branchName,
      totalSessions: br.totalSessions,
      pending: br.pending,
      posted: br.posted,
      completionPct: br.totalSessions
        ? Math.round((br.posted / br.totalSessions) * 100)
        : 0,
    })),
  }));

  const abstract = {
    totalColleges: byCollege.length,
    totalCourses: courseIds.length,
    totalBranches: branchIds.length,
    overallCompletionPct: sessions.length
      ? Math.round((sessions.filter((s) => s.posted).length / sessions.length) * 100)
      : 0,
    byCollege,
  };

  const staffAbsent =
    currentStaffLinkId != null && currentStaffLinkId > 0
      ? await checkStaffAbsentOnDate(currentStaffLinkId, date)
      : null;

  return {
    date,
    source: {
      sessions: "academic_portal.ap_class_sessions",
      holidays: "student_database.custom_holidays",
      students: "student_database.students",
    },
    generated,
    scheduled: sessions.filter((s) => !s.posted).length,
    posted: sessions.filter((s) => s.posted).length,
    mySessionsCount: sessions.filter((s) => s.isMySession).length,
    currentStaffLinkId: currentStaffLinkId ?? null,
    staffAbsent,
    abstract,
    data: sessions,
  };
}

async function loadSessionContext(sessionId: number) {
  await ensureAttendanceTopicColumns();
  const rows = await queryAcademic<(SessionListRow & { plan_status?: string })[]>(
    `
    SELECT
      cs.id,
      cs.plan_id,
      p.status AS plan_status,
      cs.session_date,
      cs.day_of_week,
      cs.start_time,
      cs.end_time,
      COALESCE(NULLIF(TRIM(cs.section_name), ''), NULLIF(TRIM(p.section_name), '')) AS section_name,
      cs.college_id,
      p.course_id,
      cs.branch_id,
      p.batch,
      p.year_of_study,
      p.semester_number,
      cs.subject_id,
      cs.subject_code,
      cs.subject_name,
      cs.subject_type_snapshot,
      cs.faculty_staff_link_id,
      sl.display_name AS faculty_name,
      cs.room_label,
      COALESCE(cs.attendance_mandatory, 1) AS attendance_mandatory,
      COALESCE(cs.batch_label, te.batch_label) AS batch_label,
      COALESCE(cs.student_ids, te.student_ids) AS student_ids,
      COALESCE(cs.student_count, te.student_count) AS student_count,
      ts.label AS slot_label,
      p.status AS plan_status,
      cs.status,
      ap.id AS post_id,
      ap.present_count,
      ap.absent_count,
      ap.od_count,
      ap.leave_count,
      ap.lesson_plan_topic_id,
      ap.lesson_plan_topic_name,
      ap.lesson_plan_topic_completion,
      ap.lesson_plan_topic_notes
    FROM ap_class_sessions cs
    INNER JOIN ap_timetable_plans p ON p.id = cs.plan_id
    LEFT JOIN ap_timetable_entries te ON te.id = cs.timetable_entry_id
    LEFT JOIN ap_staff_link sl ON sl.id = cs.faculty_staff_link_id
    LEFT JOIN ap_timing_template_slots ts
      ON ts.id = COALESCE(cs.timing_slot_id, cs.period_slot_id)
    LEFT JOIN ap_attendance_posts ap ON ap.class_session_id = cs.id
    WHERE cs.id = ?
    LIMIT 1
    `,
    [sessionId],
  );

  const primaryRow = rows[0] ?? null;
  if (!primaryRow) return null;

  // If session belongs to a superseded plan and an active published counterpart exists, load the published session instead
  if (primaryRow.plan_status === "superseded" && primaryRow.faculty_staff_link_id && primaryRow.start_time && primaryRow.session_date) {
    const publishedSiblings = await queryAcademic<{ id: number }[]>(
      `
      SELECT cs.id
      FROM ap_class_sessions cs
      INNER JOIN ap_timetable_plans p ON p.id = cs.plan_id
      WHERE cs.session_date = ?
        AND TIME_FORMAT(cs.start_time, '%H:%i') = TIME_FORMAT(?, '%H:%i')
        AND cs.branch_id = ?
        AND cs.faculty_staff_link_id = ?
        AND p.status = 'published'
        AND cs.status <> 'cancelled'
      LIMIT 1
      `,
      [primaryRow.session_date, primaryRow.start_time, primaryRow.branch_id, primaryRow.faculty_staff_link_id],
    );
    if (publishedSiblings[0]?.id && publishedSiblings[0].id !== sessionId) {
      return loadSessionContext(publishedSiblings[0].id);
    }
  }

  return primaryRow;
}

function parseStudentIds(val: unknown): number[] {
  if (!val) return [];
  if (Array.isArray(val)) {
    return val.map((x) => Number(x)).filter((n) => Number.isFinite(n) && n > 0);
  }
  if (typeof val === "string") {
    try {
      const parsed = JSON.parse(val);
      if (Array.isArray(parsed)) {
        return parsed.map((x) => Number(x)).filter((n) => Number.isFinite(n) && n > 0);
      }
    } catch {
      return val
        .split(",")
        .map((x) => Number(x.trim()))
        .filter((n) => Number.isFinite(n) && n > 0);
    }
  }
  return [];
}

async function loadRosterStudents(row: SessionListRow) {
  const explicitStudentIds = parseStudentIds(row.student_ids);

  // If explicit batch student IDs were assigned, query them directly
  if (explicitStudentIds.length > 0) {
    const where = [
      `s.id IN (${explicitStudentIds.map(() => "?").join(",")})`,
      "TRIM(COALESCE(s.student_status, '')) COLLATE utf8mb4_unicode_ci = 'Regular' COLLATE utf8mb4_unicode_ci",
    ];
    return queryStudent<StudentRow[]>(
      `
      SELECT s.id, s.admission_number, s.pin_no, s.student_name, s.course, s.branch, s.current_year, s.current_semester,
             s.student_status,
             CASE WHEN s.student_photo IS NOT NULL AND TRIM(s.student_photo) <> '' THEN 1 ELSE 0 END AS has_photo
      FROM students s
      LEFT JOIN student_sections ss ON ss.student_id = s.id
      WHERE ${where.join(" AND ")}
      GROUP BY s.id, s.admission_number, s.pin_no, s.student_name, s.course, s.branch, s.current_year, s.current_semester, s.student_status
      ORDER BY COALESCE(NULLIF(TRIM(s.pin_no), ''), s.admission_number), s.student_name
      LIMIT 500
      `,
      explicitStudentIds,
    );
  }

  const baseWhere = [
    "s.branch_id = ?",
    "TRIM(COALESCE(s.student_status, '')) COLLATE utf8mb4_unicode_ci = 'Regular' COLLATE utf8mb4_unicode_ci",
  ];
  const baseParams: unknown[] = [row.branch_id];

  if (row.batch) {
    baseWhere.push("TRIM(s.batch) = ?");
    baseParams.push(row.batch);
  }
  if (row.college_id != null) {
    baseWhere.push("s.college_id = ?");
    baseParams.push(row.college_id);
  }
  if (row.course_id != null) {
    baseWhere.push("s.course_id = ?");
    baseParams.push(row.course_id);
  }
  if (row.year_of_study != null) {
    baseWhere.push("s.current_year = ?");
    baseParams.push(row.year_of_study);
  }
  if (row.semester_number != null) {
    baseWhere.push("s.current_semester = ?");
    baseParams.push(row.semester_number);
  }

  const where = [...baseWhere];
  const params = [...baseParams];
  if (row.section_name) {
    const raw = row.section_name.trim();
    const shortSec = raw.replace(/^section\s+/i, "").trim();
    where.push(`
      (TRIM(COALESCE(
        ss.section_name COLLATE utf8mb4_unicode_ci,
        s.section COLLATE utf8mb4_unicode_ci,
        '' COLLATE utf8mb4_unicode_ci
      )) = TRIM(?) COLLATE utf8mb4_unicode_ci
      OR TRIM(COALESCE(
        ss.section_name COLLATE utf8mb4_unicode_ci,
        s.section COLLATE utf8mb4_unicode_ci,
        '' COLLATE utf8mb4_unicode_ci
      )) = TRIM(?) COLLATE utf8mb4_unicode_ci)
    `);
    params.push(raw, shortSec);
  }

  const runRosterQuery = (w: string[], p: unknown[]) =>
    queryStudent<StudentRow[]>(
      `
      SELECT s.id, s.admission_number, s.pin_no, s.student_name, s.course, s.branch, s.current_year, s.current_semester,
             s.student_status,
             CASE WHEN s.student_photo IS NOT NULL AND TRIM(s.student_photo) <> '' THEN 1 ELSE 0 END AS has_photo
      FROM students s
      LEFT JOIN student_sections ss ON ss.student_id = s.id
      WHERE ${w.join(" AND ")}
      GROUP BY s.id, s.admission_number, s.pin_no, s.student_name, s.course, s.branch, s.current_year, s.current_semester, s.student_status
      ORDER BY s.student_name
      LIMIT 500
      `,
      p,
    );

  const students = await runRosterQuery(where, params);
  if (students.length === 0 && row.section_name) {
    // Fallback for single-section cohorts where EMS has no section assigned on any student
    const sectionedRows = await queryStudent<RowDataPacket[]>(
      `
      SELECT 1 AS found
      FROM students s
      LEFT JOIN student_sections ss ON ss.student_id = s.id
      WHERE ${baseWhere.join(" AND ")}
        AND TRIM(COALESCE(
          ss.section_name COLLATE utf8mb4_unicode_ci,
          s.section COLLATE utf8mb4_unicode_ci,
          '' COLLATE utf8mb4_unicode_ci
        )) <> '' COLLATE utf8mb4_unicode_ci
      LIMIT 1
      `,
      baseParams,
    );
    if (sectionedRows.length === 0) {
      return runRosterQuery(baseWhere, baseParams);
    }
  }
  return students;
}

async function findSiblingSessions(row: SessionListRow): Promise<SessionListRow[]> {
  if (!row.faculty_staff_link_id || !row.start_time || !row.session_date) {
    return [row];
  }

  const where = [
    "cs.session_date = ?",
    "TIME_FORMAT(cs.start_time, '%H:%i') = TIME_FORMAT(?, '%H:%i')",
    "TIME_FORMAT(cs.end_time, '%H:%i') = TIME_FORMAT(?, '%H:%i')",
    "cs.faculty_staff_link_id = ?",
    "COALESCE(cs.status, '') NOT IN ('cancelled', 'archived')",
    "p.status = 'published'",
    "COALESCE(p.is_sandbox, 0) = 0",
  ];
  const params: unknown[] = [
    asDate(row.session_date),
    row.start_time,
    row.end_time,
    row.faculty_staff_link_id,
  ];

  if (row.batch_label) {
    where.push("COALESCE(cs.batch_label, te.batch_label, '') = ?");
    params.push(row.batch_label);
  } else {
    where.push("(COALESCE(cs.batch_label, te.batch_label) IS NULL OR COALESCE(cs.batch_label, te.batch_label) = '')");
  }

  if (row.subject_id != null && row.subject_code) {
    where.push("(cs.subject_id = ? OR cs.subject_code = ?)");
    params.push(row.subject_id, row.subject_code);
  } else if (row.subject_id != null) {
    where.push("cs.subject_id = ?");
    params.push(row.subject_id);
  } else if (row.subject_code) {
    where.push("cs.subject_code = ?");
    params.push(row.subject_code);
  }

  const siblings = await queryAcademic<SessionListRow[]>(
    `
    SELECT
      cs.id,
      cs.plan_id,
      cs.session_date,
      DATE_FORMAT(cs.session_date, '%Y-%m-%d') AS session_date_str,
      cs.day_of_week,
      cs.start_time,
      cs.end_time,
      COALESCE(NULLIF(TRIM(cs.section_name), ''), NULLIF(TRIM(p.section_name), '')) AS section_name,
      cs.college_id,
      p.course_id,
      cs.branch_id,
      p.batch,
      p.year_of_study,
      p.semester_number,
      cs.subject_id,
      cs.subject_code,
      cs.subject_name,
      cs.subject_type_snapshot,
      cs.faculty_staff_link_id,
      sl.display_name AS faculty_name,
      cs.room_label,
      COALESCE(cs.attendance_mandatory, 1) AS attendance_mandatory,
      COALESCE(cs.batch_label, te.batch_label) AS batch_label,
      COALESCE(cs.student_ids, te.student_ids) AS student_ids,
      COALESCE(cs.student_count, te.student_count) AS student_count,
      ts.label AS slot_label,
      p.status AS plan_status,
      cs.status,
      ap.id AS post_id,
      ap.present_count,
      ap.absent_count,
      ap.od_count,
      ap.leave_count,
      ap.lesson_plan_topic_id,
      ap.lesson_plan_topic_name,
      ap.lesson_plan_topic_completion,
      ap.lesson_plan_topic_notes
    FROM ap_class_sessions cs
    INNER JOIN ap_timetable_plans p ON p.id = cs.plan_id
    LEFT JOIN ap_timetable_entries te ON te.id = cs.timetable_entry_id
    LEFT JOIN ap_staff_link sl ON sl.id = cs.faculty_staff_link_id
    LEFT JOIN ap_timing_template_slots ts
      ON ts.id = COALESCE(cs.timing_slot_id, cs.period_slot_id)
    LEFT JOIN ap_attendance_posts ap ON ap.class_session_id = cs.id
    WHERE ${where.join(" AND ")}
    ORDER BY cs.section_name ASC, cs.id ASC
    `,
    params,
  );

  const deduped = deduplicateDaySessionsBySlot(siblings);
  if (!deduped.length || !deduped.some((s) => Number(s.id) === Number(row.id))) {
    return [row];
  }
  return deduped;
}

let attendanceTopicColsReady: Promise<void> | null = null;
async function ensureAttendanceTopicColumns(): Promise<void> {
  if (!attendanceTopicColsReady) {
    attendanceTopicColsReady = (async () => {
      for (const ddl of [
        "ALTER TABLE ap_attendance_posts ADD COLUMN lesson_plan_topic_id BIGINT UNSIGNED NULL AFTER edit_reason",
        "ALTER TABLE ap_attendance_posts ADD COLUMN lesson_plan_topic_name VARCHAR(255) NULL AFTER lesson_plan_topic_id",
        "ALTER TABLE ap_attendance_posts ADD COLUMN lesson_plan_topic_completion VARCHAR(32) NULL AFTER lesson_plan_topic_name",
        "ALTER TABLE ap_attendance_posts ADD COLUMN lesson_plan_topic_notes VARCHAR(500) NULL AFTER lesson_plan_topic_completion",
      ]) {
        try {
          await executeAcademic(ddl);
        } catch {
          // Column already exists
        }
      }
    })().catch((err) => {
      attendanceTopicColsReady = null;
      throw err;
    });
  }
  return attendanceTopicColsReady;
}

async function resolveApprovedLessonPlanForSession(row: SessionListRow) {
  await ensureAttendanceTopicColumns();
  if (!row.subject_id || !row.branch_id) return null;

  try {
    const cleanSection = row.section_name?.trim() || null;
    const planRows = await queryAcademic<
      (RowDataPacket & {
        id: number;
        plan_type: string;
        subject_name: string;
      })[]
    >(
      `
      SELECT id, plan_type, subject_name
      FROM ap_lesson_plans
      WHERE status = 'approved'
        AND subject_id = ?
        AND branch_id = ?
        AND (year_of_study IS NULL OR year_of_study = ?)
        AND (semester_number IS NULL OR semester_number = ?)
        AND (section_name IS NULL OR section_name = '' OR (? IS NOT NULL AND LOWER(TRIM(section_name)) = LOWER(TRIM(?))))
      ORDER BY
        CASE WHEN ? IS NOT NULL AND LOWER(TRIM(section_name)) = LOWER(TRIM(?)) THEN 0 ELSE 1 END,
        CASE WHEN ? IS NOT NULL AND faculty_staff_link_id = ? THEN 0 ELSE 1 END,
        id DESC
      LIMIT 1
      `,
      [
        row.subject_id,
        row.branch_id,
        row.year_of_study ?? null,
        row.semester_number ?? null,
        cleanSection,
        cleanSection,
        cleanSection,
        cleanSection,
        row.faculty_staff_link_id ?? null,
        row.faculty_staff_link_id ?? null,
      ],
    );

    const lp = planRows[0];
    if (!lp) return null;

    const topicRows = await queryAcademic<
      (RowDataPacket & {
        id: number;
        unit_number: number;
        unit_title: string;
        topic_order: number;
        topic_name: string;
        slots_count: number;
      })[]
    >(
      `
      SELECT
        t.id,
        u.unit_number,
        u.unit_title,
        t.topic_order,
        t.topic_name,
        t.slots_count
      FROM ap_lesson_plan_topics t
      INNER JOIN ap_lesson_plan_units u ON u.id = t.unit_id
      WHERE t.lesson_plan_id = ?
      ORDER BY u.unit_number ASC, t.topic_order ASC, t.id ASC
      `,
      [lp.id],
    );

    if (topicRows.length === 0) return null;

    const sessionDate = asDate(row.session_date) || todayIso();
    const startTime = asTime(row.start_time) || "00:00:00";

    const priorConds = [
      "cs.subject_id = ?",
      "cs.branch_id = ?",
      "cs.status <> 'cancelled'",
      "(cs.session_date < ? OR (cs.session_date = ? AND COALESCE(cs.start_time, '00:00:00') < ?))",
    ];
    const priorParams: unknown[] = [
      row.subject_id,
      row.branch_id,
      sessionDate,
      sessionDate,
      startTime,
    ];
    if (row.year_of_study != null) {
      priorConds.push("(p.year_of_study IS NULL OR p.year_of_study = ?)");
      priorParams.push(row.year_of_study);
    }
    if (row.semester_number != null) {
      priorConds.push("(p.semester_number IS NULL OR p.semester_number = ?)");
      priorParams.push(row.semester_number);
    }
    if (cleanSection) {
      priorConds.push("(cs.section_name IS NULL OR cs.section_name = '' OR LOWER(TRIM(cs.section_name)) = LOWER(TRIM(?)))");
      priorParams.push(cleanSection);
    }

    const [priorRows, savedRows] = await Promise.all([
      queryAcademic<(RowDataPacket & { cnt: number })[]>(
        `
        SELECT COUNT(DISTINCT cs.id) AS cnt
        FROM ap_attendance_posts ap
        INNER JOIN ap_class_sessions cs ON cs.id = ap.class_session_id
        INNER JOIN ap_timetable_plans p ON p.id = cs.plan_id
        WHERE ${priorConds.join(" AND ")}
        `,
        priorParams,
      ),
      row.post_id
        ? queryAcademic<
            (RowDataPacket & {
              lesson_plan_topic_id: number | null;
              lesson_plan_topic_name: string | null;
              lesson_plan_topic_completion: string | null;
              lesson_plan_topic_notes: string | null;
            })[]
          >(
            `SELECT lesson_plan_topic_id, lesson_plan_topic_name, lesson_plan_topic_completion, lesson_plan_topic_notes FROM ap_attendance_posts WHERE id = ? LIMIT 1`,
            [row.post_id],
          )
        : Promise.resolve([]),
    ]);

    const priorCount = Number(priorRows[0]?.cnt ?? 0);
    const targetSlotIndex = priorCount + 1;

    const topics = topicRows.map((t) => ({
      id: Number(t.id),
      unitNumber: Number(t.unit_number),
      unitTitle: String(t.unit_title),
      topicOrder: Number(t.topic_order),
      topicName: String(t.topic_name),
      slotsCount: Math.max(1, Math.round(Number(t.slots_count || 1))),
    }));

    let cumulative = 0;
    let suggestedTopic = {
      topicId: topics[topics.length - 1]!.id,
      unitNumber: topics[topics.length - 1]!.unitNumber,
      unitTitle: topics[topics.length - 1]!.unitTitle,
      topicOrder: topics[topics.length - 1]!.topicOrder,
      topicName: topics[topics.length - 1]!.topicName,
      slotInTopic: topics[topics.length - 1]!.slotsCount,
      slotsCount: topics[topics.length - 1]!.slotsCount,
      overallSlotNumber: targetSlotIndex,
      exceededPlan: true,
    };

    for (const t of topics) {
      if (targetSlotIndex <= cumulative + t.slotsCount) {
        suggestedTopic = {
          topicId: t.id,
          unitNumber: t.unitNumber,
          unitTitle: t.unitTitle,
          topicOrder: t.topicOrder,
          topicName: t.topicName,
          slotInTopic: targetSlotIndex - cumulative,
          slotsCount: t.slotsCount,
          overallSlotNumber: targetSlotIndex,
          exceededPlan: false,
        };
        break;
      }
      cumulative += t.slotsCount;
    }

    const saved = savedRows[0];
    const savedTopic =
      saved && (saved.lesson_plan_topic_id || saved.lesson_plan_topic_name)
        ? {
            topicId: saved.lesson_plan_topic_id ? Number(saved.lesson_plan_topic_id) : null,
            topicName: saved.lesson_plan_topic_name ?? null,
            completion: saved.lesson_plan_topic_completion ?? null,
            notes: saved.lesson_plan_topic_notes ?? null,
          }
        : null;

    return {
      id: Number(lp.id),
      planType: String(lp.plan_type),
      subjectName: String(lp.subject_name),
      suggestedTopic,
      savedTopic,
      topics,
    };
  } catch {
    return null;
  }
}

export async function getAttendanceSession(
  sessionId: number,
  options?: { checkStaffLinkId?: number | null },
) {
  const row = await loadSessionContext(sessionId);
  if (!row) {
    throw Object.assign(new Error("Class session not found"), { status: 404 });
  }
  if (row.status === "cancelled") {
    throw Object.assign(new Error("This class session is cancelled"), { status: 400 });
  }
  if (Number((row as { attendance_mandatory?: number }).attendance_mandatory ?? 1) === 0) {
    throw Object.assign(
      new Error("Attendance posting is not required for this subject."),
      { status: 400 },
    );
  }

  const date = asDate(row.session_date)!;
  const holidays = await listCustomHolidays({
    startDate: date,
    endDate: date,
    scope: holidayScopeFromRow(row),
  });
  if (holidays.length > 0 || row.status === "holiday") {
    throw Object.assign(
      new Error(
        `Cannot post attendance: ${date} is a declared holiday (${holidays[0]?.title ?? "holiday"})`,
      ),
      { status: 400 },
    );
  }

  const siblingRows = await findSiblingSessions(row);

  if (siblingRows.length <= 1) {
    const [students, marks, lessonPlan] = await Promise.all([
      loadRosterStudents(row),
      row.post_id
        ? queryAcademic<
            (RowDataPacket & {
              student_db_id: number;
              status: AttendanceMark;
              remarks: string | null;
            })[]
          >(
            `SELECT student_db_id, status, remarks FROM ap_attendance_post_students WHERE attendance_post_id = ?`,
            [row.post_id],
          )
        : Promise.resolve([]),
      resolveApprovedLessonPlanForSession(row),
    ]);

    const markByStudent = new Map(marks.map((m) => [Number(m.student_db_id), m]));
    const mapped = mapSessionCard(row, false);

    return {
      session: {
        ...mapped,
        sessionIds: [Number(row.id)],
        sections: row.section_name ? [row.section_name] : [],
        time: [mapped.startTime, mapped.endTime].filter(Boolean).join(" – ") || "—",
        studentCount: students.length,
      },
      posted: Boolean(row.post_id),
      lessonPlan,
      students: students.map((student) => {
        const existing = markByStudent.get(Number(student.id));
        return {
          id: String(student.id),
          studentDbId: Number(student.id),
          name: student.student_name ?? "Unknown",
          admissionNo: student.admission_number,
          pinNo: student.pin_no ?? null,
          studentStatus: student.student_status ?? "Regular",
          course: student.course ?? null,
          branch: student.branch ?? null,
          year: student.current_year ?? null,
          semester: student.current_semester ?? null,
          section: row.section_name ?? null,
          sessionId: Number(row.id),
          hasPhoto: Boolean(student.has_photo),
          status: normalizePostingMark(existing?.status),
          remarks: existing?.remarks ?? null,
        };
      }),
    };
  }

  // Merged sibling sessions
  const postIds = siblingRows.map((r) => r.post_id).filter((id): id is number => id != null);
  let marksByPost: (RowDataPacket & {
    attendance_post_id: number;
    student_db_id: number;
    status: AttendanceMark;
    remarks: string | null;
  })[] = [];

  if (postIds.length > 0) {
    marksByPost = await queryAcademic<typeof marksByPost>(
      `SELECT attendance_post_id, student_db_id, status, remarks
       FROM ap_attendance_post_students
       WHERE attendance_post_id IN (${postIds.map(() => "?").join(",")})`,
      postIds,
    );
  }

  const marksMap = new Map<string, { status: AttendanceMark; remarks: string | null }>();
  for (const m of marksByPost) {
    marksMap.set(`${m.attendance_post_id}_${m.student_db_id}`, m);
  }

  const allMergedStudents: Array<{
    student: StudentRow;
    section: string | null;
    sessionId: number;
    existingMark?: { status: AttendanceMark; remarks: string | null };
  }> = [];

  const seenStudentIds = new Set<number>();

  for (const sib of siblingRows) {
    const sibStudents = await loadRosterStudents(sib);
    for (const s of sibStudents) {
      if (seenStudentIds.has(Number(s.id))) continue;
      seenStudentIds.add(Number(s.id));
      const existing = sib.post_id
        ? marksMap.get(`${sib.post_id}_${s.id}`)
        : undefined;
      allMergedStudents.push({
        student: s,
        section: sib.section_name,
        sessionId: Number(sib.id),
        existingMark: existing,
      });
    }
  }

  allMergedStudents.sort((a, b) => {
    const aKey = a.student.pin_no?.trim() || a.student.admission_number;
    const bKey = b.student.pin_no?.trim() || b.student.admission_number;
    return aKey.localeCompare(bKey, undefined, { numeric: true, sensitivity: "base" });
  });

  const branchIds = Array.from(
    new Set(siblingRows.map((s) => Number(s.branch_id)).filter((id) => id > 0)),
  );
  const branchRows =
    branchIds.length > 0
      ? await queryStudent<(RowDataPacket & { id: number; name: string; code: string | null })[]>(
          `SELECT id, name, code FROM course_branches WHERE id IN (${branchIds.map(() => "?").join(",")})`,
          branchIds,
        )
      : [];
  const branchMap = new Map(
    branchRows.map((b) => [Number(b.id), (b.code && b.code.trim()) || b.name]),
  );

  const cohorts = siblingRows.map((s) => {
    const bName = branchMap.get(Number(s.branch_id)) ?? `Branch #${s.branch_id}`;
    const sec = s.section_name ? String(s.section_name).trim() : null;
    const cleanSec = sec ? sec.replace(/^section\s+/i, "").trim() : null;
    return {
      sessionId: Number(s.id),
      branchId: Number(s.branch_id),
      branchName: bName,
      section: sec,
      label: cleanSec ? `${bName} · Sec ${cleanSec}` : bName,
    };
  });

  const primaryMapped = mapSessionCard(row, false);
  const rawSections = siblingRows.map((s) => s.section_name).filter(Boolean) as string[];
  const uniqueSections = Array.from(new Set(rawSections));
  const combinedSection = uniqueSections.join(", ") || primaryMapped.section;
  const allPosted = siblingRows.every((s) => Boolean(s.post_id));

  const rooms = Array.from(new Set(siblingRows.map((s) => s.room_label).filter(Boolean))) as string[];
  const roomLabel = rooms.join(", ") || primaryMapped.roomLabel;

  const sessionDateStr = primaryMapped.date || asDate(row.session_date) || todayIso();
  const [staffAbsent, lessonPlan] = await Promise.all([
    options?.checkStaffLinkId != null && options.checkStaffLinkId > 0
      ? checkStaffAbsentOnDate(options.checkStaffLinkId, sessionDateStr)
      : Promise.resolve(null),
    resolveApprovedLessonPlanForSession(row),
  ]);

  return {
    session: {
      ...primaryMapped,
      id: Number(row.id),
      sessionIds: siblingRows.map((s) => Number(s.id)),
      branchName: Array.from(new Set(cohorts.map((c) => c.label))).join(" + "),
      cohorts,
      section: cohorts.length > 1 && new Set(cohorts.map((c) => c.branchId)).size > 1 ? null : combinedSection,
      sections: uniqueSections,
      roomLabel,
      batchLabel: row.batch_label ?? null,
      time: [primaryMapped.startTime, primaryMapped.endTime].filter(Boolean).join(" – ") || "—",
      studentCount: allMergedStudents.length,
      posted: allPosted,
    },
    posted: allPosted,
    staffAbsent,
    lessonPlan,
    students: allMergedStudents.map((item) => ({
      id: String(item.student.id),
      studentDbId: Number(item.student.id),
      name: item.student.student_name ?? "Unknown",
      admissionNo: item.student.admission_number,
      pinNo: item.student.pin_no ?? null,
      studentStatus: item.student.student_status ?? "Regular",
      course: item.student.course ?? null,
      branch: item.student.branch ?? null,
      year: item.student.current_year ?? null,
      semester: item.student.current_semester ?? null,
      section: item.section ?? null,
      sessionId: item.sessionId,
      hasPhoto: Boolean(item.student.has_photo),
      status: normalizePostingMark(item.existingMark?.status),
      remarks: item.existingMark?.remarks ?? null,
    })),
  };
}

export async function postAttendance(
  sessionId: number,
  input: {
    students: Array<{
      studentDbId: number;
      admissionNumber?: string;
      status: AttendanceMark;
      remarks?: string | null;
    }>;
    editReason?: string | null;
    lessonPlanTopicId?: number | null;
    lessonPlanTopicName?: string | null;
    lessonPlanTopicCompletion?: string | null;
    lessonPlanTopicNotes?: string | null;
    /** Authenticated Academic Portal user id. Falls back to system user only when omitted (jobs). */
    postedByUserId?: number | null;
    /** When set, only the assigned faculty may post this session. */
    requiredFacultyStaffLinkId?: number | null;
  },
) {
  await ensureAttendanceTopicColumns();
  const row = await loadSessionContext(sessionId);
  if (!row) {
    throw Object.assign(new Error("Class session not found"), { status: 404 });
  }
  if (
    input.requiredFacultyStaffLinkId != null &&
    Number(row.faculty_staff_link_id) !== Number(input.requiredFacultyStaffLinkId)
  ) {
    throw Object.assign(
      new Error("You can only post attendance for your own assigned classes"),
      { status: 403 },
    );
  }
  if (row.status === "cancelled") {
    throw Object.assign(new Error("This class session is cancelled"), { status: 400 });
  }
  if (Number((row as { attendance_mandatory?: number }).attendance_mandatory ?? 1) === 0) {
    throw Object.assign(
      new Error("Attendance posting is not required for this subject."),
      { status: 400 },
    );
  }

  const date = asDate(row.session_date)!;
  const today = todayIso();
  if (date > today) {
    throw Object.assign(
      new Error(`Cannot post attendance for future dates (${date}).`),
      { status: 400 },
    );
  }
  const slotStartTime = asTime(row.start_time);
  if (date === today && !row.post_id && slotStartTime) {
    const normalizedStart = slotStartTime.length === 5 ? `${slotStartTime}:00` : slotStartTime;
    const nowTime = currentTimeIst();
    if (nowTime < normalizedStart) {
      throw Object.assign(
        new Error(
          `Cannot post attendance before the period starts (starts at ${formatTime12(normalizedStart)}).`,
        ),
        { status: 400 },
      );
    }
  }
  const holidays = await listCustomHolidays({
    startDate: date,
    endDate: date,
    scope: holidayScopeFromRow(row),
  });
  if (holidays.length > 0 || row.status === "holiday") {
    throw Object.assign(
      new Error(`Cannot post attendance on a declared holiday (${date})`),
      { status: 400 },
    );
  }

  if (!input.students?.length) {
    throw Object.assign(new Error("Student marks are required"), { status: 400 });
  }

  const siblingRows = await findSiblingSessions(row);

  const allAlreadyPosted = siblingRows.every((s) => Boolean(s.post_id));
  if (allAlreadyPosted && !input.editReason?.trim()) {
    throw Object.assign(
      new Error("Attendance already posted. Provide editReason to update."),
      { status: 409 },
    );
  }

  const posterUserId =
    input.postedByUserId != null && Number.isFinite(Number(input.postedByUserId))
      ? Number(input.postedByUserId)
      : await ensurePosterUserId();
  const staffLinkId =
    row.faculty_staff_link_id ??
    (await ensureStaffLink({
      hrmsEmployeeId: "academic-portal-unassigned",
      displayName: "Unassigned faculty",
    }));

  const inputStudentMap = new Map(input.students.map((s) => [Number(s.studentDbId), s]));

  let totalPresent = 0;
  let totalAbsent = 0;
  let totalOd = 0;
  let totalLeave = 0;
  let totalSubmittedMarks = 0;
  const postIds: number[] = [];

  await withAcademicTransaction(async (conn) => {
    for (const sib of siblingRows) {
      const sibRoster = await loadRosterStudents(sib);
      const sibMarks: Array<{
        studentDbId: number;
        admissionNumber: string;
        status: AttendanceMark;
        remarks: string | null;
      }> = [];

      for (const st of sibRoster) {
        const submitted = inputStudentMap.get(Number(st.id));
        if (submitted) {
          if (!POSTING_MARKS.includes(submitted.status)) {
            throw Object.assign(
              new Error(`Invalid status: ${submitted.status}. Only present or absent are allowed.`),
              { status: 400 },
            );
          }
          sibMarks.push({
            studentDbId: Number(st.id),
            admissionNumber: st.admission_number,
            status: submitted.status,
            remarks: submitted.remarks ?? null,
          });
        }
      }

      if (sibMarks.length === 0 && sibRoster.length > 0 && siblingRows.length === 1) {
        throw Object.assign(new Error("Student marks are required"), { status: 400 });
      }

      const present = sibMarks.filter((m) => m.status === "present").length;
      const absent = sibMarks.filter((m) => m.status === "absent").length;
      const od = sibMarks.filter((m) => m.status === "od").length;
      const leave = sibMarks.filter((m) => m.status === "leave").length;

      totalPresent += present;
      totalAbsent += absent;
      totalOd += od;
      totalLeave += leave;
      totalSubmittedMarks += sibMarks.length;

      let id = sib.post_id ? Number(sib.post_id) : null;
      const effectiveEditReason = input.editReason?.trim() || (sib.post_id ? "Combined section attendance sync" : null);

      const topicId = input.lessonPlanTopicId != null && Number.isFinite(Number(input.lessonPlanTopicId))
        ? Number(input.lessonPlanTopicId)
        : null;
      const topicName = input.lessonPlanTopicName?.trim() || null;
      const topicCompletion = input.lessonPlanTopicCompletion?.trim() || null;
      const topicNotes = input.lessonPlanTopicNotes?.trim() || null;

      if (!id) {
        const [insertResult] = await conn.execute(
          `
          INSERT INTO ap_attendance_posts
            (class_session_id, posted_by_user_id, posted_by_staff_link_id, posted_at,
             present_count, absent_count, od_count, leave_count, is_locked,
             lesson_plan_topic_id, lesson_plan_topic_name, lesson_plan_topic_completion, lesson_plan_topic_notes)
          VALUES (?, ?, ?, NOW(), ?, ?, ?, ?, 1, ?, ?, ?, ?)
          `,
          [Number(sib.id), posterUserId, staffLinkId, present, absent, od, leave, topicId, topicName, topicCompletion, topicNotes],
        );
        id = Number((insertResult as { insertId: number }).insertId);
      } else {
        await conn.execute(
          `
          UPDATE ap_attendance_posts
          SET present_count = ?, absent_count = ?, od_count = ?, leave_count = ?,
              edit_reason = ?, posted_at = NOW(), posted_by_user_id = ?,
              posted_by_staff_link_id = ?,
              lesson_plan_topic_id = COALESCE(?, lesson_plan_topic_id),
              lesson_plan_topic_name = COALESCE(?, lesson_plan_topic_name),
              lesson_plan_topic_completion = COALESCE(?, lesson_plan_topic_completion),
              lesson_plan_topic_notes = COALESCE(?, lesson_plan_topic_notes)
          WHERE id = ?
          `,
          [present, absent, od, leave, effectiveEditReason, posterUserId, staffLinkId, topicId, topicName, topicCompletion, topicNotes, id],
        );
        await conn.execute(
          `DELETE FROM ap_attendance_post_students WHERE attendance_post_id = ?`,
          [id],
        );
      }

      for (const mark of sibMarks) {
        await conn.execute(
          `
          INSERT INTO ap_attendance_post_students
            (attendance_post_id, student_db_id, admission_number, status, remarks)
          VALUES (?, ?, ?, ?, ?)
          `,
          [id, mark.studentDbId, mark.admissionNumber, mark.status, mark.remarks],
        );
      }

      await conn.execute(
        `UPDATE ap_class_sessions SET status = 'posted' WHERE id = ?`,
        [Number(sib.id)],
      );

      postIds.push(id);
    }
  });

  return {
    postId: postIds[0] ?? 0,
    postIds,
    classSessionId: sessionId,
    sessionIds: siblingRows.map((s) => Number(s.id)),
    present: totalPresent,
    absent: totalAbsent,
    od: totalOd,
    leave: totalLeave,
    total: totalSubmittedMarks,
  };
}

export async function getAttendanceAnalytics(filters: {
  collegeId?: number;
  collegeIds?: number[];
  courseId?: number;
  branchId?: number;
  branchIds?: number[];
  section?: string;
  studentStatus?: string;
  studentType?: string;
} = {}) {
  const where = ["cs.session_date >= DATE_SUB(CURDATE(), INTERVAL 90 DAY)"];
  const params: unknown[] = [];
  if (filters.collegeId) {
    where.push("cs.college_id = ?");
    params.push(filters.collegeId);
  } else if (filters.collegeIds?.length) {
    where.push(`cs.college_id IN (${filters.collegeIds.map(() => "?").join(",")})`);
    params.push(...filters.collegeIds);
  }
  if (filters.courseId) {
    where.push("p.course_id = ?");
    params.push(filters.courseId);
  }
  if (filters.branchId) {
    where.push("cs.branch_id = ?");
    params.push(filters.branchId);
  } else if (filters.branchIds?.length) {
    where.push(`cs.branch_id IN (${filters.branchIds.map(() => "?").join(",")})`);
    params.push(...filters.branchIds);
  }
  if (filters.section) {
    where.push("cs.section_name = ?");
    params.push(filters.section);
  }

  const fromSql = `
    FROM ap_attendance_post_students aps
    INNER JOIN ap_attendance_posts ap ON ap.id = aps.attendance_post_id
    INNER JOIN ap_class_sessions cs ON cs.id = ap.class_session_id
    INNER JOIN ap_timetable_plans p ON p.id = cs.plan_id
    WHERE ${where.join(" AND ")}
  `;

  const todayWhere = ["cs.status NOT IN ('cancelled','holiday')"];
  const todayParams: unknown[] = [];
  if (filters.collegeId) {
    todayWhere.push("cs.college_id = ?");
    todayParams.push(filters.collegeId);
  } else if (filters.collegeIds?.length) {
    todayWhere.push(`cs.college_id IN (${filters.collegeIds.map(() => "?").join(",")})`);
    todayParams.push(...filters.collegeIds);
  }
  if (filters.courseId) {
    todayWhere.push("p.course_id = ?");
    todayParams.push(filters.courseId);
  }
  if (filters.branchId) {
    todayWhere.push("cs.branch_id = ?");
    todayParams.push(filters.branchId);
  } else if (filters.branchIds?.length) {
    todayWhere.push(`cs.branch_id IN (${filters.branchIds.map(() => "?").join(",")})`);
    todayParams.push(...filters.branchIds);
  }
  if (filters.section) {
    todayWhere.push("cs.section_name = ?");
    todayParams.push(filters.section);
  }

  const [overallRows, bandRows, sectionRows, pendingRows] = await Promise.all([
    queryAcademic<(RowDataPacket & { avg_pct: number | null })[]>(
      `
      SELECT ROUND(
        SUM(CASE WHEN aps.status = 'present' THEN 1 ELSE 0 END) * 100.0 /
        NULLIF(SUM(CASE WHEN aps.status IN ('present','absent') THEN 1 ELSE 0 END), 0),
        1
      ) AS avg_pct
      ${fromSql}
      `,
      params,
    ),
    queryAcademic<(RowDataPacket & { band: string; total: number })[]>(
      `
      SELECT band, COUNT(*) AS total FROM (
        SELECT
          CASE
            WHEN pct >= 90 THEN '90%+'
            WHEN pct >= 75 THEN '75–89%'
            ELSE 'Below 75%'
          END AS band
        FROM (
          SELECT
            aps.student_db_id,
            SUM(CASE WHEN aps.status = 'present' THEN 1 ELSE 0 END) * 100.0 /
            NULLIF(SUM(CASE WHEN aps.status IN ('present','absent') THEN 1 ELSE 0 END), 0) AS pct
          ${fromSql}
          GROUP BY aps.student_db_id
        ) t
      ) bands
      GROUP BY band
      `,
      params,
    ),
    queryAcademic<
      (RowDataPacket & { section_name: string | null; avg_pct: number | null })[]
    >(
      `
      SELECT
        cs.section_name,
        ROUND(
          SUM(CASE WHEN aps.status = 'present' THEN 1 ELSE 0 END) * 100.0 /
          NULLIF(SUM(CASE WHEN aps.status IN ('present','absent') THEN 1 ELSE 0 END), 0),
          1
        ) AS avg_pct
      ${fromSql}
      GROUP BY cs.section_name
      ORDER BY avg_pct ASC
      LIMIT 12
      `,
      params,
    ),
    queryAcademic<(RowDataPacket & { pending: number; posted: number; scheduled: number })[]>(
      `
      SELECT
        SUM(CASE WHEN cs.session_date = CURDATE() AND cs.status IN ('scheduled','posted') THEN 1 ELSE 0 END) AS scheduled,
        SUM(CASE WHEN cs.session_date = CURDATE() AND ap.id IS NOT NULL THEN 1 ELSE 0 END) AS posted,
        SUM(CASE WHEN cs.session_date = CURDATE() AND ap.id IS NULL AND cs.status = 'scheduled' THEN 1 ELSE 0 END) AS pending
      FROM ap_class_sessions cs
      INNER JOIN ap_timetable_plans p ON p.id = cs.plan_id
      LEFT JOIN ap_attendance_posts ap ON ap.class_session_id = cs.id
      WHERE ${todayWhere.join(" AND ")}
      `,
      todayParams,
    ),
  ]);

  const below = bandRows.find((row) => row.band === "Below 75%")?.total ?? 0;

  return {
    overallAttendance: Number(overallRows[0]?.avg_pct ?? 0),
    studentsBelowThreshold: Number(below),
    bands: bandRows.map((row) => ({
      label: row.band,
      total: Number(row.total),
    })),
    sections: sectionRows.map((row) => ({
      section: row.section_name ?? "—",
      attendance: Number(row.avg_pct ?? 0),
    })),
    today: {
      scheduled: Number(pendingRows[0]?.scheduled ?? 0),
      posted: Number(pendingRows[0]?.posted ?? 0),
      pending: Number(pendingRows[0]?.pending ?? 0),
    },
    source: "academic_portal.ap_attendance_posts (class sessions, last 90 days)",
  };
}

export async function loadScopeStudents(filters: {
  collegeId?: number;
  collegeIds?: number[];
  courseId?: number;
  branchId?: number;
  branchIds?: number[];
  batch?: string;
  year?: number;
  semester?: number;
  section?: string;
  studentStatus?: string;
  studentType?: string;
}) {
  const statusToFilter = (filters.studentStatus || filters.studentType || "Regular").trim();
  const where: string[] = [];
  const params: unknown[] = [];

  if (statusToFilter && statusToFilter.toLowerCase() !== "all") {
    where.push("TRIM(COALESCE(s.student_status, '')) COLLATE utf8mb4_unicode_ci = ? COLLATE utf8mb4_unicode_ci");
    params.push(statusToFilter);
  } else {
    where.push(`(s.student_status IS NULL OR (
      LOWER(TRIM(s.student_status)) NOT IN ('relieved', 'discontinued', 'inactive', 'cancelled', 'admission cancelled')
      AND LOWER(s.student_status) NOT LIKE '%cancel%'
    ))`);
  }

  if (filters.branchId) {
    where.push("s.branch_id = ?");
    params.push(filters.branchId);
  } else if (filters.branchIds?.length) {
    where.push(`s.branch_id IN (${filters.branchIds.map(() => "?").join(",")})`);
    params.push(...filters.branchIds);
  }
  if (filters.collegeId) {
    where.push("s.college_id = ?");
    params.push(filters.collegeId);
  } else if (filters.collegeIds?.length) {
    where.push(`s.college_id IN (${filters.collegeIds.map(() => "?").join(",")})`);
    params.push(...filters.collegeIds);
  }
  if (filters.courseId) {
    where.push("s.course_id = ?");
    params.push(filters.courseId);
  }
  if (filters.batch) {
    where.push("TRIM(s.batch) = ?");
    params.push(filters.batch);
  } else {
    if (filters.year != null) {
      where.push("s.current_year = ?");
      params.push(filters.year);
    }
    if (filters.semester != null) {
      where.push("s.current_semester = ?");
      params.push(filters.semester);
    }
  }
  if (filters.section) {
    where.push(`
      TRIM(COALESCE(
        ss.section_name COLLATE utf8mb4_unicode_ci,
        s.section COLLATE utf8mb4_unicode_ci,
        '' COLLATE utf8mb4_unicode_ci
      )) = TRIM(?) COLLATE utf8mb4_unicode_ci
    `);
    params.push(filters.section);
  }

  return queryStudent<StudentRow[]>(
    `
    SELECT s.id, s.admission_number, s.pin_no, s.student_name, s.course, s.branch, s.current_year, s.current_semester,
           s.student_status,
           s.stud_type,
           CASE WHEN s.student_photo IS NOT NULL AND TRIM(s.student_photo) <> '' THEN 1 ELSE 0 END AS has_photo
    FROM students s
    LEFT JOIN student_sections ss ON ss.student_id = s.id
    WHERE ${where.join(" AND ")}
    GROUP BY s.id, s.admission_number, s.pin_no, s.student_name, s.course, s.branch, s.current_year, s.current_semester, s.student_status, s.stud_type
    ORDER BY COALESCE(NULLIF(TRIM(s.pin_no), ''), s.admission_number), s.student_name
    LIMIT 1000
    `,
    params,
  );
}

export type DailyAttendanceAnalyticsResult = {
  date: string;
  section: string | null;
  availableSections: string[];
  slots: Array<{
    sessionId: number;
    slotLabel: string;
    startTime: string;
    endTime: string;
    time: string;
    subjectId: number | null;
    subjectCode: string | null;
    subjectName: string | null;
    facultyName: string | null;
    roomLabel: string | null;
    status: string;
    posted: boolean;
    postId: number | null;
    presentCount: number;
    absentCount: number;
    odCount: number;
    leaveCount: number;
  }>;
  students: Array<{
    id: string;
    studentDbId: number;
    name: string;
    pinNo: string | null;
    admissionNo: string;
    course: string | null;
    branch: string | null;
    year: number | null;
    semester: number | null;
    studentStatus?: string | null;
    studentType?: string | null;
    hasPhoto: boolean;
    slots: Record<
      number,
      {
        sessionId: number;
        status: AttendanceMark | "pending" | "unposted";
        remarks: string | null;
      }
    >;
    totalPresent: number;
    totalAbsent: number;
    totalOd: number;
    totalLeave: number;
    totalConducted: number;
    totalSlots: number;
    percentage: number | null;
  }>;
  summary: {
    totalStudents: number;
    totalSlots: number;
    postedSlots: number;
    pendingSlots: number;
    totalPresentMarks: number;
    totalAbsentMarks: number;
    avgAttendancePct: number;
  };
};

export async function checkStaffAbsentOnDate(
  staffLinkId: number,
  dateStr: string,
): Promise<{ absent: boolean; label: string | null }> {
  if (!staffLinkId || !dateStr || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
    return { absent: false, label: null };
  }
  if (isSunday(dateStr)) {
    return { absent: false, label: null };
  }
  try {
    const [customHolidays, publicHolidaysRes] = await Promise.all([
      listCustomHolidays({ startDate: dateStr, endDate: dateStr }).catch(() => []),
      listPublicHolidays({ startDate: dateStr, endDate: dateStr }).catch(() => ({ holidays: [] })),
    ]);
    if (customHolidays.length > 0 || (publicHolidaysRes.holidays ?? []).length > 0) {
      return { absent: false, label: null };
    }

    const staffRows = await queryAcademic<(RowDataPacket & { hrms_employee_id: string | null })[]>(
      `SELECT hrms_employee_id FROM ap_staff_link WHERE id = ? LIMIT 1`,
      [staffLinkId],
    );
    const empNo = staffRows[0]?.hrms_employee_id?.trim();
    if (!empNo) return { absent: false, label: null };

    const hrmsDb = await getHrmsDb().catch(() => null);
    if (!hrmsDb) return { absent: false, label: null };

    const dayStart = new Date(`${dateStr}T00:00:00+05:30`);
    const dayEnd = new Date(`${dateStr}T23:59:59.999+05:30`);

    const [hrmsHoliday, leaves, ods, rawLogs, dailies] = await Promise.all([
      hrmsDb
        .collection("holidays")
        .findOne({
          $or: [
            { date: dateStr },
            { date: { $gte: dayStart, $lte: dayEnd } },
          ],
        })
        .catch(() => null),
      hrmsDb
        .collection("leaves")
        .find({
          emp_no: empNo,
          status: { $nin: ["rejected", "cancelled"] },
          $or: [
            { fromDate: { $lte: dayEnd }, toDate: { $gte: dayStart } },
            { fromDate: { $lte: dateStr }, toDate: { $gte: dateStr } },
          ],
        })
        .project({ leaveType: 1 })
        .toArray()
        .catch(() => []),
      hrmsDb
        .collection("ods")
        .find({
          emp_no: empNo,
          status: { $nin: ["rejected", "cancelled"] },
          $or: [
            { fromDate: { $lte: dayEnd }, toDate: { $gte: dayStart } },
            { fromDate: { $lte: dateStr }, toDate: { $gte: dateStr } },
          ],
        })
        .project({ _id: 1 })
        .toArray()
        .catch(() => []),
      hrmsDb
        .collection("attendancerawlogs")
        .find({
          $or: [{ employeeNumber: empNo }, { emp_no: empNo }],
          $and: [
            {
              $or: [
                { timestamp: { $gte: dayStart, $lte: dayEnd } },
                { date: { $gte: dayStart, $lte: dayEnd } },
                { date: dateStr },
              ],
            },
          ],
        })
        .project({ _id: 1 })
        .limit(1)
        .toArray()
        .catch(() => []),
      hrmsDb
        .collection("attendancedailies")
        .find({
          $or: [{ emp_no: empNo }, { employeeNumber: empNo }],
          $and: [
            {
              $or: [
                { date: dateStr },
                { date: { $gte: dayStart, $lte: dayEnd } },
              ],
            },
          ],
        })
        .project({ status: 1, shifts: 1, odHours: 1 })
        .toArray()
        .catch(() => []),
    ]);

    if (hrmsHoliday) return { absent: false, label: null };

    for (const dl of dailies) {
      const st = String(dl.status || "").trim().toLowerCase();
      const shifts = Array.isArray(dl.shifts) ? dl.shifts : [];
      const hasInTime = shifts.some((s: { inTime?: unknown }) => s?.inTime != null);
      if (
        ["h", "holiday", "wo", "week_off", "weekoff", "week off"].includes(st) ||
        shifts.some((s: { status?: unknown }) =>
          ["h", "holiday", "wo", "week_off", "weekoff", "week off"].includes(
            String(s?.status || "").trim().toLowerCase(),
          ),
        )
      ) {
        return { absent: false, label: null };
      }
      if (
        hasInTime ||
        ["present", "p", "pd", "partial", "half_day", "od"].includes(st) ||
        Number(dl.odHours || 0) > 0
      ) {
        return { absent: false, label: null };
      }
    }

    if (rawLogs.length > 0 || ods.length > 0) {
      return { absent: false, label: null };
    }

    if (leaves.length > 0) {
      const lt = leaves[0]?.leaveType ? `Leave (${leaves[0].leaveType})` : "On Leave";
      return { absent: true, label: lt };
    }

    return { absent: true, label: "No Thumb (Absent)" };
  } catch {
    return { absent: false, label: null };
  }
}

export type MonthDayStatus = {
  date: string;
  total: number;
  posted: number;
  status: "completed" | "partial" | "not_started" | "holiday" | "staff_absent";
  label?: string;
};

export async function getAttendanceMonthStatus(filters: {
  month?: string;
  collegeId?: number;
  collegeIds?: number[];
  courseId?: number;
  branchId?: number;
  branchIds?: number[];
  batch?: string;
  year?: number;
  semester?: number;
  academicYear?: string;
  facultyStaffLinkId?: number;
}): Promise<{ month: string; days: Record<string, MonthDayStatus> }> {
  const today = todayIso();
  const monthStr =
    filters.month && /^\d{4}-\d{2}$/.test(filters.month)
      ? filters.month
      : today.slice(0, 7);

  const [yNum, mNum] = monthStr.split("-").map(Number);
  const startDate = `${monthStr}-01`;
  const lastDay = new Date(yNum, mNum, 0).getDate();
  const endOfMonth = `${monthStr}-${String(lastDay).padStart(2, "0")}`;
  const endDate = endOfMonth < today ? endOfMonth : today;

  if (startDate > endDate) {
    return { month: monthStr, days: {} };
  }

  const where = [
    "cs.session_date >= ?",
    "cs.session_date <= ?",
    "COALESCE(cs.status, '') NOT IN ('cancelled', 'archived')",
    "((p.status = 'published' AND COALESCE(p.is_sandbox, 0) = 0) OR ap.id IS NOT NULL)",
  ];
  const params: unknown[] = [startDate, endDate];

  if (filters.facultyStaffLinkId != null) {
    where.push("cs.faculty_staff_link_id = ?");
    params.push(filters.facultyStaffLinkId);
  }
  if (filters.collegeId) {
    where.push("cs.college_id = ?");
    params.push(filters.collegeId);
  } else if (filters.collegeIds?.length) {
    where.push(`cs.college_id IN (${filters.collegeIds.map(() => "?").join(",")})`);
    params.push(...filters.collegeIds);
  }
  if (filters.courseId) {
    where.push("p.course_id = ?");
    params.push(filters.courseId);
  }
  if (filters.branchId) {
    where.push("cs.branch_id = ?");
    params.push(filters.branchId);
  } else if (filters.branchIds?.length) {
    where.push(`cs.branch_id IN (${filters.branchIds.map(() => "?").join(",")})`);
    params.push(...filters.branchIds);
  }
  if (filters.batch && filters.batch !== "all") {
    where.push("p.batch = ?");
    params.push(filters.batch);
  }
  if (filters.year != null) {
    where.push("p.year_of_study = ?");
    params.push(filters.year);
  }
  if (filters.semester != null) {
    where.push("(p.semester_number = ? OR cs.semester_number = ?)");
    params.push(filters.semester, filters.semester);
  }
  if (filters.academicYear) {
    where.push("(p.academic_year_label = ? OR cs.academic_year_label = ?)");
    params.push(filters.academicYear, filters.academicYear);
  }

  type Row = RowDataPacket & {
    session_date: string;
    total: number;
    posted: number;
    holiday_count: number;
  };

  const [rows, customHolidays, publicHolidaysRes, hrmsHolidays] = await Promise.all([
    queryAcademic<Row[]>(
      `
      SELECT
        DATE_FORMAT(cs.session_date, '%Y-%m-%d') AS session_date,
        COUNT(DISTINCT CASE WHEN cs.status <> 'holiday' AND COALESCE(cs.attendance_mandatory, 1) = 1 THEN cs.id END) AS total,
        COUNT(DISTINCT CASE WHEN COALESCE(cs.attendance_mandatory, 1) = 1 AND (ap.id IS NOT NULL OR cs.status = 'posted') THEN cs.id END) AS posted,
        COUNT(DISTINCT CASE WHEN cs.status = 'holiday' THEN cs.id END) AS holiday_count
      FROM ap_class_sessions cs
      LEFT JOIN ap_timetable_plans p ON p.id = cs.plan_id
      LEFT JOIN ap_attendance_posts ap ON ap.class_session_id = cs.id
      WHERE ${where.join(" AND ")}
      GROUP BY DATE_FORMAT(cs.session_date, '%Y-%m-%d')
      `,
      params,
    ),
    listCustomHolidays({ startDate, endDate }).catch(() => []),
    listPublicHolidays({ startDate, endDate }).catch(() => ({ holidays: [] })),
    (async () => {
      try {
        const hrmsDb = await getHrmsDb().catch(() => null);
        if (!hrmsDb) return [];
        const monthStartDt = new Date(`${startDate}T00:00:00+05:30`);
        const monthEndDt = new Date(`${endDate}T23:59:59.999+05:30`);
        return await hrmsDb
          .collection("holidays")
          .find({
            $or: [
              { date: { $gte: startDate, $lte: endDate } },
              { date: { $gte: monthStartDt, $lte: monthEndDt } },
            ],
          })
          .project({ date: 1, name: 1, title: 1 })
          .toArray()
          .catch(() => []);
      } catch {
        return [];
      }
    })(),
  ]);

  const scopeFilter: HolidayScope = {
    collegeId: filters.collegeId ?? null,
    courseId: filters.courseId ?? null,
    branchId: filters.branchId ?? null,
    batch: filters.batch ?? null,
    yearOfStudy: filters.year ?? null,
    semesterNumber: filters.semester ?? null,
  };

  const holidayLabelByDate = new Map<string, string>();
  for (const h of customHolidays) {
    const matchesScope =
      !filters.collegeId && !filters.courseId && !filters.branchId
        ? h.targetCollege == null && h.targetCourse == null && h.targetBranch == null
        : holidayAppliesToScope(h, scopeFilter);
    if (matchesScope) {
      const d = h.holidayDate.slice(0, 10);
      if (!holidayLabelByDate.has(d)) {
        holidayLabelByDate.set(d, h.title || "Institute Holiday");
      }
    }
  }
  for (const ph of publicHolidaysRes.holidays ?? []) {
    if (!holidayLabelByDate.has(ph.date)) {
      holidayLabelByDate.set(ph.date, ph.localName || ph.title || "Public Holiday");
    }
  }
  for (const hh of hrmsHolidays) {
    const rawD = hh.date;
    const dStr =
      typeof rawD === "string" && /^\d{4}-\d{2}-\d{2}$/.test(rawD.trim())
        ? rawD.trim()
        : rawD
          ? new Date(new Date(rawD as string | Date).getTime() + 5.5 * 60 * 60 * 1000)
              .toISOString()
              .slice(0, 10)
          : "";
    if (dStr && dStr >= startDate && dStr <= endDate && !holidayLabelByDate.has(dStr)) {
      holidayLabelByDate.set(
        dStr,
        String(hh.name || hh.title || "HRMS Holiday"),
      );
    }
  }

  // Staff absent / leave days from HRMS when viewing a specific staff member
  const staffAbsentByDate = new Map<string, string>();
  const staffPresentDates = new Set<string>();
  let hrmsChecked = false;
  if (filters.facultyStaffLinkId != null && filters.facultyStaffLinkId > 0) {
    try {
      const staffRows = await queryAcademic<(RowDataPacket & { hrms_employee_id: string | null })[]>(
        `SELECT hrms_employee_id FROM ap_staff_link WHERE id = ? LIMIT 1`,
        [filters.facultyStaffLinkId],
      );
      const empNo = staffRows[0]?.hrms_employee_id?.trim();
      if (empNo) {
        const hrmsDb = await getHrmsDb().catch(() => null);
        if (hrmsDb) {
          hrmsChecked = true;
          const monthStartDt = new Date(`${startDate}T00:00:00+05:30`);
          const monthEndDt = new Date(`${endDate}T23:59:59.999+05:30`);
          const toIstYmd = (val: unknown): string | null => {
            if (!val) return null;
            if (typeof val === "string" && /^\d{4}-\d{2}-\d{2}$/.test(val.trim())) {
              return val.trim();
            }
            const dt = new Date(val as string | Date);
            if (isNaN(dt.getTime())) return null;
            return new Date(dt.getTime() + 5.5 * 60 * 60 * 1000).toISOString().slice(0, 10);
          };

          const [leaves, dailies, rawLogs, ods] = await Promise.all([
            hrmsDb
              .collection("leaves")
              .find({
                emp_no: empNo,
                status: { $nin: ["rejected", "cancelled"] },
                $or: [
                  { fromDate: { $lte: monthEndDt }, toDate: { $gte: monthStartDt } },
                  { fromDate: { $lte: endDate }, toDate: { $gte: startDate } },
                ],
              })
              .project({ leaveType: 1, fromDate: 1, toDate: 1 })
              .toArray()
              .catch(() => []),
            hrmsDb
              .collection("attendancedailies")
              .find({
                $or: [{ emp_no: empNo }, { employeeNumber: empNo }],
                $or2: undefined,
                $and: [
                  {
                    $or: [
                      { date: { $gte: startDate, $lte: endDate } },
                      { date: { $gte: monthStartDt, $lte: monthEndDt } },
                    ],
                  },
                ],
              })
              .project({ date: 1, status: 1, shifts: 1, odHours: 1 })
              .toArray()
              .catch(() => []),
            hrmsDb
              .collection("attendancerawlogs")
              .find({
                $or: [{ employeeNumber: empNo }, { emp_no: empNo }],
                $and: [
                  {
                    $or: [
                      { timestamp: { $gte: monthStartDt, $lte: monthEndDt } },
                      { date: { $gte: monthStartDt, $lte: monthEndDt } },
                      { date: { $gte: startDate, $lte: endDate } },
                    ],
                  },
                ],
              })
              .project({ timestamp: 1, date: 1, createdAt: 1 })
              .toArray()
              .catch(() => []),
            hrmsDb
              .collection("ods")
              .find({
                emp_no: empNo,
                status: { $nin: ["rejected", "cancelled"] },
                $or: [
                  { fromDate: { $lte: monthEndDt }, toDate: { $gte: monthStartDt } },
                  { fromDate: { $lte: endDate }, toDate: { $gte: startDate } },
                ],
              })
              .project({ fromDate: 1, toDate: 1 })
              .toArray()
              .catch(() => []),
          ]);

          for (const log of rawLogs) {
            const dStr = toIstYmd(log.timestamp || log.createdAt || log.date);
            if (dStr && dStr >= startDate && dStr <= endDate) {
              staffPresentDates.add(dStr);
            }
          }

          for (const od of ods) {
            const fStr = toIstYmd(od.fromDate);
            const tStr = toIstYmd(od.toDate) || fStr;
            if (!fStr) continue;
            const clampStart = fStr < startDate ? startDate : fStr;
            const clampEnd = (tStr || fStr) > endDate ? endDate : (tStr || fStr);
            if (clampStart <= clampEnd) {
              for (const d of eachIsoDateInclusive(clampStart, clampEnd)) {
                staffPresentDates.add(d);
              }
            }
          }

          for (const lv of leaves) {
            const fStr = toIstYmd(lv.fromDate);
            const tStr = toIstYmd(lv.toDate) || fStr;
            if (!fStr) continue;
            const clampStart = fStr < startDate ? startDate : fStr;
            const clampEnd = (tStr || fStr) > endDate ? endDate : (tStr || fStr);
            if (clampStart <= clampEnd) {
              for (const d of eachIsoDateInclusive(clampStart, clampEnd)) {
                staffAbsentByDate.set(d, lv.leaveType ? `Leave (${lv.leaveType})` : "On Leave");
              }
            }
          }

          for (const dl of dailies) {
            const dStr = toIstYmd(dl.date);
            if (!dStr || dStr < startDate || dStr > endDate) continue;
            const st = String(dl.status || "").trim().toLowerCase();
            const shifts = Array.isArray(dl.shifts) ? dl.shifts : [];
            const hasInTime = shifts.some((s: { inTime?: unknown }) => s?.inTime != null);
            const isHolidayDaily =
              ["h", "holiday", "wo", "week_off", "weekoff", "week off"].includes(st) ||
              shifts.some((s: { status?: unknown }) =>
                ["h", "holiday", "wo", "week_off", "weekoff", "week off"].includes(
                  String(s?.status || "").trim().toLowerCase(),
                ),
              );
            if (isHolidayDaily) {
              if (!holidayLabelByDate.has(dStr)) {
                holidayLabelByDate.set(
                  dStr,
                  ["wo", "week_off", "weekoff", "week off"].includes(st)
                    ? "Week Off"
                    : "HRMS Holiday",
                );
              }
            } else if (
              hasInTime ||
              ["present", "p", "pd", "partial", "half_day", "od"].includes(st) ||
              Number(dl.odHours || 0) > 0
            ) {
              staffPresentDates.add(dStr);
            } else if (
              ["absent", "a", "leave", "l", "lop"].includes(st) &&
              !staffAbsentByDate.has(dStr)
            ) {
              staffAbsentByDate.set(dStr, st === "leave" || st === "l" ? "On Leave" : "Staff Absent");
            }
          }
        }
      }
    } catch {
      // Ignore HRMS fallback errors
    }
  }

  const sessionMap = new Map<string, { total: number; posted: number; holidayCount: number }>();
  for (const r of rows) {
    sessionMap.set(String(r.session_date).slice(0, 10), {
      total: Number(r.total || 0),
      posted: Number(r.posted || 0),
      holidayCount: Number(r.holiday_count || 0),
    });
  }

  const days: Record<string, MonthDayStatus> = {};
  for (const d of eachIsoDateInclusive(startDate, endDate)) {
    const sess = sessionMap.get(d) ?? { total: 0, posted: 0, holidayCount: 0 };
    const holidayLabel = holidayLabelByDate.get(d);
    const sunday = isSunday(d);
    const sessionHoliday = sess.holidayCount > 0 && sess.total === 0;

    if (sunday || holidayLabel || sessionHoliday) {
      days[d] = {
        date: d,
        total: sess.total,
        posted: sess.posted,
        status: "holiday",
        label: holidayLabel || (sunday ? "Sunday" : "Holiday"),
      };
      continue;
    }

    const staffAbsentLabel =
      staffAbsentByDate.get(d) ||
      (hrmsChecked && !staffPresentDates.has(d) ? "No Thumb (Absent)" : undefined);
    if (staffAbsentLabel && sess.posted === 0) {
      days[d] = {
        date: d,
        total: sess.total,
        posted: sess.posted,
        status: "staff_absent",
        label: staffAbsentLabel,
      };
      continue;
    }

    if (sess.total <= 0) continue;
    const status: MonthDayStatus["status"] =
      sess.posted >= sess.total ? "completed" : sess.posted > 0 ? "partial" : "not_started";
    days[d] = { date: d, total: sess.total, posted: sess.posted, status };
  }

  return { month: monthStr, days };
}

export async function getDailyAttendanceAnalytics(filters: {
  date?: string;
  startDate?: string;
  endDate?: string;
  collegeId?: number;
  collegeIds?: number[];
  courseId?: number;
  branchId?: number;
  branchIds?: number[];
  batch?: string;
  year?: number;
  semester?: number;
  section?: string;
  academicYear?: string;
  studentStatus?: string;
  studentType?: string;
}): Promise<DailyAttendanceAnalyticsResult> {
  const date = filters.date && /^\d{4}-\d{2}-\d{2}$/.test(filters.date) ? filters.date : todayIso();
  const startDate =
    filters.startDate && /^\d{4}-\d{2}-\d{2}$/.test(filters.startDate) ? filters.startDate : date;
  const endDate =
    filters.endDate && /^\d{4}-\d{2}-\d{2}$/.test(filters.endDate) && filters.endDate >= startDate
      ? filters.endDate
      : startDate;

  // Pre-generate sessions for today or past dates within the current semester if missing
  if (startDate === endDate && startDate <= todayIso()) {
    await ensureSessionsForDate(startDate, {
      collegeId: filters.collegeId,
      courseId: filters.courseId,
      branchId: filters.branchId,
      batch: filters.batch,
      year: filters.year,
      semester: filters.semester,
      section: filters.section,
      academicYear: filters.academicYear,
    }).catch(() => null);
  }

  const where = [
    startDate === endDate ? "cs.session_date = ?" : "cs.session_date BETWEEN ? AND ?",
    "COALESCE(cs.status, '') NOT IN ('cancelled', 'archived')",
    "((p.status = 'published' AND COALESCE(p.is_sandbox, 0) = 0) OR ap.id IS NOT NULL)",
  ];
  const params: unknown[] = startDate === endDate ? [startDate] : [startDate, endDate];

  if (filters.collegeId) {
    where.push("cs.college_id = ?");
    params.push(filters.collegeId);
  } else if (filters.collegeIds?.length) {
    where.push(`cs.college_id IN (${filters.collegeIds.map(() => "?").join(",")})`);
    params.push(...filters.collegeIds);
  }
  if (filters.courseId) {
    where.push("p.course_id = ?");
    params.push(filters.courseId);
  }
  if (filters.branchId) {
    where.push("cs.branch_id = ?");
    params.push(filters.branchId);
  } else if (filters.branchIds?.length) {
    where.push(`cs.branch_id IN (${filters.branchIds.map(() => "?").join(",")})`);
    params.push(...filters.branchIds);
  }
  if (filters.batch) {
    where.push("p.batch = ?");
    params.push(filters.batch);
  }
  if (filters.year != null) {
    where.push("p.year_of_study = ?");
    params.push(filters.year);
  }
  if (filters.semester != null) {
    where.push("p.semester_number = ?");
    params.push(filters.semester);
  }
  if (filters.academicYear) {
    where.push("p.academic_year_label = ?");
    params.push(filters.academicYear);
  }

  const allDaySessions = await queryAcademic<SessionListRow[]>(
    `
    SELECT
      cs.id,
      cs.plan_id,
      cs.session_date,
      DATE_FORMAT(cs.session_date, '%Y-%m-%d') AS session_date_str,
      cs.day_of_week,
      cs.start_time,
      cs.end_time,
      cs.section_name,
      cs.college_id,
      p.course_id,
      cs.branch_id,
      p.batch,
      p.year_of_study,
      p.semester_number,
      cs.subject_id,
      cs.subject_code,
      cs.subject_name,
      cs.subject_type_snapshot,
      cs.faculty_staff_link_id,
      sl.display_name AS faculty_name,
      cs.room_label,
      COALESCE(ts.label, CONCAT('P', cs.period_slot_id)) AS slot_label,
      cs.batch_label,
      p.status AS plan_status,
      cs.status,
      ap.id AS post_id,
      ap.present_count,
      ap.absent_count,
      ap.od_count,
      ap.leave_count,
      ap.lesson_plan_topic_id,
      ap.lesson_plan_topic_name,
      ap.lesson_plan_topic_completion,
      ap.lesson_plan_topic_notes
    FROM ap_class_sessions cs
    INNER JOIN ap_timetable_plans p ON p.id = cs.plan_id
    LEFT JOIN ap_staff_link sl ON sl.id = cs.faculty_staff_link_id
    LEFT JOIN ap_timing_template_slots ts
      ON ts.id = COALESCE(cs.timing_slot_id, cs.period_slot_id)
    LEFT JOIN ap_attendance_posts ap ON ap.class_session_id = cs.id
    WHERE ${where.join(" AND ")}
    ORDER BY cs.session_date ASC, cs.start_time ASC, cs.id ASC
    `,
    params,
  );

  const availableSections = Array.from(
    new Set(allDaySessions.map((r) => r.section_name).filter(Boolean)),
  ) as string[];

  const activeSection =
    filters.section && filters.section !== "all"
      ? filters.section
      : availableSections.length > 0
        ? availableSections[0]
        : null;

  const rawSectionSessions = activeSection
    ? allDaySessions.filter(
        (r) =>
          (r.section_name || "").trim().toLowerCase() ===
          activeSection.trim().toLowerCase(),
      )
    : allDaySessions;

  const sectionSessions = deduplicateDaySessionsBySlot(rawSectionSessions);

  // Load roster students
  const students = await loadScopeStudents({
    collegeId: filters.collegeId,
    collegeIds: filters.collegeIds,
    courseId: filters.courseId,
    branchId: filters.branchId,
    branchIds: filters.branchIds,
    batch: filters.batch,
    year: filters.year,
    semester: filters.semester,
    section: activeSection || undefined,
    studentStatus: filters.studentStatus,
    studentType: filters.studentType,
  });

  const slots = sectionSessions.map((row) => ({
    sessionId: Number(row.id),
    sessionDate: String((row as { session_date_str?: string }).session_date_str || "").slice(0, 10) || undefined,
    slotLabel: row.slot_label || `Period ${row.period_slot_id || ""}`.trim(),
    startTime: row.start_time ? String(row.start_time).slice(0, 5) : "",
    endTime: row.end_time ? String(row.end_time).slice(0, 5) : "",
    time: [
      row.start_time ? String(row.start_time).slice(0, 5) : "",
      row.end_time ? String(row.end_time).slice(0, 5) : "",
    ]
      .filter(Boolean)
      .join(" – "),
    subjectId: row.subject_id ? Number(row.subject_id) : null,
    subjectCode: row.subject_code || null,
    subjectName: row.subject_name || null,
    facultyName: row.faculty_name || null,
    roomLabel: row.room_label || null,
    status: row.status,
    posted: Boolean(row.post_id),
    postId: row.post_id ? Number(row.post_id) : null,
    presentCount: Number(row.present_count ?? 0),
    absentCount: Number(row.absent_count ?? 0),
    odCount: Number(row.od_count ?? 0),
    leaveCount: Number(row.leave_count ?? 0),
  }));

  const postIds = slots.map((s) => s.postId).filter(Boolean) as number[];
  type MarkRow = RowDataPacket & {
    attendance_post_id: number;
    student_db_id: number;
    status: AttendanceMark;
    remarks: string | null;
  };

  const marks =
    postIds.length > 0
      ? await queryAcademic<MarkRow[]>(
          `
          SELECT attendance_post_id, student_db_id, status, remarks
          FROM ap_attendance_post_students
          WHERE attendance_post_id IN (${postIds.map(() => "?").join(",")})
          `,
          postIds,
        )
      : [];

  const markMap = new Map<string, { status: AttendanceMark; remarks: string | null }>();
  for (const m of marks) {
    markMap.set(`${m.attendance_post_id}_${m.student_db_id}`, {
      status: m.status,
      remarks: m.remarks,
    });
  }

  const studentsList = students.map((student) => {
    let studentPresent = 0;
    let studentAbsent = 0;
    let studentOd = 0;
    let studentLeave = 0;
    let studentConducted = 0;

    const studentSlots: Record<
      number,
      {
        sessionId: number;
        status: AttendanceMark | "pending" | "unposted";
        remarks: string | null;
      }
    > = {};

    for (const slot of slots) {
      if (!slot.posted || !slot.postId) {
        studentSlots[slot.sessionId] = {
          sessionId: slot.sessionId,
          status: "pending",
          remarks: null,
        };
      } else {
        studentConducted++;
        const mark = markMap.get(`${slot.postId}_${student.id}`);
        const markStatus = mark ? mark.status : "absent";
        if (markStatus === "present") {
          studentPresent++;
        } else if (markStatus === "od") {
          studentOd++;
          studentPresent++;
        } else if (markStatus === "leave") {
          studentLeave++;
        } else {
          studentAbsent++;
        }

        studentSlots[slot.sessionId] = {
          sessionId: slot.sessionId,
          status: markStatus,
          remarks: mark?.remarks ?? null,
        };
      }
    }

    const percentage =
      studentConducted > 0
        ? Math.round((studentPresent / studentConducted) * 1000) / 10
        : null;

    return {
      id: String(student.id),
      studentDbId: Number(student.id),
      name: student.student_name || "Unknown",
      pinNo: student.pin_no || null,
      admissionNo: student.admission_number,
      course: student.course || null,
      branch: student.branch || null,
      year: filters.year ?? (student.current_year ? Number(student.current_year) : null),
      semester: filters.semester ?? (student.current_semester ? Number(student.current_semester) : null),
      studentStatus: student.student_status ?? "Regular",
      studentType: student.stud_type ?? null,
      hasPhoto: Boolean(student.has_photo),
      slots: studentSlots,
      totalPresent: studentPresent,
      totalAbsent: studentAbsent,
      totalOd: studentOd,
      totalLeave: studentLeave,
      totalConducted: studentConducted,
      totalSlots: slots.length,
      percentage,
    };
  });

  const totalStudents = studentsList.length;
  const postedSlotsCount = slots.filter((s) => s.posted).length;
  const totalConductedSlotsSum = studentsList.reduce((s, st) => s + st.totalConducted, 0);
  const totalPresentSum = studentsList.reduce((s, st) => s + st.totalPresent, 0);
  const totalAbsentSum = studentsList.reduce((s, st) => s + st.totalAbsent, 0);

  const avgAttendancePct =
    totalConductedSlotsSum > 0
      ? Math.round((totalPresentSum / totalConductedSlotsSum) * 1000) / 10
      : 0;

  return {
    date,
    section: activeSection,
    availableSections,
    slots,
    students: studentsList,
    summary: {
      totalStudents,
      totalSlots: slots.length,
      postedSlots: postedSlotsCount,
      pendingSlots: slots.length - postedSlotsCount,
      totalPresentMarks: totalPresentSum,
      totalAbsentMarks: totalAbsentSum,
      avgAttendancePct,
    },
  };
}

export type WeeklyAttendanceAnalyticsResult = {
  startDate: string;
  endDate: string;
  weekLabel: string;
  section: string | null;
  availableSections: string[];
  days: Array<{
    date: string;
    dayOfWeek: string;
    dayLabel: string;
    totalSlots: number;
    postedSlots: number;
    slots: Array<{
      sessionId: number;
      slotLabel: string;
      startTime: string;
      endTime: string;
      time: string;
      subjectId: number | null;
      subjectCode: string | null;
      subjectName: string | null;
      facultyName: string | null;
      roomLabel: string | null;
      status: string;
      posted: boolean;
      postId: number | null;
      presentCount: number;
      absentCount: number;
      odCount: number;
      leaveCount: number;
    }>;
  }>;
  students: Array<{
    id: string;
    studentDbId: number;
    name: string;
    pinNo: string | null;
    admissionNo: string;
    course: string | null;
    branch: string | null;
    year: number | null;
    semester: number | null;
    studentStatus?: string | null;
    studentType?: string | null;
    hasPhoto: boolean;
    days: Record<
      string,
      {
        date: string;
        dayOfWeek: string;
        totalSlots: number;
        presentCount: number;
        absentCount: number;
        odCount: number;
        leaveCount: number;
        percentage: number | null;
        slots: Record<
          number,
          {
            sessionId: number;
            slotLabel: string;
            subjectCode: string | null;
            status: AttendanceMark | "pending" | "unposted";
            remarks: string | null;
          }
        >;
      }
    >;
    totalPresent: number;
    totalAbsent: number;
    totalOd: number;
    totalLeave: number;
    totalConducted: number;
    totalSlots: number;
    percentage: number | null;
  }>;
  summary: {
    totalStudents: number;
    totalSlotsInWeek: number;
    postedSlotsInWeek: number;
    totalPresentMarks: number;
    totalAbsentMarks: number;
    avgAttendancePct: number;
  };
};

export async function getWeeklyAttendanceAnalytics(filters: {
  date?: string;
  startDate?: string;
  collegeId?: number;
  collegeIds?: number[];
  courseId?: number;
  branchId?: number;
  branchIds?: number[];
  batch?: string;
  year?: number;
  semester?: number;
  section?: string;
  academicYear?: string;
  studentStatus?: string;
  studentType?: string;
}): Promise<WeeklyAttendanceAnalyticsResult> {
  const refDate =
    filters.startDate && /^\d{4}-\d{2}-\d{2}$/.test(filters.startDate)
      ? filters.startDate
      : filters.date && /^\d{4}-\d{2}-\d{2}$/.test(filters.date)
        ? filters.date
        : todayIso();

  const d = new Date(refDate + "T00:00:00");
  const day = d.getDay();
  const diffToMonday = d.getDate() - day + (day === 0 ? -6 : 1);
  const monday = new Date(d);
  monday.setDate(diffToMonday);

  const weekDates: string[] = [];
  for (let i = 0; i < 6; i++) {
    const cur = new Date(monday);
    cur.setDate(monday.getDate() + i);
    const y = cur.getFullYear();
    const m = String(cur.getMonth() + 1).padStart(2, "0");
    const dayNum = String(cur.getDate()).padStart(2, "0");
    weekDates.push(`${y}-${m}-${dayNum}`);
  }

  const startDate = weekDates[0];
  const endDate = weekDates[weekDates.length - 1];

  const monthShorts = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const startD = new Date(startDate + "T00:00:00");
  const endD = new Date(endDate + "T00:00:00");
  const weekLabel = `${monthShorts[startD.getMonth()]} ${String(startD.getDate()).padStart(2, "0")} – ${monthShorts[endD.getMonth()]} ${String(endD.getDate()).padStart(2, "0")}, ${endD.getFullYear()}`;

  // Pre-generate sessions for the week's dates from the published timetable plan
  for (const date of weekDates) {
    await ensureSessionsForDate(date, {
      collegeId: filters.collegeId,
      courseId: filters.courseId,
      branchId: filters.branchId,
      batch: filters.batch,
      year: filters.year,
      semester: filters.semester,
      section: filters.section,
      academicYear: filters.academicYear,
    }).catch(() => null);
  }

  const where = [
    "cs.session_date >= ?",
    "cs.session_date <= ?",
    "COALESCE(cs.status, '') NOT IN ('cancelled', 'archived')",
    "((p.status = 'published' AND COALESCE(p.is_sandbox, 0) = 0) OR ap.id IS NOT NULL)",
  ];
  const params: unknown[] = [startDate, endDate];

  if (filters.collegeId) {
    where.push("cs.college_id = ?");
    params.push(filters.collegeId);
  } else if (filters.collegeIds?.length) {
    where.push(`cs.college_id IN (${filters.collegeIds.map(() => "?").join(",")})`);
    params.push(...filters.collegeIds);
  }
  if (filters.courseId) {
    where.push("p.course_id = ?");
    params.push(filters.courseId);
  }
  if (filters.branchId) {
    where.push("cs.branch_id = ?");
    params.push(filters.branchId);
  } else if (filters.branchIds?.length) {
    where.push(`cs.branch_id IN (${filters.branchIds.map(() => "?").join(",")})`);
    params.push(...filters.branchIds);
  }
  if (filters.batch) {
    where.push("p.batch = ?");
    params.push(filters.batch);
  }
  if (filters.year != null) {
    where.push("p.year_of_study = ?");
    params.push(filters.year);
  }
  if (filters.semester != null) {
    where.push("p.semester_number = ?");
    params.push(filters.semester);
  }
  if (filters.academicYear) {
    where.push("p.academic_year_label = ?");
    params.push(filters.academicYear);
  }

  const allWeekSessions = await queryAcademic<SessionListRow[]>(
    `
    SELECT
      cs.id,
      cs.plan_id,
      cs.session_date,
      DATE_FORMAT(cs.session_date, '%Y-%m-%d') AS session_date_str,
      cs.day_of_week,
      cs.start_time,
      cs.end_time,
      cs.section_name,
      cs.college_id,
      p.course_id,
      cs.branch_id,
      p.batch,
      p.year_of_study,
      p.semester_number,
      cs.subject_id,
      cs.subject_code,
      cs.subject_name,
      cs.subject_type_snapshot,
      cs.faculty_staff_link_id,
      sl.display_name AS faculty_name,
      cs.room_label,
      COALESCE(ts.label, CONCAT('P', cs.period_slot_id)) AS slot_label,
      cs.batch_label,
      p.status AS plan_status,
      cs.status,
      ap.id AS post_id,
      ap.present_count,
      ap.absent_count,
      ap.od_count,
      ap.leave_count,
      ap.lesson_plan_topic_id,
      ap.lesson_plan_topic_name,
      ap.lesson_plan_topic_completion,
      ap.lesson_plan_topic_notes
    FROM ap_class_sessions cs
    INNER JOIN ap_timetable_plans p ON p.id = cs.plan_id
    LEFT JOIN ap_staff_link sl ON sl.id = cs.faculty_staff_link_id
    LEFT JOIN ap_timing_template_slots ts
      ON ts.id = COALESCE(cs.timing_slot_id, cs.period_slot_id)
    LEFT JOIN ap_attendance_posts ap ON ap.class_session_id = cs.id
    WHERE ${where.join(" AND ")}
    ORDER BY cs.session_date, cs.start_time, cs.id
    `,
    params,
  );

  const availableSections = Array.from(
    new Set(allWeekSessions.map((r) => r.section_name).filter(Boolean)),
  ) as string[];

  const activeSection =
    filters.section && filters.section !== "all"
      ? filters.section
      : availableSections.length > 0
        ? availableSections[0]
        : null;

  const sectionSessions = activeSection
    ? allWeekSessions.filter(
        (r) =>
          (r.section_name || "").trim().toLowerCase() ===
          activeSection.trim().toLowerCase(),
      )
    : allWeekSessions;

  // Load roster students (with cohort semester preservation)
  const students = await loadScopeStudents({
    collegeId: filters.collegeId,
    collegeIds: filters.collegeIds,
    courseId: filters.courseId,
    branchId: filters.branchId,
    branchIds: filters.branchIds,
    batch: filters.batch,
    year: filters.year,
    semester: filters.semester,
    section: activeSection || undefined,
    studentStatus: filters.studentStatus,
    studentType: filters.studentType,
  });

  // Group sessions by date
  const sessionsByDate = new Map<string, SessionListRow[]>();
  for (const date of weekDates) sessionsByDate.set(date, []);
  for (const s of sectionSessions) {
    const dStr = asDate(s.session_date);
    if (dStr && sessionsByDate.has(dStr)) {
      sessionsByDate.get(dStr)!.push(s);
    }
  }

  const dayNames = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  const days = weekDates.map((date, idx) => {
    const daySessions = sessionsByDate.get(date) || [];
    const dayOfWeek = dayNames[idx];
    const postedSlots = daySessions.filter((s) => s.post_id != null).length;

    return {
      date,
      dayOfWeek,
      dayLabel: `${dayOfWeek} (${date.slice(5)})`,
      totalSlots: daySessions.length,
      postedSlots,
      slots: daySessions.map((row) => ({
        sessionId: Number(row.id),
        slotLabel: row.slot_label || `P${row.period_slot_id || ""}`.trim(),
        startTime: row.start_time ? String(row.start_time).slice(0, 5) : "",
        endTime: row.end_time ? String(row.end_time).slice(0, 5) : "",
        time: [
          row.start_time ? String(row.start_time).slice(0, 5) : "",
          row.end_time ? String(row.end_time).slice(0, 5) : "",
        ]
          .filter(Boolean)
          .join(" – "),
        subjectId: row.subject_id ? Number(row.subject_id) : null,
        subjectCode: row.subject_code || null,
        subjectName: row.subject_name || null,
        facultyName: row.faculty_name || null,
        roomLabel: row.room_label || null,
        status: row.status,
        posted: Boolean(row.post_id),
        postId: row.post_id ? Number(row.post_id) : null,
        presentCount: Number(row.present_count ?? 0),
        absentCount: Number(row.absent_count ?? 0),
        odCount: Number(row.od_count ?? 0),
        leaveCount: Number(row.leave_count ?? 0),
      })),
    };
  });

  const postIds = sectionSessions
    .map((s) => s.post_id)
    .filter(Boolean) as number[];

  type MarkRow = RowDataPacket & {
    attendance_post_id: number;
    student_db_id: number;
    status: AttendanceMark;
    remarks: string | null;
  };

  const marks =
    postIds.length > 0
      ? await queryAcademic<MarkRow[]>(
          `
          SELECT attendance_post_id, student_db_id, status, remarks
          FROM ap_attendance_post_students
          WHERE attendance_post_id IN (${postIds.map(() => "?").join(",")})
          `,
          postIds,
        )
      : [];

  const markMap = new Map<string, { status: AttendanceMark; remarks: string | null }>();
  for (const m of marks) {
    markMap.set(`${m.attendance_post_id}_${m.student_db_id}`, {
      status: m.status,
      remarks: m.remarks,
    });
  }

  const studentsList = students.map((student) => {
    let studentWeekPresent = 0;
    let studentWeekAbsent = 0;
    let studentWeekOd = 0;
    let studentWeekLeave = 0;
    let studentWeekConducted = 0;
    let studentWeekTotalSlots = 0;

    const studentDays: WeeklyAttendanceAnalyticsResult["students"][0]["days"] = {};

    for (const d of days) {
      let dayPresent = 0;
      let dayAbsent = 0;
      let dayOd = 0;
      let dayLeave = 0;
      let dayConducted = 0;

      const daySlotsRecord: Record<
        number,
        {
          sessionId: number;
          slotLabel: string;
          subjectCode: string | null;
          status: AttendanceMark | "pending" | "unposted";
          remarks: string | null;
        }
      > = {};

      for (const slot of d.slots) {
        studentWeekTotalSlots++;
        if (!slot.posted || !slot.postId) {
          daySlotsRecord[slot.sessionId] = {
            sessionId: slot.sessionId,
            slotLabel: slot.slotLabel,
            subjectCode: slot.subjectCode,
            status: "pending",
            remarks: null,
          };
        } else {
          dayConducted++;
          studentWeekConducted++;
          const mark = markMap.get(`${slot.postId}_${student.id}`);
          const markStatus = mark ? mark.status : "absent";
          if (markStatus === "present") {
            dayPresent++;
            studentWeekPresent++;
          } else if (markStatus === "od") {
            dayOd++;
            dayPresent++;
            studentWeekOd++;
            studentWeekPresent++;
          } else if (markStatus === "leave") {
            dayLeave++;
            studentWeekLeave++;
          } else {
            dayAbsent++;
            studentWeekAbsent++;
          }

          daySlotsRecord[slot.sessionId] = {
            sessionId: slot.sessionId,
            slotLabel: slot.slotLabel,
            subjectCode: slot.subjectCode,
            status: markStatus,
            remarks: mark?.remarks ?? null,
          };
        }
      }

      studentDays[d.date] = {
        date: d.date,
        dayOfWeek: d.dayOfWeek,
        totalSlots: d.slots.length,
        presentCount: dayPresent,
        absentCount: dayAbsent,
        odCount: dayOd,
        leaveCount: dayLeave,
        percentage: dayConducted > 0 ? Math.round((dayPresent / dayConducted) * 1000) / 10 : null,
        slots: daySlotsRecord,
      };
    }

    const percentage =
      studentWeekConducted > 0
        ? Math.round((studentWeekPresent / studentWeekConducted) * 1000) / 10
        : null;

    return {
      id: String(student.id),
      studentDbId: Number(student.id),
      name: student.student_name || "Unknown",
      pinNo: student.pin_no || null,
      admissionNo: student.admission_number,
      course: student.course || null,
      branch: student.branch || null,
      year: filters.year ?? (student.current_year ? Number(student.current_year) : null),
      semester: filters.semester ?? (student.current_semester ? Number(student.current_semester) : null),
      studentStatus: student.student_status ?? "Regular",
      studentType: student.stud_type ?? null,
      hasPhoto: Boolean(student.has_photo),
      days: studentDays,
      totalPresent: studentWeekPresent,
      totalAbsent: studentWeekAbsent,
      totalOd: studentWeekOd,
      totalLeave: studentWeekLeave,
      totalConducted: studentWeekConducted,
      totalSlots: studentWeekTotalSlots,
      percentage,
    };
  });

  const totalSlotsInWeek = days.reduce((acc, d) => acc + d.totalSlots, 0);
  const postedSlotsInWeek = days.reduce((acc, d) => acc + d.postedSlots, 0);
  const totalPresentMarks = studentsList.reduce((acc, s) => acc + s.totalPresent, 0);
  const totalAbsentMarks = studentsList.reduce((acc, s) => acc + s.totalAbsent, 0);
  const totalConductedMarks = totalPresentMarks + totalAbsentMarks;
  const avgAttendancePct =
    totalConductedMarks > 0 ? Math.round((totalPresentMarks / totalConductedMarks) * 1000) / 10 : 0;

  return {
    startDate,
    endDate,
    weekLabel,
    section: activeSection,
    availableSections,
    days,
    students: studentsList,
    summary: {
      totalStudents: studentsList.length,
      totalSlotsInWeek,
      postedSlotsInWeek,
      totalPresentMarks,
      totalAbsentMarks,
      avgAttendancePct,
    },
  };
}

export type MonthlyAttendanceAnalyticsResult = {
  month: number;
  year: number;
  monthName: string;
  students: Array<{
    id: string;
    studentDbId: number;
    name: string;
    pinNo: string | null;
    admissionNo: string;
    course: string | null;
    branch: string | null;
    year: number | null;
    semester: number | null;
    studentStatus?: string | null;
    studentType?: string | null;
    hasPhoto: boolean;
    totalSlots: number;
    presentCount: number;
    absentCount: number;
    odCount: number;
    leaveCount: number;
    percentage: number;
    status: "good" | "warning" | "critical";
  }>;
  daySummaries: Array<{
    date: string;
    dayOfWeek: string;
    totalSessions: number;
    postedSessions: number;
    presentCount: number;
    absentCount: number;
    avgPct: number;
  }>;
  summary: {
    totalStudents: number;
    totalSessionsConducted: number;
    avgAttendancePct: number;
    safeCount: number;
    warningCount: number;
    criticalCount: number;
  };
};

export async function getMonthlyAttendanceAnalytics(filters: {
  month?: number;
  year?: number;
  collegeId?: number;
  collegeIds?: number[];
  courseId?: number;
  branchId?: number;
  branchIds?: number[];
  batch?: string;
  yearOfStudy?: number;
  semester?: number;
  section?: string;
  academicYear?: string;
  studentStatus?: string;
  studentType?: string;
}): Promise<MonthlyAttendanceAnalyticsResult> {
  const now = new Date();
  const year = filters.year && Number.isFinite(filters.year) ? filters.year : now.getFullYear();
  const month =
    filters.month && Number.isFinite(filters.month) && filters.month >= 1 && filters.month <= 12
      ? filters.month
      : now.getMonth() + 1;

  const startDate = `${year}-${String(month).padStart(2, "0")}-01`;
  const lastDay = new Date(year, month, 0).getDate();
  const endDate = `${year}-${String(month).padStart(2, "0")}-${String(lastDay).padStart(2, "0")}`;

  const monthNames = [
    "January", "February", "March", "April", "May", "June",
    "July", "August", "September", "October", "November", "December",
  ];
  const monthName = `${monthNames[month - 1]} ${year}`;

  const students = await loadScopeStudents({
    collegeId: filters.collegeId,
    collegeIds: filters.collegeIds,
    courseId: filters.courseId,
    branchId: filters.branchId,
    branchIds: filters.branchIds,
    batch: filters.batch,
    year: filters.yearOfStudy,
    semester: filters.semester,
    section: filters.section,
    studentStatus: filters.studentStatus,
    studentType: filters.studentType,
  });

  const where = [
    "cs.session_date >= ?",
    "cs.session_date <= ?",
    "cs.status <> 'cancelled'",
  ];
  const params: unknown[] = [startDate, endDate];

  if (filters.collegeId) {
    where.push("cs.college_id = ?");
    params.push(filters.collegeId);
  } else if (filters.collegeIds?.length) {
    where.push(`cs.college_id IN (${filters.collegeIds.map(() => "?").join(",")})`);
    params.push(...filters.collegeIds);
  }
  if (filters.courseId) {
    where.push("p.course_id = ?");
    params.push(filters.courseId);
  }
  if (filters.branchId) {
    where.push("cs.branch_id = ?");
    params.push(filters.branchId);
  } else if (filters.branchIds?.length) {
    where.push(`cs.branch_id IN (${filters.branchIds.map(() => "?").join(",")})`);
    params.push(...filters.branchIds);
  }
  if (filters.batch) {
    where.push("p.batch = ?");
    params.push(filters.batch);
  }
  if (filters.yearOfStudy != null) {
    where.push("p.year_of_study = ?");
    params.push(filters.yearOfStudy);
  }
  if (filters.semester != null) {
    where.push("(p.semester_number = ? OR cs.semester_number = ?)");
    params.push(filters.semester, filters.semester);
  }
  if (filters.section) {
    where.push("COALESCE(NULLIF(TRIM(cs.section_name), ''), NULLIF(TRIM(p.section_name), '')) = ?");
    params.push(filters.section);
  }
  if (filters.academicYear) {
    where.push("(p.academic_year_label = ? OR cs.academic_year_label = ?)");
    params.push(filters.academicYear, filters.academicYear);
  }

  type StudentAggRow = RowDataPacket & {
    student_db_id: number;
    total_conducted: number;
    present_count: number;
    absent_count: number;
    od_count: number;
    leave_count: number;
  };

  type DaySummaryRow = RowDataPacket & {
    session_date: string;
    day_of_week: string;
    total_sessions: number;
    posted_sessions: number;
    present_count: number;
    absent_count: number;
  };

  const [studentRows, dayRows] = await Promise.all([
    queryAcademic<StudentAggRow[]>(
      `
      SELECT
        aps.student_db_id,
        COUNT(DISTINCT cs.id) AS total_conducted,
        SUM(CASE WHEN aps.status IN ('present', 'od') THEN 1 ELSE 0 END) AS present_count,
        SUM(CASE WHEN aps.status = 'absent' THEN 1 ELSE 0 END) AS absent_count,
        SUM(CASE WHEN aps.status = 'od' THEN 1 ELSE 0 END) AS od_count,
        SUM(CASE WHEN aps.status = 'leave' THEN 1 ELSE 0 END) AS leave_count
      FROM ap_attendance_post_students aps
      INNER JOIN ap_attendance_posts ap ON ap.id = aps.attendance_post_id
      INNER JOIN ap_class_sessions cs ON cs.id = ap.class_session_id
      INNER JOIN ap_timetable_plans p ON p.id = cs.plan_id
      WHERE ${where.join(" AND ")}
      GROUP BY aps.student_db_id
      `,
      params,
    ),
    queryAcademic<DaySummaryRow[]>(
      `
      SELECT
        DATE_FORMAT(cs.session_date, '%Y-%m-%d') AS session_date,
        cs.day_of_week,
        COUNT(DISTINCT cs.id) AS total_sessions,
        SUM(CASE WHEN ap.id IS NOT NULL THEN 1 ELSE 0 END) AS posted_sessions,
        SUM(COALESCE(ap.present_count, 0)) AS present_count,
        SUM(COALESCE(ap.absent_count, 0)) AS absent_count
      FROM ap_class_sessions cs
      INNER JOIN ap_timetable_plans p ON p.id = cs.plan_id
      LEFT JOIN ap_attendance_posts ap ON ap.class_session_id = cs.id
      WHERE ${where.join(" AND ")}
      GROUP BY cs.session_date, cs.day_of_week
      ORDER BY cs.session_date
      `,
      params,
    ),
  ]);

  const aggMap = new Map<number, StudentAggRow>();
  for (const row of studentRows) {
    aggMap.set(Number(row.student_db_id), row);
  }

  let safeCount = 0;
  let warningCount = 0;
  let criticalCount = 0;

  const studentsList = students.map((s) => {
    const agg = aggMap.get(Number(s.id));
    const totalSlots = Number(agg?.total_conducted ?? 0);
    const presentCount = Number(agg?.present_count ?? 0);
    const absentCount = Number(agg?.absent_count ?? 0);
    const odCount = Number(agg?.od_count ?? 0);
    const leaveCount = Number(agg?.leave_count ?? 0);

    const percentage =
      totalSlots > 0 ? Math.round((presentCount / totalSlots) * 1000) / 10 : 0;

    let status: "good" | "warning" | "critical" = "good";
    if (percentage >= 75) {
      status = "good";
      safeCount++;
    } else if (percentage >= 65) {
      status = "warning";
      warningCount++;
    } else {
      status = "critical";
      criticalCount++;
    }

    return {
      id: String(s.id),
      studentDbId: Number(s.id),
      name: s.student_name || "Unknown",
      pinNo: s.pin_no || null,
      admissionNo: s.admission_number,
      course: s.course || null,
      branch: s.branch || null,
      year: filters.yearOfStudy ?? (s.current_year ? Number(s.current_year) : null),
      semester: filters.semester ?? (s.current_semester ? Number(s.current_semester) : null),
      studentStatus: s.student_status ?? "Regular",
      studentType: s.stud_type ?? null,
      hasPhoto: Boolean(s.has_photo),
      totalSlots,
      presentCount,
      absentCount,
      odCount,
      leaveCount,
      percentage,
      status,
    };
  });

  const totalConductedSessions = dayRows.reduce(
    (acc, d) => acc + Number(d.posted_sessions || 0),
    0,
  );
  const totalPresentMarks = dayRows.reduce((acc, d) => acc + Number(d.present_count || 0), 0);
  const totalAbsentMarks = dayRows.reduce((acc, d) => acc + Number(d.absent_count || 0), 0);
  const totalMarks = totalPresentMarks + totalAbsentMarks;
  const avgAttendancePct =
    totalMarks > 0 ? Math.round((totalPresentMarks / totalMarks) * 1000) / 10 : 0;

  return {
    month,
    year,
    monthName,
    students: studentsList,
    daySummaries: dayRows.map((d) => {
      const tot = Number(d.present_count || 0) + Number(d.absent_count || 0);
      return {
        date: d.session_date,
        dayOfWeek: d.day_of_week,
        totalSessions: Number(d.total_sessions || 0),
        postedSessions: Number(d.posted_sessions || 0),
        presentCount: Number(d.present_count || 0),
        absentCount: Number(d.absent_count || 0),
        avgPct: tot > 0 ? Math.round((Number(d.present_count) / tot) * 1000) / 10 : 0,
      };
    }),
    summary: {
      totalStudents: studentsList.length,
      totalSessionsConducted: totalConductedSessions,
      avgAttendancePct,
      safeCount,
      warningCount,
      criticalCount,
    },
  };
}

export type SemesterAttendanceAnalyticsResult = {
  semester: number | null;
  academicYear: string | null;
  students: Array<{
    id: string;
    studentDbId: number;
    name: string;
    pinNo: string | null;
    admissionNo: string;
    course: string | null;
    branch: string | null;
    year: number | null;
    semester: number | null;
    studentStatus?: string | null;
    studentType?: string | null;
    hasPhoto: boolean;
    totalClasses: number;
    presentCount: number;
    absentCount: number;
    odCount: number;
    leaveCount: number;
    percentage: number;
    eligibility: "Eligible" | "Condonation Required" | "Detained";
    subjectBreakdown: Array<{
      subjectCode: string;
      subjectName: string;
      total: number;
      present: number;
      percentage: number;
    }>;
  }>;
  summary: {
    totalStudents: number;
    eligibleCount: number;
    condonationCount: number;
    detainedCount: number;
    avgAttendancePct: number;
    totalClassesConducted: number;
  };
  bands: Array<{ label: string; count: number; percentage: number }>;
};

export async function getSemesterAttendanceAnalytics(filters: {
  semester?: number;
  academicYear?: string;
  collegeId?: number;
  collegeIds?: number[];
  courseId?: number;
  branchId?: number;
  branchIds?: number[];
  batch?: string;
  yearOfStudy?: number;
  section?: string;
  studentStatus?: string;
  studentType?: string;
}): Promise<SemesterAttendanceAnalyticsResult> {
  const students = await loadScopeStudents({
    collegeId: filters.collegeId,
    collegeIds: filters.collegeIds,
    courseId: filters.courseId,
    branchId: filters.branchId,
    branchIds: filters.branchIds,
    batch: filters.batch,
    year: filters.yearOfStudy,
    semester: filters.semester,
    section: filters.section,
    studentStatus: filters.studentStatus,
    studentType: filters.studentType,
  });

  const where = ["cs.status <> 'cancelled'"];
  const params: unknown[] = [];

  if (filters.semester != null) {
    where.push("p.semester_number = ?");
    params.push(filters.semester);
  }
  if (filters.academicYear) {
    where.push("p.academic_year_label = ?");
    params.push(filters.academicYear);
  }
  if (filters.collegeId) {
    where.push("cs.college_id = ?");
    params.push(filters.collegeId);
  } else if (filters.collegeIds?.length) {
    where.push(`cs.college_id IN (${filters.collegeIds.map(() => "?").join(",")})`);
    params.push(...filters.collegeIds);
  }
  if (filters.courseId) {
    where.push("p.course_id = ?");
    params.push(filters.courseId);
  }
  if (filters.branchId) {
    where.push("cs.branch_id = ?");
    params.push(filters.branchId);
  } else if (filters.branchIds?.length) {
    where.push(`cs.branch_id IN (${filters.branchIds.map(() => "?").join(",")})`);
    params.push(...filters.branchIds);
  }
  if (filters.batch) {
    where.push("p.batch = ?");
    params.push(filters.batch);
  }
  if (filters.yearOfStudy != null) {
    where.push("p.year_of_study = ?");
    params.push(filters.yearOfStudy);
  }
  if (filters.section) {
    where.push("cs.section_name = ?");
    params.push(filters.section);
  }

  type OverallRow = RowDataPacket & {
    student_db_id: number;
    total_conducted: number;
    present_count: number;
    absent_count: number;
    od_count: number;
    leave_count: number;
  };

  type SubjectRow = RowDataPacket & {
    student_db_id: number;
    subject_code: string | null;
    subject_name: string | null;
    total_sessions: number;
    present_count: number;
  };

  const [studentRows, subjectRows] = await Promise.all([
    queryAcademic<OverallRow[]>(
      `
      SELECT
        aps.student_db_id,
        COUNT(DISTINCT cs.id) AS total_conducted,
        SUM(CASE WHEN aps.status IN ('present', 'od') THEN 1 ELSE 0 END) AS present_count,
        SUM(CASE WHEN aps.status = 'absent' THEN 1 ELSE 0 END) AS absent_count,
        SUM(CASE WHEN aps.status = 'od' THEN 1 ELSE 0 END) AS od_count,
        SUM(CASE WHEN aps.status = 'leave' THEN 1 ELSE 0 END) AS leave_count
      FROM ap_attendance_post_students aps
      INNER JOIN ap_attendance_posts ap ON ap.id = aps.attendance_post_id
      INNER JOIN ap_class_sessions cs ON cs.id = ap.class_session_id
      INNER JOIN ap_timetable_plans p ON p.id = cs.plan_id
      WHERE ${where.join(" AND ")}
      GROUP BY aps.student_db_id
      `,
      params,
    ),
    queryAcademic<SubjectRow[]>(
      `
      SELECT
        aps.student_db_id,
        COALESCE(NULLIF(TRIM(cs.subject_code), ''), 'GEN') AS subject_code,
        COALESCE(NULLIF(TRIM(cs.subject_name), ''), 'General') AS subject_name,
        COUNT(DISTINCT cs.id) AS total_sessions,
        SUM(CASE WHEN aps.status IN ('present', 'od') THEN 1 ELSE 0 END) AS present_count
      FROM ap_attendance_post_students aps
      INNER JOIN ap_attendance_posts ap ON ap.id = aps.attendance_post_id
      INNER JOIN ap_class_sessions cs ON cs.id = ap.class_session_id
      INNER JOIN ap_timetable_plans p ON p.id = cs.plan_id
      WHERE ${where.join(" AND ")}
      GROUP BY aps.student_db_id, cs.subject_code, cs.subject_name
      ORDER BY cs.subject_name
      `,
      params,
    ),
  ]);

  const aggMap = new Map<number, OverallRow>();
  for (const r of studentRows) aggMap.set(Number(r.student_db_id), r);

  const subjectsByStudent = new Map<number, SubjectRow[]>();
  for (const s of subjectRows) {
    const list = subjectsByStudent.get(Number(s.student_db_id)) || [];
    list.push(s);
    subjectsByStudent.set(Number(s.student_db_id), list);
  }

  let eligibleCount = 0;
  let condonationCount = 0;
  let detainedCount = 0;
  let totalConductedClassesMax = 0;

  let band90 = 0;
  let band75 = 0;
  let band65 = 0;
  let bandBelow65 = 0;

  const studentsList = students.map((s) => {
    const agg = aggMap.get(Number(s.id));
    const totalClasses = Number(agg?.total_conducted ?? 0);
    const presentCount = Number(agg?.present_count ?? 0);
    const absentCount = Number(agg?.absent_count ?? 0);
    const odCount = Number(agg?.od_count ?? 0);
    const leaveCount = Number(agg?.leave_count ?? 0);

    if (totalClasses > totalConductedClassesMax) {
      totalConductedClassesMax = totalClasses;
    }

    const percentage =
      totalClasses > 0 ? Math.round((presentCount / totalClasses) * 1000) / 10 : 0;

    let eligibility: "Eligible" | "Condonation Required" | "Detained" = "Eligible";
    if (percentage >= 75) {
      eligibility = "Eligible";
      eligibleCount++;
    } else if (percentage >= 65) {
      eligibility = "Condonation Required";
      condonationCount++;
    } else {
      eligibility = "Detained";
      detainedCount++;
    }

    if (percentage >= 90) band90++;
    else if (percentage >= 75) band75++;
    else if (percentage >= 65) band65++;
    else bandBelow65++;

    const studentSubs = subjectsByStudent.get(Number(s.id)) || [];
    const subjectBreakdown = studentSubs.map((sub) => {
      const tot = Number(sub.total_sessions || 0);
      const pr = Number(sub.present_count || 0);
      return {
        subjectCode: sub.subject_code || "GEN",
        subjectName: sub.subject_name || "General",
        total: tot,
        present: pr,
        percentage: tot > 0 ? Math.round((pr / tot) * 1000) / 10 : 0,
      };
    });

    return {
      id: String(s.id),
      studentDbId: Number(s.id),
      name: s.student_name || "Unknown",
      pinNo: s.pin_no || null,
      admissionNo: s.admission_number,
      course: s.course || null,
      branch: s.branch || null,
      year: filters.yearOfStudy ?? (s.current_year ? Number(s.current_year) : null),
      semester: filters.semester ?? (s.current_semester ? Number(s.current_semester) : null),
      studentStatus: s.student_status ?? "Regular",
      studentType: s.stud_type ?? null,
      hasPhoto: Boolean(s.has_photo),
      totalClasses,
      presentCount,
      absentCount,
      odCount,
      leaveCount,
      percentage,
      eligibility,
      subjectBreakdown,
    };
  });

  const totalPr = studentsList.reduce((acc, s) => acc + s.presentCount, 0);
  const totalCl = studentsList.reduce((acc, s) => acc + s.totalClasses, 0);
  const avgAttendancePct =
    totalCl > 0 ? Math.round((totalPr / totalCl) * 1000) / 10 : 0;

  const totalStudents = studentsList.length;
  const bands = [
    {
      label: "90%+",
      count: band90,
      percentage: totalStudents > 0 ? Math.round((band90 / totalStudents) * 100) : 0,
    },
    {
      label: "75–89%",
      count: band75,
      percentage: totalStudents > 0 ? Math.round((band75 / totalStudents) * 100) : 0,
    },
    {
      label: "65–74%",
      count: band65,
      percentage: totalStudents > 0 ? Math.round((band65 / totalStudents) * 100) : 0,
    },
    {
      label: "Below 65%",
      count: bandBelow65,
      percentage: totalStudents > 0 ? Math.round((bandBelow65 / totalStudents) * 100) : 0,
    },
  ];

  return {
    semester: filters.semester ?? null,
    academicYear: filters.academicYear ?? null,
    students: studentsList,
    summary: {
      totalStudents,
      eligibleCount,
      condonationCount,
      detainedCount,
      avgAttendancePct,
      totalClassesConducted: totalConductedClassesMax,
    },
    bands,
  };
}

export type SlotItem = {
  sessionId: number;
  sessionDate?: string;
  slotLabel: string;
  startTime: string;
  endTime: string;
  section: string | null;
  subjectName: string | null;
  subjectCode: string | null;
  facultyName: string | null;
  status: string;
  posted: boolean;
  presentCount: number;
  absentCount: number;
  odCount: number;
  leaveCount: number;
  attendancePct: number;
};

export type SectionSlotStats = {
  sectionName: string;
  totalStudents: number;
  totalSessions: number;
  postedSessions: number;
  pendingSessions: number;
  totalPresent: number;
  totalAbsent: number;
  slotPresentMarks?: number;
  slotAbsentMarks?: number;
  totalOd: number;
  totalLeave: number;
  attendancePct: number;
  slots: SlotItem[];
};

export type CollegeCourseBranchYearSlotStats = {
  collegeId: number;
  collegeName: string;
  collegeCode: string;
  courseId: number;
  courseName: string;
  courseCode: string;
  branchId: number;
  branchName: string;
  branchCode: string;
  yearOfStudy: number;
  yearLabel: string;
  semesterNumber: number | null;
  totalStudents: number;
  totalSessions: number;
  postedSessions: number;
  pendingSessions: number;
  totalPresent: number;
  totalAbsent: number;
  slotPresentMarks?: number;
  slotAbsentMarks?: number;
  totalOd: number;
  totalLeave: number;
  attendancePct: number;
  sections: SectionSlotStats[];
  slots: SlotItem[];
};

export type SlotsAttendanceSummaryResult = {
  date: string;
  summary: {
    totalColleges: number;
    totalCourses: number;
    totalBranches: number;
    totalStudents: number;
    totalSessions: number;
    postedSessions: number;
    pendingSessions: number;
    overallPresent: number;
    overallAbsent: number;
    overallAttendancePct: number;
  };
  groups: CollegeCourseBranchYearSlotStats[];
};

export async function getSlotsAttendanceSummary(filters: {
  date?: string;
  startDate?: string;
  endDate?: string;
  collegeId?: number;
  collegeIds?: number[];
  courseId?: number;
  branchId?: number;
  branchIds?: number[];
  batch?: string;
  year?: number;
  semester?: number;
  academicYear?: string;
  studentStatus?: string;
  studentType?: string;
}): Promise<SlotsAttendanceSummaryResult> {
  const date = filters.date && /^\d{4}-\d{2}-\d{2}$/.test(filters.date) ? filters.date : todayIso();
  const startDate =
    filters.startDate && /^\d{4}-\d{2}-\d{2}$/.test(filters.startDate) ? filters.startDate : date;
  const endDate =
    filters.endDate && /^\d{4}-\d{2}-\d{2}$/.test(filters.endDate) && filters.endDate >= startDate
      ? filters.endDate
      : startDate;
  const statusToFilter = (filters.studentStatus || filters.studentType || "Regular").trim();
  const studentWhere: string[] = [];
  const studentParams: unknown[] = [];
  if (statusToFilter && statusToFilter.toLowerCase() !== "all") {
    studentWhere.push("TRIM(COALESCE(s.student_status, '')) COLLATE utf8mb4_unicode_ci = ? COLLATE utf8mb4_unicode_ci");
    studentParams.push(statusToFilter);
  } else {
    studentWhere.push("(s.student_status IS NULL OR LOWER(TRIM(s.student_status)) NOT IN ('relieved', 'discontinued', 'inactive', 'cancelled'))");
  }

  // 1. Fetch colleges, courses, branches from student_db
  const colleges = await queryStudent<(RowDataPacket & { id: number; name: string; code: string })[]>(
    "SELECT id, name, code FROM colleges WHERE is_active = 1 OR is_active IS NULL",
  );
  const collegeMap = new Map(colleges.map((c) => [c.id, c]));

  const courses = await queryStudent<(RowDataPacket & { id: number; college_id: number; name: string; code: string })[]>(
    "SELECT id, college_id, name, code FROM courses WHERE is_active = 1 OR is_active IS NULL",
  );
  const courseMap = new Map(courses.map((c) => [c.id, c]));

  const branches = await queryStudent<(RowDataPacket & { id: number; course_id: number; name: string; code: string })[]>(
    "SELECT id, course_id, name, code FROM course_branches WHERE is_active = 1 OR is_active IS NULL",
  );
  const branchMap = new Map(branches.map((b) => [b.id, b]));

  // 2. Fetch student enrollment counts per (college_id, course_id, branch_id, current_year, section)
  const studentRows = await queryStudent<(RowDataPacket & { college_id: number; course_id: number; branch_id: number; current_year: number; section_name: string; total_students: number })[]>(`
    SELECT 
      s.college_id,
      s.course_id,
      s.branch_id,
      s.current_year,
      COALESCE(NULLIF(TRIM(ss.section_name COLLATE utf8mb4_unicode_ci), ''), NULLIF(TRIM(s.section COLLATE utf8mb4_unicode_ci), ''), 'A') as section_name,
      COUNT(DISTINCT s.id) as total_students
    FROM students s
    LEFT JOIN student_sections ss ON ss.student_id = s.id
    WHERE ${studentWhere.join(" AND ")}
    GROUP BY s.college_id, s.course_id, s.branch_id, s.current_year, section_name
  `, studentParams);

  const studentCountMap = new Map<string, number>();
  const sectionStudentCountMap = new Map<string, number>();
  for (const s of studentRows) {
    const cohortKey = `${s.college_id}_${s.course_id}_${s.branch_id}_${s.current_year}`;
    const secKey = `${cohortKey}_${(s.section_name || 'A').toUpperCase()}`;
    const count = Number(s.total_students || 0);
    studentCountMap.set(cohortKey, (studentCountMap.get(cohortKey) || 0) + count);
    sectionStudentCountMap.set(secKey, (sectionStudentCountMap.get(secKey) || 0) + count);
  }

  // 3. Query class sessions on the date / date range
  const where = [
    startDate === endDate ? "cs.session_date = ?" : "cs.session_date BETWEEN ? AND ?",
    "COALESCE(cs.status, '') NOT IN ('cancelled', 'archived')",
    "((p.status = 'published' AND COALESCE(p.is_sandbox, 0) = 0) OR ap.id IS NOT NULL)",
  ];
  const params: unknown[] = startDate === endDate ? [startDate] : [startDate, endDate];

  if (filters.collegeId) {
    where.push("cs.college_id = ?");
    params.push(filters.collegeId);
  } else if (filters.collegeIds?.length) {
    where.push(`cs.college_id IN (${filters.collegeIds.map(() => "?").join(",")})`);
    params.push(...filters.collegeIds);
  }
  if (filters.courseId) {
    where.push("p.course_id = ?");
    params.push(filters.courseId);
  }
  if (filters.branchId) {
    where.push("cs.branch_id = ?");
    params.push(filters.branchId);
  } else if (filters.branchIds?.length) {
    where.push(`cs.branch_id IN (${filters.branchIds.map(() => "?").join(",")})`);
    params.push(...filters.branchIds);
  }
  if (filters.batch) {
    where.push("p.batch = ?");
    params.push(filters.batch);
  }
  if (filters.year != null) {
    where.push("p.year_of_study = ?");
    params.push(filters.year);
  }
  if (filters.semester != null) {
    where.push("p.semester_number = ?");
    params.push(filters.semester);
  }
  if (filters.academicYear) {
    where.push("p.academic_year_label = ?");
    params.push(filters.academicYear);
  }

  type SessionRow = RowDataPacket & {
    session_id: number;
    session_date: string;
    college_id: number;
    course_id: number;
    branch_id: number;
    year_of_study: number;
    semester_number: number | null;
    section_name: string | null;
    start_time: string | null;
    end_time: string | null;
    slot_label: string;
    batch_label: string | null;
    plan_status: string | null;
    subject_code: string | null;
    subject_name: string | null;
    faculty_name: string | null;
    status: string;
    post_id: number | null;
    present_count: number | null;
    absent_count: number | null;
    od_count: number | null;
    leave_count: number | null;
  };

  const rawSessions = await queryAcademic<SessionRow[]>(`
    SELECT 
      cs.id as session_id,
      DATE_FORMAT(cs.session_date, '%Y-%m-%d') as session_date,
      cs.college_id,
      p.course_id,
      cs.branch_id,
      p.year_of_study,
      p.semester_number,
      cs.section_name,
      cs.start_time,
      cs.end_time,
      COALESCE(ts.label, CONCAT('P', cs.period_slot_id)) as slot_label,
      cs.batch_label,
      p.status as plan_status,
      cs.subject_code,
      cs.subject_name,
      sl.display_name as faculty_name,
      cs.status,
      ap.id as post_id,
      ap.present_count,
      ap.absent_count,
      ap.od_count,
      ap.leave_count,
      ap.lesson_plan_topic_id,
      ap.lesson_plan_topic_name,
      ap.lesson_plan_topic_completion,
      ap.lesson_plan_topic_notes
    FROM ap_class_sessions cs
    JOIN ap_timetable_plans p ON p.id = cs.plan_id
    LEFT JOIN ap_timing_template_slots ts ON ts.id = COALESCE(cs.timing_slot_id, cs.period_slot_id)
    LEFT JOIN ap_staff_link sl ON sl.id = cs.faculty_staff_link_id
    LEFT JOIN ap_attendance_posts ap ON ap.class_session_id = cs.id
    WHERE ${where.join(" AND ")}
    ORDER BY cs.college_id, p.course_id, cs.branch_id, p.year_of_study, cs.start_time, cs.id
  `, params);

  const sessions = deduplicateDaySessionsBySlot(rawSessions);

  // 4. Query distinct student headcount per section from attendance post students
  const postedPostIds = sessions
    .map((s) => s.post_id)
    .filter((id): id is number => id != null);

  type DistinctAttendanceRow = RowDataPacket & {
    college_id: number;
    course_id: number;
    branch_id: number;
    year_of_study: number;
    section_name: string;
    distinct_present: number;
    total_roster_students: number;
  };

  const distinctAttendanceMap = new Map<string, { distinctPresent: number; totalRoster: number }>();
  if (postedPostIds.length > 0) {
    const distinctRows = await queryAcademic<DistinctAttendanceRow[]>(`
      SELECT 
        cs.college_id,
        p.course_id,
        cs.branch_id,
        p.year_of_study,
        COALESCE(NULLIF(TRIM(cs.section_name), ''), 'A') as section_name,
        COUNT(DISTINCT CASE WHEN aps.status IN ('present', 'od') THEN aps.student_db_id END) as distinct_present,
        COUNT(DISTINCT aps.student_db_id) as total_roster_students
      FROM ap_attendance_posts ap
      JOIN ap_class_sessions cs ON cs.id = ap.class_session_id
      JOIN ap_timetable_plans p ON p.id = cs.plan_id
      JOIN ap_attendance_post_students aps ON aps.attendance_post_id = ap.id
      WHERE ap.id IN (${postedPostIds.map(() => "?").join(",")})
      GROUP BY cs.college_id, p.course_id, cs.branch_id, p.year_of_study, COALESCE(NULLIF(TRIM(cs.section_name), ''), 'A')
    `, postedPostIds);

    for (const r of distinctRows) {
      const secKey = `${r.college_id}_${r.course_id}_${r.branch_id}_${r.year_of_study}_${String(r.section_name).trim().toUpperCase()}`;
      distinctAttendanceMap.set(secKey, {
        distinctPresent: Number(r.distinct_present || 0),
        totalRoster: Number(r.total_roster_students || 0),
      });
    }
  }

  // 5. Group by (college_id, course_id, branch_id, year_of_study)
  const groupMap = new Map<string, CollegeCourseBranchYearSlotStats>();

  for (const sess of sessions) {
    const key = `${sess.college_id}_${sess.course_id}_${sess.branch_id}_${sess.year_of_study}`;
    let item = groupMap.get(key);
    if (!item) {
      const col = collegeMap.get(sess.college_id);
      const crs = courseMap.get(sess.course_id);
      const br = branchMap.get(sess.branch_id);
      const studentCountKey = `${sess.college_id}_${sess.course_id}_${sess.branch_id}_${sess.year_of_study}`;
      const totalStudents = studentCountMap.get(studentCountKey) || 0;

      const yearRoman =
        sess.year_of_study === 1
          ? "I"
          : sess.year_of_study === 2
            ? "II"
            : sess.year_of_study === 3
              ? "III"
              : sess.year_of_study === 4
                ? "IV"
                : String(sess.year_of_study);

      item = {
        collegeId: sess.college_id,
        collegeName: col?.name || `College ${sess.college_id}`,
        collegeCode: col?.code || `C${sess.college_id}`,
        courseId: sess.course_id,
        courseName: crs?.name || `Course ${sess.course_id}`,
        courseCode: crs?.code || `CRS${sess.course_id}`,
        branchId: sess.branch_id,
        branchName: br?.name || `Branch ${sess.branch_id}`,
        branchCode: br?.code || `BR${sess.branch_id}`,
        yearOfStudy: sess.year_of_study,
        yearLabel: `${yearRoman} Year`,
        semesterNumber: sess.semester_number,
        totalStudents,
        totalSessions: 0,
        postedSessions: 0,
        pendingSessions: 0,
        totalPresent: 0,
        totalAbsent: 0,
        slotPresentMarks: 0,
        slotAbsentMarks: 0,
        totalOd: 0,
        totalLeave: 0,
        attendancePct: 0,
        sections: [],
        slots: [],
      };
      groupMap.set(key, item);
    }

    item.totalSessions++;
    const isPosted = sess.post_id != null;
    const pCount = Number(sess.present_count || 0);
    const aCount = Number(sess.absent_count || 0);
    const odCount = Number(sess.od_count || 0);
    const lvCount = Number(sess.leave_count || 0);

    if (isPosted) {
      item.postedSessions++;
      item.slotPresentMarks = (item.slotPresentMarks || 0) + pCount;
      item.slotAbsentMarks = (item.slotAbsentMarks || 0) + aCount;
      item.totalOd += odCount;
      item.totalLeave += lvCount;
    } else {
      item.pendingSessions++;
    }

    const slotTotal = pCount + aCount;
    const slotPct = slotTotal > 0 ? Math.round((pCount / slotTotal) * 100) : 0;

    item.slots.push({
      sessionId: sess.session_id,
      sessionDate: sess.session_date,
      slotLabel: sess.slot_label,
      startTime: sess.start_time ? String(sess.start_time).slice(0, 5) : "",
      endTime: sess.end_time ? String(sess.end_time).slice(0, 5) : "",
      section: sess.section_name,
      subjectName: sess.subject_name,
      subjectCode: sess.subject_code,
      facultyName: sess.faculty_name,
      status: sess.status,
      posted: isPosted,
      presentCount: pCount,
      absentCount: aCount,
      odCount,
      leaveCount: lvCount,
      attendancePct: slotPct,
    });
  }

  // Calculate headcount numbers and percentages per section and group
  const groups = Array.from(groupMap.values()).map((g) => {
    // Group slots by section and count unique period hours (deduplicating split lab batches on the same slot)
    const sectionMap = new Map<string, SectionSlotStats>();
    const sectionHourMap = new Map<string, Map<string, boolean[]>>();
    for (const slot of g.slots) {
      const secName = (slot.section || "A").trim().toUpperCase();
      let sStats = sectionMap.get(secName);
      if (!sStats) {
        const secStudentKey = `${g.collegeId}_${g.courseId}_${g.branchId}_${g.yearOfStudy}_${secName}`;
        const secStudents = sectionStudentCountMap.get(secStudentKey) || 0;
        sStats = {
          sectionName: secName,
          totalStudents: secStudents,
          totalSessions: 0,
          postedSessions: 0,
          pendingSessions: 0,
          totalPresent: 0,
          totalAbsent: 0,
          slotPresentMarks: 0,
          slotAbsentMarks: 0,
          totalOd: 0,
          totalLeave: 0,
          attendancePct: 0,
          slots: [],
        };
        sectionMap.set(secName, sStats);
        sectionHourMap.set(secName, new Map());
      }
      const hourKey = `${(slot as { sessionDate?: string }).sessionDate || ""}::${slot.startTime}::${slot.slotLabel}`;
      const hourMap = sectionHourMap.get(secName)!;
      const arr = hourMap.get(hourKey) ?? [];
      arr.push(slot.posted);
      hourMap.set(hourKey, arr);

      if (slot.posted) {
        sStats.slotPresentMarks = (sStats.slotPresentMarks || 0) + slot.presentCount;
        sStats.slotAbsentMarks = (sStats.slotAbsentMarks || 0) + slot.absentCount;
        sStats.totalOd += slot.odCount;
        sStats.totalLeave += slot.leaveCount;
      }
      sStats.slots.push(slot);
    }

    for (const [secName, sStats] of sectionMap.entries()) {
      const hourMap = sectionHourMap.get(secName);
      if (hourMap) {
        for (const statuses of hourMap.values()) {
          sStats.totalSessions += 1;
          if (statuses.every(Boolean)) {
            sStats.postedSessions += 1;
          } else {
            sStats.pendingSessions += 1;
          }
        }
      }
    }

    if (sectionMap.size === 0) {
      sectionMap.set("A", {
        sectionName: "A",
        totalStudents: g.totalStudents,
        totalSessions: 0,
        postedSessions: 0,
        pendingSessions: 0,
        totalPresent: 0,
        totalAbsent: 0,
        slotPresentMarks: 0,
        slotAbsentMarks: 0,
        totalOd: 0,
        totalLeave: 0,
        attendancePct: 0,
        slots: [],
      });
    }

    const sections = Array.from(sectionMap.values()).map((sec) => {
      const secKey = `${g.collegeId}_${g.courseId}_${g.branchId}_${g.yearOfStudy}_${sec.sectionName}`;
      const distinctInfo = distinctAttendanceMap.get(secKey);

      let secStudents = sec.totalStudents;
      if (secStudents === 0 && distinctInfo?.totalRoster) {
        secStudents = distinctInfo.totalRoster;
      }
      if (secStudents === 0 && g.totalStudents > 0) {
        secStudents = Math.round(g.totalStudents / Math.max(1, sectionMap.size));
      }

      // Compute actual student headcount present and absent for the day
      let secPresentStudents = 0;
      let secAbsentStudents = 0;

      if (sec.postedSessions > 0) {
        if (distinctInfo) {
          secPresentStudents = Math.min(secStudents, distinctInfo.distinctPresent);
          secAbsentStudents = Math.max(0, secStudents - secPresentStudents);
        } else {
          const avgPresent = Math.round((sec.slotPresentMarks || 0) / sec.postedSessions);
          secPresentStudents = Math.min(secStudents, avgPresent);
          secAbsentStudents = Math.max(0, secStudents - secPresentStudents);
        }
      }

      const slotTotalMarks = (sec.slotPresentMarks || 0) + (sec.slotAbsentMarks || 0);
      const secPct = slotTotalMarks > 0
        ? Math.round(((sec.slotPresentMarks || 0) / slotTotalMarks) * 100)
        : secStudents > 0 && sec.postedSessions > 0
          ? Math.round((secPresentStudents / secStudents) * 100)
          : 0;

      return {
        ...sec,
        totalStudents: secStudents,
        totalPresent: secPresentStudents,
        totalAbsent: secAbsentStudents,
        attendancePct: secPct,
      };
    }).sort((a, b) => a.sectionName.localeCompare(b.sectionName));

    const totalCalculatedStudents = sections.reduce((acc, s) => acc + s.totalStudents, 0);
    const totalGroupPresent = sections.reduce((acc, s) => acc + s.totalPresent, 0);
    const totalGroupAbsent = sections.reduce((acc, s) => acc + s.totalAbsent, 0);
    const totalGroupSlotPresent = sections.reduce((acc, s) => acc + (s.slotPresentMarks || 0), 0);
    const totalGroupSlotAbsent = sections.reduce((acc, s) => acc + (s.slotAbsentMarks || 0), 0);
    const totalGroupSlotMarks = totalGroupSlotPresent + totalGroupSlotAbsent;

    const groupAttPct = totalGroupSlotMarks > 0
      ? Math.round((totalGroupSlotPresent / totalGroupSlotMarks) * 100)
      : totalCalculatedStudents > 0 && g.postedSessions > 0
        ? Math.round((totalGroupPresent / totalCalculatedStudents) * 100)
        : 0;

    return {
      ...g,
      totalStudents: totalCalculatedStudents > 0 ? totalCalculatedStudents : g.totalStudents,
      totalPresent: totalGroupPresent,
      totalAbsent: totalGroupAbsent,
      slotPresentMarks: totalGroupSlotPresent,
      slotAbsentMarks: totalGroupSlotAbsent,
      attendancePct: groupAttPct,
      sections,
    };
  });

  // Calculate overall summary
  const distinctColleges = new Set(groups.map((g) => g.collegeId));
  const distinctCourses = new Set(groups.map((g) => g.courseId));
  const distinctBranches = new Set(groups.map((g) => g.branchId));
  const totalStudents = groups.reduce((acc, g) => acc + g.totalStudents, 0);
  const totalSessions = groups.reduce((acc, g) => acc + g.totalSessions, 0);
  const postedSessions = groups.reduce((acc, g) => acc + g.postedSessions, 0);
  const pendingSessions = groups.reduce((acc, g) => acc + g.pendingSessions, 0);
  const overallPresent = groups.reduce((acc, g) => acc + g.totalPresent, 0);
  const overallAbsent = groups.reduce((acc, g) => acc + g.totalAbsent, 0);
  const overallSlotPresent = groups.reduce((acc, g) => acc + (g.slotPresentMarks || 0), 0);
  const overallSlotAbsent = groups.reduce((acc, g) => acc + (g.slotAbsentMarks || 0), 0);
  const overallSlotTotal = overallSlotPresent + overallSlotAbsent;
  const overallAttendancePct = overallSlotTotal > 0
    ? Math.round((overallSlotPresent / overallSlotTotal) * 100)
    : totalStudents > 0 && postedSessions > 0
      ? Math.round((overallPresent / totalStudents) * 100)
      : 0;

  return {
    date,
    summary: {
      totalColleges: distinctColleges.size,
      totalCourses: distinctCourses.size,
      totalBranches: distinctBranches.size,
      totalStudents,
      totalSessions,
      postedSessions,
      pendingSessions,
      overallPresent,
      overallAbsent,
      overallAttendancePct,
    },
    groups,
  };
}

/** Kept so command center can reuse session stats without Student DB period_slots. */
export async function getTodaySessionCounts(filters: {
  collegeId?: number;
  collegeIds?: number[];
  branchId?: number;
  branchIds?: number[];
} = {}) {
  const analytics = await getAttendanceAnalytics(filters);
  return analytics.today;
}

export async function getSubjectWiseStudentAttendance(filters: {
  mode?: "range" | "month" | "semester";
  startDate?: string;
  endDate?: string;
  month?: number;
  monthYear?: number;
  collegeId?: number;
  collegeIds?: number[];
  courseId?: number;
  branchId?: number;
  branchIds?: number[];
  batch?: string;
  yearOfStudy?: number;
  semester?: number;
  section?: string;
  academicYear?: string;
  studentStatus?: string;
  studentType?: string;
}) {
  const mode = filters.mode === "month" || filters.mode === "semester" ? filters.mode : "range";
  const now = new Date();
  let startDate = filters.startDate;
  let endDate = filters.endDate;
  let periodLabel = "";

  if (mode === "month") {
    const y = filters.monthYear && Number.isFinite(filters.monthYear) ? filters.monthYear : now.getFullYear();
    const m =
      filters.month && Number.isFinite(filters.month) && filters.month >= 1 && filters.month <= 12
        ? filters.month
        : now.getMonth() + 1;
    startDate = `${y}-${String(m).padStart(2, "0")}-01`;
    const lastDay = new Date(y, m, 0).getDate();
    endDate = `${y}-${String(m).padStart(2, "0")}-${String(lastDay).padStart(2, "0")}`;
    const monthNames = [
      "January", "February", "March", "April", "May", "June",
      "July", "August", "September", "October", "November", "December",
    ];
    periodLabel = `${monthNames[m - 1]} ${y}`;
  } else if (mode === "range") {
    const today = todayIso();
    startDate = startDate || today;
    endDate = endDate || startDate;
    periodLabel = startDate === endDate ? startDate : `${startDate} to ${endDate}`;
  } else {
    periodLabel = filters.semester
      ? `Semester ${filters.semester}${filters.academicYear ? ` (${filters.academicYear})` : ""}`
      : `Semester Total${filters.academicYear ? ` (${filters.academicYear})` : ""}`;
  }

  const students = await loadScopeStudents({
    collegeId: filters.collegeId,
    collegeIds: filters.collegeIds,
    courseId: filters.courseId,
    branchId: filters.branchId,
    branchIds: filters.branchIds,
    batch: filters.batch,
    year: filters.yearOfStudy,
    semester: filters.semester,
    section: filters.section,
    studentStatus: filters.studentStatus,
    studentType: filters.studentType,
  });

  const scopeWhere: string[] = [
    "COALESCE(cs.status, '') <> 'archived'",
    "COALESCE(p.is_sandbox, 0) = 0",
    "(p.status = 'published' OR ap.id IS NOT NULL)",
  ];
  const scopeParams: unknown[] = [];

  if (mode !== "semester" && startDate && endDate) {
    scopeWhere.push("cs.session_date >= ?", "cs.session_date <= ?");
    scopeParams.push(startDate, endDate);
  }
  if (filters.collegeId) {
    scopeWhere.push("cs.college_id = ?");
    scopeParams.push(filters.collegeId);
  } else if (filters.collegeIds?.length) {
    scopeWhere.push(`cs.college_id IN (${filters.collegeIds.map(() => "?").join(",")})`);
    scopeParams.push(...filters.collegeIds);
  }
  if (filters.courseId) {
    scopeWhere.push("p.course_id = ?");
    scopeParams.push(filters.courseId);
  }
  if (filters.branchId) {
    scopeWhere.push("cs.branch_id = ?");
    scopeParams.push(filters.branchId);
  } else if (filters.branchIds?.length) {
    scopeWhere.push(`cs.branch_id IN (${filters.branchIds.map(() => "?").join(",")})`);
    scopeParams.push(...filters.branchIds);
  }
  if (filters.batch) {
    scopeWhere.push("p.batch = ?");
    scopeParams.push(filters.batch);
  }
  if (filters.yearOfStudy != null) {
    scopeWhere.push("p.year_of_study = ?");
    scopeParams.push(filters.yearOfStudy);
  }
  if (filters.semester != null) {
    scopeWhere.push("(p.semester_number = ? OR cs.semester_number = ?)");
    scopeParams.push(filters.semester, filters.semester);
  }
  if (filters.section) {
    scopeWhere.push("COALESCE(NULLIF(TRIM(cs.section_name), ''), NULLIF(TRIM(p.section_name), '')) = ?");
    scopeParams.push(filters.section);
  }
  if (filters.academicYear) {
    scopeWhere.push("(p.academic_year_label = ? OR cs.academic_year_label = ?)");
    scopeParams.push(filters.academicYear, filters.academicYear);
  }

  const customHolidays = await listCustomHolidays({
    startDate: mode !== "semester" && startDate ? startDate : "2000-01-01",
    endDate: mode !== "semester" && endDate ? endDate : "2099-12-31",
    scope: {
      collegeId: filters.collegeId ?? undefined,
      courseId: filters.courseId ?? undefined,
      branchId: filters.branchId ?? undefined,
      batch: filters.batch ?? undefined,
      yearOfStudy: filters.yearOfStudy ?? undefined,
      semesterNumber: filters.semester ?? undefined,
    },
  }).catch(() => []);
  const holidayDates = Array.from(
    new Set(customHolidays.map((h) => h.holidayDate).filter(Boolean)),
  );
  const holidayDateCond =
    holidayDates.length > 0
      ? `DATE_FORMAT(cs.session_date, '%Y-%m-%d') IN (${holidayDates.map(() => "?").join(",")})`
      : "0=1";
  const isDailyHolidaySql = `EXISTS (
    SELECT 1 FROM ap_daily_timetable_activities dta_h
    WHERE dta_h.timetable_date = cs.session_date
      AND dta_h.branch_id = cs.branch_id
      AND dta_h.timing_slot_id = COALESCE(cs.timing_slot_id, cs.period_slot_id)
      AND (
        UPPER(TRIM(dta_h.change_type)) = 'HOLIDAY'
        OR UPPER(TRIM(COALESCE(dta_h.new_subject_name, ''))) = 'DECLARED HOLIDAY'
      )
      AND (
        dta_h.section_name IS NULL
        OR dta_h.section_name = ''
        OR LOWER(TRIM(dta_h.section_name)) = LOWER(TRIM(COALESCE(NULLIF(TRIM(cs.section_name), ''), NULLIF(TRIM(p.section_name), ''))))
      )
  )`;
  const isHolidaySql = `(cs.status = 'holiday' OR UPPER(TRIM(COALESCE(cs.subject_name, ''))) = 'DECLARED HOLIDAY' OR ${holidayDateCond} OR ${isDailyHolidaySql})`;

  const effectiveSubjectIdExpr =
    "COALESCE(CASE WHEN dta.change_type = 'PERIOD_CHANGE' AND dta.new_subject_id IS NOT NULL THEN dta.new_subject_id END, cs.subject_id)";
  const effectiveSubjectNameExpr =
    "COALESCE(NULLIF(TRIM(CASE WHEN dta.change_type = 'PERIOD_CHANGE' AND dta.new_subject_id IS NOT NULL THEN dta.new_subject_name ELSE cs.subject_name END), ''), 'General')";
  const effectiveSubjectCodeExpr =
    "COALESCE(NULLIF(TRIM(CASE WHEN dta.change_type = 'PERIOD_CHANGE' AND dta.new_subject_id IS NOT NULL THEN dta.new_subject_code ELSE cs.subject_code END), ''), '')";

  const dtaJoinSql = `
    LEFT JOIN (
      SELECT d1.timetable_date, d1.branch_id,
             COALESCE(NULLIF(TRIM(d1.section_name), ''), '') AS sec_key,
             d1.timing_slot_id,
             d1.change_type, d1.new_subject_id, d1.new_subject_code, d1.new_subject_name
      FROM ap_daily_timetable_activities d1
      INNER JOIN (
        SELECT MAX(id) AS max_id
        FROM ap_daily_timetable_activities
        WHERE COALESCE(is_split, 0) = 0
        GROUP BY timetable_date, branch_id, COALESCE(NULLIF(TRIM(section_name), ''), ''), timing_slot_id
      ) dmax ON dmax.max_id = d1.id
    ) dta ON dta.timetable_date = cs.session_date
         AND dta.branch_id = cs.branch_id
         AND dta.timing_slot_id = COALESCE(cs.timing_slot_id, cs.period_slot_id)
         AND (
           dta.sec_key = ''
           OR LOWER(dta.sec_key) = LOWER(COALESCE(NULLIF(TRIM(cs.section_name), ''), NULLIF(TRIM(p.section_name), ''), ''))
         )
  `;

  const where = [
    ...scopeWhere,
    "COALESCE(cs.status, '') <> 'cancelled'",
    `NOT ${isHolidaySql}`,
    "COALESCE(cs.attendance_mandatory, 1) = 1",
    `${effectiveSubjectIdExpr} IS NOT NULL`,
    `${effectiveSubjectIdExpr} > 0`,
    `UPPER(TRIM(${effectiveSubjectNameExpr})) NOT IN ('LIBRARY', 'SPORTS', 'APTITUDE', 'SOFT SKILLS', 'SOFT SKILL', 'CRT', 'GAMES', 'GENERAL', 'SPECIAL SLOT')`,
  ];
  const params: unknown[] = [...scopeParams, ...holidayDates];

  type StudentSubjectRow = RowDataPacket & {
    student_db_id: number;
    subject_name: string;
    subject_code: string;
    total_sessions: number;
    present_count: number;
    absent_count: number;
    od_count: number;
    leave_count: number;
  };

  type SubjectSummaryRow = RowDataPacket & {
    subject_id: number | null;
    subject_name: string;
    subject_code: string;
    total_sessions: number;
    posted_sessions: number;
  };

  type TallyRow = RowDataPacket & {
    planned_hours: number;
    holiday_hours: number;
    cancelled_hours: number;
    special_hours: number;
  };

  const [studentSubjectRows, subjectSummaryRows, tallyRows] = await Promise.all([
    queryAcademic<StudentSubjectRow[]>(
      `
      SELECT
        aps.student_db_id,
        ${effectiveSubjectNameExpr} AS subject_name,
        MAX(${effectiveSubjectCodeExpr}) AS subject_code,
        COUNT(DISTINCT cs.id) AS total_sessions,
        SUM(CASE WHEN aps.status IN ('present', 'od') THEN 1 ELSE 0 END) AS present_count,
        SUM(CASE WHEN aps.status = 'absent' THEN 1 ELSE 0 END) AS absent_count,
        SUM(CASE WHEN aps.status = 'od' THEN 1 ELSE 0 END) AS od_count,
        SUM(CASE WHEN aps.status = 'leave' THEN 1 ELSE 0 END) AS leave_count
      FROM ap_attendance_post_students aps
      INNER JOIN ap_attendance_posts ap ON ap.id = aps.attendance_post_id
      INNER JOIN ap_class_sessions cs ON cs.id = ap.class_session_id
      LEFT JOIN ap_timetable_plans p ON p.id = cs.plan_id
      ${dtaJoinSql}
      WHERE ${where.join(" AND ")}
      GROUP BY aps.student_db_id, ${effectiveSubjectNameExpr}
      `,
      params,
    ),
    queryAcademic<SubjectSummaryRow[]>(
      `
      SELECT
        MAX(${effectiveSubjectIdExpr}) AS subject_id,
        ${effectiveSubjectNameExpr} AS subject_name,
        MAX(${effectiveSubjectCodeExpr}) AS subject_code,
        COUNT(DISTINCT cs.id) AS total_sessions,
        COUNT(DISTINCT CASE WHEN ap.id IS NOT NULL THEN cs.id END) AS posted_sessions
      FROM ap_class_sessions cs
      LEFT JOIN ap_attendance_posts ap ON ap.class_session_id = cs.id
      LEFT JOIN ap_timetable_plans p ON p.id = cs.plan_id
      ${dtaJoinSql}
      WHERE ${where.join(" AND ")}
      GROUP BY ${effectiveSubjectNameExpr}
      ORDER BY subject_name ASC
      `,
      params,
    ),
    queryAcademic<TallyRow[]>(
      `
      SELECT
        COUNT(DISTINCT cs.id) AS planned_hours,
        COUNT(DISTINCT CASE WHEN ap.id IS NULL AND ${isHolidaySql} THEN cs.id END) AS holiday_hours,
        COUNT(DISTINCT CASE WHEN ap.id IS NULL AND cs.status = 'cancelled' AND NOT ${isHolidaySql} THEN cs.id END) AS cancelled_hours,
        COUNT(DISTINCT CASE
          WHEN COALESCE(cs.status, '') <> 'cancelled'
           AND NOT ${isHolidaySql}
           AND (
             COALESCE(cs.attendance_mandatory, 1) = 0
             OR cs.subject_id IS NULL
             OR cs.subject_id <= 0
             OR UPPER(TRIM(COALESCE(cs.subject_name, ''))) IN ('LIBRARY', 'SPORTS', 'APTITUDE', 'SOFT SKILLS', 'SOFT SKILL', 'CRT', 'GAMES', 'GENERAL', 'SPECIAL SLOT')
           )
          THEN cs.id
        END) AS special_hours
      FROM ap_class_sessions cs
      LEFT JOIN ap_attendance_posts ap ON ap.class_session_id = cs.id
      LEFT JOIN ap_timetable_plans p ON p.id = cs.plan_id
      WHERE ${scopeWhere.join(" AND ")}
      `,
      [...holidayDates, ...holidayDates, ...holidayDates, ...scopeParams],
    ),
  ]);

  const tally = tallyRows[0];
  const plannedHours = Number(tally?.planned_hours ?? 0);
  const holidayHours = Number(tally?.holiday_hours ?? 0);
  const cancelledHours = Number(tally?.cancelled_hours ?? 0);
  const specialHours = Number(tally?.special_hours ?? 0);

  const subjects = subjectSummaryRows.map((row) => ({
    subjectId: row.subject_id ? Number(row.subject_id) : null,
    subjectName: String(row.subject_name || "General"),
    subjectCode: String(row.subject_code || ""),
    totalSessions: Number(row.total_sessions || 0),
    postedSessions: Number(row.posted_sessions || 0),
  }));
  const totalScheduledHours = subjects.reduce((acc, s) => acc + s.totalSessions, 0);
  const totalPostedHours = subjects.reduce((acc, s) => acc + s.postedSessions, 0);

  const rowsByStudent = new Map<number, StudentSubjectRow[]>();
  for (const r of studentSubjectRows) {
    const sid = Number(r.student_db_id);
    const list = rowsByStudent.get(sid) ?? [];
    list.push(r);
    rowsByStudent.set(sid, list);
  }

  let eligibleCount = 0;
  let condonationCount = 0;
  let detainedCount = 0;

  const studentItems = students.map((s) => {
    const subRows = rowsByStudent.get(Number(s.id)) ?? [];
    const bySubject: Record<
      string,
      {
        total: number;
        present: number;
        absent: number;
        od: number;
        leave: number;
        percentage: number;
      }
    > = {};

    let overallTotal = 0;
    let overallPresent = 0;
    let overallAbsent = 0;
    let overallOd = 0;
    let overallLeave = 0;

    for (const sr of subRows) {
      const name = String(sr.subject_name || "General");
      const tot = Number(sr.total_sessions || 0);
      const pr = Number(sr.present_count || 0);
      const ab = Number(sr.absent_count || 0);
      const od = Number(sr.od_count || 0);
      const lv = Number(sr.leave_count || 0);
      bySubject[name] = {
        total: tot,
        present: pr,
        absent: ab,
        od,
        leave: lv,
        percentage: tot > 0 ? Math.round((pr / tot) * 1000) / 10 : 0,
      };
      overallTotal += tot;
      overallPresent += pr;
      overallAbsent += ab;
      overallOd += od;
      overallLeave += lv;
    }

    const overallPct =
      overallTotal > 0 ? Math.round((overallPresent / overallTotal) * 1000) / 10 : 0;

    if (overallTotal > 0) {
      if (overallPct >= 75) eligibleCount += 1;
      else if (overallPct >= 65) condonationCount += 1;
      else detainedCount += 1;
    }

    return {
      studentDbId: Number(s.id),
      admissionNumber: s.admission_number,
      pinNo: s.pin_no,
      studentName: s.student_name,
      section: s.section,
      bySubject,
      overall: {
        total: overallTotal,
        present: overallPresent,
        absent: overallAbsent,
        od: overallOd,
        leave: overallLeave,
        percentage: overallPct,
      },
    };
  });

  return {
    mode,
    periodLabel,
    startDate: startDate ?? null,
    endDate: endDate ?? null,
    summary: {
      totalStudents: studentItems.length,
      totalSubjects: subjects.length,
      totalScheduledHours,
      totalPostedHours,
      plannedHours,
      holidayHours,
      cancelledHours,
      specialHours,
      unpostedHours: Math.max(0, totalScheduledHours - totalPostedHours),
      eligibleCount,
      condonationCount,
      detainedCount,
    },
    subjects,
    students: studentItems,
  };
}

export async function updateAttendanceSessionTopic(
  sessionId: number,
  input: {
    lessonPlanTopicId?: number | null;
    lessonPlanTopicName?: string | null;
    lessonPlanTopicCompletion?: string | null;
    lessonPlanTopicNotes?: string | null;
    requiredFacultyStaffLinkId?: number | null;
  },
) {
  await ensureAttendanceTopicColumns();
  const row = await loadSessionContext(sessionId);
  if (!row) {
    throw Object.assign(new Error("Class session not found"), { status: 404 });
  }
  if (
    input.requiredFacultyStaffLinkId != null &&
    Number(row.faculty_staff_link_id) !== Number(input.requiredFacultyStaffLinkId)
  ) {
    throw Object.assign(
      new Error("You can only update topics for your own assigned classes"),
      { status: 403 },
    );
  }

  const siblingRows = await findSiblingSessions(row);
  const postIds = siblingRows
    .map((s) => (s.post_id ? Number(s.post_id) : null))
    .filter((id): id is number => id != null);

  if (postIds.length === 0) {
    throw Object.assign(
      new Error("Attendance has not been posted for this session yet."),
      { status: 400 },
    );
  }

  const topicId =
    input.lessonPlanTopicId != null && Number.isFinite(Number(input.lessonPlanTopicId))
      ? Number(input.lessonPlanTopicId)
      : null;
  const topicName = input.lessonPlanTopicName?.trim() || null;
  const topicCompletion = input.lessonPlanTopicCompletion?.trim() || null;
  const topicNotes =
    topicCompletion === "partial" || topicCompletion === "50_completed"
      ? input.lessonPlanTopicNotes?.trim() || null
      : null;

  await executeAcademic(
    `
    UPDATE ap_attendance_posts
    SET lesson_plan_topic_id = ?,
        lesson_plan_topic_name = ?,
        lesson_plan_topic_completion = ?,
        lesson_plan_topic_notes = ?
    WHERE id IN (${postIds.map(() => "?").join(",")})
    `,
    [topicId, topicName, topicCompletion, topicNotes, ...postIds],
  );

  return {
    success: true,
    sessionId,
    lessonPlanTopicId: topicId,
    lessonPlanTopicName: topicName,
    lessonPlanTopicCompletion: topicCompletion,
    lessonPlanTopicNotes: topicNotes,
  };
}

export { todayIso };


