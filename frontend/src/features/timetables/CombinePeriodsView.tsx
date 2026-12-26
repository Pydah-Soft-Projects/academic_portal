"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  BookOpen,
  Calendar,
  CheckCircle2,
  Clock,
  Layers,
  Loader2,
  Plus,
  Search,
  Send,
  UserCheck,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { useAcademicContext } from "@/components/layout/AcademicProvider";
import { apiFetch } from "@/lib/api";
import { cn } from "@/lib/cn";
import {
  isNonClassTimingSlot,
  timingSlotDisplayLabel,
} from "@/features/timetables/timing-slot-utils";

const DAYS = [
  { code: "MON", label: "Monday", short: "Mon" },
  { code: "TUE", label: "Tuesday", short: "Tue" },
  { code: "WED", label: "Wednesday", short: "Wed" },
  { code: "THUR", label: "Thursday", short: "Thu" },
  { code: "FRI", label: "Friday", short: "Fri" },
  { code: "SAT", label: "Saturday", short: "Sat" },
] as const;

const SUBJECT_SPECIAL_CLASSES = [
  { value: "__special__Aptitude", label: "Aptitude" },
  { value: "__special__Soft Skills", label: "Soft Skills" },
] as const;

const SPECIAL_PERIOD_OPTIONS = ["Library", "Sports"] as const;

