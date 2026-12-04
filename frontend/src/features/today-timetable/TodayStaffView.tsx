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
} from "lucide-react";
import { apiFetch } from "@/lib/api";
import { cn } from "@/lib/cn";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Skeleton } from "@/components/ui/Skeleton";
import { FacultyAvatar } from "@/components/ui/FacultyAvatar";
import { StaffProfileModal } from "@/features/staff/StaffProfileModal";
import type {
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
  if (slot.semesterNumber != null) parts.push(`S${slot.semesterNumber}`);
  if (slot.sectionName) parts.push(slot.sectionName);
  if (slot.batchLabel) parts.push(slot.batchLabel);
  return parts.join(" · ");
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
  const todayIST = useMemo(() => getTodayIST(), []);
  const [selectedDate, setSelectedDate] = useState<string>(todayIST);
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
      params.set("page", String(page));
      params.set("pageSize", String(pageSize));
      if (search) params.set("search", search);
      if (collegeFilter !== "all") params.set("college", collegeFilter);
      for (const div of divisionFilters) params.append("division", div);
      for (const dept of deptFilters) params.append("department", dept);
      if (designationFilter !== "all") params.set("designation", designationFilter);
      if (statusFilter !== "all") params.set("status", statusFilter);
      if (availabilityFilter !== "all") params.set("availability", availabilityFilter);
      if (freeInPeriodFilter !== "all") params.set("freeInPeriod", freeInPeriodFilter);

      const res = await apiFetch(`/today-timetable/staff?${params.toString()}`);
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body?.message || `Failed to load today staff (${res.status})`);
      }
      const json: TodayStaffResponse = await res.json();
      setResponse(json);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load today staff schedule");
    } finally {
      setLoading(false);
    }
  }, [
    selectedDate,
    page,
    pageSize,
    search,
    collegeFilter,
    divisionFilters,
    deptFilters,
    designationFilter,
    statusFilter,
    availabilityFilter,
    freeInPeriodFilter,
  ]);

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
  const staffList: TodayStaffItem[] = response?.data ?? [];
  const kpis = response?.kpis;
  const pagination = response?.pagination;
  const filterOptions = response?.filterOptions;

  return (
    <div className="space-y-5 pb-8">
      {/* Page Header & Date Switcher */}
      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900">
              Today Staff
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
        </div>
      </div>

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

          <div className="w-full lg:flex-1 lg:min-w-0">
            <select
              value={availabilityFilter}
              onChange={(e) => {
                setAvailabilityFilter(
                  e.target.value as "all" | "has_classes" | "free_all_day" | "has_free_periods",
                );
                setPage(1);
              }}
              className="h-9 w-full text-xs rounded-xl border border-border bg-white px-2.5 text-slate-700 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
            >
              <option value="all">All Workload</option>
              <option value="has_classes">Has Classes Today</option>
              <option value="has_free_periods">Has Free Periods</option>
              <option value="free_all_day">Free All Day</option>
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
          <Card className={cn("hidden md:block overflow-hidden border-slate-200 transition-opacity", loading && "opacity-60 pointer-events-none")}>
            <div className="overflow-x-auto">
              <table className="w-full table-fixed border-collapse text-left">
                <thead>
                  <tr className="border-b-2 border-slate-200 text-[10px] font-semibold uppercase tracking-wider text-slate-600">
                    <th className="w-[235px] bg-slate-100 px-3 py-2.5 border-r-2 border-slate-200">
                      Staff · Status · Periods
                    </th>
                    {periods.length === 0 ? (
                      <th className="px-4 py-2.5 text-center bg-slate-50">Schedule</th>
                    ) : (
                      periods.map((p, pIdx) => (
                        <th
                          key={p.key}
                          className={cn(
                            "px-1.5 py-2 border-r border-slate-200 last:border-r-0 text-center",
                            freeInPeriodFilter === p.key
                              ? "bg-teal-100/80 text-teal-900"
                              : pIdx % 2 === 0
                                ? "bg-slate-50"
                                : "bg-slate-100/75",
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
                <tbody className="divide-y divide-slate-200 text-xs">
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
                            "px-3 py-2.5 border-r-2 border-slate-200 align-top transition-colors",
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
                              return (
                                <td
                                  key={p.key}
                                  className={cn(
                                    "px-1 py-2 border-r border-slate-200/80 last:border-r-0 text-center align-middle",
                                    colStripe,
                                  )}
                                >
                                  <span
                                    className={cn(
                                      "inline-flex items-center justify-center rounded-md px-2 py-0.5 text-[10px] font-medium border",
                                      available
                                        ? "bg-emerald-50/80 text-emerald-700 border-emerald-200/80"
                                        : "bg-white/60 text-slate-400 border-slate-200/70",
                                    )}
                                  >
                                    Free
                                  </span>
                                </td>
                              );
                            }

                            return (
                              <td
                                key={p.key}
                                className={cn(
                                  "px-1 py-1.5 border-r border-slate-200/80 last:border-r-0 align-top",
                                  colStripe,
                                )}
                              >
                                <div className="space-y-1">
                                  {slots.map((slot, sIdx) => {
                                    const ctx = formatSlotContext(slot);
                                    return (
                                      <div
                                        key={`${p.key}-${slot.id ?? sIdx}`}
                                        title={`${slot.subjectName}${slot.subjectCode ? ` (${slot.subjectCode})` : ""}${ctx ? ` — ${ctx}` : ""}${slot.roomLabel ? ` · Room ${slot.roomLabel}` : ""}${isAbsentOrLeave ? " • Faculty absent/on leave" : ""}`}
                                        className={cn(
                                          "rounded-md border p-1 text-left transition-colors",
                                          isAbsentOrLeave
                                            ? "bg-rose-100/70 border-rose-300"
                                            : slot.isPosted
                                              ? "bg-emerald-50/75 border-emerald-200"
                                              : "bg-indigo-50/65 border-indigo-200",
                                        )}
                                      >
                                        <div className="flex items-center justify-between gap-0.5">
                                          <span
                                            className={cn(
                                              "font-semibold text-[10px] truncate",
                                              isAbsentOrLeave ? "text-rose-900" : "text-slate-800",
                                            )}
                                          >
                                            {slot.subjectCode || slot.subjectName}
                                          </span>
                                          {isAbsentOrLeave ? (
                                            <AlertCircle
                                              className="h-2.5 w-2.5 text-rose-600 shrink-0"
                                              aria-label="Faculty absent or on leave"
                                            />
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
                                        {ctx && (
                                          <div
                                            className={cn(
                                              "text-[9px] font-medium truncate leading-tight mt-0.5",
                                              isAbsentOrLeave
                                                ? "text-rose-700"
                                                : "text-indigo-700/90",
                                            )}
                                          >
                                            {ctx}
                                          </div>
                                        )}
                                        {slot.roomLabel && (
                                          <div className="text-[9px] text-slate-400 truncate leading-tight">
                                            {slot.roomLabel}
                                          </div>
                                        )}
                                      </div>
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
    </div>
  );
}
