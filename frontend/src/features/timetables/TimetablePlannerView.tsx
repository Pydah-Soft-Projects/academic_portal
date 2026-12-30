"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { PageHeader } from "@/components/ui/PageHeader";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Skeleton } from "@/components/ui/Skeleton";
import { TableSkeleton } from "@/components/ui/TableSkeleton";
import {
  AlertTriangle,
  ArrowRight,
  ArrowRightLeft,
  ArrowUpDown,
  BookOpen,
  Building2,
  CalendarCheck,
  Check,
  CheckCircle2,
  CheckSquare,
  Clock3,
  ExternalLink,
  FileText,
  FlaskConical,
  GitMerge,
  HelpCircle,
  Layers,
  Plus,
  Printer,
  RotateCcw,
  Scale,
  Search,
  Send,
  ShieldAlert,
  UserCheck,
  UserMinus,
  Users,
  X,
} from "lucide-react";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { cn } from "@/lib/cn";
import { useAcademicContext } from "@/components/layout/AcademicProvider";
import { AcademicFilterBar } from "@/components/layout/AcademicFilterBar";
import { useAuth } from "@/components/auth/AuthProvider";
import { apiFetch } from "@/lib/api";
import { RevokeTimetableModal } from "./RevokeTimetableModal";
import { TimingEditorDrawer } from "@/features/timetables/TimingEditorDrawer";
import { CombineSlotSelect } from "@/features/timetables/CombineSlotSelect";
import { CombineSectionsModal } from "@/features/timetables/CombineSectionsModal";
import { FacultyWeeklySlotsModal } from "@/features/timetables/FacultyWeeklySlotsModal";
import {
  SubjectSemesterCalendarModal,
  type SubjectCalendarAllocation,
} from "@/features/timetables/SubjectSemesterCalendarModal";
import {
  TimetablePublishSuccessModal,
  type PublishSuccessInfo,
} from "@/features/timetables/TimetablePublishSuccessModal";
import {
  TimetableValidationModal,
  type ReviewPayload,
} from "@/features/timetables/TimetableValidationModal";
import { CollegeTimetablesOverview } from "@/features/timetables/CollegeTimetablesOverview";
import { AssignClassTeacherModal } from "@/features/class-teacher/AssignClassTeacherModal";
import {
  LabPeriodSelectionModal,
  AssignableSlot,
  ExistingSlotSummary,
} from "@/features/timetables/LabPeriodSelectionModal";
import {
  classPeriodCellClass,
  emptyPeriodCellClass,
  isNonClassTimingSlot,
  specialPeriodCellClass,
  timingSlotCellClass,
  timingSlotDisplayLabel,
} from "@/features/timetables/timing-slot-utils";

type SlotCellEntry = {
  id: number;
  subjectId: number | null;
  subjectCode: string | null;
  subjectName: string | null;
  subjectTypeSnapshot?: string | null;
  entryType: string;
  facultyStaffLinkId: number | null;
  facultyName: string | null;
  facultyHrmsId: string | null;
  roomLabel: string | null;
  batchLabel?: string | null;
  customLabel?: string | null;
  studentIds?: number[] | null;
  studentCount?: number | null;
  weeklyRotation?: boolean | null;
  rotationPattern?: string | null;
  attendanceMandatory?: boolean | null;
};

type SlotCell = {
  slotId: number;
  slotType: string;
  assignable: boolean;
  label: string;
  startTime: string;
  endTime: string;
  entry: null | SlotCellEntry;
  entries?: SlotCellEntry[];
};

type PlannerResponse = {
  ready: boolean;
  missingTiming?: boolean;
  isCourseExcluded?: boolean;
  message?: string;
  semesterDates?: {
    startDate: string | null;
    endDate: string | null;
  };
  context: {
    academicYear: string;
    college: string;
    collegeId?: number;
    course: string;
    courseId?: number;
    branch: string;
    branchId: number | null;
    batch: string;
    year: number | null;
    semester: number | null;
    section: string;
    hasSections: boolean;
    studentCount: number;
    status: string | null;
    timingTemplateName: string | null;
    timingTemplateId?: number;
    planId: number | null;
    versionNo: number | null;
  };
  timing: { id: number; name: string; academicYear: string; semester: number } | null;
  days: string[];
  slotsByDay: Record<
    string,
    Array<{
      id: number;
      label: string;
      startTime: string;
      endTime: string;
      slotType: string;
      isAssignable: boolean;
    }>
  >;
  grid: Record<string, Record<number, SlotCell>>;
  subjects: Array<{ id: number; code: string; name: string; type: string; credits?: number | null }>;
  faculty: Array<{
    hrmsEmployeeId: string;
    name: string;
    division: string;
    department: string;
    designation: string;
    employeeGroup: string;
  }>;
  classTeacher?: {
    facultyStaffLinkId: number;
    facultyName: string;
    hrmsEmployeeId: string;
    departmentName: string | null;
    designation: string | null;
    assignedCount?: number;
    totalStudents?: number;
  } | null;
};

type LocalAssignment = {
  dayOfWeek: string;
  timingSlotId: number;
  subjectId: number | null;
  subjectCode: string;
  subjectName: string;
  subjectTypeSnapshot: string | null;
  entryType: "theory" | "lab" | "other";
  hrmsEmployeeId: string;
  facultyName: string;
  roomLabel: string;
  /** Classification or batch tag: "Batch 1", "Batch 2" */
  batchLabel: string;
  /** Free/special period label (CRT, Games, Library, etc.) */
  customLabel: string;
  studentIds?: number[] | null;
  studentCount?: number | null;
  weeklyRotation?: boolean | null;
  rotationPattern?: string | null;
  attendanceMandatory?: boolean | null;
  reasonCategory?: string | null;
  changeRemarks?: string | null;
};

type SectionStudent = {
  id: number;
  pin_no: string | null;
  student_name: string | null;
  admission_number: string;
};

type PeriodMode = "subject" | "special";

const SPECIAL_PERIOD_SUGGESTIONS = ["Library", "Sports"];

const SUBJECT_SPECIAL_CLASSES = [
  { value: "__special__Aptitude", label: "Aptitude" },
  { value: "__special__Soft Skills", label: "Soft Skills" },
] as const;

function resolveSpecialSubjectLabel(subjectId: string): string | null {
  const found = SUBJECT_SPECIAL_CLASSES.find((s) => s.value === subjectId);
  return found ? found.label : null;
}

function toSpecialSubjectValue(customLabel: string | null | undefined): string | null {
  const norm = (customLabel || "").trim().toLowerCase().replace(/\s+/g, "");
  if (norm === "aptitude" || norm === "crt") return "__special__Aptitude";
  if (norm === "softskills" || norm === "softskill") return "__special__Soft Skills";
  return null;
}

function getSpecialSlotConflict(item: {
  subjectId?: number | null;
  customLabel?: string | null;
  hrmsEmployeeId?: string | null;
  facultyName?: string | null;
}): string | null {
  if (item.subjectId || !item.customLabel) return null;
  const raw = item.customLabel.trim();
  if (!raw) return null;
  const norm = raw.toLowerCase().replace(/\s+/g, "");
  const hasFaculty = Boolean(item.hrmsEmployeeId?.trim() || item.facultyName?.trim());

  if (norm === "library" || norm === "sports") {
    return hasFaculty ? `Remove faculty from "${raw}" (no faculty needed for Library / Sports)` : null;
  }
  if (norm === "aptitude" || norm === "softskills" || norm === "softskill") {
    return !hasFaculty ? `Assign faculty for "${raw}"` : null;
  }
  if (norm === "crt") {
    return `Update legacy "CRT" slot to "Aptitude" (with faculty)`;
  }
  return `Invalid special period "${raw}" — update to Library/Sports (no faculty) or a Subject / Aptitude / Soft Skills (with faculty)`;
}
const BATCH_SUGGESTIONS = ["Batch 1", "Batch 2"];

function assignmentSignature(assignments: LocalAssignment[]): string {
  return JSON.stringify(
    [...assignments]
      .map((item) => ({
        dayOfWeek: item.dayOfWeek,
        timingSlotId: item.timingSlotId,
        subjectId: item.subjectId,
        hrmsEmployeeId: item.hrmsEmployeeId,
        roomLabel: item.roomLabel,
        batchLabel: item.batchLabel,
        customLabel: item.customLabel,
        entryType: item.entryType,
        studentIds: item.studentIds ?? null,
        weeklyRotation: Boolean(item.weeklyRotation),
        rotationPattern: item.rotationPattern ?? null,
        attendanceMandatory: item.attendanceMandatory !== false,
      }))
      .sort((a, b) =>
        `${a.dayOfWeek}:${a.timingSlotId}:${a.batchLabel}:${a.subjectId}`.localeCompare(
          `${b.dayOfWeek}:${b.timingSlotId}:${b.batchLabel}:${b.subjectId}`,
        ),
      ),
  );
}

const DAY_LABEL_TO_CODE: Record<string, string> = {
  Monday: "MON",
  Tuesday: "TUE",
  Wednesday: "WED",
  Thursday: "THUR",
  Friday: "FRI",
  Saturday: "SAT",
  Sunday: "SUN",
};

export const FACULTY_CHANGE_REASONS = [
  {
    key: "syllabus_completed",
    label: "Syllabus Completed",
    shortDesc: "Course/module syllabus finished; handing over to next faculty or revision.",
    icon: BookOpen,
  },
  {
    key: "timetable_mistake",
    label: "Timetable Mistake / Entry Error",
    shortDesc: "Correction of incorrect faculty assignment, clerical error, or wrong slot allocation.",
    icon: CheckSquare,
  },
  {
    key: "faculty_change",
    label: "Faculty Reassignment / Shift",
    shortDesc: "Deliberate administrative or departmental teacher reassignment.",
    icon: ArrowRightLeft,
  },
  {
    key: "faculty_relieved",
    label: "Faculty Relieved / Resigned / Leave",
    shortDesc: "Staff member relieved, resigned, on maternity leave, or long leave.",
    icon: UserMinus,
  },
  {
    key: "workload_rebalance",
    label: "Workload Rebalance / Workload Split",
    shortDesc: "Optimizing department workload credits or administrative distribution.",
    icon: Scale,
  },
  {
    key: "other",
    label: "Other Operational Reason",
    shortDesc: "Other institutional reason (mandatory to explain in detailed remarks).",
    icon: FileText,
  },
];

function mapEmsTypeToEntryType(type: string | null | undefined): "theory" | "lab" | "other" {
  const t = (type ?? "").trim().toLowerCase();
  if (t === "practical" || t === "lab" || t === "practicals") return "lab";
  if (t === "theory") return "theory";
  return "other";
}

function subjectCellDisplay(assignment: Pick<LocalAssignment, "subjectCode" | "subjectName">) {
  const code = assignment.subjectCode.trim();
  const name = assignment.subjectName.trim();
  if (name && code) {
    return { title: name, subtitle: code };
  }
  return { title: name || code || "Subject", subtitle: null };
}

function resolveFacultyForSubject(
  assignments: LocalAssignment[],
  subjectId: number,
  entryType: "theory" | "lab" | "other",
  exclude?: { dayOfWeek: string; timingSlotId: number },
) {
  const candidates = assignments.filter((assignment) => {
    if (!assignment.subjectId || !assignment.hrmsEmployeeId) return false;
    if (assignment.subjectId !== subjectId) return false;
    if (
      exclude &&
      assignment.dayOfWeek === exclude.dayOfWeek &&
      assignment.timingSlotId === exclude.timingSlotId
    ) {
      return false;
    }
    return true;
  });
  const typed = candidates.find((assignment) => assignment.entryType === entryType);
  return (typed ?? candidates[0])?.hrmsEmployeeId ?? "";
}

type PlannerFaculty = PlannerResponse["faculty"][number];

function isMeaningfulFacultyField(value: string | null | undefined) {
  const trimmed = (value ?? "").trim();
  return trimmed.length > 0 && trimmed !== "—";
}

function FacultyPickerMeta({
  faculty,
  active = false,
}: {
  faculty: PlannerFaculty;
  active?: boolean;
}) {
  const muted = active ? "text-white/75" : "text-slate-500";
  const label = active ? "text-white/60" : "text-slate-400";
  const emphasis = active ? "text-white/90" : "text-slate-700";

  return (
    <div className="mt-1 space-y-0.5">
      <p className={cn("text-xs", muted)}>
        Emp {faculty.hrmsEmployeeId}
        {isMeaningfulFacultyField(faculty.designation) ? ` · ${faculty.designation}` : ""}
      </p>
      {isMeaningfulFacultyField(faculty.department) ? (
        <p className={cn("text-xs leading-snug", emphasis)}>
          <span className={cn("font-medium", label)}>Dept: </span>
          <span className="break-words">{faculty.department}</span>
        </p>
      ) : null}
      {isMeaningfulFacultyField(faculty.division) ? (
        <p className={cn("text-xs leading-snug", muted)}>
          <span className={cn("font-medium", label)}>Division: </span>
          <span className="break-words">{faculty.division}</span>
        </p>
      ) : null}
    </div>
  );
}

type DraftAllocation = {
  key: string;
  mode: PeriodMode;
  subjectId: string;
  customLabel: string;
  hrmsEmployeeId: string;
  facultyName: string;
  roomLabel: string;
  batchLabel: string;
  entryType: "theory" | "lab" | "other";
  facultySearch: string;
  facultyOpen: boolean;
  studentIds?: number[];
  studentCount?: number;
  weeklyRotation?: boolean;
  rotationPattern?: string | null;
  originalFacultyHrmsId?: string;
  originalFacultyName?: string;
  originalSubjectId?: string;
  reasonCategory?: string;
  changeRemarks?: string;
};

