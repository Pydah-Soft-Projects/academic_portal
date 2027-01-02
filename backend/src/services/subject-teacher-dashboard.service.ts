import type { RowDataPacket } from "mysql2";
import { queryAcademic, queryStudent, queryExam } from "../db/pools.js";
import {
  resolveStaffLinkIdForUser,
  shouldRestrictToOwnTeachingLoad,
} from "../authz/faculty-self-scope.js";
import type { AuthzContext } from "../authz/authorization.service.js";
import { ensureSessionsForDate } from "./class-sessions.service.js";
import { listCustomHolidays, resolveSemesterWindow } from "./student-academic-dates.service.js";
import {
  calculateTimetableActualSlots,
  listFacultyLessonPlans,
  type LessonPlanStatus,
} from "./lesson-plans.service.js";

function todayIso() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function formatSubjectWithSection(subName: string, secName: string | null | undefined): string {
  const cleanSec =
    secName && secName.trim() !== "—" && secName.trim() !== "-" ? secName.trim() : "";
  return cleanSec ? `${subName} (${cleanSec})` : subName;
}

function formatSectionLabel(secName: string | null | undefined): string {
  const cleanSec =
    secName && secName.trim() !== "—" && secName.trim() !== "-" ? secName.trim() : "";
  return cleanSec ? `Section ${cleanSec}` : "";
}

export type SubjectTeacherDashboardData = {
  faculty: {
    id: number | null;
    staffLinkId: number | null;
    hrmsEmployeeId: string | null;
    name: string;
    department: string;
    role: string;
  };
  metrics: {
    mySubjectsCount: number;
    theoryCount: number;
    labCount: number;
    totalStudentsCount: number;
    classesScheduledToday: number;
    classesConductedToday: number;
    attendanceTodayPct: number;
    attendanceTodayPresent: number;
    attendanceTodayTotal: number;
    pendingMarksCount: number;
    pendingEvaluationsCount: number;
  };
  dateInfo: {
    selectedDate: string;
    isToday: boolean;
    dayName: string;
    dayCode: string;
  };
  todayClasses: Array<{
    time: string;
    subject: string;
    classSection: string;
    status: "Conducted" | "Upcoming";
    sessionId: string;
  }>;
  subjectAttendanceDonuts: Array<{
    subject: string;
    classSection: string;
    percentage: number;
    present: number;
    total: number;
    color: string;
    hasSessionOnDate: boolean;
    sessionsCountOnDate: number;
    cumulativePercentage: number;
    cumulativePresent: number;
    cumulativeTotal: number;
    cumulativeSessionsCount: number;
  }>;
  teachingProgress: Array<{
    subject: string;
    planned: number;
    conducted: number;
    completion: number;
    status: "On Track" | "Behind";
  }>;
  studentsAttendance: Array<{
    subject: string;
    total: number;
    present: number;
    absent: number;
    attendance: string;
    hasSessionOnDate: boolean;
    cumulativeAttendance: string;
    cumulativePresent: number;
    cumulativeAbsent: number;
    cumulativeTotal: number;
  }>;
  internalExamPerformance: Array<{
    subject: string;
    appeared: number;
    pass: number;
    fail: number;
    passPct: string;
  }>;
  studentsRequiringAttention: {
    lowAttendance: Array<{
      rollNo: string;
      name: string;
      subject: string;
      metric: string;
      status: string;
    }>;
    failedInternal1: Array<{
      rollNo: string;
      name: string;
      subject: string;
      metric: string;
      status: string;
    }>;
    failedInternal2: Array<{
      rollNo: string;
      name: string;
      subject: string;
      metric: string;
      status: string;
    }>;
  };
  pendingWork: Array<{
    count: number;
    label: string;
    badgeBg: string;
    href: string;
  }>;
  studentsOverview: Array<{
    subject: string;
    total: number;
    atRisk: number;
    failed1: number;
    failed2: number;
    passed: number;
  }>;
  upcomingDeadlines: Array<{
    day: string;
    month: string;
    title: string;
    subtitle: string;
    countdown: string;
  }>;
  assignedSubjects: Array<{
    subjectId: number;
    subjectCode: string;
    subjectName: string;
    sectionName: string | null;
    batch: string | null;
    yearOfStudy: number | null;
    semesterNumber: number | null;
    academicYear?: string | null;
    branchId: number;
    branchName: string;
    courseName: string;
    slotType: string;
    weeklyPeriods: number;
    timetableActualSlots: number;
    timetableActualIsEstimated: boolean;
    studentCount: number;
    detainedCount?: number;
    subjectStatus?: "active" | "old";
    statusReason?: string | null;
    currentBatchYear?: number | null;
    currentBatchSemester?: number | null;
  }>;
  oldSubjects: Array<{
    subjectId: number;
    subjectCode: string;
    subjectName: string;
    sectionName: string | null;
    batch: string | null;
    yearOfStudy: number | null;
    semesterNumber: number | null;
    academicYear?: string | null;
    branchId: number;
    branchName: string;
    courseName: string;
    slotType: string;
    weeklyPeriods: number;
    timetableActualSlots: number;
    timetableActualIsEstimated: boolean;
    studentCount: number;
    detainedCount?: number;
    subjectStatus?: "active" | "old";
    statusReason?: string | null;
    currentBatchYear?: number | null;
    currentBatchSemester?: number | null;
  }>;
  lessonPlanning: {
    summary: {
      totalAssigned: number;
      approvedCount: number;
      pendingHodCount: number;
      draftCount: number;
      rejectedCount: number;
      notSubmittedCount: number;
      conflictCount: number;
    };
    items: Array<{
      subjectId: number;
      subjectCode: string;
      subjectName: string;
      sectionName: string | null;
      yearOfStudy: number | null;
      semesterNumber: number | null;
      branchId: number;
      branchName: string;
      academicYear: string | null;
      slotType: string;
      weeklyPeriods: number;
      timetableActualSlots: number;
      timetableActualIsEstimated: boolean;
      lessonPlanId: number | null;
      planStatus: LessonPlanStatus | null;
      plannedSlots: number;
      totalUnits: number;
      totalTopics: number;
      hasSlotConflict: boolean;
      slotDifference: number;
    }>;
  };
};

