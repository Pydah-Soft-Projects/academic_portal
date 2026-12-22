"use client";

import { useEffect, useState, useMemo } from "react";
import Link from "next/link";
import {
  X,
  Calendar,
  Clock,
  BookOpen,
  Briefcase,
  Building,
  CheckCircle2,
  AlertCircle,
  Fingerprint,
  Mail,
  Phone,
  GraduationCap,
  Award,
  User,
  ExternalLink,
  MapPin,
  FileText,
  RotateCcw,
  Sparkles,
  Layers,
  CalendarDays,
  History,
  ShieldCheck,
  CheckCircle,
  AlertTriangle,
  Upload,
  Plus,
  Trash2,
  Download,
  Eye,
  Star,
  FileCheck,
  Building2,
  UserCheck,
  ChevronRight,
  ChevronLeft,
  Filter,
  BadgeCheck,
  IdCard,
  Heart,
  Landmark,
  Share2,
  Compass,
  ArrowUpRight,
  Maximize2,
  Grid,
  TrendingUp,
  ArrowRightLeft,
  Users,
  Search,
  Tag,
  List,
  ChevronDown,
  ChevronUp,
  Crown,
  Pencil,
} from "lucide-react";
import { useAuth } from "@/components/auth/AuthProvider";
import { useAcademicContext } from "@/components/layout/AcademicProvider";
import { FacultyAvatar } from "@/components/ui/FacultyAvatar";
import { Button } from "@/components/ui/Button";
import { InlineLoader } from "@/components/ui/InlineLoader";
import { WorkloadTimetableGrid, type FacultyTimetable } from "@/features/workload/WorkloadTimetableGrid";
import { apiFetch } from "@/lib/api";
import { cn } from "@/lib/cn";
import { isHodUser, isPrincipalUser } from "@/lib/teaching-scope";
import type {
  StaffDetailResponse,
  StaffPersonalDetails,
  StaffAchievement,
  StaffSemesterAcademicHistoryItem,
  StaffStudentFeedbackHistoryItem,
  StaffSemesterRole,
  StaffCareerHistoryItem,
  StaffDocumentItem,
  StaffApprovalHistoryItem,
  StaffSlotDetail,
  StaffWeeklySlot,
  StaffMonthlyCalendarResponse,
  StaffCalendarDay,
  StaffCalendarDaySlot,
} from "./staff-types";

type Props = {
  identifier: string;
  isOpen: boolean;
  onClose: () => void;
  initialTab?: string;
  selectedDate?: string;
  inline?: boolean;
};

const ACHIEVEMENT_CATEGORIES = [
  "Educational Certifications",
  "Professional Certifications",
  "Journals Published",
  "Research Papers Published",
  "Books Published",
  "Patents Published / Registered",
  "Conference Participation",
  "Workshops Attended",
  "FDP (Faculty Development Programs)",
  "Awards & Recognitions",
  "Research Projects",
  "Other Academic Achievements",
];

const DOCUMENT_TYPES = [
  { value: "resume", label: "Resume / Curriculum Vitae" },
  { value: "appointment_order", label: "Appointment Order / Joining Letter" },
  { value: "qualification_degree", label: "Highest Qualification Degree / Ph.D." },
  { value: "id_proof_aadhaar", label: "Aadhaar Card Copy" },
  { value: "id_proof_pan", label: "PAN Card Copy" },
  { value: "experience_certificate", label: "Previous Experience Certificate" },
  { value: "promotion_letter", label: "Promotion / Increment Order" },
  { value: "relieving_letter", label: "Relieving Order (if applicable)" },
  { value: "other", label: "Other Supporting Document" },
];

const WEEK_DAYS = [
  { key: "MON", label: "Monday" },
  { key: "TUE", label: "Tuesday" },
  { key: "WED", label: "Wednesday" },
  { key: "THU", label: "Thursday" },
  { key: "FRI", label: "Friday" },
  { key: "SAT", label: "Saturday" },
];

function buildWorkloadTimetableFromWeekly(
  weeklyTimetable: Record<string, StaffWeeklySlot[]>,
  workloadSummary?: { totalWeeklyPeriods: number },
): FacultyTimetable {
  const days = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
  const dayCodeMap: Record<string, string> = {
    Monday: "MON",
    Tuesday: "TUE",
    Wednesday: "WED",
    Thursday: "THU",
    Friday: "FRI",
    Saturday: "SAT",
  };

  const slotMap = new Map<string, { label: string; startTime: string; endTime: string; order: number }>();

  for (const dayCode of Object.keys(weeklyTimetable)) {
    const slots = weeklyTimetable[dayCode] || [];
    for (const s of slots) {
      const key = `${s.slotLabel}_${s.startTime || ""}_${s.endTime || ""}`;
      if (!slotMap.has(key)) {
        let order = 99;
        const match = s.slotLabel.match(/\d+/);
        if (match) order = parseInt(match[0], 10);
        slotMap.set(key, {
          label: s.slotLabel,
          startTime: s.startTime || "09:00",
          endTime: s.endTime || "10:00",
          order,
        });
      }
    }
  }

  const sortedSlotDefs = Array.from(slotMap.values()).sort((a, b) => {
    if (a.order !== b.order) return a.order - b.order;
    return a.startTime.localeCompare(b.startTime);
  });

  const finalSlotDefs =
    sortedSlotDefs.length > 0
      ? sortedSlotDefs
      : [
        { label: "P1", startTime: "09:15", endTime: "10:05", order: 1 },
        { label: "P2", startTime: "10:05", endTime: "10:55", order: 2 },
        { label: "P3", startTime: "11:05", endTime: "11:55", order: 3 },
        { label: "P4", startTime: "11:55", endTime: "12:45", order: 4 },
        { label: "P5", startTime: "13:45", endTime: "14:35", order: 5 },
        { label: "P6", startTime: "14:35", endTime: "15:25", order: 6 },
        { label: "P7", startTime: "15:25", endTime: "16:15", order: 7 },
      ];

  const headerSlots = finalSlotDefs.map((def, idx) => ({
    id: idx + 1,
    label: def.label,
    startTime: def.startTime,
    endTime: def.endTime,
    slotType: "period",
    isAssignable: true,
  }));

  const slotsByDay: Record<string, typeof headerSlots> = {};
  const grid: Record<string, Record<number, any>> = {};

  for (const day of days) {
    slotsByDay[day] = headerSlots;
    grid[day] = {};
    const dayCode = dayCodeMap[day];
    const daySlots = weeklyTimetable[dayCode] || [];

    for (const hSlot of headerSlots) {
      const matched = daySlots.find(
        (s) =>
          s.slotLabel === hSlot.label ||
          (s.startTime === hSlot.startTime && s.endTime === hSlot.endTime),
      );

      if (matched) {
        grid[day][hSlot.id] = {
          kind: "class",
          branchName: matched.subjectCode || (matched.sectionName ? `Sec ${matched.sectionName}` : "Class"),
          year: null,
          semester: null,
          subjectName: matched.subjectName,
          entryType: matched.entryType || "theory",
        };
      } else {
        grid[day][hSlot.id] = null;
      }
    }
  }

  const periodsPerWeek =
    workloadSummary?.totalWeeklyPeriods ??
    Object.values(weeklyTimetable).reduce((sum, list) => sum + list.length, 0);

  return {
    timingTemplateId: 1,
    timingTemplateName: "Published College Schedule",
    periodsPerWeek,
    days,
    headerSlots,
    slotsByDay,
    grid,
  };
}

