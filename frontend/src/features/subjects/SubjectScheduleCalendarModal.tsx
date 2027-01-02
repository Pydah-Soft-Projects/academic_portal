"use client";

import { useEffect, useMemo, useState } from "react";
import { BookOpen, Calendar, CalendarCheck, Clock, Loader2, X } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { cn } from "@/lib/cn";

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

type CalendarResponse = {
  startDate: string;
  endDate: string;
  today?: string;
  summary: {
    total: number;
    posted: number;
    adjusted: number;
    scheduled: number;
    cancelledOrHoliday: number;
    topicsCovered?: number;
    totalPlannedTopics?: number;
  };
  events: CalendarEvent[];
};

function formatTopicCompletion(val: string | null | undefined): string | null {
  if (val === "partial") return "Partial";
  if (val === "50_completed") return "50% Completed";
  if (val === "full_completed") return "Full Completed";
  return null;
}

function completionBadgeClass(val: string | null | undefined): string {
  if (val === "partial") return "bg-amber-100 text-amber-800 border-amber-200";
  if (val === "50_completed") return "bg-sky-100 text-sky-800 border-sky-200";
  if (val === "full_completed") return "bg-emerald-100 text-emerald-800 border-emerald-200";
  return "bg-slate-100 text-slate-700 border-slate-200";
}

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export function SubjectScheduleCalendarModal({
  subjectId,
  subjectName,
  subjectCode,
  branchId,
  branchName,
  sectionName,
  yearOfStudy,
  semesterNumber,
  batch,
  academicYear,
  rangeStartDate,
  rangeEndDate,
  onClose,
}: {
  subjectId: number;
  subjectName: string;
  subjectCode: string;
  branchId: number;
  branchName: string;
  sectionName: string | null;
  yearOfStudy: number | null;
  semesterNumber: number | null;
  batch: string | null;
  academicYear: string;
  rangeStartDate?: string | null;
  rangeEndDate?: string | null;
  onClose: () => void;
}) {
  const [data, setData] = useState<CalendarResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<"calendar" | "missing" | "last7" | "allTopics">("calendar");

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoading(true);
      setError(null);
      try {
        const qs = new URLSearchParams({
          subjectId: String(subjectId),
          branchId: String(branchId),
        });
        if (sectionName) qs.set("sectionName", sectionName);
        if (yearOfStudy != null) qs.set("yearOfStudy", String(yearOfStudy));
        if (semesterNumber != null) qs.set("semesterNumber", String(semesterNumber));
        if (batch) qs.set("batch", batch);
        if (academicYear) qs.set("academicYear", academicYear);

        const res = await apiFetch(`/faculty/subject-calendar?${qs.toString()}`, {
          cache: "no-store",
        });
        if (!res.ok) {
          const body = await res.json().catch(() => ({}));
          throw new Error(body.message || "Failed to load subject calendar");
        }
        const json = (await res.json()) as CalendarResponse;
        if (!cancelled) setData(json);
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : "Failed to load calendar");
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [subjectId, branchId, sectionName, yearOfStudy, semesterNumber, batch, academicYear]);

  const eventsByDate = useMemo(() => {
    const map = new Map<string, CalendarEvent[]>();
    for (const ev of data?.events ?? []) {
      const list = map.get(ev.date) ?? [];
      list.push(ev);
      map.set(ev.date, list);
    }
    return map;
  }, [data?.events]);

  const months = useMemo(() => {
    if (!data?.startDate || !data?.endDate) return [];
    const start = new Date(`${data.startDate}T00:00:00Z`);
    const end = new Date(`${data.endDate}T00:00:00Z`);
    if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return [];

    const out: Array<{
      key: string;
      label: string;
      cells: Array<{ iso: string | null; day: number | null; isSunday: boolean }>;
    }> = [];

    let curY = start.getUTCFullYear();
    let curM = start.getUTCMonth();
    const endY = end.getUTCFullYear();
    const endM = end.getUTCMonth();

    while (curY < endY || (curY === endY && curM <= endM)) {
      const first = new Date(Date.UTC(curY, curM, 1));
      const daysInMonth = new Date(Date.UTC(curY, curM + 1, 0)).getUTCDate();
      const firstWeekday = first.getUTCDay();
      const cells: Array<{ iso: string | null; day: number | null; isSunday: boolean }> = [];
      for (let i = 0; i < firstWeekday; i++) {
        cells.push({ iso: null, day: null, isSunday: i === 0 });
      }
      for (let d = 1; d <= daysInMonth; d++) {
        const dt = new Date(Date.UTC(curY, curM, d));
        const iso = dt.toISOString().slice(0, 10);
        cells.push({ iso, day: d, isSunday: dt.getUTCDay() === 0 });
      }
      out.push({
        key: `${curY}-${curM}`,
        label: first.toLocaleString("en-US", { month: "long", year: "numeric", timeZone: "UTC" }),
        cells,
      });
      curM += 1;
      if (curM > 11) {
        curM = 0;
        curY += 1;
      }
    }
    return out;
  }, [data?.startDate, data?.endDate]);

  const selectedEvents = selectedDate ? eventsByDate.get(selectedDate) ?? [] : [];

  const { allCoveredTopics, last7DaysTopics, missingSlotEvents, rangeSummary, pastNotPostedCount } = useMemo(() => {
    const events = data?.events ?? [];
    const refToday = data?.today || new Date().toISOString().slice(0, 10);
    const cutoffDate = rangeEndDate && rangeEndDate <= refToday ? rangeEndDate : refToday;

    const covered = events
      .filter((e) => e.status === "posted" && Boolean(e.topicName?.trim()))
      .slice()
      .sort((a, b) => b.date.localeCompare(a.date) || b.time.localeCompare(a.time));

    const d = new Date(`${refToday}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() - 6);
    const sevenDaysAgoIso = d.toISOString().slice(0, 10);

    const last7 = covered.filter((e) => e.date >= sevenDaysAgoIso && e.date <= refToday);

    const isMissingEvent = (e: CalendarEvent) => {
      if (e.status === "posted" || e.status === "cancelled" || e.status === "holiday") return false;
      if (rangeStartDate && rangeEndDate) {
        return e.date >= rangeStartDate && e.date <= rangeEndDate && e.date <= refToday;
      }
      return e.date < cutoffDate;
    };

    const missing = events
      .filter(isMissingEvent)
      .slice()
      .sort((a, b) => a.date.localeCompare(b.date) || a.time.localeCompare(b.time));

    const pastNotPosted = events.filter(
      (e) => e.status !== "posted" && e.status !== "cancelled" && e.status !== "holiday" && e.date < refToday,
    ).length;

    let rangeSum: { planned: number; posted: number; missing: number; cancelled: number } | null = null;
    if (rangeStartDate && rangeEndDate) {
      const inRange = events.filter((e) => e.date >= rangeStartDate && e.date <= rangeEndDate);
      const cancelled = inRange.filter((e) => e.status === "cancelled" || e.status === "holiday").length;
      const posted = inRange.filter((e) => e.status === "posted").length;
      const planned = inRange.length - cancelled;
      const missingCnt = inRange.filter(
        (e) => e.status !== "posted" && e.status !== "cancelled" && e.status !== "holiday",
      ).length;
      rangeSum = { planned, posted, missing: missingCnt, cancelled };
    }

    return {
      allCoveredTopics: covered,
      last7DaysTopics: last7,
      missingSlotEvents: missing,
      rangeSummary: rangeSum,
      pastNotPostedCount: pastNotPosted,
    };
  }, [data, rangeStartDate, rangeEndDate]);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-3 sm:p-4">
      <div className="flex max-h-[90vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-border bg-white shadow-2xl">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-border bg-slate-50 px-5 py-4">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <CalendarCheck className="h-5 w-5 text-indigo-600 shrink-0" />
              <h2 className="truncate text-base font-bold text-navy-900">
                {subjectName} ({subjectCode})
              </h2>
            </div>
            <p className="mt-0.5 text-xs text-slate-600">
              {branchName} · Y{yearOfStudy ?? "—"} S{semesterNumber ?? "—"}
              {sectionName ? ` · Sec ${sectionName}` : ""} · Includes Today Timetable adjustments
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-200 hover:text-slate-700 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {loading ? (
            <div className="flex items-center justify-center py-12 text-xs text-slate-500 gap-2">
              <Loader2 className="h-4 w-4 animate-spin" />
              Loading subject calendar & adjustments...
            </div>
          ) : error ? (
            <div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-800">
              {error}
            </div>
          ) : data ? (
            <>
              {/* Summary Strip (Today Timetable based stats) */}
              <div className="text-xs">
                {rangeSummary && rangeStartDate && rangeEndDate ? (
                  <div className="flex flex-wrap items-center gap-2 rounded-xl border border-indigo-200 bg-indigo-50/50 px-3 py-2">
                    <span className="font-bold text-navy-900">
                      Period ({rangeStartDate} to {rangeEndDate}):
                    </span>
                    <span className="rounded-lg border border-border bg-white px-2.5 py-0.5 font-semibold text-navy-900">
                      Today TT Planned: <strong>{rangeSummary.planned} hrs</strong>
                    </span>
                    <span className="rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 font-semibold text-emerald-800">
                      Held / Posted: <strong>{rangeSummary.posted} hrs</strong>
                    </span>
                    <button
                      type="button"
                      onClick={() => setActiveTab("missing")}
                      className="rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-0.5 font-semibold text-rose-800 hover:bg-rose-100 cursor-pointer"
                    >
                      Not Posted (Missing): <strong>{rangeSummary.missing} hrs</strong>
                    </button>
                    {rangeSummary.cancelled > 0 ? (
                      <span className="rounded-lg border border-slate-300 bg-slate-100 px-2.5 py-0.5 font-semibold text-slate-700">
                        Holiday / Cancelled: <strong>{rangeSummary.cancelled} hrs</strong>
                      </span>
                    ) : null}
                    <span className="rounded-lg border border-purple-200 bg-purple-50 px-2.5 py-0.5 font-semibold text-purple-900">
                      Topics Covered:{" "}
                      <strong>
                        {data.summary.topicsCovered ?? 0}
                        {data.summary.totalPlannedTopics ? ` / ${data.summary.totalPlannedTopics}` : ""}
                      </strong>
                    </span>
                  </div>
                ) : (
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-lg border border-border bg-slate-50 px-2.5 py-1 font-semibold text-slate-700">
                      Window: <strong>{data.startDate}</strong> to <strong>{data.endDate}</strong>
                    </span>
                    <span className="rounded-lg border border-border bg-white px-2.5 py-1 font-semibold text-navy-900">
                      Today TT Planned: <strong>{data.summary.total} hrs</strong>
                    </span>
                    <span className="rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1 font-semibold text-emerald-800">
                      Held / Posted: <strong>{data.summary.posted} hrs</strong>
                    </span>
                    <button
                      type="button"
                      onClick={() => setActiveTab("missing")}
                      className="rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1 font-semibold text-rose-800 hover:bg-rose-100 cursor-pointer"
                    >
                      Past Not Posted: <strong>{pastNotPostedCount} hrs</strong>
                    </button>
                    <span className="rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1 font-semibold text-indigo-800">
                      Upcoming: <strong>{Math.max(0, data.summary.scheduled - pastNotPostedCount)} hrs</strong>
                    </span>
                    {data.summary.cancelledOrHoliday > 0 ? (
                      <span className="rounded-lg border border-slate-300 bg-slate-100 px-2.5 py-1 font-semibold text-slate-700">
                        Holiday / Cancelled: <strong>{data.summary.cancelledOrHoliday} hrs</strong>
                      </span>
                    ) : null}
                    <span className="rounded-lg border border-purple-200 bg-purple-50 px-2.5 py-1 font-semibold text-purple-900">
                      Topics Covered:{" "}
                      <strong>
                        {data.summary.topicsCovered ?? 0}
                        {data.summary.totalPlannedTopics ? ` / ${data.summary.totalPlannedTopics}` : ""}
                      </strong>
                    </span>
                  </div>
                )}
              </div>

              {/* Tabs: Calendar | Missing / Not Posted | Last 7 Days Topics | All Covered Topics */}
              <div className="flex flex-wrap items-center gap-1.5 border-b border-border pb-2">
                <button
                  type="button"
                  onClick={() => setActiveTab("calendar")}
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition cursor-pointer",
                    activeTab === "calendar"
                      ? "bg-navy-900 text-white shadow-xs"
                      : "bg-slate-100 text-slate-700 hover:text-navy-900",
                  )}
                >
                  <Calendar className="h-3.5 w-3.5" />
                  Calendar View
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab("missing")}
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition cursor-pointer",
                    activeTab === "missing"
                      ? "bg-rose-700 text-white shadow-xs"
                      : "bg-rose-50 text-rose-800 border border-rose-200 hover:bg-rose-100",
                  )}
                >
                  <Clock className="h-3.5 w-3.5" />
                  Missing / Not Posted ({missingSlotEvents.length} hrs)
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab("last7")}
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition cursor-pointer",
                    activeTab === "last7"
                      ? "bg-navy-900 text-white shadow-xs"
                      : "bg-slate-100 text-slate-700 hover:text-navy-900",
                  )}
                >
                  <Clock className="h-3.5 w-3.5" />
                  Last 7 Days Topics ({last7DaysTopics.length})
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab("allTopics")}
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition cursor-pointer",
                    activeTab === "allTopics"
                      ? "bg-navy-900 text-white shadow-xs"
                      : "bg-slate-100 text-slate-700 hover:text-navy-900",
                  )}
                >
                  <BookOpen className="h-3.5 w-3.5" />
                  All Covered Topics ({allCoveredTopics.length})
                </button>
              </div>

              {activeTab === "missing" ? (
                <div className="rounded-xl border border-border overflow-hidden">
                  {missingSlotEvents.length === 0 ? (
                    <div className="p-8 text-center text-xs text-emerald-700 font-semibold">
                      All scheduled hours in this window have attendance posted!
                    </div>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full border-collapse text-xs">
                        <thead>
                          <tr className="border-b border-border bg-rose-50/70 text-left text-[11px] font-bold uppercase text-rose-900">
                            <th className="p-2.5">#</th>
                            <th className="p-2.5">Date</th>
                            <th className="p-2.5">Period / Slot</th>
                            <th className="p-2.5">Faculty</th>
                            <th className="p-2.5">Status</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-border/70">
                          {missingSlotEvents.map((ev, idx) => (
                            <tr key={`${ev.date}-${ev.slotLabel}-${idx}`} className="hover:bg-rose-50/30">
                              <td className="p-2.5 text-slate-500 font-semibold">{idx + 1}</td>
                              <td className="p-2.5 font-semibold text-navy-900 whitespace-nowrap">{ev.date}</td>
                              <td className="p-2.5 text-slate-700 whitespace-nowrap">
                                {ev.slotLabel} {ev.time ? `(${ev.time})` : ""}
                              </td>
                              <td className="p-2.5 text-slate-700">{ev.facultyName || "—"}</td>
                              <td className="p-2.5">
                                <span className="inline-block rounded border border-rose-200 bg-rose-100 px-2 py-0.5 text-[10px] font-bold uppercase text-rose-800">
                                  {ev.isAdjusted ? `Adjusted (${ev.adjustmentType || "Adj"}) · Not Posted` : "Not Posted"}
                                </span>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              ) : activeTab !== "calendar" ? (
                <div className="rounded-xl border border-border overflow-hidden">
                  {(() => {
                    const list = activeTab === "last7" ? last7DaysTopics : allCoveredTopics;
                    if (list.length === 0) {
                      return (
                        <div className="p-8 text-center text-xs text-slate-500">
                          {activeTab === "last7"
                            ? "No topics recorded in attendance postings over the last 7 days."
                            : "No topics recorded in attendance postings yet for this semester."}
                        </div>
                      );
                    }
                    return (
                      <div className="overflow-x-auto">
                        <table className="w-full border-collapse text-xs">
                          <thead>
                            <tr className="border-b border-border bg-slate-50 text-left text-[11px] font-bold uppercase text-slate-600">
                              <th className="p-2.5">Date</th>
                              <th className="p-2.5">Period</th>
                              <th className="p-2.5">Topic Covered</th>
                              <th className="p-2.5 text-center">Completion</th>
                              <th className="p-2.5 text-center">Attendance</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-border/70">
                            {list.map((ev, idx) => {
                              const compLabel = formatTopicCompletion(ev.topicCompletion);
                              return (
                                <tr key={`${ev.date}-${ev.slotLabel}-${idx}`} className="hover:bg-slate-50/70">
                                  <td className="p-2.5 font-semibold text-navy-900 whitespace-nowrap">
                                    {ev.date}
                                  </td>
                                  <td className="p-2.5 text-slate-600 whitespace-nowrap">
                                    {ev.slotLabel} {ev.time ? `(${ev.time})` : ""}
                                  </td>
                                  <td className="p-2.5 font-semibold text-slate-800">
                                    {ev.topicName}
                                  </td>
                                  <td className="p-2.5 text-center">
                                    {compLabel ? (
                                      <span
                                        className={cn(
                                          "inline-block rounded border px-2 py-0.5 text-[10px] font-bold",
                                          completionBadgeClass(ev.topicCompletion),
                                        )}
                                      >
                                        {compLabel}
                                      </span>
                                    ) : (
                                      <span className="text-slate-400">—</span>
                                    )}
                                  </td>
                                  <td className="p-2.5 text-center whitespace-nowrap">
                                    {ev.presentCount != null ? (
                                      <span>
                                        <strong className="text-emerald-700">{ev.presentCount}P</strong>
                                        {" / "}
                                        <strong className="text-rose-700">{ev.absentCount ?? 0}A</strong>
                                      </span>
                                    ) : (
                                      "—"
                                    )}
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    );
                  })()}
                </div>
              ) : (
                <>
                  {/* Selected Date Detail */}
                  {selectedDate && selectedEvents.length > 0 ? (
                    <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-navy-900">
                          Classes on {selectedDate} ({selectedEvents.length})
                        </span>
                        <button
                          type="button"
                          onClick={() => setSelectedDate(null)}
                          className="text-slate-600 hover:underline text-[11px] cursor-pointer"
                        >
                          Close
                        </button>
                      </div>
                      <div className="grid gap-2 sm:grid-cols-2">
                        {selectedEvents.map((ev, i) => {
                          const refToday = data.today || new Date().toISOString().slice(0, 10);
                          const inSelectedRange =
                            Boolean(rangeStartDate && rangeEndDate) &&
                            ev.date >= (rangeStartDate as string) &&
                            ev.date <= (rangeEndDate as string);
                          const isPastUnposted =
                            ev.status === "scheduled" &&
                            (ev.date < refToday || (inSelectedRange && ev.date <= refToday));
                          const compLabel = formatTopicCompletion(ev.topicCompletion);

                          let badgeText = "Upcoming";
                          let badgeCls = "bg-sky-100 text-sky-800 border-sky-200";
                          if (ev.status === "posted") {
                            badgeText = "Attendance Posted";
                            badgeCls = "bg-emerald-100 text-emerald-800 border-emerald-200";
                          } else if (ev.status === "adjusted") {
                            badgeText = "Adjusted · Not Posted";
                            badgeCls = "bg-amber-100 text-amber-800 border-amber-200";
                          } else if (ev.status === "cancelled" || ev.status === "holiday") {
                            badgeText = ev.status === "holiday" ? "Holiday" : "Cancelled";
                            badgeCls = "bg-slate-200 text-slate-700 border-slate-300";
                          } else if (isPastUnposted) {
                            badgeText = "Not Posted";
                            badgeCls = "bg-rose-100 text-rose-800 border-rose-200";
                          }

                          return (
                            <div
                              key={i}
                              className="rounded-lg border border-border bg-white px-3 py-2.5 flex items-start justify-between gap-3"
                            >
                              <div className="min-w-0 space-y-1">
                                <div className="font-bold text-navy-900">
                                  {ev.slotLabel} {ev.time ? `(${ev.time})` : ""}
                                </div>
                                {ev.isAdjusted ? (
                                  <div className="text-[11px] font-semibold text-amber-800">
                                    Adjustment: {ev.adjustmentType || "Adjusted"}
                                    {ev.adjustmentNote ? ` — ${ev.adjustmentNote}` : ""}
                                  </div>
                                ) : null}
                                <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                                  {ev.topicName ? (
                                    <>
                                      <span className="text-slate-700">
                                        <strong className="text-navy-900">Topic:</strong> {ev.topicName}
                                      </span>
                                      {compLabel ? (
                                        <span
                                          className={cn(
                                            "rounded border px-1.5 py-0.2 text-[10px] font-bold",
                                            completionBadgeClass(ev.topicCompletion),
                                          )}
                                        >
                                          {compLabel}
                                        </span>
                                      ) : null}
                                    </>
                                  ) : (
                                    <span className="italic text-slate-400">No topic recorded</span>
                                  )}
                                </div>
                                {ev.presentCount != null ? (
                                  <div className="text-[11px] text-slate-600">
                                    Present: <strong className="text-emerald-700">{ev.presentCount}</strong> · Absent:{" "}
                                    <strong className="text-rose-700">{ev.absentCount ?? 0}</strong>
                                  </div>
                                ) : null}
                              </div>
                              <span
                                className={cn(
                                  "shrink-0 rounded border px-2 py-0.5 text-[10px] font-bold uppercase",
                                  badgeCls,
                                )}
                              >
                                {badgeText}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  ) : null}

                  {/* Color Legend */}
                  <div className="flex flex-wrap items-center gap-2 text-[11px]">
                    <span className="font-semibold text-slate-500">Legend:</span>
                    <span className="inline-flex items-center gap-1 rounded border border-emerald-200 bg-emerald-100 px-2 py-0.5 font-semibold text-emerald-800">
                      Attendance Posted
                    </span>
                    <span className="inline-flex items-center gap-1 rounded border border-rose-200 bg-rose-100 px-2 py-0.5 font-semibold text-rose-800">
                      Past · Not Posted
                    </span>
                    <span className="inline-flex items-center gap-1 rounded border border-amber-200 bg-amber-100 px-2 py-0.5 font-semibold text-amber-800">
                      Today Adjustment
                    </span>
                    <span className="inline-flex items-center gap-1 rounded border border-sky-200 bg-sky-100 px-2 py-0.5 font-semibold text-sky-800">
                      Upcoming
                    </span>
                    <span className="inline-flex items-center gap-1 rounded border border-slate-300 bg-slate-200 px-2 py-0.5 font-semibold text-slate-700">
                      Cancelled / Holiday
                    </span>
                  </div>

                  {/* Month Grids */}
                  <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                    {months.map((m) => (
                      <div key={m.key} className="rounded-xl border border-border overflow-hidden">
                        <div className="flex items-center gap-2 border-b border-border bg-slate-50 px-3 py-2 text-xs font-bold text-navy-900">
                          <Calendar className="h-3.5 w-3.5 text-indigo-600" />
                          {m.label}
                        </div>
                        <div className="grid grid-cols-7 border-b border-border bg-slate-50/50 text-center text-[10px] font-bold text-slate-500 py-1">
                          {WEEKDAYS.map((w) => (
                            <div key={w}>{w}</div>
                          ))}
                        </div>
                        <div className="grid grid-cols-7 gap-px bg-slate-100">
                          {m.cells.map((cell, idx) => {
                            if (!cell.iso || cell.day == null) {
                              return <div key={idx} className="min-h-[48px] bg-slate-50/70" />;
                            }
                            const cellIso = cell.iso;
                            const dayEvents = eventsByDate.get(cellIso) ?? [];
                            const refToday = data.today || new Date().toISOString().slice(0, 10);
                            const inSelectedRange =
                              Boolean(rangeStartDate && rangeEndDate) &&
                              cellIso >= (rangeStartDate as string) &&
                              cellIso <= (rangeEndDate as string);
                            const isOutsideRange =
                              Boolean(rangeStartDate && rangeEndDate) && !inSelectedRange;

                            const postedCount = dayEvents.filter((e) => e.status === "posted").length;
                            const adjustedCount = dayEvents.filter(
                              (e) => e.isAdjusted && e.status !== "posted" && e.status !== "cancelled" && e.status !== "holiday",
                            ).length;
                            const cancelledCount = dayEvents.filter(
                              (e) => e.status === "cancelled" || e.status === "holiday",
                            ).length;
                            const unpostedCount = dayEvents.filter(
                              (e) =>
                                e.status === "scheduled" &&
                                (cellIso < refToday || (inSelectedRange && cellIso <= refToday)),
                            ).length;
                            const upcomingCount = dayEvents.filter(
                              (e) =>
                                e.status === "scheduled" &&
                                !(cellIso < refToday || (inSelectedRange && cellIso <= refToday)),
                            ).length;

                            return (
                              <button
                                key={cellIso}
                                type="button"
                                disabled={dayEvents.length === 0}
                                onClick={() => setSelectedDate(cellIso)}
                                className={cn(
                                  "min-h-[48px] bg-white p-1 text-left transition-colors",
                                  cell.isSunday && "bg-slate-50/60 text-slate-400",
                                  isOutsideRange && "opacity-55",
                                  dayEvents.length > 0 && "hover:bg-slate-50 cursor-pointer",
                                  selectedDate === cellIso && "ring-2 ring-inset ring-navy-800",
                                )}
                              >
                                <div className="text-[10px] font-bold text-slate-700">{cell.day}</div>
                                {dayEvents.length > 0 ? (
                                  <div className="mt-0.5 flex flex-wrap gap-0.5">
                                    {postedCount > 0 ? (
                                      <span className="rounded bg-emerald-100 px-1 py-0.2 text-[9px] font-bold text-emerald-800">
                                        {postedCount} {postedCount === 1 ? "hr" : "hrs"}
                                      </span>
                                    ) : null}
                                    {unpostedCount > 0 ? (
                                      <span className="rounded bg-rose-100 px-1 py-0.2 text-[9px] font-bold text-rose-800">
                                        {unpostedCount} {unpostedCount === 1 ? "hr" : "hrs"}
                                      </span>
                                    ) : null}
                                    {adjustedCount > 0 ? (
                                      <span className="rounded bg-amber-100 px-1 py-0.2 text-[9px] font-bold text-amber-800">
                                        {adjustedCount} adj
                                      </span>
                                    ) : null}
                                    {upcomingCount > 0 ? (
                                      <span className="rounded bg-sky-100 px-1 py-0.2 text-[9px] font-bold text-sky-800">
                                        {upcomingCount} {upcomingCount === 1 ? "hr" : "hrs"}
                                      </span>
                                    ) : null}
                                    {cancelledCount > 0 ? (
                                      <span className="rounded bg-slate-200 px-1 py-0.2 text-[9px] font-bold text-slate-700">
                                        {cancelledCount} hol
                                      </span>
                                    ) : null}
                                  </div>
                                ) : null}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    ))}
                  </div>
                </>
              )}
            </>
          ) : null}
        </div>
      </div>
    </div>
  );
}
