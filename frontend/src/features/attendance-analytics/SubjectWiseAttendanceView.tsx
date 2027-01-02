"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  BookOpen,
  Calendar,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Download,
  GraduationCap,
  Search,
} from "lucide-react";
import { AcademicFilterBar } from "@/components/layout/AcademicFilterBar";
import { useAcademicContext } from "@/components/layout/AcademicProvider";
import { Card } from "@/components/ui/Card";
import { TableSkeleton } from "@/components/ui/TableSkeleton";
import { SubjectScheduleCalendarModal } from "@/features/subjects/SubjectScheduleCalendarModal";
import { apiFetch } from "@/lib/api";
import { cn } from "@/lib/cn";

type Mode = "range" | "month" | "semester";

type SubjectMeta = {
  subjectId?: number | null;
  subjectName: string;
  subjectCode: string;
  totalSessions: number;
  postedSessions?: number;
};

type StudentSubjectMetrics = {
  total: number;
  present: number;
  absent: number;
  od: number;
  leave: number;
  percentage: number;
};

type StudentRow = {
  studentDbId: number;
  admissionNumber: string;
  pinNo: string | null;
  studentName: string;
  section: string | null;
  bySubject: Record<string, StudentSubjectMetrics>;
  overall: StudentSubjectMetrics;
};

type SubjectWiseResponse = {
  mode: Mode;
  periodLabel: string;
  startDate: string | null;
  endDate: string | null;
  summary: {
    totalStudents: number;
    totalSubjects: number;
    totalScheduledHours?: number;
    totalPostedHours?: number;
    plannedHours?: number;
    holidayHours?: number;
    cancelledHours?: number;
    specialHours?: number;
    unpostedHours?: number;
    eligibleCount: number;
    condonationCount: number;
    detainedCount: number;
  };
  subjects: SubjectMeta[];
  students: StudentRow[];
};

const MONTH_NAMES = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

