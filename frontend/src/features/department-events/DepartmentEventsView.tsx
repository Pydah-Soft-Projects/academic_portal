"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Calendar as CalendarIcon,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Download,
  ExternalLink,
  FileText,
  Filter,
  Loader2,
  Paperclip,
  Pencil,
  Plus,
  Search,
  Table2,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { useAcademicContext } from "@/components/layout/AcademicProvider";
import { useAuth } from "@/components/auth/AuthProvider";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { apiFetch } from "@/lib/api";
import { cn } from "@/lib/cn";

type DepartmentEventDto = {
  id: number;
  collegeId: number;
  collegeName: string;
  courseId: number | null;
  courseName: string;
  branchId: number;
  branchName: string;
  branchCode: string | null;
  targetYears: number[];
  title: string;
  description: string | null;
  eventDate: string;
  endDate: string | null;
  fileName: string | null;
  fileMime: string | null;
  fileSize: number | null;
  fileUrl: string | null;
  downloadUrl: string | null;
  postedByUserId: number;
  postedByName: string;
  createdAt: string;
  updatedAt: string;
};

function formatDateDdMmYyyy(iso?: string | null): string {
  if (!iso) return "—";
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso.trim());
  if (!m) return iso;
  return `${m[3]}/${m[2]}/${m[1]}`;
}

function formatDateTimeIst(iso?: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  });
}

function formatFileSize(bytes?: number | null): string {
  if (!bytes || bytes <= 0) return "";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function formatYearsBadge(years: number[]): string {
  if (!years || years.length === 0) return "All Years";
  return years.map((y) => `Year ${y}`).join(", ");
}

function toMonthKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  return `${y}-${m}`;
}

const BRANCH_COLORS = [
  "bg-indigo-100 text-indigo-900 border-indigo-200",
  "bg-emerald-100 text-emerald-900 border-emerald-200",
  "bg-amber-100 text-amber-900 border-amber-200",
  "bg-sky-100 text-sky-900 border-sky-200",
  "bg-purple-100 text-purple-900 border-purple-200",
  "bg-rose-100 text-rose-900 border-rose-200",
];

function getBranchPillClass(branchId: number): string {
  return BRANCH_COLORS[Math.abs(branchId) % BRANCH_COLORS.length];
}

type MultiSelectOption = {
  id: number;
  label: string;
  sublabel?: string;
};

