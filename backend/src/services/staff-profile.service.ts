import type { RowDataPacket, ResultSetHeader } from "mysql2";
import { getHrmsDb, queryAcademic, executeAcademic, queryStudent } from "../db/pools.js";
import type { AuthzContext } from "../authz/authorization.service.js";
import { getStaffMemberDetail } from "./staff.service.js";
import { getFacultyWorkloadDetail } from "./workload.service.js";
import { getCurrentAcademicYearLabel } from "./masters.service.js";

// ─── Interfaces ────────────────────────────────────────────────────────────────

export type StaffPersonalDetailsInput = {
  dob?: string | null;
  gender?: string | null;
  blood_group?: string | null;
  marital_status?: string | null;
  nationality?: string | null;
  aadhaar_number?: string | null;
  pan_number?: string | null;
  uan_number?: string | null;
  pf_number?: string | null;
  personal_email?: string | null;
  official_email?: string | null;
  mobile_number?: string | null;
  emergency_contact_name?: string | null;
  emergency_contact_phone?: string | null;
  current_address?: string | null;
  permanent_address?: string | null;
  city?: string | null;
  district?: string | null;
  state?: string | null;
  pincode?: string | null;
  highest_qualification?: string | null;
  specialization?: string | null;
  total_experience_years?: number | null;
  employment_status?: string | null;
  date_of_joining?: string | null;
  probation_end_date?: string | null;
  confirmation_date?: string | null;
  date_of_relieving?: string | null;
  relieving_reason?: string | null;
};

export type StaffAchievementInput = {
  category: string;
  title: string;
  description?: string | null;
  publication_name?: string | null;
  issuing_organization?: string | null;
  publication_date?: string | null;
  certificate_number_or_doi?: string | null;
  academic_year?: string | null;
  semester?: string | null;
  achievement_url?: string | null;
  status?: string;
  documents?: Array<{
    fileName: string;
    fileUrl: string;
    fileSize?: number;
    fileType?: string;
  }>;
};

export type StaffAchievementUpdateInput = StaffAchievementInput & {
  keepDocumentIds?: number[];
};

export type StaffSemesterRoleInput = {
  academic_year: string;
  semester: string;
  role_name: string;
  department?: string | null;
  section?: string | null;
  student_count?: number | null;
  student_scope?: string | null;
  college?: string | null;
  assigned_by?: string | null;
  start_date?: string | null;
  end_date?: string | null;
  responsibilities?: string | null;
  status?: string;
  supporting_doc_url?: string | null;
};

export type StaffDocumentInput = {
  document_type: string;
  title: string;
  file_url: string;
  file_name: string;
  file_size?: number;
  file_type?: string;
};

// ─── Profile Retrieval ─────────────────────────────────────────────────────────

