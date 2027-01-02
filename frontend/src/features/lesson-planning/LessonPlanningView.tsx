"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  BookOpen,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Eye,
  FlaskConical,
  Layers,
  ListChecks,
  Plus,
  Printer,
  RotateCcw,
  Save,
  Search,
  Send,
  Sparkles,
  Trash2,
  Users,
  XCircle,
} from "lucide-react";
import { useAcademicContext } from "@/components/layout/AcademicProvider";
import { useAuth } from "@/components/auth/AuthProvider";
import { isTeachingStaffOnly } from "@/lib/teaching-scope";
import { PageHeader } from "@/components/ui/PageHeader";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { apiFetch } from "@/lib/api";
import { cn } from "@/lib/cn";
import { useLoading } from "@/context/LoadingContext";
import type { AssignedSubjectItem } from "@/features/subjects/MySubjectsView";
import { printLessonPlan } from "./printLessonPlan";

type FacultyDashboardPayload = {
  faculty: {
    id: number | null;
    staffLinkId: number | null;
    hrmsEmployeeId: string | null;
    name: string;
    department: string;
    role: string;
  };
  assignedSubjects?: AssignedSubjectItem[];
};

type PlanType = "units" | "experiments";
type LessonPlanStatus = "draft" | "pending_hod" | "approved" | "rejected";

type TopicDraft = {
  topicOrder: number;
  topicName: string;
  slotsCount: number;
  notes?: string | null;
};

type UnitDraft = {
  unitNumber: number;
  unitTitle: string;
  topicCount: number;
  topics: TopicDraft[];
};

type LessonPlanDto = {
  id: number;
  facultyStaffLinkId: number | null;
  facultyUserId: number;
  facultyName: string | null;
  subjectId: number;
  subjectCode: string | null;
  subjectName: string;
  courseName: string | null;
  branchId: number;
  branchName: string | null;
  yearOfStudy: number | null;
  semesterNumber: number | null;
  sectionName: string | null;
  batch: string | null;
  academicYear: string;
  planType: PlanType;
  unitCount: number;
  status: LessonPlanStatus;
  submittedAt: string | null;
  reviewedByUserId: number | null;
  reviewedByName: string | null;
  reviewedAt: string | null;
  reviewRemarks: string | null;
  totalTopics: number;
  totalSlots: number;
  units: UnitDraft[];
  createdAt: string;
  updatedAt: string;
};

type OverviewItem = {
  key: string;
  facultyStaffLinkId: number | null;
  facultyName: string;
  facultyHrmsId: string | null;
  facultyDepartment: string | null;
  subjectId: number;
  subjectCode: string | null;
  subjectName: string;
  slotType: string;
  weeklyPeriods: number;
  timetableActualSlots: number;
  timetableActualIsEstimated: boolean;
  hasSlotConflict: boolean;
  slotDifference: number;
  collegeId: number | null;
  courseId: number | null;
  branchId: number;
  yearOfStudy: number | null;
  semesterNumber: number | null;
  sectionName: string | null;
  batch: string | null;
  academicYear: string;
  status: "planned" | "pending";
  reviewStatus: LessonPlanStatus | null;
  lessonPlan: LessonPlanDto | null;
};

type OverviewResponse = {
  summary: {
    totalAssignments: number;
    plannedCount: number;
    pendingCount: number;
    draftCount: number;
    pendingHodCount: number;
    approvedCount: number;
    rejectedCount: number;
    conflictCount: number;
    totalTopics: number;
    totalSlots: number;
    totalTimetableActualSlots: number;
  };
  items: OverviewItem[];
};

function renderReviewBadge(status: LessonPlanStatus | null | undefined) {
  if (status === "approved") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700">
        <CheckCircle2 className="h-3 w-3" />
        Approved
      </span>
    );
  }
  if (status === "pending_hod") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-indigo-200 bg-indigo-50 px-2.5 py-0.5 text-xs font-semibold text-indigo-700">
        <Send className="h-3 w-3" />
        For HOD Review
      </span>
    );
  }
  if (status === "rejected") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-rose-200 bg-rose-50 px-2.5 py-0.5 text-xs font-semibold text-rose-700">
        <XCircle className="h-3 w-3" />
        Changes Requested
      </span>
    );
  }
  if (status === "draft") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-slate-300 bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-700">
        <Clock className="h-3 w-3" />
        Draft
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-xs font-semibold text-amber-800">
      <Clock className="h-3 w-3" />
      Pending
    </span>
  );
}

function isSubjectLab(sub: {
  slotType?: string | null;
  subjectName?: string | null;
}) {
  if (sub.slotType?.toLowerCase() === "lab") return true;
  const name = (sub.subjectName || "").toLowerCase();
  return /\blab\b|\blaboratory\b/.test(name);
}

function subjectClassKey(sub: {
  subjectId: number;
  branchId: number;
  yearOfStudy: number | null;
  semesterNumber: number | null;
  sectionName: string | null;
  academicYear?: string | null;
}) {
  return [
    sub.subjectId,
    sub.branchId,
    sub.yearOfStudy ?? "",
    sub.semesterNumber ?? "",
    sub.sectionName ?? "",
    sub.academicYear ?? "",
  ].join("::");
}

function createDefaultUnits(count = 5): UnitDraft[] {
  return Array.from({ length: count }, (_, idx) => ({
    unitNumber: idx + 1,
    unitTitle: `Unit ${idx + 1}`,
    topicCount: 0,
    topics: [],
  }));
}

function createDefaultExperiments(count = 10): UnitDraft[] {
  return Array.from({ length: count }, (_, idx) => ({
    unitNumber: idx + 1,
    unitTitle: `Experiment ${idx + 1}`,
    topicCount: 1,
    topics: [
      {
        topicOrder: 1,
        topicName: "",
        slotsCount: 2,
      },
    ],
  }));
}

function resizeTopicsForUnit(unit: UnitDraft, nextCount: number): UnitDraft {
  const clamped = Math.max(0, Math.min(100, nextCount));
  const current = [...unit.topics];
  if (clamped > current.length) {
    for (let i = current.length; i < clamped; i++) {
      current.push({
        topicOrder: i + 1,
        topicName: "",
        slotsCount: 1,
      });
    }
  } else if (clamped < current.length) {
    current.length = clamped;
  }
  const reindexed = current.map((t, idx) => ({ ...t, topicOrder: idx + 1 }));
  return {
    ...unit,
    topicCount: clamped,
    topics: reindexed,
  };
}

function resizeExperimentsList(units: UnitDraft[], nextCount: number): UnitDraft[] {
  const clamped = Math.max(1, Math.min(60, nextCount));
  const current = [...units];
  if (clamped > current.length) {
    for (let i = current.length; i < clamped; i++) {
      current.push({
        unitNumber: i + 1,
        unitTitle: `Experiment ${i + 1}`,
        topicCount: 1,
        topics: [
          {
            topicOrder: 1,
            topicName: "",
            slotsCount: 2,
          },
        ],
      });
    }
  } else if (clamped < current.length) {
    current.length = clamped;
  }
  return current.map((u, idx) => ({
    ...u,
    unitNumber: idx + 1,
    unitTitle: u.unitTitle.startsWith("Experiment ") ? `Experiment ${idx + 1}` : u.unitTitle,
  }));
}

