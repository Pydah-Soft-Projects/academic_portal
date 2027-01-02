"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  CalendarDays,
  CalendarRange,
  Check,
  Pencil,
  Plus,
  Trash2,
  X,
} from "lucide-react";
import { PageHeader } from "@/components/ui/PageHeader";
import { Button } from "@/components/ui/Button";
import { Skeleton } from "@/components/ui/Skeleton";
import { useAcademicContext } from "@/components/layout/AcademicProvider";
import { useAuth } from "@/components/auth/AuthProvider";
import { MultiSelectFilter } from "@/features/attendance-calendar/MultiSelectFilter";
import { apiFetch } from "@/lib/api";
import { cn } from "@/lib/cn";

type EventType = "holiday" | "exam" | "college_event" | "other";

type PlanningEvent = {
  id: number;
  academicYearId: number | null;
  academicYearLabel: string;
  collegeId: number | null;
  courseId: number;
  yearOfStudy: number;
  semesterNumber: number;
  batch: string | null;
  eventType: EventType;
  title: string;
  description: string | null;
  startDate: string;
  endDate: string;
};

type SemesterInfo = {
  found: boolean;
  source: "student_database.semesters";
  semesterId: number | null;
  academicYearId: number | null;
  academicYearLabel: string | null;
  collegeId: number | null;
  courseId: number;
  courseName: string | null;
  yearOfStudy: number;
  semesterNumber: number;
  batch: string | null;
  startDate: string | null;
  endDate: string | null;
  message?: string;
};

type PlanningResponse = {
  semester: SemesterInfo;
  events: PlanningEvent[];
};

const EVENT_TYPE_META: Record<
  EventType,
  {
    label: string;
    pillClass: string;
    cellClass: string;
    dotClass: string;
  }
> = {
  holiday: {
    label: "Holiday",
    pillClass: "bg-rose-100 text-rose-800 border-rose-200",
    cellClass: "bg-rose-50 text-rose-900 border-rose-200",
    dotClass: "bg-rose-500",
  },
  exam: {
    label: "Exam",
    pillClass: "bg-amber-100 text-amber-800 border-amber-200",
    cellClass: "bg-amber-50 text-amber-900 border-amber-200",
    dotClass: "bg-amber-500",
  },
  college_event: {
    label: "College Event",
    pillClass: "bg-indigo-100 text-indigo-800 border-indigo-200",
    cellClass: "bg-indigo-50 text-indigo-900 border-indigo-200",
    dotClass: "bg-indigo-500",
  },
  other: {
    label: "Other",
    pillClass: "bg-teal-100 text-teal-800 border-teal-200",
    cellClass: "bg-teal-50 text-teal-900 border-teal-200",
    dotClass: "bg-teal-500",
  },
};

const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