export async function getStaffDetailedProfile(
  identifier: string,
  options?: { date?: string; collegeNames?: string[] },
) {
  // 1. Get base details from existing staff service
  const base = await getStaffMemberDetail({
    identifier,
    date: options?.date,
    collegeNames: options?.collegeNames,
  });

  if (!base) return null;

  const hrmsId = base.staff.hrmsEmployeeId;
  const staffLinkId = base.staff.staffLinkId;
  const staffName = base.staff.name;

  // 2. Fetch raw HRMS employee document from MongoDB directly (Single Source of Truth)
  const hrmsDb = await getHrmsDb().catch(() => null);
  let hrmsEmp: any = null;
  if (hrmsDb) {
    try {
      hrmsEmp = await hrmsDb.collection("employees").findOne({
        $or: [
          { employeeNumber: hrmsId },
          { emp_no: hrmsId },
          { employeeNumber: base.staff.code },
          { emp_no: base.staff.code },
          { employeeCode: hrmsId },
          { employeeCode: base.staff.code },
        ],
      });
    } catch (e) {
      console.warn("[getStaffDetailedProfile] Could not fetch HRMS employee doc:", e);
    }
  }

  // 3. Fetch Extended Personal & Employment details from DB
  const [personalRows, achievementRows, roleRows, careerRows, docRows, feedbackRows, semesterHistoryRows, facultySessionRows, semesterDayScheduleRows] =
    await Promise.all([
      queryAcademic<(RowDataPacket & Record<string, unknown>)[]>(
        `SELECT * FROM ap_staff_personal_details WHERE hrms_employee_id = ? LIMIT 1`,
        [hrmsId],
      ).catch(() => []),

      queryAcademic<(RowDataPacket & Record<string, unknown>)[]>(
        `SELECT a.*
         FROM ap_staff_achievements a
         WHERE a.hrms_employee_id = ? AND a.deleted_at IS NULL
         ORDER BY a.publication_date DESC, a.created_at DESC`,
        [hrmsId],
      ).catch(() => []),

      queryAcademic<(RowDataPacket & Record<string, unknown>)[]>(
        `SELECT * FROM ap_staff_semester_roles 
         WHERE hrms_employee_id = ? 
         ORDER BY academic_year DESC, semester DESC, start_date DESC`,
        [hrmsId],
      ).catch(() => []),

      queryAcademic<(RowDataPacket & Record<string, unknown>)[]>(
        `SELECT * FROM ap_staff_career_history 
         WHERE hrms_employee_id = ? 
         ORDER BY event_date DESC, created_at DESC`,
        [hrmsId],
      ).catch(() => []),

      queryAcademic<(RowDataPacket & Record<string, unknown>)[]>(
        `SELECT * FROM ap_staff_documents 
         WHERE hrms_employee_id = ? 
         ORDER BY created_at DESC`,
        [hrmsId],
      ).catch(() => []),

      // Student Feedback linked to this faculty name
      queryAcademic<(RowDataPacket & Record<string, unknown>)[]>(
        `SELECT 
           academic_year,
           semester,
           branch_name,
           section_name,
           subject_name,
           faculty_name,
           COUNT(*) as total_feedback_count,
           ROUND(AVG(faculty_rating), 1) as avg_rating,
           JSON_ARRAYAGG(
             JSON_OBJECT(
               'rating', faculty_rating,
               'submittedAt', submitted_at,
               'answers', answers_json
             )
           ) as feedback_details
         FROM ap_feedback_responses
         WHERE LOWER(faculty_name) LIKE CONCAT('%', LOWER(?), '%')
         GROUP BY academic_year, semester, branch_name, section_name, subject_name, faculty_name
         ORDER BY academic_year DESC, semester DESC`,
        [staffName],
      ).catch(() => []),

      // Semester-wise Academic Teaching History from timetable plans & semester calendar dates
      staffLinkId
        ? queryAcademic<(RowDataPacket & Record<string, unknown>)[]>(
            `SELECT 
               p.id as plan_id,
               p.academic_year_label,
               p.year_of_study,
               p.semester_number,
               p.batch,
               COALESCE(p.section_name, 'A') as section_name,
               p.course_id,
               p.branch_id,
               te.subject_id,
               te.subject_code,
               te.subject_name,
               COALESCE(te.entry_type, 'theory') as subject_type,
               COUNT(DISTINCT te.id) as periods_allotted,
               COALESCE(MAX(ay.is_active), 0) as is_active_ay,
               COALESCE(MIN(CASE WHEN s.college_id = p.college_id THEN s.start_date END), MIN(s.start_date)) as sem_start_date,
               COALESCE(MAX(CASE WHEN s.college_id = p.college_id THEN s.end_date END), MAX(s.end_date)) as sem_end_date
             FROM ap_timetable_entries te
             JOIN ap_timetable_plans p ON p.id = te.plan_id AND p.status = 'published'
             LEFT JOIN student_database.academic_years ay ON ay.year_label COLLATE utf8mb4_unicode_ci = p.academic_year_label COLLATE utf8mb4_unicode_ci
             LEFT JOIN student_database.semesters s ON 
               (s.college_id = p.college_id OR s.college_id IS NULL)
               AND s.course_id = p.course_id
               AND s.batch COLLATE utf8mb4_unicode_ci = p.batch COLLATE utf8mb4_unicode_ci
               AND s.semester_number = p.semester_number
               AND s.academic_year_id = ay.id
             WHERE te.faculty_staff_link_id = ?
             GROUP BY p.id, p.academic_year_label, p.year_of_study, p.semester_number, p.batch, p.section_name, p.course_id, p.branch_id, te.subject_id, te.subject_code, te.subject_name, te.entry_type
             ORDER BY p.academic_year_label DESC, p.semester_number DESC, te.subject_name ASC`,
            [staffLinkId],
          ).catch(() => [])
        : Promise.resolve([]),

      // All scheduled session occurrences for this faculty with attendance post & substitution markers
      staffLinkId
        ? queryAcademic<(RowDataPacket & Record<string, unknown>)[]>(
            `SELECT 
               cs.id,
               cs.plan_id,
               cs.subject_code,
               cs.status,
               DATE_FORMAT(cs.session_date, '%Y-%m-%d') as session_date,
               ap.id as post_id,
               ap.posted_by_staff_link_id,
               sub.id as sub_id
             FROM ap_class_sessions cs
             LEFT JOIN ap_attendance_posts ap ON ap.class_session_id = cs.id
             LEFT JOIN ap_class_session_substitutions sub ON sub.class_session_id = cs.id AND sub.status = 'active'
             WHERE cs.faculty_staff_link_id = ? AND cs.status != 'cancelled'`,
            [staffLinkId],
          ).catch(() => [])
        : Promise.resolve([]),

      // Day-of-week timetable breakdown per plan + subject for accurate Semester Target calculation
      staffLinkId
        ? queryAcademic<(RowDataPacket & {
            plan_id: number;
            subject_code: string | null;
            day_of_week: string;
            periods_on_day: number;
          })[]>(
            `SELECT
               te.plan_id,
               te.subject_code,
               te.day_of_week,
               COUNT(DISTINCT te.id) AS periods_on_day
             FROM ap_timetable_entries te
             JOIN ap_timetable_plans p ON p.id = te.plan_id AND p.status = 'published'
             WHERE te.faculty_staff_link_id = ?
             GROUP BY te.plan_id, te.subject_code, te.day_of_week`,
            [staffLinkId],
          ).catch(() => [])
        : Promise.resolve([]),
    ]);

  // Fetch full documents separately so large DataURLs are never truncated by MySQL GROUP_CONCAT
  const achievements = await mapAchievementRowsWithDocuments(achievementRows);

  // Fetch full approval audit history for all achievements of this staff
  const achievementIds = achievements.map((a) => a.id);
  let approvalHistory: any[] = [];
  if (achievementIds.length > 0) {
    const approvalRows = await queryAcademic<(RowDataPacket & Record<string, unknown>)[]>(
      `SELECT h.*, a.title as achievement_title, a.category as achievement_category
       FROM ap_staff_achievement_approvals h
       JOIN ap_staff_achievements a ON a.id = h.achievement_id
       WHERE h.achievement_id IN (${achievementIds.join(",")})
       ORDER BY h.created_at DESC`,
    ).catch(() => []);

    approvalHistory = approvalRows.map((r) => ({
      id: Number(r.id),
      achievementId: Number(r.achievement_id),
      achievementTitle: String(r.achievement_title || ""),
      achievementCategory: String(r.achievement_category || ""),
      actorName: String(r.actor_name || "System Admin"),
      actorRole: String(r.actor_role || "staff"),
      action: String(r.action || "submitted"),
      remarks: r.remarks ? String(r.remarks) : null,
      createdAt: String(r.created_at || ""),
    }));
  }

  // Extract and merge personal details directly from HRMS Master (Single Source of Truth)
  const dynamic = (hrmsEmp?.dynamicFields && typeof hrmsEmp.dynamicFields === "object" ? hrmsEmp.dynamicFields : {}) as Record<string, unknown>;
  let allData: Record<string, unknown> = {};
  if (typeof dynamic.allData === "string") {
    try { allData = JSON.parse(dynamic.allData); } catch {}
  } else if (dynamic.allData && typeof dynamic.allData === "object") {
    allData = dynamic.allData as Record<string, unknown>;
  }

  const str = (v: unknown): string | null => {
    if (v == null) return null;
    const s = String(v).trim();
    return s && s !== "null" && s !== "undefined" && s !== "—" ? s : null;
  };

  const formatDate = (v: unknown): string | null => {
    if (!v) return null;
    if (v instanceof Date) return isNaN(v.getTime()) ? null : v.toISOString().split("T")[0];
    const s = String(v).trim();
    if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
    const d = new Date(s);
    return isNaN(d.getTime()) ? s : d.toISOString().split("T")[0];
  };

  const personalFallback = personalRows[0] || {};

  const email = str(hrmsEmp?.email) || str(hrmsEmp?.official_email) || str(hrmsEmp?.personal_email) || str(dynamic.email) || str(dynamic.official_email) || str(allData.email) || str(allData.official_email) || str(base.staff.email);
  const personalEmail = str(hrmsEmp?.personal_email) || str(dynamic.personal_email) || str(allData.personal_email) || email;
  const officialEmail = str(hrmsEmp?.official_email) || str(dynamic.official_email) || str(allData.official_email) || email;
  const mobile = str(hrmsEmp?.mobile) || str(hrmsEmp?.phone) || str(hrmsEmp?.contact_number) || str(dynamic.mobile) || str(dynamic.phone) || str(allData.mobile) || str(allData.phone) || str(base.staff.phone);

  const rawDoj = hrmsEmp?.dateOfJoining || hrmsEmp?.doj || hrmsEmp?.joiningDate || dynamic.dateOfJoining || dynamic.doj || allData.dateOfJoining || base.staff.dateOfJoining;
  const dateOfJoining = formatDate(rawDoj);

  const rawDob = hrmsEmp?.dob || hrmsEmp?.dateOfBirth || dynamic.dob || allData.dob || allData.dateOfBirth || personalFallback.dob;
  const dob = formatDate(rawDob);

  const gender = str(hrmsEmp?.gender) || str(dynamic.gender) || str(allData.gender) || str(base.staff.gender) || "—";
  const bloodGroup = str(hrmsEmp?.bloodGroup) || str(hrmsEmp?.blood_group) || str(dynamic.bloodGroup) || str(dynamic.blood_group) || str(allData.bloodGroup) || str(allData.blood_group) || str(personalFallback.blood_group) || "—";
  const maritalStatus = str(hrmsEmp?.maritalStatus) || str(hrmsEmp?.marital_status) || str(dynamic.maritalStatus) || str(allData.maritalStatus) || str(personalFallback.marital_status) || "—";
  const nationality = str(hrmsEmp?.nationality) || str(dynamic.nationality) || str(allData.nationality) || "Indian";

  const aadhaarNumber = str(hrmsEmp?.aadhaar) || str(hrmsEmp?.aadhaarNumber) || str(hrmsEmp?.aadhaar_number) || str(dynamic.aadhaar) || str(allData.aadhaar) || str(allData.aadhaarNumber) || str(personalFallback.aadhaar_number);
  const panNumber = str(hrmsEmp?.pan) || str(hrmsEmp?.panNumber) || str(hrmsEmp?.pan_number) || str(dynamic.pan) || str(allData.pan) || str(allData.panNumber) || str(personalFallback.pan_number);
  const uanNumber = str(hrmsEmp?.uan) || str(hrmsEmp?.uanNumber) || str(dynamic.uan) || str(allData.uan) || str(personalFallback.uan_number);
  const pfNumber = str(hrmsEmp?.pfNumber) || str(hrmsEmp?.pf_number) || str(dynamic.pfNumber) || str(allData.pfNumber) || str(personalFallback.pf_number);

  const emergencyContactName = str(hrmsEmp?.emergencyContactName) || str(dynamic.emergencyContactName) || str(allData.emergencyContactName) || str(allData.emergencyContactPerson) || str(personalFallback.emergency_contact_name);
  const emergencyContactPhone = str(hrmsEmp?.emergencyContactPhone) || str(hrmsEmp?.emergencyContact) || str(dynamic.emergencyContactPhone) || str(allData.emergencyContactPhone) || str(allData.emergencyContactNumber) || str(personalFallback.emergency_contact_phone);

  const currentAddress = str(hrmsEmp?.presentAddress) || str(hrmsEmp?.address) || str(dynamic.presentAddress) || str(dynamic.address) || str(allData.presentAddress) || str(allData.address) || str(personalFallback.current_address);
  const permanentAddress = str(hrmsEmp?.permanentAddress) || str(dynamic.permanentAddress) || str(allData.permanentAddress) || str(personalFallback.permanent_address) || currentAddress;

  const city = str(hrmsEmp?.city) || str(dynamic.city) || str(allData.city) || str(personalFallback.city) || "—";
  const district = str(hrmsEmp?.district) || str(dynamic.district) || str(allData.district) || str(personalFallback.district) || "—";
  const state = str(hrmsEmp?.state) || str(dynamic.state) || str(allData.state) || str(personalFallback.state) || "Andhra Pradesh";
  const pincode = str(hrmsEmp?.pincode) || str(dynamic.pincode) || str(allData.pincode) || str(personalFallback.pincode);

  const highestQualification = str(hrmsEmp?.qualification) || str(hrmsEmp?.highestQualification) || str(dynamic.qualification) || str(allData.qualification) || str(base.staff.qualification) || "—";
  const specialization = str(hrmsEmp?.specialization) || str(dynamic.specialization) || str(allData.specialization) || str(personalFallback.specialization);
  const experienceStr = str(hrmsEmp?.experience) || str(hrmsEmp?.totalExperience) || str(dynamic.experience) || str(allData.experience) || str(base.staff.experience);
  const totalExperienceYears = experienceStr ? (parseFloat(experienceStr) || 0) : 0;

  const rawRelieving = hrmsEmp?.dateOfRelieving || hrmsEmp?.relievingDate || dynamic.dateOfRelieving || allData.dateOfRelieving || personalFallback.date_of_relieving;
  const dateOfRelieving = formatDate(rawRelieving);
  const relievingReason = str(hrmsEmp?.relievingReason) || str(dynamic.relievingReason) || str(allData.relievingReason) || str(personalFallback.relieving_reason);

  const rawConfirmation = hrmsEmp?.confirmationDate || dynamic.confirmationDate || allData.confirmationDate || personalFallback.confirmation_date;
  const confirmationDate = formatDate(rawConfirmation);
  const rawProbation = hrmsEmp?.probationEndDate || dynamic.probationEndDate || allData.probationEndDate || personalFallback.probation_end_date;
  const probationEndDate = formatDate(rawProbation);

  const reportingOfficer = str(hrmsEmp?.reportingOfficer) || str(dynamic.reportingOfficer) || str(allData.reportingOfficer);

  const personalDetails = {
    dob,
    gender,
    bloodGroup,
    maritalStatus,
    nationality,
    aadhaarNumber,
    panNumber,
    uanNumber,
    pfNumber,
    personalEmail,
    officialEmail,
    mobileNumber: mobile,
    emergencyContactName,
    emergencyContactPhone,
    currentAddress,
    permanentAddress,
    city,
    district,
    state,
    pincode,
    highestQualification,
    specialization,
    totalExperienceYears,
    employmentStatus: base.staff.isActive ? "Active" : "Relieved",
    dateOfJoining,
    probationEndDate,
    confirmationDate,
    dateOfRelieving,
    relievingReason,
    reportingOfficer,
    isHrmsSynced: true,
    hrmsSource: "Pydah HRMS Master",
    profileCompletionPercent: 95,
  };

  // Calculate profile completion percentage based on filled fields
  let totalKeyFields = 10;
  let filledFields = 0;
  if (personalDetails.personalEmail) filledFields++;
  if (personalDetails.mobileNumber) filledFields++;
  if (personalDetails.dob) filledFields++;
  if (personalDetails.gender && personalDetails.gender !== "—") filledFields++;
  if (personalDetails.aadhaarNumber) filledFields++;
  if (personalDetails.panNumber) filledFields++;
  if (personalDetails.currentAddress) filledFields++;
  if (personalDetails.highestQualification && personalDetails.highestQualification !== "—") filledFields++;
  if (personalDetails.dateOfJoining) filledFields++;
  if (achievements.length > 0) filledFields++;
  const computedCompletion = Math.min(100, Math.max(50, Math.round((filledFields / totalKeyFields) * 100)));
  personalDetails.profileCompletionPercent = computedCompletion;

  // 4. Fetch faculty's physical presence dates from HRMS MongoDB
  const empIdentifiers = [base.staff.hrmsEmployeeId, base.staff.code].filter(Boolean);
  const presentDatesSet = new Set<string>();
  if (hrmsDb && empIdentifiers.length > 0) {
    const hrmsDailies = await hrmsDb
      .collection("attendancedailies")
      .find({
        $or: [
          { employeeNumber: { $in: empIdentifiers } },
          { emp_no: { $in: empIdentifiers } },
        ],
      })
      .project({ date: 1, status: 1, shifts: 1 })
      .toArray()
      .catch(() => []);

    for (const d of hrmsDailies) {
      const dStr = typeof d.date === "string" ? d.date.split("T")[0] : (d.date instanceof Date ? formatISTDateLocal(d.date) : "");
      const st = String(d.status || "").toUpperCase();
      if (st === "PRESENT" || st === "P" || d.shifts?.[0]?.inTime) {
        if (dStr) presentDatesSet.add(dStr);
      }
    }
  }

  // Index faculty sessions by plan_id + subject_code
  const sessionsByCourse = new Map<string, any[]>();
  for (const s of (facultySessionRows || [])) {
    const key = `${s.plan_id}_${s.subject_code}`;
    if (!sessionsByCourse.has(key)) sessionsByCourse.set(key, []);
    sessionsByCourse.get(key)!.push(s);
  }

  // Index day-of-week schedule by plan_id + subject_code
  const DAY_ORDER = ["MON", "TUE", "WED", "THUR", "FRI", "SAT", "SUN"] as const;
  const DAY_LABELS: Record<string, string> = {
    MON: "Monday",
    TUE: "Tuesday",
    WED: "Wednesday",
    THUR: "Thursday",
    THU: "Thursday",
    FRI: "Friday",
    SAT: "Saturday",
    SUN: "Sunday",
  };
  const JS_DAY_TO_CODE: Record<number, string> = {
    0: "SUN",
    1: "MON",
    2: "TUE",
    3: "WED",
    4: "THUR",
    5: "FRI",
    6: "SAT",
  };

  const dayScheduleByCourse = new Map<string, Map<string, number>>();
  for (const row of semesterDayScheduleRows || []) {
    const key = `${row.plan_id}_${row.subject_code}`;
    if (!dayScheduleByCourse.has(key)) dayScheduleByCourse.set(key, new Map());
    const normalizedDay = String(row.day_of_week || "").toUpperCase() === "THU"
      ? "THUR"
      : String(row.day_of_week || "").toUpperCase();
    const dayMap = dayScheduleByCourse.get(key)!;
    dayMap.set(normalizedDay, (dayMap.get(normalizedDay) ?? 0) + Number(row.periods_on_day || 0));
  }

  // Format semester academic history with accurate semester duration target, day breakdown, faculty presence & differences
  const semesterAcademicHistory = semesterHistoryRows.map((r) => {
    const key = `${r.plan_id}_${r.subject_code}`;
    const courseSessions = sessionsByCourse.get(key) || [];
    const scheduled = courseSessions.length;
    const taken = courseSessions.filter((s) => s.post_id != null).length;
    const pending = courseSessions.filter((s) => s.post_id == null).length;
    const present = courseSessions.filter((s) => presentDatesSet.has(String(s.session_date))).length;
    const substituted = courseSessions.filter((s) => s.sub_id != null || (s.posted_by_staff_link_id && s.posted_by_staff_link_id !== staffLinkId)).length;

    const start = r.sem_start_date ? new Date(r.sem_start_date) : null;
    const end = r.sem_end_date ? new Date(r.sem_end_date) : null;
    const semStartIso = start && !isNaN(start.getTime()) ? formatISTDateLocal(start) : null;
    const semEndIso = end && !isNaN(end.getTime()) ? formatISTDateLocal(end) : null;

    let weeks = 16;
    if (start && end && !isNaN(start.getTime()) && !isNaN(end.getTime())) {
      const diffDays = Math.max(1, Math.round((end.getTime() - start.getTime()) / (1000 * 3600 * 24)) + 1);
      weeks = Math.max(1, Math.round(diffDays / 7));
    }

    const periodsAllotted = Number(r.periods_allotted || 0);
    const dayMap = dayScheduleByCourse.get(key) || new Map<string, number>();

    const targetDayBreakdown: Array<{
      dayOfWeek: string;
      dayLabel: string;
      periodsPerWeek: number;
      calendarDaysCount: number;
      totalPeriods: number;
      dates: string[];
    }> = [];

    let totalSemesterSlots = 0;

    if (semStartIso && semEndIso && semStartIso <= semEndIso && dayMap.size > 0) {
      const datesByDay = new Map<string, string[]>();
      const cur = new Date(semStartIso + "T00:00:00Z");
      const endUtc = new Date(semEndIso + "T00:00:00Z");
      while (cur <= endUtc) {
        const code = JS_DAY_TO_CODE[cur.getUTCDay()];
        if (code && dayMap.has(code)) {
          if (!datesByDay.has(code)) datesByDay.set(code, []);
          datesByDay.get(code)!.push(cur.toISOString().slice(0, 10));
        }
        cur.setUTCDate(cur.getUTCDate() + 1);
      }

      for (const code of DAY_ORDER) {
        const periodsPerWeek = dayMap.get(code) ?? 0;
        if (periodsPerWeek <= 0) continue;
        const dates = datesByDay.get(code) ?? [];
        const calendarDaysCount = dates.length;
        const totalPeriods = calendarDaysCount * periodsPerWeek;
        totalSemesterSlots += totalPeriods;
        targetDayBreakdown.push({
          dayOfWeek: code,
          dayLabel: DAY_LABELS[code] || code,
          periodsPerWeek,
          calendarDaysCount,
          totalPeriods,
          dates,
        });
      }
    } else {
      totalSemesterSlots = periodsAllotted * weeks;
      for (const code of DAY_ORDER) {
        const periodsPerWeek = dayMap.get(code) ?? 0;
        if (periodsPerWeek <= 0) continue;
        targetDayBreakdown.push({
          dayOfWeek: code,
          dayLabel: DAY_LABELS[code] || code,
          periodsPerWeek,
          calendarDaysCount: weeks,
          totalPeriods: periodsPerWeek * weeks,
          dates: [],
        });
      }
    }

    const remainingSlots = Math.max(0, totalSemesterSlots - taken);
    const presenceVariance = Math.max(0, present - taken);

    // Build per-date status breakdown (posted, pending, absent, substituted, holiday)
    const dateStatuses: Record<
      string,
      {
        scheduled: number;
        posted: number;
        pending: number;
        substituted: number;
        holiday: number;
        facultyPresent: boolean;
      }
    > = {};
    for (const s of courseSessions) {
      const d = String(s.session_date || "").slice(0, 10);
      if (!d) continue;
      if (!dateStatuses[d]) {
        dateStatuses[d] = {
          scheduled: 0,
          posted: 0,
          pending: 0,
          substituted: 0,
          holiday: 0,
          facultyPresent: presentDatesSet.has(d),
        };
      }
      const entry = dateStatuses[d]!;
      const stLower = String(s.status || "").toLowerCase();
      if (stLower === "holiday") {
        entry.holiday += 1;
        continue;
      }
      entry.scheduled += 1;
      const isSub =
        s.sub_id != null ||
        (s.posted_by_staff_link_id != null && Number(s.posted_by_staff_link_id) !== Number(staffLinkId));
      if (isSub) {
        entry.substituted += 1;
      }
      if (s.post_id != null) {
        entry.posted += 1;
      } else {
        entry.pending += 1;
      }
    }
    const completionPercent = totalSemesterSlots > 0
      ? Math.min(100, Math.round((taken / totalSemesterSlots) * 100))
      : (scheduled > 0 ? Math.round((taken / scheduled) * 100) : 0);
    const compliancePercent = scheduled > 0
      ? Math.min(100, Math.round((taken / scheduled) * 100))
      : 100;

    const semDuration = semStartIso && semEndIso
      ? `${semStartIso} to ${semEndIso} (${weeks} wks)`
      : `${weeks} Wks Target`;

    return {
      academicYear: String(r.academic_year_label || "2026-2027"),
      semester: Number(r.semester_number || 1),
      batch: String(r.batch || "2026"),
      sectionName: String(r.section_name || "A"),
      subjectCode: String(r.subject_code || "—"),
      subjectName: String(r.subject_name || "Subject"),
      subjectType: String(r.subject_type || "theory"),
      periodsAllotted,
      totalSemesterSlots,
      semesterWeeks: weeks,
      semDuration,
      semStartDate: semStartIso,
      semEndDate: semEndIso,
      classesScheduled: scheduled,
      classesPresent: present,
      classesTaken: taken,
      classesPending: pending,
      classesSubstituted: substituted,
      remainingSlots,
      presenceVariance,
      completionPercent,
      compliancePercent,
      targetDayBreakdown,
      dateStatuses,
    };
  });

  // Format feedback data
  const studentFeedbackHistory = feedbackRows.map((fb) => ({
    academicYear: String(fb.academic_year || ""),
    semester: Number(fb.semester || 1),
    branchName: String(fb.branch_name || ""),
    sectionName: String(fb.section_name || ""),
    subjectName: String(fb.subject_name || ""),
    facultyName: String(fb.faculty_name || ""),
    feedbackCount: Number(fb.total_feedback_count || 0),
    avgRating: Number(fb.avg_rating || 0),
    feedbackSummary: Number(fb.avg_rating || 0) >= 4.5 ? "Outstanding" : Number(fb.avg_rating || 0) >= 4.0 ? "Very Good" : Number(fb.avg_rating || 0) >= 3.0 ? "Good" : "Needs Improvement",
  }));

  // ─── Format Comprehensive Semester & Institutional Roles ───────────────────────
  const [collegesList, branchesList] = await Promise.all([
    queryStudent<(RowDataPacket & { id: number; name: string })[]>(
      `SELECT id, name FROM colleges`,
    ).catch(() => []),
    queryStudent<(RowDataPacket & { id: number; name: string })[]>(
      `SELECT id, name FROM course_branches`,
    ).catch(() => []),
  ]);
  const collegeById = new Map(collegesList.map((c) => [Number(c.id), String(c.name)]));
  const branchById = new Map(branchesList.map((b) => [Number(b.id), String(b.name)]));

  // 1. Institutional RBAC Roles (HOD, Principal, Vice Principal, etc.)
  const rbacRoles = await queryAcademic<
    (RowDataPacket & {
      id: number;
      user_id: number;
      role_id: number;
      college_id: number | null;
      branch_id: number | null;
      created_at: string;
      role_key: string;
    })[]
  >(
    `SELECT ur.id, ur.user_id, ur.role_id, ur.college_id, ur.branch_id, ur.created_at,
            r.role_key
     FROM ap_users u
     JOIN ap_user_roles ur ON ur.user_id = u.id
     JOIN ap_roles r ON r.id = ur.role_id
     WHERE u.hrms_employee_id = ? OR u.username = ? OR u.email = ?`,
    [hrmsId, base.staff.code || hrmsId, base.staff.email || ""],
  ).catch(() => []);

  // 2. Active Class Teacher & Mentor assignments
  const mentorAssignments = staffLinkId
    ? await queryAcademic<
        (RowDataPacket & {
          id: number;
          student_db_id: number;
          academic_year_label: string | null;
          notes: string | null;
          created_at: string;
        })[]
      >(
        `SELECT id, student_db_id, academic_year_label, notes, created_at
         FROM ap_mentor_assignments
         WHERE faculty_staff_link_id = ? AND is_active = 1`,
        [staffLinkId],
      ).catch(() => [])
    : [];

  const unifiedRoles: any[] = [];
  const currentAy = getCurrentAcademicYearLabel();

  // Process RBAC Leadership roles
  const leadershipRoles = rbacRoles.filter((r) =>
    ["principal", "vice_principal", "hod"].includes(r.role_key),
  );
  for (const ur of leadershipRoles) {
    if (ur.role_key === "principal" || ur.role_key === "vice_principal") {
      const collegeName =
        (ur.college_id ? collegeById.get(Number(ur.college_id)) : null) ||
        base.staff.college ||
        "College";
      let totalStudents = 0;
      if (ur.college_id) {
        const countRes = await queryStudent<(RowDataPacket & { cnt: number })[]>(
          `SELECT COUNT(*) as cnt FROM students WHERE college_id = ? AND (student_status = 'Active' OR student_status = 'Regular' OR student_status IS NULL)`,
          [ur.college_id],
        ).catch(() => []);
        totalStudents = Number(countRes[0]?.cnt || 0);
      }
      unifiedRoles.push({
        id: `rbac_${ur.role_key}_${ur.id}`,
        roleType: ur.role_key,
        roleName: ur.role_key === "principal" ? "Principal / Head of Institution" : "Vice Principal",
        category: "Institutional Leadership",
        academicYear: currentAy,
        semester: "All Semesters",
        department: "All Academic Departments",
        college: collegeName,
        section: null,
        batch: null,
        studentScope: `All College Programs & Branches (${totalStudents > 0 ? `${totalStudents.toLocaleString()} Total Students` : "Institution-wide Oversight"})`,
        studentCount: totalStudents,
        students: [],
        assignedBy: "Governing Body / Management",
        startDate: ur.created_at ? String(ur.created_at).split("T")[0] : null,
        endDate: null,
        responsibilities: `Institutional academic leadership overseeing college governance, accreditation standards, faculty administration, examinations, and student success across all departments.`,
        status: "active",
        source: "Institutional RBAC",
        canDelete: false,
      });
    } else if (ur.role_key === "hod") {
      const collegeName =
        (ur.college_id ? collegeById.get(Number(ur.college_id)) : null) ||
        base.staff.college ||
        "College";
      const branchName =
        (ur.branch_id ? branchById.get(Number(ur.branch_id)) : null) ||
        base.staff.department ||
        "Department";
      let totalStudents = 0;
      if (ur.branch_id) {
        const countRes = await queryStudent<(RowDataPacket & { cnt: number })[]>(
          `SELECT COUNT(*) as cnt FROM students WHERE branch_id = ? AND (student_status = 'Active' OR student_status = 'Regular' OR student_status IS NULL)`,
          [ur.branch_id],
        ).catch(() => []);
        totalStudents = Number(countRes[0]?.cnt || 0);
      }
      unifiedRoles.push({
        id: `rbac_hod_${ur.id}`,
        roleType: "hod",
        roleName: "Head of Department (HOD)",
        category: "Department Leadership",
        academicYear: currentAy,
        semester: "All Semesters",
        department: branchName,
        college: collegeName,
        section: null,
        batch: null,
        studentScope: `All Students in ${branchName} (${totalStudents > 0 ? `${totalStudents.toLocaleString()} Students across all years` : "Department-wide Oversight"})`,
        studentCount: totalStudents,
        students: [],
        assignedBy: "Governing Body / Principal",
        startDate: ur.created_at ? String(ur.created_at).split("T")[0] : null,
        endDate: null,
        responsibilities: `Department head responsible for academic delivery, departmental faculty workload, syllabus completion, student performance oversight, timetable management, and laboratories for ${branchName}.`,
        status: "active",
        source: "Institutional RBAC",
        canDelete: false,
      });
    }
  }

  // Process Class Teacher assignments
  const ctRows = mentorAssignments.filter((m) => m.notes && m.notes.includes('"type":"class_teacher"'));
  if (ctRows.length > 0) {
    const sectionGroups = new Map<string, typeof ctRows>();
    for (const r of ctRows) {
      let key = "default";
      try {
        const parsed = JSON.parse(r.notes || "{}");
        key = `${parsed.collegeId || 0}_${parsed.branchId || 0}_${parsed.batch || ""}_${parsed.year || ""}_${parsed.semester || ""}_${parsed.section || "A"}`;
      } catch {
        key = `notes_${r.notes}`;
      }
      const list = sectionGroups.get(key) || [];
      list.push(r);
      sectionGroups.set(key, list);
    }

    for (const [key, rows] of sectionGroups) {
      let meta: any = {};
      try {
        meta = JSON.parse(rows[0].notes || "{}");
      } catch {
        meta = {};
      }
      const collegeName = (meta.collegeId ? collegeById.get(Number(meta.collegeId)) : null) || base.staff.college || "College";
      const branchName = (meta.branchId ? branchById.get(Number(meta.branchId)) : null) || base.staff.department || "Department";
      const secName = meta.section || "A";
      const batch = meta.batch || "";
      const yr = meta.year ? `Year ${meta.year}` : "";
      const sem = meta.semester ? `Semester ${meta.semester}` : "";
      const sids = rows.map((r) => Number(r.student_db_id)).filter((id) => id > 0);

      let studentsRoster: any[] = [];
      if (sids.length > 0) {
        studentsRoster = await queryStudent<(RowDataPacket & {
          id: number;
          pin_no: string | null;
          student_name: string | null;
          admission_number: string | null;
          section: string | null;
          current_year: number | null;
          current_semester: number | null;
          branch: string | null;
        })[]>(
          `SELECT id, pin_no, student_name, admission_number, section, current_year, current_semester, branch
           FROM students
           WHERE id IN (${sids.map(() => "?").join(",")})
           ORDER BY pin_no ASC, admission_number ASC
           LIMIT 150`,
          sids,
        ).then((res) =>
          res.map((s) => ({
            id: Number(s.id),
            pinNo: s.pin_no ? String(s.pin_no) : null,
            studentName: s.student_name ? String(s.student_name) : null,
            admissionNumber: s.admission_number ? String(s.admission_number) : null,
            section: s.section ? String(s.section) : secName,
            currentYear: s.current_year ? Number(s.current_year) : meta.year || null,
            currentSemester: s.current_semester ? Number(s.current_semester) : meta.semester || null,
            branch: s.branch ? String(s.branch) : branchName,
          })),
        ).catch(() => []);
      }

      const count = sids.length || studentsRoster.length;
      if (count === 0 && sids.length === 0) continue; // Skip empty placeholder records if no actual students are linked
      unifiedRoles.push({
        id: `ct_${key}`,
        roleType: "class_teacher",
        roleName: "Class Teacher & Section In-Charge",
        category: "Academic Section In-Charge",
        academicYear: rows[0].academic_year_label || currentAy,
        semester: [yr, sem].filter(Boolean).join(" • ") || "Current Semester",
        department: branchName,
        college: collegeName,
        section: secName,
        batch: batch,
        studentScope: `${count} Students in ${branchName} Sec ${secName}${batch ? ` (${batch} Batch)` : ""}`,
        studentCount: count,
        students: studentsRoster,
        assignedBy: "Academic Dean / Section Assignment",
        startDate: rows[0].created_at ? String(rows[0].created_at).split("T")[0] : null,
        endDate: null,
        responsibilities: `Designated Class Teacher & Section In-Charge for ${branchName} Section ${secName}. Responsible for student roll call, daily attendance monitoring, subject timetable adherence, parent communication, and student academic progress.`,
        status: "active",
        source: "Section Assignment",
        canDelete: false,
      });
    }
  }

  // Process Mentoring assignments
  const mentorRows = mentorAssignments.filter((m) => !m.notes || !m.notes.includes('"type":"class_teacher"'));
  const menteeSids = mentorRows.map((r) => Number(r.student_db_id)).filter((id) => id > 0);
  if (menteeSids.length > 0) {
    const menteeRoster = await queryStudent<(RowDataPacket & {
      id: number;
      pin_no: string | null;
      student_name: string | null;
      admission_number: string | null;
      section: string | null;
      current_year: number | null;
      current_semester: number | null;
      branch: string | null;
    })[]>(
      `SELECT id, pin_no, student_name, admission_number, section, current_year, current_semester, branch
       FROM students
       WHERE id IN (${menteeSids.map(() => "?").join(",")})
       ORDER BY pin_no ASC, admission_number ASC
       LIMIT 150`,
      menteeSids,
    ).then((res) =>
      res.map((s) => ({
        id: Number(s.id),
        pinNo: s.pin_no ? String(s.pin_no) : null,
        studentName: s.student_name ? String(s.student_name) : null,
        admissionNumber: s.admission_number ? String(s.admission_number) : null,
        section: s.section ? String(s.section) : null,
        currentYear: s.current_year ? Number(s.current_year) : null,
        currentSemester: s.current_semester ? Number(s.current_semester) : null,
        branch: s.branch ? String(s.branch) : null,
      })),
    ).catch(() => []);

    unifiedRoles.push({
      id: `mentor_${staffLinkId}`,
      roleType: "mentor",
      roleName: "Faculty Mentor / Counselor",
      category: "Student Mentorship",
      academicYear: mentorRows[0]?.academic_year_label || currentAy,
      semester: "Academic Mentorship",
      department: base.staff.department || "Faculty Department",
      college: base.staff.college || "College",
      section: null,
      batch: null,
      studentScope: `${menteeSids.length} Mentees / Students assigned across department`,
      studentCount: menteeSids.length,
      students: menteeRoster,
      assignedBy: "HOD / Principal",
      startDate: mentorRows[0].created_at ? String(mentorRows[0].created_at).split("T")[0] : null,
      endDate: null,
      responsibilities: `Designated faculty mentor for ${menteeSids.length} students. Providing continuous academic guidance, monitoring attendance warnings, counseling at-risk students, and coordinating with parents.`,
      status: "active",
      source: "Mentoring System",
      canDelete: false,
    });
  }

  // Process Direct/Manual semester roles from ap_staff_semester_roles
  for (const r of roleRows) {
    unifiedRoles.push({
      id: Number(r.id),
      roleType: "institutional",
      roleName: String(r.role_name || "Institutional Role"),
      category: "Department Responsibility",
      academicYear: String(r.academic_year || ""),
      semester: String(r.semester || ""),
      department: String(r.department || base.staff.department),
      college: String(r.college || base.staff.college),
      section: r.section ? String(r.section) : null,
      studentScope: r.student_scope
        ? String(r.student_scope)
        : r.responsibilities
          ? "Assigned responsibilities & student cohort"
          : "Institutional Scope",
      studentCount: Number(r.student_count || 0),
      students: [],
      assignedBy: r.assigned_by ? String(r.assigned_by) : "Principal",
      startDate: r.start_date ? String(r.start_date).split("T")[0] : null,
      endDate: r.end_date ? String(r.end_date).split("T")[0] : null,
      responsibilities: r.responsibilities ? String(r.responsibilities) : null,
      status: String(r.status || "active"),
      supportingDocUrl: r.supporting_doc_url ? String(r.supporting_doc_url) : null,
      source: "Direct Assignment",
      canDelete: true,
    });
  }

  const semesterRoles = unifiedRoles;

  // Format career history
  const careerHistory = careerRows.map((r) => ({
    id: Number(r.id),
    eventType: String(r.event_type || "joining"),
    eventDate: String(r.event_date || "").split("T")[0],
    designation: String(r.designation || ""),
    department: String(r.department || ""),
    college: String(r.college || ""),
    remarks: r.remarks ? String(r.remarks) : null,
    orderCopyUrl: r.order_copy_url ? String(r.order_copy_url) : null,
  }));

  // Format staff documents
  const documents = docRows.map((d) => ({
    id: Number(d.id),
    documentType: String(d.document_type || "other"),
    title: String(d.title || "Document"),
    fileUrl: String(d.file_url || ""),
    fileName: String(d.file_name || ""),
    fileSize: Number(d.file_size || 0),
    fileType: String(d.file_type || "application/pdf"),
    isVerified: Boolean(d.is_verified),
    verifiedBy: d.verified_by ? String(d.verified_by) : null,
    verifiedAt: d.verified_at ? String(d.verified_at) : null,
    createdAt: String(d.created_at || ""),
  }));

  // Fetch monthly calendar drilldown for the selected date's month
  const targetMonth = (options?.date || new Date().toISOString().split("T")[0]).slice(0, 7);
  const monthlyCalendar = await getStaffMonthlyCalendar(identifier, targetMonth, options?.collegeNames).catch(() => null);

  // Fetch full workload timetable matrix matching staff-workload UI
  const workloadTimetable = staffLinkId
    ? await getFacultyWorkloadDetail(String(staffLinkId)).then((w) => w?.timetable ?? null).catch(() => null)
    : null;

  // Build Subject Work Plans (Active & Old) combining published timetable assignments + lesson plans
  type StaffLessonPlanRow = RowDataPacket & {
    id: number;
    subject_id: number;
    subject_code: string | null;
    subject_name: string;
    branch_id: number;
    year_of_study: number | null;
    semester_number: number | null;
    section_name: string | null;
    batch: string | null;
    academic_year: string;
    plan_type: "units" | "experiments";
    unit_count: number;
    status: "draft" | "pending_hod" | "approved" | "rejected";
    reviewed_by_name: string | null;
    review_remarks: string | null;
    total_topics: number;
    total_slots: number | string;
  };

  const staffLessonPlanRows = staffLinkId
    ? await queryAcademic<StaffLessonPlanRow[]>(
        `SELECT
           lp.id,
           lp.subject_id,
           lp.subject_code,
           lp.subject_name,
           lp.branch_id,
           lp.year_of_study,
           lp.semester_number,
           lp.section_name,
           lp.batch,
           lp.academic_year,
           lp.plan_type,
           lp.unit_count,
           lp.status,
           lp.reviewed_by_name,
           lp.review_remarks,
           COUNT(t.id) AS total_topics,
           COALESCE(SUM(t.slots_count), 0) AS total_slots
         FROM ap_lesson_plans lp
         LEFT JOIN ap_lesson_plan_topics t ON t.lesson_plan_id = lp.id
         WHERE lp.faculty_staff_link_id = ?
         GROUP BY lp.id
         ORDER BY lp.updated_at DESC, lp.id DESC`,
        [staffLinkId],
      ).catch(() => [] as StaffLessonPlanRow[])
    : [];

  const todayIsoLocal = formatISTDateLocal(new Date()) ?? new Date().toISOString().slice(0, 10);
  const matchedPlanIds = new Set<number>();

  const subjectWorkPlans = semesterHistoryRows.map((r, idx) => {
    const hist = semesterAcademicHistory[idx];
    const subjId = r.subject_id != null ? Number(r.subject_id) : null;
    const branchId = Number(r.branch_id || 0);
    const yr = r.year_of_study != null ? Number(r.year_of_study) : null;
    const sem = Number(r.semester_number || 1);
    const sec = String(r.section_name || "A");
    const ay = String(r.academic_year_label || "2026-2027");

    const matchedPlan =
      staffLessonPlanRows.find(
        (p) =>
          ((subjId != null && Number(p.subject_id) === subjId) ||
            (r.subject_code && p.subject_code && p.subject_code === r.subject_code)) &&
          (Number(p.branch_id) === branchId || Number(p.branch_id) === 0) &&
          (p.year_of_study == null || yr == null || Number(p.year_of_study) === yr) &&
          (p.semester_number == null || Number(p.semester_number) === sem) &&
          (p.section_name == null || p.section_name === sec) &&
          (!p.academic_year || p.academic_year === ay),
      ) ?? null;

    if (matchedPlan) matchedPlanIds.add(Number(matchedPlan.id));

    const semStart = hist?.semStartDate ?? null;
    const semEnd = hist?.semEndDate ?? null;
    const isActiveSubject =
      semStart && semEnd
        ? todayIsoLocal >= semStart && todayIsoLocal <= semEnd
        : Boolean(Number(r.is_active_ay) === 1);

    const timetablePlannedSlots = hist?.totalSemesterSlots ?? 0;
    const facultyPlannedSlots = matchedPlan ? Number(matchedPlan.total_slots) || 0 : 0;
    const hasSlotConflict =
      matchedPlan != null && timetablePlannedSlots > 0 && facultyPlannedSlots < timetablePlannedSlots;
    const slotDifference = matchedPlan
      ? Math.round((facultyPlannedSlots - timetablePlannedSlots) * 10) / 10
      : 0;

    return {
      key: `${r.plan_id}-${subjId ?? r.subject_code ?? idx}-${String(r.subject_type || "theory")}-${sec}-${idx}`,
      subjectId: subjId,
      subjectCode: String(r.subject_code || "—"),
      subjectName: String(r.subject_name || "Subject"),
      subjectType: String(r.subject_type || "theory"),
      academicYear: ay,
      yearOfStudy: yr,
      semester: sem,
      batch: String(r.batch || "—"),
      sectionName: sec,
      isActiveSubject,
      semDuration: hist?.semDuration ?? "—",
      weeklyPeriods: Number(r.periods_allotted || 0),
      timetablePlannedSlots,
      lessonPlanId: matchedPlan ? Number(matchedPlan.id) : null,
      planStatus: matchedPlan ? matchedPlan.status : null,
      planType: matchedPlan ? matchedPlan.plan_type : null,
      unitCount: matchedPlan ? Number(matchedPlan.unit_count) : 0,
      totalTopics: matchedPlan ? Number(matchedPlan.total_topics) : 0,
      facultyPlannedSlots,
      hasSlotConflict,
      slotDifference,
      classesTaken: hist?.classesTaken ?? 0,
      completionPercent: hist?.completionPercent ?? 0,
      reviewedByName: matchedPlan?.reviewed_by_name ?? null,
      reviewRemarks: matchedPlan?.review_remarks ?? null,
    };
  });

  // Include any saved lesson plans not matched to a current timetable row (as old/archived)
  for (const p of staffLessonPlanRows) {
    if (matchedPlanIds.has(Number(p.id))) continue;
    subjectWorkPlans.push({
      key: `lp-${p.id}`,
      subjectId: Number(p.subject_id),
      subjectCode: p.subject_code || "—",
      subjectName: p.subject_name,
      subjectType: p.plan_type === "experiments" ? "lab" : "theory",
      academicYear: p.academic_year || "—",
      yearOfStudy: p.year_of_study != null ? Number(p.year_of_study) : null,
      semester: Number(p.semester_number || 1),
      batch: p.batch || "—",
      sectionName: p.section_name || "—",
      isActiveSubject: false,
      semDuration: "Unlinked / Previous",
      weeklyPeriods: 0,
      timetablePlannedSlots: 0,
      lessonPlanId: Number(p.id),
      planStatus: p.status,
      planType: p.plan_type,
      unitCount: Number(p.unit_count),
      totalTopics: Number(p.total_topics),
      facultyPlannedSlots: Number(p.total_slots) || 0,
      hasSlotConflict: false,
      slotDifference: 0,
      classesTaken: 0,
      completionPercent: 0,
      reviewedByName: p.reviewed_by_name,
      reviewRemarks: p.review_remarks,
    });
  }

  const [staffTags, availableStaffTags] = await Promise.all([
    getStaffTagsForEmployee(hrmsId).catch(() => []),
    listAllStaffTags().catch(() => []),
  ]);

  return {
    ...base,
    personalDetails,
    achievements,
    semesterAcademicHistory,
    subjectWorkPlans,
    staffTags,
    availableStaffTags,
    studentFeedbackHistory,
    semesterRoles,
    careerHistory,
    documents,
    approvalHistory,
    monthlyCalendar,
    workloadTimetable,
  };
}