function AllocationEditorCard({
  alloc,
  index,
  total,
  isSplit = false,
  studentCount = 0,
  planner,
  assignments,
  dayCode,
  slotId,
  fieldClass,
  onChange,
  onRemove,
  onSelectLabType,
  selectedPeriodSlotIds = [],
  selectedPeriodLabels = [],
  dayLabel = "",
}: {
  alloc: DraftAllocation;
  index: number;
  total: number;
  isSplit?: boolean;
  studentCount?: number;
  planner: PlannerResponse;
  assignments: LocalAssignment[];
  dayCode: string;
  slotId: number;
  fieldClass: string;
  onChange: (patch: Partial<DraftAllocation>) => void;
  onRemove: () => void;
  onSelectLabType?: () => void;
  selectedPeriodSlotIds?: number[];
  selectedPeriodLabels?: string[];
  dayLabel?: string;
}) {
  const [slotClashes, setSlotClashes] = useState<
    Array<{
      branchName: string;
      year: number | null;
      semester: number | null;
      section: string | null;
      subjectName: string;
      startTime: string;
      endTime: string;
    }>
  >([]);

  useEffect(() => {
    const hrmsId = alloc.hrmsEmployeeId.trim();
    if (alloc.mode !== "subject" || !hrmsId || !dayCode || !slotId || !planner.context?.collegeId) {
      setSlotClashes([]);
      return;
    }
    let cancelled = false;
    const slotIdsToCheck = selectedPeriodSlotIds.length > 0 ? selectedPeriodSlotIds : [slotId];
    const checkAll = async () => {
      try {
        const allClashes: typeof slotClashes = [];
        for (const sid of slotIdsToCheck) {
          const qs = new URLSearchParams({
            hrmsEmployeeId: hrmsId,
            dayOfWeek: dayCode,
            timingSlotId: String(sid),
            collegeId: String(planner.context.collegeId),
            academicYear: planner.context.academicYear || "",
          });
          if (planner.context.courseId) qs.set("courseId", String(planner.context.courseId));
          if (planner.context.branchId) qs.set("branchId", String(planner.context.branchId));
          if (planner.context.batch) qs.set("batch", planner.context.batch);
          if (planner.context.year != null) qs.set("year", String(planner.context.year));
          if (planner.context.semester != null) qs.set("semester", String(planner.context.semester));
          if (planner.context.section && planner.context.section !== "—") {
            qs.set("section", planner.context.section);
          }
          if (planner.context.planId) qs.set("excludePlanId", String(planner.context.planId));
          const res = await apiFetch(`/timetables/faculty-clash-check?${qs.toString()}`);
          if (res.ok) {
            const json = (await res.json()) as { clashes?: typeof slotClashes };
            if (Array.isArray(json.clashes)) {
              allClashes.push(...json.clashes);
            }
          }
        }
        if (!cancelled) setSlotClashes(allClashes);
      } catch {
        if (!cancelled) setSlotClashes([]);
      }
    };
    void checkAll();
    return () => {
      cancelled = true;
    };
  }, [
    alloc.mode,
    alloc.hrmsEmployeeId,
    dayCode,
    slotId,
    selectedPeriodSlotIds,
    planner.context,
  ]);

  const filteredFaculty = useMemo(() => {
    const list = planner.faculty ?? [];
    const q = alloc.facultySearch.trim().toLowerCase();
    if (q.length < 2) return [];
    const digitsOnly = q.replace(/\D/g, "");

    return list.filter((f) => {
      const name = (f.name ?? "").toLowerCase();
      const id = (f.hrmsEmployeeId ?? "").toLowerCase();
      const idDigits = (f.hrmsEmployeeId ?? "").replace(/\D/g, "");
      const dept = (f.department ?? "").toLowerCase();
      const div = (f.division ?? "").toLowerCase();
      const desig = (f.designation ?? "").toLowerCase();
      const grp = ((f as { employeeGroup?: string }).employeeGroup ?? "").toLowerCase();

      return (
        name.includes(q) ||
        id.includes(q) ||
        (digitsOnly.length > 0 && idDigits.includes(digitsOnly)) ||
        dept.includes(q) ||
        div.includes(q) ||
        desig.includes(q) ||
        grp.includes(q)
      );
    });
  }, [planner.faculty, alloc.facultySearch]);

  const visibleFaculty = useMemo(
    () => filteredFaculty.slice(0, 6),
    [filteredFaculty],
  );

  const selectedFaculty = useMemo(() => {
    if (!alloc.hrmsEmployeeId) return null;
    return (
      planner.faculty.find((f) => f.hrmsEmployeeId === alloc.hrmsEmployeeId) ?? null
    );
  }, [alloc.hrmsEmployeeId, planner.faculty]);

  const baselineItem = useMemo(() => {
    return assignments.find((a) => {
      const aDay = (DAY_LABEL_TO_CODE[a.dayOfWeek] ?? a.dayOfWeek).toUpperCase();
      const matchDay = (DAY_LABEL_TO_CODE[dayCode] ?? dayCode).toUpperCase();
      return aDay === matchDay && a.timingSlotId === slotId && (!isSplit || a.batchLabel === alloc.batchLabel);
    });
  }, [assignments, dayCode, slotId, isSplit, alloc.batchLabel]);
  const baselineFacultyName = baselineItem?.facultyName;

  const isFacultyShift = useMemo(() => {
    const origId = (alloc.originalFacultyHrmsId || "").trim();
    const curId = (alloc.hrmsEmployeeId || "").trim();
    if (!origId || !curId || origId === curId) return false;
    if (alloc.originalSubjectId && alloc.subjectId && alloc.originalSubjectId !== alloc.subjectId) {
      return false;
    }
    return true;
  }, [alloc.originalFacultyHrmsId, alloc.hrmsEmployeeId, alloc.originalSubjectId, alloc.subjectId]);

  const facultyAutoMatched = useMemo(() => {
    if (alloc.mode !== "subject" || !alloc.subjectId || !alloc.hrmsEmployeeId) {
      return false;
    }
    const inferred = resolveFacultyForSubject(
      assignments,
      Number(alloc.subjectId),
      alloc.entryType,
      { dayOfWeek: dayCode, timingSlotId: slotId },
    );
    return inferred === alloc.hrmsEmployeeId;
  }, [alloc.entryType, alloc.hrmsEmployeeId, alloc.mode, alloc.subjectId, assignments, dayCode, slotId]);

  return (
    <div
      className={cn(
        "rounded-xl border p-4 space-y-3.5 shadow-xs transition-colors",
        isSplit
          ? index === 0
            ? "border-indigo-200 bg-indigo-50/25"
            : "border-emerald-200 bg-emerald-50/25"
          : "border-border bg-slate-50/60",
      )}
    >
      <div className="flex items-center justify-between border-b border-border/70 pb-2.5">
        <div className="flex items-center gap-2">
          {isSplit || total > 1 ? (
            <span
              className={cn(
                "inline-flex items-center rounded-md px-2 py-0.5 text-xs font-bold text-white shadow-xs",
                index === 0 ? "bg-indigo-600" : "bg-emerald-600",
              )}
            >
              #{index + 1}
            </span>
          ) : null}
          <span className="text-xs font-bold text-navy-900">
            {isSplit
              ? index === 0
                ? "Batch 1"
                : "Batch 2"
              : total > 1
                ? `Parallel Subject ${index + 1}`
                : "Period Subject & Faculty"}
          </span>
        </div>
        {!isSplit && total > 1 ? (
          <button
            type="button"
            onClick={onRemove}
            className="rounded-md px-2.5 py-1 text-xs font-semibold text-critical hover:bg-critical/10 transition-colors"
          >
            Remove
          </button>
        ) : null}
      </div>

      {/* Batch classification when in split mode: strictly Batch 1 or Batch 2 */}
      {isSplit ? (
        <div className="flex items-center justify-between rounded-lg border border-slate-200/80 bg-white px-3 py-2 text-xs">
          <span className="font-semibold text-slate-700">Designated Batch:</span>
          <span
            className={cn(
              "rounded-full px-3 py-0.5 font-bold text-white text-xs shadow-xs",
              index === 0 ? "bg-indigo-600" : "bg-emerald-600",
            )}
          >
            {index === 0 ? "Batch 1" : "Batch 2"}
          </span>
        </div>
      ) : null}

      {/* Mode toggle */}
      <div className="flex gap-2 rounded-lg border border-border bg-slate-100/70 p-1">
        <button
          type="button"
          className={cn(
            "flex-1 rounded-md px-3 py-1.5 text-xs font-medium transition-colors",
            alloc.mode === "subject"
              ? "bg-white text-navy-900 shadow-sm"
              : "text-slate-600 hover:text-navy-900",
          )}
          onClick={() =>
            onChange({
              mode: "subject",
              customLabel: "",
            })
          }
        >
          Subject class
        </button>
        <button
          type="button"
          className={cn(
            "flex-1 rounded-md px-3 py-1.5 text-xs font-medium transition-colors",
            alloc.mode === "special"
              ? "bg-white text-navy-900 shadow-sm"
              : "text-slate-600 hover:text-navy-900",
          )}
          onClick={() =>
            onChange({
              mode: "special",
              subjectId: "",
              customLabel:
                alloc.customLabel === "Library" || alloc.customLabel === "Sports"
                  ? alloc.customLabel
                  : "Library",
              entryType: "other",
              hrmsEmployeeId: "",
              facultyName: "",
              facultySearch: "",
              facultyOpen: false,
            })
          }
        >
          Free / Special
        </button>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        {alloc.mode === "special" ? (
          <div className="block text-sm sm:col-span-2">
            <span className="mb-1.5 block font-medium text-slate-700">Period Type</span>
            <div className="grid grid-cols-2 gap-2">
              {SPECIAL_PERIOD_SUGGESTIONS.map((label) => (
                <button
                  key={label}
                  type="button"
                  className={cn(
                    "rounded-lg border px-3 py-2 text-sm font-medium transition-colors",
                    alloc.customLabel.trim().toLowerCase() === label.toLowerCase()
                      ? "border-navy-800 bg-navy-900 text-white shadow-xs"
                      : "border-border bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50",
                  )}
                  onClick={() => onChange({ customLabel: label })}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <label className="block text-sm sm:col-span-2">
            <span className="mb-1.5 block font-medium text-slate-700">Subject</span>
            <select
              className={fieldClass}
              value={alloc.subjectId}
              onChange={(e) => {
                const subjectId = e.target.value;
                const specialLabel = resolveSpecialSubjectLabel(subjectId);
                if (specialLabel) {
                  onChange({
                    subjectId,
                    entryType: "other",
                    facultySearch: "",
                    facultyOpen: false,
                  });
                  return;
                }
                const subject = planner.subjects.find((s) => String(s.id) === subjectId);
                const entryType = subject ? mapEmsTypeToEntryType(subject.type) : alloc.entryType;
                const inferredFaculty = subjectId
                  ? resolveFacultyForSubject(assignments, Number(subjectId), entryType, {
                    dayOfWeek: dayCode,
                    timingSlotId: slotId,
                  })
                  : "";
                const matchedFacultyObj = inferredFaculty
                  ? planner.faculty.find((f) => f.hrmsEmployeeId === inferredFaculty)
                  : null;
                onChange({
                  subjectId,
                  entryType,
                  hrmsEmployeeId: inferredFaculty || alloc.hrmsEmployeeId,
                  facultyName: matchedFacultyObj?.name || alloc.facultyName,
                  facultySearch: "",
                  facultyOpen: false,
                });
                if (entryType === "lab" && alloc.entryType !== "lab") {
                  onSelectLabType?.();
                }
              }}
            >
              <option value="">Select subject</option>
              <optgroup label="Curriculum Subjects">
                {planner.subjects.map((subject) => (
                  <option key={subject.id} value={subject.id}>
                    {subject.code} — {subject.name}
                    {subject.type ? ` (${subject.type})` : ""}
                  </option>
                ))}
              </optgroup>
              <optgroup label="Special Classes (Faculty Required)">
                {SUBJECT_SPECIAL_CLASSES.map((sp) => (
                  <option key={sp.value} value={sp.value}>
                    {sp.label}
                  </option>
                ))}
              </optgroup>
            </select>
          </label>
        )}

        <label className="block text-sm">
          <span className="mb-1.5 block font-medium text-slate-700">
            Room / Lab <span className="font-normal text-slate-400">(optional)</span>
          </span>
          <input
            className={fieldClass}
            placeholder="e.g. Lab-1, A-204"
            value={alloc.roomLabel}
            onChange={(e) => onChange({ roomLabel: e.target.value })}
          />
        </label>

        {alloc.mode === "subject" ? (
          <div className="space-y-2">
            <label className="block text-sm">
              <span className="mb-1.5 block font-medium text-slate-700">Class Type</span>
              <select
                className={fieldClass}
                value={alloc.entryType}
                onChange={(e) => {
                  const newType = e.target.value as "theory" | "lab" | "other";
                  onChange({ entryType: newType });
                  if (newType === "lab") {
                    onSelectLabType?.();
                  }
                }}
              >
                <option value="theory">Theory</option>
                <option value="lab">Lab</option>
                <option value="other">Other</option>
              </select>
            </label>

            {alloc.entryType === "lab" && (
              <div className="flex items-center justify-between rounded-xl border border-purple-200 bg-purple-50/80 p-2.5 text-xs text-purple-950 shadow-xs">
                <div className="flex items-center gap-2">
                  <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-purple-600 text-white shadow-xs">
                    <FlaskConical className="h-3.5 w-3.5" />
                  </div>
                  <div>
                    <div className="flex items-center gap-1.5 font-bold">
                      <span>Lab Duration:</span>
                      <span className="rounded bg-purple-200/90 px-1.5 py-0.2 text-[10.5px] font-bold text-purple-900">
                        {selectedPeriodLabels.length > 0 ? selectedPeriodLabels.join(", ") : "1 Period"}
                      </span>
                    </div>
                    <span className="text-[10px] text-purple-700 block">
                      {selectedPeriodSlotIds.length > 1
                        ? `Spans ${selectedPeriodSlotIds.length} periods on ${dayLabel}`
                        : "Click to span across multiple periods (e.g. 3, 4)"}
                    </span>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={onSelectLabType}
                  className="rounded-lg border border-purple-300 bg-white hover:bg-purple-100 text-purple-800 font-bold px-2.5 py-1 text-[11px] shadow-xs transition-colors cursor-pointer shrink-0"
                >
                  {selectedPeriodSlotIds.length > 1 ? "Edit Periods" : "+ Select Periods"}
                </button>
              </div>
            )}
          </div>
        ) : (
          <div className="block text-sm">
            <span className="mb-1.5 block font-medium text-slate-700">Type</span>
            <div className={cn(fieldClass, "flex items-center text-slate-600")}>
              Free / Special period
            </div>
          </div>
        )}
      </div>

      {/* Faculty picker (only for Subject class mode; Library/Sports special periods require no faculty) */}
      {alloc.mode === "subject" ? (
      <div className="block text-sm">
        <span className="mb-1.5 block font-medium text-slate-700">
          Faculty <span className="text-red-500">*</span>
        </span>

        {selectedFaculty && !alloc.facultyOpen ? (
          <>
          <div className="flex items-start justify-between gap-2 rounded-lg border border-navy-200 bg-navy-50/60 px-3 py-2.5">
            <div className="min-w-0 flex-1">
              <p className="font-medium text-navy-900">{selectedFaculty.name}</p>
              <FacultyPickerMeta faculty={selectedFaculty} />
              {facultyAutoMatched ? (
                <p className="mt-1 text-xs text-emerald-700">
                  Auto-filled from another period for this subject.
                </p>
              ) : null}
              {isFacultyShift ? (
                <div className="mt-2.5 rounded-lg border border-amber-200/90 bg-amber-50/70 p-3 text-xs space-y-2.5">
                  <div className="flex items-center justify-between border-b border-amber-200/60 pb-1.5">
                    <span className="font-bold text-amber-950 flex items-center gap-1.5">
                      <ArrowRight className="h-3.5 w-3.5 text-amber-600" />
                      Faculty Reassignment
                    </span>
                    <span className="text-[10px] font-bold uppercase tracking-wider text-amber-800 bg-amber-100/80 px-1.5 py-0.5 rounded border border-amber-200">
                      Justification Required
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="text-slate-500 font-medium">Shifting from:</span>
                    <span className="font-semibold text-slate-700 line-through bg-white/80 px-1.5 py-0.5 rounded border border-slate-200">
                      {alloc.originalFacultyName || alloc.originalFacultyHrmsId}
                    </span>
                    <span className="text-slate-400">➔</span>
                    <span className="font-bold text-navy-950 bg-white px-1.5 py-0.5 rounded border border-navy-200 shadow-2xs">
                      {alloc.facultyName}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-0.5">
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                        Reason for Shift <span className="text-slate-400 font-normal">(or specify on publish)</span>
                      </label>
                      <select
                        value={alloc.reasonCategory || ""}
                        onChange={(e) => onChange({ reasonCategory: e.target.value })}
                        className="w-full h-8 rounded-md border border-slate-300 bg-white px-2.5 text-xs text-slate-800 outline-none focus:border-navy-700 focus:ring-1 focus:ring-navy-700 shadow-2xs"
                      >
                        <option value="">Select reason...</option>
                        {FACULTY_CHANGE_REASONS.map((r) => (
                          <option key={r.key} value={r.key}>
                            {r.label}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                        Detailed Remarks <span className="text-slate-400 font-normal">(or specify on publish)</span>
                      </label>
                      <input
                        type="text"
                        value={alloc.changeRemarks || ""}
                        onChange={(e) => onChange({ changeRemarks: e.target.value })}
                        placeholder="Explain why faculty is shifting..."
                        className="w-full h-8 rounded-md border border-slate-300 bg-white px-2.5 text-xs text-slate-800 outline-none focus:border-navy-700 focus:ring-1 focus:ring-navy-700 shadow-2xs"
                      />
                    </div>
                  </div>
                </div>
              ) : null}
            </div>
            <button
              type="button"
              className="shrink-0 text-xs font-medium text-navy-800 hover:underline"
              onClick={() => {
                onChange({ hrmsEmployeeId: "", facultyName: "", facultySearch: "", facultyOpen: true });
              }}
            >
              Change
            </button>
          </div>
          {slotClashes.length > 0 ? (
            <div className="mt-2 rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-xs text-red-800">
              <p className="font-bold flex items-center gap-1.5">
                <AlertTriangle className="h-3.5 w-3.5 text-red-600 shrink-0" />
                Faculty Clash Detected in This Slot
              </p>
              <ul className="mt-1 list-disc pl-4 space-y-0.5">
                {slotClashes.map((c, cIdx) => (
                  <li key={cIdx}>
                    Already assigned to <strong>{c.branchName}</strong>
                    {c.year && c.semester ? ` Y${c.year} S${c.semester}` : ""}
                    {c.section ? ` (Sec ${c.section})` : ""} — {c.subjectName} ({c.startTime}–{c.endTime})
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
          </>
        ) : (
          <div className="rounded-lg border border-border bg-white">
            <div className="p-2">
              <input
                type="search"
                autoFocus={!selectedFaculty && alloc.mode === "subject"}
                placeholder="Type at least 2 letters to search faculty…"
                className="h-9 w-full rounded-md border border-border bg-slate-50 px-3 text-sm outline-none focus:border-navy-700 focus:bg-white focus:ring-2 focus:ring-navy-900/10"
                value={alloc.facultySearch}
                onChange={(e) => {
                  onChange({ facultySearch: e.target.value, facultyOpen: true });
                }}
              />
            </div>

            {alloc.facultySearch.trim().length < 2 ? (
              <p className="border-t border-border px-3 py-3 text-xs text-slate-500">
                Search by name, emp no, department, division, or designation.
              </p>
            ) : filteredFaculty.length === 0 ? (
              <p className="border-t border-border px-3 py-3 text-sm text-slate-500">No matching staff</p>
            ) : (
              <div className="max-h-56 overflow-y-auto border-t border-border p-2">
                <div className="grid grid-cols-1 gap-1.5">
                  {visibleFaculty.map((fac) => {
                    const active = alloc.hrmsEmployeeId === fac.hrmsEmployeeId;
                    return (
                      <button
                        key={fac.hrmsEmployeeId}
                        type="button"
                        className={cn(
                          "flex w-full flex-col items-start rounded-md border px-3 py-2.5 text-left transition-colors",
                          active
                            ? "border-navy-900 bg-navy-900 text-white"
                            : "border-border/80 hover:border-slate-300 hover:bg-slate-50",
                        )}
                        onClick={() => {
                          onChange({
                            hrmsEmployeeId: fac.hrmsEmployeeId,
                            facultyName: fac.name,
                            facultySearch: "",
                            facultyOpen: false,
                          });
                        }}
                      >
                        <span className={cn("text-sm font-medium leading-snug", active ? "text-white" : "text-navy-900")}>
                          {fac.name}
                        </span>
                        <FacultyPickerMeta faculty={fac} active={active} />
                      </button>
                    );
                  })}
                </div>
                {filteredFaculty.length > 6 ? (
                  <p className="mt-2 text-xs text-slate-500">
                    Showing 6 of {filteredFaculty.length} — type more to narrow
                  </p>
                ) : (
                  <p className="mt-2 text-xs text-slate-500">
                    {filteredFaculty.length} match{filteredFaculty.length === 1 ? "" : "es"}
                  </p>
                )}
              </div>
            )}
          </div>
        )}
      </div>
      ) : (
        <p className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-600">
          No faculty selection needed for Library / Sports periods.
        </p>
      )}

      {/* Live student count badge for this batch */}
      {isSplit ? (
        <div
          className={cn(
            "flex items-center justify-between rounded-lg border px-3 py-2 text-xs",
            index === 0
              ? "border-indigo-200 bg-indigo-50/70 text-indigo-900"
              : "border-emerald-200 bg-emerald-50/70 text-emerald-900",
          )}
        >
          <div className="flex items-center gap-1.5 font-semibold">
            <Users className="h-4 w-4" />
            <span>Assigned Students:</span>
          </div>
          <span
            className={cn(
              "rounded-full px-2.5 py-0.5 font-bold text-white text-xs shadow-xs",
              index === 0 ? "bg-indigo-600" : "bg-emerald-600",
            )}
          >
            {studentCount} {studentCount === 1 ? "student" : "students"}
          </span>
        </div>
      ) : null}
    </div>
  );
}

function StudentBatchClassifier({
  students,
  loading,
  allocations,
  studentBatchMap,
  onAssignStudent,
  onAssignMultiple,
}: {
  students: SectionStudent[];
  loading: boolean;
  allocations: DraftAllocation[];
  studentBatchMap: Record<number, string>;
  onAssignStudent: (studentId: number, batchLabel: string | null) => void;
  onAssignMultiple: (assignments: Record<number, string>) => void;
}) {
  const [sortBy, setSortBy] = useState<"pin" | "name">("pin");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("asc");
  const [search, setSearch] = useState("");

  const activeBatches = useMemo(() => {
    return ["Batch 1", "Batch 2"];
  }, []);

  const counts = useMemo(() => {
    const map: Record<string, number> = {};
    for (const b of activeBatches) map[b] = 0;
    let unassigned = 0;
    for (const s of students) {
      const assigned = studentBatchMap[s.id];
      if (assigned && map[assigned] !== undefined) {
        map[assigned] = (map[assigned] || 0) + 1;
      } else {
        unassigned++;
      }
    }
    return { map, unassigned, total: students.length };
  }, [students, studentBatchMap, activeBatches]);

  const sortedStudents = useMemo(() => {
    const list = [...students];
    list.sort((a, b) => {
      let cmp = 0;
      if (sortBy === "pin") {
        const pinA = (a.pin_no || a.admission_number || "").trim();
        const pinB = (b.pin_no || b.admission_number || "").trim();
        cmp = pinA.localeCompare(pinB, undefined, { numeric: true, sensitivity: "base" });
      } else {
        const nameA = (a.student_name || "").trim();
        const nameB = (b.student_name || "").trim();
        cmp = nameA.localeCompare(nameB, undefined, { sensitivity: "base" });
      }
      return sortDir === "asc" ? cmp : -cmp;
    });
    return list;
  }, [students, sortBy, sortDir]);

  const displayedStudents = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return sortedStudents;
    return sortedStudents.filter((s) => {
      const pin = (s.pin_no || "").toLowerCase();
      const adm = (s.admission_number || "").toLowerCase();
      const name = (s.student_name || "").toLowerCase();
      return pin.includes(q) || adm.includes(q) || name.includes(q);
    });
  }, [sortedStudents, search]);

  const handleSplit5050 = () => {
    if (activeBatches.length < 2 || sortedStudents.length === 0) return;
    const half = Math.ceil(sortedStudents.length / 2);
    const batch1 = activeBatches[0];
    const batch2 = activeBatches[1];
    const newMap: Record<number, string> = { ...studentBatchMap };
    sortedStudents.forEach((student, idx) => {
      newMap[student.id] = idx < half ? batch1 : batch2;
    });
    onAssignMultiple(newMap);
  };

  const handleSplitOddEven = () => {
    if (activeBatches.length < 2 || sortedStudents.length === 0) return;
    const batch1 = activeBatches[0];
    const batch2 = activeBatches[1];
    const newMap: Record<number, string> = { ...studentBatchMap };
    sortedStudents.forEach((student) => {
      const digits = (student.pin_no || student.admission_number || "").replace(/\D/g, "");
      const num = digits ? parseInt(digits.slice(-4), 10) : student.id;
      newMap[student.id] = num % 2 !== 0 ? batch1 : batch2;
    });
    onAssignMultiple(newMap);
  };

  const handleShuffleBatches = () => {
    const newMap: Record<number, string> = { ...studentBatchMap };
    students.forEach((s) => {
      const current = studentBatchMap[s.id];
      if (current === "Batch 1") {
        newMap[s.id] = "Batch 2";
      } else if (current === "Batch 2") {
        newMap[s.id] = "Batch 1";
      }
    });
    onAssignMultiple(newMap);
  };

  const handleAssignAll = (batch: string) => {
    const newMap: Record<number, string> = { ...studentBatchMap };
    students.forEach((s) => {
      newMap[s.id] = batch;
    });
    onAssignMultiple(newMap);
  };

  const handleClearAll = () => {
    onAssignMultiple({});
  };

  return (
    <div className="rounded-xl border border-border bg-slate-50/70 p-4 space-y-3.5 shadow-xs">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-border/70 pb-3">
        <div>
          <div className="flex items-center gap-2">
            <Users className="h-4 w-4 text-navy-800" />
            <h4 className="text-sm font-bold text-navy-900">Student Roster & Batch Allocation</h4>
          </div>
          <p className="text-xs text-slate-500 mt-0.5">
            Assign students from this section to Batch 1 or Batch 2 for practicals or alternate periods.
          </p>
        </div>

        {/* Badges / summary counts */}
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          <span className="rounded-md bg-white border border-border px-2 py-0.5 font-medium text-slate-700">
            Total: <strong>{counts.total}</strong>
          </span>
          {activeBatches.map((batch, bIdx) => (
            <span
              key={batch}
              className={cn(
                "rounded-md border px-2 py-0.5 font-semibold",
                bIdx === 0
                  ? "bg-indigo-50 border-indigo-200 text-indigo-800"
                  : "bg-emerald-50 border-emerald-200 text-emerald-800",
              )}
            >
              {batch}: <strong>{counts.map[batch] ?? 0}</strong>
            </span>
          ))}
          {counts.unassigned > 0 ? (
            <span className="rounded-md bg-amber-50 border border-amber-200 px-2 py-0.5 font-semibold text-amber-800">
              Unassigned: <strong>{counts.unassigned}</strong>
            </span>
          ) : (
            <span className="rounded-md bg-emerald-50 border border-emerald-200 px-2 py-0.5 font-semibold text-emerald-700 flex items-center gap-1">
              <Check className="h-3 w-3" /> All Assigned
            </span>
          )}
        </div>
      </div>

      {/* Controls toolbar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-2.5 bg-white p-2.5 rounded-lg border border-border">
        {/* Sort controls */}
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="font-semibold text-slate-600 flex items-center gap-1">
            <ArrowUpDown className="h-3.5 w-3.5 text-slate-400" /> Order by:
          </span>
          <div className="inline-flex rounded-md border border-border bg-slate-100 p-0.5">
            <button
              type="button"
              onClick={() => setSortBy("pin")}
              className={cn(
                "rounded px-2 py-1 font-medium transition-colors",
                sortBy === "pin" ? "bg-white text-navy-900 shadow-xs" : "text-slate-600 hover:text-navy-900",
              )}
            >
              PIN / Roll No
            </button>
            <button
              type="button"
              onClick={() => setSortBy("name")}
              className={cn(
                "rounded px-2 py-1 font-medium transition-colors",
                sortBy === "name" ? "bg-white text-navy-900 shadow-xs" : "text-slate-600 hover:text-navy-900",
              )}
            >
              Student Name
            </button>
          </div>
          <button
            type="button"
            onClick={() => setSortDir((d) => (d === "asc" ? "desc" : "asc"))}
            className="rounded border border-border bg-white px-2 py-1 font-medium text-slate-700 hover:bg-slate-50 transition-colors"
            title="Toggle sort direction"
          >
            {sortDir === "asc" ? "Asc (↑)" : "Desc (↓)"}
          </button>
        </div>

        {/* Quick actions */}
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          <span className="text-slate-400 font-medium">Quick batching:</span>
          <button
            type="button"
            onClick={handleSplit5050}
            className="rounded border border-indigo-200 bg-indigo-50 px-2 py-1 font-semibold text-indigo-800 hover:bg-indigo-100 transition-colors"
            title="Assign first 50% to Batch 1 and second 50% to Batch 2 based on current order"
          >
            Split 50 / 50
          </button>
          <button
            type="button"
            onClick={handleSplitOddEven}
            className="rounded border border-emerald-200 bg-emerald-50 px-2 py-1 font-semibold text-emerald-800 hover:bg-emerald-100 transition-colors"
            title="Assign odd roll numbers to Batch 1 and even roll numbers to Batch 2"
          >
            Odd / Even PIN
          </button>
          <button
            type="button"
            onClick={handleShuffleBatches}
            className="rounded border border-purple-200 bg-purple-50 px-2.5 py-1 font-semibold text-purple-800 hover:bg-purple-100 transition-colors flex items-center gap-1 shadow-xs"
            title="Swap Batch 1 students to Batch 2 and Batch 2 students to Batch 1"
          >
            <ArrowUpDown className="h-3.5 w-3.5 rotate-90" />
            ⇄ Shuffle / Swap Batches
          </button>
          <button
            type="button"
            onClick={() => handleAssignAll("Batch 1")}
            className="rounded border border-slate-200 bg-slate-50 px-2 py-1 font-medium text-slate-700 hover:bg-slate-100 transition-colors"
          >
            All → Batch 1
          </button>
          <button
            type="button"
            onClick={() => handleAssignAll("Batch 2")}
            className="rounded border border-slate-200 bg-slate-50 px-2 py-1 font-medium text-slate-700 hover:bg-slate-100 transition-colors"
          >
            All → Batch 2
          </button>
          <button
            type="button"
            onClick={handleClearAll}
            className="rounded border border-slate-200 px-2 py-1 font-medium text-slate-500 hover:text-critical hover:border-critical/30 transition-colors"
          >
            Clear
          </button>
        </div>
      </div>

      {/* Search and list */}
      <div className="space-y-2">
        <div className="relative">
          <Search className="absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-400" />
          <input
            type="search"
            placeholder="Search students by PIN or name..."
            className="h-8.5 w-full rounded-md border border-border bg-white pl-8 pr-3 text-xs outline-none focus:border-navy-700 focus:ring-1 focus:ring-navy-900/10"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>

        {loading ? (
          <TableSkeleton columns={3} rows={5} showHeader={false} />
        ) : displayedStudents.length === 0 ? (
          <div className="p-6 text-center text-xs text-slate-500 bg-white rounded-lg border border-border">
            {students.length === 0
              ? "No students registered in this section or branch."
              : "No students match your search filter."}
          </div>
        ) : (
          <div className="max-h-60 overflow-y-auto rounded-lg border border-border bg-white divide-y divide-border/60">
            {displayedStudents.map((student, sIdx) => {
              const assignedBatch = studentBatchMap[student.id];
              return (
                <div
                  key={student.id}
                  className="flex items-center justify-between py-2 px-3 hover:bg-slate-50 transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0 flex-1 mr-3">
                    <span className="w-6 text-[11px] text-slate-400 font-mono text-right shrink-0">
                      {sIdx + 1}
                    </span>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-mono text-xs font-bold text-navy-900 bg-slate-100 px-1.5 py-0.5 rounded border border-slate-200">
                          {student.pin_no || student.admission_number || `STU-${student.id}`}
                        </span>
                        <span className="text-xs font-medium text-slate-800 truncate">
                          {student.student_name || "Unnamed Student"}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    {activeBatches.map((batch, bIdx) => {
                      const active = assignedBatch === batch;
                      return (
                        <button
                          key={batch}
                          type="button"
                          onClick={() => onAssignStudent(student.id, active ? null : batch)}
                          className={cn(
                            "px-2.5 py-1 rounded text-xs font-semibold border transition-all",
                            active
                              ? bIdx === 0
                                ? "bg-indigo-600 border-indigo-700 text-white shadow-xs"
                                : "bg-emerald-600 border-emerald-700 text-white shadow-xs"
                              : "bg-white border-slate-200 text-slate-600 hover:border-slate-300 hover:bg-slate-50",
                          )}
                        >
                          {batch}
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

function TimetablePlannerSkeleton() {
  return (
    <div className="space-y-4 portal-fade-in" aria-busy="true" aria-label="Loading timetable planner…">
      <Card className="flex flex-wrap items-center justify-between gap-3 p-4">
        <div className="space-y-2">
          <Skeleton className="h-5 w-48 rounded" />
          <Skeleton className="h-4 w-96 max-w-full rounded" />
        </div>
        <div className="flex gap-2">
          <Skeleton className="h-8 w-28 rounded-md" />
          <Skeleton className="h-8 w-20 rounded-md" />
        </div>
      </Card>
      <div className="overflow-x-auto rounded-lg border border-border bg-card p-3">
        <div className="grid grid-cols-7 gap-2 pb-3 border-b border-border">
          <Skeleton className="h-8 w-20 rounded" />
          {Array.from({ length: 6 }).map((_, i) => (
            <Skeleton key={i} className="h-8 w-full rounded" />
          ))}
        </div>
        <div className="space-y-2.5 pt-3">
          {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((day) => (
            <div key={day} className="grid grid-cols-7 gap-2 items-center">
              <Skeleton className="h-14 w-20 rounded" />
              {Array.from({ length: 6 }).map((_, i) => (
                <Skeleton key={i} className="h-14 w-full rounded" />
              ))}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export function TimetablePlannerView({ embedded = false }: { embedded?: boolean }) {
  const router = useRouter();
  const { filters, masters, setFilters } = useAcademicContext();
  const { hasPermission, hasAnyPermission, authorization } = useAuth();
  const canEdit = hasPermission("timetable.edit");
  const canPublish = hasPermission("timetable.publish");
  const canConfigureTimings = hasAnyPermission("timetable.edit");

  const isPrincipal = authorization?.roles?.some((r) => r.roleKey === "principal");
  const isSuperAdmin = authorization?.roles?.some((r) => r.roleKey === "super_admin");
  const isVicePrincipal = authorization?.roles?.some((r) => r.roleKey === "vice_principal");
  const isHod = authorization?.roles?.some((r) => r.roleKey === "hod");
  const isApprover = isPrincipal || isSuperAdmin || isVicePrincipal;

  const [hodNoticeModalOpen, setHodNoticeModalOpen] = useState(false);
  const [requestPrincipalModalOpen, setRequestPrincipalModalOpen] = useState(false);
  const [modalActionType, setModalActionType] = useState<"request_principal" | "direct_publish">("request_principal");
  const [facultyChangeCategory, setFacultyChangeCategory] = useState<string>("");
  const [facultyChangeRemarks, setFacultyChangeRemarks] = useState<string>("");
  const [submittingRequest, setSubmittingRequest] = useState(false);
  const [requestSuccessNotice, setRequestSuccessNotice] = useState<string | null>(null);

  const [planner, setPlanner] = useState<PlannerResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [assignments, setAssignments] = useState<LocalAssignment[]>([]);
  const [baselineAssignments, setBaselineAssignments] = useState<LocalAssignment[]>([]);
  const [selected, setSelected] = useState<{
    day: string;
    slotId: number;
  } | null>(null);
  const [review, setReview] = useState<ReviewPayload | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [baselineSignature, setBaselineSignature] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [timingsOpen, setTimingsOpen] = useState(false);
  const [slotAllocations, setSlotAllocations] = useState<DraftAllocation[]>([]);
  const [isSplit, setIsSplit] = useState(false);
  const [sectionStudents, setSectionStudents] = useState<SectionStudent[]>([]);
  const [loadingStudents, setLoadingStudents] = useState(false);
  const [studentBatchMap, setStudentBatchMap] = useState<Record<number, string>>({});
  const [weeklyRotation, setWeeklyRotation] = useState(false);
  const [rotationPattern, setRotationPattern] = useState<number[]>([1, 2, 1, 2]);
  const [combineOpen, setCombineOpen] = useState(false);
  const [labModalOpen, setLabModalOpen] = useState(false);
  const [selectedPeriodSlotIds, setSelectedPeriodSlotIds] = useState<number[]>([]);
  const [isValidationModalOpen, setIsValidationModalOpen] = useState(false);
  const [calendarAlloc, setCalendarAlloc] = useState<SubjectCalendarAllocation | null>(null);
  const [facultySlotsModalOpen, setFacultySlotsModalOpen] = useState(false);
  const [publishSuccessInfo, setPublishSuccessInfo] = useState<PublishSuccessInfo | null>(null);
  const [assignTeacherOpen, setAssignTeacherOpen] = useState(false);
  const [viewPublishedOnly, setViewPublishedOnly] = useState(false);
  const [classTeacher, setClassTeacher] = useState<PlannerResponse["classTeacher"]>(null);

  // Combine branches in the same slot (Assign Period dialog)
  const [combineBranches, setCombineBranches] = useState(false);
  const [combineCourseId, setCombineCourseId] = useState<number | "">("");
  const [combineBranchId, setCombineBranchId] = useState<number | "">("");
  const [combineYear, setCombineYear] = useState<number | "">("");
  const [combineSemester, setCombineSemester] = useState<number | "">("");
  const [combineSection, setCombineSection] = useState<string>("All");
  const [combinedTargets, setCombinedTargets] = useState<
    Array<{
      collegeId: number;
      courseId: number;
      courseName: string;
      branchId: number;
      branchName: string;
      year: number | null;
      semester: number | null;
      section: string;
    }>
  >([]);
  const [combineFromSlotId, setCombineFromSlotId] = useState<number | "">("");
  const [combineToSlotId, setCombineToSlotId] = useState<number | "">("");
  const [combineSourceMode, setCombineSourceMode] = useState<"class1" | "class2" | "configure_new">("configure_new");
  const [class2DayEntries, setClass2DayEntries] = useState<Record<number, LocalAssignment[]>>({});
  const [loadingClass2, setLoadingClass2] = useState(false);
  const [combineSlotDrafts, setCombineSlotDrafts] = useState<
    Record<number, { subjectId: string; customLabel: string; hrmsEmployeeId: string }>
  >({});
  const [combineSubjectSearch, setCombineSubjectSearch] = useState("");
  const [revokeOpen, setRevokeOpen] = useState(false);

  useEffect(() => {
    if (planner?.classTeacher !== undefined) {
      setClassTeacher(planner.classTeacher);
    }
  }, [planner]);

  const handleUnassignTeacher = async () => {
    if (!planner?.context) return;
    try {
      const res = await apiFetch("/class-teacher/unassign", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          collegeId: planner.context.collegeId,
          branchId: planner.context.branchId,
          batch: planner.context.batch,
          year: planner.context.year,
          semester: planner.context.semester,
          sectionName: planner.context.section,
          academicYearLabel: planner.context.academicYear,
        }),
      });
      if (res.ok) {
        setClassTeacher(null);
        setInfo("Class teacher unassigned successfully.");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to unassign class teacher");
    }
  };

  const selectedBranch =
    filters.branchId === "all" || !masters
      ? null
      : masters.branches.find((b) => b.id === filters.branchId) ?? null;

  const selectedCourse =
    filters.courseId === "all" || !masters
      ? null
      : masters.courses.find((c) => c.id === filters.courseId) ?? null;

  const selectedCollege =
    filters.collegeId === "all" || !masters
      ? null
      : masters.colleges.find((c) => c.id === filters.collegeId) ?? null;

  const resolvedCombineCollegeId = useMemo(() => {
    if (filters.collegeId !== "all" && filters.collegeId != null) {
      return Number(filters.collegeId);
    }
    return planner?.context?.collegeId ?? masters?.defaults?.collegeId ?? masters?.colleges?.[0]?.id ?? null;
  }, [filters.collegeId, planner?.context?.collegeId, masters?.defaults?.collegeId, masters?.colleges]);

  const combineCoursesForCollege = useMemo(() => {
    if (!masters?.courses) return [];
    const nonExcluded = masters.courses.filter((c) => !c.isExcludedFromTimetable);
    if (!resolvedCombineCollegeId) return nonExcluded;
    return [...nonExcluded].sort((a, b) => {
      const aMatch = Number(a.collegeId) === Number(resolvedCombineCollegeId) ? 0 : 1;
      const bMatch = Number(b.collegeId) === Number(resolvedCombineCollegeId) ? 0 : 1;
      return aMatch - bMatch;
    });
  }, [masters?.courses, resolvedCombineCollegeId]);

  const combineBranchesForCourse = useMemo(() => {
    if (!masters?.branches || !combineCourseId) return [];
    return masters.branches.filter(
      (b) => Number(b.courseId) === Number(combineCourseId),
    );
  }, [masters?.branches, combineCourseId]);

  const combineSectionsForBranch = useMemo(() => {
    if (!masters?.sections || !combineBranchId) return [];
    const isSameBranch = Number(combineBranchId) === Number(filters.branchId);
    const activeSec = filters.section !== "all" ? String(filters.section).trim().toLowerCase() : "";
    const set = new Set<string>();
    for (const s of masters.sections) {
      if (Number(s.branchId) === Number(combineBranchId) && s.name?.trim()) {
        const name = s.name.trim();
        if (isSameBranch && activeSec && name.toLowerCase() === activeSec) continue;
        set.add(name);
      }
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [masters?.sections, combineBranchId, filters.branchId, filters.section]);

  useEffect(() => {
    if (!combineCoursesForCollege.length) {
      setCombineCourseId("");
      return;
    }
    setCombineCourseId((prev) =>
      prev && combineCoursesForCollege.some((c) => Number(c.id) === Number(prev))
        ? prev
        : (filters.courseId !== "all" ? Number(filters.courseId) : combineCoursesForCollege[0].id),
    );
  }, [combineCoursesForCollege, filters.courseId]);

  useEffect(() => {
    if (!combineBranchesForCourse.length) {
      setCombineBranchId("");
      return;
    }
    setCombineBranchId((prev) =>
      prev && combineBranchesForCourse.some((b) => Number(b.id) === Number(prev))
        ? prev
        : combineBranchesForCourse[0].id,
    );
  }, [combineBranchesForCourse]);

  useEffect(() => {
    setCombineSection("All");
  }, [combineBranchId]);

  const selectedDayAssignableSlots = useMemo(() => {
    if (!selected || !planner) return [];
    return (planner.slotsByDay?.[selected.day] ?? []).filter((s) => !isNonClassTimingSlot(s));
  }, [selected, planner]);

  const combineMergedSubjects = useMemo(() => {
    const map = new Map<number, { id: number; code: string; name: string; type: string }>();
    for (const s of planner?.subjects ?? []) {
      map.set(Number(s.id), {
        id: Number(s.id),
        code: s.code || "",
        name: s.name || "",
        type: s.type || "theory",
      });
    }
    return Array.from(map.values());
  }, [planner?.subjects]);

  const combineFilteredSubjects = useMemo(() => {
    const q = combineSubjectSearch.trim().toLowerCase();
    if (!q) return combineMergedSubjects;
    return combineMergedSubjects.filter((s) =>
      `${s.code} ${s.name}`.toLowerCase().includes(q),
    );
  }, [combineMergedSubjects, combineSubjectSearch]);

  const combineRangeSlotIds = useMemo(() => {
    if (!combineBranches || selectedDayAssignableSlots.length === 0) return [];
    const fromIdx = selectedDayAssignableSlots.findIndex((s) => s.id === Number(combineFromSlotId));
    const toIdx = selectedDayAssignableSlots.findIndex((s) => s.id === Number(combineToSlotId));
    if (fromIdx < 0) return selected ? [selected.slotId] : [];
    const endIdx = toIdx >= fromIdx ? toIdx : fromIdx;
    return selectedDayAssignableSlots.slice(fromIdx, endIdx + 1).map((s) => s.id);
  }, [combineBranches, selectedDayAssignableSlots, combineFromSlotId, combineToSlotId, selected]);

  useEffect(() => {
    const firstTarget = combinedTargets[0];
    if (!combineBranches || !selected || !firstTarget) {
      setClass2DayEntries({});
      return;
    }
    let cancelled = false;
    setLoadingClass2(true);
    const params = new URLSearchParams({
      collegeId: String(firstTarget.collegeId),
      courseId: String(firstTarget.courseId),
      branchId: String(firstTarget.branchId),
      academicYear: filters.academicYear || "",
      semester: String(firstTarget.semester ?? (filters.semester !== "all" ? filters.semester : 1)),
    });
    if (firstTarget.year != null) {
      params.set("year", String(firstTarget.year));
      if (filters.academicYear) {
        const startY = Number(String(filters.academicYear).slice(0, 4));
        if (Number.isFinite(startY) && startY > 2000) {
          params.set("batch", String(startY - (firstTarget.year - 1)));
        }
      }
    }
    if (firstTarget.section && firstTarget.section !== "All") {
      params.set("section", firstTarget.section);
    }
    const dayCode = DAY_LABEL_TO_CODE[selected.day] ?? selected.day;
    apiFetch(`/timetables/planner?${params.toString()}`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((data: PlannerResponse | null) => {
        if (cancelled || !data) return;
        const dayGrid = data.grid?.[selected.day] ?? {};
        const map: Record<number, LocalAssignment[]> = {};
        for (const [slotKey, cell] of Object.entries(dayGrid)) {
          const sid = Number(slotKey);
          const list =
            Array.isArray(cell.entries) && cell.entries.length > 0
              ? cell.entries
              : cell.entry
                ? [cell.entry]
                : [];
          if (list.length > 0) {
            map[sid] = list.map((ent) => ({
              dayOfWeek: dayCode,
              timingSlotId: sid,
              subjectId: ent.subjectId,
              subjectCode: ent.subjectCode ?? "",
              subjectName: ent.subjectName ?? "",
              subjectTypeSnapshot: ent.subjectTypeSnapshot ?? null,
              entryType: (ent.entryType as "theory" | "lab" | "other") || "theory",
              hrmsEmployeeId: ent.facultyHrmsId ?? "",
              facultyName: ent.facultyName ?? "",
              roomLabel: ent.roomLabel ?? "",
              batchLabel: ent.batchLabel ?? "",
              customLabel: ent.customLabel ?? "",
              weeklyRotation: Boolean(ent.weeklyRotation),
              rotationPattern: ent.rotationPattern ?? null,
              attendanceMandatory: ent.attendanceMandatory !== false,
            }));
          }
        }
        setClass2DayEntries(map);
      })
      .catch(() => {
        if (!cancelled) setClass2DayEntries({});
      })
      .finally(() => {
        if (!cancelled) setLoadingClass2(false);
      });
    return () => {
      cancelled = true;
    };
  }, [combineBranches, selected, combinedTargets, filters.academicYear, filters.semester]);

  useEffect(() => {
    if (filters.year !== "all" && filters.year != null) {
      setCombineYear(Number(filters.year));
    } else if (masters?.yearOptions?.length) {
      setCombineYear(masters.yearOptions[0]);
    }
    if (filters.semester !== "all" && filters.semester != null) {
      setCombineSemester(Number(filters.semester));
    } else if (masters?.semesterOptions?.length) {
      setCombineSemester(masters.semesterOptions[0]);
    }
  }, [filters.year, filters.semester, masters?.yearOptions, masters?.semesterOptions]);

  const timingContextReady =
    filters.collegeId !== "all" &&
    Boolean(filters.academicYear) &&
    filters.semester !== "all";

  const needsSection = Boolean(selectedBranch?.hasSections);
  const filtersComplete =
    filters.collegeId !== "all" &&
    filters.courseId !== "all" &&
    filters.branchId !== "all" &&
    filters.semester !== "all" &&
    Boolean(filters.academicYear) &&
    (!needsSection || filters.section !== "all");

  const query = useMemo(() => {
    if (!filtersComplete) return null;
    const params = new URLSearchParams();
    params.set("collegeId", String(filters.collegeId));
    params.set("courseId", String(filters.courseId));
    params.set("branchId", String(filters.branchId));
    const effectiveBatch = filters.batch && filters.batch !== "all"
      ? filters.batch
      : filters.year !== "all" && filters.academicYear
        ? String(parseInt(String(filters.academicYear).slice(0, 4), 10) - (Number(filters.year) - 1))
        : null;
    if (effectiveBatch && !isNaN(Number(effectiveBatch))) {
      params.set("batch", effectiveBatch);
    }
    params.set("semester", String(filters.semester));
    params.set("academicYear", filters.academicYear);
    if (filters.year !== "all") params.set("year", String(filters.year));
    if (filters.section !== "all") params.set("section", filters.section);
    if (viewPublishedOnly) params.set("preferPublished", "true");
    return `?${params.toString()}`;
  }, [filters, filtersComplete, viewPublishedOnly]);

  const rosterQueryKey = useMemo(() => {
    const collegeId = filters.collegeId !== "all" && filters.collegeId ? filters.collegeId : planner?.context?.collegeId;
    if (!collegeId) return null;
    const targetCourseId = filters.courseId !== "all" && filters.courseId ? filters.courseId : planner?.context?.courseId;
    const targetBranchId = filters.branchId !== "all" && filters.branchId ? filters.branchId : planner?.context?.branchId;
    const targetBatch = filters.batch !== "all" && filters.batch ? filters.batch : planner?.context?.batch;
    const targetYear = filters.year !== "all" && filters.year != null ? filters.year : planner?.context?.year;
    const targetSemester = filters.semester !== "all" && filters.semester != null ? filters.semester : planner?.context?.semester;
    const targetSection = filters.section !== "all" && filters.section ? filters.section : planner?.context?.section;
    return `${collegeId}|${targetCourseId || ""}|${targetBranchId || ""}|${targetBatch || ""}|${targetYear ?? ""}|${targetSemester ?? ""}|${targetSection || ""}`;
  }, [
    filters.collegeId,
    filters.courseId,
    filters.branchId,
    filters.batch,
    filters.year,
    filters.semester,
    filters.section,
    planner?.context?.collegeId,
    planner?.context?.courseId,
    planner?.context?.branchId,
    planner?.context?.batch,
    planner?.context?.year,
    planner?.context?.semester,
    planner?.context?.section,
  ]);

  const lastFetchedRosterKeyRef = useRef<string | null>(null);

  const fetchSectionStudents = useCallback(async () => {
    if (!rosterQueryKey) {
      setSectionStudents([]);
      return;
    }
    const collegeId = filters.collegeId !== "all" && filters.collegeId ? filters.collegeId : planner?.context?.collegeId;
    if (!collegeId) {
      setSectionStudents([]);
      return;
    }
    setLoadingStudents(true);
    try {
      const params = new URLSearchParams();
      params.set("collegeId", String(collegeId));

      const targetCourseId = filters.courseId !== "all" && filters.courseId ? filters.courseId : planner?.context?.courseId;
      if (targetCourseId && String(targetCourseId) !== "all") params.set("courseId", String(targetCourseId));

      const targetBranchId = filters.branchId !== "all" && filters.branchId ? filters.branchId : planner?.context?.branchId;
      if (targetBranchId && String(targetBranchId) !== "all") params.set("branchId", String(targetBranchId));

      const targetBatch = filters.batch !== "all" && filters.batch ? filters.batch : planner?.context?.batch;
      if (targetBatch && targetBatch !== "all") params.set("batch", String(targetBatch));

      const targetYear = filters.year !== "all" && filters.year != null ? filters.year : planner?.context?.year;
      if (targetYear != null && String(targetYear) !== "all") params.set("year", String(targetYear));

      const targetSemester = filters.semester !== "all" && filters.semester != null ? filters.semester : planner?.context?.semester;
      if (targetSemester != null && String(targetSemester) !== "all") params.set("semester", String(targetSemester));

      const targetSection = filters.section !== "all" && filters.section ? filters.section : planner?.context?.section;
      if (targetSection && targetSection !== "all") params.set("section", String(targetSection));

      const mapStudent = (s: {
        id: number | string;
        rollNo?: string | null;
        pin_no?: string | null;
        name?: string | null;
        student_name?: string | null;
        admissionNo?: string;
        admission_number?: string;
      }): SectionStudent => ({
        id: Number(s.id),
        pin_no: s.rollNo ?? s.pin_no ?? null,
        student_name: s.name ?? s.student_name ?? null,
        admission_number: s.admissionNo ?? s.admission_number ?? "",
      });

      let list: SectionStudent[] = [];

      // 1. Fast dedicated timetable roster endpoint
      try {
        const res = await apiFetch(`/timetables/roster?${params.toString()}`);
        if (res.ok) {
          const json = await res.json();
          list = (json.data ?? []).map(mapStudent);
        }
      } catch (err) {
        console.warn("Failed to fetch from /timetables/roster", err);
      }

      // 2. Fallback to /students if empty
      if (list.length === 0) {
        params.set("limit", "500");
        try {
          const resFallback = await apiFetch(`/students?${params.toString()}`);
          if (resFallback.ok) {
            const json = await resFallback.json();
            list = (json.data ?? []).map(mapStudent);
          }
        } catch (err) {
          console.warn("Failed to fetch fallback from /students", err);
        }
      }

      // 3. Fallback: if still 0 students and section was specified, try without section
      if (list.length === 0 && targetSection && targetSection !== "all") {
        params.delete("section");
        try {
          const resNoSec = await apiFetch(`/timetables/roster?${params.toString()}`);
          if (resNoSec.ok) {
            const json = await resNoSec.json();
            list = (json.data ?? []).map(mapStudent);
          }
        } catch (err) {
          console.warn("Failed to fetch fallback without section", err);
        }
      }

      setSectionStudents(list);

      // Auto-assign 50/50 split if in split mode and no batch assignments exist yet
      setStudentBatchMap((currentMap) => {
        if (Object.keys(currentMap).length === 0 && list.length > 0) {
          const half = Math.ceil(list.length / 2);
          const autoMap: Record<number, string> = {};
          list.forEach((s, idx) => {
            autoMap[s.id] = idx < half ? "Batch 1" : "Batch 2";
          });
          return autoMap;
        }
        return currentMap;
      });
    } catch (err) {
      console.warn("Failed to fetch students for section", err);
    } finally {
      setLoadingStudents(false);
    }
  }, [
    rosterQueryKey,
    filters.collegeId,
    filters.courseId,
    filters.branchId,
    filters.batch,
    filters.year,
    filters.semester,
    filters.section,
    planner?.context?.collegeId,
    planner?.context?.courseId,
    planner?.context?.branchId,
    planner?.context?.batch,
    planner?.context?.year,
    planner?.context?.semester,
    planner?.context?.section,
  ]);

  useEffect(() => {
    if (!rosterQueryKey) {
      setSectionStudents([]);
      lastFetchedRosterKeyRef.current = null;
      return;
    }
    if (lastFetchedRosterKeyRef.current === rosterQueryKey) {
      return;
    }
    lastFetchedRosterKeyRef.current = rosterQueryKey;
    void fetchSectionStudents();
  }, [rosterQueryKey, fetchSectionStudents]);

  const loadPlanner = useCallback(async () => {
    if (!query) {
      setPlanner(null);
      setAssignments([]);
      setReview(null);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const response = await apiFetch(`/timetables/planner${query}`, {
        cache: "no-store",
      });
      if (!response.ok) throw new Error(`Failed to load planner (${response.status})`);
      const data = (await response.json()) as PlannerResponse;
      setPlanner(data);
      const loaded: LocalAssignment[] = [];
      for (const day of data.days ?? []) {
        const dayGrid = data.grid?.[day] ?? {};
        for (const cell of Object.values(dayGrid)) {
          if (!cell.assignable) continue;
          const cellEntries =
            Array.isArray(cell.entries) && cell.entries.length > 0
              ? cell.entries
              : cell.entry
                ? [cell.entry]
                : [];
          for (const ent of cellEntries) {
            const customLabel = (ent.customLabel ?? "").trim();
            const isSpecial = Boolean(customLabel) && !ent.subjectId;
            const isSubjectClass =
              Boolean(ent.subjectId) || Boolean(ent.facultyHrmsId) || Boolean(ent.facultyStaffLinkId);
            if (!isSpecial && !isSubjectClass) continue;
            loaded.push({
              dayOfWeek: DAY_LABEL_TO_CODE[day] ?? day,
              timingSlotId: cell.slotId,
              subjectId: ent.subjectId,
              subjectCode: ent.subjectCode ?? "",
              subjectName: ent.subjectName ?? "",
              subjectTypeSnapshot: ent.subjectTypeSnapshot ?? null,
              entryType: (ent.entryType as "theory" | "lab" | "other") || "theory",
              hrmsEmployeeId: ent.facultyHrmsId ?? "",
              facultyName: ent.facultyName ?? "",
              roomLabel: ent.roomLabel ?? "",
              batchLabel: ent.batchLabel ?? "",
              customLabel: isSpecial ? customLabel : "",
              studentIds: ent.studentIds ?? null,
              studentCount: ent.studentCount ?? null,
              weeklyRotation: Boolean(ent.weeklyRotation),
              rotationPattern: ent.rotationPattern ?? null,
              attendanceMandatory: ent.attendanceMandatory !== false,
            });
          }
        }
      }
      setAssignments(loaded);
      setBaselineAssignments(loaded);
      setBaselineSignature(assignmentSignature(loaded));
      setReview(null);
      setInfo(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load planner");
      setPlanner(null);
    } finally {
      setLoading(false);
    }
  }, [query]);

  useEffect(() => {
    void loadPlanner();
  }, [loadPlanner]);

  const currentSignature = useMemo(() => assignmentSignature(assignments), [assignments]);

  const detectedFacultyChanges = useMemo(() => {
    if (!baselineAssignments || baselineAssignments.length === 0) return [];
    const changes: Array<{
      day: string;
      slotId: number;
      slotLabel: string;
      timeRange: string;
      subjectName: string;
      batchLabel?: string;
      previousFaculty: string;
      newFaculty: string;
      previousFacultyId: string;
      newFacultyId: string;
      reasonCategory?: string;
      changeRemarks?: string;
    }> = [];

    const baseMap = new Map<string, LocalAssignment>();
    for (const b of baselineAssignments) {
      const dayCode = (DAY_LABEL_TO_CODE[b.dayOfWeek] ?? b.dayOfWeek).toUpperCase();
      const bKey = `${dayCode}__${b.timingSlotId}__${b.batchLabel || "all"}`;
      baseMap.set(bKey, b);
    }

    for (const a of assignments) {
      const dayCode = (DAY_LABEL_TO_CODE[a.dayOfWeek] ?? a.dayOfWeek).toUpperCase();
      const bKey = `${dayCode}__${a.timingSlotId}__${a.batchLabel || "all"}`;
      const base = baseMap.get(bKey);
      if (base) {
        const baseFacId = (base.hrmsEmployeeId || "").trim();
        const curFacId = (a.hrmsEmployeeId || "").trim();
        // Strict faculty shift condition:
        // 1. baseFacId exists (slot had an assigned faculty in published schedule).
        // 2. curFacId exists (new faculty selected).
        // 3. Different faculty members.
        // 4. Same subject (not changing class subject).
        if (
          baseFacId &&
          curFacId &&
          baseFacId !== curFacId &&
          (base.subjectId == null || a.subjectId == null || base.subjectId === a.subjectId)
        ) {
          const slot = (planner?.slotsByDay?.[a.dayOfWeek] ?? []).find((s) => s.id === a.timingSlotId) ||
                       Object.values(planner?.slotsByDay || {}).flat().find((s) => s.id === a.timingSlotId);
          changes.push({
            day: a.dayOfWeek,
            slotId: a.timingSlotId,
            slotLabel: slot ? timingSlotDisplayLabel(slot) : `Slot ${a.timingSlotId}`,
            timeRange: slot ? `${String(slot.startTime).slice(0, 5)} - ${String(slot.endTime).slice(0, 5)}` : "",
            subjectName: a.subjectName || a.customLabel || "Class Slot",
            batchLabel: a.batchLabel || undefined,
            previousFaculty: base.facultyName || baseFacId,
            newFaculty: a.facultyName || curFacId,
            previousFacultyId: baseFacId,
            newFacultyId: curFacId,
            reasonCategory: a.reasonCategory || undefined,
            changeRemarks: a.changeRemarks || undefined,
          });
        }
      }
    }
    return changes;
  }, [baselineAssignments, assignments, planner?.slotsByDay]);
  const hasLocalChanges =
    baselineSignature != null && currentSignature !== baselineSignature;

  const specialSlotConflicts = useMemo(() => {
    const conflicts: Array<{
      day: string;
      slotId: number;
      slotLabel: string;
      customLabel: string;
      reason: string;
    }> = [];
    for (const a of assignments) {
      const reason = getSpecialSlotConflict(a);
      if (!reason) continue;
      const dayLabel =
        Object.entries(DAY_LABEL_TO_CODE).find(([, c]) => c === a.dayOfWeek)?.[0] ?? a.dayOfWeek;
      const slot =
        (planner?.slotsByDay?.[dayLabel] ?? []).find((s) => s.id === a.timingSlotId) ||
        Object.values(planner?.slotsByDay || {}).flat().find((s) => s.id === a.timingSlotId);
      conflicts.push({
        day: dayLabel,
        slotId: a.timingSlotId,
        slotLabel: slot ? timingSlotDisplayLabel(slot) : `Slot ${a.timingSlotId}`,
        customLabel: a.customLabel || "Special",
        reason,
      });
    }
    return conflicts;
  }, [assignments, planner?.slotsByDay]);
  const isPublished = planner?.context.status === "published";
  const isAlreadyPublished = isPublished || (planner?.context.versionNo != null && planner.context.versionNo > 1);
  const publishBlocked = isPublished && !hasLocalChanges;
  const canTriggerPublish = canPublish || (isHod && canEdit);

  const assignmentsBySlot = useMemo(() => {
    const map = new Map<string, LocalAssignment[]>();
    for (const item of assignments) {
      const key = `${item.dayOfWeek}:${item.timingSlotId}`;
      const list = map.get(key) ?? [];
      list.push(item);
      map.set(key, list);
    }
    return map;
  }, [assignments]);

  const assignmentMap = useMemo(() => {
    const map = new Map<string, LocalAssignment>();
    for (const item of assignments) {
      const key = `${item.dayOfWeek}:${item.timingSlotId}`;
      if (!map.has(key)) {
        map.set(key, item);
      }
    }
    return map;
  }, [assignments]);

  // Populate editable per-slot combine drafts whenever source mode, day slots, or Class 2 data changes
  useEffect(() => {
    if (!combineBranches || !selected) return;
    const dayCode = DAY_LABEL_TO_CODE[selected.day] ?? selected.day;
    const nextDrafts: Record<number, { subjectId: string; customLabel: string; hrmsEmployeeId: string }> = {};
    for (const s of selectedDayAssignableSlots) {
      if (combineSourceMode === "class1") {
        const c1 = assignmentsBySlot.get(`${dayCode}:${s.id}`)?.[0];
        const specialVal = c1 && !c1.subjectId ? toSpecialSubjectValue(c1.customLabel) : null;
        const fallbackSpecial =
          c1 && !c1.subjectId && !specialVal && c1.customLabel?.trim()
            ? `__special__${c1.customLabel.trim()}`
            : "";
        nextDrafts[s.id] = {
          subjectId: c1?.subjectId ? String(c1.subjectId) : (specialVal || fallbackSpecial || ""),
          customLabel: specialVal ? "" : (c1?.customLabel || ""),
          hrmsEmployeeId: c1?.hrmsEmployeeId || "",
        };
      } else if (combineSourceMode === "class2") {
        const c2 = class2DayEntries[s.id]?.[0];
        const specialVal = c2 && !c2.subjectId ? toSpecialSubjectValue(c2.customLabel) : null;
        const fallbackSpecial =
          c2 && !c2.subjectId && !specialVal && c2.customLabel?.trim()
            ? `__special__${c2.customLabel.trim()}`
            : "";
        nextDrafts[s.id] = {
          subjectId: c2?.subjectId ? String(c2.subjectId) : (specialVal || fallbackSpecial || ""),
          customLabel: specialVal ? "" : (c2?.customLabel || ""),
          hrmsEmployeeId: c2?.hrmsEmployeeId || "",
        };
      } else {
        const cfg = slotAllocations[0];
        nextDrafts[s.id] = {
          subjectId: cfg?.subjectId || "",
          customLabel: cfg?.mode === "special" ? (cfg.customLabel || "") : "",
          hrmsEmployeeId: cfg?.hrmsEmployeeId || "",
        };
      }
    }
    setCombineSlotDrafts(nextDrafts);
  }, [combineBranches, combineSourceMode, selected, selectedDayAssignableSlots, assignmentsBySlot, class2DayEntries]);

  const openAssign = (day: string, cell: SlotCell) => {
    if (!cell.assignable) return;
    const dayCode = DAY_LABEL_TO_CODE[day] ?? day;
    const existingList = assignmentsBySlot.get(`${dayCode}:${cell.slotId}`) ?? [];
    setSelected({ day, slotId: cell.slotId });

    // Detect if this slot is already part of a multi-period lab block
    const isLab = existingList.some((i) => i.entryType === "lab");
    if (isLab && planner) {
      const daySlots = (planner.slotsByDay?.[day] ?? []).filter((s) => !isNonClassTimingSlot(s));
      const currentIndex = daySlots.findIndex((s) => s.id === cell.slotId);
      const spanned: number[] = [cell.slotId];
      if (currentIndex >= 0) {
        const firstSubjId = existingList[0]?.subjectId;
        for (let i = currentIndex + 1; i < daySlots.length; i++) {
          const nextSlot = daySlots[i];
          const nextItems = assignmentsBySlot.get(`${dayCode}:${nextSlot.id}`) ?? [];
          if (
            nextItems.length > 0 &&
            nextItems[0]?.subjectId === firstSubjId &&
            nextItems[0]?.entryType === "lab"
          ) {
            spanned.push(nextSlot.id);
          } else {
            break;
          }
        }
      }
      setSelectedPeriodSlotIds(spanned);
    } else {
      setSelectedPeriodSlotIds([cell.slotId]);
    }
    setLabModalOpen(false);

    const hasRotation = existingList.some((item) => Boolean(item.weeklyRotation));
    const hasSplit =
      existingList.length > 1 ||
      Boolean(existingList[0]?.batchLabel) ||
      Boolean(existingList[0]?.studentIds && existingList[0]!.studentIds!.length > 0) ||
      hasRotation;

    setIsSplit(hasSplit);
    setWeeklyRotation(hasRotation);
    setCombineBranches(false);
    setCombinedTargets([]);
    setCombineFromSlotId(cell.slotId);
    setCombineToSlotId(cell.slotId);
    setCombineSourceMode("configure_new");
    setClass2DayEntries({});

    const rawPattern = existingList.find((i) => i.rotationPattern)?.rotationPattern;
    let initialPattern = [1, 2, 1, 2];
    if (rawPattern && rawPattern.trim()) {
      const parts = rawPattern.split(",").map((x) => parseInt(x.trim(), 10));
      if (parts.length === 4 && parts.every((n) => n === 1 || n === 2)) {
        initialPattern = parts;
      }
    }
    setRotationPattern(initialPattern);

    // Reconstruct studentBatchMap from saved assignments
    const initialBatchMap: Record<number, string> = {};
    if (hasSplit) {
      existingList.forEach((item, idx) => {
        const bLabel = item.batchLabel.trim() || `Batch ${idx + 1}`;
        if (Array.isArray(item.studentIds)) {
          item.studentIds.forEach((sid) => {
            initialBatchMap[sid] = bLabel;
          });
        }
      });
    }
    // If hasSplit but no student IDs were saved previously and sectionStudents is already loaded, auto-split 50/50
    if (hasSplit && Object.keys(initialBatchMap).length === 0 && sectionStudents.length > 0) {
      const half = Math.ceil(sectionStudents.length / 2);
      sectionStudents.forEach((s, idx) => {
        initialBatchMap[s.id] = idx < half ? "Batch 1" : "Batch 2";
      });
    }
    setStudentBatchMap(initialBatchMap);
    void fetchSectionStudents();

    if (existingList.length === 0) {
      setSlotAllocations([
        {
          key: Math.random().toString(36).substring(2, 9),
          mode: "subject",
          subjectId: "",
          customLabel: "",
          hrmsEmployeeId: "",
          facultyName: "",
          roomLabel: "",
          batchLabel: "",
          entryType: "theory",
          facultySearch: "",
          facultyOpen: false,
          weeklyRotation: false,
          rotationPattern: null,
        },
      ]);
    } else if (hasSplit) {
      // Strictly 2 batches: Batch 1 and Batch 2
      const b1Source =
        existingList.find((i) => i.batchLabel?.toLowerCase() === "batch 1") ?? existingList[0];
      const b2Source =
        existingList.find((i) => i.batchLabel?.toLowerCase() === "batch 2") ?? existingList[1];

      const makeAlloc = (src: LocalAssignment | undefined, defaultBatch: string): DraftAllocation => {
        if (!src) {
          return {
            key: Math.random().toString(36).substring(2, 9),
            mode: "subject",
            subjectId: "",
            customLabel: "",
            hrmsEmployeeId: "",
            facultyName: "",
            roomLabel: "",
            batchLabel: defaultBatch,
            entryType: "theory",
            facultySearch: "",
            facultyOpen: false,
            weeklyRotation: hasRotation,
            rotationPattern: rawPattern ?? "1,2,1,2",
          };
        }
        const specialSubjectVal = !src.subjectId ? toSpecialSubjectValue(src.customLabel) : null;
        return {
          key: `${src.subjectId || src.customLabel || defaultBatch}-${Math.random().toString(36).substring(2, 6)}`,
          mode: Boolean(src.customLabel) && !src.subjectId && !specialSubjectVal ? "special" : "subject",
          subjectId: src.subjectId ? String(src.subjectId) : (specialSubjectVal || ""),
          customLabel: specialSubjectVal ? "" : (src.customLabel || ""),
          hrmsEmployeeId: src.hrmsEmployeeId || "",
          facultyName: src.facultyName || "",
          originalFacultyHrmsId: src.hrmsEmployeeId || "",
          originalFacultyName: src.facultyName || "",
          originalSubjectId: src.subjectId ? String(src.subjectId) : "",
          reasonCategory: src.reasonCategory || "",
          changeRemarks: src.changeRemarks || "",
          roomLabel: src.roomLabel || "",
          batchLabel: defaultBatch,
          entryType: src.entryType || "theory",
          facultySearch: "",
          facultyOpen: false,
          studentIds: src.studentIds ?? undefined,
          studentCount: src.studentCount ?? undefined,
          weeklyRotation: Boolean(src.weeklyRotation),
          rotationPattern: src.rotationPattern ?? null,
        };
      };

      setSlotAllocations([makeAlloc(b1Source, "Batch 1"), makeAlloc(b2Source, "Batch 2")]);
    } else {
      setSlotAllocations(
        existingList.map((item, idx) => {
          const specialSubjectVal = !item.subjectId ? toSpecialSubjectValue(item.customLabel) : null;
          return {
            key: `${item.subjectId || item.customLabel || idx}-${idx}-${Math.random().toString(36).substring(2, 6)}`,
            mode: Boolean(item.customLabel) && !item.subjectId && !specialSubjectVal ? "special" : "subject",
            subjectId: item.subjectId ? String(item.subjectId) : (specialSubjectVal || ""),
            customLabel: specialSubjectVal ? "" : (item.customLabel || ""),
            hrmsEmployeeId: item.hrmsEmployeeId || "",
            facultyName: item.facultyName || "",
            originalFacultyHrmsId: item.hrmsEmployeeId || "",
            originalFacultyName: item.facultyName || "",
            originalSubjectId: item.subjectId ? String(item.subjectId) : (specialSubjectVal || ""),
            reasonCategory: item.reasonCategory || "",
            changeRemarks: item.changeRemarks || "",
            roomLabel: item.roomLabel || "",
            batchLabel: item.batchLabel || "",
            entryType: item.entryType || "theory",
            facultySearch: "",
            facultyOpen: false,
            studentIds: item.studentIds ?? undefined,
            studentCount: item.studentCount ?? undefined,
            weeklyRotation: Boolean(item.weeklyRotation),
            rotationPattern: item.rotationPattern ?? null,
          };
        }),
      );
    }
  };

  const handleToggleSplit = (checked: boolean) => {
    setIsSplit(checked);
    if (checked) {
      void fetchSectionStudents();
      setSlotAllocations((prev) => {
        const b1: DraftAllocation = prev[0]
          ? { ...prev[0], batchLabel: "Batch 1" }
          : {
            key: Math.random().toString(36).substring(2, 9),
            mode: "subject",
            subjectId: "",
            customLabel: "",
            hrmsEmployeeId: "",
            facultyName: "",
            roomLabel: "",
            batchLabel: "Batch 1",
            entryType: "theory",
            facultySearch: "",
            facultyOpen: false,
            weeklyRotation: false,
          };
        const b2: DraftAllocation = prev[1]
          ? { ...prev[1], batchLabel: "Batch 2" }
          : {
            key: Math.random().toString(36).substring(2, 9),
            mode: "subject",
            subjectId: "",
            customLabel: "",
            hrmsEmployeeId: "",
            facultyName: "",
            roomLabel: "",
            batchLabel: "Batch 2",
            entryType: "theory",
            facultySearch: "",
            facultyOpen: false,
            weeklyRotation: false,
          };
        return [b1, b2];
      });

      // Default to 50/50 split if students are available and unassigned
      if (sectionStudents.length > 0 && Object.keys(studentBatchMap).length === 0) {
        const half = Math.ceil(sectionStudents.length / 2);
        const newMap: Record<number, string> = {};
        sectionStudents.forEach((s, idx) => {
          newMap[s.id] = idx < half ? "Batch 1" : "Batch 2";
        });
        setStudentBatchMap(newMap);
      }
    } else {
      setWeeklyRotation(false);
      setRotationPattern([1, 2, 1, 2]);
      setSlotAllocations((prev) => {
        const first = prev[0] || {
          key: Math.random().toString(36).substring(2, 9),
          mode: "subject" as PeriodMode,
          subjectId: "",
          customLabel: "",
          hrmsEmployeeId: "",
          facultyName: "",
          roomLabel: "",
          batchLabel: "",
          entryType: "theory" as const,
          facultySearch: "",
          facultyOpen: false,
          weeklyRotation: false,
          rotationPattern: null,
        };
        return [{ ...first, batchLabel: "", weeklyRotation: false, rotationPattern: null }];
      });
      setStudentBatchMap({});
    }
  };

  const updateAllocation = (index: number, patch: Partial<DraftAllocation>) => {
    setSlotAllocations((prev) =>
      prev.map((item, i) => (i === index ? { ...item, ...patch } : item)),
    );
  };

  const removeAllocation = (index: number) => {
    setSlotAllocations((prev) => {
      if (prev.length <= 1) return prev;
      return prev.filter((_, i) => i !== index);
    });
  };

  const saveLocalAssignment = async () => {
    if (!selected || !planner) return;
    const dayCode = DAY_LABEL_TO_CODE[selected.day] ?? selected.day;

    if (combineBranches && combinedTargets.length === 0) {
      setError("Please add at least one branch/section to combine, or close Combine Branches / Sections.");
      return;
    }

    const activeCombinedTargets = combineBranches ? [...combinedTargets] : [];
    const targetSlotIds =
      combineBranches && combineRangeSlotIds.length > 0
        ? combineRangeSlotIds
        : selectedPeriodSlotIds.length > 0
          ? selectedPeriodSlotIds
          : [selected.slotId];

    // Unified combine-range save using editable combineSlotDrafts (works for Class 1, Class 2, and Configure New)
    if (combineBranches) {
      const entriesBySlot: Record<number, LocalAssignment[]> = {};
      for (const sid of targetSlotIds) {
        const draft = combineSlotDrafts[sid] ?? { subjectId: "", customLabel: "", hrmsEmployeeId: "" };
        const specialLabel =
          resolveSpecialSubjectLabel(draft.subjectId) ||
          (draft.subjectId.startsWith("__special__")
            ? draft.subjectId.slice("__special__".length).replace(/^:/, "")
            : null);
        const subject = specialLabel
          ? null
          : combineMergedSubjects.find((s) => String(s.id) === draft.subjectId);
        const fac = planner.faculty.find((f) => f.hrmsEmployeeId === draft.hrmsEmployeeId);

        if (subject || specialLabel || draft.customLabel.trim()) {
          entriesBySlot[sid] = [
            {
              dayOfWeek: dayCode,
              timingSlotId: sid,
              subjectId: subject ? subject.id : null,
              subjectCode: subject ? subject.code : "",
              subjectName: subject ? subject.name : "",
              subjectTypeSnapshot: subject ? (subject.type ?? null) : null,
              entryType: subject
                ? String(subject.type || "").toLowerCase().includes("lab")
                  ? "lab"
                  : "theory"
                : "other",
              hrmsEmployeeId: fac?.hrmsEmployeeId || "",
              facultyName: fac?.name || "",
              roomLabel: "",
              batchLabel: "",
              customLabel: specialLabel || draft.customLabel.trim(),
            },
          ];
        } else {
          entriesBySlot[sid] = [];
        }
      }

      const targetSlotIdSet = new Set(targetSlotIds);
      const nextAssignments = assignments.filter(
        (a) => !(a.dayOfWeek === dayCode && targetSlotIdSet.has(a.timingSlotId)),
      );
      for (const sid of targetSlotIds) {
        for (const item of entriesBySlot[sid] ?? []) {
          nextAssignments.push(item);
        }
      }

      setAssignments(nextAssignments);
      setSelected(null);
      setLabModalOpen(false);
      setError(null);
      await saveDraft(nextAssignments);

      if (activeCombinedTargets.length > 0 && filters.collegeId !== "all") {
        try {
          for (const sid of targetSlotIds) {
            const slotEntries = entriesBySlot[sid] ?? [];
            const res = await apiFetch("/timetables/combine-slot", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                collegeId: Number(filters.collegeId),
                academicYear: filters.academicYear,
                batch:
                  filters.batch !== "all" && filters.batch
                    ? String(filters.batch)
                    : planner?.context?.batch && planner.context.batch !== "—"
                      ? planner.context.batch
                      : "",
                year: filters.year === "all" ? null : Number(filters.year),
                semester: Number(filters.semester),
                dayOfWeek: dayCode,
                timingSlotIds: [sid],
                entries: slotEntries.map((a) => ({
                  dayOfWeek: dayCode,
                  timingSlotId: sid,
                  subjectId: a.subjectId,
                  entryType: a.entryType,
                  hrmsEmployeeId: a.hrmsEmployeeId || null,
                  facultyName: a.facultyName || null,
                  roomLabel: a.roomLabel || null,
                  batchLabel: a.batchLabel || null,
                  customLabel: a.customLabel || null,
                  weeklyRotation: Boolean(a.weeklyRotation),
                  rotationPattern: a.rotationPattern ?? null,
                })),
                targets: activeCombinedTargets.map((t) => ({
                  collegeId: t.collegeId,
                  courseId: t.courseId,
                  branchId: t.branchId,
                  year: t.year,
                  semester: t.semester,
                  section: t.section,
                })),
                sourceBranchId: filters.branchId !== "all" ? Number(filters.branchId) : null,
                sourceSection: filters.section !== "all" ? String(filters.section) : null,
              }),
            });
            if (!res.ok) {
              const errJson = (await res.json().catch(() => ({}))) as { message?: string };
              throw new Error(errJson.message || "Failed to combine slot into selected branches.");
            }
          }
          setInfo(
            `Combined ${targetSlotIds.length} slot(s) into ${activeCombinedTargets.map((t) => `${t.branchName} (${t.section})`).join(", ")}.`,
          );
        } catch (err) {
          setError(
            err instanceof Error
              ? err.message
              : "Failed to combine slots into selected branches.",
          );
        }
      }
      return;
    }

    if (slotAllocations.length === 0) {
      setError("Please add at least one subject or special period allocation.");
      return;
    }

    const newItems: LocalAssignment[] = [];
    for (let i = 0; i < slotAllocations.length; i++) {
      const alloc = slotAllocations[i];
      const bLabel = isSplit ? (alloc.batchLabel.trim() || `Batch ${i + 1}`) : "";

      let assignedStudentIds: number[] | null = null;
      let assignedStudentCount: number | null = null;
      if (isSplit) {
        const sids = Object.entries(studentBatchMap)
          .filter(([_, batch]) => batch === bLabel)
          .map(([id]) => Number(id));
        assignedStudentIds = sids.length > 0 ? sids : null;
        assignedStudentCount = sids.length;
      }

      if (alloc.mode === "special") {
        const customLabel = alloc.customLabel.trim();
        if (!SPECIAL_PERIOD_SUGGESTIONS.some((s) => s.toLowerCase() === customLabel.toLowerCase())) {
          setError(`Period #${i + 1}: Please select Library or Sports.`);
          return;
        }

        newItems.push({
          dayOfWeek: dayCode,
          timingSlotId: selected.slotId,
          subjectId: null,
          subjectCode: "",
          subjectName: "",
          subjectTypeSnapshot: null,
          entryType: "other",
          hrmsEmployeeId: "",
          facultyName: "",
          roomLabel: alloc.roomLabel.trim(),
          batchLabel: bLabel,
          customLabel,
          studentIds: assignedStudentIds,
          studentCount: assignedStudentCount,
          weeklyRotation: isSplit ? weeklyRotation : false,
          rotationPattern: isSplit && weeklyRotation ? rotationPattern.join(",") : null,
        });
      } else {
        const specialLabel = resolveSpecialSubjectLabel(alloc.subjectId);
        const subject = specialLabel
          ? null
          : planner.subjects.find((s) => String(s.id) === alloc.subjectId);
        const faculty = planner.faculty.find((f) => f.hrmsEmployeeId === alloc.hrmsEmployeeId);

        if ((!specialLabel && !subject) || !faculty) {
          setError(`Period #${i + 1}: Both Subject and Faculty are required.`);
          return;
        }

        newItems.push({
          dayOfWeek: dayCode,
          timingSlotId: selected.slotId,
          subjectId: subject ? subject.id : null,
          subjectCode: subject ? subject.code : "",
          subjectName: subject ? subject.name : "",
          subjectTypeSnapshot: subject ? (subject.type ?? null) : null,
          entryType: alloc.entryType,
          hrmsEmployeeId: faculty.hrmsEmployeeId,
          facultyName: faculty.name,
          roomLabel: alloc.roomLabel.trim(),
          batchLabel: bLabel,
          customLabel: specialLabel || "",
          studentIds: assignedStudentIds,
          studentCount: assignedStudentCount,
          weeklyRotation: isSplit ? weeklyRotation : false,
          rotationPattern: isSplit && weeklyRotation ? rotationPattern.join(",") : null,
          reasonCategory: alloc.reasonCategory || null,
          changeRemarks: alloc.changeRemarks || null,
        });
      }
    }

    // Check for duplicate faculty within the same slot
    const assignedFacs = new Set<string>();
    for (const item of newItems) {
      if (item.hrmsEmployeeId) {
        if (assignedFacs.has(item.hrmsEmployeeId)) {
          setError(
            `Faculty "${item.facultyName}" cannot be assigned multiple times in the same slot. Please choose another faculty for parallel batches.`,
          );
          return;
        }
        assignedFacs.add(item.hrmsEmployeeId);
      }
    }

    // Check for duplicate batch labels if multi-allocation
    if (newItems.length > 1) {
      const seenBatches = new Set<string>();
      for (const item of newItems) {
        const bl = item.batchLabel.trim().toLowerCase();
        if (bl) {
          if (seenBatches.has(bl)) {
            setError(
              `Duplicate batch label "${item.batchLabel}". Please specify unique batch labels (e.g., Batch 1, Batch 2) for parallel periods.`,
            );
            return;
          }
          seenBatches.add(bl);
        }
      }
    }

    const combinedBranchNames = new Set(
      combinedTargets.map((t) => {
        const b = masters?.branches?.find((br) => Number(br.id) === Number(t.branchId));
        return (b?.name || t.branchName || "").trim().toLowerCase();
      }),
    );

    // Check cross-class faculty clashes immediately before saving the slot
    for (const item of newItems) {
      if (!item.hrmsEmployeeId || !planner.context?.collegeId) continue;
      for (const sid of targetSlotIds) {
        try {
          const qs = new URLSearchParams({
            hrmsEmployeeId: item.hrmsEmployeeId,
            dayOfWeek: dayCode,
            timingSlotId: String(sid),
            collegeId: String(planner.context.collegeId),
            academicYear: planner.context.academicYear || "",
          });
          if (planner.context.courseId) qs.set("courseId", String(planner.context.courseId));
          if (planner.context.branchId) qs.set("branchId", String(planner.context.branchId));
          if (planner.context.batch) qs.set("batch", planner.context.batch);
          if (planner.context.year != null) qs.set("year", String(planner.context.year));
          if (planner.context.semester != null) qs.set("semester", String(planner.context.semester));
          if (planner.context.section && planner.context.section !== "—") {
            qs.set("section", planner.context.section);
          }
          if (planner.context.planId) qs.set("excludePlanId", String(planner.context.planId));
          const clashRes = await apiFetch(`/timetables/faculty-clash-check?${qs.toString()}`);
          if (clashRes.ok) {
            const clashJson = (await clashRes.json()) as {
              clashes?: Array<{
                branchName: string;
                year: number | null;
                semester: number | null;
                section: string | null;
                subjectName: string;
                startTime: string;
                endTime: string;
              }>;
            };
            const first = (clashJson.clashes ?? []).find((c) => {
              const cBranch = (c.branchName || "").trim().toLowerCase();
              const cSec = (c.section || "").trim().toLowerCase();
              return !combinedTargets.some((t) => {
                const b = masters?.branches?.find((br) => Number(br.id) === Number(t.branchId));
                const tBranch = (b?.name || t.branchName || "").trim().toLowerCase();
                if (tBranch !== cBranch) return false;
                if (t.section === "All") return true;
                return t.section.trim().toLowerCase() === cSec;
              });
            });
            if (first) {
              setError(
                `Cannot assign slot: ${item.facultyName} already has a clash in ${first.branchName}${
                  first.year && first.semester ? ` Y${first.year} S${first.semester}` : ""
                }${first.section ? ` (Sec ${first.section})` : ""} for ${first.subjectName} (${first.startTime}–${first.endTime}).`,
              );
              return;
            }
          }
        } catch {
          // Non-fatal if clash endpoint fails
        }
      }
    }

    const targetSlotIdSet = new Set(targetSlotIds);
    const next = assignments.filter(
      (a) => !(a.dayOfWeek === dayCode && targetSlotIdSet.has(a.timingSlotId)),
    );
    for (const tSlotId of targetSlotIds) {
      for (const item of newItems) {
        next.push({
          ...item,
          timingSlotId: tSlotId,
        });
      }
    }

    setAssignments(next);
    setSelected(null);
    setLabModalOpen(false);
    setError(null);
    await saveDraft(next);

    if (activeCombinedTargets.length > 0 && filters.collegeId !== "all") {
      try {
        const res = await apiFetch("/timetables/combine-slot", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            collegeId: Number(filters.collegeId),
            academicYear: filters.academicYear,
            batch:
              filters.batch !== "all" && filters.batch
                ? String(filters.batch)
                : planner?.context?.batch && planner.context.batch !== "—"
                  ? planner.context.batch
                  : "",
            year: filters.year === "all" ? null : Number(filters.year),
            semester: Number(filters.semester),
            dayOfWeek: dayCode,
            timingSlotIds: targetSlotIds,
            entries: newItems.map((a) => ({
              dayOfWeek: a.dayOfWeek,
              timingSlotId: a.timingSlotId,
              subjectId: a.subjectId,
              entryType: a.entryType,
              hrmsEmployeeId: a.hrmsEmployeeId || null,
              facultyName: a.facultyName || null,
              roomLabel: a.roomLabel || null,
              batchLabel: a.batchLabel || null,
              customLabel: a.customLabel || null,
              weeklyRotation: Boolean(a.weeklyRotation),
              rotationPattern: a.rotationPattern ?? null,
            })),
            targets: activeCombinedTargets.map((t) => ({
              collegeId: t.collegeId,
              courseId: t.courseId,
              branchId: t.branchId,
              year: t.year,
              semester: t.semester,
              section: t.section,
            })),
            sourceBranchId: filters.branchId !== "all" ? Number(filters.branchId) : null,
            sourceSection: filters.section !== "all" ? String(filters.section) : null,
          }),
        });
        if (!res.ok) {
          const errJson = (await res.json().catch(() => ({}))) as { message?: string };
          throw new Error(errJson.message || "Failed to combine slot into selected branches.");
        }
        setInfo(
          `Saved period and combined slot into ${activeCombinedTargets.map((t) => `${t.branchName} (${t.section})`).join(", ")}.`,
        );
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : "Saved current branch, but failed to combine slot into other branches.",
        );
      }
    }
  };

  const clearLocalAssignment = async () => {
    if (!selected) return;
    const prevAssignments = assignments;
    const dayCode = DAY_LABEL_TO_CODE[selected.day] ?? selected.day;
    const targetSlotIds = new Set(
      selectedPeriodSlotIds.length > 0 ? selectedPeriodSlotIds : [selected.slotId],
    );
    const next = assignments.filter(
      (a) => !(a.dayOfWeek === dayCode && targetSlotIds.has(a.timingSlotId)),
    );
    setAssignments(next);
    setSelected(null);
    setLabModalOpen(false);
    setError(null);
    const saved = await saveDraft(next);
    if (!saved) {
      setAssignments(prevAssignments);
    }
  };

  const scopeBody = (overrideAssignments?: LocalAssignment[]) => {
    if (!planner?.context || filters.collegeId === "all") return null;
    const currentAssignments = overrideAssignments ?? assignments;
    return {
      collegeId: Number(filters.collegeId),
      courseId: Number(filters.courseId),
      branchId: Number(filters.branchId),
      academicYear: filters.academicYear,
      batch: filters.batch !== "all" && filters.batch ? String(filters.batch) : (planner?.context?.batch && planner.context.batch !== "—" ? planner.context.batch : ""),
      year: filters.year === "all" ? null : Number(filters.year),
      semester: Number(filters.semester),
      section: filters.section === "all" ? null : filters.section,
      assignments: currentAssignments.map((a) => ({
        dayOfWeek: a.dayOfWeek,
        timingSlotId: a.timingSlotId,
        subjectId: a.subjectId,
        entryType: a.entryType,
        hrmsEmployeeId: a.hrmsEmployeeId || null,
        facultyName: a.facultyName || null,
        roomLabel: a.roomLabel || null,
        batchLabel: a.batchLabel || null,
        customLabel: a.customLabel || null,
        studentIds: a.studentIds && a.studentIds.length > 0 ? a.studentIds : null,
        studentCount:
          typeof a.studentCount === "number"
            ? a.studentCount
            : Array.isArray(a.studentIds) && a.studentIds.length > 0
              ? a.studentIds.length
              : null,
        weeklyRotation: Boolean(a.weeklyRotation),
        rotationPattern: a.rotationPattern ?? null,
        attendanceMandatory: a.attendanceMandatory !== false,
      })),
    };
  };

  const saveDraft = async (
    overrideAssignments?: LocalAssignment[],
    options?: { skipReload?: boolean },
  ): Promise<{ planId?: number; unchanged?: boolean; versionNo?: number } | null> => {
    const body = scopeBody(overrideAssignments);
    if (!body) return null;
    setBusy(true);
    setError(null);
    setInfo(null);
    try {
      const response = await apiFetch(`/timetables/draft`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || "Save draft failed");
      if (data.unchanged) {
        setInfo(
          `Timetable is already published (plan #${data.planId}, version ${data.versionNo ?? "—"}) with no changes.`,
        );
      } else if (viewPublishedOnly) {
        setViewPublishedOnly(false);
      }
      if (!options?.skipReload) {
        await loadPlanner();
      }
      return data;
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Save draft failed";
      setError(msg);
      if (options?.skipReload) {
        throw err;
      }
      return null;
    } finally {
      if (!options?.skipReload) {
        setBusy(false);
      }
    }
  };

  const runReview = async () => {
    setBusy(true);
    setError(null);
    setInfo(null);
    try {
      const draftResult = await saveDraft(undefined, { skipReload: true });
      const planId = draftResult?.planId || planner?.context.planId;
      if (!planId) throw new Error("Save draft first");
      const response = await apiFetch(`/timetables/${planId}/review`, {
        method: "POST",
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || "Review failed");
      const rev = data.review as ReviewPayload;
      setReview(rev);
      if (
        !rev.ok ||
        (rev.facultyClashes && rev.facultyClashes.length > 0) ||
        (rev.sectionClashes && rev.sectionClashes.length > 0) ||
        (rev.unassignedSlots && rev.unassignedSlots.length > 0)
      ) {
        setIsValidationModalOpen(true);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Review failed");
    } finally {
      setBusy(false);
    }
  };

  const handleNoticeTodayOnly = () => {
    setHodNoticeModalOpen(false);
    const q = new URLSearchParams();
    if (filters.collegeId && filters.collegeId !== "all") q.set("collegeId", String(filters.collegeId));
    if (filters.courseId && filters.courseId !== "all") q.set("courseId", String(filters.courseId));
    if (filters.branchId && filters.branchId !== "all") q.set("branchId", String(filters.branchId));
    if (filters.semester && filters.semester !== "all") q.set("semester", String(filters.semester));
    if (filters.section && filters.section !== "all") q.set("section", String(filters.section));
    if (filters.batch && filters.batch !== "all") q.set("batch", String(filters.batch));
    if (filters.academicYear) q.set("academicYear", String(filters.academicYear));
    router.push(`/today-timetable?${q.toString()}`);
  };

  const handleNoticeMasterTimetable = () => {
    setHodNoticeModalOpen(false);
    setModalActionType("request_principal");
    const firstShift = detectedFacultyChanges[0];
    setFacultyChangeCategory(firstShift?.reasonCategory || "");
    setFacultyChangeRemarks(firstShift?.changeRemarks || "");
    setRequestPrincipalModalOpen(true);
  };

  const handleSubmitRequestToPrincipal = async () => {
    if (!planner?.context.planId) return;
    if (detectedFacultyChanges.length > 0) {
      if (!facultyChangeCategory) {
        setError("Please select the mandatory reason category for shifting faculty.");
        return;
      }
      if (!facultyChangeRemarks.trim()) {
        setError("Please enter detailed remarks explaining why the faculty is being shifted.");
        return;
      }
    } else {
      if (!facultyChangeRemarks.trim()) {
        setError("Please enter remarks explaining this master timetable modification.");
        return;
      }
    }
    setSubmittingRequest(true);
    setError(null);
    try {
      const draftResult = await saveDraft(undefined, { skipReload: true });
      const planId = draftResult?.planId || planner.context.planId;

      const summaryText = detectedFacultyChanges.length > 0
        ? detectedFacultyChanges
            .map((c) => `${c.day} ${c.slotLabel}: Faculty (${c.previousFaculty} → ${c.newFaculty}) [${c.subjectName}]`)
            .join("; ")
        : facultyChangeRemarks.trim();

      const res = await apiFetch("/timetable-requests", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          planId,
          reasonCategory: facultyChangeCategory || (detectedFacultyChanges.length > 0 ? "faculty_change" : "other"),
          remarks: facultyChangeRemarks.trim(),
          proposedChangesSummary: summaryText,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || "Failed to submit request");

      setRequestPrincipalModalOpen(false);
      setFacultyChangeCategory("");
      setFacultyChangeRemarks("");
      setRequestSuccessNotice(
        "Master timetable edit request submitted to the Principal successfully. You can track approval status in Time Table Requests."
      );
      setInfo("Request submitted to Principal for approval.");
      await loadPlanner();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to submit timetable request");
    } finally {
      setSubmittingRequest(false);
    }
  };

  const executeDirectPublish = async (reasonCategory?: string, remarks?: string) => {
    setBusy(true);
    setError(null);
    setInfo(null);
    try {
      // Fast draft save without redundant planner reload
      const draftResult = await saveDraft(undefined, { skipReload: true });
      const planId = draftResult?.planId || planner?.context.planId;
      if (!planId) throw new Error("No draft plan to publish");

      // Call publish with reason category & detailed remarks
      const response = await apiFetch(`/timetables/${planId}/publish`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          reasonCategory: reasonCategory || undefined,
          remarks: remarks || undefined,
        }),
      });
      const data = await response.json();
      if (!response.ok) {
        if (data.review) {
          setReview(data.review as ReviewPayload);
          setIsValidationModalOpen(true);
        }
        throw new Error(data.message || "Publish failed");
      }
      setReview(data.review as ReviewPayload);
      setIsValidationModalOpen(false);
      setRequestPrincipalModalOpen(false);
      setFacultyChangeCategory("");
      setFacultyChangeRemarks("");
      const pubVer = data.versionNo ?? (planner?.context.versionNo ? planner.context.versionNo + 1 : 1);
      setPublishSuccessInfo({
        planId: Number(planId),
        versionNo: Number(pubVer),
        collegeName: selectedCollege?.name || planner?.context?.college,
        courseName: selectedCourse?.name,
        branchName: selectedBranch?.name || planner?.context?.branch,
        year: filters.year !== "all" ? filters.year : planner?.context?.year,
        semester: filters.semester !== "all" ? filters.semester : planner?.context?.semester,
        section: filters.section,
        batch: filters.batch !== "all" ? filters.batch : planner?.context?.batch,
        academicYear: filters.academicYear || planner?.context?.academicYear,
        slotsCount: assignments.filter((a) => a.subjectId || a.customLabel).length,
        facultyCount: assignedFacultySummary.facultyCount,
      });
      setInfo(`Timetable plan #${planId} published successfully (Version ${pubVer}).`);
      await loadPlanner();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Publish failed");
    } finally {
      setBusy(false);
    }
  };

  const publish = async () => {
    // If master timetable is already published ("second time"):
    // HODs must request Principal approval! Show prompt notice.
    if (!isApprover && isAlreadyPublished) {
      setHodNoticeModalOpen(true);
      return;
    }

    if (publishBlocked) {
      setInfo(
        `This timetable is already published (plan #${planner?.context.planId ?? "—"}, version ${planner?.context.versionNo ?? "—"}). Edit a period before publishing again.`,
      );
      return;
    }

    // 1. Instant client-side check for unassigned class slots (0 ms response time)
    if (planner?.days && planner?.slotsByDay) {
      const isAssigned = (a: LocalAssignment) => {
        if ((a.customLabel ?? "").trim()) return true;
        return Boolean(a.subjectId && (a.hrmsEmployeeId || a.facultyName));
      };

      const clientUnassigned: string[] = [];
      for (const day of planner.days) {
        const daySlots = (planner.slotsByDay[day] ?? []).filter((s) => !isNonClassTimingSlot(s));
        const dayCode = (DAY_LABEL_TO_CODE[day] ?? day).toUpperCase();
        for (const slot of daySlots) {
          const hasAssignment = assignments.some(
            (a) =>
              (DAY_LABEL_TO_CODE[a.dayOfWeek] ?? a.dayOfWeek).toUpperCase() === dayCode &&
              a.timingSlotId === slot.id &&
              isAssigned(a),
          );
          if (!hasAssignment) {
            clientUnassigned.push(
              `${day} ${timingSlotDisplayLabel(slot)} (${String(slot.startTime).slice(0, 5)}-${String(slot.endTime).slice(0, 5)})`,
            );
          }
        }
      }

      if (clientUnassigned.length > 0) {
        const clientReview: ReviewPayload = {
          ok: false,
          assignedCount: assignments.length,
          unassignedSlots: clientUnassigned,
          sectionClashes: [],
          facultyClashes: [],
          facultyClashDetails: [],
          roomClashes: [],
          warnings: [],
          message: `Cannot publish: ${clientUnassigned.length} period slot(s) are unassigned or missing faculty. Please assign all class periods before publishing.`,
        };
        setReview(clientReview);
        setIsValidationModalOpen(true);
        setError("Publish blocked: timetable has unassigned hours");
        return;
      }
    }

    if (specialSlotConflicts.length > 0) {
      const conflictItems = specialSlotConflicts.map(
        (c) => `${c.day} ${c.slotLabel}: ${c.reason}`,
      );
      setReview({
        ok: false,
        assignedCount: assignments.length,
        unassignedSlots: conflictItems,
        sectionClashes: [],
        facultyClashes: [],
        facultyClashDetails: [],
        roomClashes: [],
        warnings: conflictItems,
        message: `Cannot publish: ${specialSlotConflicts.length} period slot(s) have invalid or legacy special entries. Update them to Library/Sports (no faculty) or a Subject / Aptitude / Soft Skills (with faculty).`,
      });
      setIsValidationModalOpen(true);
      setError(`Publish blocked: ${specialSlotConflicts.length} special period conflict(s) require attention.`);
      return;
    }

    // 2. ONLY prompt modal if there are ACTUAL faculty shifts from one teacher to another!
    // If empty slots were filled or subjects were configured (detectedFacultyChanges.length === 0):
    // Publish directly with zero prompts!
    if (detectedFacultyChanges.length > 0) {
      setModalActionType("direct_publish");
      const firstShift = detectedFacultyChanges[0];
      setFacultyChangeCategory(firstShift?.reasonCategory || "");
      setFacultyChangeRemarks(firstShift?.changeRemarks || "");
      setRequestPrincipalModalOpen(true);
      return;
    }

    await executeDirectPublish();
  };

  const handleForcePublish = async () => {
    const planId = planner?.context.planId;
    if (!planId) return;
    setBusy(true);
    setError(null);
    try {
      const response = await apiFetch(`/timetables/${planId}/publish`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ force: true }),
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.message || "Publish override failed");
      }
      setIsValidationModalOpen(false);
      const pubVer = data.versionNo ?? (planner?.context.versionNo ? planner.context.versionNo + 1 : 1);
      setPublishSuccessInfo({
        planId: Number(planId),
        versionNo: Number(pubVer),
        collegeName: selectedCollege?.name || planner?.context?.college,
        courseName: selectedCourse?.name,
        branchName: selectedBranch?.name || planner?.context?.branch,
        year: filters.year !== "all" ? filters.year : planner?.context?.year,
        semester: filters.semester !== "all" ? filters.semester : planner?.context?.semester,
        section: filters.section,
        batch: filters.batch !== "all" ? filters.batch : planner?.context?.batch,
        academicYear: filters.academicYear || planner?.context?.academicYear,
        slotsCount: assignments.filter((a) => a.subjectId || a.customLabel).length,
        facultyCount: assignedFacultySummary.facultyCount,
      });
      setInfo(`Timetable plan #${planId} published successfully (Version ${pubVer}).`);
      await loadPlanner();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Publish override failed");
    } finally {
      setBusy(false);
    }
  };

  const assignedFacultySummary = useMemo(() => {
    const set = new Set<string>();
    let assignedSlots = 0;
    for (const a of assignments) {
      if (a.hrmsEmployeeId || a.facultyName) {
        set.add(a.hrmsEmployeeId || a.facultyName);
        assignedSlots++;
      }
    }
    return {
      facultyCount: set.size,
      assignedSlots,
    };
  }, [assignments]);

  const missingLabel = !filtersComplete
    ? "Select College, Course, Branch, Semester" +
    (needsSection ? ", and Section" : "") +
    " to open the timetable."
    : null;

  const headerSlots = useMemo(() => {
    if (!planner?.days?.length) return [];
    // Use Monday (or first day) class+break structure for column headers when days share labels;
    // otherwise show union of labels from first day only for compact display.
    const firstDay = planner.days[0];
    return planner.slotsByDay?.[firstDay] ?? [];
  }, [planner]);

  const selectedSlotMeta = useMemo(() => {
    if (!selected || !planner) return null;
    const daySlots = planner.slotsByDay?.[selected.day] ?? [];
    return daySlots.find((s) => s.id === selected.slotId) ?? null;
  }, [selected, planner]);

  const assignableClassSlots: AssignableSlot[] = useMemo(() => {
    if (!selected || !planner) return [];
    const daySlots = planner.slotsByDay?.[selected.day] ?? [];
    return daySlots
      .filter((s) => !isNonClassTimingSlot(s))
      .map((s) => ({
        id: s.id,
        label: timingSlotDisplayLabel(s),
        startTime: s.startTime,
        endTime: s.endTime,
      }));
  }, [selected, planner]);

  const existingSlotsSummary: ExistingSlotSummary[] = useMemo(() => {
    if (!selected) return [];
    const dayCode = DAY_LABEL_TO_CODE[selected.day] ?? selected.day;
    const summaries: ExistingSlotSummary[] = [];
    for (const slot of assignableClassSlots) {
      const items = assignmentsBySlot.get(`${dayCode}:${slot.id}`) ?? [];
      if (items.length > 0) {
        summaries.push({
          slotId: slot.id,
          subjectName: items[0].subjectName,
          subjectCode: items[0].subjectCode,
          facultyName: items[0].facultyName,
          customLabel: items[0].customLabel,
        });
      }
    }
    return summaries;
  }, [selected, assignableClassSlots, assignmentsBySlot]);

  const selectedPeriodLabels = useMemo(() => {
    if (!selectedPeriodSlotIds.length) return [];
    return assignableClassSlots
      .filter((s) => selectedPeriodSlotIds.includes(s.id))
      .map((s) => s.label);
  }, [assignableClassSlots, selectedPeriodSlotIds]);

  const uniqueAllocations = useMemo(() => {
    if (!planner?.days?.length) return [];
    const slotDurationMinutes = (startTime?: string | null, endTime?: string | null): number => {
      const parseMins = (t?: string | null) => {
        if (!t) return null;
        const parts = t.trim().split(":");
        if (parts.length < 2) return null;
        const hh = Number(parts[0]);
        const mm = Number(parts[1]);
        return Number.isFinite(hh) && Number.isFinite(mm) ? hh * 60 + mm : null;
      };
      const s = parseMins(startTime);
      const e = parseMins(endTime);
      if (s != null && e != null && e > s) return e - s;
      return 50;
    };

    const subjectCreditsById = new Map<number, number | null>();
    const subjectCreditsByCode = new Map<string, number | null>();
    for (const s of planner.subjects ?? []) {
      const c = s.credits != null ? Number(s.credits) : null;
      subjectCreditsById.set(s.id, c);
      if (s.code) subjectCreditsByCode.set(s.code.trim().toLowerCase(), c);
    }

    type AllocAccum = {
      subjectId: number | null;
      subjectCode: string;
      subjectName: string;
      credits: number | null;
      facultyName: string;
      roomLabel: string;
      batchLabel: string;
      customLabel: string;
      weeklyRotation: boolean;
      rotationPattern?: string | null;
      attendanceMandatory: boolean;
      weeklySlots: number;
      weeklyMinutes: number;
      dayCounts: Record<string, number>;
      dayMinutes: Record<string, number>;
      slotLabelsByDay: Record<string, string[]>;
    };
    const map = new Map<string, AllocAccum>();

    const recordAlloc = (
      key: string,
      dayCode: string,
      slotLabel: string,
      slotMins: number,
      base: Omit<AllocAccum, "weeklySlots" | "weeklyMinutes" | "dayCounts" | "dayMinutes" | "slotLabelsByDay">,
    ) => {
      const normalizedDay = dayCode.toUpperCase() === "THU" ? "THUR" : dayCode.toUpperCase();
      const existing = map.get(key);
      if (existing) {
        existing.weeklySlots += 1;
        existing.weeklyMinutes += slotMins;
        existing.dayCounts[normalizedDay] = (existing.dayCounts[normalizedDay] ?? 0) + 1;
        existing.dayMinutes[normalizedDay] = (existing.dayMinutes[normalizedDay] ?? 0) + slotMins;
        if (!base.attendanceMandatory) {
          existing.attendanceMandatory = false;
        }
        if (slotLabel) {
          existing.slotLabelsByDay[normalizedDay] = [
            ...(existing.slotLabelsByDay[normalizedDay] ?? []),
            slotLabel,
          ];
        }
      } else {
        map.set(key, {
          ...base,
          weeklySlots: 1,
          weeklyMinutes: slotMins,
          dayCounts: { [normalizedDay]: 1 },
          dayMinutes: { [normalizedDay]: slotMins },
          slotLabelsByDay: slotLabel ? { [normalizedDay]: [slotLabel] } : {},
        });
      }
    };

    const resolveCredits = (subjectId?: number | null, subjectCode?: string | null): number | null => {
      if (subjectId != null && subjectCreditsById.has(subjectId)) {
        return subjectCreditsById.get(subjectId) ?? null;
      }
      if (subjectCode && subjectCreditsByCode.has(subjectCode.trim().toLowerCase())) {
        return subjectCreditsByCode.get(subjectCode.trim().toLowerCase()) ?? null;
      }
      return null;
    };

    for (const day of planner.days) {
      const daySlots = planner.slotsByDay?.[day] ?? [];
      const dayCode = DAY_LABEL_TO_CODE[day] ?? day;
      for (const slot of daySlots) {
        if (isNonClassTimingSlot(slot)) continue;
        const slotMins = slotDurationMinutes(slot.startTime, slot.endTime);
        const cell = planner.grid[day]?.[slot.id];
        const locals = assignmentsBySlot.get(`${dayCode}:${slot.id}`) ?? [];

        if (locals.length > 0) {
          for (const local of locals) {
            if (local.customLabel) {
              const key = `custom:${local.customLabel.trim().toLowerCase()}:${local.batchLabel.trim().toLowerCase()}`;
              recordAlloc(key, dayCode, slot.label, slotMins, {
                subjectId: null,
                subjectCode: "—",
                subjectName: local.customLabel,
                credits: null,
                facultyName: local.facultyName || "—",
                roomLabel: local.roomLabel || "—",
                batchLabel: local.batchLabel || "",
                customLabel: local.customLabel,
                weeklyRotation: Boolean(local.weeklyRotation),
                rotationPattern: local.rotationPattern ?? null,
                attendanceMandatory: local.attendanceMandatory !== false,
              });
            } else if (local.subjectName || local.subjectCode) {
              const key = `${local.subjectCode || local.subjectId}:${local.facultyName || ""}:${local.batchLabel.trim().toLowerCase()}`;
              recordAlloc(key, dayCode, slot.label, slotMins, {
                subjectId: local.subjectId ?? null,
                subjectCode: local.subjectCode || "—",
                subjectName: local.subjectName || "Subject",
                credits: resolveCredits(local.subjectId, local.subjectCode),
                facultyName: local.facultyName || "Unassigned",
                roomLabel: local.roomLabel || "—",
                batchLabel: local.batchLabel || "",
                customLabel: "",
                weeklyRotation: Boolean(local.weeklyRotation),
                rotationPattern: local.rotationPattern ?? null,
                attendanceMandatory: local.attendanceMandatory !== false,
              });
            }
          }
        } else if (cell?.entries?.length) {
          for (const entry of cell.entries) {
            if (entry.customLabel) {
              const key = `custom:${entry.customLabel.trim().toLowerCase()}:${(entry.batchLabel ?? "").trim().toLowerCase()}`;
              recordAlloc(key, dayCode, slot.label, slotMins, {
                subjectId: null,
                subjectCode: "—",
                subjectName: entry.customLabel,
                credits: null,
                facultyName: entry.facultyName || "—",
                roomLabel: entry.roomLabel || "—",
                batchLabel: entry.batchLabel || "",
                customLabel: entry.customLabel,
                weeklyRotation: Boolean(entry.weeklyRotation),
                rotationPattern: entry.rotationPattern ?? null,
                attendanceMandatory: entry.attendanceMandatory !== false,
              });
            } else if (entry.subjectName || entry.subjectCode) {
              const key = `${entry.subjectCode || entry.subjectId}:${entry.facultyName || ""}:${(entry.batchLabel ?? "").trim().toLowerCase()}`;
              recordAlloc(key, dayCode, slot.label, slotMins, {
                subjectId: entry.subjectId ?? null,
                subjectCode: entry.subjectCode || "—",
                subjectName: entry.subjectName || "Subject",
                credits: resolveCredits(entry.subjectId, entry.subjectCode),
                facultyName: entry.facultyName || "Unassigned",
                roomLabel: entry.roomLabel || "—",
                batchLabel: entry.batchLabel || "",
                customLabel: "",
                weeklyRotation: Boolean(entry.weeklyRotation),
                rotationPattern: entry.rotationPattern ?? null,
                attendanceMandatory: entry.attendanceMandatory !== false,
              });
            }
          }
        } else if (cell?.entry) {
          const entry = cell.entry;
          if (entry.customLabel) {
            const key = `custom:${entry.customLabel.trim().toLowerCase()}:${(entry.batchLabel ?? "").trim().toLowerCase()}`;
            recordAlloc(key, dayCode, slot.label, slotMins, {
              subjectId: null,
              subjectCode: "—",
              subjectName: entry.customLabel,
              credits: null,
              facultyName: entry.facultyName || "—",
              roomLabel: entry.roomLabel || "—",
              batchLabel: entry.batchLabel || "",
              customLabel: entry.customLabel,
              weeklyRotation: Boolean(entry.weeklyRotation),
              rotationPattern: entry.rotationPattern ?? null,
              attendanceMandatory: entry.attendanceMandatory !== false,
            });
          } else if (entry.subjectName || entry.subjectCode) {
            const key = `${entry.subjectCode || entry.subjectId}:${entry.facultyName || ""}:${(entry.batchLabel ?? "").trim().toLowerCase()}`;
            recordAlloc(key, dayCode, slot.label, slotMins, {
              subjectId: entry.subjectId ?? null,
              subjectCode: entry.subjectCode || "—",
              subjectName: entry.subjectName || "Subject",
              credits: resolveCredits(entry.subjectId, entry.subjectCode),
              facultyName: entry.facultyName || "Unassigned",
              roomLabel: entry.roomLabel || "—",
              batchLabel: entry.batchLabel || "",
              customLabel: "",
              weeklyRotation: Boolean(entry.weeklyRotation),
              rotationPattern: entry.rotationPattern ?? null,
              attendanceMandatory: entry.attendanceMandatory !== false,
            });
          }
        }
      }
    }

    const startIso = planner.semesterDates?.startDate ?? null;
    const endIso = planner.semesterDates?.endDate ?? null;
    const hasSemDates = Boolean(startIso && endIso && startIso <= endIso);
    const jsDayToCode: Record<number, string> = {
      1: "MON",
      2: "TUE",
      3: "WED",
      4: "THUR",
      5: "FRI",
      6: "SAT",
    };

    const list = Array.from(map.values()).map((alloc) => {
      let totalAssignedSlots = alloc.weeklySlots * 16;
      let totalAssignedMinutes = alloc.weeklyMinutes * 16;
      let isEstimated = true;
      if (hasSemDates && startIso && endIso) {
        const cur = new Date(`${startIso}T00:00:00Z`);
        const end = new Date(`${endIso}T00:00:00Z`);
        if (!Number.isNaN(cur.getTime()) && !Number.isNaN(end.getTime())) {
          let total = 0;
          let totalMins = 0;
          while (cur <= end) {
            const utcDay = cur.getUTCDay();
            if (utcDay !== 0) {
              const code = jsDayToCode[utcDay];
              if (code) {
                total += alloc.dayCounts[code] ?? 0;
                totalMins += alloc.dayMinutes[code] ?? 0;
              }
            }
            cur.setUTCDate(cur.getUTCDate() + 1);
          }
          totalAssignedSlots = total;
          totalAssignedMinutes = totalMins;
          isEstimated = false;
        }
      }
      const totalAssignedHours = Math.round((totalAssignedMinutes / 60) * 10) / 10;
      return {
        ...alloc,
        totalAssignedSlots,
        totalAssignedMinutes,
        totalAssignedHours,
        isEstimated,
      };
    });

    return list.sort((a, b) => a.subjectName.localeCompare(b.subjectName));
  }, [planner, assignmentsBySlot]);

  const allocationTotals = useMemo(() => {
    return uniqueAllocations.reduce(
      (acc, a) => ({
        weeklySlots: acc.weeklySlots + a.weeklySlots,
        totalAssignedSlots: acc.totalAssignedSlots + a.totalAssignedSlots,
        totalAssignedMinutes: acc.totalAssignedMinutes + a.totalAssignedMinutes,
      }),
      { weeklySlots: 0, totalAssignedSlots: 0, totalAssignedMinutes: 0 },
    );
  }, [uniqueAllocations]);

  const handleToggleAttendanceMandatory = async (
    alloc: (typeof uniqueAllocations)[number],
    nextChecked: boolean,
  ) => {
    const matchesAlloc = (item: {
      subjectId?: number | null;
      subjectCode?: string | null;
      customLabel?: string | null;
      batchLabel?: string | null;
    }) => {
      const sameBatch =
        !alloc.batchLabel ||
        (item.batchLabel ?? "").trim().toLowerCase() === alloc.batchLabel.trim().toLowerCase();
      if (!sameBatch) return false;
      if (alloc.customLabel) {
        return (item.customLabel ?? "").trim().toLowerCase() === alloc.customLabel.trim().toLowerCase();
      }
      if (alloc.subjectId != null && item.subjectId != null) {
        return Number(item.subjectId) === Number(alloc.subjectId);
      }
      return (item.subjectCode ?? "").trim().toLowerCase() === alloc.subjectCode.trim().toLowerCase();
    };

    setAssignments((prev) =>
      prev.map((a) => (matchesAlloc(a) ? { ...a, attendanceMandatory: nextChecked } : a)),
    );
    setPlanner((prev) => {
      if (!prev) return prev;
      const nextGrid: typeof prev.grid = {};
      for (const [day, slots] of Object.entries(prev.grid)) {
        const nextDay: typeof slots = {};
        for (const [slotId, cell] of Object.entries(slots)) {
          nextDay[Number(slotId)] = {
            ...cell,
            entry: cell.entry && matchesAlloc(cell.entry)
              ? { ...cell.entry, attendanceMandatory: nextChecked }
              : cell.entry,
            entries: cell.entries
              ? cell.entries.map((e) =>
                  matchesAlloc(e) ? { ...e, attendanceMandatory: nextChecked } : e,
                )
              : cell.entries,
          };
        }
        nextGrid[day] = nextDay;
      }
      return { ...prev, grid: nextGrid };
    });

    if (planner?.context?.planId) {
      try {
        const res = await apiFetch(
          `/timetables/plans/${planner.context.planId}/attendance-mandatory`,
          {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              subjectId: alloc.subjectId,
              subjectCode: alloc.subjectCode,
              customLabel: alloc.customLabel || null,
              batchLabel: alloc.batchLabel || null,
              attendanceMandatory: nextChecked,
            }),
          },
        );
        if (!res.ok) {
          const err = await res.json().catch(() => ({}));
          setError(err.message || "Failed to update attendance mandatory setting.");
        }
      } catch {
        setError("Failed to update attendance mandatory setting.");
      }
    }
  };

  const fieldClass =
    "h-10 w-full rounded-lg border border-border bg-white px-3 text-sm text-navy-900 outline-none transition-colors focus:border-navy-700 focus:ring-2 focus:ring-navy-900/10";

  return (
    <div>
      {!embedded && (planner?.ready || filtersComplete) ? (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div className="hidden print:hidden">
            <h1 className="text-[28px] font-bold leading-tight text-navy-900">
              Master Timetable
            </h1>
          </div>
          <div className="flex flex-wrap items-center gap-2 print:hidden">
            {timingContextReady && canConfigureTimings ? (
              <Button
                variant="secondary"
                disabled={busy}
                onClick={() => setTimingsOpen(true)}
                className="print:hidden"
              >
                {planner?.missingTiming || !planner?.timing
                  ? "Configure Timings"
                  : "Edit Timings"}
              </Button>
            ) : null}
            <Button
              variant="secondary"
              disabled={!planner?.ready || busy}
              onClick={() => window.print()}
              className="print:hidden"
            >
              <Printer className="mr-2 h-4 w-4" /> Download PDF
            </Button>
            {canEdit ? (
              <Button variant="secondary" disabled={!planner?.ready || busy} onClick={() => void saveDraft()} className="print:hidden">
                Save Draft
              </Button>
            ) : null}
            {canEdit ? (
              <Button variant="secondary" disabled={!planner?.ready || busy} onClick={() => void runReview()} className="print:hidden">
                Review
              </Button>
            ) : null}
            {canEdit ? (
              <Button
                variant="secondary"
                disabled={!planner?.ready || busy}
                onClick={() => setCombineOpen(true)}
                className="print:hidden border-indigo-200 bg-indigo-50/70 text-indigo-700 hover:bg-indigo-100 hover:text-indigo-900"
                title="Combine and duplicate timetable across sections"
              >
                <Layers className="mr-1.5 h-4 w-4 text-indigo-600" /> Combine Sections
              </Button>
            ) : null}
            <Button
              variant="secondary"
              disabled={!planner?.ready}
              onClick={() => setFacultySlotsModalOpen(true)}
              className="print:hidden border-sky-300 bg-sky-50 text-sky-800 hover:bg-sky-100 hover:text-sky-950 font-semibold"
              title="View faculty list and clear weekly hour counts for this timetable"
            >
              <Users className="mr-1.5 h-4 w-4 text-sky-600" /> Faculty Weekly Hours
            </Button>
            <Button
              variant="secondary"
              onClick={() =>
                setFilters({
                  collegeId: "all",
                  courseId: "all",
                  branchId: "all",
                  batch: "all",
                  year: "all",
                  section: "all",
                })
              }
              className="print:hidden border-slate-300 text-slate-700 hover:text-navy-900"
              title="Return to Master Overview of all colleges"
            >
              <Building2 className="mr-1.5 h-4 w-4 text-slate-500" /> All Colleges Overview
            </Button>
            {canTriggerPublish ? (
              <Button
                disabled={!planner?.ready || busy || (isApprover && publishBlocked)}
                onClick={() => void publish()}
                className={cn(
                  "print:hidden",
                  !isApprover && isAlreadyPublished && "bg-amber-600 hover:bg-amber-700 text-white font-semibold"
                )}
                title={
                  !isApprover && isAlreadyPublished
                    ? "Timetable already published. Click to choose Today Edits or Master Timetable change request."
                    : "Publish timetable"
                }
              >
                {!isApprover && isAlreadyPublished ? "Publish / Request Edit" : "Publish"}
              </Button>
            ) : null}
          </div>
        </div>
      ) : null}

      {requestSuccessNotice ? (
        <div className="mb-4 rounded-lg border border-emerald-300 bg-emerald-50 p-4 text-sm font-medium text-emerald-800 shadow-sm flex items-center justify-between print:hidden">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-5 w-5 text-emerald-600 flex-shrink-0" />
            <span>{requestSuccessNotice}</span>
          </div>
          <div className="flex items-center gap-2">
            <Link href="/timetable-requests">
              <Button size="sm" variant="secondary" className="border-emerald-300 text-emerald-800 hover:bg-emerald-100">
                View Requests <ExternalLink className="ml-1 h-3 w-3" />
              </Button>
            </Link>
            <button
              onClick={() => setRequestSuccessNotice(null)}
              className="text-emerald-700 hover:text-emerald-900 font-bold ml-2"
            >
              ×
            </button>
          </div>
        </div>
      ) : null}

      {!embedded ? (
        <div className="mb-4 print:hidden">
          <AcademicFilterBar title="Page filters" />
        </div>
      ) : null}

      {loading ? (
        <div className="mb-6">
          <TimetablePlannerSkeleton />
        </div>
      ) : !filtersComplete ? (
        <div className="mb-6">
          <CollegeTimetablesOverview
            academicYear={filters.academicYear}
            selectedCollegeId={filters.collegeId}
            courseId={filters.courseId}
            branchId={filters.branchId}
            batch={filters.batch}
            year={filters.year}
            semester={filters.semester}
            section={filters.section}
            onSelectCollege={(collegeId) => {
              setFilters({ collegeId });
            }}
            onSelectClass={(cls) => {
              setFilters({
                collegeId: cls.collegeId,
                courseId: cls.courseId,
                branchId: cls.branchId,
                batch: cls.batch,
                year: cls.year,
                semester: cls.semester,
                section: cls.section,
              });
            }}
          />
        </div>
      ) : null}

      {error ? (
        <Card className="mb-4 print:hidden">
          <p className="text-sm text-critical">{error}</p>
        </Card>
      ) : null}

      {info ? (
        <Card className="mb-4 border-brand-200 bg-brand-50/40 print:hidden">
          <p className="text-sm text-navy-900">{info}</p>
        </Card>
      ) : null}

      {publishBlocked ? (
        <Card className="mb-4 border-emerald-200 bg-emerald-50 print:hidden">
          <p className="text-sm font-medium text-navy-900">Timetable already published</p>
          <p className="mt-1 text-sm text-slate-700">
            Plan #{planner?.context.planId ?? "—"}
            {planner?.context.versionNo ? ` · version ${planner.context.versionNo}` : ""} is live.
            Make changes to a period before publishing again.
          </p>
        </Card>
      ) : null}

      {specialSlotConflicts.length > 0 ? (
        <Card className="mb-4 border-amber-300 bg-amber-50/90 print:hidden">
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="h-5 w-5 text-amber-600 shrink-0 mt-0.5" />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-bold text-amber-950">
                Attention Required: {specialSlotConflicts.length} Special Period Conflict
                {specialSlotConflicts.length === 1 ? "" : "s"} (Publish Blocked)
              </p>
              <p className="mt-0.5 text-xs text-amber-900">
                Update highlighted slots to <strong>Library / Sports</strong> (no faculty) or to a{" "}
                <strong>Subject / Aptitude / Soft Skills</strong> (with faculty) before publishing:
              </p>
              <ul className="mt-1.5 list-disc pl-4 text-xs text-amber-900 space-y-0.5">
                {specialSlotConflicts.slice(0, 6).map((c, idx) => (
                  <li key={`${c.day}-${c.slotId}-${idx}`}>
                    <strong>{c.day} {c.slotLabel}:</strong> {c.reason}
                  </li>
                ))}
                {specialSlotConflicts.length > 6 ? (
                  <li className="font-semibold">
                    ...and {specialSlotConflicts.length - 6} more highlighted slot(s) below.
                  </li>
                ) : null}
              </ul>
            </div>
          </div>
        </Card>
      ) : null}

      {planner?.isCourseExcluded ? (
        <Card className="mb-4 border-amber-300 bg-amber-50/80 p-5 shadow-sm print:hidden">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-100 text-amber-700">
              <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
              </svg>
            </div>
            <div className="flex-1">
              <h3 className="text-base font-bold text-slate-900">Course Excluded from Timetable Configuration</h3>
              <p className="mt-1 text-sm text-slate-600">
                {planner.message || "This course is excluded from timetable planning in Settings. Timetables are not scheduled or configured for this course."}
              </p>
              <div className="mt-3 flex items-center gap-3">
                <Link
                  href="/settings/course-exclusions"
                  className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300 bg-white px-3 py-1.5 text-xs font-semibold text-amber-800 shadow-sm hover:bg-amber-50"
                >
                  Manage Course Exclusions in Settings &rarr;
                </Link>
              </div>
            </div>
          </div>
        </Card>
      ) : null}

      {planner?.missingTiming ? (
        <Card className="mb-4 border-warning/40 bg-amber-50 print:hidden">
          <h3 className="font-semibold text-navy-900">No timing configured</h3>
          <p className="mt-2 text-sm text-slate-700">
            {planner.message ||
              "Configure the college timing schedule for this academic year and semester before creating the timetable."}
          </p>
          {timingContextReady ? (
            <div className="mt-3">
              <Button onClick={() => setTimingsOpen(true)}>Configure Timings</Button>
            </div>
          ) : null}
        </Card>
      ) : null}

      {planner?.ready ? (
        <>
          <Card className="mb-4 flex flex-wrap items-center justify-between gap-3 print:mb-2 print:p-2 print:text-center print:block print:w-full">
            <div className="print:w-full print:text-center">
              <h3 className="text-base font-bold text-navy-900 print:text-[14px]">
                {planner.context.college}
              </h3>
              <p className="mt-0.5 text-sm font-bold text-navy-900 print:text-[11px]">
                {planner.context.academicYear} • Semester {planner.context.semester}
                {" • "}
                Timing: {planner.context.timingTemplateName}
                {" • "}
                {planner.context.course} / {planner.context.branch}
                {planner.context.hasSections ? ` • Section ${planner.context.section}` : ""}
                {planner.context.batch && planner.context.batch !== "—"
                  ? ` • Batch ${planner.context.batch}`
                  : ""}
                {planner.context.year ? ` • Year ${planner.context.year}` : ""}
                {" • "}
                {planner.context.studentCount.toLocaleString()} students
              </p>
              {/* Class Teacher Display in Print & Screen */}
              <p className="hidden print:block mt-0.5 text-xs font-bold text-navy-900 print:text-[11px]">
                Class Teacher:{" "}
                <span className="font-semibold text-slate-800">
                  {classTeacher
                    ? `${classTeacher.facultyName} (${classTeacher.departmentName || classTeacher.hrmsEmployeeId})`
                    : "Not Assigned"}
                </span>
              </p>
              <div className="mt-2.5 pt-2 border-t border-slate-200 flex flex-wrap items-center gap-2 print:hidden">
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Class Teacher:
                </span>
                <button
                  type="button"
                  onClick={() => setFacultySlotsModalOpen(true)}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-sky-50 border border-sky-200 text-xs text-sky-800 font-medium hover:bg-sky-100 hover:text-sky-900 transition-colors cursor-pointer"
                  title="Click to view faculty weekly hour counts breakdown"
                >
                  <Users className="h-3.5 w-3.5 text-sky-600" />
                  <span className="font-semibold">{assignedFacultySummary.facultyCount} Faculty Assigned</span>
                  <span className="text-sky-600 font-medium">({assignedFacultySummary.assignedSlots} hrs/wk)</span>
                </button>
                {classTeacher ? (
                  <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-md bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 font-medium">
                    <UserCheck className="h-3.5 w-3.5 text-emerald-600" />
                    <span className="font-semibold text-navy-900">{classTeacher.facultyName}</span>
                    <span className="text-slate-500">
                      ({classTeacher.departmentName ? `${classTeacher.departmentName} · ` : ""}Emp #{classTeacher.hrmsEmployeeId})
                    </span>
                    <button
                      type="button"
                      onClick={() => setAssignTeacherOpen(true)}
                      className="text-brand-600 hover:text-brand-800 underline font-medium cursor-pointer ml-1 text-xs"
                    >
                      Change
                    </button>
                    <button
                      type="button"
                      onClick={handleUnassignTeacher}
                      className="text-rose-600 hover:text-rose-800 hover:underline cursor-pointer text-xs ml-1"
                      title="Remove class teacher assignment"
                    >
                      Remove
                    </button>
                  </div>
                ) : (
                  <div className="inline-flex items-center gap-2">
                    <span className="px-2 py-0.5 rounded text-xs font-medium bg-amber-50 text-amber-800 border border-amber-200">
                      Not Assigned
                    </span>
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => setAssignTeacherOpen(true)}
                      className="text-xs h-7 px-2.5"
                    >
                      + Assign Class Teacher
                    </Button>
                  </div>
                )}
              </div>
            </div>
            <div className="flex flex-col items-end gap-2 print:hidden">
              <div className="flex items-center gap-2">
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => window.print()}
                  className="border-slate-300 bg-white hover:bg-slate-50 text-slate-800 font-semibold shadow-2xs cursor-pointer"
                  title="Print this master timetable / Save as PDF"
                >
                  <Printer className="mr-1.5 h-3.5 w-3.5 text-slate-600" />
                  Print Timetable
                </Button>
                <Button size="sm" variant="secondary" onClick={() => setTimingsOpen(true)}>
                  Edit Timings
                </Button>
                {planner.context.status === "draft" && (planner.context.versionNo ?? 1) > 1 && !viewPublishedOnly ? (
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => setViewPublishedOnly(true)}
                    className="border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100 font-semibold"
                    title="View the currently live published version instead of this draft"
                  >
                    View Live Published
                  </Button>
                ) : null}
                {viewPublishedOnly ? (
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => setViewPublishedOnly(false)}
                    className="border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100 font-semibold"
                    title="Switch back to editing the latest draft"
                  >
                    Back to Draft
                  </Button>
                ) : null}
                {planner.context.planId && (canEdit || canPublish) ? (
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => setRevokeOpen(true)}
                    className="border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100 font-semibold gap-1.5"
                    title="Revoke timetable or restore a specific version to Draft / Published"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    Revoke
                  </Button>
                ) : null}
              </div>
              {planner.context.status === "draft" && (planner.context.versionNo ?? 1) > 1 ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 border border-amber-300 px-2.5 py-0.5 text-xs font-bold text-amber-900">
                  Unpublished Draft (v{planner.context.versionNo})
                </span>
              ) : (
                <StatusBadge status={planner.context.status || "draft"} />
              )}
              {planner.context.planId ? (
                <p className="text-xs text-slate-500">
                  Plan #{planner.context.planId}
                  {planner.context.versionNo ? ` • v${planner.context.versionNo}` : ""}
                  {planner.context.status === "draft" && (planner.context.versionNo ?? 1) > 1
                    ? " (prior version live)"
                    : ""}
                </p>
              ) : (
                <p className="text-xs text-slate-500">Unsaved workspace</p>
              )}
            </div>
          </Card>

          <div className="overflow-x-auto print:overflow-visible rounded-lg border border-border print:border-slate-400 bg-card">
            <table className="w-full min-w-[980px] print:min-w-full table-fixed border-collapse text-sm">
              <colgroup>
                <col style={{ width: "5.5rem" }} />
                {headerSlots.map((slot) => (
                  <col key={slot.id} />
                ))}
              </colgroup>
              <thead>
                <tr className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                  <th className="border-b border-r border-border px-2 py-2 text-left print:text-center">Day</th>
                  {headerSlots.map((slot) => {
                    const nonClass = isNonClassTimingSlot(slot);
                    return (
                      <th key={slot.id} className="border-b border-r last:border-r-0 border-border px-2 py-2 text-center">
                        <div className="truncate">
                          {nonClass ? timingSlotDisplayLabel(slot) : slot.label}
                        </div>
                        <div className="truncate font-normal normal-case text-[10px] text-slate-400">
                          {nonClass ? slot.label : null}
                          {nonClass ? " · " : null}
                          {slot.startTime}–{slot.endTime}
                        </div>
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody>
                {planner.days.map((day) => {
                  const daySlots = planner.slotsByDay?.[day] ?? [];
                  const dayCode = DAY_LABEL_TO_CODE[day] ?? day;
                  return (
                    <tr key={day}>
                      <td className="border-b border-r border-border px-2 py-2 font-medium text-navy-900">
                        {day}
                      </td>
                      {headerSlots.map((headerSlot) => {
                        const slot =
                          daySlots.find(
                            (s) =>
                              s.label === headerSlot.label &&
                              s.startTime === headerSlot.startTime,
                          ) ?? null;
                        if (!slot) {
                          return (
                            <td
                              key={`${day}-${headerSlot.id}`}
                              className="border-b border-r last:border-r-0 border-border bg-slate-50/60 p-1"
                            />
                          );
                        }
                        const cell = planner.grid[day]?.[slot.id];
                        const locals = assignmentsBySlot.get(`${dayCode}:${slot.id}`) ?? [];
                        const isBreak = isNonClassTimingSlot(slot);

                        if (isBreak) {
                          return (
                            <td key={`${day}-${slot.id}`} className="border-b border-r last:border-r-0 border-border p-1 print:p-0.5 text-center">
                              <div
                                className={cn(
                                  "flex min-h-[88px] print:min-h-0 print:h-[44px] h-full flex-col items-center justify-center rounded-md text-xs font-semibold px-1 text-center",
                                  timingSlotCellClass(slot),
                                )}
                              >
                                <span>{timingSlotDisplayLabel(slot)}</span>
                                <span className="mt-0.5 text-[10px] font-normal opacity-80 print:hidden">
                                  {slot.startTime}–{slot.endTime}
                                </span>
                              </div>
                            </td>
                          );
                        }

                        const isMulti = locals.length > 1 || (locals.length === 1 && Boolean(locals[0].batchLabel));
                        const hasAllocations = locals.length > 0;
                        const hasCustomSpecial = locals.some((l) => Boolean(l.customLabel));

                        return (
                          <td key={`${day}-${slot.id}`} className="border-b border-r last:border-r-0 border-border p-1 print:p-0.5 text-center">
                            <button
                              type="button"
                              onClick={() =>
                                openAssign(day, {
                                  slotId: slot.id,
                                  slotType: slot.slotType,
                                  assignable: true,
                                  label: slot.label,
                                  startTime: slot.startTime,
                                  endTime: slot.endTime,
                                  entry: cell?.entry ?? null,
                                  entries: cell?.entries,
                                })
                              }
                              className={cn(
                                "min-h-[88px] print:min-h-0 print:h-[44px] h-full w-full rounded-md border px-1.5 py-1.5 print:py-0.5 text-left print:text-center transition-colors flex flex-col justify-between print:justify-center print:items-center overflow-hidden",
                                selected?.day === day && selected.slotId === slot.id
                                  ? "border-navy-800 ring-1 ring-navy-800"
                                  : locals.some((l) => Boolean(getSpecialSlotConflict(l)))
                                    ? "border-amber-400 ring-1 ring-amber-300 bg-amber-50/80 hover:border-amber-500"
                                    : "border-border hover:border-slate-300",
                                locals.some((l) => Boolean(getSpecialSlotConflict(l)))
                                  ? "bg-amber-50/80"
                                  : hasCustomSpecial
                                    ? specialPeriodCellClass()
                                    : hasAllocations
                                      ? classPeriodCellClass()
                                      : emptyPeriodCellClass(),
                              )}
                            >
                              {!hasAllocations ? (
                                <div className="flex items-center justify-center h-full w-full min-h-[60px] print:min-h-0 text-center">
                                  <p className="text-xs font-medium text-slate-400 print:hidden">
                                    Free / Assign
                                  </p>
                                </div>
                              ) : isMulti ? (
                                <div className="flex flex-col justify-between items-stretch h-full w-full space-y-1 text-left print:text-center">
                                  <div className="flex items-center justify-between gap-1 border-b border-navy-200/50 pb-0.5 print:hidden">
                                    <span className="inline-flex items-center rounded bg-indigo-50 border border-indigo-200 px-1 py-0.2 text-[9px] font-bold text-indigo-700">
                                      Parallel ({locals.length})
                                    </span>
                                    {locals.some((l) => l.weeklyRotation) ? (
                                      <span
                                        className="inline-flex items-center gap-0.5 rounded bg-purple-100 border border-purple-300 px-1 py-0.2 text-[8.5px] font-bold text-purple-800"
                                        title={`4-Week Month Rotation: Batches shift subjects across the 4 weeks [${locals.find((l) => l.rotationPattern)?.rotationPattern || "1,2,1,2"}]`}
                                      >
                                        ⟳ 4W Rotates
                                      </span>
                                    ) : null}
                                  </div>
                                  <div className="space-y-1.5 divide-y divide-slate-200/60 overflow-hidden flex-1">
                                    {locals.map((item, idx) => {
                                      const subj = !item.customLabel ? subjectCellDisplay(item) : null;
                                      return (
                                        <div key={`${item.subjectId || item.customLabel}-${idx}`} className={cn("text-left print:text-center", idx > 0 ? "pt-1" : "")}>
                                          <div className="flex items-center justify-between gap-1">
                                            <div className="flex items-center gap-1 min-w-0">
                                              {item.batchLabel ? (
                                                <span className="shrink-0 rounded bg-navy-100 text-navy-800 font-bold px-1 py-0.2 text-[8.5px] uppercase">
                                                  {item.batchLabel}
                                                </span>
                                              ) : null}
                                              <p className="font-bold text-[11px] leading-tight text-navy-900 truncate" title={item.customLabel || subj?.title}>
                                                {item.customLabel || subj?.subtitle || subj?.title}
                                              </p>
                                            </div>
                                            {typeof item.studentCount === "number" && item.studentCount > 0 ? (
                                              <span
                                                className="shrink-0 text-[8.5px] font-bold bg-indigo-50 text-indigo-700 border border-indigo-200 px-1 py-0.2 rounded print:hidden"
                                                title={`${item.studentCount} students`}
                                              >
                                                {item.studentCount}s
                                              </span>
                                            ) : null}
                                          </div>
                                          {item.facultyName ? (
                                            <p className="text-[9.5px] font-medium text-slate-600 truncate mt-0.5 print:hidden" title={item.facultyName}>
                                              {item.facultyName}
                                            </p>
                                          ) : null}
                                          {item.roomLabel ? (
                                            <p className="text-[8.5px] text-slate-400 truncate print:hidden">
                                              {item.roomLabel}
                                            </p>
                                          ) : null}
                                        </div>
                                      );
                                    })}
                                  </div>
                                </div>
                              ) : (
                                (() => {
                                  const local = locals[0];
                                  const subject = local && !local.customLabel ? subjectCellDisplay(local) : null;
                                  return (
                                    <div className="flex flex-col justify-between print:justify-center items-stretch print:items-center h-full w-full space-y-0.5 text-left print:text-center">
                                      <div className="w-full text-left print:text-center">
                                        {local.customLabel ? (
                                          <p className="font-bold text-xs text-navy-900 line-clamp-2 leading-tight print:text-[9.5px] print:leading-tight text-left print:text-center">
                                            {local.customLabel}
                                          </p>
                                        ) : subject ? (
                                          <>
                                            <p
                                              className="line-clamp-2 font-bold text-xs leading-tight text-navy-900 print:text-[9.5px] print:leading-tight text-left print:text-center"
                                              title={subject.title}
                                            >
                                              {subject.title}
                                            </p>
                                            {subject.subtitle ? (
                                              <p className="text-[10px] font-mono text-slate-500 mt-0.5 print:hidden">
                                                {subject.subtitle}
                                              </p>
                                            ) : null}
                                          </>
                                        ) : null}
                                      </div>
                                      <div className="mt-auto print:mt-0 space-y-0 pt-0.5 print:pt-0 text-left print:text-center w-full">
                                        {(() => {
                                          const conflictReason = getSpecialSlotConflict(local);
                                          if (conflictReason) {
                                            return (
                                              <p
                                                className="inline-flex items-center gap-1 rounded bg-amber-100 border border-amber-300 px-1.5 py-0.5 text-[9.5px] font-bold text-amber-900 print:hidden"
                                                title={conflictReason}
                                              >
                                                Attention: Update Slot
                                              </p>
                                            );
                                          }
                                          if (local.customLabel) {
                                            const normL = local.customLabel.trim().toLowerCase().replace(/\s+/g, "");
                                            const isSpecialSubject =
                                              normL === "aptitude" || normL === "softskills" || normL === "softskill";
                                            return (
                                              <p className="text-[10px] font-medium text-violet-700 print:hidden">
                                                {isSpecialSubject ? "Special Class" : "Free / Special"}
                                              </p>
                                            );
                                          }
                                          return null;
                                        })()}
                                        {local.facultyName ? (
                                          <p
                                            className="text-[10px] font-medium text-slate-600 truncate print:hidden"
                                            title={local.facultyName}
                                          >
                                            {local.facultyName}
                                          </p>
                                        ) : null}
                                        {local.roomLabel ? (
                                          <p className="text-[9px] font-medium text-slate-500 print:hidden">
                                            Room {local.roomLabel}
                                          </p>
                                        ) : null}
                                      </div>
                                    </div>
                                  );
                                })()
                              )}
                            </button>
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Subject & Faculty Allocation Summary Table */}
          {uniqueAllocations.length > 0 ? (
            <div className="mt-3.5 rounded-xl border border-border bg-card p-4 shadow-xs print:mt-2 print:p-0 print:border-0 print:w-full print:shadow-none">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5 print:mb-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-navy-900 print:text-[11px] print:text-left">
                    Subject & Faculty Allocation Summary
                  </h4>
                  <span className="text-xs text-slate-500 font-medium print:hidden">
                    ({uniqueAllocations.length} {uniqueAllocations.length === 1 ? "Subject" : "Subjects / Allocations"})
                  </span>
                </div>
                <div className="inline-flex items-center gap-1.5 rounded-md border border-sky-200 bg-sky-50 px-2.5 py-1 text-[11px] font-medium text-sky-900 print:border-slate-300 print:bg-transparent print:text-slate-700 print:text-[10px]">
                  <CalendarCheck className="h-3.5 w-3.5 shrink-0 text-sky-600 print:hidden" />
                  <span>
                    <strong className="font-semibold">Calendar Note:</strong>{" "}
                    {planner.semesterDates?.startDate && planner.semesterDates?.endDate
                      ? `${planner.semesterDates.startDate} to ${planner.semesterDates.endDate} (Mon–Sat, Sundays excluded)`
                      : "Semester dates not configured — estimated at 16 weeks (Mon–Sat, Sundays excluded)"}
                  </span>
                </div>
              </div>
              <div className="overflow-x-auto rounded-lg border border-border print:border-slate-400 bg-white print:w-full">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="bg-slate-100/90 text-slate-700 font-semibold border-b border-border text-[11px] uppercase tracking-wide">
                      <th className="py-2 px-3 print:py-1 print:px-2 w-10 text-center print:text-[10px] border-r border-border">#</th>
                      <th className="py-2 px-3 print:py-1 print:px-2 w-28 print:text-[10px] border-r border-border">Batch / Group</th>
                      <th className="py-2 px-3 print:py-1 print:px-2 w-28 print:text-[10px] border-r border-border">Subject Code</th>
                      <th className="py-2 px-3 print:py-1 print:px-2 print:text-[10px] border-r border-border">Subject Name</th>
                      <th className="py-2 px-3 print:py-1 print:px-2 w-20 text-center print:text-[10px] border-r border-border">Credits</th>
                      <th className="py-2 px-3 print:py-1 print:px-2 print:text-[10px] border-r border-border">Faculty Name</th>
                      <th className="py-2 px-3 print:py-1 print:px-2 w-24 text-center print:text-[10px] border-r border-border">Periods / Wk</th>
                      <th className="py-2 px-3 print:py-1 print:px-2 w-32 text-center print:text-[10px] border-r border-border">Total Assigned Hours</th>
                      <th className="py-2 px-3 print:py-1 print:px-2 w-28 text-center print:text-[10px] border-r border-border">Attendance Mandatory</th>
                      <th className="py-2 px-3 print:py-1 print:px-2 w-28 print:text-[10px]">Room / Special</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {uniqueAllocations.map((alloc, idx) => (
                      <tr
                        key={`${alloc.subjectCode}-${alloc.subjectName}-${alloc.batchLabel}-${idx}`}
                        onClick={() => setCalendarAlloc(alloc)}
                        title="Click to view full semester calendar for this subject"
                        className="cursor-pointer hover:bg-indigo-50/50 transition-colors"
                      >
                        <td className="py-2 px-3 print:py-1 print:px-2 text-center font-bold text-slate-400 print:text-[10px] border-r border-border">{idx + 1}</td>
                        <td className="py-2 px-3 print:py-1 print:px-2 print:text-[10px] border-r border-border">
                          {alloc.batchLabel ? (
                            <div className="flex items-center gap-1 flex-wrap">
                              <span className="inline-block bg-navy-50 text-navy-800 border border-navy-200 font-semibold rounded px-1.5 py-0.5 text-[10.5px]">
                                {alloc.batchLabel}
                              </span>
                              {alloc.weeklyRotation ? (
                                <span
                                  className="inline-block bg-purple-50 text-purple-700 border border-purple-200 font-bold rounded px-1 py-0.2 text-[9px]"
                                  title={`Batches rotate across the 4 weeks of the month: [${alloc.rotationPattern || "1,2,1,2"}]`}
                                >
                                  ⟳ 4W Rotation
                                </span>
                              ) : null}
                            </div>
                          ) : (
                            <span className="text-slate-400 text-[10.5px] italic">Entire Class</span>
                          )}
                        </td>
                        <td className="py-2 px-3 print:py-1 print:px-2 font-mono font-bold text-navy-900 print:text-[10px] border-r border-border">
                          <span className="inline-block bg-slate-100 rounded px-1.5 py-0.5 text-[11px] print:bg-transparent print:p-0 print:text-[10px]">
                            {alloc.subjectCode}
                          </span>
                        </td>
                        <td className="py-2 px-3 print:py-1 print:px-2 font-semibold text-slate-800 print:text-[10px] border-r border-border">{alloc.subjectName}</td>
                        <td className="py-2 px-3 print:py-1 print:px-2 text-center font-semibold text-slate-700 print:text-[10px] border-r border-border">
                          {alloc.credits != null ? alloc.credits : "—"}
                        </td>
                        <td className="py-2 px-3 print:py-1 print:px-2 font-medium text-slate-700 print:text-[10px] border-r border-border">{alloc.facultyName}</td>
                        <td className="py-2 px-3 print:py-1 print:px-2 text-center font-semibold text-navy-900 print:text-[10px] border-r border-border">
                          {alloc.weeklySlots}
                        </td>
                        <td className="py-2 px-3 print:py-1 print:px-2 text-center font-bold text-indigo-700 print:text-slate-900 print:text-[10px] border-r border-border">
                          <span className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 hover:bg-indigo-100/70">
                            <CalendarCheck className="h-3.5 w-3.5 text-indigo-600 print:hidden" />
                            {alloc.isEstimated ? "~" : ""}
                            {alloc.totalAssignedSlots} Hours
                          </span>
                        </td>
                        <td
                          className="py-2 px-3 print:py-1 print:px-2 text-center border-r border-border"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <label className="inline-flex items-center justify-center gap-1.5 cursor-pointer select-none">
                            <input
                              type="checkbox"
                              checked={alloc.attendanceMandatory}
                              onChange={(e) =>
                                void handleToggleAttendanceMandatory(alloc, e.target.checked)
                              }
                              className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500 cursor-pointer"
                            />
                            <span
                              className={`text-[10.5px] font-semibold ${
                                alloc.attendanceMandatory ? "text-emerald-700" : "text-slate-400"
                              }`}
                            >
                              {alloc.attendanceMandatory ? "Yes" : "No"}
                            </span>
                          </label>
                        </td>
                        <td className="py-2 px-3 print:py-1 print:px-2 text-slate-500 font-medium print:text-[10px]">
                          {alloc.roomLabel !== "—" ? `Room ${alloc.roomLabel}` : alloc.customLabel || "—"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr className="bg-slate-50 font-bold text-navy-900 border-t border-border text-[11px] print:text-[10px]">
                      <td colSpan={6} className="py-2 px-3 print:py-1 print:px-2 text-right border-r border-border">
                        Total Assigned
                      </td>
                      <td className="py-2 px-3 print:py-1 print:px-2 text-center border-r border-border">
                        {allocationTotals.weeklySlots}
                      </td>
                      <td className="py-2 px-3 print:py-1 print:px-2 text-center text-indigo-700 print:text-slate-900 border-r border-border">
                        {planner.semesterDates?.startDate && planner.semesterDates?.endDate ? "" : "~"}
                        {allocationTotals.totalAssignedSlots} Hours
                      </td>
                      <td className="py-2 px-3 print:py-1 print:px-2 border-r border-border" />
                      <td className="py-2 px-3 print:py-1 print:px-2" />
                    </tr>
                  </tfoot>
                </table>
              </div>
            </div>
          ) : null}

          {selected && planner ? (
            <div className="fixed inset-0 z-40 flex items-center justify-center p-4 print:hidden">
              <button
                type="button"
                className="absolute inset-0 bg-navy-950/45"
                aria-label="Close assign dialog"
                onClick={() => setSelected(null)}
              />
              <div
                role="dialog"
                aria-modal="true"
                aria-labelledby="assign-class-title"
                className={cn(
                  "relative z-10 flex w-full flex-col overflow-hidden rounded-2xl border border-border bg-card shadow-2xl transition-all",
                  isSplit || combineBranches ? "max-w-5xl max-h-[95vh]" : "max-w-2xl",
                )}
              >
                <div className="border-b border-border px-5 py-3.5">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <h3
                        id="assign-class-title"
                        className="text-lg font-semibold text-navy-900"
                      >
                        Assign Period
                      </h3>
                      <p className="mt-0.5 text-sm text-slate-500">
                        {selected.day}
                        {selectedSlotMeta
                          ? ` · ${selectedSlotMeta.label} · ${selectedSlotMeta.startTime}–${selectedSlotMeta.endTime}`
                          : null}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <Button
                        type="button"
                        size="sm"
                        variant={combineBranches ? "primary" : "secondary"}
                        onClick={() => {
                          const next = !combineBranches;
                          setCombineBranches(next);
                          if (!next) {
                            setCombinedTargets([]);
                            setCombineSourceMode("class1");
                          } else if (selected) {
                            setCombineFromSlotId(selected.slotId);
                            setCombineToSlotId(selected.slotId);
                            setCombineSourceMode("class1");
                          }
                        }}
                        className="gap-1.5"
                      >
                        <GitMerge className="h-3.5 w-3.5" />
                        {combineBranches ? "Hide Combine Branches" : "Combine Branches / Sections"}
                      </Button>
                      <button
                        type="button"
                        onClick={() => setSelected(null)}
                        className="rounded-md px-2 py-1 text-lg leading-none text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                        aria-label="Close"
                      >
                        ×
                      </button>
                    </div>
                  </div>
                </div>

                {/* Split slot checkbox banner */}
                {!combineBranches && (
                  <div className="flex items-center justify-between border-b border-border bg-slate-50/70 px-5 py-3">
                    <label className="flex items-center gap-2.5 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={isSplit}
                        onChange={(e) => handleToggleSplit(e.target.checked)}
                        className="h-4 w-4 rounded border-slate-300 text-navy-900 focus:ring-navy-900"
                      />
                      <span className="text-sm font-bold text-navy-900">
                        Split this slot into parallel batches (e.g. Batch 1 / Batch 2 for practicals or electives)
                      </span>
                    </label>
                    {isSplit ? (
                      <span className="text-xs font-semibold text-indigo-700 bg-indigo-50 border border-indigo-200 px-2.5 py-0.5 rounded-full">
                        Split Mode Active
                      </span>
                    ) : (
                      <span className="text-xs text-slate-500 font-medium">
                        Single Period
                      </span>
                    )}
                  </div>
                )}

                {/* Full-width Combine branches / sections studio */}
                {combineBranches && (
                  <div className="w-full border-b border-border bg-indigo-50/30 px-5 py-3 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-bold text-indigo-950 flex items-center gap-1.5">
                        <GitMerge className="h-3.5 w-3.5 text-indigo-600" />
                        Combine Branches / Sections
                      </span>
                      <span className="text-[11px] font-semibold text-indigo-700 bg-indigo-50 border border-indigo-200 px-2.5 py-0.5 rounded-full">
                        {combineRangeSlotIds.length} slot{combineRangeSlotIds.length === 1 ? "" : "s"} &bull;{" "}
                        {combinedTargets.length > 0
                          ? `+${combinedTargets.length} target${combinedTargets.length === 1 ? "" : "s"}`
                          : "Select targets"}
                      </span>
                    </div>

                    <div className="space-y-3 pt-0.5">
                      {/* Slot Range Selector */}
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 rounded-lg border border-indigo-200/70 bg-white p-2.5">
                        <div>
                          <label className="mb-1 block text-[10.5px] font-bold uppercase text-slate-600">
                            From Slot
                          </label>
                          <select
                            value={combineFromSlotId}
                            onChange={(e) => {
                              const nextFrom = Number(e.target.value);
                              setCombineFromSlotId(nextFrom);
                              const fromIdx = selectedDayAssignableSlots.findIndex((s) => s.id === nextFrom);
                              const toIdx = selectedDayAssignableSlots.findIndex((s) => s.id === Number(combineToSlotId));
                              if (toIdx < fromIdx) {
                                setCombineToSlotId(nextFrom);
                              }
                            }}
                            className="h-8 w-full rounded-lg border border-slate-200 bg-white px-2 text-xs font-semibold text-navy-900 focus:border-indigo-600 focus:outline-none"
                          >
                            {selectedDayAssignableSlots.map((s) => (
                              <option key={s.id} value={s.id}>
                                {s.label} ({s.startTime}–{s.endTime})
                              </option>
                            ))}
                          </select>
                        </div>

                        <div>
                          <label className="mb-1 block text-[10.5px] font-bold uppercase text-slate-600">
                            Combine Upto Slot
                          </label>
                          <select
                            value={combineToSlotId}
                            onChange={(e) => setCombineToSlotId(Number(e.target.value))}
                            className="h-8 w-full rounded-lg border border-slate-200 bg-white px-2 text-xs font-semibold text-navy-900 focus:border-indigo-600 focus:outline-none"
                          >
                            {selectedDayAssignableSlots
                              .filter((_, idx) => {
                                const fromIdx = selectedDayAssignableSlots.findIndex((s) => s.id === Number(combineFromSlotId));
                                return idx >= Math.max(0, fromIdx);
                              })
                              .map((s) => (
                                <option key={s.id} value={s.id}>
                                  {s.label} ({s.startTime}–{s.endTime})
                                </option>
                              ))}
                          </select>
                        </div>
                      </div>

                      <div className="grid grid-cols-2 sm:grid-cols-12 gap-2 items-end">
                        <div className="col-span-2 sm:col-span-3">
                          <label className="mb-1 block text-[10.5px] font-bold uppercase text-slate-600">
                            Course
                          </label>
                          <select
                            value={combineCourseId}
                            onChange={(e) => setCombineCourseId(e.target.value ? Number(e.target.value) : "")}
                            className="h-8 w-full rounded-lg border border-slate-200 bg-white px-2 text-xs font-semibold text-navy-900 focus:border-indigo-600 focus:outline-none"
                          >
                            {combineCoursesForCollege.map((c) => (
                              <option key={c.id} value={c.id}>
                                {c.name}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div className="col-span-2 sm:col-span-3">
                          <label className="mb-1 block text-[10.5px] font-bold uppercase text-slate-600">
                            Branch
                          </label>
                          <select
                            value={combineBranchId}
                            onChange={(e) => setCombineBranchId(e.target.value ? Number(e.target.value) : "")}
                            disabled={combineBranchesForCourse.length === 0}
                            className="h-8 w-full rounded-lg border border-slate-200 bg-white px-2 text-xs font-semibold text-navy-900 focus:border-indigo-600 focus:outline-none"
                          >
                            {combineBranchesForCourse.length === 0 ? (
                              <option value="">No other branches</option>
                            ) : (
                              combineBranchesForCourse.map((b) => (
                                <option key={b.id} value={b.id}>
                                  {b.name}
                                </option>
                              ))
                            )}
                          </select>
                        </div>

                        <div className="col-span-1 sm:col-span-2">
                          <label className="mb-1 block text-[10.5px] font-bold uppercase text-slate-600">
                            Year
                          </label>
                          <select
                            value={combineYear}
                            onChange={(e) => setCombineYear(e.target.value ? Number(e.target.value) : "")}
                            className="h-8 w-full rounded-lg border border-slate-200 bg-white px-2 text-xs font-semibold text-navy-900 focus:border-indigo-600 focus:outline-none"
                          >
                            {(masters?.yearOptions ?? [1, 2, 3, 4]).map((y) => (
                              <option key={y} value={y}>
                                Y{y}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div className="col-span-1 sm:col-span-2">
                          <label className="mb-1 block text-[10.5px] font-bold uppercase text-slate-600">
                            Sem
                          </label>
                          <select
                            value={combineSemester}
                            onChange={(e) => setCombineSemester(e.target.value ? Number(e.target.value) : "")}
                            className="h-8 w-full rounded-lg border border-slate-200 bg-white px-2 text-xs font-semibold text-navy-900 focus:border-indigo-600 focus:outline-none"
                          >
                            {(masters?.semesterOptions ?? [1, 2]).map((sem) => (
                              <option key={sem} value={sem}>
                                S{sem}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div className="col-span-1 sm:col-span-1">
                          <label className="mb-1 block text-[10.5px] font-bold uppercase text-slate-600">
                            Sec
                          </label>
                          <select
                            value={combineSection}
                            onChange={(e) => setCombineSection(e.target.value)}
                            className="h-8 w-full rounded-lg border border-slate-200 bg-white px-1.5 text-xs font-semibold text-navy-900 focus:border-indigo-600 focus:outline-none"
                          >
                            <option value="All">All</option>
                            {combineSectionsForBranch.map((sec) => (
                              <option key={sec} value={sec}>
                                {sec}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div className="col-span-1 sm:col-span-1">
                          <Button
                            type="button"
                            size="sm"
                            variant="secondary"
                            disabled={!combineCourseId || !combineBranchId}
                            onClick={() => {
                              const courseObj = combineCoursesForCollege.find(
                                (c) => Number(c.id) === Number(combineCourseId),
                              );
                              const branchObj = combineBranchesForCourse.find(
                                (b) => Number(b.id) === Number(combineBranchId),
                              );
                              if (!courseObj || !branchObj) return;
                              const targetYear = combineYear !== "" ? Number(combineYear) : null;
                              const targetSem = combineSemester !== "" ? Number(combineSemester) : null;
                              setCombinedTargets((prev) => {
                                const exists = prev.some(
                                  (t) =>
                                    t.branchId === branchObj.id &&
                                    t.year === targetYear &&
                                    t.semester === targetSem &&
                                    t.section === combineSection,
                                );
                                if (exists) return prev;
                                return [
                                  ...prev,
                                  {
                                    collegeId: courseObj.collegeId,
                                    courseId: courseObj.id,
                                    courseName: courseObj.code || courseObj.name,
                                    branchId: branchObj.id,
                                    branchName: branchObj.code || branchObj.name,
                                    year: targetYear,
                                    semester: targetSem,
                                    section: combineSection,
                                  },
                                ];
                              });
                            }}
                            className="h-8 w-full text-xs px-2"
                          >
                            + Add
                          </Button>
                        </div>
                      </div>

                      {combinedTargets.length > 0 && (
                        <div className="flex flex-wrap gap-1.5">
                          {combinedTargets.map((t) => (
                            <span
                              key={`${t.branchId}-${t.year}-${t.semester}-${t.section}`}
                              className="inline-flex items-center gap-1.5 rounded-md border border-indigo-200 bg-white px-2 py-0.5 text-[11px] font-semibold text-indigo-900"
                            >
                              <span>
                                {t.courseName} &bull; {t.branchName}
                                {t.year != null ? ` Y${t.year}` : ""}
                                {t.semester != null ? ` S${t.semester}` : ""} ({t.section})
                              </span>
                              <button
                                type="button"
                                onClick={() =>
                                  setCombinedTargets((prev) =>
                                    prev.filter(
                                      (item) =>
                                        !(
                                          item.branchId === t.branchId &&
                                          item.year === t.year &&
                                          item.semester === t.semester &&
                                          item.section === t.section
                                        ),
                                    ),
                                  )
                                }
                                className="text-slate-400 hover:text-rose-600 cursor-pointer"
                                aria-label="Remove branch"
                              >
                                ×
                              </button>
                            </span>
                          ))}
                        </div>
                      )}

                      {/* Schedule Source Options & Day Timetable Row */}
                      <div className="rounded-xl border border-indigo-200 bg-white p-3 space-y-2.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-[11px] font-bold uppercase tracking-wide text-slate-600">
                              {selected.day} Time Table
                            </span>
                            <div className="relative">
                              <Search className="pointer-events-none absolute left-2 top-1/2 h-3 w-3 -translate-y-1/2 text-slate-400" />
                              <input
                                type="text"
                                value={combineSubjectSearch}
                                onChange={(e) => setCombineSubjectSearch(e.target.value)}
                                placeholder="Search subjects..."
                                className="h-7 w-44 rounded-md border border-slate-200 bg-slate-50 pl-6 pr-2 text-[11px] font-medium text-slate-900 focus:border-indigo-600 focus:bg-white focus:outline-none"
                              />
                            </div>
                          </div>
                          <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5">
                            {(
                              [
                                { id: "class1", label: "Class 1 Time Table" },
                                { id: "class2", label: "Class 2 Time Table" },
                                { id: "configure_new", label: "Configure New" },
                              ] as const
                            ).map((opt) => {
                              const disabledOpt = opt.id === "class2" && combinedTargets.length === 0;
                              return (
                                <button
                                  key={opt.id}
                                  type="button"
                                  disabled={disabledOpt}
                                  onClick={() => setCombineSourceMode(opt.id)}
                                  className={cn(
                                    "rounded-md px-2.5 py-1 text-[11px] font-bold transition cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed",
                                    combineSourceMode === opt.id
                                      ? "bg-indigo-600 text-white shadow-2xs"
                                      : "text-slate-600 hover:text-slate-900",
                                  )}
                                >
                                  {opt.label}
                                </button>
                              );
                            })}
                          </div>
                        </div>

                        <div className="flex gap-2 overflow-x-auto pb-1">
                          {selectedDayAssignableSlots.map((s) => {
                            const inRange = combineRangeSlotIds.includes(s.id);
                            const draft = combineSlotDrafts[s.id] ?? {
                              subjectId: "",
                              customLabel: "",
                              hrmsEmployeeId: "",
                            };

                            const extraSpecialOpts = SPECIAL_PERIOD_SUGGESTIONS.map((sp) => ({
                              value: `__special__${sp}`,
                              label: `${sp} (Special)`,
                            }));
                            const subjectOptions = [
                              ...SUBJECT_SPECIAL_CLASSES.map((sp) => ({
                                value: sp.value,
                                label: sp.label,
                              })),
                              ...extraSpecialOpts,
                              ...combineFilteredSubjects.map((sub) => ({
                                value: String(sub.id),
                                label: sub.name || sub.code,
                              })),
                            ];
                            if (
                              draft.subjectId &&
                              !subjectOptions.some((o) => o.value === draft.subjectId)
                            ) {
                              const found = combineMergedSubjects.find((sub) => String(sub.id) === draft.subjectId);
                              subjectOptions.unshift({
                                value: draft.subjectId,
                                label: found
                                  ? found.name || found.code
                                  : draft.subjectId.replace(/^__special__:?/, ""),
                              });
                            }

                            const facultyOptions = (planner?.faculty ?? []).map((f) => ({
                              value: f.hrmsEmployeeId,
                              label: f.name,
                            }));

                            return (
                              <div
                                key={s.id}
                                className={cn(
                                  "rounded-lg border p-1.5 text-left transition",
                                  inRange
                                    ? "flex-1 min-w-[165px] border-indigo-500 bg-indigo-50/70 ring-1 ring-indigo-300 space-y-1"
                                    : "shrink-0 w-[92px] min-w-[92px] border-slate-200 bg-slate-50/60 opacity-55",
                                )}
                              >
                                <div className="flex items-center justify-between gap-1 text-[9.5px] font-bold text-slate-600">
                                  <span className="truncate">{s.label}</span>
                                  <span>{s.startTime}</span>
                                </div>

                                {inRange ? (
                                  loadingClass2 && combineSourceMode === "class2" ? (
                                    <p className="py-1.5 text-[10.5px] font-medium text-slate-500">Loading...</p>
                                  ) : (
                                    <>
                                      <CombineSlotSelect
                                        value={draft.subjectId}
                                        placeholder="-- Free --"
                                        options={subjectOptions}
                                        onChange={(val) =>
                                          setCombineSlotDrafts((prev) => ({
                                            ...prev,
                                            [s.id]: {
                                              ...draft,
                                              subjectId: val,
                                              customLabel: "",
                                            },
                                          }))
                                        }
                                      />
                                      <CombineSlotSelect
                                        value={draft.hrmsEmployeeId}
                                        placeholder="-- Faculty --"
                                        options={facultyOptions}
                                        onChange={(val) =>
                                          setCombineSlotDrafts((prev) => ({
                                            ...prev,
                                            [s.id]: {
                                              ...draft,
                                              hrmsEmployeeId: val,
                                            },
                                          }))
                                        }
                                      />
                                    </>
                                  )
                                ) : (
                                  <p className="mt-1 truncate text-[10px] font-semibold text-slate-500">
                                    Outside
                                  </p>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {!combineBranches && (
                  <div className="max-h-[75vh] overflow-y-auto space-y-4 px-5 py-4">
                  {isSplit ? (
                    <>
                      {/* Side-by-side batch cards */}
                      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                        {slotAllocations.map((alloc, idx) => {
                          const bLabel = alloc.batchLabel.trim() || `Batch ${idx + 1}`;
                          const count = Object.values(studentBatchMap).filter((b) => b === bLabel).length;
                          return (
                            <AllocationEditorCard
                              key={alloc.key}
                              alloc={alloc}
                              index={idx}
                              total={slotAllocations.length}
                              isSplit={true}
                              studentCount={count}
                              planner={planner}
                              assignments={assignments}
                              dayCode={DAY_LABEL_TO_CODE[selected.day] ?? selected.day}
                              slotId={selected.slotId}
                              fieldClass={fieldClass}
                              onChange={(patch) => updateAllocation(idx, patch)}
                              onRemove={() => removeAllocation(idx)}
                              onSelectLabType={() => setLabModalOpen(true)}
                              selectedPeriodSlotIds={selectedPeriodSlotIds}
                              selectedPeriodLabels={selectedPeriodLabels}
                              dayLabel={selected.day}
                            />
                          );
                        })}
                      </div>

                      {/* Monthly 4-Week Batch Rotation & Selection Studio */}
                      <div className="rounded-xl border border-indigo-200 bg-gradient-to-r from-indigo-50/70 via-white to-purple-50/70 p-4 shadow-xs">
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                          <div className="space-y-1">
                            <label className="flex items-center gap-2.5 cursor-pointer select-none">
                              <input
                                type="checkbox"
                                checked={weeklyRotation}
                                onChange={(e) => setWeeklyRotation(e.target.checked)}
                                className="h-4 w-4 rounded border-indigo-300 text-indigo-600 focus:ring-indigo-500"
                              />
                              <span className="text-sm font-bold text-navy-900 flex items-center gap-1.5">
                                <span>Monthly 4-Week Batch Rotation (Automatic Weekly Shift)</span>
                              </span>
                            </label>
                            <p className="text-xs text-slate-600 pl-6.5">
                              Configure how Batch 1 and Batch 2 rotate across the 4 weeks of the month (W1: Days 1–7, W2: Days 8–14, W3: Days 15–21, W4: Days 22–31). Generated class sessions will shift students automatically.
                            </p>
                          </div>
                          <span
                            className={cn(
                              "self-start sm:self-center shrink-0 rounded-full px-2.5 py-0.5 text-xs font-bold shadow-xs",
                              weeklyRotation
                                ? "bg-indigo-600 text-white"
                                : "bg-slate-200 text-slate-600",
                            )}
                          >
                            {weeklyRotation ? "Rotation Active" : "Rotation Off"}
                          </span>
                        </div>

                        {weeklyRotation ? (
                          <div className="mt-3.5 space-y-3 pt-3 border-t border-indigo-100">
                            {/* 4 Interactive Week Cards */}
                            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 text-xs">
                              {[
                                { weekNum: 1, title: "Week 1", days: "Days 1–7" },
                                { weekNum: 2, title: "Week 2", days: "Days 8–14" },
                                { weekNum: 3, title: "Week 3", days: "Days 15–21" },
                                { weekNum: 4, title: "Week 4", days: "Days 22–31" },
                              ].map((w, idx) => {
                                const isShifted = (rotationPattern[idx] ?? 1) === 2;

                                const getSubjLabel = (allocIdx: number, fallback: string) => {
                                  const alloc = slotAllocations[allocIdx];
                                  if (!alloc) return fallback;
                                  if (alloc.mode === "special") return alloc.customLabel || fallback;
                                  const s = planner.subjects.find((sub) => String(sub.id) === alloc.subjectId);
                                  return s ? s.code || s.name : fallback;
                                };

                                const b1Subj = isShifted ? getSubjLabel(1, "Subject 2") : getSubjLabel(0, "Subject 1");
                                const b2Subj = isShifted ? getSubjLabel(0, "Subject 1") : getSubjLabel(1, "Subject 2");

                                return (
                                  <div
                                    key={w.weekNum}
                                    className={cn(
                                      "rounded-lg border p-2.5 space-y-2 transition-all shadow-xs",
                                      isShifted
                                        ? "border-purple-300 bg-purple-50/40"
                                        : "border-indigo-200 bg-white",
                                    )}
                                  >
                                    <div className="flex items-center justify-between border-b border-slate-100 pb-1.5">
                                      <div>
                                        <div className="flex items-center gap-1.5">
                                          <span
                                            className={cn(
                                              "h-2 w-2 rounded-full",
                                              isShifted ? "bg-purple-600" : "bg-indigo-600",
                                            )}
                                          />
                                          <span className="font-bold text-navy-900 text-xs">{w.title}</span>
                                        </div>
                                        <span className="text-[10px] text-slate-500 font-medium block">
                                          {w.days}
                                        </span>
                                      </div>
                                      <span
                                        className={cn(
                                          "text-[9.5px] uppercase font-bold px-1.5 py-0.5 rounded shadow-xs",
                                          isShifted
                                            ? "text-purple-700 bg-purple-100 border border-purple-200"
                                            : "text-indigo-700 bg-indigo-50 border border-indigo-200",
                                        )}
                                      >
                                        {isShifted ? "Shifted ⇄" : "Standard"}
                                      </span>
                                    </div>

                                    <div className="space-y-1.5 text-[11px]">
                                      <div className="flex items-center justify-between gap-1.5 bg-white/80 rounded px-1.5 py-1 border border-slate-100">
                                        <span className="font-bold text-indigo-700 shrink-0">Batch 1:</span>
                                        <span className="font-semibold text-slate-800 truncate text-right" title={b1Subj}>
                                          {b1Subj}
                                        </span>
                                      </div>
                                      <div className="flex items-center justify-between gap-1.5 bg-white/80 rounded px-1.5 py-1 border border-slate-100">
                                        <span className="font-bold text-emerald-700 shrink-0">Batch 2:</span>
                                        <span className="font-semibold text-slate-800 truncate text-right" title={b2Subj}>
                                          {b2Subj}
                                        </span>
                                      </div>
                                    </div>

                                    <button
                                      type="button"
                                      onClick={() => {
                                        setRotationPattern((prev) => {
                                          const next = [...prev];
                                          while (next.length < 4) next.push(1);
                                          next[idx] = next[idx] === 1 ? 2 : 1;
                                          return next;
                                        });
                                      }}
                                      className={cn(
                                        "w-full py-1 px-2 rounded text-[10.5px] font-semibold transition-colors cursor-pointer border flex items-center justify-center gap-1",
                                        isShifted
                                          ? "bg-purple-100 text-purple-800 border-purple-300 hover:bg-purple-200"
                                          : "bg-indigo-50 text-indigo-700 border-indigo-200 hover:bg-indigo-100",
                                      )}
                                    >
                                      <span>{isShifted ? "↩ Set Standard" : "⇄ Shift Batches"}</span>
                                    </button>
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        ) : null}
                      </div>

                      {/* Student Batch Classifier & Checklist */}
                      <StudentBatchClassifier
                        students={sectionStudents}
                        loading={loadingStudents}
                        allocations={slotAllocations}
                        studentBatchMap={studentBatchMap}
                        onAssignStudent={(studentId, batchLabel) => {
                          setStudentBatchMap((prev) => {
                            const next = { ...prev };
                            if (!batchLabel) {
                              delete next[studentId];
                            } else {
                              next[studentId] = batchLabel;
                            }
                            return next;
                          });
                        }}
                        onAssignMultiple={(newMap) => {
                          setStudentBatchMap(newMap);
                        }}
                      />
                    </>
                  ) : (
                    /* Single period mode */
                    <AllocationEditorCard
                      key={slotAllocations[0]?.key || "single"}
                      alloc={
                        slotAllocations[0] || {
                          key: "single",
                          mode: "subject",
                          subjectId: "",
                          customLabel: "",
                          hrmsEmployeeId: "",
                          facultyName: "",
                          roomLabel: "",
                          batchLabel: "",
                          entryType: "theory",
                          facultySearch: "",
                          facultyOpen: false,
                        }
                      }
                      index={0}
                      total={1}
                      isSplit={false}
                      studentCount={0}
                      planner={planner}
                      assignments={assignments}
                      dayCode={DAY_LABEL_TO_CODE[selected.day] ?? selected.day}
                      slotId={selected.slotId}
                      fieldClass={fieldClass}
                      onChange={(patch) => updateAllocation(0, patch)}
                      onRemove={() => { }}
                      onSelectLabType={() => setLabModalOpen(true)}
                      selectedPeriodSlotIds={selectedPeriodSlotIds}
                      selectedPeriodLabels={selectedPeriodLabels}
                      dayLabel={selected.day}
                    />
                  )}
                  </div>
                )}

                {error ? (
                  <div className="mx-5 mb-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700">
                    {error}
                  </div>
                ) : null}

                <div className="flex items-center justify-between border-t border-border bg-slate-50/80 px-5 py-3">
                  <div>
                    {!combineBranches && slotAllocations.length > 0 ? (
                      <Button variant="secondary" onClick={clearLocalAssignment}>
                        Clear Slot
                      </Button>
                    ) : null}
                  </div>
                  <div className="flex items-center gap-2">
                    <Button variant="ghost" onClick={() => setSelected(null)}>
                      Cancel
                    </Button>
                    <Button onClick={saveLocalAssignment}>
                      {combineBranches
                        ? `Save Combined Slots (${combineRangeSlotIds.length})`
                        : slotAllocations.some((a) => a.entryType === "lab") &&
                            selectedPeriodSlotIds.length > 1
                          ? `Save Lab (${selectedPeriodLabels.join(", ")})`
                        : "Save Period"}
                    </Button>
                  </div>
                </div>
              </div>
            </div>
          ) : null}

          {review ? (
            <Card className="mt-4">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-border pb-2.5">
                <div>
                  <h3 className="text-base font-semibold text-navy-900">Timetable Review</h3>
                  <p className="text-xs text-slate-500">
                    Live schedule validation, workload distribution, and clash checks.
                  </p>
                </div>
                {review.facultyClashes.length > 0 ||
                  review.sectionClashes.length > 0 ||
                  review.unassignedSlots.length > 0 ||
                  review.warnings.length > 0 ? (
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => setIsValidationModalOpen(true)}
                    className="border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100 text-xs shadow-2xs font-semibold"
                  >
                    <ShieldAlert className="mr-1.5 h-3.5 w-3.5 text-rose-600" />
                    Open Detailed Clash Report Dialog
                  </Button>
                ) : null}
              </div>
              {review.unchanged ? (
                <div className="mb-4 rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-navy-900">
                  {review.message ??
                    "No changes since the last published timetable. Publishing is not required."}
                </div>
              ) : null}
              <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3 text-sm">
                <div>
                  <p className="font-medium text-navy-900">Assigned Classes</p>
                  <p className="text-slate-600">{review.assignedCount}</p>
                </div>
                <div>
                  <p className="font-medium text-navy-900">Unassigned Hours</p>
                  <ul className="mt-1 list-disc pl-4 text-slate-600">
                    {review.unassignedSlots.length === 0 ? (
                      <li>None</li>
                    ) : (
                      review.unassignedSlots.slice(0, 12).map((item) => (
                        <li key={item}>{item}</li>
                      ))
                    )}
                  </ul>
                </div>
                <div>
                  <p className="font-medium text-navy-900">Section Clashes</p>
                  <ul className="mt-1 list-disc pl-4 text-slate-600">
                    {review.sectionClashes.length === 0 ? (
                      <li>None</li>
                    ) : (
                      review.sectionClashes.map((item) => <li key={item}>{item}</li>)
                    )}
                  </ul>
                </div>
                <div>
                  <div className="flex items-center justify-between">
                    <p className="font-medium text-navy-900">Faculty Clashes</p>
                    {review.facultyClashes.length > 0 ? (
                      <span className="rounded-full bg-rose-100 px-2 py-0.5 text-[10px] font-bold text-rose-700">
                        {review.facultyClashes.length} Critical
                      </span>
                    ) : null}
                  </div>
                  <ul className="mt-1 list-disc pl-4 text-slate-600">
                    {review.facultyClashes.length === 0 ? (
                      <li>None</li>
                    ) : (
                      review.facultyClashes.map((item) => (
                        <li key={item} className="text-rose-950 font-medium leading-relaxed">
                          {item}
                        </li>
                      ))
                    )}
                  </ul>
                  {review.facultyClashes.length > 0 ? (
                    <button
                      type="button"
                      onClick={() => setIsValidationModalOpen(true)}
                      className="mt-2 text-xs font-semibold text-rose-600 hover:text-rose-800 underline underline-offset-2 flex items-center gap-1 cursor-pointer"
                    >
                      <span>View breakdown with faculty profiles & hours in dialog</span>
                      <ArrowRight className="h-3 w-3" />
                    </button>
                  ) : null}
                </div>
                <div>
                  <p className="font-medium text-navy-900">Room Clashes</p>
                  <p className="text-slate-600">
                    {review.roomClashes.length === 0
                      ? "Not enforced (no room master)"
                      : review.roomClashes.join("; ")}
                  </p>
                </div>
                <div>
                  <p className="font-medium text-navy-900">Warnings</p>
                  <ul className="mt-1 list-disc pl-4 text-slate-600">
                    {review.warnings.length === 0 ? (
                      <li>None</li>
                    ) : (
                      review.warnings.map((item) => <li key={item}>{item}</li>)
                    )}
                  </ul>
                </div>
              </div>
            </Card>
          ) : null}
        </>
      ) : null}

      {timingContextReady && selectedCollege ? (
        <TimingEditorDrawer
          open={timingsOpen}
          collegeId={Number(filters.collegeId)}
          collegeName={selectedCollege.name}
          academicYear={filters.academicYear}
          semester={Number(filters.semester)}
          onClose={() => setTimingsOpen(false)}
          onSaved={() => {
            void loadPlanner();
          }}
        />
      ) : null}

      <CombineSectionsModal
        isOpen={combineOpen}
        onClose={() => setCombineOpen(false)}
        availableSections={(() => {
          const bId = filters.branchId !== "all" && filters.branchId ? Number(filters.branchId) : planner?.context?.branchId;
          const list = masters?.sections
            ?.filter((s) => Number(s.branchId) === Number(bId))
            ?.map((s) => s.name) ?? [];
          return list;
        })()}
        initialTickedSections={
          filters.section && filters.section !== "all" ? [filters.section] : []
        }
        currentSection={filters.section}
        context={{
          collegeId: filters.collegeId !== "all" ? filters.collegeId : planner?.context?.collegeId ?? undefined,
          courseId: filters.courseId !== "all" ? filters.courseId : planner?.context?.courseId ?? undefined,
          branchId: (filters.branchId !== "all" ? filters.branchId : planner?.context?.branchId) ?? undefined,
          academicYear: filters.academicYear || planner?.context?.academicYear,
          batch: filters.batch !== "all" ? filters.batch : planner?.context?.batch,
          year: (filters.year !== "all" ? filters.year : planner?.context?.year) ?? undefined,
          semester: (filters.semester !== "all" ? filters.semester : planner?.context?.semester) ?? undefined,
          collegeName: selectedCollege?.name || planner?.context?.college,
          branchName: selectedBranch?.name || planner?.context?.branch,
        }}
        onSuccess={async (mainSec, targetSecs) => {
          setInfo(
            `Timetable combined! Section ${targetSecs.join(", ")} now has the identical schedule as Section ${mainSec}.`,
          );
          if (targetSecs[0]) {
            setFilters({ section: targetSecs[0] });
          }
          await loadPlanner();
        }}
      />

      {selected && planner ? (
        <LabPeriodSelectionModal
          isOpen={labModalOpen}
          onClose={() => setLabModalOpen(false)}
          day={selected.day}
          currentSlotId={selected.slotId}
          assignableSlots={assignableClassSlots}
          existingSlotsSummary={existingSlotsSummary}
          initialSelectedSlotIds={selectedPeriodSlotIds}
          onConfirm={(slotIds) => {
            setSelectedPeriodSlotIds(slotIds);
          }}
        />
      ) : null}

      <AssignClassTeacherModal
        open={assignTeacherOpen}
        onClose={() => setAssignTeacherOpen(false)}
        sectionInfo={
          planner
            ? {
              collegeId: planner.context.collegeId ?? 0,
              collegeName: planner.context.college,
              courseId: planner.context.courseId ?? 0,
              courseName: planner.context.course,
              branchId: planner.context.branchId ?? 0,
              branchName: planner.context.branch,
              batch: planner.context.batch,
              year: planner.context.year,
              semester: planner.context.semester,
              sectionName: planner.context.section,
              studentCount: planner.context.studentCount,
              academicYearLabel: planner.context.academicYear,
              currentTeacher: classTeacher,
            }
            : null
        }
        onAssigned={(teacher) => {
          setClassTeacher(teacher);
          setInfo(
            `Assigned ${teacher.facultyName} as Class Teacher for Section ${planner?.context.section}.`
          );
        }}
      />

      <FacultyWeeklySlotsModal
        isOpen={facultySlotsModalOpen}
        onClose={() => setFacultySlotsModalOpen(false)}
        assignments={assignments}
        slotsByDay={planner?.slotsByDay}
        days={planner?.days}
        allFaculty={planner?.faculty}
        classTeacher={classTeacher}
        context={{
          collegeName: selectedCollege?.name || planner?.context?.college,
          courseName: selectedCourse?.name,
          branchName: selectedBranch?.name || planner?.context?.branch,
          section: filters.section,
          batch: filters.batch !== "all" ? filters.batch : planner?.context?.batch,
          year: filters.year !== "all" ? filters.year : planner?.context?.year,
          semester: filters.semester !== "all" ? filters.semester : planner?.context?.semester,
          academicYear: filters.academicYear || planner?.context?.academicYear,
          planId: planner?.context?.planId,
          versionNo: planner?.context?.versionNo,
          status: planner?.context?.status,
        }}
      />

      <TimetablePublishSuccessModal
        isOpen={Boolean(publishSuccessInfo)}
        onClose={() => setPublishSuccessInfo(null)}
        info={publishSuccessInfo}
        onPrint={() => {
          setPublishSuccessInfo(null);
          setTimeout(() => {
            window.print();
          }, 150);
        }}
      />

      <TimetableValidationModal
        isOpen={isValidationModalOpen}
        onClose={() => setIsValidationModalOpen(false)}
        review={review}
        onPublishAnyway={canPublish ? handleForcePublish : undefined}
        isPublishingAnyway={busy}
        context={{
          collegeName: selectedCollege?.name || planner?.context?.college,
          courseName: selectedCourse?.name,
          branchName: selectedBranch?.name || planner?.context?.branch,
          section: filters.section,
          batch: filters.batch !== "all" ? filters.batch : planner?.context?.batch,
          year: filters.year !== "all" ? filters.year : planner?.context?.year,
          semester: filters.semester !== "all" ? filters.semester : planner?.context?.semester,
          academicYear: filters.academicYear || planner?.context?.academicYear,
          planId: planner?.context.planId ?? null,
        }}
      />

      {/* Notice modal when HOD attempts to publish an already-published timetable (second time) */}
      {hodNoticeModalOpen ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm animate-in fade-in">
          <div className="w-full max-w-lg rounded-2xl border border-amber-200 bg-white p-6 shadow-2xl">
            <div className="flex items-start gap-3">
              <div className="rounded-full bg-amber-100 p-2.5 text-amber-700 shrink-0">
                <HelpCircle className="h-6 w-6" />
              </div>
              <div>
                <h3 className="text-lg font-bold text-navy-950">Timetable Modification Notice</h3>
                <p className="mt-1 text-xs text-slate-600">
                  This master timetable is already published (Version {planner?.context.versionNo ?? 1}).
                </p>
                <p className="mt-2 text-sm font-semibold text-amber-900">
                  Is this for today&apos;s edits or Master Timetable publish?
                </p>
              </div>
            </div>

            <div className="mt-6 grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                onClick={handleNoticeTodayOnly}
                className="group flex flex-col justify-between rounded-xl border border-sky-200 bg-sky-50/50 p-4 text-left hover:border-sky-400 hover:bg-sky-50 transition shadow-sm"
              >
                <div>
                  <div className="flex items-center gap-2 text-sky-800 font-bold text-sm">
                    <CalendarCheck className="h-4 w-4 text-sky-600" />
                    Today Only
                  </div>
                  <p className="mt-2 text-xs text-slate-600 leading-relaxed">
                    Make temporary changes or substitutions for today only without changing the permanent Master Timetable.
                  </p>
                </div>
                <div className="mt-4 flex items-center text-xs font-semibold text-sky-700 group-hover:text-sky-900">
                  Go to Today Timetable &rarr;
                </div>
              </button>

              <button
                type="button"
                onClick={handleNoticeMasterTimetable}
                className="group flex flex-col justify-between rounded-xl border border-amber-300 bg-amber-50/50 p-4 text-left hover:border-amber-500 hover:bg-amber-50 transition shadow-sm"
              >
                <div>
                  <div className="flex items-center gap-2 text-amber-900 font-bold text-sm">
                    <FileText className="h-4 w-4 text-amber-600" />
                    Master Timetable
                  </div>
                  <p className="mt-2 text-xs text-slate-600 leading-relaxed">
                    Permanent master timetable changes require approval from the Principal. Submit request for review.
                  </p>
                </div>
                <div className="mt-4 flex items-center text-xs font-semibold text-amber-800 group-hover:text-amber-950">
                  Request Principal Approval &rarr;
                </div>
              </button>
            </div>

            <div className="mt-6 flex justify-end">
              <Button
                variant="secondary"
                size="sm"
                onClick={() => setHodNoticeModalOpen(false)}
              >
                Cancel
              </Button>
            </div>
          </div>
        </div>
      ) : null}

      {/* Master Timetable Modification Mandatory Reason & Remarks Modal */}
      {requestPrincipalModalOpen ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs animate-in fade-in overflow-y-auto">
          <div className="w-full max-w-2xl rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl my-8">
            <div className="flex items-start justify-between border-b border-slate-100 pb-3.5">
              <div className="flex items-center gap-3">
                <div className={cn(
                  "flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border shadow-2xs",
                  detectedFacultyChanges.length > 0
                    ? "bg-indigo-50 border-indigo-200 text-indigo-700"
                    : "bg-amber-50 border-amber-200 text-amber-700"
                )}>
                  {detectedFacultyChanges.length > 0 ? (
                    <ArrowRightLeft className="h-5 w-5" />
                  ) : (
                    <FileText className="h-5 w-5" />
                  )}
                </div>
                <div>
                  <h3 className="text-base font-bold text-navy-950">
                    {modalActionType === "request_principal"
                      ? detectedFacultyChanges.length > 0
                        ? "Faculty Reassignment — Request Principal Approval"
                        : "Master Timetable Modification — Request Principal Approval"
                      : "Publish Master Timetable — Faculty Reassignment"}
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {detectedFacultyChanges.length > 0
                      ? "Audit trail justification is mandatory when reassigning faculty on the Master Timetable."
                      : "Provide remarks explaining the proposed schedule modifications for Principal review."}
                  </p>
                </div>
              </div>
              <button
                onClick={() => setRequestPrincipalModalOpen(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600 transition"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 space-y-4 max-h-[75vh] overflow-y-auto pr-1">
              {/* Context metadata strip */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 rounded-xl border border-slate-200 bg-slate-50/80 p-3 text-xs">
                <div>
                  <span className="block text-slate-500 font-medium">Department</span>
                  <span className="font-bold text-navy-900 truncate block">
                    {selectedBranch?.name || planner?.context.branch}
                  </span>
                </div>
                <div>
                  <span className="block text-slate-500 font-medium">Semester & Sec</span>
                  <span className="font-bold text-navy-900 truncate block">
                    Sem {planner?.context.semester ?? "—"} {filters.section ? `(${filters.section})` : ""}
                  </span>
                </div>
                <div>
                  <span className="block text-slate-500 font-medium">Academic Year</span>
                  <span className="font-bold text-navy-900 truncate block">
                    {planner?.context.academicYear ?? "—"}
                  </span>
                </div>
                <div>
                  <span className="block text-slate-500 font-medium">Timetable Version</span>
                  <span className="font-bold text-navy-900 truncate block">
                    v{planner?.context.versionNo ?? 1} ➔ v{(planner?.context.versionNo ?? 1) + 1}
                  </span>
                </div>
              </div>

              {/* Detected Faculty Changes Breakdown */}
              {detectedFacultyChanges.length > 0 ? (
                <div className="rounded-xl border border-slate-200 bg-white overflow-hidden shadow-2xs">
                  <div className="bg-slate-50/90 px-3.5 py-2 border-b border-slate-200 text-[11px] font-semibold text-slate-600 flex items-center justify-between">
                    <span className="flex items-center gap-1.5">
                      <span className="flex h-4 w-4 items-center justify-center rounded-full bg-indigo-600 text-white text-[10px] font-bold">
                        {detectedFacultyChanges.length}
                      </span>
                      Shifted Faculty Allocation{detectedFacultyChanges.length > 1 ? "s" : ""}
                    </span>
                    <span className="text-slate-400 text-[10px] font-normal">From Published Baseline</span>
                  </div>
                  <div className="divide-y divide-slate-100 max-h-44 overflow-y-auto">
                    {detectedFacultyChanges.map((ch, idx) => (
                      <div key={idx} className="p-2.5 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2 hover:bg-slate-50/40 transition">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="shrink-0 rounded bg-slate-100 px-1.5 py-0.5 font-bold text-[11px] text-navy-900 border border-slate-200">
                            {ch.day} · {ch.slotLabel}
                          </span>
                          <span className="font-semibold text-navy-950 truncate">
                            {ch.subjectName}
                          </span>
                          {ch.batchLabel ? (
                            <span className="text-[10px] bg-indigo-50 text-indigo-700 font-bold px-1.5 py-0.5 rounded border border-indigo-200 shrink-0">
                              {ch.batchLabel}
                            </span>
                          ) : null}
                        </div>
                        <div className="flex items-center gap-2 text-xs shrink-0">
                          <span className="text-slate-400 line-through truncate max-w-[130px]" title={ch.previousFaculty}>
                            {ch.previousFaculty}
                          </span>
                          <ArrowRight className="h-3 w-3 text-slate-400 shrink-0" />
                          <span className="font-bold text-emerald-800 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200 truncate max-w-[150px]" title={ch.newFaculty}>
                            {ch.newFaculty}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ) : (
                <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-3 text-xs text-slate-600 flex items-center gap-2.5">
                  <FileText className="h-4 w-4 text-slate-400 shrink-0" />
                  <span>General schedule, classroom, or subject modification request.</span>
                </div>
              )}

              {/* Mandatory Reason Selection (ONLY when faculty is shifted) */}
              {detectedFacultyChanges.length > 0 ? (
                <div>
                  <label className="block text-xs font-bold text-slate-800 mb-1.5">
                    Reason for Faculty Shift <span className="text-rose-600 font-black">* (Mandatory Selection)</span>
                  </label>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {FACULTY_CHANGE_REASONS.map((r) => {
                      const isSelected = facultyChangeCategory === r.key;
                      const IconComponent = r.icon;
                      return (
                        <button
                          key={r.key}
                          type="button"
                          onClick={() => setFacultyChangeCategory(r.key)}
                          className={cn(
                            "flex items-start gap-2.5 rounded-xl border p-2.5 text-left transition",
                            isSelected
                              ? "border-navy-800 bg-navy-50/60 shadow-xs ring-1 ring-navy-800/30"
                              : "border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50/70"
                          )}
                        >
                          <div className={cn(
                            "flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border transition mt-0.5",
                            isSelected
                              ? "bg-navy-900 border-navy-900 text-white"
                              : "bg-slate-100 border-slate-200 text-slate-600"
                          )}>
                            <IconComponent className="h-3.5 w-3.5" />
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center justify-between">
                              <span className={cn(
                                "text-xs font-bold leading-tight",
                                isSelected ? "text-navy-950" : "text-slate-800"
                              )}>
                                {r.label}
                              </span>
                              <span className={cn(
                                "h-3.5 w-3.5 rounded-full border flex items-center justify-center shrink-0 ml-1.5",
                                isSelected
                                  ? "border-navy-900 bg-navy-900 text-white"
                                  : "border-slate-300 bg-white"
                              )}>
                                {isSelected ? <Check className="h-2 w-2" /> : null}
                              </span>
                            </div>
                            <p className="text-[11px] leading-tight text-slate-500 mt-1 line-clamp-2">
                              {r.shortDesc}
                            </p>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ) : null}

              {/* Mandatory Detailed Remarks */}
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-xs font-bold text-slate-800">
                    {detectedFacultyChanges.length > 0 ? "Detailed Remarks & Justification" : "Modification Remarks"} <span className="text-rose-600 font-black">* (Mandatory)</span>
                  </label>
                  <span className={cn(
                    "text-[11px] font-medium",
                    facultyChangeRemarks.trim().length >= (detectedFacultyChanges.length > 0 ? 10 : 5) ? "text-emerald-700" : "text-slate-400"
                  )}>
                    {facultyChangeRemarks.trim().length} characters (min {detectedFacultyChanges.length > 0 ? 10 : 5})
                  </span>
                </div>
                <textarea
                  rows={3}
                  value={facultyChangeRemarks}
                  onChange={(e) => setFacultyChangeRemarks(e.target.value)}
                  placeholder={
                    detectedFacultyChanges.length > 0
                      ? "Enter detailed explanation of why this faculty shift is required (e.g. syllabus completed on 10 Nov; handing over to next faculty; workload adjustment)..."
                      : "Describe the proposed modifications for the Principal's review (e.g. room relocation, schedule timing adjustments)..."
                  }
                  className={cn(
                    "w-full rounded-xl border p-3 text-xs text-slate-800 placeholder:text-slate-400 outline-none transition",
                    facultyChangeRemarks.trim().length >= (detectedFacultyChanges.length > 0 ? 10 : 5)
                      ? "border-slate-300 focus:border-navy-700 focus:ring-1 focus:ring-navy-700"
                      : "border-amber-300 bg-amber-50/20 focus:border-amber-500 focus:ring-1 focus:ring-amber-500"
                  )}
                />
              </div>
            </div>

            <div className="mt-5 flex flex-col sm:flex-row items-center justify-between gap-3 border-t border-slate-100 pt-3">
              <div className="text-xs text-slate-500">
                {detectedFacultyChanges.length > 0 && !facultyChangeCategory ? (
                  <span className="text-rose-600 font-semibold">• Reason category selection is required</span>
                ) : facultyChangeRemarks.trim().length < (detectedFacultyChanges.length > 0 ? 10 : 5) ? (
                  <span className="text-amber-700 font-semibold">• Detailed remarks (min {detectedFacultyChanges.length > 0 ? 10 : 5} chars) are required</span>
                ) : (
                  <span className="text-emerald-700 font-semibold flex items-center gap-1">
                    <Check className="h-3.5 w-3.5" /> Ready to {modalActionType === "request_principal" ? "submit request" : "publish"}
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2 self-end sm:self-auto">
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => setRequestPrincipalModalOpen(false)}
                  disabled={submittingRequest || busy}
                >
                  Cancel
                </Button>
                <Button
                  size="sm"
                  className="bg-navy-900 hover:bg-navy-800 text-white font-semibold shadow-sm"
                  onClick={() => {
                    if (modalActionType === "request_principal") {
                      void handleSubmitRequestToPrincipal();
                    } else {
                      void executeDirectPublish(facultyChangeCategory, facultyChangeRemarks.trim());
                    }
                  }}
                  disabled={
                    submittingRequest ||
                    busy ||
                    (detectedFacultyChanges.length > 0 && !facultyChangeCategory) ||
                    facultyChangeRemarks.trim().length < (detectedFacultyChanges.length > 0 ? 10 : 5)
                  }
                >
                  {modalActionType === "request_principal" ? (
                    <Send className="mr-1.5 h-3.5 w-3.5" />
                  ) : (
                    <CheckCircle2 className="mr-1.5 h-3.5 w-3.5" />
                  )}
                  {submittingRequest || busy
                    ? "Processing..."
                    : modalActionType === "request_principal"
                    ? "Submit to Principal"
                    : "Confirm & Publish Timetable"}
                </Button>
              </div>
            </div>
          </div>
        </div>
      ) : null}
      <SubjectSemesterCalendarModal
        open={calendarAlloc != null}
        onClose={() => setCalendarAlloc(null)}
        allocation={calendarAlloc}
        startDate={planner?.semesterDates?.startDate}
        endDate={planner?.semesterDates?.endDate}
        classLabel={
          planner?.context
            ? [
                planner.context.branch,
                planner.context.year ? `Yr ${planner.context.year}` : null,
                planner.context.semester ? `Sem ${planner.context.semester}` : null,
                planner.context.section ? `Sec ${planner.context.section}` : null,
              ]
                .filter(Boolean)
                .join(" • ")
            : undefined
        }
      />
      <RevokeTimetableModal
        open={revokeOpen}
        planId={planner?.context.planId ?? null}
        title={
          planner?.context
            ? [
                planner.context.branch,
                planner.context.year ? `Y${planner.context.year}` : null,
                planner.context.semester ? `S${planner.context.semester}` : null,
                planner.context.section ? `Sec ${planner.context.section}` : null,
              ]
                .filter(Boolean)
                .join(" • ")
            : undefined
        }
        onClose={() => setRevokeOpen(false)}
        onSuccess={(res) => {
          setViewPublishedOnly(false);
          setInfo(
            res.status === "draft"
              ? `Version ${res.versionNo} moved to Draft.`
              : `Version ${res.versionNo} published successfully.`,
          );
          void loadPlanner();
        }}
      />
    </div>
  );
}