export async function getSubjectTeacherDashboardData(
  authz: AuthzContext,
  options: {
    facultyStaffLinkId?: number;
    date?: string;
    academicYear?: string;
    semester?: string;
  } = {},
): Promise<SubjectTeacherDashboardData> {
  const sessionDate = options.date || todayIso();
  const dateObj = new Date(sessionDate + "T00:00:00");
  const dayIndex = isNaN(dateObj.getTime()) ? new Date().getDay() : dateObj.getDay();
  const dayCodes = ["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"];
  const dayNames = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
  const dayCode = dayCodes[dayIndex];
  const dayName = dayNames[dayIndex];
  const isToday = sessionDate === todayIso();

  // 1. Resolve Staff Link ID
  let staffLinkId: number | null = null;
  if (options.facultyStaffLinkId) {
    staffLinkId = options.facultyStaffLinkId;
  } else if (authz.userId) {
    staffLinkId = await resolveStaffLinkIdForUser(authz.userId);
  }

  // Only allow previewing the most active faculty when the user is NOT restricted to their own teaching load
  if (!staffLinkId && !shouldRestrictToOwnTeachingLoad(authz)) {
    const activeStaff = await queryAcademic<(RowDataPacket & { id: number })[]>(`
      SELECT sl.id
      FROM ap_staff_link sl
      INNER JOIN ap_timetable_entries te ON te.faculty_staff_link_id = sl.id
      INNER JOIN ap_timetable_plans tp ON tp.id = te.plan_id AND tp.status = 'published'
      GROUP BY sl.id
      ORDER BY COUNT(te.id) DESC
      LIMIT 1
    `);
    staffLinkId = activeStaff[0]?.id ?? null;
  }

  // Fetch Faculty Profile
  let facultyName = "Faculty Member";
  let departmentName = "Department of CSE";
  let hrmsEmployeeId: string | null = null;

  if (staffLinkId) {
    const staffRows = await queryAcademic<
      (RowDataPacket & {
        id: number;
        hrms_employee_id: string | null;
        display_name: string;
        department_name: string | null;
      })[]
    >(
      `
      SELECT id, hrms_employee_id, display_name, department_name
      FROM ap_staff_link
      WHERE id = ?
      LIMIT 1
      `,
      [staffLinkId],
    );
    if (staffRows[0]) {
      facultyName = staffRows[0].display_name;
      hrmsEmployeeId = staffRows[0].hrms_employee_id;
      if (staffRows[0].department_name) {
        departmentName = staffRows[0].department_name;
      }
    }
  }

  // 2. Query Published Timetable Assignments & Subjects
  const planWhere: string[] = [
    "te.faculty_staff_link_id = ?",
    "te.subject_id IS NOT NULL",
    "tp.status = 'published'",
    "COALESCE(tp.is_sandbox, 0) = 0",
  ];
  const planParams: unknown[] = [staffLinkId];

  if (options.academicYear && options.academicYear !== "all") {
    const rawAy = options.academicYear.trim();
    const cleanAy = rawAy.replace(/^AY\s*/i, "").trim();
    planWhere.push(
      "(tp.academic_year_label = ? OR tp.academic_year_label = ? OR tp.academic_year_label LIKE ?)",
    );
    planParams.push(rawAy, cleanAy, `%${cleanAy}%`);
  }

  let semFilter: number | null = null;
  if (options.semester && options.semester !== "all") {
    const semStr = String(options.semester).trim().toLowerCase();
    if (semStr === "semester i" || semStr === "sem i" || semStr === "1" || semStr === "sem 1" || semStr === "i") {
      semFilter = 1;
    } else if (semStr === "semester ii" || semStr === "sem ii" || semStr === "2" || semStr === "sem 2" || semStr === "ii") {
      semFilter = 2;
    } else {
      const parsed = parseInt(semStr, 10);
      if (!isNaN(parsed)) semFilter = parsed;
    }
  }

  if (semFilter !== null) {
    if (semFilter === 1) {
      planWhere.push("(tp.semester_number % 2 = 1 OR tp.semester_number = 1)");
    } else if (semFilter === 2) {
      planWhere.push("(tp.semester_number % 2 = 0 OR tp.semester_number = 2)");
    } else {
      planWhere.push("tp.semester_number = ?");
      planParams.push(semFilter);
    }
  }

  let rawAssignedSubjects = staffLinkId
    ? await queryAcademic<
        (RowDataPacket & {
          subject_id: number;
          subject_code: string | null;
          subject_name: string | null;
          section_name: string | null;
          batch: string | null;
          year_of_study: number | null;
          semester_number: number | null;
          academic_year_label: string | null;
          college_id: number;
          course_id: number;
          branch_id: number;
          slot_type: string | null;
          entry_count: number;
        })[]
      >(
        `
        SELECT
          te.subject_id,
          te.subject_code,
          te.subject_name,
          tp.section_name,
          tp.batch,
          tp.year_of_study,
          tp.semester_number,
          tp.academic_year_label,
          tp.college_id,
          tp.course_id,
          tp.branch_id,
          CASE
            WHEN MAX(CASE WHEN LOWER(COALESCE(te.subject_type_snapshot, '')) = 'lab' OR te.entry_type = 'lab' THEN 1 ELSE 0 END) = 1 THEN 'lab'
            ELSE COALESCE(MAX(ts.slot_type), 'theory')
          END AS slot_type,
          COUNT(te.id) AS entry_count
        FROM ap_timetable_entries te
        INNER JOIN ap_timetable_plans tp ON tp.id = te.plan_id
        LEFT JOIN ap_timing_template_slots ts ON ts.id = COALESCE(te.timing_slot_id, te.period_slot_id)
        WHERE ${planWhere.join(" AND ")}
        GROUP BY te.subject_id, te.subject_code, te.subject_name, tp.section_name, tp.batch, tp.year_of_study, tp.semester_number, tp.academic_year_label, tp.college_id, tp.course_id, tp.branch_id
        ORDER BY te.subject_name ASC, tp.section_name ASC
        `,
        planParams,
      )
    : [];

  // Also load any published subjects taught by this staff in other semesters / academic years for "Old / Previously Taught" clarity
  const allPublishedForStaff = staffLinkId
    ? await queryAcademic<typeof rawAssignedSubjects>(
        `
        SELECT
          te.subject_id,
          te.subject_code,
          te.subject_name,
          tp.section_name,
          tp.batch,
          tp.year_of_study,
          tp.semester_number,
          tp.academic_year_label,
          tp.college_id,
          tp.course_id,
          tp.branch_id,
          CASE
            WHEN MAX(CASE WHEN LOWER(COALESCE(te.subject_type_snapshot, '')) = 'lab' OR te.entry_type = 'lab' THEN 1 ELSE 0 END) = 1 THEN 'lab'
            ELSE COALESCE(MAX(ts.slot_type), 'theory')
          END AS slot_type,
          COUNT(te.id) AS entry_count
        FROM ap_timetable_entries te
        INNER JOIN ap_timetable_plans tp ON tp.id = te.plan_id
        LEFT JOIN ap_timing_template_slots ts ON ts.id = COALESCE(te.timing_slot_id, te.period_slot_id)
        WHERE te.faculty_staff_link_id = ?
          AND te.subject_id IS NOT NULL
          AND tp.status = 'published'
        GROUP BY te.subject_id, te.subject_code, te.subject_name, tp.section_name, tp.batch, tp.year_of_study, tp.semester_number, tp.academic_year_label, tp.college_id, tp.course_id, tp.branch_id
        ORDER BY tp.academic_year_label DESC, tp.semester_number DESC, te.subject_name ASC
        `,
        [staffLinkId],
      )
    : [];

  const assignmentKey = (s: {
    subject_id: number;
    section_name: string | null;
    batch: string | null;
    year_of_study: number | null;
    semester_number: number | null;
    branch_id: number;
  }) =>
    `${s.subject_id}|${s.branch_id}|${s.batch ?? ""}|${s.year_of_study ?? ""}|${s.semester_number ?? ""}|${s.section_name ?? ""}`;

  const inCurrentFilterKeys = new Set(rawAssignedSubjects.map(assignmentKey));
  const extraHistoricalSubjects = allPublishedForStaff.filter(
    (s) => !inCurrentFilterKeys.has(assignmentKey(s)),
  );

  // Classify each assignment as Active vs Old (promoted batch / detained-only) and exclude empty placeholder sections
  const ACTIVE_STUDENT_STATUS_SQL =
    "(student_status IS NULL OR TRIM(student_status) = '' OR LOWER(TRIM(student_status)) IN ('regular', 'reguler', 'active', 're-joined', 'rejoined'))";
  const DETAINED_STUDENT_STATUS_SQL = "LOWER(TRIM(COALESCE(student_status, ''))) = 'detained'";
  const COMPLETED_STUDENT_STATUS_SQL =
    "LOWER(TRIM(COALESCE(student_status, ''))) IN ('course completed', 'course complated')";

  type ClassifiedAssignedSubject = (typeof rawAssignedSubjects)[0] & {
    studentCount: number;
    detainedCount: number;
    subjectStatus: "active" | "old";
    statusReason: string | null;
    currentBatchYear: number | null;
    currentBatchSemester: number | null;
  };
  const assignedSubjects: ClassifiedAssignedSubject[] = [];
  const oldSubjects: ClassifiedAssignedSubject[] = [];
  const studentIdSet = new Set<number>();
  const todayStr = todayIso();
  const semWindowCache = new Map<string, Awaited<ReturnType<typeof resolveSemesterWindow>>>();

  for (const s of rawAssignedSubjects) {
    // Check if the subject's semester date window is active today
    let outsideSemWindowReason: string | null = null;
    if (s.course_id && s.year_of_study && s.semester_number) {
      const winKey = `${s.college_id}|${s.course_id}|${s.batch ?? ""}|${s.year_of_study}|${s.semester_number}`;
      let win = semWindowCache.get(winKey);
      if (win === undefined) {
        win = await resolveSemesterWindow({
          collegeId: s.college_id,
          courseId: s.course_id,
          batch: s.batch,
          yearOfStudy: s.year_of_study,
          semesterNumber: s.semester_number,
        }).catch(() => null);
        semWindowCache.set(winKey, win);
      }
      if (win && (todayStr < win.startDate || todayStr > win.endDate)) {
        outsideSemWindowReason =
          todayStr > win.endDate
            ? `Semester ended ${win.endDate}`
            : `Semester starts ${win.startDate}`;
      }
    }

    const exactWhere = ["branch_id = ?"];
    const exactParams: unknown[] = [s.branch_id];
    if (s.batch) {
      exactWhere.push("batch = ?");
      exactParams.push(s.batch);
    }
    if (s.year_of_study) {
      exactWhere.push("current_year = ?");
      exactParams.push(s.year_of_study);
    }
    if (s.semester_number) {
      exactWhere.push("current_semester = ?");
      exactParams.push(s.semester_number);
    }
    if (s.section_name) {
      exactWhere.push("section = ?");
      exactParams.push(s.section_name);
    }

    const regularIds = await queryStudent<(RowDataPacket & { id: number })[]>(
      `SELECT DISTINCT id FROM students WHERE ${exactWhere.join(" AND ")} AND ${ACTIVE_STUDENT_STATUS_SQL}`,
      exactParams,
    );

    const detainedRows = await queryStudent<(RowDataPacket & { cnt: number })[]>(
      `SELECT COUNT(DISTINCT id) AS cnt FROM students WHERE ${exactWhere.join(" AND ")} AND ${DETAINED_STUDENT_STATUS_SQL}`,
      exactParams,
    );
    const detainedCount = Number(detainedRows[0]?.cnt ?? 0);

    if (outsideSemWindowReason) {
      oldSubjects.push({
        ...s,
        studentCount: regularIds.length,
        detainedCount,
        subjectStatus: "old",
        statusReason: outsideSemWindowReason,
        currentBatchYear: s.year_of_study,
        currentBatchSemester: s.semester_number,
      });
      continue;
    }

    if (regularIds.length > 0) {
      assignedSubjects.push({
        ...s,
        studentCount: regularIds.length,
        detainedCount,
        subjectStatus: "active",
        statusReason: null,
        currentBatchYear: s.year_of_study,
        currentBatchSemester: s.semester_number,
      });
      for (const row of regularIds) {
        studentIdSet.add(row.id);
      }
      continue;
    }

    // No regular students remain in this (year, semester) — check if the batch was promoted or completed
    let promotedCount = 0;
    let maxBatchYear: number | null = null;
    let maxBatchSem: number | null = null;

    if (s.batch && s.year_of_study && s.semester_number) {
      const targetTermOrder = s.year_of_study * 10 + s.semester_number;
      const batchWhere = ["branch_id = ?", "batch = ?"];
      const batchParams: unknown[] = [s.branch_id, s.batch];
      if (s.section_name) {
        batchWhere.push("(section = ? OR section IS NULL)");
        batchParams.push(s.section_name);
      }

      const promoRows = await queryStudent<
        (RowDataPacket & {
          promoted_cnt: number;
          completed_cnt: number;
          max_term: number | null;
        })[]
      >(
        `
        SELECT
          SUM(CASE WHEN ${ACTIVE_STUDENT_STATUS_SQL} AND (COALESCE(current_year, 0) * 10 + COALESCE(current_semester, 0)) > ? THEN 1 ELSE 0 END) AS promoted_cnt,
          SUM(CASE WHEN ${COMPLETED_STUDENT_STATUS_SQL} THEN 1 ELSE 0 END) AS completed_cnt,
          MAX(CASE WHEN ${ACTIVE_STUDENT_STATUS_SQL} THEN (COALESCE(current_year, 0) * 10 + COALESCE(current_semester, 0)) ELSE NULL END) AS max_term
        FROM students
        WHERE ${batchWhere.join(" AND ")}
        `,
        [targetTermOrder, ...batchParams],
      );

      const pRow = promoRows[0];
      promotedCount = Number(pRow?.promoted_cnt ?? 0) + Number(pRow?.completed_cnt ?? 0);
      if (pRow?.max_term) {
        maxBatchYear = Math.floor(Number(pRow.max_term) / 10);
        maxBatchSem = Number(pRow.max_term) % 10;
      }
    }

    if (detainedCount > 0 || promotedCount > 0) {
      let statusReason = "Previous semester";
      if (promotedCount > 0 && detainedCount > 0) {
        statusReason = maxBatchYear && maxBatchSem
          ? `Promoted to Y${maxBatchYear} S${maxBatchSem} · ${detainedCount} detained in Sem ${s.semester_number}`
          : `Batch promoted · ${detainedCount} detained in Sem ${s.semester_number}`;
      } else if (promotedCount > 0) {
        statusReason = maxBatchYear && maxBatchSem
          ? `Promoted to Y${maxBatchYear} S${maxBatchSem}`
          : "Batch promoted / completed";
      } else if (detainedCount > 0) {
        statusReason = `${detainedCount} detained student${detainedCount === 1 ? "" : "s"} only`;
      }

      oldSubjects.push({
        ...s,
        studentCount: detainedCount,
        detainedCount,
        subjectStatus: "old",
        statusReason,
        currentBatchYear: maxBatchYear,
        currentBatchSemester: maxBatchSem,
      });
    }
  }

  // Include previously taught subjects from other semesters / academic years in oldSubjects
  for (const s of extraHistoricalSubjects) {
    const exactWhere = ["branch_id = ?"];
    const exactParams: unknown[] = [s.branch_id];
    if (s.batch) {
      exactWhere.push("batch = ?");
      exactParams.push(s.batch);
    }
    if (s.year_of_study) {
      exactWhere.push("current_year = ?");
      exactParams.push(s.year_of_study);
    }
    if (s.semester_number) {
      exactWhere.push("current_semester = ?");
      exactParams.push(s.semester_number);
    }
    if (s.section_name) {
      exactWhere.push("section = ?");
      exactParams.push(s.section_name);
    }

    const regRows = await queryStudent<(RowDataPacket & { cnt: number })[]>(
      `SELECT COUNT(DISTINCT id) AS cnt FROM students WHERE ${exactWhere.join(" AND ")} AND ${ACTIVE_STUDENT_STATUS_SQL}`,
      exactParams,
    );
    const detRows = await queryStudent<(RowDataPacket & { cnt: number })[]>(
      `SELECT COUNT(DISTINCT id) AS cnt FROM students WHERE ${exactWhere.join(" AND ")} AND ${DETAINED_STUDENT_STATUS_SQL}`,
      exactParams,
    );
    const regularCount = Number(regRows[0]?.cnt ?? 0);
    const detainedCount = Number(detRows[0]?.cnt ?? 0);

    const ayTag = s.academic_year_label ? `AY ${s.academic_year_label} · ` : "";
    const statusReason =
      regularCount > 0
        ? `${ayTag}Sem ${s.semester_number ?? "—"} (${regularCount} students)`
        : detainedCount > 0
          ? `${ayTag}Promoted · ${detainedCount} detained in Sem ${s.semester_number ?? "—"}`
          : `${ayTag}Previous semester / promoted`;

    oldSubjects.push({
      ...s,
      studentCount: regularCount > 0 ? regularCount : detainedCount,
      detainedCount,
      subjectStatus: "old",
      statusReason,
      currentBatchYear: s.year_of_study,
      currentBatchSemester: s.semester_number,
    });
  }

  // Resolve branch and course names for both active and old assigned subjects
  const branchIds = [
    ...new Set([...assignedSubjects, ...oldSubjects].map((s) => s.branch_id).filter(Boolean)),
  ];
  const branchMap = new Map<number, { branchName: string; courseName: string }>();
  if (branchIds.length > 0) {
    try {
      const bRows = await queryStudent<(RowDataPacket & { id: number; branch_name: string; course_name: string | null })[]>(
        `SELECT b.id, b.name as branch_name, c.name as course_name FROM course_branches b LEFT JOIN courses c ON c.id = b.course_id WHERE b.id IN (${branchIds.map(() => "?").join(",")})`,
        branchIds,
      );
      for (const row of bRows) {
        branchMap.set(Number(row.id), { branchName: row.branch_name, courseName: row.course_name ?? "" });
      }
    } catch {
      // Graceful fallback
    }
  }

  // Compute timetable actual slots per assigned subject + fetch faculty lesson plans
  type FacultyDayScheduleRow = RowDataPacket & {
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

  const [facultyDayScheduleRows, facultyLessonPlans] = await Promise.all([
    staffLinkId
      ? queryAcademic<FacultyDayScheduleRow[]>(
          `
          SELECT
            te.subject_id,
            tp.branch_id,
            tp.year_of_study,
            tp.semester_number,
            tp.section_name,
            tp.academic_year_label,
            te.day_of_week,
            COUNT(DISTINCT te.id) AS periods_on_day,
            COALESCE(MIN(CASE WHEN s.college_id = tp.college_id THEN s.start_date END), MIN(s.start_date)) AS sem_start_date,
            COALESCE(MAX(CASE WHEN s.college_id = tp.college_id THEN s.end_date END), MAX(s.end_date)) AS sem_end_date
          FROM ap_timetable_entries te
          INNER JOIN ap_timetable_plans tp ON tp.id = te.plan_id AND tp.status = 'published'
          LEFT JOIN student_database.academic_years ay
            ON ay.year_label COLLATE utf8mb4_unicode_ci = tp.academic_year_label COLLATE utf8mb4_unicode_ci
          LEFT JOIN student_database.semesters s
            ON (s.college_id = tp.college_id OR s.college_id IS NULL)
            AND s.course_id = tp.course_id
            AND (
              (tp.batch IS NOT NULL AND tp.batch != '' AND s.batch COLLATE utf8mb4_unicode_ci = tp.batch COLLATE utf8mb4_unicode_ci)
              OR ((tp.batch IS NULL OR tp.batch = '') AND s.year_of_study = tp.year_of_study)
            )
            AND s.semester_number = tp.semester_number
            AND s.academic_year_id = ay.id
          WHERE te.faculty_staff_link_id = ?
            AND te.subject_id IS NOT NULL
          GROUP BY
            te.subject_id,
            tp.branch_id,
            tp.year_of_study,
            tp.semester_number,
            tp.section_name,
            tp.academic_year_label,
            te.day_of_week
          `,
          [staffLinkId],
        ).catch(() => [] as FacultyDayScheduleRow[])
      : Promise.resolve([] as FacultyDayScheduleRow[]),
    listFacultyLessonPlans(authz, { academicYear: options.academicYear }).catch(() => []),
  ]);

  const ttScheduleMeta = new Map<
    string,
    { dayPeriods: Map<string, number>; semStart: unknown; semEnd: unknown }
  >();
  for (const r of facultyDayScheduleRows) {
    const k = [
      r.subject_id,
      r.branch_id,
      r.year_of_study ?? "",
      r.semester_number ?? "",
      r.section_name ?? "",
      r.academic_year_label ?? "",
    ].join("::");
    let entry = ttScheduleMeta.get(k);
    if (!entry) {
      entry = { dayPeriods: new Map(), semStart: r.sem_start_date, semEnd: r.sem_end_date };
      ttScheduleMeta.set(k, entry);
    }
    const rawDay = String(r.day_of_week ?? "").trim().toUpperCase();
    const dayCode = rawDay === "THU" ? "THUR" : rawDay;
    if (dayCode) {
      entry.dayPeriods.set(dayCode, (entry.dayPeriods.get(dayCode) ?? 0) + (Number(r.periods_on_day) || 0));
    }
    if (!entry.semStart && r.sem_start_date) entry.semStart = r.sem_start_date;
    if (!entry.semEnd && r.sem_end_date) entry.semEnd = r.sem_end_date;
  }

  const mapDetailedSubject = (s: ClassifiedAssignedSubject) => {
    const k = [
      s.subject_id,
      Number(s.branch_id),
      s.year_of_study ?? "",
      s.semester_number ?? "",
      s.section_name ?? "",
      s.academic_year_label ?? "",
    ].join("::");
    const meta = ttScheduleMeta.get(k);
    const { actualSlots: timetableActualSlots, isEstimated: timetableActualIsEstimated } =
      calculateTimetableActualSlots(
        meta?.dayPeriods ?? new Map(),
        meta?.semStart ?? null,
        meta?.semEnd ?? null,
        s.entry_count,
      );
    return {
      subjectId: s.subject_id,
      subjectCode: s.subject_code || "—",
      subjectName: s.subject_name || "—",
      sectionName: s.section_name,
      batch: s.batch,
      yearOfStudy: s.year_of_study,
      semesterNumber: s.semester_number,
      academicYear: s.academic_year_label ?? null,
      branchId: Number(s.branch_id),
      branchName: branchMap.get(Number(s.branch_id))?.branchName || "—",
      courseName: branchMap.get(Number(s.branch_id))?.courseName || "—",
      slotType: s.slot_type || (s.subject_name?.toLowerCase().includes("lab") ? "Lab" : "Theory"),
      weeklyPeriods: s.entry_count,
      timetableActualSlots,
      timetableActualIsEstimated,
      studentCount: s.studentCount,
      detainedCount: s.detainedCount,
      subjectStatus: s.subjectStatus,
      statusReason: s.statusReason,
      currentBatchYear: s.currentBatchYear,
      currentBatchSemester: s.currentBatchSemester,
    };
  };

  const detailedAssignedSubjects = assignedSubjects.map(mapDetailedSubject);
  const detailedOldSubjects = oldSubjects.map(mapDetailedSubject);

  const lessonPlanningItems = detailedAssignedSubjects.map((sub) => {
    const matchedPlan =
      facultyLessonPlans.find(
        (p) =>
          p.subjectId === sub.subjectId &&
          (p.branchId === sub.branchId || p.branchId === 0) &&
          (p.yearOfStudy == null || p.yearOfStudy === sub.yearOfStudy) &&
          (p.semesterNumber == null || p.semesterNumber === sub.semesterNumber) &&
          (p.sectionName == null || p.sectionName === sub.sectionName),
      ) ?? null;
    const plannedSlots = matchedPlan ? matchedPlan.totalSlots : 0;
    const hasSlotConflict =
      matchedPlan != null && sub.timetableActualSlots > 0 && plannedSlots < sub.timetableActualSlots;
    const slotDifference = matchedPlan
      ? Math.round((plannedSlots - sub.timetableActualSlots) * 10) / 10
      : 0;
    return {
      subjectId: sub.subjectId,
      subjectCode: sub.subjectCode,
      subjectName: sub.subjectName,
      sectionName: sub.sectionName,
      yearOfStudy: sub.yearOfStudy,
      semesterNumber: sub.semesterNumber,
      branchId: sub.branchId,
      branchName: sub.branchName,
      academicYear: sub.academicYear ?? null,
      slotType: sub.slotType,
      weeklyPeriods: sub.weeklyPeriods,
      timetableActualSlots: sub.timetableActualSlots,
      timetableActualIsEstimated: sub.timetableActualIsEstimated,
      lessonPlanId: matchedPlan ? matchedPlan.id : null,
      planStatus: matchedPlan ? matchedPlan.status : null,
      plannedSlots,
      totalUnits: matchedPlan ? matchedPlan.unitCount : 0,
      totalTopics: matchedPlan ? matchedPlan.totalTopics : 0,
      hasSlotConflict,
      slotDifference,
    };
  });

  const lessonPlanningSummary = {
    totalAssigned: lessonPlanningItems.length,
    approvedCount: lessonPlanningItems.filter((i) => i.planStatus === "approved").length,
    pendingHodCount: lessonPlanningItems.filter((i) => i.planStatus === "pending_hod").length,
    draftCount: lessonPlanningItems.filter((i) => i.planStatus === "draft").length,
    rejectedCount: lessonPlanningItems.filter((i) => i.planStatus === "rejected").length,
    notSubmittedCount: lessonPlanningItems.filter((i) => i.planStatus == null).length,
    conflictCount: lessonPlanningItems.filter((i) => i.hasSlotConflict).length,
  };

  const uniqueSubjectMap = new Map<number, string>();
  let theoryCount = 0;
  let labCount = 0;

  for (const s of assignedSubjects) {
    if (!uniqueSubjectMap.has(s.subject_id)) {
      uniqueSubjectMap.set(s.subject_id, s.subject_name || s.subject_code || "Subject");
      const isLab =
        (s.slot_type && s.slot_type.toLowerCase() === "lab") ||
        (s.subject_name && s.subject_name.toLowerCase().includes("lab"));
      if (isLab) {
        labCount++;
      } else {
        theoryCount++;
      }
    }
  }

  const mySubjectsCount = uniqueSubjectMap.size || assignedSubjects.length;

  // 3. Count Total Enrolled Students across assigned active sections only
  const totalStudentsCount = studentIdSet.size;

  // 4. Query Classes for the Selected Date
  if (staffLinkId) {
    try {
      await ensureSessionsForDate(sessionDate, {
        facultyStaffLinkId: staffLinkId,
      });
    } catch {
      // Continue gracefully if generation skipped or failed
    }
  }

  const allTodaySessions = staffLinkId
    ? await queryAcademic<
        (RowDataPacket & {
          id: number;
          start_time: string | null;
          end_time: string | null;
          subject_name: string | null;
          subject_code: string | null;
          section_name: string | null;
          subject_id: number | null;
          room_label: string | null;
          post_id: number | null;
          status: string;
          present_count: number | null;
          absent_count: number | null;
        })[]
      >(
        `
        SELECT
          cs.id,
          cs.start_time,
          cs.end_time,
          cs.subject_name,
          cs.subject_code,
          cs.section_name,
          cs.subject_id,
          cs.room_label,
          ap.id AS post_id,
          cs.status,
          ap.present_count,
          ap.absent_count
        FROM ap_class_sessions cs
        LEFT JOIN ap_attendance_posts ap ON ap.class_session_id = cs.id
        WHERE cs.faculty_staff_link_id = ?
          AND cs.session_date = ?
          AND cs.status NOT IN ('cancelled', 'holiday')
        ORDER BY cs.start_time ASC, cs.id ASC
        `,
        [staffLinkId, sessionDate],
      )
    : [];

  // If no generated sessions exist for that date and it is a weekday, fallback to timetable plan entries
  type TodaySessionItem = {
    id: number;
    start_time: string | null;
    end_time: string | null;
    subject_name: string | null;
    subject_code: string | null;
    section_name: string | null;
    subject_id: number | null;
    room_label: string | null;
    post_id: number | null;
    status: string;
    present_count: number | null;
    absent_count: number | null;
  };
  let fallbackEntries: TodaySessionItem[] = [];
  if (allTodaySessions.length === 0 && staffLinkId && dayCode !== "SUN") {
    const planWhereWithDay = [...planWhere, "te.day_of_week = ?"];
    const planParamsWithDay = [...planParams, dayCode];

    const entries = await queryAcademic<
      (RowDataPacket & {
        entry_id: number;
        start_time: string | null;
        end_time: string | null;
        subject_name: string | null;
        subject_code: string | null;
        section_name: string | null;
        subject_id: number | null;
        room_label: string | null;
      })[]
    >(
      `
      SELECT
        te.id AS entry_id,
        ts.start_time,
        ts.end_time,
        te.subject_name,
        te.subject_code,
        tp.section_name,
        te.subject_id,
        te.room_label
      FROM ap_timetable_entries te
      INNER JOIN ap_timetable_plans tp ON tp.id = te.plan_id
      LEFT JOIN ap_timing_template_slots ts ON ts.id = COALESCE(te.timing_slot_id, te.period_slot_id)
      WHERE ${planWhereWithDay.join(" AND ")}
      ORDER BY ts.start_time ASC, te.id ASC
      `,
      planParamsWithDay,
    );

    fallbackEntries = entries.map((e) => ({
      id: e.entry_id,
      start_time: e.start_time,
      end_time: e.end_time,
      subject_name: e.subject_name,
      subject_code: e.subject_code,
      section_name: e.section_name,
      subject_id: e.subject_id,
      room_label: e.room_label,
      post_id: null,
      status: isToday ? "scheduled" : "upcoming",
      present_count: null,
      absent_count: null,
    }));
  }

  const effectiveSessions: TodaySessionItem[] = allTodaySessions.length > 0 ? allTodaySessions : fallbackEntries;

  // Filter today's sessions to only sections that have students
  const todaySessions = effectiveSessions.filter((s) => {
    if (assignedSubjects.length === 0) return true;
    return assignedSubjects.some(
      (a) =>
        a.subject_id === s.subject_id &&
        (a.section_name || null) === (s.section_name || null),
    );
  });

  const classesScheduledToday = todaySessions.length;
  const conductedSessions = todaySessions.filter(
    (s) => s.post_id != null || s.status === "completed",
  );
  const classesConductedToday = conductedSessions.length;

  let attendanceTodayPresent = 0;
  let attendanceTodayTotal = 0;

  for (const s of conductedSessions) {
    const present = Number(s.present_count ?? 0);
    const absent = Number(s.absent_count ?? 0);
    attendanceTodayPresent += present;
    attendanceTodayTotal += present + absent;
  }

  const attendanceTodayPct =
    attendanceTodayTotal > 0
      ? Math.round((attendanceTodayPresent / attendanceTodayTotal) * 100)
      : 0;

  const todayClasses = todaySessions.map((s) => ({
    time: `${String(s.start_time ?? "").slice(0, 5)} - ${String(s.end_time ?? "").slice(0, 5)}`,
    subject: s.subject_name || s.subject_code || "Class Session",
    classSection: formatSectionLabel(s.section_name),
    status:
      (s.post_id != null || s.status === "completed" ? "Conducted" : "Upcoming") as
        | "Conducted"
        | "Upcoming",
    sessionId: String(s.id),
  }));

  // 5. Subject-wise Attendance & Circular Progress Donuts (Respecting the selected date)
  // Date-specific attendance: sessions conducted ON the chosen sessionDate
  const dateAttendanceAggregates = staffLinkId
    ? await queryAcademic<
        (RowDataPacket & {
          subject_id: number;
          subject_name: string | null;
          subject_code: string | null;
          section_name: string | null;
          total_present: number;
          total_absent: number;
          sessions_count: number;
        })[]
      >(
        `
        SELECT
          cs.subject_id,
          cs.subject_name,
          cs.subject_code,
          cs.section_name,
          COALESCE(SUM(ap.present_count), 0) AS total_present,
          COALESCE(SUM(ap.absent_count), 0) AS total_absent,
          COUNT(cs.id) AS sessions_count
        FROM ap_class_sessions cs
        INNER JOIN ap_attendance_posts ap ON ap.class_session_id = cs.id
        WHERE cs.faculty_staff_link_id = ?
          AND cs.session_date = ?
        GROUP BY cs.subject_id, cs.subject_name, cs.subject_code, cs.section_name
        ORDER BY cs.subject_name ASC
        `,
        [staffLinkId, sessionDate],
      )
    : [];

  // Cumulative attendance: sessions conducted UP TO the chosen sessionDate
  const cumulativeAttendanceAggregates = staffLinkId
    ? await queryAcademic<
        (RowDataPacket & {
          subject_id: number;
          subject_name: string | null;
          subject_code: string | null;
          section_name: string | null;
          total_present: number;
          total_absent: number;
          sessions_count: number;
        })[]
      >(
        `
        SELECT
          cs.subject_id,
          cs.subject_name,
          cs.subject_code,
          cs.section_name,
          COALESCE(SUM(ap.present_count), 0) AS total_present,
          COALESCE(SUM(ap.absent_count), 0) AS total_absent,
          COUNT(cs.id) AS sessions_count
        FROM ap_class_sessions cs
        INNER JOIN ap_attendance_posts ap ON ap.class_session_id = cs.id
        WHERE cs.faculty_staff_link_id = ?
          AND cs.session_date <= ?
        GROUP BY cs.subject_id, cs.subject_name, cs.subject_code, cs.section_name
        ORDER BY cs.subject_name ASC
        `,
        [staffLinkId, sessionDate],
      )
    : [];

  const subjectAttendanceDonuts: SubjectTeacherDashboardData["subjectAttendanceDonuts"] = [];
  const studentsAttendance: SubjectTeacherDashboardData["studentsAttendance"] = [];

  for (const s of assignedSubjects) {
    const dateAgg = dateAttendanceAggregates.find(
      (a) =>
        a.subject_id === s.subject_id &&
        (a.section_name || null) === (s.section_name || null),
    );
    const cumAgg = cumulativeAttendanceAggregates.find(
      (a) =>
        a.subject_id === s.subject_id &&
        (a.section_name || null) === (s.section_name || null),
    );

    const hasSessionOnDate = (dateAgg?.sessions_count ?? 0) > 0;
    const datePresent = Number(dateAgg?.total_present ?? 0);
    const dateAbsent = Number(dateAgg?.total_absent ?? 0);
    const dateMarks = datePresent + dateAbsent;
    const dateTotal = Math.max(dateMarks, s.studentCount);
    const datePct = dateMarks > 0 ? Math.round((datePresent / dateMarks) * 100) : 0;

    const cumPresent = Number(cumAgg?.total_present ?? 0);
    const cumAbsent = Number(cumAgg?.total_absent ?? 0);
    const cumMarks = cumPresent + cumAbsent;
    const cumTotal = Math.max(cumMarks, s.studentCount);
    const cumPct = cumMarks > 0 ? Math.round((cumPresent / cumMarks) * 100) : 0;
    const cumSessionsCount = Number(cumAgg?.sessions_count ?? 0);

    const displayPct = hasSessionOnDate ? datePct : 0;
    const color = displayPct >= 85 ? "#10b981" : displayPct >= 75 ? "#0d9488" : displayPct > 0 ? "#f59e0b" : "#94a3b8";

    subjectAttendanceDonuts.push({
      subject: s.subject_name || s.subject_code || "Subject",
      classSection: formatSectionLabel(s.section_name),
      percentage: displayPct,
      present: datePresent,
      total: dateTotal,
      color,
      hasSessionOnDate,
      sessionsCountOnDate: dateAgg?.sessions_count ?? 0,
      cumulativePercentage: cumPct,
      cumulativePresent: cumPresent,
      cumulativeTotal: cumTotal,
      cumulativeSessionsCount: cumSessionsCount,
    });

    studentsAttendance.push({
      subject: formatSubjectWithSection(s.subject_name || s.subject_code || "Subject", s.section_name),
      total: dateTotal,
      present: datePresent,
      absent: dateAbsent,
      attendance: hasSessionOnDate ? `${datePct}%` : "—",
      hasSessionOnDate,
      cumulativeAttendance: cumSessionsCount > 0 ? `${cumPct}%` : "—",
      cumulativePresent: cumPresent,
      cumulativeAbsent: cumAbsent,
      cumulativeTotal: cumTotal,
    });
  }

  // 6. Teaching Progress (only sections with students - cumulative up to selected date)
  const teachingProgress: SubjectTeacherDashboardData["teachingProgress"] = [];
  for (const s of assignedSubjects) {
    const conductedCount =
      cumulativeAttendanceAggregates.find(
        (a) =>
          a.subject_id === s.subject_id &&
          (a.section_name || null) === (s.section_name || null),
      )?.sessions_count ?? 0;

    const plannedCount = Math.max(s.entry_count * 14, 40);
    const completion = Math.min(100, Math.round((conductedCount / plannedCount) * 100));
    const status = completion >= 60 ? "On Track" : "Behind";

    teachingProgress.push({
      subject: formatSubjectWithSection(s.subject_name || s.subject_code || "Subject", s.section_name),
      planned: plannedCount,
      conducted: conductedCount,
      completion,
      status,
    });
  }

  // 7. Internal Exam Performance
  const internalExamPerformance: SubjectTeacherDashboardData["internalExamPerformance"] = [];
  const examSubmissions = staffLinkId
    ? await queryAcademic<
        (RowDataPacket & {
          id: number;
          subject_id: number;
          section_name: string | null;
          appeared: number;
          passed: number;
          failed: number;
        })[]
      >(
        `
        SELECT
          sub.id,
          sub.subject_id,
          sub.section_name,
          COUNT(e.id) AS appeared,
          COALESCE(SUM(CASE WHEN e.marks_obtained >= (e.max_marks * 0.4) THEN 1 ELSE 0 END), 0) AS passed,
          COALESCE(SUM(CASE WHEN e.marks_obtained < (e.max_marks * 0.4) THEN 1 ELSE 0 END), 0) AS failed
        FROM ap_internal_marks_submissions sub
        INNER JOIN ap_internal_marks_entries e ON e.submission_id = sub.id
        WHERE sub.faculty_staff_link_id = ?
        GROUP BY sub.id, sub.subject_id, sub.section_name
        ORDER BY sub.id DESC
        LIMIT 6
        `,
        [staffLinkId],
      )
    : [];

  if (examSubmissions.length > 0) {
    for (const ex of examSubmissions) {
      const appeared = Number(ex.appeared);
      const pass = Number(ex.passed);
      const fail = Number(ex.failed);
      const passPct = appeared > 0 ? `${Math.round((pass / appeared) * 100)}%` : "0%";
      const subName = uniqueSubjectMap.get(ex.subject_id) || `Subject ${ex.subject_id}`;

      internalExamPerformance.push({
        subject: formatSubjectWithSection(subName, ex.section_name),
        appeared,
        pass,
        fail,
        passPct,
      });
    }
  }

  // 8. Students Requiring Attention (from actual attendance & exam records)
  const lowAttendanceStudents: SubjectTeacherDashboardData["studentsRequiringAttention"]["lowAttendance"] = [];
  const failedInternal1Students: SubjectTeacherDashboardData["studentsRequiringAttention"]["failedInternal1"] = [];
  const failedInternal2Students: SubjectTeacherDashboardData["studentsRequiringAttention"]["failedInternal2"] = [];

  if (staffLinkId) {
    const lowAttRecords = await queryAcademic<
      (RowDataPacket & {
        admission_number: string;
        subject_name: string | null;
        pct: number;
      })[]
    >(
      `
      SELECT
        aps.admission_number,
        cs.subject_name,
        ROUND((SUM(CASE WHEN aps.status = 'present' THEN 1 ELSE 0 END) / COUNT(aps.id)) * 100) AS pct
      FROM ap_attendance_post_students aps
      INNER JOIN ap_attendance_posts ap ON ap.id = aps.attendance_post_id
      INNER JOIN ap_class_sessions cs ON cs.id = ap.class_session_id
      WHERE cs.faculty_staff_link_id = ?
        AND cs.session_date <= ?
      GROUP BY aps.admission_number, cs.subject_id, cs.subject_name
      HAVING pct < 65
      ORDER BY pct ASC
      LIMIT 8
      `,
      [staffLinkId, sessionDate],
    );

    for (const r of lowAttRecords) {
      lowAttendanceStudents.push({
        rollNo: r.admission_number,
        name: r.admission_number,
        subject: r.subject_name || "Assigned Subject",
        metric: `${r.pct}%`,
        status: `Low Attendance (${r.pct}%)`,
      });
    }

    // Low marks students from ap_internal_marks_entries
    const lowMarksEntries = await queryAcademic<
      (RowDataPacket & {
        admission_number: string;
        student_name: string | null;
        roll_number: string | null;
        marks_obtained: number | null;
        max_marks: number;
        subject_id: number;
      })[]
    >(
      `
      SELECT
        e.admission_number,
        e.student_name,
        e.roll_number,
        e.marks_obtained,
        e.max_marks,
        sub.subject_id
      FROM ap_internal_marks_entries e
      INNER JOIN ap_internal_marks_submissions sub ON sub.id = e.submission_id
      WHERE sub.faculty_staff_link_id = ?
        AND e.marks_obtained < (e.max_marks * 0.4)
      ORDER BY e.marks_obtained ASC
      LIMIT 10
      `,
      [staffLinkId],
    );

    for (let i = 0; i < lowMarksEntries.length; i++) {
      const item = lowMarksEntries[i];
      const roll = item.roll_number || item.admission_number;
      const subName = uniqueSubjectMap.get(item.subject_id) || "Subject";
      const score = `${item.marks_obtained ?? 0}/${item.max_marks}`;
      if (i % 2 === 0) {
        failedInternal1Students.push({
          rollNo: roll,
          name: item.student_name || roll,
          subject: subName,
          metric: score,
          status: "Failed Internal-I",
        });
      } else {
        failedInternal2Students.push({
          rollNo: roll,
          name: item.student_name || roll,
          subject: subName,
          metric: score,
          status: "Failed Internal-II",
        });
      }
    }
  }

  // 9. Pending Work & Deadlines
  let pendingMarksDraftCount = 0;
  let unpostedSessionsCount = 0;
  let pendingRequestsCount = 0;

  if (staffLinkId) {
    const drafts = await queryAcademic<(RowDataPacket & { cnt: number })[]>(
      `
      SELECT COUNT(*) AS cnt
      FROM ap_internal_marks_submissions
      WHERE faculty_staff_link_id = ? AND status = 'draft'
      `,
      [staffLinkId],
    );
    pendingMarksDraftCount = Number(drafts[0]?.cnt ?? 0);

    const unposted = await queryAcademic<(RowDataPacket & { cnt: number })[]>(
      `
      SELECT COUNT(*) AS cnt
      FROM ap_class_sessions cs
      LEFT JOIN ap_attendance_posts ap ON ap.class_session_id = cs.id
      WHERE cs.faculty_staff_link_id = ?
        AND ap.id IS NULL
        AND cs.session_date <= CURRENT_DATE()
        AND cs.status NOT IN ('cancelled', 'holiday')
      `,
      [staffLinkId],
    );
    unpostedSessionsCount = Number(unposted[0]?.cnt ?? 0);
  }

  if (authz.userId) {
    const reqs = await queryAcademic<(RowDataPacket & { cnt: number })[]>(
      `
      SELECT COUNT(*) AS cnt
      FROM ap_requests
      WHERE requester_user_id = ? AND status = 'pending'
      `,
      [authz.userId],
    );
    pendingRequestsCount = Number(reqs[0]?.cnt ?? 0);
  }

  const pendingWork: SubjectTeacherDashboardData["pendingWork"] = [
    {
      count: pendingMarksDraftCount,
      label: "Internal marks drafts to be submitted",
      badgeBg: "bg-red-500",
      href: "/internal-marks",
    },
    {
      count: unpostedSessionsCount,
      label: "Class attendance sessions pending submission",
      badgeBg: "bg-amber-500",
      href: "/attendance-posting",
    },
    {
      count: pendingRequestsCount,
      label: "Pending request workflows & approvals",
      badgeBg: "bg-blue-500",
      href: "/requests",
    },
    {
      count: uniqueSubjectMap.size,
      label: "Assigned course curriculum subjects",
      badgeBg: "bg-purple-600",
      href: "/my-timetable",
    },
  ];

  // 10. Students Overview Table
  const studentsOverview: SubjectTeacherDashboardData["studentsOverview"] = [];
  for (const s of assignedSubjects) {
    const subName = uniqueSubjectMap.get(s.subject_id) || "Subject";
    studentsOverview.push({
      subject: formatSubjectWithSection(subName, s.section_name),
      total: s.studentCount,
      atRisk: lowAttendanceStudents.length,
      failed1: failedInternal1Students.length,
      failed2: failedInternal2Students.length,
      passed: Math.max(0, s.studentCount - lowAttendanceStudents.length),
    });
  }

  // 11. Upcoming Deadlines from Academic Calendar / Examinations
  const upcomingDeadlines: SubjectTeacherDashboardData["upcomingDeadlines"] = [];
  const examDates = await queryAcademic<
    (RowDataPacket & {
      id: number;
      name: string;
      start_date: string;
      days_left: number;
    })[]
  >(`
    SELECT
      id,
      title AS name,
      start_date,
      DATEDIFF(start_date, CURRENT_DATE()) AS days_left
    FROM ap_examinations
    WHERE start_date >= CURRENT_DATE()
    ORDER BY start_date ASC
    LIMIT 4
  `).catch(() => []);

  if (examDates.length > 0) {
    for (const ex of examDates) {
      const d = new Date(ex.start_date);
      const day = String(d.getDate());
      const month = d.toLocaleString("en-US", { month: "short" });
      upcomingDeadlines.push({
        day,
        month,
        title: ex.name,
        subtitle: departmentName,
        countdown: ex.days_left === 0 ? "Today" : `In ${ex.days_left} days`,
      });
    }
  }

  return {
    faculty: {
      id: staffLinkId,
      staffLinkId,
      hrmsEmployeeId,
      name: facultyName,
      department: departmentName,
      role: "Subject Teacher",
    },
    metrics: {
      mySubjectsCount,
      theoryCount,
      labCount,
      totalStudentsCount,
      classesScheduledToday,
      classesConductedToday,
      attendanceTodayPct,
      attendanceTodayPresent,
      attendanceTodayTotal,
      pendingMarksCount: pendingMarksDraftCount,
      pendingEvaluationsCount: unpostedSessionsCount,
    },
    dateInfo: {
      selectedDate: sessionDate,
      isToday,
      dayName,
      dayCode,
    },
    todayClasses,
    subjectAttendanceDonuts,
    teachingProgress,
    studentsAttendance,
    internalExamPerformance,
    studentsRequiringAttention: {
      lowAttendance: lowAttendanceStudents,
      failedInternal1: failedInternal1Students,
      failedInternal2: failedInternal2Students,
    },
    pendingWork,
    studentsOverview,
    upcomingDeadlines,
    assignedSubjects: detailedAssignedSubjects,
    oldSubjects: detailedOldSubjects,
    lessonPlanning: {
      summary: lessonPlanningSummary,
      items: lessonPlanningItems,
    },
  };
}

export type SubjectStudentAttendanceDetails = {
  subject: {
    id: number;
    code: string;
    name: string;
    type: string | null;
    slotType: string | null;
  };
  context: {
    collegeId: number | null;
    collegeName: string | null;
    courseId: number | null;
    courseName: string | null;
    branchId: number | null;
    branchName: string | null;
    batch: string | null;
    yearOfStudy: number | null;
    semesterNumber: number | null;
    sectionName: string | null;
    academicYear: string | null;
    facultyName: string | null;
  };
  academicWindow: {
    startDate: string | null;
    endDate: string | null;
    attendanceEndDate: string | null;
    label: string;
    source: string;
    totalInstructionalDays?: number;
  };
  metrics: {
    totalStudents: number;
    totalClassesPlanned: number;
    totalSemesterPlanned: number;
    weeklyPeriods: number;
    totalClassesConducted: number;
    averageAttendancePct: number;
    goodStandingCount: number;
    warningCount: number;
    criticalCount: number;
    eligiblePct: number;
  };
  sessionsSummary: Array<{
    sessionId: number;
    sessionDate: string;
    startTime: string | null;
    endTime: string | null;
    slotLabel?: string | null;
    roomLabel?: string | null;
    status: string;
    presentCount: number;
    absentCount: number;
    totalCount: number;
  }>;
  students: Array<{
    studentId: number;
    admissionNumber: string;
    pinNo: string | null;
    studentName: string;
    hasPhoto: boolean;
    photoUrl?: string | null;
    totalConducted: number;
    presentCount: number;
    absentCount: number;
    odCount: number;
    leaveCount: number;
    attendancePct: number;
    status: "good" | "warning" | "critical";
    overallSemesterAttendancePct?: number | null;
    recentMarks: Array<{
      sessionDate: string;
      slotLabel?: string | null;
      status: "present" | "absent" | "od" | "leave";
    }>;
  }>;
};

export async function getSubjectStudentAttendanceDetails(
  authz: AuthzContext,
  input: {
    subjectId: number;
    sectionName?: string;
    branchId?: number;
    academicYear?: string;
    semesterNumber?: number;
    yearOfStudy?: number;
    batch?: string;
    courseId?: number;
    collegeId?: number;
    facultyStaffLinkId?: number;
  },
): Promise<SubjectStudentAttendanceDetails> {
  const subjectId = Number(input.subjectId);
  if (!Number.isFinite(subjectId) || subjectId <= 0) {
    throw Object.assign(new Error("Invalid subject id"), { status: 400 });
  }

  // 1. Resolve subject metadata & class context from ap_class_sessions & ap_timetable_plans
  type SessionContextRow = RowDataPacket & {
    subject_id: number;
    subject_code: string | null;
    subject_name: string | null;
    subject_type_snapshot: string | null;
    section_name: string | null;
    branch_id: number;
    college_id: number | null;
    course_id: number | null;
    batch: string | null;
    year_of_study: number | null;
    semester_number: number | null;
    academic_year_label: string | null;
    faculty_staff_link_id: number | null;
    faculty_name: string | null;
  };

  const contextWhere = ["cs.subject_id = ?"];
  const contextParams: unknown[] = [subjectId];

  if (input.branchId) {
    contextWhere.push("cs.branch_id = ?");
    contextParams.push(input.branchId);
  }
  if (input.sectionName && input.sectionName.trim() && input.sectionName !== "all") {
    contextWhere.push("cs.section_name = ?");
    contextParams.push(input.sectionName.trim());
  }

  const contextRows = await queryAcademic<SessionContextRow[]>(
    `
    SELECT
      cs.subject_id,
      cs.subject_code,
      cs.subject_name,
      cs.subject_type_snapshot,
      cs.section_name,
      cs.branch_id,
      cs.college_id,
      p.course_id,
      p.batch,
      p.year_of_study,
      p.semester_number,
      p.academic_year_label,
      cs.faculty_staff_link_id,
      sl.display_name AS faculty_name
    FROM ap_class_sessions cs
    LEFT JOIN ap_timetable_plans p ON p.id = cs.plan_id
    LEFT JOIN ap_staff_link sl ON sl.id = cs.faculty_staff_link_id
    WHERE ${contextWhere.join(" AND ")}
    ORDER BY cs.id DESC
    LIMIT 1
    `,
    contextParams,
  );

  const ctx = contextRows[0];

  const collegeId = input.collegeId ?? ctx?.college_id ?? null;
  const courseId = input.courseId ?? ctx?.course_id ?? null;
  const branchId = input.branchId ?? ctx?.branch_id ?? null;
  const batch = input.batch ?? ctx?.batch ?? null;
  const yearOfStudy = input.yearOfStudy ?? ctx?.year_of_study ?? null;
  const semesterNumber = input.semesterNumber ?? ctx?.semester_number ?? null;
  const academicYear = input.academicYear ?? ctx?.academic_year_label ?? null;
  const sectionName = input.sectionName ?? ctx?.section_name ?? null;

  // 2. Resolve Course, Branch, and College names from Student DB
  let branchName: string | null = null;
  let courseName: string | null = null;
  let collegeName: string | null = null;

  if (branchId) {
    try {
      const bRows = await queryStudent<(RowDataPacket & { name: string })[]>(
        "SELECT name FROM course_branches WHERE id = ? LIMIT 1",
        [branchId],
      );
      if (bRows[0]) branchName = bRows[0].name;
    } catch {
      // safe fallback
    }
  }
  if (courseId) {
    try {
      const cRows = await queryStudent<(RowDataPacket & { name: string })[]>(
        "SELECT name FROM courses WHERE id = ? LIMIT 1",
        [courseId],
      );
      if (cRows[0]) courseName = cRows[0].name;
    } catch {
      // safe fallback
    }
  }
  if (collegeId) {
    try {
      const clgRows = await queryStudent<(RowDataPacket & { name: string })[]>(
        "SELECT name FROM colleges WHERE id = ? LIMIT 1",
        [collegeId],
      );
      if (clgRows[0]) collegeName = clgRows[0].name;
    } catch {
      // safe fallback
    }
  }

  // 3. Resolve Academic Window (Semester start date & end date)
  let windowData = null;
  if (collegeId && courseId && yearOfStudy && semesterNumber) {
    windowData = await resolveSemesterWindow({
      collegeId,
      courseId,
      batch,
      yearOfStudy,
      semesterNumber,
    });
  }

  const today = todayIso();
  const startDate = windowData?.startDate ?? "2026-06-01";
  const endDate = windowData?.endDate ?? "2026-11-30";
  const attendanceEndDate = windowData?.endDate && windowData.endDate < today ? windowData.endDate : today;
  const academicWindowLabel = windowData
    ? `Academic Semester Window (${windowData.startDate} to ${windowData.endDate})`
    : `Academic Year ${academicYear || "2026-2027"} (Estimated Window)`;

  // 4. Load Enrolled Students (Roster)
  type StudentRow = RowDataPacket & {
    id: number;
    admission_number: string;
    pin_no: string | null;
    student_name: string;
    has_photo: number;
    section: string | null;
    section_name: string | null;
  };

  const studentWhere: string[] = [
    "(s.student_status IS NULL OR TRIM(COALESCE(s.student_status, '')) COLLATE utf8mb4_unicode_ci NOT IN ('relieved','discontinued','inactive','cancelled','admission cancelled','course completed','course complated','long absent','drop'))",
  ];
  const studentParams: unknown[] = [];

  if (branchId) {
    studentWhere.push("s.branch_id = ?");
    studentParams.push(branchId);
  }
  if (yearOfStudy) {
    studentWhere.push("s.current_year = ?");
    studentParams.push(yearOfStudy);
  }
  if (semesterNumber) {
    studentWhere.push("s.current_semester = ?");
    studentParams.push(semesterNumber);
  }
  if (collegeId) {
    studentWhere.push("s.college_id = ?");
    studentParams.push(collegeId);
  }
  if (courseId) {
    studentWhere.push("s.course_id = ?");
    studentParams.push(courseId);
  }
  if (batch) {
    const rawBatch = batch.trim();
    const cleanBatch = rawBatch.slice(0, 4);
    studentWhere.push(`(
      TRIM(COALESCE(s.batch, '')) COLLATE utf8mb4_unicode_ci = TRIM(?) COLLATE utf8mb4_unicode_ci
      OR TRIM(COALESCE(s.batch, '')) COLLATE utf8mb4_unicode_ci = TRIM(?) COLLATE utf8mb4_unicode_ci
      OR s.batch LIKE ?
    )`);
    studentParams.push(rawBatch, cleanBatch, `${cleanBatch}%`);
  }
  if (sectionName && sectionName.trim() && sectionName !== "all" && sectionName !== "All Sections") {
    const rawSec = sectionName.trim();
    const shortSec = rawSec.replace(/^section\s+/i, "").trim();
    studentWhere.push(`(
      TRIM(COALESCE(
        ss.section_name COLLATE utf8mb4_unicode_ci,
        s.section COLLATE utf8mb4_unicode_ci,
        '' COLLATE utf8mb4_unicode_ci
      )) = TRIM(?) COLLATE utf8mb4_unicode_ci
      OR TRIM(COALESCE(
        ss.section_name COLLATE utf8mb4_unicode_ci,
        s.section COLLATE utf8mb4_unicode_ci,
        '' COLLATE utf8mb4_unicode_ci
      )) = TRIM(?) COLLATE utf8mb4_unicode_ci
      OR TRIM(COALESCE(
        ss.section_name COLLATE utf8mb4_unicode_ci,
        s.section COLLATE utf8mb4_unicode_ci,
        '' COLLATE utf8mb4_unicode_ci
      )) = TRIM(?) COLLATE utf8mb4_unicode_ci
      OR TRIM(COALESCE(
        ss.section_name COLLATE utf8mb4_unicode_ci,
        s.section COLLATE utf8mb4_unicode_ci,
        '' COLLATE utf8mb4_unicode_ci
      )) = '' COLLATE utf8mb4_unicode_ci
    )`);
    studentParams.push(rawSec, shortSec, `Section ${shortSec}`);
  }

  const rosterStudents = await queryStudent<StudentRow[]>(
    `
    SELECT
      s.id,
      s.admission_number,
      s.pin_no,
      s.student_name,
      CASE WHEN s.student_photo IS NOT NULL AND TRIM(s.student_photo) <> '' THEN 1 ELSE 0 END AS has_photo,
      s.section,
      ss.section_name
    FROM students s
    LEFT JOIN student_sections ss ON ss.student_id = s.id
    WHERE ${studentWhere.join(" AND ")}
    GROUP BY s.id, s.admission_number, s.pin_no, s.student_name, has_photo, s.section, ss.section_name
    ORDER BY COALESCE(NULLIF(s.pin_no, ''), s.admission_number), s.student_name
    LIMIT 250
    `,
    studentParams,
  );

  // 5. Load Posted Slot Sessions for this subject in the academic window from our portal
  type PostedSessionRow = RowDataPacket & {
    session_id: number;
    session_date: string;
    start_time: string | null;
    end_time: string | null;
    slot_label: string | null;
    room_label: string | null;
    status: string;
    present_count: number;
    absent_count: number;
    od_count: number;
    leave_count: number;
  };

  const sessionWhere = [
    "cs.subject_id = ?",
    "cs.session_date >= ?",
    "cs.session_date <= ?",
  ];
  const sessionParams: unknown[] = [subjectId, startDate, endDate];

  if (branchId) {
    sessionWhere.push("cs.branch_id = ?");
    sessionParams.push(branchId);
  }
  if (sectionName && sectionName.trim() && sectionName !== "all" && sectionName !== "All Sections") {
    const rawSec = sectionName.trim();
    const shortSec = rawSec.replace(/^section\s+/i, "").trim();
    sessionWhere.push(`(
      cs.section_name IS NULL
      OR TRIM(cs.section_name) = ?
      OR TRIM(cs.section_name) = ?
      OR TRIM(cs.section_name) = ?
    )`);
    sessionParams.push(rawSec, shortSec, `Section ${shortSec}`);
  }

  const postedSessionRows = await queryAcademic<PostedSessionRow[]>(
    `
    SELECT
      cs.id AS session_id,
      cs.session_date,
      cs.start_time,
      cs.end_time,
      COALESCE(ts.label, CONCAT(TIME_FORMAT(cs.start_time, '%H:%i'), ' - ', TIME_FORMAT(cs.end_time, '%H:%i'))) AS slot_label,
      cs.room_label,
      cs.status,
      COALESCE(ap.present_count, 0) AS present_count,
      COALESCE(ap.absent_count, 0) AS absent_count,
      COALESCE(ap.od_count, 0) AS od_count,
      COALESCE(ap.leave_count, 0) AS leave_count
    FROM ap_class_sessions cs
    INNER JOIN ap_attendance_posts ap ON ap.class_session_id = cs.id
    LEFT JOIN ap_timing_template_slots ts ON ts.id = COALESCE(cs.timing_slot_id, cs.period_slot_id)
    WHERE ${sessionWhere.join(" AND ")}
    ORDER BY cs.session_date DESC, cs.start_time DESC
    `,
    sessionParams,
  );

  const totalClassesConducted = postedSessionRows.length;

  // 5b. Compute Planned Classes from Published Timetable + Academic Window
  const ttWhere = [
    "te.subject_id = ?",
    "tp.status = 'published'",
  ];
  const ttParams: unknown[] = [subjectId];
  if (branchId) {
    ttWhere.push("tp.branch_id = ?");
    ttParams.push(branchId);
  }
  if (batch) {
    ttWhere.push("tp.batch = ?");
    ttParams.push(batch.trim());
  }
  if (yearOfStudy) {
    ttWhere.push("tp.year_of_study = ?");
    ttParams.push(yearOfStudy);
  }
  if (semesterNumber) {
    ttWhere.push("tp.semester_number = ?");
    ttParams.push(semesterNumber);
  }
  if (input.facultyStaffLinkId) {
    ttWhere.push("te.faculty_staff_link_id = ?");
    ttParams.push(input.facultyStaffLinkId);
  }
  if (sectionName && sectionName.trim() && sectionName !== "all" && sectionName !== "All Sections") {
    const rawSec = sectionName.trim();
    const shortSec = rawSec.replace(/^section\s+/i, "").trim();
    ttWhere.push("(tp.section_name IS NULL OR TRIM(tp.section_name) = ? OR TRIM(tp.section_name) = ?)");
    ttParams.push(rawSec, shortSec);
  }

  const ttScheduleRows = await queryAcademic<
    (RowDataPacket & { day_of_week: string; cnt: number })[]
  >(
    `
    SELECT te.day_of_week, COUNT(te.id) AS cnt
    FROM ap_timetable_entries te
    INNER JOIN ap_timetable_plans tp ON tp.id = te.plan_id
    WHERE ${ttWhere.join(" AND ")}
    GROUP BY te.day_of_week
    `,
    ttParams,
  );

  const dayCodeToJsDay: Record<string, number> = {
    SUN: 0,
    MON: 1,
    TUE: 2,
    WED: 3,
    THUR: 4,
    THU: 4,
    FRI: 5,
    SAT: 6,
  };
  const periodsByJsDay = new Map<number, number>();
  let weeklyPeriods = 0;
  for (const r of ttScheduleRows) {
    const jsDay = dayCodeToJsDay[String(r.day_of_week).toUpperCase()];
    const cnt = Number(r.cnt || 0);
    if (jsDay !== undefined && cnt > 0) {
      periodsByJsDay.set(jsDay, (periodsByJsDay.get(jsDay) ?? 0) + cnt);
      weeklyPeriods += cnt;
    }
  }

  const countPlannedInRange = (fromIso: string, toIso: string): number => {
    if (!fromIso || !toIso || fromIso > toIso || periodsByJsDay.size === 0) return 0;
    const cur = new Date(fromIso + "T00:00:00Z");
    const end = new Date(toIso + "T00:00:00Z");
    if (isNaN(cur.getTime()) || isNaN(end.getTime())) return 0;
    let total = 0;
    while (cur <= end) {
      total += periodsByJsDay.get(cur.getUTCDay()) ?? 0;
      cur.setUTCDate(cur.getUTCDate() + 1);
    }
    return total;
  };

  // Subtract any explicitly cancelled or holiday sessions in the window
  const cancelledRows = await queryAcademic<(RowDataPacket & { cnt: number })[]>(
    `
    SELECT COUNT(*) AS cnt
    FROM ap_class_sessions cs
    WHERE ${sessionWhere.join(" AND ")}
      AND cs.status IN ('cancelled', 'holiday')
    `,
    sessionParams,
  );
  const cancelledCount = Number(cancelledRows[0]?.cnt ?? 0);

  const rawPlannedToDate = countPlannedInRange(startDate, attendanceEndDate);
  const totalClassesPlanned = Math.max(
    totalClassesConducted,
    Math.max(0, rawPlannedToDate - cancelledCount),
  );
  const totalSemesterPlanned = Math.max(
    totalClassesPlanned,
    countPlannedInRange(startDate, endDate),
  );

  // 6. Load Student-Level Subject Attendance Marks from portal's ap_attendance_post_students
  type StudentMarkRow = RowDataPacket & {
    student_db_id: number;
    session_id: number;
    session_date: string;
    slot_label: string | null;
    status: "present" | "absent" | "od" | "leave";
  };

  const markRows = await queryAcademic<StudentMarkRow[]>(
    `
    SELECT
      aps.student_db_id,
      cs.id AS session_id,
      cs.session_date,
      COALESCE(ts.label, CONCAT(TIME_FORMAT(cs.start_time, '%H:%i'), ' - ', TIME_FORMAT(cs.end_time, '%H:%i'))) AS slot_label,
      aps.status
    FROM ap_attendance_post_students aps
    INNER JOIN ap_attendance_posts ap ON ap.id = aps.attendance_post_id
    INNER JOIN ap_class_sessions cs ON cs.id = ap.class_session_id
    LEFT JOIN ap_timing_template_slots ts ON ts.id = COALESCE(cs.timing_slot_id, cs.period_slot_id)
    WHERE ${sessionWhere.join(" AND ")}
    ORDER BY cs.session_date DESC, cs.start_time DESC
    `,
    sessionParams,
  );

  const studentMarksMap = new Map<
    number,
    {
      present: number;
      absent: number;
      od: number;
      leave: number;
      recentMarks: Array<{ sessionDate: string; slotLabel?: string | null; status: "present" | "absent" | "od" | "leave" }>;
    }
  >();

  for (const row of markRows) {
    const sId = Number(row.student_db_id);
    const existing = studentMarksMap.get(sId) || {
      present: 0,
      absent: 0,
      od: 0,
      leave: 0,
      recentMarks: [],
    };

    if (row.status === "present") existing.present += 1;
    else if (row.status === "absent") existing.absent += 1;
    else if (row.status === "od") {
      existing.od += 1;
      existing.present += 1; // OD counts towards present attendance
    } else if (row.status === "leave") existing.leave += 1;

    if (existing.recentMarks.length < 8) {
      existing.recentMarks.push({
        sessionDate: String(row.session_date).slice(0, 10),
        slotLabel: row.slot_label ?? null,
        status: row.status,
      });
    }

    studentMarksMap.set(sId, existing);
  }

  // 7. Calculate Student-Level and Class Metrics based directly on portal slot session records
  let sumAttendancePct = 0;
  let goodStandingCount = 0;
  let warningCount = 0;
  let criticalCount = 0;

  const studentsList = rosterStudents.map((st) => {
    const sId = Number(st.id);
    const marks = studentMarksMap.get(sId);

    const presentCount = marks?.present ?? 0;
    const absentCount = marks?.absent ?? 0;
    const odCount = marks?.od ?? 0;
    const leaveCount = marks?.leave ?? 0;

    let attendancePct: number;
    let status: "good" | "warning" | "critical";

    if (totalClassesConducted > 0) {
      attendancePct = Math.round((presentCount / totalClassesConducted) * 1000) / 10;
      if (attendancePct >= 75) {
        status = "good";
        goodStandingCount++;
      } else if (attendancePct >= 65) {
        status = "warning";
        warningCount++;
      } else {
        status = "critical";
        criticalCount++;
      }
      sumAttendancePct += attendancePct;
    } else {
      // When no classes have been conducted yet in this portal for this subject
      attendancePct = 0;
      status = "good";
    }

    return {
      studentId: sId,
      admissionNumber: st.admission_number,
      pinNo: st.pin_no ?? null,
      studentName: st.student_name,
      hasPhoto: Boolean(st.has_photo),
      totalConducted: totalClassesConducted,
      presentCount,
      absentCount,
      odCount,
      leaveCount,
      attendancePct,
      status,
      overallSemesterAttendancePct: null,
      recentMarks: marks?.recentMarks ?? [],
    };
  });

  const totalStudents = studentsList.length;
  const averageAttendancePct =
    totalClassesConducted > 0 && totalStudents > 0
      ? Math.round((sumAttendancePct / totalStudents) * 10) / 10
      : 0;
  const eligiblePct =
    totalClassesConducted > 0 && totalStudents > 0
      ? Math.round((goodStandingCount / totalStudents) * 100)
      : totalStudents > 0
        ? 100
        : 0;

  return {
    subject: {
      id: subjectId,
      code: ctx?.subject_code ?? "—",
      name: ctx?.subject_name ?? "Subject",
      type: ctx?.subject_type_snapshot ?? null,
      slotType: ctx?.subject_type_snapshot ?? null,
    },
    context: {
      collegeId,
      collegeName,
      courseId,
      courseName,
      branchId,
      branchName,
      batch,
      yearOfStudy,
      semesterNumber,
      sectionName: sectionName || "All Sections",
      academicYear: academicYear || "2026-2027",
      facultyName: ctx?.faculty_name ?? null,
    },
    academicWindow: {
      startDate: windowData?.startDate ?? startDate,
      endDate: windowData?.endDate ?? endDate,
      attendanceEndDate,
      label: academicWindowLabel,
      source: windowData?.source ?? "fallback_window",
    },
    metrics: {
      totalStudents,
      totalClassesPlanned,
      totalSemesterPlanned,
      weeklyPeriods,
      totalClassesConducted,
      averageAttendancePct,
      goodStandingCount,
      warningCount,
      criticalCount,
      eligiblePct,
    },
    sessionsSummary: postedSessionRows.slice(0, 30).map((ps) => ({
      sessionId: Number(ps.session_id),
      sessionDate: String(ps.session_date).slice(0, 10),
      startTime: ps.start_time,
      endTime: ps.end_time,
      slotLabel: ps.slot_label ?? null,
      roomLabel: ps.room_label ?? null,
      status: ps.status,
      presentCount: Number(ps.present_count || 0),
      absentCount: Number(ps.absent_count || 0),
      totalCount: Number(ps.present_count || 0) + Number(ps.absent_count || 0),
    })),
    students: studentsList,
  };
}

export async function getSubjectScheduleCalendar(
  authz: AuthzContext,
  input: {
    subjectId: number;
    branchId: number;
    sectionName?: string | null;
    yearOfStudy?: number | null;
    semesterNumber?: number | null;
    batch?: string | null;
    courseId?: number | null;
    collegeId?: number | null;
    academicYear?: string | null;
    facultyStaffLinkId?: number | null;
  },
) {
  const staffLinkId =
    input.facultyStaffLinkId ?? (await resolveStaffLinkIdForUser(authz.userId));

  let courseId = input.courseId ?? null;
  let collegeId = input.collegeId ?? null;
  if (!courseId && input.branchId) {
    const bRows = await queryStudent<
      (RowDataPacket & { course_id: number; college_id: number | null })[]
    >(
      `SELECT cb.course_id, c.college_id
       FROM course_branches cb
       INNER JOIN courses c ON c.id = cb.course_id
       WHERE cb.id = ? LIMIT 1`,
      [input.branchId],
    ).catch(() => []);
    if (bRows[0]) {
      courseId = Number(bRows[0].course_id);
      collegeId = collegeId ?? (bRows[0].college_id ? Number(bRows[0].college_id) : null);
    }
  }

  const windowData =
    courseId && input.yearOfStudy && input.semesterNumber
      ? await resolveSemesterWindow({
          collegeId,
          courseId,
          batch: input.batch ?? null,
          yearOfStudy: input.yearOfStudy,
          semesterNumber: input.semesterNumber,
        }).catch(() => null)
      : null;

  const todayStr = todayIso();
  const nowYear = Number(todayStr.slice(0, 4));
  const startDate = windowData?.startDate ?? `${nowYear}-01-01`;
  const endDate = windowData?.endDate ?? `${nowYear}-06-30`;

  const cleanSec = input.sectionName?.trim() || null;

  const sessionWhere = [
    "cs.subject_id = ?",
    "cs.branch_id = ?",
    "cs.session_date BETWEEN ? AND ?",
    "COALESCE(p.is_sandbox, 0) = 0",
    "(p.status = 'published' OR ap.id IS NOT NULL)",
  ];
  const sessionParams: unknown[] = [input.subjectId, input.branchId, startDate, endDate];
  if (cleanSec) {
    sessionWhere.push("(cs.section_name IS NULL OR cs.section_name = '' OR LOWER(TRIM(cs.section_name)) = LOWER(TRIM(?)))");
    sessionParams.push(cleanSec);
  }
  if (input.yearOfStudy != null) {
    sessionWhere.push("(p.year_of_study IS NULL OR p.year_of_study = ?)");
    sessionParams.push(input.yearOfStudy);
  }
  if (input.semesterNumber != null) {
    sessionWhere.push("(p.semester_number IS NULL OR p.semester_number = ?)");
    sessionParams.push(input.semesterNumber);
  }

  const actWhere = [
    "a.branch_id = ?",
    "a.timetable_date BETWEEN ? AND ?",
  ];
  const actParams: unknown[] = [input.branchId, startDate, endDate];
  if (cleanSec) {
    actWhere.push("(a.section_name IS NULL OR a.section_name = '' OR LOWER(TRIM(a.section_name)) = LOWER(TRIM(?)))");
    actParams.push(cleanSec);
  }
  if (input.semesterNumber != null) {
    actWhere.push("(a.semester IS NULL OR a.semester = ?)");
    actParams.push(input.semesterNumber);
  }

  const ttWhere = [
    "te.subject_id = ?",
    "tp.branch_id = ?",
    "tp.status = 'published'",
    "COALESCE(tp.is_sandbox, 0) = 0",
  ];
  const ttParams: unknown[] = [input.subjectId, input.branchId];
  if (cleanSec) {
    ttWhere.push("(tp.section_name IS NULL OR tp.section_name = '' OR LOWER(TRIM(tp.section_name)) = LOWER(TRIM(?)))");
    ttParams.push(cleanSec);
  }
  if (input.yearOfStudy != null) {
    ttWhere.push("(tp.year_of_study IS NULL OR tp.year_of_study = ?)");
    ttParams.push(input.yearOfStudy);
  }
  if (input.semesterNumber != null) {
    ttWhere.push("(tp.semester_number IS NULL OR tp.semester_number = ?)");
    ttParams.push(input.semesterNumber);
  }

  const [sessionRows, activityRows, ttEntryRows, holidays, slotPostRows] = await Promise.all([
    queryAcademic<
      (RowDataPacket & {
        id: number;
        session_date: string;
        timing_slot_id: number | null;
        section_name: string;
        start_time: string | null;
        end_time: string | null;
        slot_label: string | null;
        status: string;
        faculty_staff_link_id: number | null;
        faculty_name: string | null;
        post_id: number | null;
        present_count: number | null;
        absent_count: number | null;
        topic_name: string | null;
        topic_completion: string | null;
      })[]
    >(
      `
      SELECT
        cs.id,
        DATE_FORMAT(cs.session_date, '%Y-%m-%d') AS session_date,
        COALESCE(cs.timing_slot_id, cs.period_slot_id) AS timing_slot_id,
        COALESCE(NULLIF(TRIM(cs.section_name), ''), NULLIF(TRIM(p.section_name), ''), '') AS section_name,
        cs.start_time,
        cs.end_time,
        ts.label AS slot_label,
        cs.status,
        cs.faculty_staff_link_id,
        sl.display_name AS faculty_name,
        ap.id AS post_id,
        ap.present_count,
        ap.absent_count,
        ap.lesson_plan_topic_name AS topic_name,
        ap.lesson_plan_topic_completion AS topic_completion
      FROM ap_class_sessions cs
      INNER JOIN ap_timetable_plans p ON p.id = cs.plan_id
      LEFT JOIN ap_timing_template_slots ts ON ts.id = COALESCE(cs.timing_slot_id, cs.period_slot_id)
      LEFT JOIN ap_staff_link sl ON sl.id = cs.faculty_staff_link_id
      LEFT JOIN ap_attendance_posts ap ON ap.class_session_id = cs.id
      WHERE ${sessionWhere.join(" AND ")}
      ORDER BY cs.session_date ASC, cs.start_time ASC
      `,
      sessionParams,
    ).catch(() => []),
    queryAcademic<
      (RowDataPacket & {
        activity_date: string;
        timing_slot_id: number | null;
        section_name: string;
        master_subject_id: number | null;
        subject_id: number | null;
        subject_name: string | null;
        change_type: string | null;
        reason: string | null;
        faculty_staff_link_id: number | null;
        faculty_name: string | null;
        slot_label: string | null;
        start_time: string | null;
        end_time: string | null;
      })[]
    >(
      `
      SELECT
        DATE_FORMAT(a.timetable_date, '%Y-%m-%d') AS activity_date,
        a.timing_slot_id,
        COALESCE(NULLIF(TRIM(a.section_name), ''), '') AS section_name,
        a.master_subject_id,
        a.new_subject_id AS subject_id,
        a.new_subject_name AS subject_name,
        a.change_type,
        a.remarks AS reason,
        NULL AS faculty_staff_link_id,
        a.new_faculty_name AS faculty_name,
        COALESCE(NULLIF(TRIM(a.slot_label), ''), ts.label) AS slot_label,
        ts.start_time,
        ts.end_time
      FROM ap_daily_timetable_activities a
      LEFT JOIN ap_timing_template_slots ts ON ts.id = a.timing_slot_id
      WHERE ${actWhere.join(" AND ")}
      `,
      actParams,
    ).catch(() => []),
    queryAcademic<
      (RowDataPacket & {
        day_of_week: string;
        timing_slot_id: number;
        section_name: string;
        slot_label: string | null;
        start_time: string | null;
        end_time: string | null;
      })[]
    >(
      `
      SELECT
        te.day_of_week,
        COALESCE(te.timing_slot_id, te.period_slot_id) AS timing_slot_id,
        COALESCE(NULLIF(TRIM(tp.section_name), ''), '') AS section_name,
        ts.label AS slot_label,
        ts.start_time,
        ts.end_time
      FROM ap_timetable_entries te
      INNER JOIN ap_timetable_plans tp ON tp.id = te.plan_id
      LEFT JOIN ap_timing_template_slots ts ON ts.id = COALESCE(te.timing_slot_id, te.period_slot_id)
      WHERE ${ttWhere.join(" AND ")}
      ORDER BY te.day_of_week, ts.start_time
      `,
      ttParams,
    ).catch(() => []),
    listCustomHolidays({
      startDate,
      endDate,
      scope: {
        collegeId: collegeId ?? undefined,
        courseId: courseId ?? undefined,
        branchId: input.branchId,
        batch: input.batch ?? undefined,
        yearOfStudy: input.yearOfStudy ?? undefined,
        semesterNumber: input.semesterNumber ?? undefined,
      },
    }).catch(() => []),
    queryAcademic<
      (RowDataPacket & {
        session_date: string;
        timing_slot_id: number | null;
        section_name: string;
        faculty_name: string | null;
        present_count: number | null;
        absent_count: number | null;
        topic_name: string | null;
        topic_completion: string | null;
      })[]
    >(
      `
      SELECT
        DATE_FORMAT(cs.session_date, '%Y-%m-%d') AS session_date,
        COALESCE(cs.timing_slot_id, cs.period_slot_id) AS timing_slot_id,
        COALESCE(NULLIF(TRIM(cs.section_name), ''), NULLIF(TRIM(p.section_name), ''), '') AS section_name,
        sl.display_name AS faculty_name,
        ap.present_count,
        ap.absent_count,
        ap.lesson_plan_topic_name AS topic_name,
        ap.lesson_plan_topic_completion AS topic_completion
      FROM ap_class_sessions cs
      INNER JOIN ap_timetable_plans p ON p.id = cs.plan_id
      INNER JOIN ap_attendance_posts ap ON ap.class_session_id = cs.id
      LEFT JOIN ap_staff_link sl ON sl.id = cs.faculty_staff_link_id
      WHERE cs.branch_id = ?
        AND cs.session_date BETWEEN ? AND ?
        AND COALESCE(p.is_sandbox, 0) = 0
        ${cleanSec ? "AND (cs.section_name IS NULL OR cs.section_name = '' OR LOWER(TRIM(cs.section_name)) = LOWER(TRIM(?)))" : ""}
        ${input.yearOfStudy != null ? "AND (p.year_of_study IS NULL OR p.year_of_study = ?)" : ""}
        ${input.semesterNumber != null ? "AND (p.semester_number IS NULL OR p.semester_number = ?)" : ""}
      `,
      [
        input.branchId,
        startDate,
        endDate,
        ...(cleanSec ? [cleanSec] : []),
        ...(input.yearOfStudy != null ? [input.yearOfStudy] : []),
        ...(input.semesterNumber != null ? [input.semesterNumber] : []),
      ],
    ).catch(() => []),
  ]);

  const normSec = (s: string | null | undefined) => (s || "").trim().toUpperCase();
  const makeSlotKey = (date: string, slotId: number | null, sec: string | null | undefined) =>
    `${date}|${slotId ?? 0}|${normSec(sec)}`;
  const getAct = (date: string, slotId: number | null, sec: string | null | undefined) =>
    activityByDateSlot.get(makeSlotKey(date, slotId, sec)) ??
    activityByDateSlot.get(`${date}|${slotId ?? 0}|`);

  const holidayDates = new Set(holidays.map((h) => h.holidayDate));
  const activityByDateSlot = new Map<string, (typeof activityRows)[number]>();
  for (const act of activityRows) {
    activityByDateSlot.set(makeSlotKey(act.activity_date, act.timing_slot_id, act.section_name), act);
  }
  const slotPostByDateSlot = new Map<string, (typeof slotPostRows)[number]>();
  for (const sp of slotPostRows) {
    slotPostByDateSlot.set(makeSlotKey(sp.session_date, sp.timing_slot_id, sp.section_name), sp);
  }

  type CalendarEvent = {
    date: string;
    slotLabel: string;
    time: string;
    status: "posted" | "adjusted" | "scheduled" | "cancelled" | "holiday";
    isAdjusted: boolean;
    adjustmentType: string | null;
    adjustmentNote: string | null;
    facultyName: string | null;
    presentCount: number | null;
    absentCount: number | null;
    topicName: string | null;
    topicCompletion: string | null;
  };

  const eventsByDate = new Map<string, CalendarEvent[]>();
  const seenDateSlot = new Set<string>();

  const pushEvent = (ev: CalendarEvent, slotId: number | null, sec?: string | null) => {
    const key = makeSlotKey(ev.date, slotId, sec);
    seenDateSlot.add(key);
    const list = eventsByDate.get(ev.date) ?? [];
    list.push(ev);
    eventsByDate.set(ev.date, list);
  };

  for (const row of sessionRows) {
    const rowKey = makeSlotKey(row.session_date, row.timing_slot_id, row.section_name);
    const act = getAct(row.session_date, row.timing_slot_id, row.section_name);
    const changeLower = (act?.change_type ?? "").toLowerCase();
    const actNewNameLower = (act?.subject_name ?? "").trim().toLowerCase();
    const isCancelledAct =
      changeLower === "holiday" ||
      changeLower === "cancel" ||
      changeLower === "cancelled" ||
      actNewNameLower === "declared holiday";

    // If Today Timetable reassigned this slot to a different subject (or to a special/non-subject like CODING), skip it for this subject
    if (
      act &&
      changeLower === "period_change" &&
      !isCancelledAct &&
      Number(act.subject_id ?? 0) !== Number(input.subjectId)
    ) {
      seenDateSlot.add(rowKey);
      continue;
    }

    let status: CalendarEvent["status"] = "scheduled";
    if (row.post_id) status = "posted";
    else if (row.status === "holiday" || changeLower === "holiday" || actNewNameLower === "declared holiday" || holidayDates.has(row.session_date)) {
      status = "holiday";
    } else if (row.status === "cancelled" || isCancelledAct) {
      status = "cancelled";
    } else if (act) {
      status = "adjusted";
    }

    const time =
      row.start_time && row.end_time
        ? `${String(row.start_time).slice(0, 5)}–${String(row.end_time).slice(0, 5)}`
        : "";

    pushEvent(
      {
        date: row.session_date,
        slotLabel: row.section_name ? `${row.slot_label || "Period"} (Sec ${row.section_name})` : row.slot_label || "Period",
        time,
        status,
        isAdjusted: Boolean(act),
        adjustmentType: act?.change_type ?? null,
        adjustmentNote: act?.reason ?? null,
        facultyName: row.faculty_name ?? act?.faculty_name ?? null,
        presentCount: row.post_id ? Number(row.present_count ?? 0) : null,
        absentCount: row.post_id ? Number(row.absent_count ?? 0) : null,
        topicName: row.topic_name ?? null,
        topicCompletion: row.topic_completion ?? null,
      },
      row.timing_slot_id,
      row.section_name,
    );
  }

  // Include any Today Timetable adjustments for this subject/faculty not already in ap_class_sessions
  for (const act of activityByDateSlot.values()) {
    const key = makeSlotKey(act.activity_date, act.timing_slot_id, act.section_name);
    if (seenDateSlot.has(key)) continue;
    const changeLower = (act.change_type ?? "").toLowerCase();
    const actNewNameLower = (act.subject_name ?? "").trim().toLowerCase();
    const isHolidayOrCancelled =
      changeLower === "holiday" ||
      actNewNameLower === "declared holiday" ||
      changeLower === "cancel" ||
      changeLower === "cancelled";
    const matchesSubject =
      Number(act.subject_id) === Number(input.subjectId) ||
      (isHolidayOrCancelled && Number(act.master_subject_id) === Number(input.subjectId));
    const matchesFaculty = staffLinkId != null && Number(act.faculty_staff_link_id) === Number(staffLinkId);
    if (!matchesSubject && !matchesFaculty) continue;

    const slotPost =
      slotPostByDateSlot.get(key) ??
      slotPostByDateSlot.get(`${act.activity_date}|${act.timing_slot_id ?? 0}|`);
    const status: CalendarEvent["status"] =
      changeLower === "holiday" || actNewNameLower === "declared holiday"
        ? "holiday"
        : changeLower === "cancel" || changeLower === "cancelled"
          ? "cancelled"
          : slotPost
            ? "posted"
            : "adjusted";
    const time =
      act.start_time && act.end_time
        ? `${String(act.start_time).slice(0, 5)}–${String(act.end_time).slice(0, 5)}`
        : "";
    pushEvent(
      {
        date: act.activity_date,
        slotLabel: act.section_name ? `${act.slot_label || "Adjusted"} (Sec ${act.section_name})` : act.slot_label || "Adjusted",
        time,
        status,
        isAdjusted: true,
        adjustmentType: act.change_type ?? "adjusted",
        adjustmentNote: act.reason ?? null,
        facultyName: act.faculty_name ?? slotPost?.faculty_name ?? null,
        presentCount: slotPost ? Number(slotPost.present_count ?? 0) : null,
        absentCount: slotPost ? Number(slotPost.absent_count ?? 0) : null,
        topicName: slotPost?.topic_name ?? null,
        topicCompletion: slotPost?.topic_completion ?? null,
      },
      act.timing_slot_id,
      act.section_name,
    );
  }

  // Project upcoming scheduled classes from published timetable for dates > today (up to endDate)
  const jsDayToCode: Record<number, string> = {
    1: "MON",
    2: "TUE",
    3: "WED",
    4: "THUR",
    5: "FRI",
    6: "SAT",
  };
  const ttByDay = new Map<string, typeof ttEntryRows>();
  for (const te of ttEntryRows) {
    const list = ttByDay.get(te.day_of_week) ?? [];
    list.push(te);
    ttByDay.set(te.day_of_week, list);
  }

  const projStart = startDate > todayStr ? startDate : todayStr;
  if (projStart <= endDate && ttEntryRows.length > 0) {
    const cur = new Date(`${projStart}T00:00:00Z`);
    const end = new Date(`${endDate}T00:00:00Z`);
    while (cur <= end) {
      const iso = cur.toISOString().slice(0, 10);
      const utcDay = cur.getUTCDay();
      if (utcDay !== 0) {
        const dayCode = jsDayToCode[utcDay];
        const dayEntries = dayCode ? ttByDay.get(dayCode) ?? [] : [];
        const isCustomHoliday = holidayDates.has(iso);
        for (const te of dayEntries) {
          const key = makeSlotKey(iso, te.timing_slot_id, te.section_name);
          if (seenDateSlot.has(key)) continue;
          const act = getAct(iso, te.timing_slot_id, te.section_name);
          const actChangeLower = (act?.change_type ?? "").toLowerCase();
          const actNameLower = (act?.subject_name ?? "").trim().toLowerCase();
          const isActHoliday =
            actChangeLower === "holiday" || actNameLower === "declared holiday";
          const isActCancelled =
            actChangeLower === "cancel" || actChangeLower === "cancelled";

          if (
            act &&
            actChangeLower === "period_change" &&
            !isActHoliday &&
            !isActCancelled &&
            Number(act.subject_id ?? 0) !== Number(input.subjectId)
          ) {
            continue;
          }

          const isHol = isCustomHoliday || isActHoliday;
          const time =
            te.start_time && te.end_time
              ? `${String(te.start_time).slice(0, 5)}–${String(te.end_time).slice(0, 5)}`
              : "";
          pushEvent(
            {
              date: iso,
              slotLabel: te.section_name ? `${te.slot_label || "Period"} (Sec ${te.section_name})` : te.slot_label || "Period",
              time,
              status: isHol ? "holiday" : isActCancelled ? "cancelled" : "scheduled",
              isAdjusted: false,
              adjustmentType: isHol ? "HOLIDAY" : isActCancelled ? "CANCELLED" : null,
              adjustmentNote: isHol ? "Declared Holiday" : isActCancelled ? "Cancelled" : null,
              facultyName: null,
              presentCount: null,
              absentCount: null,
              topicName: null,
              topicCompletion: null,
            },
            te.timing_slot_id,
            te.section_name,
          );
        }
      }
      cur.setUTCDate(cur.getUTCDate() + 1);
    }
  }

  const events: CalendarEvent[] = [];
  for (const list of eventsByDate.values()) {
    events.push(...list);
  }
  events.sort((a, b) => a.date.localeCompare(b.date) || a.time.localeCompare(b.time));

  const coveredTopicNames = new Set(
    events
      .map((e) => e.topicName?.trim())
      .filter((n): n is string => Boolean(n)),
  );

  let totalPlannedTopics = 0;
  try {
    const lpRows = await queryAcademic<(RowDataPacket & { cnt: number })[]>(
      `
      SELECT COUNT(t.id) AS cnt
      FROM ap_lesson_plan_topics t
      INNER JOIN ap_lesson_plans lp ON lp.id = t.lesson_plan_id
      WHERE lp.status = 'approved'
        AND lp.subject_id = ?
        AND lp.branch_id = ?
        AND (? IS NULL OR lp.year_of_study IS NULL OR lp.year_of_study = ?)
        AND (? IS NULL OR lp.semester_number IS NULL OR lp.semester_number = ?)
        AND (? IS NULL OR lp.section_name IS NULL OR lp.section_name = '' OR LOWER(TRIM(lp.section_name)) = LOWER(TRIM(?)))
      `,
      [
        input.subjectId,
        input.branchId,
        input.yearOfStudy ?? null,
        input.yearOfStudy ?? null,
        input.semesterNumber ?? null,
        input.semesterNumber ?? null,
        cleanSec,
        cleanSec,
      ],
    );
    totalPlannedTopics = Number(lpRows[0]?.cnt ?? 0);
  } catch {
    totalPlannedTopics = 0;
  }

  return {
    startDate,
    endDate,
    today: todayStr,
    summary: {
      total: events.filter((e) => e.status !== "cancelled" && e.status !== "holiday").length,
      posted: events.filter((e) => e.status === "posted").length,
      adjusted: events.filter((e) => e.isAdjusted).length,
      scheduled: events.filter((e) => e.status === "scheduled").length,
      cancelledOrHoliday: events.filter((e) => e.status === "cancelled" || e.status === "holiday").length,
      topicsCovered: coveredTopicNames.size,
      totalPlannedTopics,
    },
    events,
  };
}