// ─── Mutations ─────────────────────────────────────────────────────────────────

export async function updateStaffPersonalDetails(
  hrmsEmployeeId: string,
  input: StaffPersonalDetailsInput,
  actorUserId?: number,
) {
  const fields = [
    "dob",
    "gender",
    "blood_group",
    "marital_status",
    "nationality",
    "aadhaar_number",
    "pan_number",
    "uan_number",
    "pf_number",
    "personal_email",
    "official_email",
    "mobile_number",
    "emergency_contact_name",
    "emergency_contact_phone",
    "current_address",
    "permanent_address",
    "city",
    "district",
    "state",
    "pincode",
    "highest_qualification",
    "specialization",
    "total_experience_years",
    "employment_status",
    "date_of_joining",
    "probation_end_date",
    "confirmation_date",
    "date_of_relieving",
    "relieving_reason",
  ] as const;

  const sets: string[] = [];
  const vals: any[] = [];

  for (const f of fields) {
    if (f in input) {
      sets.push(`${f} = ?`);
      vals.push(input[f] ?? null);
    }
  }

  if (sets.length === 0) return;

  // Insert or update
  const insertCols = ["hrms_employee_id", ...fields.filter((f) => f in input)];
  const insertPlaceholders = insertCols.map(() => "?").join(", ");
  const insertVals = [hrmsEmployeeId, ...fields.filter((f) => f in input).map((f) => input[f] ?? null)];

  const sql = `
    INSERT INTO ap_staff_personal_details (${insertCols.join(", ")})
    VALUES (${insertPlaceholders})
    ON DUPLICATE KEY UPDATE ${sets.join(", ")}
  `;

  await executeAcademic(sql, [...insertVals, ...vals]);
}

