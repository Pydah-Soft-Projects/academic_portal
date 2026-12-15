"use client";

import { useEffect, useState, useMemo } from "react";
import { PageHeader } from "@/components/ui/PageHeader";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { isoToDisplay } from "@/features/examinations/exam-types";
import { Modal } from "@/components/ui/Modal";
import { LoadingAnimation } from "@/components/ui/LoadingAnimation";
import { TableSkeleton } from "@/components/ui/TableSkeleton";
import { DataErrorState } from "@/components/ui/DataErrorState";
import { EmptyState } from "@/components/ui/EmptyState";
import { apiFetch } from "@/lib/api";
import { useAuth } from "@/components/auth/AuthProvider";
import Link from "next/link";
import { Shield, Sliders, History, Layers, Check, X, Plus, Trash2, Bell, ArrowLeft, Calendar, Search, ChevronRight, RefreshCw, AlertTriangle } from "lucide-react";

type NotificationPendingSubjectItem = {
  branchName: string;
  subjectCode: string;
  subjectName: string;
  facultyNames: string[];
  submissionStatus: string;
};

type ExamNotificationAccessItem = {
  id: number;
  name: string;
  type: string;
  examCategory: string;
  regulationId: number | null;
  regulationCode: string | null;
  college: string | null;
  collegeId: number | null;
  course: string | null;
  courseIds: number[];
  branch: string | null;
  branchIds: number[];
  batch: string | null;
  yearOfStudy: number | null;
  semester: number | null;
  status: string;
  examinationStartDate: string | null;
  examinationEndDate: string | null;
  applicationEndDate: string | null;
  publishedAt: string | null;
  isAutoWindowOpen?: boolean;
  daysCount?: number | null;
  windowStartDate?: string | null;
  windowEndDate?: string | null;
  isEnabled?: boolean;
  windowStatus?: "open" | "closed" | "upcoming" | "not_configured";
  daysRemaining?: number | null;
  daysClosedAgo?: number | null;
  subjectCount?: number;
  postedCount?: number;
  pendingCount?: number;
  pendingSubjects?: NotificationPendingSubjectItem[];
  components?: Array<{ id: string; name: string; code: string; maxMarks: number }>;
  componentWindows?: Record<string, { startDate: string | null; endDate: string | null }>;
  accessSummary: {
    hasCollegeAccess: boolean;
    activeCourseCount: number;
    activeBranchCount: number;
    activeIndividualCount: number;
    hasAutoWindowAccess?: boolean;
    isAnyAccessEnabled: boolean;
  };
};

type HierarchyItem = {
  collegeId: number;
  collegeName: string;
  courseId: number;
  courseName: string;
  branchId: number;
  branchName: string;
  subjectId: number;
  subjectCode: string;
  subjectName: string;
  subjectType: string;
  credits: number;
  semester: number | null;
  year: number | null;
  regulationId?: number | null;
  regulationCode?: string | null;
  regulationName?: string | null;
  batch?: string | null;
  assignedFaculty: Array<{
    staffLinkId: number;
    displayName: string;
    employeeCode: string | null;
    departmentName: string | null;
    hrmsEmployeeId: string | null;
    accessStatus: "enabled" | "disabled";
    accessLevel: "college" | "course" | "branch" | "individual" | "none";
    ruleId: number | null;
    sections?: string[];
    componentWindows?: Record<string, { startDate: string | null; endDate: string | null }>;
    sectionWindows?: Record<string, Record<string, { startDate: string | null; endDate: string | null }>>;
    hasFacultyDateOverride?: boolean;
  }>;
  groupAccessStatus: "enabled" | "disabled" | "mixed";
  groupAccessLevel: "college" | "course" | "branch" | "individual" | "none";
  assignmentComponents?: Array<{ id: string; name: string; code: string; maxMarks: number }>;
  assignmentComponentWindows?: Record<string, { startDate: string | null; endDate: string | null }>;
  assignmentSectionWindows?: Record<string, Record<string, { startDate: string | null; endDate: string | null }>>;
  hasSubjectDateOverride?: boolean;
};

type AccessRule = {
  id: number;
  accessLevel: "college" | "course" | "branch" | "individual";
  collegeId: number | null;
  courseId: number | null;
  branchId: number | null;
  subjectId: number | null;
  facultyStaffLinkId: number | null;
  facultyName?: string;
  collegeName?: string;
  courseName?: string;
  branchName?: string;
  subjectName?: string;
  subjectCode?: string;
  academicYearLabel?: string;
  isEnabled: boolean;
  createdAt: string;
};

type ApprovalLevel = {
  levelNumber: number;
  approverRoleKey: string;
  levelLabel: string;
  isActive: boolean;
};

type AuditLog = {
  id: number;
  actorName: string;
  action: string;
  entityType: string;
  entityId: number | null;
  createdAt: string;
  details: unknown;
};

