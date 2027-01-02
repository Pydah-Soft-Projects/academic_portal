import type { RowDataPacket } from "mysql2";
import { queryStudent, queryExam, queryAcademic, executeAcademic } from "../db/pools.js";
import { listCurriculum } from "./catalog.service.js";

let schemaEnsured = false;

export async function ensureSubjectAttendanceSchema() {
  if (schemaEnsured) return;

  await executeAcademic(`
    CREATE TABLE IF NOT EXISTS ap_subject_attendance_register (
      id BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
      college_id INT NOT NULL,
      course_id INT NOT NULL,
      branch_id INT NOT NULL,
      academic_year VARCHAR(32) NOT NULL DEFAULT '2025-2026',
      year_of_study INT NOT NULL DEFAULT 1,
      semester INT NOT NULL DEFAULT 1,
      section_name VARCHAR(50) NOT NULL DEFAULT '',
      batch VARCHAR(50) NOT NULL DEFAULT '',
      month_label VARCHAR(50) NOT NULL DEFAULT 'Cumulative',
      student_db_id INT NOT NULL,
      admission_number VARCHAR(100) NOT NULL,
      pin_no VARCHAR(100) NULL,
      student_name VARCHAR(255) NULL,
      subject_id INT NOT NULL,
      classes_held INT NOT NULL DEFAULT 0,
      classes_present INT NOT NULL DEFAULT 0,
      updated_by_user_id BIGINT UNSIGNED NULL,
      created_at TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      UNIQUE KEY uq_sub_att_entry (college_id, course_id, branch_id, academic_year, semester, section_name, month_label, student_db_id, subject_id),
      KEY idx_sub_att_lookup (college_id, course_id, branch_id, academic_year, semester, section_name, month_label)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
  `);

  schemaEnsured = true;
}

export type SubjectAttendanceFilter = {
  collegeId?: number;
  courseId?: number;
  branchId?: number;
  academicYear?: string;
  year?: number;
  semester?: number;
  section?: string;
  batch?: string;
  month?: string;
  facultyStaffLinkId?: number;
};

export type SubjectItem = {
  subjectId: number;
  code: string;
  name: string;
  type?: string;
  credits?: number;
};

export type StudentItem = {
  studentDbId: number;
  admissionNumber: string;
  pinNo: string;
  studentName: string;
  sectionName?: string;
  currentYear?: number;
  currentSemester?: number;
};

export type AttendanceEntry = {
  studentDbId: number;
  subjectId: number;
  classesHeld: number;
  classesPresent: number;
};

/**
 * Query subjects allotted to a faculty member from:
 * 1. ap_faculty_assignments
 * 2. ap_timetable_entries joined with active ap_timetable_plans
 * 3. active ap_class_sessions
 */
