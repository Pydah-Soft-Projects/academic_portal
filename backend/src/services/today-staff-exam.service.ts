import type { RowDataPacket } from "mysql2";
import { executeAcademic, queryAcademic, queryExam } from "../db/pools.js";

export type ExamFreeInfo = {
  examId: number;
  examName: string;
  examType: string;
  examCategory: string | null;
  subjectCode: string | null;
  subjectName: string | null;
  startTime: string | null;
  endTime: string | null;
  session: string | null;
};

export type ActiveExamForDate = {
  examId: number;
  examName: string;
  examType: string;
  examCategory: string | null;
  college: string | null;
  course: string | null;
  branch: string | null;
  batch: string | null;
  yearOfStudy: number | null;
  semester: number | null;
  papers: Array<{
    paperId: number;
    subjectId: number | null;
    subjectCode: string | null;
    subjectName: string | null;
    branch: string | null;
    section: string | null;
    session: string | null;
    startTime: string | null;
    endTime: string | null;
  }>;
};

export type DailyInvigilationItem = {
  id: number;
  assignmentDate: string;
  hrmsEmployeeId: string;
  facultyStaffLinkId: number | null;
  periodKey: string;
  periodLabel: string;
  timingSlotId: number | null;
  examId: number | null;
  examName: string | null;
  roomLabel: string | null;
  remarks: string | null;
  assignedByName: string | null;
};

let invigilationTableReady: Promise<void> | null = null;

export async function ensureDailyStaffInvigilationTable() {
  if (!invigilationTableReady) {
    invigilationTableReady = (async () => {
      await executeAcademic(`
        CREATE TABLE IF NOT EXISTS ap_daily_staff_invigilations (
          id BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
          assignment_date DATE NOT NULL,
          hrms_employee_id VARCHAR(100) NOT NULL,
          faculty_staff_link_id INT NULL,
          period_key VARCHAR(100) NOT NULL,
          period_label VARCHAR(100) NOT NULL,
          timing_slot_id INT NULL,
          exam_id INT NULL,
          exam_name VARCHAR(255) NULL,
          room_label VARCHAR(100) NULL,
          remarks VARCHAR(500) NULL,
          assigned_by_user_id INT NULL,
          assigned_by_name VARCHAR(255) NULL,
          status VARCHAR(30) NOT NULL DEFAULT 'active',
          created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
          updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
          INDEX idx_invig_date_emp (assignment_date, hrms_employee_id),
          INDEX idx_invig_date_staff (assignment_date, faculty_staff_link_id)
        )
      `);
    })();
  }
  return invigilationTableReady;
}