function toIsoDate(year: number, monthIndex: number, day: number): string {
  return `${year}-${String(monthIndex + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

function formatDisplayDate(iso: string | null | undefined): string {
  if (!iso) return "—";
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  if (!m) return iso;
  const date = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return date.toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

function monthsBetween(startIso: string, endIso: string): Array<{ year: number; monthIndex: number }> {
  const sy = Number(startIso.slice(0, 4));
  const sm = Number(startIso.slice(5, 7)) - 1;
  const ey = Number(endIso.slice(0, 4));
  const em = Number(endIso.slice(5, 7)) - 1;
  const result: Array<{ year: number; monthIndex: number }> = [];
  let y = sy;
  let m = sm;
  while (y < ey || (y === ey && m <= em)) {
    result.push({ year: y, monthIndex: m });
    m += 1;
    if (m > 11) {
      m = 0;
      y += 1;
    }
    if (result.length > 24) break;
  }
  return result;
}

function countDaysInclusive(startIso: string, endIso: string): number {
  const [sy, sm, sd] = startIso.split("-").map(Number);
  const [ey, em, ed] = endIso.split("-").map(Number);
  const s = new Date(sy, sm - 1, sd).getTime();
  const e = new Date(ey, em - 1, ed).getTime();
  return Math.max(1, Math.round((e - s) / (1000 * 60 * 60 * 24)) + 1);
}

export function AcademicPlanningView() {
  const { masters } = useAcademicContext();
  const { hasAnyPermission } = useAuth();
  const canEdit = hasAnyPermission("attendance_calendar.edit", "semester_dates.edit");

  const academicYears = useMemo(
    () => masters?.academicYears ?? [],
    [masters?.academicYears],
  );
  const colleges = useMemo(
    () => masters?.colleges ?? [],
    [masters?.colleges],
  );
  const allCourses = useMemo(
    () => masters?.courses ?? [],
    [masters?.courses],
  );

  const [academicYear, setAcademicYear] = useState<string>("");
  const [selectedCollegeIds, setSelectedCollegeIds] = useState<string[]>([]);
  const [selectedCourseIds, setSelectedCourseIds] = useState<string[]>([]);
  const [selectedYears, setSelectedYears] = useState<string[]>(["1"]);
  const [selectedSemesters, setSelectedSemesters] = useState<string[]>(["1"]);
  const [initializedDefaults, setInitializedDefaults] = useState(false);

  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [data, setData] = useState<PlanningResponse | null>(null);
  const [foundSemesters, setFoundSemesters] = useState<SemesterInfo[]>([]);

  // Date range & event form state
  const [fromDate, setFromDate] = useState<string>("");
  const [toDate, setToDate] = useState<string>("");
  const [pickingStage, setPickingStage] = useState<"idle" | "picked_start">("idle");
  const [eventType, setEventType] = useState<EventType>("holiday");
  const [customName, setCustomName] = useState<string>("");
  const [description, setDescription] = useState<string>("");
  const [editingEventId, setEditingEventId] = useState<number | null>(null);

  // Initialize default selections once masters load
  useEffect(() => {
    if (!masters) return;
    if (!academicYear) {
      const def =
        masters.defaults?.academicYear ||
        masters.academicYears.find((y) => y.isActive)?.label ||
        masters.academicYears[0]?.label ||
        "";
      if (def) setAcademicYear(def);
    }
    if (!initializedDefaults && masters.courses.length > 0) {
      const initColleges =
        masters.colleges.length === 1 ? [String(masters.colleges[0]!.id)] : [];
      if (initColleges.length > 0) setSelectedCollegeIds(initColleges);
      const firstCourse =
        initColleges.length > 0
          ? masters.courses.find((c) => String(c.collegeId) === initColleges[0])
          : masters.courses[0];
      if (firstCourse) setSelectedCourseIds([String(firstCourse.id)]);
      setInitializedDefaults(true);
    }
  }, [masters, academicYear, initializedDefaults]);

  const filteredCourses = useMemo(() => {
    if (selectedCollegeIds.length === 0) return allCourses;
    const colSet = new Set(selectedCollegeIds);
    return allCourses.filter((c) => c.collegeId != null && colSet.has(String(c.collegeId)));
  }, [allCourses, selectedCollegeIds]);

  // Prune invalid selectedCourseIds when college selection changes
  useEffect(() => {
    if (selectedCourseIds.length === 0) return;
    const validIds = new Set(filteredCourses.map((c) => String(c.id)));
    const next = selectedCourseIds.filter((id) => validIds.has(id));
    if (next.length !== selectedCourseIds.length) {
      setSelectedCourseIds(next);
    }
  }, [filteredCourses, selectedCourseIds]);

  const targetCourses = useMemo(() => {
    if (selectedCourseIds.length === 0) return filteredCourses;
    const set = new Set(selectedCourseIds);
    return filteredCourses.filter((c) => set.has(String(c.id)));
  }, [filteredCourses, selectedCourseIds]);

  const yearOptions = useMemo(() => {
    if (targetCourses.length === 0) return [1, 2, 3, 4];
    const set = new Set<number>();
    for (const c of targetCourses) {
      if (c.yearOptions?.length) {
        c.yearOptions.forEach((y) => set.add(y));
      } else {
        const total = Math.max(1, c.totalYears ?? 4);
        for (let i = 1; i <= total; i++) set.add(i);
      }
    }
    return Array.from(set).sort((a, b) => a - b);
  }, [targetCourses]);

  const semesterOptions = useMemo(() => {
    if (targetCourses.length === 0) return [1, 2];
    const activeYears =
      selectedYears.length > 0 ? selectedYears.map(Number) : yearOptions;
    const set = new Set<number>();
    for (const c of targetCourses) {
      for (const yr of activeYears) {
        const cfg = c.yearSemesterConfig?.find((item) => item.year === yr);
        const count = Math.max(1, cfg?.semesters ?? c.semestersPerYear ?? 2);
        for (let s = 1; s <= count; s++) set.add(s);
      }
    }
    return Array.from(set).sort((a, b) => a - b);
  }, [targetCourses, selectedYears, yearOptions]);

  const targetCombinations = useMemo(() => {
    const yrs = selectedYears.length > 0
      ? yearOptions.filter((y) => selectedYears.includes(String(y)))
      : yearOptions;
    const sems = selectedSemesters.length > 0
      ? semesterOptions.filter((s) => selectedSemesters.includes(String(s)))
      : semesterOptions;
    const combos: Array<{
      courseId: number;
      collegeId: number | null;
      courseName: string;
      yearOfStudy: number;
      semesterNumber: number;
    }> = [];
    for (const c of targetCourses) {
      for (const yr of yrs) {
        for (const sem of sems) {
          combos.push({
            courseId: c.id,
            collegeId: c.collegeId ?? null,
            courseName: c.name,
            yearOfStudy: yr,
            semesterNumber: sem,
          });
        }
      }
    }
    return combos.slice(0, 24);
  }, [targetCourses, selectedYears, selectedSemesters, yearOptions, semesterOptions]);

  const selectedAcademicYearObj = useMemo(
    () => academicYears.find((y) => y.label === academicYear) ?? null,
    [academicYears, academicYear],
  );

  const fetchPlanning = useCallback(async () => {
    if (!academicYear || targetCombinations.length === 0) {
      setData(null);
      setFoundSemesters([]);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const results = await Promise.all(
        targetCombinations.map(async (combo) => {
          const params = new URLSearchParams({
            academicYear,
            courseId: String(combo.courseId),
            yearOfStudy: String(combo.yearOfStudy),
            semesterNumber: String(combo.semesterNumber),
          });
          if (selectedAcademicYearObj?.id) {
            params.set("academicYearId", String(selectedAcademicYearObj.id));
          }
          if (combo.collegeId != null) {
            params.set("collegeId", String(combo.collegeId));
          } else if (selectedCollegeIds.length === 1) {
            params.set("collegeId", selectedCollegeIds[0]!);
          }
          const res = await apiFetch(`/academic-planning?${params.toString()}`, {
            cache: "no-store",
          });
          const body = await res.json().catch(() => ({}));
          if (!res.ok) {
            throw new Error(
              typeof body?.message === "string"
                ? body.message
                : "Failed to load academic planning",
            );
          }
          return body as PlanningResponse;
        }),
      );

      const validSems = results
        .map((r) => r.semester)
        .filter((s) => s.found && s.startDate && s.endDate);
      setFoundSemesters(validSems);

      let mergedSemester: SemesterInfo = results[0]!.semester;
      if (validSems.length > 0) {
        const minStart = validSems
          .map((s) => s.startDate!)
          .sort()[0]!;
        const maxEnd = validSems
          .map((s) => s.endDate!)
          .sort()
          .slice(-1)[0]!;
        mergedSemester = {
          ...validSems[0]!,
          startDate: minStart,
          endDate: maxEnd,
        };
      }

      const seenEventIds = new Set<number>();
      const mergedEvents: PlanningEvent[] = [];
      for (const r of results) {
        for (const ev of r.events) {
          if (!seenEventIds.has(ev.id)) {
            seenEventIds.add(ev.id);
            mergedEvents.push(ev);
          }
        }
      }
      mergedEvents.sort(
        (a, b) => a.startDate.localeCompare(b.startDate) || a.id - b.id,
      );

      setData({ semester: mergedSemester, events: mergedEvents });
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to load academic planning",
      );
    } finally {
      setLoading(false);
    }
  }, [academicYear, selectedAcademicYearObj?.id, selectedCollegeIds, targetCombinations]);

  useEffect(() => {
    void fetchPlanning();
  }, [fetchPlanning]);

  // Reset form selection when scope changes
  useEffect(() => {
    setFromDate("");
    setToDate("");
    setPickingStage("idle");
    setEditingEventId(null);
    setCustomName("");
    setDescription("");
    setMessage(null);
  }, [academicYear, selectedCollegeIds, selectedCourseIds, selectedYears, selectedSemesters]);

  const semester = data?.semester ?? null;
  const events = useMemo(() => data?.events ?? [], [data?.events]);

  const months = useMemo(() => {
    if (!semester?.found || !semester.startDate || !semester.endDate) return [];
    return monthsBetween(semester.startDate, semester.endDate);
  }, [semester]);

  // Map each ISO date -> array of events covering that date
  const eventsByDate = useMemo(() => {
    const map = new Map<string, PlanningEvent[]>();
    for (const ev of events) {
      const [sy, sm, sd] = ev.startDate.split("-").map(Number);
      const cursor = new Date(sy, sm - 1, sd);
      while (true) {
        const iso = toIsoDate(
          cursor.getFullYear(),
          cursor.getMonth(),
          cursor.getDate(),
        );
        if (iso > ev.endDate) break;
        const list = map.get(iso) ?? [];
        list.push(ev);
        map.set(iso, list);
        cursor.setDate(cursor.getDate() + 1);
      }
    }
    return map;
  }, [events]);

  const eventCounts = useMemo(() => {
    const counts: Record<EventType, number> = {
      holiday: 0,
      exam: 0,
      college_event: 0,
      other: 0,
    };
    for (const ev of events) {
      counts[ev.eventType] = (counts[ev.eventType] ?? 0) + 1;
    }
    return counts;
  }, [events]);

  function handleDayClick(iso: string) {
    if (!canEdit) return;
    if (pickingStage === "idle" || !fromDate) {
      setFromDate(iso);
      setToDate(iso);
      setPickingStage("picked_start");
    } else {
      if (iso < fromDate) {
        setToDate(fromDate);
        setFromDate(iso);
      } else {
        setToDate(iso);
      }
      setPickingStage("idle");
    }
  }

  function clearSelection() {
    setFromDate("");
    setToDate("");
    setPickingStage("idle");
    setEditingEventId(null);
    setCustomName("");
    setDescription("");
  }

  function startEditEvent(ev: PlanningEvent) {
    setEditingEventId(ev.id);
    setEventType(ev.eventType);
    setCustomName(ev.title);
    setDescription(ev.description ?? "");
    setFromDate(ev.startDate);
    setToDate(ev.endDate);
    setPickingStage("idle");
    setError(null);
    setMessage(null);
  }

  async function handleSaveEvent(e: React.FormEvent) {
    e.preventDefault();
    if (!academicYear || targetCombinations.length === 0) return;
    if (!fromDate || !toDate) {
      setError("Please select From Date and To Date (click on the calendar or pick dates).");
      return;
    }
    if (!customName.trim()) {
      setError("Please enter a custom name for the event.");
      return;
    }
    setSaving(true);
    setError(null);
    setMessage(null);
    try {
      if (editingEventId != null) {
        const res = await apiFetch(`/academic-planning/events/${editingEventId}`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            eventType,
            title: customName.trim(),
            description: description.trim() || null,
            startDate: fromDate,
            endDate: toDate,
          }),
        });
        const body = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(body?.message || "Failed to update event");
        }
        setMessage(`Updated "${customName.trim()}".`);
      } else {
        const targets =
          foundSemesters.length > 0
            ? foundSemesters.map((s) => ({
                courseId: s.courseId,
                collegeId: s.collegeId ?? null,
                yearOfStudy: s.yearOfStudy,
                semesterNumber: s.semesterNumber,
                batch: s.batch ?? null,
              }))
            : targetCombinations.map((c) => ({
                courseId: c.courseId,
                collegeId: c.collegeId,
                yearOfStudy: c.yearOfStudy,
                semesterNumber: c.semesterNumber,
                batch: null,
              }));

        await Promise.all(
          targets.map(async (target) => {
            const res = await apiFetch("/academic-planning/events", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                academicYearId: selectedAcademicYearObj?.id ?? null,
                academicYearLabel: academicYear,
                collegeId: target.collegeId,
                courseId: target.courseId,
                yearOfStudy: target.yearOfStudy,
                semesterNumber: target.semesterNumber,
                batch: target.batch,
                eventType,
                title: customName.trim(),
                description: description.trim() || null,
                startDate: fromDate,
                endDate: toDate,
              }),
            });
            const body = await res.json().catch(() => ({}));
            if (!res.ok) {
              throw new Error(body?.message || "Failed to save event");
            }
          }),
        );
        setMessage(
          targets.length > 1
            ? `Marked "${customName.trim()}" across ${targets.length} selected cohorts.`
            : `Marked "${customName.trim()}" on the academic plan.`,
        );
      }
      clearSelection();
      await fetchPlanning();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save event");
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteEvent(ev: PlanningEvent) {
    setSaving(true);
    setError(null);
    setMessage(null);
    try {
      const res = await apiFetch(`/academic-planning/events/${ev.id}`, {
        method: "DELETE",
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(body?.message || "Failed to delete event");
      }
      if (editingEventId === ev.id) {
        clearSelection();
      }
      setMessage(`Removed "${ev.title}".`);
      await fetchPlanning();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to delete event");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-4">
      <PageHeader title="Academic Planning" />

      {/* Top Selection Bar */}
      <div className="rounded-lg border border-border bg-white p-4 shadow-xs">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600">
              Academic Year
            </label>
            <select
              value={academicYear}
              onChange={(e) => setAcademicYear(e.target.value)}
              className="w-full rounded-md border border-border bg-white px-3 py-2 text-sm text-slate-900 focus:border-primary focus:outline-none"
            >
              {academicYears.length === 0 ? (
                <option value="">Loading...</option>
              ) : (
                academicYears.map((ay) => (
                  <option key={ay.id} value={ay.label}>
                    {ay.label} {ay.isActive ? "(Active)" : ""}
                  </option>
                ))
              )}
            </select>
          </div>

          {colleges.length > 1 && (
            <MultiSelectFilter
              label="College"
              allLabel="All Colleges"
              options={colleges.map((col) => ({
                value: String(col.id),
                label: col.name,
              }))}
              values={selectedCollegeIds}
              onChange={setSelectedCollegeIds}
            />
          )}

          <MultiSelectFilter
            label="Course"
            allLabel="All Courses"
            options={filteredCourses.map((c) => ({
              value: String(c.id),
              label: c.name,
            }))}
            values={selectedCourseIds}
            onChange={setSelectedCourseIds}
          />

          <MultiSelectFilter
            label="Course Year"
            allLabel="All Years"
            options={yearOptions.map((yr) => ({
              value: String(yr),
              label: `Year ${yr}`,
            }))}
            values={selectedYears}
            onChange={setSelectedYears}
          />

          <MultiSelectFilter
            label="Semester"
            allLabel="All Semesters"
            options={semesterOptions.map((sem) => ({
              value: String(sem),
              label: `Semester ${sem}`,
            }))}
            values={selectedSemesters}
            onChange={setSelectedSemesters}
          />
        </div>
      </div>

      {/* Semester Window Summary (fetched from SDMS) */}
      {loading ? (
        <div className="rounded-lg border border-border bg-white p-4">
          <Skeleton className="h-14 w-full" />
        </div>
      ) : semester ? (
        semester.found && semester.startDate && semester.endDate ? (
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-lg border border-border bg-white px-4 py-3 shadow-xs">
            <div className="flex flex-wrap items-center gap-4">
              <div className="flex items-center gap-2 text-sm">
                <CalendarRange className="h-4 w-4 text-primary" />
                <span className="font-medium text-slate-700">
                  SDMS Semester Window:
                </span>
                <span className="rounded bg-slate-100 px-2 py-0.5 font-semibold text-slate-900">
                  {formatDisplayDate(semester.startDate)}
                </span>
                <span className="text-slate-400">to</span>
                <span className="rounded bg-slate-100 px-2 py-0.5 font-semibold text-slate-900">
                  {formatDisplayDate(semester.endDate)}
                </span>
                <span className="text-xs text-slate-500">
                  ({countDaysInclusive(semester.startDate, semester.endDate)} days ·{" "}
                  {months.length} {months.length === 1 ? "month" : "months"})
                </span>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 text-xs">
              {(Object.keys(EVENT_TYPE_META) as EventType[]).map((type) => (
                <span
                  key={type}
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 font-medium",
                    EVENT_TYPE_META[type].pillClass,
                  )}
                >
                  <span
                    className={cn(
                      "h-2 w-2 rounded-full",
                      EVENT_TYPE_META[type].dotClass,
                    )}
                  />
                  {EVENT_TYPE_META[type].label}: {eventCounts[type]}
                </span>
              ))}
            </div>
          </div>
        ) : (
          <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
            {semester.message ||
              "Semester start and end dates are not configured in SDMS for this selection."}
          </div>
        )
      ) : null}

      {error && (
        <div className="rounded-md border border-rose-200 bg-rose-50 px-4 py-2.5 text-sm text-rose-800">
          {error}
        </div>
      )}
      {message && (
        <div className="rounded-md border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm text-emerald-800">
          {message}
        </div>
      )}

      {/* Event Marking Form (From -> To + Custom Name) */}
      {canEdit && semester?.found && (
        <form
          onSubmit={handleSaveEvent}
          className="rounded-lg border border-border bg-white p-4 shadow-xs"
        >
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <CalendarDays className="h-4 w-4 text-primary" />
              <h2 className="text-sm font-semibold text-slate-900">
                {editingEventId != null
                  ? "Edit Academic Plan Entry"
                  : "Mark Holidays / Exams / College Events"}
              </h2>
              <span className="text-xs text-slate-500">
                {pickingStage === "picked_start"
                  ? "Click an end date on the calendar below to complete range"
                  : "Tip: Click From and To dates directly on the calendar below, or enter them manually"}
              </span>
            </div>
            {(fromDate || toDate || editingEventId != null) && (
              <button
                type="button"
                onClick={clearSelection}
                className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-slate-800"
              >
                <X className="h-3.5 w-3.5" />
                Clear selection
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-12">
            <div className="lg:col-span-2">
              <label className="mb-1 block text-xs font-medium text-slate-600">
                From Date
              </label>
              <input
                type="date"
                value={fromDate}
                min={semester.startDate ?? undefined}
                max={semester.endDate ?? undefined}
                onChange={(e) => {
                  const val = e.target.value;
                  setFromDate(val);
                  if (!toDate || (val && val > toDate)) setToDate(val);
                  setPickingStage("idle");
                }}
                required
                className="w-full rounded-md border border-border bg-white px-2.5 py-1.5 text-sm text-slate-900 focus:border-primary focus:outline-none"
              />
            </div>

            <div className="lg:col-span-2">
              <label className="mb-1 block text-xs font-medium text-slate-600">
                To Date
              </label>
              <input
                type="date"
                value={toDate}
                min={fromDate || semester.startDate || undefined}
                max={semester.endDate ?? undefined}
                onChange={(e) => {
                  setToDate(e.target.value);
                  setPickingStage("idle");
                }}
                required
                className="w-full rounded-md border border-border bg-white px-2.5 py-1.5 text-sm text-slate-900 focus:border-primary focus:outline-none"
              />
            </div>

            <div className="lg:col-span-2">
              <label className="mb-1 block text-xs font-medium text-slate-600">
                Category
              </label>
              <select
                value={eventType}
                onChange={(e) => setEventType(e.target.value as EventType)}
                className="w-full rounded-md border border-border bg-white px-2.5 py-1.5 text-sm text-slate-900 focus:border-primary focus:outline-none"
              >
                <option value="holiday">Holiday</option>
                <option value="exam">Exam</option>
                <option value="college_event">College Event</option>
                <option value="other">Other</option>
              </select>
            </div>

            <div className="lg:col-span-3">
              <label className="mb-1 block text-xs font-medium text-slate-600">
                Custom Name
              </label>
              <input
                type="text"
                value={customName}
                onChange={(e) => setCustomName(e.target.value)}
                placeholder="e.g. Mid-1 Exams, Sankranti, Annual Day"
                required
                className="w-full rounded-md border border-border bg-white px-2.5 py-1.5 text-sm text-slate-900 focus:border-primary focus:outline-none"
              />
            </div>

            <div className="lg:col-span-2">
              <label className="mb-1 block text-xs font-medium text-slate-600">
                Notes (Optional)
              </label>
              <input
                type="text"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Additional details"
                className="w-full rounded-md border border-border bg-white px-2.5 py-1.5 text-sm text-slate-900 focus:border-primary focus:outline-none"
              />
            </div>

            <div className="flex items-end lg:col-span-1">
              <Button
                type="submit"
                disabled={saving}
                className="w-full justify-center"
              >
                {editingEventId != null ? (
                  <>
                    <Check className="mr-1 h-4 w-4" />
                    Update
                  </>
                ) : (
                  <>
                    <Plus className="mr-1 h-4 w-4" />
                    Mark
                  </>
                )}
              </Button>
            </div>
          </div>
        </form>
      )}

      {/* All Months in a Single Page */}
      {semester?.found && months.length > 0 && (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {months.map(({ year, monthIndex }) => {
            const firstWeekday = new Date(year, monthIndex, 1).getDay();
            const totalDays = new Date(year, monthIndex + 1, 0).getDate();
            const cells: Array<number | null> = [
              ...Array.from({ length: firstWeekday }, () => null),
              ...Array.from({ length: totalDays }, (_, i) => i + 1),
            ];
            while (cells.length % 7 !== 0) cells.push(null);

            return (
              <div
                key={`${year}-${monthIndex}`}
                className="rounded-lg border border-border bg-white p-3 shadow-xs"
              >
                <div className="mb-2 flex items-center justify-between border-b border-slate-100 pb-2">
                  <h3 className="text-sm font-semibold text-slate-900">
                    {MONTH_NAMES[monthIndex]} {year}
                  </h3>
                </div>

                <div className="grid grid-cols-7 gap-1 text-center text-[11px] font-medium text-slate-500">
                  {WEEKDAYS.map((wd) => (
                    <div key={wd} className="py-1">
                      {wd}
                    </div>
                  ))}
                </div>

                <div className="grid grid-cols-7 gap-1">
                  {cells.map((day, idx) => {
                    if (day == null) {
                      return <div key={`empty-${idx}`} className="h-11" />;
                    }
                    const iso = toIsoDate(year, monthIndex, day);
                    const inSemester =
                      Boolean(semester.startDate && semester.endDate) &&
                      iso >= semester.startDate! &&
                      iso <= semester.endDate!;
                    const isSunday = new Date(year, monthIndex, day).getDay() === 0;
                    const dayEvents = eventsByDate.get(iso) ?? [];
                    const primaryEvent = dayEvents[0] ?? null;
                    const inSelectedRange =
                      Boolean(fromDate && toDate) &&
                      iso >= fromDate &&
                      iso <= toDate;

                    return (
                      <button
                        key={iso}
                        type="button"
                        disabled={!inSemester || !canEdit}
                        onClick={() => handleDayClick(iso)}
                        title={
                          dayEvents.length > 0
                            ? dayEvents
                                .map(
                                  (ev) =>
                                    `[${EVENT_TYPE_META[ev.eventType].label}] ${ev.title}`,
                                )
                                .join("\n")
                            : iso
                        }
                        className={cn(
                          "relative flex h-11 flex-col items-start justify-between rounded border p-1 text-left transition",
                          !inSemester
                            ? "cursor-default border-transparent bg-slate-50/60 text-slate-300"
                            : primaryEvent
                              ? EVENT_TYPE_META[primaryEvent.eventType].cellClass
                              : isSunday
                                ? "border-slate-100 bg-slate-50 text-slate-500"
                                : "border-slate-100 bg-white text-slate-800 hover:border-primary/40 hover:bg-slate-50",
                          inSelectedRange &&
                            inSemester &&
                            "ring-2 ring-primary ring-offset-1",
                        )}
                      >
                        <span className="text-[11px] font-semibold leading-none">
                          {day}
                        </span>
                        {dayEvents.length > 0 ? (
                          <div className="flex w-full items-center gap-0.5 overflow-hidden">
                            <span
                              className={cn(
                                "h-1.5 w-1.5 shrink-0 rounded-full",
                                EVENT_TYPE_META[primaryEvent!.eventType].dotClass,
                              )}
                            />
                            <span className="truncate text-[9px] font-medium leading-tight">
                              {primaryEvent!.title}
                            </span>
                            {dayEvents.length > 1 && (
                              <span className="shrink-0 text-[9px] font-bold">
                                +{dayEvents.length - 1}
                              </span>
                            )}
                          </div>
                        ) : inSemester && isSunday ? (
                          <span className="text-[9px] text-slate-400">Sun</span>
                        ) : null}
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Marked Events List */}
      {semester?.found && (
        <div className="rounded-lg border border-border bg-white p-4 shadow-xs">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900">
              Planned Holidays, Exams & Events ({events.length})
            </h2>
          </div>

          {events.length === 0 ? (
            <p className="text-sm text-slate-500">
              No events marked yet for this semester. Select a From and To date
              above or click dates on the calendar to mark one.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-xs font-semibold uppercase tracking-wide text-slate-500">
                    <th className="py-2 pr-3">Category</th>
                    <th className="py-2 pr-3">Custom Name</th>
                    <th className="py-2 pr-3">From</th>
                    <th className="py-2 pr-3">To</th>
                    <th className="py-2 pr-3">Days</th>
                    <th className="py-2 pr-3">Notes</th>
                    {canEdit && <th className="py-2 text-right">Actions</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {events.map((ev) => (
                    <tr key={ev.id} className="hover:bg-slate-50/70">
                      <td className="py-2.5 pr-3">
                        <span
                          className={cn(
                            "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium",
                            EVENT_TYPE_META[ev.eventType].pillClass,
                          )}
                        >
                          <span
                            className={cn(
                              "h-1.5 w-1.5 rounded-full",
                              EVENT_TYPE_META[ev.eventType].dotClass,
                            )}
                          />
                          {EVENT_TYPE_META[ev.eventType].label}
                        </span>
                      </td>
                      <td className="py-2.5 pr-3 font-medium text-slate-900">
                        <div>{ev.title}</div>
                        {targetCombinations.length > 1 && (
                          <div className="text-[11px] font-normal text-slate-500">
                            {allCourses.find((c) => c.id === ev.courseId)?.name ?? `Course ${ev.courseId}`} · Y{ev.yearOfStudy} S{ev.semesterNumber}
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 pr-3 text-slate-700">
                        {formatDisplayDate(ev.startDate)}
                      </td>
                      <td className="py-2.5 pr-3 text-slate-700">
                        {formatDisplayDate(ev.endDate)}
                      </td>
                      <td className="py-2.5 pr-3 text-slate-600">
                        {countDaysInclusive(ev.startDate, ev.endDate)}
                      </td>
                      <td className="py-2.5 pr-3 text-slate-500">
                        {ev.description || "—"}
                      </td>
                      {canEdit && (
                        <td className="py-2.5 text-right">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => startEditEvent(ev)}
                              className="rounded p-1 text-slate-500 hover:bg-slate-100 hover:text-slate-800"
                              title="Edit"
                            >
                              <Pencil className="h-4 w-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteEvent(ev)}
                              disabled={saving}
                              className="rounded p-1 text-rose-500 hover:bg-rose-50 hover:text-rose-700"
                              title="Delete"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </div>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