function normalizeDeptToken(value: string | null | undefined): string {
  return String(value || "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function deptInitials(normalized: string): string {
  const stopWords = new Set(["and", "of", "the", "in", "for", "department", "dept"]);
  return normalized
    .split(" ")
    .filter((w) => w && !stopWords.has(w))
    .map((w) => w[0])
    .join("");
}

function departmentMatchesAllowed(
  staffDepartment: string,
  allowedBranches: Array<{ name: string; code: string | null }>,
): boolean {
  const staffNorm = normalizeDeptToken(staffDepartment);
  if (!staffNorm) return false;
  const staffInitials = deptInitials(staffNorm);

  for (const branch of allowedBranches) {
    const candidates = [branch.name, branch.code]
      .map((v) => normalizeDeptToken(v))
      .filter(Boolean);
    for (const cand of candidates) {
      if (cand === staffNorm) return true;
      if (cand.length >= 2 && (staffNorm === cand || staffNorm.split(" ").includes(cand))) {
        return true;
      }
      if (staffNorm.length >= 2 && (cand === staffNorm || cand.split(" ").includes(staffNorm))) {
        return true;
      }
      if (staffInitials && staffInitials === cand.replace(/\s+/g, "")) return true;
      const candInitials = deptInitials(cand);
      if (candInitials && candInitials === staffNorm.replace(/\s+/g, "")) return true;
      if (cand.length >= 4 && staffNorm.startsWith(cand)) return true;
      if (staffNorm.length >= 4 && cand.startsWith(staffNorm)) return true;
    }
  }
  return false;
}

export function StaffProfileModal({
  identifier,
  isOpen,
  onClose,
  initialTab = "overview",
  selectedDate: initialDate,
  inline = false,
}: Props) {
  const { user, authorization } = useAuth();
  const { masters } = useAcademicContext();
  const isHod = isHodUser(authorization);
  const isPrincipal = isPrincipalUser(authorization);
  const [activeTab, setActiveTab] = useState<string>(initialTab);
  const [workPlanFilter, setWorkPlanFilter] = useState<"active" | "old" | "all">("active");
  const [isAssignTagOpen, setIsAssignTagOpen] = useState(false);
  const [selectedExistingTagId, setSelectedExistingTagId] = useState<string>("");
  const [newTagName, setNewTagName] = useState("");
  const [newTagColor, setNewTagColor] = useState<string>("indigo");
  const [tagBusy, setTagBusy] = useState(false);
  const [tagError, setTagError] = useState<string | null>(null);
  const [expandedTargetHistoryIdx, setExpandedTargetHistoryIdx] = useState<number | null>(null);
  const [data, setData] = useState<StaffDetailResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  // Sub-modal states
  const [isAddAchievementOpen, setIsAddAchievementOpen] = useState(false);
  const [isAssignRoleOpen, setIsAssignRoleOpen] = useState(false);
  const [isUploadDocOpen, setIsUploadDocOpen] = useState(false);
  const [selectedAchievementTarget, setSelectedAchievementTarget] = useState<StaffAchievement | null>(null);
  const [isEditingAchievement, setIsEditingAchievement] = useState(false);
  const [reviewAchievementTarget, setReviewAchievementTarget] = useState<StaffAchievement | null>(null);
  const [documentPreviewTarget, setDocumentPreviewTarget] = useState<{ title: string; url: string; type: string } | null>(null);

  // Timetable filter
  const [timetableDayFilter, setTimetableDayFilter] = useState<string>("ALL");

  // Monthly Calendar drilldown states
  const [selectedMonth, setSelectedMonth] = useState<string>(() => {
    const d = initialDate || new Date().toISOString().split("T")[0];
    return d.slice(0, 7);
  });
  const [monthlyCalendar, setMonthlyCalendar] = useState<StaffMonthlyCalendarResponse | null>(null);
  const [loadingCalendar, setLoadingCalendar] = useState<boolean>(false);
  const [selectedCalDay, setSelectedCalDay] = useState<StaffCalendarDay | null>(null);
  const [dateDetailModalDay, setDateDetailModalDay] = useState<StaffCalendarDay | null>(null);

  // Form states
  const [achievementForm, setAchievementForm] = useState<{
    category: string;
    title: string;
    description: string;
    publication_name: string;
    issuing_organization: string;
    publication_date: string;
    certificate_number_or_doi: string;
    academic_year: string;
    semester: string;
    achievement_url: string;
    status: string;
    docFiles: Array<{ fileName: string; fileUrl: string; fileSize: number; fileType: string }>;
  }>({
    category: "Research Papers Published",
    title: "",
    description: "",
    publication_name: "",
    issuing_organization: "",
    publication_date: "",
    certificate_number_or_doi: "",
    academic_year: "2026-2027",
    semester: "1",
    achievement_url: "",
    status: "submitted",
    docFiles: [],
  });

  const [expandedStudentRoleIds, setExpandedStudentRoleIds] = useState<Record<string, boolean>>({});
  const [studentSearchByRoleId, setStudentSearchByRoleId] = useState<Record<string, string>>({});

  const [roleForm, setRoleForm] = useState({
    academic_year: "2026-2027",
    semester: "1",
    role_name: "Class Teacher",
    department: "",
    section: "",
    student_count: "",
    student_scope: "",
    college: "",
    assigned_by: "Principal",
    start_date: "",
    end_date: "",
    responsibilities: "",
    status: "active",
  });

  const [docUploadForm, setDocUploadForm] = useState({
    document_type: "qualification_degree",
    title: "",
    file_name: "",
    file_url: "",
    file_size: 0,
    file_type: "application/pdf",
  });

  const [reviewRemarks, setReviewRemarks] = useState("");
  const [editAchievementForm, setEditAchievementForm] = useState({
    category: "Research Papers Published",
    title: "",
    description: "",
    publication_name: "",
    issuing_organization: "",
    publication_date: "",
    certificate_number_or_doi: "",
    academic_year: "2026-2027",
    semester: "1",
    achievement_url: "",
    status: "pending_hod_approval",
  });
  const [editExistingDocs, setEditExistingDocs] = useState<StaffAchievement["documents"]>([]);
  const [editNewDocs, setEditNewDocs] = useState<
    Array<{ fileName: string; fileUrl: string; fileSize: number; fileType: string }>
  >([]);
  const [submitting, setSubmitting] = useState(false);
  const [achievementCatFilter, setAchievementCatFilter] = useState("all");
  const [achievementStatusFilter, setAchievementStatusFilter] = useState("all");
  const [achievementViewMode, setAchievementViewMode] = useState<"list" | "grid">("list");

  const todayIST = useMemo(() => {
    const now = new Date();
    const ist = new Date(now.getTime() + 5.5 * 60 * 60 * 1000);
    return ist.toISOString().split("T")[0];
  }, []);

  const selectedDate = initialDate || todayIST;

  // Load detailed profile
  const loadData = async () => {
    if (!identifier) return;
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch(`/staff/${encodeURIComponent(identifier)}?date=${selectedDate}`);
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body?.message || `Failed to fetch profile (${res.status})`);
      }
      const json: StaffDetailResponse = await res.json();
      setData(json);

      if (json.monthlyCalendar) {
        setMonthlyCalendar(json.monthlyCalendar);
        setSelectedMonth(json.monthlyCalendar.month);
        const match = json.monthlyCalendar.days.find((d) => d.date === selectedDate) || json.monthlyCalendar.days[0];
        setSelectedCalDay(match || null);
      }
      return json;
    } catch (err) {
      setError(err instanceof Error ? err.message : "An error occurred");
      return null;
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (isOpen) {
      void loadData();
    }
  }, [identifier, isOpen, selectedDate]);

  // Load specific calendar month
  const loadMonthlyCalendar = async (month: string) => {
    setLoadingCalendar(true);
    try {
      const res = await apiFetch(`/staff/${encodeURIComponent(identifier)}/calendar?month=${month}`);
      if (res.ok) {
        const json: StaffMonthlyCalendarResponse = await res.json();
        setMonthlyCalendar(json);
        const match = json.days.find((d) => d.date === selectedDate) || json.days[0];
        setSelectedCalDay(match || null);
      }
    } catch (e) {
      console.warn("Failed to load calendar month:", e);
    } finally {
      setLoadingCalendar(false);
    }
  };

  // Month navigation
  const shiftMonth = (delta: number) => {
    const [y, m] = selectedMonth.split("-").map(Number);
    const d = new Date(y, m - 1 + delta, 1);
    const newMonth = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
    setSelectedMonth(newMonth);
    void loadMonthlyCalendar(newMonth);
  };

  // Keyboard navigation
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        if (documentPreviewTarget) setDocumentPreviewTarget(null);
        else if (reviewAchievementTarget) setReviewAchievementTarget(null);
        else if (selectedAchievementTarget) {
          setSelectedAchievementTarget(null);
          setIsEditingAchievement(false);
        } else if (isAddAchievementOpen) setIsAddAchievementOpen(false);
        else if (isAssignRoleOpen) setIsAssignRoleOpen(false);
        else if (isUploadDocOpen) setIsUploadDocOpen(false);
        else onClose();
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, onClose, isAddAchievementOpen, isAssignRoleOpen, isUploadDocOpen, selectedAchievementTarget, reviewAchievementTarget, documentPreviewTarget]);

  if (!isOpen) return null;

  // Submit Achievement
  const handleSaveAchievement = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const payload: Record<string, unknown> = {
        category: achievementForm.category,
        title: achievementForm.title,
        description: achievementForm.description,
        publication_name: achievementForm.publication_name,
        issuing_organization: achievementForm.issuing_organization,
        publication_date: achievementForm.publication_date || null,
        certificate_number_or_doi: achievementForm.certificate_number_or_doi,
        academic_year: achievementForm.academic_year,
        semester: achievementForm.semester,
        achievement_url: achievementForm.achievement_url,
        status: achievementForm.status,
      };

      if (achievementForm.docFiles.length > 0) {
        payload.documents = achievementForm.docFiles;
      }

      const res = await apiFetch(`/staff/${encodeURIComponent(identifier)}/achievements`, {
        method: "POST",
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body?.message || "Failed to submit achievement");
      }

      setIsAddAchievementOpen(false);
      setAchievementForm({
        category: "Research Papers Published",
        title: "",
        description: "",
        publication_name: "",
        issuing_organization: "",
        publication_date: "",
        certificate_number_or_doi: "",
        academic_year: "2026-2027",
        semester: "1",
        achievement_url: "",
        status: "submitted",
        docFiles: [],
      });
      await loadData();
    } catch (err) {
      alert(err instanceof Error ? err.message : "Failed to submit achievement");
    } finally {
      setSubmitting(false);
    }
  };

  const canEditAchievement = (ach: StaffAchievement): boolean => {
    if (!isOwnStaffProfile) return false;
    const st = String(ach.status || "").trim().toLowerCase();
    return st !== "approved";
  };

  const getAchievementStatusMeta = (status: string) => {
    const key = String(status || "").trim().toLowerCase();
    const badgeMap: Record<string, { badge: string; border: string; label: string }> = {
      approved: {
        badge: "bg-emerald-50 text-emerald-800 border-emerald-200",
        border: "border-l-emerald-500",
        label: "Verified & Approved",
      },
      pending_hod: {
        badge: "bg-amber-50 text-amber-800 border-amber-200",
        border: "border-l-amber-500",
        label: "Pending HOD Review",
      },
      pending_hod_approval: {
        badge: "bg-amber-50 text-amber-800 border-amber-200",
        border: "border-l-amber-500",
        label: "Pending HOD Review",
      },
      pending_principal: {
        badge: "bg-blue-50 text-blue-800 border-blue-200",
        border: "border-l-blue-500",
        label: "Pending Principal Approval",
      },
      pending_principal_approval: {
        badge: "bg-blue-50 text-blue-800 border-blue-200",
        border: "border-l-blue-500",
        label: "Pending Principal Approval",
      },
      submitted: {
        badge: "bg-slate-100 text-slate-700 border-slate-200",
        border: "border-l-slate-400",
        label: "Submitted",
      },
      draft: {
        badge: "bg-slate-100 text-slate-600 border-slate-200",
        border: "border-l-slate-400",
        label: "Draft",
      },
      rejected: {
        badge: "bg-rose-50 text-rose-800 border-rose-200",
        border: "border-l-rose-500",
        label: "Rejected",
      },
    };
    return (
      badgeMap[key] || {
        badge: "bg-slate-100 text-slate-700 border-slate-200",
        border: "border-l-brand-600",
        label: status,
      }
    );
  };

  const openAchievementModal = (ach: StaffAchievement, startInEdit = false) => {
    setSelectedAchievementTarget(ach);
    setEditAchievementForm({
      category: ach.category || "Research Papers Published",
      title: ach.title || "",
      description: ach.description || "",
      publication_name: ach.publicationName || "",
      issuing_organization: ach.issuingOrganization || "",
      publication_date: ach.publicationDate || "",
      certificate_number_or_doi: ach.certificateNumberOrDoi || "",
      academic_year: ach.academicYear || "2026-2027",
      semester: ach.semester || "1",
      achievement_url: ach.achievementUrl || "",
      status: ach.status || "pending_hod_approval",
    });
    setEditExistingDocs(ach.documents || []);
    setEditNewDocs([]);
    setIsEditingAchievement(startInEdit && canEditAchievement(ach));
  };

  const readAchievementFiles = (
    e: React.ChangeEvent<HTMLInputElement>,
    onLoaded: (doc: { fileName: string; fileUrl: string; fileSize: number; fileType: string }) => void,
  ) => {
    const files = Array.from(e.target.files || []);
    e.target.value = "";
    if (files.length === 0) return;

    for (const file of files) {
      if (file.size > 15 * 1024 * 1024) {
        alert(`"${file.name}" exceeds the 15MB limit. Please upload a smaller file.`);
        continue;
      }
      const reader = new FileReader();
      reader.onload = () => {
        const dataUrl = reader.result as string;
        const inferredType =
          file.type || (file.name.toLowerCase().endsWith(".pdf") ? "application/pdf" : "image/png");
        onLoaded({
          fileName: file.name,
          fileUrl: dataUrl,
          fileSize: file.size,
          fileType: inferredType,
        });
      };
      reader.readAsDataURL(file);
    }
  };

  const handleAddFilesChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    readAchievementFiles(e, (doc) =>
      setAchievementForm((prev) => ({
        ...prev,
        docFiles: [...prev.docFiles, doc],
      })),
    );
  };

  const handleEditFilesChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    readAchievementFiles(e, (doc) => setEditNewDocs((prev) => [...prev, doc]));
  };

  const handleUpdateAchievement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedAchievementTarget || !canEditAchievement(selectedAchievementTarget)) return;
    if (!editAchievementForm.title.trim()) {
      alert("Achievement title is required.");
      return;
    }

    const targetId = selectedAchievementTarget.id;
    setSubmitting(true);
    try {
      const res = await apiFetch(
        `/staff/${encodeURIComponent(identifier)}/achievements/${targetId}`,
        {
          method: "PUT",
          body: JSON.stringify({
            category: editAchievementForm.category,
            title: editAchievementForm.title.trim(),
            description: editAchievementForm.description || null,
            publication_name: editAchievementForm.publication_name || null,
            issuing_organization: editAchievementForm.issuing_organization || null,
            publication_date: editAchievementForm.publication_date || null,
            certificate_number_or_doi: editAchievementForm.certificate_number_or_doi || null,
            academic_year: editAchievementForm.academic_year || null,
            semester: editAchievementForm.semester || null,
            achievement_url: editAchievementForm.achievement_url || null,
            status: editAchievementForm.status,
            keepDocumentIds: editExistingDocs.map((d) => d.id),
            documents: editNewDocs,
          }),
        },
      );
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body?.message || "Failed to update achievement");
      }

      const refreshed = await loadData();
      const updated = refreshed?.achievements?.find((a) => a.id === targetId);
      if (updated) {
        openAchievementModal(updated, false);
      } else {
        setIsEditingAchievement(false);
        setSelectedAchievementTarget(null);
      }
    } catch (err) {
      alert(err instanceof Error ? err.message : "Failed to update achievement");
    } finally {
      setSubmitting(false);
    }
  };

  // Review Achievement (HOD or Principal)
  const handleReviewAchievement = async (action: "hod_approve" | "hod_reject" | "principal_approve" | "principal_reject") => {
    if (!reviewAchievementTarget || !canReviewAchievement(reviewAchievementTarget)) return;
    if (reviewerRole === "hod" && action !== "hod_approve" && action !== "hod_reject") return;
    if (reviewerRole === "principal" && action !== "principal_approve" && action !== "principal_reject") return;
    setSubmitting(true);
    try {
      const res = await apiFetch(`/staff/${encodeURIComponent(identifier)}/achievements/${reviewAchievementTarget.id}/review`, {
        method: "POST",
        body: JSON.stringify({ action, remarks: reviewRemarks }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body?.message || "Failed to process review");
      }
      setReviewAchievementTarget(null);
      setReviewRemarks("");
      await loadData();
    } catch (err) {
      alert(err instanceof Error ? err.message : "Failed to review achievement");
    } finally {
      setSubmitting(false);
    }
  };

  // Delete Achievement
  const handleDeleteAchievement = async (achId: number) => {
    if (!confirm("Are you sure you want to delete this achievement record?")) return;
    try {
      const res = await apiFetch(`/staff/${encodeURIComponent(identifier)}/achievements/${achId}`, {
        method: "DELETE",
      });
      if (!res.ok) throw new Error("Failed to delete record");
      await loadData();
    } catch (err) {
      alert(err instanceof Error ? err.message : "Error deleting achievement");
    }
  };

  // Assign Role
  const handleSaveRole = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const payload = {
        ...roleForm,
        student_count: roleForm.student_count ? Number(roleForm.student_count) : null,
      };
      const res = await apiFetch(`/staff/${encodeURIComponent(identifier)}/roles`, {
        method: "POST",
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body?.message || "Failed to assign role");
      }
      setIsAssignRoleOpen(false);
      setRoleForm({
        academic_year: "2026-2027",
        semester: "1",
        role_name: "Class Teacher",
        department: "",
        section: "",
        student_count: "",
        student_scope: "",
        college: "",
        assigned_by: "Principal",
        start_date: "",
        end_date: "",
        responsibilities: "",
        status: "active",
      });
      await loadData();
    } catch (err) {
      alert(err instanceof Error ? err.message : "Failed to assign role");
    } finally {
      setSubmitting(false);
    }
  };

  // Delete Role
  const handleDeleteRole = async (roleId: number | string) => {
    if (!confirm("Are you sure you want to remove this role assignment?")) return;
    try {
      const res = await apiFetch(`/staff/${encodeURIComponent(identifier)}/roles/${roleId}`, {
        method: "DELETE",
      });
      if (!res.ok) throw new Error("Failed to delete role");
      await loadData();
    } catch (err) {
      alert(err instanceof Error ? err.message : "Error deleting role");
    }
  };

  // Upload Document
  const handleSaveDocument = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!docUploadForm.file_url) {
      alert("Please select a file to upload");
      return;
    }
    setSubmitting(true);
    try {
      const res = await apiFetch(`/staff/${encodeURIComponent(identifier)}/documents`, {
        method: "POST",
        body: JSON.stringify(docUploadForm),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body?.message || "Failed to upload document");
      }
      setIsUploadDocOpen(false);
      setDocUploadForm({
        document_type: "qualification_degree",
        title: "",
        file_name: "",
        file_url: "",
        file_size: 0,
        file_type: "application/pdf",
      });
      await loadData();
    } catch (err) {
      alert(err instanceof Error ? err.message : "Failed to upload document");
    } finally {
      setSubmitting(false);
    }
  };

  // File picker handler converting to DataURL (PDF, JPG, PNG)
  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>, target: "doc") => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (file.size > 15 * 1024 * 1024) {
      alert("File size exceeds 15MB limit. Please upload a smaller file.");
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = reader.result as string;
      if (target === "doc") {
        setDocUploadForm((prev) => ({
          ...prev,
          file_name: file.name,
          file_url: dataUrl,
          file_size: file.size,
          file_type: file.type || "application/pdf",
          title: prev.title || file.name.replace(/\.[^/.]+$/, ""),
        }));
      }
    };
    reader.readAsDataURL(file);
  };

  const staff = data?.staff;
  const personal = data?.personalDetails;
  const attendance = data?.attendance;
  const achievements = data?.achievements || [];
  const semesterAcademicHistory = data?.semesterAcademicHistory || [];
  const subjectWorkPlans = data?.subjectWorkPlans || [];
  const staffTags = data?.staffTags || [];
  const availableStaffTags = data?.availableStaffTags || [];
  const studentFeedbackHistory = data?.studentFeedbackHistory || [];
  const semesterRoles = data?.semesterRoles || [];
  const careerHistory = data?.careerHistory || [];
  const documents = data?.documents || [];
  const approvalHistory = data?.approvalHistory || [];
  const workloadSummary = data?.workloadSummary || { totalWeeklyPeriods: 0, theoryPeriods: 0, labPeriods: 0, totalSubjects: 0, totalSections: 0 };
  const weeklyTimetable = data?.weeklyTimetable || {};

  const effectiveTimetable = useMemo(() => {
    if (data?.workloadTimetable) return data.workloadTimetable;
    if (data?.weeklyTimetable) {
      return buildWorkloadTimetableFromWeekly(data.weeklyTimetable, data.workloadSummary);
    }
    return null;
  }, [data?.workloadTimetable, data?.weeklyTimetable, data?.workloadSummary]);

  const approvedAchievementsCount = achievements.filter((a) => a.status === "approved").length;

  const filteredAchievements = achievements.filter((a) => {
    if (achievementCatFilter !== "all" && a.category !== achievementCatFilter) return false;
    if (achievementStatusFilter !== "all" && a.status !== achievementStatusFilter) return false;
    return true;
  });

  const reviewerRole: "principal" | "hod" | null = isPrincipal
    ? "principal"
    : isHod
      ? "hod"
      : null;

  const isOwnStaffProfile = (() => {
    if (identifier.trim().toLowerCase() === "me") return true;
    const myHrms = user?.hrmsEmployeeId?.trim().toLowerCase();
    if (!myHrms) return false;
    const targetHrms = staff?.hrmsEmployeeId?.trim().toLowerCase();
    const targetCode = staff?.code?.trim().toLowerCase();
    return Boolean((targetHrms && myHrms === targetHrms) || (targetCode && myHrms === targetCode));
  })();

  const isInAchievementReviewScope = (() => {
    if (!reviewerRole || isOwnStaffProfile) return false;

    const scope = authorization?.scope;
    if (scope && !scope.isGlobal) {
      if (scope.collegeIds && scope.collegeIds.length > 0 && masters?.colleges?.length) {
        const allowedColleges = masters.colleges
          .filter((c) => scope.collegeIds!.includes(c.id))
          .map((c) => c.name.trim().toLowerCase());
        if (
          allowedColleges.length > 0 &&
          staff?.college &&
          staff.college !== "—" &&
          !allowedColleges.includes(staff.college.trim().toLowerCase())
        ) {
          return false;
        }
      }

      if (
        reviewerRole === "hod" &&
        scope.branchIds &&
        scope.branchIds.length > 0 &&
        masters?.branches?.length
      ) {
        const allowedBranches = masters.branches
          .filter((b) => scope.branchIds!.includes(b.id))
          .map((b) => ({ name: b.name, code: b.code }));
        if (
          allowedBranches.length > 0 &&
          staff?.department &&
          staff.department !== "—" &&
          !departmentMatchesAllowed(staff.department, allowedBranches)
        ) {
          return false;
        }
      }
    }

    return true;
  })();

  const canReviewAchievement = (ach: StaffAchievement): boolean => {
    if (!isInAchievementReviewScope || !reviewerRole) return false;
    const st = String(ach.status || "").trim().toLowerCase();
    if (reviewerRole === "hod") {
      return st === "pending_hod_approval" || st === "pending_hod" || st === "submitted";
    }
    return st === "pending_principal_approval" || st === "pending_principal";
  };

  // Calculate day cells padding for monthly calendar grid (where 1st day starts)
  const calendarDays = monthlyCalendar?.days || [];
  const firstDayDowIndex = calendarDays.length > 0 ? new Date(calendarDays[0].date).getDay() : 0; // 0=Sun, 1=Mon, ...

  return (
    <div
      className={cn(
        inline
          ? "w-full space-y-4"
          : "fixed inset-0 z-50 overflow-y-auto bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-2 sm:p-3 md:p-4 animate-in fade-in duration-200",
      )}
    >
      {/* ─── MODAL CONTAINER / INLINE PAGE CONTENT ─── */}
      <div
        className={cn(
          "flex flex-col",
          inline
            ? "w-full gap-4 bg-transparent"
            : "bg-slate-50 border border-slate-200 overflow-hidden w-[97vw] max-w-[1540px] max-h-[95vh] h-[95vh] rounded-2xl shadow-2xl",
        )}
        onClick={(e) => e.stopPropagation()}
      >
        {loading && !data ? (
          inline ? (
            <div className="w-full space-y-4 animate-pulse">
              {/* Hero Card Skeleton */}
              <div
                className="relative overflow-hidden rounded-2xl border border-slate-200/80 bg-white bg-cover bg-right-top p-4 sm:p-5 shadow-xs"
                style={{ backgroundImage: "url('/illustrations/my-profile-bg.jpg')" }}
              >
                <div className="pointer-events-none absolute inset-0 bg-gradient-to-r from-white/95 via-white/75 to-transparent" />
                <div className="relative flex flex-col lg:flex-row lg:items-center justify-between gap-5">
                  <div className="flex items-center gap-4">
                    <div className="h-16 w-16 sm:h-18 sm:w-18 rounded-2xl bg-slate-200/80 shrink-0" />
                    <div className="space-y-2.5">
                      <div className="flex items-center gap-2">
                        <div className="h-5 w-40 rounded-md bg-slate-200/80" />
                        <div className="h-5 w-12 rounded-md bg-slate-800/20" />
                        <div className="h-5 w-24 rounded-full bg-emerald-100" />
                      </div>
                      <div className="flex items-center gap-2">
                        <div className="h-4 w-20 rounded bg-sky-100" />
                        <div className="h-4 w-32 rounded bg-slate-200/70" />
                        <div className="h-4 w-24 rounded bg-slate-200/70" />
                      </div>
                      <div className="h-3.5 w-44 rounded bg-slate-200/60" />
                    </div>
                  </div>
                  <div className="flex flex-col items-start lg:items-end gap-2.5">
                    <div className="flex items-center gap-2">
                      <div className="h-8 w-32 rounded-lg bg-white border border-slate-200/80" />
                      <div className="h-8 w-20 rounded-lg bg-white border border-slate-200/80" />
                    </div>
                    <div className="h-7 w-44 rounded-full bg-emerald-100/70 border border-emerald-200/50" />
                  </div>
                </div>
              </div>

              {/* 4 Pastel KPI Cards Skeleton */}
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                <div className="h-16 rounded-2xl bg-gradient-to-br from-sky-50 to-blue-50/70 border border-sky-200/70 p-3 flex items-center gap-3">
                  <div className="h-9 w-9 rounded-xl bg-white/90" />
                  <div className="space-y-1.5 flex-1">
                    <div className="h-3.5 w-16 rounded bg-sky-200/60" />
                    <div className="h-2.5 w-24 rounded bg-sky-200/40" />
                  </div>
                </div>
                <div className="h-16 rounded-2xl bg-gradient-to-br from-violet-50 to-purple-50/70 border border-violet-200/70 p-3 flex items-center gap-3">
                  <div className="h-9 w-9 rounded-xl bg-white/90" />
                  <div className="space-y-1.5 flex-1">
                    <div className="h-3.5 w-16 rounded bg-violet-200/60" />
                    <div className="h-2.5 w-24 rounded bg-violet-200/40" />
                  </div>
                </div>
                <div className="h-16 rounded-2xl bg-gradient-to-br from-amber-50 to-orange-50/70 border border-amber-200/70 p-3 flex items-center gap-3">
                  <div className="h-9 w-9 rounded-xl bg-white/90" />
                  <div className="space-y-1.5 flex-1">
                    <div className="h-3.5 w-16 rounded bg-amber-200/60" />
                    <div className="h-2.5 w-24 rounded bg-amber-200/40" />
                  </div>
                </div>
                <div className="h-16 rounded-2xl bg-gradient-to-br from-emerald-50 to-teal-50/70 border border-emerald-200/70 p-3 flex items-center gap-3">
                  <div className="h-9 w-9 rounded-xl bg-white/90" />
                  <div className="space-y-1.5 flex-1">
                    <div className="h-3.5 w-16 rounded bg-emerald-200/60" />
                    <div className="h-2.5 w-24 rounded bg-emerald-200/40" />
                  </div>
                </div>
              </div>

              {/* Split Sidebar + Content Skeleton */}
              <div className="flex flex-col lg:flex-row gap-4 items-start">
                <div className="w-full lg:w-60 rounded-2xl border border-slate-200/80 bg-white p-3 space-y-2 shadow-xs">
                  {Array.from({ length: 10 }).map((_, idx) => (
                    <div
                      key={idx}
                      className={cn(
                        "h-9 rounded-xl",
                        idx === 0 ? "bg-brand-600/20" : "bg-slate-100/80",
                      )}
                    />
                  ))}
                </div>
                <div className="flex-1 w-full rounded-2xl border border-slate-200/80 bg-white p-5 space-y-4 shadow-xs min-h-[380px]">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-3">
                      <div className="h-10 w-10 rounded-xl bg-sky-100/80" />
                      <div className="space-y-1.5">
                        <div className="h-4 w-32 rounded bg-slate-200/80" />
                        <div className="h-3 w-56 rounded bg-slate-200/50" />
                      </div>
                    </div>
                    <div className="h-9 w-36 rounded-xl bg-brand-600/20" />
                  </div>
                  <div className="h-12 rounded-2xl bg-slate-100/80" />
                  <div className="h-36 rounded-2xl border border-slate-200 border-l-4 border-l-emerald-400 bg-slate-50/70" />
                </div>
              </div>
            </div>
          ) : (
            <div className="flex-1 flex flex-col items-center justify-center p-12">
              <InlineLoader />
              <p className="text-xs text-slate-500 mt-2 font-medium">Loading profile...</p>
            </div>
          )
        ) : error || !data || !staff ? (
          <div className="flex-1 flex flex-col items-center justify-center p-8 bg-rose-50 border border-rose-200 rounded-xl space-y-3 m-6">
            <AlertCircle className="h-8 w-8 text-rose-600" />
            <h3 className="font-bold text-slate-900">Failed to load faculty record</h3>
            <p className="text-xs text-rose-700">{error || "Faculty record not found"}</p>
            <div className="flex items-center gap-2">
              <Button type="button" variant="secondary" size="sm" onClick={() => void loadData()}>
                Retry
              </Button>
              <Button type="button" variant="ghost" size="sm" onClick={onClose}>
                {inline ? "Back" : "Close"}
              </Button>
            </div>
          </div>
        ) : (
          <>
            {/* ─── Executive Faculty Dossier Header Banner ─── */}
            <div
              className={cn(
                "shrink-0 bg-white bg-cover bg-right p-4 sm:p-5 transition-all relative overflow-hidden",
                "shrink-0 bg-white bg-cover bg-right-bottom bg-no-repeat p-4 sm:p-5 transition-all relative overflow-hidden",
                inline
                  ? "rounded-2xl border border-slate-200/90 shadow-md shadow-slate-900/5"
                  : "border-b border-slate-200/80",
              )}
            >
              <div className="relative flex flex-col lg:flex-row lg:items-center justify-between gap-5">
                {/* Left: Avatar & Identity Details */}
                <div className="flex items-start sm:items-center gap-4 min-w-0">
                  <div className="relative shrink-0">
                    <FacultyAvatar
                      name={staff.name}
                      photo={staff.profilePhoto}
                      hrmsEmployeeId={staff.hrmsEmployeeId}
                      size="xl"
                      className="h-24 w-24 sm:h-28 sm:w-28 text-2xl font-bold ring-4 ring-slate-50 rounded-2xl shadow-sm"
                    />
                    <span
                      className={cn(
                        "absolute -bottom-1 -right-1 h-5 w-5 rounded-full ring-2 ring-white flex items-center justify-center text-[10px]",
                        attendance?.status === "present" || attendance?.status === "late"
                          ? "bg-emerald-500 text-white"
                          : attendance?.status === "leave" || attendance?.status === "od"
                            ? "bg-purple-500 text-white"
                            : "bg-rose-500 text-white",
                      )}
                      title={`Today: ${attendance?.displayStatus || "Status"}`}
                    >
                      ✓
                    </span>
                  </div>

                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h1 className="text-lg sm:text-xl font-bold text-slate-900 tracking-tight leading-tight">
                        {staff.name}
                      </h1>
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-mono font-bold bg-slate-900 text-white shadow-2xs">
                        {staff.code}
                      </span>
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                        <BadgeCheck className="h-3 w-3" />
                        <span>HRMS Master Live</span>
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="font-semibold text-brand-700 bg-brand-50 px-2 py-0.5 rounded border border-brand-200/60 capitalize">
                        {staff.employeeGroup && staff.employeeGroup !== "—"
                          ? staff.employeeGroup.replace(/_/g, " ")
                          : "Faculty"}
                      </span>
                      {((staff.division && staff.division !== "—") || (staff.college && staff.college !== "—")) && (
                        <>
                          <span className="text-slate-400">&bull;</span>
                          <span className="font-medium text-slate-600 truncate max-w-xs" title="Division">
                            {staff.division && staff.division !== "—" ? staff.division : staff.college}
                          </span>
                        </>
                      )}
                      {staff.department && staff.department !== "—" && (
                        <>
                          <span className="text-slate-400">&bull;</span>
                          <span className="font-semibold text-slate-700" title="Department">
                            {staff.department}
                          </span>
                        </>
                      )}
                      {staff.designation && staff.designation !== "—" && (
                        <>
                          <span className="text-slate-400">&bull;</span>
                          <span className="font-medium text-slate-700 bg-slate-100 px-2 py-0.5 rounded border border-slate-200/80" title="Designation">
                            {staff.designation}
                          </span>
                        </>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-3 pt-0.5 text-xs text-slate-600">
                      {personal?.personalEmail || staff.email ? (
                        <a
                          href={`mailto:${personal?.personalEmail || staff.email}`}
                          className="inline-flex items-center gap-1 hover:text-brand-600 transition"
                        >
                          <Mail className="h-3.5 w-3.5 text-slate-400" />
                          <span>{personal?.personalEmail || staff.email}</span>
                        </a>
                      ) : null}

                      {personal?.mobileNumber || staff.phone ? (
                        <a
                          href={`tel:${personal?.mobileNumber || staff.phone}`}
                          className="inline-flex items-center gap-1 hover:text-brand-600 transition font-mono"
                        >
                          <Phone className="h-3.5 w-3.5 text-slate-400" />
                          <span>{personal?.mobileNumber || staff.phone}</span>
                        </a>
                      ) : null}

                      {(personal?.dateOfJoining || staff.dateOfJoining) && (
                        <span className="inline-flex items-center gap-1 text-slate-500">
                          <Calendar className="h-3.5 w-3.5 text-slate-400" />
                          <span>Joined: {personal?.dateOfJoining || staff.dateOfJoining}</span>
                        </span>
                      )}

                      {(personal?.highestQualification || staff.qualification) && (
                        <span className="inline-flex items-center gap-1 text-slate-600 font-medium">
                          <GraduationCap className="h-3.5 w-3.5 text-brand-600" />
                          <span>{personal?.highestQualification || staff.qualification}</span>
                        </span>
                      )}
                    </div>

                    {/* Staff Tags Row */}
                    <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                      <span className="inline-flex items-center gap-1 text-[11px] font-bold uppercase tracking-wider text-slate-400 mr-0.5">
                        <Tag className="h-3 w-3" />
                        Tags:
                      </span>
                      {staffTags.map((t) => {
                        const colorCls =
                          t.color === "emerald"
                            ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                            : t.color === "amber"
                              ? "border-amber-200 bg-amber-50 text-amber-800"
                              : t.color === "rose"
                                ? "border-rose-200 bg-rose-50 text-rose-800"
                                : t.color === "sky"
                                  ? "border-sky-200 bg-sky-50 text-sky-800"
                                  : t.color === "purple"
                                    ? "border-purple-200 bg-purple-50 text-purple-800"
                                    : t.color === "slate"
                                      ? "border-slate-200 bg-slate-100 text-slate-700"
                                      : "border-indigo-200 bg-indigo-50 text-indigo-800";
                        return (
                          <span
                            key={t.assignmentId}
                            className={cn(
                              "inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold",
                              colorCls,
                            )}
                            title={t.assignedByName ? `Assigned by ${t.assignedByName}` : undefined}
                          >
                            <span>{t.name}</span>
                            <button
                              type="button"
                              disabled={tagBusy}
                              onClick={async () => {
                                const targetId = staff?.hrmsEmployeeId || identifier;
                                if (!targetId) return;
                                setTagBusy(true);
                                try {
                                  const res = await apiFetch(
                                    `/staff/${encodeURIComponent(targetId)}/tags/${t.assignmentId}`,
                                    { method: "DELETE" },
                                  );
                                  if (res.ok) {
                                    const json = await res.json();
                                    setData((prev) =>
                                      prev
                                        ? {
                                            ...prev,
                                            staffTags: json.staffTags ?? prev.staffTags,
                                            availableStaffTags:
                                              json.availableStaffTags ?? prev.availableStaffTags,
                                          }
                                        : prev,
                                    );
                                  }
                                } finally {
                                  setTagBusy(false);
                                }
                              }}
                              className="ml-0.5 rounded-full p-0.5 hover:bg-black/10 transition cursor-pointer"
                              aria-label={`Remove tag ${t.name}`}
                            >
                              <X className="h-2.5 w-2.5" />
                            </button>
                          </span>
                        );
                      })}
                      <button
                        type="button"
                        onClick={() => {
                          setTagError(null);
                          setSelectedExistingTagId("");
                          setNewTagName("");
                          setIsAssignTagOpen(true);
                        }}
                        className="inline-flex items-center gap-1 rounded-full border border-dashed border-slate-300 bg-white px-2.5 py-0.5 text-[11px] font-semibold text-slate-600 hover:border-indigo-400 hover:bg-indigo-50 hover:text-indigo-700 transition cursor-pointer"
                      >
                        <Plus className="h-3 w-3" />
                        Assign Tag
                      </button>
                    </div>
                  </div>
                </div>

                {/* Right: Actions (Add Achievement, Close X) & Today Attendance Pill */}
                <div className="shrink-0 flex flex-col items-start lg:items-end justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      onClick={() => setIsAddAchievementOpen(true)}
                      className="gap-1.5 text-xs rounded-lg px-2.5 py-1 shadow-2xs hover:bg-brand-50 hover:text-brand-700 hover:border-brand-200"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      <span>Add Achievement</span>
                    </Button>

                    {inline ? (
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        onClick={onClose}
                        className="gap-1.5 text-xs rounded-lg px-2.5 py-1 shadow-2xs hover:bg-slate-100 cursor-pointer"
                        aria-label="Back"
                      >
                        <ChevronLeft className="h-3.5 w-3.5" />
                        <span>Back</span>
                      </Button>
                    ) : (
                      <button
                        type="button"
                        onClick={onClose}
                        className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 transition ml-1 cursor-pointer"
                        aria-label="Close modal"
                      >
                        <X className="h-5 w-5" />
                      </button>
                    )}
                  </div>

                  <div className="flex items-center gap-2">
                    <span
                      className={cn(
                        "inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold border shadow-2xs",
                        attendance?.status === "present"
                          ? "bg-emerald-50 text-emerald-800 border-emerald-200"
                          : attendance?.status === "late"
                            ? "bg-amber-50 text-amber-800 border-amber-200"
                            : attendance?.status === "leave" || attendance?.status === "od"
                              ? "bg-purple-50 text-purple-800 border-purple-200"
                              : "bg-rose-50 text-rose-800 border-rose-200",
                      )}
                    >
                      <span className="h-2 w-2 rounded-full bg-current" />
                      <span>Today: {attendance?.displayStatus || "Status"}</span>
                    </span>

                    {attendance?.checkInTime && (
                      <span className="inline-flex items-center gap-1.5 font-mono text-xs bg-white/90 text-slate-700 px-2.5 py-1 rounded-full border border-slate-200 shadow-2xs">
                        <Clock className="h-3 w-3 text-slate-400" />
                        <span>In: {attendance.checkInTime}</span>
                      </span>
                    )}
                    {attendance?.checkOutTime && (
                      <span className="inline-flex items-center gap-1.5 font-mono text-xs bg-white/90 text-slate-700 px-2.5 py-1 rounded-full border border-slate-200 shadow-2xs">
                        <span>Out: {attendance.checkOutTime}</span>
                      </span>
                    )}
                  </div>

                  <div className="text-[11px] text-slate-400 font-medium">
                    Employment: <span className="font-semibold text-slate-700">{personal?.employmentStatus || "Active Regular"}</span> &bull; <span className="font-semibold text-brand-700">{staff.employeeGroup || "Teaching Staff"}</span>
                  </div>
                </div>
              </div>

              {!inline && (
                /* Modal mode keeps KPI strip inside header */
                <div className="h-0" />
              )}
            </div>

            {/* ─── 4 Academic KPI Summary Metrics Strip ─── */}
            <div
              className={cn(
                "grid grid-cols-2 md:grid-cols-4 gap-3",
                !inline && "px-4 sm:px-5 py-3 bg-white border-b border-slate-200/80",
              )}
            >
              <button
                type="button"
                onClick={() => setActiveTab("timetable")}
                className="flex items-center justify-between gap-2.5 p-3.5 rounded-2xl bg-gradient-to-br from-sky-50 to-blue-100/75 border border-sky-200/90 ring-1 ring-white/80 shadow-sm hover:border-sky-300 hover:shadow-md transition text-left cursor-pointer"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="p-2.5 rounded-xl bg-sky-100/90 text-sky-600 border border-sky-200/70 shrink-0">
                    <Clock className="h-4 w-4" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-sm font-bold text-slate-900 leading-tight">
                      {workloadSummary.totalWeeklyPeriods} Periods
                    </div>
                    <div className="text-[11px] text-slate-600 mt-0.5 truncate">
                      {workloadSummary.theoryPeriods} Th &bull; {workloadSummary.labPeriods} Labs / Wk
                    </div>
                  </div>
                </div>
                <ChevronRight className="h-4 w-4 text-sky-500 shrink-0" />
              </button>

              <button
                type="button"
                onClick={() => setActiveTab("overview")}
                className="flex items-center justify-between gap-2.5 p-3.5 rounded-2xl bg-gradient-to-br from-violet-50 to-purple-100/75 border border-violet-200/90 ring-1 ring-white/80 shadow-sm hover:border-violet-300 hover:shadow-md transition text-left cursor-pointer"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="p-2.5 rounded-xl bg-violet-100/90 text-violet-600 border border-violet-200/70 shrink-0">
                    <BookOpen className="h-4 w-4" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-sm font-bold text-slate-900 leading-tight">
                      {workloadSummary.totalSubjects} Subjects
                    </div>
                    <div className="text-[11px] text-slate-600 mt-0.5 truncate">
                      Across {workloadSummary.totalSections} Class Sections
                    </div>
                  </div>
                </div>
                <ChevronRight className="h-4 w-4 text-violet-500 shrink-0" />
              </button>

              <button
                type="button"
                onClick={() => setActiveTab("calendar")}
                className="flex items-center justify-between gap-2.5 p-3.5 rounded-2xl bg-gradient-to-br from-amber-50 to-yellow-100/75 border border-amber-200/90 ring-1 ring-white/80 shadow-sm hover:border-amber-300 hover:shadow-md transition text-left cursor-pointer"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="p-2.5 rounded-xl bg-amber-100/90 text-amber-600 border border-amber-200/70 shrink-0">
                    <CalendarDays className="h-4 w-4" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-sm font-bold text-slate-900 leading-tight">
                      {data.todaySlotsCount} Slots Today
                    </div>
                    <div className="text-[11px] text-slate-600 mt-0.5 truncate">
                      {data.todayPostedSlotsCount} Posted &bull; {data.todayPendingSlotsCount} Pending
                    </div>
                  </div>
                </div>
                <ChevronRight className="h-4 w-4 text-amber-500 shrink-0" />
              </button>

              <button
                type="button"
                onClick={() => setActiveTab("achievements")}
                className="flex items-center justify-between gap-2.5 p-3.5 rounded-2xl bg-gradient-to-br from-emerald-50 to-teal-100/75 border border-emerald-200/90 ring-1 ring-white/80 shadow-sm hover:border-emerald-300 hover:shadow-md transition text-left cursor-pointer"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="p-2.5 rounded-xl bg-emerald-100/90 text-emerald-600 border border-emerald-200/70 shrink-0">
                    <Award className="h-4 w-4" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-sm font-bold text-slate-900 leading-tight">
                      {approvedAchievementsCount} Verified
                    </div>
                    <div className="text-[11px] text-slate-600 mt-0.5 truncate">
                      {achievements.length} Achievements Recorded
                    </div>
                  </div>
                </div>
                <ChevronRight className="h-4 w-4 text-emerald-500 shrink-0" />
              </button>
            </div>

            {/* ─── Split Layout: Left Content Headers Sidebar & Right Content Pane ─── */}
            <div
              className={cn(
                "flex-1 flex",
                inline
                  ? "flex-col lg:flex-row gap-4 items-start bg-transparent"
                  : "bg-slate-100/60 overflow-hidden min-h-0",
              )}
            >
              {/* ─── LEFT SIDEBAR: CONTENT HEADERS ─── */}
              <aside
                className={cn(
                  "shrink-0 bg-white flex flex-col justify-between p-3",
                  inline
                    ? "w-full lg:w-60 rounded-2xl border border-slate-200/90 shadow-md shadow-slate-900/5"
                    : "w-56 sm:w-60 border-r border-slate-200/90 overflow-y-auto",
                )}
              >
                <div className="space-y-1">
                  <div className="px-3 py-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    Sections
                  </div>
                  {[
                    { id: "overview", label: "Overview", icon: Layers },
                    { id: "timetable", label: "Timetable", icon: CalendarDays },
                    { id: "calendar", label: "Attendance", icon: Calendar },
                    { id: "personal", label: "Profile", icon: UserCheck, badge: "HRMS" },
                    { id: "achievements", label: "Achievements", icon: Award, count: achievements.length },
                    { id: "semester_history", label: "Teaching History", icon: GraduationCap, count: semesterAcademicHistory.length },
                    { id: "work_plan", label: "Subject Work Plan", icon: BookOpen, count: subjectWorkPlans.length },
                    { id: "feedback", label: "Feedback", icon: Star, count: studentFeedbackHistory.length },
                    { id: "roles", label: "Roles", icon: Briefcase, count: semesterRoles.length },
                    { id: "documents", label: "Documents", icon: FileText, count: documents.length },
                    { id: "approvals", label: "Career & Approvals", icon: History, count: approvalHistory.length },
                  ].map((tab) => {
                    const Icon = tab.icon;
                    const isActive = activeTab === tab.id;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => setActiveTab(tab.id)}
                        className={cn(
                          "w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-xs font-semibold transition cursor-pointer text-left",
                          isActive
                            ? "bg-gradient-to-r from-[#0a3d7a] to-[#062b5c] text-white shadow-sm"
                            : "text-slate-600 hover:text-slate-900 hover:bg-slate-100",
                        )}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <Icon className="h-4 w-4 shrink-0" />
                          <span className="truncate">{tab.label}</span>
                        </div>
                        {tab.badge && (
                          <span
                            className={cn(
                              "px-1.5 py-0.5 rounded text-[10px] font-bold shrink-0",
                              isActive ? "bg-emerald-500 text-white" : "bg-emerald-100 text-emerald-800",
                            )}
                          >
                            {tab.badge}
                          </span>
                        )}
                        {tab.count != null && !tab.badge && (
                          <span
                            className={cn(
                              "px-2 py-0.5 rounded-full text-[10px] font-bold shrink-0",
                              isActive ? "bg-[#1d8cf8] text-white" : "bg-slate-100 text-slate-600",
                            )}
                          >
                            {tab.count}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>

                <div className="pt-3 border-t border-slate-100 px-3 text-[11px] text-slate-400 font-medium">
                  Academic Record Dossier &bull; Live HRMS
                </div>
              </aside>

              {/* ─── RIGHT MAIN CONTENT AREA ─── */}
              <main
                className={cn(
                  "flex-1 min-w-0 space-y-4",
                  inline
                    ? "w-full rounded-2xl border border-slate-200/80 bg-white p-4 sm:p-5 shadow-xs"
                    : "p-4 sm:p-6 bg-slate-50/60 overflow-y-auto",
                )}
              >

                {/* ══════════════════════════════════════════════════════════════════════
                  TAB 1: ACADEMIC OVERVIEW
                  ══════════════════════════════════════════════════════════════════════ */}
                {activeTab === "overview" && (
                  <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
                    {/* Left Column (7 cols): Today Schedule & Assigned Subjects */}
                    <div className="lg:col-span-7 space-y-4">
                      {/* Today Schedule Timeline */}
                      <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-2xs space-y-3">
                        <div className="flex items-center justify-between pb-2 border-b border-slate-100">
                          <div className="flex items-center gap-2">
                            <CalendarDays className="h-4 w-4 text-brand-600" />
                            <h3 className="text-xs font-bold text-slate-900 uppercase tracking-wider">
                              Teaching Slots on {selectedDate}
                            </h3>
                          </div>
                          <span className="text-[11px] font-semibold text-slate-500">
                            {data.todaySlots.length} Slots Scheduled
                          </span>
                        </div>

                        {data.todaySlots.length === 0 ? (
                          <div className="py-8 text-center text-xs text-slate-400">
                            No teaching slots scheduled for this faculty on {selectedDate}.
                          </div>
                        ) : (
                          <div className="space-y-2">
                            {data.todaySlots.map((s: StaffSlotDetail, idx: number) => (
                              <div
                                key={idx}
                                className={cn(
                                  "flex items-center justify-between p-3 rounded-lg border text-xs transition",
                                  s.isPosted
                                    ? "bg-emerald-50/40 border-emerald-200 text-slate-800"
                                    : "bg-white border-slate-200 text-slate-800",
                                )}
                              >
                                <div className="flex items-center gap-3 min-w-0">
                                  <span className="font-mono font-bold text-xs bg-slate-100 text-slate-800 px-2 py-1 rounded shrink-0">
                                    {s.slotLabel}
                                  </span>
                                  <div className="min-w-0">
                                    <div className="font-bold text-slate-900 truncate">
                                      {s.subjectName}
                                    </div>
                                    <div className="text-[11px] text-slate-500 flex items-center gap-2 mt-0.5">
                                      <span>Sec: {s.sectionName || "A"}</span>
                                      <span>&bull;</span>
                                      <span className="font-mono">{s.startTime || "—"} - {s.endTime || "—"}</span>
                                      <span>&bull;</span>
                                      <span className="capitalize text-slate-600">{s.status}</span>
                                    </div>
                                  </div>
                                </div>

                                <div className="shrink-0">
                                  {s.isPosted ? (
                                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-100 text-emerald-800 border border-emerald-200">
                                      <CheckCircle className="h-3 w-3" />
                                      <span>Posted</span>
                                    </span>
                                  ) : (
                                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-amber-50 text-amber-800 border border-amber-200">
                                      <Clock className="h-3 w-3" />
                                      <span>Pending Posting</span>
                                    </span>
                                  )}
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>

                      {/* Assigned Subjects in Current Term */}
                      <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-2xs space-y-3">
                        <div className="flex items-center justify-between pb-2 border-b border-slate-100">
                          <div className="flex items-center gap-2">
                            <BookOpen className="h-4 w-4 text-purple-600" />
                            <h3 className="text-xs font-bold text-slate-900 uppercase tracking-wider">
                              Assigned Teaching Curriculum
                            </h3>
                          </div>
                          <span className="text-[11px] font-semibold text-slate-500">
                            {data.teachingSubjects.length} Courses
                          </span>
                        </div>

                        {data.teachingSubjects.length === 0 ? (
                          <div className="py-6 text-center text-xs text-slate-400">
                            No active teaching subjects allocated.
                          </div>
                        ) : (
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                            {data.teachingSubjects.map((sub, idx) => (
                              <div key={idx} className="p-3 rounded-lg border border-slate-200 bg-slate-50/50 space-y-1">
                                <div className="font-bold text-xs text-slate-900 truncate" title={sub.subjectName}>
                                  {sub.subjectName}
                                </div>
                                <div className="flex items-center justify-between text-[11px] text-slate-500">
                                  <span className="font-mono text-brand-700 font-semibold">{sub.subjectCode}</span>
                                  <span className="capitalize px-1.5 py-0.2 bg-white rounded border border-slate-200 text-slate-700">
                                    {sub.entryType || "Theory"}
                                  </span>
                                </div>
                                <div className="text-[10px] text-slate-400 pt-0.5">
                                  Sec {sub.sectionName || "A"} {sub.periodsPerWeek ? `&bull; ${sub.periodsPerWeek} Periods/Wk` : ""}
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Right Column (5 cols): Biometric Attendance & Workload Distribution */}
                    <div className="lg:col-span-5 space-y-4">
                      {/* Live Biometric Thumb Logs */}
                      <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-2xs space-y-3">
                        <div className="flex items-center justify-between pb-2 border-b border-slate-100">
                          <div className="flex items-center gap-2">
                            <Fingerprint className="h-4 w-4 text-emerald-600" />
                            <h3 className="text-xs font-bold text-slate-900 uppercase tracking-wider">
                              Biometric Logs ({selectedDate})
                            </h3>
                          </div>
                          <span className="text-[11px] font-mono font-bold text-emerald-700">
                            {attendance?.punches?.length || 0} Punches
                          </span>
                        </div>

                        <div className="grid grid-cols-2 gap-2 text-center">
                          <div className="p-3 rounded-lg bg-emerald-50/50 border border-emerald-100">
                            <span className="text-[11px] font-semibold text-emerald-800 block">Check-in</span>
                            <span className="font-mono font-bold text-sm text-emerald-950 mt-0.5 block">
                              {attendance?.checkInTime || "—"}
                            </span>
                          </div>
                          <div className="p-3 rounded-lg bg-blue-50/50 border border-blue-100">
                            <span className="text-[11px] font-semibold text-blue-800 block">Check-out</span>
                            <span className="font-mono font-bold text-sm text-blue-950 mt-0.5 block">
                              {attendance?.checkOutTime || "—"}
                            </span>
                          </div>
                        </div>

                        {attendance?.punches && attendance.punches.length > 0 ? (
                          <div className="space-y-1.5 pt-1">
                            <span className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider block">
                              Terminal Punch Trail
                            </span>
                            {attendance.punches.map((p, idx) => (
                              <div key={idx} className="flex items-center justify-between p-2 rounded bg-slate-50 border border-slate-100 text-xs font-mono">
                                <span className="font-bold text-slate-800">{p.time}</span>
                                <span className="text-[11px] text-slate-500 font-sans">{p.device || "Biometric ADMS"}</span>
                              </div>
                            ))}
                          </div>
                        ) : (
                          <p className="text-xs text-slate-400 text-center py-2">
                            No biometric device logs recorded for this date.
                          </p>
                        )}
                      </div>

                      {/* Weekly Workload Distribution */}
                      <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-2xs space-y-3">
                        <div className="flex items-center justify-between pb-2 border-b border-slate-100">
                          <div className="flex items-center gap-2">
                            <Clock className="h-4 w-4 text-blue-600" />
                            <h3 className="text-xs font-bold text-slate-900 uppercase tracking-wider">
                              Weekly Workload Allocation
                            </h3>
                          </div>
                          <span className="text-[11px] font-bold text-slate-800">
                            {workloadSummary.totalWeeklyPeriods} Total / Wk
                          </span>
                        </div>

                        <div className="space-y-2 text-xs">
                          <div className="flex items-center justify-between">
                            <span className="text-slate-600">Theory Periods</span>
                            <span className="font-bold text-slate-900">{workloadSummary.theoryPeriods} Periods</span>
                          </div>
                          <div className="w-full bg-slate-100 h-2 rounded-full overflow-hidden">
                            <div
                              className="bg-blue-600 h-full rounded-full"
                              style={{ width: `${workloadSummary.totalWeeklyPeriods > 0 ? (workloadSummary.theoryPeriods / workloadSummary.totalWeeklyPeriods) * 100 : 0}%` }}
                            />
                          </div>

                          <div className="flex items-center justify-between pt-1">
                            <span className="text-slate-600">Practical / Lab Periods</span>
                            <span className="font-bold text-slate-900">{workloadSummary.labPeriods} Periods</span>
                          </div>
                          <div className="w-full bg-slate-100 h-2 rounded-full overflow-hidden">
                            <div
                              className="bg-purple-600 h-full rounded-full"
                              style={{ width: `${workloadSummary.totalWeeklyPeriods > 0 ? (workloadSummary.labPeriods / workloadSummary.totalWeeklyPeriods) * 100 : 0}%` }}
                            />
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {/* ══════════════════════════════════════════════════════════════════════
                  TAB 2: WEEKLY TIMETABLE MATRIX (MATCHING STAFF WORKLOAD TIMETABLE UI)
                  ══════════════════════════════════════════════════════════════════════ */}
                {activeTab === "timetable" && (
                  <div className="bg-white rounded-xl border border-slate-200 p-4 sm:p-5 shadow-2xs">
                    {effectiveTimetable ? (
                      <WorkloadTimetableGrid timetable={effectiveTimetable} embedded />
                    ) : (
                      <div className="py-16 text-center text-xs text-slate-400">
                        No published timetable schedule found for this faculty.
                      </div>
                    )}
                  </div>
                )}

                {/* ══════════════════════════════════════════════════════════════════════
                  TAB 3: ATTENDANCE & TEACHING CALENDAR (COMPLETE MONTHLY DRILLDOWN)
                  ══════════════════════════════════════════════════════════════════════ */}
                {activeTab === "calendar" && (
                  <div className="space-y-4">
                    {/* Month Switcher Toolbar & Monthly Compliance KPI Bar */}
                    <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-2xs space-y-4">
                      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100">
                        <div className="flex items-center gap-3">
                          <div className="flex items-center gap-1 bg-slate-50 p-1 rounded-lg border border-slate-200">
                            <button
                              type="button"
                              onClick={() => shiftMonth(-1)}
                              className="p-1 rounded text-slate-500 hover:bg-white hover:text-slate-900 transition cursor-pointer"
                              title="Previous Month"
                            >
                              <ChevronLeft className="h-4 w-4" />
                            </button>
                            <span className="px-3 font-bold text-xs text-slate-900 font-mono">
                              {selectedMonth}
                            </span>
                            <button
                              type="button"
                              onClick={() => shiftMonth(1)}
                              className="p-1 rounded text-slate-500 hover:bg-white hover:text-slate-900 transition cursor-pointer"
                              title="Next Month"
                            >
                              <ChevronRight className="h-4 w-4" />
                            </button>
                          </div>

                          <button
                            type="button"
                            onClick={() => {
                              const cur = todayIST.slice(0, 7);
                              setSelectedMonth(cur);
                              void loadMonthlyCalendar(cur);
                            }}
                            className="px-2.5 py-1 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md transition cursor-pointer"
                          >
                            Current Month
                          </button>
                        </div>

                        <div className="text-xs text-slate-500 flex items-center gap-2">
                          {loadingCalendar && <InlineLoader />}
                          <span>Showing complete attendance & teaching drilldown for every day of the month.</span>
                        </div>
                      </div>

                      {/* Monthly Summary Statistics Strip */}
                      {monthlyCalendar?.summary && (
                        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2.5 text-center text-xs">
                          <div className="p-2 rounded-lg bg-slate-50 border border-slate-100">
                            <span className="text-[10px] text-slate-400 block">Working Days</span>
                            <span className="font-bold text-slate-900">{monthlyCalendar.summary.workingDays} Days</span>
                          </div>
                          <div className="p-2 rounded-lg bg-emerald-50/70 border border-emerald-100 text-emerald-900">
                            <span className="text-[10px] text-emerald-600 block">Present</span>
                            <span className="font-bold">{monthlyCalendar.summary.presentDays} Days</span>
                          </div>
                          <div className="p-2 rounded-lg bg-amber-50/70 border border-amber-100 text-amber-900">
                            <span className="text-[10px] text-amber-600 block">Late</span>
                            <span className="font-bold">{monthlyCalendar.summary.lateDays} Days</span>
                          </div>
                          <div className="p-2 rounded-lg bg-rose-50/70 border border-rose-100 text-rose-900">
                            <span className="text-[10px] text-rose-600 block">Absent</span>
                            <span className="font-bold">{monthlyCalendar.summary.absentDays} Days</span>
                          </div>
                          <div className="p-2 rounded-lg bg-purple-50/70 border border-purple-100 text-purple-900">
                            <span className="text-[10px] text-purple-600 block">Leave / OD</span>
                            <span className="font-bold">{monthlyCalendar.summary.leaveDays + monthlyCalendar.summary.odDays} Days</span>
                          </div>
                          <div className="p-2 rounded-lg bg-blue-50/70 border border-blue-100 text-blue-900">
                            <span className="text-[10px] text-blue-600 block">Attendance Rate</span>
                            <span className="font-bold">{monthlyCalendar.summary.attendancePercent}%</span>
                          </div>
                          <div className="p-2 rounded-lg bg-slate-50 border border-slate-100">
                            <span className="text-[10px] text-slate-400 block">Slots Allocated</span>
                            <span className="font-bold text-slate-900">{monthlyCalendar.summary.totalSlotsAllocated} Slots</span>
                          </div>
                          <div className="p-2 rounded-lg bg-emerald-50/70 border border-emerald-100 text-emerald-900">
                            <span className="text-[10px] text-emerald-600 block">Slots Posted</span>
                            <span className="font-bold">{monthlyCalendar.summary.totalSlotsPosted} ({monthlyCalendar.summary.postingComplianceRate}%)</span>
                          </div>
                        </div>
                      )}
                    </div>

                    {/* ─── 7-Day Calendar Grid ─── */}
                    <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-2xs space-y-2">
                      {/* Weekday Headers */}
                      <div className="grid grid-cols-7 gap-2 text-center text-xs font-bold text-slate-500 uppercase tracking-wider py-1 border-b border-slate-100">
                        <span className="text-rose-600">Sun</span>
                        <span>Mon</span>
                        <span>Tue</span>
                        <span>Wed</span>
                        <span>Thu</span>
                        <span>Fri</span>
                        <span>Sat</span>
                      </div>

                      {/* Month Days Grid */}
                      <div className="grid grid-cols-7 gap-2">
                        {/* Empty padding slots before 1st of month */}
                        {Array.from({ length: firstDayDowIndex }).map((_, idx) => (
                          <div key={`empty-${idx}`} className="h-24 rounded-lg bg-slate-50/40 border border-dashed border-slate-100" />
                        ))}

                        {calendarDays.map((day) => {
                          const isSelected = selectedCalDay?.date === day.date;
                          const isToday = day.date === todayIST;

                          const statusBg: Record<string, string> = {
                            present: "bg-emerald-50 text-emerald-800 border-emerald-200",
                            late: "bg-amber-50 text-amber-800 border-amber-200",
                            absent: "bg-rose-50 text-rose-800 border-rose-200",
                            leave: "bg-purple-50 text-purple-800 border-purple-200",
                            od: "bg-blue-50 text-blue-800 border-blue-200",
                            weekend: "bg-slate-50 text-slate-400 border-slate-100",
                            scheduled: "bg-slate-50 text-slate-600 border-slate-200",
                          };

                          return (
                            <div
                              key={day.date}
                              onClick={() => {
                                setSelectedCalDay(day);
                                setDateDetailModalDay(day);
                              }}
                              className={cn(
                                "min-h-[105px] p-2 rounded-lg border text-xs flex flex-col justify-between transition cursor-pointer hover:shadow-xs",
                                isSelected
                                  ? "ring-2 ring-brand-600 bg-brand-50/20 border-brand-300"
                                  : isToday
                                    ? "border-blue-400 bg-blue-50/10"
                                    : "bg-white border-slate-200 hover:border-slate-300",
                              )}
                            >
                              {/* Day Header: Date number & Today ring */}
                              <div className="flex items-center justify-between">
                                <span
                                  className={cn(
                                    "font-bold text-xs h-5 w-5 rounded-full flex items-center justify-center",
                                    isToday ? "bg-brand-600 text-white" : "text-slate-800",
                                  )}
                                >
                                  {day.dayNumber}
                                </span>

                                {/* Attendance Badge */}
                                <span
                                  className={cn(
                                    "px-1.5 py-0.2 rounded-full text-[9px] font-bold border truncate max-w-[70px]",
                                    statusBg[day.attendance.status] || "bg-slate-50 text-slate-600",
                                  )}
                                >
                                  {day.attendance.displayStatus}
                                </span>
                              </div>

                              {/* Attendance Timings */}
                              <div className="py-1">
                                {day.attendance.checkInTime ? (
                                  <div className="font-mono text-[9px] text-slate-600 truncate">
                                    {day.attendance.checkInTime}
                                    {day.attendance.checkOutTime ? ` - ${day.attendance.checkOutTime}` : ""}
                                  </div>
                                ) : (
                                  <div className="text-[9px] text-slate-300 italic">—</div>
                                )}
                              </div>

                              {/* Teaching Slots Allocation & Posting Pill */}
                              <div className="pt-1 border-t border-slate-100">
                                {day.isWeekend ? (
                                  <span className="text-[9px] text-slate-400">Weekly Off</span>
                                ) : day.teaching.allocatedCount === 0 ? (
                                  <span className="text-[9px] text-slate-400">0 Slots (Free)</span>
                                ) : (
                                  <div
                                    className={cn(
                                      "px-1.5 py-0.5 rounded text-[9px] font-semibold flex items-center justify-between border",
                                      day.teaching.postedCount === day.teaching.allocatedCount && day.teaching.allocatedCount > 0
                                        ? "bg-emerald-50 text-emerald-800 border-emerald-200"
                                        : day.teaching.postedCount > 0
                                          ? "bg-blue-50 text-blue-800 border-blue-200"
                                          : "bg-amber-50 text-amber-800 border-amber-200",
                                    )}
                                  >
                                    <span>{day.teaching.allocatedCount} Slots</span>
                                    <span className="font-mono">
                                      {day.teaching.postedCount}/{day.teaching.allocatedCount}p
                                    </span>
                                  </div>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>

                    {/* ─── Selected Day Complete Drilldown Card ─── */}
                    {selectedCalDay && (
                      <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-2xs space-y-4 animate-in fade-in duration-150">
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-100">
                          <div className="flex items-center gap-3">
                            <div className="h-10 w-10 rounded-xl bg-brand-50 border border-brand-200 text-brand-700 flex flex-col items-center justify-center font-bold">
                              <span className="text-xs uppercase">{selectedCalDay.dayOfWeek}</span>
                              <span className="text-sm leading-none">{selectedCalDay.dayNumber}</span>
                            </div>
                            <div>
                              <h3 className="font-bold text-sm text-slate-900">
                                Day Drilldown: {selectedCalDay.date} ({selectedCalDay.dayOfWeek})
                              </h3>
                              <p className="text-xs text-slate-500 mt-0.5">
                                Status: <strong className="text-slate-800">{selectedCalDay.attendance.displayStatus}</strong>
                                {selectedCalDay.attendance.checkInTime ? ` • Check-in: ${selectedCalDay.attendance.checkInTime}` : ""}
                                {selectedCalDay.attendance.checkOutTime ? ` • Check-out: ${selectedCalDay.attendance.checkOutTime}` : ""}
                                {selectedCalDay.attendance.punchCount > 0 ? ` • ${selectedCalDay.attendance.punchCount} Punches` : ""}
                              </p>
                            </div>
                          </div>

                          <div className="flex items-center gap-2">
                            <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-slate-100 text-slate-700">
                              {selectedCalDay.teaching.allocatedCount} Slots Allocated
                            </span>
                            <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200">
                              {selectedCalDay.teaching.postedCount} Posted
                            </span>
                            {selectedCalDay.teaching.pendingCount > 0 && (
                              <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-amber-50 text-amber-800 border border-amber-200">
                                {selectedCalDay.teaching.pendingCount} Pending
                              </span>
                            )}
                          </div>
                        </div>

                        {/* Day's Slot-by-Slot Table */}
                        <div className="space-y-2">
                          <h4 className="text-xs font-bold text-slate-700 uppercase tracking-wider">
                            Slot-wise Class Allocation & Posting Breakdown
                          </h4>

                          {selectedCalDay.teaching.slots.length === 0 ? (
                            <div className="p-6 text-center text-xs text-slate-400 bg-slate-50 rounded-lg">
                              {selectedCalDay.isWeekend ? "Sunday — No teaching slots scheduled." : "No slots allotted for this faculty on this day (Free Day)."}
                            </div>
                          ) : (
                            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
                              {selectedCalDay.teaching.slots.map((slot, idx) => (
                                <div
                                  key={idx}
                                  className={cn(
                                    "p-3 rounded-lg border text-xs space-y-1.5 transition",
                                    slot.isPosted
                                      ? "bg-emerald-50/50 border-emerald-200"
                                      : "bg-slate-50/70 border-slate-200",
                                  )}
                                >
                                  <div className="flex items-center justify-between">
                                    <span className="font-mono font-bold text-xs bg-white text-slate-800 px-2 py-0.5 rounded border border-slate-200">
                                      {slot.slotLabel}
                                    </span>
                                    <span className="text-slate-500 font-mono text-[11px]">
                                      {slot.startTime || "—"} - {slot.endTime || "—"}
                                    </span>
                                  </div>

                                  <div className="font-bold text-slate-900 truncate" title={slot.subjectName}>
                                    {slot.subjectName}
                                  </div>

                                  <div className="flex items-center justify-between text-[11px] text-slate-500">
                                    <span className="font-mono text-brand-700 font-semibold">{slot.subjectCode || "—"}</span>
                                    <span>Sec: {slot.sectionName || "A"}</span>
                                  </div>

                                  <div className="pt-1.5 border-t border-slate-100 flex items-center justify-between text-[11px]">
                                    {slot.substitutionType === "taken_by_substitute" ? (
                                      <span className="inline-flex items-center gap-1 font-semibold text-purple-700 bg-purple-50 px-1.5 py-0.5 rounded border border-purple-200">
                                        <ArrowRightLeft className="h-3 w-3 text-purple-600" />
                                        <span>Substituted &bull; {slot.postedByName ? `Taken by ${slot.postedByName}` : "Taken by Substitute"}</span>
                                      </span>
                                    ) : slot.substitutionType === "covered_as_substitute" ? (
                                      <span className="inline-flex items-center gap-1 font-semibold text-blue-700 bg-blue-50 px-1.5 py-0.5 rounded border border-blue-200">
                                        <Users className="h-3 w-3 text-blue-600" />
                                        <span>Substituted &bull; {slot.allottedFacultyName ? `Covered for ${slot.allottedFacultyName}` : "Covered as Substitute"}</span>
                                      </span>
                                    ) : slot.substitutionType === "assigned_substitute" ? (
                                      <span className="inline-flex items-center gap-1 font-semibold text-amber-700 bg-amber-50 px-1.5 py-0.5 rounded border border-amber-200">
                                        <ArrowRightLeft className="h-3 w-3 text-amber-600" />
                                        <span>Substitute Assigned: {slot.postedByName}</span>
                                      </span>
                                    ) : slot.isPosted ? (
                                      <span className="inline-flex items-center gap-1 font-semibold text-emerald-700 text-[11px]">
                                        <CheckCircle className="h-3 w-3" /> Posted (Self)
                                      </span>
                                    ) : (
                                      <span className="inline-flex items-center gap-1 font-semibold text-amber-700 text-[11px]">
                                        <Clock className="h-3 w-3" /> Pending Posting
                                      </span>
                                    )}
                                    {slot.postedAt && (
                                      <span className="text-[10px] text-slate-400 font-mono">
                                        {slot.postedAt.split(" ")[1] || ""}
                                      </span>
                                    )}
                                  </div>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>

                        {/* Day's In & Out Thumb Only */}
                        {(selectedCalDay.attendance.checkInTime || (selectedCalDay.attendance.punches && selectedCalDay.attendance.punches.length > 0)) && (
                          <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center gap-3 text-xs">
                            <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                              Biometric:
                            </span>
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-900 border border-emerald-200 font-mono font-semibold">
                              <Fingerprint className="h-3.5 w-3.5 text-emerald-600" />
                              <span>In: {selectedCalDay.attendance.checkInTime || selectedCalDay.attendance.punches?.[0]?.time || "—"}</span>
                              {selectedCalDay.attendance.punches?.[0]?.device && (
                                <span className="text-[10px] text-slate-500 font-sans font-normal">({selectedCalDay.attendance.punches[0].device})</span>
                              )}
                            </span>
                            {selectedCalDay.attendance.checkOutTime && (
                              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-blue-50 text-blue-900 border border-blue-200 font-mono font-semibold">
                                <Fingerprint className="h-3.5 w-3.5 text-blue-600" />
                                <span>Out: {selectedCalDay.attendance.checkOutTime}</span>
                                {selectedCalDay.attendance.punches && selectedCalDay.attendance.punches.length > 1 && selectedCalDay.attendance.punches[selectedCalDay.attendance.punches.length - 1]?.device && (
                                  <span className="text-[10px] text-slate-500 font-sans font-normal">({selectedCalDay.attendance.punches[selectedCalDay.attendance.punches.length - 1].device})</span>
                                )}
                              </span>
                            )}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}

                {/* ══════════════════════════════════════════════════════════════════════
                  TAB 4: HRMS EMPLOYMENT & IDENTITY (LIVE HRMS DATA)
                  ══════════════════════════════════════════════════════════════════════ */}
                {activeTab === "personal" && (
                  <div className="space-y-4">
                    {/* Live HRMS Notice Banner */}
                    <div className="flex items-center justify-between p-3.5 rounded-xl border border-emerald-200 bg-emerald-50/70 text-emerald-900 text-xs">
                      <div className="flex items-center gap-2.5">
                        <Sparkles className="h-4 w-4 text-emerald-600 shrink-0" />
                        <div>
                          <span className="font-bold">Live Synchronized Record from Campo HRMS Master</span>
                          <p className="text-[11px] text-emerald-700 mt-0.5">
                            Personal, demographic, and appointment records are dynamically read from the centralized HRMS database. No duplicate data entry required.
                          </p>
                        </div>
                      </div>
                      <span className="font-mono text-[11px] font-bold bg-white text-emerald-800 px-2 py-1 rounded border border-emerald-200 shrink-0">
                        ID: {staff.code}
                      </span>
                    </div>

                    {/* 4 Distinct Faculty Information Cards */}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      {/* Card 1: Institutional & Appointment Profile */}
                      <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-2xs space-y-3">
                        <div className="flex items-center gap-2 pb-2 border-b border-slate-100 text-brand-700">
                          <Building2 className="h-4 w-4" />
                          <h3 className="text-xs font-bold text-slate-900 uppercase tracking-wider">
                            Institutional Appointment
                          </h3>
                        </div>

                        <div className="grid grid-cols-2 gap-y-3 text-xs">
                          <div>
                            <span className="text-slate-400 block text-[11px]">Employee ID</span>
                            <span className="font-mono font-bold text-slate-900">{staff.code}</span>
                          </div>
                          <div>
                            <span className="text-slate-400 block text-[11px]">Official Designation</span>
                            <span className="font-semibold text-slate-800">{staff.designation}</span>
                          </div>
                          <div>
                            <span className="text-slate-400 block text-[11px]">Academic Department</span>
                            <span className="font-semibold text-slate-800">{staff.department || "—"}</span>
                          </div>
                          <div>
                            <span className="text-slate-400 block text-[11px]">Institution / Campus</span>
                            <span className="font-semibold text-slate-800">{staff.college || staff.division}</span>
                          </div>
                          <div>
                            <span className="text-slate-400 block text-[11px]">Date of Joining</span>
                            <span className="font-semibold text-slate-900">{personal?.dateOfJoining || staff.dateOfJoining || "—"}</span>
                          </div>
                          <div>
                            <span className="text-slate-400 block text-[11px]">Employment Status</span>
                            <span className="font-semibold text-emerald-700">{personal?.employmentStatus || "Active"}</span>
                          </div>
                          <div>
                            <span className="text-slate-400 block text-[11px]">Employee Group</span>
                            <span className="font-semibold text-brand-700">{staff.employeeGroup || "Teaching Faculty"}</span>
                          </div>
                          <div>
                            <span className="text-slate-400 block text-[11px]">Reporting Authority</span>
                            <span className="font-semibold text-slate-800">{personal?.reportingOfficer || "Principal / HOD"}</span>
                          </div>
                        </div>
                      </div>

                      {/* Card 2: Personal & Demographics */}
                      <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-2xs space-y-3">
                        <div className="flex items-center gap-2 pb-2 border-b border-slate-100 text-purple-700">
                          <User className="h-4 w-4" />
                          <h3 className="text-xs font-bold text-slate-900 uppercase tracking-wider">
                            Personal & Demographics
                          </h3>
                        </div>

                        <div className="grid grid-cols-2 gap-y-3 text-xs">
                          <div>
                            <span className="text-slate-400 block text-[11px]">Full Name</span>
                            <span className="font-semibold text-slate-900">{staff.name}</span>
                          </div>
                          <div>
                            <span className="text-slate-400 block text-[11px]">Gender</span>
                            <span className="font-semibold text-slate-800">{personal?.gender || staff.gender || "—"}</span>
                          </div>
                          <div>
                            <span className="text-slate-400 block text-[11px]">Date of Birth</span>
                            <span className="font-semibold text-slate-900">{personal?.dob || "—"}</span>
                          </div>
                          <div>
                            <span className="text-slate-400 block text-[11px]">Blood Group</span>
                            <span className="font-semibold text-rose-700">{personal?.bloodGroup || "—"}</span>
                          </div>
                          <div>
                            <span className="text-slate-400 block text-[11px]">Marital Status</span>
                            <span className="font-semibold text-slate-800">{personal?.maritalStatus || "—"}</span>
                          </div>
                          <div>
                            <span className="text-slate-400 block text-[11px]">Nationality</span>
                            <span className="font-semibold text-slate-800">{personal?.nationality || "Indian"}</span>
                          </div>
                        </div>
                      </div>

                      {/* Card 3: Contact & Communication */}
                      <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-2xs space-y-3">
                        <div className="flex items-center gap-2 pb-2 border-b border-slate-100 text-blue-700">
                          <Mail className="h-4 w-4" />
                          <h3 className="text-xs font-bold text-slate-900 uppercase tracking-wider">
                            Contact & Communication
                          </h3>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-y-3 text-xs">
                          <div>
                            <span className="text-slate-400 block text-[11px]">Official / Primary Email</span>
                            <span className="font-medium text-slate-900 truncate block">{personal?.officialEmail || staff.email || "—"}</span>
                          </div>
                          <div>
                            <span className="text-slate-400 block text-[11px]">Personal Email</span>
                            <span className="font-medium text-slate-900 truncate block">{personal?.personalEmail || "—"}</span>
                          </div>
                          <div>
                            <span className="text-slate-400 block text-[11px]">Mobile Number</span>
                            <span className="font-mono font-medium text-slate-900">{personal?.mobileNumber || staff.phone || "—"}</span>
                          </div>
                          <div>
                            <span className="text-slate-400 block text-[11px]">Emergency Contact</span>
                            <span className="font-medium text-slate-900">
                              {personal?.emergencyContactName ? `${personal.emergencyContactName} (${personal.emergencyContactPhone || ""})` : "—"}
                            </span>
                          </div>
                          <div className="sm:col-span-2">
                            <span className="text-slate-400 block text-[11px]">Residential Address</span>
                            <span className="font-medium text-slate-800">
                              {personal?.currentAddress || "—"}, {personal?.district || ""}, {personal?.state || ""} {personal?.pincode ? `- ${personal.pincode}` : ""}
                            </span>
                          </div>
                        </div>
                      </div>

                      {/* Card 4: Academic Background & Statutory Identity */}
                      <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-2xs space-y-3">
                        <div className="flex items-center gap-2 pb-2 border-b border-slate-100 text-amber-700">
                          <GraduationCap className="h-4 w-4" />
                          <h3 className="text-xs font-bold text-slate-900 uppercase tracking-wider">
                            Qualifications & Statutory IDs
                          </h3>
                        </div>

                        <div className="grid grid-cols-2 gap-y-3 text-xs">
                          <div>
                            <span className="text-slate-400 block text-[11px]">Highest Degree</span>
                            <span className="font-bold text-slate-900">{personal?.highestQualification || staff.qualification || "—"}</span>
                          </div>
                          <div>
                            <span className="text-slate-400 block text-[11px]">Specialization</span>
                            <span className="font-medium text-slate-800">{personal?.specialization || "Engineering"}</span>
                          </div>
                          <div>
                            <span className="text-slate-400 block text-[11px]">Total Experience</span>
                            <span className="font-medium text-slate-900">{personal?.totalExperienceYears ? `${personal.totalExperienceYears} Years` : "—"}</span>
                          </div>
                          <div>
                            <span className="text-slate-400 block text-[11px]">PAN Card</span>
                            <span className="font-mono font-semibold text-slate-800">{personal?.panNumber || "—"}</span>
                          </div>
                          <div>
                            <span className="text-slate-400 block text-[11px]">Aadhaar Number</span>
                            <span className="font-mono font-semibold text-slate-800">
                              {personal?.aadhaarNumber ? `•••• •••• ${personal.aadhaarNumber.slice(-4)}` : "—"}
                            </span>
                          </div>
                          <div>
                            <span className="text-slate-400 block text-[11px]">UAN / PF Number</span>
                            <span className="font-mono text-slate-800">{personal?.uanNumber || personal?.pfNumber || "—"}</span>
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {/* ══════════════════════════════════════════════════════════════════════
                  TAB 5: CERTIFICATIONS, RESEARCH & ACHIEVEMENTS
                  ══════════════════════════════════════════════════════════════════════ */}
                {activeTab === "achievements" && (
                  <div className="space-y-4">
                    {/* Achievements Section Header */}
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 bg-white rounded-2xl border border-slate-200/80 shadow-2xs">
                      <div className="flex items-center gap-3">
                        <div className="p-2.5 rounded-xl bg-sky-50 text-brand-700 border border-sky-200/70 shrink-0">
                          <Award className="h-5 w-5" />
                        </div>
                        <div>
                          <h3 className="text-sm sm:text-base font-bold text-slate-900">Achievements</h3>
                          <p className="text-xs text-slate-500">
                            Record your awards, certificates, trainings and other accomplishments.
                          </p>
                        </div>
                      </div>
                      <Button
                        type="button"
                        variant="primary"
                        size="sm"
                        onClick={() => setIsAddAchievementOpen(true)}
                        className="gap-1.5 text-xs rounded-xl px-4 py-2 bg-[#08356e] hover:bg-[#062a57] text-white shadow-sm self-start sm:self-auto"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        <span>Submit New Achievement</span>
                      </Button>
                    </div>

                    {/* Top Filter Strip */}
                    <div className="flex flex-wrap items-center justify-between gap-3 p-3 bg-white rounded-2xl border border-slate-200/80 shadow-2xs">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-xs font-bold text-slate-500 uppercase tracking-wider flex items-center gap-1">
                          <Filter className="h-3 w-3" /> Filter:
                        </span>
                        <select
                          value={achievementCatFilter}
                          onChange={(e) => setAchievementCatFilter(e.target.value)}
                          className="py-1.5 px-3 text-xs rounded-xl border border-slate-200 bg-slate-50 font-medium text-slate-800 outline-none focus:border-brand-600"
                        >
                          <option value="all">All Categories ({achievements.length})</option>
                          {ACHIEVEMENT_CATEGORIES.map((cat) => (
                            <option key={cat} value={cat}>
                              {cat}
                            </option>
                          ))}
                        </select>

                        <select
                          value={achievementStatusFilter}
                          onChange={(e) => setAchievementStatusFilter(e.target.value)}
                          className="py-1.5 px-3 text-xs rounded-xl border border-slate-200 bg-slate-50 font-medium text-slate-800 outline-none focus:border-brand-600"
                        >
                          <option value="all">All Statuses</option>
                          <option value="approved">Approved / Verified</option>
                          <option value="pending_hod">Pending HOD Review</option>
                          <option value="pending_principal">Pending Principal Approval</option>
                          <option value="submitted">Submitted</option>
                          <option value="rejected">Rejected</option>
                        </select>
                      </div>

                      <div className="inline-flex items-center rounded-xl border border-slate-200 bg-slate-50 p-0.5">
                        <button
                          type="button"
                          onClick={() => setAchievementViewMode("list")}
                          className={cn(
                            "p-1.5 rounded-lg transition cursor-pointer",
                            achievementViewMode === "list"
                              ? "bg-[#08356e] text-white shadow-2xs"
                              : "text-slate-500 hover:text-slate-800",
                          )}
                          title="List view"
                        >
                          <List className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setAchievementViewMode("grid")}
                          className={cn(
                            "p-1.5 rounded-lg transition cursor-pointer",
                            achievementViewMode === "grid"
                              ? "bg-[#08356e] text-white shadow-2xs"
                              : "text-slate-500 hover:text-slate-800",
                          )}
                          title="Grid view"
                        >
                          <Grid className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>

                    {filteredAchievements.length === 0 ? (
                      <div className="p-12 text-center bg-white rounded-2xl border border-slate-200 space-y-3">
                        <Award className="h-10 w-10 text-slate-300 mx-auto" />
                        <h4 className="font-bold text-slate-800 text-sm">No Achievements Found</h4>
                        <p className="text-xs text-slate-500 max-w-sm mx-auto">
                          Record professional publications, certifications, patents, books, and FDP participations for verification by HOD and Principal.
                        </p>
                        <Button
                          type="button"
                          variant="secondary"
                          size="sm"
                          onClick={() => setIsAddAchievementOpen(true)}
                        >
                          + Submit Achievement
                        </Button>
                      </div>
                    ) : (
                      <div
                        className={cn(
                          achievementViewMode === "grid"
                            ? "grid grid-cols-1 md:grid-cols-2 gap-3"
                            : "space-y-3",
                        )}
                      >
                        {filteredAchievements.map((ach) => {
                          const statusMeta = getAchievementStatusMeta(ach.status);

                          return (
                            <div
                              key={ach.id}
                              onClick={() => openAchievementModal(ach)}
                              className={cn(
                                "bg-white rounded-2xl border border-slate-200 border-l-4 p-4 shadow-2xs hover:border-slate-300 transition space-y-3 cursor-pointer",
                                statusMeta.border,
                              )}
                            >
                              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                                <div className="space-y-1 min-w-0">
                                  <div className="flex flex-wrap items-center gap-2">
                                    <span className="text-[10px] font-bold uppercase tracking-wider text-brand-700 bg-brand-50 px-2 py-0.5 rounded border border-brand-200/50">
                                      {ach.category}
                                    </span>
                                    <span className={cn("px-2 py-0.5 rounded-full text-[10px] font-bold border", statusMeta.badge)}>
                                      {statusMeta.label}
                                    </span>
                                    {ach.academicYear && (
                                      <span className="text-[10px] text-slate-400 font-mono">
                                        AY: {ach.academicYear} (Sem {ach.semester || 1})
                                      </span>
                                    )}
                                  </div>

                                  <h4 className="font-bold text-slate-900 text-sm">
                                    {ach.title}
                                  </h4>

                                  {(ach.publicationName || ach.issuingOrganization) && (
                                    <p className="text-xs text-slate-600 font-medium">
                                      {ach.publicationName} {ach.issuingOrganization ? `• ${ach.issuingOrganization}` : ""}
                                    </p>
                                  )}
                                </div>

                                <div className="shrink-0 flex items-center gap-1.5 pt-1 sm:pt-0">
                                  {canEditAchievement(ach) && (
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        openAchievementModal(ach, true);
                                      }}
                                      className="inline-flex items-center gap-1 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 border border-slate-200 px-2.5 py-1 rounded-md transition cursor-pointer"
                                      title="Edit achievement"
                                    >
                                      <Pencil className="h-3 w-3" />
                                      <span>Edit</span>
                                    </button>
                                  )}

                                  {canReviewAchievement(ach) && (
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        setReviewAchievementTarget(ach);
                                      }}
                                      className="text-xs font-semibold text-brand-700 bg-brand-50 hover:bg-brand-100 border border-brand-200 px-2.5 py-1 rounded-md transition cursor-pointer"
                                    >
                                      Review
                                    </button>
                                  )}

                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      void handleDeleteAchievement(ach.id);
                                    }}
                                    className="p-1 rounded text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition cursor-pointer"
                                    title="Delete record"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </button>
                                </div>
                              </div>

                              {ach.description && (
                                <p className="text-xs text-slate-600 bg-slate-50 p-2.5 rounded-lg border border-slate-100">
                                  {ach.description}
                                </p>
                              )}

                              {/* Metadata line: DOI, Publication Date, Supporting docs */}
                              <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-slate-100 text-xs text-slate-500">
                                <div className="flex flex-wrap items-center gap-3">
                                  {ach.publicationDate && (
                                    <span>Date: <strong className="text-slate-700">{ach.publicationDate}</strong></span>
                                  )}
                                  {ach.certificateNumberOrDoi && (
                                    <span>DOI / Ref: <strong className="font-mono text-slate-700">{ach.certificateNumberOrDoi}</strong></span>
                                  )}
                                </div>

                                {ach.documents && ach.documents.length > 0 && (
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    {ach.documents.map((d) => (
                                      <button
                                        key={d.id}
                                        type="button"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          setDocumentPreviewTarget({ title: d.fileName, url: d.fileUrl, type: d.fileType });
                                        }}
                                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-brand-600 bg-brand-50/70 border border-brand-200 px-2 py-0.5 rounded hover:bg-brand-100 transition cursor-pointer"
                                      >
                                        <FileText className="h-3 w-3" />
                                        <span className="truncate max-w-[130px]">{d.fileName}</span>
                                        <Eye className="h-2.5 w-2.5 opacity-60" />
                                      </button>
                                    ))}
                                  </div>
                                )}
                              </div>

                              {/* Remarks if rejected or reviewed */}
                              {(ach.hodRemarks || ach.principalRemarks || ach.rejectionRemarks) && (
                                <div className="text-[11px] p-2 rounded bg-slate-50 border border-slate-200 text-slate-700 space-y-1">
                                  {ach.hodRemarks && <div><strong>HOD Remarks:</strong> {ach.hodRemarks}</div>}
                                  {ach.principalRemarks && <div><strong>Principal Remarks:</strong> {ach.principalRemarks}</div>}
                                  {ach.rejectionRemarks && <div className="text-rose-700"><strong>Rejection Reason:</strong> {ach.rejectionRemarks}</div>}
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}

                {/* ══════════════════════════════════════════════════════════════════════
                  TAB 6: SEMESTER TEACHING HISTORY & SYLLABUS
                  ══════════════════════════════════════════════════════════════════════ */}
                {activeTab === "semester_history" && (
                  <div className="space-y-4">
                    <div className="flex items-center justify-between p-3.5 bg-white rounded-xl border border-slate-200">
                      <div>
                        <h3 className="font-bold text-xs text-slate-900 uppercase tracking-wider">
                          Semester-wise Subject Handling & Teaching Progress
                        </h3>
                        <p className="text-[11px] text-slate-500 mt-0.5">
                          Historical syllabus progression, classes allotted vs scheduled vs taken from published timetables.
                        </p>
                      </div>
                      <span className="font-mono text-xs font-bold text-slate-700 bg-slate-100 px-2.5 py-1 rounded">
                        {semesterAcademicHistory.length} Terms Handled
                      </span>
                    </div>

                    {semesterAcademicHistory.length === 0 ? (
                      <div className="p-10 text-center bg-white rounded-xl border border-slate-200 text-slate-400 text-xs">
                        No historical semester teaching logs found for this faculty member.
                      </div>
                    ) : (
                      <div className="space-y-3">
                        {semesterAcademicHistory.map((item, idx) => (
                          <div key={idx} className="bg-white rounded-xl border border-slate-200 p-4 shadow-2xs space-y-3.5">
                            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                              <div>
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="font-mono font-bold text-xs bg-brand-50 text-brand-700 px-2 py-0.5 rounded border border-brand-200/50">
                                    {item.academicYear} &bull; Sem {item.semester}
                                  </span>
                                  <span className="text-xs font-semibold text-slate-700 bg-slate-100 px-2 py-0.5 rounded">
                                    Sec: {item.sectionName}
                                  </span>
                                  {item.semDuration && (
                                    <span className="text-[11px] font-mono text-slate-500 bg-slate-50 border border-slate-200 px-2 py-0.5 rounded">
                                      🗓️ {item.semDuration}
                                    </span>
                                  )}
                                </div>
                                <h4 className="font-bold text-slate-900 text-sm mt-1.5">
                                  {item.subjectName} <span className="font-mono font-medium text-slate-500 text-xs">({item.subjectCode})</span>
                                </h4>
                              </div>

                              <div className="sm:text-right flex sm:flex-col items-center sm:items-end justify-between gap-1">
                                <div className="flex items-baseline gap-1.5">
                                  <span className="font-black text-base text-slate-900">{item.completionPercent}%</span>
                                  <span className="text-[11px] font-semibold text-slate-500">Syllabus Progress</span>
                                </div>
                                <div className="flex items-center gap-2 text-[10px]">
                                  <span className="font-mono text-slate-500">
                                    {item.classesTaken} / {item.totalSemesterSlots || item.periodsAllotted * 16} Target Periods
                                  </span>
                                  <span
                                    className={cn(
                                      "px-1.5 py-0.2 rounded font-bold",
                                      item.compliancePercent === 100
                                        ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                                        : "bg-amber-50 text-amber-700 border border-amber-200",
                                    )}
                                  >
                                    {item.compliancePercent}% On Pace
                                  </span>
                                </div>
                              </div>
                            </div>

                            {/* Progress Bar with Target Milestone */}
                            <div className="space-y-1">
                              <div className="w-full bg-slate-100 h-2.5 rounded-full overflow-hidden">
                                <div
                                  className={cn(
                                    "h-full rounded-full transition-all",
                                    item.completionPercent >= 75
                                      ? "bg-emerald-500"
                                      : item.completionPercent >= 40
                                        ? "bg-blue-600"
                                        : "bg-brand-600",
                                  )}
                                  style={{ width: `${Math.min(100, item.completionPercent)}%` }}
                                />
                              </div>
                            </div>

                            {/* Detailed Metric Columns with Variances & Differences */}
                            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-2 text-center text-xs pt-1 border-t border-slate-100">
                              {/* 1. Allotted Target (Clickable for Day Breakdown) */}
                              <button
                                type="button"
                                onClick={() => {
                                  setExpandedTargetHistoryIdx(expandedTargetHistoryIdx === idx ? null : idx);
                                }}
                                className={cn(
                                  "p-2 rounded-lg border text-center transition-colors cursor-pointer",
                                  expandedTargetHistoryIdx === idx
                                    ? "bg-brand-50 border-brand-400 ring-1 ring-brand-300"
                                    : "bg-slate-50 border-slate-200/80 hover:border-brand-300 hover:bg-brand-50/40",
                                )}
                                title="Click to view day-wise semester target breakdown"
                              >
                                <span className="text-[10px] text-slate-500 block font-medium">Semester Target</span>
                                <span className="font-bold text-slate-900 text-sm">
                                  {item.totalSemesterSlots || item.periodsAllotted * 16}
                                </span>
                                <span className="text-[9px] text-brand-700 font-semibold block mt-0.5">
                                  {item.periodsAllotted}/wk &bull; {item.semesterWeeks || 16}w · View days
                                </span>
                              </button>

                              {/* 2. Scheduled to Date */}
                              <div className="p-2 rounded-lg bg-blue-50/50 border border-blue-100 text-blue-900">
                                <span className="text-[10px] text-blue-600 block font-medium">Scheduled</span>
                                <span className="font-bold text-sm">{item.classesScheduled}</span>
                                <span className="text-[9px] text-blue-400 block mt-0.5">Calendar Slots</span>
                              </div>

                              {/* 3. Faculty Present on Class Dates */}
                              <div className="p-2 rounded-lg bg-emerald-50/50 border border-emerald-100 text-emerald-900">
                                <span className="text-[10px] text-emerald-600 block font-medium">Faculty Present</span>
                                <span className="font-bold text-sm">{item.classesPresent}</span>
                                <span className="text-[9px] text-emerald-500 block mt-0.5">
                                  {item.classesScheduled > 0 ? `${Math.round((item.classesPresent / item.classesScheduled) * 100)}%` : "100%"} Attendance
                                </span>
                              </div>

                              {/* 4. Classes Taught / Taken */}
                              <div className="p-2 rounded-lg bg-purple-50/50 border border-purple-100 text-purple-900">
                                <span className="text-[10px] text-purple-600 block font-medium">Classes Taught</span>
                                <span className="font-bold text-sm">{item.classesTaken}</span>
                                <span className="text-[9px] text-purple-500 block mt-0.5">Attendance Posted</span>
                              </div>

                              {/* 5. Pending Backlog (Scheduled - Taken) */}
                              <div
                                className={cn(
                                  "p-2 rounded-lg border",
                                  item.classesPending > 0
                                    ? "bg-amber-50 text-amber-900 border-amber-200"
                                    : "bg-slate-50 text-slate-600 border-slate-100",
                                )}
                              >
                                <span className="text-[10px] block font-medium">Pending to Post</span>
                                <span className="font-bold text-sm">{item.classesPending}</span>
                                <span className="text-[9px] block mt-0.5 text-slate-400">
                                  {item.classesPending > 0 ? "⚠️ Backlog" : "✓ No Backlog"}
                                </span>
                              </div>

                              {/* 6. Remaining Target Difference (Total Semester Slots - Taken) */}
                              <div className="p-2 rounded-lg bg-indigo-50/50 border border-indigo-100 text-indigo-900">
                                <span className="text-[10px] text-indigo-600 block font-medium">Remaining Diff</span>
                                <span className="font-bold text-sm">
                                  {item.remainingSlots != null
                                    ? item.remainingSlots
                                    : Math.max(0, (item.totalSemesterSlots || item.periodsAllotted * 16) - item.classesTaken)}
                                </span>
                                <span className="text-[9px] text-indigo-400 block mt-0.5">To Complete Sem</span>
                              </div>
                            </div>

                            {/* Expandable Semester Target Calendar */}
                            {expandedTargetHistoryIdx === idx && (
                              <SemesterTargetCalendar
                                item={item}
                                onClose={() => setExpandedTargetHistoryIdx(null)}
                              />
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {/* ══════════════════════════════════════════════════════════════════════
                  TAB: SUBJECT WORK PLAN (ACTIVE & OLD SUBJECTS PLANNING)
                  ══════════════════════════════════════════════════════════════════════ */}
                {activeTab === "work_plan" && (() => {
                  const activePlans = subjectWorkPlans.filter((w) => w.isActiveSubject);
                  const oldPlans = subjectWorkPlans.filter((w) => !w.isActiveSubject);
                  const visiblePlans =
                    workPlanFilter === "active"
                      ? activePlans
                      : workPlanFilter === "old"
                        ? oldPlans
                        : subjectWorkPlans;
                  const approvedCount = visiblePlans.filter((w) => w.planStatus === "approved").length;
                  const pendingCount = visiblePlans.filter((w) => w.planStatus == null).length;
                  const conflictCount = visiblePlans.filter((w) => w.hasSlotConflict).length;

                  return (
                    <div className="space-y-4">
                      {/* Summary KPIs */}
                      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
                        <div className="rounded-xl border border-slate-200 bg-white p-3 shadow-2xs">
                          <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                            Total Subjects
                          </div>
                          <div className="mt-1 text-xl font-black text-slate-900">
                            {subjectWorkPlans.length}
                          </div>
                        </div>
                        <div className="rounded-xl border border-indigo-200 bg-indigo-50/50 p-3 shadow-2xs">
                          <div className="text-[10px] font-bold uppercase tracking-wider text-indigo-700">
                            Active Subjects
                          </div>
                          <div className="mt-1 text-xl font-black text-indigo-700">
                            {activePlans.length}
                          </div>
                        </div>
                        <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-3 shadow-2xs">
                          <div className="text-[10px] font-bold uppercase tracking-wider text-slate-600">
                            Old Subjects
                          </div>
                          <div className="mt-1 text-xl font-black text-slate-700">
                            {oldPlans.length}
                          </div>
                        </div>
                        <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-3 shadow-2xs">
                          <div className="text-[10px] font-bold uppercase tracking-wider text-emerald-700">
                            Approved Plans
                          </div>
                          <div className="mt-1 text-xl font-black text-emerald-700">
                            {approvedCount}
                          </div>
                        </div>
                        <div className="rounded-xl border border-amber-200 bg-amber-50/50 p-3 shadow-2xs">
                          <div className="text-[10px] font-bold uppercase tracking-wider text-amber-700">
                            Not Created
                          </div>
                          <div className="mt-1 text-xl font-black text-amber-700">
                            {pendingCount}
                          </div>
                        </div>
                        <div
                          className={cn(
                            "rounded-xl border p-3 shadow-2xs",
                            conflictCount > 0
                              ? "border-red-300 bg-red-50"
                              : "border-slate-200 bg-white",
                          )}
                        >
                          <div
                            className={cn(
                              "text-[10px] font-bold uppercase tracking-wider",
                              conflictCount > 0 ? "text-red-700" : "text-slate-500",
                            )}
                          >
                            Slot Conflicts
                          </div>
                          <div
                            className={cn(
                              "mt-1 text-xl font-black",
                              conflictCount > 0 ? "text-red-700" : "text-slate-700",
                            )}
                          >
                            {conflictCount}
                          </div>
                        </div>
                      </div>

                      {/* Active vs Old Sub-Tabs */}
                      <div className="flex flex-wrap items-center justify-between gap-2 bg-white rounded-xl border border-slate-200 px-4 py-2.5 shadow-2xs">
                        <div className="flex flex-wrap items-center gap-2">
                          {(
                            [
                              { key: "active", label: `Active Subjects (${activePlans.length})` },
                              { key: "old", label: `Old Subjects (${oldPlans.length})` },
                              { key: "all", label: `All (${subjectWorkPlans.length})` },
                            ] as const
                          ).map((t) => (
                            <button
                              key={t.key}
                              type="button"
                              onClick={() => setWorkPlanFilter(t.key)}
                              className={cn(
                                "rounded-full border px-3 py-1 text-xs font-semibold transition-colors cursor-pointer",
                                workPlanFilter === t.key
                                  ? t.key === "active"
                                    ? "border-indigo-600 bg-indigo-50 text-indigo-800"
                                    : t.key === "old"
                                      ? "border-slate-600 bg-slate-100 text-slate-900"
                                      : "border-sky-600 bg-sky-50 text-sky-800"
                                  : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50",
                              )}
                            >
                              {t.label}
                            </button>
                          ))}
                        </div>
                        <span className="text-[11px] text-slate-500">
                          Showing {visiblePlans.length} {visiblePlans.length === 1 ? "subject" : "subjects"}
                        </span>
                      </div>

                      {/* Subject Work Plans Table */}
                      {visiblePlans.length === 0 ? (
                        <div className="bg-white rounded-xl border border-dashed border-slate-300 p-8 text-center">
                          <BookOpen className="h-8 w-8 text-slate-300 mx-auto mb-2" />
                          <p className="text-sm font-semibold text-slate-700">
                            No {workPlanFilter === "active" ? "active" : workPlanFilter === "old" ? "old" : ""} subject work plans found
                          </p>
                          <p className="text-xs text-slate-500 mt-1">
                            Switch tabs above to view other assigned or historical subjects.
                          </p>
                        </div>
                      ) : (
                        <div className="bg-white rounded-xl border border-slate-200 shadow-2xs overflow-hidden">
                          <div className="overflow-x-auto">
                            <table className="w-full text-left text-xs">
                              <thead className="bg-slate-50 border-b border-slate-200 text-[10.5px] font-bold uppercase tracking-wider text-slate-500">
                                <tr>
                                  <th className="px-3.5 py-2.5">Subject</th>
                                  <th className="px-3.5 py-2.5">Term / Class</th>
                                  <th className="px-3.5 py-2.5">Timetable Planned</th>
                                  <th className="px-3.5 py-2.5">Faculty Planned</th>
                                  <th className="px-3.5 py-2.5">Taken</th>
                                  <th className="px-3.5 py-2.5">Plan Status</th>
                                </tr>
                              </thead>
                              <tbody key={`wp-tbody-${workPlanFilter}`} className="divide-y divide-slate-100">
                                {visiblePlans.map((wp, wpIdx) => {
                                  const shortBy = wp.hasSlotConflict
                                    ? Math.round((wp.timetablePlannedSlots - wp.facultyPlannedSlots) * 10) / 10
                                    : 0;
                                  return (
                                    <tr
                                      key={`${workPlanFilter}-${wp.key}-${wpIdx}`}
                                      className={cn(
                                        "transition-colors",
                                        wp.hasSlotConflict
                                          ? "bg-red-50/40 hover:bg-red-50/70"
                                          : "hover:bg-slate-50/70",
                                      )}
                                    >
                                      <td className="px-3.5 py-2.5">
                                        <div className="flex items-center gap-1.5 flex-wrap">
                                          <span className="font-bold text-slate-900">{wp.subjectName}</span>
                                          <span
                                            className={cn(
                                              "rounded px-1.5 py-0.5 text-[10px] font-semibold",
                                              wp.isActiveSubject
                                                ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                                                : "bg-slate-100 text-slate-600 border border-slate-200",
                                            )}
                                          >
                                            {wp.isActiveSubject ? "Active" : "Old"}
                                          </span>
                                        </div>
                                        <div className="text-[11px] text-slate-500 mt-0.5">
                                          {wp.subjectCode} • {wp.subjectType === "lab" ? "Lab" : "Theory"}
                                        </div>
                                      </td>
                                      <td className="px-3.5 py-2.5 text-slate-600">
                                        <div className="font-medium text-slate-800">
                                          {[
                                            wp.academicYear,
                                            wp.yearOfStudy ? `Yr ${wp.yearOfStudy}` : null,
                                            `Sem ${wp.semester}`,
                                            `Sec ${wp.sectionName}`,
                                          ]
                                            .filter(Boolean)
                                            .join(" • ")}
                                        </div>
                                        <div className="text-[10.5px] text-slate-400">
                                          Batch {wp.batch} • {wp.semDuration}
                                        </div>
                                      </td>
                                      <td className="px-3.5 py-2.5 whitespace-nowrap">
                                        {wp.timetablePlannedSlots > 0 ? (
                                          <div>
                                            <span className="font-bold text-slate-900">
                                              {wp.timetablePlannedSlots} Slots
                                            </span>
                                            <div className="text-[10.5px] text-slate-500">
                                              {wp.weeklyPeriods} periods/wk
                                            </div>
                                          </div>
                                        ) : (
                                          <span className="text-slate-400">—</span>
                                        )}
                                      </td>
                                      <td className="px-3.5 py-2.5">
                                        {wp.planStatus != null ? (
                                          <div className="space-y-0.5">
                                            <div className="flex flex-wrap items-center gap-1.5">
                                              <span
                                                className={cn(
                                                  "font-bold",
                                                  wp.hasSlotConflict ? "text-red-700" : "text-slate-900",
                                                )}
                                              >
                                                {wp.facultyPlannedSlots}
                                                {wp.timetablePlannedSlots > 0
                                                  ? ` / ${wp.timetablePlannedSlots} Slots`
                                                  : " Slots"}
                                              </span>
                                              {wp.hasSlotConflict ? (
                                                <span className="inline-flex items-center gap-1 rounded border border-red-200 bg-red-100 px-1.5 py-0.5 text-[10px] font-bold text-red-700">
                                                  Conflict (−{shortBy})
                                                </span>
                                              ) : null}
                                            </div>
                                            <div className="text-[10.5px] text-slate-500">
                                              {wp.planType === "experiments"
                                                ? `${wp.unitCount} Experiments`
                                                : `${wp.unitCount} Units • ${wp.totalTopics} Topics`}
                                            </div>
                                          </div>
                                        ) : (
                                          <span className="text-slate-400">Not created</span>
                                        )}
                                      </td>
                                      <td className="px-3.5 py-2.5 whitespace-nowrap">
                                        <span className="font-semibold text-slate-800">
                                          {wp.classesTaken}
                                          {wp.timetablePlannedSlots > 0
                                            ? ` / ${wp.timetablePlannedSlots}`
                                            : ""}
                                        </span>
                                        <div className="text-[10.5px] text-slate-500">
                                          {wp.completionPercent}% covered
                                        </div>
                                      </td>
                                      <td className="px-3.5 py-2.5 whitespace-nowrap">
                                        {wp.planStatus === "approved" ? (
                                          <span className="inline-flex items-center rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[10.5px] font-bold text-emerald-700">
                                            Approved
                                          </span>
                                        ) : wp.planStatus === "pending_hod" ? (
                                          <span className="inline-flex items-center rounded-full border border-indigo-200 bg-indigo-50 px-2 py-0.5 text-[10.5px] font-bold text-indigo-700">
                                            For HOD Review
                                          </span>
                                        ) : wp.planStatus === "rejected" ? (
                                          <span className="inline-flex items-center rounded-full border border-rose-200 bg-rose-50 px-2 py-0.5 text-[10.5px] font-bold text-rose-700">
                                            Changes Req.
                                          </span>
                                        ) : wp.planStatus === "draft" ? (
                                          <span className="inline-flex items-center rounded-full border border-slate-200 bg-slate-100 px-2 py-0.5 text-[10.5px] font-bold text-slate-700">
                                            Draft
                                          </span>
                                        ) : (
                                          <span className="inline-flex items-center rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[10.5px] font-bold text-amber-700">
                                            Not Created
                                          </span>
                                        )}
                                      </td>
                                    </tr>
                                  );
                                })}
                              </tbody>
                            </table>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })()}

                {/* ══════════════════════════════════════════════════════════════════════
                  TAB 7: STUDENT FEEDBACK & RATINGS
                  ══════════════════════════════════════════════════════════════════════ */}
                {activeTab === "feedback" && (
                  <div className="space-y-4">
                    {/* Overall Feedback Summary Card */}
                    <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                      <div className="flex items-center gap-4">
                        <div className="h-16 w-16 rounded-2xl bg-amber-50 border border-amber-200 flex flex-col items-center justify-center text-amber-700 shrink-0">
                          <span className="text-xl font-black">4.8</span>
                          <div className="flex items-center text-[10px] text-amber-500">★★★★★</div>
                        </div>
                        <div>
                          <h3 className="font-bold text-slate-900 text-sm">Overall Teaching Feedback Score</h3>
                          <p className="text-xs text-slate-500 mt-0.5">
                            Aggregated rating from anonymous student course evaluation surveys.
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-3">
                        <div className="text-center sm:text-right">
                          <span className="font-bold text-slate-900 text-sm block">94%</span>
                          <span className="text-[11px] text-slate-400">Student Satisfaction</span>
                        </div>
                        <div className="text-center sm:text-right border-l pl-3 border-slate-100">
                          <span className="font-bold text-slate-900 text-sm block">{studentFeedbackHistory.length}</span>
                          <span className="text-[11px] text-slate-400">Evaluations</span>
                        </div>
                      </div>
                    </div>

                    {studentFeedbackHistory.length === 0 ? (
                      <div className="p-8 text-center bg-white rounded-xl border border-slate-200 text-xs text-slate-400 space-y-1">
                        <p className="font-semibold text-slate-600">Student Feedback in Progress for Current Term</p>
                        <p>Feedback scores will reflect once end-of-semester student evaluations are published.</p>
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        {studentFeedbackHistory.map((fb, idx) => (
                          <div key={idx} className="bg-white rounded-xl border border-slate-200 p-4 shadow-2xs space-y-2">
                            <div className="flex items-start justify-between">
                              <div>
                                <span className="font-mono text-[10px] text-brand-700 font-bold bg-brand-50 px-1.5 py-0.2 rounded border border-brand-200/50">
                                  {fb.academicYear} &bull; Sem {fb.semester}
                                </span>
                                <h4 className="font-bold text-slate-900 text-xs mt-1">{fb.subjectName}</h4>
                                <p className="text-[11px] text-slate-500">Sec: {fb.sectionName} &bull; {fb.branchName}</p>
                              </div>
                              <div className="text-right">
                                <span className="font-bold text-amber-700 bg-amber-50 px-2 py-0.5 rounded text-xs border border-amber-200 flex items-center gap-1">
                                  ★ {fb.avgRating}
                                </span>
                                <span className="text-[10px] text-slate-400 mt-0.5 block">{fb.feedbackCount} Students</span>
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {/* ══════════════════════════════════════════════════════════════════════
                  TAB 8: SEMESTER-WISE ROLES & RESPONSIBILITIES
                  ══════════════════════════════════════════════════════════════════════ */}
                {activeTab === "roles" && (
                  <div className="space-y-4">
                    <div className="flex items-center justify-between p-3.5 bg-white rounded-xl border border-slate-200 shadow-2xs">
                      <div>
                        <div className="flex items-center gap-2">
                          <h3 className="font-bold text-xs text-slate-900 uppercase tracking-wider">
                            Semester & Institutional Responsibilities
                          </h3>
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-brand-50 text-brand-700 border border-brand-200">
                            {semesterRoles.length} Active {semesterRoles.length === 1 ? "Role" : "Roles"}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-500 mt-0.5">
                          Institutional leadership, academic section in-charge, student mentoring, and departmental committee responsibilities.
                        </p>
                      </div>
                    </div>

                    {semesterRoles.length === 0 ? (
                      <div className="p-10 text-center bg-white rounded-xl border border-slate-200 text-xs text-slate-400 space-y-1">
                        <Briefcase className="h-8 w-8 mx-auto text-slate-300 mb-2" />
                        <p className="font-semibold text-slate-600">No institutional semester roles assigned yet.</p>
                        <p className="text-[11px] text-slate-400">Class teacher, HOD, principal, mentor, and committee roles will appear here once assigned.</p>
                      </div>
                    ) : (
                      <div className="space-y-3.5">
                        {semesterRoles.map((role) => {
                          const isExpanded = Boolean(expandedStudentRoleIds[String(role.id)]);
                          const studentFilter = (studentSearchByRoleId[String(role.id)] || "").toLowerCase().trim();
                          const filteredStudents = (role.students || []).filter((s) =>
                            !studentFilter ||
                            (s.studentName && s.studentName.toLowerCase().includes(studentFilter)) ||
                            (s.pinNo && s.pinNo.toLowerCase().includes(studentFilter)) ||
                            (s.admissionNumber && s.admissionNumber.toLowerCase().includes(studentFilter))
                          );

                          // Icon selection
                          const RoleIcon =
                            role.roleType === "class_teacher" ? UserCheck :
                              role.roleType === "mentor" ? Users :
                                role.roleType === "hod" ? Award :
                                  role.roleType === "principal" || role.roleType === "vice_principal" ? Crown :
                                    Briefcase;

                          const iconBg =
                            role.roleType === "class_teacher" ? "bg-emerald-50 text-emerald-700 border-emerald-200" :
                              role.roleType === "mentor" ? "bg-indigo-50 text-indigo-700 border-indigo-200" :
                                role.roleType === "hod" ? "bg-purple-50 text-purple-700 border-purple-200" :
                                  role.roleType === "principal" || role.roleType === "vice_principal" ? "bg-amber-50 text-amber-700 border-amber-200" :
                                    "bg-blue-50 text-blue-700 border-blue-200";

                          return (
                            <div key={role.id} className="bg-white rounded-xl border border-slate-200 p-4.5 shadow-2xs space-y-3 transition-all hover:border-slate-300">
                              {/* Card Header */}
                              <div className="flex items-start justify-between gap-3">
                                <div className="flex items-start gap-3">
                                  <div className={cn("p-2 rounded-lg border shrink-0 mt-0.5", iconBg)}>
                                    <RoleIcon className="h-5 w-5" />
                                  </div>
                                  <div className="space-y-1">
                                    <div className="flex flex-wrap items-center gap-2">
                                      <h4 className="font-bold text-slate-900 text-sm">{role.roleName}</h4>
                                      {role.category && (
                                        <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-slate-100 text-slate-700 border border-slate-200">
                                          {role.category}
                                        </span>
                                      )}
                                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-800 border border-emerald-200 capitalize">
                                        {role.status}
                                      </span>
                                      {role.source && (
                                        <span className="px-2 py-0.5 rounded-full text-[9px] font-medium bg-blue-50 text-blue-700 border border-blue-100">
                                          {role.source}
                                        </span>
                                      )}
                                    </div>
                                    <div className="text-xs text-slate-500 flex flex-wrap items-center gap-2">
                                      {role.college && <span className="font-semibold text-slate-700">{role.college}</span>}
                                      {role.college && role.department && <span>&bull;</span>}
                                      {role.department && <span className="font-semibold text-slate-700">{role.department}</span>}
                                      <span>&bull;</span>
                                      <span>AY: <strong className="text-slate-700">{role.academicYear}</strong></span>
                                      {role.semester && (
                                        <>
                                          <span>&bull;</span>
                                          <span>Sem: <strong className="text-slate-700">{role.semester}</strong></span>
                                        </>
                                      )}
                                      {role.section && (
                                        <>
                                          <span>&bull;</span>
                                          <span>Sec: <strong className="text-brand-700">{role.section}</strong></span>
                                        </>
                                      )}
                                    </div>
                                  </div>
                                </div>

                                {role.canDelete !== false && (
                                  <button
                                    type="button"
                                    onClick={() => void handleDeleteRole(role.id)}
                                    className="text-slate-400 hover:text-rose-600 transition cursor-pointer p-1 rounded hover:bg-rose-50"
                                    title="Remove role assignment"
                                  >
                                    <Trash2 className="h-4 w-4" />
                                  </button>
                                )}
                              </div>

                              {/* Student Scope & Cohort Callout */}
                              {role.studentScope && (
                                <div className="bg-slate-50/80 rounded-lg p-3 border border-slate-200/80 space-y-2">
                                  <div className="flex items-center justify-between gap-2 flex-wrap">
                                    <div className="flex items-center gap-2">
                                      <GraduationCap className="h-4 w-4 text-brand-600 shrink-0" />
                                      <div>
                                        <span className="text-[10px] uppercase font-bold text-slate-400 tracking-wider">
                                          Student Oversight &amp; Target Cohort
                                        </span>
                                        <p className="text-xs font-semibold text-slate-800">
                                          {role.studentScope}
                                        </p>
                                      </div>
                                    </div>

                                    {role.students && role.students.length > 0 && (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setExpandedStudentRoleIds((prev) => ({
                                            ...prev,
                                            [String(role.id)]: !prev[String(role.id)],
                                          }))
                                        }
                                        className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold rounded-md bg-white border border-slate-300 text-slate-700 hover:bg-slate-50 hover:border-slate-400 transition cursor-pointer shadow-2xs"
                                      >
                                        <Users className="h-3.5 w-3.5 text-brand-600" />
                                        <span>
                                          {isExpanded ? "Hide Student Roster" : `View ${role.students.length} Students Roster`}
                                        </span>
                                        {isExpanded ? (
                                          <ChevronUp className="h-3.5 w-3.5 text-slate-500" />
                                        ) : (
                                          <ChevronDown className="h-3.5 w-3.5 text-slate-500" />
                                        )}
                                      </button>
                                    )}
                                  </div>

                                  {/* Expanded Student Roster Table */}
                                  {isExpanded && role.students && role.students.length > 0 && (
                                    <div className="pt-2 border-t border-slate-200 space-y-2">
                                      <div className="flex items-center justify-between gap-2">
                                        <span className="text-[11px] font-semibold text-slate-600">
                                          Assigned Student List ({filteredStudents.length} of {role.students.length})
                                        </span>
                                        <div className="relative w-48">
                                          <Search className="h-3 w-3 absolute left-2 top-2 text-slate-400" />
                                          <input
                                            type="text"
                                            placeholder="Filter by name / PIN..."
                                            value={studentSearchByRoleId[String(role.id)] || ""}
                                            onChange={(e) =>
                                              setStudentSearchByRoleId((prev) => ({
                                                ...prev,
                                                [String(role.id)]: e.target.value,
                                              }))
                                            }
                                            className="w-full text-[11px] pl-6 pr-2 py-1 rounded border border-slate-200 bg-white focus:outline-brand-500"
                                          />
                                        </div>
                                      </div>

                                      <div className="max-h-56 overflow-y-auto rounded-lg border border-slate-200 bg-white">
                                        <table className="w-full text-left text-[11px] border-collapse">
                                          <thead className="bg-slate-100/80 sticky top-0 border-b border-slate-200 text-slate-600 font-semibold">
                                            <tr>
                                              <th className="py-1.5 px-3 w-10">#</th>
                                              <th className="py-1.5 px-3">PIN Number</th>
                                              <th className="py-1.5 px-3">Student Name</th>
                                              <th className="py-1.5 px-3">Roll / Admission</th>
                                              <th className="py-1.5 px-3">Class / Section</th>
                                            </tr>
                                          </thead>
                                          <tbody className="divide-y divide-slate-100">
                                            {filteredStudents.map((st, idx) => (
                                              <tr key={st.id || idx} className="hover:bg-slate-50/60">
                                                <td className="py-1.5 px-3 text-slate-400">{idx + 1}</td>
                                                <td className="py-1.5 px-3 font-mono font-bold text-slate-900">
                                                  {st.pinNo || "—"}
                                                </td>
                                                <td className="py-1.5 px-3 font-medium text-slate-800">
                                                  {st.studentName || "—"}
                                                </td>
                                                <td className="py-1.5 px-3 text-slate-500 font-mono text-[10px]">
                                                  {st.admissionNumber || "—"}
                                                </td>
                                                <td className="py-1.5 px-3">
                                                  <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-slate-100 text-slate-700">
                                                    {st.branch || role.department || "DECE"}{st.currentYear ? ` Yr ${st.currentYear}` : ""}{st.section ? ` - Sec ${st.section}` : ""}
                                                  </span>
                                                </td>
                                              </tr>
                                            ))}
                                            {filteredStudents.length === 0 && (
                                              <tr>
                                                <td colSpan={5} className="py-4 text-center text-slate-400 text-xs">
                                                  No students matched the filter.
                                                </td>
                                              </tr>
                                            )}
                                          </tbody>
                                        </table>
                                      </div>
                                    </div>
                                  )}
                                </div>
                              )}

                              {/* Duties & Responsibilities */}
                              {role.responsibilities && (
                                <p className="text-xs text-slate-600 bg-slate-50/60 p-2.5 rounded-lg border border-slate-100 leading-relaxed">
                                  {role.responsibilities}
                                </p>
                              )}

                              {/* Footer / Meta */}
                              <div className="text-[11px] text-slate-400 flex flex-wrap items-center gap-3 pt-1 border-t border-slate-100">
                                <span>Assigned By: <strong className="text-slate-600">{role.assignedBy || "Principal / Management"}</strong></span>
                                {role.startDate && (
                                  <>
                                    <span>&bull;</span>
                                    <span>Tenure: <strong className="text-slate-600">{role.startDate}</strong> to <strong className="text-slate-600">{role.endDate || "Present"}</strong></span>
                                  </>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}

                {/* ══════════════════════════════════════════════════════════════════════
                  TAB 9: SERVICE DOCUMENTS
                  ══════════════════════════════════════════════════════════════════════ */}
                {activeTab === "documents" && (
                  <div className="space-y-4">
                    <div className="flex items-center justify-between p-3.5 bg-white rounded-xl border border-slate-200">
                      <div>
                        <h3 className="font-bold text-xs text-slate-900 uppercase tracking-wider">
                          Official Faculty Service Documents
                        </h3>
                        <p className="text-[11px] text-slate-500 mt-0.5">
                          Appointment letters, joining records, qualification degrees, certificates.
                        </p>
                      </div>
                      <Button
                        type="button"
                        variant="primary"
                        size="sm"
                        onClick={() => setIsUploadDocOpen(true)}
                        className="gap-1.5 text-xs rounded-lg cursor-pointer"
                      >
                        <Upload className="h-3.5 w-3.5" />
                        <span>Upload Document</span>
                      </Button>
                    </div>

                    {documents.length === 0 ? (
                      <div className="p-10 text-center bg-white rounded-xl border border-slate-200 text-xs text-slate-400">
                        No service documents uploaded for this faculty member.
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
                        {documents.map((doc) => (
                          <div key={doc.id} className="p-3.5 bg-white rounded-xl border border-slate-200 shadow-2xs space-y-2">
                            <div className="flex items-start justify-between gap-2">
                              <div className="flex items-center gap-2">
                                <FileText className="h-5 w-5 text-brand-600 shrink-0" />
                                <div className="min-w-0">
                                  <h4 className="font-bold text-xs text-slate-900 truncate" title={doc.title}>
                                    {doc.title}
                                  </h4>
                                  <span className="text-[10px] text-slate-400 capitalize">{doc.documentType.replace(/_/g, " ")}</span>
                                </div>
                              </div>
                              <span className="text-[10px] font-bold text-emerald-700 bg-emerald-50 px-1.5 py-0.5 rounded border border-emerald-200 shrink-0">
                                Verified
                              </span>
                            </div>

                            <div className="flex items-center justify-between pt-1 border-t border-slate-100 text-xs">
                              <span className="text-[11px] text-slate-400 truncate max-w-[120px]">{doc.fileName}</span>
                              <button
                                type="button"
                                onClick={() => setDocumentPreviewTarget({ title: doc.title, url: doc.fileUrl, type: doc.fileType })}
                                className="text-[11px] font-semibold text-brand-600 hover:underline flex items-center gap-1 cursor-pointer"
                              >
                                <Eye className="h-3 w-3" /> View
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {/* ══════════════════════════════════════════════════════════════════════
                  TAB 10: CAREER JOURNEY & APPROVAL AUDIT
                  ══════════════════════════════════════════════════════════════════════ */}
                {activeTab === "approvals" && (
                  <div className="space-y-4">
                    <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-2xs">
                      <h3 className="font-bold text-xs text-slate-900 uppercase tracking-wider mb-2">
                        Academic Career Milestone Timeline
                      </h3>
                      <div className="relative pl-6 space-y-4 before:absolute before:left-2.5 before:top-2 before:bottom-2 before:w-0.5 before:bg-slate-200 text-xs">
                        <div className="relative">
                          <span className="absolute -left-6 top-1 h-3 w-3 rounded-full bg-brand-600 ring-4 ring-white" />
                          <div className="font-bold text-slate-900">Current Tenure & Responsibilities</div>
                          <p className="text-slate-500 text-[11px]">Active {staff.designation} in {staff.department} ({staff.college})</p>
                        </div>

                        {careerHistory.map((item, idx) => (
                          <div key={idx} className="relative">
                            <span className="absolute -left-6 top-1 h-3 w-3 rounded-full bg-slate-400 ring-4 ring-white" />
                            <div className="font-semibold text-slate-800 capitalize">{item.eventType.replace(/_/g, " ")}: {item.designation}</div>
                            <p className="text-slate-500 text-[11px]">{item.eventDate}: {item.department} ({item.college}) {item.remarks ? `&bull; ${item.remarks}` : ""}</p>
                          </div>
                        ))}

                        <div className="relative">
                          <span className="absolute -left-6 top-1 h-3 w-3 rounded-full bg-emerald-600 ring-4 ring-white" />
                          <div className="font-bold text-slate-900">Date of Joining Campo Educational Group</div>
                          <p className="text-slate-500 text-[11px]">{personal?.dateOfJoining || staff.dateOfJoining || "Initial Appointment"}</p>
                        </div>
                      </div>
                    </div>

                    {/* Audit History of Achievement Reviews */}
                    <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-2xs space-y-3">
                      <h3 className="font-bold text-xs text-slate-900 uppercase tracking-wider">
                        Achievement Approval Audit Trail
                      </h3>

                      {approvalHistory.length === 0 ? (
                        <p className="text-xs text-slate-400 text-center py-4">No approval events logged yet.</p>
                      ) : (
                        <div className="space-y-2 text-xs">
                          {approvalHistory.map((hist) => (
                            <div key={hist.id} className="p-2.5 rounded-lg border border-slate-100 bg-slate-50/50 flex items-center justify-between">
                              <div>
                                <span className="font-bold text-slate-900 capitalize">{hist.action.replace(/_/g, " ")}</span> &bull; <span className="font-semibold text-slate-700">{hist.achievementTitle}</span>
                                <div className="text-[11px] text-slate-500 mt-0.5">
                                  By {hist.actorName} ({hist.actorRole}) &bull; {hist.createdAt}
                                </div>
                              </div>
                              {hist.remarks && (
                                <span className="text-[11px] text-slate-600 bg-white px-2 py-0.5 rounded border border-slate-200">
                                  {hist.remarks}
                                </span>
                              )}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </main>
            </div>
          </>
        )}
      </div>

      {/* ─── Sub-Modal: Add Achievement ─── */}
      {isAssignTagOpen && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 backdrop-blur-2xs p-4">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between border-b border-slate-100 bg-slate-50 px-5 py-3.5">
              <div className="flex items-center gap-2">
                <Tag className="h-4 w-4 text-indigo-600" />
                <h3 className="text-sm font-bold text-slate-900">Assign Staff Tag</h3>
              </div>
              <button
                type="button"
                onClick={() => setIsAssignTagOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-200/70 hover:text-slate-700"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              {tagError ? (
                <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700">
                  {tagError}
                </div>
              ) : null}

              {/* Existing Tags Selection */}
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-500 mb-1.5">
                  Select Existing Tag
                </label>
                {(() => {
                  const assignedIds = new Set(staffTags.map((t) => t.tagId));
                  const unassignedTags = availableStaffTags.filter((t) => !assignedIds.has(t.id));
                  if (unassignedTags.length === 0) {
                    return (
                      <p className="text-xs text-slate-500 italic">
                        No unassigned existing tags available. Create a new tag below.
                      </p>
                    );
                  }
                  return (
                    <div className="space-y-2">
                      <select
                        value={selectedExistingTagId}
                        onChange={(e) => {
                          setSelectedExistingTagId(e.target.value);
                          if (e.target.value) setNewTagName("");
                        }}
                        className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-800 outline-none focus:border-indigo-500"
                      >
                        <option value="">-- Choose an existing tag --</option>
                        {unassignedTags.map((t) => (
                          <option key={t.id} value={String(t.id)}>
                            {t.name}
                          </option>
                        ))}
                      </select>
                      <div className="flex flex-wrap gap-1.5">
                        {unassignedTags.slice(0, 10).map((t) => (
                          <button
                            key={t.id}
                            type="button"
                            onClick={() => {
                              setSelectedExistingTagId(String(t.id));
                              setNewTagName("");
                            }}
                            className={cn(
                              "rounded-full border px-2.5 py-0.5 text-[11px] font-semibold transition cursor-pointer",
                              selectedExistingTagId === String(t.id)
                                ? "border-indigo-600 bg-indigo-50 text-indigo-800 ring-1 ring-indigo-500"
                                : "border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100",
                            )}
                          >
                            {t.name}
                          </button>
                        ))}
                      </div>
                    </div>
                  );
                })()}
              </div>

              <div className="relative flex items-center py-1">
                <div className="flex-grow border-t border-slate-200" />
                <span className="mx-3 shrink text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  OR Create New Tag
                </span>
                <div className="flex-grow border-t border-slate-200" />
              </div>

              {/* Create New Tag on Assignment */}
              <div className="space-y-2.5">
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-500">
                  New Tag Name
                </label>
                <input
                  type="text"
                  value={newTagName}
                  onChange={(e) => {
                    setNewTagName(e.target.value);
                    if (e.target.value.trim()) setSelectedExistingTagId("");
                  }}
                  placeholder="e.g., Mentor, NAAC Coordinator, Lab Incharge"
                  className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-900 outline-none focus:border-indigo-500"
                />
                <div className="flex items-center gap-2">
                  <span className="text-[11px] font-medium text-slate-500">Color:</span>
                  {(["indigo", "emerald", "amber", "rose", "sky", "purple", "slate"] as const).map(
                    (c) => {
                      const dotCls =
                        c === "emerald"
                          ? "bg-emerald-500"
                          : c === "amber"
                            ? "bg-amber-500"
                            : c === "rose"
                              ? "bg-rose-500"
                              : c === "sky"
                                ? "bg-sky-500"
                                : c === "purple"
                                  ? "bg-purple-500"
                                  : c === "slate"
                                    ? "bg-slate-500"
                                    : "bg-indigo-500";
                      return (
                        <button
                          key={c}
                          type="button"
                          onClick={() => setNewTagColor(c)}
                          className={cn(
                            "h-5 w-5 rounded-full transition cursor-pointer",
                            dotCls,
                            newTagColor === c ? "ring-2 ring-offset-2 ring-slate-800 scale-110" : "opacity-75 hover:opacity-100",
                          )}
                          aria-label={`Tag color ${c}`}
                        />
                      );
                    },
                  )}
                </div>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 border-t border-slate-100 bg-slate-50 px-5 py-3">
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => setIsAssignTagOpen(false)}
              >
                Cancel
              </Button>
              <Button
                type="button"
                size="sm"
                disabled={tagBusy || (!selectedExistingTagId && !newTagName.trim())}
                onClick={async () => {
                  const targetId = staff?.hrmsEmployeeId || identifier;
                  if (!targetId) return;
                  setTagBusy(true);
                  setTagError(null);
                  try {
                    const payload = selectedExistingTagId
                      ? { tagId: Number(selectedExistingTagId) }
                      : { tagName: newTagName.trim(), color: newTagColor };
                    const res = await apiFetch(
                      `/staff/${encodeURIComponent(targetId)}/tags`,
                      {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify(payload),
                      },
                    );
                    const json = await res.json().catch(() => ({}));
                    if (!res.ok) {
                      throw new Error(json.message || "Failed to assign tag");
                    }
                    setData((prev) =>
                      prev
                        ? {
                            ...prev,
                            staffTags: json.staffTags ?? prev.staffTags,
                            availableStaffTags:
                              json.availableStaffTags ?? prev.availableStaffTags,
                          }
                        : prev,
                    );
                    setIsAssignTagOpen(false);
                  } catch (err) {
                    setTagError(err instanceof Error ? err.message : "Failed to assign tag");
                  } finally {
                    setTagBusy(false);
                  }
                }}
              >
                {tagBusy ? "Assigning..." : "Assign Tag"}
              </Button>
            </div>
          </div>
        </div>
      )}

      {isAddAchievementOpen && (
        <div className="fixed inset-0 z-60 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-3">
          <div className="w-full max-w-2xl max-h-[90vh] bg-white rounded-2xl border border-slate-200 shadow-2xl flex flex-col overflow-hidden">
            <div className="flex items-center justify-between border-b px-5 py-3.5 border-slate-100 bg-slate-50/70 shrink-0">
              <h3 className="font-bold text-slate-900 text-sm">Submit Faculty Achievement</h3>
              <button type="button" onClick={() => setIsAddAchievementOpen(false)} className="text-slate-400 hover:text-slate-700 cursor-pointer">
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSaveAchievement} className="flex-1 overflow-y-auto p-5 space-y-3 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">Achievement Category *</label>
                  <select
                    value={achievementForm.category}
                    onChange={(e) => setAchievementForm((prev) => ({ ...prev, category: e.target.value }))}
                    className="w-full p-2 border rounded-lg bg-slate-50 text-slate-800"
                    required
                  >
                    {ACHIEVEMENT_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>{cat}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">Achievement Title *</label>
                  <input
                    type="text"
                    value={achievementForm.title}
                    onChange={(e) => setAchievementForm((prev) => ({ ...prev, title: e.target.value }))}
                    placeholder="e.g. Machine Learning Approach to Renewable Power Dispatch"
                    className="w-full p-2 border rounded-lg text-slate-800"
                    required
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">Publication / Organization</label>
                  <input
                    type="text"
                    value={achievementForm.publication_name}
                    onChange={(e) => setAchievementForm((prev) => ({ ...prev, publication_name: e.target.value }))}
                    placeholder="e.g. IEEE Transactions"
                    className="w-full p-2 border rounded-lg text-slate-800"
                  />
                </div>
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">Issuing Organization</label>
                  <input
                    type="text"
                    value={achievementForm.issuing_organization}
                    onChange={(e) => setAchievementForm((prev) => ({ ...prev, issuing_organization: e.target.value }))}
                    placeholder="e.g. NPTEL / AICTE / University"
                    className="w-full p-2 border rounded-lg text-slate-800"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">Date</label>
                  <input
                    type="date"
                    value={achievementForm.publication_date}
                    onChange={(e) => setAchievementForm((prev) => ({ ...prev, publication_date: e.target.value }))}
                    className="w-full p-2 border rounded-lg text-slate-800"
                  />
                </div>
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">DOI / Ref No.</label>
                  <input
                    type="text"
                    value={achievementForm.certificate_number_or_doi}
                    onChange={(e) => setAchievementForm((prev) => ({ ...prev, certificate_number_or_doi: e.target.value }))}
                    placeholder="e.g. DOI / Cert ID"
                    className="w-full p-2 border rounded-lg text-slate-800"
                  />
                </div>
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">Academic Year</label>
                  <input
                    type="text"
                    value={achievementForm.academic_year}
                    onChange={(e) => setAchievementForm((prev) => ({ ...prev, academic_year: e.target.value }))}
                    className="w-full p-2 border rounded-lg text-slate-800"
                  />
                </div>
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">Semester</label>
                  <input
                    type="text"
                    value={achievementForm.semester}
                    onChange={(e) => setAchievementForm((prev) => ({ ...prev, semester: e.target.value }))}
                    className="w-full p-2 border rounded-lg text-slate-800"
                  />
                </div>
              </div>

              <div>
                <label className="font-semibold text-slate-700 block mb-1">Reference / Verification URL</label>
                <input
                  type="url"
                  value={achievementForm.achievement_url}
                  onChange={(e) => setAchievementForm((prev) => ({ ...prev, achievement_url: e.target.value }))}
                  placeholder="https://..."
                  className="w-full p-2 border rounded-lg text-slate-800"
                />
              </div>

              <div>
                <label className="font-semibold text-slate-700 block mb-1">Description</label>
                <textarea
                  rows={2}
                  value={achievementForm.description}
                  onChange={(e) => setAchievementForm((prev) => ({ ...prev, description: e.target.value }))}
                  placeholder="Enter achievement description or summary..."
                  className="w-full p-2 border rounded-lg text-slate-800"
                />
              </div>

              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-slate-700">
                    Supporting Document (PDF, JPG, PNG) ({achievementForm.docFiles.length})
                  </span>
                  <label className="inline-flex items-center gap-1.5 rounded-lg border border-brand-200 bg-brand-50 px-2.5 py-1 text-[11px] font-semibold text-brand-700 hover:bg-brand-100 cursor-pointer transition">
                    <Plus className="h-3.5 w-3.5" />
                    <span>Add File(s)</span>
                    <input
                      type="file"
                      multiple
                      accept=".pdf,image/png,image/jpeg"
                      onChange={handleAddFilesChange}
                      className="hidden"
                    />
                  </label>
                </div>

                {achievementForm.docFiles.length === 0 ? (
                  <p className="text-[11px] text-slate-400">No files attached. Use Add File(s) to upload PDF, JPG, or PNG files.</p>
                ) : (
                  <div className="space-y-1.5">
                    {achievementForm.docFiles.map((d, idx) => (
                      <div
                        key={`add-doc-${idx}-${d.fileName}`}
                        className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <FileText className="h-3.5 w-3.5 text-brand-600 shrink-0" />
                          <span className="truncate font-medium text-slate-800">{d.fileName}</span>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => setDocumentPreviewTarget({ title: d.fileName, url: d.fileUrl, type: d.fileType })}
                            className="inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] font-semibold text-brand-700 hover:bg-brand-50 cursor-pointer"
                          >
                            <Eye className="h-3 w-3" />
                            <span>View</span>
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setAchievementForm((prev) => ({
                                ...prev,
                                docFiles: prev.docFiles.filter((_, i) => i !== idx),
                              }))
                            }
                            className="inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] font-semibold text-rose-600 hover:bg-rose-50 cursor-pointer"
                            title="Remove file"
                          >
                            <Trash2 className="h-3 w-3" />
                            <span>Remove</span>
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
                <Button type="button" variant="secondary" size="sm" onClick={() => setIsAddAchievementOpen(false)}>
                  Cancel
                </Button>
                <Button type="submit" variant="primary" size="sm" disabled={submitting}>
                  {submitting ? "Submitting..." : "Submit for Verification"}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ─── Sub-Modal: Assign Role ─── */}
      {isAssignRoleOpen && (
        <div className="fixed inset-0 z-60 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-3">
          <div className="w-full max-w-md bg-white rounded-2xl border border-slate-200 shadow-2xl p-5 space-y-4">
            <div className="flex items-center justify-between border-b pb-3 border-slate-100">
              <h3 className="font-bold text-slate-900 text-sm">Assign Semester Role</h3>
              <button type="button" onClick={() => setIsAssignRoleOpen(false)} className="text-slate-400 hover:text-slate-700 cursor-pointer">
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSaveRole} className="space-y-3 text-xs">
              <div>
                <label className="font-semibold text-slate-700 block mb-1">Role Title *</label>
                <select
                  value={roleForm.role_name}
                  onChange={(e) => setRoleForm((prev) => ({ ...prev, role_name: e.target.value }))}
                  className="w-full p-2 border rounded-lg bg-slate-50"
                  required
                >
                  <option value="Class Teacher">Class Teacher</option>
                  <option value="Department Coordinator">Department Coordinator</option>
                  <option value="Mentor / Counselor">Mentor / Counselor</option>
                  <option value="NBA / NAAC Coordinator">NBA / NAAC Coordinator</option>
                  <option value="Examination Coordinator">Examination Coordinator</option>
                  <option value="HOD (Head of Department)">HOD (Head of Department)</option>
                  <option value="Placement Coordinator">Placement Coordinator</option>
                  <option value="Research & Development Coordinator">Research & Development Coordinator</option>
                </select>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">Academic Year</label>
                  <input
                    type="text"
                    value={roleForm.academic_year}
                    onChange={(e) => setRoleForm((prev) => ({ ...prev, academic_year: e.target.value }))}
                    className="w-full p-2 border rounded-lg text-slate-800"
                  />
                </div>
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">Semester</label>
                  <input
                    type="text"
                    value={roleForm.semester}
                    onChange={(e) => setRoleForm((prev) => ({ ...prev, semester: e.target.value }))}
                    className="w-full p-2 border rounded-lg text-slate-800"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">Department / Branch</label>
                  <input
                    type="text"
                    placeholder="e.g. ECE, CSE"
                    value={roleForm.department}
                    onChange={(e) => setRoleForm((prev) => ({ ...prev, department: e.target.value }))}
                    className="w-full p-2 border rounded-lg text-slate-800"
                  />
                </div>
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">Section (optional)</label>
                  <input
                    type="text"
                    placeholder="e.g. Sec A, Sec B"
                    value={roleForm.section}
                    onChange={(e) => setRoleForm((prev) => ({ ...prev, section: e.target.value }))}
                    className="w-full p-2 border rounded-lg text-slate-800"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div className="col-span-2">
                  <label className="font-semibold text-slate-700 block mb-1">Target Student Scope / Cohort</label>
                  <input
                    type="text"
                    placeholder="e.g. 56 Students in Sec B, 25 Mentees"
                    value={roleForm.student_scope}
                    onChange={(e) => setRoleForm((prev) => ({ ...prev, student_scope: e.target.value }))}
                    className="w-full p-2 border rounded-lg text-slate-800"
                  />
                </div>
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">Student Count</label>
                  <input
                    type="number"
                    placeholder="e.g. 56"
                    value={roleForm.student_count}
                    onChange={(e) => setRoleForm((prev) => ({ ...prev, student_count: e.target.value }))}
                    className="w-full p-2 border rounded-lg text-slate-800"
                  />
                </div>
              </div>

              <div>
                <label className="font-semibold text-slate-700 block mb-1">Assigned By</label>
                <input
                  type="text"
                  placeholder="e.g. Principal, Academic Dean, Management"
                  value={roleForm.assigned_by}
                  onChange={(e) => setRoleForm((prev) => ({ ...prev, assigned_by: e.target.value }))}
                  className="w-full p-2 border rounded-lg text-slate-800"
                />
              </div>

              <div>
                <label className="font-semibold text-slate-700 block mb-1">Duties & Responsibilities</label>
                <textarea
                  value={roleForm.responsibilities}
                  onChange={(e) => setRoleForm((prev) => ({ ...prev, responsibilities: e.target.value }))}
                  rows={2}
                  className="w-full p-2 border rounded-lg text-slate-800"
                  placeholder="Outline responsibilities..."
                />
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                <Button type="button" variant="secondary" size="sm" onClick={() => setIsAssignRoleOpen(false)}>
                  Cancel
                </Button>
                <Button type="submit" variant="primary" size="sm" disabled={submitting}>
                  {submitting ? "Saving..." : "Save Role Assignment"}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ─── Sub-Modal: Upload Service Document ─── */}
      {isUploadDocOpen && (
        <div className="fixed inset-0 z-60 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-3">
          <div className="w-full max-w-md bg-white rounded-2xl border border-slate-200 shadow-2xl p-5 space-y-4">
            <div className="flex items-center justify-between border-b pb-3 border-slate-100">
              <h3 className="font-bold text-slate-900 text-sm">Upload Service Document</h3>
              <button type="button" onClick={() => setIsUploadDocOpen(false)} className="text-slate-400 hover:text-slate-700 cursor-pointer">
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSaveDocument} className="space-y-3 text-xs">
              <div>
                <label className="font-semibold text-slate-700 block mb-1">Document Type *</label>
                <select
                  value={docUploadForm.document_type}
                  onChange={(e) => setDocUploadForm((prev) => ({ ...prev, document_type: e.target.value }))}
                  className="w-full p-2 border rounded-lg bg-slate-50"
                  required
                >
                  {DOCUMENT_TYPES.map((d) => (
                    <option key={d.value} value={d.value}>{d.label}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="font-semibold text-slate-700 block mb-1">Document Title *</label>
                <input
                  type="text"
                  value={docUploadForm.title}
                  onChange={(e) => setDocUploadForm((prev) => ({ ...prev, title: e.target.value }))}
                  placeholder="e.g. M.Tech Degree Certificate"
                  className="w-full p-2 border rounded-lg text-slate-800"
                  required
                />
              </div>

              <div>
                <label className="font-semibold text-slate-700 block mb-1">Attach File (PDF, JPG, PNG) *</label>
                <input
                  type="file"
                  accept=".pdf,image/png,image/jpeg"
                  onChange={(e) => handleFileChange(e, "doc")}
                  className="w-full text-xs text-slate-500 file:mr-2 file:py-1 file:px-3 file:rounded-lg file:border-0 file:bg-brand-50 file:text-brand-700"
                  required
                />
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                <Button type="button" variant="secondary" size="sm" onClick={() => setIsUploadDocOpen(false)}>
                  Cancel
                </Button>
                <Button type="submit" variant="primary" size="sm" disabled={submitting}>
                  {submitting ? "Uploading..." : "Upload Document"}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ─── Sub-Modal: View / Edit Achievement Details & Files ─── */}
      {selectedAchievementTarget && (() => {
        const ach = selectedAchievementTarget;
        const statusMeta = getAchievementStatusMeta(ach.status);
        const editable = canEditAchievement(ach);
        return (
          <div
            className="fixed inset-0 z-60 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-3"
            onClick={() => {
              setSelectedAchievementTarget(null);
              setIsEditingAchievement(false);
            }}
          >
            <div
              className="w-full max-w-2xl max-h-[90vh] bg-white rounded-2xl border border-slate-200 shadow-2xl flex flex-col overflow-hidden"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3.5 bg-slate-50/70 shrink-0">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-brand-700 bg-brand-50 px-2 py-0.5 rounded border border-brand-200/50 truncate">
                    {isEditingAchievement ? "Edit Achievement" : ach.category}
                  </span>
                  <span className={cn("px-2 py-0.5 rounded-full text-[10px] font-bold border shrink-0", statusMeta.badge)}>
                    {statusMeta.label}
                  </span>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  {editable && !isEditingAchievement && (
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      onClick={() => openAchievementModal(ach, true)}
                      className="gap-1 text-xs"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                      <span>Edit</span>
                    </Button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedAchievementTarget(null);
                      setIsEditingAchievement(false);
                    }}
                    className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                    aria-label="Close"
                  >
                    <X className="h-5 w-5" />
                  </button>
                </div>
              </div>

              {isEditingAchievement ? (
                <form onSubmit={handleUpdateAchievement} className="flex-1 overflow-y-auto p-5 space-y-3 text-xs">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="font-semibold text-slate-700 block mb-1">Achievement Category *</label>
                      <select
                        value={editAchievementForm.category}
                        onChange={(e) => setEditAchievementForm((prev) => ({ ...prev, category: e.target.value }))}
                        className="w-full p-2 border rounded-lg bg-slate-50 text-slate-800"
                        required
                      >
                        {ACHIEVEMENT_CATEGORIES.map((cat) => (
                          <option key={cat} value={cat}>
                            {cat}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="font-semibold text-slate-700 block mb-1">Achievement Title *</label>
                      <input
                        type="text"
                        value={editAchievementForm.title}
                        onChange={(e) => setEditAchievementForm((prev) => ({ ...prev, title: e.target.value }))}
                        placeholder="e.g. Machine Learning Approach to Renewable Power Dispatch"
                        className="w-full p-2 border rounded-lg text-slate-800"
                        required
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="font-semibold text-slate-700 block mb-1">Publication / Organization</label>
                      <input
                        type="text"
                        value={editAchievementForm.publication_name}
                        onChange={(e) => setEditAchievementForm((prev) => ({ ...prev, publication_name: e.target.value }))}
                        placeholder="e.g. IEEE Transactions"
                        className="w-full p-2 border rounded-lg text-slate-800"
                      />
                    </div>
                    <div>
                      <label className="font-semibold text-slate-700 block mb-1">Issuing Organization</label>
                      <input
                        type="text"
                        value={editAchievementForm.issuing_organization}
                        onChange={(e) => setEditAchievementForm((prev) => ({ ...prev, issuing_organization: e.target.value }))}
                        placeholder="e.g. NPTEL / AICTE / University"
                        className="w-full p-2 border rounded-lg text-slate-800"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    <div>
                      <label className="font-semibold text-slate-700 block mb-1">Date</label>
                      <input
                        type="date"
                        value={editAchievementForm.publication_date}
                        onChange={(e) => setEditAchievementForm((prev) => ({ ...prev, publication_date: e.target.value }))}
                        className="w-full p-2 border rounded-lg text-slate-800"
                      />
                    </div>
                    <div>
                      <label className="font-semibold text-slate-700 block mb-1">DOI / Ref No.</label>
                      <input
                        type="text"
                        value={editAchievementForm.certificate_number_or_doi}
                        onChange={(e) => setEditAchievementForm((prev) => ({ ...prev, certificate_number_or_doi: e.target.value }))}
                        placeholder="e.g. DOI / Cert ID"
                        className="w-full p-2 border rounded-lg text-slate-800"
                      />
                    </div>
                    <div>
                      <label className="font-semibold text-slate-700 block mb-1">Academic Year</label>
                      <input
                        type="text"
                        value={editAchievementForm.academic_year}
                        onChange={(e) => setEditAchievementForm((prev) => ({ ...prev, academic_year: e.target.value }))}
                        className="w-full p-2 border rounded-lg text-slate-800"
                      />
                    </div>
                    <div>
                      <label className="font-semibold text-slate-700 block mb-1">Semester</label>
                      <input
                        type="text"
                        value={editAchievementForm.semester}
                        onChange={(e) => setEditAchievementForm((prev) => ({ ...prev, semester: e.target.value }))}
                        className="w-full p-2 border rounded-lg text-slate-800"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="font-semibold text-slate-700 block mb-1">Reference / Verification URL</label>
                    <input
                      type="url"
                      value={editAchievementForm.achievement_url}
                      onChange={(e) => setEditAchievementForm((prev) => ({ ...prev, achievement_url: e.target.value }))}
                      placeholder="https://..."
                      className="w-full p-2 border rounded-lg text-slate-800"
                    />
                  </div>

                  <div>
                    <label className="font-semibold text-slate-700 block mb-1">Description</label>
                    <textarea
                      rows={2}
                      value={editAchievementForm.description}
                      onChange={(e) => setEditAchievementForm((prev) => ({ ...prev, description: e.target.value }))}
                      placeholder="Enter achievement description or summary..."
                      className="w-full p-2 border rounded-lg text-slate-800"
                    />
                  </div>

                  {/* Supporting Document(s) (View, Remove, Upload New) */}
                  <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold text-slate-700">
                        Supporting Document (PDF, JPG, PNG) ({editExistingDocs.length + editNewDocs.length})
                      </span>
                      <label className="inline-flex items-center gap-1.5 rounded-lg border border-brand-200 bg-brand-50 px-2.5 py-1 text-[11px] font-semibold text-brand-700 hover:bg-brand-100 cursor-pointer transition">
                        <Plus className="h-3.5 w-3.5" />
                        <span>Add File(s)</span>
                        <input
                          type="file"
                          multiple
                          accept=".pdf,image/png,image/jpeg"
                          onChange={handleEditFilesChange}
                          className="hidden"
                        />
                      </label>
                    </div>

                    {editExistingDocs.length === 0 && editNewDocs.length === 0 ? (
                      <p className="text-[11px] text-slate-400">No files attached. Use Add File(s) to upload PDF, JPG, or PNG files.</p>
                    ) : (
                      <div className="space-y-1.5">
                        {editExistingDocs.map((d) => (
                          <div
                            key={`existing-${d.id}`}
                            className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2"
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <FileText className="h-3.5 w-3.5 text-brand-600 shrink-0" />
                              <span className="truncate font-medium text-slate-800">{d.fileName}</span>
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                onClick={() => setDocumentPreviewTarget({ title: d.fileName, url: d.fileUrl, type: d.fileType })}
                                className="inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] font-semibold text-brand-700 hover:bg-brand-50 cursor-pointer"
                              >
                                <Eye className="h-3 w-3" />
                                <span>View</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => setEditExistingDocs((prev) => prev.filter((item) => item.id !== d.id))}
                                className="inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] font-semibold text-rose-600 hover:bg-rose-50 cursor-pointer"
                                title="Remove file"
                              >
                                <Trash2 className="h-3 w-3" />
                                <span>Remove</span>
                              </button>
                            </div>
                          </div>
                        ))}
                        {editNewDocs.map((d, idx) => (
                          <div
                            key={`new-${idx}-${d.fileName}`}
                            className="flex items-center justify-between gap-2 rounded-lg border border-emerald-200 bg-emerald-50/40 px-3 py-2"
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <FileText className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
                              <span className="truncate font-medium text-slate-800">{d.fileName}</span>
                              <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-800 shrink-0">New</span>
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                onClick={() => setDocumentPreviewTarget({ title: d.fileName, url: d.fileUrl, type: d.fileType })}
                                className="inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] font-semibold text-brand-700 hover:bg-brand-50 cursor-pointer"
                              >
                                <Eye className="h-3 w-3" />
                                <span>View</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => setEditNewDocs((prev) => prev.filter((_, i) => i !== idx))}
                                className="inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] font-semibold text-rose-600 hover:bg-rose-50 cursor-pointer"
                                title="Remove file"
                              >
                                <Trash2 className="h-3 w-3" />
                                <span>Remove</span>
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      onClick={() => openAchievementModal(ach, false)}
                      disabled={submitting}
                    >
                      Cancel
                    </Button>
                    <Button type="submit" variant="primary" size="sm" disabled={submitting}>
                      {submitting ? "Saving..." : "Save Changes"}
                    </Button>
                  </div>
                </form>
              ) : (
                <div className="flex-1 overflow-y-auto p-5 space-y-4 text-xs">
                  <div>
                    <h3 className="text-base font-bold text-slate-900">{ach.title}</h3>
                    {(ach.publicationName || ach.issuingOrganization) && (
                      <p className="text-slate-600 font-medium mt-0.5">
                        {ach.publicationName}
                        {ach.publicationName && ach.issuingOrganization ? " • " : ""}
                        {ach.issuingOrganization}
                      </p>
                    )}
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 rounded-xl border border-slate-100 bg-slate-50/80 p-3">
                    <div>
                      <span className="text-[10px] uppercase font-semibold text-slate-400 block">Academic Year</span>
                      <span className="font-semibold text-slate-800">{ach.academicYear || "—"} {ach.semester ? `(Sem ${ach.semester})` : ""}</span>
                    </div>
                    <div>
                      <span className="text-[10px] uppercase font-semibold text-slate-400 block">Publication Date</span>
                      <span className="font-semibold text-slate-800">{ach.publicationDate || "—"}</span>
                    </div>
                    <div>
                      <span className="text-[10px] uppercase font-semibold text-slate-400 block">DOI / Reference</span>
                      <span className="font-mono font-semibold text-slate-800 break-all">{ach.certificateNumberOrDoi || "—"}</span>
                    </div>
                  </div>

                  {ach.achievementUrl && (
                    <div className="flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2">
                      <span className="font-semibold text-slate-600 shrink-0">Reference Link:</span>
                      <a
                        href={ach.achievementUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="truncate text-brand-700 hover:underline font-medium"
                      >
                        {ach.achievementUrl}
                      </a>
                    </div>
                  )}

                  {ach.description && (
                    <div className="space-y-1">
                      <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Description</span>
                      <p className="rounded-xl border border-slate-100 bg-slate-50 p-3 text-slate-700 whitespace-pre-wrap">
                        {ach.description}
                      </p>
                    </div>
                  )}

                  <div className="space-y-2">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 block">
                      Attached Files ({ach.documents?.length || 0})
                    </span>
                    {!ach.documents || ach.documents.length === 0 ? (
                      <div className="rounded-xl border border-dashed border-slate-200 p-4 text-center text-slate-400">
                        No supporting files attached.
                      </div>
                    ) : (
                      <div className="space-y-2">
                        {ach.documents.map((d) => (
                          <div
                            key={d.id}
                            className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5"
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <FileText className="h-4 w-4 text-brand-600 shrink-0" />
                              <div className="min-w-0">
                                <span className="block truncate font-semibold text-slate-800">{d.fileName}</span>
                                <span className="text-[10px] text-slate-400 uppercase">{d.fileType || "document"}</span>
                              </div>
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                onClick={() => setDocumentPreviewTarget({ title: d.fileName, url: d.fileUrl, type: d.fileType })}
                                className="inline-flex items-center gap-1 rounded-lg border border-brand-200 bg-brand-50 px-2.5 py-1 text-[11px] font-semibold text-brand-700 hover:bg-brand-100 transition cursor-pointer"
                              >
                                <Eye className="h-3 w-3" />
                                <span>View</span>
                              </button>
                              <a
                                href={d.fileUrl}
                                download={d.fileName}
                                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 transition"
                              >
                                <Download className="h-3 w-3" />
                                <span>Download</span>
                              </a>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {(ach.hodRemarks || ach.principalRemarks || ach.rejectionRemarks) && (
                    <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-slate-700 space-y-1">
                      {ach.hodRemarks && <div><strong>HOD Remarks:</strong> {ach.hodRemarks}</div>}
                      {ach.principalRemarks && <div><strong>Principal Remarks:</strong> {ach.principalRemarks}</div>}
                      {ach.rejectionRemarks && <div className="text-rose-700"><strong>Rejection Reason:</strong> {ach.rejectionRemarks}</div>}
                    </div>
                  )}

                  <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
                    {canReviewAchievement(ach) && (
                      <Button
                        type="button"
                        variant="primary"
                        size="sm"
                        onClick={() => {
                          setSelectedAchievementTarget(null);
                          setReviewAchievementTarget(ach);
                        }}
                      >
                        Review
                      </Button>
                    )}
                    {editable && (
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        onClick={() => openAchievementModal(ach, true)}
                        className="gap-1"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                        <span>Edit</span>
                      </Button>
                    )}
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      onClick={() => {
                        setSelectedAchievementTarget(null);
                        setIsEditingAchievement(false);
                      }}
                    >
                      Close
                    </Button>
                  </div>
                </div>
              )}
            </div>
          </div>
        );
      })()}

      {/* ─── Sub-Modal: Review Achievement (HOD / Principal) ─── */}
      {reviewAchievementTarget && canReviewAchievement(reviewAchievementTarget) && (
        <div className="fixed inset-0 z-60 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-3">
          <div className="w-full max-w-md bg-white rounded-2xl border border-slate-200 shadow-2xl p-5 space-y-4">
            <div className="flex items-center justify-between border-b pb-3 border-slate-100">
              <h3 className="font-bold text-slate-900 text-sm">Review Achievement</h3>
              <button type="button" onClick={() => setReviewAchievementTarget(null)} className="text-slate-400 hover:text-slate-700 cursor-pointer">
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="space-y-2 text-xs">
              <div className="p-3 rounded-lg bg-slate-50 border border-slate-100 space-y-1">
                <span className="text-[10px] uppercase font-bold text-brand-700">{reviewAchievementTarget.category}</span>
                <h4 className="font-bold text-slate-900">{reviewAchievementTarget.title}</h4>
                <p className="text-slate-500 text-[11px]">{reviewAchievementTarget.publicationName}</p>
              </div>

              <div>
                <label className="font-semibold text-slate-700 block mb-1">Review Remarks</label>
                <textarea
                  value={reviewRemarks}
                  onChange={(e) => setReviewRemarks(e.target.value)}
                  rows={2}
                  className="w-full p-2 border rounded-lg text-slate-800"
                  placeholder="Enter verification comments or approval notes..."
                />
              </div>

              <div className="pt-2 space-y-2">
                {reviewerRole === "principal" && (
                  <Button
                    type="button"
                    variant="primary"
                    size="sm"
                    disabled={submitting}
                    onClick={() => void handleReviewAchievement("principal_approve")}
                    className="w-full bg-emerald-600 hover:bg-emerald-700 text-white cursor-pointer"
                  >
                    ✓ Approve (Principal)
                  </Button>
                )}

                {reviewerRole === "hod" && (
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    disabled={submitting}
                    onClick={() => void handleReviewAchievement("hod_approve")}
                    className="w-full bg-blue-50 text-blue-800 border-blue-200 cursor-pointer"
                  >
                    ✓ Verify (HOD)
                  </Button>
                )}

                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  disabled={submitting}
                  onClick={() =>
                    void handleReviewAchievement(
                      reviewerRole === "principal" ? "principal_reject" : "hod_reject",
                    )
                  }
                  className="w-full text-rose-600 hover:bg-rose-50 cursor-pointer"
                >
                  ✕ Reject Submission
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ─── Sub-Modal: Document / Certificate Preview ─── */}
      {documentPreviewTarget && (
        <div className="fixed inset-0 z-70 bg-slate-900/80 backdrop-blur-xs flex items-center justify-center p-3">
          <div className="w-full max-w-4xl max-h-[90vh] bg-white rounded-2xl border border-slate-200 shadow-2xl flex flex-col overflow-hidden">
            <div className="flex items-center justify-between p-3.5 border-b border-slate-100 bg-slate-50">
              <span className="font-bold text-slate-900 text-xs truncate max-w-md">{documentPreviewTarget.title}</span>
              <div className="flex items-center gap-2">
                <a
                  href={documentPreviewTarget.url}
                  download={documentPreviewTarget.title}
                  className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-200 transition"
                  title="Download File"
                >
                  <Download className="h-4 w-4" />
                </a>
                <button
                  type="button"
                  onClick={() => setDocumentPreviewTarget(null)}
                  className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-200 transition cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            <div className="flex-1 p-2 bg-slate-900/10 flex items-center justify-center overflow-auto">
              {documentPreviewTarget.type.startsWith("image/") ? (
                <img
                  src={documentPreviewTarget.url}
                  alt={documentPreviewTarget.title}
                  className="max-h-[75vh] object-contain rounded-lg shadow-sm"
                />
              ) : (
                <iframe
                  src={documentPreviewTarget.url}
                  title={documentPreviewTarget.title}
                  className="w-full h-[75vh] rounded-lg border border-slate-200 bg-white"
                />
              )}
            </div>
          </div>
        </div>
      )}

      {/* ─── Sub-Modal: Date Attendance & Teaching Detailed Note Popup ─── */}
      {dateDetailModalDay && (
        <div
          className="fixed inset-0 z-70 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 animate-in fade-in duration-150"
          onClick={() => setDateDetailModalDay(null)}
        >
          <div
            className="w-full max-w-2xl bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden animate-in zoom-in-95 duration-150 flex flex-col max-h-[90vh]"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200 bg-slate-50/70">
              <div className="flex items-center gap-2.5">
                <div className="p-2 rounded-xl bg-brand-50 text-brand-700 border border-brand-200/60">
                  <Calendar className="h-4 w-4" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900">
                    {dateDetailModalDay.date} ({dateDetailModalDay.dayOfWeek})
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    Detailed HRMS Attendance & Academic Teaching Record
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <span
                  className={cn(
                    "px-2.5 py-1 rounded-full text-xs font-bold border",
                    dateDetailModalDay.attendance.status === "present"
                      ? "bg-emerald-50 text-emerald-800 border-emerald-200"
                      : dateDetailModalDay.attendance.status === "late"
                        ? "bg-amber-50 text-amber-800 border-amber-200"
                        : dateDetailModalDay.attendance.status === "leave"
                          ? "bg-purple-50 text-purple-800 border-purple-200"
                          : dateDetailModalDay.attendance.status === "od"
                            ? "bg-blue-50 text-blue-800 border-blue-200"
                            : dateDetailModalDay.attendance.status === "weekend"
                              ? "bg-slate-100 text-slate-600 border-slate-200"
                              : "bg-rose-50 text-rose-800 border-rose-200",
                  )}
                >
                  {dateDetailModalDay.attendance.displayStatus}
                </span>

                <button
                  type="button"
                  onClick={() => setDateDetailModalDay(null)}
                  className="p-1 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 transition cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            {/* Scrollable Modal Body */}
            <div className="p-5 overflow-y-auto space-y-4 text-xs">
              {/* HRMS Note Card */}
              {dateDetailModalDay.attendance.leaveDetails ? (
                <div className="p-3.5 rounded-xl bg-purple-50/80 border border-purple-200 space-y-1.5">
                  <div className="flex items-center gap-2 text-purple-900 font-bold">
                    <AlertTriangle className="h-4 w-4 text-purple-700" />
                    <span>HRMS Leave Record: {dateDetailModalDay.attendance.leaveDetails.leaveType}</span>
                    <span className="text-[10px] font-semibold bg-purple-200/70 text-purple-900 px-1.5 py-0.2 rounded ml-auto uppercase">
                      {dateDetailModalDay.attendance.leaveDetails.status || "Approved"}
                    </span>
                  </div>
                  {dateDetailModalDay.attendance.leaveDetails.purpose && (
                    <p className="text-purple-950 font-medium text-[11px]">
                      <strong>Purpose:</strong> {dateDetailModalDay.attendance.leaveDetails.purpose}
                    </p>
                  )}
                  {dateDetailModalDay.attendance.leaveDetails.reason && (
                    <p className="text-purple-800 text-[11px]">
                      <strong>Reason / Remarks:</strong> {dateDetailModalDay.attendance.leaveDetails.reason}
                    </p>
                  )}
                </div>
              ) : dateDetailModalDay.attendance.odDetails ? (
                <div className="p-3.5 rounded-xl bg-blue-50/80 border border-blue-200 space-y-1.5">
                  <div className="flex items-center gap-2 text-blue-900 font-bold">
                    <ShieldCheck className="h-4 w-4 text-blue-700" />
                    <span>HRMS On Duty (OD) Record: {dateDetailModalDay.attendance.odDetails.odType || "On Duty"}</span>
                  </div>
                  {dateDetailModalDay.attendance.odDetails.placeVisited && (
                    <p className="text-blue-950 font-medium text-[11px]">
                      <strong>Place Visited:</strong> {dateDetailModalDay.attendance.odDetails.placeVisited}
                    </p>
                  )}
                  {dateDetailModalDay.attendance.odDetails.purpose && (
                    <p className="text-blue-800 text-[11px]">
                      <strong>Purpose:</strong> {dateDetailModalDay.attendance.odDetails.purpose}
                    </p>
                  )}
                </div>
              ) : dateDetailModalDay.attendance.permissionDetails ? (
                <div className="p-3.5 rounded-xl bg-cyan-50/80 border border-cyan-200 space-y-1 text-cyan-950">
                  <span className="font-bold block">HRMS Permission Record</span>
                  <p className="text-[11px]">
                    <strong>Duration:</strong> {dateDetailModalDay.attendance.permissionDetails.hours || 1} Hour(s)
                  </p>
                  {dateDetailModalDay.attendance.permissionDetails.reason && (
                    <p className="text-[11px]">
                      <strong>Reason:</strong> {dateDetailModalDay.attendance.permissionDetails.reason}
                    </p>
                  )}
                </div>
              ) : null}

              {/* In Thumb & Out Thumb Only */}
              {(() => {
                const punches = dateDetailModalDay.attendance.punches || [];
                const inPunch = punches[0];
                const outPunch = punches.length > 1 ? punches[punches.length - 1] : null;

                const inThumbTime = dateDetailModalDay.attendance.checkInTime || inPunch?.time || "—";
                const inThumbDevice = inPunch?.device || (inThumbTime !== "—" ? "Biometric Device" : null);

                const outThumbTime = dateDetailModalDay.attendance.checkOutTime || outPunch?.time || "—";
                const outThumbDevice = outPunch?.device || (outThumbTime !== "—" ? "Biometric Device" : null);

                return (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {/* In Thumb */}
                    <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between">
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="p-2.5 rounded-xl bg-emerald-100 text-emerald-700 shrink-0">
                          <Fingerprint className="h-5 w-5" />
                        </div>
                        <div className="min-w-0">
                          <span className="text-[10px] text-slate-400 font-bold uppercase tracking-wider block">In Thumb</span>
                          <span className="font-mono font-bold text-base text-slate-900 block leading-tight mt-0.5">
                            {inThumbTime}
                          </span>
                        </div>
                      </div>
                      {inThumbDevice && inThumbTime !== "—" && (
                        <span className="text-[11px] font-mono px-2.5 py-1 rounded-md bg-white text-slate-700 border border-slate-200 truncate max-w-[150px] shadow-2xs font-medium">
                          {inThumbDevice}
                        </span>
                      )}
                    </div>

                    {/* Out Thumb */}
                    <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between">
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="p-2.5 rounded-xl bg-blue-100 text-blue-700 shrink-0">
                          <Fingerprint className="h-5 w-5" />
                        </div>
                        <div className="min-w-0">
                          <span className="text-[10px] text-slate-400 font-bold uppercase tracking-wider block">Out Thumb</span>
                          <span className="font-mono font-bold text-base text-slate-900 block leading-tight mt-0.5">
                            {outThumbTime}
                          </span>
                        </div>
                      </div>
                      {outThumbDevice && outThumbTime !== "—" && (
                        <span className="text-[11px] font-mono px-2.5 py-1 rounded-md bg-white text-slate-700 border border-slate-200 truncate max-w-[150px] shadow-2xs font-medium">
                          {outThumbDevice}
                        </span>
                      )}
                    </div>
                  </div>
                );
              })()}

              {/* Teaching Classes / Slots */}
              <div className="space-y-2 pt-1 border-t border-slate-100">
                <div className="flex items-center justify-between">
                  <h4 className="text-[11px] font-bold text-slate-700 uppercase tracking-wider flex items-center gap-1.5">
                    <BookOpen className="h-3.5 w-3.5 text-brand-600" />
                    Teaching Slots Breakdown ({dateDetailModalDay.teaching.allocatedCount} Slots)
                  </h4>
                  <span className="text-[10px] font-bold text-slate-500">
                    {dateDetailModalDay.teaching.postedCount} Posted &bull; {dateDetailModalDay.teaching.pendingCount} Pending
                  </span>
                </div>

                {dateDetailModalDay.teaching.slots.length === 0 ? (
                  <div className="p-4 rounded-xl bg-slate-50 text-center text-slate-400 text-xs italic">
                    {dateDetailModalDay.isWeekend ? "Sunday — No academic classes scheduled." : "No class slots allotted for this faculty on this day (Free Day)."}
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {dateDetailModalDay.teaching.slots.map((slot, sIdx) => (
                      <div
                        key={sIdx}
                        className={cn(
                          "p-3 rounded-xl border text-xs space-y-1",
                          slot.isPosted ? "bg-emerald-50/40 border-emerald-200" : "bg-slate-50/70 border-slate-200",
                        )}
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-mono font-bold text-[11px] bg-white text-slate-800 px-1.5 py-0.5 rounded border border-slate-200">
                            {slot.slotLabel}
                          </span>
                          <span className="text-[10px] text-slate-500 font-mono">
                            {slot.startTime || "—"} - {slot.endTime || "—"}
                          </span>
                        </div>
                        <div className="font-bold text-slate-900 truncate" title={slot.subjectName}>
                          {slot.subjectName}
                        </div>
                        <div className="flex items-center justify-between text-[11px] text-slate-500">
                          <span className="font-mono text-brand-700 font-semibold">{slot.subjectCode || "—"}</span>
                          <span>Sec: {slot.sectionName || "A"}</span>
                        </div>
                        <div className="pt-1.5 border-t border-slate-100 flex items-center justify-between text-[11px]">
                          {slot.substitutionType === "taken_by_substitute" ? (
                            <span className="inline-flex items-center gap-1 font-semibold text-purple-700 bg-purple-50 px-1.5 py-0.5 rounded border border-purple-200">
                              <ArrowRightLeft className="h-3 w-3 text-purple-600" />
                              <span>Substituted &bull; {slot.postedByName ? `Taken by ${slot.postedByName}` : "Taken by Substitute"}</span>
                            </span>
                          ) : slot.substitutionType === "covered_as_substitute" ? (
                            <span className="inline-flex items-center gap-1 font-semibold text-blue-700 bg-blue-50 px-1.5 py-0.5 rounded border border-blue-200">
                              <Users className="h-3 w-3 text-blue-600" />
                              <span>Substituted &bull; {slot.allottedFacultyName ? `Covered for ${slot.allottedFacultyName}` : "Covered as Substitute"}</span>
                            </span>
                          ) : slot.substitutionType === "assigned_substitute" ? (
                            <span className="inline-flex items-center gap-1 font-semibold text-amber-700 bg-amber-50 px-1.5 py-0.5 rounded border border-amber-200">
                              <ArrowRightLeft className="h-3 w-3 text-amber-600" />
                              <span>Substitute Assigned: {slot.postedByName}</span>
                            </span>
                          ) : slot.isPosted ? (
                            <span className="inline-flex items-center gap-1 font-semibold text-emerald-700">
                              <CheckCircle className="h-3 w-3" /> Posted (Self)
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 font-semibold text-amber-700">
                              <Clock className="h-3 w-3" /> Pending Posting
                            </span>
                          )}
                          {slot.postedAt && (
                            <span className="font-mono text-[10px] text-slate-400">
                              {slot.postedAt.split(" ")[1] || ""}
                            </span>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Modal Footer */}
            <div className="px-5 py-3 border-t border-slate-200 bg-slate-50/60 flex justify-end">
              <Button type="button" variant="secondary" size="sm" onClick={() => setDateDetailModalDay(null)}>
                Close Note
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function SemesterTargetCalendar({
  item,
  onClose,
}: {
  item: StaffSemesterAcademicHistoryItem;
  onClose: () => void;
}) {
  // Build dateIso -> periodsCount map from targetDayBreakdown
  const datePeriodsMap = useMemo(() => {
    const map = new Map<string, number>();
    for (const day of item.targetDayBreakdown ?? []) {
      for (const d of day.dates ?? []) {
        map.set(d, (map.get(d) ?? 0) + day.periodsPerWeek);
      }
    }
    return map;
  }, [item.targetDayBreakdown]);

  // Build list of YYYY-MM months between semStartDate and semEndDate
  const months = useMemo(() => {
    const allDates = Array.from(datePeriodsMap.keys()).sort();
    const startIso = item.semStartDate || allDates[0];
    const endIso = item.semEndDate || allDates[allDates.length - 1];
    if (!startIso || !endIso) return [];
    const [sy, sm] = startIso.slice(0, 7).split("-").map(Number);
    const [ey, em] = endIso.slice(0, 7).split("-").map(Number);
    if (!sy || !sm || !ey || !em) return [];
    const list: string[] = [];
    let y = sy;
    let m = sm;
    while (y < ey || (y === ey && m <= em)) {
      list.push(`${y}-${String(m).padStart(2, "0")}`);
      m += 1;
      if (m > 12) {
        m = 1;
        y += 1;
      }
    }
    return list;
  }, [item.semStartDate, item.semEndDate, datePeriodsMap]);

  const todayIso = new Date().toISOString().slice(0, 10);
  const [selectedDateIso, setSelectedDateIso] = useState<string | null>(null);

  type DayStatusKind =
    | "none"
    | "posted"
    | "substituted"
    | "absent"
    | "pending"
    | "holiday"
    | "upcoming";

  type CalendarCell = {
    day: number | null;
    iso: string | null;
    periods: number;
    inWindow: boolean;
    statusKind: DayStatusKind;
    badgeText: string;
    ds: NonNullable<StaffSemesterAcademicHistoryItem["dateStatuses"]>[string] | null;
  };

  const monthBlocks = useMemo(() => {
    return months.map((monthIso) => {
      const [yearNum, monthNum] = monthIso.split("-").map(Number);
      const monthLabel =
        yearNum && monthNum
          ? new Date(Date.UTC(yearNum, monthNum - 1, 1)).toLocaleDateString("en-IN", {
            month: "short",
            year: "numeric",
            timeZone: "UTC",
          })
          : monthIso;

      const firstDayOfWeek = yearNum && monthNum ? new Date(Date.UTC(yearNum, monthNum - 1, 1)).getUTCDay() : 0;
      const daysInMonth = yearNum && monthNum ? new Date(Date.UTC(yearNum, monthNum, 0)).getUTCDate() : 0;
      const cells: CalendarCell[] = [];

      for (let i = 0; i < firstDayOfWeek; i++) {
        cells.push({
          day: null,
          iso: null,
          periods: 0,
          inWindow: false,
          statusKind: "none",
          badgeText: "",
          ds: null,
        });
      }

      let monthPeriods = 0;
      let monthPosted = 0;

      for (let d = 1; d <= daysInMonth; d++) {
        const iso = `${yearNum}-${String(monthNum).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
        const targetPeriods = datePeriodsMap.get(iso) ?? 0;
        const ds = item.dateStatuses?.[iso] ?? null;
        const periods = ds ? Math.max(targetPeriods, ds.scheduled) : targetPeriods;
        const inWindow =
          (!item.semStartDate || iso >= item.semStartDate) &&
          (!item.semEndDate || iso <= item.semEndDate);

        if (periods > 0) monthPeriods += periods;
        if (ds?.posted) monthPosted += ds.posted;

        let statusKind: DayStatusKind = "none";
        let badgeText = "";

        if (ds && ds.holiday > 0 && ds.scheduled === 0) {
          statusKind = "holiday";
          badgeText = "Hol";
        } else if (periods > 0 || (ds && ds.scheduled > 0)) {
          if (ds && ds.substituted > 0) {
            statusKind = "substituted";
            badgeText = `⇄${ds.substituted}p`;
          } else if (ds && ds.posted > 0 && ds.pending === 0) {
            statusKind = "posted";
            badgeText = `✓${ds.posted}p`;
          } else if (iso <= todayIso) {
            if (ds && !ds.facultyPresent) {
              statusKind = "absent";
              badgeText = `✕`;
            } else if (ds) {
              statusKind = "pending";
              badgeText = ds.posted > 0 ? `${ds.posted}/${ds.scheduled}` : `${ds.pending || periods}p`;
            } else {
              statusKind = "pending";
              badgeText = `${periods}p`;
            }
          } else {
            statusKind = "upcoming";
            badgeText = `${periods}p`;
          }
        }

        cells.push({ day: d, iso, periods, inWindow, statusKind, badgeText, ds });
      }

      return { monthIso, monthLabel, cells, monthPeriods, monthPosted };
    });
  }, [months, datePeriodsMap, item.dateStatuses, item.semStartDate, item.semEndDate, todayIso]);

  const totalStats = useMemo(() => {
    let posted = 0;
    let pending = 0;
    let absent = 0;
    let sub = 0;
    for (const block of monthBlocks) {
      for (const c of block.cells) {
        if (c.ds) {
          posted += c.ds.posted;
          pending += c.ds.pending;
          sub += c.ds.substituted;
          if (!c.ds.facultyPresent && c.ds.pending > 0 && c.iso && c.iso <= todayIso) {
            absent += 1;
          }
        }
      }
    }
    return { posted, pending, absent, sub };
  }, [monthBlocks, todayIso]);

  const selectedCell = useMemo(() => {
    if (!selectedDateIso) return null;
    for (const block of monthBlocks) {
      const match = block.cells.find((c) => c.iso === selectedDateIso);
      if (match) return match;
    }
    return null;
  }, [selectedDateIso, monthBlocks]);

  return (
    <div className="mt-2 rounded-xl border border-brand-200 bg-brand-50/30 p-3 space-y-3">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-brand-100 pb-2">
        <div>
          <p className="text-xs font-bold text-navy-900">
            Semester Target Calendar ({item.totalSemesterSlots} Target Periods · {months.length} Months)
          </p>
          <p className="text-[11px] text-slate-500">
            {item.semStartDate && item.semEndDate
              ? `${item.semStartDate} to ${item.semEndDate} (${item.semesterWeeks} weeks)`
              : `${item.semesterWeeks} weeks target`}
          </p>
        </div>

        <button
          type="button"
          onClick={onClose}
          className="text-[11px] font-semibold text-slate-500 hover:text-navy-900 px-2.5 py-1 rounded-lg border border-slate-200 bg-white cursor-pointer"
        >
          Close
        </button>
      </div>

      {/* Status Legend */}
      <div className="flex flex-wrap items-center gap-3 text-[10px] font-semibold text-slate-600">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-xs bg-emerald-500 inline-block" />
          Posted ({totalStats.posted})
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-xs bg-amber-500 inline-block" />
          Not Posted ({totalStats.pending})
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-xs bg-rose-500 inline-block" />
          Faculty Absent ({totalStats.absent} days)
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-xs bg-indigo-500 inline-block" />
          Class Changed / Sub ({totalStats.sub})
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-xs bg-purple-400 inline-block" />
          Holiday
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-xs border border-dashed border-slate-400 bg-slate-100 inline-block" />
          Upcoming
        </span>
      </div>

      {/* Selected Date Detail Strip */}
      {selectedCell && (
        <div className="rounded-lg border border-brand-200 bg-white px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs shadow-2xs">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="font-mono font-bold text-navy-900">{selectedCell.iso}</span>
            <span className="text-slate-600">
              Target: <strong>{selectedCell.periods}p</strong>
            </span>
            {selectedCell.ds ? (
              <>
                <span className="text-emerald-700 font-semibold">
                  Posted: {selectedCell.ds.posted}
                </span>
                <span className="text-amber-700 font-semibold">
                  Not Posted: {selectedCell.ds.pending}
                </span>
                {selectedCell.ds.substituted > 0 && (
                  <span className="text-indigo-700 font-semibold">
                    Class Changed / Sub: {selectedCell.ds.substituted}
                  </span>
                )}
                <span
                  className={cn(
                    "rounded-full px-2 py-0.5 text-[10px] font-bold",
                    selectedCell.ds.facultyPresent
                      ? "bg-emerald-100 text-emerald-800"
                      : "bg-rose-100 text-rose-800",
                  )}
                >
                  Faculty: {selectedCell.ds.facultyPresent ? "Present" : "Absent"}
                </span>
              </>
            ) : (
              <span className="text-slate-500">
                {selectedCell.statusKind === "upcoming"
                  ? "Upcoming scheduled class"
                  : "No attendance session generated yet"}
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={() => setSelectedDateIso(null)}
            className="text-[10px] font-semibold text-slate-500 hover:text-navy-900 cursor-pointer"
          >
            Clear
          </button>
        </div>
      )}

      {/* All Months Side-by-Side Grid */}
      {monthBlocks.length === 0 ? (
        <p className="text-xs text-slate-500">
          No semester calendar dates or published timetable slots available for this subject.
        </p>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
          {monthBlocks.map((block) => (
            <div
              key={block.monthIso}
              className="rounded-lg border border-slate-200 bg-white p-2.5 space-y-1.5"
            >
              <div className="flex items-center justify-between border-b border-slate-100 pb-1">
                <span className="text-xs font-bold text-navy-900">{block.monthLabel}</span>
                <span className="text-[10px] text-slate-500 font-medium">
                  {block.monthPosted > 0 ? (
                    <span className="text-emerald-700 font-bold">{block.monthPosted} posted · </span>
                  ) : null}
                  {block.monthPeriods}p target
                </span>
              </div>

              <div className="grid grid-cols-7 gap-0.5 text-center text-[9px] font-bold uppercase text-slate-400">
                <div>S</div>
                <div>M</div>
                <div>T</div>
                <div>W</div>
                <div>T</div>
                <div>F</div>
                <div>S</div>
              </div>

              <div className="grid grid-cols-7 gap-0.5">
                {block.cells.map((cell, cIdx) => {
                  if (!cell.day) {
                    return <div key={`empty-${cIdx}`} className="h-8 rounded bg-slate-50/30" />;
                  }
                  const isInteractive = cell.statusKind !== "none";
                  const isSelected = cell.iso && selectedDateIso === cell.iso;

                  const cellStyle =
                    cell.statusKind === "posted"
                      ? "bg-emerald-50 border-emerald-400 text-emerald-950 font-bold"
                      : cell.statusKind === "substituted"
                        ? "bg-indigo-50 border-indigo-400 text-indigo-950 font-bold"
                        : cell.statusKind === "absent"
                          ? "bg-rose-50 border-rose-400 text-rose-950 font-bold"
                          : cell.statusKind === "pending"
                            ? "bg-amber-50 border-amber-400 text-amber-950 font-bold"
                            : cell.statusKind === "holiday"
                              ? "bg-purple-50 border-purple-300 text-purple-900 font-bold"
                              : cell.statusKind === "upcoming"
                                ? "bg-slate-50 border-dashed border-slate-300 text-slate-700 font-semibold"
                                : cell.inWindow
                                  ? "bg-white border-slate-100 text-slate-400"
                                  : "bg-slate-50/50 border-slate-100 text-slate-300";

                  const badgeTextStyle =
                    cell.statusKind === "posted"
                      ? "text-emerald-700"
                      : cell.statusKind === "substituted"
                        ? "text-indigo-700"
                        : cell.statusKind === "absent"
                          ? "text-rose-700"
                          : cell.statusKind === "pending"
                            ? "text-amber-700"
                            : cell.statusKind === "holiday"
                              ? "text-purple-700"
                              : "text-slate-500";

                  return (
                    <button
                      key={cell.iso}
                      type="button"
                      disabled={!isInteractive}
                      onClick={() => {
                        if (isInteractive && cell.iso) {
                          setSelectedDateIso(isSelected ? null : cell.iso);
                        }
                      }}
                      className={cn(
                        "h-8 rounded border px-0.5 py-0.5 flex flex-col items-center justify-center text-[10px] leading-tight transition-all",
                        cellStyle,
                        isInteractive && "cursor-pointer hover:ring-1 hover:ring-brand-400",
                        isSelected && "ring-2 ring-brand-600",
                      )}
                      title={
                        cell.iso
                          ? `${cell.iso}: ${cell.badgeText || "No scheduled class"}`
                          : undefined
                      }
                    >
                      <span className="leading-none">{cell.day}</span>
                      {cell.badgeText && (
                        <span className={cn("text-[8px] font-bold leading-none mt-0.5", badgeTextStyle)}>
                          {cell.badgeText}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