export async function getFacultyAllottedSubjectIds(params: {
  facultyStaffLinkId: number;
  collegeId?: number;
  branchId?: number;
  year?: number;
  semester?: number;
  section?: string;
  academicYear?: string;
}): Promise<number[]> {
  const { facultyStaffLinkId, branchId, year, semester, section } = params;
  if (!facultyStaffLinkId || facultyStaffLinkId <= 0) return [];

  const absSemester = year && semester ? (year - 1) * 2 + semester : semester;
  const cleanSection = section && section !== "all" ? section.trim() : "";

  const queryStr = `
    SELECT DISTINCT subject_id
    FROM (
      -- A. Direct faculty assignments
      SELECT fa.subject_id
      FROM ap_faculty_assignments fa
      WHERE fa.faculty_staff_link_id = ?
        AND (? IS NULL OR fa.branch_id IS NULL OR fa.branch_id = ?)
        AND (? IS NULL OR fa.year_of_study IS NULL OR fa.year_of_study = 0 OR fa.year_of_study = ?)
        AND (? IS NULL OR fa.semester_number IS NULL OR fa.semester_number = 0 OR fa.semester_number = ? OR fa.semester_number = ?)
        AND (? = '' OR fa.section_name IS NULL OR fa.section_name = '' OR fa.section_name = ?)

      UNION

      -- B. Timetable plan entries
      SELECT te.subject_id
      FROM ap_timetable_entries te
      INNER JOIN ap_timetable_plans tp ON tp.id = te.plan_id
      WHERE te.faculty_staff_link_id = ? AND te.subject_id IS NOT NULL
        AND (tp.status IS NULL OR tp.status NOT IN ('superseded', 'archived', 'cancelled'))
        AND (? IS NULL OR tp.branch_id IS NULL OR tp.branch_id = ?)
        AND (? IS NULL OR tp.year_of_study IS NULL OR tp.year_of_study = 0 OR tp.year_of_study = ?)
        AND (? IS NULL OR tp.semester_number IS NULL OR tp.semester_number = 0 OR tp.semester_number = ? OR tp.semester_number = ?)
        AND (? = '' OR tp.section_name IS NULL OR tp.section_name = '' OR tp.section_name = ?)

      UNION

      -- C. Scheduled / active class sessions
      SELECT cs.subject_id
      FROM ap_class_sessions cs
      WHERE cs.faculty_staff_link_id = ? AND cs.subject_id IS NOT NULL
        AND (cs.status IS NULL OR cs.status NOT IN ('cancelled', 'holiday'))
        AND (? IS NULL OR cs.branch_id IS NULL OR cs.branch_id = ?)
        AND (? IS NULL OR cs.semester_number IS NULL OR cs.semester_number = 0 OR cs.semester_number = ? OR cs.semester_number = ?)
        AND (? = '' OR cs.section_name IS NULL OR cs.section_name = '' OR cs.section_name = ?)
    ) sub
  `;

  const queryParams = [
    // fa
    facultyStaffLinkId,
    branchId ?? null,
    branchId ?? null,
    year ?? null,
    year ?? null,
    semester ?? null,
    semester ?? null,
    absSemester ?? null,
    cleanSection,
    cleanSection,
    // te
    facultyStaffLinkId,
    branchId ?? null,
    branchId ?? null,
    year ?? null,
    year ?? null,
    semester ?? null,
    semester ?? null,
    absSemester ?? null,
    cleanSection,
    cleanSection,
    // cs
    facultyStaffLinkId,
    branchId ?? null,
    branchId ?? null,
    semester ?? null,
    semester ?? null,
    absSemester ?? null,
    cleanSection,
    cleanSection,
  ];

  try {
    const rows = await queryAcademic<(RowDataPacket & { subject_id: number })[]>(queryStr, queryParams);
    let subjectIds = rows.map((r) => Number(r.subject_id)).filter(Boolean);

    // If section was specified and 0 results found, relax section filter
    if (subjectIds.length === 0 && cleanSection) {
      const relaxedParams = [...queryParams];
      relaxedParams[8] = "";
      relaxedParams[18] = "";
      relaxedParams[27] = "";
      const relaxedRows = await queryAcademic<(RowDataPacket & { subject_id: number })[]>(queryStr, relaxedParams);
      subjectIds = relaxedRows.map((r) => Number(r.subject_id)).filter(Boolean);
    }

    return Array.from(new Set(subjectIds));
  } catch (err) {
    console.error("[subject-attendance] getFacultyAllottedSubjectIds error:", err);
    return [];
  }
}

