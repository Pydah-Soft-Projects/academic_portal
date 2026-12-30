"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  ExternalLink,
  FlaskConical,
  GitCompare,
  Loader2,
  Plus,
  RefreshCw,
  Rocket,
  Save,
  Send,
  ShieldAlert,
  Trash2,
  User,
  X,
} from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { useAcademicContext } from "@/components/layout/AcademicProvider";
import { apiFetch } from "@/lib/api";
import { cn } from "@/lib/cn";
import {
  isNonClassTimingSlot,
  timingSlotDisplayLabel,
} from "@/features/timetables/timing-slot-utils";

const DAY_ORDER = ["MON", "TUE", "WED", "THUR", "FRI", "SAT"] as const;
const DAY_LABELS: Record<string, string> = {
  MON: "Monday",
  TUE: "Tuesday",
  WED: "Wednesday",
  THUR: "Thursday",
  FRI: "Friday",
  SAT: "Saturday",
  SUN: "Sunday",
};

type TimingSlot = {
  id: number;
  label: string;
  startTime: string;
  endTime: string;
  slotType: string;
  isAssignable: boolean;
  dayOfWeek?: string;
  dayLabel?: string;
};

type SandboxSubject = {
  id: number;
  code: string;
  name: string;
  type: string;
  credits?: number | null;
};

type FacultyOption = {
  hrmsEmployeeId: string;
  name: string;
  division: string;
  department: string;
  designation: string;
};

type SandboxAssignment = {
  dayOfWeek: string;
  timingSlotId: number;
  subjectId: number | null;
  subjectCode: string;
  subjectName: string;
  entryType: "theory" | "lab" | "other";
  hrmsEmployeeId: string;
  facultyName: string;
  roomLabel: string;
  batchLabel: string;
  customLabel: string;
};

type SandboxTarget = {
  key: string;
  collegeId: number;
  courseId: number;
  courseName: string;
  branchId: number;
  branchName: string;
  branchCode: string | null;
  academicYear: string;
  year: number | null;
  semester: number;
  section: string | null;
};

type SandboxTargetLoaded = {
  key: string;
  timing: {
    id: number;
    name: string;
    slots: TimingSlot[];
  } | null;
  subjects: SandboxSubject[];
  semesterDates?: { startDate: string | null; endDate: string | null };
  plan: {
    id: number;
    status: string;
    versionNo: number;
    notes: string | null;
  } | null;
  publishedSource: {
    id: number;
    versionNo: number;
    entriesCount: number;
    entries: SandboxAssignment[];
  } | null;
};

type SandboxOverlap = {
  otherKey: string;
  otherLabel: string;
  dayOfWeek: string;
  facultyName: string;
  hrmsEmployeeId: string;
  timeRange: string;
  subjectLabel: string;
};

type SandboxPublicationItem = {
  planId: number;
  key: string;
  collegeId: number;
  collegeName: string;
  courseId: number;
  courseName: string;
  branchId: number;
  branchName: string;
  branchCode: string | null;
  academicYear: string;
  batch: string;
  year: number | null;
  semester: number;
  section: string | null;
  status: string;
  versionNo: number;
  notes: string | null;
  entriesCount: number;
  createdByName: string | null;
  createdByHrms: string | null;
  publishedByName: string | null;
  publishedByHrms: string | null;
  publishedAt: string | null;
  updatedAt: string | null;
  masterPlanId: number | null;
  masterVersionNo: number | null;
  masterSyncStatus?: "no_master" | "matches_master" | "differs_from_master";
  masterDiffSummary?: {
    changedCount: number;
    addedCount: number;
    removedCount: number;
    totalChanges: number;
  } | null;
};

type MasterClashDetail = {
  facultyLinkId: number;
  facultyName: string;
  facultyEmpCode?: string | null;
  dayOfWeek: string;
  dayLabel: string;
  startTime: string;
  endTime: string;
  slotLabel?: string | null;
  currentSubject?: string | null;
  currentSubjectCode?: string | null;
  conflictingPlanId?: number | null;
  conflictingPlanLabel?: string | null;
  conflictingBranch?: string | null;
  conflictingCourse?: string | null;
  conflictingSection?: string | null;
  conflictingSemester?: number | null;
  conflictingYear?: number | null;
  conflictingSubject?: string | null;
  conflictingTimeSlot?: string | null;
  message: string;
};

type MasterPublishPreview = {
  targets: Array<{
    key: string;
    label: string;
    existingMasterPlanId: number | null;
    existingMasterVersionNo: number | null;
    assignedCount: number;
    unassignedSlots: string[];
    sectionClashes: string[];
    masterClashDetails: MasterClashDetail[];
    sandboxClashDetails: MasterClashDetail[];
    allClashDetails: MasterClashDetail[];
    warnings: string[];
    hasConflicts: boolean;
  }>;
  totalMasterClashes: number;
  totalSandboxClashes: number;
  totalSectionClashes: number;
  totalUnassigned: number;
  totalConflicts: number;
  hasConflicts: boolean;
};

type CompareSlotItem = {
  subjectCode: string | null;
  subjectName: string;
  facultyName: string | null;
  facultyHrms: string | null;
  roomLabel: string | null;
  batchLabel: string | null;
  customLabel: string | null;
  entryType: string;
};

type MasterCompareResponse = {
  publication: SandboxPublicationItem;
  sandboxPlan: {
    id: number;
    status: string;
    versionNo: number;
    academicYear: string;
    year: number | null;
    semester: number | null;
    section: string | null;
  };
  masterPlan: {
    id: number;
    status: string;
    versionNo: number;
    publishedAt: string | null;
  } | null;
  summary: {
    totalSlots: number;
    changedCount: number;
    addedCount: number;
    removedCount: number;
    unchangedCount: number;
  };
  diffs: Array<{
    key: string;
    dayOfWeek: string;
    dayLabel: string;
    startTime: string;
    endTime: string;
    slotLabel: string;
    status: "changed" | "added" | "removed" | "unchanged";
    masterItems: CompareSlotItem[];
    sandboxItems: CompareSlotItem[];
  }>;
};

const SPECIAL_PERIOD_SUGGESTIONS = ["Library", "Sports"] as const;

const SUBJECT_SPECIAL_CLASSES = [
  { value: "__special__Aptitude", label: "Aptitude" },
  { value: "__special__Soft Skills", label: "Soft Skills" },
] as const;