export function LessonPlanningView() {
  const { filters, masters } = useAcademicContext();
  const { authorization, hasAnyPermission } = useAuth();
  const { startLoading, stopLoading } = useLoading();

  const teachingStaffOnly = isTeachingStaffOnly(authorization);
  const canViewOversight =
    !teachingStaffOnly &&
    hasAnyPermission(
      "timetable.view",
      "combined_timetable.view",
      "faculty.view",
      "workload.view",
      "reports.view",
      "settings.view",
      "attendance_analytics.view",
    );

  const [viewTab, setViewTab] = useState<"my" | "oversight">(() =>
    canViewOversight ? "oversight" : "my",
  );
  const [faculty, setFaculty] = useState<FacultyDashboardPayload["faculty"] | null>(null);
  const [subjects, setSubjects] = useState<AssignedSubjectItem[]>([]);
  const [plans, setPlans] = useState<LessonPlanDto[]>([]);
  const [overview, setOverview] = useState<OverviewResponse | null>(null);
  const [statusFilter, setStatusFilter] = useState<
    "all" | "pending" | "draft" | "pending_hod" | "approved" | "rejected" | "conflict"
  >("all");
  const [inspectedItem, setInspectedItem] = useState<OverviewItem | null>(null);
  const [reviewRemarks, setReviewRemarks] = useState("");
  const [reviewing, setReviewing] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [search, setSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState<"all" | "theory" | "lab">("all");
  const [selectedAcademicYear, setSelectedAcademicYear] = useState<string>("");
  const [selectedCollegeId, setSelectedCollegeId] = useState<number | "all">(
    () => filters.collegeId,
  );
  const [selectedCourseId, setSelectedCourseId] = useState<number | "all">(
    () => filters.courseId,
  );
  const [selectedBranchId, setSelectedBranchId] = useState<number | "all">(
    () => filters.branchId,
  );
  const [selectedYear, setSelectedYear] = useState<number | "all">(
    () => (filters.year !== "all" ? filters.year : "all"),
  );
  const [selectedSemester, setSelectedSemester] = useState<number | "all">(
    () => (filters.semester !== "all" ? filters.semester : "all"),
  );
  const [selectedSection, setSelectedSection] = useState<string>("all");

  // Keep local college/course/branch/year/semester filters in sync with global header filters
  useEffect(() => {
    if (filters.collegeId !== "all") setSelectedCollegeId(filters.collegeId);
    if (filters.courseId !== "all") setSelectedCourseId(filters.courseId);
    if (filters.branchId !== "all") setSelectedBranchId(filters.branchId);
    if (filters.year !== "all") setSelectedYear(filters.year);
    if (filters.semester !== "all") setSelectedSemester(filters.semester);
    setSelectedSection("all");
  }, [filters.collegeId, filters.courseId, filters.branchId, filters.year, filters.semester]);

  // Editor state
  const [selectedSubject, setSelectedSubject] = useState<AssignedSubjectItem | null>(null);
  const [targetFaculty, setTargetFaculty] = useState<{
    staffLinkId: number | null;
    name: string | null;
    hrmsId: string | null;
  } | null>(null);
  const [editingPlanId, setEditingPlanId] = useState<number | undefined>(undefined);
  const [copySourcePromptPlan, setCopySourcePromptPlan] = useState<LessonPlanDto | null>(null);
  const [editingPlanStatus, setEditingPlanStatus] = useState<LessonPlanStatus>("draft");
  const [editingReviewRemarks, setEditingReviewRemarks] = useState<string | null>(null);
  const [editingReviewedByName, setEditingReviewedByName] = useState<string | null>(null);
  const [planType, setPlanType] = useState<PlanType>("units");
  const [units, setUnits] = useState<UnitDraft[]>(() => createDefaultUnits(5));
  const [activeUnitIdx, setActiveUnitIdx] = useState(0);
  const [experimentsCountInput, setExperimentsCountInput] = useState("10");

  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [statusMessage, setStatusMessage] = useState<{ type: "success" | "error"; text: string } | null>(null);

  const defaultAY =
    filters.academicYear ||
    masters?.defaults?.academicYear ||
    masters?.academicYears?.find((y) => y.isActive)?.label ||
    "2026-2027";
  const currentAY = selectedAcademicYear || defaultAY;

  const academicYearOptions = useMemo(() => {
    const activeLabel =
      masters?.academicYears?.find((y) => y.isActive)?.label ||
      masters?.defaults?.academicYear ||
      defaultAY;
    const match = /^(\d{4})/.exec(activeLabel);
    const baseStart = match ? Number(match[1]) : new Date().getFullYear();

    // Show 1 future year, the active year, and 4 past years
    const allowedLabels = new Set<string>();
    for (let offset = 1; offset >= -4; offset -= 1) {
      const y = baseStart + offset;
      allowedLabels.add(`${y}-${y + 1}`);
    }

    const fromMasters = (masters?.academicYears ?? []).filter((ay) =>
      allowedLabels.has(ay.label),
    );
    if (fromMasters.length > 0) {
      return fromMasters;
    }

    return [...allowedLabels].map((label, idx) => ({
      id: idx + 1,
      label,
      isActive: label === activeLabel,
    }));
  }, [masters?.academicYears, masters?.defaults?.academicYear, defaultAY]);

  const branchById = useMemo(() => {
    const map = new Map<number, { id: number; name: string; courseId: number }>();
    for (const b of masters?.branches ?? []) {
      map.set(b.id, b);
    }
    return map;
  }, [masters?.branches]);

  const courseById = useMemo(() => {
    const map = new Map<number, { id: number; name: string; collegeId: number }>();
    for (const c of masters?.courses ?? []) {
      map.set(c.id, c);
    }
    return map;
  }, [masters?.courses]);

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

  const yearOptionsList = useMemo(
    () => (masters?.yearOptions?.length ? masters.yearOptions : [1, 2, 3, 4]),
    [masters?.yearOptions],
  );

  const semesterOptionsList = useMemo(
    () => (masters?.semesterOptions?.length ? masters.semesterOptions : [1, 2, 3, 4, 5, 6, 7, 8]),
    [masters?.semesterOptions],
  );

  // Auto-select specific College, Course, Branch, Year, and Semester instead of "All"
  useEffect(() => {
    const colleges = masters?.colleges ?? [];
    if (colleges.length === 0) return;

    if (
      selectedCollegeId === "all" ||
      !colleges.some((c) => c.id === selectedCollegeId)
    ) {
      const nextCol =
        filters.collegeId !== "all" && colleges.some((c) => c.id === filters.collegeId)
          ? filters.collegeId
          : colleges[0].id;
      setSelectedCollegeId(nextCol);
      return;
    }

    if (
      availableCourses.length > 0 &&
      (selectedCourseId === "all" || !availableCourses.some((c) => c.id === selectedCourseId))
    ) {
      const nextCrs =
        filters.courseId !== "all" && availableCourses.some((c) => c.id === filters.courseId)
          ? filters.courseId
          : availableCourses[0].id;
      setSelectedCourseId(nextCrs);
      return;
    }

    if (
      availableBranches.length > 0 &&
      (selectedBranchId === "all" || !availableBranches.some((b) => b.id === selectedBranchId))
    ) {
      const nextBr =
        filters.branchId !== "all" && availableBranches.some((b) => b.id === filters.branchId)
          ? filters.branchId
          : availableBranches[0].id;
      setSelectedBranchId(nextBr);
      return;
    }

    if (
      yearOptionsList.length > 0 &&
      (selectedYear === "all" || !yearOptionsList.includes(selectedYear))
    ) {
      const nextYr =
        filters.year !== "all" && yearOptionsList.includes(filters.year)
          ? filters.year
          : yearOptionsList[0];
      setSelectedYear(nextYr);
    }

    if (
      semesterOptionsList.length > 0 &&
      (selectedSemester === "all" || !semesterOptionsList.includes(selectedSemester))
    ) {
      const nextSem =
        filters.semester !== "all" && semesterOptionsList.includes(filters.semester)
          ? filters.semester
          : semesterOptionsList[0];
      setSelectedSemester(nextSem);
    }
  }, [
    masters?.colleges,
    availableCourses,
    availableBranches,
    yearOptionsList,
    semesterOptionsList,
    selectedCollegeId,
    selectedCourseId,
    selectedBranchId,
    selectedYear,
    selectedSemester,
    filters.collegeId,
    filters.courseId,
    filters.branchId,
    filters.year,
    filters.semester,
  ]);

  const availableSections = useMemo(() => {
    const names = new Set<string>();
    const branchIdsInScope = new Set(availableBranches.map((b) => b.id));
    for (const s of masters?.sections ?? []) {
      if (selectedBranchId !== "all" && s.branchId !== selectedBranchId) continue;
      if (selectedBranchId === "all" && branchIdsInScope.size > 0 && !branchIdsInScope.has(s.branchId)) {
        continue;
      }
      if (s.name?.trim()) names.add(s.name.trim());
    }
    for (const item of overview?.items ?? []) {
      if (selectedBranchId !== "all" && item.branchId !== selectedBranchId) continue;
      if (
        selectedBranchId === "all" &&
        (selectedCollegeId !== "all" || selectedCourseId !== "all") &&
        !branchIdsInScope.has(item.branchId)
      ) {
        continue;
      }
      if (item.sectionName?.trim()) names.add(item.sectionName.trim());
    }
    for (const sub of subjects) {
      if (selectedBranchId !== "all" && sub.branchId !== selectedBranchId) continue;
      if (
        selectedBranchId === "all" &&
        (selectedCollegeId !== "all" || selectedCourseId !== "all") &&
        !branchIdsInScope.has(sub.branchId)
      ) {
        continue;
      }
      if (sub.sectionName?.trim()) names.add(sub.sectionName.trim());
    }
    return [...names].sort((a, b) => a.localeCompare(b));
  }, [
    masters?.sections,
    availableBranches,
    selectedCollegeId,
    selectedCourseId,
    selectedBranchId,
    overview?.items,
    subjects,
  ]);

  const loadData = useCallback(async (signal?: AbortSignal) => {
    setLoading(true);
    setError(null);
    startLoading();
    try {
      const effectiveCollegeId =
        selectedCollegeId !== "all" ? selectedCollegeId : filters.collegeId;
      const effectiveCourseId =
        selectedCourseId !== "all" ? selectedCourseId : filters.courseId;
      const effectiveBranchId =
        selectedBranchId !== "all" ? selectedBranchId : filters.branchId;

      const overviewReady =
        canViewOversight &&
        effectiveCollegeId !== "all" &&
        effectiveCourseId !== "all" &&
        effectiveBranchId !== "all" &&
        selectedYear !== "all" &&
        selectedSemester !== "all";

      const overviewParams = new URLSearchParams();
      if (currentAY) overviewParams.set("academicYear", currentAY);
      if (selectedSemester !== "all") overviewParams.set("semester", String(selectedSemester));
      if (selectedYear !== "all") overviewParams.set("yearOfStudy", String(selectedYear));
      if (selectedSection !== "all") overviewParams.set("sectionName", selectedSection);
      if (effectiveCollegeId !== "all") overviewParams.set("collegeId", String(effectiveCollegeId));
      if (effectiveCourseId !== "all") overviewParams.set("courseId", String(effectiveCourseId));
      if (effectiveBranchId !== "all") overviewParams.set("branchId", String(effectiveBranchId));

      const shouldFetchMyData = !canViewOversight || viewTab === "my";
      const dashParams = new URLSearchParams();
      if (filters.date) dashParams.set("date", filters.date);

      const planParams = new URLSearchParams();
      if (currentAY) planParams.set("academicYear", currentAY);

      const [dashRes, planRes, overviewRes] = await Promise.all([
        shouldFetchMyData
          ? apiFetch(`/faculty/dashboard?${dashParams.toString()}`, { signal })
          : Promise.resolve(null),
        shouldFetchMyData
          ? apiFetch(`/lesson-plans?${planParams.toString()}`, { signal })
          : Promise.resolve(null),
        overviewReady
          ? apiFetch(`/lesson-plans/overview?${overviewParams.toString()}`, { signal })
          : Promise.resolve(null),
      ]);

      if (signal?.aborted) return;

      if (dashRes) {
        if (dashRes.ok) {
          const dashJson = (await dashRes.json()) as FacultyDashboardPayload;
          setFaculty(dashJson.faculty);
          setSubjects(dashJson.assignedSubjects ?? []);
        } else if (!canViewOversight) {
          throw new Error("Failed to load your assigned subjects.");
        }
      }

      if (planRes && planRes.ok) {
        const planJson = (await planRes.json()) as { lessonPlans?: LessonPlanDto[] };
        setPlans(planJson.lessonPlans ?? []);
      }

      if (overviewRes && overviewRes.ok) {
        const overviewJson = (await overviewRes.json()) as OverviewResponse;
        setOverview(overviewJson);
      }
    } catch (err) {
      if ((err as { name?: string })?.name === "AbortError") return;
      setError(err instanceof Error ? err.message : "Failed to load lesson planning data.");
    } finally {
      if (!signal?.aborted) {
        setLoading(false);
        stopLoading();
      }
    }
  }, [
    canViewOversight,
    viewTab,
    currentAY,
    filters.branchId,
    filters.collegeId,
    filters.courseId,
    filters.date,
    selectedBranchId,
    selectedCollegeId,
    selectedCourseId,
    selectedSection,
    selectedSemester,
    selectedYear,
    startLoading,
    stopLoading,
  ]);

  useEffect(() => {
    if (canViewOversight && subjects.length === 0) {
      setViewTab("oversight");
    }
  }, [canViewOversight, subjects.length]);

  useEffect(() => {
    const controller = new AbortController();
    void loadData(controller.signal);
    return () => controller.abort();
  }, [loadData]);

  const plansBySubjectKey = useMemo(() => {
    const map = new Map<string, LessonPlanDto>();
    for (const p of plans) {
      map.set(
        subjectClassKey({
          subjectId: p.subjectId,
          branchId: p.branchId,
          yearOfStudy: p.yearOfStudy,
          semesterNumber: p.semesterNumber,
          sectionName: p.sectionName,
          academicYear: p.academicYear,
        }),
        p,
      );
    }
    return map;
  }, [plans]);

  const filteredSubjects = useMemo(() => {
    return subjects.filter((sub) => {
      const isLab = isSubjectLab(sub);
      if (typeFilter === "theory" && isLab) return false;
      if (typeFilter === "lab" && !isLab) return false;
      if (search.trim()) {
        const q = search.trim().toLowerCase();
        const hay = `${sub.subjectName} ${sub.subjectCode} ${sub.branchName} ${sub.courseName} ${sub.sectionName ?? ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [subjects, typeFilter, search]);

  const filteredOverviewItems = useMemo(() => {
    const items = overview?.items ?? [];
    return items.filter((item) => {
      if (selectedYear !== "all" && item.yearOfStudy !== selectedYear) return false;
      if (selectedSemester !== "all" && item.semesterNumber !== selectedSemester) return false;
      if (selectedBranchId !== "all" && item.branchId !== selectedBranchId) return false;
      if (selectedSection !== "all" && (item.sectionName ?? "") !== selectedSection) return false;
      const branchMeta = branchById.get(item.branchId);
      const itemCourseId = item.courseId ?? branchMeta?.courseId;
      const courseMeta = itemCourseId ? courseById.get(itemCourseId) : undefined;
      const itemCollegeId = item.collegeId ?? courseMeta?.collegeId;
      if (selectedCourseId !== "all" && itemCourseId !== selectedCourseId) return false;
      if (selectedCollegeId !== "all" && itemCollegeId !== selectedCollegeId) return false;
      if (statusFilter === "pending" && item.status !== "pending") return false;
      if (statusFilter === "conflict" && !item.hasSlotConflict) return false;
      if (
        statusFilter !== "all" &&
        statusFilter !== "pending" &&
        statusFilter !== "conflict" &&
        item.reviewStatus !== statusFilter
      ) {
        return false;
      }
      const isLab = isSubjectLab(item);
      if (typeFilter === "theory" && isLab) return false;
      if (typeFilter === "lab" && !isLab) return false;
      if (search.trim()) {
        const q = search.trim().toLowerCase();
        const hay = `${item.subjectName} ${item.subjectCode ?? ""} ${item.facultyName} ${item.facultyDepartment ?? ""} ${item.facultyHrmsId ?? ""} ${item.sectionName ?? ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [
    overview,
    selectedYear,
    selectedSemester,
    selectedBranchId,
    selectedSection,
    selectedCourseId,
    selectedCollegeId,
    branchById,
    courseById,
    statusFilter,
    typeFilter,
    search,
  ]);

  const sectionBreakdown = useMemo(() => {
    const map = new Map<
      string,
      {
        section: string;
        total: number;
        approved: number;
        draft: number;
        pendingHod: number;
        pending: number;
      }
    >();
    for (const item of filteredOverviewItems) {
      const sec = item.sectionName?.trim() || "Unassigned";
      const entry = map.get(sec) ?? {
        section: sec,
        total: 0,
        approved: 0,
        draft: 0,
        pendingHod: 0,
        pending: 0,
      };
      entry.total += 1;
      if (item.status === "planned" && item.lessonPlan) {
        if (item.lessonPlan.status === "approved") entry.approved += 1;
        else if (item.lessonPlan.status === "draft") entry.draft += 1;
        else if (item.lessonPlan.status === "pending_hod") entry.pendingHod += 1;
      } else {
        entry.pending += 1;
      }
      map.set(sec, entry);
    }
    return [...map.values()].sort((a, b) => a.section.localeCompare(b.section));
  }, [filteredOverviewItems]);

  const openSubjectPlanner = (sub: AssignedSubjectItem) => {
    setStatusMessage(null);
    setTargetFaculty(null);
    const key = subjectClassKey({
      ...sub,
      academicYear: sub.academicYear || currentAY,
    });
    const existing = plansBySubjectKey.get(key);
    openEditorWithPlan(sub, existing ?? null);
  };

  const openOverviewItemEditor = (item: OverviewItem) => {
    setStatusMessage(null);
    const branchMeta = branchById.get(item.branchId);
    const courseMeta = branchMeta ? courseById.get(branchMeta.courseId) : undefined;
    const sub: AssignedSubjectItem = {
      subjectId: item.subjectId,
      subjectCode: item.subjectCode || "",
      subjectName: item.subjectName,
      sectionName: item.sectionName,
      batch: item.batch,
      yearOfStudy: item.yearOfStudy,
      semesterNumber: item.semesterNumber,
      academicYear: item.academicYear,
      branchId: item.branchId,
      branchName: branchMeta?.name || item.facultyDepartment || "",
      courseName: courseMeta?.name || "",
      slotType: item.slotType || "theory",
      weeklyPeriods: item.weeklyPeriods,
      timetableActualSlots: item.timetableActualSlots,
      timetableActualIsEstimated: item.timetableActualIsEstimated,
      studentCount: 0,
    };
    setTargetFaculty({
      staffLinkId: item.facultyStaffLinkId,
      name: item.facultyName,
      hrmsId: item.facultyHrmsId,
    });
    setInspectedItem(null);
    openEditorWithPlan(sub, item.lessonPlan);
  };

  const applyPrefillFromPlan = (source: LessonPlanDto) => {
    setPlanType(source.planType);
    if (source.planType === "experiments") {
      const expUnits =
        source.units.length > 0
          ? source.units.map((u, idx) => ({
              unitNumber: idx + 1,
              unitTitle: u.unitTitle || `Experiment ${idx + 1}`,
              topicCount: 1,
              topics:
                u.topics.length > 0
                  ? u.topics.map((t, tIdx) => ({
                      topicOrder: tIdx + 1,
                      topicName: t.topicName,
                      slotsCount: Number(t.slotsCount) || 2,
                      notes: t.notes ?? null,
                    }))
                  : [{ topicOrder: 1, topicName: u.unitTitle || "", slotsCount: 2 }],
            }))
          : createDefaultExperiments(source.unitCount || 10);
      setUnits(expUnits);
      setExperimentsCountInput(String(expUnits.length));
    } else {
      const loadedUnits =
        source.units.length > 0
          ? source.units.map((u, idx) => ({
              unitNumber: idx + 1,
              unitTitle: u.unitTitle || `Unit ${idx + 1}`,
              topicCount: u.topics.length,
              topics: u.topics.map((t, tIdx) => ({
                topicOrder: tIdx + 1,
                topicName: t.topicName,
                slotsCount: Number(t.slotsCount) || 1,
                notes: t.notes ?? null,
              })),
            }))
          : createDefaultUnits(5);
      setUnits(loadedUnits);
    }
    setActiveUnitIdx(0);
    setCopySourcePromptPlan(null);
    setStatusMessage({
      type: "success",
      text: `Prefilled lesson plan from ${source.sectionName ? `Section ${source.sectionName}` : source.branchName || "existing section"}. Review and save or submit.`,
    });
  };

  const openEditorWithPlan = (sub: AssignedSubjectItem, existing: LessonPlanDto | null) => {
    setSelectedSubject(sub);
    setCopySourcePromptPlan(null);

    if (existing) {
      setEditingPlanId(existing.id);
      setEditingPlanStatus(existing.status || "draft");
      setEditingReviewRemarks(existing.reviewRemarks ?? null);
      setEditingReviewedByName(existing.reviewedByName ?? null);
      setPlanType(existing.planType);
      if (existing.planType === "experiments") {
        const expUnits =
          existing.units.length > 0
            ? existing.units.map((u, idx) => ({
                unitNumber: idx + 1,
                unitTitle: u.unitTitle || `Experiment ${idx + 1}`,
                topicCount: 1,
                topics:
                  u.topics.length > 0
                    ? u.topics
                    : [{ topicOrder: 1, topicName: u.unitTitle || "", slotsCount: 2 }],
              }))
            : createDefaultExperiments(existing.unitCount || 10);
        setUnits(expUnits);
        setExperimentsCountInput(String(expUnits.length));
      } else {
        const loadedUnits =
          existing.units.length > 0
            ? existing.units.map((u, idx) => ({
                unitNumber: idx + 1,
                unitTitle: u.unitTitle || `Unit ${idx + 1}`,
                topicCount: u.topics.length,
                topics: u.topics.map((t, tIdx) => ({
                  topicOrder: tIdx + 1,
                  topicName: t.topicName,
                  slotsCount: Number(t.slotsCount) || 1,
                  notes: t.notes ?? null,
                })),
              }))
            : createDefaultUnits(5);
        setUnits(loadedUnits);
      }
      setActiveUnitIdx(0);
    } else {
      const isLab = isSubjectLab(sub);
      setEditingPlanId(undefined);
      setEditingPlanStatus("draft");
      setEditingReviewRemarks(null);
      setEditingReviewedByName(null);
      if (isLab) {
        setPlanType("experiments");
        setUnits(createDefaultExperiments(10));
        setExperimentsCountInput("10");
      } else {
        setPlanType("units");
        setUnits(createDefaultUnits(5));
      }
      setActiveUnitIdx(0);

      // Check if an existing lesson plan for the same subject/code exists in another section
      const candidatePool: LessonPlanDto[] = [...plans];
      for (const item of overview?.items ?? []) {
        if (item.lessonPlan && !candidatePool.some((p) => p.id === item.lessonPlan!.id)) {
          candidatePool.push(item.lessonPlan);
        }
      }
      const subCodeNorm = (sub.subjectCode || "").trim().toLowerCase();
      const subSecNorm = (sub.sectionName || "").trim().toLowerCase();
      const subAyNorm = (sub.academicYear || filters.academicYear || "").trim().toLowerCase();
      const statusRank: Record<LessonPlanStatus, number> = {
        approved: 4,
        pending_hod: 3,
        draft: 2,
        rejected: 1,
      };
      const matching = candidatePool
        .filter((p) => {
          const sameSubjectId = Number(p.subjectId) === Number(sub.subjectId);
          const pCodeNorm = (p.subjectCode || "").trim().toLowerCase();
          const sameSubjectCode = Boolean(subCodeNorm && pCodeNorm && subCodeNorm === pCodeNorm);
          if (!sameSubjectId && !sameSubjectCode) return false;
          if (subAyNorm && p.academicYear && p.academicYear.trim().toLowerCase() !== subAyNorm) {
            return false;
          }
          const pSecNorm = (p.sectionName || "").trim().toLowerCase();
          if (Number(p.branchId) === Number(sub.branchId) && pSecNorm === subSecNorm) {
            return false;
          }
          return p.units.some((u) => u.topics.some((t) => t.topicName.trim().length > 0));
        })
        .sort((a, b) => {
          const rankDiff = (statusRank[b.status] ?? 0) - (statusRank[a.status] ?? 0);
          if (rankDiff !== 0) return rankDiff;
          return (b.updatedAt || "").localeCompare(a.updatedAt || "");
        });

      if (matching.length > 0) {
        setCopySourcePromptPlan(matching[0]!);
      }
    }
  };

  const handlePlanTypeSwitch = (nextType: PlanType) => {
    if (nextType === planType) return;
    setStatusMessage(null);
    setPlanType(nextType);
    if (nextType === "units") {
      setUnits(createDefaultUnits(5));
      setActiveUnitIdx(0);
    } else {
      const count = Math.max(1, Math.min(60, Number(experimentsCountInput) || 10));
      setExperimentsCountInput(String(count));
      setUnits(createDefaultExperiments(count));
    }
  };

  const handleApplyExperimentsCount = (rawCount: number) => {
    const clamped = Math.max(1, Math.min(60, Math.floor(rawCount) || 1));
    setExperimentsCountInput(String(clamped));
    setUnits((prev) => resizeExperimentsList(prev, clamped));
  };

  const activeUnit = units[activeUnitIdx] ?? units[0];

  const handleActiveUnitTopicCountChange = (rawCount: number) => {
    if (!activeUnit) return;
    const count = Math.max(0, Math.min(100, Math.floor(rawCount) || 0));
    setUnits((prev) =>
      prev.map((u, idx) => (idx === activeUnitIdx ? resizeTopicsForUnit(u, count) : u)),
    );
  };

  const handleTopicFieldChange = (
    unitIdx: number,
    topicIdx: number,
    field: "topicName" | "slotsCount",
    value: string | number,
  ) => {
    setUnits((prev) =>
      prev.map((u, uI) => {
        if (uI !== unitIdx) return u;
        const nextTopics = u.topics.map((t, tI) => {
          if (tI !== topicIdx) return t;
          if (field === "topicName") {
            return { ...t, topicName: String(value) };
          }
          const num = Number(value);
          return { ...t, slotsCount: Number.isFinite(num) && num >= 0 ? num : 1 };
        });
        return {
          ...u,
          unitTitle:
            planType === "experiments" && field === "topicName" && topicIdx === 0
              ? String(value).trim() || `Experiment ${u.unitNumber}`
              : u.unitTitle,
          topics: nextTopics,
        };
      }),
    );
  };

  const handleAddTopicSlot = (unitIdx: number) => {
    setUnits((prev) =>
      prev.map((u, idx) =>
        idx === unitIdx ? resizeTopicsForUnit(u, u.topics.length + 1) : u,
      ),
    );
  };

  const handleRemoveTopicSlot = (unitIdx: number, topicIdx: number) => {
    setUnits((prev) =>
      prev.map((u, idx) => {
        if (idx !== unitIdx) return u;
        const next = u.topics
          .filter((_, tI) => tI !== topicIdx)
          .map((t, i) => ({ ...t, topicOrder: i + 1 }));
        return {
          ...u,
          topicCount: next.length,
          topics: next,
        };
      }),
    );
  };

  const handleAddUnit = () => {
    setUnits((prev) => {
      const nextNum = prev.length + 1;
      const next = [
        ...prev,
        {
          unitNumber: nextNum,
          unitTitle: `Unit ${nextNum}`,
          topicCount: 0,
          topics: [],
        },
      ];
      setActiveUnitIdx(next.length - 1);
      return next;
    });
  };

  const handleRemoveExperiment = (expIdx: number) => {
    setUnits((prev) => {
      if (prev.length <= 1) return prev;
      const next = prev
        .filter((_, idx) => idx !== expIdx)
        .map((u, idx) => ({ ...u, unitNumber: idx + 1 }));
      setExperimentsCountInput(String(next.length));
      return next;
    });
  };

  const totals = useMemo(() => {
    let topicCount = 0;
    let slotCount = 0;
    for (const u of units) {
      for (const t of u.topics) {
        if (t.topicName.trim()) {
          topicCount += 1;
          slotCount += Number(t.slotsCount) || 0;
        }
      }
    }
    return {
      unitCount: units.length,
      topicCount,
      slotCount: Math.round(slotCount * 10) / 10,
    };
  }, [units]);

  const handleSave = async (targetStatus: "draft" | "pending_hod" = "draft") => {
    if (!selectedSubject) return;
    setStatusMessage(null);

    if (totals.topicCount === 0) {
      setStatusMessage({
        type: "error",
        text:
          planType === "experiments"
            ? "Please enter at least one experiment name before saving."
            : "Please enter at least one topic name in any unit before saving.",
      });
      return;
    }

    setSaving(true);
    try {
      const branchMeta = branchById.get(selectedSubject.branchId);
      const courseMeta = branchMeta ? courseById.get(branchMeta.courseId) : undefined;
      const payload = {
        id: editingPlanId,
        subjectId: selectedSubject.subjectId,
        subjectCode: selectedSubject.subjectCode,
        subjectName: selectedSubject.subjectName,
        collegeId: courseMeta?.collegeId ?? null,
        courseId: branchMeta?.courseId ?? null,
        courseName: selectedSubject.courseName,
        branchId: selectedSubject.branchId,
        branchName: selectedSubject.branchName,
        yearOfStudy: selectedSubject.yearOfStudy,
        semesterNumber: selectedSubject.semesterNumber,
        sectionName: selectedSubject.sectionName,
        batch: selectedSubject.batch,
        academicYear: selectedSubject.academicYear || currentAY,
        facultyStaffLinkId: targetFaculty?.staffLinkId ?? null,
        facultyName: targetFaculty?.name ?? null,
        facultyHrmsId: targetFaculty?.hrmsId ?? null,
        planType,
        unitCount: units.length,
        status: targetStatus,
        units: units.map((u, idx) => ({
          unitNumber: idx + 1,
          unitTitle: u.unitTitle.trim() || (planType === "experiments" ? `Experiment ${idx + 1}` : `Unit ${idx + 1}`),
          topicCount: u.topics.filter((t) => t.topicName.trim()).length,
          topics: u.topics
            .filter((t) => t.topicName.trim())
            .map((t, tIdx) => ({
              topicOrder: tIdx + 1,
              topicName: t.topicName.trim(),
              slotsCount: Number(t.slotsCount) > 0 ? Number(t.slotsCount) : 1,
              notes: t.notes ?? null,
            })),
        })),
      };

      const res = await apiFetch("/lesson-plans", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const json = (await res.json()) as { lessonPlan?: LessonPlanDto; message?: string };
      if (!res.ok || !json.lessonPlan) {
        throw new Error(json.message || "Failed to save lesson plan.");
      }

      const saved = json.lessonPlan;
      setEditingPlanId(saved.id);
      setEditingPlanStatus(saved.status || targetStatus);
      setEditingReviewRemarks(saved.reviewRemarks ?? null);
      setEditingReviewedByName(saved.reviewedByName ?? null);
      setPlans((prev) => {
        const filtered = prev.filter((p) => p.id !== saved.id);
        return [saved, ...filtered];
      });
      setStatusMessage({
        type: "success",
        text:
          targetStatus === "pending_hod"
            ? "Lesson plan forwarded to HOD for review!"
            : "Lesson plan saved as draft.",
      });
      void loadData();
    } catch (err) {
      setStatusMessage({
        type: "error",
        text: err instanceof Error ? err.message : "Failed to save lesson plan.",
      });
    } finally {
      setSaving(false);
    }
  };

  const handleStartOver = async () => {
    if (!selectedSubject) return;
    setResetting(true);
    setStatusMessage(null);
    try {
      if (editingPlanId && (editingPlanStatus === "draft" || editingPlanStatus === "rejected")) {
        const res = await apiFetch(`/lesson-plans/${editingPlanId}`, {
          method: "DELETE",
        });
        if (!res.ok) {
          const json = (await res.json().catch(() => ({}))) as { message?: string };
          throw new Error(json.message || "Failed to reset draft lesson plan.");
        }
        setPlans((prev) => prev.filter((p) => p.id !== editingPlanId));
        setEditingPlanId(undefined);
      }

      const isLab = selectedSubject.slotType?.toLowerCase() === "lab";
      setEditingPlanStatus("draft");
      setEditingReviewRemarks(null);
      setEditingReviewedByName(null);
      if (isLab) {
        setPlanType("experiments");
        setUnits(createDefaultExperiments(10));
        setExperimentsCountInput("10");
      } else {
        setPlanType("units");
        setUnits(createDefaultUnits(5));
      }
      setActiveUnitIdx(0);
      setStatusMessage({
        type: "success",
        text: "Lesson plan reset. You can start over from scratch.",
      });
    } catch (err) {
      setStatusMessage({
        type: "error",
        text: err instanceof Error ? err.message : "Failed to start over.",
      });
    } finally {
      setResetting(false);
    }
  };

  const handleReview = async (planId: number, action: "approve" | "reject") => {
    setReviewing(true);
    setStatusMessage(null);
    try {
      const res = await apiFetch(`/lesson-plans/${planId}/review`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, remarks: reviewRemarks }),
      });
      const json = (await res.json()) as { lessonPlan?: LessonPlanDto; message?: string };
      if (!res.ok || !json.lessonPlan) {
        throw new Error(json.message || "Failed to submit review.");
      }
      const updated = json.lessonPlan;
      setInspectedItem((prev) =>
        prev
          ? {
              ...prev,
              status: "planned",
              reviewStatus: updated.status,
              lessonPlan: updated,
            }
          : prev,
      );
      setReviewRemarks("");
      setStatusMessage({
        type: "success",
        text:
          action === "approve"
            ? "Lesson plan approved!"
            : "Lesson plan returned to faculty for changes.",
      });
      void loadData();
    } catch (err) {
      setStatusMessage({
        type: "error",
        text: err instanceof Error ? err.message : "Failed to review lesson plan.",
      });
    } finally {
      setReviewing(false);
    }
  };

  const handleDelete = async () => {
    if (!editingPlanId) return;
    setDeleting(true);
    setStatusMessage(null);
    try {
      const res = await apiFetch(`/lesson-plans/${editingPlanId}`, {
        method: "DELETE",
      });
      if (!res.ok) {
        const json = (await res.json().catch(() => ({}))) as { message?: string };
        throw new Error(json.message || "Failed to delete lesson plan.");
      }
      setPlans((prev) => prev.filter((p) => p.id !== editingPlanId));
      setSelectedSubject(null);
      setEditingPlanId(undefined);
    } catch (err) {
      setStatusMessage({
        type: "error",
        text: err instanceof Error ? err.message : "Failed to delete lesson plan.",
      });
    } finally {
      setDeleting(false);
    }
  };

  // ==================== CREATION / EDITOR PAGE ====================
  if (selectedSubject) {
    const isLabSubject = isSubjectLab(selectedSubject);
    const isLockedForEdit =
      editingPlanStatus === "pending_hod" || editingPlanStatus === "approved";

    return (
      <div className="space-y-3 pb-20 sm:space-y-4 sm:pb-4">
        {copySourcePromptPlan ? (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
            <div className="w-full max-w-md rounded-2xl border border-border bg-white p-5 shadow-2xl space-y-4">
              <div className="flex items-start gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-indigo-50 text-indigo-700">
                  <Sparkles className="h-5 w-5" />
                </div>
                <div className="min-w-0 flex-1">
                  <h3 className="text-base font-bold text-navy-900">
                    Existing Lesson Plan Found
                  </h3>
                  <p className="mt-1 text-xs text-slate-600 leading-relaxed">
                    A{" "}
                    <span className="inline-block rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold uppercase text-navy-900">
                      {copySourcePromptPlan.status.replace("_", " ")}
                    </span>{" "}
                    lesson plan already exists for{" "}
                    <strong className="text-navy-900">
                      {copySourcePromptPlan.subjectName}
                      {copySourcePromptPlan.subjectCode ? ` (${copySourcePromptPlan.subjectCode})` : ""}
                    </strong>
                    .
                  </p>
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs space-y-1.5">
                <div className="font-semibold text-navy-900">
                  Source:{" "}
                  {copySourcePromptPlan.branchName || `Branch ${copySourcePromptPlan.branchId}`}
                  {copySourcePromptPlan.sectionName ? ` · Section ${copySourcePromptPlan.sectionName}` : ""}
                </div>
                <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-semibold text-slate-600">
                  <span className="rounded-md border border-border bg-white px-2 py-0.5">
                    {copySourcePromptPlan.unitCount}{" "}
                    {copySourcePromptPlan.planType === "experiments" ? "Experiments" : "Units"}
                  </span>
                  <span className="rounded-md border border-border bg-white px-2 py-0.5">
                    {copySourcePromptPlan.totalTopics} Topics
                  </span>
                  <span className="rounded-md border border-border bg-white px-2 py-0.5">
                    {copySourcePromptPlan.totalSlots} Slots
                  </span>
                </div>
              </div>

              <p className="text-xs font-medium text-slate-700">
                Fetch and prefill this lesson plan into{" "}
                <strong className="text-navy-900">
                  {selectedSubject.sectionName
                    ? `Section ${selectedSubject.sectionName}`
                    : selectedSubject.branchName}
                </strong>
                ?
              </p>

              <div className="flex flex-col-reverse gap-2 pt-2 border-t border-border sm:flex-row sm:items-center sm:justify-end">
                <Button
                  variant="secondary"
                  size="sm"
                  className="w-full whitespace-nowrap sm:w-auto"
                  onClick={() => setCopySourcePromptPlan(null)}
                >
                  Start Blank
                </Button>
                <Button
                  variant="primary"
                  size="sm"
                  className="w-full whitespace-nowrap sm:w-auto"
                  onClick={() => applyPrefillFromPlan(copySourcePromptPlan)}
                >
                  <Sparkles className="mr-1.5 h-3.5 w-3.5 shrink-0" />
                  Fetch & Prefill
                </Button>
              </div>
            </div>
          </div>
        ) : null}

        <PageHeader
          title="Create Lesson Plan"
          actions={
            <div className="flex flex-nowrap items-center gap-1.5 sm:flex-wrap sm:gap-2">
              <Button
                variant="secondary"
                size="sm"
                aria-label="Back to Subjects"
                className="shrink-0 px-2.5 sm:px-3"
                onClick={() => {
                  setSelectedSubject(null);
                  setStatusMessage(null);
                }}
              >
                <ArrowLeft className="h-4 w-4 sm:mr-1.5" />
                <span className="hidden sm:inline">Back to Subjects</span>
              </Button>
              <Button
                variant="secondary"
                size="sm"
                className="hidden sm:inline-flex"
                onClick={() =>
                  printLessonPlan({
                    collegeName:
                      masters?.colleges?.find((c) => c.id === selectedCollegeId)?.name ?? null,
                    departmentName: selectedSubject.branchName || faculty?.department || null,
                    facultyName: targetFaculty?.name || faculty?.name || "Faculty",
                    subjectName: selectedSubject.subjectName,
                    subjectCode: selectedSubject.subjectCode,
                    yearOfStudy: selectedSubject.yearOfStudy,
                    semesterNumber: selectedSubject.semesterNumber,
                    sectionName: selectedSubject.sectionName,
                    batch: selectedSubject.batch,
                    academicYear: selectedSubject.academicYear || selectedAcademicYear || "2026-2027",
                    planType,
                    weeklyPeriods: selectedSubject.weeklyPeriods,
                    timetableActualSlots: selectedSubject.timetableActualSlots,
                    totalSlots: totals.slotCount,
                    units,
                  })
                }
              >
                <Printer className="mr-1.5 h-4 w-4" />
                Print
              </Button>
              {!isLockedForEdit ? (
                <>
                  <Button
                    variant="secondary"
                    size="sm"
                    className="hidden sm:inline-flex"
                    disabled={saving || deleting || resetting}
                    onClick={handleStartOver}
                  >
                    <RotateCcw className="mr-1.5 h-4 w-4" />
                    {resetting ? "Resetting..." : "Start Over"}
                  </Button>
                  {editingPlanId ? (
                    <Button
                      variant="danger"
                      size="sm"
                      className="hidden sm:inline-flex"
                      disabled={deleting || saving || resetting}
                      onClick={handleDelete}
                    >
                      <Trash2 className="mr-1.5 h-4 w-4" />
                      {deleting ? "Deleting..." : "Delete"}
                    </Button>
                  ) : null}
                  <Button
                    variant="secondary"
                    size="sm"
                    className="whitespace-nowrap px-2.5 text-xs sm:px-3 sm:text-sm"
                    disabled={saving || deleting || resetting}
                    onClick={() => handleSave("draft")}
                  >
                    <Save className="mr-1 h-3.5 w-3.5 sm:mr-1.5 sm:h-4 sm:w-4" />
                    <span className="sm:hidden">{saving ? "Saving..." : "Save Draft"}</span>
                    <span className="hidden sm:inline">{saving ? "Saving..." : "Save as Draft"}</span>
                  </Button>
                  <Button
                    size="sm"
                    className="whitespace-nowrap px-2.5 text-xs sm:px-3 sm:text-sm"
                    disabled={saving || deleting || resetting}
                    onClick={() => handleSave("pending_hod")}
                  >
                    <Send className="mr-1 h-3.5 w-3.5 sm:mr-1.5 sm:h-4 sm:w-4" />
                    {saving ? "Forwarding..." : "Forward to HOD"}
                  </Button>
                </>
              ) : null}
            </div>
          }
        />

        {/* Subject Banner & Totals */}
        <Card className="p-4">
          <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                <span className="rounded bg-primary/10 px-2 py-0.5 text-xs font-semibold text-primary">
                  {selectedSubject.subjectCode || "SUB"}
                </span>
                <span
                  className={cn(
                    "inline-flex items-center gap-1 rounded px-2 py-0.5 text-xs font-medium",
                    isLabSubject
                      ? "bg-purple-50 text-purple-700 border border-purple-200"
                      : "bg-sky-50 text-sky-700 border border-sky-200",
                  )}
                >
                  {isLabSubject ? (
                    <FlaskConical className="h-3 w-3" />
                  ) : (
                    <BookOpen className="h-3 w-3" />
                  )}
                  {isLabSubject ? "Lab" : "Theory"}
                </span>
                {editingPlanId ? renderReviewBadge(editingPlanStatus) : null}
                <h2 className="text-sm font-semibold text-navy-900 sm:hidden">
                  {selectedSubject.subjectName}
                </h2>
              </div>
              <h2 className="hidden text-lg font-semibold text-navy-900 sm:block">
                {selectedSubject.subjectName}
              </h2>
              <p className="text-xs text-text-sub">
                {[
                  selectedSubject.courseName,
                  selectedSubject.branchName,
                  selectedSubject.yearOfStudy ? `Year ${selectedSubject.yearOfStudy}` : null,
                  selectedSubject.semesterNumber ? `Sem ${selectedSubject.semesterNumber}` : null,
                  selectedSubject.sectionName ? `Sec ${selectedSubject.sectionName}` : null,
                  selectedSubject.batch ? `Batch ${selectedSubject.batch}` : null,
                  `AY ${selectedSubject.academicYear || currentAY}`,
                ]
                  .filter(Boolean)
                  .join(" • ")}
              </p>
            </div>

            <div className="grid grid-cols-4 gap-1.5 sm:flex sm:flex-wrap sm:items-center sm:gap-3">
              <div className="rounded-lg border border-border bg-slate-50 px-1.5 py-1.5 text-center sm:px-3 sm:py-2">
                <div className="text-[10px] font-medium uppercase tracking-wide text-text-sub sm:text-[11px]">
                  {planType === "experiments" ? "Exps" : "Units"}
                </div>
                <div className="text-sm font-bold text-navy-900 sm:text-base">{totals.unitCount}</div>
              </div>
              <div className="rounded-lg border border-border bg-slate-50 px-1.5 py-1.5 text-center sm:px-3 sm:py-2">
                <div className="text-[10px] font-medium uppercase tracking-wide text-text-sub sm:text-[11px]">
                  {planType === "experiments" ? "Named" : "Topics"}
                </div>
                <div className="text-sm font-bold text-navy-900 sm:text-base">{totals.topicCount}</div>
              </div>
              <div
                className={cn(
                  "rounded-lg border px-1.5 py-1.5 text-center sm:px-3 sm:py-2",
                  selectedSubject.timetableActualSlots &&
                    selectedSubject.timetableActualSlots > 0 &&
                    totals.slotCount < selectedSubject.timetableActualSlots
                    ? "border-red-300 bg-red-50"
                    : "border-primary/20 bg-primary/5",
                )}
              >
                <div
                  className={cn(
                    "text-[10px] font-medium uppercase tracking-wide sm:text-[11px]",
                    selectedSubject.timetableActualSlots &&
                      selectedSubject.timetableActualSlots > 0 &&
                      totals.slotCount < selectedSubject.timetableActualSlots
                      ? "text-red-700"
                      : "text-primary",
                  )}
                >
                  <span className="sm:hidden">Slots</span>
                  <span className="hidden sm:inline">Planned Slots</span>
                </div>
                <div
                  className={cn(
                    "text-sm font-bold sm:text-base",
                    selectedSubject.timetableActualSlots &&
                      selectedSubject.timetableActualSlots > 0 &&
                      totals.slotCount < selectedSubject.timetableActualSlots
                      ? "text-red-700"
                      : "text-primary",
                  )}
                >
                  {totals.slotCount}
                </div>
              </div>
              {selectedSubject.timetableActualSlots != null && selectedSubject.timetableActualSlots > 0 ? (
                <div className="rounded-lg border border-border bg-slate-50 px-1.5 py-1.5 text-center sm:px-3 sm:py-2">
                  <div className="text-[10px] font-medium uppercase tracking-wide text-text-sub sm:text-[11px]">
                    TT Actual
                  </div>
                  <div className="text-sm font-bold text-navy-900 sm:text-base">
                    {selectedSubject.timetableActualIsEstimated ? "~" : ""}
                    {selectedSubject.timetableActualSlots}
                  </div>
                </div>
              ) : null}
            </div>
          </div>

          {selectedSubject.timetableActualSlots != null &&
          selectedSubject.timetableActualSlots > 0 &&
          totals.slotCount < selectedSubject.timetableActualSlots ? (
            <div className="mt-3 flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700">
              <AlertTriangle className="h-4 w-4 shrink-0 text-red-600" />
              <span>
                Slot Conflict: Planned slots ({totals.slotCount}) are less than the published timetable actual (
                {selectedSubject.timetableActualIsEstimated ? "~" : ""}
                {selectedSubject.timetableActualSlots} slots) — short by{" "}
                {Math.round((selectedSubject.timetableActualSlots - totals.slotCount) * 10) / 10} slots.
              </span>
            </div>
          ) : null}

          {/* Plan Type Selector: Units (Default 5) vs Experiments (Custom Count) */}
          <div className="mt-4 border-t border-border pt-4">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <div className="text-xs font-semibold uppercase tracking-wide text-text-sub">
                  Lesson Plan Structure
                </div>
                <p className="text-xs text-text-sub">
                  Choose <span className="font-medium text-text-main">Units</span> (5 default units)
                  or <span className="font-medium text-text-main">Experiments</span> (enter experiment count).
                </p>
              </div>
              <div className="grid grid-cols-2 rounded-lg border border-border bg-slate-100 p-1 sm:inline-flex">
                <button
                  type="button"
                  onClick={() => handlePlanTypeSwitch("units")}
                  className={cn(
                    "inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-md px-2.5 py-1.5 text-xs font-semibold transition-all sm:px-3",
                    planType === "units"
                      ? "bg-white text-primary shadow-sm"
                      : "text-text-sub hover:text-text-main",
                  )}
                >
                  <Layers className="h-3.5 w-3.5 shrink-0" />
                  <span className="sm:hidden">Units (5)</span>
                  <span className="hidden sm:inline">Units (5 Default)</span>
                </button>
                <button
                  type="button"
                  onClick={() => handlePlanTypeSwitch("experiments")}
                  className={cn(
                    "inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-md px-2.5 py-1.5 text-xs font-semibold transition-all sm:px-3",
                    planType === "experiments"
                      ? "bg-white text-purple-700 shadow-sm"
                      : "text-text-sub hover:text-text-main",
                  )}
                >
                  <FlaskConical className="h-3.5 w-3.5 shrink-0" />
                  Experiments
                </button>
              </div>
            </div>
          </div>
        </Card>

        {isLockedForEdit ? (
          <div
            className={cn(
              "rounded-lg border px-4 py-2.5 text-sm font-medium",
              editingPlanStatus === "approved"
                ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                : "border-indigo-200 bg-indigo-50 text-indigo-800",
            )}
          >
            {editingPlanStatus === "approved"
              ? `Approved by ${editingReviewedByName || "HOD"}${editingReviewRemarks ? ` — "${editingReviewRemarks}"` : ""}. This lesson plan is locked.`
              : "Forwarded to HOD for review. Editing is locked until HOD approves or requests changes."}
          </div>
        ) : editingPlanStatus === "rejected" && editingReviewRemarks ? (
          <div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-2.5 text-sm text-rose-800">
            <span className="font-semibold">
              Changes requested by {editingReviewedByName || "HOD"}:
            </span>{" "}
            {editingReviewRemarks}
          </div>
        ) : null}

        {statusMessage ? (
          <div
            className={cn(
              "rounded-lg border px-4 py-2.5 text-sm font-medium",
              statusMessage.type === "success"
                ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                : "border-red-200 bg-red-50 text-red-800",
            )}
          >
            {statusMessage.text}
          </div>
        ) : null}

        {/* ==================== UNITS MODE ==================== */}
        <div>
        {planType === "units" ? (
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
            {/* Left: 5 Units Selector */}
            <Card className="p-3 lg:col-span-4">
              <div className="mb-2 flex items-center justify-between px-1">
                <h3 className="text-sm font-semibold text-navy-900">
                  Select Unit ({units.length})
                </h3>
                {!isLockedForEdit ? (
                  <button
                    type="button"
                    onClick={handleAddUnit}
                    className="inline-flex items-center gap-1 rounded px-2 py-1 text-xs font-medium text-primary hover:bg-primary/10"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Add Unit
                  </button>
                ) : null}
              </div>
              <div className="flex gap-2 overflow-x-auto pb-1 lg:block lg:space-y-1.5 lg:overflow-visible lg:pb-0">
                {units.map((u, idx) => {
                  const isActive = idx === activeUnitIdx;
                  const unitTopicsCount = u.topics.filter((t) => t.topicName.trim()).length;
                  const unitSlotsCount = u.topics.reduce(
                    (sum, t) => sum + (t.topicName.trim() ? Number(t.slotsCount) || 0 : 0),
                    0,
                  );

                  return (
                    <button
                      key={`unit-tab-${u.unitNumber}-${idx}`}
                      type="button"
                      onClick={() => setActiveUnitIdx(idx)}
                      className={cn(
                        "flex shrink-0 items-center justify-between gap-2 rounded-lg border px-3 py-2 text-left transition-all lg:w-full lg:py-2.5",
                        isActive
                          ? "border-primary bg-primary/5 ring-1 ring-primary/20"
                          : "border-border bg-white hover:bg-slate-50",
                      )}
                    >
                      <div className="min-w-0 max-w-[170px] lg:max-w-none">
                        <div
                          className={cn(
                            "truncate text-xs font-semibold sm:text-sm",
                            isActive ? "text-primary" : "text-navy-900",
                          )}
                        >
                          {u.unitTitle || `Unit ${u.unitNumber}`}
                        </div>
                        <div className="text-[11px] text-text-sub sm:text-xs">
                          {u.topics.length === 0
                            ? "Click to enter topics"
                            : `${unitTopicsCount}/${u.topics.length} topics • ${Math.round(unitSlotsCount * 10) / 10} slots`}
                        </div>
                      </div>
                      <ChevronRight
                        className={cn(
                          "hidden h-4 w-4 shrink-0 lg:block",
                          isActive ? "text-primary" : "text-slate-400",
                        )}
                      />
                    </button>
                  );
                })}
              </div>
            </Card>

            {/* Right: Selected Unit Topics & Slots Entry */}
            <Card className="p-4 lg:col-span-8">
              {activeUnit ? (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-12">
                    <div className="sm:col-span-7">
                      <label className="mb-1 block text-xs font-semibold text-text-sub">
                        Unit Title
                      </label>
                      <input
                        type="text"
                        readOnly={isLockedForEdit}
                        value={activeUnit.unitTitle}
                        onChange={(e) => {
                          if (isLockedForEdit) return;
                          const val = e.target.value;
                          setUnits((prev) =>
                            prev.map((u, idx) =>
                              idx === activeUnitIdx ? { ...u, unitTitle: val } : u,
                            ),
                          );
                        }}
                        placeholder={`Unit ${activeUnit.unitNumber}`}
                        className="h-9 w-full rounded-md border border-border-strong bg-white px-3 text-sm text-text-main read-only:bg-slate-50 focus:border-primary focus:outline-none"
                      />
                    </div>

                    <div className="sm:col-span-5">
                      <label className="mb-1 block text-xs font-semibold text-text-sub">
                        How many topics in this unit?
                      </label>
                      <div className="flex items-center gap-2">
                        <input
                          type="number"
                          min={0}
                          max={100}
                          readOnly={isLockedForEdit}
                          value={activeUnit.topics.length}
                          onChange={(e) => {
                            if (isLockedForEdit) return;
                            handleActiveUnitTopicCountChange(Number(e.target.value));
                          }}
                          placeholder="e.g. 5"
                          className="h-9 w-full rounded-md border border-border-strong bg-white px-3 text-sm font-semibold text-navy-900 read-only:bg-slate-50 focus:border-primary focus:outline-none"
                        />
                        {!isLockedForEdit ? (
                          <div className="flex shrink-0 items-center gap-1">
                            {[3, 5, 8].map((preset) => (
                              <button
                                key={preset}
                                type="button"
                                onClick={() => handleActiveUnitTopicCountChange(preset)}
                                className="h-9 rounded border border-border bg-slate-50 px-2.5 text-xs font-semibold text-text-sub hover:border-primary hover:text-primary"
                              >
                                {preset}
                              </button>
                            ))}
                          </div>
                        ) : null}
                      </div>
                    </div>
                  </div>

                  {/* Topic Slots List */}
                  {activeUnit.topics.length === 0 ? (
                    <div className="rounded-lg border border-dashed border-border-strong bg-slate-50/70 p-8 text-center">
                      <Sparkles className="mx-auto mb-2 h-6 w-6 text-primary/70" />
                      <p className="text-sm font-medium text-navy-900">
                        Enter the number of topics above
                      </p>
                      <p className="mt-1 text-xs text-text-sub">
                        As soon as you enter a topic count (or click 3, 5, 8), topic name and slots
                        fields will appear here.
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-2">
                      <div className="grid grid-cols-12 gap-2 px-1 text-[11px] font-semibold uppercase tracking-wide text-text-sub">
                        <div className="col-span-2 sm:col-span-2">Topic</div>
                        <div className="col-span-6 sm:col-span-7">Topic Name</div>
                        <div className="col-span-3 sm:col-span-2">Slots</div>
                        <div className="col-span-1 text-right"></div>
                      </div>

                      {activeUnit.topics.map((topic, tIdx) => (
                        <div
                          key={`topic-${activeUnitIdx}-${tIdx}`}
                          className="grid grid-cols-12 items-center gap-2 rounded-lg border border-border bg-slate-50/60 p-2"
                        >
                          <div className="col-span-2 sm:col-span-2">
                            <span className="inline-flex rounded bg-white px-2 py-1 text-xs font-semibold text-navy-900 border border-border">
                              T{tIdx + 1}
                            </span>
                          </div>
                          <div className="col-span-6 sm:col-span-7">
                            <input
                              type="text"
                              readOnly={isLockedForEdit}
                              value={topic.topicName}
                              onChange={(e) => {
                                if (isLockedForEdit) return;
                                handleTopicFieldChange(
                                  activeUnitIdx,
                                  tIdx,
                                  "topicName",
                                  e.target.value,
                                );
                              }}
                              placeholder={`Enter topic ${tIdx + 1} name...`}
                              className="h-9 w-full rounded-md border border-border-strong bg-white px-3 text-sm text-text-main read-only:bg-slate-50 focus:border-primary focus:outline-none"
                            />
                          </div>
                          <div className="col-span-3 sm:col-span-2">
                            <input
                              type="number"
                              min={0.5}
                              step={0.5}
                              readOnly={isLockedForEdit}
                              value={topic.slotsCount}
                              onChange={(e) => {
                                if (isLockedForEdit) return;
                                handleTopicFieldChange(
                                  activeUnitIdx,
                                  tIdx,
                                  "slotsCount",
                                  e.target.value,
                                );
                              }}
                              aria-label={`Slots for topic ${tIdx + 1}`}
                              className="h-9 w-full rounded-md border border-border-strong bg-white px-2.5 text-sm font-medium text-navy-900 read-only:bg-slate-50 focus:border-primary focus:outline-none"
                            />
                          </div>
                          <div className="col-span-1 flex justify-end">
                            {!isLockedForEdit ? (
                              <button
                                type="button"
                                onClick={() => handleRemoveTopicSlot(activeUnitIdx, tIdx)}
                                title="Remove topic"
                                className="rounded p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600"
                              >
                                <Trash2 className="h-4 w-4" />
                              </button>
                            ) : null}
                          </div>
                        </div>
                      ))}

                      {!isLockedForEdit ? (
                        <div className="pt-1">
                          <Button
                            variant="secondary"
                            size="sm"
                            onClick={() => handleAddTopicSlot(activeUnitIdx)}
                          >
                            <Plus className="mr-1.5 h-3.5 w-3.5" />
                            Add Topic Slot
                          </Button>
                        </div>
                      ) : null}
                    </div>
                  )}

                  {/* Unit Navigation */}
                  <div className="flex items-center justify-between border-t border-border pt-3">
                    <Button
                      variant="secondary"
                      size="sm"
                      disabled={activeUnitIdx === 0}
                      onClick={() => setActiveUnitIdx((i) => Math.max(0, i - 1))}
                    >
                      <ChevronLeft className="mr-1 h-4 w-4" />
                      Previous Unit
                    </Button>
                    <span className="text-xs text-text-sub">
                      Unit {activeUnitIdx + 1} of {units.length}
                    </span>
                    <Button
                      variant="secondary"
                      size="sm"
                      disabled={activeUnitIdx >= units.length - 1}
                      onClick={() =>
                        setActiveUnitIdx((i) => Math.min(units.length - 1, i + 1))
                      }
                    >
                      Next Unit
                      <ChevronRight className="ml-1 h-4 w-4" />
                    </Button>
                  </div>
                </div>
              ) : null}
            </Card>
          </div>
        ) : (
          /* ==================== EXPERIMENTS MODE ==================== */
          <Card className="p-4 space-y-4">
            <div className="flex flex-col gap-3 border-b border-border pb-4 sm:flex-row sm:items-end sm:justify-between">
              <div className="space-y-1">
                <label className="block text-xs font-semibold uppercase tracking-wide text-text-sub">
                  How many experiments?
                </label>
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="number"
                    min={1}
                    max={60}
                    value={experimentsCountInput}
                    onChange={(e) => {
                      setExperimentsCountInput(e.target.value);
                      const num = Number(e.target.value);
                      if (Number.isFinite(num) && num >= 1 && num <= 60) {
                        setUnits((prev) => resizeExperimentsList(prev, Math.floor(num)));
                      }
                    }}
                    className="h-9 w-28 rounded-md border border-border-strong bg-white px-3 text-sm font-semibold text-navy-900 focus:border-primary focus:outline-none"
                  />
                  <div className="flex items-center gap-1">
                    {[6, 8, 10, 12, 15].map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => handleApplyExperimentsCount(preset)}
                        className={cn(
                          "h-9 rounded border px-2.5 text-xs font-semibold transition-colors",
                          units.length === preset
                            ? "border-purple-600 bg-purple-50 text-purple-700"
                            : "border-border bg-slate-50 text-text-sub hover:border-purple-400 hover:text-purple-700",
                        )}
                      >
                        {preset}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <Button
                variant="secondary"
                size="sm"
                onClick={() => handleApplyExperimentsCount(units.length + 1)}
              >
                <Plus className="mr-1.5 h-3.5 w-3.5" />
                Add Experiment
              </Button>
            </div>

            <div className="space-y-2">
              <div className="grid grid-cols-12 gap-2 px-1 text-[11px] font-semibold uppercase tracking-wide text-text-sub">
                <div className="col-span-2 sm:col-span-2">Exp #</div>
                <div className="col-span-6 sm:col-span-7">Experiment Name</div>
                <div className="col-span-3 sm:col-span-2">Slots</div>
                <div className="col-span-1 text-right"></div>
              </div>

              {units.map((exp, idx) => {
                const topic = exp.topics[0] ?? { topicOrder: 1, topicName: "", slotsCount: 2 };
                return (
                  <div
                    key={`exp-${idx}`}
                    className="grid grid-cols-12 items-center gap-2 rounded-lg border border-border bg-slate-50/60 p-2"
                  >
                    <div className="col-span-2 sm:col-span-2">
                      <span className="inline-flex rounded bg-purple-50 px-2 py-1 text-xs font-semibold text-purple-700 border border-purple-200">
                        Exp {idx + 1}
                      </span>
                    </div>
                    <div className="col-span-6 sm:col-span-7">
                      <input
                        type="text"
                        value={topic.topicName}
                        onChange={(e) =>
                          handleTopicFieldChange(idx, 0, "topicName", e.target.value)
                        }
                        placeholder={`Enter experiment ${idx + 1} name...`}
                        className="h-9 w-full rounded-md border border-border-strong bg-white px-3 text-sm text-text-main focus:border-primary focus:outline-none"
                      />
                    </div>
                    <div className="col-span-3 sm:col-span-2">
                      <input
                        type="number"
                        min={0.5}
                        step={0.5}
                        value={topic.slotsCount}
                        onChange={(e) =>
                          handleTopicFieldChange(idx, 0, "slotsCount", e.target.value)
                        }
                        aria-label={`Slots for experiment ${idx + 1}`}
                        className="h-9 w-full rounded-md border border-border-strong bg-white px-2.5 text-sm font-medium text-navy-900 focus:border-primary focus:outline-none"
                      />
                    </div>
                    <div className="col-span-1 flex justify-end">
                      <button
                        type="button"
                        disabled={units.length <= 1}
                        onClick={() => handleRemoveExperiment(idx)}
                        title="Remove experiment"
                        className="rounded p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600 disabled:opacity-40"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </Card>
        )}
        </div>
      </div>
    );
  }

  // ==================== OVERSIGHT DETAIL VIEW (SUB-ADMIN) ====================
  if (inspectedItem) {
    const lp = inspectedItem.lessonPlan;
    const isLab = inspectedItem.slotType?.toLowerCase() === "lab";
    return (
      <div className="space-y-3 pb-20 sm:space-y-4 sm:pb-4">
        <PageHeader
          title="Lesson Plan Details"
          actions={
            <div className="flex flex-wrap items-center gap-2">
              {!lp || lp.status !== "approved" ? (
                <Button
                  size="sm"
                  onClick={() => openOverviewItemEditor(inspectedItem)}
                >
                  <Plus className="mr-1.5 h-4 w-4" />
                  {lp ? "Edit Lesson Plan" : "Create Lesson Plan"}
                </Button>
              ) : null}
              {lp ? (
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() =>
                    printLessonPlan({
                      collegeName:
                        (inspectedItem.collegeId
                          ? masters?.colleges?.find((c) => c.id === inspectedItem.collegeId)?.name
                          : null) ?? null,
                      departmentName:
                        (inspectedItem.branchId
                          ? branchById.get(inspectedItem.branchId)?.name
                          : null) ||
                        inspectedItem.facultyDepartment ||
                        null,
                      facultyName: inspectedItem.facultyName,
                      subjectName: inspectedItem.subjectName,
                      subjectCode: inspectedItem.subjectCode,
                      yearOfStudy: inspectedItem.yearOfStudy,
                      semesterNumber: inspectedItem.semesterNumber,
                      sectionName: inspectedItem.sectionName,
                      batch: inspectedItem.batch,
                      academicYear: inspectedItem.academicYear,
                      planType: lp.planType,
                      weeklyPeriods: inspectedItem.weeklyPeriods,
                      timetableActualSlots: inspectedItem.timetableActualSlots,
                      totalSlots: lp.totalSlots,
                      units: lp.units,
                    })
                  }
                >
                  <Printer className="mr-1.5 h-4 w-4" />
                  Print
                </Button>
              ) : null}
              <Button variant="secondary" size="sm" onClick={() => setInspectedItem(null)}>
                <ArrowLeft className="mr-1.5 h-4 w-4" />
                Back to Overview
              </Button>
            </div>
          }
        />

        <Card className="p-4">
          <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded bg-primary/10 px-2 py-0.5 text-xs font-semibold text-primary">
                  {inspectedItem.subjectCode || "SUB"}
                </span>
                <span
                  className={cn(
                    "inline-flex items-center gap-1 rounded px-2 py-0.5 text-xs font-medium",
                    isLab
                      ? "border border-purple-200 bg-purple-50 text-purple-700"
                      : "border border-sky-200 bg-sky-50 text-sky-700",
                  )}
                >
                  {isLab ? <FlaskConical className="h-3 w-3" /> : <BookOpen className="h-3 w-3" />}
                  {isLab ? "Lab" : "Theory"}
                </span>
                {lp ? (
                  renderReviewBadge(lp.status)
                ) : (
                  <span className="inline-flex items-center gap-1 rounded border border-amber-200 bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-800">
                    <Clock className="h-3 w-3" />
                    Pending
                  </span>
                )}
              </div>

              <h2 className="text-lg font-semibold text-navy-900">{inspectedItem.subjectName}</h2>
              <p className="text-xs text-text-sub">
                Faculty:{" "}
                <span className="font-semibold text-text-main">{inspectedItem.facultyName}</span>
                {inspectedItem.facultyDepartment ? ` (${inspectedItem.facultyDepartment})` : ""} •{" "}
                {[
                  inspectedItem.yearOfStudy ? `Year ${inspectedItem.yearOfStudy}` : null,
                  inspectedItem.semesterNumber ? `Sem ${inspectedItem.semesterNumber}` : null,
                  inspectedItem.sectionName ? `Sec ${inspectedItem.sectionName}` : null,
                  inspectedItem.batch ? `Batch ${inspectedItem.batch}` : null,
                  `AY ${inspectedItem.academicYear}`,
                ]
                  .filter(Boolean)
                  .join(" • ")}
              </p>
            </div>

            {lp ? (
              <div className="flex flex-wrap items-center gap-3">
                <div className="rounded-lg border border-border bg-slate-50 px-3 py-2 text-center">
                  <div className="text-[11px] font-medium uppercase tracking-wide text-text-sub">
                    {lp.planType === "experiments" ? "Experiments" : "Units"}
                  </div>
                  <div className="text-base font-bold text-navy-900">{lp.unitCount}</div>
                </div>
                <div className="rounded-lg border border-border bg-slate-50 px-3 py-2 text-center">
                  <div className="text-[11px] font-medium uppercase tracking-wide text-text-sub">
                    Topics
                  </div>
                  <div className="text-base font-bold text-navy-900">{lp.totalTopics}</div>
                </div>
                <div
                  className={cn(
                    "rounded-lg border px-3 py-2 text-center",
                    inspectedItem.hasSlotConflict
                      ? "border-red-300 bg-red-50"
                      : "border-primary/20 bg-primary/5",
                  )}
                >
                  <div
                    className={cn(
                      "text-[11px] font-medium uppercase tracking-wide",
                      inspectedItem.hasSlotConflict ? "text-red-700" : "text-primary",
                    )}
                  >
                    Planned Slots
                  </div>
                  <div
                    className={cn(
                      "text-base font-bold",
                      inspectedItem.hasSlotConflict ? "text-red-700" : "text-primary",
                    )}
                  >
                    {lp.totalSlots}
                  </div>
                </div>
                {inspectedItem.timetableActualSlots > 0 ? (
                  <div className="rounded-lg border border-border bg-slate-50 px-3 py-2 text-center">
                    <div className="text-[11px] font-medium uppercase tracking-wide text-text-sub">
                      TT Actual
                    </div>
                    <div className="text-base font-bold text-navy-900">
                      {inspectedItem.timetableActualIsEstimated ? "~" : ""}
                      {inspectedItem.timetableActualSlots}
                    </div>
                  </div>
                ) : null}
              </div>
            ) : null}
          </div>
          {lp && inspectedItem.hasSlotConflict ? (
            <div className="mt-3 flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700">
              <AlertTriangle className="h-4 w-4 shrink-0 text-red-600" />
              <span>
                Slot Conflict: Planned {lp.totalSlots} slots vs Timetable Actual{" "}
                {inspectedItem.timetableActualIsEstimated ? "~" : ""}
                {inspectedItem.timetableActualSlots} slots (short by{" "}
                {Math.round((inspectedItem.timetableActualSlots - lp.totalSlots) * 10) / 10} slots).
              </span>
            </div>
          ) : null}
        </Card>

        {statusMessage ? (
          <div
            className={cn(
              "rounded-lg border px-4 py-2.5 text-sm font-medium",
              statusMessage.type === "success"
                ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                : "border-red-200 bg-red-50 text-red-800",
            )}
          >
            {statusMessage.text}
          </div>
        ) : null}

        {lp ? (
          <Card className="p-4">
            <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
              <div>
                <div className="text-xs font-semibold uppercase tracking-wide text-text-sub">
                  HOD Review & Approval
                </div>
                <p className="mt-0.5 text-xs text-text-sub">
                  {lp.status === "approved"
                    ? `Approved by ${lp.reviewedByName || "HOD"}${lp.reviewedAt ? ` on ${lp.reviewedAt}` : ""}${lp.reviewRemarks ? ` — "${lp.reviewRemarks}"` : ""}`
                    : lp.status === "rejected"
                      ? `Changes requested by ${lp.reviewedByName || "HOD"}${lp.reviewRemarks ? `: "${lp.reviewRemarks}"` : ""}`
                      : lp.status === "pending_hod"
                        ? "Forwarded by faculty. Review the units/topics below and Approve or Request Changes."
                        : "Currently saved as Draft by faculty."}
                </p>
              </div>
              {lp.status !== "approved" ? (
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="text"
                    value={reviewRemarks}
                    onChange={(e) => setReviewRemarks(e.target.value)}
                    placeholder="Optional review remarks..."
                    className="h-9 w-56 rounded-md border border-border-strong bg-white px-3 text-sm text-text-main focus:border-primary focus:outline-none"
                  />
                  <Button
                    variant="danger"
                    size="sm"
                    disabled={reviewing}
                    onClick={() => handleReview(lp.id, "reject")}
                  >
                    <XCircle className="mr-1.5 h-4 w-4" />
                    {reviewing ? "Updating..." : "Request Changes"}
                  </Button>
                  <Button
                    size="sm"
                    disabled={reviewing}
                    onClick={() => handleReview(lp.id, "approve")}
                  >
                    <CheckCircle2 className="mr-1.5 h-4 w-4" />
                    {reviewing ? "Approving..." : "Approve Plan"}
                  </Button>
                </div>
              ) : null}
            </div>
          </Card>
        ) : null}

        {!lp ? (
          <Card className="p-8 text-center">
            <Clock className="mx-auto mb-2 h-8 w-8 text-amber-400" />
            <p className="text-sm font-semibold text-navy-900">Lesson Plan Pending</p>
            <p className="mt-1 text-xs text-text-sub">
              {inspectedItem.facultyName} has not created a lesson plan for this subject yet.
            </p>
            <div className="mt-4">
              <Button size="sm" onClick={() => openOverviewItemEditor(inspectedItem)}>
                <Plus className="mr-1.5 h-4 w-4" />
                Create Lesson Plan
              </Button>
            </div>
          </Card>
        ) : (
          <div className="space-y-3">
            {lp.units.map((u, uIdx) => {
              const unitSlots = u.topics.reduce(
                (acc, t) => acc + (Number(t.slotsCount) || 0),
                0,
              );
              return (
                <Card key={`detail-unit-${uIdx}`} className="p-4">
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-border pb-2">
                    <h3 className="text-sm font-semibold text-navy-900">
                      {u.unitTitle ||
                        (lp.planType === "experiments"
                          ? `Experiment ${u.unitNumber}`
                          : `Unit ${u.unitNumber}`)}
                    </h3>
                    <div className="text-xs font-medium text-text-sub">
                      {u.topics.length} {lp.planType === "experiments" ? "entry" : "topics"} •{" "}
                      <span className="font-semibold text-primary">
                        {Math.round(unitSlots * 10) / 10} slots
                      </span>
                    </div>
                  </div>

                  {u.topics.length === 0 ? (
                    <p className="text-xs italic text-text-sub">No topics entered in this unit.</p>
                  ) : (
                    <div className="divide-y divide-border rounded-md border border-border">
                      {u.topics.map((t, tIdx) => (
                        <div
                          key={`detail-topic-${uIdx}-${tIdx}`}
                          className="flex items-center justify-between gap-3 px-3 py-2 text-sm"
                        >
                          <div className="flex items-center gap-2.5">
                            <span className="rounded bg-slate-100 px-2 py-0.5 text-xs font-semibold text-navy-900">
                              {lp.planType === "experiments" ? `E${u.unitNumber}` : `T${tIdx + 1}`}
                            </span>
                            <span className="text-text-main">{t.topicName}</span>
                          </div>
                          <span className="shrink-0 rounded bg-primary/10 px-2 py-0.5 text-xs font-semibold text-primary">
                            {t.slotsCount} {Number(t.slotsCount) === 1 ? "slot" : "slots"}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </Card>
              );
            })}
          </div>
        )}
      </div>
    );
  }

  // ==================== SUBJECTS LISTOUT VIEW ====================
  return (
    <div className="space-y-4">
      <PageHeader title="Lesson Planning" />

      {/* Top Header, Mode Switcher & Filters */}
      <Card className="p-4">
        <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <ListChecks className="h-5 w-5 text-primary" />
              <h2 className="text-base font-semibold text-navy-900">
                {viewTab === "oversight"
                  ? "Lesson Planning — All Subjects & Pending"
                  : "My Subjects — Lesson Planning"}
              </h2>
            </div>
            <p className="mt-0.5 text-xs text-text-sub">
              {viewTab === "oversight"
                ? "Track pending and submitted lesson plans across all faculty and subjects in your scope."
                : `${faculty?.name ? `${faculty.name} • ` : ""}${faculty?.department ? `${faculty.department} • ` : ""}Click any subject below to create or update its lesson plan (5 default units or custom experiments).`}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {canViewOversight ? (
              <div className="inline-flex rounded-md border border-border bg-slate-100 p-0.5">
                <button
                  type="button"
                  onClick={() => setViewTab("oversight")}
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded px-2.5 py-1 text-xs font-semibold transition-colors",
                    viewTab === "oversight"
                      ? "bg-white text-primary shadow-sm"
                      : "text-text-sub hover:text-text-main",
                  )}
                >
                  <Users className="h-3.5 w-3.5" />
                  All & Pending
                </button>
                <button
                  type="button"
                  onClick={() => setViewTab("my")}
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded px-2.5 py-1 text-xs font-semibold transition-colors",
                    viewTab === "my"
                      ? "bg-white text-primary shadow-sm"
                      : "text-text-sub hover:text-text-main",
                  )}
                >
                  <BookOpen className="h-3.5 w-3.5" />
                  My Subjects
                </button>
              </div>
            ) : null}

            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={
                  viewTab === "oversight"
                    ? "Search subject, faculty, section..."
                    : "Search subject, code, section..."
                }
                className="h-9 w-56 rounded-md border border-border-strong bg-white pl-8 pr-3 text-sm text-text-main focus:border-primary focus:outline-none"
              />
            </div>

            <div className="inline-flex rounded-md border border-border bg-slate-100 p-0.5">
              {(["all", "theory", "lab"] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setTypeFilter(t)}
                  className={cn(
                    "rounded px-2.5 py-1 text-xs font-medium capitalize transition-colors",
                    typeFilter === t
                      ? "bg-white text-primary shadow-sm"
                      : "text-text-sub hover:text-text-main",
                  )}
                >
                  {t}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Academic Year, College, Course, Branch, Year, Semester & Section Filters (Only shown in Oversight tab) */}
        {viewTab === "oversight" && canViewOversight ? (
        <div className="mt-3 grid grid-cols-1 gap-2.5 border-t border-border pt-3 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7">
          <div>
            <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-text-sub">
              Academic Year
            </label>
            <select
              value={currentAY}
              onChange={(e) => setSelectedAcademicYear(e.target.value)}
              className="h-9 w-full rounded-md border border-border-strong bg-white px-2.5 text-sm text-text-main focus:border-primary focus:outline-none"
            >
              {academicYearOptions.map((ay) => (
                <option key={ay.id} value={ay.label}>
                  {ay.label} {ay.isActive ? "(Active)" : ""}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-text-sub">
              College
            </label>
            <select
              value={selectedCollegeId === "all" ? "" : selectedCollegeId}
              onChange={(e) => {
                const val = Number(e.target.value);
                if (!val) return;
                setSelectedCollegeId(val);
                const nextCourses = (masters?.courses ?? []).filter((c) => c.collegeId === val);
                const firstCourseId = nextCourses[0]?.id;
                setSelectedCourseId(firstCourseId ?? "all");
                const nextBranches =
                  firstCourseId != null
                    ? (masters?.branches ?? []).filter((b) => b.courseId === firstCourseId)
                    : [];
                setSelectedBranchId(nextBranches[0]?.id ?? "all");
                setSelectedSection("all");
              }}
              className="h-9 w-full rounded-md border border-border-strong bg-white px-2.5 text-sm text-text-main focus:border-primary focus:outline-none"
            >
              {(masters?.colleges ?? []).length === 0 ? (
                <option value="">Select College</option>
              ) : null}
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
              value={selectedCourseId === "all" ? "" : selectedCourseId}
              onChange={(e) => {
                const val = Number(e.target.value);
                if (!val) return;
                setSelectedCourseId(val);
                const nextBranches = (masters?.branches ?? []).filter((b) => b.courseId === val);
                setSelectedBranchId(nextBranches[0]?.id ?? "all");
                setSelectedSection("all");
              }}
              className="h-9 w-full rounded-md border border-border-strong bg-white px-2.5 text-sm text-text-main focus:border-primary focus:outline-none"
            >
              {availableCourses.length === 0 ? (
                <option value="">Select Course</option>
              ) : null}
              {availableCourses.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-text-sub">
              Branch
            </label>
            <select
              value={selectedBranchId === "all" ? "" : selectedBranchId}
              onChange={(e) => {
                const val = Number(e.target.value);
                if (!val) return;
                setSelectedBranchId(val);
                setSelectedSection("all");
              }}
              className="h-9 w-full rounded-md border border-border-strong bg-white px-2.5 text-sm text-text-main focus:border-primary focus:outline-none"
            >
              {availableBranches.length === 0 ? (
                <option value="">Select Branch</option>
              ) : null}
              {availableBranches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-text-sub">
              Year
            </label>
            <select
              value={selectedYear === "all" ? "" : selectedYear}
              onChange={(e) => {
                const val = Number(e.target.value);
                if (val) setSelectedYear(val);
              }}
              className="h-9 w-full rounded-md border border-border-strong bg-white px-2.5 text-sm text-text-main focus:border-primary focus:outline-none"
            >
              {yearOptionsList.map((yr) => (
                <option key={yr} value={yr}>
                  Year {yr}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-text-sub">
              Semester
            </label>
            <select
              value={selectedSemester === "all" ? "" : selectedSemester}
              onChange={(e) => {
                const val = Number(e.target.value);
                if (val) setSelectedSemester(val);
              }}
              className="h-9 w-full rounded-md border border-border-strong bg-white px-2.5 text-sm text-text-main focus:border-primary focus:outline-none"
            >
              {semesterOptionsList.map((sem) => (
                <option key={sem} value={sem}>
                  Semester {sem}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-text-sub">
              Section
            </label>
            <select
              value={selectedSection}
              onChange={(e) => setSelectedSection(e.target.value)}
              className="h-9 w-full rounded-md border border-border-strong bg-white px-2.5 text-sm text-text-main focus:border-primary focus:outline-none"
            >
              <option value="all">All Sections</option>
              {availableSections.map((sec) => (
                <option key={sec} value={sec}>
                  Section {sec}
                </option>
              ))}
            </select>
          </div>
        </div>
        ) : null}
      </Card>

      {error ? (
        <Card className="border-red-200 bg-red-50 p-4 text-sm text-red-700">{error}</Card>
      ) : null}

      {/* ==================== OVERSIGHT (SUB-ADMIN) TAB ==================== */}
      {viewTab === "oversight" && canViewOversight ? (
        <div className="space-y-4">
          {/* Summary KPI Strip (Clickable to filter) */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-7">
            <Card
              onClick={() => setStatusFilter("all")}
              className={cn(
                "cursor-pointer p-3 transition-all hover:shadow-sm",
                statusFilter === "all" && "ring-2 ring-primary/40 border-primary",
              )}
            >
              <div className="text-[11px] font-semibold uppercase tracking-wide text-text-sub">
                Total Subjects
              </div>
              <div className="mt-1 text-xl font-bold text-navy-900">
                {loading ? (
                  <div className="h-7 w-10 animate-pulse rounded bg-slate-200" />
                ) : (
                  overview?.summary.totalAssignments ?? 0
                )}
              </div>
            </Card>
            <Card
              onClick={() => setStatusFilter("pending")}
              className={cn(
                "cursor-pointer border-amber-200 bg-amber-50/40 p-3 transition-all hover:shadow-sm",
                statusFilter === "pending" && "ring-2 ring-amber-400 border-amber-500",
              )}
            >
              <div className="text-[11px] font-semibold uppercase tracking-wide text-amber-800">
                Pending
              </div>
              <div className="mt-1 text-xl font-bold text-amber-700">
                {loading ? (
                  <div className="h-7 w-10 animate-pulse rounded bg-amber-200/70" />
                ) : (
                  overview?.summary.pendingCount ?? 0
                )}
              </div>
            </Card>
            <Card
              onClick={() => setStatusFilter("draft")}
              className={cn(
                "cursor-pointer border-slate-300 bg-slate-50/80 p-3 transition-all hover:shadow-sm",
                statusFilter === "draft" && "ring-2 ring-slate-400 border-slate-500",
              )}
            >
              <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-700">
                Drafted
              </div>
              <div className="mt-1 text-xl font-bold text-slate-800">
                {loading ? (
                  <div className="h-7 w-10 animate-pulse rounded bg-slate-200" />
                ) : (
                  overview?.summary.draftCount ?? 0
                )}
              </div>
            </Card>
            <Card
              onClick={() => setStatusFilter("pending_hod")}
              className={cn(
                "cursor-pointer border-indigo-200 bg-indigo-50/40 p-3 transition-all hover:shadow-sm",
                statusFilter === "pending_hod" && "ring-2 ring-indigo-400 border-indigo-500",
              )}
            >
              <div className="text-[11px] font-semibold uppercase tracking-wide text-indigo-800">
                For HOD Review
              </div>
              <div className="mt-1 text-xl font-bold text-indigo-700">
                {loading ? (
                  <div className="h-7 w-10 animate-pulse rounded bg-indigo-200/70" />
                ) : (
                  overview?.summary.pendingHodCount ?? 0
                )}
              </div>
            </Card>
            <Card
              onClick={() => setStatusFilter("approved")}
              className={cn(
                "cursor-pointer border-emerald-200 bg-emerald-50/40 p-3 transition-all hover:shadow-sm",
                statusFilter === "approved" && "ring-2 ring-emerald-400 border-emerald-500",
              )}
            >
              <div className="text-[11px] font-semibold uppercase tracking-wide text-emerald-800">
                Approved (HOD)
              </div>
              <div className="mt-1 text-xl font-bold text-emerald-700">
                {loading ? (
                  <div className="h-7 w-10 animate-pulse rounded bg-emerald-200/70" />
                ) : (
                  overview?.summary.approvedCount ?? 0
                )}
              </div>
            </Card>
            <Card className="p-3">
              <div className="text-[11px] font-semibold uppercase tracking-wide text-text-sub">
                Approved Topics
              </div>
              <div className="mt-1 text-xl font-bold text-navy-900">
                {overview?.summary.totalTopics ?? 0}
              </div>
            </Card>
            <Card className="p-3">
              <div className="text-[11px] font-semibold uppercase tracking-wide text-primary">
                Approved Slots
              </div>
              <div className="mt-1 text-xl font-bold text-primary">
                {overview?.summary.totalSlots ?? 0}
              </div>
            </Card>
          </div>

          {/* Section-wise Breakdown */}
          {sectionBreakdown.length > 0 ? (
            <Card className="p-3">
              <div className="mb-2 flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wide text-text-sub">
                  Section-wise Breakdown
                </span>
                {selectedSection !== "all" ? (
                  <button
                    type="button"
                    onClick={() => setSelectedSection("all")}
                    className="text-xs font-semibold text-primary hover:underline"
                  >
                    Show All Sections
                  </button>
                ) : null}
              </div>
              <div className="flex flex-wrap gap-2">
                {sectionBreakdown.map((sec) => {
                  const isActive = selectedSection === sec.section;
                  return (
                    <button
                      key={sec.section}
                      type="button"
                      onClick={() =>
                        setSelectedSection(
                          isActive || sec.section === "Unassigned" ? "all" : sec.section,
                        )
                      }
                      className={cn(
                        "flex items-center gap-2 rounded-lg border px-3 py-1.5 text-xs transition-colors",
                        isActive
                          ? "border-primary bg-primary/10 text-primary"
                          : "border-border bg-slate-50/70 text-text-main hover:border-primary/40",
                      )}
                    >
                      <span className="font-semibold">
                        {sec.section === "Unassigned" ? "Unassigned" : `Sec ${sec.section}`}
                      </span>
                      <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[11px] font-semibold text-emerald-800">
                        {sec.approved} Approved
                      </span>
                      {sec.draft > 0 ? (
                        <span className="rounded bg-slate-200 px-1.5 py-0.5 text-[11px] font-semibold text-slate-700">
                          {sec.draft} Draft
                        </span>
                      ) : null}
                      {sec.pendingHod > 0 ? (
                        <span className="rounded bg-indigo-100 px-1.5 py-0.5 text-[11px] font-semibold text-indigo-800">
                          {sec.pendingHod} Review
                        </span>
                      ) : null}
                      <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[11px] font-semibold text-amber-800">
                        {sec.pending} Pending
                      </span>
                    </button>
                  );
                })}
              </div>
            </Card>
          ) : null}

          {/* Status Filter Tabs */}
          <div className="flex flex-wrap items-center gap-2">
            {(
              [
                { key: "all", label: `All (${overview?.summary.totalAssignments ?? 0})` },
                { key: "pending", label: `Not Created (${overview?.summary.pendingCount ?? 0})` },
                { key: "draft", label: `Draft (${overview?.summary.draftCount ?? 0})` },
                {
                  key: "pending_hod",
                  label: `For HOD Review (${overview?.summary.pendingHodCount ?? 0})`,
                },
                { key: "approved", label: `Approved (${overview?.summary.approvedCount ?? 0})` },
                {
                  key: "rejected",
                  label: `Changes Requested (${overview?.summary.rejectedCount ?? 0})`,
                },
                {
                  key: "conflict",
                  label: `Slot Conflicts (${overview?.summary.conflictCount ?? 0})`,
                },
              ] as const
            ).map((tab) => (
              <button
                key={tab.key}
                type="button"
                onClick={() => setStatusFilter(tab.key)}
                className={cn(
                  "rounded-full border px-3 py-1 text-xs font-semibold transition-colors",
                  statusFilter === tab.key
                    ? tab.key === "pending"
                      ? "border-amber-500 bg-amber-50 text-amber-800"
                      : tab.key === "pending_hod"
                        ? "border-indigo-500 bg-indigo-50 text-indigo-800"
                        : tab.key === "approved"
                          ? "border-emerald-600 bg-emerald-50 text-emerald-800"
                          : tab.key === "rejected"
                            ? "border-rose-500 bg-rose-50 text-rose-800"
                            : tab.key === "conflict"
                              ? "border-red-600 bg-red-50 text-red-800"
                            : "border-primary bg-primary/10 text-primary"
                    : "border-border bg-white text-text-sub hover:bg-slate-50",
                )}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {loading ? (
            <Card className="overflow-hidden">
              <div className="border-b border-border bg-slate-50 px-4 py-3 flex items-center justify-between">
                <div className="flex items-center gap-2 text-xs font-semibold text-slate-600">
                  <div className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-primary border-t-transparent" />
                  <span>Loading lesson plans...</span>
                </div>
                <div className="h-3 w-28 animate-pulse rounded bg-slate-200" />
              </div>
              <div className="divide-y divide-border">
                {[1, 2, 3, 4, 5, 6].map((rowIdx) => (
                  <div
                    key={rowIdx}
                    className="grid grid-cols-12 items-center gap-4 px-4 py-3.5"
                  >
                    <div className="col-span-3 space-y-1.5">
                      <div className="h-4 w-4/5 animate-pulse rounded bg-slate-200" />
                      <div className="h-3 w-2/5 animate-pulse rounded bg-slate-100" />
                    </div>
                    <div className="col-span-2 space-y-1.5">
                      <div className="h-3.5 w-3/4 animate-pulse rounded bg-slate-200" />
                      <div className="h-3 w-1/2 animate-pulse rounded bg-slate-100" />
                    </div>
                    <div className="col-span-2">
                      <div className="h-3.5 w-2/3 animate-pulse rounded bg-slate-200" />
                    </div>
                    <div className="col-span-1">
                      <div className="h-5 w-14 animate-pulse rounded-full bg-slate-200" />
                    </div>
                    <div className="col-span-2">
                      <div className="h-5 w-24 animate-pulse rounded-full bg-slate-200" />
                    </div>
                    <div className="col-span-1">
                      <div className="h-3.5 w-12 animate-pulse rounded bg-slate-200" />
                    </div>
                    <div className="col-span-1 flex justify-end">
                      <div className="h-7 w-16 animate-pulse rounded bg-slate-200" />
                    </div>
                  </div>
                ))}
              </div>
            </Card>
          ) : filteredOverviewItems.length === 0 ? (
            <Card className="p-8 text-center">
              <ListChecks className="mx-auto mb-2 h-8 w-8 text-slate-300" />
              <p className="text-sm font-medium text-navy-900">No matching subject assignments</p>
              <p className="mt-1 text-xs text-text-sub">
                Try changing the status filter or search query.
              </p>
            </Card>
          ) : (
            <Card className="overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-border bg-slate-50 text-[11px] font-semibold uppercase tracking-wide text-text-sub">
                    <tr>
                      <th className="px-4 py-3">Subject</th>
                      <th className="px-4 py-3">Faculty</th>
                      <th className="px-4 py-3">Class / Section</th>
                      <th className="px-4 py-3">Type</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3">Timetable Planned</th>
                      <th className="px-4 py-3">Faculty Planned</th>
                      <th className="px-4 py-3 text-right">Details</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {filteredOverviewItems.map((item) => {
                      const isLab = item.slotType?.toLowerCase() === "lab";
                      const lp = item.lessonPlan;
                      const hasConflict =
                        lp != null &&
                        item.timetableActualSlots > 0 &&
                        lp.totalSlots < item.timetableActualSlots;
                      const shortBy = hasConflict
                        ? Math.round((item.timetableActualSlots - lp.totalSlots) * 10) / 10
                        : 0;
                      return (
                        <tr
                          key={item.key}
                          onClick={() => setInspectedItem(item)}
                          className={cn(
                            "cursor-pointer transition-colors",
                            hasConflict
                              ? "bg-red-50/40 hover:bg-red-50/70"
                              : "hover:bg-slate-50/80",
                          )}
                        >
                          <td className="px-4 py-3">
                            <div className="font-semibold text-navy-900">{item.subjectName}</div>
                            <div className="text-xs text-text-sub">
                              {item.subjectCode || `ID #${item.subjectId}`}
                            </div>
                          </td>
                          <td className="px-4 py-3">
                            <div className="font-medium text-text-main">{item.facultyName}</div>
                            <div className="text-xs text-text-sub">
                              {item.facultyDepartment || item.facultyHrmsId || "—"}
                            </div>
                          </td>
                          <td className="px-4 py-3 text-xs text-text-sub">
                            {[
                              item.yearOfStudy ? `Yr ${item.yearOfStudy}` : null,
                              item.semesterNumber ? `Sem ${item.semesterNumber}` : null,
                              item.sectionName ? `Sec ${item.sectionName}` : null,
                              item.batch ? `Batch ${item.batch}` : null,
                            ]
                              .filter(Boolean)
                              .join(" • ") || "—"}
                          </td>
                          <td className="px-4 py-3">
                            <span
                              className={cn(
                                "inline-flex items-center gap-1 rounded px-2 py-0.5 text-xs font-medium",
                                isLab
                                  ? "border border-purple-200 bg-purple-50 text-purple-700"
                                  : "border border-sky-200 bg-sky-50 text-sky-700",
                              )}
                            >
                              {isLab ? "Lab" : "Theory"}
                            </span>
                          </td>
                          <td className="px-4 py-3">
                            {lp ? renderReviewBadge(lp.status) : renderReviewBadge(null)}
                          </td>
                          <td className="px-4 py-3">
                            {item.timetableActualSlots > 0 ? (
                              <div>
                                <div className="font-semibold text-navy-900">
                                  {item.timetableActualIsEstimated ? "~" : ""}
                                  {item.timetableActualSlots} Slots
                                </div>
                                <div className="text-[11px] text-text-sub">
                                  {item.weeklyPeriods} periods/wk
                                </div>
                              </div>
                            ) : (
                              <span className="text-xs text-text-sub">—</span>
                            )}
                          </td>
                          <td className="px-4 py-3 text-xs text-text-sub">
                            {lp ? (
                              <div className="space-y-1">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span
                                    className={cn(
                                      "text-sm font-bold",
                                      hasConflict ? "text-red-700" : "text-navy-900",
                                    )}
                                  >
                                    {lp.totalSlots}
                                    {item.timetableActualSlots > 0
                                      ? ` / ${item.timetableActualIsEstimated ? "~" : ""}${item.timetableActualSlots} Slots`
                                      : " Slots"}
                                  </span>
                                  {hasConflict ? (
                                    <span className="inline-flex items-center gap-1 rounded border border-red-200 bg-red-100 px-1.5 py-0.5 text-[10.5px] font-semibold text-red-700">
                                      <AlertTriangle className="h-3 w-3" />
                                      Conflict (−{shortBy})
                                    </span>
                                  ) : null}
                                </div>
                                <div className="text-[11px] text-text-sub">
                                  {lp.planType === "experiments"
                                    ? `${lp.unitCount} Experiments`
                                    : `${lp.unitCount} Units • ${lp.totalTopics} Topics`}
                                </div>
                              </div>
                            ) : (
                              <span>Not submitted ({item.weeklyPeriods} periods/wk)</span>
                            )}
                          </td>
                          <td className="px-4 py-3 text-right">
                            <div className="inline-flex items-center gap-3">
                              {lp ? (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    printLessonPlan({
                                      collegeName:
                                        (item.collegeId
                                          ? masters?.colleges?.find((c) => c.id === item.collegeId)?.name
                                          : null) ?? null,
                                      departmentName:
                                        (item.branchId
                                          ? branchById.get(item.branchId)?.name
                                          : null) ||
                                        item.facultyDepartment ||
                                        null,
                                      facultyName: item.facultyName,
                                      subjectName: item.subjectName,
                                      subjectCode: item.subjectCode,
                                      yearOfStudy: item.yearOfStudy,
                                      semesterNumber: item.semesterNumber,
                                      sectionName: item.sectionName,
                                      batch: item.batch,
                                      academicYear: item.academicYear,
                                      planType: lp.planType,
                                      weeklyPeriods: item.weeklyPeriods,
                                      timetableActualSlots: item.timetableActualSlots,
                                      totalSlots: lp.totalSlots,
                                      units: lp.units,
                                    });
                                  }}
                                  className="inline-flex items-center gap-1 rounded border border-border bg-white px-2 py-1 text-xs font-semibold text-text-main hover:bg-slate-50"
                                  title="Print Lesson Plan"
                                >
                                  <Printer className="h-3.5 w-3.5" />
                                  Print
                                </button>
                              ) : null}
                              {!lp ? (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    openOverviewItemEditor(item);
                                  }}
                                  className="inline-flex items-center gap-1 rounded bg-primary/10 px-2.5 py-1 text-xs font-semibold text-primary hover:bg-primary/20"
                                >
                                  <Plus className="h-3.5 w-3.5" />
                                  Create
                                </button>
                              ) : null}
                              <span className="inline-flex items-center gap-1 text-xs font-semibold text-primary">
                                <Eye className="h-3.5 w-3.5" />
                                View
                              </span>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </Card>
          )}
        </div>
      ) : loading ? (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
          {[1, 2, 3, 4, 5, 6].map((i) => (
            <Card key={i} className="p-4 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div className="space-y-1.5 flex-1">
                  <div className="h-4 w-3/4 animate-pulse rounded bg-slate-200" />
                  <div className="h-3 w-1/2 animate-pulse rounded bg-slate-100" />
                </div>
                <div className="h-5 w-16 animate-pulse rounded-full bg-slate-200" />
              </div>
              <div className="flex gap-2">
                <div className="h-5 w-20 animate-pulse rounded bg-slate-100" />
                <div className="h-5 w-24 animate-pulse rounded bg-slate-100" />
              </div>
              <div className="h-8 w-full animate-pulse rounded bg-slate-100" />
            </Card>
          ))}
        </div>
      ) : filteredSubjects.length === 0 ? (
        <Card className="p-8 text-center">
          <BookOpen className="mx-auto mb-2 h-8 w-8 text-slate-300" />
          <p className="text-sm font-medium text-navy-900">No assigned subjects found</p>
          <p className="mt-1 text-xs text-text-sub">
            {subjects.length > 0
              ? "Try clearing your search or filter."
              : "Subjects assigned to your timetable will appear here for lesson planning."}
          </p>
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
          {filteredSubjects.map((sub, subIdx) => {
            const key = subjectClassKey({
              ...sub,
              academicYear: sub.academicYear || currentAY,
            });
            const existingPlan = plansBySubjectKey.get(key);
            const isLab = isSubjectLab(sub);

            return (
              <Card
                key={`${key}::${subIdx}`}
                onClick={() => openSubjectPlanner(sub)}
                className="group flex cursor-pointer flex-col justify-between p-4 transition-all hover:border-primary/50 hover:shadow-md"
              >
                <div className="space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="rounded bg-primary/10 px-2 py-0.5 text-xs font-semibold text-primary">
                        {sub.subjectCode || "SUB"}
                      </span>
                      <span
                        className={cn(
                          "inline-flex items-center gap-1 rounded px-2 py-0.5 text-xs font-medium",
                          isLab
                            ? "bg-purple-50 text-purple-700 border border-purple-200"
                            : "bg-sky-50 text-sky-700 border border-sky-200",
                        )}
                      >
                        {isLab ? (
                          <FlaskConical className="h-3 w-3" />
                        ) : (
                          <BookOpen className="h-3 w-3" />
                        )}
                        {isLab ? "Lab" : "Theory"}
                      </span>
                    </div>

                    {existingPlan ? (
                      renderReviewBadge(existingPlan.status)
                    ) : (
                      <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-text-sub">
                        Not Created
                      </span>
                    )}
                  </div>

                  <div>
                    <h3 className="line-clamp-2 text-sm font-semibold text-navy-900 group-hover:text-primary">
                      {sub.subjectName}
                    </h3>
                    <p className="mt-1 text-xs text-text-sub">
                      {[
                        sub.courseName,
                        sub.branchName,
                        sub.yearOfStudy ? `Yr ${sub.yearOfStudy}` : null,
                        sub.semesterNumber ? `Sem ${sub.semesterNumber}` : null,
                        sub.sectionName ? `Sec ${sub.sectionName}` : null,
                        sub.batch ? `Batch ${sub.batch}` : null,
                      ]
                        .filter(Boolean)
                        .join(" • ")}
                    </p>
                  </div>
                </div>

                <div className="mt-4 flex items-center justify-between border-t border-border pt-3">
                  {existingPlan ? (
                    <div className="space-y-1 text-xs font-medium text-text-sub">
                      <div
                        className={cn(
                          sub.timetableActualSlots &&
                            sub.timetableActualSlots > 0 &&
                            existingPlan.totalSlots < sub.timetableActualSlots
                            ? "text-red-700 font-semibold"
                            : "",
                        )}
                      >
                        {existingPlan.planType === "experiments"
                          ? `${existingPlan.unitCount} Experiments • ${existingPlan.totalSlots} Slots`
                          : `${existingPlan.unitCount} Units • ${existingPlan.totalTopics} Topics • ${existingPlan.totalSlots} Slots`}
                      </div>
                      {sub.timetableActualSlots != null && sub.timetableActualSlots > 0 ? (
                        <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                          <span className="text-text-sub">
                            TT Actual: {sub.timetableActualIsEstimated ? "~" : ""}
                            {sub.timetableActualSlots} Slots ({sub.weeklyPeriods}/wk)
                          </span>
                          {existingPlan.totalSlots < sub.timetableActualSlots ? (
                            <span className="inline-flex items-center gap-0.5 rounded border border-red-200 bg-red-50 px-1.5 py-0.5 font-semibold text-red-700">
                              <AlertTriangle className="h-3 w-3" />
                              Conflict (−
                              {Math.round(
                                (sub.timetableActualSlots - existingPlan.totalSlots) * 10,
                              ) / 10}
                              )
                            </span>
                          ) : null}
                        </div>
                      ) : null}
                    </div>
                  ) : (
                    <div className="text-xs text-text-sub">
                      {sub.timetableActualSlots != null && sub.timetableActualSlots > 0
                        ? `TT Actual: ${sub.timetableActualIsEstimated ? "~" : ""}${sub.timetableActualSlots} Slots (${sub.weeklyPeriods}/wk)`
                        : `${sub.weeklyPeriods} periods / week`}
                    </div>
                  )}

                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-primary">
                    {existingPlan ? "Edit Plan" : "Create Lesson Plan"}
                    <ChevronRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
                  </span>
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