export function InternalMarksManagementView() {
  const { hasPermission } = useAuth();
  const canEdit = hasPermission("internal_marks_mgmt.edit");

  const [activeTab, setActiveTab] = useState<"hierarchy" | "assignments" | "rules" | "workflows" | "audit">("hierarchy");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Masters & Filters
  const [masters, setMasters] = useState<{
    colleges: Array<{ id: number; name: string }>;
    courses: Array<{
      id: number;
      name: string;
      collegeId: number;
      totalYears?: number;
      semestersPerYear?: number;
      yearOptions?: number[];
      yearSemesterConfig?: Array<{ year: number; semesters: number }>;
    }>;
    branches: Array<{ id: number; name: string; courseId: number }>;
    yearOptions?: number[];
    semesterOptions?: number[];
  }>({ colleges: [], courses: [], branches: [] });

  const [filterCollegeId, setFilterCollegeId] = useState<string>("all");
  const [filterCourseId, setFilterCourseId] = useState<string>("all");
  const [filterBranchId, setFilterBranchId] = useState<string>("all");
  const [filterYear, setFilterYear] = useState<string>("all");
  const [filterSemester, setFilterSemester] = useState<string>("all");
  const [filterRegulationId, setFilterRegulationId] = useState<string>("auto");
  const [activeRegulation, setActiveRegulation] = useState<{ id: number; code: string; name: string } | null>(null);
  const [availableRegulations, setAvailableRegulations] = useState<Array<{ id: number; code: string; name: string }>>([]);
  const [searchQuery, setSearchQuery] = useState("");

  // Quick Action Level selection for the filter bar
  const [quickLevel, setQuickLevel] = useState<"college" | "course" | "branch">("branch");

  // Exam-wise view state (default)
  const [hierarchyMode, setHierarchyMode] = useState<"exams" | "all_subjects">("exams");
  const [selectedExam, setSelectedExam] = useState<ExamNotificationAccessItem | null>(null);
  const [examNotifications, setExamNotifications] = useState<ExamNotificationAccessItem[]>([]);
  const [examSearch, setExamSearch] = useState("");
  const [examStatusFilter, setExamStatusFilter] = useState<"all" | "published" | "approved" | "draft">("all");
  const [selectedGroupSection, setSelectedGroupSection] = useState<Record<string, string>>({});
  const [windowModal, setWindowModal] = useState<{
    open: boolean;
    examId: number | null;
    branchId?: number | null;
    subjectId?: number | null;
    facultyStaffLinkId?: number | null;
    sectionName?: string | null;
    name: string;
    startDate: string;
    endDate: string;
    components: Array<{ id: string; name: string; code: string; maxMarks: number }>;
    componentWindows: Record<string, { startDate: string; endDate: string }>;
    saving: boolean;
  }>({
    open: false,
    examId: null,
    branchId: null,
    subjectId: null,
    facultyStaffLinkId: null,
    sectionName: null,
    name: "",
    startDate: "",
    endDate: "",
    components: [],
    componentWindows: {},
    saving: false,
  });

  const [examWindowModal, setExamWindowModal] = useState<{
    open: boolean;
    examId: number | null;
    name: string;
    startDate: string;
    daysCount: string;
    isEnabled: boolean;
    saving: boolean;
  }>({
    open: false,
    examId: null,
    name: "",
    startDate: "",
    daysCount: "7",
    isEnabled: true,
    saving: false,
  });

  const [expandedClosedExamId, setExpandedClosedExamId] = useState<number | null>(null);

  const closedPendingNotifications = useMemo(
    () =>
      examNotifications.filter(
        (e) => e.windowStatus === "closed" && (e.pendingCount ?? 0) > 0,
      ),
    [examNotifications],
  );

  // Data states
  const [hierarchy, setHierarchy] = useState<HierarchyItem[]>([]);
  const [accessRules, setAccessRules] = useState<AccessRule[]>([]);
  const [approvalLevels, setApprovalLevels] = useState<ApprovalLevel[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);

  // Configure Access Modal state with dynamic dropdown selections
  const [modalState, setModalState] = useState<{
    open: boolean;
    level: "college" | "course" | "branch" | "individual";
    selectedCollegeId: number | null;
    selectedCourseId: number | null;
    selectedBranchId: number | null;
    selectedSubjectId: number | null;
    selectedFacultyId: number | null;
  }>({
    open: false,
    level: "branch",
    selectedCollegeId: null,
    selectedCourseId: null,
    selectedBranchId: null,
    selectedSubjectId: null,
    selectedFacultyId: null,
  });

  const [savingRule, setSavingRule] = useState(false);

  // Load Academic Masters
  useEffect(() => {
    async function loadMasters() {
      try {
        const res = await apiFetch("/catalog/masters");
        if (res.ok) {
          const body = await res.json();
          setMasters({
            colleges: body.colleges || [],
            courses: body.courses || [],
            branches: body.branches || [],
            yearOptions: body.yearOptions || [1, 2, 3, 4],
            semesterOptions: body.semesterOptions || [1, 2],
          });
        }
      } catch (err) {
        console.warn("Failed to load academic masters:", err);
      }
    }
    void loadMasters();
  }, []);

  // Fetch data depending on active tab
  async function fetchData(showLoading = true) {
    if (showLoading) {
      setLoading(true);
    }
    setError(null);
    try {
      if (activeTab === "hierarchy" || activeTab === "assignments") {
        if (hierarchyMode === "exams" && !selectedExam) {
          const res = await apiFetch("/internal-marks/exam-notifications");
          if (!res.ok) throw new Error("Failed to load exam notifications");
          const body = await res.json();
          setExamNotifications(body.data || []);
        } else {
          const query = new URLSearchParams();
          if (selectedExam) {
            query.set("examId", String(selectedExam.id));
            if (filterBranchId !== "all") query.set("branchId", filterBranchId);
          } else {
            if (filterCollegeId !== "all") query.set("collegeId", filterCollegeId);
            if (filterCourseId !== "all") query.set("courseId", filterCourseId);
            if (filterBranchId !== "all") query.set("branchId", filterBranchId);
            if (filterYear !== "all") query.set("year", filterYear);
            if (filterSemester !== "all") query.set("semester", filterSemester);
            if (filterRegulationId !== "auto") query.set("regulationId", filterRegulationId);
          }

          const res = await apiFetch(`/internal-marks/subjects-hierarchy?${query.toString()}`);
          if (!res.ok) throw new Error("Failed to load subject hierarchy");
          const body = await res.json();
          setHierarchy(body.data || []);
          if (body.activeRegulation !== undefined) setActiveRegulation(body.activeRegulation);
          if (body.regulations?.length) setAvailableRegulations(body.regulations);
        }
      } else if (activeTab === "rules") {
        const res = await apiFetch("/internal-marks/access-rules");
        if (!res.ok) throw new Error("Failed to load access rules");
        const body = await res.json();
        setAccessRules(body.data || []);
      } else if (activeTab === "workflows") {
        const res = await apiFetch("/internal-marks/approval-configs");
        if (!res.ok) throw new Error("Failed to load approval configurations");
        const body = await res.json();
        setApprovalLevels(body.data || []);
      } else if (activeTab === "audit") {
        const res = await apiFetch("/internal-marks/audit-logs");
        if (!res.ok) throw new Error("Failed to load audit logs");
        const body = await res.json();
        setAuditLogs(body.data || []);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load data");
    } finally {
      if (showLoading) {
        setLoading(false);
      }
    }
  }

  useEffect(() => {
    void fetchData(true);
  }, [activeTab, hierarchyMode, selectedExam?.id, filterCollegeId, filterCourseId, filterBranchId, filterYear, filterSemester, filterRegulationId]);

  async function handleExamAccessToggle(exam: ExamNotificationAccessItem, isEnabled: boolean) {
    if (!exam.collegeId) {
      alert("Could not resolve college for this exam notification.");
      return;
    }
    setSavingRule(true);
    try {
      if (exam.branchIds.length > 0) {
        const branchCourseMap = new Map(masters.branches.map((b) => [b.id, b.courseId]));
        for (const bId of exam.branchIds) {
          const cId = branchCourseMap.get(bId) ?? exam.courseIds[0] ?? null;
          const res = await apiFetch("/internal-marks/access-rules", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              accessLevel: "branch",
              collegeId: exam.collegeId,
              courseId: cId,
              branchId: bId,
              isEnabled,
            }),
          });
          if (!res.ok) {
            const body = await res.json().catch(() => ({}));
            throw new Error(body.message || "Failed to update branch access");
          }
        }
      } else if (exam.courseIds.length > 0) {
        for (const cId of exam.courseIds) {
          const res = await apiFetch("/internal-marks/access-rules", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              accessLevel: "course",
              collegeId: exam.collegeId,
              courseId: cId,
              isEnabled,
            }),
          });
          if (!res.ok) {
            const body = await res.json().catch(() => ({}));
            throw new Error(body.message || "Failed to update course access");
          }
        }
      } else {
        const res = await apiFetch("/internal-marks/access-rules", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            accessLevel: "college",
            collegeId: exam.collegeId,
            isEnabled,
          }),
        });
        if (!res.ok) {
          const body = await res.json().catch(() => ({}));
          throw new Error(body.message || "Failed to update college access");
        }
      }
      await fetchData(false);
    } catch (err) {
      alert(err instanceof Error ? err.message : "Failed to update exam access");
    } finally {
      setSavingRule(false);
    }
  }

  const filteredExamNotifications = useMemo(() => {
    return examNotifications.filter((ex) => {
      if (activeTab === "assignments") {
        if (ex.id >= 0) return false;
      } else if (activeTab === "hierarchy") {
        if (ex.id < 0) return false;
      }
      if (filterCollegeId !== "all" && ex.collegeId !== Number(filterCollegeId)) return false;
      if (filterCourseId !== "all" && !ex.courseIds.includes(Number(filterCourseId))) return false;
      if (filterBranchId !== "all" && !ex.branchIds.includes(Number(filterBranchId))) return false;
      if (filterYear !== "all" && ex.yearOfStudy !== Number(filterYear)) return false;
      if (filterSemester !== "all" && ex.semester !== Number(filterSemester)) return false;
      if (examStatusFilter !== "all" && ex.status.toLowerCase() !== examStatusFilter) return false;
      if (!examSearch.trim()) return true;
      const q = examSearch.toLowerCase().trim();
      return (
        ex.name.toLowerCase().includes(q) ||
        (ex.college || "").toLowerCase().includes(q) ||
        (ex.course || "").toLowerCase().includes(q) ||
        (ex.branch || "").toLowerCase().includes(q) ||
        (ex.regulationCode || "").toLowerCase().includes(q) ||
        (ex.batch || "").toLowerCase().includes(q)
      );
    });
  }, [
    examNotifications,
    activeTab,
    filterCollegeId,
    filterCourseId,
    filterBranchId,
    filterYear,
    filterSemester,
    examStatusFilter,
    examSearch,
  ]);

  // Direct Quick Save from Selection Bar
  async function handleQuickSaveAccess(isEnabled: boolean) {
    let cId: number | null =
      filterCollegeId !== "all"
        ? Number(filterCollegeId)
        : selectedExam?.collegeId ?? null;
    if (!cId && masters.colleges.length === 1) {
      cId = masters.colleges[0].id;
    }

    let bId: number | null = filterBranchId !== "all" ? Number(filterBranchId) : null;
    let crId: number | null =
      filterCourseId !== "all"
        ? Number(filterCourseId)
        : bId
        ? masters.branches.find((b) => Number(b.id) === bId)?.courseId ?? null
        : selectedExam?.courseIds.length === 1
        ? selectedExam.courseIds[0]
        : null;

    // Fall back to applying access for all currently displayed hierarchy items if specific filter wasn't explicitly selected or if year/semester is filtered
    if (
      (quickLevel === "branch" && !bId) ||
      (quickLevel === "course" && !crId) ||
      (!cId && masters.colleges.length > 1) ||
      filterYear !== "all" ||
      filterSemester !== "all"
    ) {
      if (filteredHierarchy.length > 0 && (selectedExam || hierarchyMode === "all_subjects")) {
        setSavingRule(true);
        try {
          for (const item of filteredHierarchy) {
            if (item.assignedFaculty.length > 0) {
              for (const f of item.assignedFaculty) {
                const payload = {
                  accessLevel: "individual",
                  collegeId: item.collegeId,
                  courseId: item.courseId,
                  branchId: item.branchId,
                  subjectId: item.subjectId,
                  facultyStaffLinkId: f.staffLinkId,
                  isEnabled,
                };
                await apiFetch("/internal-marks/access-rules", {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify(payload),
                });
              }
            }
          }
          await fetchData(false);
        } catch (err) {
          alert(err instanceof Error ? err.message : "Failed to update access rules");
        } finally {
          setSavingRule(false);
        }
        return;
      } else if (hierarchyMode === "exams" && !selectedExam && filteredExamNotifications.length > 0 && (filterYear !== "all" || filterSemester !== "all")) {
        setSavingRule(true);
        try {
          for (const ex of filteredExamNotifications) {
            await handleExamAccessToggle(ex, isEnabled);
          }
        } finally {
          setSavingRule(false);
        }
        return;
      } else {
        alert("Please select College, Course, or Branch filter to set access rule.");
        return;
      }
    }

    setSavingRule(true);
    try {
      const payload = {
        accessLevel: quickLevel,
        collegeId: cId,
        courseId: crId,
        branchId: bId,
        isEnabled,
      };

      const res = await apiFetch("/internal-marks/access-rules", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      if (!res.ok) {
        const body = await res.json();
        throw new Error(body.message || "Failed to update access rule");
      }

      await fetchData(false);
    } catch (err) {
      alert(err instanceof Error ? err.message : "Failed to save rule");
    } finally {
      setSavingRule(false);
    }
  }

  // Selected rows for bulk access configuration
  const [selectedRowIds, setSelectedRowIds] = useState<Set<string>>(new Set());

  // Clear selections when filters change
  useEffect(() => {
    setSelectedRowIds(new Set());
  }, [filterCollegeId, filterCourseId, filterBranchId, filterYear, filterSemester, filterRegulationId]);

  function getItemKey(item: HierarchyItem) {
    return `${item.collegeId}-${item.courseId}-${item.branchId}-${item.subjectId}`;
  }

  function toggleSelectAll() {
    if (selectedRowIds.size === filteredHierarchy.length && filteredHierarchy.length > 0) {
      setSelectedRowIds(new Set());
    } else {
      setSelectedRowIds(new Set(filteredHierarchy.map(getItemKey)));
    }
  }

  function toggleSelectRow(key: string) {
    setSelectedRowIds((prev) => {
      const next = new Set(prev);
      if (next.has(key)) {
        next.delete(key);
      } else {
        next.add(key);
      }
      return next;
    });
  }

  async function handleBulkAccess(isEnabled: boolean) {
    if (selectedRowIds.size === 0) return;
    const selectedItems = filteredHierarchy.filter((item) =>
      selectedRowIds.has(getItemKey(item))
    );

    // Optimistic update
    setHierarchy((prev) =>
      prev.map((h) => {
        if (selectedRowIds.has(getItemKey(h))) {
          const updatedFaculty = h.assignedFaculty.map((f) => ({
            ...f,
            accessStatus: isEnabled ? ("enabled" as const) : ("disabled" as const),
            accessLevel: "individual" as const,
          }));
          return {
            ...h,
            assignedFaculty: updatedFaculty,
            groupAccessStatus: isEnabled ? "enabled" : "disabled",
          };
        }
        return h;
      })
    );

    setSavingRule(true);
    try {
      for (const item of selectedItems) {
        if (item.assignedFaculty.length > 0) {
          for (const f of item.assignedFaculty) {
            const payload = {
              accessLevel: "individual",
              collegeId: item.collegeId,
              courseId: item.courseId,
              branchId: item.branchId,
              subjectId: item.subjectId,
              facultyStaffLinkId: f.staffLinkId,
              isEnabled,
            };
            await apiFetch("/internal-marks/access-rules", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify(payload),
            });
          }
        }
      }
      setSelectedRowIds(new Set());
      await fetchData(false);
    } catch (err) {
      alert(err instanceof Error ? err.message : "Failed to update selected access rules");
      await fetchData(false);
    } finally {
      setSavingRule(false);
    }
  }

  // Direct Toggle Access for a single faculty member
  async function handleToggleIndividualFacultyAccess(
    item: HierarchyItem,
    staffLinkId: number,
    isEnabled: boolean
  ) {
    // Optimistic UI update
    setHierarchy((prev) =>
      prev.map((h) => {
        if (
          h.collegeId === item.collegeId &&
          h.courseId === item.courseId &&
          h.branchId === item.branchId &&
          h.subjectId === item.subjectId
        ) {
          const updatedFaculty = h.assignedFaculty.map((f) =>
            f.staffLinkId === staffLinkId
              ? {
                ...f,
                accessStatus: isEnabled ? ("enabled" as const) : ("disabled" as const),
                accessLevel: "individual" as const,
              }
              : f
          );
          const allEnabled = updatedFaculty.every((f) => f.accessStatus === "enabled");
          const anyEnabled = updatedFaculty.some((f) => f.accessStatus === "enabled");
          return {
            ...h,
            assignedFaculty: updatedFaculty,
            groupAccessStatus: allEnabled ? "enabled" : anyEnabled ? "mixed" : "disabled",
          };
        }
        return h;
      })
    );

    setSavingRule(true);
    try {
      const payload = {
        accessLevel: "individual",
        collegeId: item.collegeId,
        courseId: item.courseId,
        branchId: item.branchId,
        subjectId: item.subjectId,
        facultyStaffLinkId: staffLinkId,
        isEnabled,
      };

      const res = await apiFetch("/internal-marks/access-rules", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      if (!res.ok) {
        const body = await res.json();
        throw new Error(body.message || "Failed to update individual access rule");
      }

      await fetchData(false);
    } catch (err) {
      alert(err instanceof Error ? err.message : "Failed to save rule");
      await fetchData(false);
    } finally {
      setSavingRule(false);
    }
  }

  // Direct Toggle Access for all faculty in a subject row
  async function handleToggleSubjectRowAccess(
    item: HierarchyItem,
    isEnabled: boolean
  ) {
    if (item.assignedFaculty.length === 0) {
      alert("No faculty assigned to this subject.");
      return;
    }

    // Optimistic UI update for row
    setHierarchy((prev) =>
      prev.map((h) => {
        if (
          h.collegeId === item.collegeId &&
          h.courseId === item.courseId &&
          h.branchId === item.branchId &&
          h.subjectId === item.subjectId
        ) {
          const updatedFaculty = h.assignedFaculty.map((f) => ({
            ...f,
            accessStatus: isEnabled ? ("enabled" as const) : ("disabled" as const),
            accessLevel: "individual" as const,
          }));
          return {
            ...h,
            assignedFaculty: updatedFaculty,
            groupAccessStatus: isEnabled ? "enabled" : "disabled",
          };
        }
        return h;
      })
    );

    setSavingRule(true);
    try {
      for (const f of item.assignedFaculty) {
        const payload = {
          accessLevel: "individual",
          collegeId: item.collegeId,
          courseId: item.courseId,
          branchId: item.branchId,
          subjectId: item.subjectId,
          facultyStaffLinkId: f.staffLinkId,
          isEnabled,
        };

        await apiFetch("/internal-marks/access-rules", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
      }
      await fetchData(false);
    } catch (err) {
      alert(err instanceof Error ? err.message : "Failed to save rule");
      await fetchData(false);
    } finally {
      setSavingRule(false);
    }
  }

  // Workflow editing handlers
  const [savingWorkflow, setSavingWorkflow] = useState(false);

  async function handleSaveWorkflowConfigs() {
    setSavingWorkflow(true);
    try {
      const res = await apiFetch("/internal-marks/approval-configs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          collegeId: null,
          levels: approvalLevels,
        }),
      });

      if (!res.ok) {
        const body = await res.json();
        throw new Error(body.message || "Failed to save workflow levels");
      }

      alert("Approval workflow configuration saved successfully!");
      await fetchData(false);
    } catch (err) {
      alert(err instanceof Error ? err.message : "Failed to save workflow");
    } finally {
      setSavingWorkflow(false);
    }
  }

  function handleAddWorkflowLevel() {
    setApprovalLevels((prev) => [
      ...prev,
      {
        levelNumber: prev.length + 1,
        approverRoleKey: "principal",
        levelLabel: `Level ${prev.length + 1} Approval`,
        isActive: true,
      },
    ]);
  }

  function handleRemoveWorkflowLevel(index: number) {
    setApprovalLevels((prev) =>
      prev
        .filter((_, i) => i !== index)
        .map((lvl, i) => ({ ...lvl, levelNumber: i + 1 }))
    );
  }

  function handleUpdateWorkflowLevel(
    index: number,
    field: keyof ApprovalLevel,
    value: unknown
  ) {
    setApprovalLevels((prev) =>
      prev.map((lvl, i) => (i === index ? { ...lvl, [field]: value } : lvl))
    );
  }

  const activeRulesList = accessRules.filter((r) => r.isEnabled);

  // Save Access Rule from Modal
  async function handleSaveAccessRule(isEnabled: boolean) {
    const level = modalState.level;
    const cId = modalState.selectedCollegeId ? Number(modalState.selectedCollegeId) : null;
    const crId = modalState.selectedCourseId ? Number(modalState.selectedCourseId) : null;
    const bId = modalState.selectedBranchId ? Number(modalState.selectedBranchId) : null;
    const sId = modalState.selectedSubjectId ? Number(modalState.selectedSubjectId) : null;
    const fId = modalState.selectedFacultyId ? Number(modalState.selectedFacultyId) : null;

    if (level !== "individual" && !cId) {
      alert("Please select a College.");
      return;
    }
    if ((level === "course" || level === "branch" || level === "individual") && !crId) {
      alert("Please select a Course.");
      return;
    }
    if ((level === "branch" || level === "individual") && !bId) {
      alert("Please select a Branch.");
      return;
    }
    if (level === "individual" && (!sId || !fId)) {
      alert("Please select both a Subject and a Faculty member for Individual Access.");
      return;
    }

    setSavingRule(true);
    try {
      const payload = {
        accessLevel: level,
        collegeId: cId,
        courseId: crId,
        branchId: bId,
        subjectId: level === "individual" ? sId : null,
        facultyStaffLinkId: level === "individual" ? fId : null,
        isEnabled,
      };

      const res = await apiFetch("/internal-marks/access-rules", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      if (!res.ok) {
        const body = await res.json();
        throw new Error(body.message || "Failed to save access rule");
      }

      setModalState((prev) => ({ ...prev, open: false }));
      await fetchData();
    } catch (err) {
      alert(err instanceof Error ? err.message : "Failed to save rule");
    } finally {
      setSavingRule(false);
    }
  }

  // Delete Access Rule
  async function handleDeleteRule(ruleId: number) {
    if (!confirm("Are you sure you want to remove this access rule?")) return;
    try {
      const res = await apiFetch(`/internal-marks/access-rules/${ruleId}`, { method: "DELETE" });
      if (!res.ok) throw new Error("Failed to delete rule");
      await fetchData();
    } catch (err) {
      alert(err instanceof Error ? err.message : "Failed to delete rule");
    }
  }

  // Deduplicate and filter hierarchy in memory by year, semester, and search query
  const filteredHierarchy = useMemo(() => {
    const seen = new Set<string>();
    return hierarchy.filter((item) => {
      const key = `${item.collegeId}-${item.courseId}-${item.branchId}-${item.subjectId}`;
      if (seen.has(key)) return false;
      seen.add(key);

      if (filterYear !== "all" && item.year !== Number(filterYear)) {
        return false;
      }
      if (filterSemester !== "all" && item.semester !== Number(filterSemester)) {
        return false;
      }
      if (
        filterRegulationId !== "auto" &&
        filterRegulationId !== "all" &&
        item.regulationId != null &&
        item.regulationId !== Number(filterRegulationId)
      ) {
        return false;
      }
      if (!searchQuery) return true;
      const q = searchQuery.toLowerCase();
      return (
        item.subjectName.toLowerCase().includes(q) ||
        item.subjectCode.toLowerCase().includes(q) ||
        item.branchName.toLowerCase().includes(q) ||
        item.courseName.toLowerCase().includes(q) ||
        (item.regulationCode && item.regulationCode.toLowerCase().includes(q)) ||
        item.assignedFaculty.some((f) => f.displayName.toLowerCase().includes(q))
      );
    });
  }, [hierarchy, filterYear, filterSemester, filterRegulationId, searchQuery]);

  const availableCourses = masters.courses.filter(
    (c) => filterCollegeId === "all" || Number(c.collegeId) === Number(filterCollegeId)
  );

  const availableBranches = useMemo(() => {
    if (selectedExam) {
      if (selectedExam.branchIds.length > 0) {
        return masters.branches.filter((b) => selectedExam.branchIds.includes(Number(b.id)));
      }
      if (selectedExam.courseIds.length > 0) {
        return masters.branches.filter((b) => selectedExam.courseIds.includes(Number(b.courseId)));
      }
    }
    return masters.branches.filter(
      (b) => filterCourseId === "all" || Number(b.courseId) === Number(filterCourseId)
    );
  }, [masters.branches, filterCourseId, selectedExam]);

  const selectedCourse = useMemo(() => {
    return masters.courses.find((c) => filterCourseId !== "all" && String(c.id) === String(filterCourseId));
  }, [masters.courses, filterCourseId]);

  // Year options based on selected course, hierarchy, or masters
  const availableYears = useMemo(() => {
    if (selectedCourse?.yearOptions?.length) {
      return selectedCourse.yearOptions;
    }
    if (selectedCourse?.totalYears) {
      return Array.from({ length: selectedCourse.totalYears }, (_, i) => i + 1);
    }
    const yearsFromHierarchy = Array.from(
      new Set(
        hierarchy
          .map((h) => h.year)
          .filter((y): y is number => typeof y === "number" && y > 0)
      )
    ).sort((a, b) => a - b);
    if (yearsFromHierarchy.length > 0) {
      return yearsFromHierarchy;
    }
    return masters.yearOptions ?? [1, 2, 3, 4];
  }, [selectedCourse, hierarchy, masters.yearOptions]);

  // Semester options based on course config, hierarchy, or masters
  const availableSemesters = useMemo(() => {
    if (filterYear !== "all" && selectedCourse?.yearSemesterConfig?.length) {
      const match = selectedCourse.yearSemesterConfig.find(
        (item) => item.year === Number(filterYear)
      );
      if (match) {
        return Array.from({ length: match.semesters }, (_, i) => i + 1);
      }
    }
    if (selectedCourse?.semestersPerYear) {
      return Array.from({ length: selectedCourse.semestersPerYear }, (_, i) => i + 1);
    }
    const semsFromHierarchy = Array.from(
      new Set(
        hierarchy
          .filter((h) => filterYear === "all" || h.year === Number(filterYear))
          .map((h) => h.semester)
          .filter((s): s is number => typeof s === "number" && s > 0)
      )
    ).sort((a, b) => a - b);
    if (semsFromHierarchy.length > 0) {
      return semsFromHierarchy;
    }
    return masters.semesterOptions ?? [1, 2];
  }, [filterYear, selectedCourse, hierarchy, masters.semesterOptions]);

  // Modal specific options with robust numeric comparison
  const modalCourses = masters.courses.filter(
    (c) => modalState.selectedCollegeId == null || Number(c.collegeId) === Number(modalState.selectedCollegeId)
  );

  const modalBranches = masters.branches.filter(
    (b) => modalState.selectedCourseId == null || Number(b.courseId) === Number(modalState.selectedCourseId)
  );

  const modalSubjects = hierarchy
    .filter(
      (h) =>
        (modalState.selectedCollegeId == null || Number(h.collegeId) === Number(modalState.selectedCollegeId)) &&
        (modalState.selectedCourseId == null || Number(h.courseId) === Number(modalState.selectedCourseId)) &&
        (modalState.selectedBranchId == null || Number(h.branchId) === Number(modalState.selectedBranchId))
    )
    .map((h) => ({ id: h.subjectId, code: h.subjectCode, name: h.subjectName }));

  const uniqueModalSubjects = Array.from(
    new Map(modalSubjects.map((s) => [s.id, s])).values()
  );

  const modalFacultyOptions = hierarchy
    .filter((h) => modalState.selectedSubjectId == null || Number(h.subjectId) === Number(modalState.selectedSubjectId))
    .flatMap((h) => h.assignedFaculty);

  const uniqueModalFaculty = Array.from(
    new Map(modalFacultyOptions.map((f) => [f.staffLinkId, f])).values()
  );

  return (
    <div className="space-y-4">
      <PageHeader
        title="Internal Marks Management"
        description="Superadmin side control panel to select Colleges, Courses, Branches, Subjects, and Faculty to enable/disable internal marks upload access with clear precedence hierarchy."
      />

      {/* Tabs Bar */}
      <div className="flex flex-wrap border-b border-border">
        <button
          type="button"
          onClick={() => {
            setActiveTab("hierarchy");
            setSelectedExam(null);
            setHierarchyMode("exams");
          }}
          className={`flex items-center gap-2 border-b-2 px-4 py-2.5 text-sm font-medium transition ${activeTab === "hierarchy"
              ? "border-brand-600 text-brand-600"
              : "border-transparent text-slate-500 hover:text-slate-700"
            }`}
        >
          <Bell className="h-4 w-4" />
          EMS Notifications ({examNotifications.filter((e) => e.id > 0).length})
        </button>
        <button
          type="button"
          onClick={() => {
            setActiveTab("assignments");
            setSelectedExam(null);
            setHierarchyMode("exams");
          }}
          className={`flex items-center gap-2 border-b-2 px-4 py-2.5 text-sm font-medium transition ${activeTab === "assignments"
              ? "border-brand-600 text-brand-600"
              : "border-transparent text-slate-500 hover:text-slate-700"
            }`}
        >
          <Calendar className="h-4 w-4" />
          Assignment Dates ({examNotifications.filter((e) => e.id < 0).length})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab("rules")}
          className={`flex items-center gap-2 border-b-2 px-4 py-2.5 text-sm font-medium transition ${activeTab === "rules"
              ? "border-brand-600 text-brand-600"
              : "border-transparent text-slate-500 hover:text-slate-700"
            }`}
        >
          <AlertTriangle className={`h-4 w-4 ${closedPendingNotifications.length > 0 ? "text-amber-600" : ""}`} />
          <span>Closed Pendings & Warnings</span>
          {closedPendingNotifications.length > 0 && (
            <span className="rounded-full bg-amber-100 text-amber-800 border border-amber-300 px-1.5 py-0.2 text-[11px] font-bold">
              {closedPendingNotifications.length}
            </span>
          )}
        </button>
        <button
          type="button"
          onClick={() => setActiveTab("workflows")}
          className={`flex items-center gap-2 border-b-2 px-4 py-2.5 text-sm font-medium transition ${activeTab === "workflows"
              ? "border-brand-600 text-brand-600"
              : "border-transparent text-slate-500 hover:text-slate-700"
            }`}
        >
          <Sliders className="h-4 w-4" />
          Approval Workflows
        </button>
        <button
          type="button"
          onClick={() => setActiveTab("audit")}
          className={`flex items-center gap-2 border-b-2 px-4 py-2.5 text-sm font-medium transition ${activeTab === "audit"
              ? "border-brand-600 text-brand-600"
              : "border-transparent text-slate-500 hover:text-slate-700"
            }`}
        >
          <History className="h-4 w-4" />
          Audit Logs
        </button>
        <Link
          href="/internal-marks?tab=pending_report"
          className="flex items-center gap-1.5 border-b-2 border-transparent px-3 py-2.5 text-xs sm:text-sm font-semibold text-brand-600 hover:text-brand-800 transition ml-auto"
        >
          <Bell className="h-4 w-4" />
          Pending List & Notifications Tracker →
        </Link>
      </div>

      {/* Tab Content 1 & 2: EMS Notifications / Assignment Dates (or All Subjects Hierarchy) */}
      {(activeTab === "hierarchy" || activeTab === "assignments") && hierarchyMode === "exams" && !selectedExam && (
        <div className="space-y-4">
          <Card className="p-3 space-y-2.5">
            <div className="flex flex-wrap items-end justify-between gap-2.5">
              <div className="flex flex-wrap items-end gap-2 flex-1 min-w-0">
                <div className="w-full sm:w-44 shrink-0">
                  <label className="block text-[10px] font-bold text-slate-500 uppercase mb-0.5">
                    College
                  </label>
                  <select
                    className="w-full rounded-md border border-border bg-white h-8 px-2 text-xs outline-none focus:border-brand-600"
                    value={filterCollegeId}
                    onChange={(e) => {
                      setFilterCollegeId(e.target.value);
                      setFilterCourseId("all");
                      setFilterBranchId("all");
                      setFilterYear("all");
                      setFilterSemester("all");
                    }}
                  >
                    <option value="all">All Colleges</option>
                    {masters.colleges.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="w-full sm:w-32 shrink-0">
                  <label className="block text-[10px] font-bold text-slate-500 uppercase mb-0.5">
                    Course
                  </label>
                  <select
                    className="w-full rounded-md border border-border bg-white h-8 px-2 text-xs outline-none focus:border-brand-600"
                    value={filterCourseId}
                    onChange={(e) => {
                      setFilterCourseId(e.target.value);
                      setFilterBranchId("all");
                      setFilterYear("all");
                      setFilterSemester("all");
                    }}
                  >
                    <option value="all">All Courses</option>
                    {availableCourses.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="w-full sm:w-36 shrink-0">
                  <label className="block text-[10px] font-bold text-slate-500 uppercase mb-0.5">
                    Branch
                  </label>
                  <select
                    className="w-full rounded-md border border-border bg-white h-8 px-2 text-xs outline-none focus:border-brand-600"
                    value={filterBranchId}
                    onChange={(e) => setFilterBranchId(e.target.value)}
                  >
                    <option value="all">All Branches</option>
                    {availableBranches.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="w-full sm:w-24 shrink-0">
                  <label className="block text-[10px] font-bold text-slate-500 uppercase mb-0.5">
                    Year
                  </label>
                  <select
                    className="w-full rounded-md border border-border bg-white h-8 px-2 text-xs outline-none focus:border-brand-600"
                    value={filterYear}
                    onChange={(e) => {
                      setFilterYear(e.target.value);
                      setFilterSemester("all");
                    }}
                  >
                    <option value="all">All Years</option>
                    {availableYears.map((y) => (
                      <option key={y} value={y}>
                        Year {y}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="w-full sm:w-24 shrink-0">
                  <label className="block text-[10px] font-bold text-slate-500 uppercase mb-0.5">
                    Sem
                  </label>
                  <select
                    className="w-full rounded-md border border-border bg-white h-8 px-2 text-xs outline-none focus:border-brand-600"
                    value={filterSemester}
                    onChange={(e) => setFilterSemester(e.target.value)}
                  >
                    <option value="all">All Sems</option>
                    {availableSemesters.map((s) => (
                      <option key={s} value={s}>
                        Sem {s}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="w-full sm:w-28 shrink-0">
                  <label className="block text-[10px] font-bold text-slate-500 uppercase mb-0.5">
                    Status
                  </label>
                  <select
                    className="w-full rounded-md border border-border bg-white h-8 px-2 text-xs font-medium text-slate-700 outline-none focus:border-brand-600"
                    value={examStatusFilter}
                    onChange={(e) => setExamStatusFilter(e.target.value as "all" | "published" | "approved" | "draft")}
                  >
                    <option value="all">All Statuses</option>
                    <option value="published">Published</option>
                    <option value="approved">Approved</option>
                    <option value="draft">Draft</option>
                  </select>
                </div>

                <div className="relative min-w-[180px] flex-1 max-w-xs">
                  <label className="block text-[10px] font-bold text-slate-500 uppercase mb-0.5">
                    Search
                  </label>
                  <div className="relative">
                    <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400" />
                    <input
                      type="text"
                      placeholder="Exam, branch, regulation..."
                      value={examSearch}
                      onChange={(e) => setExamSearch(e.target.value)}
                      className="h-8 w-full rounded-md border border-border bg-white pl-8 pr-2.5 text-xs text-slate-800 outline-none focus:border-brand-600"
                    />
                  </div>
                </div>

                {(filterCollegeId !== "all" ||
                  filterCourseId !== "all" ||
                  filterBranchId !== "all" ||
                  filterYear !== "all" ||
                  filterSemester !== "all" ||
                  examStatusFilter !== "all" ||
                  examSearch) && (
                  <button
                    type="button"
                    onClick={() => {
                      setFilterCollegeId("all");
                      setFilterCourseId("all");
                      setFilterBranchId("all");
                      setFilterYear("all");
                      setFilterSemester("all");
                      setExamStatusFilter("all");
                      setExamSearch("");
                    }}
                    className="text-[11px] text-slate-500 hover:text-brand-600 underline whitespace-nowrap pb-1.5"
                  >
                    Reset
                  </button>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                {canEdit && activeTab === "hierarchy" && (
                  <>
                    <select
                      className="h-8 rounded border border-border bg-slate-50 px-2 text-xs font-semibold text-slate-800 outline-none focus:border-brand-600 cursor-pointer"
                      value={quickLevel}
                      onChange={(e) => setQuickLevel(e.target.value as "college" | "course" | "branch")}
                    >
                      <option value="branch">Branch Level</option>
                      <option value="course">Course Level</option>
                      <option value="college">College Level</option>
                    </select>
                    <Button
                      size="sm"
                      disabled={savingRule}
                      onClick={() => void handleQuickSaveAccess(true)}
                      className="h-8 bg-green-600 hover:bg-green-700 text-white text-xs px-2.5 whitespace-nowrap cursor-pointer"
                    >
                      <Check className="h-3.5 w-3.5 mr-1" />
                      Enable Access
                    </Button>
                    <Button
                      size="sm"
                      disabled={savingRule}
                      variant="secondary"
                      onClick={() => void handleQuickSaveAccess(false)}
                      className="h-8 text-red-700 border-red-300 hover:bg-red-50 text-xs px-2.5 whitespace-nowrap cursor-pointer"
                    >
                      <X className="h-3.5 w-3.5 mr-1" />
                      Disable Access
                    </Button>
                  </>
                )}
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => void fetchData(true)}
                  className="h-8 text-xs"
                >
                  <RefreshCw className="h-3.5 w-3.5 mr-1" />
                  Refresh
                </Button>
                {activeTab === "hierarchy" && (
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => {
                      setHierarchyMode("all_subjects");
                      setSelectedExam(null);
                    }}
                    className="h-8 text-xs"
                  >
                    <Layers className="h-3.5 w-3.5 mr-1" />
                    All Curriculum Subjects
                  </Button>
                )}
              </div>
            </div>
          </Card>

          {loading ? (
            <TableSkeleton columns={6} rows={6} showHeader />
          ) : error ? (
            <DataErrorState message={error} />
          ) : filteredExamNotifications.length === 0 ? (
            <EmptyState
              title="No exam notifications found"
              description="No internal exam notifications match your filter."
            />
          ) : (
            <div className="overflow-x-auto rounded-xl border border-border bg-white shadow-xs">
              <table className="w-full text-left text-sm text-slate-700">
                <thead className="bg-slate-50 text-xs font-semibold uppercase text-slate-500 border-b border-border">
                  <tr>
                    <th className="px-4 py-3">Exam Notification</th>
                    <th className="px-4 py-3">College / Course / Branches</th>
                    <th className="px-4 py-3">Term & Batch</th>
                    <th className="px-4 py-3">Exam Dates</th>
                    <th className="px-4 py-3">Upload Access</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {filteredExamNotifications.map((exam) => {
                    const summary = exam.accessSummary;
                    const winStatus = exam.windowStatus || (summary.isAnyAccessEnabled ? "open" : "not_configured");
                    const accessLabel =
                      winStatus === "open"
                        ? exam.daysRemaining != null
                          ? `Auto-Open · ${exam.daysRemaining}d left`
                          : "Auto-Open (Period)"
                        : winStatus === "closed"
                        ? exam.daysClosedAgo != null
                          ? `Closed · ${exam.daysClosedAgo}d ago`
                          : "Closed"
                        : winStatus === "upcoming"
                        ? `Upcoming · in ${exam.daysRemaining ?? "?"}d`
                        : "Days Not Configured";
                    return (
                      <tr key={exam.id} className="hover:bg-slate-50/70 transition">
                        <td className="px-4 py-3">
                          <div className="font-semibold text-navy-900">{exam.name}</div>
                          <div className="flex items-center gap-1.5 mt-1 flex-wrap">
                            <span className="rounded bg-indigo-50 px-1.5 py-0.5 text-[10px] font-bold uppercase text-indigo-700 border border-indigo-200">
                              {exam.examCategory}
                            </span>
                            <span
                              className={`rounded px-1.5 py-0.5 text-[10px] font-bold uppercase border ${
                                exam.status === "published"
                                  ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                                  : exam.status === "approved"
                                  ? "bg-blue-50 text-blue-700 border-blue-200"
                                  : "bg-amber-50 text-amber-700 border-amber-200"
                              }`}
                            >
                              {exam.status}
                            </span>
                            {exam.regulationCode && (
                              <span className="rounded bg-purple-50 px-1.5 py-0.5 text-[10px] font-bold text-purple-700 border border-purple-200">
                                {exam.regulationCode}
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <div className="font-medium text-slate-900 text-xs">{exam.college || "—"}</div>
                          <div className="text-xs font-semibold text-brand-700 mt-0.5">{exam.course || "—"}</div>
                          <div className="text-[11px] text-slate-500 mt-0.5 max-w-xs truncate" title={exam.branch || ""}>
                            {exam.branch || "All Branches"}
                          </div>
                        </td>
                        <td className="px-4 py-3 text-xs">
                          <div className="flex items-center gap-1 flex-wrap">
                            <span className="rounded bg-slate-100 px-1.5 py-0.5 font-semibold text-slate-700">
                              Year {exam.yearOfStudy ?? "-"} · Sem {exam.semester ?? "-"}
                            </span>
                            {exam.batch && (
                              <span className="rounded bg-brand-50 px-1.5 py-0.5 font-semibold text-brand-700 border border-brand-200">
                                Batch {exam.batch}
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="px-4 py-3 text-xs text-slate-600">
                          {exam.id < 0 && exam.components && exam.components.length > 0 ? (
                            <div className="space-y-1">
                              {exam.components.map((comp) => {
                                const cw = exam.componentWindows?.[comp.code];
                                return (
                                  <div key={comp.code} className="flex items-center gap-1.5 text-[11px]">
                                    <span className="font-semibold text-slate-700 min-w-[90px]">{comp.name}:</span>
                                    <span
                                      className="text-slate-600"
                                      title={cw?.endDate ? undefined : "To Be Decided — End date not set yet"}
                                    >
                                      {cw?.endDate ? (
                                        `${cw.startDate ? `${isoToDisplay(cw.startDate)} – ` : "End: "}${isoToDisplay(cw.endDate)}`
                                      ) : (
                                        <span className="cursor-help underline decoration-dotted text-slate-400">TBD</span>
                                      )}
                                    </span>
                                  </div>
                                );
                              })}
                            </div>
                          ) : (
                            <>
                              <div className="flex items-center gap-1.5">
                                <Calendar className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                                <div className="space-y-0.5">
                                  <div>
                                    <span className="text-slate-400 font-medium">From: </span>
                                    <span
                                      className="font-semibold text-slate-800"
                                      title={exam.examinationStartDate ? undefined : "To Be Decided — Date not configured yet"}
                                    >
                                      {exam.examinationStartDate ? (
                                        isoToDisplay(exam.examinationStartDate)
                                      ) : (
                                        <span className="cursor-help underline decoration-dotted text-slate-400">TBD</span>
                                      )}
                                    </span>
                                  </div>
                                  <div>
                                    <span className="text-slate-400 font-medium">End: </span>
                                    <span
                                      className="font-semibold text-slate-800"
                                      title={exam.examinationEndDate ? undefined : "To Be Decided — End date not set yet"}
                                    >
                                      {exam.examinationEndDate ? (
                                        isoToDisplay(exam.examinationEndDate)
                                      ) : (
                                        <span className="cursor-help underline decoration-dotted text-slate-400">TBD</span>
                                      )}
                                    </span>
                                  </div>
                                </div>
                              </div>
                              {exam.applicationEndDate && exam.applicationEndDate !== exam.examinationEndDate && (
                                <div className="text-[11px] text-red-600 font-medium mt-0.5">
                                  Deadline: {isoToDisplay(exam.applicationEndDate)}
                                </div>
                              )}
                            </>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          <div className="space-y-1">
                            <span
                              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold border ${
                                winStatus === "open"
                                  ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                                  : winStatus === "closed"
                                  ? "bg-red-50 text-red-700 border-red-200"
                                  : winStatus === "upcoming"
                                  ? "bg-blue-50 text-blue-700 border-blue-200"
                                  : "bg-slate-100 text-slate-600 border-slate-200"
                              }`}
                            >
                              {accessLabel}
                            </span>
                            {exam.id > 0 && (exam.daysCount || exam.windowEndDate) && (
                              <div className="text-[11px] text-slate-500">
                                {exam.daysCount ? `${exam.daysCount} days` : "EMS window"}
                                {exam.windowStartDate && exam.windowEndDate
                                  ? ` (${isoToDisplay(exam.windowStartDate)} – ${isoToDisplay(exam.windowEndDate)})`
                                  : ""}
                              </div>
                            )}
                            {winStatus === "closed" && (exam.pendingCount ?? 0) > 0 && (
                              <div className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-700">
                                <AlertTriangle className="h-3 w-3 shrink-0" />
                                {exam.pendingCount} pending
                              </div>
                            )}
                          </div>
                        </td>
                        <td className="px-4 py-3 text-right">
                          <div className="inline-flex items-center gap-1.5 justify-end">
                            {canEdit && exam.id < 0 && (
                              <Button
                                size="sm"
                                variant="secondary"
                                onClick={() => {
                                  const initCompWin: Record<string, { startDate: string; endDate: string }> = {};
                                  for (const comp of exam.components || []) {
                                    const existing = exam.componentWindows?.[comp.code];
                                    initCompWin[comp.code] = {
                                      startDate: existing?.startDate || "",
                                      endDate: existing?.endDate || "",
                                    };
                                  }
                                  setWindowModal({
                                    open: true,
                                    examId: exam.id,
                                    name: exam.name,
                                    startDate: exam.examinationStartDate || "",
                                    endDate: exam.examinationEndDate || exam.applicationEndDate || "",
                                    components: exam.components || [],
                                    componentWindows: initCompWin,
                                    saving: false,
                                  });
                                }}
                                className="h-7 px-2.5 text-xs text-indigo-700 border-indigo-200 hover:bg-indigo-50"
                              >
                                {exam.examinationEndDate ? "Edit Dates" : "Set End Date"}
                              </Button>
                            )}
                            {canEdit && exam.id > 0 && (
                              <Button
                                size="sm"
                                variant={winStatus === "open" ? "secondary" : "primary"}
                                onClick={() => {
                                  const defaultStart =
                                    exam.windowStartDate ||
                                    exam.examinationStartDate ||
                                    exam.publishedAt ||
                                    new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
                                  setExamWindowModal({
                                    open: true,
                                    examId: exam.id,
                                    name: exam.name,
                                    startDate: defaultStart,
                                    daysCount: exam.daysCount ? String(exam.daysCount) : "7",
                                    isEnabled: exam.isEnabled !== false,
                                    saving: false,
                                  });
                                }}
                                className="h-7 px-2.5 text-xs"
                              >
                                {winStatus === "closed"
                                  ? "Extend Days"
                                  : exam.daysCount
                                  ? `Edit (${exam.daysCount}d)`
                                  : "Set Days"}
                              </Button>
                            )}
                            <Button
                              size="sm"
                              variant="secondary"
                              onClick={() => {
                                setFilterBranchId("all");
                                setSearchQuery("");
                                setSelectedRowIds(new Set());
                                setSelectedExam(exam);
                              }}
                              className="h-7 px-2.5 text-xs font-semibold text-brand-700 border-brand-200 hover:bg-brand-50"
                            >
                              Manage Subjects
                              <ChevronRight className="h-3.5 w-3.5 ml-0.5" />
                            </Button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Tab Content 1b: Exam Drilldown or All Curriculum Subjects */}
      {(activeTab === "hierarchy" || activeTab === "assignments") && (hierarchyMode === "all_subjects" || selectedExam !== null) && (
        <div className="space-y-4">
          {selectedExam && (
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 bg-white px-4 py-3 rounded-xl border border-border shadow-2xs">
              <div className="flex items-center gap-2.5 flex-wrap">
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    setSelectedExam(null);
                    setFilterBranchId("all");
                    setSearchQuery("");
                    setSelectedRowIds(new Set());
                  }}
                  className="h-8 text-xs font-semibold text-slate-700 border-slate-300"
                >
                  <ArrowLeft className="h-3.5 w-3.5 mr-1" />
                  Back to Exams
                </Button>
                <div className="h-4 w-px bg-slate-200 hidden sm:block" />
                <span className="font-bold text-navy-900 text-sm sm:text-base">{selectedExam.name}</span>
                {selectedExam.regulationCode && (
                  <span className="rounded bg-purple-50 px-2 py-0.5 text-[11px] font-bold text-purple-700 border border-purple-200">
                    {selectedExam.regulationCode}
                  </span>
                )}
                <span className="font-semibold text-xs text-brand-700 bg-brand-50 border border-brand-200 px-2 py-0.5 rounded">
                  {selectedExam.course} • Year {selectedExam.yearOfStudy ?? "-"}, Sem {selectedExam.semester ?? "-"}
                  {selectedExam.batch ? ` • Batch ${selectedExam.batch}` : ""}
                </span>
              </div>
              {canEdit && selectedExam.id > 0 && (
                <div className="flex items-center gap-2 shrink-0">
                  <Button
                    size="sm"
                    disabled={savingRule}
                    onClick={() => void handleExamAccessToggle(selectedExam, true)}
                    className="h-8 bg-green-600 hover:bg-green-700 text-white text-xs px-3"
                  >
                    <Check className="h-3.5 w-3.5 mr-1" />
                    Enable All for Exam
                  </Button>
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={savingRule}
                    onClick={() => void handleExamAccessToggle(selectedExam, false)}
                    className="h-8 text-red-700 border-red-300 hover:bg-red-50 text-xs px-3"
                  >
                    <X className="h-3.5 w-3.5 mr-1" />
                    Disable All for Exam
                  </Button>
                </div>
              )}
            </div>
          )}

          {/* SINGLE UNIFIED FILTER & SELECTION BAR */}
          <Card className="p-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              {/* Dropdown Filters & Search */}
              <div className="flex items-center gap-2 flex-1 min-w-0 flex-wrap">
                {!selectedExam && (
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => setHierarchyMode("exams")}
                    className="h-8 text-xs self-end"
                  >
                    <ArrowLeft className="h-3.5 w-3.5 mr-1" />
                    Exam Notifications
                  </Button>
                )}
                {!selectedExam && (
                  <>
                    <div className="w-full sm:w-44 shrink-0">
                  <label className="block text-[10px] font-bold text-slate-500 uppercase mb-0.5">
                    College
                  </label>
                  <select
                    className="w-full rounded-md border border-border bg-white h-8 px-2 text-xs outline-none focus:border-brand-600"
                    value={filterCollegeId}
                    onChange={(e) => {
                      setFilterCollegeId(e.target.value);
                      setFilterCourseId("all");
                      setFilterBranchId("all");
                      setFilterYear("all");
                      setFilterSemester("all");
                    }}
                  >
                    <option value="all">All Colleges</option>
                    {masters.colleges.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="w-full sm:w-32 shrink-0">
                  <label className="block text-[10px] font-bold text-slate-500 uppercase mb-0.5">
                    Course
                  </label>
                  <select
                    className="w-full rounded-md border border-border bg-white h-8 px-2 text-xs outline-none focus:border-brand-600"
                    value={filterCourseId}
                    onChange={(e) => {
                      setFilterCourseId(e.target.value);
                      setFilterBranchId("all");
                      setFilterYear("all");
                      setFilterSemester("all");
                    }}
                  >
                    <option value="all">All Courses</option>
                    {availableCourses.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="w-full sm:w-28 shrink-0">
                  <label className="block text-[10px] font-bold text-slate-500 uppercase mb-0.5">
                    Year
                  </label>
                  <select
                    className="w-full rounded-md border border-border bg-white h-8 px-2 text-xs outline-none focus:border-brand-600"
                    value={filterYear}
                    onChange={(e) => {
                      setFilterYear(e.target.value);
                      setFilterSemester("all");
                    }}
                  >
                    <option value="all">All Years</option>
                    {availableYears.map((y) => (
                      <option key={y} value={y}>
                        Year {y}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="w-full sm:w-28 shrink-0">
                  <label className="block text-[10px] font-bold text-slate-500 uppercase mb-0.5">
                    Sem
                  </label>
                  <select
                    className="w-full rounded-md border border-border bg-white h-8 px-2 text-xs outline-none focus:border-brand-600"
                    value={filterSemester}
                    onChange={(e) => setFilterSemester(e.target.value)}
                  >
                    <option value="all">All Semesters</option>
                    {availableSemesters.map((s) => (
                      <option key={s} value={s}>
                        Sem {s}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="w-full sm:w-32 shrink-0">
                  <label className="block text-[10px] font-bold text-slate-500 uppercase mb-0.5">
                    Regulation
                  </label>
                  <select
                    className="w-full rounded-md border border-border bg-white h-8 px-2 text-xs outline-none focus:border-brand-600 font-medium"
                    value={filterRegulationId}
                    onChange={(e) => setFilterRegulationId(e.target.value)}
                  >
                    <option value="auto">
                      {activeRegulation ? `Auto (${activeRegulation.code})` : "Auto (Students)"}
                    </option>
                    <option value="all">All Regulations</option>
                    {availableRegulations.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.code} {activeRegulation?.id === r.id ? "• Active" : ""}
                      </option>
                    ))}
                  </select>
                </div>
                  </>
                )}

                <div className="w-full sm:w-40 shrink-0">
                  <label className="block text-[10px] font-bold text-slate-500 uppercase mb-0.5">
                    Branch
                  </label>
                  <select
                    className="w-full rounded-md border border-border bg-white h-8 px-2 text-xs outline-none focus:border-brand-600"
                    value={filterBranchId}
                    onChange={(e) => {
                      setFilterBranchId(e.target.value);
                      setFilterYear("all");
                      setFilterSemester("all");
                    }}
                  >
                    <option value="all">All Branches</option>
                    {availableBranches.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="w-full sm:flex-1 sm:min-w-[130px] sm:max-w-[200px]">
                  <label className="block text-[10px] font-bold text-slate-500 uppercase mb-0.5">
                    Search
                  </label>
                  <input
                    type="text"
                    placeholder="Subject, faculty..."
                    className="w-full rounded-md border border-border bg-white h-8 px-2.5 text-xs outline-none focus:border-brand-600"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                  />
                </div>

                {(filterCollegeId !== "all" ||
                  filterCourseId !== "all" ||
                  filterBranchId !== "all" ||
                  filterYear !== "all" ||
                  filterSemester !== "all" ||
                  filterRegulationId !== "auto" ||
                  searchQuery) && (
                    <button
                      type="button"
                      onClick={() => {
                        setFilterCollegeId("all");
                        setFilterCourseId("all");
                        setFilterBranchId("all");
                        setFilterYear("all");
                        setFilterSemester("all");
                        setFilterRegulationId("auto");
                        setSearchQuery("");
                      }}
                      className="text-[11px] text-slate-500 hover:text-brand-600 underline whitespace-nowrap self-end pb-1.5"
                    >
                      Reset
                    </button>
                  )}
              </div>

              {/* Action Controls */}
              {canEdit && (!selectedExam || selectedExam.id > 0) && (
                <div className="flex items-center gap-1.5 shrink-0 pt-1 sm:pt-4 border-t sm:border-t-0 sm:border-l border-border sm:pl-2.5">
                  <select
                    className="h-8 rounded border border-border bg-slate-50 px-2 text-xs font-semibold text-slate-800 outline-none focus:border-brand-600 cursor-pointer"
                    value={quickLevel}
                    onChange={(e) => setQuickLevel(e.target.value as "college" | "course" | "branch")}
                  >
                    <option value="branch">
                      Branch Level
                    </option>
                    <option value="course">
                      Course Level
                    </option>
                    <option value="college">
                      College Level
                    </option>
                  </select>
                  <Button
                    size="sm"
                    disabled={savingRule}
                    onClick={() => void handleQuickSaveAccess(true)}
                    className="h-8 bg-green-600 hover:bg-green-700 text-white text-xs px-2.5 whitespace-nowrap cursor-pointer"
                  >
                    <Check className="h-3.5 w-3.5 mr-1" />
                    Enable Access
                  </Button>
                  <Button
                    size="sm"
                    disabled={savingRule}
                    variant="secondary"
                    onClick={() => void handleQuickSaveAccess(false)}
                    className="h-8 text-red-700 border-red-300 hover:bg-red-50 text-xs px-2.5 whitespace-nowrap cursor-pointer"
                  >
                    <X className="h-3.5 w-3.5 mr-1" />
                    Disable Access
                  </Button>
                </div>
              )}
            </div>
          </Card>

          {/* Table */}
          {loading ? (
            <TableSkeleton columns={6} rows={6} showHeader />
          ) : error ? (
            <DataErrorState message={error} />
          ) : filteredHierarchy.length === 0 ? (
            <EmptyState title="No subjects found" description="No academic subjects found for the selected filters." />
          ) : (
            <div className="space-y-2">
              {/* Bulk Actions Banner */}
              {selectedRowIds.size > 0 && canEdit && (
                <div className="flex flex-wrap items-center justify-between bg-brand-50 border border-brand-200 rounded-lg p-2.5 px-4 text-xs mb-3 shadow-xs">
                  <div className="font-semibold text-brand-900">
                    {selectedRowIds.size} subject row(s) selected
                  </div>
                  <div className="flex items-center gap-2">
                    <Button
                      size="sm"
                      disabled={savingRule}
                      onClick={() => void handleBulkAccess(true)}
                      className="h-8 bg-green-600 hover:bg-green-700 text-white text-xs px-3"
                    >
                      <Check className="h-3.5 w-3.5 mr-1" />
                      Enable Access for Selected ({selectedRowIds.size})
                    </Button>
                    <Button
                      size="sm"
                      disabled={savingRule}
                      variant="secondary"
                      onClick={() => void handleBulkAccess(false)}
                      className="h-8 text-red-700 border-red-300 hover:bg-red-50 text-xs px-3"
                    >
                      <X className="h-3.5 w-3.5 mr-1" />
                      Disable Access for Selected ({selectedRowIds.size})
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => setSelectedRowIds(new Set())}
                      className="h-8 text-slate-600 text-xs"
                    >
                      Clear Selection
                    </Button>
                  </div>
                </div>
              )}

              {selectedExam && selectedExam.id < 0 ? (
                <div className="space-y-4">
                  {Array.from(
                    filteredHierarchy.reduce((acc, item) => {
                      const gKey = `${item.collegeId}:${item.courseId}:${item.branchId}:${item.year ?? ""}:${item.semester ?? ""}`;
                      if (!acc.has(gKey)) {
                        acc.set(gKey, {
                          key: gKey,
                          collegeName: item.collegeName,
                          courseName: item.courseName,
                          branchName: item.branchName,
                          year: item.year,
                          semester: item.semester,
                          regulationCode: item.regulationCode,
                          items: [] as HierarchyItem[],
                        });
                      }
                      acc.get(gKey)!.items.push(item);
                      return acc;
                    }, new Map<string, { key: string; collegeName: string; courseName: string; branchName: string; year: number | null; semester: number | null; regulationCode?: string | null; items: HierarchyItem[] }>()),
                  ).map(([, group]) => {
                    const groupSections = Array.from(
                      new Set(
                        group.items.flatMap((it) =>
                          it.assignedFaculty.flatMap((f) => f.sections || []),
                        ),
                      ),
                    ).sort();
                    const activeSecRaw =
                      groupSections.length > 0
                        ? selectedGroupSection[group.key] &&
                          (selectedGroupSection[group.key] === "ALL" ||
                            groupSections.includes(selectedGroupSection[group.key]))
                          ? selectedGroupSection[group.key]
                          : "ALL"
                        : "ALL";
                    const activeSec = activeSecRaw === "ALL" ? "" : activeSecRaw;
                    const sectionFilteredItems = activeSec
                      ? group.items.filter((it) => {
                          const hasAnySec = it.assignedFaculty.some((f) => (f.sections || []).length > 0);
                          if (!hasAnySec) return true;
                          return it.assignedFaculty.some((f) => (f.sections || []).includes(activeSec));
                        })
                      : group.items;

                    return (
                    <div
                      key={group.key}
                      className="overflow-hidden rounded-xl border border-border bg-white shadow-xs"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 bg-gradient-to-r from-navy-900 to-brand-800 px-4 py-3 text-white">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-sm sm:text-base font-bold tracking-tight text-white">
                            {group.courseName} • {group.branchName}
                          </span>
                          <span className="text-xs text-slate-200">({group.collegeName})</span>
                          {group.year != null && (
                            <span className="inline-flex items-center rounded bg-white/15 px-2 py-0.5 text-[11px] font-semibold text-white border border-white/25">
                              Year {group.year}
                            </span>
                          )}
                          {group.semester != null && (
                            <span className="inline-flex items-center rounded bg-white/15 px-2 py-0.5 text-[11px] font-semibold text-white border border-white/25">
                              Sem {group.semester}
                            </span>
                          )}
                          {group.regulationCode && (
                            <span className="inline-flex items-center rounded bg-amber-400/20 px-2 py-0.5 text-[11px] font-bold text-amber-100 border border-amber-300/40">
                              {group.regulationCode}
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-2 flex-wrap">
                          {groupSections.length > 0 && (
                            <div className="flex items-center gap-1 rounded-lg bg-white/10 p-0.5 border border-white/20">
                              <button
                                type="button"
                                onClick={() =>
                                  setSelectedGroupSection((prev) => ({ ...prev, [group.key]: "ALL" }))
                                }
                                className={`px-2.5 py-1 rounded-md text-xs font-bold transition ${
                                  activeSecRaw === "ALL"
                                    ? "bg-white text-navy-900 shadow-xs"
                                    : "text-white/80 hover:text-white hover:bg-white/10"
                                }`}
                              >
                                All Sections
                              </button>
                              {groupSections.map((sec) => {
                                const isActiveSec = activeSecRaw === sec;
                                return (
                                  <button
                                    key={sec}
                                    type="button"
                                    onClick={() =>
                                      setSelectedGroupSection((prev) => ({ ...prev, [group.key]: sec }))
                                    }
                                    className={`px-2.5 py-1 rounded-md text-xs font-bold transition ${
                                      isActiveSec
                                        ? "bg-white text-navy-900 shadow-xs"
                                        : "text-white/80 hover:text-white hover:bg-white/10"
                                    }`}
                                  >
                                    Sec {sec}
                                  </button>
                                );
                              })}
                            </div>
                          )}
                          <span className="rounded-full bg-white/15 px-2.5 py-0.5 text-xs font-semibold text-white border border-white/20">
                            {sectionFilteredItems.length} Subject{sectionFilteredItems.length === 1 ? "" : "s"}
                          </span>
                        </div>
                      </div>

                      <div className="overflow-x-auto">
                        <table className="w-full text-left text-sm text-slate-700">
                          <thead className="bg-slate-50/60 text-xs font-semibold uppercase text-slate-500 border-b border-border">
                            <tr>
                              <th className="px-4 py-2.5 min-w-[240px]">Subject & Code</th>
                              <th className="px-4 py-2.5 min-w-[260px]">
                                Assigned Faculty {activeSec ? `(Sec ${activeSec})` : ""}
                              </th>
                              <th className="px-4 py-2.5 min-w-[220px]">
                                Component End Dates {activeSec ? `(Sec ${activeSec})` : ""}
                              </th>
                              <th className="px-4 py-2.5 text-right w-36">Actions</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-border">
                            {sectionFilteredItems.map((item, idx) => {
                              const comps = item.assignmentComponents || selectedExam.components || [];
                              const effectiveItemWindows =
                                (activeSec && item.assignmentSectionWindows?.[activeSec]) ||
                                item.assignmentComponentWindows;
                              const hasSecSubOverride = Boolean(
                                activeSec && item.assignmentSectionWindows?.[activeSec],
                              );
                              const visibleFaculty = activeSec
                                ? item.assignedFaculty.filter(
                                    (f) => (f.sections || []).length === 0 || (f.sections || []).includes(activeSec),
                                  )
                                : item.assignedFaculty;
                              return (
                                <tr key={`${getItemKey(item)}-${idx}`} className="hover:bg-slate-50/70 transition">
                                  <td className="px-4 py-3 align-top">
                                    <div className="font-semibold text-navy-900">{item.subjectName}</div>
                                    <div className="text-xs font-mono text-slate-500 mt-0.5">
                                      {item.subjectCode} ({item.subjectType || "Theory"})
                                    </div>
                                    {(hasSecSubOverride || item.hasSubjectDateOverride) && (
                                      <span className="inline-block mt-1 rounded bg-indigo-50 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-700 border border-indigo-200">
                                        {hasSecSubOverride ? `Sec ${activeSec} Override` : "Subject Override"}
                                      </span>
                                    )}
                                  </td>

                                  <td className="px-4 py-3 align-top">
                                    {visibleFaculty.length > 0 ? (
                                      <div className="space-y-1.5">
                                        {visibleFaculty.map((f) => {
                                          const hasSecFacOverride = Boolean(
                                            activeSec && f.sectionWindows?.[activeSec],
                                          );
                                          return (
                                          <div
                                            key={f.staffLinkId}
                                            className="flex items-center justify-between text-xs gap-2 py-1 border-b border-slate-100 last:border-0"
                                          >
                                            <div className="flex items-center gap-1.5 flex-wrap">
                                              <span className="font-medium text-slate-800">{f.displayName}</span>
                                              {f.employeeCode && (
                                                <span className="text-slate-400 font-mono">({f.employeeCode})</span>
                                              )}
                                            </div>
                                            {canEdit ? (
                                              <button
                                                type="button"
                                                onClick={() => {
                                                  const initCompWin: Record<string, { startDate: string; endDate: string }> = {};
                                                  for (const comp of comps) {
                                                    const ex =
                                                      (activeSec && f.sectionWindows?.[activeSec]?.[comp.code]) ||
                                                      f.componentWindows?.[comp.code] ||
                                                      effectiveItemWindows?.[comp.code];
                                                    initCompWin[comp.code] = {
                                                      startDate: "",
                                                      endDate: ex?.endDate || "",
                                                    };
                                                  }
                                                  setWindowModal({
                                                    open: true,
                                                    examId: selectedExam.id,
                                                    branchId: item.branchId,
                                                    subjectId: item.subjectId,
                                                    facultyStaffLinkId: f.staffLinkId,
                                                    sectionName: activeSec || null,
                                                    name: `${item.subjectCode}${activeSec ? ` (Sec ${activeSec})` : ""} · ${f.displayName}`,
                                                    startDate: "",
                                                    endDate: "",
                                                    components: comps,
                                                    componentWindows: initCompWin,
                                                    saving: false,
                                                  });
                                                }}
                                                className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px] font-semibold border transition shrink-0 ${
                                                  hasSecFacOverride || f.hasFacultyDateOverride
                                                    ? "bg-indigo-100 text-indigo-800 border-indigo-300 hover:bg-indigo-200"
                                                    : "bg-white text-slate-600 border-slate-300 hover:bg-slate-50"
                                                }`}
                                              >
                                                <Calendar className="h-3 w-3" />
                                                {hasSecFacOverride || f.hasFacultyDateOverride ? "Custom Dates" : "Edit Date"}
                                              </button>
                                            ) : (
                                              <span className="text-[11px] text-slate-500">
                                                {hasSecFacOverride || f.hasFacultyDateOverride ? "Custom Dates" : "Default"}
                                              </span>
                                            )}
                                          </div>
                                          );
                                        })}
                                      </div>
                                    ) : (
                                      <span className="text-xs text-slate-400 italic">No faculty assigned</span>
                                    )}
                                  </td>

                                  <td className="px-4 py-3 align-top">
                                    <div className="divide-y divide-slate-100 rounded-md border border-slate-200/80 bg-slate-50/40">
                                      {comps.map((comp) => {
                                        const cw = effectiveItemWindows?.[comp.code];
                                        return (
                                          <div
                                            key={comp.code}
                                            className="flex items-center justify-between gap-3 px-2.5 py-1 text-[11px]"
                                          >
                                            <span className="font-medium text-slate-700">{comp.name}</span>
                                            <span
                                              title={cw?.endDate ? undefined : "To Be Decided — Click Set End Date to configure"}
                                              className={`font-semibold ${
                                                cw?.endDate
                                                  ? "text-emerald-700"
                                                  : "text-slate-400 cursor-help underline decoration-dotted"
                                              }`}
                                            >
                                              {cw?.endDate ? isoToDisplay(cw.endDate) : "TBD"}
                                            </span>
                                          </div>
                                        );
                                      })}
                                    </div>
                                  </td>

                                  <td className="px-4 py-3 align-top text-right">
                                    {canEdit ? (
                                      <Button
                                        size="sm"
                                        variant="secondary"
                                        onClick={() => {
                                          const initCompWin: Record<string, { startDate: string; endDate: string }> = {};
                                          for (const comp of comps) {
                                            const ex = effectiveItemWindows?.[comp.code];
                                            initCompWin[comp.code] = {
                                              startDate: "",
                                              endDate: ex?.endDate || "",
                                            };
                                          }
                                          setWindowModal({
                                            open: true,
                                            examId: selectedExam.id,
                                            branchId: item.branchId,
                                            subjectId: item.subjectId,
                                            facultyStaffLinkId: null,
                                            sectionName: activeSec || null,
                                            name: `${item.subjectName} (${item.subjectCode})${activeSec ? ` · Sec ${activeSec}` : ""}`,
                                            startDate: "",
                                            endDate: "",
                                            components: comps,
                                            componentWindows: initCompWin,
                                            saving: false,
                                          });
                                        }}
                                        className="h-8 px-3 text-xs font-semibold text-indigo-700 border-indigo-200 hover:bg-indigo-50 whitespace-nowrap"
                                      >
                                        <Calendar className="h-3.5 w-3.5 mr-1" />
                                        {hasSecSubOverride || item.hasSubjectDateOverride ? "Edit End Date" : "Set End Date"}
                                      </Button>
                                    ) : (
                                      <span className="text-xs text-slate-400">View Only</span>
                                    )}
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    </div>
                    );
                  })}
                </div>
              ) : (
              <div className="overflow-x-auto rounded-xl border border-border bg-white shadow-xs">
                <table className="w-full text-left text-sm text-slate-700">
                  <thead className="bg-slate-50 text-xs font-semibold uppercase text-slate-500 border-b border-border">
                    <tr>
                      {(!selectedExam || selectedExam.id > 0) && (
                        <th className="px-3 py-3 w-10 text-center">
                          <input
                            type="checkbox"
                            className="h-4 w-4 rounded border-border text-brand-600 focus:ring-brand-500 cursor-pointer"
                            checked={
                              filteredHierarchy.length > 0 &&
                              selectedRowIds.size === filteredHierarchy.length
                            }
                            onChange={toggleSelectAll}
                          />
                        </th>
                      )}
                      <th className="px-4 py-3">College / Course / Branch</th>
                      <th className="px-4 py-3">Subject & Code</th>
                      <th className="px-4 py-3">Assigned Faculty</th>
                      <th className="px-4 py-3">
                        {selectedExam && selectedExam.id < 0 ? "Component End Dates" : "Internal Marks Upload Access"}
                      </th>
                      <th className="px-4 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {filteredHierarchy.map((item, idx) => {
                      const itemKey = getItemKey(item);
                      const isRowSelected = selectedRowIds.has(itemKey);
                      return (
                        <tr
                          key={`${itemKey}-${idx}`}
                          className={`hover:bg-slate-50/80 transition ${isRowSelected ? "bg-brand-50/40" : ""
                            }`}
                        >
                          {(!selectedExam || selectedExam.id > 0) && (
                            <td className="px-3 py-3 align-top text-center">
                              <input
                                type="checkbox"
                                className="h-4 w-4 rounded border-border text-brand-600 focus:ring-brand-500 cursor-pointer mt-1"
                                checked={isRowSelected}
                                onChange={() => toggleSelectRow(itemKey)}
                              />
                            </td>
                          )}

                          <td className="px-4 py-3 align-top">
                            <div className="font-semibold text-navy-900">{item.collegeName}</div>
                            <div className="text-xs text-slate-500">
                              {item.courseName} • {item.branchName}
                            </div>
                            {(item.year != null || item.semester != null || item.regulationCode) && (
                              <div className="mt-1 flex items-center gap-1.5 flex-wrap">
                                {item.year != null ? (
                                  <span className="inline-flex items-center rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-700 border border-slate-200">
                                    Year {item.year}
                                  </span>
                                ) : null}
                                {item.semester != null ? (
                                  <span className="inline-flex items-center rounded bg-brand-50 px-1.5 py-0.5 text-[10px] font-semibold text-brand-700 border border-brand-200">
                                    Sem {item.semester}
                                  </span>
                                ) : null}
                                {item.regulationCode ? (
                                  <span className="inline-flex items-center rounded bg-purple-50 px-1.5 py-0.5 text-[10px] font-bold text-purple-700 border border-purple-200">
                                    {item.regulationCode}
                                  </span>
                                ) : null}
                              </div>
                            )}
                          </td>

                          <td className="px-4 py-3 align-top">
                            <div className="font-medium text-slate-900">{item.subjectName}</div>
                            <div className="text-xs font-mono text-slate-500 flex items-center gap-1.5 flex-wrap mt-0.5">
                              <span>{item.subjectCode} ({item.subjectType || "Theory"})</span>
                              {item.regulationCode && (
                                <span className="inline-flex items-center rounded bg-purple-100 text-purple-800 font-sans px-1.5 py-0.2 text-[10px] font-bold">
                                  {item.regulationCode}
                                </span>
                              )}
                            </div>
                          </td>

                          <td className="px-4 py-3 align-top">
                            {item.assignedFaculty.length > 0 ? (
                              <div className="space-y-1.5">
                                {item.assignedFaculty.map((f) => (
                                  <div
                                    key={f.staffLinkId}
                                    className="flex items-center justify-between text-xs gap-3 py-1 border-b border-slate-100 last:border-0"
                                  >
                                    <div>
                                      <span className="font-medium text-slate-800">{f.displayName}</span>
                                      {f.employeeCode ? (
                                        <span className="text-slate-400 font-mono ml-1">({f.employeeCode})</span>
                                      ) : null}
                                    </div>
                                    {selectedExam && selectedExam.id < 0 ? (
                                      canEdit ? (
                                        <button
                                          type="button"
                                          onClick={() => {
                                            const comps = item.assignmentComponents || selectedExam.components || [];
                                            const initCompWin: Record<string, { startDate: string; endDate: string }> = {};
                                            for (const comp of comps) {
                                              const ex = f.componentWindows?.[comp.code] ?? item.assignmentComponentWindows?.[comp.code];
                                              initCompWin[comp.code] = {
                                                startDate: "",
                                                endDate: ex?.endDate || "",
                                              };
                                            }
                                            setWindowModal({
                                              open: true,
                                              examId: selectedExam.id,
                                              branchId: item.branchId,
                                              subjectId: item.subjectId,
                                              facultyStaffLinkId: f.staffLinkId,
                                              name: `${item.subjectCode} · ${f.displayName}`,
                                              startDate: "",
                                              endDate: "",
                                              components: comps,
                                              componentWindows: initCompWin,
                                              saving: false,
                                            });
                                          }}
                                          className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px] font-semibold border transition ${
                                            f.hasFacultyDateOverride
                                              ? "bg-indigo-100 text-indigo-800 border-indigo-300 hover:bg-indigo-200"
                                              : "bg-white text-slate-600 border-slate-300 hover:bg-slate-50"
                                          }`}
                                        >
                                          <Calendar className="h-3 w-3" />
                                          {f.hasFacultyDateOverride ? "Custom Dates" : "Edit Date"}
                                        </button>
                                      ) : (
                                        <span className="text-[11px] text-slate-500">
                                          {f.hasFacultyDateOverride ? "Custom Dates" : "Default"}
                                        </span>
                                      )
                                    ) : canEdit ? (
                                      f.accessStatus === "enabled" ? (
                                        <button
                                          type="button"
                                          disabled={savingRule}
                                          onClick={() => void handleToggleIndividualFacultyAccess(item, f.staffLinkId, false)}
                                          className="inline-flex items-center rounded px-2.5 py-0.5 text-xs font-semibold bg-green-100 text-green-800 hover:bg-green-200 border border-green-300 transition"
                                        >
                                          Active
                                        </button>
                                      ) : (
                                        <button
                                          type="button"
                                          disabled={savingRule}
                                          onClick={() => void handleToggleIndividualFacultyAccess(item, f.staffLinkId, true)}
                                          className="inline-flex items-center rounded px-2.5 py-0.5 text-xs font-semibold bg-slate-100 text-slate-600 hover:bg-slate-200 border border-slate-300 transition"
                                        >
                                          Inactive
                                        </button>
                                      )
                                    ) : (
                                      <span
                                        className={`inline-flex items-center rounded px-2 py-0.5 text-xs font-semibold ${f.accessStatus === "enabled"
                                            ? "bg-green-100 text-green-800"
                                            : "bg-slate-100 text-slate-600"
                                          }`}
                                      >
                                        {f.accessStatus === "enabled" ? "Active" : "Inactive"}
                                      </span>
                                    )}
                                  </div>
                                ))}
                              </div>
                            ) : (
                              <span className="text-xs text-slate-400 italic">No faculty assigned</span>
                            )}
                          </td>

                          <td className="px-4 py-3 align-top">
                            {selectedExam && selectedExam.id < 0 ? (
                              <div className="space-y-0.5 text-[11px]">
                                {(item.assignmentComponents || selectedExam.components || []).map((comp) => {
                                  const cw = item.assignmentComponentWindows?.[comp.code];
                                  return (
                                    <div key={comp.code} className="flex items-center gap-1.5">
                                      <span className="font-semibold text-slate-600 min-w-[85px]">{comp.name}:</span>
                                      <span className="font-bold text-slate-800">
                                        {cw?.endDate ? isoToDisplay(cw.endDate) : "TBD"}
                                      </span>
                                    </div>
                                  );
                                })}
                                {item.hasSubjectDateOverride && (
                                  <span className="inline-block mt-0.5 rounded bg-indigo-50 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-700 border border-indigo-200">
                                    Subject Override
                                  </span>
                                )}
                              </div>
                            ) : item.groupAccessStatus === "enabled" ? (
                              <StatusBadge status="Active" />
                            ) : item.groupAccessStatus === "mixed" ? (
                              <StatusBadge status="Pending" />
                            ) : (
                              <StatusBadge status="Inactive" />
                            )}
                          </td>

                          <td className="px-4 py-3 align-top text-right">
                            {selectedExam && selectedExam.id < 0 ? (
                              canEdit ? (
                                <Button
                                  size="sm"
                                  variant="secondary"
                                  onClick={() => {
                                    const comps = item.assignmentComponents || selectedExam.components || [];
                                    const initCompWin: Record<string, { startDate: string; endDate: string }> = {};
                                    for (const comp of comps) {
                                      const ex = item.assignmentComponentWindows?.[comp.code];
                                      initCompWin[comp.code] = {
                                        startDate: "",
                                        endDate: ex?.endDate || "",
                                      };
                                    }
                                    setWindowModal({
                                      open: true,
                                      examId: selectedExam.id,
                                      branchId: item.branchId,
                                      subjectId: item.subjectId,
                                      facultyStaffLinkId: null,
                                      name: `${item.subjectName} (${item.subjectCode})`,
                                      startDate: "",
                                      endDate: "",
                                      components: comps,
                                      componentWindows: initCompWin,
                                      saving: false,
                                    });
                                  }}
                                  className="h-8 px-3 text-xs font-semibold text-indigo-700 border-indigo-200 hover:bg-indigo-50 whitespace-nowrap"
                                >
                                  <Calendar className="h-3.5 w-3.5 mr-1" />
                                  {item.hasSubjectDateOverride ? "Edit End Date" : "Set End Date"}
                                </Button>
                              ) : (
                                <span className="text-xs text-slate-400">View Only</span>
                              )
                            ) : canEdit ? (
                              <div className="flex flex-wrap items-center justify-end gap-1.5">
                                {item.groupAccessStatus === "enabled" ? (
                                  <Button
                                    size="sm"
                                    disabled={savingRule}
                                    variant="secondary"
                                    onClick={() => void handleToggleSubjectRowAccess(item, false)}
                                    className="h-8 text-red-700 border-red-300 hover:bg-red-50 text-xs px-3 font-semibold whitespace-nowrap"
                                  >
                                    Set Inactive
                                  </Button>
                                ) : item.groupAccessStatus === "disabled" ? (
                                  <Button
                                    size="sm"
                                    disabled={savingRule}
                                    onClick={() => void handleToggleSubjectRowAccess(item, true)}
                                    className="h-8 bg-green-600 hover:bg-green-700 text-white text-xs px-3 font-semibold whitespace-nowrap"
                                  >
                                    Set Active
                                  </Button>
                                ) : (
                                  <>
                                    <Button
                                      size="sm"
                                      disabled={savingRule}
                                      onClick={() => void handleToggleSubjectRowAccess(item, true)}
                                      className="h-8 bg-green-600 hover:bg-green-700 text-white text-xs px-2.5 font-semibold whitespace-nowrap"
                                    >
                                      Set Active
                                    </Button>
                                    <Button
                                      size="sm"
                                      disabled={savingRule}
                                      variant="secondary"
                                      onClick={() => void handleToggleSubjectRowAccess(item, false)}
                                      className="h-8 text-red-700 border-red-300 hover:bg-red-50 text-xs px-2.5 font-semibold whitespace-nowrap"
                                    >
                                      Set Inactive
                                    </Button>
                                  </>
                                )}
                              </div>
                            ) : (
                              <span className="text-xs text-slate-400">View Only</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Tab Content 3: Closed-Period Pendings & Warnings */}
      {activeTab === "rules" && (
        <div className="space-y-4">
          {closedPendingNotifications.length > 0 && (
            <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 flex items-start gap-3">
              <AlertTriangle className="h-5 w-5 text-amber-700 shrink-0 mt-0.5" />
              <div className="text-xs text-amber-900">
                <p className="font-bold text-sm">
                  Warning: {closedPendingNotifications.length} notification(s) closed with pending marks
                </p>
                <p className="mt-0.5">
                  Faculty automatic upload access has closed for these notifications, but some subjects have not been submitted yet. Review the pending subjects below or extend the days count if needed.
                </p>
              </div>
            </div>
          )}

          <Card className="p-4">
            <div className="mb-4 flex items-center justify-between">
              <div>
                <h3 className="text-base font-semibold text-navy-900">Closed-Period Pending Submissions</h3>
                <p className="text-xs text-slate-500">
                  Strictly tracks EMS notifications and assignment cycles whose days period has ended while subjects remain unsubmitted.
                </p>
              </div>
              <Button size="sm" onClick={() => void fetchData(true)}>Refresh</Button>
            </div>
            {loading ? (
              <TableSkeleton columns={6} rows={5} showHeader />
            ) : closedPendingNotifications.length === 0 ? (
              <EmptyState
                title="No closed-period pending warnings"
                description="All closed EMS notifications and assignment cycles have 0 pending subjects."
              />
            ) : (
              <div className="space-y-3">
                {closedPendingNotifications.map((notif) => {
                  const isExpanded = expandedClosedExamId === notif.id;
                  const pendingList = notif.pendingSubjects || [];
                  return (
                    <div key={notif.id} className="rounded-xl border border-amber-200 bg-white overflow-hidden">
                      <div className="p-4 flex flex-col md:flex-row md:items-center justify-between gap-3 bg-amber-50/40">
                        <div className="space-y-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0" />
                            <span className="font-bold text-sm text-navy-900">{notif.name}</span>
                            <span className="rounded bg-indigo-50 px-1.5 py-0.5 text-[10px] font-bold uppercase text-indigo-700 border border-indigo-200">
                              {notif.examCategory}
                            </span>
                            <span className="rounded bg-red-100 text-red-800 px-2 py-0.5 text-[10px] font-bold border border-red-200">
                              Closed {notif.daysClosedAgo != null ? `${notif.daysClosedAgo}d ago` : ""}
                            </span>
                          </div>
                          <div className="text-xs text-slate-600">
                            {notif.college || "College"} · {notif.course || "Course"}
                            {notif.yearOfStudy ? ` · Year ${notif.yearOfStudy}` : ""}
                            {notif.semester ? `, Sem ${notif.semester}` : ""}
                            {notif.batch ? ` · Batch ${notif.batch}` : ""}
                            {notif.windowEndDate ? ` · Ended ${isoToDisplay(notif.windowEndDate)}` : ""}
                          </div>
                        </div>
                        <div className="flex items-center gap-2 flex-wrap shrink-0">
                          <span className="rounded-full bg-amber-100 text-amber-900 border border-amber-300 px-2.5 py-0.5 text-xs font-bold">
                            {notif.pendingCount ?? pendingList.length} Pending / {notif.subjectCount ?? pendingList.length} Total
                          </span>
                          <Button
                            size="sm"
                            variant="secondary"
                            onClick={() => setExpandedClosedExamId(isExpanded ? null : notif.id)}
                            className="h-7 px-2.5 text-xs"
                          >
                            {isExpanded ? "Hide Pending List" : `View Pending (${pendingList.length})`}
                          </Button>
                          {canEdit && notif.id > 0 && (
                            <Button
                              size="sm"
                              onClick={() => {
                                const defaultStart =
                                  notif.windowStartDate ||
                                  notif.examinationStartDate ||
                                  notif.publishedAt ||
                                  new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
                                setExamWindowModal({
                                  open: true,
                                  examId: notif.id,
                                  name: notif.name,
                                  startDate: defaultStart,
                                  daysCount: notif.daysCount ? String(notif.daysCount + 3) : "7",
                                  isEnabled: true,
                                  saving: false,
                                });
                              }}
                              className="h-7 px-2.5 text-xs"
                            >
                              Extend Days
                            </Button>
                          )}
                        </div>
                      </div>
                      {isExpanded && pendingList.length > 0 && (
                        <div className="border-t border-amber-200 overflow-x-auto">
                          <table className="w-full text-left text-xs">
                            <thead className="bg-slate-50 text-[11px] font-semibold uppercase text-slate-500 border-b border-border">
                              <tr>
                                <th className="px-4 py-2">Branch</th>
                                <th className="px-4 py-2">Subject</th>
                                <th className="px-4 py-2">Assigned Faculty</th>
                                <th className="px-4 py-2">Status</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-border">
                              {pendingList.map((ps, idx) => (
                                <tr key={`${ps.branchName}-${ps.subjectCode}-${idx}`} className="hover:bg-slate-50">
                                  <td className="px-4 py-2 font-medium text-slate-700">{ps.branchName}</td>
                                  <td className="px-4 py-2">
                                    <span className="font-semibold text-navy-900">{ps.subjectName}</span>{" "}
                                    <span className="font-mono text-slate-400">({ps.subjectCode})</span>
                                  </td>
                                  <td className="px-4 py-2 text-slate-700">
                                    {ps.facultyNames.length > 0 ? ps.facultyNames.join(", ") : "Unassigned"}
                                  </td>
                                  <td className="px-4 py-2">
                                    <span className="rounded bg-amber-100 text-amber-800 px-2 py-0.5 text-[10px] font-bold uppercase">
                                      {ps.submissionStatus.replace(/_/g, " ")}
                                    </span>
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </Card>
        </div>
      )}

      {/* Tab Content 3: Configurable Approval Workflows (Fully Editable) */}
      {activeTab === "workflows" && (
        <Card className="p-4 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-3">
            <div>
              <h3 className="text-base font-semibold text-navy-900">Configurable Approval Workflow</h3>
              <p className="text-xs text-slate-500">
                Edit approval levels and role assignments for internal marks submission reviews.
              </p>
            </div>
            {canEdit && (
              <div className="flex items-center gap-2">
                <Button size="sm" variant="secondary" onClick={handleAddWorkflowLevel} className="h-8 text-xs">
                  <Plus className="h-3.5 w-3.5 mr-1" />
                  Add Level
                </Button>
                <Button
                  size="sm"
                  disabled={savingWorkflow}
                  onClick={() => void handleSaveWorkflowConfigs()}
                  className="h-8 bg-brand-600 hover:bg-brand-700 text-white text-xs px-3"
                >
                  <Check className="h-3.5 w-3.5 mr-1" />
                  {savingWorkflow ? "Saving..." : "Save Workflow"}
                </Button>
              </div>
            )}
          </div>

          <div className="space-y-3">
            {approvalLevels.map((lvl, idx) => (
              <div key={idx} className="flex flex-wrap items-center justify-between rounded-lg border border-border p-3.5 bg-slate-50 gap-3">
                <div className="flex items-center gap-3 flex-1 min-w-[280px]">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-brand-600 text-white font-bold text-sm">
                    {lvl.levelNumber}
                  </div>
                  <div className="flex-1">
                    <label className="block text-[10px] font-bold uppercase text-slate-500 mb-0.5">
                      Approver Role
                    </label>
                    <select
                      disabled={!canEdit}
                      value={lvl.approverRoleKey}
                      onChange={(e) => handleUpdateWorkflowLevel(idx, "approverRoleKey", e.target.value)}
                      className="w-full rounded border border-border bg-white h-8 px-2 text-xs font-semibold text-slate-800 outline-none focus:border-brand-600"
                    >
                      <option value="hod">HOD (Head of Department)</option>
                      <option value="principal">Principal / Vice Principal</option>
                      <option value="superadmin">Superadmin</option>
                      <option value="academic_incharge">Academic Incharge</option>
                      <option value="exam_cell">Exam Cell Controller</option>
                    </select>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {canEdit ? (
                    <button
                      type="button"
                      onClick={() => handleUpdateWorkflowLevel(idx, "isActive", !lvl.isActive)}
                      className={`inline-flex items-center rounded px-3 py-1 text-xs font-bold transition border ${lvl.isActive
                          ? "bg-green-100 text-green-800 border-green-300"
                          : "bg-slate-200 text-slate-600 border-slate-300"
                        }`}
                    >
                      {lvl.isActive ? "Active" : "Inactive"}
                    </button>
                  ) : (
                    <StatusBadge status={lvl.isActive ? "Active" : "Inactive"} />
                  )}
                  {canEdit && approvalLevels.length > 1 && (
                    <button
                      type="button"
                      onClick={() => handleRemoveWorkflowLevel(idx)}
                      className="p-1.5 text-red-600 hover:bg-red-100 rounded transition"
                      title="Remove Level"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}

      {/* Tab Content 4: Audit Logs */}
      {activeTab === "audit" && (
        <Card className="p-4">
          <h3 className="text-base font-semibold text-navy-900 mb-3">Internal Marks Module Audit Log</h3>
          {loading ? (
            <TableSkeleton columns={6} rows={5} showHeader />
          ) : auditLogs.length === 0 ? (
            <EmptyState title="No audit entries yet" description="All permission changes and marks operations are recorded here." />
          ) : (
            <div className="overflow-x-auto rounded-lg border border-border">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 font-semibold text-slate-500 uppercase border-b border-border">
                  <tr>
                    <th className="px-3 py-2">ID</th>
                    <th className="px-3 py-2">Timestamp</th>
                    <th className="px-3 py-2">User</th>
                    <th className="px-3 py-2">Action</th>
                    <th className="px-3 py-2">Entity</th>
                    <th className="px-3 py-2">Details</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {auditLogs.map((log) => (
                    <tr key={log.id} className="hover:bg-slate-50">
                      <td className="px-3 py-2 font-mono">#{log.id}</td>
                      <td className="px-3 py-2 text-slate-500">{log.createdAt}</td>
                      <td className="px-3 py-2 font-medium text-slate-800">{log.actorName}</td>
                      <td className="px-3 py-2 font-semibold text-brand-700">{log.action}</td>
                      <td className="px-3 py-2 text-slate-600">{log.entityType} #{log.entityId || "—"}</td>
                      <td className="px-3 py-2 font-mono text-[11px] text-slate-500">
                        {log.details ? JSON.stringify(log.details) : "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}

      {/* Configure Access Modal with Interactive Selections */}
      {modalState.open && (
        <Modal
          title="Configure Internal Marks Access Selection"
          onClose={() => setModalState((prev) => ({ ...prev, open: false }))}
        >
          <div className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 uppercase mb-1">
                1. Select Access Hierarchy Level
              </label>
              <select
                className="w-full rounded-md border border-border bg-white p-2.5 text-sm font-semibold text-brand-900 outline-none focus:border-brand-600"
                value={modalState.level}
                onChange={(e) =>
                  setModalState((prev) => ({
                    ...prev,
                    level: e.target.value as "college" | "course" | "branch" | "individual",
                  }))
                }
              >
                <option value="college">Level 1 — College Level (Access for faculty across selected college)</option>
                <option value="course">Level 2 — Course Level (Access for faculty belonging to a course)</option>
                <option value="branch">Level 3 — Branch Level (Access for faculty belonging to a branch)</option>
                <option value="individual">Level 4 — Individual Subject & Faculty Level (Specific subject/faculty)</option>
              </select>
            </div>

            {/* Selection 1: College */}
            <div>
              <label className="block text-xs font-semibold text-slate-700 uppercase mb-1">
                2. Select College
              </label>
              <select
                className="w-full rounded-md border border-border bg-white p-2 text-sm outline-none focus:border-brand-600"
                value={modalState.selectedCollegeId ?? ""}
                onChange={(e) => {
                  const val = e.target.value ? Number(e.target.value) : null;
                  setModalState((prev) => ({
                    ...prev,
                    selectedCollegeId: val,
                    selectedCourseId: null,
                    selectedBranchId: null,
                  }));
                }}
              >
                <option value="">-- Select College --</option>
                {masters.colleges.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>

            {/* Selection 2: Course (Required for Level 2, 3, 4) */}
            {(modalState.level === "course" || modalState.level === "branch" || modalState.level === "individual") && (
              <div>
                <label className="block text-xs font-semibold text-slate-700 uppercase mb-1">
                  3. Select Course
                </label>
                <select
                  className="w-full rounded-md border border-border bg-white p-2 text-sm outline-none focus:border-brand-600"
                  value={modalState.selectedCourseId ?? ""}
                  onChange={(e) => {
                    const val = e.target.value ? Number(e.target.value) : null;
                    setModalState((prev) => ({
                      ...prev,
                      selectedCourseId: val,
                      selectedBranchId: null,
                    }));
                  }}
                >
                  <option value="">-- Select Course --</option>
                  {modalCourses.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {/* Selection 3: Branch (Required for Level 3, 4) */}
            {(modalState.level === "branch" || modalState.level === "individual") && (
              <div>
                <label className="block text-xs font-semibold text-slate-700 uppercase mb-1">
                  4. Select Branch
                </label>
                <select
                  className="w-full rounded-md border border-border bg-white p-2 text-sm outline-none focus:border-brand-600"
                  value={modalState.selectedBranchId ?? ""}
                  onChange={(e) => {
                    const val = e.target.value ? Number(e.target.value) : null;
                    setModalState((prev) => ({
                      ...prev,
                      selectedBranchId: val,
                    }));
                  }}
                >
                  <option value="">-- Select Branch --</option>
                  {modalBranches.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {/* Selection 4 & 5: Subject and Faculty (Required for Level 4 Individual) */}
            {modalState.level === "individual" && (
              <>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 uppercase mb-1">
                    5. Select Subject
                  </label>
                  <select
                    className="w-full rounded-md border border-border bg-white p-2 text-sm outline-none focus:border-brand-600"
                    value={modalState.selectedSubjectId ?? ""}
                    onChange={(e) => {
                      const val = e.target.value ? Number(e.target.value) : null;
                      setModalState((prev) => ({
                        ...prev,
                        selectedSubjectId: val,
                      }));
                    }}
                  >
                    <option value="">-- Select Subject --</option>
                    {uniqueModalSubjects.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name} ({s.code})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 uppercase mb-1">
                    6. Select Faculty Member
                  </label>
                  <select
                    className="w-full rounded-md border border-border bg-white p-2 text-sm outline-none focus:border-brand-600"
                    value={modalState.selectedFacultyId ?? ""}
                    onChange={(e) => {
                      const val = e.target.value ? Number(e.target.value) : null;
                      setModalState((prev) => ({
                        ...prev,
                        selectedFacultyId: val,
                      }));
                    }}
                  >
                    <option value="">-- Select Faculty --</option>
                    {uniqueModalFaculty.map((f) => (
                      <option key={f.staffLinkId} value={f.staffLinkId}>
                        {f.displayName} {f.employeeCode ? `(${f.employeeCode})` : ""}
                      </option>
                    ))}
                  </select>
                </div>
              </>
            )}

            <div className="rounded-lg bg-blue-50 border border-blue-200 p-3 text-xs text-blue-900 space-y-1">
              <span className="font-semibold uppercase text-blue-800">Target Selection Summary:</span>
              <div>
                Level: <span className="font-bold capitalize">{modalState.level}</span> | College:{" "}
                {masters.colleges.find((c) => c.id === modalState.selectedCollegeId)?.name || "All / Unspecified"} | Course:{" "}
                {masters.courses.find((c) => c.id === modalState.selectedCourseId)?.name || "All / Unspecified"} | Branch:{" "}
                {masters.branches.find((b) => b.id === modalState.selectedBranchId)?.name || "All / Unspecified"}
              </div>
            </div>

            <div className="flex items-center gap-3 pt-3">
              <Button
                disabled={savingRule}
                onClick={() => void handleSaveAccessRule(true)}
                className="bg-green-600 hover:bg-green-700 text-white"
              >
                {savingRule ? "Saving..." : "Enable Upload Access"}
              </Button>
              <Button
                disabled={savingRule}
                variant="secondary"
                onClick={() => void handleSaveAccessRule(false)}
                className="text-red-700 border-red-300 hover:bg-red-50"
              >
                Disable Upload Access
              </Button>
            </div>
          </div>
        </Modal>
      )}

      {windowModal.open && windowModal.examId != null && (
        <Modal
          title={`Assignment Period — ${windowModal.name}`}
          onClose={() => setWindowModal((p) => ({ ...p, open: false }))}
          maxWidth="max-w-2xl"
        >
          <div className="space-y-4">
            <p className="text-xs text-slate-600">
              Set the End Date (Deadline) for each assignment/assessment component. Faculty will automatically receive marks-entry access until the configured deadline.
            </p>
            {windowModal.components.length > 0 ? (
              <div className="divide-y divide-border rounded-lg border border-border overflow-hidden">
                {windowModal.components.map((comp) => {
                  const cw = windowModal.componentWindows[comp.code] || { startDate: "", endDate: "" };
                  return (
                    <div
                      key={comp.code}
                      className="grid grid-cols-1 sm:grid-cols-12 items-center gap-2.5 p-3 bg-white"
                    >
                      <div className="sm:col-span-7">
                        <div className="text-xs font-bold text-navy-900">{comp.name}</div>
                        <div className="text-[11px] text-slate-500">
                          {comp.code} · Max {comp.maxMarks}M
                        </div>
                      </div>
                      <div className="sm:col-span-5">
                        <label className="block text-[10px] font-semibold text-slate-500 mb-0.5">
                          End Date (Deadline)
                        </label>
                        <input
                          type="date"
                          className="w-full rounded border border-border px-2 py-1 text-xs outline-none focus:border-brand-600"
                          value={cw.endDate}
                          onChange={(e) =>
                            setWindowModal((p) => ({
                              ...p,
                              componentWindows: {
                                ...p.componentWindows,
                                [comp.code]: { startDate: "", endDate: e.target.value },
                              },
                            }))
                          }
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  End Date (Deadline)
                </label>
                <input
                  type="date"
                  className="w-full rounded-md border border-border px-2.5 py-1.5 text-sm outline-none focus:border-brand-600"
                  value={windowModal.endDate}
                  onChange={(e) =>
                    setWindowModal((p) => ({ ...p, endDate: e.target.value }))
                  }
                />
              </div>
            )}
            <div className="flex items-center justify-end gap-2 pt-2">
              <Button
                variant="secondary"
                onClick={() => setWindowModal((p) => ({ ...p, open: false }))}
              >
                Cancel
              </Button>
              <Button
                disabled={windowModal.saving}
                onClick={async () => {
                  setWindowModal((p) => ({ ...p, saving: true }));
                  try {
                    const isSubjectOverride = windowModal.branchId != null && windowModal.subjectId != null;
                    const endpoint = isSubjectOverride
                      ? "/internal-marks/assignment-subject-window"
                      : "/internal-marks/assignment-window";
                    const payload = isSubjectOverride
                      ? {
                          syntheticExamId: windowModal.examId,
                          branchId: windowModal.branchId,
                          subjectId: windowModal.subjectId,
                          facultyStaffLinkId: windowModal.facultyStaffLinkId ?? null,
                          sectionName: windowModal.sectionName ?? null,
                          componentWindows: windowModal.componentWindows,
                        }
                      : {
                          syntheticExamId: windowModal.examId,
                          startDate: windowModal.startDate || null,
                          endDate: windowModal.endDate || null,
                          componentWindows:
                            windowModal.components.length > 0
                              ? windowModal.componentWindows
                              : null,
                        };
                    const res = await apiFetch(endpoint, {
                      method: "PUT",
                      headers: { "Content-Type": "application/json" },
                      body: JSON.stringify(payload),
                    });
                    if (!res.ok) {
                      const err = await res.json().catch(() => ({}));
                      throw new Error(err.message || "Failed to save assignment dates");
                    }
                    setWindowModal((p) => ({ ...p, open: false, saving: false }));
                    await fetchData(true);
                  } catch (e) {
                    alert(e instanceof Error ? e.message : "Failed to save dates");
                    setWindowModal((p) => ({ ...p, saving: false }));
                  }
                }}
              >
                {windowModal.saving ? "Saving..." : "Save Dates"}
              </Button>
            </div>
          </div>
        </Modal>
      )}

      {/* EMS Notification Access Days Window Modal */}
      {examWindowModal.open && examWindowModal.examId && (
        <Modal
          onClose={() => setExamWindowModal((p) => ({ ...p, open: false }))}
          title={`Auto Access Period — ${examWindowModal.name}`}
        >
          <div className="space-y-4">
            <p className="text-xs text-slate-600">
              Faculty automatically get upload access for all subjects under this EMS notification during the configured days period. Once the period closes, access locks automatically and any unsubmitted subjects appear in Closed Pendings & Warnings.
            </p>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Start Date</label>
                <input
                  type="date"
                  value={examWindowModal.startDate}
                  onChange={(e) => setExamWindowModal((p) => ({ ...p, startDate: e.target.value }))}
                  className="w-full rounded-md border border-border px-2.5 py-1.5 text-sm outline-none focus:border-brand-600"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Days Count</label>
                <input
                  type="number"
                  min={1}
                  max={180}
                  value={examWindowModal.daysCount}
                  onChange={(e) => setExamWindowModal((p) => ({ ...p, daysCount: e.target.value }))}
                  className="w-full rounded-md border border-border px-2.5 py-1.5 text-sm outline-none focus:border-brand-600"
                />
              </div>
            </div>
            <label className="flex items-center gap-2 text-xs font-medium text-slate-700">
              <input
                type="checkbox"
                checked={examWindowModal.isEnabled}
                onChange={(e) => setExamWindowModal((p) => ({ ...p, isEnabled: e.target.checked }))}
              />
              Enable automatic faculty upload access during this period
            </label>
            <div className="flex justify-end gap-2 pt-2 border-t border-border">
              <Button
                variant="secondary"
                size="sm"
                onClick={() => setExamWindowModal((p) => ({ ...p, open: false }))}
              >
                Cancel
              </Button>
              <Button
                size="sm"
                disabled={examWindowModal.saving || !examWindowModal.startDate || Number(examWindowModal.daysCount) < 1}
                onClick={async () => {
                  setExamWindowModal((p) => ({ ...p, saving: true }));
                  try {
                    const res = await apiFetch("/internal-marks/exam-access-window", {
                      method: "PUT",
                      headers: { "Content-Type": "application/json" },
                      body: JSON.stringify({
                        examId: examWindowModal.examId,
                        startDate: examWindowModal.startDate,
                        daysCount: Number(examWindowModal.daysCount),
                        isEnabled: examWindowModal.isEnabled,
                      }),
                    });
                    if (!res.ok) {
                      const err = await res.json().catch(() => ({}));
                      throw new Error(err.message || "Failed to save access period");
                    }
                    setExamWindowModal((p) => ({ ...p, open: false, saving: false }));
                    await fetchData(true);
                  } catch (e) {
                    alert(e instanceof Error ? e.message : "Failed to save access period");
                    setExamWindowModal((p) => ({ ...p, saving: false }));
                  }
                }}
              >
                {examWindowModal.saving ? "Saving..." : "Save Access Period"}
              </Button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
