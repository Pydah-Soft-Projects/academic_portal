"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  FlaskConical,
  GitCompare,
  Loader2,
  Plus,
  RefreshCw,
  Save,
  Send,
  Trash2,
  X,
} from "lucide-react";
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

function parseMinutes(t: string | undefined | null): number {
  if (!t) return 0;
  const parts = String(t).slice(0, 5).split(":");
  return (Number(parts[0]) || 0) * 60 + (Number(parts[1]) || 0);
}

export function TimetableSandboxView() {
  const { masters, filters } = useAcademicContext();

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
  const [slotSubjectId, setSlotSubjectId] = useState<number | "">("");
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
            if (startA < endB && startB < endA) {
              const cellKey = `${tA.key}|${a.dayOfWeek}|${a.timingSlotId}`;
              const list = map.get(cellKey) ?? [];
              list.push({
                otherKey: tB.key,
                otherLabel: targetLabel(tB),
                dayOfWeek: a.dayOfWeek,
                facultyName: a.facultyName || a.hrmsEmployeeId,
                hrmsEmployeeId: a.hrmsEmployeeId,
                timeRange: `${String(slotB.startTime).slice(0, 5)}-${String(slotB.endTime).slice(0, 5)}`,
                subjectLabel: b.subjectCode || b.subjectName || b.customLabel || "Class",
              });
              map.set(cellKey, list);
            }
          }
        }
      }
    }
    return map;
  }, [targets, loadedMap, assignmentsByTarget, targetLabel]);

  const totalSandboxOverlaps = useMemo(() => {
    let count = 0;
    for (const list of sandboxOverlapsByCell.values()) {
      count += list.length;
    }
    return Math.floor(count / 2);
  }, [sandboxOverlapsByCell]);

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
        if (startA < parseMinutes(slotB.endTime) && parseMinutes(slotB.startTime) < endA) {
          overlaps.push({
            otherKey: tB.key,
            otherLabel: targetLabel(tB),
            dayOfWeek: editingCell.dayOfWeek,
            facultyName: slotFacultyName || slotHrmsId,
            hrmsEmployeeId: slotHrmsId,
            timeRange: `${String(slotB.startTime).slice(0, 5)}-${String(slotB.endTime).slice(0, 5)}`,
            subjectLabel: b.subjectCode || b.subjectName || b.customLabel || "Class",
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
        setSlotMode("custom");
        setSlotCustomLabel(existing.customLabel);
        setSlotSubjectId("");
        setSlotHrmsId("");
        setSlotFacultyName("");
        setSlotFacultySearch("");
      } else {
        setSlotMode("subject");
        setSlotSubjectId(existing.subjectId ?? "");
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
      setSlotCustomLabel("");
    }
  };

  const handleSaveSlot = () => {
    if (!editingCell) return;
    const { targetKey, dayOfWeek, slot } = editingCell;
    const loaded = loadedMap[targetKey];

    let nextEntry: SandboxAssignment | null = null;
    if (slotMode === "custom") {
      if (!slotCustomLabel.trim()) return;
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
      const subj = loaded?.subjects.find((s) => s.id === Number(slotSubjectId));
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
      await loadSandboxOverview(targets);
    } catch (err) {
      setFeedback({
        type: "error",
        message: err instanceof Error ? err.message : "Failed to save sandbox timetables.",
      });
    } finally {
      setSaving(false);
    }
  };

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
      const k = `${s.startTime}-${s.endTime}-${s.label}`;
      if (!uniqueOrders.has(k)) uniqueOrders.set(k, s);
    }
    return [...uniqueOrders.values()];
  }, [activeLoaded]);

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
          <Button
            variant="primary"
            size="sm"
            disabled={targets.length < 2 || saving}
            onClick={() => void handleSaveOrPublish(true)}
          >
            {saving ? (
              <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
            ) : (
              <Send className="mr-1.5 h-3.5 w-3.5" />
            )}
            Publish Sandbox (No Conflict Block)
          </Button>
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
                  : "bg-surface-subtle text-text-secondary hover:text-text-primary",
              )}
            >
              <GitCompare className="h-3.5 w-3.5" />
              Compare Sandbox ({totalSandboxOverlaps} Overlaps)
            </button>
          </div>

          {activeTab === "compare" ? (
            <Card className="p-4 space-y-4">
              <div>
                <h3 className="text-sm font-bold text-text-primary">
                  Sandbox-Only Comparison Matrix
                </h3>
                <p className="text-xs text-text-secondary">
                  Comparing only the {targets.length} selected sandbox timetables against each other.
                  Outer published timetables are completely excluded. Overlaps shown here are
                  informational and do not block publishing.
                </p>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-border bg-surface-subtle text-left">
                      <th className="p-2.5 font-bold">Timetable</th>
                      <th className="p-2.5 font-bold">Status</th>
                      <th className="p-2.5 font-bold">Assigned Slots</th>
                      <th className="p-2.5 font-bold">Sandbox Overlaps</th>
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
                                {overlapsCount} in sandbox
                              </span>
                            ) : (
                              <span className="text-emerald-700 font-medium">No overlaps</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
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
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-border bg-surface-subtle">
                        <th className="w-28 p-2 text-left font-bold">Day</th>
                        {maxSlotsPerDay.map((slot) => (
                          <th key={slot.id} className="min-w-[130px] p-2 text-left font-bold">
                            <div>{timingSlotDisplayLabel(slot)}</div>
                            <div className="text-[10px] font-normal text-text-secondary">
                              {String(slot.startTime).slice(0, 5)} – {String(slot.endTime).slice(0, 5)}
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
                            <td className="p-2 font-bold text-text-primary">
                              {DAY_LABELS[day] ?? day}
                            </td>
                            {maxSlotsPerDay.map((headerSlot) => {
                              const slot =
                                daySlots.find(
                                  (ds) =>
                                    ds.startTime === headerSlot.startTime &&
                                    ds.endTime === headerSlot.endTime,
                                ) ?? headerSlot;

                              if (isNonClassTimingSlot(slot) || !slot.isAssignable) {
                                return (
                                  <td
                                    key={slot.id}
                                    className="bg-surface-subtle/60 p-2 text-center text-[10px] font-semibold uppercase text-text-muted"
                                  >
                                    {slot.slotType || slot.label}
                                  </td>
                                );
                              }

                              const entry = (assignmentsByTarget[activeTarget.key] ?? []).find(
                                (a) => a.dayOfWeek === day && a.timingSlotId === slot.id,
                              );
                              const cellOverlaps =
                                sandboxOverlapsByCell.get(`${activeTarget.key}|${day}|${slot.id}`) ??
                                [];

                              return (
                                <td key={slot.id} className="p-1.5 align-top">
                                  <button
                                    type="button"
                                    onClick={() => openCellEditor(activeTarget.key, day, slot)}
                                    className={cn(
                                      "w-full rounded-lg border p-2 text-left transition cursor-pointer min-h-[64px]",
                                      entry
                                        ? cellOverlaps.length > 0
                                          ? "border-amber-300 bg-amber-50/70 hover:border-amber-400"
                                          : "border-primary/30 bg-primary/5 hover:border-primary"
                                        : "border-dashed border-border hover:border-primary/50 hover:bg-surface-subtle",
                                    )}
                                  >
                                    {entry ? (
                                      <div className="space-y-0.5">
                                        <div className="font-bold text-text-primary truncate">
                                          {entry.customLabel ||
                                            entry.subjectCode ||
                                            entry.subjectName}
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
            </Card>
          ) : null}
        </div>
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
                onClick={() => setSlotMode("custom")}
                className={cn(
                  "flex-1 rounded-lg border py-2 text-xs font-bold cursor-pointer",
                  slotMode === "custom"
                    ? "border-primary bg-primary/10 text-primary"
                    : "border-border text-text-secondary",
                )}
              >
                Custom / Free Label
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
                    onChange={(e) =>
                      setSlotSubjectId(e.target.value ? Number(e.target.value) : "")
                    }
                    className="w-full rounded-lg border border-border bg-surface px-3 py-2 text-xs"
                  >
                    <option value="">Select subject...</option>
                    {(loadedMap[editingCell.targetKey]?.subjects ?? []).map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.code ? `${s.code} — ` : ""}
                        {s.name} ({s.type})
                      </option>
                    ))}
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
              </div>
            ) : (
              <div>
                <label className="mb-1 block text-xs font-semibold text-text-secondary">
                  Custom / Free Period Label
                </label>
                <input
                  type="text"
                  value={slotCustomLabel}
                  onChange={(e) => setSlotCustomLabel(e.target.value)}
                  placeholder="e.g. CRT, Games, Library, Seminar"
                  className="w-full rounded-lg border border-border bg-surface px-3 py-2 text-xs"
                />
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
                      : !slotCustomLabel.trim()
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
    </div>
  );
}