type AchievementDocDto = {
  id: number;
  fileName: string;
  fileUrl: string;
  fileSize: number;
  fileType: string;
};

async function mapAchievementRowsWithDocuments(
  achievementRows: Array<RowDataPacket & Record<string, unknown>>,
) {
  const achievementIds = achievementRows
    .map((r) => Number(r.id))
    .filter((id) => Number.isFinite(id) && id > 0);

  const docsByAchId = new Map<number, AchievementDocDto[]>();
  if (achievementIds.length > 0) {
    const placeholders = achievementIds.map(() => "?").join(",");
    const docRows = await queryAcademic<
      (RowDataPacket & {
        id: number;
        achievement_id: number;
        file_name: string | null;
        file_url: string | null;
        file_size: number | null;
        file_type: string | null;
      })[]
    >(
      `SELECT id, achievement_id, file_name, file_url, file_size, file_type
       FROM ap_staff_achievement_documents
       WHERE achievement_id IN (${placeholders})
       ORDER BY id ASC`,
      achievementIds,
    ).catch(() => []);

    for (const d of docRows) {
      const achId = Number(d.achievement_id);
      if (!docsByAchId.has(achId)) docsByAchId.set(achId, []);
      docsByAchId.get(achId)!.push({
        id: Number(d.id),
        fileName: String(d.file_name || "document"),
        fileUrl: String(d.file_url || ""),
        fileSize: Number(d.file_size || 0),
        fileType: String(d.file_type || "application/pdf"),
      });
    }
  }

  return achievementRows.map((row) => {
    const id = Number(row.id);
    return {
      id,
      category: String(row.category || "Professional Certifications"),
      title: String(row.title || ""),
      description: row.description ? String(row.description) : null,
      publicationName: row.publication_name ? String(row.publication_name) : null,
      issuingOrganization: row.issuing_organization ? String(row.issuing_organization) : null,
      publicationDate: row.publication_date ? String(row.publication_date).split("T")[0] : null,
      certificateNumberOrDoi: row.certificate_number_or_doi ? String(row.certificate_number_or_doi) : null,
      academicYear: row.academic_year ? String(row.academic_year) : null,
      semester: row.semester ? String(row.semester) : null,
      achievementUrl: row.achievement_url ? String(row.achievement_url) : null,
      status: String(row.status || "draft"),
      hodRemarks: row.hod_remarks ? String(row.hod_remarks) : null,
      principalRemarks: row.principal_remarks ? String(row.principal_remarks) : null,
      rejectionRemarks: row.rejection_remarks ? String(row.rejection_remarks) : null,
      createdAt: String(row.created_at || ""),
      documents: docsByAchId.get(id) ?? [],
    };
  });
}

