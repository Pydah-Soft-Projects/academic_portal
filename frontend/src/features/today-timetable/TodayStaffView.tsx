"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Calendar,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock,
  Fingerprint,
  RotateCcw,
  Search,
  UserCheck,
  Users,
  X,
  CheckCircle2,
  AlertCircle,
  Sparkles,
  BookOpen,
  ClipboardList,
  ArrowRightLeft,
  Trash2,
  GraduationCap,
} from "lucide-react";
import { apiFetch } from "@/lib/api";
import { cn } from "@/lib/cn";
import { useAuth } from "@/components/auth/AuthProvider";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { Skeleton } from "@/components/ui/Skeleton";
import { FacultyAvatar } from "@/components/ui/FacultyAvatar";
import { StaffProfileModal } from "@/features/staff/StaffProfileModal";
import type {
  ActiveExamForDate,
  StaffSlotDetail,
  TodayStaffItem,
  TodayStaffPeriodColumn,
  TodayStaffResponse,
} from "@/features/staff/staff-types";

function getTodayIST(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

function formatDateDisplay(dateStr: string): string {
  const d = new Date(dateStr + "T00:00:00");
  if (isNaN(d.getTime())) return dateStr;
  return d.toLocaleDateString("en-IN", {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

function shiftDateByDays(dateStr: string, days: number): string {
  const d = new Date(dateStr + "T00:00:00");
  if (isNaN(d.getTime())) return dateStr;
  d.setDate(d.getDate() + days);
  return d.toLocaleDateString("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
}

function attendanceBadgeClass(status: TodayStaffItem["todayAttendance"]["status"]): string {
  switch (status) {
    case "present":
      return "bg-emerald-100/90 text-emerald-800 border-emerald-300";
    case "late":
      return "bg-amber-100/90 text-amber-800 border-amber-300";
    case "leave":
      return "bg-blue-100/90 text-blue-800 border-blue-300";
    case "od":
      return "bg-indigo-100/90 text-indigo-800 border-indigo-300";
    case "permission":
      return "bg-violet-100/90 text-violet-800 border-violet-300";
    case "absent":
    default:
      return "bg-rose-100/90 text-rose-800 border-rose-300";
  }
}

function attendanceRowClass(
  status: TodayStaffItem["todayAttendance"]["status"],
  rowIdx: number,
): string {
  switch (status) {
    case "absent":
      return "bg-rose-50/45 hover:bg-rose-100/50";
    case "leave":
      return "bg-blue-50/35 hover:bg-blue-100/40";
    case "od":
      return "bg-indigo-50/35 hover:bg-indigo-100/40";
    case "permission":
      return "bg-violet-50/35 hover:bg-violet-100/40";
    case "late":
      return "bg-amber-50/35 hover:bg-amber-100/45";
    case "present":
    default:
      return cn(
        rowIdx % 2 === 0 ? "bg-white" : "bg-slate-50/75",
        "hover:bg-emerald-50/45",
      );
  }
}

function attendanceStaffCellAccent(
  status: TodayStaffItem["todayAttendance"]["status"],
): string {
  switch (status) {
    case "absent":
      return "border-l-4 border-l-rose-500 bg-rose-50/70 group-hover:bg-rose-100/60";
    case "leave":
      return "border-l-4 border-l-blue-500 bg-blue-50/60 group-hover:bg-blue-100/50";
    case "od":
      return "border-l-4 border-l-indigo-500 bg-indigo-50/60 group-hover:bg-indigo-100/50";
    case "permission":
      return "border-l-4 border-l-violet-500 bg-violet-50/60 group-hover:bg-violet-100/50";
    case "late":
      return "border-l-4 border-l-amber-500 bg-amber-50/60 group-hover:bg-amber-100/55";
    case "present":
    default:
      return "border-l-4 border-l-emerald-500 group-hover:bg-emerald-50/55";
  }
}

function isStaffAvailableOnCampus(status: TodayStaffItem["todayAttendance"]["status"]): boolean {
  return status === "present" || status === "late" || status === "permission";
}

function formatSlotContext(slot: StaffSlotDetail): string {
  const parts: string[] = [];
  if (slot.branchName) parts.push(slot.branchName);
  if (slot.sectionName) parts.push(`Sec ${slot.sectionName}`);
  if (slot.yearOfStudy != null) parts.push(`Y${slot.yearOfStudy}`);
  if (slot.semesterNumber != null) parts.push(`S${slot.semesterNumber}`);
  if (slot.batch) parts.push(`Batch ${slot.batch}`);
  if (slot.batchLabel) parts.push(slot.batchLabel);
  return parts.join(" · ");
}

function SlotMetaBadges({
  slot,
  tone = "default",
}: {
  slot: StaffSlotDetail;
  tone?: "default" | "absent" | "exam";
}) {
  const branchSec = [slot.branchName, slot.sectionName].filter(Boolean).join(" · ");
  const yearSem = [
    slot.yearOfStudy != null ? `Y${slot.yearOfStudy}` : null,
    slot.semesterNumber != null ? `S${slot.semesterNumber}` : null,
  ]
    .filter(Boolean)
    .join(" · ");
  const batchText = [slot.batch, slot.batchLabel].filter(Boolean).join(" · ");

  if (!branchSec && !yearSem && !batchText) return null;

  return (
    <div className="flex flex-wrap items-center gap-0.5 mt-1">
      {branchSec && (
        <span
          className={cn(
            "inline-flex items-center rounded px-1 py-0.2 text-[8.5px] font-semibold leading-tight border truncate max-w-full",
            tone === "absent"
              ? "bg-rose-200/70 text-rose-900 border-rose-300"
              : tone === "exam"
                ? "bg-sky-100 text-sky-900 border-sky-200"
                : "bg-indigo-100/80 text-indigo-800 border-indigo-200",
          )}
        >
          {branchSec}
        </span>
      )}
      {yearSem && (
        <span className="inline-flex items-center rounded bg-amber-100/90 text-amber-900 border border-amber-300/80 px-1 py-0.2 text-[8.5px] font-bold leading-tight">
          {yearSem}
        </span>
      )}
      {batchText && (
        <span className="inline-flex items-center rounded bg-teal-100/85 text-teal-800 border border-teal-200 px-1 py-0.2 text-[8.5px] font-semibold leading-tight truncate max-w-full">
          {batchText}
        </span>
      )}
    </div>
  );
}

function TodayStaffSkeleton() {
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        {Array.from({ length: 6 }).map((_, idx) => (
          <Card key={idx} className="p-3.5 space-y-2">
            <Skeleton className="h-3 w-20 rounded" />
            <Skeleton className="h-6 w-12 rounded" />
            <Skeleton className="h-2.5 w-24 rounded" variant="subtle" />
          </Card>
        ))}
      </div>
      <Card className="p-4 space-y-3">
        {Array.from({ length: 8 }).map((_, idx) => (
          <div key={idx} className="flex items-center gap-3 py-2 border-b border-border/50 last:border-0">
            <Skeleton className="h-9 w-9 rounded-full shrink-0" />
            <div className="space-y-1.5 w-44 shrink-0">
              <Skeleton className="h-3.5 w-32 rounded" />
              <Skeleton className="h-2.5 w-24 rounded" variant="subtle" />
            </div>
            <Skeleton className="h-6 w-20 rounded-full shrink-0" />
            <div className="flex-1 grid grid-cols-7 gap-2">
              {Array.from({ length: 7 }).map((__, pIdx) => (
                <Skeleton key={pIdx} className="h-10 rounded-lg" variant="subtle" />
              ))}
            </div>
          </div>
        ))}
      </Card>
    </div>
  );
}

function MultiSelectDropdown({
  label,
  allLabel,
  options,
  selected,
  onChange,
}: {
  label: string;
  allLabel: string;
  options: string[];
  selected: string[];
  onChange: (next: string[]) => void;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    }
    if (open) {
      document.addEventListener("mousedown", handleClickOutside);
    }
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, [open]);

  const filteredOptions = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options;
    return options.filter((o) => o.toLowerCase().includes(q));
  }, [options, query]);

  const toggleItem = (value: string) => {
    if (selected.includes(value)) {
      onChange(selected.filter((v) => v !== value));
    } else {
      onChange([...selected, value]);
    }
  };

  const buttonText =
    selected.length === 0
      ? allLabel
      : selected.length <= 2
        ? selected.join(", ")
        : `${label} (${selected.length})`;

  return (
    <div ref={containerRef} className="relative w-full min-w-0">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        className={cn(
          "inline-flex h-9 w-full min-w-0 items-center justify-between gap-1.5 rounded-xl border px-2.5 text-xs transition-colors",
          selected.length > 0
            ? "border-indigo-300 bg-indigo-50/70 text-indigo-800 font-semibold"
            : "border-border bg-white text-slate-700 hover:border-slate-300",
          open && "ring-2 ring-indigo-500/20 border-indigo-400",
        )}
      >
        <span className="truncate">{buttonText}</span>
        <ChevronDown
          className={cn(
            "h-3.5 w-3.5 shrink-0 text-slate-400 transition-transform",
            open && "rotate-180 text-indigo-600",
          )}
        />
      </button>

      {open && (
        <div className="absolute left-0 top-full z-50 mt-1.5 w-64 rounded-xl border border-border bg-white p-1.5 shadow-xl">
          {options.length > 6 && (
            <div className="relative mb-1.5">
              <Search className="h-3.5 w-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={`Filter ${label.toLowerCase()}...`}
                className="w-full rounded-lg border border-border bg-slate-50 pl-8 pr-2.5 py-1.5 text-xs text-slate-700 focus:bg-white focus:outline-none focus:border-indigo-400"
              />
            </div>
          )}

          <div className="max-h-56 overflow-y-auto space-y-0.5">
            <button
              type="button"
              onClick={() => onChange([])}
              className={cn(
                "w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-xs text-left transition-colors",
                selected.length === 0
                  ? "bg-indigo-50 text-indigo-800 font-semibold"
                  : "text-slate-600 hover:bg-slate-50",
              )}
            >
              <span>{allLabel}</span>
              {selected.length === 0 && <Check className="h-3.5 w-3.5 text-indigo-600" />}
            </button>

            {filteredOptions.length === 0 ? (
              <div className="px-2.5 py-3 text-center text-[11px] text-slate-400">
                No matching {label.toLowerCase()}
              </div>
            ) : (
              filteredOptions.map((opt) => {
                const isSelected = selected.includes(opt);
                return (
                  <button
                    key={opt}
                    type="button"
                    onClick={() => toggleItem(opt)}
                    className={cn(
                      "w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs text-left transition-colors",
                      isSelected
                        ? "bg-indigo-50/80 text-indigo-900 font-medium"
                        : "text-slate-700 hover:bg-slate-50",
                    )}
                  >
                    <span
                      className={cn(
                        "h-3.5 w-3.5 rounded border flex items-center justify-center shrink-0",
                        isSelected
                          ? "bg-indigo-600 border-indigo-600 text-white"
                          : "border-slate-300 bg-white",
                      )}
                    >
                      {isSelected && <Check className="h-2.5 w-2.5" />}
                    </span>
                    <span className="truncate">{opt}</span>
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export function TodayStaffView() {
  const { hasPermission, authorization } = useAuth();
  const userRoleKeys = useMemo(
    () => (authorization?.roles || []).map((r) => r.roleKey.toLowerCase().replace(/[\s-]/g, "_")),
    [authorization],
  );
  const canEditTodayStaff =
    hasPermission("today_timetable.edit") ||
    hasPermission("timetable.edit") ||
    Boolean(authorization?.scope.isGlobal) ||
    userRoleKeys.some((r) =>
      ["super_admin", "superadmin", "principal", "vice_principal", "viceprincipal", "hod", "hods"].includes(r),
    );

  const todayIST = useMemo(() => getTodayIST(), []);
  const [selectedDate, setSelectedDate] = useState<string>(todayIST);
  const isFutureOrToday = selectedDate >= todayIST;
  const [searchDraft, setSearchDraft] = useState("");
  const [search, setSearch] = useState("");
  const [collegeFilter, setCollegeFilter] = useState("all");
  const [divisionFilters, setDivisionFilters] = useState<string[]>([]);
  const [deptFilters, setDeptFilters] = useState<string[]>([]);
  const [designationFilter, setDesignationFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [availabilityFilter, setAvailabilityFilter] = useState<
    "all" | "has_classes" | "free_all_day" | "has_free_periods"
  >("all");
  const [freeInPeriodFilter, setFreeInPeriodFilter] = useState("all");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(50);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [response, setResponse] = useState<TodayStaffResponse | null>(null);
  const [selectedStaffId, setSelectedStaffId] = useState<string | null>(null);

  // Slot Action / Invigilation Modal State
  const [actionModalOpen, setActionModalOpen] = useState(false);
  const [actionTab, setActionTab] = useState<"invigilation" | "adjust">("invigilation");
  const [modalStaffId, setModalStaffId] = useState<string>("");
  const [modalSelectedPeriodKeys, setModalSelectedPeriodKeys] = useState<string[]>([]);
  const [modalExamId, setModalExamId] = useState<string>("");
  const [modalExamName, setModalExamName] = useState<string>("Exam Invigilation");
  const [modalRoom, setModalRoom] = useState<string>("");
  const [modalRemarks, setModalRemarks] = useState<string>("");
  const [modalTargetSlot, setModalTargetSlot] = useState<StaffSlotDetail | null>(null);
  const [modalTargetPeriod, setModalTargetPeriod] = useState<TodayStaffPeriodColumn | null>(null);
  const [modalReplacementHrmsId, setModalReplacementHrmsId] = useState<string>("");
  const [modalStaffSearch, setModalStaffSearch] = useState<string>("");
  const [modalInvigStaffSearch, setModalInvigStaffSearch] = useState<string>("");
  const [modalInvigReplaceHrmsId, setModalInvigReplaceHrmsId] = useState<string>("");
  const [modalInvigAdjSearch, setModalInvigAdjSearch] = useState<string>("");
  const [modalOnlyPresentFree, setModalOnlyPresentFree] = useState<boolean>(true);
  const [modalAdjustMode, setModalAdjustMode] = useState<"reassign" | "free">("reassign");
  const [modalSubjectMode, setModalSubjectMode] = useState<"keep" | "custom">("keep");
  const [modalCustomSubject, setModalCustomSubject] = useState<string>("");
  const [modalSubmitting, setModalSubmitting] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);

  useEffect(() => {
    const timer = setTimeout(() => {
      setSearch(searchDraft.trim());
      setPage(1);
    }, 250);
    return () => clearTimeout(timer);
  }, [searchDraft]);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      params.set("date", selectedDate);
      params.set("page", "1");
      params.set("pageSize", "2000");

      const res = await apiFetch(`/today-timetable/staff?${params.toString()}`);
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body?.message || `Failed to load today staff workloads (${res.status})`);
      }
      const json: TodayStaffResponse = await res.json();
      setResponse(json);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load today staff workloads");
    } finally {
      setLoading(false);
    }
  }, [selectedDate]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const isToday = selectedDate === todayIST;

  const hasActiveFilters =
    searchDraft.trim() !== "" ||
    collegeFilter !== "all" ||
    divisionFilters.length > 0 ||
    deptFilters.length > 0 ||
    designationFilter !== "all" ||
    statusFilter !== "all" ||
    availabilityFilter !== "all" ||
    freeInPeriodFilter !== "all";

  const clearFilters = () => {
    setSearchDraft("");
    setSearch("");
    setCollegeFilter("all");
    setDivisionFilters([]);
    setDeptFilters([]);
    setDesignationFilter("all");
    setStatusFilter("all");
    setAvailabilityFilter("all");
    setFreeInPeriodFilter("all");
    setPage(1);
  };

  const periods: TodayStaffPeriodColumn[] = response?.periods ?? [];

  const { staffList, kpis, pagination, filterOptions } = useMemo(() => {
    const allItems = response?.data ?? [];
    const baseOpts = response?.filterOptions;
    const totalPeriodsCount = periods.length;

    let contextual = allItems;

    if (search) {
      const q = search.trim().toLowerCase();
      contextual = contextual.filter(
        (item) =>
          item.name.toLowerCase().includes(q) ||
          item.code.toLowerCase().includes(q) ||
          item.hrmsEmployeeId.toLowerCase().includes(q) ||
          item.department.toLowerCase().includes(q) ||
          item.designation.toLowerCase().includes(q) ||
          item.division.toLowerCase().includes(q) ||
          item.college.toLowerCase().includes(q) ||
          item.teachingSubjects.some((s) => s.toLowerCase().includes(q)) ||
          item.todaySlots.some(
            (s) =>
              s.subjectName.toLowerCase().includes(q) ||
              (s.subjectCode || "").toLowerCase().includes(q) ||
              (s.sectionName || "").toLowerCase().includes(q) ||
              (s.branchName || "").toLowerCase().includes(q),
          ),
      );
    }

    if (collegeFilter !== "all") {
      const col = collegeFilter.toLowerCase();
      contextual = contextual.filter((i) => i.college.toLowerCase() === col);
    }

    if (divisionFilters.length > 0) {
      const divs = new Set(divisionFilters.map((v) => v.trim().toLowerCase()));
      contextual = contextual.filter((i) => divs.has(i.division.toLowerCase()));
    }

    const baseDeptSet = new Set(
      (baseOpts?.departments ?? []).map((d) => d.toLowerCase()),
    );
    const scopedDepts = Array.from(
      new Set(
        contextual
          .map((i) => i.department)
          .filter((d) => d && d !== "—" && (!baseOpts || baseDeptSet.has(d.toLowerCase()))),
      ),
    ).sort((a, b) => a.localeCompare(b));

    if (deptFilters.length > 0) {
      const depts = new Set(deptFilters.map((v) => v.trim().toLowerCase()));
      contextual = contextual.filter((i) => depts.has(i.department.toLowerCase()));
    }

    if (designationFilter !== "all") {
      const des = designationFilter.toLowerCase();
      contextual = contextual.filter((i) => i.designation.toLowerCase() === des);
    }

    if (availabilityFilter !== "all") {
      if (availabilityFilter === "has_classes") {
        contextual = contextual.filter((i) => i.busyPeriodsCount > 0);
      } else if (availabilityFilter === "free_all_day") {
        contextual = contextual.filter((i) => i.busyPeriodsCount === 0);
      } else if (availabilityFilter === "has_free_periods") {
        contextual = contextual.filter((i) => i.freePeriodsCount > 0);
      }
    }

    if (freeInPeriodFilter !== "all") {
      contextual = contextual.filter((i) => i.freePeriodKeys.includes(freeInPeriodFilter));
    }

    const computedKpis = {
      totalStaff: contextual.length,
      presentCount: contextual.filter(
        (i) => i.todayAttendance.status === "present" || i.todayAttendance.status === "late",
      ).length,
      lateCount: contextual.filter((i) => i.todayAttendance.status === "late").length,
      absentCount: contextual.filter((i) => i.todayAttendance.status === "absent").length,
      leaveCount: contextual.filter((i) => i.todayAttendance.status === "leave").length,
      odCount: contextual.filter((i) => i.todayAttendance.status === "od").length,
      permissionCount: contextual.filter((i) => i.todayAttendance.status === "permission").length,
      withSlotsCount: contextual.filter((i) => i.busyPeriodsCount > 0).length,
      freeAllDayCount: contextual.filter((i) => i.busyPeriodsCount === 0).length,
      totalSlotsToday: contextual.reduce((acc, i) => acc + i.todaySlotsCount, 0),
      totalPeriodsCount,
      totalBusySlots: contextual.reduce((acc, i) => acc + i.busyPeriodsCount, 0),
      totalFreeSlots: contextual.reduce((acc, i) => acc + i.freePeriodsCount, 0),
    };

    let tableItems = contextual;
    if (statusFilter !== "all") {
      if (statusFilter === "present") {
        tableItems = tableItems.filter(
          (i) => i.todayAttendance.status === "present" || i.todayAttendance.status === "late",
        );
      } else {
        tableItems = tableItems.filter((i) => i.todayAttendance.status === statusFilter);
      }
    }

    const total = tableItems.length;
    const totalPages = Math.max(1, Math.ceil(total / pageSize));
    const safePage = Math.min(page, totalPages);
    const start = (safePage - 1) * pageSize;
    const pagedData = tableItems.slice(start, start + pageSize);

    return {
      staffList: pagedData,
      kpis: response ? computedKpis : undefined,
      pagination: response
        ? {
            page: safePage,
            pageSize,
            total,
            totalPages,
            hasNext: safePage < totalPages,
            hasPrev: safePage > 1,
          }
        : undefined,
      filterOptions: baseOpts
        ? {
            ...baseOpts,
            departments: divisionFilters.length > 0 ? scopedDepts : baseOpts.departments,
          }
        : undefined,
    };
  }, [
    response,
    periods.length,
    search,
    collegeFilter,
    divisionFilters,
    deptFilters,
    designationFilter,
    availabilityFilter,
    freeInPeriodFilter,
    statusFilter,
    page,
    pageSize,
  ]);

  const activeExams: ActiveExamForDate[] = response?.activeExams ?? [];

  const openActionModal = (options: {
    staff?: TodayStaffItem;
    period?: TodayStaffPeriodColumn;
    slot?: StaffSlotDetail | null;
    defaultTab?: "invigilation" | "adjust";
  }) => {
    const targetStaff =
      options.staff ??
      (response?.data ?? []).find((s) => isStaffAvailableOnCampus(s.todayAttendance.status)) ??
      response?.data?.[0];
    setModalStaffId(targetStaff?.hrmsEmployeeId ?? "");
    setModalSelectedPeriodKeys(options.period ? [options.period.key] : []);
    setModalTargetPeriod(options.period ?? null);
    setModalTargetSlot(options.slot ?? null);
    setActionTab(options.defaultTab ?? "invigilation");
    const firstExam = activeExams[0];
    setModalExamId(firstExam ? String(firstExam.examId) : "");
    setModalExamName(firstExam ? firstExam.examName : "Exam Invigilation");
    setModalRoom(options.slot?.roomLabel ?? "");
    setModalRemarks("");
    setModalReplacementHrmsId("");
    setModalStaffSearch("");
    setModalInvigStaffSearch("");
    setModalInvigReplaceHrmsId("");
    setModalInvigAdjSearch("");
    setModalOnlyPresentFree(true);
    setModalAdjustMode("reassign");
    setModalSubjectMode("keep");
    setModalCustomSubject("");
    setModalError(null);
    setActionModalOpen(true);
  };

  const handleSaveInvigilation = async () => {
    if (!modalStaffId || modalSelectedPeriodKeys.length === 0) {
      setModalError("Please select a staff member and at least one period.");
      return;
    }
    setModalSubmitting(true);
    setModalError(null);
    try {
      const targetStaff = (response?.data ?? []).find((s) => s.hrmsEmployeeId === modalStaffId);
      const selectedPeriodsPayload = modalSelectedPeriodKeys
        .map((k) => periods.find((p) => p.key === k))
        .filter((p): p is TodayStaffPeriodColumn => Boolean(p))
        .map((p) => ({
          periodKey: p.key,
          periodLabel: p.label,
        }));

      const res = await apiFetch("/today-timetable/staff/invigilation", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          assignmentDate: selectedDate,
          hrmsEmployeeId: modalStaffId,
          facultyStaffLinkId: targetStaff?.staffLinkId ?? null,
          periods: selectedPeriodsPayload,
          examId: modalExamId ? Number(modalExamId) : null,
          examName: modalExamName.trim() || "Exam Invigilation",
          roomLabel: modalRoom.trim() || null,
          remarks: modalRemarks.trim() || null,
        }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body?.message || "Failed to assign invigilation");
      }

      // If conflicting active classes exist and user selected a replacement faculty, adjust them too
      if (modalInvigReplaceHrmsId && targetStaff) {
        const replStaff = (response?.data ?? []).find(
          (s) => s.hrmsEmployeeId === modalInvigReplaceHrmsId,
        );
        if (replStaff) {
          for (const pKey of modalSelectedPeriodKeys) {
            const pSlots = targetStaff.periodSlots[pKey] ?? [];
            const activeClasses = pSlots.filter(
              (s) => !s.isInvigilation && !s.isExamFree && !s.isAdjustedOut,
            );
            for (const slot of activeClasses) {
              if (
                slot.collegeId &&
                slot.courseId &&
                slot.branchId &&
                slot.semesterNumber &&
                slot.academicYear &&
                slot.timingSlotId
              ) {
                await apiFetch("/today-timetable/override", {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({
                    date: selectedDate,
                    collegeId: slot.collegeId,
                    courseId: slot.courseId,
                    branchId: slot.branchId,
                    batch: slot.batch || "",
                    semester: slot.semesterNumber,
                    section: slot.sectionName || undefined,
                    academicYear: slot.academicYear,
                    slotId: slot.timingSlotId,
                    slotLabel: slot.slotLabel,
                    slotTime:
                      slot.startTime && slot.endTime
                        ? `${slot.startTime}-${slot.endTime}`
                        : undefined,
                    masterSubjectId: slot.subjectId ?? null,
                    masterSubjectCode: slot.subjectCode ?? null,
                    masterSubjectName: slot.subjectName ?? null,
                    masterFacultyHrmsId: targetStaff.hrmsEmployeeId,
                    masterFacultyName: targetStaff.name,
                    newSubjectId: slot.subjectId ?? null,
                    newSubjectCode: slot.subjectCode ?? null,
                    newSubjectName: slot.subjectName ?? null,
                    newFacultyHrmsId: replStaff.hrmsEmployeeId,
                    newFacultyName: replStaff.name,
                    remarks: `Adjusted due to Exam Invigilation (${modalExamName.trim() || "Invigilation"})`,
                    changeType: "PERIOD_CHANGE",
                  }),
                });
              }
            }
          }
        }
      }

      setActionModalOpen(false);
      await loadData();
    } catch (err) {
      setModalError(err instanceof Error ? err.message : "Failed to assign invigilation");
    } finally {
      setModalSubmitting(false);
    }
  };

  const handleRemoveInvigilation = async (invigilationId: number) => {
    setModalSubmitting(true);
    setModalError(null);
    try {
      const res = await apiFetch(
        `/today-timetable/staff/invigilation/${invigilationId}?date=${encodeURIComponent(selectedDate)}`,
        { method: "DELETE" },
      );
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body?.message || "Failed to remove invigilation");
      }
      setActionModalOpen(false);
      await loadData();
    } catch (err) {
      setModalError(err instanceof Error ? err.message : "Failed to remove invigilation");
    } finally {
      setModalSubmitting(false);
    }
  };

  const handleAdjustClassSlot = async (overrideChangeType?: "PERIOD_CHANGE" | "REVERTED_TO_MASTER") => {
    const changeType = overrideChangeType ?? "PERIOD_CHANGE";
    if (!modalTargetSlot) {
      setModalError("No slot selected.");
      return;
    }
    if (changeType === "PERIOD_CHANGE" && modalAdjustMode === "reassign" && !modalReplacementHrmsId) {
      setModalError("Please search and select a replacement faculty member.");
      return;
    }
    const slot = modalTargetSlot;
    if (
      !slot.collegeId ||
      !slot.courseId ||
      !slot.branchId ||
      !slot.semesterNumber ||
      !slot.academicYear ||
      !slot.timingSlotId
    ) {
      setModalError("Slot metadata is incomplete for timetable adjustment. Use Today Timetable.");
      return;
    }
    const origStaff = (response?.data ?? []).find((s) => s.hrmsEmployeeId === modalStaffId);
    const replStaff =
      modalReplacementHrmsId
        ? (response?.data ?? []).find((s) => s.hrmsEmployeeId === modalReplacementHrmsId)
        : null;

    if (changeType === "PERIOD_CHANGE" && modalAdjustMode === "reassign" && !replStaff) {
      setModalError("Selected replacement staff not found.");
      return;
    }

    const isFreeMode = changeType === "PERIOD_CHANGE" && modalAdjustMode === "free";
    const useCustomSub =
      changeType === "PERIOD_CHANGE" && !isFreeMode && modalSubjectMode === "custom" && modalCustomSubject.trim() !== "";

    const newSubjectId =
      changeType === "REVERTED_TO_MASTER"
        ? slot.subjectId ?? null
        : isFreeMode || useCustomSub
          ? null
          : slot.subjectId ?? null;
    const newSubjectCode =
      changeType === "REVERTED_TO_MASTER"
        ? slot.subjectCode ?? null
        : isFreeMode
          ? "FREE"
          : useCustomSub
            ? null
            : slot.subjectCode ?? null;
    const newSubjectName =
      changeType === "REVERTED_TO_MASTER"
        ? slot.subjectName ?? null
        : isFreeMode
          ? modalCustomSubject.trim() || "Free Period"
          : useCustomSub
            ? modalCustomSubject.trim()
            : slot.subjectName ?? null;

    setModalSubmitting(true);
    setModalError(null);
    try {
      const res = await apiFetch("/today-timetable/override", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          date: selectedDate,
          collegeId: slot.collegeId,
          courseId: slot.courseId,
          branchId: slot.branchId,
          batch: slot.batch || "",
          semester: slot.semesterNumber,
          section: slot.sectionName || undefined,
          academicYear: slot.academicYear,
          slotId: slot.timingSlotId,
          slotLabel: slot.slotLabel,
          slotTime:
            slot.startTime && slot.endTime ? `${slot.startTime}-${slot.endTime}` : undefined,
          masterSubjectId: slot.subjectId ?? null,
          masterSubjectCode: slot.subjectCode ?? null,
          masterSubjectName: slot.subjectName ?? null,
          masterFacultyHrmsId: origStaff?.hrmsEmployeeId ?? null,
          masterFacultyName: origStaff?.name ?? null,
          newSubjectId,
          newSubjectCode,
          newSubjectName,
          newFacultyHrmsId:
            changeType === "REVERTED_TO_MASTER"
              ? origStaff?.hrmsEmployeeId ?? null
              : isFreeMode
                ? null
                : replStaff?.hrmsEmployeeId ?? null,
          newFacultyName:
            changeType === "REVERTED_TO_MASTER"
              ? origStaff?.name ?? null
              : isFreeMode
                ? null
                : replStaff?.name ?? null,
          remarks:
            modalRemarks.trim() ||
            (changeType === "REVERTED_TO_MASTER"
              ? "Reverted to master timetable"
              : isFreeMode
                ? "Marked as Free / Activity"
                : "Adjusted from Today Staff Workloads"),
          changeType,
        }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body?.message || "Failed to adjust class slot");
      }
      setActionModalOpen(false);
      await loadData();
    } catch (err) {
      setModalError(err instanceof Error ? err.message : "Failed to adjust class slot");
    } finally {
      setModalSubmitting(false);
    }
  };

  return (
    <div className="space-y-5 pb-8">
      {/* Page Header & Date Switcher */}
      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900">
              Today Staff Workloads
            </h1>
            {response?.dayOfWeek && (
              <span className="inline-flex items-center rounded-full bg-indigo-50 px-2.5 py-0.5 text-xs font-semibold text-indigo-700 border border-indigo-200">
                {response.dayOfWeek}
              </span>
            )}
          </div>
          <p className="text-sm text-slate-500 mt-0.5">
            Staff present/absent status with period-wise assigned slots and free periods for{" "}
            <span className="font-medium text-slate-700">{formatDateDisplay(selectedDate)}</span>.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center rounded-xl border border-border bg-white shadow-xs p-0.5">
            <button
              type="button"
              onClick={() => {
                setSelectedDate((d) => shiftDateByDays(d, -1));
                setPage(1);
              }}
              className="p-2 rounded-lg text-slate-600 hover:bg-slate-100 hover:text-slate-900 transition-colors"
              title="Previous day"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <div className="flex items-center gap-1.5 px-2">
              <Calendar className="h-3.5 w-3.5 text-slate-400" />
              <input
                type="date"
                value={selectedDate}
                onChange={(e) => {
                  if (e.target.value) {
                    setSelectedDate(e.target.value);
                    setPage(1);
                  }
                }}
                className="text-xs font-medium text-slate-700 bg-transparent border-0 focus:outline-none cursor-pointer"
              />
            </div>
            <button
              type="button"
              onClick={() => {
                setSelectedDate((d) => shiftDateByDays(d, 1));
                setPage(1);
              }}
              className="p-2 rounded-lg text-slate-600 hover:bg-slate-100 hover:text-slate-900 transition-colors"
              title="Next day"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>

          {!isToday && (
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                setSelectedDate(todayIST);
                setPage(1);
              }}
            >
              <RotateCcw className="h-3.5 w-3.5 mr-1.5" />
              Today
            </Button>
          )}

          {canEditTodayStaff && isFutureOrToday && periods.length > 0 && (
            <Button
              size="sm"
              onClick={() => openActionModal({ defaultTab: "invigilation" })}
              className="bg-violet-600 text-white hover:bg-violet-700 text-xs"
            >
              <ClipboardList className="h-3.5 w-3.5 mr-1.5" />
              Assign Invigilation
            </Button>
          )}
        </div>
      </div>

      {/* Active Exams Banner (from Examinations DB) */}
      {activeExams.length > 0 && (
        <div className="rounded-2xl border border-sky-200 bg-sky-50/70 px-4 py-2.5 flex flex-wrap items-center gap-2 text-xs text-sky-900">
          <div className="inline-flex items-center gap-1.5 font-semibold text-sky-800">
            <GraduationCap className="h-4 w-4 text-sky-600 shrink-0" />
            <span>Active Exams Today ({activeExams.length}):</span>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {activeExams.map((ex) => {
              const subjectNames = Array.from(
                new Set(
                  ex.papers
                    .map((p) => p.subjectName || p.subjectCode)
                    .filter((v): v is string => Boolean(v)),
                ),
              );
              const meta = [
                ex.yearOfStudy != null ? `Y${ex.yearOfStudy}` : null,
                ex.semester != null ? `S${ex.semester}` : null,
                ex.batch ? `Batch ${ex.batch}` : null,
              ]
                .filter(Boolean)
                .join(" · ");
              return (
                <span
                  key={ex.examId}
                  className="inline-flex items-center gap-1 rounded-full bg-white border border-sky-200 px-2.5 py-0.5 text-[11px] font-medium text-sky-800"
                >
                  <span className="font-semibold">{ex.examName}</span>
                  <span className="text-sky-500">({ex.examCategory || ex.examType})</span>
                  {meta && (
                    <span className="rounded bg-amber-100/80 text-amber-900 px-1.5 py-0.2 text-[10px] font-bold">
                      {meta}
                    </span>
                  )}
                  {subjectNames.length > 0 && (
                    <span className="text-slate-600">• {subjectNames.join(", ")}</span>
                  )}
                </span>
              );
            })}
          </div>
          <span className="text-[11px] text-sky-700 ml-auto">
            Matching batch/year/sem class slots are marked Free (Due to Exam)
          </span>
        </div>
      )}

      {/* KPI Summary Cards */}
      {kpis && (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          <button
            type="button"
            onClick={() => {
              setStatusFilter("all");
              setAvailabilityFilter("all");
              setPage(1);
            }}
            className={cn(
              "text-left rounded-2xl border bg-white p-3.5 transition-all hover:shadow-sm",
              statusFilter === "all" && availabilityFilter === "all"
                ? "border-indigo-300 ring-2 ring-indigo-100"
                : "border-border",
            )}
          >
            <div className="flex items-center justify-between text-xs font-medium text-slate-500">
              <span>Total Staff</span>
              <Users className="h-3.5 w-3.5 text-slate-400" />
            </div>
            <div className="mt-1.5 text-2xl font-bold text-slate-900">{kpis.totalStaff}</div>
            <div className="mt-0.5 text-[11px] text-slate-500">
              {kpis.totalPeriodsCount} periods configured
            </div>
          </button>

          <button
            type="button"
            onClick={() => {
              setStatusFilter((prev) => (prev === "present" ? "all" : "present"));
              setPage(1);
            }}
            className={cn(
              "text-left rounded-2xl border bg-white p-3.5 transition-all hover:shadow-sm",
              statusFilter === "present"
                ? "border-emerald-300 ring-2 ring-emerald-100"
                : "border-border",
            )}
          >
            <div className="flex items-center justify-between text-xs font-medium text-emerald-700">
              <span>Present</span>
              <UserCheck className="h-3.5 w-3.5 text-emerald-500" />
            </div>
            <div className="mt-1.5 text-2xl font-bold text-emerald-700">{kpis.presentCount}</div>
            <div className="mt-0.5 text-[11px] text-slate-500">
              {kpis.lateCount > 0 ? `${kpis.lateCount} late arrival` : "Biometric / on-time"}
            </div>
          </button>

          <button
            type="button"
            onClick={() => {
              setStatusFilter((prev) => (prev === "absent" ? "all" : "absent"));
              setPage(1);
            }}
            className={cn(
              "text-left rounded-2xl border bg-white p-3.5 transition-all hover:shadow-sm",
              statusFilter === "absent"
                ? "border-rose-300 ring-2 ring-rose-100"
                : "border-border",
            )}
          >
            <div className="flex items-center justify-between text-xs font-medium text-rose-700">
              <span>Absent</span>
              <AlertCircle className="h-3.5 w-3.5 text-rose-500" />
            </div>
            <div className="mt-1.5 text-2xl font-bold text-rose-700">{kpis.absentCount}</div>
            <div className="mt-0.5 text-[11px] text-slate-500">No biometric punch</div>
          </button>

          <button
            type="button"
            onClick={() => {
              setStatusFilter((prev) => (prev === "leave" ? "all" : "leave"));
              setPage(1);
            }}
            className={cn(
              "text-left rounded-2xl border bg-white p-3.5 transition-all hover:shadow-sm",
              statusFilter === "leave" || statusFilter === "od" || statusFilter === "permission"
                ? "border-blue-300 ring-2 ring-blue-100"
                : "border-border",
            )}
          >
            <div className="flex items-center justify-between text-xs font-medium text-blue-700">
              <span>Leave / OD / Perm</span>
              <Clock className="h-3.5 w-3.5 text-blue-500" />
            </div>
            <div className="mt-1.5 text-2xl font-bold text-blue-700">
              {kpis.leaveCount + kpis.odCount + kpis.permissionCount}
            </div>
            <div className="mt-0.5 text-[11px] text-slate-500">
              {kpis.leaveCount}L · {kpis.odCount} OD · {kpis.permissionCount}P
            </div>
          </button>

          <button
            type="button"
            onClick={() => {
              setAvailabilityFilter((prev) =>
                prev === "has_classes" ? "all" : "has_classes",
              );
              setPage(1);
            }}
            className={cn(
              "text-left rounded-2xl border bg-white p-3.5 transition-all hover:shadow-sm",
              availabilityFilter === "has_classes"
                ? "border-indigo-300 ring-2 ring-indigo-100"
                : "border-border",
            )}
          >
            <div className="flex items-center justify-between text-xs font-medium text-indigo-700">
              <span>With Classes</span>
              <BookOpen className="h-3.5 w-3.5 text-indigo-500" />
            </div>
            <div className="mt-1.5 text-2xl font-bold text-indigo-700">
              {kpis.withSlotsCount}
            </div>
            <div className="mt-0.5 text-[11px] text-slate-500">
              {kpis.totalBusySlots} busy period-slots
            </div>
          </button>

          <button
            type="button"
            onClick={() => {
              setAvailabilityFilter((prev) =>
                prev === "has_free_periods" ? "all" : "has_free_periods",
              );
              setPage(1);
            }}
            className={cn(
              "text-left rounded-2xl border bg-white p-3.5 transition-all hover:shadow-sm",
              availabilityFilter === "has_free_periods" || availabilityFilter === "free_all_day"
                ? "border-teal-300 ring-2 ring-teal-100"
                : "border-border",
            )}
          >
            <div className="flex items-center justify-between text-xs font-medium text-teal-700">
              <span>Free Slots</span>
              <Sparkles className="h-3.5 w-3.5 text-teal-500" />
            </div>
            <div className="mt-1.5 text-2xl font-bold text-teal-700">
              {kpis.totalFreeSlots}
            </div>
            <div className="mt-0.5 text-[11px] text-slate-500">
              {kpis.freeAllDayCount} staff free all day
            </div>
          </button>
        </div>
      )}

      {/* Filter Toolbar */}
      <Card className="p-2.5">
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 lg:flex lg:items-center gap-2">
          <div className="relative w-full lg:flex-1 lg:min-w-0">
            <Search className="h-3.5 w-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchDraft}
              onChange={(e) => setSearchDraft(e.target.value)}
              placeholder="Search staff, code, subject..."
              className="h-9 w-full pl-8 pr-7 text-xs rounded-xl border border-border bg-slate-50/70 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-400"
            />
            {searchDraft && (
              <button
                type="button"
                onClick={() => setSearchDraft("")}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          {filterOptions?.colleges && filterOptions.colleges.length > 1 && (
            <div className="w-full lg:flex-1 lg:min-w-0">
              <select
                value={collegeFilter}
                onChange={(e) => {
                  setCollegeFilter(e.target.value);
                  setPage(1);
                }}
                className="h-9 w-full text-xs rounded-xl border border-border bg-white px-2.5 text-slate-700 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
              >
                <option value="all">All Colleges</option>
                {filterOptions.colleges.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
          )}

          {filterOptions?.divisions && filterOptions.divisions.length > 0 && (
            <div className="w-full lg:flex-1 lg:min-w-0">
              <MultiSelectDropdown
                label="Divisions"
                allLabel="All Divisions"
                options={filterOptions.divisions}
                selected={divisionFilters}
                onChange={(next) => {
                  setDivisionFilters(next);
                  setPage(1);
                }}
              />
            </div>
          )}

          <div className="w-full lg:flex-1 lg:min-w-0">
            <MultiSelectDropdown
              label="Departments"
              allLabel="All Departments"
              options={filterOptions?.departments ?? []}
              selected={deptFilters}
              onChange={(next) => {
                setDeptFilters(next);
                setPage(1);
              }}
            />
          </div>

          {filterOptions?.designations && filterOptions.designations.length > 0 && (
            <div className="w-full lg:flex-1 lg:min-w-0">
              <select
                value={designationFilter}
                onChange={(e) => {
                  setDesignationFilter(e.target.value);
                  setPage(1);
                }}
                className="h-9 w-full text-xs rounded-xl border border-border bg-white px-2.5 text-slate-700 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
              >
                <option value="all">All Designations</option>
                {filterOptions.designations.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="w-full lg:flex-1 lg:min-w-0">
            <select
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value);
                setPage(1);
              }}
              className="h-9 w-full text-xs rounded-xl border border-border bg-white px-2.5 text-slate-700 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
            >
              <option value="all">All Attendance</option>
              <option value="present">Present (incl. Late)</option>
              <option value="late">Late Only</option>
              <option value="absent">Absent</option>
              <option value="leave">Leave</option>
              <option value="od">On Duty (OD)</option>
              <option value="permission">Permission</option>
            </select>
          </div>

          {periods.length > 0 && (
            <div className="w-full lg:flex-1 lg:min-w-0">
              <select
                value={freeInPeriodFilter}
                onChange={(e) => {
                  setFreeInPeriodFilter(e.target.value);
                  setPage(1);
                }}
                className="h-9 w-full text-xs rounded-xl border border-teal-200 bg-teal-50/50 px-2.5 text-teal-800 font-medium focus:outline-none focus:ring-2 focus:ring-teal-500/20"
              >
                <option value="all">Free in Period: Any</option>
                {periods.map((p) => (
                  <option key={p.key} value={p.key}>
                    Free in {p.label}
                    {p.startTime ? ` (${p.startTime})` : ""}
                  </option>
                ))}
              </select>
            </div>
          )}

          {hasActiveFilters && (
            <Button variant="ghost" size="sm" onClick={clearFilters} className="h-9 shrink-0 text-xs px-2.5">
              <X className="h-3.5 w-3.5 mr-1" />
              Clear
            </Button>
          )}
        </div>
      </Card>

      {/* Main Content */}
      {loading && !response ? (
        <TodayStaffSkeleton />
      ) : error ? (
        <Card className="p-8 text-center">
          <AlertCircle className="h-8 w-8 text-rose-500 mx-auto mb-2" />
          <p className="text-sm font-semibold text-slate-900">{error}</p>
          <Button variant="secondary" size="sm" onClick={() => void loadData()} className="mt-3">
            Retry
          </Button>
        </Card>
      ) : staffList.length === 0 ? (
        <Card className="p-10 text-center">
          <Users className="h-9 w-9 text-slate-300 mx-auto mb-2" />
          <p className="text-sm font-semibold text-slate-700">No staff found</p>
          <p className="text-xs text-slate-500 mt-1">
            Try adjusting your search or filter criteria.
          </p>
          {hasActiveFilters && (
            <Button variant="secondary" size="sm" onClick={clearFilters} className="mt-3">
              Clear Filters
            </Button>
          )}
        </Card>
      ) : (
        <>
          {/* Desktop / Tablet Matrix Table — Single-Eye View */}
          <Card className={cn("hidden md:block overflow-hidden border-2 border-slate-300 shadow-sm transition-opacity", loading && "opacity-60 pointer-events-none")}>
            <div className="overflow-x-auto">
              <table className="w-full table-fixed border-collapse text-left">
                <thead>
                  <tr className="border-b-2 border-slate-300 text-[10px] font-semibold uppercase tracking-wider text-slate-700">
                    <th className="w-[215px] bg-slate-100 px-2.5 py-2.5 border-r-2 border-slate-300">
                      Staff · Status · Periods
                    </th>
                    {periods.length === 0 ? (
                      <th className="px-4 py-2.5 text-center bg-slate-50">Schedule</th>
                    ) : (
                      periods.map((p, pIdx) => (
                        <th
                          key={p.key}
                          className={cn(
                            "px-1 py-2 border-r border-slate-300 last:border-r-0 text-center",
                            freeInPeriodFilter === p.key
                              ? "bg-teal-100/80 text-teal-900"
                              : pIdx % 2 === 0
                                ? "bg-slate-50"
                                : "bg-slate-100/80",
                          )}
                        >
                          <div className="font-bold text-[11px] text-slate-800 truncate">
                            {p.shortLabel}
                          </div>
                          {(p.startTime || p.endTime) && (
                            <div className="text-[9px] font-normal text-slate-500 truncate">
                              {p.startTime ?? ""}
                              {p.endTime ? `–${p.endTime}` : ""}
                            </div>
                          )}
                        </th>
                      ))
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-300 text-xs">
                  {staffList.map((staff, rowIdx) => {
                    const available = isStaffAvailableOnCampus(staff.todayAttendance.status);
                    const isAbsentOrLeave =
                      staff.todayAttendance.status === "absent" ||
                      staff.todayAttendance.status === "leave";
                    return (
                      <tr
                        key={staff.hrmsEmployeeId}
                        className={cn(
                          "transition-colors group",
                          attendanceRowClass(staff.todayAttendance.status, rowIdx),
                        )}
                      >
                        {/* Single Combined Staff + Attendance + Busy/Free Column */}
                        <td
                          className={cn(
                            "px-2.5 py-2 border-r-2 border-slate-300 align-top transition-colors",
                            attendanceStaffCellAccent(staff.todayAttendance.status),
                          )}
                        >
                          <div className="space-y-1.5">
                            <button
                              type="button"
                              onClick={() => setSelectedStaffId(staff.hrmsEmployeeId)}
                              className="flex items-start gap-2 text-left w-full"
                            >
                              <FacultyAvatar
                                name={staff.name}
                                photo={staff.profilePhoto}
                                hrmsEmployeeId={staff.hrmsEmployeeId}
                                size="xs"
                              />
                              <div className="min-w-0 flex-1">
                                <div className="font-semibold text-[11px] text-slate-900 truncate group-hover:text-indigo-700 transition-colors leading-tight">
                                  {staff.name}
                                </div>
                                <div className="text-[10px] text-slate-500 truncate leading-tight mt-0.5">
                                  {staff.code} · {staff.department}
                                </div>
                              </div>
                            </button>

                            <div className="flex flex-wrap items-center gap-1">
                              <span
                                className={cn(
                                  "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold leading-none",
                                  attendanceBadgeClass(staff.todayAttendance.status),
                                )}
                              >
                                <span
                                  className={cn(
                                    "h-1.5 w-1.5 rounded-full",
                                    staff.todayAttendance.status === "present"
                                      ? "bg-emerald-600"
                                      : staff.todayAttendance.status === "late"
                                        ? "bg-amber-600"
                                        : staff.todayAttendance.status === "leave"
                                          ? "bg-blue-600"
                                          : staff.todayAttendance.status === "od"
                                            ? "bg-indigo-600"
                                            : staff.todayAttendance.status === "permission"
                                              ? "bg-violet-600"
                                              : "bg-rose-600",
                                  )}
                                />
                                {staff.todayAttendance.displayStatus}
                              </span>
                              {staff.todayAttendance.checkInTime && (
                                <span className="inline-flex items-center gap-0.5 text-[10px] text-slate-500">
                                  <Fingerprint className="h-2.5 w-2.5 text-slate-400 shrink-0" />
                                  {staff.todayAttendance.checkInTime}
                                </span>
                              )}
                            </div>

                            {staff.totalPeriods > 0 && (
                              <div className="flex flex-wrap items-center gap-1">
                                <span className="inline-flex items-center rounded bg-indigo-50 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-700 border border-indigo-200/70 leading-none">
                                  {staff.busyPeriodsCount}/{staff.totalPeriods} Busy
                                </span>
                                <span
                                  className={cn(
                                    "inline-flex items-center rounded px-1.5 py-0.5 text-[10px] font-semibold border leading-none",
                                    staff.freePeriodsCount > 0
                                      ? available
                                        ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                                        : "bg-slate-100 text-slate-600 border-slate-200"
                                      : "bg-slate-50 text-slate-500 border-slate-200",
                                  )}
                                >
                                  {staff.freePeriodsCount} Free
                                </span>
                              </div>
                            )}
                          </div>
                        </td>

                        {/* Period-wise Cells */}
                        {periods.length === 0 ? (
                          <td className="px-4 py-3 text-center text-slate-400">
                            No periods scheduled for {response?.dayOfWeek}
                          </td>
                        ) : (
                          periods.map((p, pIdx) => {
                            const slots = staff.periodSlots[p.key] ?? [];
                            const colStripe =
                              freeInPeriodFilter === p.key
                                ? "bg-teal-50/45"
                                : pIdx % 2 === 1 && available
                                  ? "bg-slate-50/35"
                                  : "";

                            if (slots.length === 0) {
                              const emptyLabel = available
                                ? "Free"
                                : staff.todayAttendance.status === "leave"
                                  ? "On Leave"
                                  : staff.todayAttendance.status === "od"
                                    ? "On Duty"
                                    : "Absent";
                              const canAssignCell =
                                available && canEditTodayStaff && isFutureOrToday;
                              return (
                                <td
                                  key={p.key}
                                  className={cn(
                                    "p-0 border-r border-slate-300 last:border-r-0 text-center align-middle",
                                    freeInPeriodFilter === p.key && available
                                      ? "bg-teal-50/60"
                                      : available
                                        ? "bg-emerald-50/30"
                                        : colStripe,
                                  )}
                                >
                                  <button
                                    type="button"
                                    disabled={!canAssignCell}
                                    onClick={() =>
                                      openActionModal({
                                        staff,
                                        period: p,
                                        slot: null,
                                        defaultTab: "invigilation",
                                      })
                                    }
                                    title={
                                      canAssignCell
                                        ? "Click to assign invigilation"
                                        : !available
                                          ? `Staff is ${emptyLabel} — cannot assign`
                                          : undefined
                                    }
                                    className={cn(
                                      "w-full h-full min-h-[54px] flex items-center justify-center px-1.5 py-1 text-[11px] font-medium transition-colors",
                                      available
                                        ? "text-emerald-700/85 hover:bg-emerald-100/50"
                                        : staff.todayAttendance.status === "leave"
                                          ? "text-blue-500/80"
                                          : staff.todayAttendance.status === "od"
                                            ? "text-indigo-500/80"
                                            : "text-rose-500/80",
                                      canAssignCell ? "cursor-pointer" : "cursor-default",
                                    )}
                                  >
                                    {emptyLabel}
                                  </button>
                                </td>
                              );
                            }

                            const isSingleSlot = slots.length === 1;
                            const singleSlot = isSingleSlot ? slots[0] : null;
                            const singleTdBg = singleSlot
                              ? singleSlot.isInvigilation
                                ? "bg-violet-50/85 hover:bg-violet-100/70"
                                : singleSlot.isExamFree
                                  ? "bg-sky-50/80 hover:bg-sky-100/70"
                                  : singleSlot.isAdjustedOut
                                    ? "bg-teal-50/80 hover:bg-teal-100/70"
                                    : isAbsentOrLeave
                                      ? "bg-rose-100/70 hover:bg-rose-100"
                                      : singleSlot.isAdjustedIn
                                        ? "bg-amber-50/80 hover:bg-amber-100/70"
                                        : singleSlot.isPosted
                                          ? "bg-emerald-50/65 hover:bg-emerald-100/60"
                                          : "bg-indigo-50/55 hover:bg-indigo-100/60"
                              : colStripe;

                            return (
                              <td
                                key={p.key}
                                className={cn(
                                  "border-r border-slate-300 last:border-r-0 align-top transition-colors",
                                  isSingleSlot ? cn("p-0", singleTdBg) : cn("p-0.5", colStripe),
                                )}
                              >
                                <div className={cn(isSingleSlot ? "h-full" : "space-y-0.5")}>
                                  {slots.map((slot, sIdx) => {
                                    const ctx = formatSlotContext(slot);
                                    const cardShapeClass = isSingleSlot
                                      ? "w-full h-full min-h-[54px] p-1.5 text-left transition-colors"
                                      : "w-full rounded border p-1 text-left transition-colors";

                                    if (slot.isInvigilation) {
                                      return (
                                        <button
                                          key={`${p.key}-inv-${slot.invigilationId ?? sIdx}`}
                                          type="button"
                                          disabled={!canEditTodayStaff || !isFutureOrToday}
                                          onClick={() =>
                                            openActionModal({
                                              staff,
                                              period: p,
                                              slot,
                                              defaultTab: "invigilation",
                                            })
                                          }
                                          title={`Invigilation: ${slot.invigilationExamName || slot.subjectName}${slot.roomLabel ? ` · Room ${slot.roomLabel}` : ""}`}
                                          className={cn(
                                            cardShapeClass,
                                            !isSingleSlot && "border-violet-300 bg-violet-50/90 hover:bg-violet-100/80",
                                          )}
                                        >
                                          <div className="flex items-center justify-between gap-0.5">
                                            <span className="font-bold text-[10px] text-violet-800 truncate">
                                              Invigilation
                                            </span>
                                            <ClipboardList className="h-2.5 w-2.5 text-violet-600 shrink-0" />
                                          </div>
                                          <div className="text-[9px] font-medium text-violet-700 truncate leading-tight mt-0.5">
                                            {slot.invigilationExamName || slot.subjectName}
                                          </div>
                                          {slot.roomLabel && (
                                            <div className="text-[9px] text-violet-600 truncate leading-tight">
                                              Rm: {slot.roomLabel}
                                            </div>
                                          )}
                                        </button>
                                      );
                                    }

                                    if (slot.isExamFree) {
                                      return (
                                        <button
                                          key={`${p.key}-exam-${slot.id ?? sIdx}`}
                                          type="button"
                                          disabled={!canEditTodayStaff || !isFutureOrToday}
                                          onClick={() =>
                                            openActionModal({
                                              staff,
                                              period: p,
                                              slot,
                                              defaultTab: "invigilation",
                                            })
                                          }
                                          title={`Due to Exam: ${slot.examFreeInfo?.examName || "Active Exam"}${slot.examFreeInfo?.subjectCode ? ` (${slot.examFreeInfo.subjectCode})` : ""} — ${slot.subjectCode || slot.subjectName}${ctx ? ` (${ctx})` : ""}`}
                                          className={cn(
                                            cardShapeClass,
                                            !isSingleSlot && "border-sky-300 bg-sky-50/85 hover:bg-sky-100/80",
                                          )}
                                        >
                                          <div className="flex items-center justify-between gap-0.5">
                                            <span className="font-bold text-[10px] text-sky-800 truncate">
                                              Free (Exam)
                                            </span>
                                            <GraduationCap className="h-2.5 w-2.5 text-sky-600 shrink-0" />
                                          </div>
                                          <div className="text-[9px] font-medium text-sky-700 truncate leading-tight mt-0.5">
                                            {slot.examFreeInfo?.examName || "Exam"}
                                            {slot.examFreeInfo?.subjectName ||
                                            slot.subjectName ||
                                            slot.examFreeInfo?.subjectCode ||
                                            slot.subjectCode
                                              ? ` · ${slot.examFreeInfo?.subjectName || slot.subjectName || slot.examFreeInfo?.subjectCode || slot.subjectCode}`
                                              : ""}
                                          </div>
                                          <SlotMetaBadges slot={slot} tone="exam" />
                                        </button>
                                      );
                                    }

                                    if (slot.isAdjustedOut) {
                                      return (
                                        <button
                                          key={`${p.key}-adj-out-${slot.id ?? sIdx}`}
                                          type="button"
                                          onClick={() =>
                                            openActionModal({
                                              staff,
                                              period: p,
                                              slot,
                                              defaultTab: "adjust",
                                            })
                                          }
                                          title={`Class adjusted to ${slot.adjustedToFacultyName || "Replacement Faculty"} — Click for full details`}
                                          className={cn(
                                            cardShapeClass,
                                            "cursor-pointer",
                                            !isSingleSlot && "border-teal-300 bg-teal-50/90 hover:bg-teal-100/80",
                                          )}
                                        >
                                          <div className="flex items-center justify-between gap-0.5">
                                            <span className="font-semibold text-[10px] text-slate-800 truncate">
                                              {slot.subjectName || slot.subjectCode}
                                            </span>
                                            <span className="inline-flex items-center gap-0.5 rounded bg-teal-200/80 px-1 py-0.2 text-[8px] font-bold text-teal-900 shrink-0">
                                              Given
                                            </span>
                                          </div>
                                          <SlotMetaBadges slot={slot} tone="default" />
                                        </button>
                                      );
                                    }

                                    return (
                                      <button
                                        key={`${p.key}-${slot.id ?? sIdx}`}
                                        type="button"
                                        onClick={() =>
                                          openActionModal({
                                            staff,
                                            period: p,
                                            slot,
                                            defaultTab: "adjust",
                                          })
                                        }
                                        title={`${slot.subjectName}${slot.subjectCode ? ` (${slot.subjectCode})` : ""}${ctx ? ` — ${ctx}` : ""}${slot.roomLabel ? ` · Room ${slot.roomLabel}` : ""}${slot.isAdjustedIn && slot.adjustedFromFacultyName ? ` • Covered for ${slot.adjustedFromFacultyName}` : ""}${isAbsentOrLeave ? " • Not Adjusted (Click for details / assign)" : " (Click for details)"}`}
                                        className={cn(
                                          cardShapeClass,
                                          "cursor-pointer",
                                          !isSingleSlot &&
                                            (isAbsentOrLeave
                                              ? "bg-rose-100/75 border-rose-300 hover:bg-rose-100"
                                              : slot.isAdjustedIn
                                                ? "bg-amber-50/85 border-amber-300 hover:bg-amber-100/70"
                                                : slot.isPosted
                                                  ? "bg-emerald-50/75 border-emerald-200 hover:bg-emerald-100/60"
                                                  : "bg-indigo-50/65 border-indigo-200 hover:bg-indigo-100/60"),
                                        )}
                                      >
                                        <div className="flex items-center justify-between gap-0.5">
                                          <span
                                            className={cn(
                                              "font-semibold text-[10px] truncate",
                                              isAbsentOrLeave ? "text-rose-900" : "text-slate-800",
                                            )}
                                          >
                                            {slot.subjectName || slot.subjectCode}
                                          </span>
                                          {isAbsentOrLeave ? (
                                            <span className="inline-flex items-center rounded bg-rose-200/80 px-1 py-0.2 text-[8px] font-bold text-rose-900 shrink-0">
                                              Not Adjusted
                                            </span>
                                          ) : slot.isAdjustedIn ? (
                                            <span className="inline-flex items-center rounded bg-amber-200/80 px-1 py-0.2 text-[8px] font-bold text-amber-900 shrink-0">
                                              Taken
                                            </span>
                                          ) : slot.isPosted ? (
                                            <CheckCircle2
                                              className="h-2.5 w-2.5 text-emerald-600 shrink-0"
                                              aria-label="Attendance posted"
                                            />
                                          ) : (
                                            <span
                                              className="h-1.5 w-1.5 rounded-full bg-indigo-400 shrink-0"
                                              title="Scheduled"
                                            />
                                          )}
                                        </div>
                                        <SlotMetaBadges
                                          slot={slot}
                                          tone={isAbsentOrLeave ? "absent" : "default"}
                                        />
                                        {slot.roomLabel && (
                                          <div className="text-[9px] text-slate-500 truncate leading-tight mt-0.5">
                                            {slot.roomLabel}
                                          </div>
                                        )}
                                      </button>
                                    );
                                  })}
                                </div>
                              </td>
                            );
                          })
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </Card>

          {/* Mobile Cards View */}
          <div className="md:hidden space-y-3">
            {staffList.map((staff) => {
              const available = isStaffAvailableOnCampus(staff.todayAttendance.status);
              return (
                <Card key={staff.hrmsEmployeeId} className="p-3.5 space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => setSelectedStaffId(staff.hrmsEmployeeId)}
                      className="flex items-center gap-2.5 text-left min-w-0"
                    >
                      <FacultyAvatar
                        name={staff.name}
                        photo={staff.profilePhoto}
                        hrmsEmployeeId={staff.hrmsEmployeeId}
                        size="sm"
                      />
                      <div className="min-w-0">
                        <div className="font-semibold text-sm text-slate-900 truncate">
                          {staff.name}
                        </div>
                        <div className="text-[11px] text-slate-500 truncate">
                          {staff.code} · {staff.department}
                        </div>
                      </div>
                    </button>
                    <span
                      className={cn(
                        "inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-semibold shrink-0",
                        attendanceBadgeClass(staff.todayAttendance.status),
                      )}
                    >
                      {staff.todayAttendance.displayStatus}
                    </span>
                  </div>

                  <div className="flex items-center justify-between text-xs bg-slate-50 rounded-xl px-3 py-2">
                    <div className="font-medium text-slate-700">
                      Busy: <span className="font-bold text-indigo-700">{staff.busyPeriodsCount}</span> /{" "}
                      {staff.totalPeriods}
                    </div>
                    <div className="font-medium text-slate-700">
                      Free:{" "}
                      <span
                        className={cn(
                          "font-bold",
                          available ? "text-emerald-700" : "text-slate-500",
                        )}
                      >
                        {staff.freePeriodsCount}
                      </span>
                    </div>
                  </div>

                  {periods.length > 0 && (
                    <div className="grid grid-cols-2 gap-1.5">
                      {periods.map((p) => {
                        const slots = staff.periodSlots[p.key] ?? [];
                        return (
                          <div
                            key={p.key}
                            className={cn(
                              "rounded-lg border p-2 text-[11px]",
                              slots.length > 0
                                ? "bg-indigo-50/40 border-indigo-200/80"
                                : available
                                  ? "bg-emerald-50/50 border-emerald-200/70"
                                  : "bg-slate-50 border-slate-200/60",
                            )}
                          >
                            <div className="flex items-center justify-between text-[10px] font-semibold text-slate-500 mb-0.5">
                              <span>{p.shortLabel}</span>
                              {p.startTime && <span>{p.startTime}</span>}
                            </div>
                            {slots.length === 0 ? (
                              <span
                                className={cn(
                                  "font-medium",
                                  available ? "text-emerald-700" : "text-slate-400",
                                )}
                              >
                                Free
                              </span>
                            ) : (
                              slots.map((s, idx) => (
                                <div key={idx} className="truncate">
                                  <div className="font-semibold text-slate-800 truncate">
                                    {s.subjectCode || s.subjectName}
                                  </div>
                                  {formatSlotContext(s) && (
                                    <div className="text-[10px] text-indigo-700 truncate">
                                      {formatSlotContext(s)}
                                    </div>
                                  )}
                                </div>
                              ))
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </Card>
              );
            })}
          </div>

          {/* Pagination */}
          {pagination && (
            <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-1 text-xs text-slate-500">
              <div>
                Showing{" "}
                <span className="font-semibold text-slate-700">
                  {pagination.total === 0 ? 0 : (pagination.page - 1) * pagination.pageSize + 1}
                </span>{" "}
                –{" "}
                <span className="font-semibold text-slate-700">
                  {Math.min(pagination.page * pagination.pageSize, pagination.total)}
                </span>{" "}
                of <span className="font-semibold text-slate-700">{pagination.total}</span> staff
              </div>

              <div className="flex items-center gap-2">
                <select
                  value={pageSize}
                  onChange={(e) => {
                    setPageSize(Number(e.target.value));
                    setPage(1);
                  }}
                  className="rounded-lg border border-border bg-white px-2 py-1 text-xs text-slate-700"
                >
                  <option value={25}>25 / page</option>
                  <option value={50}>50 / page</option>
                  <option value={100}>100 / page</option>
                </select>

                <Button
                  variant="secondary"
                  size="sm"
                  disabled={!pagination.hasPrev}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                </Button>
                <span className="px-2 font-medium text-slate-700">
                  Page {pagination.page} of {pagination.totalPages}
                </span>
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={!pagination.hasNext}
                  onClick={() => setPage((p) => p + 1)}
                >
                  <ChevronRight className="h-3.5 w-3.5" />
                </Button>
              </div>
            </div>
          )}
        </>
      )}

      {selectedStaffId && (
        <StaffProfileModal
          identifier={selectedStaffId}
          isOpen={Boolean(selectedStaffId)}
          onClose={() => setSelectedStaffId(null)}
          selectedDate={selectedDate}
        />
      )}

      {/* Slot Adjustment & Invigilation Assignment Modal */}
      {actionModalOpen && (
        <Modal
          onClose={() => setActionModalOpen(false)}
          title="Invigilation & Slot Adjustment"
        >
          <div className="space-y-4">
            <div className="flex items-center gap-1.5 rounded-xl bg-slate-100 p-1">
              <button
                type="button"
                onClick={() => setActionTab("invigilation")}
                className={cn(
                  "flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-semibold transition-colors",
                  actionTab === "invigilation"
                    ? "bg-white text-violet-700 shadow-xs"
                    : "text-slate-600 hover:text-slate-900",
                )}
              >
                <ClipboardList className="h-3.5 w-3.5" />
                Assign Invigilation
              </button>
              {modalTargetSlot && !modalTargetSlot.isInvigilation && !modalTargetSlot.isExamFree && (
                <button
                  type="button"
                  onClick={() => setActionTab("adjust")}
                  className={cn(
                    "flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-semibold transition-colors",
                    actionTab === "adjust"
                      ? "bg-white text-indigo-700 shadow-xs"
                      : "text-slate-600 hover:text-slate-900",
                  )}
                >
                  <ArrowRightLeft className="h-3.5 w-3.5" />
                  Adjust / Reassign Class
                </button>
              )}
            </div>

            {modalError && (
              <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
                {modalError}
              </div>
            )}

            {actionTab === "invigilation" ? (
              <div className="space-y-3">
                {/* Searchable Staff Picker */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <label className="text-xs font-semibold text-slate-700">
                      Search &amp; Select Faculty
                    </label>
                    {modalStaffId && (
                      <span className="text-[11px] font-semibold text-violet-700 truncate max-w-[230px]">
                        Selected:{" "}
                        {(response?.data ?? []).find((s) => s.hrmsEmployeeId === modalStaffId)?.name}
                      </span>
                    )}
                  </div>
                  <div className="relative">
                    <Search className="h-3.5 w-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={modalInvigStaffSearch}
                      onChange={(e) => setModalInvigStaffSearch(e.target.value)}
                      placeholder="Search faculty name, code, department..."
                      className="w-full rounded-xl border border-border bg-slate-50/70 pl-8 pr-7 py-2 text-xs text-slate-800 focus:bg-white focus:outline-none focus:ring-2 focus:ring-violet-500/20"
                    />
                    {modalInvigStaffSearch && (
                      <button
                        type="button"
                        onClick={() => setModalInvigStaffSearch("")}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>

                  <div className="max-h-36 overflow-y-auto rounded-xl border border-border divide-y divide-slate-100 bg-white">
                    {(() => {
                      const q = modalInvigStaffSearch.trim().toLowerCase();
                      const list = (response?.data ?? [])
                        .filter((s) => isStaffAvailableOnCampus(s.todayAttendance.status))
                        .filter((s) => {
                          if (!q) return true;
                          return (
                            s.name.toLowerCase().includes(q) ||
                            s.code.toLowerCase().includes(q) ||
                            s.department.toLowerCase().includes(q)
                          );
                        })
                        .sort((a, b) => {
                          const aSel = a.hrmsEmployeeId === modalStaffId ? 0 : 1;
                          const bSel = b.hrmsEmployeeId === modalStaffId ? 0 : 1;
                          if (aSel !== bSel) return aSel - bSel;
                          const aAvail = isStaffAvailableOnCampus(a.todayAttendance.status) ? 0 : 1;
                          const bAvail = isStaffAvailableOnCampus(b.todayAttendance.status) ? 0 : 1;
                          if (aAvail !== bAvail) return aAvail - bAvail;
                          return a.name.localeCompare(b.name);
                        });

                      if (list.length === 0) {
                        return (
                          <div className="p-3 text-center text-xs text-slate-400">
                            No faculty match your search.
                          </div>
                        );
                      }

                      return list.slice(0, 50).map((s) => {
                        const isSel = modalStaffId === s.hrmsEmployeeId;
                        return (
                          <button
                            key={s.hrmsEmployeeId}
                            type="button"
                            onClick={() => {
                              setModalStaffId(s.hrmsEmployeeId);
                              setModalInvigReplaceHrmsId("");
                            }}
                            className={cn(
                              "w-full flex items-center justify-between gap-2 px-3 py-1.5 text-left text-xs transition-colors",
                              isSel
                                ? "bg-violet-50 text-violet-950"
                                : "hover:bg-slate-50 text-slate-800",
                            )}
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <FacultyAvatar
                                name={s.name}
                                photo={s.profilePhoto}
                                hrmsEmployeeId={s.hrmsEmployeeId}
                                size="xs"
                              />
                              <div className="min-w-0">
                                <div className="font-semibold truncate">{s.name}</div>
                                <div className="text-[10px] text-slate-500 truncate">
                                  {s.code} · {s.department}
                                </div>
                              </div>
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0">
                              <span
                                className={cn(
                                  "rounded-full border px-1.5 py-0.5 text-[9px] font-semibold",
                                  attendanceBadgeClass(s.todayAttendance.status),
                                )}
                              >
                                {s.todayAttendance.displayStatus}
                              </span>
                              <span className="rounded bg-emerald-50 text-emerald-700 px-1.5 py-0.5 text-[9px] font-semibold">
                                {s.freePeriodsCount} Free
                              </span>
                              {isSel && <Check className="h-3.5 w-3.5 text-violet-600" />}
                            </div>
                          </button>
                        );
                      });
                    })()}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Select Period Slots
                  </label>
                  <div className="grid grid-cols-3 sm:grid-cols-4 gap-1.5">
                    {periods.map((p) => {
                      const checked = modalSelectedPeriodKeys.includes(p.key);
                      const invigStaff = (response?.data ?? []).find(
                        (s) => s.hrmsEmployeeId === modalStaffId,
                      );
                      const hasActiveClass = (invigStaff?.periodSlots[p.key] ?? []).some(
                        (s) => !s.isInvigilation && !s.isExamFree && !s.isAdjustedOut,
                      );
                      return (
                        <button
                          key={p.key}
                          type="button"
                          onClick={() =>
                            setModalSelectedPeriodKeys((prev) =>
                              prev.includes(p.key)
                                ? prev.filter((k) => k !== p.key)
                                : [...prev, p.key],
                            )
                          }
                          className={cn(
                            "rounded-lg border px-2 py-1.5 text-left text-[11px] transition-colors",
                            checked
                              ? "border-violet-400 bg-violet-50 text-violet-800 font-semibold"
                              : "border-border bg-white text-slate-600 hover:bg-slate-50",
                          )}
                        >
                          <div className="flex items-center justify-between gap-1">
                            <span>{p.shortLabel}</span>
                            {hasActiveClass && (
                              <span className="rounded bg-amber-100 text-amber-800 px-1 py-0.2 text-[8px] font-bold">
                                Class
                              </span>
                            )}
                          </div>
                          {p.startTime && (
                            <div className="text-[9px] text-slate-400">{p.startTime}</div>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Active Class Conflict + Optional Adjustment Picker */}
                {(() => {
                  const invigStaff = (response?.data ?? []).find(
                    (s) => s.hrmsEmployeeId === modalStaffId,
                  );
                  if (!invigStaff || modalSelectedPeriodKeys.length === 0) return null;
                  const conflicts: Array<{ period: TodayStaffPeriodColumn; slot: StaffSlotDetail }> = [];
                  for (const pKey of modalSelectedPeriodKeys) {
                    const pObj = periods.find((p) => p.key === pKey);
                    if (!pObj) continue;
                    const active = (invigStaff.periodSlots[pKey] ?? []).filter(
                      (s) => !s.isInvigilation && !s.isExamFree && !s.isAdjustedOut,
                    );
                    for (const sl of active) {
                      conflicts.push({ period: pObj, slot: sl });
                    }
                  }
                  if (conflicts.length === 0) return null;

                  const qAdj = modalInvigAdjSearch.trim().toLowerCase();
                  const replCandidates = (response?.data ?? [])
                    .filter((s) => s.hrmsEmployeeId !== modalStaffId)
                    .filter((s) => isStaffAvailableOnCampus(s.todayAttendance.status))
                    .filter((s) => {
                      if (!qAdj) return true;
                      return (
                        s.name.toLowerCase().includes(qAdj) ||
                        s.code.toLowerCase().includes(qAdj) ||
                        s.department.toLowerCase().includes(qAdj)
                      );
                    })
                    .sort((a, b) => {
                      const aFreeAll = modalSelectedPeriodKeys.every((k) =>
                        a.freePeriodKeys.includes(k),
                      )
                        ? 0
                        : 1;
                      const bFreeAll = modalSelectedPeriodKeys.every((k) =>
                        b.freePeriodKeys.includes(k),
                      )
                        ? 0
                        : 1;
                      if (aFreeAll !== bFreeAll) return aFreeAll - bFreeAll;
                      return a.name.localeCompare(b.name);
                    });

                  return (
                    <div className="rounded-xl border border-amber-300 bg-amber-50/70 p-3 space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="text-xs font-bold text-amber-900">
                            Active Class Work in Selected Period(s)
                          </div>
                          <div className="text-[11px] text-amber-800 mt-0.5 space-y-0.5">
                            {conflicts.map((c, idx) => (
                              <div key={idx}>
                                • <span className="font-semibold">{c.period.shortLabel}</span>:{" "}
                                {c.slot.subjectCode || c.slot.subjectName}{" "}
                                {formatSlotContext(c.slot) ? `(${formatSlotContext(c.slot)})` : ""}
                              </div>
                            ))}
                          </div>
                        </div>
                      </div>

                      <div className="space-y-1.5 pt-1 border-t border-amber-200/80">
                        <div className="flex items-center justify-between">
                          <label className="text-[11px] font-semibold text-amber-900">
                            Adjust conflicting class(es) to (Optional):
                          </label>
                          {modalInvigReplaceHrmsId && (
                            <button
                              type="button"
                              onClick={() => setModalInvigReplaceHrmsId("")}
                              className="text-[10px] font-semibold text-rose-700 hover:underline"
                            >
                              Clear Selection
                            </button>
                          )}
                        </div>
                        <div className="relative">
                          <Search className="h-3 w-3 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                          <input
                            type="text"
                            value={modalInvigAdjSearch}
                            onChange={(e) => setModalInvigAdjSearch(e.target.value)}
                            placeholder="Search replacement faculty (free in these periods shown first)..."
                            className="w-full rounded-lg border border-amber-200 bg-white pl-7 pr-2.5 py-1.5 text-[11px] text-slate-800 focus:outline-none focus:ring-2 focus:ring-amber-400/30"
                          />
                        </div>
                        <div className="max-h-28 overflow-y-auto rounded-lg border border-amber-200 bg-white divide-y divide-slate-100">
                          {replCandidates.slice(0, 40).map((s) => {
                            const isSel = modalInvigReplaceHrmsId === s.hrmsEmployeeId;
                            const freeForAll = modalSelectedPeriodKeys.every((k) =>
                              s.freePeriodKeys.includes(k),
                            );
                            return (
                              <button
                                key={s.hrmsEmployeeId}
                                type="button"
                                onClick={() => setModalInvigReplaceHrmsId(s.hrmsEmployeeId)}
                                className={cn(
                                  "w-full flex items-center justify-between gap-2 px-2.5 py-1.5 text-left text-[11px] transition-colors",
                                  isSel ? "bg-amber-100/80 font-semibold" : "hover:bg-slate-50",
                                )}
                              >
                                <span className="truncate">
                                  {s.name}{" "}
                                  <span className="text-slate-400 font-normal">
                                    ({s.department})
                                  </span>
                                </span>
                                <span
                                  className={cn(
                                    "rounded px-1.5 py-0.5 text-[9px] font-semibold shrink-0",
                                    freeForAll
                                      ? "bg-emerald-100 text-emerald-800"
                                      : "bg-slate-100 text-slate-500",
                                  )}
                                >
                                  {freeForAll ? "Free" : "Partial/Busy"}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    </div>
                  );
                })()}

                {activeExams.length > 0 && (
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Exam (from Examinations DB)
                    </label>
                    <select
                      value={modalExamId}
                      onChange={(e) => {
                        const val = e.target.value;
                        setModalExamId(val);
                        const found = activeExams.find((x) => String(x.examId) === val);
                        setModalExamName(found ? found.examName : "");
                      }}
                      className="w-full rounded-xl border border-border bg-white px-3 py-2 text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-violet-500/20"
                    >
                      <option value="">Custom Invigilation Duty</option>
                      {activeExams.map((ex) => (
                        <option key={ex.examId} value={String(ex.examId)}>
                          {ex.examName} ({ex.examCategory || ex.examType})
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Duty / Exam Title
                    </label>
                    <input
                      type="text"
                      value={modalExamName}
                      onChange={(e) => setModalExamName(e.target.value)}
                      placeholder="e.g., Mid-1 Invigilation"
                      className="w-full rounded-xl border border-border bg-white px-3 py-2 text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-violet-500/20"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Room / Hall
                    </label>
                    <input
                      type="text"
                      value={modalRoom}
                      onChange={(e) => setModalRoom(e.target.value)}
                      placeholder="e.g., Hall 204"
                      className="w-full rounded-xl border border-border bg-white px-3 py-2 text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-violet-500/20"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Remarks (Optional)
                  </label>
                  <input
                    type="text"
                    value={modalRemarks}
                    onChange={(e) => setModalRemarks(e.target.value)}
                    placeholder="Additional notes..."
                    className="w-full rounded-xl border border-border bg-white px-3 py-2 text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-violet-500/20"
                  />
                </div>

                {modalTargetSlot?.isInvigilation && modalTargetSlot.invigilationId && (
                  <div className="flex items-center justify-between rounded-xl border border-rose-200 bg-rose-50/70 px-3 py-2">
                    <span className="text-xs text-rose-800 font-medium">
                      Remove existing invigilation in {modalTargetPeriod?.shortLabel}?
                    </span>
                    <Button
                      variant="secondary"
                      size="sm"
                      disabled={modalSubmitting}
                      onClick={() => void handleRemoveInvigilation(modalTargetSlot.invigilationId!)}
                      className="text-rose-700 border-rose-300 hover:bg-rose-100 text-xs"
                    >
                      <Trash2 className="h-3.5 w-3.5 mr-1" />
                      Remove
                    </Button>
                  </div>
                )}

                <div className="flex items-center justify-end gap-2 pt-2">
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => setActionModalOpen(false)}
                  >
                    Cancel
                  </Button>
                  <Button
                    size="sm"
                    disabled={modalSubmitting}
                    onClick={() => void handleSaveInvigilation()}
                    className="bg-violet-600 text-white hover:bg-violet-700"
                  >
                    {modalSubmitting ? "Saving..." : "Save Invigilation"}
                  </Button>
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                {modalTargetSlot && (
                  <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="font-bold text-slate-900 text-sm">
                          {modalTargetSlot.subjectName}
                          {modalTargetSlot.subjectCode ? ` (${modalTargetSlot.subjectCode})` : ""}
                        </div>
                        <div className="text-slate-600 mt-0.5">
                          {modalTargetPeriod?.label}
                          {modalTargetPeriod?.startTime
                            ? ` (${modalTargetPeriod.startTime}${modalTargetPeriod.endTime ? ` – ${modalTargetPeriod.endTime}` : ""})`
                            : ""}
                          {modalTargetSlot.roomLabel ? ` • Room: ${modalTargetSlot.roomLabel}` : ""}
                        </div>
                      </div>
                      {modalTargetSlot.isAdjustedOut ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-teal-100 text-teal-800 border border-teal-300 px-2.5 py-0.5 text-[11px] font-bold shrink-0">
                          <CheckCircle2 className="h-3 w-3" />
                          Adjusted
                        </span>
                      ) : modalTargetSlot.isAdjustedIn ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 text-amber-800 border border-amber-300 px-2.5 py-0.5 text-[11px] font-bold shrink-0">
                          Adjusted (Sub)
                        </span>
                      ) : (
                        <span className="inline-flex items-center rounded-full bg-slate-200/80 text-slate-700 px-2.5 py-0.5 text-[11px] font-semibold shrink-0">
                          Not Adjusted
                        </span>
                      )}
                    </div>

                    <SlotMetaBadges slot={modalTargetSlot} tone="default" />

                    {modalTargetSlot.isAdjustedOut && (
                      <div className="rounded-lg border border-teal-200 bg-teal-50 px-2.5 py-2 text-teal-900 space-y-0.5">
                        <div className="font-semibold">
                          Adjusted To: {modalTargetSlot.adjustedToFacultyName || "Replacement Faculty"}
                          {modalTargetSlot.adjustedToFacultyHrmsId
                            ? ` (${modalTargetSlot.adjustedToFacultyHrmsId})`
                            : ""}
                        </div>
                        {modalTargetSlot.adjustedSubjectCode && (
                          <div className="text-[11px] text-teal-800">
                            Subject: {modalTargetSlot.adjustedSubjectName || modalTargetSlot.adjustedSubjectCode} ({modalTargetSlot.adjustedSubjectCode})
                          </div>
                        )}
                        {modalTargetSlot.adjustmentRemarks && (
                          <div className="text-[11px] text-teal-700">
                            Remarks: {modalTargetSlot.adjustmentRemarks}
                          </div>
                        )}
                      </div>
                    )}

                    {modalTargetSlot.isAdjustedIn && modalTargetSlot.adjustedFromFacultyName && (
                      <div className="rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-2 text-amber-900 font-medium">
                        Covering For: {modalTargetSlot.adjustedFromFacultyName}
                      </div>
                    )}
                  </div>
                )}

                {canEditTodayStaff && isFutureOrToday ? (
                  <>
                    {/* Adjustment Mode Toggle */}
                    <div className="flex items-center gap-1.5 rounded-xl bg-slate-100 p-1">
                      <button
                        type="button"
                        onClick={() => setModalAdjustMode("reassign")}
                        className={cn(
                          "flex-1 rounded-lg py-1.5 text-xs font-semibold transition-colors",
                          modalAdjustMode === "reassign"
                            ? "bg-white text-indigo-700 shadow-xs"
                            : "text-slate-600 hover:text-slate-900",
                        )}
                      >
                        Assign Staff &amp; Subject
                      </button>
                      <button
                        type="button"
                        onClick={() => setModalAdjustMode("free")}
                        className={cn(
                          "flex-1 rounded-lg py-1.5 text-xs font-semibold transition-colors",
                          modalAdjustMode === "free"
                            ? "bg-white text-emerald-700 shadow-xs"
                            : "text-slate-600 hover:text-slate-900",
                        )}
                      >
                        Give Free Slot / Activity
                      </button>
                    </div>

                    {modalAdjustMode === "reassign" ? (
                      <>
                        {/* Searchable Replacement Staff Picker */}
                        <div className="space-y-2">
                          <div className="flex items-center justify-between gap-2">
                            <label className="text-xs font-semibold text-slate-700">
                              Search &amp; Select Staff
                            </label>
                            <button
                              type="button"
                              onClick={() => setModalOnlyPresentFree((v) => !v)}
                              className={cn(
                                "rounded-full border px-2.5 py-0.5 text-[10px] font-semibold transition-colors",
                                modalOnlyPresentFree
                                  ? "border-emerald-300 bg-emerald-50 text-emerald-700"
                                  : "border-slate-200 bg-white text-slate-600",
                              )}
                            >
                              {modalOnlyPresentFree ? "Present & Free Only ✓" : "Showing All Staff"}
                            </button>
                          </div>

                          <div className="relative">
                            <Search className="h-3.5 w-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                            <input
                              type="text"
                              value={modalStaffSearch}
                              onChange={(e) => setModalStaffSearch(e.target.value)}
                              placeholder="Search staff name, code, dept, subject..."
                              className="w-full rounded-xl border border-border bg-slate-50/70 pl-8 pr-7 py-2 text-xs text-slate-800 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                            />
                            {modalStaffSearch && (
                              <button
                                type="button"
                                onClick={() => setModalStaffSearch("")}
                                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                              >
                                <X className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </div>

                          <div className="max-h-48 overflow-y-auto rounded-xl border border-border divide-y divide-slate-100 bg-white">
                            {(() => {
                              const q = modalStaffSearch.trim().toLowerCase();
                              const candidates = (response?.data ?? [])
                                .filter((s) => s.hrmsEmployeeId !== modalStaffId)
                                .filter((s) => {
                                  if (modalOnlyPresentFree) {
                                    const avail = isStaffAvailableOnCampus(s.todayAttendance.status);
                                    const freeHere =
                                      !modalTargetPeriod ||
                                      s.freePeriodKeys.includes(modalTargetPeriod.key);
                                    if (!avail || !freeHere) return false;
                                  }
                                  if (!q) return true;
                                  return (
                                    s.name.toLowerCase().includes(q) ||
                                    s.code.toLowerCase().includes(q) ||
                                    s.department.toLowerCase().includes(q) ||
                                    s.teachingSubjects.some((sub) => sub.toLowerCase().includes(q))
                                  );
                                })
                                .sort((a, b) => {
                                  const aAvail = isStaffAvailableOnCampus(a.todayAttendance.status) ? 0 : 1;
                                  const bAvail = isStaffAvailableOnCampus(b.todayAttendance.status) ? 0 : 1;
                                  if (aAvail !== bAvail) return aAvail - bAvail;
                                  const aFree =
                                    modalTargetPeriod && a.freePeriodKeys.includes(modalTargetPeriod.key)
                                      ? 0
                                      : 1;
                                  const bFree =
                                    modalTargetPeriod && b.freePeriodKeys.includes(modalTargetPeriod.key)
                                      ? 0
                                      : 1;
                                  if (aFree !== bFree) return aFree - bFree;
                                  return a.name.localeCompare(b.name);
                                });

                              if (candidates.length === 0) {
                                return (
                                  <div className="p-4 text-center text-xs text-slate-400">
                                    No matching staff found.{" "}
                                    {modalOnlyPresentFree && (
                                      <button
                                        type="button"
                                        onClick={() => setModalOnlyPresentFree(false)}
                                        className="text-indigo-600 font-semibold underline ml-1"
                                      >
                                        Show all staff
                                      </button>
                                    )}
                                  </div>
                                );
                              }

                              return candidates.slice(0, 60).map((s) => {
                                const isSelected = modalReplacementHrmsId === s.hrmsEmployeeId;
                                const isFree =
                                  modalTargetPeriod && s.freePeriodKeys.includes(modalTargetPeriod.key);
                                return (
                                  <button
                                    key={s.hrmsEmployeeId}
                                    type="button"
                                    onClick={() => setModalReplacementHrmsId(s.hrmsEmployeeId)}
                                    className={cn(
                                      "w-full flex items-center justify-between gap-2 px-3 py-2 text-left text-xs transition-colors",
                                      isSelected
                                        ? "bg-indigo-50 text-indigo-950"
                                        : "hover:bg-slate-50 text-slate-800",
                                    )}
                                  >
                                    <div className="flex items-center gap-2 min-w-0">
                                      <FacultyAvatar
                                        name={s.name}
                                        photo={s.profilePhoto}
                                        hrmsEmployeeId={s.hrmsEmployeeId}
                                        size="xs"
                                      />
                                      <div className="min-w-0">
                                        <div className="font-semibold truncate">{s.name}</div>
                                        <div className="text-[10px] text-slate-500 truncate">
                                          {s.code} · {s.department}
                                        </div>
                                      </div>
                                    </div>
                                    <div className="flex items-center gap-1.5 shrink-0">
                                      <span
                                        className={cn(
                                          "rounded-full border px-1.5 py-0.5 text-[9px] font-semibold",
                                          attendanceBadgeClass(s.todayAttendance.status),
                                        )}
                                      >
                                        {s.todayAttendance.displayStatus}
                                      </span>
                                      <span
                                        className={cn(
                                          "rounded px-1.5 py-0.5 text-[9px] font-semibold",
                                          isFree
                                            ? "bg-emerald-100 text-emerald-800"
                                            : "bg-slate-100 text-slate-500",
                                        )}
                                      >
                                        {isFree ? "Free" : "Busy"}
                                      </span>
                                      {isSelected && (
                                        <Check className="h-3.5 w-3.5 text-indigo-600" />
                                      )}
                                    </div>
                                  </button>
                                );
                              });
                            })()}
                          </div>
                        </div>

                        {/* Subject Choice */}
                        <div className="space-y-1.5">
                          <label className="block text-xs font-semibold text-slate-700">
                            Subject for this Period
                          </label>
                          <div className="flex items-center gap-2 text-xs">
                            <button
                              type="button"
                              onClick={() => setModalSubjectMode("keep")}
                              className={cn(
                                "rounded-lg border px-2.5 py-1.5 font-medium transition-colors",
                                modalSubjectMode === "keep"
                                  ? "border-indigo-400 bg-indigo-50 text-indigo-800"
                                  : "border-border bg-white text-slate-600",
                              )}
                            >
                              Keep: {modalTargetSlot?.subjectCode || modalTargetSlot?.subjectName}
                            </button>
                            <button
                              type="button"
                              onClick={() => setModalSubjectMode("custom")}
                              className={cn(
                                "rounded-lg border px-2.5 py-1.5 font-medium transition-colors",
                                modalSubjectMode === "custom"
                                  ? "border-indigo-400 bg-indigo-50 text-indigo-800"
                                  : "border-border bg-white text-slate-600",
                              )}
                            >
                              Assign Other Subject
                            </button>
                          </div>

                          {modalSubjectMode === "custom" && (
                            <div className="space-y-1.5 pt-1">
                              <input
                                type="text"
                                value={modalCustomSubject}
                                onChange={(e) => setModalCustomSubject(e.target.value)}
                                placeholder="Enter subject name or pick from faculty's subjects below..."
                                className="w-full rounded-xl border border-border bg-white px-3 py-2 text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                              />
                              {(() => {
                                const repl = (response?.data ?? []).find(
                                  (s) => s.hrmsEmployeeId === modalReplacementHrmsId,
                                );
                                if (!repl?.teachingSubjects?.length) return null;
                                return (
                                  <div className="flex flex-wrap gap-1">
                                    {repl.teachingSubjects.slice(0, 6).map((subName) => (
                                      <button
                                        key={subName}
                                        type="button"
                                        onClick={() => setModalCustomSubject(subName)}
                                        className="rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-[10px] font-medium text-slate-700 hover:bg-indigo-50 hover:border-indigo-200"
                                      >
                                        {subName}
                                      </button>
                                    ))}
                                  </div>
                                );
                              })()}
                            </div>
                          )}
                        </div>
                      </>
                    ) : (
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          Free Slot / Activity Label
                        </label>
                        <input
                          type="text"
                          value={modalCustomSubject}
                          onChange={(e) => setModalCustomSubject(e.target.value)}
                          placeholder="e.g., Free Period, Library, Mentoring, Sports..."
                          className="w-full rounded-xl border border-border bg-white px-3 py-2 text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
                        />
                      </div>
                    )}

                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Adjustment Remarks
                      </label>
                      <input
                        type="text"
                        value={modalRemarks}
                        onChange={(e) => setModalRemarks(e.target.value)}
                        placeholder="Reason for adjustment..."
                        className="w-full rounded-xl border border-border bg-white px-3 py-2 text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                      />
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-2">
                      <div>
                        {(modalTargetSlot?.isAdjustedOut || modalTargetSlot?.isAdjustedIn) && (
                          <Button
                            variant="secondary"
                            size="sm"
                            disabled={modalSubmitting}
                            onClick={() => void handleAdjustClassSlot("REVERTED_TO_MASTER")}
                            className="text-amber-700 border-amber-300 hover:bg-amber-50 text-xs"
                          >
                            <RotateCcw className="h-3.5 w-3.5 mr-1" />
                            Revert to Master
                          </Button>
                        )}
                      </div>
                      <div className="flex items-center gap-2">
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() => setActionModalOpen(false)}
                        >
                          Cancel
                        </Button>
                        <Button
                          size="sm"
                          disabled={modalSubmitting}
                          onClick={() => void handleAdjustClassSlot("PERIOD_CHANGE")}
                        >
                          {modalSubmitting
                            ? "Saving..."
                            : modalAdjustMode === "free"
                              ? "Mark Free / Activity"
                              : "Save Slot Adjustment"}
                        </Button>
                      </div>
                    </div>
                  </>
                ) : (
                  <div className="flex justify-end pt-2">
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => setActionModalOpen(false)}
                    >
                      Close
                    </Button>
                  </div>
                )}
              </div>
            )}
          </div>
        </Modal>
      )}
    </div>
  );
}
