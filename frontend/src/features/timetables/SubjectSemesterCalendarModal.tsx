"use client";

import { useMemo } from "react";
import { Calendar, CalendarCheck, X } from "lucide-react";
import { cn } from "@/lib/cn";

export type SubjectCalendarAllocation = {
  subjectCode: string;
  subjectName: string;
  facultyName: string;
  batchLabel: string;
  weeklySlots: number;
  totalAssignedSlots: number;
  isEstimated: boolean;
  dayCounts: Record<string, number>;
  slotLabelsByDay: Record<string, string[]>;
};

const JS_DAY_TO_CODE: Record<number, string> = {
  1: "MON",
  2: "TUE",
  3: "WED",
  4: "THUR",
  5: "FRI",
  6: "SAT",
};

const DAY_ORDER = ["MON", "TUE", "WED", "THUR", "FRI", "SAT"] as const;
const DAY_SHORT: Record<string, string> = {
  MON: "Mon",
  TUE: "Tue",
  WED: "Wed",
  THUR: "Thu",
  FRI: "Fri",
  SAT: "Sat",
};

const WEEKDAY_HEADERS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

type MonthGrid = {
  key: string;
  label: string;
  monthSlots: number;
  monthDays: number;
  cells: Array<{
    iso: string | null;
    dayNum: number | null;
    isSunday: boolean;
    inRange: boolean;
    slotsCount: number;
    periodLabels: string[];
  }>;
};