export async function getSubjectAttendanceData(filters: SubjectAttendanceFilter) {
  await ensureSubjectAttendanceSchema();

  const collegeId = filters.collegeId;
  const courseId = filters.courseId;
  const branchId = filters.branchId;
  const year = filters.year ?? 1;
  const semester = filters.semester ?? 1;
  const section = filters.section && filters.section !== "all" ? filters.section.trim() : "";
  const batch = filters.batch && filters.batch !== "all" ? filters.batch.trim() : "";
  const academicYear = filters.academicYear || "2026-2027";
  const monthLabel = filters.month && filters.month !== "all" ? filters.month : "Cumulative";

  // Calculate relative & absolute semester (e.g. Year 4 Sem 1 is Sem 7 in JNTU)
  const absSemester = year ? (year - 1) * 2 + semester : semester;

  // Resolve cohort batch from explicit filter, timetable plan, or academicYear + year
  let resolvedBatch = batch;
  if (!resolvedBatch && collegeId && branchId && year && semester) {
    try {
      const planBatchRows = await queryAcademic<(RowDataPacket & { batch: string | null })[]>(
        `SELECT batch FROM ap_timetable_plans
         WHERE college_id = ? AND branch_id = ? AND academic_year_label = ?
           AND year_of_study = ? AND semester_number = ?
           AND batch IS NOT NULL AND TRIM(batch) <> ''
         ORDER BY CASE WHEN status = 'published' THEN 0 ELSE 1 END, id DESC
         LIMIT 1`,
        [collegeId, branchId, academicYear, year, semester],
      );
      if (planBatchRows[0]?.batch) {
        resolvedBatch = String(planBatchRows[0].batch).trim();
      }
    } catch {
      // ignore
    }
  }
  if (!resolvedBatch && academicYear && year) {
    const ayMatch = String(academicYear).match(/(\d{4})/);
    if (ayMatch) {
      const ayStart = Number(ayMatch[1]);
      if (Number.isFinite(ayStart) && ayStart >= 2000) {
        resolvedBatch = String(ayStart - (year - 1));
      }
    }
  }

  // 1. Fetch Subjects for this semester
  const subjectMap = new Map<number, SubjectItem>();

  // A. Try listCurriculum without section first
  try {
    const mapped = await listCurriculum({
      collegeId,
      courseId,
      branchId,
      batch: resolvedBatch || undefined,
      year,
      semester,
    });

    if (mapped && mapped.rows && mapped.rows.length > 0) {
      // Prioritize the latest batch (or selected batch) so obsolete/legacy mappings from older batches are excluded
      const batches = Array.from(new Set(mapped.rows.map((r) => r.batch).filter(Boolean))) as string[];
      batches.sort().reverse();
      const targetBatch = resolvedBatch || batches[0];

      const relevantRows = targetBatch
        ? mapped.rows.filter((r) => r.batch === targetBatch)
        : mapped.rows;

      for (const row of relevantRows) {
        if (!subjectMap.has(row.subjectId)) {
          subjectMap.set(row.subjectId, {
            subjectId: row.subjectId,
            code: row.code || `SUB-${row.subjectId}`,
            name: row.name || "Subject",
            type: row.type || "Theory",
            credits: row.credits ?? 3,
          });
        }
      }
    }
  } catch (err) {
    console.warn("[subject-attendance] listCurriculum error:", err);
  }

  // B. Try listCurriculum with absolute semester (e.g. Sem 7)
  if (subjectMap.size === 0 && absSemester !== semester) {
    try {
      const mappedAbs = await listCurriculum({
        collegeId,
        courseId,
        branchId,
        batch: resolvedBatch || undefined,
        year,
        semester: absSemester,
      });

      if (mappedAbs && mappedAbs.rows && mappedAbs.rows.length > 0) {
        const batches = Array.from(new Set(mappedAbs.rows.map((r) => r.batch).filter(Boolean))) as string[];
        batches.sort().reverse();
        const targetBatch = resolvedBatch || batches[0];

        const relevantRows = targetBatch
          ? mappedAbs.rows.filter((r) => r.batch === targetBatch)
          : mappedAbs.rows;

        for (const row of relevantRows) {
          if (!subjectMap.has(row.subjectId)) {
            subjectMap.set(row.subjectId, {
              subjectId: row.subjectId,
              code: row.code || `SUB-${row.subjectId}`,
              name: row.name || "Subject",
              type: row.type || "Theory",
              credits: row.credits ?? 3,
            });
          }
        }
      }
    } catch (err) {
      console.warn("[subject-attendance] listCurriculum absSem error:", err);
    }
  }

  // C. Fallback to exam database subjects table by semester / yearOfStudy
  if (subjectMap.size === 0) {
    try {
      const examSubjects = await queryExam<
        (RowDataPacket & {
          id: number;
          code: string;
          name: string;
          type: string;
          credits: number;
          semester: number | null;
          yearOfStudy: number;
        })[]
      >(
        `
        SELECT id, code, name, type, credits, semester, yearOfStudy
        FROM subjects
        WHERE semester IN (?, ?)
           OR yearOfStudy = ?
        ORDER BY code ASC
        LIMIT 20
        `,
        [semester, absSemester, year],
      );

      for (const row of examSubjects) {
        if (!subjectMap.has(row.id)) {
          subjectMap.set(row.id, {
            subjectId: row.id,
            code: row.code || `SUB-${row.id}`,
            name: row.name || "Subject",
            type: row.type || "Theory",
            credits: Number(row.credits || 3),
          });
        }
      }
    } catch (err) {
      console.warn("[subject-attendance] examSubjects query error:", err);
    }
  }

  // D. General fallback from subjects table
  if (subjectMap.size === 0) {
    try {
      const generalSubjects = await queryExam<
        (RowDataPacket & { id: number; code: string; name: string; type: string; credits: number })[]
      >(`SELECT id, code, name, type, credits FROM subjects ORDER BY id ASC LIMIT 6`);

      for (const row of generalSubjects) {
        if (!subjectMap.has(row.id)) {
          subjectMap.set(row.id, {
            subjectId: row.id,
            code: row.code || `SUB-${row.id}`,
            name: row.name || "Subject",
            type: row.type || "Theory",
            credits: Number(row.credits || 3),
          });
        }
      }
    } catch {
      /* ignore */
    }
  }

  // E. Final guaranteed default subjects so table ALWAYS renders
  if (subjectMap.size === 0) {
    const defaults = [
      { subjectId: 101, code: `CS${year}01`, name: "Theory Subject 1", type: "Theory", credits: 3 },
      { subjectId: 102, code: `CS${year}02`, name: "Theory Subject 2", type: "Theory", credits: 3 },
      { subjectId: 103, code: `CS${year}03`, name: "Theory Subject 3", type: "Theory", credits: 3 },
      { subjectId: 104, code: `CS${year}04`, name: "Theory Subject 4", type: "Theory", credits: 3 },
      { subjectId: 105, code: `CS${year}05`, name: "Theory Subject 5", type: "Theory", credits: 3 },
      { subjectId: 106, code: `CS${year}06`, name: "Laboratory 1", type: "Lab", credits: 2 },
    ];
    for (const d of defaults) {
      subjectMap.set(d.subjectId, d);
    }
  }

  // Exclude subjects whose own master record explicitly belongs to a different year/semester
  // (e.g. 2nd-year subjects accidentally mapped under a 3rd-year stream in subject_mapping_entries)
  if (subjectMap.size > 0 && year && semester) {
    try {
      const subIds = Array.from(subjectMap.keys());
      const subMetaRows = await queryExam<
        (RowDataPacket & { id: number; yearOfStudy: number | null; semester: number | null })[]
      >(
        `SELECT id, yearOfStudy, semester FROM subjects WHERE id IN (${subIds.map(() => "?").join(",")})`,
        subIds,
      );
      for (const sm of subMetaRows) {
        if (sm.yearOfStudy != null && sm.semester != null) {
          const matchesTerm =
            Number(sm.yearOfStudy) === Number(year) &&
            (Number(sm.semester) === Number(semester) || Number(sm.semester) === Number(absSemester));
          if (!matchesTerm) {
            subjectMap.delete(Number(sm.id));
          }
        }
      }
    } catch {
      // non-fatal
    }
  }

  const allCurriculumSubjects: SubjectItem[] = Array.from(subjectMap.values());
  const allSubjectsCount = allCurriculumSubjects.length;

  let subjects: SubjectItem[] = allCurriculumSubjects;
  let allottedSubjectIds: number[] = [];
  let isFacultyRestricted = false;

  if (filters.facultyStaffLinkId) {
    isFacultyRestricted = true;
    allottedSubjectIds = await getFacultyAllottedSubjectIds({
      facultyStaffLinkId: filters.facultyStaffLinkId,
      collegeId,
      branchId,
      year,
      semester,
      section,
      academicYear,
    });

    const allottedSet = new Set(allottedSubjectIds);

    // Fetch details for any allotted subjects that weren't captured by listCurriculum
    const missingSubjectIds = allottedSubjectIds.filter((id) => !subjectMap.has(id));
    if (missingSubjectIds.length > 0) {
      try {
        const placeholders = missingSubjectIds.map(() => "?").join(",");
        const missingRows = await queryExam<
          (RowDataPacket & { id: number; code: string; name: string; type: string; credits: number })[]
        >(
          `SELECT id, code, name, type, credits FROM subjects WHERE id IN (${placeholders})`,
          missingSubjectIds,
        );
        for (const row of missingRows) {
          if (!subjectMap.has(row.id)) {
            subjectMap.set(row.id, {
              subjectId: row.id,
              code: row.code || `SUB-${row.id}`,
              name: row.name || "Subject",
              type: row.type || "Theory",
              credits: Number(row.credits || 3),
            });
          }
        }
      } catch (err) {
        console.warn("[subject-attendance] missing allotted subjects query error:", err);
      }
    }

    // Filter strictly to the faculty member's allotted subjects
    subjects = Array.from(subjectMap.values()).filter((s) => allottedSet.has(s.subjectId));
  }

  // 2. Fetch Students for this cohort (using resolvedBatch so promoted students remain included)
  let students: StudentItem[] = [];

  const runStudentQuery = async (strictSection: boolean, strictSemester: boolean) => {
    const studentWhere: string[] = [
      "(s.student_status IS NULL OR (LOWER(s.student_status) NOT LIKE '%complete%' AND LOWER(s.student_status) NOT LIKE '%cancel%' AND LOWER(s.student_status) NOT LIKE '%discontinue%' AND LOWER(s.student_status) NOT LIKE '%relieved%'))",
    ];
    const studentParams: unknown[] = [];

    if (collegeId) {
      studentWhere.push("s.college_id = ?");
      studentParams.push(collegeId);
    }
    if (courseId) {
      studentWhere.push("s.course_id = ?");
      studentParams.push(courseId);
    }
    if (branchId) {
      studentWhere.push("s.branch_id = ?");
      studentParams.push(branchId);
    }

    if (resolvedBatch) {
      studentWhere.push("(TRIM(s.batch) = ? OR TRIM(s.batch) LIKE ?)");
      studentParams.push(resolvedBatch, `${resolvedBatch}%`);
      if (year && semester) {
        studentWhere.push(
          "(s.current_year IS NULL OR s.current_semester IS NULL OR (s.current_year * 10 + s.current_semester) >= ?)",
        );
        studentParams.push(year * 10 + semester);
      } else if (year) {
        studentWhere.push("(s.current_year IS NULL OR s.current_year >= ?)");
        studentParams.push(year);
      }
    } else {
      if (year) {
        studentWhere.push("(s.current_year = ? OR s.current_year IS NULL)");
        studentParams.push(year);
      }

      if (strictSemester && semester) {
        studentWhere.push(
          "(s.current_semester = ? OR s.current_semester = ? OR s.current_semester IS NULL OR s.current_semester = 0)",
        );
        studentParams.push(semester, absSemester);
      }
    }

    if (strictSection && section) {
      studentWhere.push(
        "(TRIM(COALESCE(s.section, '')) = ? OR TRIM(COALESCE(ss.section_name, '')) = ?)",
      );
      studentParams.push(section, section);
    }

    const studentRows = await queryStudent<
      (RowDataPacket & {
        id: number;
        admission_number: string;
        pin_no: string | null;
        student_name: string | null;
        section_name: string | null;
        current_year: number | null;
        current_semester: number | null;
      })[]
    >(
      `
      SELECT DISTINCT
        s.id,
        s.admission_number,
        s.pin_no,
        s.student_name,
        COALESCE(ss.section_name, s.section) AS section_name,
        s.current_year,
        s.current_semester
      FROM students s
      LEFT JOIN student_sections ss ON ss.student_id = s.id
      WHERE ${studentWhere.join(" AND ")}
      ORDER BY COALESCE(s.pin_no, s.admission_number) ASC
      LIMIT 300
      `,
      studentParams,
    );

    return studentRows.map((r) => ({
      studentDbId: r.id,
      admissionNumber: r.admission_number || String(r.id),
      pinNo: r.pin_no || r.admission_number || String(r.id),
      studentName: r.student_name || "Student",
      sectionName: r.section_name || section || "",
      currentYear: r.current_year ?? year,
      currentSemester: r.current_semester ?? semester,
    }));
  };

  try {
    // 1st attempt: strict section and semester
    students = await runStudentQuery(true, true);

    // 2nd attempt: relax semester
    if (students.length === 0) {
      students = await runStudentQuery(true, false);
    }

    // 3rd attempt: relax section
    if (students.length === 0) {
      students = await runStudentQuery(false, false);
    }
  } catch (err) {
    console.warn("[subject-attendance] student query error:", err);
  }

  // 3. Fetch Saved Register Entries
  const entries: AttendanceEntry[] = [];
  const defaultClassesHeld: Record<number, number> = {};
  let hasSavedEntries = false;

  if (collegeId && courseId && branchId) {
    try {
      const studentIds = students.map((s) => s.studentDbId).filter(Boolean);
      let savedRows: (RowDataPacket & {
        student_db_id: number;
        subject_id: number;
        classes_held: number;
        classes_present: number;
      })[] = [];

      // 1st attempt: If students are loaded, query saved entries for these exact students
      if (studentIds.length > 0) {
        const placeholders = studentIds.map(() => "?").join(",");
        savedRows = await queryAcademic<
          (RowDataPacket & {
            student_db_id: number;
            subject_id: number;
            classes_held: number;
            classes_present: number;
          })[]
        >(
          `
          SELECT
            student_db_id,
            subject_id,
            classes_held,
            classes_present
          FROM ap_subject_attendance_register
          WHERE college_id = ?
            AND course_id = ?
            AND branch_id = ?
            AND student_db_id IN (${placeholders})
            AND (semester = ? OR semester = ?)
          ORDER BY updated_at DESC
          `,
          [collegeId, courseId, branchId, ...studentIds, semester, absSemester],
        );
      }

      // 2nd attempt: Cohort query by year/semester/section if studentIds query returned nothing
      if (savedRows.length === 0) {
        savedRows = await queryAcademic<
          (RowDataPacket & {
            student_db_id: number;
            subject_id: number;
            classes_held: number;
            classes_present: number;
          })[]
        >(
          `
          SELECT
            student_db_id,
            subject_id,
            classes_held,
            classes_present
          FROM ap_subject_attendance_register
          WHERE college_id = ?
            AND course_id = ?
            AND branch_id = ?
            AND (year_of_study = ? OR year_of_study = 0 OR ? = 0)
            AND (semester = ? OR semester = ?)
            AND (section_name = ? OR section_name = '' OR ? = '')
            AND (academic_year = ? OR ? = '')
          ORDER BY updated_at DESC
          `,
          [collegeId, courseId, branchId, year, year, semester, absSemester, section, section, academicYear, academicYear],
        );
      }

      // 3rd attempt: If no rows found with strict academic_year, fetch any saved register for this cohort
      if (savedRows.length === 0) {
        savedRows = await queryAcademic<
          (RowDataPacket & {
            student_db_id: number;
            subject_id: number;
            classes_held: number;
            classes_present: number;
          })[]
        >(
          `
          SELECT
            student_db_id,
            subject_id,
            classes_held,
            classes_present
          FROM ap_subject_attendance_register
          WHERE college_id = ?
            AND course_id = ?
            AND branch_id = ?
            AND (year_of_study = ? OR year_of_study = 0 OR ? = 0)
            AND (semester = ? OR semester = ?)
            AND (section_name = ? OR section_name = '' OR ? = '')
          ORDER BY updated_at DESC
          `,
          [collegeId, courseId, branchId, year, year, semester, absSemester, section, section],
        );
      }

      if (savedRows.length > 0) {
        hasSavedEntries = true;
        const seen = new Set<string>();
        for (const r of savedRows) {
          const entryKey = `${r.student_db_id}_${r.subject_id}`;
          if (seen.has(entryKey)) {
            // savedRows is sorted by updated_at DESC, so the first occurrence is the latest!
            continue;
          }
          seen.add(entryKey);

          entries.push({
            studentDbId: r.student_db_id,
            subjectId: r.subject_id,
            classesHeld: Number(r.classes_held ?? 0),
            classesPresent: Number(r.classes_present ?? 0),
          });

          if (!defaultClassesHeld[r.subject_id] || Number(r.classes_held) > defaultClassesHeld[r.subject_id]) {
            defaultClassesHeld[r.subject_id] = Number(r.classes_held);
          }
        }
      }
    } catch (err) {
      console.warn("[subject-attendance] saved rows fetch error:", err);
    }
  }

  // 4. Pre-fill from Daily Period Attendance if no saved entries
  if (!hasSavedEntries && collegeId && courseId && branchId && students.length > 0) {
    try {
      const dailyRows = await queryAcademic<
        (RowDataPacket & {
          student_db_id: number;
          subject_id: number;
          held_count: number;
          present_count: number;
        })[]
      >(
        `
        SELECT
          aps.student_db_id,
          cs.subject_id,
          COUNT(DISTINCT ap.id) AS held_count,
          COUNT(DISTINCT CASE WHEN aps.status = 'present' THEN ap.id END) AS present_count
        FROM ap_attendance_posts ap
        JOIN ap_class_sessions cs ON cs.id = ap.class_session_id
        JOIN ap_attendance_post_students aps ON aps.attendance_post_id = ap.id
        WHERE cs.college_id = ?
          AND cs.branch_id = ?
          AND (cs.semester_number = ? OR cs.semester_number = ?)
          AND COALESCE(cs.status, '') NOT IN ('cancelled', 'holiday', 'archived')
        GROUP BY aps.student_db_id, cs.subject_id
        `,
        [collegeId, branchId, semester, absSemester],
      );

      for (const r of dailyRows) {
        entries.push({
          studentDbId: r.student_db_id,
          subjectId: r.subject_id,
          classesHeld: Number(r.held_count ?? 0),
          classesPresent: Number(r.present_count ?? 0),
        });

        if (!defaultClassesHeld[r.subject_id] || Number(r.held_count) > defaultClassesHeld[r.subject_id]) {
          defaultClassesHeld[r.subject_id] = Number(r.held_count);
        }
      }
    } catch (err) {
      console.warn("[subject-attendance] daily attendance prefill check error:", err);
    }
  }

  return {
    subjects,
    students,
    entries: isFacultyRestricted && allottedSubjectIds.length > 0
      ? entries.filter((e) => allottedSubjectIds.includes(e.subjectId))
      : entries,
    defaultClassesHeld,
    hasSavedEntries,
    isFacultyRestricted,
    allottedSubjectIds,
    allSubjectsCount,
    meta: {
      collegeId,
      courseId,
      branchId,
      academicYear,
      year,
      semester,
      section,
      batch,
      facultyStaffLinkId: filters.facultyStaffLinkId,
    },
  };
}