export async function getStaffAchievements(identifier: string) {
  let canonicalHrmsId = identifier.trim();
  const base = await getStaffMemberDetail({ identifier: canonicalHrmsId }).catch(() => null);
  if (base?.staff?.hrmsEmployeeId) {
    canonicalHrmsId = base.staff.hrmsEmployeeId;
  }

  const achievementRows = await queryAcademic<(RowDataPacket & Record<string, unknown>)[]>(
    `SELECT a.*
     FROM ap_staff_achievements a
     WHERE a.hrms_employee_id = ? AND a.deleted_at IS NULL
     ORDER BY a.publication_date DESC, a.created_at DESC`,
    [canonicalHrmsId],
  ).catch(() => []);

  const achievements = await mapAchievementRowsWithDocuments(achievementRows);

  const achievementIds = achievements.map((a) => a.id);
  let approvalHistory: any[] = [];
  if (achievementIds.length > 0) {
    const approvalRows = await queryAcademic<(RowDataPacket & Record<string, unknown>)[]>(
      `SELECT h.*, a.title as achievement_title, a.category as achievement_category
       FROM ap_staff_achievement_approvals h
       JOIN ap_staff_achievements a ON a.id = h.achievement_id
       WHERE h.achievement_id IN (${achievementIds.join(",")})
       ORDER BY h.created_at DESC`,
    ).catch(() => []);

    approvalHistory = approvalRows.map((r) => ({
      id: Number(r.id),
      achievementId: Number(r.achievement_id),
      achievementTitle: String(r.achievement_title || ""),
      achievementCategory: String(r.achievement_category || ""),
      actorName: String(r.actor_name || "System Admin"),
      actorRole: String(r.actor_role || "staff"),
      action: String(r.action || ""),
      remarks: r.remarks ? String(r.remarks) : null,
      createdAt: String(r.created_at || ""),
    }));
  }

  return {
    staff: base?.staff ?? {
      hrmsEmployeeId: canonicalHrmsId,
      staffLinkId: null,
      name: base?.staff?.name || "Staff Member",
      code: canonicalHrmsId,
      department: base?.staff?.department || "—",
      designation: base?.staff?.designation || "Faculty",
      college: base?.staff?.college || "—",
      profilePhoto: base?.staff?.profilePhoto ?? null,
    },
    achievements,
    approvalHistory,
  };
}

export async function createStaffAchievement(
  identifier: string,
  input: StaffAchievementInput,
  actorUserId?: number,
  actorName?: string,
) {
  let canonicalHrmsId = identifier.trim();
  const base = await getStaffMemberDetail({ identifier: canonicalHrmsId }).catch(() => null);
  if (base?.staff?.hrmsEmployeeId) {
    canonicalHrmsId = base.staff.hrmsEmployeeId;
  }

  const status = input.status || "submitted";
  const initialStatus = status === "draft" ? "draft" : "pending_hod_approval";

  const res = (await executeAcademic(
    `INSERT INTO ap_staff_achievements 
     (hrms_employee_id, category, title, description, publication_name, issuing_organization, publication_date, certificate_number_or_doi, academic_year, semester, achievement_url, status, created_by)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      canonicalHrmsId,
      input.category,
      input.title,
      input.description || null,
      input.publication_name || null,
      input.issuing_organization || null,
      input.publication_date || null,
      input.certificate_number_or_doi || null,
      input.academic_year || null,
      input.semester || null,
      input.achievement_url || null,
      initialStatus,
      actorUserId || null,
    ],
  )) as ResultSetHeader;

  const achievementId = Number(res.insertId);

  // Attach documents if provided
  if (input.documents && input.documents.length > 0) {
    for (const doc of input.documents) {
      await executeAcademic(
        `INSERT INTO ap_staff_achievement_documents 
         (achievement_id, file_name, file_url, file_size, file_type, uploaded_by)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [
          achievementId,
          doc.fileName,
          doc.fileUrl,
          doc.fileSize || 0,
          doc.fileType || "application/pdf",
          actorUserId || null,
        ],
      );
    }
  }

  // Record initial audit step
  await executeAcademic(
    `INSERT INTO ap_staff_achievement_approvals 
     (achievement_id, actor_user_id, actor_name, actor_role, action, remarks)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [
      achievementId,
      actorUserId || null,
      actorName || "Staff Member",
      "staff",
      initialStatus === "draft" ? "draft_saved" : "submitted",
      "Achievement submitted for HOD review",
    ],
  );

  return achievementId;
}

export async function updateStaffAchievement(
  achievementId: number,
  input: StaffAchievementUpdateInput,
  actorUserId?: number,
  actorName?: string,
  callerHrmsEmployeeId?: string | null,
) {
  if (!Number.isFinite(achievementId) || achievementId <= 0) {
    throw Object.assign(new Error("Invalid achievement ID"), { status: 400 });
  }
  if (!input.title || !String(input.title).trim()) {
    throw Object.assign(new Error("Achievement title is required"), { status: 400 });
  }

  const rows = await queryAcademic<
    (RowDataPacket & { id: number; hrms_employee_id: string | null; status: string | null })[]
  >(
    `SELECT id, hrms_employee_id, status
     FROM ap_staff_achievements
     WHERE id = ? AND deleted_at IS NULL
     LIMIT 1`,
    [achievementId],
  );
  const existing = rows[0];
  if (!existing) {
    throw Object.assign(new Error("Achievement record not found"), { status: 404 });
  }

  let callerHrmsId = callerHrmsEmployeeId?.trim() || null;
  if (!callerHrmsId && actorUserId) {
    const userRows = await queryAcademic<(RowDataPacket & { hrms_employee_id: string | null })[]>(
      `SELECT hrms_employee_id FROM ap_users WHERE id = ? LIMIT 1`,
      [actorUserId],
    ).catch(() => []);
    callerHrmsId = userRows[0]?.hrms_employee_id?.trim() || null;
  }
  if (
    callerHrmsId &&
    existing.hrms_employee_id &&
    callerHrmsId.toLowerCase() !== String(existing.hrms_employee_id).trim().toLowerCase()
  ) {
    throw Object.assign(new Error("You can only edit your own achievement submissions"), {
      status: 403,
    });
  }

  const currentStatus = String(existing.status || "").trim().toLowerCase();
  if (currentStatus === "approved") {
    throw Object.assign(new Error("Confirmed achievements cannot be edited"), { status: 400 });
  }

  const nextStatus =
    input.status === "draft" && currentStatus === "draft"
      ? "draft"
      : "pending_hod_approval";

  await executeAcademic(
    `UPDATE ap_staff_achievements
     SET category = ?,
         title = ?,
         description = ?,
         publication_name = ?,
         issuing_organization = ?,
         publication_date = ?,
         certificate_number_or_doi = ?,
         academic_year = ?,
         semester = ?,
         achievement_url = ?,
         status = ?,
         hod_reviewed_by = NULL,
         hod_reviewed_at = NULL,
         hod_remarks = NULL,
         principal_approved_by = NULL,
         principal_approved_at = NULL,
         principal_remarks = NULL,
         rejection_remarks = NULL,
         updated_by = ?
     WHERE id = ?`,
    [
      input.category,
      String(input.title).trim(),
      input.description || null,
      input.publication_name || null,
      input.issuing_organization || null,
      input.publication_date || null,
      input.certificate_number_or_doi || null,
      input.academic_year || null,
      input.semester || null,
      input.achievement_url || null,
      nextStatus,
      actorUserId || null,
      achievementId,
    ],
  );

  // Sync existing files: keep only requested IDs when provided
  if (Array.isArray(input.keepDocumentIds)) {
    const validKeepIds = input.keepDocumentIds
      .map((id) => Number(id))
      .filter((id) => Number.isFinite(id) && id > 0);
    if (validKeepIds.length > 0) {
      await executeAcademic(
        `DELETE FROM ap_staff_achievement_documents
         WHERE achievement_id = ? AND id NOT IN (${validKeepIds.map(() => "?").join(",")})`,
        [achievementId, ...validKeepIds],
      );
    } else {
      await executeAcademic(
        `DELETE FROM ap_staff_achievement_documents WHERE achievement_id = ?`,
        [achievementId],
      );
    }
  }

  // Insert newly uploaded files
  if (Array.isArray(input.documents) && input.documents.length > 0) {
    for (const doc of input.documents) {
      if (!doc?.fileUrl || !doc?.fileName) continue;
      await executeAcademic(
        `INSERT INTO ap_staff_achievement_documents
         (achievement_id, file_name, file_url, file_size, file_type, uploaded_by)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [
          achievementId,
          doc.fileName,
          doc.fileUrl,
          doc.fileSize || 0,
          doc.fileType || "application/pdf",
          actorUserId || null,
        ],
      );
    }
  }

  await executeAcademic(
    `INSERT INTO ap_staff_achievement_approvals
     (achievement_id, actor_user_id, actor_name, actor_role, action, remarks)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [
      achievementId,
      actorUserId || null,
      actorName || "Staff Member",
      "staff",
      nextStatus === "draft" ? "draft_saved" : "updated",
      "Achievement updated before confirmation",
    ],
  );

  return { achievementId, status: nextStatus };
}

function normalizeDeptToken(value: string | null | undefined): string {
  return String(value || "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function deptInitials(normalized: string): string {
  const stopWords = new Set(["and", "of", "the", "in", "for", "department", "dept"]);
  return normalized
    .split(" ")
    .filter((w) => w && !stopWords.has(w))
    .map((w) => w[0])
    .join("");
}

function departmentMatchesAllowed(
  staffDepartment: string,
  allowedBranches: Array<{ name: string; code: string | null }>,
  hodOwnDepartment?: string | null,
): boolean {
  const staffNorm = normalizeDeptToken(staffDepartment);
  if (!staffNorm) return false;

  if (hodOwnDepartment && hodOwnDepartment.trim() !== "—") {
    const hodNorm = normalizeDeptToken(hodOwnDepartment);
    if (hodNorm && hodNorm === staffNorm) return true;
  }

  const staffInitials = deptInitials(staffNorm);
  for (const branch of allowedBranches) {
    const candidates = [branch.name, branch.code]
      .map((v) => normalizeDeptToken(v))
      .filter(Boolean);
    for (const cand of candidates) {
      if (cand === staffNorm) return true;
      if (cand.length >= 2 && (staffNorm === cand || staffNorm.split(" ").includes(cand))) {
        return true;
      }
      if (staffNorm.length >= 2 && (cand === staffNorm || cand.split(" ").includes(staffNorm))) {
        return true;
      }
      if (staffInitials && staffInitials === cand.replace(/\s+/g, "")) return true;
      const candInitials = deptInitials(cand);
      if (candInitials && candInitials === staffNorm.replace(/\s+/g, "")) return true;
      if (cand.length >= 4 && staffNorm.startsWith(cand)) return true;
      if (staffNorm.length >= 4 && cand.startsWith(staffNorm)) return true;
    }
  }
  return false;
}

export async function reviewStaffAchievement(
  achievementId: number,
  input: { action: "hod_approve" | "hod_reject" | "principal_approve" | "principal_reject"; remarks?: string },
  actorUserId: number,
  actorName: string,
  actorRole: "hod" | "principal",
  options?: {
    authz?: AuthzContext;
    callerHrmsEmployeeId?: string | null;
    collegeNames?: string[];
  },
) {
  if (!Number.isFinite(achievementId) || achievementId <= 0) {
    throw Object.assign(new Error("Invalid achievement ID"), { status: 400 });
  }

  const rows = await queryAcademic<
    (RowDataPacket & { id: number; hrms_employee_id: string | null; status: string | null })[]
  >(
    `SELECT id, hrms_employee_id, status
     FROM ap_staff_achievements
     WHERE id = ? AND deleted_at IS NULL
     LIMIT 1`,
    [achievementId],
  );
  const achievement = rows[0];
  if (!achievement) {
    throw Object.assign(new Error("Achievement record not found"), { status: 404 });
  }

  // Prevent self-review
  let callerHrmsId = options?.callerHrmsEmployeeId?.trim() || null;
  if (!callerHrmsId && actorUserId) {
    const userRows = await queryAcademic<(RowDataPacket & { hrms_employee_id: string | null })[]>(
      `SELECT hrms_employee_id FROM ap_users WHERE id = ? LIMIT 1`,
      [actorUserId],
    ).catch(() => []);
    callerHrmsId = userRows[0]?.hrms_employee_id?.trim() || null;
  }
  if (
    callerHrmsId &&
    achievement.hrms_employee_id &&
    callerHrmsId.toLowerCase() === String(achievement.hrms_employee_id).trim().toLowerCase()
  ) {
    throw Object.assign(new Error("You cannot review your own achievement submission"), {
      status: 403,
    });
  }

  // Enforce role-specific action
  if (actorRole === "hod" && input.action !== "hod_approve" && input.action !== "hod_reject") {
    throw Object.assign(new Error("Only Principal can perform Principal approval actions"), {
      status: 403,
    });
  }
  if (
    actorRole === "principal" &&
    input.action !== "principal_approve" &&
    input.action !== "principal_reject"
  ) {
    throw Object.assign(new Error("Only HOD can perform HOD verification actions"), {
      status: 403,
    });
  }

  // Enforce sequential review stage
  const currentStatus = String(achievement.status || "").trim().toLowerCase();
  if (
    actorRole === "hod" &&
    !["pending_hod_approval", "pending_hod", "submitted"].includes(currentStatus)
  ) {
    throw Object.assign(new Error("This achievement is not awaiting HOD review"), { status: 400 });
  }
  if (
    actorRole === "principal" &&
    !["pending_principal_approval", "pending_principal"].includes(currentStatus)
  ) {
    throw Object.assign(
      new Error("This achievement must be verified by HOD before Principal approval"),
      { status: 400 },
    );
  }

  // Enforce college & department scope for the particular HOD or Principal
  const authz = options?.authz;
  if (authz && !authz.scope.isGlobal && achievement.hrms_employee_id) {
    const targetDetail = await getStaffMemberDetail({
      identifier: String(achievement.hrms_employee_id),
    }).catch(() => null);
    const targetStaff = targetDetail?.staff;

    const allowedColleges = options?.collegeNames ?? [];
    if (authz.scope.collegeIds && authz.scope.collegeIds.length > 0) {
      if (allowedColleges.length === 0) {
        throw Object.assign(new Error("No college scope assigned for review"), { status: 403 });
      }
      if (targetStaff?.college && targetStaff.college !== "—") {
        const targetCollegeLower = targetStaff.college.trim().toLowerCase();
        const collegeAllowed = allowedColleges.some(
          (c) => c.trim().toLowerCase() === targetCollegeLower,
        );
        if (!collegeAllowed) {
          throw Object.assign(
            new Error("You are not authorized to review achievements outside your college"),
            { status: 403 },
          );
        }
      }
    }

    if (actorRole === "hod" && authz.scope.branchIds && authz.scope.branchIds.length > 0) {
      const placeholders = authz.scope.branchIds.map(() => "?").join(",");
      const [branchRows, hodDetail] = await Promise.all([
        queryStudent<(RowDataPacket & { id: number; name: string; code: string | null })[]>(
          `SELECT id, name, code FROM course_branches WHERE id IN (${placeholders})`,
          authz.scope.branchIds,
        ).catch(() => []),
        callerHrmsId
          ? getStaffMemberDetail({ identifier: callerHrmsId }).catch(() => null)
          : Promise.resolve(null),
      ]);

      if (
        branchRows.length > 0 &&
        targetStaff?.department &&
        targetStaff.department !== "—" &&
        !departmentMatchesAllowed(
          targetStaff.department,
          branchRows.map((b) => ({ name: String(b.name || ""), code: b.code ? String(b.code) : null })),
          hodDetail?.staff?.department,
        )
      ) {
        throw Object.assign(
          new Error("Only the department HOD can review this staff member's achievement"),
          { status: 403 },
        );
      }
    }
  }

  let newStatus = "pending_hod_approval";
  let actionLog = "hod_approved";

  if (input.action === "hod_approve") {
    newStatus = "pending_principal_approval";
    actionLog = "hod_approved";
    await executeAcademic(
      `UPDATE ap_staff_achievements 
       SET status = ?, hod_reviewed_by = ?, hod_reviewed_at = NOW(), hod_remarks = ?
       WHERE id = ?`,
      [newStatus, actorUserId, input.remarks || "Recommended to Principal", achievementId],
    );
  } else if (input.action === "hod_reject") {
    newStatus = "rejected";
    actionLog = "hod_rejected";
    await executeAcademic(
      `UPDATE ap_staff_achievements 
       SET status = ?, hod_reviewed_by = ?, hod_reviewed_at = NOW(), rejection_remarks = ?
       WHERE id = ?`,
      [newStatus, actorUserId, input.remarks || "Rejected by HOD", achievementId],
    );
  } else if (input.action === "principal_approve") {
    newStatus = "approved";
    actionLog = "principal_approved";
    await executeAcademic(
      `UPDATE ap_staff_achievements 
       SET status = ?, principal_approved_by = ?, principal_approved_at = NOW(), principal_remarks = ?
       WHERE id = ?`,
      [newStatus, actorUserId, input.remarks || "Approved by Principal", achievementId],
    );
  } else if (input.action === "principal_reject") {
    newStatus = "rejected";
    actionLog = "principal_rejected";
    await executeAcademic(
      `UPDATE ap_staff_achievements 
       SET status = ?, principal_approved_by = ?, principal_approved_at = NOW(), rejection_remarks = ?
       WHERE id = ?`,
      [newStatus, actorUserId, input.remarks || "Rejected by Principal", achievementId],
    );
  }

  // Audit log
  await executeAcademic(
    `INSERT INTO ap_staff_achievement_approvals 
     (achievement_id, actor_user_id, actor_name, actor_role, action, remarks)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [
      achievementId,
      actorUserId,
      actorName,
      actorRole,
      actionLog,
      input.remarks || (newStatus === "approved" ? "Approved" : "Rejected"),
    ],
  );
}