type ClassSelection = {
  key: string;
  collegeId: number;
  collegeName: string;
  courseId: number;
  courseName: string;
  branchId: number;
  branchName: string;
  year: number;
  semester: number;
  section: string;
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

type SubjectOption = {
  id: number;
  code: string;
  name: string;
  type: string;
};

type FacultyOption = {
  hrmsEmployeeId: string;
  name: string;
  department: string;
  designation: string;
};

export function CombinePeriodsView() {
  const { masters, filters, loading: mastersLoading } = useAcademicContext();

  const currentAcademicYear = useMemo(() => {
    if (filters.academicYear) return filters.academicYear;
    if (masters?.defaults?.academicYear) return masters.defaults.academicYear;
    return masters?.academicYears?.find((y) => y.isActive)?.label || "2026-2027";
  }, [filters.academicYear, masters]);

  // Step 1: Builder inputs for adding a class selection
  const [pickCollegeId, setPickCollegeId] = useState<number | null>(null);
  const [pickCourseId, setPickCourseId] = useState<number | null>(null);
  const [pickBranchId, setPickBranchId] = useState<number | null>(null);
  const [pickYear, setPickYear] = useState<number>(1);
  const [pickSemester, setPickSemester] = useState<number>(1);
  const [pickSection, setPickSection] = useState<string>("All");

  const [selections, setSelections] = useState<ClassSelection[]>([]);

  // Step 2: Per-day selected periods (dayCode -> array of periodKeys)
  const [selectedSlotsByDay, setSelectedSlotsByDay] = useState<Record<string, string[]>>({});

  // Step 3: Active hour selector ("ALL" or specific slotKey) + per-slot assignments
  const [activeHourKey, setActiveHourKey] = useState<string>("ALL");
  const [entryMode, setEntryMode] = useState<"subject" | "special">("subject");
  const [subjectSearch, setSubjectSearch] = useState("");
  const [facultySearch, setFacultySearch] = useState("");
  const [roomLabel, setRoomLabel] = useState("");
  const [slotAssignments, setSlotAssignments] = useState<
    Record<
      string,
      {
        subjectValue: string;
        specialLabel: "Library" | "Sports" | "";
        hrmsEmployeeId: string;
      }
    >
  >({});

  // Remote data
  const [timingSlots, setTimingSlots] = useState<TimingSlot[]>([]);
  const [timingName, setTimingName] = useState<string>("");
  const [loadingTiming, setLoadingTiming] = useState(false);

  const [subjects, setSubjects] = useState<SubjectOption[]>([]);
  const [loadingSubjects, setLoadingSubjects] = useState(false);

  const [facultyList, setFacultyList] = useState<FacultyOption[]>([]);
  const [loadingFaculty, setLoadingFaculty] = useState(false);

  // Save/Publish state
  const [submitting, setSubmitting] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{
    type: "success" | "error";
    text: string;
    details?: Array<{
      branchName: string;
      section: string | null;
      planId: number;
      status?: string;
      versionNo?: number;
    }>;
  } | null>(null);

  // Init defaults from masters
  useEffect(() => {
    if (!masters) return;
    if (!pickCollegeId && masters.colleges.length > 0) {
      setPickCollegeId(masters.defaults.collegeId ?? masters.colleges[0].id);
    }
  }, [masters, pickCollegeId]);

  const coursesForCollege = useMemo(() => {
    if (!masters || !pickCollegeId) return [];
    return masters.courses.filter(
      (c) => c.collegeId === pickCollegeId && !c.isExcludedFromTimetable,
    );
  }, [masters, pickCollegeId]);

  useEffect(() => {
    if (coursesForCollege.length > 0) {
      if (!pickCourseId || !coursesForCollege.some((c) => c.id === pickCourseId)) {
        setPickCourseId(coursesForCollege[0].id);
      }
    } else {
      setPickCourseId(null);
    }
  }, [coursesForCollege, pickCourseId]);

  const selectedCourseObj = useMemo(
    () => coursesForCollege.find((c) => c.id === pickCourseId) ?? null,
    [coursesForCollege, pickCourseId],
  );

  const yearOptions = useMemo(() => {
    if (selectedCourseObj?.yearOptions && selectedCourseObj.yearOptions.length > 0) {
      return selectedCourseObj.yearOptions;
    }
    return Array.from({ length: selectedCourseObj?.totalYears ?? 4 }, (_, i) => i + 1);
  }, [selectedCourseObj]);

  const semesterOptions = useMemo(() => {
    if (selectedCourseObj?.yearSemesterConfig && selectedCourseObj.yearSemesterConfig.length > 0) {
      const cfg = selectedCourseObj.yearSemesterConfig.find((c) => c.year === pickYear);
      return Array.from(
        { length: cfg?.semesters ?? selectedCourseObj.semestersPerYear ?? 2 },
        (_, i) => i + 1,
      );
    }
    return Array.from({ length: selectedCourseObj?.semestersPerYear ?? 2 }, (_, i) => i + 1);
  }, [selectedCourseObj, pickYear]);

  const branchesForCourse = useMemo(() => {
    if (!masters || !pickCourseId) return [];
    return masters.branches.filter((b) => b.courseId === pickCourseId);
  }, [masters, pickCourseId]);

  useEffect(() => {
    if (branchesForCourse.length > 0) {
      if (!pickBranchId || !branchesForCourse.some((b) => b.id === pickBranchId)) {
        setPickBranchId(branchesForCourse[0].id);
      }
    } else {
      setPickBranchId(null);
    }
  }, [branchesForCourse, pickBranchId]);

  const sectionsForBranch = useMemo(() => {
    if (!masters || !pickBranchId) return [];
    return masters.sections
      .filter((s) => s.branchId === pickBranchId && s.name.toLowerCase() !== "all")
      .map((s) => s.name);
  }, [masters, pickBranchId]);

  useEffect(() => {
    setPickSection("All");
  }, [pickBranchId]);

  // Load faculty once
  useEffect(() => {
    let active = true;
    async function loadFaculty() {
      setLoadingFaculty(true);
      try {
        const res = await apiFetch("/timetables/faculty", { cache: "no-store" });
        if (res.ok && active) {
          const json = await res.json();
          setFacultyList(json.data ?? []);
        }
      } catch {
        // ignore
      } finally {
        if (active) setLoadingFaculty(false);
      }
    }
    loadFaculty();
    return () => {
      active = false;
    };
  }, []);

  // Load timing template based on first selection (or current picker)
  const timingContext = useMemo(() => {
    if (selections.length > 0) {
      return {
        collegeId: selections[0].collegeId,
        courseId: selections[0].courseId,
        year: selections[0].year,
        semester: selections[0].semester,
      };
    }
    if (pickCollegeId && pickCourseId) {
      return {
        collegeId: pickCollegeId,
        courseId: pickCourseId,
        year: pickYear,
        semester: pickSemester,
      };
    }
    return null;
  }, [selections, pickCollegeId, pickCourseId, pickYear, pickSemester]);

  useEffect(() => {
    let active = true;
    async function loadTiming() {
      if (!timingContext) return;
      setLoadingTiming(true);
      try {
        const params = new URLSearchParams({
          collegeId: String(timingContext.collegeId),
          courseId: String(timingContext.courseId),
          academicYear: currentAcademicYear,
          year: String(timingContext.year),
          semester: String(timingContext.semester),
        });
        const res = await apiFetch(`/timetables/combined/overview?${params.toString()}`, {
          cache: "no-store",
        });
        if (res.ok && active) {
          const json = await res.json();
          setTimingName(json.timing?.name ?? "");
          setTimingSlots(json.timing?.slots ?? []);
        }
      } catch {
        // ignore
      } finally {
        if (active) setLoadingTiming(false);
      }
    }
    loadTiming();
    return () => {
      active = false;
    };
  }, [timingContext, currentAcademicYear]);

  // Load combined subjects across all added selections
  useEffect(() => {
    let active = true;
    async function loadSubjects() {
      if (selections.length === 0) {
        setSubjects([]);
        return;
      }
      setLoadingSubjects(true);
      try {
        const first = selections[0];
        const targets = selections.map((s) => ({
          courseId: s.courseId,
          branchId: s.branchId,
          year: s.year,
          semester: s.semester,
        }));
        const params = new URLSearchParams({
          collegeId: String(first.collegeId),
          courseId: String(first.courseId),
          academicYear: currentAcademicYear,
          year: String(first.year),
          semester: String(first.semester),
          branchIds: selections.map((s) => s.branchId).join(","),
          targets: JSON.stringify(targets),
        });
        const res = await apiFetch(`/timetables/combined/subjects?${params.toString()}`, {
          cache: "no-store",
        });
        if (res.ok && active) {
          const json = await res.json();
          setSubjects(json.data ?? []);
        }
      } catch {
        // ignore
      } finally {
        if (active) setLoadingSubjects(false);
      }
    }
    loadSubjects();
    return () => {
      active = false;
    };
  }, [selections, currentAcademicYear]);

  // Per-day assignable periods (falls back to shared periodOptions if slots don't have dayOfWeek)
  const periodsByDay = useMemo(() => {
    const shared: Array<{ key: string; label: string; startTime: string; endTime: string }> = [];
    const seenShared = new Set<string>();
    const map: Record<string, Array<{ key: string; label: string; startTime: string; endTime: string }>> = {};
    for (const d of DAYS) map[d.code] = [];

    for (const s of timingSlots) {
      if (isNonClassTimingSlot(s)) continue;
      const item = {
        key: `${s.label}__${s.startTime}`,
        label: timingSlotDisplayLabel(s),
        startTime: String(s.startTime).slice(0, 5),
        endTime: String(s.endTime).slice(0, 5),
      };
      const matchedDay = DAYS.find((d) => d.code === s.dayOfWeek || d.label === s.dayLabel);
      if (matchedDay) {
        if (!map[matchedDay.code].some((x) => x.key === item.key)) {
          map[matchedDay.code].push(item);
        }
      }
      if (!seenShared.has(item.key)) {
        seenShared.add(item.key);
        shared.push(item);
      }
    }

    for (const d of DAYS) {
      if (map[d.code].length === 0) {
        map[d.code] = shared;
      }
    }
    return map;
  }, [timingSlots]);

  const totalSelectedPeriods = useMemo(
    () => Object.values(selectedSlotsByDay).reduce((sum, arr) => sum + arr.length, 0),
    [selectedSlotsByDay],
  );

  // Ordered flat list of all selected (day, period) items for Step 3
  const selectedHourItems = useMemo(() => {
    const items: Array<{
      slotKey: string;
      dayCode: string;
      dayLabel: string;
      periodKey: string;
      periodLabel: string;
      startTime: string;
      endTime: string;
    }> = [];
    for (const d of DAYS) {
      const chosenKeys = selectedSlotsByDay[d.code] ?? [];
      if (chosenKeys.length === 0) continue;
      const dayPeriods = periodsByDay[d.code] ?? [];
      for (const p of dayPeriods) {
        if (chosenKeys.includes(p.key)) {
          items.push({
            slotKey: `${d.code}::${p.key}`,
            dayCode: d.code,
            dayLabel: d.label,
            periodKey: p.key,
            periodLabel: p.label,
            startTime: p.startTime,
            endTime: p.endTime,
          });
        }
      }
    }
    return items;
  }, [selectedSlotsByDay, periodsByDay]);

  const filteredSubjectSpecials = useMemo(() => {
    const q = subjectSearch.trim().toLowerCase();
    if (!q) return SUBJECT_SPECIAL_CLASSES;
    return SUBJECT_SPECIAL_CLASSES.filter((s) => s.label.toLowerCase().includes(q));
  }, [subjectSearch]);

  const filteredSubjects = useMemo(() => {
    const q = subjectSearch.trim().toLowerCase();
    if (!q) return subjects;
    return subjects.filter(
      (s) => s.name.toLowerCase().includes(q) || s.code.toLowerCase().includes(q),
    );
  }, [subjects, subjectSearch]);

  const filteredFaculty = useMemo(() => {
    const q = facultySearch.trim().toLowerCase();
    if (!q) return facultyList.slice(0, 100);
    return facultyList
      .filter(
        (f) =>
          f.name.toLowerCase().includes(q) ||
          f.hrmsEmployeeId.toLowerCase().includes(q) ||
          f.department.toLowerCase().includes(q),
      )
      .slice(0, 100);
  }, [facultyList, facultySearch]);

  const handleAddSelection = () => {
    if (!masters || !pickCollegeId || !pickCourseId || !pickBranchId) return;
    const college = masters.colleges.find((c) => c.id === pickCollegeId);
    const course = masters.courses.find((c) => c.id === pickCourseId);
    const branch = masters.branches.find((b) => b.id === pickBranchId);
    if (!college || !course || !branch) return;

    const key = `${pickCollegeId}-${pickCourseId}-${pickBranchId}-${pickYear}-${pickSemester}-${pickSection}`;
    if (selections.some((s) => s.key === key)) return;

    setSelections((prev) => [
      ...prev,
      {
        key,
        collegeId: pickCollegeId,
        collegeName: college.code || college.name,
        courseId: pickCourseId,
        courseName: course.code || course.name,
        branchId: pickBranchId,
        branchName: branch.code || branch.name,
        year: pickYear,
        semester: pickSemester,
        section: pickSection,
      },
    ]);
    setStatusMsg(null);
  };

  const toggleDayPeriod = (dayCode: string, periodKey: string) => {
    setSelectedSlotsByDay((prev) => {
      const current = prev[dayCode] ?? [];
      const next = current.includes(periodKey)
        ? current.filter((k) => k !== periodKey)
        : [...current, periodKey];
      if (next.length === 0) {
        const copy = { ...prev };
        delete copy[dayCode];
        return copy;
      }
      return { ...prev, [dayCode]: next };
    });
  };

  const clearDayPeriods = (dayCode: string) => {
    setSelectedSlotsByDay((prev) => {
      const copy = { ...prev };
      delete copy[dayCode];
      return copy;
    });
  };

  // Keep activeHourKey valid when selectedHourItems changes
  useEffect(() => {
    if (
      activeHourKey !== "ALL" &&
      !selectedHourItems.some((item) => item.slotKey === activeHourKey)
    ) {
      setActiveHourKey(selectedHourItems[0]?.slotKey ?? "ALL");
    }
  }, [selectedHourItems, activeHourKey]);

  const updateActiveAssignment = (
    patch: Partial<{
      subjectValue: string;
      specialLabel: "Library" | "Sports" | "";
      hrmsEmployeeId: string;
    }>,
  ) => {
    if (selectedHourItems.length === 0) return;
    setSlotAssignments((prev) => {
      const next = { ...prev };
      const targetKeys =
        activeHourKey === "ALL"
          ? selectedHourItems.map((i) => i.slotKey)
          : [activeHourKey];
      for (const k of targetKeys) {
        const cur = next[k] ?? { subjectValue: "", specialLabel: "", hrmsEmployeeId: "" };
        next[k] = { ...cur, ...patch };
      }
      return next;
    });
  };

  const currentFormValues = useMemo(() => {
    const key =
      activeHourKey === "ALL"
        ? selectedHourItems[0]?.slotKey ?? ""
        : activeHourKey;
    return (
      slotAssignments[key] ?? {
        subjectValue: "",
        specialLabel: "" as const,
        hrmsEmployeeId: "",
      }
    );
  }, [activeHourKey, selectedHourItems, slotAssignments]);

  const handleSubmit = useCallback(
    async (publish: boolean) => {
      if (selections.length < 2) {
        setStatusMsg({
          type: "error",
          text: "Please add at least 2 class selections to combine.",
        });
        return;
      }
      if (selectedHourItems.length === 0) {
        setStatusMsg({
          type: "error",
          text: "Please select at least one period on any day of the week.",
        });
        return;
      }

      // Validate each selected hour
      for (const item of selectedHourItems) {
        const assign = slotAssignments[item.slotKey] ?? {
          subjectValue: "",
          specialLabel: "",
          hrmsEmployeeId: "",
        };
        if (entryMode === "subject") {
          const isSpecialSub = assign.subjectValue.startsWith("__special__");
          const sub = !isSpecialSub
            ? subjects.find((s) => s.id === Number(assign.subjectValue))
            : null;
          if (!isSpecialSub && !sub) {
            setStatusMsg({
              type: "error",
              text: `Please select a subject for ${item.dayLabel} (${item.periodLabel}).`,
            });
            return;
          }
        } else if (!assign.specialLabel) {
          setStatusMsg({
            type: "error",
            text: `Please select Library or Sports for ${item.dayLabel} (${item.periodLabel}).`,
          });
          return;
        }
      }

      setSubmitting(true);
      setStatusMsg(null);

      try {
        const allUpdated: Array<{
          branchName: string;
          section: string | null;
          planId: number;
          status?: string;
          versionNo?: number;
        }> = [];

        const first = selections[0];
        const targets = selections.map((s) => ({
          collegeId: s.collegeId,
          courseId: s.courseId,
          branchId: s.branchId,
          year: s.year,
          semester: s.semester,
          section: s.section,
        }));

        for (const item of selectedHourItems) {
          const assign = slotAssignments[item.slotKey] ?? {
            subjectValue: "",
            specialLabel: "",
            hrmsEmployeeId: "",
          };
          const isSpecialSub =
            entryMode === "subject" && assign.subjectValue.startsWith("__special__");
          const specialSubLabel = isSpecialSub
            ? assign.subjectValue.slice("__special__".length)
            : null;
          const chosenSubject =
            entryMode === "subject" && !isSpecialSub
              ? subjects.find((s) => s.id === Number(assign.subjectValue)) ?? null
              : null;
          const chosenFaculty =
            entryMode === "subject"
              ? facultyList.find((f) => f.hrmsEmployeeId === assign.hrmsEmployeeId) ?? null
              : null;

          const [pLabel, pStart] = item.periodKey.split("__");
          const matchedSlot =
            timingSlots.find(
              (ts) =>
                (ts.dayOfWeek === item.dayCode || ts.dayLabel === item.dayLabel) &&
                ts.label === pLabel &&
                ts.startTime === pStart,
            ) ??
            timingSlots.find((ts) => ts.label === pLabel && ts.startTime === pStart);

          if (!matchedSlot) continue;

          const entryPayload = {
            subjectId: chosenSubject ? chosenSubject.id : null,
            entryType:
              entryMode === "special" || isSpecialSub
                ? "other"
                : chosenSubject?.type?.toLowerCase() === "lab"
                  ? "lab"
                  : "theory",
            hrmsEmployeeId: chosenFaculty ? chosenFaculty.hrmsEmployeeId : null,
            facultyName: chosenFaculty ? chosenFaculty.name : null,
            roomLabel: roomLabel.trim() || null,
            customLabel:
              entryMode === "special"
                ? assign.specialLabel || null
                : specialSubLabel,
          };

          const res = await apiFetch("/timetables/combine-slot", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              collegeId: first.collegeId,
              academicYear: currentAcademicYear,
              year: first.year,
              semester: first.semester,
              dayOfWeek: item.dayCode,
              timingSlotIds: [matchedSlot.id],
              entries: [entryPayload],
              targets,
              publish,
            }),
          });

          const data = await res.json();
          if (!res.ok) {
            throw new Error(
              data.message || `Failed to combine ${item.dayLabel} (${item.periodLabel}).`,
            );
          }
          if (Array.isArray(data.updated)) {
            allUpdated.push(...data.updated);
          }
        }

        setStatusMsg({
          type: "success",
          text: `${publish ? "Published" : "Saved draft"} ${selectedHourItems.length} combined period${selectedHourItems.length === 1 ? "" : "s"} across ${selections.length} selections.`,
          details: allUpdated,
        });
      } catch (err) {
        setStatusMsg({
          type: "error",
          text: err instanceof Error ? err.message : "Failed to combine and publish periods.",
        });
      } finally {
        setSubmitting(false);
      }
    },
    [
      selections,
      selectedHourItems,
      slotAssignments,
      entryMode,
      subjects,
      facultyList,
      roomLabel,
      timingSlots,
      currentAcademicYear,
    ],
  );

  return (
    <div className="space-y-5 pb-16">
      {/* STEP 1: Select at least 2 classes */}
      <Card className="border-border/80 bg-white p-5 shadow-xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
          <div className="flex items-center gap-2.5">
            <span className="flex h-5 w-5 items-center justify-center rounded-full bg-indigo-600 text-white text-[11px] font-bold">
              1
            </span>
            <h3 className="text-sm font-bold text-navy-900">
              Select Classes to Combine (Minimum 2)
            </h3>
          </div>
          <span
            className={cn(
              "rounded-full px-2.5 py-0.5 text-[11px] font-bold border",
              selections.length >= 2
                ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                : "bg-amber-50 text-amber-700 border-amber-200",
            )}
          >
            {selections.length} selected {selections.length < 2 ? "(need at least 2)" : "✓"}
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-7 gap-2.5 items-end">
          <div className="lg:col-span-2">
            <label className="text-[11px] font-bold text-slate-600 uppercase mb-1 block">
              College
            </label>
            <select
              value={pickCollegeId ?? ""}
              onChange={(e) => setPickCollegeId(Number(e.target.value))}
              disabled={mastersLoading || !masters}
              className="w-full h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-navy-950 focus:border-indigo-600 focus:outline-none"
            >
              {masters?.colleges.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="text-[11px] font-bold text-slate-600 uppercase mb-1 block">
              Course
            </label>
            <select
              value={pickCourseId ?? ""}
              onChange={(e) => setPickCourseId(Number(e.target.value))}
              disabled={coursesForCollege.length === 0}
              className="w-full h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-navy-950 focus:border-indigo-600 focus:outline-none"
            >
              {coursesForCollege.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="text-[11px] font-bold text-slate-600 uppercase mb-1 block">
              Branch
            </label>
            <select
              value={pickBranchId ?? ""}
              onChange={(e) => setPickBranchId(Number(e.target.value))}
              disabled={branchesForCourse.length === 0}
              className="w-full h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-navy-950 focus:border-indigo-600 focus:outline-none"
            >
              {branchesForCourse.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="text-[11px] font-bold text-slate-600 uppercase mb-1 block">
              Year / Sem
            </label>
            <div className="flex gap-1.5">
              <select
                value={pickYear}
                onChange={(e) => setPickYear(Number(e.target.value))}
                className="w-1/2 h-9 rounded-lg border border-slate-200 bg-white px-2 text-xs font-semibold text-navy-950 focus:border-indigo-600 focus:outline-none"
              >
                {yearOptions.map((y) => (
                  <option key={y} value={y}>
                    Y{y}
                  </option>
                ))}
              </select>
              <select
                value={pickSemester}
                onChange={(e) => setPickSemester(Number(e.target.value))}
                className="w-1/2 h-9 rounded-lg border border-slate-200 bg-white px-2 text-xs font-semibold text-navy-950 focus:border-indigo-600 focus:outline-none"
              >
                {semesterOptions.map((s) => (
                  <option key={s} value={s}>
                    S{s}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="text-[11px] font-bold text-slate-600 uppercase mb-1 block">
              Section
            </label>
            <select
              value={pickSection}
              onChange={(e) => setPickSection(e.target.value)}
              className="w-full h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-navy-950 focus:border-indigo-600 focus:outline-none"
            >
              <option value="All">All Sections</option>
              {sectionsForBranch.map((sec) => (
                <option key={sec} value={sec}>
                  Section {sec}
                </option>
              ))}
            </select>
          </div>

          <div>
            <Button
              type="button"
              onClick={handleAddSelection}
              disabled={!pickCollegeId || !pickCourseId || !pickBranchId}
              className="w-full h-9 gap-1.5 text-xs"
            >
              <Plus className="h-3.5 w-3.5" />
              Add Selection
            </Button>
          </div>
        </div>

        {selections.length > 0 && (
          <div className="flex flex-wrap gap-2 pt-1">
            {selections.map((s) => (
              <span
                key={s.key}
                className="inline-flex items-center gap-2 rounded-lg border border-indigo-200 bg-indigo-50/70 px-3 py-1.5 text-xs font-bold text-indigo-950"
              >
                <Layers className="h-3.5 w-3.5 text-indigo-600" />
                <span>
                  {s.courseName} &bull; {s.branchName} (Y{s.year} S{s.semester}) &bull;{" "}
                  {s.section === "All" ? "All Sections" : `Sec ${s.section}`}
                </span>
                <button
                  type="button"
                  onClick={() =>
                    setSelections((prev) => prev.filter((item) => item.key !== s.key))
                  }
                  className="rounded p-0.5 text-slate-400 hover:bg-rose-100 hover:text-rose-600 cursor-pointer"
                  aria-label="Remove selection"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </span>
            ))}
          </div>
        )}
      </Card>

      {/* STEP 2 & STEP 3 Side-by-Side */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* STEP 2: Select Week Days (left) & Hours/Periods (right) */}
        <Card className="lg:col-span-8 border-border/80 bg-white p-5 shadow-xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
          <div className="flex items-center gap-2.5">
            <span className="flex h-5 w-5 items-center justify-center rounded-full bg-indigo-600 text-white text-[11px] font-bold">
              2
            </span>
            <h3 className="text-sm font-bold text-navy-900">
              Select Week &amp; Hours (Periods)
            </h3>
            {totalSelectedPeriods > 0 && (
              <span className="rounded-full bg-indigo-50 border border-indigo-200 px-2.5 py-0.5 text-[11px] font-bold text-indigo-700">
                {totalSelectedPeriods} period{totalSelectedPeriods === 1 ? "" : "s"} selected
              </span>
            )}
          </div>
          <div className="flex items-center gap-3">
            {timingName && (
              <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-500">
                <Clock className="h-3.5 w-3.5 text-indigo-600" />
                {timingName}
              </span>
            )}
            {totalSelectedPeriods > 0 && (
              <button
                type="button"
                onClick={() => setSelectedSlotsByDay({})}
                className="text-[11px] font-bold text-rose-600 hover:underline cursor-pointer"
              >
                Clear All
              </button>
            )}
          </div>
        </div>

        {loadingTiming ? (
          <div className="flex items-center gap-2 text-xs text-slate-500 py-3">
            <Loader2 className="h-3.5 w-3.5 animate-spin text-indigo-600" />
            Loading weekly periods...
          </div>
        ) : (
          <div className="divide-y divide-slate-100 rounded-xl border border-slate-200 overflow-hidden">
            {DAYS.map((d) => {
              const dayPeriods = periodsByDay[d.code] ?? [];
              const selectedForDay = selectedSlotsByDay[d.code] ?? [];
              const hasSelection = selectedForDay.length > 0;
              return (
                <div
                  key={d.code}
                  className={cn(
                    "flex flex-col sm:flex-row sm:items-center gap-3 px-3.5 py-2.5 transition",
                    hasSelection ? "bg-indigo-50/30" : "bg-white",
                  )}
                >
                  {/* Left side: Week Day */}
                  <div className="w-36 shrink-0 flex items-center justify-between sm:justify-start gap-2">
                    <div>
                      <div className="text-xs font-bold text-navy-950">{d.label}</div>
                      <div className="text-[10px] font-semibold text-slate-400">
                        {hasSelection
                          ? `${selectedForDay.length} selected`
                          : "No periods"}
                      </div>
                    </div>
                    {hasSelection && (
                      <button
                        type="button"
                        onClick={() => clearDayPeriods(d.code)}
                        className="text-[10px] font-bold text-slate-400 hover:text-rose-600 cursor-pointer"
                        title={`Clear ${d.label}`}
                      >
                        Clear
                      </button>
                    )}
                  </div>

                  {/* Remaining side: Hours / Periods for this Day */}
                  <div className="flex-1 flex flex-wrap gap-1.5">
                    {dayPeriods.length === 0 ? (
                      <span className="text-xs text-slate-400 italic">
                        No periods configured
                      </span>
                    ) : (
                      dayPeriods.map((p) => {
                        const active = selectedForDay.includes(p.key);
                        return (
                          <button
                            key={p.key}
                            type="button"
                            onClick={() => toggleDayPeriod(d.code, p.key)}
                            className={cn(
                              "rounded-lg border px-2.5 py-1.5 text-left transition cursor-pointer",
                              active
                                ? "border-indigo-600 bg-indigo-600 text-white shadow-2xs"
                                : "border-slate-200 bg-white text-slate-700 hover:border-indigo-300 hover:bg-indigo-50/40",
                            )}
                          >
                            <div className="text-[11px] font-bold leading-tight">
                              {p.label}
                            </div>
                            <div
                              className={cn(
                                "text-[10px] leading-tight",
                                active ? "text-indigo-100" : "text-slate-400",
                              )}
                            >
                              {p.startTime} – {p.endTime}
                            </div>
                          </button>
                        );
                      })
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </Card>

        {/* STEP 3: Subject, Faculty & Publish */}
        <Card className="lg:col-span-4 border-border/80 bg-white p-5 shadow-xs space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
            <div className="flex items-center gap-2.5">
              <span className="flex h-5 w-5 items-center justify-center rounded-full bg-indigo-600 text-white text-[11px] font-bold">
                3
              </span>
              <h3 className="text-sm font-bold text-navy-900">
                Subject, Faculty &amp; Publish
              </h3>
            </div>
            <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5">
              <button
                type="button"
                onClick={() => setEntryMode("subject")}
                className={cn(
                  "rounded-md px-2.5 py-1 text-[11px] font-bold transition cursor-pointer",
                  entryMode === "subject"
                    ? "bg-white text-indigo-700 shadow-2xs"
                    : "text-slate-600 hover:text-slate-900",
                )}
              >
                Catalog Subject
              </button>
              <button
                type="button"
                onClick={() => setEntryMode("special")}
                className={cn(
                  "rounded-md px-2.5 py-1 text-[11px] font-bold transition cursor-pointer",
                  entryMode === "special"
                    ? "bg-white text-indigo-700 shadow-2xs"
                    : "text-slate-600 hover:text-slate-900",
                )}
              >
                Special Classes
              </button>
            </div>
          </div>

          <div className="space-y-3.5">
            {selectedHourItems.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/70 px-4 py-6 text-center text-xs text-slate-500">
                Select one or more periods on the left to assign Subject &amp; Faculty.
              </div>
            ) : (
              <>
                {/* Single Hour Selector Dropdown */}
                <div className="space-y-1">
                  <label className="text-[11px] font-bold text-slate-600 uppercase block">
                    Selected Week &amp; Hour
                  </label>
                  <select
                    value={activeHourKey}
                    onChange={(e) => setActiveHourKey(e.target.value)}
                    className="w-full h-9 rounded-lg border border-indigo-200 bg-indigo-50/40 px-2.5 text-xs font-bold text-navy-950 focus:border-indigo-600 focus:outline-none"
                  >
                    <option value="ALL">
                      All Selected Hours ({selectedHourItems.length})
                    </option>
                    {selectedHourItems.map((item) => (
                      <option key={item.slotKey} value={item.slotKey}>
                        {item.dayLabel} — {item.periodLabel} ({item.startTime}–{item.endTime})
                      </option>
                    ))}
                  </select>
                </div>

                {/* Single Subject / Special Class Picker */}
                <div className="space-y-1.5">
                  <label className="text-[11px] font-bold text-slate-600 uppercase flex items-center gap-1.5">
                    <BookOpen className="h-3.5 w-3.5 text-indigo-600" />
                    {entryMode === "subject" ? "Subject" : "Special Class"}
                  </label>
                  {entryMode === "subject" ? (
                    <>
                      <div className="relative">
                        <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                        <input
                          type="text"
                          value={subjectSearch}
                          onChange={(e) => setSubjectSearch(e.target.value)}
                          placeholder="Search subject..."
                          className="h-8 w-full rounded-lg border border-slate-200 bg-slate-50 pl-8 pr-2.5 text-xs font-medium text-slate-900 focus:border-indigo-600 focus:bg-white focus:outline-none"
                        />
                      </div>
                      <select
                        value={currentFormValues.subjectValue}
                        onChange={(e) =>
                          updateActiveAssignment({
                            subjectValue: e.target.value,
                          })
                        }
                        disabled={loadingSubjects}
                        className="w-full h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-navy-950 focus:border-indigo-600 focus:outline-none"
                      >
                        <option value="">
                          {loadingSubjects
                            ? "Loading subjects..."
                            : selections.length === 0
                              ? "-- Add class selections first --"
                              : "-- Select Subject --"}
                        </option>
                        {filteredSubjects.map((s) => (
                          <option key={s.id} value={String(s.id)}>
                            {s.code} — {s.name} ({s.type})
                          </option>
                        ))}
                        {filteredSubjectSpecials.length > 0 && (
                          <optgroup label="Skill / Aptitude Classes">
                            {filteredSubjectSpecials.map((sp) => (
                              <option key={sp.value} value={sp.value}>
                                {sp.label}
                              </option>
                            ))}
                          </optgroup>
                        )}
                      </select>
                    </>
                  ) : (
                    <select
                      value={currentFormValues.specialLabel}
                      onChange={(e) =>
                        updateActiveAssignment({
                          specialLabel: e.target.value as "Library" | "Sports" | "",
                          hrmsEmployeeId: "",
                        })
                      }
                      className="w-full h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-navy-950 focus:border-indigo-600 focus:outline-none"
                    >
                      <option value="">-- Select Special Class --</option>
                      {SPECIAL_PERIOD_OPTIONS.map((sp) => (
                        <option key={sp} value={sp}>
                          {sp}
                        </option>
                      ))}
                    </select>
                  )}
                </div>

                {/* Single Faculty Dropdown (only in Subject mode; Library/Sports require no faculty) */}
                {entryMode === "subject" && (
                  <div className="space-y-1.5">
                    <label className="text-[11px] font-bold text-slate-600 uppercase flex items-center gap-1.5">
                      <UserCheck className="h-3.5 w-3.5 text-indigo-600" />
                      Faculty (Optional)
                    </label>
                    <div className="relative">
                      <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                      <input
                        type="text"
                        value={facultySearch}
                        onChange={(e) => setFacultySearch(e.target.value)}
                        placeholder="Search faculty..."
                        className="h-8 w-full rounded-lg border border-slate-200 bg-slate-50 pl-8 pr-2.5 text-xs font-medium text-slate-900 focus:border-indigo-600 focus:bg-white focus:outline-none"
                      />
                    </div>
                    <select
                      value={currentFormValues.hrmsEmployeeId}
                      onChange={(e) =>
                        updateActiveAssignment({ hrmsEmployeeId: e.target.value })
                      }
                      disabled={loadingFaculty}
                      className="w-full h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-navy-950 focus:border-indigo-600 focus:outline-none"
                    >
                      <option value="">-- Select Faculty --</option>
                      {filteredFaculty.map((f) => (
                        <option key={f.hrmsEmployeeId} value={f.hrmsEmployeeId}>
                          {f.name} ({f.hrmsEmployeeId})
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                {/* Room */}
                <div className="space-y-1">
                  <label className="text-[11px] font-bold text-slate-600 uppercase block">
                    Room / Hall (Optional)
                  </label>
                  <input
                    type="text"
                    value={roomLabel}
                    onChange={(e) => setRoomLabel(e.target.value)}
                    placeholder="e.g. Auditorium, LH-102"
                    className="w-full h-9 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-navy-950 focus:border-indigo-600 focus:outline-none"
                  />
                </div>

                {/* Pending / Assigned Hours List Below */}
                <div className="space-y-1.5 pt-2 border-t border-slate-100">
                  <div className="flex items-center justify-between text-[11px] font-bold uppercase text-slate-500">
                    <span>Hours Status ({selectedHourItems.length})</span>
                    <span className="text-amber-600">
                      {
                        selectedHourItems.filter((item) => {
                          const a = slotAssignments[item.slotKey];
                          return entryMode === "subject"
                            ? !a?.subjectValue
                            : !a?.specialLabel;
                        }).length
                      }{" "}
                      Pending
                    </span>
                  </div>
                  <div className="max-h-44 overflow-y-auto space-y-1.5 pr-1">
                    {selectedHourItems.map((item) => {
                      const a = slotAssignments[item.slotKey];
                      const isSpecialSub =
                        entryMode === "subject" && a?.subjectValue?.startsWith("__special__");
                      const sub =
                        entryMode === "subject" && !isSpecialSub
                          ? subjects.find((s) => s.id === Number(a?.subjectValue))
                          : null;
                      const specialSubLabel = isSpecialSub
                        ? a?.subjectValue.slice("__special__".length)
                        : null;
                      const fac =
                        entryMode === "subject"
                          ? facultyList.find((f) => f.hrmsEmployeeId === a?.hrmsEmployeeId)
                          : null;
                      const isAssigned =
                        entryMode === "subject"
                          ? Boolean(sub || specialSubLabel)
                          : Boolean(a?.specialLabel);
                      const isActive = activeHourKey === item.slotKey;

                      return (
                        <div
                          key={item.slotKey}
                          onClick={() => setActiveHourKey(item.slotKey)}
                          className={cn(
                            "flex items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 text-xs cursor-pointer transition",
                            isActive
                              ? "border-indigo-500 bg-indigo-50/70"
                              : "border-slate-200 bg-slate-50/40 hover:border-slate-300",
                          )}
                        >
                          <div className="min-w-0">
                            <div className="font-bold text-navy-950 truncate">
                              {item.dayLabel} &bull; {item.periodLabel}
                            </div>
                            <div className="text-[10.5px] text-slate-500 truncate">
                              {isAssigned
                                ? `${
                                    entryMode === "special"
                                      ? a?.specialLabel
                                      : sub
                                        ? `${sub.code} (${sub.name})`
                                        : specialSubLabel
                                  }${fac ? ` • ${fac.name}` : ""}`
                                : "Pending assignment"}
                            </div>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <span
                              className={cn(
                                "rounded-full px-2 py-0.5 text-[10px] font-bold",
                                isAssigned
                                  ? "bg-emerald-100 text-emerald-700"
                                  : "bg-amber-100 text-amber-700",
                              )}
                            >
                              {isAssigned ? "Ready" : "Pending"}
                            </span>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                toggleDayPeriod(item.dayCode, item.periodKey);
                              }}
                              className="text-slate-400 hover:text-rose-600 cursor-pointer"
                              title="Remove hour"
                            >
                              <X className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </>
            )}
          </div>

        <div className="flex flex-wrap items-center justify-end gap-2.5 pt-2 border-t border-slate-100">
          <Button
            type="button"
            variant="secondary"
            disabled={submitting || selections.length < 2 || totalSelectedPeriods === 0}
            onClick={() => handleSubmit(false)}
            className="h-9 text-xs"
          >
            {submitting ? <Loader2 className="h-3.5 w-3.5 animate-spin mr-1.5" /> : null}
            Save Draft
          </Button>
          <Button
            type="button"
            disabled={submitting || selections.length < 2 || totalSelectedPeriods === 0}
            onClick={() => handleSubmit(true)}
            className="h-9 text-xs gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white"
          >
            {submitting ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Send className="h-3.5 w-3.5" />
            )}
            Combine &amp; Publish
          </Button>
        </div>
        </Card>
      </div>

      {statusMsg && (
        <div
          className={cn(
            "flex items-start gap-3 rounded-xl border p-4 text-xs font-medium",
            statusMsg.type === "success"
              ? "border-emerald-200 bg-emerald-50 text-emerald-900"
              : "border-red-200 bg-red-50 text-red-900",
          )}
        >
          {statusMsg.type === "success" ? (
            <CheckCircle2 className="h-5 w-5 text-emerald-600 shrink-0 mt-0.5" />
          ) : (
            <AlertCircle className="h-5 w-5 text-red-600 shrink-0 mt-0.5" />
          )}
          <div className="flex-1 space-y-1.5">
            <div className="font-bold text-sm">{statusMsg.text}</div>
            {statusMsg.details && statusMsg.details.length > 0 && (
              <div className="flex flex-wrap gap-1.5 pt-1">
                {statusMsg.details.map((d, idx) => (
                  <span
                    key={`${d.planId}-${idx}`}
                    className="rounded-md border border-emerald-300 bg-emerald-100/80 px-2 py-0.5 text-[11px] font-semibold text-emerald-950"
                  >
                    ✓ {d.branchName}
                    {d.section ? ` (Sec ${d.section})` : ""}: Plan #{d.planId}
                    {d.status ? ` (${d.status}${d.versionNo ? ` v${d.versionNo}` : ""})` : ""}
                  </span>
                ))}
              </div>
            )}
          </div>
          <button
            type="button"
            onClick={() => setStatusMsg(null)}
            className="text-slate-400 hover:text-slate-600 font-bold cursor-pointer"
          >
            ✕
          </button>
        </div>
      )}
    </div>
  );
}