function normText(v: string | null | undefined): string {
  return String(v || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}

function normSec(v: string | null | undefined): string {
  const s = String(v || "").trim();
  if (!s || s.toLowerCase() === "all") return "";
  const m = s.match(/(?:Section|Sec)?\s*([A-Za-z0-9]+)$/i);
  return m ? m[1].toUpperCase() : s.toUpperCase();
}

function toMinutes(timeStr: string | null | undefined): number | null {
  if (!timeStr) return null;
  const parts = String(timeStr).trim().split(":");
  if (parts.length < 2) return null;
  const h = Number(parts[0]);
  const m = Number(parts[1]);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return null;
  return h * 60 + m;
}

function timesOverlap(
  slotStart: string | null | undefined,
  slotEnd: string | null | undefined,
  examStart: string | null | undefined,
  examEnd: string | null | undefined,
  examSession: string | null | undefined,
): boolean {
  const s1 = toMinutes(slotStart);
  const e1 = toMinutes(slotEnd);
  const s2 = toMinutes(examStart);
  const e2 = toMinutes(examEnd);

  if (s1 != null && e1 != null && s2 != null && e2 != null) {
    return s1 < e2 && e1 > s2;
  }

  const sess = String(examSession || "").trim().toUpperCase();
  if (s1 != null && sess) {
    if (sess === "FN" || sess.includes("MORN")) return s1 < 13 * 60;
    if (sess === "AN" || sess.includes("AFTER")) return s1 >= 12 * 60 + 30;
  }

  return true;
}

export async function loadActiveExamsForDate(selectedDate: string): Promise<{
  activeExams: ActiveExamForDate[];
  matchSlotToExam: (slot: {
    branchId?: number | null;
    branchName?: string | null;
    batch?: string | null;
    yearOfStudy?: number | null;
    semesterNumber?: number | null;
    sectionName?: string | null;
    subjectCode?: string | null;
    startTime?: string | null;
    endTime?: string | null;
  }) => ExamFreeInfo | null;
}> {
  type ExamPaperRow = RowDataPacket & {
    paperId: number;
    examId: number;
    examName: string;
    examType: string;
    examCategory: string | null;
    examCollege: string | null;
    examCourse: string | null;
    examBranch: string | null;
    examBatch: string | null;
    examYear: number | null;
    examSem: number | null;
    subjectId: number | null;
    subjectCode: string | null;
    subjectName: string | null;
    paperBranch: string | null;
    paperSection: string | null;
    session: string | null;
    startTime: string | null;
    endTime: string | null;
  };

  type ExamScopeRow = RowDataPacket & {
    examId: number;
    branchId: number | null;
    branch: string | null;
    batch: string | null;
    yearOfStudy: number | null;
    semester: number | null;
    section: string | null;
  };

  let paperRows: ExamPaperRow[] = [];
  try {
    paperRows = await queryExam<ExamPaperRow[]>(
      `
      SELECT
        es.id AS paperId,
        e.id AS examId,
        e.name AS examName,
        e.type AS examType,
        e.examCategory AS examCategory,
        e.college AS examCollege,
        e.course AS examCourse,
        e.branch AS examBranch,
        e.batch AS examBatch,
        e.yearOfStudy AS examYear,
        e.semester AS examSem,
        es.subjectId AS subjectId,
        s.code AS subjectCode,
        s.name AS subjectName,
        es.branch AS paperBranch,
        es.section AS paperSection,
        es.session AS session,
        es.startTime AS startTime,
        es.endTime AS endTime
      FROM exam_subjects es
      INNER JOIN exams e ON e.id = es.examId
      LEFT JOIN subjects s ON s.id = es.subjectId
      WHERE DATE_FORMAT(es.examDate, '%Y-%m-%d') = ?
        AND LOWER(COALESCE(e.status, '')) NOT IN ('cancelled', 'deleted', 'archived', 'draft')
      ORDER BY e.id DESC, es.startTime ASC, es.id ASC
      `,
      [selectedDate],
    );
  } catch {
    paperRows = [];
  }

  if (paperRows.length === 0) {
    return {
      activeExams: [],
      matchSlotToExam: () => null,
    };
  }

  const examIds = Array.from(new Set(paperRows.map((r) => Number(r.examId))));
  let scopeRows: ExamScopeRow[] = [];
  if (examIds.length > 0) {
    try {
      scopeRows = await queryExam<ExamScopeRow[]>(
        `SELECT examId, branchId, branch, batch, yearOfStudy, semester, section
         FROM exam_scopes
         WHERE examId IN (${examIds.map(() => "?").join(",")})`,
        examIds,
      );
    } catch {
      scopeRows = [];
    }
  }

  const scopesByExam = new Map<number, ExamScopeRow[]>();
  for (const sc of scopeRows) {
    const eid = Number(sc.examId);
    const arr = scopesByExam.get(eid) ?? [];
    arr.push(sc);
    scopesByExam.set(eid, arr);
  }

  const examMap = new Map<number, ActiveExamForDate>();
  for (const r of paperRows) {
    const eid = Number(r.examId);
    let ex = examMap.get(eid);
    if (!ex) {
      ex = {
        examId: eid,
        examName: r.examName,
        examType: r.examType,
        examCategory: r.examCategory,
        college: r.examCollege,
        course: r.examCourse,
        branch: r.examBranch,
        batch: r.examBatch,
        yearOfStudy: r.examYear != null ? Number(r.examYear) : null,
        semester: r.examSem != null ? Number(r.examSem) : null,
        papers: [],
      };
      examMap.set(eid, ex);
    }
    ex.papers.push({
      paperId: Number(r.paperId),
      subjectId: r.subjectId != null ? Number(r.subjectId) : null,
      subjectCode: r.subjectCode,
      subjectName: r.subjectName,
      branch: r.paperBranch,
      section: r.paperSection,
      session: r.session,
      startTime: r.startTime ? String(r.startTime).slice(0, 5) : null,
      endTime: r.endTime ? String(r.endTime).slice(0, 5) : null,
    });
  }

  const matchSlotToExam = (slot: {
    branchId?: number | null;
    branchName?: string | null;
    batch?: string | null;
    yearOfStudy?: number | null;
    semesterNumber?: number | null;
    sectionName?: string | null;
    subjectCode?: string | null;
    startTime?: string | null;
    endTime?: string | null;
  }): ExamFreeInfo | null => {
    const slotBranchNorm = normText(slot.branchName);
    const slotSecNorm = normSec(slot.sectionName);
    const slotBatchNorm = normText(slot.batch);

    for (const r of paperRows) {
      const eid = Number(r.examId);
      const scopes = scopesByExam.get(eid) ?? [];

      // Check time / session overlap first
      if (!timesOverlap(slot.startTime, slot.endTime, r.startTime, r.endTime, r.session)) {
        continue;
      }

      // Check paper-level branch / section if specified
      if (r.paperBranch && slotBranchNorm) {
        const pb = normText(r.paperBranch);
        if (pb && !pb.includes(slotBranchNorm) && !slotBranchNorm.includes(pb)) {
          continue;
        }
      }
      if (r.paperSection && slotSecNorm) {
        const allowedSecs = String(r.paperSection)
          .split(",")
          .map((s) => normSec(s))
          .filter(Boolean);
        if (allowedSecs.length > 0 && !allowedSecs.includes(slotSecNorm)) {
          continue;
        }
      }

      // Check scopes (exam_scopes) or fallback to exam-level fields
      let scopeMatched = false;
      if (scopes.length > 0) {
        scopeMatched = scopes.some((sc) => {
          if (sc.branchId != null && slot.branchId != null) {
            if (Number(sc.branchId) !== Number(slot.branchId)) return false;
          } else if (sc.branch && slotBranchNorm) {
            const sb = normText(sc.branch);
            if (sb && !sb.includes(slotBranchNorm) && !slotBranchNorm.includes(sb)) return false;
          }

          if (sc.yearOfStudy != null && slot.yearOfStudy != null) {
            if (Number(sc.yearOfStudy) !== Number(slot.yearOfStudy)) return false;
          }
          if (sc.semester != null && slot.semesterNumber != null) {
            if (Number(sc.semester) !== Number(slot.semesterNumber)) return false;
          }
          if (sc.batch && slotBatchNorm) {
            if (normText(sc.batch) !== slotBatchNorm) return false;
          }
          if (sc.section && slotSecNorm) {
            const allowedSecs = String(sc.section)
              .split(",")
              .map((s) => normSec(s))
              .filter(Boolean);
            if (allowedSecs.length > 0 && !allowedSecs.includes(slotSecNorm)) return false;
          }
          return true;
        });
      } else {
        let ok = true;
        if (r.examBranch && slotBranchNorm) {
          const branches = String(r.examBranch)
            .split(",")
            .map((b) => normText(b))
            .filter(Boolean);
          if (
            branches.length > 0 &&
            !branches.some((b) => b.includes(slotBranchNorm) || slotBranchNorm.includes(b))
          ) {
            ok = false;
          }
        }
        if (ok && r.examYear != null && slot.yearOfStudy != null) {
          if (Number(r.examYear) !== Number(slot.yearOfStudy)) ok = false;
        }
        if (ok && r.examSem != null && slot.semesterNumber != null) {
          if (Number(r.examSem) !== Number(slot.semesterNumber)) ok = false;
        }
        if (ok && r.examBatch && slotBatchNorm) {
          if (normText(r.examBatch) !== slotBatchNorm) ok = false;
        }
        scopeMatched = ok;
      }

      if (scopeMatched) {
        return {
          examId: eid,
          examName: r.examName,
          examType: r.examType,
          examCategory: r.examCategory,
          subjectCode: r.subjectCode,
          subjectName: r.subjectName,
          startTime: r.startTime ? String(r.startTime).slice(0, 5) : null,
          endTime: r.endTime ? String(r.endTime).slice(0, 5) : null,
          session: r.session,
        };
      }
    }

    return null;
  };

  return {
    activeExams: Array.from(examMap.values()),
    matchSlotToExam,
  };
}

export async function listDailyInvigilationsForDate(
  assignmentDate: string,
): Promise<DailyInvigilationItem[]> {
  await ensureDailyStaffInvigilationTable();
  const rows = await queryAcademic<
    (RowDataPacket & {
      id: number;
      assignment_date: string;
      hrms_employee_id: string;
      faculty_staff_link_id: number | null;
      period_key: string;
      period_label: string;
      timing_slot_id: number | null;
      exam_id: number | null;
      exam_name: string | null;
      room_label: string | null;
      remarks: string | null;
      assigned_by_name: string | null;
    })[]
  >(
    `SELECT id, DATE_FORMAT(assignment_date, '%Y-%m-%d') AS assignment_date,
            hrms_employee_id, faculty_staff_link_id, period_key, period_label,
            timing_slot_id, exam_id, exam_name, room_label, remarks, assigned_by_name
     FROM ap_daily_staff_invigilations
     WHERE assignment_date = ? AND status = 'active'
     ORDER BY id ASC`,
    [assignmentDate],
  ).catch(() => []);

  return rows.map((r) => ({
    id: Number(r.id),
    assignmentDate: r.assignment_date,
    hrmsEmployeeId: String(r.hrms_employee_id),
    facultyStaffLinkId: r.faculty_staff_link_id != null ? Number(r.faculty_staff_link_id) : null,
    periodKey: String(r.period_key),
    periodLabel: String(r.period_label),
    timingSlotId: r.timing_slot_id != null ? Number(r.timing_slot_id) : null,
    examId: r.exam_id != null ? Number(r.exam_id) : null,
    examName: r.exam_name,
    roomLabel: r.room_label,
    remarks: r.remarks,
    assignedByName: r.assigned_by_name,
  }));
}

export async function assignStaffInvigilations(input: {
  assignmentDate: string;
  hrmsEmployeeId: string;
  facultyStaffLinkId?: number | null;
  periods: Array<{ periodKey: string; periodLabel: string; timingSlotId?: number | null }>;
  examId?: number | null;
  examName?: string | null;
  roomLabel?: string | null;
  remarks?: string | null;
  actorUserId?: number | null;
  actorName?: string | null;
}) {
  await ensureDailyStaffInvigilationTable();

  for (const p of input.periods) {
    const periodKey = String(p.periodKey || "").trim().toLowerCase();
    if (!periodKey) continue;

    // Deactivate any prior active invigilation for the same date + staff + period
    await executeAcademic(
      `UPDATE ap_daily_staff_invigilations
       SET status = 'cancelled'
       WHERE assignment_date = ? AND hrms_employee_id = ? AND period_key = ? AND status = 'active'`,
      [input.assignmentDate, input.hrmsEmployeeId, periodKey],
    );

    await executeAcademic(
      `INSERT INTO ap_daily_staff_invigilations
       (assignment_date, hrms_employee_id, faculty_staff_link_id, period_key, period_label,
        timing_slot_id, exam_id, exam_name, room_label, remarks, assigned_by_user_id, assigned_by_name, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active')`,
      [
        input.assignmentDate,
        input.hrmsEmployeeId,
        input.facultyStaffLinkId ?? null,
        periodKey,
        p.periodLabel || periodKey,
        p.timingSlotId ?? null,
        input.examId ?? null,
        input.examName ?? "Exam Invigilation",
        input.roomLabel ?? null,
        input.remarks ?? null,
        input.actorUserId ?? null,
        input.actorName ?? null,
      ],
    );
  }

  return { success: true };
}

export async function cancelStaffInvigilation(id: number) {
  await ensureDailyStaffInvigilationTable();
  await executeAcademic(
    `UPDATE ap_daily_staff_invigilations SET status = 'cancelled' WHERE id = ?`,
    [id],
  );
  return { success: true };
}