export async function deleteStaffAchievement(achievementId: number, actorUserId?: number) {
  await executeAcademic(
    `UPDATE ap_staff_achievements SET deleted_at = NOW(), updated_by = ? WHERE id = ?`,
    [actorUserId || null, achievementId],
  );
}

export async function createStaffSemesterRole(
  hrmsEmployeeId: string,
  input: StaffSemesterRoleInput,
  actorUserId?: number,
) {
  const res = (await executeAcademic(
    `INSERT INTO ap_staff_semester_roles 
     (hrms_employee_id, academic_year, semester, role_name, department, section, student_count, student_scope, college, assigned_by, start_date, end_date, responsibilities, status, supporting_doc_url, created_by)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      hrmsEmployeeId,
      input.academic_year,
      input.semester,
      input.role_name,
      input.department || null,
      input.section || null,
      input.student_count || null,
      input.student_scope || null,
      input.college || null,
      input.assigned_by || "Principal",
      input.start_date || null,
      input.end_date || null,
      input.responsibilities || null,
      input.status || "active",
      input.supporting_doc_url || null,
      actorUserId || null,
    ],
  )) as ResultSetHeader;

  return Number(res.insertId);
}

export async function deleteStaffSemesterRole(roleId: number) {
  await executeAcademic(`DELETE FROM ap_staff_semester_roles WHERE id = ?`, [roleId]);
}

export async function uploadStaffDocument(
  hrmsEmployeeId: string,
  input: StaffDocumentInput,
  actorUserId?: number,
) {
  const res = (await executeAcademic(
    `INSERT INTO ap_staff_documents 
     (hrms_employee_id, document_type, title, file_url, file_name, file_size, file_type, uploaded_by)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      hrmsEmployeeId,
      input.document_type,
      input.title,
      input.file_url,
      input.file_name,
      input.file_size || 0,
      input.file_type || "application/pdf",
      actorUserId || null,
    ],
  )) as ResultSetHeader;

  return Number(res.insertId);
}

export async function verifyStaffDocument(
  docId: number,
  verifiedBy: string,
  actorUserId?: number,
) {
  await executeAcademic(
    `UPDATE ap_staff_documents 
     SET is_verified = TRUE, verified_by = ?, verified_at = NOW() 
     WHERE id = ?`,
    [verifiedBy, docId],
  );
}

export async function deleteStaffDocument(docId: number) {
  await executeAcademic(`DELETE FROM ap_staff_documents WHERE id = ?`, [docId]);
}

// ─── Staff Tags ────────────────────────────────────────────────────────────────

let staffTagsSchemaReady: Promise<void> | null = null;

async function ensureStaffTagsSchema(): Promise<void> {
  if (!staffTagsSchemaReady) {
    staffTagsSchemaReady = (async () => {
      await executeAcademic(`
        CREATE TABLE IF NOT EXISTS ap_staff_tags (
          id BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
          name VARCHAR(100) NOT NULL,
          color VARCHAR(32) NOT NULL DEFAULT 'indigo',
          created_by BIGINT UNSIGNED NULL,
          created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
          UNIQUE KEY uq_staff_tag_name (name)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
      `);
      await executeAcademic(`
        CREATE TABLE IF NOT EXISTS ap_staff_tag_assignments (
          id BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
          hrms_employee_id VARCHAR(64) NOT NULL,
          tag_id BIGINT UNSIGNED NOT NULL,
          assigned_by BIGINT UNSIGNED NULL,
          assigned_by_name VARCHAR(191) NULL,
          assigned_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
          UNIQUE KEY uq_staff_tag_emp (hrms_employee_id, tag_id),
          INDEX idx_sta_hrms (hrms_employee_id),
          INDEX idx_sta_tag (tag_id)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
      `);
    })().catch((err) => {
      staffTagsSchemaReady = null;
      throw err;
    });
  }
  return staffTagsSchemaReady;
}

export type StaffTagItem = {
  id: number;
  name: string;
  color: string;
};

export type StaffTagAssignmentItem = {
  assignmentId: number;
  tagId: number;
  name: string;
  color: string;
  assignedByName: string | null;
  assignedAt: string;
};

const ALLOWED_TAG_COLORS = new Set([
  "indigo",
  "emerald",
  "amber",
  "rose",
  "sky",
  "purple",
  "slate",
]);

function sanitizeTagColor(color: unknown): string {
  const c = String(color ?? "indigo").trim().toLowerCase();
  return ALLOWED_TAG_COLORS.has(c) ? c : "indigo";
}

export async function listAllStaffTags(): Promise<StaffTagItem[]> {
  await ensureStaffTagsSchema();
  const rows = await queryAcademic<
    (RowDataPacket & { id: number; name: string; color: string })[]
  >(`SELECT id, name, color FROM ap_staff_tags ORDER BY name ASC`);
  return rows.map((r) => ({
    id: Number(r.id),
    name: String(r.name),
    color: sanitizeTagColor(r.color),
  }));
}

export async function getStaffTagsForEmployee(
  hrmsEmployeeId: string,
): Promise<StaffTagAssignmentItem[]> {
  await ensureStaffTagsSchema();
  const rows = await queryAcademic<
    (RowDataPacket & {
      assignment_id: number;
      tag_id: number;
      name: string;
      color: string;
      assigned_by_name: string | null;
      assigned_at: string;
    })[]
  >(
    `SELECT
       a.id AS assignment_id,
       t.id AS tag_id,
       t.name,
       t.color,
       a.assigned_by_name,
       DATE_FORMAT(a.assigned_at, '%Y-%m-%d %H:%i') AS assigned_at
     FROM ap_staff_tag_assignments a
     INNER JOIN ap_staff_tags t ON t.id = a.tag_id
     WHERE a.hrms_employee_id = ?
     ORDER BY a.assigned_at DESC, t.name ASC`,
    [hrmsEmployeeId],
  );
  return rows.map((r) => ({
    assignmentId: Number(r.assignment_id),
    tagId: Number(r.tag_id),
    name: String(r.name),
    color: sanitizeTagColor(r.color),
    assignedByName: r.assigned_by_name ? String(r.assigned_by_name) : null,
    assignedAt: String(r.assigned_at || ""),
  }));
}