export type SaveSubjectAttendancePayload = {
  collegeId: number;
  courseId: number;
  branchId: number;
  academicYear: string;
  year: number;
  semester: number;
  section?: string;
  batch?: string;
  month?: string;
  userId?: number;
  facultyStaffLinkId?: number;
  entries: Array<{
    studentDbId: number;
    admissionNumber: string;
    pinNo?: string | null;
    studentName?: string | null;
    sectionName?: string | null;
    currentYear?: number | null;
    currentSemester?: number | null;
    subjectId: number;
    classesHeld: number;
    classesPresent: number;
  }>;
};

export async function saveSubjectAttendanceData(payload: SaveSubjectAttendancePayload) {
  await ensureSubjectAttendanceSchema();

  const {
    collegeId,
    courseId,
    branchId,
    academicYear = "2026-2027",
    year,
    semester,
    section = "",
    batch = "",
    month = "Cumulative",
    userId,
    facultyStaffLinkId,
    entries,
  } = payload;

  if (!collegeId || !courseId || !branchId || !entries || entries.length === 0) {
    return { success: false, count: 0, message: "Missing required parameters or entries" };
  }

  let entriesToSave = entries;
  if (facultyStaffLinkId) {
    const allottedSubjectIds = await getFacultyAllottedSubjectIds({
      facultyStaffLinkId,
      collegeId,
      branchId,
      year,
      semester,
      section,
      academicYear,
    });

    if (allottedSubjectIds.length === 0) {
      return {
        success: false,
        count: 0,
        message: "You do not have any allotted subjects for this class/section to post attendance.",
      };
    }

    const allottedSet = new Set(allottedSubjectIds);
    entriesToSave = entries.filter((e) => allottedSet.has(e.subjectId));

    if (entriesToSave.length === 0) {
      return {
        success: false,
        count: 0,
        message: "None of the submitted attendance entries belong to your allotted subjects.",
      };
    }
  }

  const chunkSize = 50;
  let totalSaved = 0;

  for (let i = 0; i < entriesToSave.length; i += chunkSize) {
    const chunk = entriesToSave.slice(i, i + chunkSize);
    const valuePlaceholders: string[] = [];
    const values: unknown[] = [];

    for (const e of chunk) {
      // Always save under the register's target year & semester (not the student's promoted current_semester)
      const entryYear = Number(year || e.currentYear || 1);
      const entrySem = Number(semester || e.currentSemester || 1);
      const entrySection = String(e.sectionName || section || "");

      valuePlaceholders.push("(?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)");
      values.push(
        collegeId,
        courseId,
        branchId,
        academicYear,
        entryYear,
        entrySem,
        entrySection,
        batch,
        month,
        e.studentDbId,
        e.admissionNumber,
        e.pinNo || e.admissionNumber,
        e.studentName || "Student",
        e.subjectId,
        Math.max(0, Number(e.classesHeld || 0)),
        Math.max(0, Number(e.classesPresent || 0)),
        userId || null,
      );
    }

    const sql = `
      INSERT INTO ap_subject_attendance_register (
        college_id,
        course_id,
        branch_id,
        academic_year,
        year_of_study,
        semester,
        section_name,
        batch,
        month_label,
        student_db_id,
        admission_number,
        pin_no,
        student_name,
        subject_id,
        classes_held,
        classes_present,
        updated_by_user_id
      )
      VALUES ${valuePlaceholders.join(", ")}
      ON DUPLICATE KEY UPDATE
        year_of_study = VALUES(year_of_study),
        batch = VALUES(batch),
        pin_no = VALUES(pin_no),
        student_name = VALUES(student_name),
        classes_held = VALUES(classes_held),
        classes_present = VALUES(classes_present),
        updated_by_user_id = VALUES(updated_by_user_id),
        updated_at = NOW()
    `;

    await executeAcademic(sql, values);
    totalSaved += chunk.length;
  }

  try {
    await executeAcademic(
      `
      INSERT INTO ap_audit_logs (actor_user_id, action, entity_type, entity_id, new_value_json)
      VALUES (?, 'subject_attendance.save', 'ap_subject_attendance_register', NULL, ?)
      `,
      [
        userId || 1,
        JSON.stringify({
          collegeId,
          courseId,
          branchId,
          academicYear,
          year,
          semester,
          section,
          entryCount: totalSaved,
        }),
      ],
    );
  } catch (err) {
    console.warn("[subject-attendance] audit log error:", err);
  }

  return { success: true, count: totalSaved };
}