export function SubjectSemesterCalendarModal({
  open,
  onClose,
  allocation,
  startDate,
  endDate,
  classLabel,
}: {
  open: boolean;
  onClose: () => void;
  allocation: SubjectCalendarAllocation | null;
  startDate: string | null | undefined;
  endDate: string | null | undefined;
  classLabel?: string;
}) {
  const calendarData = useMemo(() => {
    if (!allocation || !startDate || !endDate || startDate > endDate) {
      return { months: [] as MonthGrid[], dayOccurrences: new Map<string, number>(), totalSlots: 0 };
    }

    const start = new Date(`${startDate}T00:00:00Z`);
    const end = new Date(`${endDate}T00:00:00Z`);
    if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) {
      return { months: [] as MonthGrid[], dayOccurrences: new Map<string, number>(), totalSlots: 0 };
    }

    const dayOccurrences = new Map<string, number>();
    let totalSlots = 0;

    // Build list of (year, month) from start to end inclusive
    const months: MonthGrid[] = [];
    let curY = start.getUTCFullYear();
    let curM = start.getUTCMonth();
    const endY = end.getUTCFullYear();
    const endM = end.getUTCMonth();

    while (curY < endY || (curY === endY && curM <= endM)) {
      const firstOfMonth = new Date(Date.UTC(curY, curM, 1));
      const daysInMonth = new Date(Date.UTC(curY, curM + 1, 0)).getUTCDate();
      const firstWeekday = firstOfMonth.getUTCDay();

      const cells: MonthGrid["cells"] = [];
      for (let i = 0; i < firstWeekday; i += 1) {
        cells.push({
          iso: null,
          dayNum: null,
          isSunday: i === 0,
          inRange: false,
          slotsCount: 0,
          periodLabels: [],
        });
      }

      let monthSlots = 0;
      let monthDays = 0;

      for (let d = 1; d <= daysInMonth; d += 1) {
        const dt = new Date(Date.UTC(curY, curM, d));
        const iso = dt.toISOString().slice(0, 10);
        const utcDay = dt.getUTCDay();
        const isSunday = utcDay === 0;
        const inRange = iso >= startDate && iso <= endDate;

        let slotsCount = 0;
        let periodLabels: string[] = [];

        if (inRange && !isSunday) {
          const code = JS_DAY_TO_CODE[utcDay];
          if (code) {
            slotsCount = allocation.dayCounts[code] ?? 0;
            periodLabels = allocation.slotLabelsByDay[code] ?? [];
            if (slotsCount > 0) {
              monthSlots += slotsCount;
              monthDays += 1;
              totalSlots += slotsCount;
              dayOccurrences.set(code, (dayOccurrences.get(code) ?? 0) + 1);
            }
          }
        }

        cells.push({
          iso,
          dayNum: d,
          isSunday,
          inRange,
          slotsCount,
          periodLabels,
        });
      }

      const monthLabel = firstOfMonth.toLocaleDateString("en-US", {
        month: "long",
        year: "numeric",
        timeZone: "UTC",
      });

      months.push({
        key: `${curY}-${String(curM + 1).padStart(2, "0")}`,
        label: monthLabel,
        monthSlots,
        monthDays,
        cells,
      });

      curM += 1;
      if (curM > 11) {
        curM = 0;
        curY += 1;
      }
    }

    return { months, dayOccurrences, totalSlots };
  }, [allocation, startDate, endDate]);

  if (!open || !allocation) return null;

  const hasValidRange = Boolean(startDate && endDate && startDate <= endDate);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-2xs p-3 sm:p-5 print:hidden">
      <div className="flex max-h-[92vh] w-full max-w-6xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
        {/* Modal Header */}
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 bg-slate-50/80 px-5 py-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-md bg-indigo-100 px-2 py-0.5 text-xs font-bold text-indigo-800">
                <Calendar className="h-3.5 w-3.5" />
                Subject Semester Calendar
              </span>
              {allocation.subjectCode && allocation.subjectCode !== "—" ? (
                <span className="rounded bg-slate-200/80 px-2 py-0.5 font-mono text-xs font-bold text-slate-800">
                  {allocation.subjectCode}
                </span>
              ) : null}
              {allocation.batchLabel ? (
                <span className="rounded border border-navy-200 bg-navy-50 px-2 py-0.5 text-xs font-semibold text-navy-800">
                  {allocation.batchLabel}
                </span>
              ) : null}
            </div>
            <h3 className="text-base sm:text-lg font-bold text-navy-900">
              {allocation.subjectName}
            </h3>
            <p className="text-xs text-slate-600">
              Faculty: <span className="font-semibold text-slate-800">{allocation.facultyName}</span>
              {classLabel ? ` • ${classLabel}` : ""}
              {hasValidRange ? ` • Window: ${startDate} to ${endDate} (Mon–Sat)` : ""}
            </p>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <div className="rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-center">
              <div className="text-[10px] font-bold uppercase tracking-wider text-indigo-700">
                Total Assigned
              </div>
              <div className="text-base font-extrabold text-indigo-800">
                {allocation.isEstimated ? "~" : ""}
                {allocation.totalAssignedSlots} Slots
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-200/70 hover:text-slate-700"
              aria-label="Close calendar"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Day-of-week breakdown strip */}
        <div className="border-b border-slate-200 bg-white px-5 py-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 mr-1">
              Weekly Schedule ({allocation.weeklySlots}/wk):
            </span>
            {DAY_ORDER.map((code) => {
              const perDay = allocation.dayCounts[code] ?? 0;
              if (perDay <= 0) return null;
              const occ = calendarData.dayOccurrences.get(code) ?? 0;
              const labels = allocation.slotLabelsByDay[code] ?? [];
              return (
                <div
                  key={code}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs"
                  title={labels.length > 0 ? `Periods: ${labels.join(", ")}` : undefined}
                >
                  <span className="font-bold text-navy-900">{DAY_SHORT[code]}</span>
                  <span className="text-slate-600">
                    {perDay} {perDay === 1 ? "slot" : "slots"}
                    {labels.length > 0 ? ` (${labels.join(", ")})` : ""}
                  </span>
                  {hasValidRange ? (
                    <span className="rounded bg-indigo-100 px-1.5 py-0.5 text-[10.5px] font-bold text-indigo-800">
                      × {occ} days = {perDay * occ}
                    </span>
                  ) : null}
                </div>
              );
            })}
          </div>
        </div>

        {/* Complete Semester Calendar Grid */}
        <div className="flex-1 overflow-y-auto bg-slate-50/50 p-4 sm:p-5">
          {!hasValidRange ? (
            <div className="rounded-xl border border-dashed border-slate-300 bg-white p-8 text-center">
              <CalendarCheck className="mx-auto mb-2 h-8 w-8 text-slate-300" />
              <p className="text-sm font-semibold text-slate-800">
                Semester Start &amp; End Dates Not Configured
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Configure semester start and end dates in Academic Settings to plot all scheduled
                slots on the full semester calendar. Current estimate uses 16 weeks ({allocation.weeklySlots} × 16 = {allocation.totalAssignedSlots} slots).
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
              {calendarData.months.map((month) => (
                <div
                  key={month.key}
                  className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-2xs"
                >
                  <div className="mb-2.5 flex items-center justify-between border-b border-slate-100 pb-2">
                    <h4 className="text-sm font-bold text-navy-900">{month.label}</h4>
                    <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-[11px] font-bold text-indigo-700 border border-indigo-200">
                      {month.monthSlots} {month.monthSlots === 1 ? "Slot" : "Slots"} ({month.monthDays}d)
                    </span>
                  </div>

                  <div className="grid grid-cols-7 gap-1 text-center text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1">
                    {WEEKDAY_HEADERS.map((wd) => (
                      <div key={wd} className={wd === "Sun" ? "text-rose-400" : ""}>
                        {wd}
                      </div>
                    ))}
                  </div>

                  <div className="grid grid-cols-7 gap-1">
                    {month.cells.map((cell, cIdx) => {
                      if (!cell.dayNum) {
                        return <div key={`empty-${cIdx}`} className="h-9 rounded-md" />;
                      }
                      const hasClass = cell.slotsCount > 0;
                      const tooltip = hasClass
                        ? `${cell.iso}: ${cell.slotsCount} ${cell.slotsCount === 1 ? "slot" : "slots"}${cell.periodLabels.length ? ` (${cell.periodLabels.join(", ")})` : ""}`
                        : cell.isSunday
                          ? `${cell.iso}: Sunday (Excluded)`
                          : cell.inRange
                            ? `${cell.iso}: No slot for this subject`
                            : `${cell.iso}: Outside semester window`;

                      return (
                        <div
                          key={cell.iso}
                          title={tooltip}
                          className={cn(
                            "flex h-9 flex-col items-center justify-center rounded-md border text-[11px] leading-tight transition-colors",
                            !cell.inRange
                              ? "border-transparent bg-slate-50/60 text-slate-300"
                              : cell.isSunday
                                ? "border-rose-100 bg-rose-50/50 text-rose-400"
                                : hasClass
                                  ? "border-indigo-300 bg-indigo-50 text-indigo-900 font-bold"
                                  : "border-slate-100 bg-white text-slate-500",
                          )}
                        >
                          <span>{cell.dayNum}</span>
                          {hasClass ? (
                            <span className="text-[9px] font-extrabold text-indigo-700">
                              +{cell.slotsCount}
                            </span>
                          ) : null}
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Modal Footer */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 bg-white px-5 py-3 text-xs text-slate-500">
          <div className="flex flex-wrap items-center gap-3">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-3 w-3 rounded border border-indigo-300 bg-indigo-50 inline-block" />
              Scheduled Subject Slots (+N)
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-3 w-3 rounded border border-rose-100 bg-rose-50 inline-block" />
              Sunday (Excluded)
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-3 w-3 rounded border border-slate-100 bg-white inline-block" />
              Other Working Day
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg bg-slate-900 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-slate-800"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
