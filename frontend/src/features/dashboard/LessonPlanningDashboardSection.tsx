"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  ChevronRight,
  Clock,
  Send,
  XCircle,
} from "lucide-react";
import { cn } from "@/lib/cn";

export type DashboardLessonPlanStatus = "draft" | "pending_hod" | "approved" | "rejected" | null;

export type DashboardLessonPlanSummary = {
  totalAssignments: number;
  approvedCount: number;
  pendingHodCount: number;
  draftCount: number;
  rejectedCount: number;
  pendingCount: number;
  conflictCount: number;
};

export type DashboardLessonPlanItem = {
  key: string;
  subjectCode: string | null;
  subjectName: string;
  facultyName?: string;
  departmentName?: string;
  yearOfStudy: number | null;
  semesterNumber: number | null;
  sectionName: string | null;
  slotType: string;
  weeklyPeriods: number;
  timetableActualSlots: number;
  timetableActualIsEstimated: boolean;
  plannedSlots: number;
  reviewStatus: DashboardLessonPlanStatus;
  hasSlotConflict: boolean;
  slotDifference: number;
};

export type DashboardLessonPlanDeptRow = {
  branchId: number;
  departmentName: string;
  totalAssignments: number;
  approvedCount: number;
  pendingHodCount: number;
  draftCount: number;
  pendingCount: number;
  conflictCount: number;
};

function StatusPill({ status }: { status: DashboardLessonPlanStatus }) {
  if (status === "approved") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">
        <CheckCircle2 className="h-3 w-3" />
        Approved
      </span>
    );
  }
  if (status === "pending_hod") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-indigo-200 bg-indigo-50 px-2 py-0.5 text-[11px] font-semibold text-indigo-700">
        <Send className="h-3 w-3" />
        For HOD Review
      </span>
    );
  }
  if (status === "rejected") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-rose-200 bg-rose-50 px-2 py-0.5 text-[11px] font-semibold text-rose-700">
        <XCircle className="h-3 w-3" />
        Changes Req.
      </span>
    );
  }
  if (status === "draft") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-700">
        <Clock className="h-3 w-3" />
        Draft
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-700">
      <Clock className="h-3 w-3" />
      Pending
    </span>
  );
}