function MultiSelectDropdown({
  label,
  placeholder,
  options,
  selectedIds,
  onChange,
  disabled,
}: {
  label: string;
  placeholder: string;
  options: MultiSelectOption[];
  selectedIds: number[];
  onChange: (next: number[]) => void;
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [open]);

  const filteredOptions = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options;
    return options.filter(
      (o) =>
        o.label.toLowerCase().includes(q) ||
        (o.sublabel && o.sublabel.toLowerCase().includes(q)),
    );
  }, [options, query]);

  const selectedLabels = useMemo(() => {
    const set = new Set(selectedIds);
    return options.filter((o) => set.has(o.id)).map((o) => o.label);
  }, [options, selectedIds]);

  const toggleId = (id: number) => {
    if (selectedIds.includes(id)) {
      onChange(selectedIds.filter((x) => x !== id));
    } else {
      onChange([...selectedIds, id]);
    }
  };

  return (
    <div ref={containerRef} className="relative">
      <label className="mb-1 block text-xs font-semibold text-slate-700">{label}</label>
      <button
        type="button"
        disabled={disabled}
        onClick={() => setOpen((v) => !v)}
        className={cn(
          "flex h-9 w-full items-center justify-between gap-2 rounded-md border border-border-strong bg-white px-2.5 text-left text-sm transition-colors",
          disabled ? "cursor-not-allowed bg-slate-100 text-slate-400" : "cursor-pointer hover:border-primary",
        )}
      >
        <span className={cn("truncate", selectedLabels.length === 0 && "text-slate-400")}>
          {selectedLabels.length === 0
            ? placeholder
            : selectedLabels.length === 1
              ? selectedLabels[0]
              : `${selectedLabels.length} selected (${selectedLabels.slice(0, 2).join(", ")}${selectedLabels.length > 2 ? "..." : ""})`}
        </span>
        <ChevronDown className="h-4 w-4 shrink-0 text-slate-400" />
      </button>

      {open && !disabled ? (
        <div className="absolute left-0 right-0 z-50 mt-1 rounded-lg border border-border bg-white shadow-lg">
          <div className="border-b border-border p-2 space-y-1.5">
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search..."
              className="h-8 w-full rounded border border-border px-2 text-xs focus:border-primary focus:outline-none"
            />
            <div className="flex items-center justify-between text-[11px] font-semibold">
              <button
                type="button"
                onClick={() => onChange(options.map((o) => o.id))}
                className="text-indigo-700 hover:underline cursor-pointer"
              >
                Select All ({options.length})
              </button>
              <button
                type="button"
                onClick={() => onChange([])}
                className="text-slate-500 hover:underline cursor-pointer"
              >
                Clear
              </button>
            </div>
          </div>
          <div className="max-h-48 overflow-y-auto divide-y divide-slate-100">
            {filteredOptions.length === 0 ? (
              <div className="px-3 py-3 text-center text-xs text-slate-400">No options</div>
            ) : (
              filteredOptions.map((opt) => {
                const checked = selectedIds.includes(opt.id);
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => toggleId(opt.id)}
                    className={cn(
                      "flex w-full items-center gap-2.5 px-3 py-2 text-left text-xs transition-colors cursor-pointer",
                      checked ? "bg-indigo-50/70 text-navy-950 font-semibold" : "hover:bg-slate-50 text-slate-700",
                    )}
                  >
                    <span
                      className={cn(
                        "flex h-4 w-4 shrink-0 items-center justify-center rounded border",
                        checked
                          ? "border-indigo-600 bg-indigo-600 text-white"
                          : "border-slate-300 bg-white",
                      )}
                    >
                      {checked ? <Check className="h-3 w-3 stroke-[3]" /> : null}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="truncate">{opt.label}</div>
                      {opt.sublabel ? (
                        <div className="truncate text-[10px] text-slate-400">{opt.sublabel}</div>
                      ) : null}
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
}

export function DepartmentEventsView() {
  const { filters, masters } = useAcademicContext();
  const { hasAnyPermission } = useAuth();

  const canManage = hasAnyPermission(
    "timetable.edit",
    "timetable.view",
    "attendance_calendar.edit",
    "materials.upload",
    "lesson_plan.edit",
    "settings.edit",
    "faculty.view",
  );

  const [activeTab, setActiveTab] = useState<"table" | "calendar">("table");
  const [events, setEvents] = useState<DepartmentEventDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Filters
  const [selectedCollegeId, setSelectedCollegeId] = useState<number | "all">(
    () => filters.collegeId,
  );
  const [selectedCourseId, setSelectedCourseId] = useState<number | "all">(
    () => filters.courseId,
  );
  const [selectedBranchId, setSelectedBranchId] = useState<number | "all">(
    () => filters.branchId,
  );
  const [selectedYear, setSelectedYear] = useState<number | "all">("all");
  const [search, setSearch] = useState("");

  // Calendar state
  const [calendarMonth, setCalendarMonth] = useState<Date>(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), 1);
  });
  const [selectedDayEvents, setSelectedDayEvents] = useState<{
    date: string;
    events: DepartmentEventDto[];
  } | null>(null);

  // Modal state (Create / Edit)
  const [modalOpen, setModalOpen] = useState(false);
  const [editingEvent, setEditingEvent] = useState<DepartmentEventDto | null>(null);
  const [formCollegeIds, setFormCollegeIds] = useState<number[]>([]);
  const [formCourseIds, setFormCourseIds] = useState<number[]>([]);
  const [formBranchIds, setFormBranchIds] = useState<number[]>([]);
  const [formTargetYears, setFormTargetYears] = useState<number[]>([]);
  const [formTitle, setFormTitle] = useState("");
  const [formDescription, setFormDescription] = useState("");
  const [formEventDate, setFormEventDate] = useState(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  });
  const [formEndDate, setFormEndDate] = useState("");
  const [formFile, setFormFile] = useState<File | null>(null);
  const [removeExistingFile, setRemoveExistingFile] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<number | null>(null);

  useEffect(() => {
    setSelectedCollegeId(filters.collegeId);
    setSelectedCourseId(filters.courseId);
    setSelectedBranchId(filters.branchId);
  }, [filters.collegeId, filters.courseId, filters.branchId]);

  const availableCourses = useMemo(() => {
    const list = masters?.courses ?? [];
    if (selectedCollegeId === "all") return list;
    return list.filter((c) => c.collegeId === selectedCollegeId);
  }, [masters?.courses, selectedCollegeId]);

  const availableBranches = useMemo(() => {
    const list = masters?.branches ?? [];
    if (selectedCourseId !== "all") {
      return list.filter((b) => b.courseId === selectedCourseId);
    }
    if (selectedCollegeId !== "all") {
      const courseIds = new Set(availableCourses.map((c) => c.id));
      return list.filter((b) => courseIds.has(b.courseId));
    }
    return list;
  }, [masters?.branches, selectedCourseId, selectedCollegeId, availableCourses]);

  const formCourses = useMemo(() => {
    const list = masters?.courses ?? [];
    if (formCollegeIds.length === 0) return list;
    const colSet = new Set(formCollegeIds);
    return list.filter((c) => colSet.has(c.collegeId));
  }, [masters?.courses, formCollegeIds]);

  const formBranches = useMemo(() => {
    const list = masters?.branches ?? [];
    if (formCourseIds.length > 0) {
      const crsSet = new Set(formCourseIds);
      return list.filter((b) => crsSet.has(b.courseId));
    }
    if (formCollegeIds.length > 0) {
      const courseIds = new Set(formCourses.map((c) => c.id));
      return list.filter((b) => courseIds.has(b.courseId));
    }
    return list;
  }, [masters?.branches, formCourseIds, formCollegeIds, formCourses]);

  const yearOptions = useMemo(
    () => (masters?.yearOptions?.length ? masters.yearOptions : [1, 2, 3, 4]),
    [masters?.yearOptions],
  );

  const loadEvents = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (selectedCollegeId !== "all") params.set("collegeId", String(selectedCollegeId));
      if (selectedCourseId !== "all") params.set("courseId", String(selectedCourseId));
      if (selectedBranchId !== "all") params.set("branchId", String(selectedBranchId));
      if (selectedYear !== "all") params.set("year", String(selectedYear));
      if (search.trim()) params.set("search", search.trim());

      const res = await apiFetch(`/department-events?${params.toString()}`, {
        cache: "no-store",
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(json.message || "Failed to load department events");
      }
      setEvents(json.events ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load department events");
    } finally {
      setLoading(false);
    }
  }, [selectedCollegeId, selectedCourseId, selectedBranchId, selectedYear, search]);

  useEffect(() => {
    void loadEvents();
  }, [loadEvents]);

  const openCreateModal = (presetDate?: string) => {
    setEditingEvent(null);
    setFormError(null);
    const defaultCol =
      selectedCollegeId !== "all"
        ? selectedCollegeId
        : masters?.colleges?.[0]?.id ?? null;
    setFormCollegeIds(defaultCol ? [defaultCol] : []);

    const coursesForCol = defaultCol
      ? (masters?.courses ?? []).filter((c) => c.collegeId === defaultCol)
      : [];
    const defaultCrs =
      selectedCourseId !== "all"
        ? selectedCourseId
        : coursesForCol[0]?.id ?? null;
    setFormCourseIds(defaultCrs ? [defaultCrs] : []);

    const branchesForCrs = defaultCrs
      ? (masters?.branches ?? []).filter((b) => b.courseId === defaultCrs)
      : defaultCol
        ? (masters?.branches ?? []).filter((b) => coursesForCol.some((c) => c.id === b.courseId))
        : [];
    const defaultBr =
      selectedBranchId !== "all"
        ? selectedBranchId
        : branchesForCrs[0]?.id ?? null;
    setFormBranchIds(defaultBr ? [defaultBr] : []);

    setFormTargetYears([]);
    setFormTitle("");
    setFormDescription("");
    const today = new Date();
    const todayIso = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;
    setFormEventDate(presetDate || todayIso);
    setFormEndDate("");
    setFormFile(null);
    setRemoveExistingFile(false);
    setModalOpen(true);
  };

  const openEditModal = (ev: DepartmentEventDto) => {
    setEditingEvent(ev);
    setFormError(null);
    setFormCollegeIds(ev.collegeId ? [ev.collegeId] : []);
    setFormCourseIds(ev.courseId ? [ev.courseId] : []);
    setFormBranchIds(ev.branchId ? [ev.branchId] : []);
    setFormTargetYears(ev.targetYears ?? []);
    setFormTitle(ev.title);
    setFormDescription(ev.description ?? "");
    setFormEventDate(ev.eventDate);
    setFormEndDate(ev.endDate ?? "");
    setFormFile(null);
    setRemoveExistingFile(false);
    setModalOpen(true);
  };

  const handleToggleFormYear = (yr: number) => {
    setFormTargetYears((prev) =>
      prev.includes(yr) ? prev.filter((y) => y !== yr) : [...prev, yr].sort((a, b) => a - b),
    );
  };

  const handleSaveEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (formCollegeIds.length === 0 || formBranchIds.length === 0) {
      setFormError("Please select at least one College and Branch.");
      return;
    }
    if (!formTitle.trim()) {
      setFormError("Please enter an Event Title.");
      return;
    }
    if (!formEventDate) {
      setFormError("Please select an Event Date.");
      return;
    }

    setSaving(true);
    setFormError(null);
    try {
      const courseById = new Map((masters?.courses ?? []).map((c) => [c.id, c]));
      const branchById = new Map((masters?.branches ?? []).map((b) => [b.id, b]));
      const targets = formBranchIds.map((bid) => {
        const b = branchById.get(bid);
        const c = b ? courseById.get(b.courseId) : undefined;
        return {
          collegeId: c?.collegeId ?? formCollegeIds[0],
          courseId: b?.courseId ?? (formCourseIds[0] ?? null),
          branchId: bid,
        };
      });

      const fd = new FormData();
      if (editingEvent) {
        const t = targets[0];
        fd.append("collegeId", String(t.collegeId));
        if (t.courseId) fd.append("courseId", String(t.courseId));
        fd.append("branchId", String(t.branchId));
      } else {
        fd.append("targets", JSON.stringify(targets));
      }
      fd.append("targetYears", JSON.stringify(formTargetYears));
      fd.append("title", formTitle.trim());
      if (formDescription.trim()) fd.append("description", formDescription.trim());
      fd.append("eventDate", formEventDate);
      if (formEndDate) fd.append("endDate", formEndDate);
      if (removeExistingFile) fd.append("removeFile", "true");
      if (formFile) fd.append("file", formFile);

      const url = editingEvent
        ? `/department-events/${editingEvent.id}`
        : "/department-events";
      const method = editingEvent ? "PUT" : "POST";

      const res = await apiFetch(url, {
        method,
        body: fd,
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(json.message || "Failed to save event");
      }
      setModalOpen(false);
      await loadEvents();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Failed to save event");
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteEvent = async (id: number) => {
    if (!window.confirm("Delete this department event?")) return;
    setDeletingId(id);
    try {
      const res = await apiFetch(`/department-events/${id}`, {
        method: "DELETE",
      });
      if (!res.ok) {
        const json = await res.json().catch(() => ({}));
        throw new Error(json.message || "Failed to delete event");
      }
      setSelectedDayEvents((prev) =>
        prev
          ? { ...prev, events: prev.events.filter((ev) => ev.id !== id) }
          : null,
      );
      await loadEvents();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to delete event");
    } finally {
      setDeletingId(null);
    }
  };

  const handleDeleteEventGroup = async (ids: number[]) => {
    if (ids.length === 0) return;
    if (!window.confirm("Delete this department event?")) return;
    setDeletingId(ids[0]);
    try {
      for (const id of ids) {
        const res = await apiFetch(`/department-events/${id}`, {
          method: "DELETE",
        });
        if (!res.ok) {
          const json = await res.json().catch(() => ({}));
          throw new Error(json.message || "Failed to delete event");
        }
      }
      setSelectedDayEvents((prev) =>
        prev
          ? { ...prev, events: prev.events.filter((ev) => !ids.includes(ev.id)) }
          : null,
      );
      await loadEvents();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to delete event");
    } finally {
      setDeletingId(null);
    }
  };

  type GroupedEventRow = {
    groupKey: string;
    primary: DepartmentEventDto;
    ids: number[];
    branches: Array<{
      id: number;
      branchId: number;
      branchName: string;
      branchCode: string | null;
      courseName: string;
      collegeName: string;
    }>;
  };

  const groupedEvents = useMemo<GroupedEventRow[]>(() => {
    const map = new Map<string, GroupedEventRow>();
    for (const ev of events) {
      const yearsKey = (ev.targetYears ?? []).join(",");
      const batchMinute = (ev.createdAt ?? "").slice(0, 16);
      const groupKey = `${ev.title.trim()}::${ev.eventDate}::${ev.endDate ?? ""}::${(ev.description ?? "").trim()}::${ev.fileName ?? ""}::${yearsKey}::${ev.postedByUserId}::${batchMinute}`;
      const existing = map.get(groupKey);
      const branchEntry = {
        id: ev.id,
        branchId: ev.branchId,
        branchName: ev.branchName,
        branchCode: ev.branchCode,
        courseName: ev.courseName,
        collegeName: ev.collegeName,
      };
      if (existing) {
        existing.ids.push(ev.id);
        if (!existing.branches.some((b) => b.branchId === ev.branchId)) {
          existing.branches.push(branchEntry);
        }
      } else {
        map.set(groupKey, {
          groupKey,
          primary: ev,
          ids: [ev.id],
          branches: [branchEntry],
        });
      }
    }
    return Array.from(map.values());
  }, [events]);

  // Calendar Grid Computation
  const calendarDays = useMemo(() => {
    const year = calendarMonth.getFullYear();
    const month = calendarMonth.getMonth();
    const firstDayOfMonth = new Date(year, month, 1);
    const startWeekday = firstDayOfMonth.getDay(); // 0=Sun..6=Sat
    const daysInMonth = new Date(year, month + 1, 0).getDate();

    const cells: Array<{ iso: string | null; dayNum: number | null }> = [];
    for (let i = 0; i < startWeekday; i++) {
      cells.push({ iso: null, dayNum: null });
    }
    for (let d = 1; d <= daysInMonth; d++) {
      const iso = `${year}-${String(month + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
      cells.push({ iso, dayNum: d });
    }
    while (cells.length % 7 !== 0) {
      cells.push({ iso: null, dayNum: null });
    }
    return cells;
  }, [calendarMonth]);

  const eventsByDate = useMemo(() => {
    const map = new Map<string, DepartmentEventDto[]>();
    const monthPrefix = toMonthKey(calendarMonth);
    for (const ev of events) {
      const start = ev.eventDate;
      const end = ev.endDate && ev.endDate >= start ? ev.endDate : start;
      const cur = new Date(`${start}T00:00:00Z`);
      const last = new Date(`${end}T00:00:00Z`);
      if (Number.isNaN(cur.getTime()) || Number.isNaN(last.getTime())) continue;
      let guard = 0;
      while (cur <= last && guard < 60) {
        const iso = cur.toISOString().slice(0, 10);
        if (iso.startsWith(monthPrefix)) {
          const list = map.get(iso) ?? [];
          list.push(ev);
          map.set(iso, list);
        }
        cur.setUTCDate(cur.getUTCDate() + 1);
        guard += 1;
      }
    }
    return map;
  }, [events, calendarMonth]);

  const monthLabel = calendarMonth.toLocaleString("en-IN", {
    month: "long",
    year: "numeric",
  });

  const todayIso = useMemo(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  }, []);

  return (
    <div className="space-y-4">
      {/* Header & Tabs */}
      <Card className="p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-lg font-bold text-navy-950">Department Events Calendar</h1>
            <p className="text-xs text-text-sub">
              Branch-wise events, circulars, target years, and attached documents.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Two Tabs: Table & Calendar */}
            <div className="inline-flex rounded-lg border border-border bg-slate-100 p-0.5">
              <button
                type="button"
                onClick={() => setActiveTab("table")}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer",
                  activeTab === "table"
                    ? "bg-white text-primary shadow-sm"
                    : "text-text-sub hover:text-text-main",
                )}
              >
                <Table2 className="h-3.5 w-3.5" />
                Table View
              </button>
              <button
                type="button"
                onClick={() => setActiveTab("calendar")}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer",
                  activeTab === "calendar"
                    ? "bg-white text-primary shadow-sm"
                    : "text-text-sub hover:text-text-main",
                )}
              >
                <CalendarIcon className="h-3.5 w-3.5" />
                Calendar View
              </button>
            </div>

            {canManage ? (
              <Button onClick={() => openCreateModal()} className="gap-1.5">
                <Plus className="h-4 w-4" />
                Post Event
              </Button>
            ) : null}
          </div>
        </div>

        {/* Filter Bar */}
        <div className="mt-3 grid grid-cols-1 gap-2.5 border-t border-border pt-3 sm:grid-cols-2 lg:grid-cols-5">
          <div>
            <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-text-sub">
              College
            </label>
            <select
              value={selectedCollegeId}
              onChange={(e) => {
                const val = e.target.value === "all" ? "all" : Number(e.target.value);
                setSelectedCollegeId(val);
                setSelectedCourseId("all");
                setSelectedBranchId("all");
              }}
              className="h-9 w-full rounded-md border border-border-strong bg-white px-2.5 text-sm text-text-main focus:border-primary focus:outline-none"
            >
              <option value="all">All Colleges</option>
              {(masters?.colleges ?? []).map((col) => (
                <option key={col.id} value={col.id}>
                  {col.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-text-sub">
              Course
            </label>
            <select
              value={selectedCourseId}
              onChange={(e) => {
                const val = e.target.value === "all" ? "all" : Number(e.target.value);
                setSelectedCourseId(val);
                setSelectedBranchId("all");
              }}
              className="h-9 w-full rounded-md border border-border-strong bg-white px-2.5 text-sm text-text-main focus:border-primary focus:outline-none"
            >
              <option value="all">All Courses</option>
              {availableCourses.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-text-sub">
              Branch / Department
            </label>
            <select
              value={selectedBranchId}
              onChange={(e) =>
                setSelectedBranchId(e.target.value === "all" ? "all" : Number(e.target.value))
              }
              className="h-9 w-full rounded-md border border-border-strong bg-white px-2.5 text-sm text-text-main focus:border-primary focus:outline-none"
            >
              <option value="all">All Branches</option>
              {availableBranches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-text-sub">
              Target Year
            </label>
            <select
              value={selectedYear}
              onChange={(e) =>
                setSelectedYear(e.target.value === "all" ? "all" : Number(e.target.value))
              }
              className="h-9 w-full rounded-md border border-border-strong bg-white px-2.5 text-sm text-text-main focus:border-primary focus:outline-none"
            >
              <option value="all">All Years</option>
              {yearOptions.map((yr) => (
                <option key={yr} value={yr}>
                  Year {yr}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-text-sub">
              Search
            </label>
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search title, description, staff..."
                className="h-9 w-full rounded-md border border-border-strong bg-white pl-8 pr-3 text-sm text-text-main focus:border-primary focus:outline-none"
              />
            </div>
          </div>
        </div>
      </Card>

      {error ? (
        <Card className="border-rose-200 bg-rose-50 p-3 text-xs font-medium text-rose-800">
          {error}
        </Card>
      ) : null}

      {/* TAB 1: TABLE VIEW */}
      {activeTab === "table" ? (
        <Card className="overflow-hidden">
          {loading ? (
            <div className="divide-y divide-border">
              {[1, 2, 3, 4, 5].map((i) => (
                <div key={i} className="grid grid-cols-12 items-center gap-4 px-4 py-4">
                  <div className="col-span-2 h-4 animate-pulse rounded bg-slate-200" />
                  <div className="col-span-2 h-4 animate-pulse rounded bg-slate-200" />
                  <div className="col-span-2 h-4 animate-pulse rounded bg-slate-100" />
                  <div className="col-span-3 h-4 animate-pulse rounded bg-slate-200" />
                  <div className="col-span-2 h-4 animate-pulse rounded bg-slate-100" />
                  <div className="col-span-1 h-4 animate-pulse rounded bg-slate-200" />
                </div>
              ))}
            </div>
          ) : events.length === 0 ? (
            <div className="p-10 text-center">
              <Filter className="mx-auto mb-2 h-8 w-8 text-slate-300" />
              <p className="text-sm font-semibold text-navy-900">No department events found</p>
              <p className="mt-1 text-xs text-text-sub">
                {canManage
                  ? 'Click "Post Event" to publish an event for your branch.'
                  : "Events posted by your department will appear here."}
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm border-collapse">
                <thead>
                  <tr className="border-b border-border bg-slate-50 text-[11px] font-bold uppercase tracking-wider text-text-sub">
                    <th className="px-4 py-3">Event & Date</th>
                    <th className="px-4 py-3">Audience (Branches & Years)</th>
                    <th className="px-4 py-3">Description</th>
                    <th className="px-4 py-3">Files / Attachment</th>
                    <th className="px-4 py-3">Posted By</th>
                    {canManage ? <th className="px-4 py-3 text-right">Actions</th> : null}
                  </tr>
                </thead>
                <tbody className="divide-y divide-border bg-white">
                  {groupedEvents.map((grp) => {
                    const ev = grp.primary;
                    const collegesLabel = [
                      ...new Set(
                        grp.branches
                          .map((b) => (b.courseName ? `${b.courseName} · ${b.collegeName}` : b.collegeName))
                          .filter(Boolean),
                      ),
                    ].join(" | ");

                    return (
                      <tr key={grp.groupKey} className="hover:bg-slate-50/70 transition-colors align-top">
                        <td className="px-4 py-3 min-w-[200px]">
                          <div className="font-bold text-navy-950">{ev.title}</div>
                          <div className="mt-0.5 text-xs font-semibold text-indigo-700">
                            {formatDateDdMmYyyy(ev.eventDate)}
                            {ev.endDate && ev.endDate !== ev.eventDate
                              ? ` – ${formatDateDdMmYyyy(ev.endDate)}`
                              : ""}
                          </div>
                        </td>

                        <td className="px-4 py-3 min-w-[240px]">
                          <div className="flex flex-wrap items-center gap-1.5">
                            {grp.branches.map((b) => (
                              <span
                                key={b.id}
                                className={cn(
                                  "inline-block rounded-md border px-2 py-0.5 text-xs font-bold",
                                  getBranchPillClass(b.branchId),
                                )}
                              >
                                {b.branchName}
                              </span>
                            ))}
                            <span className="inline-block rounded-full bg-slate-100 border border-slate-200 px-2.5 py-0.5 text-xs font-semibold text-slate-700">
                              {formatYearsBadge(ev.targetYears)}
                            </span>
                          </div>
                          {collegesLabel ? (
                            <div className="mt-1.5 text-[11px] text-slate-500">
                              {collegesLabel}
                            </div>
                          ) : null}
                        </td>

                        <td className="px-4 py-3 max-w-xs">
                          {ev.description ? (
                            <p className="text-xs text-slate-700 whitespace-pre-wrap">
                              {ev.description}
                            </p>
                          ) : (
                            <span className="text-xs text-slate-400 italic">No description</span>
                          )}
                        </td>

                        <td className="px-4 py-3">
                          {ev.fileName ? (
                            <div className="flex flex-col gap-1">
                              <div className="flex items-center gap-1.5 text-xs font-semibold text-navy-900">
                                <Paperclip className="h-3.5 w-3.5 shrink-0 text-indigo-600" />
                                <span className="truncate max-w-[180px]" title={ev.fileName}>
                                  {ev.fileName}
                                </span>
                              </div>
                              {ev.fileSize ? (
                                <span className="text-[10.5px] text-slate-500">
                                  {formatFileSize(ev.fileSize)}
                                </span>
                              ) : null}
                              <div className="flex items-center gap-2 mt-0.5">
                                {ev.fileUrl ? (
                                  <a
                                    href={ev.fileUrl}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-indigo-700 hover:underline"
                                  >
                                    <ExternalLink className="h-3 w-3" />
                                    View
                                  </a>
                                ) : null}
                                {ev.downloadUrl ? (
                                  <a
                                    href={ev.downloadUrl}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 hover:underline"
                                  >
                                    <Download className="h-3 w-3" />
                                    Download
                                  </a>
                                ) : null}
                              </div>
                            </div>
                          ) : (
                            <span className="text-xs text-slate-400">—</span>
                          )}
                        </td>

                        <td className="px-4 py-3">
                          <div className="text-xs font-semibold text-slate-800">
                            {ev.postedByName}
                          </div>
                          <div className="text-[11px] text-slate-500">
                            {formatDateTimeIst(ev.createdAt)}
                          </div>
                        </td>

                        {canManage ? (
                          <td className="px-4 py-3 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => openEditModal(ev)}
                                className="rounded-md p-1.5 text-slate-600 hover:bg-indigo-50 hover:text-indigo-700 transition-colors cursor-pointer"
                                title="Edit event"
                              >
                                <Pencil className="h-4 w-4" />
                              </button>
                              <button
                                type="button"
                                disabled={deletingId !== null && grp.ids.includes(deletingId)}
                                onClick={() => void handleDeleteEventGroup(grp.ids)}
                                className="rounded-md p-1.5 text-slate-600 hover:bg-rose-50 hover:text-rose-700 transition-colors cursor-pointer disabled:opacity-50"
                                title="Delete event"
                              >
                                {deletingId !== null && grp.ids.includes(deletingId) ? (
                                  <Loader2 className="h-4 w-4 animate-spin" />
                                ) : (
                                  <Trash2 className="h-4 w-4" />
                                )}
                              </button>
                            </div>
                          </td>
                        ) : null}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      ) : (
        /* TAB 2: CALENDAR VIEW */
        <Card className="p-4">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() =>
                  setCalendarMonth(
                    (prev) => new Date(prev.getFullYear(), prev.getMonth() - 1, 1),
                  )
                }
                className="rounded-lg border border-border bg-white p-1.5 text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <h2 className="min-w-[160px] text-center text-sm font-bold text-navy-950">
                {monthLabel}
              </h2>
              <button
                type="button"
                onClick={() =>
                  setCalendarMonth(
                    (prev) => new Date(prev.getFullYear(), prev.getMonth() + 1, 1),
                  )
                }
                className="rounded-lg border border-border bg-white p-1.5 text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => {
                  const now = new Date();
                  setCalendarMonth(new Date(now.getFullYear(), now.getMonth(), 1));
                }}
                className="rounded-lg border border-border bg-slate-50 px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                Today
              </button>
            </div>

            <div className="text-xs text-text-sub">
              Click any date to view details{canManage ? " or post an event" : ""}.
            </div>
          </div>

          <div className="grid grid-cols-7 border-t border-l border-border rounded-lg overflow-hidden">
            {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((d) => (
              <div
                key={d}
                className="border-r border-b border-border bg-slate-50 py-2 text-center text-[11px] font-bold uppercase tracking-wider text-slate-600"
              >
                {d}
              </div>
            ))}

            {calendarDays.map((cell, idx) => {
              if (!cell.iso) {
                return (
                  <div
                    key={`empty-${idx}`}
                    className="min-h-[104px] border-r border-b border-border bg-slate-50/40"
                  />
                );
              }
              const dayEvs = eventsByDate.get(cell.iso) ?? [];
              const isToday = cell.iso === todayIso;
              return (
                <div
                  key={cell.iso}
                  onClick={() => setSelectedDayEvents({ date: cell.iso!, events: dayEvs })}
                  className={cn(
                    "min-h-[104px] border-r border-b border-border p-1.5 transition-colors cursor-pointer hover:bg-indigo-50/30",
                    isToday && "bg-indigo-50/40",
                  )}
                >
                  <div className="flex items-center justify-between">
                    <span
                      className={cn(
                        "inline-flex h-6 w-6 items-center justify-center rounded-full text-xs font-bold",
                        isToday ? "bg-indigo-600 text-white" : "text-slate-700",
                      )}
                    >
                      {cell.dayNum}
                    </span>
                    {dayEvs.length > 0 ? (
                      <span className="text-[10px] font-semibold text-indigo-700">
                        {dayEvs.length} {dayEvs.length === 1 ? "event" : "events"}
                      </span>
                    ) : null}
                  </div>
                  <div className="mt-1 space-y-1">
                    {(() => {
                      const seenTitles = new Map<string, { ev: DepartmentEventDto; count: number; branches: string[] }>();
                      for (const ev of dayEvs) {
                        const k = `${ev.title.trim()}::${ev.eventDate}::${ev.endDate ?? ""}`;
                        const existing = seenTitles.get(k);
                        if (existing) {
                          existing.count += 1;
                          if (!existing.branches.includes(ev.branchName)) {
                            existing.branches.push(ev.branchName);
                          }
                        } else {
                          seenTitles.set(k, { ev, count: 1, branches: [ev.branchName] });
                        }
                      }
                      const uniqueDayEvs = Array.from(seenTitles.values());
                      return (
                        <>
                          {uniqueDayEvs.slice(0, 3).map(({ ev, branches }) => (
                            <div
                              key={ev.id}
                              className={cn(
                                "truncate rounded border px-1.5 py-0.5 text-[10.5px] font-semibold",
                                getBranchPillClass(ev.branchId),
                              )}
                              title={`${ev.title} (${branches.join(", ")})`}
                            >
                              {ev.title}
                              {branches.length > 1
                                ? ` · ${branches.length} branches`
                                : ` (${ev.branchCode || ev.branchName})`}
                            </div>
                          ))}
                          {uniqueDayEvs.length > 3 ? (
                            <div className="text-[10px] font-semibold text-slate-500 pl-1">
                              +{uniqueDayEvs.length - 3} more
                            </div>
                          ) : null}
                        </>
                      );
                    })()}
                  </div>
                </div>
              );
            })}
          </div>
        </Card>
      )}

      {/* Day Detail Modal (from Calendar View) */}
      {selectedDayEvents ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <Card className="w-full max-w-xl max-h-[85vh] overflow-y-auto p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-border pb-3">
              <div>
                <h3 className="text-base font-bold text-navy-950">
                  Events on {formatDateDdMmYyyy(selectedDayEvents.date)}
                </h3>
                <p className="text-xs text-text-sub">
                  {selectedDayEvents.events.length} event(s) scheduled
                </p>
              </div>
              <div className="flex items-center gap-2">
                {canManage ? (
                  <Button
                    size="sm"
                    onClick={() => {
                      const d = selectedDayEvents.date;
                      setSelectedDayEvents(null);
                      openCreateModal(d);
                    }}
                    className="gap-1"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Add Event
                  </Button>
                ) : null}
                <button
                  type="button"
                  onClick={() => setSelectedDayEvents(null)}
                  className="rounded-md p-1 text-slate-500 hover:bg-slate-100 cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            {selectedDayEvents.events.length === 0 ? (
              <p className="py-6 text-center text-xs text-text-sub">
                No department events on this date.
              </p>
            ) : (
              <div className="space-y-3">
                {selectedDayEvents.events.map((ev) => (
                  <div
                    key={ev.id}
                    className="rounded-lg border border-border bg-slate-50/50 p-3 space-y-2"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className={cn(
                              "inline-block rounded border px-2 py-0.5 text-[10.5px] font-bold",
                              getBranchPillClass(ev.branchId),
                            )}
                          >
                            {ev.branchName}
                          </span>
                          <span className="rounded-full bg-white border border-slate-200 px-2 py-0.5 text-[10.5px] font-semibold text-slate-700">
                            {formatYearsBadge(ev.targetYears)}
                          </span>
                        </div>
                        <h4 className="mt-1.5 text-sm font-bold text-navy-950">{ev.title}</h4>
                      </div>
                      {canManage ? (
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedDayEvents(null);
                              openEditModal(ev);
                            }}
                            className="rounded p-1 text-slate-600 hover:bg-indigo-50 hover:text-indigo-700 cursor-pointer"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleDeleteEvent(ev.id)}
                            className="rounded p-1 text-slate-600 hover:bg-rose-50 hover:text-rose-700 cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      ) : null}
                    </div>

                    {ev.description ? (
                      <p className="text-xs text-slate-700 whitespace-pre-wrap">{ev.description}</p>
                    ) : null}

                    {ev.fileName ? (
                      <div className="flex flex-wrap items-center gap-3 rounded border border-border bg-white px-2.5 py-1.5 text-xs">
                        <FileText className="h-4 w-4 text-indigo-600 shrink-0" />
                        <span className="font-semibold text-navy-900 truncate max-w-[240px]">
                          {ev.fileName}
                        </span>
                        {ev.fileUrl ? (
                          <a
                            href={ev.fileUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="text-indigo-700 font-semibold hover:underline"
                          >
                            View
                          </a>
                        ) : null}
                        {ev.downloadUrl ? (
                          <a
                            href={ev.downloadUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="text-emerald-700 font-semibold hover:underline"
                          >
                            Download
                          </a>
                        ) : null}
                      </div>
                    ) : null}

                    <div className="text-[11px] text-slate-500">
                      Posted by <strong className="text-slate-700">{ev.postedByName}</strong> ·{" "}
                      {formatDateTimeIst(ev.createdAt)}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>
      ) : null}

      {/* Create / Edit Event Modal */}
      {modalOpen ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <Card className="w-full max-w-2xl max-h-[90vh] overflow-y-auto p-6">
            <div className="flex items-center justify-between border-b border-border pb-3 mb-4">
              <h3 className="text-base font-bold text-navy-950">
                {editingEvent ? "Edit Department Event" : "Post Department Event"}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="rounded-md p-1 text-slate-500 hover:bg-slate-100 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={(e) => void handleSaveEvent(e)} className="space-y-3.5">
              {formError ? (
                <div className="rounded-md border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-800">
                  {formError}
                </div>
              ) : null}

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <MultiSelectDropdown
                  label="College(s) *"
                  placeholder="Select College(s)"
                  options={(masters?.colleges ?? []).map((col) => ({
                    id: col.id,
                    label: col.name,
                  }))}
                  selectedIds={formCollegeIds}
                  onChange={(nextCols) => {
                    const limitedCols = editingEvent ? nextCols.slice(-1) : nextCols;
                    setFormCollegeIds(limitedCols);
                    const validCourses = new Set(
                      (masters?.courses ?? [])
                        .filter((c) => limitedCols.includes(c.collegeId))
                        .map((c) => c.id),
                    );
                    const nextCourses = formCourseIds.filter((cid) => validCourses.has(cid));
                    setFormCourseIds(nextCourses);
                    const allowedCourseSet =
                      nextCourses.length > 0 ? new Set(nextCourses) : validCourses;
                    const validBranches = new Set(
                      (masters?.branches ?? [])
                        .filter((b) => allowedCourseSet.has(b.courseId))
                        .map((b) => b.id),
                    );
                    setFormBranchIds(formBranchIds.filter((bid) => validBranches.has(bid)));
                  }}
                />

                <MultiSelectDropdown
                  label="Course(s)"
                  placeholder="All Courses in Selected College(s)"
                  options={formCourses.map((c) => {
                    const colName = masters?.colleges?.find((col) => col.id === c.collegeId)?.name;
                    return {
                      id: c.id,
                      label: c.name,
                      sublabel: formCollegeIds.length > 1 ? colName : undefined,
                    };
                  })}
                  selectedIds={formCourseIds}
                  onChange={(nextCrs) => {
                    const limitedCrs = editingEvent ? nextCrs.slice(-1) : nextCrs;
                    setFormCourseIds(limitedCrs);
                    const validBranches = new Set(
                      (masters?.branches ?? [])
                        .filter((b) =>
                          limitedCrs.length > 0
                            ? limitedCrs.includes(b.courseId)
                            : formCourses.some((c) => c.id === b.courseId),
                        )
                        .map((b) => b.id),
                    );
                    setFormBranchIds(formBranchIds.filter((bid) => validBranches.has(bid)));
                  }}
                />
              </div>

              <MultiSelectDropdown
                label="Branch(es) / Department(s) *"
                placeholder="Select Branch(es)"
                options={formBranches.map((b) => {
                  const crs = masters?.courses?.find((c) => c.id === b.courseId);
                  return {
                    id: b.id,
                    label: b.name,
                    sublabel: crs?.name,
                  };
                })}
                selectedIds={formBranchIds}
                onChange={(nextBrs) =>
                  setFormBranchIds(editingEvent ? nextBrs.slice(-1) : nextBrs)
                }
              />

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Target Years (leave unselected for All Years)
                </label>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => setFormTargetYears([])}
                    className={cn(
                      "rounded-full border px-3 py-1 text-xs font-semibold cursor-pointer transition-colors",
                      formTargetYears.length === 0
                        ? "border-primary bg-primary text-white"
                        : "border-border bg-white text-slate-700 hover:bg-slate-50",
                    )}
                  >
                    All Years
                  </button>
                  {yearOptions.map((yr) => {
                    const active = formTargetYears.includes(yr);
                    return (
                      <button
                        key={yr}
                        type="button"
                        onClick={() => handleToggleFormYear(yr)}
                        className={cn(
                          "rounded-full border px-3 py-1 text-xs font-semibold cursor-pointer transition-colors",
                          active
                            ? "border-indigo-600 bg-indigo-600 text-white"
                            : "border-border bg-white text-slate-700 hover:bg-slate-50",
                        )}
                      >
                        Year {yr}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Event Title *
                </label>
                <input
                  type="text"
                  value={formTitle}
                  onChange={(e) => setFormTitle(e.target.value)}
                  placeholder="e.g., Guest Lecture on AI, Hackathon, Parent-Teacher Meet"
                  className="h-9 w-full rounded-md border border-border-strong bg-white px-3 text-sm"
                  required
                />
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Event Date *
                  </label>
                  <input
                    type="date"
                    value={formEventDate}
                    onChange={(e) => setFormEventDate(e.target.value)}
                    className="h-9 w-full rounded-md border border-border-strong bg-white px-3 text-sm"
                    required
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    End Date (Optional)
                  </label>
                  <input
                    type="date"
                    value={formEndDate}
                    min={formEventDate}
                    onChange={(e) => setFormEndDate(e.target.value)}
                    className="h-9 w-full rounded-md border border-border-strong bg-white px-3 text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Description
                </label>
                <textarea
                  rows={3}
                  value={formDescription}
                  onChange={(e) => setFormDescription(e.target.value)}
                  placeholder="Event agenda, venue, timings, instructions..."
                  className="w-full rounded-md border border-border-strong bg-white p-2.5 text-sm"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Attach File (PDF, Image, Doc, etc.)
                </label>
                {editingEvent?.fileName && !removeExistingFile && !formFile ? (
                  <div className="mb-2 flex items-center justify-between rounded-md border border-border bg-slate-50 px-3 py-2 text-xs">
                    <span className="font-semibold text-navy-900 truncate">
                      Current: {editingEvent.fileName}
                    </span>
                    <button
                      type="button"
                      onClick={() => setRemoveExistingFile(true)}
                      className="text-rose-600 font-semibold hover:underline cursor-pointer"
                    >
                      Remove
                    </button>
                  </div>
                ) : null}
                <label className="flex items-center justify-center gap-2 rounded-lg border-2 border-dashed border-border-strong bg-slate-50/70 px-4 py-3 text-xs font-semibold text-slate-600 hover:bg-slate-100 cursor-pointer">
                  <Upload className="h-4 w-4 text-indigo-600" />
                  <span>
                    {formFile
                      ? `${formFile.name} (${formatFileSize(formFile.size)})`
                      : "Click to choose a file to attach"}
                  </span>
                  <input
                    type="file"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0] ?? null;
                      setFormFile(f);
                      if (f) setRemoveExistingFile(false);
                    }}
                  />
                </label>
              </div>

              <div className="flex items-center justify-end gap-2 border-t border-border pt-3">
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => setModalOpen(false)}
                  disabled={saving}
                >
                  Cancel
                </Button>
                <Button type="submit" disabled={saving}>
                  {saving ? (
                    <>
                      <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />
                      Saving...
                    </>
                  ) : editingEvent ? (
                    "Update Event"
                  ) : (
                    "Post Event"
                  )}
                </Button>
              </div>
            </form>
          </Card>
        </div>
      ) : null}
    </div>
  );
}