function resolveSpecialSubjectLabel(subjectValue: string): string | null {
  const found = SUBJECT_SPECIAL_CLASSES.find((s) => s.value === subjectValue);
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

function parseMinutes(t: string | undefined | null): number {
  if (!t) return 0;
  const parts = String(t).slice(0, 5).split(":");
  return (Number(parts[0]) || 0) * 60 + (Number(parts[1]) || 0);
}

/**
 * Returns true only when two time ranges partially overlap (different period boundaries).
 * Exact same period (startA === startB && endA === endB) is allowed in Sandbox
 * for shared/combined faculty assignments across sections or courses.
 */
function isPartialTimeOverlap(startA: number, endA: number, startB: number, endB: number): boolean {
  if (startA === startB && endA === endB) return false;
  return startA < endB && startB < endA;
}

function formatIstDateTime(value: string | Date | null | undefined): string {
  if (!value) return "—";
  let date: Date;
  if (value instanceof Date) {
    date = value;
  } else {
    const raw = String(value).trim();
    const hasTz = /([Zz]|[+-]\d{2}:?\d{2})$/.test(raw);
    const iso = hasTz ? raw : `${raw.replace(" ", "T")}Z`;
    date = new Date(iso);
  }
  if (Number.isNaN(date.getTime())) return String(value);
  return `${date.toLocaleString("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: true,
  })} IST`;
}

export function TimetableSandboxView() {
  const { masters, filters } = useAcademicContext();
  const searchParams = useSearchParams();
  const autoLoadedPlanIdsRef = useRef<string>("");

  const [collegeId, setCollegeId] = useState<number>(0);
  const [academicYear, setAcademicYear] = useState<string>("");

  // Builder state for adding a target to the sandbox
  const [pickCourseId, setPickCourseId] = useState<number>(0);
  const [pickBranchId, setPickBranchId] = useState<number>(0);
  const [pickYear, setPickYear] = useState<number>(1);
  const [pickSemester, setPickSemester] = useState<number>(1);
  const [pickSection, setPickSection] = useState<string>("");

  const [targets, setTargets] = useState<SandboxTarget[]>([]);
  const [loadedMap, setLoadedMap] = useState<Record<string, SandboxTargetLoaded>>({});
  const [assignmentsByTarget, setAssignmentsByTarget] = useState<
    Record<string, SandboxAssignment[]>
  >({});
  const [promptedPublishedKeys, setPromptedPublishedKeys] = useState<Set<string>>(() => new Set());
  const [publishedPromptQueue, setPublishedPromptQueue] = useState<string[]>([]);
  const [selectedImportKeys, setSelectedImportKeys] = useState<Set<string>>(() => new Set());

  const [activeTab, setActiveTab] = useState<string>("compare");
  const [facultyList, setFacultyList] = useState<FacultyOption[]>([]);
  const [loadingOverview, setLoadingOverview] = useState(false);
  const [saving, setSaving] = useState(false);
  const [publications, setPublications] = useState<SandboxPublicationItem[]>([]);
  const [loadingPublications, setLoadingPublications] = useState(false);
  const [sandboxPageTab, setSandboxPageTab] = useState<
    "configuration" | "in_progress" | "published_master"
  >("configuration");

  const inProgressPublications = useMemo(
    () =>
      publications.filter(
        (pub) =>
          !pub.masterPlanId ||
          pub.masterSyncStatus === "differs_from_master" ||
          pub.masterSyncStatus === "no_master",
      ),
    [publications],
  );

  const publishedMasterPublications = useMemo(
    () =>
      publications.filter(
        (pub) =>
          Boolean(pub.masterPlanId) &&
          pub.masterSyncStatus !== "differs_from_master" &&
          pub.masterSyncStatus !== "no_master",
      ),
    [publications],
  );
  const [previewingMaster, setPreviewingMaster] = useState(false);
  const [publishingMaster, setPublishingMaster] = useState(false);
  const [masterPreviewModal, setMasterPreviewModal] = useState<MasterPublishPreview | null>(null);
  const [loadingComparePlanId, setLoadingComparePlanId] = useState<number | null>(null);
  const [compareModal, setCompareModal] = useState<MasterCompareResponse | null>(null);
  const [compareShowAll, setCompareShowAll] = useState(false);
  const [liveMasterPreview, setLiveMasterPreview] = useState<MasterPublishPreview | null>(null);
  const [loadingLiveMasterPreview, setLoadingLiveMasterPreview] = useState(false);
  const [slotMasterClashes, setSlotMasterClashes] = useState<MasterClashDetail[]>([]);
  const [checkingSlotMaster, setCheckingSlotMaster] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    message: string;
  } | null>(null);

  // Slot modal state
  const [editingCell, setEditingCell] = useState<{
    targetKey: string;
    dayOfWeek: string;
    slot: TimingSlot;
  } | null>(null);
  const [slotMode, setSlotMode] = useState<"subject" | "custom">("subject");
  const [slotSubjectId, setSlotSubjectId] = useState<string>("");
  const [slotFacultySearch, setSlotFacultySearch] = useState("");
  const [slotHrmsId, setSlotHrmsId] = useState("");
  const [slotFacultyName, setSlotFacultyName] = useState("");
  const [slotRoom, setSlotRoom] = useState("");
  const [slotBatch, setSlotBatch] = useState("");
  const [slotCustomLabel, setSlotCustomLabel] = useState("");

  // Initialize college & academic year from masters
  useEffect(() => {
    if (!masters) return;
    if (!collegeId) {
      const defCollege =
        (filters.collegeId !== "all" ? Number(filters.collegeId) : 0) ||
        masters.defaults?.collegeId ||
        masters.colleges?.[0]?.id ||
        0;
      if (defCollege) setCollegeId(defCollege);
    }
    if (!academicYear) {
      const defYear =
        filters.academicYear ||
        masters.defaults?.academicYear ||
        masters.academicYears?.find((y) => y.isActive)?.label ||
        masters.academicYears?.[0]?.label ||
        "";
      if (defYear) setAcademicYear(defYear);
    }
  }, [masters, filters.collegeId, filters.academicYear, collegeId, academicYear]);

  // Courses & branches for picker
  const coursesForCollege = useMemo(() => {
    if (!masters?.courses) return [];
    const excluded = new Set(masters.excludedTimetableCourseIds ?? []);
    return masters.courses.filter(
      (c) => (!collegeId || c.collegeId === collegeId) && !excluded.has(c.id),
    );
  }, [masters, collegeId]);

  useEffect(() => {
    if (coursesForCollege.length > 0 && !coursesForCollege.some((c) => c.id === pickCourseId)) {
      setPickCourseId(coursesForCollege[0]!.id);
    }
  }, [coursesForCollege, pickCourseId]);

  const branchesForCourse = useMemo(() => {
    if (!masters?.branches) return [];
    return masters.branches.filter((b) => b.courseId === pickCourseId);
  }, [masters, pickCourseId]);

  useEffect(() => {
    if (branchesForCourse.length > 0 && !branchesForCourse.some((b) => b.id === pickBranchId)) {
      setPickBranchId(branchesForCourse[0]!.id);
    } else if (branchesForCourse.length === 0) {
      setPickBranchId(0);
    }
  }, [branchesForCourse, pickBranchId]);

  const selectedPickerBranch = useMemo(
    () => branchesForCourse.find((b) => b.id === pickBranchId) ?? null,
    [branchesForCourse, pickBranchId],
  );

  const sectionsForBranch = useMemo(() => {
    if (!masters?.sections || !pickBranchId) return [];
    const names = new Set<string>();
    for (const s of masters.sections) {
      if (s.branchId === pickBranchId && s.name) {
        names.add(s.name);
      }
    }
    return [...names].sort();
  }, [masters, pickBranchId]);

  useEffect(() => {
    if (sectionsForBranch.length > 0) {
      if (!pickSection || !sectionsForBranch.includes(pickSection)) {
        setPickSection(sectionsForBranch[0]!);
      }
    } else {
      setPickSection("");
    }
  }, [sectionsForBranch, pickBranchId]);

  // Load faculty once
  useEffect(() => {
    let cancelled = false;
    async function loadFaculty() {
      try {
        const res = await apiFetch("/timetables/faculty", { cache: "no-store" });
        if (res.ok && !cancelled) {
          const json = await res.json();
          setFacultyList(json.data ?? []);
        }
      } catch {
        // ignore
      }
    }
    void loadFaculty();
    return () => {
      cancelled = true;
    };
  }, []);

  const targetLabel = useCallback((t: SandboxTarget) => {
    const branchLabel = t.branchCode || t.branchName;
    const secLabel = t.section ? ` · Sec ${t.section}` : "";
    return `${t.courseName} · ${branchLabel} · Y${t.year ?? "-"} S${t.semester}${secLabel}`;
  }, []);

  // Load sandbox overview whenever targets change
  const loadSandboxOverview = useCallback(async (currentTargets: SandboxTarget[]) => {
    if (currentTargets.length === 0) {
      setLoadedMap({});
      return;
    }
    setLoadingOverview(true);
    try {
      const res = await apiFetch("/timetables/sandbox/overview", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          targets: currentTargets.map((t) => ({
            key: t.key,
            collegeId: t.collegeId,
            courseId: t.courseId,
            branchId: t.branchId,
            academicYear: t.academicYear,
            year: t.year,
            semester: t.semester,
            section: t.section,
          })),
        }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.message || "Failed to load sandbox overview");
      }
      type RawOverviewEntry = {
        dayOfWeek: string;
        timingSlotId: number;
        subjectId: number | null;
        subjectCode: string | null;
        subjectName: string | null;
        entryType: string;
        hrmsEmployeeId: string | null;
        facultyName: string | null;
        roomLabel: string | null;
        batchLabel: string | null;
        customLabel: string | null;
      };
      const data = (await res.json()) as {
        targets: Array<{
          key: string;
          timing: SandboxTargetLoaded["timing"];
          subjects: SandboxSubject[];
          semesterDates?: { startDate: string | null; endDate: string | null };
          plan: {
            id: number;
            status: string;
            versionNo: number;
            notes: string | null;
            entries: RawOverviewEntry[];
          } | null;
          publishedSource: {
            id: number;
            versionNo: number;
            entriesCount: number;
            entries: RawOverviewEntry[];
          } | null;
        }>;
      };

      const toSandboxAssignments = (rows: RawOverviewEntry[]): SandboxAssignment[] =>
        rows.map((e) => ({
          dayOfWeek: e.dayOfWeek,
          timingSlotId: e.timingSlotId,
          subjectId: e.subjectId,
          subjectCode: e.subjectCode ?? "",
          subjectName: e.subjectName ?? "",
          entryType:
            e.entryType === "lab" ? "lab" : e.entryType === "other" ? "other" : "theory",
          hrmsEmployeeId: e.hrmsEmployeeId ?? "",
          facultyName: e.facultyName ?? "",
          roomLabel: e.roomLabel ?? "",
          batchLabel: e.batchLabel ?? "",
          customLabel: e.customLabel ?? "",
        }));

      const nextLoaded: Record<string, SandboxTargetLoaded> = {};
      const nextAssignments: Record<string, SandboxAssignment[]> = {};
      const newlyAvailablePublished: string[] = [];
      const defaultSelectedImports = new Set<string>();

      for (const item of data.targets ?? []) {
        const pubEntries = item.publishedSource ? toSandboxAssignments(item.publishedSource.entries) : [];
        nextLoaded[item.key] = {
          key: item.key,
          timing: item.timing,
          subjects: item.subjects ?? [],
          semesterDates: item.semesterDates ?? { startDate: null, endDate: null },
          plan: item.plan
            ? {
                id: item.plan.id,
                status: item.plan.status,
                versionNo: item.plan.versionNo,
                notes: item.plan.notes,
              }
            : null,
          publishedSource: item.publishedSource
            ? {
                id: item.publishedSource.id,
                versionNo: item.publishedSource.versionNo,
                entriesCount: item.publishedSource.entriesCount,
                entries: pubEntries,
              }
            : null,
        };
        nextAssignments[item.key] = item.plan ? toSandboxAssignments(item.plan.entries) : [];

        if (
          item.publishedSource &&
          item.publishedSource.entriesCount > 0 &&
          !promptedPublishedKeys.has(item.key)
        ) {
          newlyAvailablePublished.push(item.key);
          if (!item.plan) {
            defaultSelectedImports.add(item.key);
          }
        }
      }
      setLoadedMap(nextLoaded);
      setAssignmentsByTarget((prev) => {
        const merged: Record<string, SandboxAssignment[]> = {};
        for (const t of currentTargets) {
          merged[t.key] = prev[t.key] ?? nextAssignments[t.key] ?? [];
        }
        return merged;
      });
      if (newlyAvailablePublished.length > 0) {
        setPromptedPublishedKeys((prev) => {
          const next = new Set(prev);
          for (const k of newlyAvailablePublished) next.add(k);
          return next;
        });
        setPublishedPromptQueue(newlyAvailablePublished);
        setSelectedImportKeys(defaultSelectedImports);
      }
    } catch (err) {
      setFeedback({
        type: "error",
        message: err instanceof Error ? err.message : "Failed to load sandbox",
      });
    } finally {
      setLoadingOverview(false);
    }
  }, []);

  const handleAddTarget = () => {
    if (!collegeId || !academicYear || !pickCourseId || !pickBranchId) return;
    const course = coursesForCollege.find((c) => c.id === pickCourseId);
    const branch = branchesForCourse.find((b) => b.id === pickBranchId);
    if (!course || !branch) return;

    const sectionVal = pickSection.trim() || null;
    const key = `${collegeId}:${academicYear}:${pickCourseId}:${pickBranchId}:${pickYear}:${pickSemester}:${sectionVal ?? ""}`;
    if (targets.some((t) => t.key === key)) {
      setFeedback({ type: "error", message: "This timetable is already added to the sandbox." });
      return;
    }

    const nextTarget: SandboxTarget = {
      key,
      collegeId,
      courseId: pickCourseId,
      courseName: course.code || course.name,
      branchId: pickBranchId,
      branchName: branch.name,
      branchCode: branch.code,
      academicYear,
      year: pickYear,
      semester: pickSemester,
      section: sectionVal,
    };

    const nextTargets = [...targets, nextTarget];
    setTargets(nextTargets);
    setActiveTab(key);
    setFeedback(null);
    void loadSandboxOverview(nextTargets);
  };

  const handleRemoveTarget = (key: string) => {
    const nextTargets = targets.filter((t) => t.key !== key);
    setTargets(nextTargets);
    setAssignmentsByTarget((prev) => {
      const copy = { ...prev };
      delete copy[key];
      return copy;
    });
    if (activeTab === key) {
      setActiveTab(nextTargets[0]?.key ?? "compare");
    }
  };

  // Compute sandbox-only overlaps between the selected sandbox timetables (never outer published!)
  const sandboxOverlapsByCell = useMemo(() => {
    const map = new Map<string, SandboxOverlap[]>();
    if (targets.length < 2) return map;

    for (const tA of targets) {
      const slotsA = loadedMap[tA.key]?.timing?.slots ?? [];
      const slotMapA = new Map(slotsA.map((s) => [s.id, s]));
      const entriesA = assignmentsByTarget[tA.key] ?? [];

      for (const a of entriesA) {
        if (!a.hrmsEmployeeId) continue;
        const slotA = slotMapA.get(a.timingSlotId);
        if (!slotA) continue;
        const startA = parseMinutes(slotA.startTime);
        const endA = parseMinutes(slotA.endTime);

        for (const tB of targets) {
          if (tB.key === tA.key) continue;
          const slotsB = loadedMap[tB.key]?.timing?.slots ?? [];
          const slotMapB = new Map(slotsB.map((s) => [s.id, s]));
          const entriesB = assignmentsByTarget[tB.key] ?? [];

          for (const b of entriesB) {
            if (b.dayOfWeek !== a.dayOfWeek || b.hrmsEmployeeId !== a.hrmsEmployeeId) continue;
            const slotB = slotMapB.get(b.timingSlotId);
            if (!slotB) continue;
            const startB = parseMinutes(slotB.startTime);
            const endB = parseMinutes(slotB.endTime);
            if (isPartialTimeOverlap(startA, endA, startB, endB)) {
              const cellKey = `${tA.key}|${a.dayOfWeek}|${a.timingSlotId}`;
              const list = map.get(cellKey) ?? [];
              list.push({
                otherKey: tB.key,
                otherLabel: targetLabel(tB),
                dayOfWeek: a.dayOfWeek,
                facultyName: a.facultyName || a.hrmsEmployeeId,
                hrmsEmployeeId: a.hrmsEmployeeId,
                timeRange: `${String(slotB.startTime).slice(0, 5)}-${String(slotB.endTime).slice(0, 5)}`,
                subjectLabel: b.subjectName || b.subjectCode || b.customLabel || "Class",
              });
              map.set(cellKey, list);
            }
          }
        }
      }
    }
    return map;
  }, [targets, loadedMap, assignmentsByTarget, targetLabel]);

  const { sandboxOverlapIssues, specialValidationIssues } = useMemo(() => {
    const overlapIssues: Array<{
      id: string;
      dayOfWeek: string;
      facultyName: string;
      hrmsEmployeeId: string;
      keyA: string;
      labelA: string;
      timeA: string;
      subjectA: string;
      keyB: string;
      labelB: string;
      timeB: string;
      subjectB: string;
    }> = [];
    const seenPairs = new Set<string>();

    for (let i = 0; i < targets.length; i++) {
      const tA = targets[i]!;
      const slotsA = loadedMap[tA.key]?.timing?.slots ?? [];
      const slotMapA = new Map(slotsA.map((s) => [s.id, s]));
      const entriesA = assignmentsByTarget[tA.key] ?? [];

      for (const a of entriesA) {
        if (!a.hrmsEmployeeId) continue;
        const slotA = slotMapA.get(a.timingSlotId);
        if (!slotA) continue;
        const startA = parseMinutes(slotA.startTime);
        const endA = parseMinutes(slotA.endTime);

        for (let j = i + 1; j < targets.length; j++) {
          const tB = targets[j]!;
          const slotsB = loadedMap[tB.key]?.timing?.slots ?? [];
          const slotMapB = new Map(slotsB.map((s) => [s.id, s]));
          const entriesB = assignmentsByTarget[tB.key] ?? [];

          for (const b of entriesB) {
            if (b.dayOfWeek !== a.dayOfWeek || b.hrmsEmployeeId !== a.hrmsEmployeeId) continue;
            const slotB = slotMapB.get(b.timingSlotId);
            if (!slotB) continue;
            const startB = parseMinutes(slotB.startTime);
            const endB = parseMinutes(slotB.endTime);
            if (isPartialTimeOverlap(startA, endA, startB, endB)) {
              const pairId = `${tA.key}|${a.dayOfWeek}|${a.timingSlotId}__${tB.key}|${b.timingSlotId}|${a.hrmsEmployeeId}`;
              if (seenPairs.has(pairId)) continue;
              seenPairs.add(pairId);
              overlapIssues.push({
                id: pairId,
                dayOfWeek: a.dayOfWeek,
                facultyName: a.facultyName || a.hrmsEmployeeId,
                hrmsEmployeeId: a.hrmsEmployeeId,
                keyA: tA.key,
                labelA: targetLabel(tA),
                timeA: `${String(slotA.startTime).slice(0, 5)}–${String(slotA.endTime).slice(0, 5)}`,
                subjectA: a.customLabel || a.subjectName || a.subjectCode || "Class",
                keyB: tB.key,
                labelB: targetLabel(tB),
                timeB: `${String(slotB.startTime).slice(0, 5)}–${String(slotB.endTime).slice(0, 5)}`,
                subjectB: b.customLabel || b.subjectName || b.subjectCode || "Class",
              });
            }
          }
        }
      }
    }

    const specialIssues: Array<{
      id: string;
      targetKey: string;
      targetLabel: string;
      dayOfWeek: string;
      slotLabel: string;
      message: string;
    }> = [];
    for (const t of targets) {
      const slots = loadedMap[t.key]?.timing?.slots ?? [];
      const slotMap = new Map(slots.map((s) => [s.id, s]));
      for (const entry of assignmentsByTarget[t.key] ?? []) {
        const msg = getSpecialSlotConflict(entry);
        if (msg) {
          const sl = slotMap.get(entry.timingSlotId);
          specialIssues.push({
            id: `${t.key}|${entry.dayOfWeek}|${entry.timingSlotId}`,
            targetKey: t.key,
            targetLabel: targetLabel(t),
            dayOfWeek: entry.dayOfWeek,
            slotLabel: sl
              ? `${timingSlotDisplayLabel(sl)} (${String(sl.startTime).slice(0, 5)}–${String(sl.endTime).slice(0, 5)})`
              : `Slot ${entry.timingSlotId}`,
            message: msg,
          });
        }
      }
    }

    return { sandboxOverlapIssues: overlapIssues, specialValidationIssues: specialIssues };
  }, [targets, loadedMap, assignmentsByTarget, targetLabel]);

  const totalSandboxOverlaps = sandboxOverlapIssues.length;
  const totalSpecialIssues = specialValidationIssues.length;
  const totalValidationIssues = totalSandboxOverlaps + totalSpecialIssues;
  const canPublishSandbox = targets.length >= 2 && totalSpecialIssues === 0;

  // Modal live sandbox-only overlap check for the currently selected faculty
  const modalSandboxOverlaps = useMemo(() => {
    if (!editingCell || slotMode !== "subject" || !slotHrmsId) return [];
    const startA = parseMinutes(editingCell.slot.startTime);
    const endA = parseMinutes(editingCell.slot.endTime);
    const overlaps: SandboxOverlap[] = [];

    for (const tB of targets) {
      if (tB.key === editingCell.targetKey) continue;
      const slotsB = loadedMap[tB.key]?.timing?.slots ?? [];
      const slotMapB = new Map(slotsB.map((s) => [s.id, s]));
      const entriesB = assignmentsByTarget[tB.key] ?? [];
      for (const b of entriesB) {
        if (b.dayOfWeek !== editingCell.dayOfWeek || b.hrmsEmployeeId !== slotHrmsId) continue;
        const slotB = slotMapB.get(b.timingSlotId);
        if (!slotB) continue;
        if (isPartialTimeOverlap(startA, endA, parseMinutes(slotB.startTime), parseMinutes(slotB.endTime))) {
          overlaps.push({
            otherKey: tB.key,
            otherLabel: targetLabel(tB),
            dayOfWeek: editingCell.dayOfWeek,
            facultyName: slotFacultyName || slotHrmsId,
            hrmsEmployeeId: slotHrmsId,
            timeRange: `${String(slotB.startTime).slice(0, 5)}-${String(slotB.endTime).slice(0, 5)}`,
            subjectLabel: b.subjectName || b.subjectCode || b.customLabel || "Class",
          });
        }
      }
    }
    return overlaps;
  }, [editingCell, slotMode, slotHrmsId, slotFacultyName, targets, loadedMap, assignmentsByTarget, targetLabel]);

  const filteredFaculty = useMemo(() => {
    const q = slotFacultySearch.trim().toLowerCase();
    if (q.length < 2) return [];
    return facultyList
      .filter(
        (f) =>
          f.name.toLowerCase().includes(q) ||
          f.hrmsEmployeeId.toLowerCase().includes(q) ||
          (f.department ?? "").toLowerCase().includes(q),
      )
      .slice(0, 12);
  }, [facultyList, slotFacultySearch]);

  const openCellEditor = (targetKey: string, dayOfWeek: string, slot: TimingSlot) => {
    const existing = (assignmentsByTarget[targetKey] ?? []).find(
      (a) => a.dayOfWeek === dayOfWeek && a.timingSlotId === slot.id,
    );
    setEditingCell({ targetKey, dayOfWeek, slot });
    if (existing) {
      if (existing.customLabel && !existing.subjectId) {
        const specialSubjectVal = toSpecialSubjectValue(existing.customLabel);
        if (specialSubjectVal) {
          setSlotMode("subject");
          setSlotSubjectId(specialSubjectVal);
          setSlotHrmsId(existing.hrmsEmployeeId);
          setSlotFacultyName(existing.facultyName);
          setSlotFacultySearch(existing.facultyName ? `${existing.facultyName} (${existing.hrmsEmployeeId})` : "");
          setSlotCustomLabel("");
        } else {
          setSlotMode("custom");
          setSlotCustomLabel(
            existing.customLabel === "Library" || existing.customLabel === "Sports"
              ? existing.customLabel
              : "Library",
          );
          setSlotSubjectId("");
          setSlotHrmsId("");
          setSlotFacultyName("");
          setSlotFacultySearch("");
        }
      } else {
        setSlotMode("subject");
        setSlotSubjectId(existing.subjectId != null ? String(existing.subjectId) : "");
        setSlotHrmsId(existing.hrmsEmployeeId);
        setSlotFacultyName(existing.facultyName);
        setSlotFacultySearch(existing.facultyName ? `${existing.facultyName} (${existing.hrmsEmployeeId})` : "");
        setSlotCustomLabel("");
      }
      setSlotRoom(existing.roomLabel);
      setSlotBatch(existing.batchLabel);
    } else {
      setSlotMode("subject");
      setSlotSubjectId("");
      setSlotHrmsId("");
      setSlotFacultyName("");
      setSlotFacultySearch("");
      setSlotRoom("");
      setSlotBatch("");
      setSlotCustomLabel("Library");
    }
  };

  const handleSaveSlot = () => {
    if (!editingCell) return;
    const { targetKey, dayOfWeek, slot } = editingCell;
    const loaded = loadedMap[targetKey];

    let nextEntry: SandboxAssignment | null = null;
    if (slotMode === "custom") {
      if (!SPECIAL_PERIOD_SUGGESTIONS.some((s) => s.toLowerCase() === slotCustomLabel.trim().toLowerCase())) return;
      nextEntry = {
        dayOfWeek,
        timingSlotId: slot.id,
        subjectId: null,
        subjectCode: "",
        subjectName: "",
        entryType: "other",
        hrmsEmployeeId: "",
        facultyName: "",
        roomLabel: slotRoom.trim(),
        batchLabel: slotBatch.trim(),
        customLabel: slotCustomLabel.trim(),
      };
    } else {
      const specialLabel = resolveSpecialSubjectLabel(slotSubjectId);
      if (specialLabel) {
        if (!slotHrmsId) return;
        nextEntry = {
          dayOfWeek,
          timingSlotId: slot.id,
          subjectId: null,
          subjectCode: "",
          subjectName: "",
          entryType: "other",
          hrmsEmployeeId: slotHrmsId,
          facultyName: slotFacultyName,
          roomLabel: slotRoom.trim(),
          batchLabel: slotBatch.trim(),
          customLabel: specialLabel,
        };
      } else {
        const subj = loaded?.subjects.find((s) => String(s.id) === slotSubjectId);
        if (!subj || !slotHrmsId) return;
        const isLab = String(subj.type || "").toLowerCase().includes("lab");
        nextEntry = {
          dayOfWeek,
          timingSlotId: slot.id,
          subjectId: subj.id,
          subjectCode: subj.code,
          subjectName: subj.name,
          entryType: isLab ? "lab" : "theory",
          hrmsEmployeeId: slotHrmsId,
          facultyName: slotFacultyName,
          roomLabel: slotRoom.trim(),
          batchLabel: slotBatch.trim(),
          customLabel: "",
        };
      }
    }

    setAssignmentsByTarget((prev) => {
      const existing = prev[targetKey] ?? [];
      const filtered = existing.filter(
        (a) => !(a.dayOfWeek === dayOfWeek && a.timingSlotId === slot.id),
      );
      return {
        ...prev,
        [targetKey]: nextEntry ? [...filtered, nextEntry] : filtered,
      };
    });
    setEditingCell(null);
  };

  const handleClearSlot = () => {
    if (!editingCell) return;
    const { targetKey, dayOfWeek, slot } = editingCell;
    setAssignmentsByTarget((prev) => ({
      ...prev,
      [targetKey]: (prev[targetKey] ?? []).filter(
        (a) => !(a.dayOfWeek === dayOfWeek && a.timingSlotId === slot.id),
      ),
    }));
    setEditingCell(null);
  };

  const handleSaveOrPublish = async (publish: boolean) => {
    if (targets.length < 2) {
      setFeedback({
        type: "error",
        message: "Please select at least 2 timetables in the sandbox before saving or publishing.",
      });
      return;
    }

    setSaving(true);
    setFeedback(null);
    try {
      const res = await apiFetch("/timetables/sandbox/save", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          publish,
          targets: targets.map((t) => ({
            key: t.key,
            collegeId: t.collegeId,
            courseId: t.courseId,
            branchId: t.branchId,
            academicYear: t.academicYear,
            year: t.year,
            semester: t.semester,
            section: t.section,
            assignments: (assignmentsByTarget[t.key] ?? []).map((a) => ({
              dayOfWeek: a.dayOfWeek,
              timingSlotId: a.timingSlotId,
              subjectId: a.subjectId,
              subjectCode: a.subjectCode || null,
              subjectName: a.subjectName || null,
              entryType: a.entryType,
              hrmsEmployeeId: a.hrmsEmployeeId || null,
              facultyName: a.facultyName || null,
              roomLabel: a.roomLabel || null,
              batchLabel: a.batchLabel || null,
              customLabel: a.customLabel || null,
            })),
          })),
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.message || "Failed to save sandbox timetables.");
      }
      setFeedback({
        type: "success",
        message:
          json.message ||
          (publish
            ? `Published ${targets.length} sandbox timetables (excluded from outer published timetables).`
            : `Saved ${targets.length} sandbox drafts.`),
      });
      await Promise.all([loadSandboxOverview(targets), loadSandboxPublications()]);
    } catch (err) {
      setFeedback({
        type: "error",
        message: err instanceof Error ? err.message : "Failed to save sandbox timetables.",
      });
    } finally {
      setSaving(false);
    }
  };

  const loadSandboxPublications = useCallback(async () => {
    setLoadingPublications(true);
    try {
      const params = new URLSearchParams();
      if (collegeId) params.set("collegeId", String(collegeId));
      if (academicYear) params.set("academicYear", academicYear);
      const res = await apiFetch(`/timetables/sandbox/publications?${params.toString()}`);
      const json = await res.json();
      if (res.ok && Array.isArray(json.publications)) {
        setPublications(json.publications);
      }
    } catch {
      // ignore background fetch error
    } finally {
      setLoadingPublications(false);
    }
  }, [collegeId, academicYear]);

  useEffect(() => {
    void loadSandboxPublications();
  }, [loadSandboxPublications]);

  const handleLoadPublicationsIntoSandbox = async (items: SandboxPublicationItem[]) => {
    if (items.length === 0) return;
    const merged = [...targets];
    for (const item of items) {
      if (!merged.some((t) => t.key === item.key)) {
        merged.push({
          key: item.key,
          collegeId: item.collegeId,
          courseId: item.courseId,
          branchId: item.branchId,
          branchName: item.branchName,
          branchCode: item.branchCode,
          courseName: item.courseName,
          academicYear: item.academicYear,
          year: item.year,
          semester: item.semester,
          section: item.section,
        });
      }
    }
    setTargets(merged);
    await loadSandboxOverview(merged);
    if (items.length === 1) {
      setActiveTab(items[0].key);
    } else if (items.length > 1) {
      setActiveTab("compare");
    }
  };

  useEffect(() => {
    const rawPlanIds = searchParams.get("planIds");
    if (!rawPlanIds || publications.length === 0) return;
    if (autoLoadedPlanIdsRef.current === rawPlanIds) return;
    const wantedIds = new Set(
      rawPlanIds
        .split(",")
        .map((s) => Number(s.trim()))
        .filter((n) => Number.isFinite(n) && n > 0),
    );
    if (wantedIds.size === 0) return;
    const matched = publications.filter((p) => wantedIds.has(p.planId));
    if (matched.length > 0) {
      autoLoadedPlanIdsRef.current = rawPlanIds;
      void handleLoadPublicationsIntoSandbox(matched);
    }
  }, [searchParams, publications]);

  const buildSandboxTargetsPayload = () =>
    targets.map((t) => ({
      key: t.key,
      collegeId: t.collegeId,
      courseId: t.courseId,
      branchId: t.branchId,
      academicYear: t.academicYear,
      year: t.year,
      semester: t.semester,
      section: t.section,
      assignments: (assignmentsByTarget[t.key] ?? []).map((a) => ({
        dayOfWeek: a.dayOfWeek,
        timingSlotId: a.timingSlotId,
        subjectId: a.subjectId,
        subjectCode: a.subjectCode || null,
        subjectName: a.subjectName || null,
        entryType: a.entryType,
        hrmsEmployeeId: a.hrmsEmployeeId || null,
        facultyName: a.facultyName || null,
        roomLabel: a.roomLabel || null,
        batchLabel: a.batchLabel || null,
        customLabel: a.customLabel || null,
      })),
    }));

  const handlePreviewPublishToMaster = async () => {
    if (targets.length === 0) {
      setFeedback({
        type: "error",
        message: "Please select at least 1 timetable in the sandbox to publish to Master.",
      });
      return;
    }
    setPreviewingMaster(true);
    setFeedback(null);
    try {
      const res = await apiFetch("/timetables/sandbox/preview-master-publish", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ targets: buildSandboxTargetsPayload() }),
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.message || "Failed to check conflicts for Master publish.");
      }
      setMasterPreviewModal(json as MasterPublishPreview);
    } catch (err) {
      setFeedback({
        type: "error",
        message: err instanceof Error ? err.message : "Failed to preview Master publish.",
      });
    } finally {
      setPreviewingMaster(false);
    }
  };

  const handleConfirmPublishToMaster = async (force: boolean) => {
    setPublishingMaster(true);
    setFeedback(null);
    try {
      const res = await apiFetch("/timetables/sandbox/publish-to-master", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          targets: buildSandboxTargetsPayload(),
          force,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.message || "Failed to publish sandbox timetables to Master.");
      }
      setMasterPreviewModal(null);
      setFeedback({
        type: "success",
        message: json.message || "Published sandbox timetables to live Master Timetables.",
      });
      await Promise.all([loadSandboxOverview(targets), loadSandboxPublications()]);
    } catch (err) {
      setFeedback({
        type: "error",
        message: err instanceof Error ? err.message : "Failed to publish to Master Timetables.",
      });
    } finally {
      setPublishingMaster(false);
    }
  };

  const handleCompareWithMaster = async (pub: SandboxPublicationItem) => {
    setLoadingComparePlanId(pub.planId);
    setFeedback(null);
    try {
      const res = await apiFetch(`/timetables/sandbox/publications/${pub.planId}/compare`);
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.message || "Failed to compare sandbox timetable with Master.");
      }
      const hasAnyChanges =
        (json.summary?.changedCount ?? 0) +
          (json.summary?.addedCount ?? 0) +
          (json.summary?.removedCount ?? 0) >
        0;
      setCompareShowAll(!hasAnyChanges);
      setCompareModal({
        publication: pub,
        ...json,
      });
    } catch (err) {
      setFeedback({
        type: "error",
        message: err instanceof Error ? err.message : "Failed to compare with Master.",
      });
    } finally {
      setLoadingComparePlanId(null);
    }
  };

  // Live background check for Master Timetable conflicts whenever sandbox targets/assignments change
  useEffect(() => {
    if (targets.length === 0) {
      setLiveMasterPreview(null);
      return;
    }
    let cancelled = false;
    const timer = setTimeout(async () => {
      setLoadingLiveMasterPreview(true);
      try {
        const res = await apiFetch("/timetables/sandbox/preview-master-publish", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ targets: buildSandboxTargetsPayload() }),
        });
        const json = await res.json();
        if (!cancelled && res.ok) {
          setLiveMasterPreview(json as MasterPublishPreview);
        }
      } catch {
        // ignore background preview error
      } finally {
        if (!cancelled) setLoadingLiveMasterPreview(false);
      }
    }, 500);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [targets, assignmentsByTarget]);

  // Live Master conflict check inside Slot Editor Modal when selecting a faculty
  useEffect(() => {
    if (!editingCell || slotMode !== "subject" || !slotHrmsId) {
      setSlotMasterClashes([]);
      return;
    }
    const target = targets.find((t) => t.key === editingCell.targetKey);
    if (!target) {
      setSlotMasterClashes([]);
      return;
    }
    let cancelled = false;
    setCheckingSlotMaster(true);
    const specialLabel = resolveSpecialSubjectLabel(slotSubjectId);
    const subjectObj = (loadedMap[editingCell.targetKey]?.subjects ?? []).find(
      (s) => String(s.id) === slotSubjectId,
    );
    const testAssignment = {
      dayOfWeek: editingCell.dayOfWeek,
      timingSlotId: editingCell.slot.id,
      subjectId: specialLabel ? null : Number(slotSubjectId) || null,
      subjectCode: specialLabel ? null : subjectObj?.code ?? null,
      subjectName: specialLabel ?? subjectObj?.name ?? null,
      entryType: specialLabel
        ? "other"
        : (subjectObj?.type ?? "").toLowerCase().includes("lab")
          ? "lab"
          : "theory",
      hrmsEmployeeId: slotHrmsId,
      facultyName: slotFacultyName || null,
      roomLabel: slotRoom || null,
      batchLabel: slotBatch || null,
      customLabel: specialLabel ?? null,
    };

    apiFetch("/timetables/sandbox/preview-master-publish", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        targets: [
          {
            key: target.key,
            collegeId: target.collegeId,
            courseId: target.courseId,
            branchId: target.branchId,
            academicYear: target.academicYear,
            year: target.year,
            semester: target.semester,
            section: target.section,
            assignments: [testAssignment],
          },
        ],
      }),
    })
      .then((res) => res.json().then((json) => ({ ok: res.ok, json })))
      .then(({ ok, json }) => {
        if (cancelled) return;
        if (ok && Array.isArray(json.targets) && json.targets[0]) {
          setSlotMasterClashes(json.targets[0].masterClashDetails ?? []);
        } else {
          setSlotMasterClashes([]);
        }
      })
      .catch(() => {
        if (!cancelled) setSlotMasterClashes([]);
      })
      .finally(() => {
        if (!cancelled) setCheckingSlotMaster(false);
      });

    return () => {
      cancelled = true;
    };
  }, [editingCell, slotMode, slotHrmsId]);

  const activeTarget = targets.find((t) => t.key === activeTab) ?? null;
  const activeLoaded = activeTarget ? loadedMap[activeTarget.key] : undefined;

  const activeSlotsByDay = useMemo(() => {
    const slots = activeLoaded?.timing?.slots ?? [];
    const byDay: Record<string, TimingSlot[]> = {};
    for (const day of DAY_ORDER) {
      byDay[day] = slots.filter((s) => !s.dayOfWeek || s.dayOfWeek === day);
    }
    return byDay;
  }, [activeLoaded]);

  const maxSlotsPerDay = useMemo(() => {
    const slots = activeLoaded?.timing?.slots ?? [];
    const uniqueOrders = new Map<string, TimingSlot>();
    for (const s of slots) {
      if (isNonClassTimingSlot(s) || !s.isAssignable) continue;
      const k = `${s.startTime}-${s.endTime}-${s.label}`;
      if (!uniqueOrders.has(k)) uniqueOrders.set(k, s);
    }
    return [...uniqueOrders.values()];
  }, [activeLoaded]);

  const activeAllocationsSummary = useMemo(() => {
    if (!activeTarget || !activeLoaded) return [];
    const entries = assignmentsByTarget[activeTarget.key] ?? [];
    const subjectMap = new Map<number, SandboxSubject>();
    for (const s of activeLoaded.subjects) subjectMap.set(s.id, s);

    type AllocRow = {
      key: string;
      subjectName: string;
      subjectCode: string;
      credits: number | null;
      facultyName: string;
      batchLabel: string;
      weeklyPeriods: number;
      dayCounts: Record<string, number>;
    };
    const grouped = new Map<string, AllocRow>();

    for (const e of entries) {
      const subj = e.subjectId != null ? subjectMap.get(e.subjectId) : undefined;
      const subjectName = e.customLabel || subj?.name || e.subjectName || e.subjectCode || "Class";
      const subjectCode = subj?.code || e.subjectCode || "";
      const credits = subj?.credits != null ? Number(subj.credits) : null;
      const facultyName = e.facultyName || "—";
      const batchLabel = e.batchLabel || "";
      const gKey = `${e.subjectId ?? e.customLabel}|${facultyName}|${batchLabel}`;

      let row = grouped.get(gKey);
      if (!row) {
        row = {
          key: gKey,
          subjectName,
          subjectCode,
          credits,
          facultyName,
          batchLabel,
          weeklyPeriods: 0,
          dayCounts: {},
        };
        grouped.set(gKey, row);
      }
      row.weeklyPeriods += 1;
      row.dayCounts[e.dayOfWeek] = (row.dayCounts[e.dayOfWeek] ?? 0) + 1;
    }

    const startIso = activeLoaded.semesterDates?.startDate ?? null;
    const endIso = activeLoaded.semesterDates?.endDate ?? null;
    const hasSemDates = Boolean(startIso && endIso && startIso <= endIso);
    const jsDayToCode: Record<number, string> = {
      1: "MON",
      2: "TUE",
      3: "WED",
      4: "THUR",
      5: "FRI",
      6: "SAT",
    };

    return Array.from(grouped.values())
      .map((row) => {
        let givenHours = row.weeklyPeriods * 16;
        let isEstimated = true;
        if (hasSemDates && startIso && endIso) {
          const cur = new Date(`${startIso}T00:00:00Z`);
          const end = new Date(`${endIso}T00:00:00Z`);
          if (!Number.isNaN(cur.getTime()) && !Number.isNaN(end.getTime())) {
            let total = 0;
            while (cur <= end) {
              const utcDay = cur.getUTCDay();
              if (utcDay !== 0) {
                const code = jsDayToCode[utcDay];
                if (code) total += row.dayCounts[code] ?? 0;
              }
              cur.setUTCDate(cur.getUTCDate() + 1);
            }
            givenHours = total;
            isEstimated = false;
          }
        }
        return {
          ...row,
          givenHours,
          isEstimated,
        };
      })
      .sort((a, b) => a.subjectName.localeCompare(b.subjectName));
  }, [activeTarget, activeLoaded, assignmentsByTarget]);

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-border pb-4">
        <div>
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary/10 text-primary">
              <FlaskConical className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-xl font-bold text-text-primary">Timetable Sandbox</h1>
              <p className="text-xs text-text-secondary">
                Select at least 2 timetables, create any time slots, and compare only within this
                sandbox. Publishing requires no conflict validation and is excluded from outer
                published timetables.
              </p>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/timetables/sandbox-reports"
            className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-white px-3 py-1.5 text-xs font-medium text-text-secondary transition-colors hover:bg-surface-muted hover:text-text-primary"
          >
            <ExternalLink className="h-3.5 w-3.5" />
            Sandbox Reports
          </Link>
          <Button
            variant="secondary"
            size="sm"
            disabled={targets.length === 0 || loadingOverview}
            onClick={() => void loadSandboxOverview(targets)}
          >
            <RefreshCw className={cn("mr-1.5 h-3.5 w-3.5", loadingOverview && "animate-spin")} />
            Refresh
          </Button>
          <Button
            variant="secondary"
            size="sm"
            disabled={targets.length < 2 || saving}
            onClick={() => void handleSaveOrPublish(false)}
          >
            {saving ? (
              <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
            ) : (
              <Save className="mr-1.5 h-3.5 w-3.5" />
            )}
            Save Sandbox Draft
          </Button>
          {canPublishSandbox && (
            <Button
              variant="secondary"
              size="sm"
              disabled={saving}
              onClick={() => void handleSaveOrPublish(true)}
            >
              {saving ? (
                <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
              ) : (
                <Send className="mr-1.5 h-3.5 w-3.5" />
              )}
              Publish in Sandbox
            </Button>
          )}
          {targets.length >= 1 && totalSpecialIssues === 0 && (
            <Button
              variant="primary"
              size="sm"
              disabled={previewingMaster || publishingMaster}
              onClick={() => void handlePreviewPublishToMaster()}
            >
              {previewingMaster ? (
                <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
              ) : (
                <Rocket className="mr-1.5 h-3.5 w-3.5" />
              )}
              Publish to Master
            </Button>
          )}
        </div>
      </div>

      {/* Feedback Banner */}
      {feedback && (
        <div
          className={cn(
            "flex items-center justify-between gap-3 rounded-xl border px-4 py-3 text-sm",
            feedback.type === "success"
              ? "border-emerald-200 bg-emerald-50 text-emerald-800"
              : "border-rose-200 bg-rose-50 text-rose-800",
          )}
        >
          <div className="flex items-center gap-2">
            {feedback.type === "success" ? (
              <CheckCircle2 className="h-4 w-4 shrink-0" />
            ) : (
              <AlertTriangle className="h-4 w-4 shrink-0" />
            )}
            <span className="font-medium">{feedback.message}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="text-current/70 hover:text-current"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Sandbox 3-Tab Switcher: Configuration | In Progress | Published to Master */}
      <div className="flex flex-wrap items-center gap-2 rounded-xl border border-border bg-white p-2 shadow-2xs">
        <button
          type="button"
          onClick={() => setSandboxPageTab("configuration")}
          className={cn(
            "inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-bold transition-all cursor-pointer",
            sandboxPageTab === "configuration"
              ? "bg-primary text-white shadow-xs"
              : "text-text-secondary hover:bg-surface-muted hover:text-text-primary",
          )}
        >
          <FlaskConical className="h-3.5 w-3.5" />
          <span>Configuration</span>
          {targets.length > 0 && (
            <span
              className={cn(
                "rounded-full px-1.5 py-0.5 text-[10px] font-bold",
                sandboxPageTab === "configuration"
                  ? "bg-white/20 text-white"
                  : "bg-surface-muted text-text-secondary",
              )}
            >
              {targets.length}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => setSandboxPageTab("in_progress")}
          className={cn(
            "inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-bold transition-all cursor-pointer",
            sandboxPageTab === "in_progress"
              ? "bg-amber-600 text-white shadow-xs"
              : "text-text-secondary hover:bg-surface-muted hover:text-text-primary",
          )}
        >
          <AlertTriangle className="h-3.5 w-3.5" />
          <span>In Progress</span>
          <span
            className={cn(
              "rounded-full px-1.5 py-0.5 text-[10px] font-bold",
              sandboxPageTab === "in_progress"
                ? "bg-white/20 text-white"
                : "bg-amber-50 text-amber-800 border border-amber-200",
            )}
          >
            {inProgressPublications.length}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setSandboxPageTab("published_master")}
          className={cn(
            "inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-bold transition-all cursor-pointer",
            sandboxPageTab === "published_master"
              ? "bg-emerald-600 text-white shadow-xs"
              : "text-text-secondary hover:bg-surface-muted hover:text-text-primary",
          )}
        >
          <CheckCircle2 className="h-3.5 w-3.5" />
          <span>Published to Master</span>
          <span
            className={cn(
              "rounded-full px-1.5 py-0.5 text-[10px] font-bold",
              sandboxPageTab === "published_master"
                ? "bg-white/20 text-white"
                : "bg-emerald-50 text-emerald-700 border border-emerald-200",
            )}
          >
            {publishedMasterPublications.length}
          </span>
        </button>
      </div>

      {/* In Progress / Published to Master Tab Content */}
      {(sandboxPageTab === "in_progress" || sandboxPageTab === "published_master") && (() => {
        const isInProgressTab = sandboxPageTab === "in_progress";
        const tabPublications = isInProgressTab
          ? inProgressPublications
          : publishedMasterPublications;
        return (
          <Card className="p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                {isInProgressTab ? (
                  <AlertTriangle className="h-4 w-4 text-amber-600" />
                ) : (
                  <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                )}
                <h2 className="text-sm font-semibold text-text-primary">
                  {isInProgressTab
                    ? "In Progress (Drafts & Unsynced Sandbox Changes)"
                    : "Published to Master (Synced with Live Master)"}
                </h2>
                <span className="rounded-full bg-surface-muted px-2 py-0.5 text-[11px] font-medium text-text-secondary">
                  {tabPublications.length}
                </span>
              </div>
              <div className="flex items-center gap-2">
                {tabPublications.length > 0 && (
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => {
                      setSandboxPageTab("configuration");
                      void handleLoadPublicationsIntoSandbox(tabPublications);
                    }}
                  >
                    <Download className="mr-1.5 h-3.5 w-3.5" />
                    Load All ({tabPublications.length})
                  </Button>
                )}
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={loadingPublications}
                  onClick={() => void loadSandboxPublications()}
                >
                  <RefreshCw className={cn("h-3.5 w-3.5", loadingPublications && "animate-spin")} />
                </Button>
              </div>
            </div>

            <div className="mt-3">
              {loadingPublications && publications.length === 0 ? (
                <div className="flex items-center gap-2 py-4 text-xs text-text-secondary">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Loading sandbox timetables...
                </div>
              ) : tabPublications.length === 0 ? (
                <p className="py-4 text-xs text-text-secondary">
                  {isInProgressTab
                    ? "No in-progress sandbox drafts or pending changes found."
                    : "No sandbox timetables currently matching live Master."}
                </p>
              ) : (
                <div className="overflow-x-auto rounded-xl border border-border">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-surface-muted text-[11px] font-semibold uppercase tracking-wide text-text-secondary">
                      <tr>
                        <th className="px-3 py-2">Class / Timetable</th>
                        <th className="px-3 py-2">Sandbox Status</th>
                        <th className="px-3 py-2">Master Status</th>
                        <th className="px-3 py-2">Changed / Published By</th>
                        <th className="px-3 py-2">Slots</th>
                        <th className="px-3 py-2 text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border bg-white">
                      {tabPublications.map((pub) => {
                        const alreadyLoaded = targets.some((t) => t.key === pub.key);
                        const actor = pub.publishedByName || pub.createdByName || "Unknown";
                        const when = pub.publishedAt || pub.updatedAt;
                        return (
                          <tr key={pub.planId} className="hover:bg-surface-muted/40">
                            <td className="px-3 py-2">
                              <div className="font-semibold text-text-primary">
                                {pub.courseName} · {pub.branchCode || pub.branchName}
                              </div>
                              <div className="text-[11px] text-text-secondary">
                                {pub.academicYear}
                                {pub.year ? ` · Yr ${pub.year}` : ""} · Sem {pub.semester}
                                {pub.section ? ` · Sec ${pub.section}` : ""}
                              </div>
                            </td>
                            <td className="px-3 py-2">
                              <StatusBadge status={pub.status === "published" ? "published" : "draft"} />
                              <span className="ml-1.5 text-[11px] text-text-secondary">
                                v{pub.versionNo}
                              </span>
                            </td>
                            <td className="px-3 py-2">
                              {pub.masterSyncStatus === "matches_master" && pub.masterPlanId ? (
                                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700">
                                  Matches Live Master v{pub.masterVersionNo}
                                </span>
                              ) : pub.masterSyncStatus === "differs_from_master" && pub.masterPlanId ? (
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span className="inline-flex items-center gap-1 rounded-full bg-indigo-50 px-2 py-0.5 text-[11px] font-medium text-indigo-700">
                                    Modified vs Master v{pub.masterVersionNo}
                                  </span>
                                  {pub.masterDiffSummary && pub.masterDiffSummary.totalChanges > 0 && (
                                    <span
                                      title={`${pub.masterDiffSummary.changedCount} changed, ${pub.masterDiffSummary.addedCount} added, ${pub.masterDiffSummary.removedCount} removed`}
                                      className="inline-flex items-center rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-800"
                                    >
                                      {pub.masterDiffSummary.totalChanges} change
                                      {pub.masterDiffSummary.totalChanges === 1 ? "" : "s"}
                                    </span>
                                  )}
                                </div>
                              ) : pub.masterPlanId ? (
                                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700">
                                  Live Master v{pub.masterVersionNo}
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-700">
                                  Not on Master
                                </span>
                              )}
                            </td>
                            <td className="px-3 py-2">
                              <div className="flex items-center gap-1 text-text-primary">
                                <User className="h-3 w-3 text-text-secondary" />
                                <span>{actor}</span>
                              </div>
                              {when && (
                                <div className="text-[10px] text-text-secondary">
                                  {formatIstDateTime(when)}
                                </div>
                              )}
                            </td>
                            <td className="px-3 py-2 text-text-secondary">{pub.entriesCount}</td>
                            <td className="px-3 py-2 text-right">
                              <div className="inline-flex items-center justify-end gap-1.5">
                                <Button
                                  variant="secondary"
                                  size="sm"
                                  disabled={loadingComparePlanId === pub.planId}
                                  onClick={() => void handleCompareWithMaster(pub)}
                                >
                                  {loadingComparePlanId === pub.planId ? (
                                    <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" />
                                  ) : (
                                    <GitCompare className="mr-1 h-3.5 w-3.5" />
                                  )}
                                  Compare
                                </Button>
                                <Button
                                  variant={alreadyLoaded ? "secondary" : "primary"}
                                  size="sm"
                                  onClick={() => {
                                    setSandboxPageTab("configuration");
                                    void handleLoadPublicationsIntoSandbox([pub]);
                                  }}
                                >
                                  {alreadyLoaded ? "Reload" : "Load into Sandbox"}
                                </Button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </Card>
        );
      })()}

      {/* Configuration Tab Content */}
      {sandboxPageTab === "configuration" && (
        <>
          {/* Target Selector Card */}
          <Card className="p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-text-primary">
              1. Select Timetables for Sandbox (Minimum 2)
            </h2>
            <p className="text-xs text-text-secondary">
              Add 2 or more cohorts below. Comparisons run strictly between these selected
              timetables.
            </p>
          </div>
          <div className="flex items-center gap-2 text-xs">
            <span
              className={cn(
                "rounded-full px-2.5 py-1 font-semibold",
                targets.length >= 2
                  ? "bg-emerald-100 text-emerald-700"
                  : "bg-amber-100 text-amber-800",
              )}
            >
              {targets.length} / 2+ Selected
            </span>
            {targets.length >= 2 && (
              <span className="rounded-full bg-surface-subtle px-2.5 py-1 font-medium text-text-secondary">
                Sandbox Overlaps: {totalSandboxOverlaps}
              </span>
            )}
            {targets.length >= 1 && (
              <button
                type="button"
                onClick={() => setActiveTab("compare")}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 font-semibold transition-colors cursor-pointer",
                  loadingLiveMasterPreview
                    ? "bg-slate-100 text-slate-600"
                    : (liveMasterPreview?.totalMasterClashes ?? 0) > 0
                      ? "bg-rose-100 text-rose-800 hover:bg-rose-200"
                      : "bg-emerald-100 text-emerald-700 hover:bg-emerald-200",
                )}
                title="Conflicts against other live published Master Timetables"
              >
                {loadingLiveMasterPreview && <Loader2 className="h-3 w-3 animate-spin" />}
                Master Conflicts:{" "}
                {loadingLiveMasterPreview
                  ? "..."
                  : (liveMasterPreview?.totalMasterClashes ?? 0)}
              </button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-7">
          <div>
            <label className="mb-1 block text-[11px] font-semibold uppercase text-text-secondary">
              College
            </label>
            <select
              value={collegeId}
              onChange={(e) => setCollegeId(Number(e.target.value))}
              className="w-full rounded-lg border border-border bg-surface px-2.5 py-2 text-xs"
            >
              {(masters?.colleges ?? []).map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block text-[11px] font-semibold uppercase text-text-secondary">
              Academic Year
            </label>
            <select
              value={academicYear}
              onChange={(e) => setAcademicYear(e.target.value)}
              className="w-full rounded-lg border border-border bg-surface px-2.5 py-2 text-xs"
            >
              {(masters?.academicYears ?? []).map((y) => (
                <option key={y.id} value={y.label}>
                  {y.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block text-[11px] font-semibold uppercase text-text-secondary">
              Course
            </label>
            <select
              value={pickCourseId}
              onChange={(e) => setPickCourseId(Number(e.target.value))}
              className="w-full rounded-lg border border-border bg-surface px-2.5 py-2 text-xs"
            >
              {coursesForCollege.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block text-[11px] font-semibold uppercase text-text-secondary">
              Branch
            </label>
            <select
              value={pickBranchId}
              onChange={(e) => setPickBranchId(Number(e.target.value))}
              className="w-full rounded-lg border border-border bg-surface px-2.5 py-2 text-xs"
            >
              {branchesForCourse.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block text-[11px] font-semibold uppercase text-text-secondary">
              Year / Sem
            </label>
            <div className="flex gap-1.5">
              <select
                value={pickYear}
                onChange={(e) => setPickYear(Number(e.target.value))}
                className="w-1/2 rounded-lg border border-border bg-surface px-2 py-2 text-xs"
              >
                {(masters?.yearOptions ?? [1, 2, 3, 4]).map((y) => (
                  <option key={y} value={y}>
                    Y{y}
                  </option>
                ))}
              </select>
              <select
                value={pickSemester}
                onChange={(e) => setPickSemester(Number(e.target.value))}
                className="w-1/2 rounded-lg border border-border bg-surface px-2 py-2 text-xs"
              >
                {(masters?.semesterOptions ?? [1, 2, 3, 4, 5, 6, 7, 8]).map((s) => (
                  <option key={s} value={s}>
                    S{s}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="mb-1 block text-[11px] font-semibold uppercase text-text-secondary">
              Section
            </label>
            {sectionsForBranch.length > 0 ? (
              <select
                value={pickSection}
                onChange={(e) => setPickSection(e.target.value)}
                className="w-full rounded-lg border border-border bg-surface px-2.5 py-2 text-xs"
              >
                {!selectedPickerBranch?.hasSections && (
                  <option value="">No Section</option>
                )}
                {sectionsForBranch.map((sec) => (
                  <option key={sec} value={sec}>
                    {sec}
                  </option>
                ))}
              </select>
            ) : (
              <input
                type="text"
                value={pickSection}
                onChange={(e) => setPickSection(e.target.value)}
                placeholder="Optional (e.g. A)"
                className="w-full rounded-lg border border-border bg-surface px-2.5 py-2 text-xs"
              />
            )}
          </div>

          <div className="flex items-end">
            <Button
              variant="primary"
              size="sm"
              className="w-full"
              onClick={handleAddTarget}
              disabled={!collegeId || !academicYear || !pickCourseId || !pickBranchId}
            >
              <Plus className="mr-1.5 h-3.5 w-3.5" />
              Add Timetable
            </Button>
          </div>
        </div>

        {/* Selected Targets List */}
        {targets.length > 0 && (
          <div className="flex flex-wrap gap-2 pt-1">
            {targets.map((t) => {
              const plan = loadedMap[t.key]?.plan;
              const count = (assignmentsByTarget[t.key] ?? []).length;
              return (
                <div
                  key={t.key}
                  className={cn(
                    "inline-flex items-center gap-2 rounded-xl border px-3 py-1.5 text-xs transition",
                    activeTab === t.key
                      ? "border-primary bg-primary/5 text-primary"
                      : "border-border bg-surface-subtle text-text-primary",
                  )}
                >
                  <button
                    type="button"
                    onClick={() => setActiveTab(t.key)}
                    className="font-semibold hover:underline cursor-pointer"
                  >
                    {targetLabel(t)}
                  </button>
                  <span className="rounded bg-surface px-1.5 py-0.5 text-[10px] font-bold text-text-secondary">
                    {count} slots
                  </span>
                  {plan && (
                    <StatusBadge
                      status={plan.status === "published" ? "published" : "draft"}
                    />
                  )}
                  <button
                    type="button"
                    onClick={() => handleRemoveTarget(t.key)}
                    className="text-text-muted hover:text-rose-600 cursor-pointer"
                    title="Remove from sandbox"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </Card>

      {/* Minimum 2 Gate */}
      {targets.length < 2 ? (
        <Card className="p-8 text-center">
          <FlaskConical className="mx-auto mb-3 h-10 w-10 text-primary/60" />
          <h3 className="text-base font-bold text-text-primary">
            Select at least 2 timetables to enter the Sandbox
          </h3>
          <p className="mx-auto mt-1 max-w-lg text-xs text-text-secondary">
            Add {2 - targets.length} more timetable{2 - targets.length === 1 ? "" : "s"} above. Once
            selected, you can create any time slots, compare overlaps strictly inside this sandbox,
            and publish without outer conflict validation.
          </p>
        </Card>
      ) : (
        <div className="space-y-4">
          {/* Tabs: Each target + Compare All */}
          <div className="flex flex-wrap items-center gap-2 border-b border-border pb-2">
            {targets.map((t) => (
              <button
                key={t.key}
                type="button"
                onClick={() => setActiveTab(t.key)}
                className={cn(
                  "rounded-lg px-3 py-1.5 text-xs font-bold transition cursor-pointer",
                  activeTab === t.key
                    ? "bg-primary text-white shadow-xs"
                    : "bg-surface-subtle text-text-secondary hover:text-text-primary",
                )}
              >
                {targetLabel(t)}
              </button>
            ))}
            <button
              type="button"
              onClick={() => setActiveTab("compare")}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition cursor-pointer",
                activeTab === "compare"
                  ? "bg-primary text-white shadow-xs"
                  : totalValidationIssues > 0
                    ? "bg-amber-100 text-amber-900 hover:bg-amber-200"
                    : "bg-surface-subtle text-text-secondary hover:text-text-primary",
              )}
            >
              <GitCompare className="h-3.5 w-3.5" />
              Compare Sandbox ({totalValidationIssues} {totalValidationIssues === 1 ? "Issue" : "Issues"})
            </button>
          </div>

          {activeTab === "compare" ? (
            <Card className="p-4 space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h3 className="text-sm font-bold text-text-primary">
                    Sandbox-Only Comparison Matrix
                  </h3>
                  <p className="text-xs text-text-secondary">
                    Comparing only the {targets.length} selected sandbox timetables against each other.
                    Outer published timetables are completely excluded. Same faculty in the same slot
                    across different sections or courses is allowed in the Sandbox and does not block
                    publishing.
                  </p>
                </div>
                {totalSpecialIssues > 0 ? (
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-rose-100 px-3 py-1 text-xs font-bold text-rose-900">
                    <AlertTriangle className="h-3.5 w-3.5" />
                    {totalSpecialIssues} special slot issue{totalSpecialIssues === 1 ? "" : "s"} must be resolved before publishing
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-100 px-3 py-1 text-xs font-bold text-emerald-800">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    {totalSandboxOverlaps > 0
                      ? `${totalSandboxOverlaps} sandbox overlap${totalSandboxOverlaps === 1 ? "" : "s"} (Allowed) — Ready to Publish`
                      : "No sandbox overlaps — Ready to Publish"}
                  </span>
                )}
              </div>

              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-border bg-surface-subtle text-left">
                      <th className="p-2.5 font-bold">Timetable</th>
                      <th className="p-2.5 font-bold">Status</th>
                      <th className="p-2.5 font-bold">Assigned Slots</th>
                      <th className="p-2.5 font-bold">Sandbox Overlaps</th>
                      <th className="p-2.5 font-bold">Master Conflicts</th>
                      <th className="p-2.5 font-bold">Slot Issues</th>
                    </tr>
                  </thead>
                  <tbody>
                    {targets.map((t) => {
                      const entries = assignmentsByTarget[t.key] ?? [];
                      const plan = loadedMap[t.key]?.plan;
                      let overlapsCount = 0;
                      for (const [k, list] of sandboxOverlapsByCell.entries()) {
                        if (k.startsWith(`${t.key}|`)) overlapsCount += list.length;
                      }
                      const masterPreviewTarget = liveMasterPreview?.targets.find(
                        (mt) => mt.key === t.key,
                      );
                      const masterClashesCount =
                        masterPreviewTarget?.masterClashDetails.length ?? 0;
                      const targetSpecialIssues = specialValidationIssues.filter(
                        (si) => si.targetKey === t.key,
                      ).length;
                      return (
                        <tr key={t.key} className="border-b border-border/60">
                          <td className="p-2.5 font-semibold text-text-primary">
                            <button
                              type="button"
                              onClick={() => setActiveTab(t.key)}
                              className="text-primary hover:underline cursor-pointer"
                            >
                              {targetLabel(t)}
                            </button>
                          </td>
                          <td className="p-2.5">
                            {plan ? (
                              <StatusBadge
                                status={plan.status === "published" ? "published" : "draft"}
                              />
                            ) : (
                              <span className="text-text-muted">New</span>
                            )}
                          </td>
                          <td className="p-2.5">{entries.length}</td>
                          <td className="p-2.5">
                            {overlapsCount > 0 ? (
                              <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 font-semibold text-amber-800">
                                <AlertTriangle className="h-3 w-3" />
                                {overlapsCount} overlap{overlapsCount === 1 ? "" : "s"}
                              </span>
                            ) : (
                              <span className="text-emerald-700 font-medium">No overlaps</span>
                            )}
                          </td>
                          <td className="p-2.5">
                            {loadingLiveMasterPreview && !masterPreviewTarget ? (
                              <span className="text-text-secondary">Checking...</span>
                            ) : masterClashesCount > 0 ? (
                              <span className="inline-flex items-center gap-1 rounded-full bg-rose-100 px-2 py-0.5 font-semibold text-rose-800">
                                <ShieldAlert className="h-3 w-3" />
                                {masterClashesCount} conflict
                                {masterClashesCount === 1 ? "" : "s"}
                              </span>
                            ) : (
                              <span className="text-emerald-700 font-medium">No conflicts</span>
                            )}
                          </td>
                          <td className="p-2.5">
                            {targetSpecialIssues > 0 ? (
                              <span className="inline-flex items-center gap-1 rounded-full bg-rose-100 px-2 py-0.5 font-semibold text-rose-800">
                                <AlertTriangle className="h-3 w-3" />
                                {targetSpecialIssues} issue{targetSpecialIssues === 1 ? "" : "s"}
                              </span>
                            ) : (
                              <span className="text-emerald-700 font-medium">Valid</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {totalValidationIssues > 0 && (
                <div className="space-y-3">
                  {targets.map((t) => {
                    const tOverlaps = sandboxOverlapIssues.filter(
                      (o) => o.keyA === t.key || o.keyB === t.key,
                    );
                    const tSpecials = specialValidationIssues.filter(
                      (s) => s.targetKey === t.key,
                    );
                    const tIssueCount = tOverlaps.length + tSpecials.length;
                    if (tIssueCount === 0) return null;

                    return (
                      <div
                        key={t.key}
                        className="rounded-xl border border-border bg-surface-subtle/60 overflow-hidden"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-surface-subtle px-4 py-2.5">
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-bold text-text-primary">
                              {targetLabel(t)}
                            </span>
                            <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-900">
                              {tIssueCount} {tIssueCount === 1 ? "issue" : "issues"}
                            </span>
                          </div>
                          <Button
                            variant="secondary"
                            size="sm"
                            onClick={() => setActiveTab(t.key)}
                          >
                            Edit Timetable
                          </Button>
                        </div>

                        <div className="divide-y divide-border/60 bg-white">
                          {tOverlaps.map((issue) => {
                            const isA = issue.keyA === t.key;
                            const mySubject = isA ? issue.subjectA : issue.subjectB;
                            const myTime = isA ? issue.timeA : issue.timeB;
                            const otherLabel = isA ? issue.labelB : issue.labelA;
                            const otherSubject = isA ? issue.subjectB : issue.subjectA;
                            const otherTime = isA ? issue.timeB : issue.timeA;
                            return (
                              <div
                                key={`${t.key}-${issue.id}`}
                                className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-xs"
                              >
                                <div className="flex items-start gap-2">
                                  <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600" />
                                  <div>
                                    <div className="font-semibold text-text-primary">
                                      {DAY_LABELS[issue.dayOfWeek] ?? issue.dayOfWeek} · {myTime} ({mySubject})
                                    </div>
                                    <div className="text-[11px] text-amber-800">
                                      Faculty overlap: <strong>{issue.facultyName}</strong> ({issue.hrmsEmployeeId}) is also in{" "}
                                      <strong>{otherLabel}</strong> ({otherSubject}, {otherTime})
                                    </div>
                                  </div>
                                </div>
                              </div>
                            );
                          })}

                          {tSpecials.map((issue) => (
                            <div
                              key={issue.id}
                              className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-xs"
                            >
                              <div className="flex items-start gap-2">
                                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-600" />
                                <div>
                                  <div className="font-semibold text-text-primary">
                                    {DAY_LABELS[issue.dayOfWeek] ?? issue.dayOfWeek} · {issue.slotLabel}
                                  </div>
                                  <div className="text-[11px] text-rose-700">{issue.message}</div>
                                </div>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {liveMasterPreview && liveMasterPreview.totalMasterClashes > 0 && (
                <div className="space-y-3 pt-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <ShieldAlert className="h-4 w-4 text-rose-600" />
                      <h4 className="text-xs font-bold uppercase tracking-wide text-rose-800">
                        Conflicts with Other Live Master Timetables (
                        {liveMasterPreview.totalMasterClashes})
                      </h4>
                    </div>
                    <span className="text-[11px] text-text-secondary">
                      These faculty slots clash with already published Master Timetables outside
                      the Sandbox.
                    </span>
                  </div>
                  {liveMasterPreview.targets.map((mt) => {
                    if (mt.masterClashDetails.length === 0) return null;
                    return (
                      <div
                        key={`live-mc-${mt.key}`}
                        className="overflow-hidden rounded-xl border border-rose-200 bg-rose-50/40"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-rose-200 bg-rose-50 px-4 py-2">
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-bold text-rose-950">{mt.label}</span>
                            <span className="rounded-full bg-rose-100 px-2 py-0.5 text-[10px] font-bold text-rose-800">
                              {mt.masterClashDetails.length} conflict
                              {mt.masterClashDetails.length === 1 ? "" : "s"}
                            </span>
                          </div>
                          <Button
                            variant="secondary"
                            size="sm"
                            onClick={() => setActiveTab(mt.key)}
                          >
                            Edit Timetable
                          </Button>
                        </div>
                        <div className="divide-y divide-rose-100 bg-white">
                          {mt.masterClashDetails.map((c, idx) => (
                            <div key={idx} className="px-4 py-2 text-xs">
                              <div className="font-semibold text-rose-800">
                                {c.facultyName}
                                {c.facultyEmpCode ? ` (${c.facultyEmpCode})` : ""} · {c.dayLabel}{" "}
                                {c.startTime.slice(0, 5)}–{c.endTime.slice(0, 5)}
                              </div>
                              <div className="mt-0.5 text-[11px] text-text-secondary">
                                {c.message}
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </Card>
          ) : activeTarget ? (
            <Card className="p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-bold text-text-primary">
                    {targetLabel(activeTarget)}
                  </h3>
                  <p className="text-xs text-text-secondary">
                    {activeLoaded?.timing
                      ? `Timing: ${activeLoaded.timing.name} · Click any period cell to assign or edit`
                      : "No active timing template found for this college, academic year, and semester."}
                  </p>
                </div>
                {activeLoaded?.publishedSource && activeLoaded.publishedSource.entriesCount > 0 && (
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => {
                      const pub = activeLoaded.publishedSource!;
                      setAssignmentsByTarget((prev) => ({
                        ...prev,
                        [activeTarget.key]: pub.entries,
                      }));
                      setFeedback({
                        type: "success",
                        message: `Loaded ${pub.entriesCount} slots from published timetable v${pub.versionNo} into sandbox for ${targetLabel(activeTarget)}.`,
                      });
                    }}
                  >
                    <RefreshCw className="mr-1.5 h-3.5 w-3.5" />
                    Fetch Published (v{activeLoaded.publishedSource.versionNo} · {activeLoaded.publishedSource.entriesCount} slots)
                  </Button>
                )}
              </div>

              {activeLoaded?.timing ? (
                <div>
                  <table className="w-full table-fixed border-collapse text-[11px]">
                    <thead>
                      <tr className="border-b border-border bg-surface-subtle">
                        <th className="w-20 p-1.5 text-left font-bold">Day</th>
                        {maxSlotsPerDay.map((slot) => (
                          <th key={slot.id} className="p-1.5 text-left font-bold">
                            <div className="truncate">{timingSlotDisplayLabel(slot)}</div>
                            <div className="text-[10px] font-normal text-text-secondary truncate">
                              {String(slot.startTime).slice(0, 5)}–{String(slot.endTime).slice(0, 5)}
                            </div>
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {DAY_ORDER.map((day) => {
                        const daySlots = activeSlotsByDay[day] ?? [];
                        return (
                          <tr key={day} className="border-b border-border/60">
                            <td className="p-1.5 font-bold text-text-primary truncate">
                              {DAY_LABELS[day] ?? day}
                            </td>
                            {maxSlotsPerDay.map((headerSlot) => {
                              const slot =
                                daySlots.find(
                                  (ds) =>
                                    ds.startTime === headerSlot.startTime &&
                                    ds.endTime === headerSlot.endTime,
                                ) ?? headerSlot;

                              const entry = (assignmentsByTarget[activeTarget.key] ?? []).find(
                                (a) => a.dayOfWeek === day && a.timingSlotId === slot.id,
                              );
                              const cellOverlaps =
                                sandboxOverlapsByCell.get(`${activeTarget.key}|${day}|${slot.id}`) ??
                                [];
                              const specialConflict = entry ? getSpecialSlotConflict(entry) : null;

                              return (
                                <td key={slot.id} className="p-1 align-top">
                                  <button
                                    type="button"
                                    onClick={() => openCellEditor(activeTarget.key, day, slot)}
                                    className={cn(
                                      "w-full rounded-lg border p-1.5 text-left transition cursor-pointer min-h-[52px]",
                                      entry
                                        ? specialConflict
                                          ? "border-rose-300 bg-rose-50/70 hover:border-rose-400"
                                          : cellOverlaps.length > 0
                                            ? "border-amber-300 bg-amber-50/70 hover:border-amber-400"
                                            : "border-primary/30 bg-primary/5 hover:border-primary"
                                        : "border-dashed border-border hover:border-primary/50 hover:bg-surface-subtle",
                                    )}
                                  >
                                    {entry ? (
                                      <div className="space-y-0.5">
                                        <div className="font-bold text-text-primary truncate">
                                          {entry.customLabel ||
                                            entry.subjectName ||
                                            entry.subjectCode}
                                        </div>
                                        {entry.facultyName && (
                                          <div className="text-[11px] text-text-secondary truncate">
                                            {entry.facultyName}
                                          </div>
                                        )}
                                        {entry.roomLabel && (
                                          <div className="text-[10px] text-text-muted">
                                            Room: {entry.roomLabel}
                                          </div>
                                        )}
                                        {specialConflict && (
                                          <div className="mt-1 flex items-center gap-1 text-[10px] font-semibold text-rose-700">
                                            <AlertTriangle className="h-3 w-3 shrink-0" />
                                            {specialConflict}
                                          </div>
                                        )}
                                        {cellOverlaps.length > 0 && (
                                          <div className="mt-1 flex items-center gap-1 text-[10px] font-semibold text-amber-800">
                                            <AlertTriangle className="h-3 w-3 shrink-0" />
                                            Sandbox overlap ({cellOverlaps.length})
                                          </div>
                                        )}
                                      </div>
                                    ) : (
                                      <div className="flex h-full items-center justify-center text-[11px] text-text-muted">
                                        + Assign
                                      </div>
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
              ) : null}

              {/* Subject, Faculty & Academic Planning Hours Summary (live with sandbox edits) */}
              {activeAllocationsSummary.length > 0 && (
                <div className="pt-3 border-t border-border space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h4 className="text-xs font-bold text-text-primary">
                      Subject, Faculty & Academic Planning Hours ({activeAllocationsSummary.length})
                    </h4>
                    <span className="text-[11px] text-text-secondary">
                      {activeLoaded?.semesterDates?.startDate && activeLoaded?.semesterDates?.endDate
                        ? `Academic Planning: ${activeLoaded.semesterDates.startDate} to ${activeLoaded.semesterDates.endDate} (Mon–Sat, Sundays excluded)`
                        : "Semester dates not configured — estimated at 16 weeks (Mon–Sat)"}
                    </span>
                  </div>
                  <div className="overflow-x-auto rounded-lg border border-border">
                    <table className="w-full border-collapse text-xs">
                      <thead>
                        <tr className="border-b border-border bg-surface-subtle text-left text-[11px] font-bold uppercase text-text-secondary">
                          <th className="p-2 w-10 text-center">#</th>
                          <th className="p-2">Subject Name</th>
                          <th className="p-2">Faculty Name</th>
                          <th className="p-2 w-20 text-center">Credits</th>
                          <th className="p-2 w-24 text-center">Periods / Wk</th>
                          <th className="p-2 w-32 text-center">Given Hours</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border/60">
                        {activeAllocationsSummary.map((row, idx) => (
                          <tr key={row.key} className="hover:bg-surface-subtle/50">
                            <td className="p-2 text-center text-text-muted font-semibold">{idx + 1}</td>
                            <td className="p-2 font-semibold text-text-primary">
                              {row.subjectName}
                              {row.batchLabel ? (
                                <span className="ml-1.5 rounded bg-surface-subtle px-1.5 py-0.5 text-[10px] font-medium text-text-secondary">
                                  {row.batchLabel}
                                </span>
                              ) : null}
                            </td>
                            <td className="p-2 text-text-secondary">{row.facultyName}</td>
                            <td className="p-2 text-center font-semibold text-text-primary">
                              {row.credits != null ? row.credits : "—"}
                            </td>
                            <td className="p-2 text-center font-semibold text-text-primary">
                              {row.weeklyPeriods}
                            </td>
                            <td className="p-2 text-center font-bold text-primary">
                              {row.isEstimated ? "~" : ""}
                              {row.givenHours} hrs
                            </td>
                          </tr>
                        ))}
                      </tbody>
                      <tfoot>
                        <tr className="border-t border-border bg-surface-subtle font-bold text-text-primary">
                          <td colSpan={3} className="p-2 text-right">
                            Total
                          </td>
                          <td className="p-2 text-center">
                            {activeAllocationsSummary.reduce((acc, r) => acc + (r.credits ?? 0), 0) || "—"}
                          </td>
                          <td className="p-2 text-center">
                            {activeAllocationsSummary.reduce((acc, r) => acc + r.weeklyPeriods, 0)}
                          </td>
                          <td className="p-2 text-center text-primary">
                            {activeAllocationsSummary[0]?.isEstimated ? "~" : ""}
                            {activeAllocationsSummary.reduce((acc, r) => acc + r.givenHours, 0)} hrs
                          </td>
                        </tr>
                      </tfoot>
                    </table>
                  </div>
                </div>
              )}
            </Card>
          ) : null}
        </div>
      )}
        </>
      )}

      {/* Slot Editor Modal */}
      {editingCell && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-lg rounded-2xl border border-border bg-surface p-5 shadow-xl space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-text-primary">
                  Assign Sandbox Time Slot
                </h3>
                <p className="text-xs text-text-secondary">
                  {DAY_LABELS[editingCell.dayOfWeek]} · {timingSlotDisplayLabel(editingCell.slot)} (
                  {String(editingCell.slot.startTime).slice(0, 5)}–
                  {String(editingCell.slot.endTime).slice(0, 5)})
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingCell(null)}
                className="text-text-muted hover:text-text-primary"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setSlotMode("subject")}
                className={cn(
                  "flex-1 rounded-lg border py-2 text-xs font-bold cursor-pointer",
                  slotMode === "subject"
                    ? "border-primary bg-primary/10 text-primary"
                    : "border-border text-text-secondary",
                )}
              >
                Subject + Faculty
              </button>
              <button
                type="button"
                onClick={() => {
                  setSlotMode("custom");
                  if (!SPECIAL_PERIOD_SUGGESTIONS.some((s) => s.toLowerCase() === slotCustomLabel.trim().toLowerCase())) {
                    setSlotCustomLabel("Library");
                  }
                }}
                className={cn(
                  "flex-1 rounded-lg border py-2 text-xs font-bold cursor-pointer",
                  slotMode === "custom"
                    ? "border-primary bg-primary/10 text-primary"
                    : "border-border text-text-secondary",
                )}
              >
                Free / Special
              </button>
            </div>

            {slotMode === "subject" ? (
              <div className="space-y-3">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-text-secondary">
                    Subject
                  </label>
                  <select
                    value={slotSubjectId}
                    onChange={(e) => setSlotSubjectId(e.target.value)}
                    className="w-full rounded-lg border border-border bg-surface px-3 py-2 text-xs"
                  >
                    <option value="">Select subject...</option>
                    {(loadedMap[editingCell.targetKey]?.subjects ?? []).map((s) => (
                      <option key={s.id} value={String(s.id)}>
                        {s.code ? `${s.code} — ` : ""}
                        {s.name} ({s.type})
                      </option>
                    ))}
                    <optgroup label="Special Classes (Faculty Required)">
                      {SUBJECT_SPECIAL_CLASSES.map((sp) => (
                        <option key={sp.value} value={sp.value}>
                          {sp.label}
                        </option>
                      ))}
                    </optgroup>
                  </select>
                </div>

                <div className="relative">
                  <label className="mb-1 block text-xs font-semibold text-text-secondary">
                    Faculty
                  </label>
                  <input
                    type="text"
                    value={slotFacultySearch}
                    onChange={(e) => {
                      setSlotFacultySearch(e.target.value);
                      setSlotHrmsId("");
                      setSlotFacultyName("");
                    }}
                    placeholder="Type at least 2 characters (name or HRMS ID)..."
                    className="w-full rounded-lg border border-border bg-surface px-3 py-2 text-xs"
                  />
                  {filteredFaculty.length > 0 && !slotHrmsId && (
                    <div className="mt-1 max-h-40 overflow-y-auto rounded-lg border border-border bg-surface shadow-md">
                      {filteredFaculty.map((f) => (
                        <button
                          key={f.hrmsEmployeeId}
                          type="button"
                          onClick={() => {
                            setSlotHrmsId(f.hrmsEmployeeId);
                            setSlotFacultyName(f.name);
                            setSlotFacultySearch(`${f.name} (${f.hrmsEmployeeId})`);
                          }}
                          className="block w-full px-3 py-2 text-left text-xs hover:bg-surface-subtle cursor-pointer"
                        >
                          <div className="font-semibold text-text-primary">{f.name}</div>
                          <div className="text-[10px] text-text-secondary">
                            {f.hrmsEmployeeId} · {f.department}
                          </div>
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {modalSandboxOverlaps.length > 0 && (
                  <div className="rounded-lg border border-amber-200 bg-amber-50 p-2.5 text-xs text-amber-800 space-y-1">
                    <div className="font-bold flex items-center gap-1.5">
                      <AlertTriangle className="h-3.5 w-3.5" />
                      Sandbox-Only Comparison Notice (Allowed)
                    </div>
                    {modalSandboxOverlaps.map((o, idx) => (
                      <div key={idx} className="text-[11px]">
                        Also in <strong>{o.otherLabel}</strong> ({o.timeRange}, {o.subjectLabel})
                      </div>
                    ))}
                  </div>
                )}

                {slotHrmsId && (checkingSlotMaster || slotMasterClashes.length > 0) && (
                  <div
                    className={cn(
                      "rounded-lg border p-2.5 text-xs space-y-1",
                      checkingSlotMaster
                        ? "border-slate-200 bg-slate-50 text-slate-700"
                        : "border-rose-200 bg-rose-50 text-rose-800",
                    )}
                  >
                    <div className="font-bold flex items-center gap-1.5">
                      {checkingSlotMaster ? (
                        <>
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          Checking Live Master Timetable conflicts...
                        </>
                      ) : (
                        <>
                          <ShieldAlert className="h-3.5 w-3.5" />
                          Live Master Timetable Conflict ({slotMasterClashes.length})
                        </>
                      )}
                    </div>
                    {!checkingSlotMaster &&
                      slotMasterClashes.map((c, idx) => (
                        <div key={idx} className="text-[11px] leading-snug">
                          {c.message}
                        </div>
                      ))}
                  </div>
                )}
              </div>
            ) : (
              <div className="space-y-2">
                <label className="mb-1 block text-xs font-semibold text-text-secondary">
                  Period Type
                </label>
                <div className="grid grid-cols-2 gap-2">
                  {SPECIAL_PERIOD_SUGGESTIONS.map((label) => (
                    <button
                      key={label}
                      type="button"
                      onClick={() => setSlotCustomLabel(label)}
                      className={cn(
                        "rounded-lg border px-3 py-2 text-xs font-bold transition cursor-pointer",
                        slotCustomLabel.trim().toLowerCase() === label.toLowerCase()
                          ? "border-primary bg-primary text-white shadow-xs"
                          : "border-border bg-surface text-text-primary hover:bg-surface-subtle",
                      )}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                <p className="text-[11px] text-text-secondary">
                  No faculty selection needed for Library / Sports periods.
                </p>
              </div>
            )}

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-xs font-semibold text-text-secondary">
                  Room (Optional)
                </label>
                <input
                  type="text"
                  value={slotRoom}
                  onChange={(e) => setSlotRoom(e.target.value)}
                  placeholder="e.g. LH-101"
                  className="w-full rounded-lg border border-border bg-surface px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-text-secondary">
                  Batch (Optional)
                </label>
                <input
                  type="text"
                  value={slotBatch}
                  onChange={(e) => setSlotBatch(e.target.value)}
                  placeholder="e.g. Batch 1"
                  className="w-full rounded-lg border border-border bg-surface px-3 py-2 text-xs"
                />
              </div>
            </div>

            <div className="flex items-center justify-between pt-2">
              <Button variant="secondary" size="sm" onClick={handleClearSlot}>
                Clear Slot
              </Button>
              <div className="flex gap-2">
                <Button variant="secondary" size="sm" onClick={() => setEditingCell(null)}>
                  Cancel
                </Button>
                <Button
                  variant="primary"
                  size="sm"
                  onClick={handleSaveSlot}
                  disabled={
                    slotMode === "subject"
                      ? !slotSubjectId || !slotHrmsId
                      : !SPECIAL_PERIOD_SUGGESTIONS.some(
                          (s) => s.toLowerCase() === slotCustomLabel.trim().toLowerCase(),
                        )
                  }
                >
                  Save Slot
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}
      {/* Prompt to fetch already published timetables */}
      {publishedPromptQueue.length > 0 && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-lg rounded-2xl border border-border bg-surface p-5 shadow-xl space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-base font-bold text-text-primary">
                  Already Published Timetable Found
                </h3>
                <p className="mt-1 text-xs text-text-secondary">
                  Select which already published timetables you want to fetch into the sandbox.
                  This copies their slots into your isolated sandbox without modifying the outer
                  published timetables.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPublishedPromptQueue([])}
                className="text-text-muted hover:text-text-primary"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="max-h-60 space-y-2 overflow-y-auto">
              {publishedPromptQueue.map((key) => {
                const t = targets.find((item) => item.key === key);
                const loaded = loadedMap[key];
                const pub = loaded?.publishedSource;
                if (!t || !pub) return null;
                const checked = selectedImportKeys.has(key);
                return (
                  <label
                    key={key}
                    className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-border bg-surface-subtle p-3 text-xs hover:border-primary/50"
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={(e) => {
                        setSelectedImportKeys((prev) => {
                          const next = new Set(prev);
                          if (e.target.checked) next.add(key);
                          else next.delete(key);
                          return next;
                        });
                      }}
                      className="mt-0.5"
                    />
                    <div className="flex-1">
                      <div className="font-bold text-text-primary">{targetLabel(t)}</div>
                      <div className="text-[11px] text-text-secondary">
                        Outer Published v{pub.versionNo} · {pub.entriesCount} slots
                        {loaded?.plan ? " (will replace current sandbox draft in editor)" : ""}
                      </div>
                    </div>
                  </label>
                );
              })}
            </div>

            <div className="flex items-center justify-end gap-2 pt-1">
              <Button
                variant="secondary"
                size="sm"
                onClick={() => setPublishedPromptQueue([])}
              >
                Skip / Keep Current
              </Button>
              <Button
                variant="primary"
                size="sm"
                disabled={selectedImportKeys.size === 0}
                onClick={() => {
                  setAssignmentsByTarget((prev) => {
                    const next = { ...prev };
                    for (const key of selectedImportKeys) {
                      const pub = loadedMap[key]?.publishedSource;
                      if (pub) {
                        next[key] = pub.entries;
                      }
                    }
                    return next;
                  });
                  setFeedback({
                    type: "success",
                    message: `Fetched ${selectedImportKeys.size} published timetable${selectedImportKeys.size === 1 ? "" : "s"} into the sandbox.`,
                  });
                  setPublishedPromptQueue([]);
                }}
              >
                Fetch Selected ({selectedImportKeys.size})
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Publish to Master Timetable Conflict & Confirmation Pop-up */}
      {masterPreviewModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs">
          <div className="relative flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-border bg-white shadow-2xl">
            {/* Modal Header */}
            <div
              className={cn(
                "flex items-start justify-between gap-4 border-b px-6 py-4",
                masterPreviewModal.hasConflicts
                  ? "border-rose-200 bg-rose-50/70"
                  : "border-emerald-200 bg-emerald-50/60",
              )}
            >
              <div className="flex items-start gap-3">
                <div
                  className={cn(
                    "mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl",
                    masterPreviewModal.hasConflicts
                      ? "bg-rose-100 text-rose-600"
                      : "bg-emerald-100 text-emerald-600",
                  )}
                >
                  {masterPreviewModal.hasConflicts ? (
                    <ShieldAlert className="h-5 w-5" />
                  ) : (
                    <Rocket className="h-5 w-5" />
                  )}
                </div>
                <div>
                  <h2 className="text-lg font-bold text-text-primary">
                    {masterPreviewModal.hasConflicts
                      ? "Conflicts Detected — Publish Sandbox to Master Timetable"
                      : "Ready to Publish Sandbox to Master Timetable"}
                  </h2>
                  <p className="text-xs text-text-secondary">
                    {masterPreviewModal.hasConflicts
                      ? `Found ${masterPreviewModal.totalMasterClashes} conflict(s) with existing Master Timetables and ${masterPreviewModal.totalSandboxClashes} conflict(s) between Sandbox Timetables.`
                      : `All ${masterPreviewModal.targets.length} timetable(s) passed Master & Sandbox conflict checks and are ready to go live.`}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setMasterPreviewModal(null)}
                className="rounded-lg p-1 text-text-secondary hover:bg-white/80 hover:text-text-primary"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Modal Body */}
            <div className="flex-1 space-y-4 overflow-y-auto p-6">
              {/* Summary Badges */}
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div className="rounded-xl border border-border bg-surface-muted/40 p-3">
                  <div className="text-[11px] font-medium text-text-secondary">
                    Timetables Going Live
                  </div>
                  <div className="mt-0.5 text-lg font-bold text-text-primary">
                    {masterPreviewModal.targets.length}
                  </div>
                </div>
                <div
                  className={cn(
                    "rounded-xl border p-3",
                    masterPreviewModal.totalMasterClashes > 0
                      ? "border-rose-200 bg-rose-50"
                      : "border-border bg-surface-muted/40",
                  )}
                >
                  <div className="text-[11px] font-medium text-text-secondary">
                    Other Master Conflicts
                  </div>
                  <div
                    className={cn(
                      "mt-0.5 text-lg font-bold",
                      masterPreviewModal.totalMasterClashes > 0
                        ? "text-rose-700"
                        : "text-emerald-700",
                    )}
                  >
                    {masterPreviewModal.totalMasterClashes}
                  </div>
                </div>
                <div
                  className={cn(
                    "rounded-xl border p-3",
                    masterPreviewModal.totalSandboxClashes > 0
                      ? "border-amber-200 bg-amber-50"
                      : "border-border bg-surface-muted/40",
                  )}
                >
                  <div className="text-[11px] font-medium text-text-secondary">
                    Sandbox Cross-Conflicts
                  </div>
                  <div
                    className={cn(
                      "mt-0.5 text-lg font-bold",
                      masterPreviewModal.totalSandboxClashes > 0
                        ? "text-amber-700"
                        : "text-emerald-700",
                    )}
                  >
                    {masterPreviewModal.totalSandboxClashes}
                  </div>
                </div>
                <div className="rounded-xl border border-border bg-surface-muted/40 p-3">
                  <div className="text-[11px] font-medium text-text-secondary">
                    Unassigned Slots
                  </div>
                  <div className="mt-0.5 text-lg font-bold text-text-primary">
                    {masterPreviewModal.totalUnassigned}
                  </div>
                </div>
              </div>

              {/* Per-Timetable Breakdown */}
              <div className="space-y-3">
                {masterPreviewModal.targets.map((t) => (
                  <div
                    key={t.key}
                    className={cn(
                      "rounded-xl border p-4",
                      t.hasConflicts ? "border-rose-200 bg-rose-50/30" : "border-border bg-white",
                    )}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="text-sm font-bold text-text-primary">{t.label}</div>
                        <div className="text-xs text-text-secondary">
                          {t.assignedCount} assigned slot(s) ·{" "}
                          {t.existingMasterPlanId ? (
                            <span className="font-medium text-amber-700">
                              Will supersede live Master v{t.existingMasterVersionNo}
                            </span>
                          ) : (
                            <span className="font-medium text-emerald-700">
                              Creates new live Master Timetable (v1)
                            </span>
                          )}
                        </div>
                      </div>
                      {t.hasConflicts ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-rose-100 px-2.5 py-1 text-xs font-semibold text-rose-700">
                          <AlertTriangle className="h-3.5 w-3.5" />
                          {t.allClashDetails.length + t.sectionClashes.length} Conflict(s)
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-1 text-xs font-semibold text-emerald-700">
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          No Conflicts
                        </span>
                      )}
                    </div>

                    {/* Master Timetable Clashes */}
                    {t.masterClashDetails.length > 0 && (
                      <div className="mt-3 space-y-1.5">
                        <div className="text-[11px] font-semibold uppercase tracking-wide text-rose-700">
                          Conflicts with Live Master Timetables
                        </div>
                        {t.masterClashDetails.map((c, idx) => (
                          <div
                            key={`m-${idx}`}
                            className="rounded-lg border border-rose-200 bg-white px-3 py-2 text-xs"
                          >
                            <div className="font-semibold text-rose-800">
                              {c.facultyName}
                              {c.facultyEmpCode ? ` (${c.facultyEmpCode})` : ""} · {c.dayLabel}{" "}
                              {c.startTime.slice(0, 5)}–{c.endTime.slice(0, 5)}
                            </div>
                            <div className="mt-0.5 text-text-secondary">
                              Assigned to{" "}
                              <span className="font-medium text-text-primary">
                                {c.currentSubject || "Class"}
                              </span>{" "}
                              here, but already scheduled in{" "}
                              <span className="font-medium text-rose-700">
                                {c.conflictingPlanLabel ||
                                  [
                                    c.conflictingCourse,
                                    c.conflictingBranch,
                                    c.conflictingSemester ? `Sem ${c.conflictingSemester}` : null,
                                    c.conflictingSection ? `Sec ${c.conflictingSection}` : null,
                                  ]
                                    .filter(Boolean)
                                    .join(" · ")}
                              </span>
                              {c.conflictingSubject ? ` (${c.conflictingSubject})` : ""}
                              {c.conflictingTimeSlot ? ` at ${c.conflictingTimeSlot}` : ""}.
                            </div>
                          </div>
                        ))}
                      </div>
                    )}

                    {/* Sandbox Cross-Clashes */}
                    {t.sandboxClashDetails.length > 0 && (
                      <div className="mt-3 space-y-1.5">
                        <div className="text-[11px] font-semibold uppercase tracking-wide text-amber-700">
                          Conflicts Between Sandbox Timetables
                        </div>
                        {t.sandboxClashDetails.map((c, idx) => (
                          <div
                            key={`s-${idx}`}
                            className="rounded-lg border border-amber-200 bg-white px-3 py-2 text-xs"
                          >
                            <div className="font-semibold text-amber-800">
                              {c.facultyName}
                              {c.facultyEmpCode ? ` (${c.facultyEmpCode})` : ""} · {c.dayLabel}{" "}
                              {c.startTime.slice(0, 5)}–{c.endTime.slice(0, 5)}
                            </div>
                            <div className="mt-0.5 text-text-secondary">{c.message}</div>
                          </div>
                        ))}
                      </div>
                    )}

                    {/* Section / Intra Clashes */}
                    {t.sectionClashes.length > 0 && (
                      <div className="mt-3 space-y-1">
                        <div className="text-[11px] font-semibold uppercase tracking-wide text-rose-700">
                          Section / Slot Clashes
                        </div>
                        {t.sectionClashes.map((msg, idx) => (
                          <div
                            key={`sec-${idx}`}
                            className="rounded-lg border border-rose-200 bg-white px-3 py-1.5 text-xs text-rose-800"
                          >
                            {msg}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>

            {/* Modal Footer */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border bg-surface-muted/40 px-6 py-4">
              <div className="text-xs text-text-secondary">
                {masterPreviewModal.hasConflicts
                  ? "You can go back to resolve these conflicts, or force-publish to Master Timetables."
                  : "Publishing will make these timetables live in Master Timetables, My Timetable, and Today Timetable."}
              </div>
              <div className="flex items-center gap-2">
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={publishingMaster}
                  onClick={() => setMasterPreviewModal(null)}
                >
                  Cancel
                </Button>
                {masterPreviewModal.hasConflicts ? (
                  <Button
                    variant="primary"
                    size="sm"
                    disabled={publishingMaster}
                    onClick={() => void handleConfirmPublishToMaster(true)}
                  >
                    {publishingMaster ? (
                      <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <AlertTriangle className="mr-1.5 h-3.5 w-3.5" />
                    )}
                    Publish to Master Anyway (Force)
                  </Button>
                ) : (
                  <Button
                    variant="primary"
                    size="sm"
                    disabled={publishingMaster}
                    onClick={() => void handleConfirmPublishToMaster(false)}
                  >
                    {publishingMaster ? (
                      <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Rocket className="mr-1.5 h-3.5 w-3.5" />
                    )}
                    Confirm &amp; Publish to Master
                  </Button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Master vs Sandbox Comparison Modal */}
      {compareModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs">
          <div className="relative flex max-h-[90vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-border bg-white shadow-2xl">
            <div className="flex items-start justify-between gap-4 border-b border-border bg-surface-muted/40 px-6 py-4">
              <div className="flex items-start gap-3">
                <div className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
                  <GitCompare className="h-5 w-5" />
                </div>
                <div>
                  <h2 className="text-lg font-bold text-text-primary">
                    Compare: Live Master vs Sandbox
                  </h2>
                  <p className="text-xs text-text-secondary">
                    {compareModal.publication.courseName} ·{" "}
                    {compareModal.publication.branchCode || compareModal.publication.branchName} ·{" "}
                    {compareModal.publication.academicYear}
                    {compareModal.publication.year ? ` · Yr ${compareModal.publication.year}` : ""} ·
                    Sem {compareModal.publication.semester}
                    {compareModal.publication.section
                      ? ` · Sec ${compareModal.publication.section}`
                      : ""}{" "}
                    — Sandbox v{compareModal.sandboxPlan.versionNo} vs{" "}
                    {compareModal.masterPlan
                      ? `Live Master v${compareModal.masterPlan.versionNo}`
                      : "Not on Master"}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setCompareModal(null)}
                className="rounded-lg p-1 text-text-secondary hover:bg-white hover:text-text-primary"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-6 py-3">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="rounded-full bg-amber-50 px-2.5 py-1 font-semibold text-amber-800">
                  Changed: {compareModal.summary.changedCount}
                </span>
                <span className="rounded-full bg-emerald-50 px-2.5 py-1 font-semibold text-emerald-700">
                  Added: {compareModal.summary.addedCount}
                </span>
                <span className="rounded-full bg-rose-50 px-2.5 py-1 font-semibold text-rose-700">
                  Removed: {compareModal.summary.removedCount}
                </span>
                <span className="rounded-full bg-slate-100 px-2.5 py-1 font-medium text-slate-700">
                  Unchanged: {compareModal.summary.unchangedCount}
                </span>
              </div>
              <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-text-secondary">
                <input
                  type="checkbox"
                  checked={compareShowAll}
                  onChange={(e) => setCompareShowAll(e.target.checked)}
                />
                Show unchanged slots too
              </label>
            </div>

            <div className="flex-1 overflow-y-auto p-6">
              {(() => {
                const visibleDiffs = compareShowAll
                  ? compareModal.diffs
                  : compareModal.diffs.filter((d) => d.status !== "unchanged");

                if (visibleDiffs.length === 0) {
                  return (
                    <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-6 text-center text-sm font-medium text-emerald-800">
                      No differences found — this Sandbox timetable matches the Live Master
                      timetable.
                    </div>
                  );
                }

                const renderItems = (items: CompareSlotItem[]) => {
                  if (items.length === 0) {
                    return <span className="italic text-text-secondary">Empty / Free</span>;
                  }
                  return (
                    <div className="space-y-1.5">
                      {items.map((item, idx) => (
                        <div key={idx} className="leading-snug">
                          <div className="font-semibold text-text-primary">
                            {item.subjectCode ? `${item.subjectCode} · ` : ""}
                            {item.subjectName}
                            {item.batchLabel ? (
                              <span className="ml-1.5 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-700">
                                {item.batchLabel}
                              </span>
                            ) : null}
                          </div>
                          {(item.facultyName || item.roomLabel) && (
                            <div className="text-[11px] text-text-secondary">
                              {[item.facultyName, item.roomLabel ? `Room ${item.roomLabel}` : null]
                                .filter(Boolean)
                                .join(" · ")}
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  );
                };

                return (
                  <div className="overflow-x-auto rounded-xl border border-border">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-surface-muted text-[11px] font-semibold uppercase tracking-wide text-text-secondary">
                        <tr>
                          <th className="px-3 py-2.5">Day &amp; Time</th>
                          <th className="px-3 py-2.5">Status</th>
                          <th className="px-3 py-2.5">Live Master (Current)</th>
                          <th className="px-3 py-2.5">Sandbox (Changed)</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border bg-white">
                        {visibleDiffs.map((d) => (
                          <tr
                            key={d.key}
                            className={cn(
                              d.status === "changed" && "bg-amber-50/40",
                              d.status === "added" && "bg-emerald-50/40",
                              d.status === "removed" && "bg-rose-50/40",
                            )}
                          >
                            <td className="whitespace-nowrap px-3 py-2.5">
                              <div className="font-semibold text-text-primary">{d.dayLabel}</div>
                              <div className="text-[11px] text-text-secondary">
                                {d.startTime}
                                {d.endTime ? `–${d.endTime}` : ""}
                              </div>
                            </td>
                            <td className="whitespace-nowrap px-3 py-2.5">
                              <span
                                className={cn(
                                  "inline-flex rounded-full px-2 py-0.5 text-[11px] font-semibold capitalize",
                                  d.status === "changed" && "bg-amber-100 text-amber-800",
                                  d.status === "added" && "bg-emerald-100 text-emerald-700",
                                  d.status === "removed" && "bg-rose-100 text-rose-700",
                                  d.status === "unchanged" && "bg-slate-100 text-slate-600",
                                )}
                              >
                                {d.status}
                              </span>
                            </td>
                            <td className="px-3 py-2.5">{renderItems(d.masterItems)}</td>
                            <td className="px-3 py-2.5">{renderItems(d.sandboxItems)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                );
              })()}
            </div>

            <div className="flex items-center justify-end gap-2 border-t border-border bg-surface-muted/40 px-6 py-3">
              <Button variant="secondary" size="sm" onClick={() => setCompareModal(null)}>
                Close
              </Button>
              <Button
                variant="primary"
                size="sm"
                onClick={() => {
                  const pub = compareModal.publication;
                  setCompareModal(null);
                  void handleLoadPublicationsIntoSandbox([pub]);
                }}
              >
                Load into Sandbox
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