function todayIso(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function daysAgoIso(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() - days);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function pctTone(pct: number) {
  if (pct >= 75) return "text-emerald-700 bg-emerald-50 border-emerald-200";
  if (pct >= 65) return "text-amber-800 bg-amber-50 border-amber-200";
  return "text-rose-700 bg-rose-50 border-rose-200";
}

export function SubjectWiseAttendanceView() {
  const { filters, masters } = useAcademicContext();
  const [calendarSubject, setCalendarSubject] = useState<SubjectMeta | null>(null);

  const [mode, setMode] = useState<Mode>("range");
  const [fromDate, setFromDate] = useState<string>(() => daysAgoIso(6));
  const [toDate, setToDate] = useState<string>(() => todayIso());

  const now = new Date();
  const [month, setMonth] = useState<number>(now.getMonth() + 1);
  const [monthYear, setMonthYear] = useState<number>(now.getFullYear());

  const [search, setSearch] = useState("");
  const [pctFilter, setPctFilter] = useState<"all" | "eligible" | "below75">("all");

  const [data, setData] = useState<SubjectWiseResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const missingRequiredFilters = useMemo(() => {
    const missing: string[] = [];
    if (!filters.academicYear) missing.push("Academic Year");
    if (filters.collegeId === "all") missing.push("College");
    if (filters.courseId === "all") missing.push("Course");
    if (filters.branchId === "all") missing.push("Branch");
    if (filters.year === "all") missing.push("Year");
    if (filters.semester === "all") missing.push("Semester");
    return missing;
  }, [filters]);

  const filtersReady = missingRequiredFilters.length === 0;

  const loadData = useCallback(async () => {
    if (!filtersReady) {
      setData(null);
      setError(null);
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams({ mode });
      if (mode === "range") {
        qs.set("startDate", fromDate);
        qs.set("endDate", toDate);
      } else if (mode === "month") {
        qs.set("month", String(month));
        qs.set("monthYear", String(monthYear));
      }
      if (filters.collegeId !== "all") qs.set("collegeId", String(filters.collegeId));
      if (filters.courseId !== "all") qs.set("courseId", String(filters.courseId));
      if (filters.branchId !== "all") qs.set("branchId", String(filters.branchId));
      if (filters.batch !== "all") qs.set("batch", String(filters.batch));
      if (filters.year !== "all") qs.set("year", String(filters.year));
      if (filters.semester !== "all") qs.set("semester", String(filters.semester));
      if (filters.section !== "all") qs.set("section", String(filters.section));
      if (filters.academicYear) qs.set("academicYear", filters.academicYear);
      if (filters.studentStatus && filters.studentStatus !== "all") {
        qs.set("studentStatus", filters.studentStatus);
      }

      const res = await apiFetch(`/attendance/analytics/subject-wise?${qs.toString()}`, {
        cache: "no-store",
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.message || "Failed to load subject-wise attendance");
      }
      const json = (await res.json()) as SubjectWiseResponse;
      setData(json);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load subject-wise attendance");
    } finally {
      setLoading(false);
    }
  }, [filtersReady, mode, fromDate, toDate, month, monthYear, filters]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const filteredStudents = useMemo(() => {
    const list = data?.students ?? [];
    const q = search.trim().toLowerCase();
    return list.filter((s) => {
      if (pctFilter === "eligible" && (s.overall.total === 0 || s.overall.percentage < 75)) {
        return false;
      }
      if (pctFilter === "below75" && (s.overall.total === 0 || s.overall.percentage >= 75)) {
        return false;
      }
      if (!q) return true;
      return (
        s.studentName.toLowerCase().includes(q) ||
        s.admissionNumber.toLowerCase().includes(q) ||
        (s.pinNo ?? "").toLowerCase().includes(q)
      );
    });
  }, [data, search, pctFilter]);

  const handleStepMonth = (delta: number) => {
    let m = month + delta;
    let y = monthYear;
    if (m < 1) {
      m = 12;
      y -= 1;
    } else if (m > 12) {
      m = 1;
      y += 1;
    }
    setMonth(m);
    setMonthYear(y);
  };

  const handleExportCsv = () => {
    if (!data) return;
    const subjects = data.subjects;
    const headers = [
      "Pin No",
      "Admission No",
      "Student Name",
      "Section",
      ...subjects.map((sub) => `${sub.subjectName} (${sub.totalSessions})`),
      "Overall Present",
      "Overall Conducted",
      "Overall %",
    ];
    const rows = filteredStudents.map((s) => [
      s.pinNo ?? "",
      s.admissionNumber,
      s.studentName,
      s.section ?? "",
      ...subjects.map((sub) => {
        const m = s.bySubject[sub.subjectName];
        return m ? `${m.present}/${m.total} (${m.percentage}%)` : "—";
      }),
      String(s.overall.present),
      String(s.overall.total),
      `${s.overall.percentage}%`,
    ]);
    const csv = [headers, ...rows]
      .map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(","))
      .join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `subject-wise-attendance-${mode}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const subjects = data?.subjects ?? [];

  return (
    <div className="space-y-4 pb-8">
      <div className="print:hidden">
        <AcademicFilterBar title="Subject Wise Attendance Filters" />
      </div>

      {/* Header & Mode Switcher (Only From-To Range, Month Wise, Semester Total Wise) */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2">
            <BookOpen className="h-4 w-4 text-navy-800" />
            <h1 className="text-base font-bold text-navy-900">Subject Wise Attendance</h1>
          </div>

          <nav className="inline-flex items-center rounded-lg bg-slate-100 p-0.5" aria-label="Tabs">
            <button
              type="button"
              onClick={() => setMode("range")}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-all cursor-pointer",
                mode === "range"
                  ? "bg-navy-900 text-white shadow-xs font-bold"
                  : "text-slate-700 hover:text-navy-900 hover:bg-white/60",
              )}
            >
              <Calendar className="h-3.5 w-3.5" />
              <span>From – To Range</span>
            </button>

            <button
              type="button"
              onClick={() => setMode("month")}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-all cursor-pointer",
                mode === "month"
                  ? "bg-navy-900 text-white shadow-xs font-bold"
                  : "text-slate-700 hover:text-navy-900 hover:bg-white/60",
              )}
            >
              <CalendarDays className="h-3.5 w-3.5" />
              <span>Month Wise</span>
            </button>

            <button
              type="button"
              onClick={() => setMode("semester")}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-all cursor-pointer",
                mode === "semester"
                  ? "bg-navy-900 text-white shadow-xs font-bold"
                  : "text-slate-700 hover:text-navy-900 hover:bg-white/60",
              )}
            >
              <GraduationCap className="h-3.5 w-3.5" />
              <span>Semester Total Wise</span>
            </button>
          </nav>

          {mode === "range" && (
            <div className="flex flex-wrap items-center gap-1.5">
              <div className="flex items-center gap-1.5 rounded-md border border-slate-200 bg-slate-50 px-2 py-1 text-xs">
                <span className="font-semibold text-slate-500">From:</span>
                <input
                  type="date"
                  value={fromDate}
                  onChange={(e) => {
                    const next = e.target.value;
                    if (!next) return;
                    setFromDate(next);
                    if (toDate && next > toDate) setToDate(next);
                  }}
                  className="bg-transparent font-semibold text-slate-800 outline-none cursor-pointer"
                />
                <span className="font-semibold text-slate-500">To:</span>
                <input
                  type="date"
                  value={toDate}
                  min={fromDate}
                  onChange={(e) => {
                    const next = e.target.value;
                    if (!next) return;
                    setToDate(next < fromDate ? fromDate : next);
                  }}
                  className="bg-transparent font-semibold text-slate-800 outline-none cursor-pointer"
                />
              </div>
              <button
                type="button"
                onClick={() => {
                  const t = todayIso();
                  setFromDate(t);
                  setToDate(t);
                }}
                className="rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-bold text-navy-900 hover:bg-indigo-50 cursor-pointer"
              >
                Today
              </button>
              <button
                type="button"
                onClick={() => {
                  setFromDate(daysAgoIso(6));
                  setToDate(todayIso());
                }}
                className="rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-bold text-navy-900 hover:bg-indigo-50 cursor-pointer"
              >
                Last 7 Days
              </button>
            </div>
          )}

          {mode === "month" && (
            <div className="flex items-center gap-1.5 rounded-md border border-slate-200 bg-slate-50 px-2 py-1 text-xs">
              <button
                type="button"
                onClick={() => handleStepMonth(-1)}
                className="rounded p-0.5 text-slate-600 hover:bg-white hover:text-slate-900 cursor-pointer"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
              </button>
              <select
                value={month}
                onChange={(e) => setMonth(Number(e.target.value))}
                className="bg-transparent font-semibold text-slate-800 outline-none cursor-pointer"
              >
                {MONTH_NAMES.map((name, idx) => (
                  <option key={name} value={idx + 1}>
                    {name}
                  </option>
                ))}
              </select>
              <input
                type="number"
                value={monthYear}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  if (v >= 2000 && v <= 2100) setMonthYear(v);
                }}
                className="w-16 bg-transparent font-semibold text-slate-800 outline-none"
              />
              <button
                type="button"
                onClick={() => handleStepMonth(1)}
                className="rounded p-0.5 text-slate-600 hover:bg-white hover:text-slate-900 cursor-pointer"
              >
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={handleExportCsv}
          disabled={!data || filteredStudents.length === 0}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-navy-900 hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
        >
          <Download className="h-3.5 w-3.5" />
          Export CSV
        </button>
      </div>

      {/* Summary & Search Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="rounded-lg border border-border bg-white px-2.5 py-1 font-semibold text-slate-700">
            Period: <strong className="text-navy-900">{data?.periodLabel || "—"}</strong>
          </span>
          <span className="rounded-lg border border-border bg-white px-2.5 py-1 font-semibold text-slate-700">
            Students: <strong className="text-navy-900">{data?.summary.totalStudents ?? 0}</strong>
          </span>
          <span className="rounded-lg border border-border bg-white px-2.5 py-1 font-semibold text-slate-700">
            Subjects: <strong className="text-navy-900">{data?.summary.totalSubjects ?? 0}</strong>
          </span>
          <span className="rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1 font-semibold text-indigo-900">
            Today TT Planned: <strong>{data?.summary.plannedHours ?? data?.summary.totalScheduledHours ?? 0}</strong> hrs
          </span>
          <span className="rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1 font-semibold text-emerald-900">
            Total Held (Posted): <strong>{data?.summary.totalPostedHours ?? 0}</strong> hrs
          </span>
          <span className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 font-semibold text-slate-700">
            Unposted: <strong>{data?.summary.unpostedHours ?? Math.max(0, (data?.summary.totalScheduledHours ?? 0) - (data?.summary.totalPostedHours ?? 0))}</strong> hrs
          </span>
          <span className="rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1 font-semibold text-amber-900">
            Holidays/Cancelled: <strong>{(data?.summary.holidayHours ?? 0) + (data?.summary.cancelledHours ?? 0)}</strong> hrs
          </span>
          <span className="rounded-lg border border-purple-200 bg-purple-50 px-2.5 py-1 font-semibold text-purple-900">
            Specials: <strong>{data?.summary.specialHours ?? 0}</strong> hrs
          </span>
          <span className="rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1 font-semibold text-emerald-800">
            ≥ 75%: <strong>{data?.summary.eligibleCount ?? 0}</strong>
          </span>
          <span className="rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1 font-semibold text-amber-800">
            65–74%: <strong>{data?.summary.condonationCount ?? 0}</strong>
          </span>
          <span className="rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1 font-semibold text-rose-800">
            &lt; 65%: <strong>{data?.summary.detainedCount ?? 0}</strong>
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search student / PIN / adm no..."
              className="w-56 rounded-lg border border-border bg-white pl-8 pr-3 py-1.5 text-xs outline-none focus:border-navy-700"
            />
          </div>
          <select
            value={pctFilter}
            onChange={(e) => setPctFilter(e.target.value as "all" | "eligible" | "below75")}
            className="rounded-lg border border-border bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700"
          >
            <option value="all">All Students</option>
            <option value="eligible">≥ 75% (Eligible)</option>
            <option value="below75">&lt; 75% (Shortage)</option>
          </select>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-800">
          {error}
        </div>
      )}

      {/* Subject-Wise Matrix Table */}
      <Card className="overflow-hidden p-0">
        {!filtersReady ? (
          <div className="p-8 text-center space-y-2">
            <BookOpen className="mx-auto h-8 w-8 text-slate-400" />
            <div className="text-sm font-bold text-navy-900">
              Select Required Academic Filters
            </div>
            <p className="mx-auto max-w-md text-xs text-slate-600">
              Please select <strong>{missingRequiredFilters.join(", ")}</strong> in the filter bar
              above to view Subject Wise Attendance.
            </p>
          </div>
        ) : loading ? (
          <div className="p-4">
            <TableSkeleton rows={8} />
          </div>
        ) : filteredStudents.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500">
            No students or attendance records found for the selected filters and period.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-xs">
              <thead>
                <tr className="border-b border-border bg-slate-100/90 text-left text-[11px] font-bold uppercase text-slate-700">
                  <th rowSpan={2} className="sticky left-0 z-10 bg-slate-100/95 p-2.5 w-10 text-center border-r border-border">
                    #
                  </th>
                  <th rowSpan={2} className="sticky left-10 z-10 bg-slate-100/95 p-2.5 min-w-[110px] border-r border-border">
                    PIN / Adm No
                  </th>
                  <th rowSpan={2} className="p-2.5 min-w-[170px] border-r border-border">Student Name</th>
                  {subjects.map((sub) => (
                    <th
                      key={sub.subjectName}
                      colSpan={3}
                      onClick={() => {
                        if (sub.subjectId) setCalendarSubject(sub);
                      }}
                      className={cn(
                        "p-2 min-w-[168px] text-center border-r border-border transition-colors",
                        sub.subjectId && "cursor-pointer hover:bg-indigo-50/70",
                      )}
                      title={
                        sub.subjectId
                          ? `${sub.subjectCode ? `${sub.subjectCode} — ` : ""}${sub.subjectName} (Click to view calendar & missing dates)`
                          : sub.subjectCode
                            ? `${sub.subjectCode} — ${sub.subjectName}`
                            : sub.subjectName
                      }
                    >
                      <div className="line-clamp-2 text-navy-900">{sub.subjectName}</div>
                      <div className="mt-0.5 inline-flex items-center justify-center gap-1 text-[10px] font-semibold text-slate-500">
                        {sub.subjectId && <Calendar className="h-3 w-3 text-indigo-600" />}
                        <span>
                          {sub.totalSessions} Planned · {sub.postedSessions ?? 0} Held
                        </span>
                      </div>
                    </th>
                  ))}
                  <th colSpan={3} className="p-2 min-w-[150px] text-center bg-slate-200/60">
                    <div>Overall</div>
                    <div className="mt-0.5 text-[10px] font-semibold text-slate-600">
                      {data?.summary.totalScheduledHours ?? 0} Planned · {data?.summary.totalPostedHours ?? 0} Held
                    </div>
                  </th>
                </tr>
                <tr className="border-b border-border bg-slate-50 text-center text-[10px] font-bold uppercase text-slate-600">
                  {subjects.flatMap((sub) => [
                    <th
                      key={`${sub.subjectName}-held`}
                      className="py-1.5 px-2 border-r border-border/60 w-12"
                    >
                      Held
                    </th>,
                    <th
                      key={`${sub.subjectName}-present`}
                      className="py-1.5 px-2 border-r border-border/60 w-14"
                    >
                      Present
                    </th>,
                    <th
                      key={`${sub.subjectName}-pct`}
                      className="py-1.5 px-2 border-r border-border w-14"
                    >
                      %
                    </th>,
                  ])}
                  <th className="py-1.5 px-2 border-r border-border/60 bg-slate-200/40 w-14">Held</th>
                  <th className="py-1.5 px-2 border-r border-border/60 bg-slate-200/40 w-16">Present</th>
                  <th className="py-1.5 px-2 bg-slate-200/40 w-14">%</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/70">
                {filteredStudents.map((s, idx) => (
                  <tr key={s.studentDbId} className="hover:bg-slate-50/70">
                    <td className="sticky left-0 z-10 bg-white p-2 text-center font-semibold text-slate-400 border-r border-border">
                      {idx + 1}
                    </td>
                    <td className="sticky left-10 z-10 bg-white p-2 font-mono font-semibold text-navy-900 border-r border-border">
                      {s.pinNo || s.admissionNumber}
                    </td>
                    <td className="p-2 font-semibold text-slate-800 border-r border-border">
                      <div>{s.studentName}</div>
                      {s.section && (
                        <div className="text-[10px] font-normal text-slate-500">
                          Sec {s.section}
                        </div>
                      )}
                    </td>
                    {subjects.flatMap((sub) => {
                      const m = s.bySubject[sub.subjectName];
                      if (!m || m.total === 0) {
                        return [
                          <td
                            key={`${sub.subjectName}-h`}
                            className="p-2 text-center text-slate-400 border-r border-border/60"
                          >
                            —
                          </td>,
                          <td
                            key={`${sub.subjectName}-p`}
                            className="p-2 text-center text-slate-400 border-r border-border/60"
                          >
                            —
                          </td>,
                          <td
                            key={`${sub.subjectName}-pct`}
                            className="p-2 text-center text-slate-400 border-r border-border"
                          >
                            —
                          </td>,
                        ];
                      }
                      return [
                        <td
                          key={`${sub.subjectName}-h`}
                          className="p-2 text-center font-semibold text-slate-700 border-r border-border/60"
                        >
                          {m.total}
                        </td>,
                        <td
                          key={`${sub.subjectName}-p`}
                          className="p-2 text-center font-bold text-slate-800 border-r border-border/60"
                        >
                          {m.present}
                        </td>,
                        <td
                          key={`${sub.subjectName}-pct`}
                          className="p-2 text-center border-r border-border"
                        >
                          <span
                            className={cn(
                              "inline-block rounded border px-1.5 py-0.2 text-[10px] font-bold",
                              pctTone(m.percentage),
                            )}
                          >
                            {m.percentage}%
                          </span>
                        </td>,
                      ];
                    })}
                    <td className="p-2 text-center font-bold text-navy-900 bg-slate-50/70 border-r border-border/60">
                      {s.overall.total > 0 ? s.overall.total : "—"}
                    </td>
                    <td className="p-2 text-center font-bold text-navy-900 bg-slate-50/70 border-r border-border/60">
                      {s.overall.total > 0 ? s.overall.present : "—"}
                    </td>
                    <td className="p-2 text-center bg-slate-50/70">
                      {s.overall.total > 0 ? (
                        <span
                          className={cn(
                            "inline-block rounded border px-1.5 py-0.2 text-[10px] font-bold",
                            pctTone(s.overall.percentage),
                          )}
                        >
                          {s.overall.percentage}%
                        </span>
                      ) : (
                        <span className="text-slate-400">—</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {calendarSubject && calendarSubject.subjectId && filters.branchId !== "all" && (
        <SubjectScheduleCalendarModal
          subjectId={calendarSubject.subjectId}
          subjectName={calendarSubject.subjectName}
          subjectCode={calendarSubject.subjectCode}
          branchId={Number(filters.branchId)}
          branchName={
            masters?.branches?.find((b) => Number(b.id) === Number(filters.branchId))?.name ||
            `Branch ${filters.branchId}`
          }
          sectionName={filters.section !== "all" ? String(filters.section) : null}
          yearOfStudy={filters.year !== "all" ? Number(filters.year) : null}
          semesterNumber={filters.semester !== "all" ? Number(filters.semester) : null}
          batch={filters.batch !== "all" ? String(filters.batch) : null}
          academicYear={filters.academicYear}
          rangeStartDate={data?.startDate ?? null}
          rangeEndDate={data?.endDate ?? null}
          onClose={() => setCalendarSubject(null)}
        />
      )}
    </div>
  );
}