export function LessonPlanningDashboardSection({
  title,
  subtitle,
  summary,
  items,
  departmentBreakdown,
  showFaculty = false,
  showDepartment = false,
  href = "/lesson-planning",
  maxRows = 8,
}: {
  title: string;
  subtitle: string;
  summary: DashboardLessonPlanSummary;
  items: DashboardLessonPlanItem[];
  departmentBreakdown?: DashboardLessonPlanDeptRow[];
  showFaculty?: boolean;
  showDepartment?: boolean;
  href?: string;
  maxRows?: number;
}) {
  const [selectedDept, setSelectedDept] = useState<string | null>(null);

  const filteredItems = useMemo(() => {
    if (!selectedDept) return items;
    return items.filter(
      (i) => (i.departmentName || "").toLowerCase() === selectedDept.toLowerCase(),
    );
  }, [items, selectedDept]);

  const visibleItems = filteredItems.slice(0, maxRows);

  return (
    <div className="bg-white rounded-xl border border-slate-200/80 shadow-sm p-4 sm:p-5 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start gap-2.5">
          <div className="p-2 rounded-lg bg-indigo-50 text-indigo-600 shrink-0">
            <BookOpen className="h-4 w-4" />
          </div>
          <div>
            <h3 className="text-sm sm:text-base font-bold text-slate-900">{title}</h3>
            <p className="text-xs text-slate-500">{subtitle}</p>
          </div>
        </div>
        <Link
          href={href}
          className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-600 hover:text-indigo-700 self-start sm:self-center"
        >
          Open Lesson Planning
          <ChevronRight className="h-3.5 w-3.5" />
        </Link>
      </div>

      {/* Summary KPI Pills */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
        <div className="rounded-lg border border-slate-200 bg-slate-50/70 px-3 py-2">
          <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
            Assigned Subjects
          </div>
          <div className="mt-0.5 text-lg font-extrabold text-slate-900">
            {summary.totalAssignments}
          </div>
        </div>
        <div className="rounded-lg border border-emerald-200 bg-emerald-50/60 px-3 py-2">
          <div className="text-[10px] font-bold uppercase tracking-wider text-emerald-700">
            Approved
          </div>
          <div className="mt-0.5 text-lg font-extrabold text-emerald-700">
            {summary.approvedCount}
          </div>
        </div>
        <div className="rounded-lg border border-indigo-200 bg-indigo-50/60 px-3 py-2">
          <div className="text-[10px] font-bold uppercase tracking-wider text-indigo-700">
            For HOD Review
          </div>
          <div className="mt-0.5 text-lg font-extrabold text-indigo-700">
            {summary.pendingHodCount}
          </div>
        </div>
        <div className="rounded-lg border border-slate-200 bg-slate-50/60 px-3 py-2">
          <div className="text-[10px] font-bold uppercase tracking-wider text-slate-600">
            Draft
          </div>
          <div className="mt-0.5 text-lg font-extrabold text-slate-800">
            {summary.draftCount}
          </div>
        </div>
        <div className="rounded-lg border border-amber-200 bg-amber-50/60 px-3 py-2">
          <div className="text-[10px] font-bold uppercase tracking-wider text-amber-700">
            Not Created
          </div>
          <div className="mt-0.5 text-lg font-extrabold text-amber-700">
            {summary.pendingCount}
          </div>
        </div>
        <div
          className={cn(
            "rounded-lg border px-3 py-2",
            summary.conflictCount > 0
              ? "border-red-300 bg-red-50"
              : "border-slate-200 bg-slate-50/60",
          )}
        >
          <div
            className={cn(
              "text-[10px] font-bold uppercase tracking-wider",
              summary.conflictCount > 0 ? "text-red-700" : "text-slate-500",
            )}
          >
            Slot Conflicts
          </div>
          <div
            className={cn(
              "mt-0.5 text-lg font-extrabold",
              summary.conflictCount > 0 ? "text-red-700" : "text-slate-700",
            )}
          >
            {summary.conflictCount}
          </div>
        </div>
      </div>

      {/* Optional Department-wise Breakdown (Principal) */}
      {departmentBreakdown && departmentBreakdown.length > 0 ? (
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-[11px] text-slate-500">
            <span>Click a department row to filter subjects under it</span>
            {selectedDept ? (
              <button
                type="button"
                onClick={() => setSelectedDept(null)}
                className="font-semibold text-indigo-600 hover:text-indigo-700"
              >
                Showing {selectedDept} • Clear filter
              </button>
            ) : null}
          </div>
          <div className="overflow-x-auto rounded-lg border border-slate-200">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-[10.5px] font-bold uppercase tracking-wide text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="px-3 py-2">Department</th>
                  <th className="px-3 py-2 text-center">Assigned</th>
                  <th className="px-3 py-2 text-center">Approved</th>
                  <th className="px-3 py-2 text-center">HOD Review</th>
                  <th className="px-3 py-2 text-center">Draft</th>
                  <th className="px-3 py-2 text-center">Pending</th>
                  <th className="px-3 py-2 text-center">Conflicts</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {departmentBreakdown.map((dept) => {
                  const isSelected = selectedDept === dept.departmentName;
                  return (
                    <tr
                      key={dept.branchId || dept.departmentName}
                      onClick={() =>
                        setSelectedDept((prev) =>
                          prev === dept.departmentName ? null : dept.departmentName,
                        )
                      }
                      className={cn(
                        "cursor-pointer transition-colors",
                        isSelected ? "bg-indigo-50/80" : "hover:bg-slate-50/60",
                      )}
                    >
                      <td className="px-3 py-2 font-semibold text-slate-800">{dept.departmentName}</td>
                      <td className="px-3 py-2 text-center font-medium text-slate-700">
                        {dept.totalAssignments}
                      </td>
                      <td className="px-3 py-2 text-center font-semibold text-emerald-700">
                        {dept.approvedCount}
                      </td>
                      <td className="px-3 py-2 text-center font-semibold text-indigo-700">
                        {dept.pendingHodCount}
                      </td>
                      <td className="px-3 py-2 text-center text-slate-600">{dept.draftCount}</td>
                      <td className="px-3 py-2 text-center text-amber-700">{dept.pendingCount}</td>
                      <td className="px-3 py-2 text-center">
                        {dept.conflictCount > 0 ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-red-100 px-2 py-0.5 text-[11px] font-bold text-red-700">
                            <AlertTriangle className="h-3 w-3" />
                            {dept.conflictCount}
                          </span>
                        ) : (
                          <span className="text-slate-400">0</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      ) : null}

      {/* Assigned Subjects Table */}
      {visibleItems.length === 0 ? (
        <div className="rounded-lg border border-dashed border-slate-200 py-6 text-center text-xs text-slate-500">
          No published timetable subject assignments found in this scope.
        </div>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-slate-200">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-[10.5px] font-bold uppercase tracking-wide text-slate-500 border-b border-slate-200">
              <tr>
                <th className="px-3 py-2.5">Subject</th>
                {showFaculty ? <th className="px-3 py-2.5">Faculty</th> : null}
                {showDepartment ? <th className="px-3 py-2.5">Department</th> : null}
                <th className="px-3 py-2.5">Class / Section</th>
                <th className="px-3 py-2.5">Timetable Planned</th>
                <th className="px-3 py-2.5">Faculty Planned</th>
                <th className="px-3 py-2.5">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {visibleItems.map((item) => {
                const shortBy = item.hasSlotConflict
                  ? Math.round((item.timetableActualSlots - item.plannedSlots) * 10) / 10
                  : 0;
                return (
                  <tr
                    key={item.key}
                    className={cn(
                      "transition-colors",
                      item.hasSlotConflict ? "bg-red-50/40 hover:bg-red-50/70" : "hover:bg-slate-50/70",
                    )}
                  >
                    <td className="px-3 py-2.5">
                      <div className="font-semibold text-slate-900">{item.subjectName}</div>
                      <div className="text-[11px] text-slate-500">
                        {item.subjectCode || "—"} •{" "}
                        {item.slotType?.toLowerCase() === "lab" ? "Lab" : "Theory"}
                      </div>
                    </td>
                    {showFaculty ? (
                      <td className="px-3 py-2.5 font-medium text-slate-700">
                        {item.facultyName || "—"}
                      </td>
                    ) : null}
                    {showDepartment ? (
                      <td className="px-3 py-2.5 text-slate-600">{item.departmentName || "—"}</td>
                    ) : null}
                    <td className="px-3 py-2.5 text-slate-600">
                      {[
                        item.yearOfStudy ? `Yr ${item.yearOfStudy}` : null,
                        item.semesterNumber ? `Sem ${item.semesterNumber}` : null,
                        item.sectionName ? `Sec ${item.sectionName}` : null,
                      ]
                        .filter(Boolean)
                        .join(" • ") || "—"}
                    </td>
                    <td className="px-3 py-2.5">
                      {item.timetableActualSlots > 0 ? (
                        <div>
                          <span className="font-semibold text-slate-900">
                            {item.timetableActualIsEstimated ? "~" : ""}
                            {item.timetableActualSlots} Slots
                          </span>
                          <span className="block text-[10.5px] text-slate-500">
                            {item.weeklyPeriods} periods/wk
                          </span>
                        </div>
                      ) : (
                        <span className="text-slate-400">—</span>
                      )}
                    </td>
                    <td className="px-3 py-2.5">
                      {item.reviewStatus != null ? (
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className={cn(
                              "font-bold",
                              item.hasSlotConflict ? "text-red-700" : "text-slate-900",
                            )}
                          >
                            {item.plannedSlots}
                            {item.timetableActualSlots > 0
                              ? ` / ${item.timetableActualIsEstimated ? "~" : ""}${item.timetableActualSlots} Slots`
                              : " Slots"}
                          </span>
                          {item.hasSlotConflict ? (
                            <span className="inline-flex items-center gap-1 rounded border border-red-200 bg-red-100 px-1.5 py-0.5 text-[10.5px] font-semibold text-red-700">
                              <AlertTriangle className="h-3 w-3" />
                              Conflict (−{shortBy})
                            </span>
                          ) : null}
                        </div>
                      ) : (
                        <span className="text-slate-400">Not created</span>
                      )}
                    </td>
                    <td className="px-3 py-2.5">
                      <StatusPill status={item.reviewStatus} />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {filteredItems.length > maxRows ? (
            <div className="border-t border-slate-100 bg-slate-50/60 px-3 py-2 text-right">
              <Link
                href={href}
                className="text-xs font-semibold text-indigo-600 hover:text-indigo-700"
              >
                View all {filteredItems.length} assigned subjects →
              </Link>
            </div>
          ) : null}
        </div>
      )}
    </div>
  );
}