export async function assignStaffTag(
  identifier: string,
  input: { tagId?: number; tagName?: string; color?: string },
  actorUserId?: number,
  actorName?: string,
): Promise<{
  staffTags: StaffTagAssignmentItem[];
  availableStaffTags: StaffTagItem[];
}> {
  await ensureStaffTagsSchema();
  const base = await getStaffMemberDetail({ identifier }).catch(() => null);
  const hrmsId = base?.staff?.hrmsEmployeeId || identifier;

  let resolvedTagId = input.tagId && Number.isFinite(Number(input.tagId)) ? Number(input.tagId) : 0;

  if (!resolvedTagId) {
    const cleanName = String(input.tagName ?? "").trim();
    if (!cleanName) {
      throw new Error("Please select an existing tag or enter a new tag name.");
    }
    const existing = await queryAcademic<(RowDataPacket & { id: number })[]>(
      `SELECT id FROM ap_staff_tags WHERE LOWER(TRIM(name)) = LOWER(TRIM(?)) LIMIT 1`,
      [cleanName],
    );
    if (existing[0]) {
      resolvedTagId = Number(existing[0].id);
    } else {
      const color = sanitizeTagColor(input.color);
      await executeAcademic(
        `INSERT IGNORE INTO ap_staff_tags (name, color, created_by) VALUES (?, ?, ?)`,
        [cleanName, color, actorUserId ?? null],
      );
      const inserted = await queryAcademic<(RowDataPacket & { id: number })[]>(
        `SELECT id FROM ap_staff_tags WHERE LOWER(TRIM(name)) = LOWER(TRIM(?)) LIMIT 1`,
        [cleanName],
      );
      if (!inserted[0]) {
        throw new Error("Failed to create staff tag.");
      }
      resolvedTagId = Number(inserted[0].id);
    }
  }

  await executeAcademic(
    `INSERT IGNORE INTO ap_staff_tag_assignments (hrms_employee_id, tag_id, assigned_by, assigned_by_name)
     VALUES (?, ?, ?, ?)`,
    [hrmsId, resolvedTagId, actorUserId ?? null, actorName ?? null],
  );

  const [staffTags, availableStaffTags] = await Promise.all([
    getStaffTagsForEmployee(hrmsId),
    listAllStaffTags(),
  ]);
  return { staffTags, availableStaffTags };
}

export async function removeStaffTag(
  identifier: string,
  assignmentId: number,
): Promise<{
  staffTags: StaffTagAssignmentItem[];
  availableStaffTags: StaffTagItem[];
}> {
  await ensureStaffTagsSchema();
  const base = await getStaffMemberDetail({ identifier }).catch(() => null);
  const hrmsId = base?.staff?.hrmsEmployeeId || identifier;
  await executeAcademic(
    `DELETE FROM ap_staff_tag_assignments WHERE id = ? AND hrms_employee_id = ?`,
    [assignmentId, hrmsId],
  );
  const [staffTags, availableStaffTags] = await Promise.all([
    getStaffTagsForEmployee(hrmsId),
    listAllStaffTags(),
  ]);
  return { staffTags, availableStaffTags };
}

// ─── Monthly Attendance & Teaching Calendar Drilldown ────────────────────────

export type StaffCalendarDaySlot = {
  slotLabel: string;
  startTime: string | null;
  endTime: string | null;
  subjectName: string;
  subjectCode: string | null;
  sectionName: string | null;
  roomLabel?: string | null;
  entryType?: string;
  isPosted: boolean;
  status: string;
  postedAt?: string | null;
  isSubstituted?: boolean;
  substitutionType?: "self" | "taken_by_substitute" | "covered_as_substitute" | "assigned_substitute";
  postedByName?: string | null;
  postedByCode?: string | null;
  allottedFacultyName?: string | null;
  allottedFacultyCode?: string | null;
  substitutionRemark?: string | null;
};

export type StaffCalendarDay = {
  date: string;
  dayNumber: number;
  dayOfWeek: string;
  isWeekend: boolean;
  isFuture: boolean;
  attendance: {
    status: string;
    displayStatus: string;
    checkInTime: string | null;
    checkOutTime: string | null;
    punchCount: number;
    lateMinutes: number;
    leaveReason?: string | null;
    punches?: Array<{ time: string; device?: string | null }>;
    leaveDetails?: {
      leaveType?: string | null;
      purpose?: string | null;
      reason?: string | null;
      status?: string | null;
    } | null;
    odDetails?: {
      odType?: string | null;
      placeVisited?: string | null;
      purpose?: string | null;
      remarks?: string | null;
    } | null;
    permissionDetails?: {
      hours?: number | null;
      reason?: string | null;
    } | null;
  };
  teaching: {
    allocatedCount: number;
    postedCount: number;
    pendingCount: number;
    slots: StaffCalendarDaySlot[];
  };
};

export type StaffMonthlyCalendarResponse = {
  month: string;
  staff: {
    hrmsEmployeeId: string;
    name: string;
    code: string;
    department: string;
    designation: string;
    college: string;
  };
  summary: {
    totalDays: number;
    workingDays: number;
    presentDays: number;
    lateDays: number;
    absentDays: number;
    leaveDays: number;
    odDays: number;
    attendancePercent: number;
    totalSlotsAllocated: number;
    totalSlotsPosted: number;
    totalSlotsPending: number;
    postingComplianceRate: number;
  };
  days: StaffCalendarDay[];
  weeklyTimetable: Record<string, any[]>;
};

function formatISTDateLocal(d: Date | string | null | undefined): string | null {
  if (!d) return null;
  const dateObj = typeof d === "string" ? new Date(d) : d;
  if (isNaN(dateObj.getTime())) return null;
  const ist = new Date(dateObj.getTime() + 5.5 * 60 * 60 * 1000);
  return ist.toISOString().split("T")[0];
}

function formatISTTimeLocal(d: Date | string | null | undefined): string | null {
  if (!d) return null;
  const dateObj = typeof d === "string" ? new Date(d) : d;
  if (isNaN(dateObj.getTime())) return null;
  return dateObj.toLocaleTimeString("en-IN", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
    timeZone: "Asia/Kolkata",
  }).toLowerCase();
}

export async function getStaffMonthlyCalendar(
  identifier: string,
  monthStr?: string,
  collegeNames?: string[],
): Promise<StaffMonthlyCalendarResponse | null> {
  const base = await getStaffMemberDetail({
    identifier,
    collegeNames,
  });
  if (!base) return null;

  // Resolve target month (default to current IST month YYYY-MM)
  const now = new Date();
  const istNow = new Date(now.getTime() + 5.5 * 60 * 60 * 1000);
  const currentMonthStr = istNow.toISOString().slice(0, 7);
  const targetMonth = monthStr && /^\d{4}-\d{2}$/.test(monthStr) ? monthStr : currentMonthStr;

  const [yearStr, mStr] = targetMonth.split("-");
  const year = parseInt(yearStr, 10);
  const monthIndex = parseInt(mStr, 10) - 1;

  const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();
  const startDate = `${targetMonth}-01`;
  const endDate = `${targetMonth}-${String(daysInMonth).padStart(2, "0")}`;

  const staffLinkId = base.staff.staffLinkId;
  const hrmsId = base.staff.hrmsEmployeeId;
  const empIdentifiers = [hrmsId, base.staff.code].filter(Boolean);

  // 1. Fetch HRMS Mongo attendance documents for this entire month
  const hrmsDb = await getHrmsDb().catch(() => null);
  let dailyDocs: any[] = [];
  let punchDocs: any[] = [];
  let leaveDocs: any[] = [];
  let odDocs: any[] = [];
  let permDocs: any[] = [];

  const startIso = new Date(`${startDate}T00:00:00+05:30`);
  const endIso = new Date(`${endDate}T23:59:59.999+05:30`);
  const paddedStart = new Date(startIso.getTime() - 24 * 3600 * 1000);
  const paddedEnd = new Date(endIso.getTime() + 24 * 3600 * 1000);

  if (hrmsDb) {
    [dailyDocs, punchDocs, leaveDocs, odDocs, permDocs] = await Promise.all([
      hrmsDb
        .collection("attendancedailies")
        .find({
          $and: [
            {
              $or: [
                { emp_no: { $in: empIdentifiers } },
                { employeeNumber: { $in: empIdentifiers } },
              ],
            },
            {
              $or: [
                { date: { $gte: startDate, $lte: endDate } },
                { date: { $gte: paddedStart, $lte: paddedEnd } },
              ],
            },
          ],
        })
        .toArray()
        .catch(() => []),

      hrmsDb
        .collection("attendancerawlogs")
        .find({
          $and: [
            {
              $or: [
                { employeeNumber: { $in: empIdentifiers } },
                { emp_no: { $in: empIdentifiers } },
              ],
            },
            {
              $or: [
                { date: { $gte: startDate, $lte: endDate } },
                { timestamp: { $gte: paddedStart, $lte: paddedEnd } },
              ],
            },
          ],
        })
        .toArray()
        .catch(() => []),

      hrmsDb
        .collection("leaves")
        .find({
          $and: [
            {
              $or: [
                { emp_no: { $in: empIdentifiers } },
                { employeeNumber: { $in: empIdentifiers } },
              ],
            },
            {
              status: { $nin: ["rejected", "cancelled"] },
            },
            {
              $or: [
                { fromDate: { $lte: endDate }, toDate: { $gte: startDate } },
                { fromDate: { $lte: paddedEnd }, toDate: { $gte: paddedStart } },
              ],
            },
          ],
        })
        .toArray()
        .catch(() => []),

      hrmsDb
        .collection("ods")
        .find({
          $and: [
            {
              $or: [
                { emp_no: { $in: empIdentifiers } },
                { employeeNumber: { $in: empIdentifiers } },
              ],
            },
            {
              status: { $nin: ["rejected", "cancelled"] },
            },
            {
              $or: [
                { fromDate: { $lte: endDate }, toDate: { $gte: startDate } },
                { fromDate: { $lte: paddedEnd }, toDate: { $gte: paddedStart } },
              ],
            },
          ],
        })
        .toArray()
        .catch(() => []),

      hrmsDb
        .collection("permissions")
        .find({
          $and: [
            {
              $or: [
                { emp_no: { $in: empIdentifiers } },
                { employeeNumber: { $in: empIdentifiers } },
              ],
            },
            {
              status: { $nin: ["rejected", "cancelled"] },
            },
            {
              $or: [
                { date: { $gte: paddedStart, $lte: paddedEnd } },
                { date: { $gte: startDate, $lte: endDate } },
                { permissionDate: { $gte: paddedStart, $lte: paddedEnd } },
              ],
            },
          ],
        })
        .toArray()
        .catch(() => []),
    ]);
  }

  // 2. Fetch MySQL class sessions and published master timetable entries
  const [monthSessions, weeklyMasterEntries] = await Promise.all([
    staffLinkId
      ? queryAcademic<(RowDataPacket & Record<string, unknown>)[]>(
          `SELECT 
             cs.id,
             cs.plan_id,
             DATE_FORMAT(cs.session_date, '%Y-%m-%d') as session_date,
             cs.start_time,
             cs.end_time,
             cs.subject_name,
             cs.subject_code,
             cs.section_name,
             cs.status,
             cs.faculty_staff_link_id,
             sl_allotted.display_name as allotted_faculty_name,
             sl_allotted.employee_code as allotted_faculty_code,
             ts.label as slot_label,
             ts.slot_order,
             ap.id as post_id,
             ap.posted_at,
             ap.posted_by_staff_link_id,
             sl_posted.display_name as posted_by_name,
             sl_posted.employee_code as posted_by_code,
             sub.replacement_faculty_staff_link_id as sub_replacement_id,
             sl_sub_rep.display_name as sub_replacement_name,
             sub.original_faculty_staff_link_id as sub_original_id,
             sl_sub_orig.display_name as sub_original_name
           FROM ap_class_sessions cs
           LEFT JOIN ap_timing_template_slots ts ON ts.id = COALESCE(cs.timing_slot_id, cs.period_slot_id)
           LEFT JOIN ap_attendance_posts ap ON ap.class_session_id = cs.id
           LEFT JOIN ap_staff_link sl_allotted ON sl_allotted.id = cs.faculty_staff_link_id
           LEFT JOIN ap_staff_link sl_posted ON sl_posted.id = ap.posted_by_staff_link_id
           LEFT JOIN ap_class_session_substitutions sub ON sub.class_session_id = cs.id AND sub.status = 'active'
           LEFT JOIN ap_staff_link sl_sub_rep ON sl_sub_rep.id = sub.replacement_faculty_staff_link_id
           LEFT JOIN ap_staff_link sl_sub_orig ON sl_sub_orig.id = sub.original_faculty_staff_link_id
           WHERE (cs.faculty_staff_link_id = ? OR ap.posted_by_staff_link_id = ?) 
             AND cs.session_date BETWEEN ? AND ? 
             AND cs.status != 'cancelled'
           ORDER BY cs.session_date ASC, COALESCE(ts.slot_order, 99), cs.start_time ASC, (ap.id IS NOT NULL) DESC`,
          [staffLinkId, staffLinkId, startDate, endDate],
        ).catch(() => [])
      : Promise.resolve([]),

    staffLinkId
      ? queryAcademic<(RowDataPacket & Record<string, unknown>)[]>(
          `SELECT 
             te.id,
             te.day_of_week,
             te.subject_name,
             te.subject_code,
             COALESCE(te.entry_type, 'theory') as entry_type,
             te.room_label,
             p.section_name,
             ts.label as slot_label,
             ts.start_time,
             ts.end_time,
             ts.slot_order
           FROM ap_timetable_entries te
           JOIN ap_timetable_plans p ON p.id = te.plan_id AND p.status = 'published'
           LEFT JOIN ap_timing_template_slots ts ON ts.id = COALESCE(te.timing_slot_id, te.period_slot_id)
           WHERE te.faculty_staff_link_id = ?
           ORDER BY FIELD(te.day_of_week, 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'), COALESCE(ts.slot_order, 99), ts.start_time ASC`,
          [staffLinkId],
        ).catch(() => [])
      : Promise.resolve([]),
  ]);

  // Index sessions by YYYY-MM-DD
  const sessionsByDate = new Map<string, any[]>();
  for (const s of monthSessions) {
    const d = String(s.session_date);
    if (!sessionsByDate.has(d)) sessionsByDate.set(d, []);
    sessionsByDate.get(d)!.push(s);
  }

  // Index master timetable entries by day of week ("MON", "TUE", ...)
  const masterByDay = new Map<string, any[]>();
  for (const m of weeklyMasterEntries) {
    const dow = String(m.day_of_week).toUpperCase();
    if (!masterByDay.has(dow)) masterByDay.set(dow, []);
    masterByDay.get(dow)!.push(m);
  }

  // Index daily attendance docs by YYYY-MM-DD
  const dailyDocByDate = new Map<string, any>();
  for (const doc of dailyDocs) {
    let dStr = "";
    if (typeof doc.date === "string") {
      dStr = doc.date.split("T")[0];
    } else if (doc.date instanceof Date) {
      dStr = formatISTDateLocal(doc.date) || "";
    }
    if (dStr) dailyDocByDate.set(dStr, doc);
  }

  // Index punches by date
  const punchesByDate = new Map<string, any[]>();
  for (const p of punchDocs) {
    const ts = p.timestamp || p.time;
    let d = "";
    if (ts) {
      d = formatISTDateLocal(ts) || "";
    } else if (p.date && typeof p.date === "string") {
      d = p.date.split("T")[0];
    }
    if (d) {
      if (!punchesByDate.has(d)) punchesByDate.set(d, []);
      punchesByDate.get(d)!.push({
        time: formatISTTimeLocal(ts) || "—",
        device: p.deviceName || p.device || p.rawData?.deviceName || "Biometric ADMS",
      });
    }
  }

  const DAY_CODES = ["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"];
  const todayStr = istNow.toISOString().split("T")[0];

  const days: StaffCalendarDay[] = [];
  let presentDays = 0;
  let lateDays = 0;
  let absentDays = 0;
  let leaveDays = 0;
  let odDays = 0;
  let workingDays = 0;
  let totalSlotsAllocated = 0;
  let totalSlotsPosted = 0;
  let totalSlotsPending = 0;

  for (let d = 1; d <= daysInMonth; d++) {
    const dayDate = new Date(year, monthIndex, d);
    const dayStr = `${targetMonth}-${String(d).padStart(2, "0")}`;
    const dayCode = DAY_CODES[dayDate.getDay()];
    const isWeekend = dayCode === "SUN";
    const isFuture = dayStr > todayStr;

    // 1. Resolve attendance status
    const dailyDoc = dailyDocByDate.get(dayStr);
    const punches = punchesByDate.get(dayStr) || [];

    // Find matching leave for this day (converted cleanly to IST date)
    const matchingLeave = leaveDocs.find((l: any) => {
      const f = formatISTDateLocal(l.fromDate);
      const t = formatISTDateLocal(l.toDate);
      return f && t && dayStr >= f && dayStr <= t;
    });

    // Find matching OD for this day (converted cleanly to IST date)
    const matchingOd = odDocs.find((o: any) => {
      const f = formatISTDateLocal(o.fromDate);
      const t = formatISTDateLocal(o.toDate);
      return f && t && dayStr >= f && dayStr <= t;
    });

    // Find matching permission (converted cleanly to IST date)
    const matchingPerm = permDocs.find((p: any) => {
      const d = formatISTDateLocal(p.date || p.permissionDate || p.createdAt);
      return d && d === dayStr;
    });

    let status = isWeekend ? "weekend" : "absent";
    let displayStatus = isWeekend ? "Sunday" : "Absent";
    let checkInTime: string | null = null;
    let checkOutTime: string | null = null;
    let lateMinutes = 0;
    let leaveReason: string | null = null;
    let leaveDetails: any = null;
    let odDetails: any = null;
    let permissionDetails: any = null;

    if (dailyDoc?.shifts?.[0]?.inTime) checkInTime = formatISTTimeLocal(dailyDoc.shifts[0].inTime);
    if (dailyDoc?.shifts?.[0]?.outTime) checkOutTime = formatISTTimeLocal(dailyDoc.shifts[0].outTime);
    if (!checkInTime && punches.length > 0) checkInTime = punches[0].time;
    if (!checkOutTime && punches.length > 1) checkOutTime = punches[punches.length - 1].time;
    lateMinutes = Number(dailyDoc?.shifts?.[0]?.lateInMinutes || dailyDoc?.totalLateInMinutes || 0);

    const rawDailyStatus = String(dailyDoc?.status || "").toUpperCase();
    const isPhysicallyPresent = (
      rawDailyStatus === "PRESENT" ||
      rawDailyStatus === "P" ||
      Boolean(checkInTime) ||
      punches.length > 0
    );

    if (isPhysicallyPresent) {
      if (lateMinutes > 0) {
        status = "late";
        displayStatus = `Late (${lateMinutes}m)`;
        lateDays++;
      } else {
        status = "present";
        displayStatus = "Present";
        presentDays++;
      }
    } else if (matchingLeave || rawDailyStatus === "LEAVE" || rawDailyStatus.includes("LEAVE") || dailyDoc?.leaveType) {
      status = "leave";
      const lType = String(matchingLeave?.leaveType || dailyDoc?.leaveType || "CL").toUpperCase();
      displayStatus = `Leave (${lType})`;
      leaveReason = matchingLeave?.purpose || matchingLeave?.reason || matchingLeave?.remarks || dailyDoc?.leaveReason || "Approved leave";
      leaveDetails = {
        leaveType: lType,
        purpose: matchingLeave?.purpose || null,
        reason: matchingLeave?.reason || matchingLeave?.remarks || dailyDoc?.leaveReason || null,
        status: matchingLeave?.status || "approved",
      };
      leaveDays++;
    } else if (matchingOd || rawDailyStatus === "OD" || Number(dailyDoc?.odHours || 0) > 0) {
      status = "od";
      const odType = matchingOd?.odType || "On Duty";
      displayStatus = `OD (${odType})`;
      leaveReason = matchingOd?.placeVisited ? `OD: ${matchingOd.placeVisited}` : (matchingOd?.purpose || "Official Duty");
      odDetails = {
        odType,
        placeVisited: matchingOd?.placeVisited || null,
        purpose: matchingOd?.purpose || null,
        remarks: matchingOd?.remarks || null,
      };
      odDays++;
    } else if (matchingPerm || rawDailyStatus === "PERMISSION" || Number(dailyDoc?.permissionHours || 0) > 0) {
      status = "permission";
      displayStatus = "Permission";
      leaveReason = `${matchingPerm?.hours || dailyDoc?.permissionHours || 1} hr permission: ${matchingPerm?.reason || "Approved"}`;
      permissionDetails = {
        hours: matchingPerm?.hours || dailyDoc?.permissionHours || 1,
        reason: matchingPerm?.reason || null,
      };
    } else if (rawDailyStatus === "WEEK_OFF" || rawDailyStatus === "WO" || isWeekend) {
      status = "weekend";
      displayStatus = isWeekend ? "Sunday" : "Week Off";
    } else if (rawDailyStatus === "HOLIDAY" || rawDailyStatus === "HDL") {
      status = "weekend";
      displayStatus = "Holiday";
    } else if (rawDailyStatus === "PARTIAL") {
      status = "late";
      displayStatus = "Partial";
      lateDays++;
    } else if (!isWeekend && !isFuture) {
      status = "absent";
      displayStatus = "Absent";
      absentDays++;
    } else if (isFuture && !isWeekend) {
      status = "scheduled";
      displayStatus = "Scheduled";
    }

    if (!isWeekend) workingDays++;

    // 2. Resolve teaching slots allocated & posted with deduplication
    const rawSessions = sessionsByDate.get(dayStr) || [];
    const dedupMap = new Map<string, any>();
    for (const s of rawSessions) {
      const key = `${s.slot_label || s.start_time}_${s.subject_code || ""}_${s.section_name || ""}`;
      if (!dedupMap.has(key)) {
        dedupMap.set(key, s);
      } else {
        const existing = dedupMap.get(key);
        // Prioritize posted session over pending/scheduled ghost session
        if (s.post_id && !existing.post_id) {
          dedupMap.set(key, s);
        }
      }
    }
    const dateSessions = Array.from(dedupMap.values());
    const masterSlots = masterByDay.get(dayCode) || [];

    let daySlots: StaffCalendarDaySlot[] = [];

    if (dateSessions.length > 0) {
      daySlots = dateSessions.map((s, idx) => {
        const isPosted = Boolean(s.post_id);
        let isSubstituted = false;
        let substitutionType: "self" | "taken_by_substitute" | "covered_as_substitute" | "assigned_substitute" = "self";
        let substitutionRemark: string | null = null;

        const isAllottedToThisFaculty = s.faculty_staff_link_id === staffLinkId;
        const isPostedByThisFaculty = s.posted_by_staff_link_id === staffLinkId;

        if (isAllottedToThisFaculty) {
          if (s.posted_by_staff_link_id && s.posted_by_staff_link_id !== staffLinkId) {
            isSubstituted = true;
            substitutionType = "taken_by_substitute";
            substitutionRemark = `Taken by substitute: ${s.posted_by_name || "Substitute Faculty"}`;
          } else if (!isPosted && s.sub_replacement_id && s.sub_replacement_id !== staffLinkId) {
            isSubstituted = true;
            substitutionType = "assigned_substitute";
            substitutionRemark = `Substitute assigned: ${s.sub_replacement_name || "Substitute Faculty"}`;
          } else if (isPosted) {
            substitutionType = "self";
            substitutionRemark = "Posted by Self";
          }
        } else if (isPostedByThisFaculty) {
          isSubstituted = true;
          substitutionType = "covered_as_substitute";
          substitutionRemark = `Covered as substitute for ${s.allotted_faculty_name || "Faculty"}`;
        }

        return {
          slotLabel: s.slot_label || `P${idx + 1}`,
          startTime: s.start_time,
          endTime: s.end_time,
          subjectName: s.subject_name || "Unassigned",
          subjectCode: s.subject_code,
          sectionName: s.section_name,
          isPosted,
          status: s.status || (isPosted ? "posted" : "pending"),
          postedAt: s.posted_at ? String(s.posted_at) : null,
          isSubstituted,
          substitutionType,
          postedByName: s.posted_by_name || s.sub_replacement_name || null,
          postedByCode: s.posted_by_code || null,
          allottedFacultyName: s.allotted_faculty_name || s.sub_original_name || null,
          allottedFacultyCode: s.allotted_faculty_code || null,
          substitutionRemark,
        };
      });
    } else if (!isWeekend && masterSlots.length > 0) {
      daySlots = masterSlots.map((m, idx) => ({
        slotLabel: m.slot_label || `P${idx + 1}`,
        startTime: m.start_time,
        endTime: m.end_time,
        subjectName: m.subject_name || "Unassigned",
        subjectCode: m.subject_code,
        sectionName: m.section_name,
        roomLabel: m.room_label,
        entryType: m.entry_type,
        isPosted: false,
        status: isFuture ? "scheduled" : "pending",
        isSubstituted: false,
        substitutionType: "self" as const,
      }));
    }

    const allocatedCount = daySlots.length;
    const postedCount = daySlots.filter((s) => s.isPosted).length;
    const pendingCount = allocatedCount - postedCount;

    // Only classes physically conducted by this faculty count for presence verification
    const selfPostedCount = daySlots.filter((s) => s.isPosted && s.substitutionType !== "taken_by_substitute").length;
    if (selfPostedCount > 0 && (status === "absent" || status === "scheduled")) {
      status = "present";
      displayStatus = "Present";
      presentDays++;
      if (absentDays > 0) absentDays--;
    }

    if (!isFuture && !isWeekend) {
      totalSlotsAllocated += allocatedCount;
      totalSlotsPosted += postedCount;
      totalSlotsPending += pendingCount;
    }

    days.push({
      date: dayStr,
      dayNumber: d,
      dayOfWeek: dayCode,
      isWeekend,
      isFuture,
      attendance: {
        status,
        displayStatus,
        checkInTime,
        checkOutTime,
        punchCount: punches.length,
        lateMinutes,
        leaveReason,
        punches,
        leaveDetails,
        odDetails,
        permissionDetails,
      },
      teaching: {
        allocatedCount,
        postedCount,
        pendingCount,
        slots: daySlots,
      },
    });
  }

  const attendancePercent = workingDays > 0 ? Math.min(100, Math.round(((presentDays + lateDays) / workingDays) * 100)) : 100;
  const postingComplianceRate = totalSlotsAllocated > 0 ? Math.min(100, Math.round((totalSlotsPosted / totalSlotsAllocated) * 100)) : 100;

  return {
    month: targetMonth,
    staff: {
      hrmsEmployeeId: base.staff.hrmsEmployeeId,
      name: base.staff.name,
      code: base.staff.code,
      department: base.staff.department,
      designation: base.staff.designation,
      college: base.staff.college,
    },
    summary: {
      totalDays: daysInMonth,
      workingDays,
      presentDays,
      lateDays,
      absentDays,
      leaveDays,
      odDays,
      attendancePercent,
      totalSlotsAllocated,
      totalSlotsPosted,
      totalSlotsPending,
      postingComplianceRate,
    },
    days,
    weeklyTimetable: base.weeklyTimetable,
  };
}

