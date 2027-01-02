"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import { PageHeader } from "@/components/ui/PageHeader";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { Modal } from "@/components/ui/Modal";
import { PageSkeleton } from "@/components/ui/PageSkeleton";
import { apiFetch } from "@/lib/api";
import { cn } from "@/lib/cn";
import { useAuth } from "@/components/auth/AuthProvider";
import { isTeachingStaffOnly } from "@/lib/teaching-scope";
import { StudentAvatar } from "@/features/students/StudentAvatar";

type AttendanceMark = "present" | "absent";
type FilterMark = "all" | "present" | "absent";

type StudentMark = {
  id: string;
  studentDbId: number;
  name: string;
  admissionNo: string;
  pinNo: string | null;
  studentStatus?: string | null;
  course?: string | null;
  branch?: string | null;
  year?: number | null;
  semester?: number | null;
  section?: string | null;
  sessionId?: number;
  hasPhoto?: boolean;
  status: AttendanceMark;
  remarks: string | null;
};

type Payload = {
  session: {
    id: number;
    sessionIds?: number[];
    branchName?: string | null;
    cohorts?: Array<{
      sessionId: number;
      branchId: number;
      branchName: string;
      section: string | null;
      label: string;
    }>;
    subjectName: string | null;
    subjectCode: string | null;
    section: string | null;
    sections?: string[];
    slotLabel: string | null;
    batchLabel?: string | null;
    time: string;
    date: string;
    facultyName: string | null;
    roomLabel: string | null;
    studentCount: number;
    posted: boolean;
  };
  posted: boolean;
  staffAbsent?: { absent: boolean; label: string | null } | null;
  lessonPlan?: {
    id: number;
    planType: string;
    subjectName: string;
    suggestedTopic: {
      topicId: number;
      unitNumber: number;
      unitTitle: string;
      topicOrder: number;
      topicName: string;
      slotInTopic: number;
      slotsCount: number;
      overallSlotNumber: number;
      exceededPlan: boolean;
    };
    savedTopic: {
      topicId: number | null;
      topicName: string | null;
      completion?: string | null;
      notes?: string | null;
    } | null;
    topics: Array<{
      id: number;
      unitNumber: number;
      unitTitle: string;
      topicOrder: number;
      topicName: string;
      slotsCount: number;
    }>;
  } | null;
  students: StudentMark[];
};

type TopicCompletion = "partial" | "50_completed" | "full_completed";

const TOPIC_COMPLETION_OPTIONS: Array<{
  value: TopicCompletion;
  label: string;
  badgeClass: string;
}> = [
  {
    value: "partial",
    label: "Partial",
    badgeClass: "bg-amber-100 text-amber-800 border-amber-200",
  },
  {
    value: "50_completed",
    label: "50% Completed",
    badgeClass: "bg-sky-100 text-sky-800 border-sky-200",
  },
  {
    value: "full_completed",
    label: "Full Completed",
    badgeClass: "bg-emerald-100 text-emerald-800 border-emerald-200",
  },
];

function getCompletionLabel(val: string | null | undefined): string | null {
  if (!val) return null;
  return TOPIC_COMPLETION_OPTIONS.find((o) => o.value === val)?.label ?? val;
}

function getCompletionBadgeClass(val: string | null | undefined): string {
  return (
    TOPIC_COMPLETION_OPTIONS.find((o) => o.value === val)?.badgeClass ??
    "bg-slate-100 text-slate-700 border-slate-200"
  );
}

const MARKS: AttendanceMark[] = ["present", "absent"];

const markClass: Record<AttendanceMark, string> = {
  present: "bg-green-50 text-success",
  absent: "bg-red-50 text-critical",
};

function normalizeStatus(status: string | null | undefined): AttendanceMark {
  return status === "absent" ? "absent" : "present";
}

function formatSectionDisplay(section: string | null | undefined, sections?: string[] | null) {
  if (sections && sections.length > 1) {
    const cleaned = sections.map((s) => s.replace(/^section\s+/i, "").trim());
    return `Sections ${cleaned.join(", ")}`;
  }
  if (!section) return "";
  const trimmed = section.trim();
  if (/^sections?\s+/i.test(trimmed)) {
    return trimmed;
  }
  if (trimmed.includes(",")) {
    const parts = trimmed.split(",").map((s) => s.replace(/^section\s+/i, "").trim());
    return `Sections ${parts.join(", ")}`;
  }
  return `Section ${trimmed}`;
}

function normalizeSectionKey(sec: string | null | undefined) {
  if (!sec) return "";
  return sec.replace(/^section\s+/i, "").trim().toLowerCase();
}

export function AttendancePostSessionView() {
  const params = useParams<{ sessionId: string }>();
  const searchParams = useSearchParams();
  const { authorization } = useAuth();
  const teachingStaffOnly = isTeachingStaffOnly(authorization);
  const sessionId = params.sessionId;
  const [payload, setPayload] = useState<Payload | null>(null);
  const [students, setStudents] = useState<StudentMark[]>([]);
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<FilterMark>("all");
  const [selectedSectionFilter, setSelectedSectionFilter] = useState<string>("all");
  const [selectedCohortSessionId, setSelectedCohortSessionId] = useState<string>("all");
  const [showConfirmModal, setShowConfirmModal] = useState(false);
  const [modalFilter, setModalFilter] = useState<FilterMark>("all");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  const [editReason, setEditReason] = useState("");
  const [selectedTopicId, setSelectedTopicId] = useState<number | "">("");
  const [selectedTopicCompletion, setSelectedTopicCompletion] =
    useState<TopicCompletion>("full_completed");
  const [selectedTopicNotes, setSelectedTopicNotes] = useState<string>("");
  const [topicUpdating, setTopicUpdating] = useState(false);
  const [showTopicModal, setShowTopicModal] = useState(false);
  const [modalUnitNumber, setModalUnitNumber] = useState<number>(1);
  const [modalTopicId, setModalTopicId] = useState<number | "">("");
  const [modalTopicCompletion, setModalTopicCompletion] =
    useState<TopicCompletion>("full_completed");
  const [modalTopicNotes, setModalTopicNotes] = useState<string>("");

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoading(true);
      setError(null);
      try {
        const response = await apiFetch(`/attendance/sessions/${encodeURIComponent(sessionId)}`,
          { cache: "no-store" },
        );
        const body = await response.json().catch(() => ({}));
        if (!response.ok) {
          throw new Error(
            typeof body === "object" && body && "message" in body
              ? String((body as { message: string }).message)
              : "Unable to load class session",
          );
        }
        if (!cancelled) {
          const data = body as Payload;
          
          // Show only regular status students on the attendance posting roster
          const regularStudents = (data.students || []).filter((student) => {
            const st = (student.studentStatus || "").trim().toLowerCase();
            return !st || st === "regular";
          });

          const sortedStudents = [...regularStudents].sort((a, b) => {
            const aKey = (a.pinNo && a.pinNo.trim()) ? a.pinNo.trim() : a.admissionNo;
            const bKey = (b.pinNo && b.pinNo.trim()) ? b.pinNo.trim() : b.admissionNo;
            return aKey.localeCompare(bKey, undefined, { numeric: true, sensitivity: 'base' });
          });
          
          setPayload({
            ...data,
            session: {
              ...data.session,
              studentCount: sortedStudents.length,
            },
            students: sortedStudents,
          });

          setStudents(
            sortedStudents.map((student) => ({
              ...student,
              status: normalizeStatus(student.status),
            })),
          );

          if (data.lessonPlan) {
            const initialTopicId =
              data.lessonPlan.savedTopic?.topicId ??
              data.lessonPlan.suggestedTopic?.topicId ??
              "";
            const initialCompletion =
              (data.lessonPlan.savedTopic?.completion as TopicCompletion | undefined) ??
              "full_completed";
            const initialNotes = data.lessonPlan.savedTopic?.notes ?? "";
            setSelectedTopicId(initialTopicId);
            setSelectedTopicCompletion(initialCompletion);
            setSelectedTopicNotes(initialNotes);
            if (searchParams.get("selectTopic") === "1") {
              const currentTopic = data.lessonPlan.topics.find(
                (t) => t.id === Number(initialTopicId),
              );
              setModalUnitNumber(
                currentTopic?.unitNumber ?? data.lessonPlan.suggestedTopic?.unitNumber ?? 1,
              );
              setModalTopicId(initialTopicId);
              setModalTopicCompletion(initialCompletion);
              setModalTopicNotes(initialNotes);
              setShowTopicModal(true);
            }
          } else {
            setSelectedTopicId("");
          }
        }
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : "Unable to load");
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [sessionId]);

  const filtered = useMemo(() => {
    let list = students;
    if (selectedCohortSessionId !== "all") {
      const targetSid = Number(selectedCohortSessionId);
      list = list.filter((s) => Number(s.sessionId) === targetSid);
    } else if (selectedSectionFilter !== "all") {
      const targetSec = normalizeSectionKey(selectedSectionFilter);
      list = list.filter((s) => normalizeSectionKey(s.section) === targetSec);
    }
    if (statusFilter === "present") {
      list = list.filter((s) => s.status === "present");
    } else if (statusFilter === "absent") {
      list = list.filter((s) => s.status === "absent");
    }
    const q = query.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (s) =>
        s.name.toLowerCase().includes(q) ||
        s.admissionNo.toLowerCase().includes(q) ||
        (s.pinNo && s.pinNo.toLowerCase().includes(q)),
    );
  }, [students, query, statusFilter, selectedSectionFilter, selectedCohortSessionId]);

  const modalFilteredStudents = useMemo(() => {
    let list = students;
    if (selectedCohortSessionId !== "all") {
      const targetSid = Number(selectedCohortSessionId);
      list = list.filter((s) => Number(s.sessionId) === targetSid);
    } else if (selectedSectionFilter !== "all") {
      const targetSec = normalizeSectionKey(selectedSectionFilter);
      list = list.filter((s) => normalizeSectionKey(s.section) === targetSec);
    }
    if (modalFilter === "present") {
      return list.filter((s) => s.status === "present");
    }
    if (modalFilter === "absent") {
      return list.filter((s) => s.status === "absent");
    }
    return list;
  }, [students, modalFilter, selectedSectionFilter, selectedCohortSessionId]);

  const counts = useMemo(() => {
    return {
      total: students.length,
      present: students.filter((s) => s.status === "present").length,
      absent: students.filter((s) => s.status === "absent").length,
    };
  }, [students]);

  const cohortCounts = useMemo(() => {
    const map = new Map<number, { total: number; present: number; absent: number }>();
    if (!payload?.session.cohorts || payload.session.cohorts.length <= 1) return map;
    for (const c of payload.session.cohorts) {
      const matching = students.filter((s) => Number(s.sessionId) === Number(c.sessionId));
      map.set(Number(c.sessionId), {
        total: matching.length,
        present: matching.filter((s) => s.status === "present").length,
        absent: matching.filter((s) => s.status === "absent").length,
      });
    }
    return map;
  }, [students, payload?.session.cohorts]);

  const urlDate = searchParams.get("date");
  const backDate =
    urlDate && /^\d{4}-\d{2}-\d{2}$/.test(urlDate)
      ? urlDate
      : payload?.session.date && /^\d{4}-\d{2}-\d{2}$/.test(payload.session.date)
        ? payload.session.date
        : null;
  const backHref = backDate
    ? `/attendance-posting?date=${encodeURIComponent(backDate)}`
    : "/attendance-posting";

  const sectionCounts = useMemo(() => {
    const map = new Map<string, { total: number; present: number; absent: number }>();
    if (!payload?.session.sections || payload.session.sections.length <= 1) return map;
    for (const sec of payload.session.sections) {
      const key = normalizeSectionKey(sec);
      const matching = students.filter((s) => normalizeSectionKey(s.section) === key);
      map.set(key, {
        total: matching.length,
        present: matching.filter((s) => s.status === "present").length,
        absent: matching.filter((s) => s.status === "absent").length,
      });
    }
    return map;
  }, [students, payload?.session.sections]);

  const isStaffAbsentLocked = Boolean(payload?.staffAbsent?.absent);

  function handleMarkAllVisible(status: AttendanceMark) {
    if (isStaffAbsentLocked) return;
    const visibleIds = new Set(filtered.map((s) => s.id));
    setStudents((prev) =>
      prev.map((s) => (visibleIds.has(s.id) ? { ...s, status } : s)),
    );
    setSaved(null);
  }

  function setStatus(id: string, status: AttendanceMark) {
    if (isStaffAbsentLocked) return;
    setStudents((prev) => prev.map((s) => (s.id === id ? { ...s, status } : s)));
    setSaved(null);
  }

  function handleOpenSubmitModal() {
    if (isStaffAbsentLocked) return;
    setError(null);
    if (payload?.posted && !editReason.trim()) {
      setError("Please enter an edit reason before updating.");
      return;
    }
    setModalFilter("all");
    setShowConfirmModal(true);
  }

  async function executeSubmit() {
    setBusy(true);
    setError(null);
    setSaved(null);
    try {
      const chosenTopic = payload?.lessonPlan?.topics.find(
        (t) => t.id === Number(selectedTopicId),
      );
      const response = await apiFetch(`/attendance/sessions/${encodeURIComponent(sessionId)}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            editReason: payload?.posted ? editReason : undefined,
            lessonPlanTopicId: chosenTopic ? chosenTopic.id : null,
            lessonPlanTopicName: chosenTopic ? chosenTopic.topicName : null,
            lessonPlanTopicCompletion: chosenTopic ? selectedTopicCompletion : null,
            lessonPlanTopicNotes:
              chosenTopic &&
              (selectedTopicCompletion === "partial" || selectedTopicCompletion === "50_completed")
                ? selectedTopicNotes.trim() || null
                : null,
            students: students.map((s) => ({
              studentDbId: s.studentDbId,
              admissionNumber: s.admissionNo,
              status: s.status,
            })),
          }),
        },
      );
      const body = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(
          typeof body === "object" && body && "message" in body
            ? String((body as { message: string }).message)
            : "Failed to save attendance",
        );
      }
      setSaved(
        `Saved ${body.total} marks • Present ${body.present} • Absent ${body.absent}`,
      );
      setPayload((prev) => (prev ? { ...prev, posted: true } : prev));
      setShowConfirmModal(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save attendance");
    } finally {
      setBusy(false);
    }
  }

  const lessonPlanUnits = useMemo(() => {
    const lp = payload?.lessonPlan;
    if (!lp) return [];
    const map = new Map<
      number,
      {
        unitNumber: number;
        unitTitle: string;
        topics: typeof lp.topics;
      }
    >();
    for (const t of lp.topics) {
      let entry = map.get(t.unitNumber);
      if (!entry) {
        entry = {
          unitNumber: t.unitNumber,
          unitTitle: t.unitTitle || `Unit ${t.unitNumber}`,
          topics: [],
        };
        map.set(t.unitNumber, entry);
      }
      entry.topics.push(t);
    }
    return [...map.values()].sort((a, b) => a.unitNumber - b.unitNumber);
  }, [payload?.lessonPlan]);

  function openTopicModal() {
    const lp = payload?.lessonPlan;
    if (!lp) return;
    const currentId = selectedTopicId || lp.savedTopic?.topicId || lp.suggestedTopic?.topicId || "";
    const currentTopic = lp.topics.find((t) => t.id === Number(currentId));
    setModalUnitNumber(
      currentTopic?.unitNumber ?? lp.suggestedTopic?.unitNumber ?? lessonPlanUnits[0]?.unitNumber ?? 1,
    );
    const compInit =
      (lp.savedTopic?.completion as TopicCompletion | undefined) ?? selectedTopicCompletion;
    const notesInit = lp.savedTopic?.notes ?? selectedTopicNotes;
    setModalTopicId(currentId);
    setModalTopicCompletion(compInit);
    setModalTopicNotes(notesInit);
    setShowTopicModal(true);
  }

  async function handleUpdateTopicOnly(
    topicIdOverride?: number | "",
    completionOverride?: TopicCompletion,
    notesOverride?: string,
  ) {
    const targetId = topicIdOverride ?? selectedTopicId;
    const targetCompletion = completionOverride ?? selectedTopicCompletion;
    const targetNotes =
      targetCompletion === "partial" || targetCompletion === "50_completed"
        ? (notesOverride ?? selectedTopicNotes).trim() || null
        : null;
    if (!payload?.lessonPlan || !targetId) return;
    const chosenTopic = payload.lessonPlan.topics.find(
      (t) => t.id === Number(targetId),
    );
    if (!chosenTopic) return;
    setTopicUpdating(true);
    setError(null);
    setSaved(null);
    try {
      const response = await apiFetch(
        `/attendance/sessions/${encodeURIComponent(sessionId)}/topic`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            lessonPlanTopicId: chosenTopic.id,
            lessonPlanTopicName: chosenTopic.topicName,
            lessonPlanTopicCompletion: targetCompletion,
            lessonPlanTopicNotes: targetNotes,
          }),
        },
      );
      const body = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(
          typeof body === "object" && body && "message" in body
            ? String((body as { message: string }).message)
            : "Failed to update topic",
        );
      }
      setSelectedTopicId(chosenTopic.id);
      setSelectedTopicCompletion(targetCompletion);
      setSelectedTopicNotes(targetNotes ?? "");
      setPayload((prev) =>
        prev && prev.lessonPlan
          ? {
              ...prev,
              lessonPlan: {
                ...prev.lessonPlan,
                savedTopic: {
                  topicId: chosenTopic.id,
                  topicName: chosenTopic.topicName,
                  completion: targetCompletion,
                  notes: targetNotes,
                },
              },
            }
          : prev,
      );
      setSaved(
        `Topic updated to "${chosenTopic.topicName}" (${getCompletionLabel(targetCompletion)})`,
      );
      setShowTopicModal(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update topic");
    } finally {
      setTopicUpdating(false);
    }
  }

  if (loading) {
    return <PageSkeleton showFilterBar={false} showStats statCardsCount={4} columns={5} rows={8} />;
  }

  if (error && !payload) {
    return (
      <div>
        <PageHeader title="Attendance session" />
        <Card>
          <p className="text-sm text-critical">{error}</p>
          <Link href={backHref} className="mt-3 inline-block text-sm text-navy-800">
            Back to sessions
          </Link>
        </Card>
      </div>
    );
  }

  if (!payload) return null;

  return (
    <div className="flex h-[calc(100dvh-7rem)] flex-col">
      <div className="flex-none pb-1 sm:pb-2">
        {/* Desktop PageHeader */}
        <div className="hidden sm:block">
          <PageHeader
            title={
              <div className="flex items-center gap-2 flex-wrap text-base sm:text-2xl font-bold leading-tight text-navy-900">
                <span>{payload.session.subjectName ?? "Class session"}</span>
                <span className="text-slate-400 font-normal">|</span>
                <span className="whitespace-nowrap">{payload.session.time}</span>
              </div>
            }
            description={`${payload.session.cohorts && payload.session.cohorts.length > 1 ? payload.session.branchName : formatSectionDisplay(payload.session.section, payload.session.sections)}${payload.session.batchLabel ? ` • ${payload.session.batchLabel}` : ""} • ${payload.session.date}${payload.session.slotLabel ? ` • ${payload.session.slotLabel}` : ""}${payload.session.cohorts && payload.session.cohorts.length > 1 ? ` • Combined (${payload.session.cohorts.length})` : payload.session.sections && payload.session.sections.length > 1 ? ` • Combined (${payload.session.sections.length} Sections)` : ""}`}
            actions={
              <>
                <Link href={backHref}>
                  <Button variant="secondary" className="px-2.5 py-1.5 text-xs">Back</Button>
                </Link>
                <Button className="px-3 py-1.5 text-xs font-semibold" disabled={busy || students.length === 0 || isStaffAbsentLocked} onClick={handleOpenSubmitModal}>
                  {busy ? "Saving…" : payload.posted ? "Update" : "Submit"}
                </Button>
              </>
            }
          />
        </div>

        {/* Mobile Ultra-Compact Top Bar: Back + Subject/Time + Submit in 1 row */}
        <div className="sm:hidden flex items-center justify-between gap-1.5 pb-1">
          <Link href={backHref} className="shrink-0">
            <Button variant="secondary" className="h-7 px-2 text-[11px] font-semibold">Back</Button>
          </Link>
          <div className="min-w-0 flex-1 text-center leading-tight">
            <p className="truncate text-xs font-bold text-navy-900">
              {payload.session.subjectName ?? "Class session"}
            </p>
            <p className="truncate text-[10px] text-slate-500">
              {payload.session.time} • {payload.posted ? "Posted" : "Pending"}
            </p>
          </div>
          <Button
            className="h-7 px-2.5 text-[11px] font-semibold shrink-0"
            disabled={busy || students.length === 0 || isStaffAbsentLocked}
            onClick={handleOpenSubmitModal}
          >
            {busy ? "Saving…" : payload.posted ? "Update" : "Submit"}
          </Button>
        </div>

        {isStaffAbsentLocked && (
          <div className="mb-1.5 rounded-lg border border-purple-200 bg-purple-50 px-3 py-1.5 text-[11px] font-semibold text-purple-900">
            Attendance posting is locked for {payload.session.date} ({payload.staffAbsent?.label || "Absent"} in HRMS).
          </div>
        )}

        <div className="mb-1 sm:mb-2 flex items-center justify-between gap-1.5">
          <div className="hidden sm:flex items-center gap-2 min-w-0">
            <StatusBadge status={payload.posted ? "Posted" : "Pending"} />
            {!teachingStaffOnly && payload.session.facultyName && (
              <span className="text-xs text-slate-500 truncate">
                {payload.session.facultyName}
                {payload.session.roomLabel ? ` • Room: ${payload.session.roomLabel}` : ""}
              </span>
            )}
            {teachingStaffOnly && payload.session.roomLabel && (
              <span className="text-xs text-slate-500 truncate">
                Room: {payload.session.roomLabel}
              </span>
            )}
          </div>

          <div className="flex items-center gap-0.5 text-[10.5px] sm:text-xs font-medium bg-slate-100/80 p-0.5 sm:p-1 rounded-lg">
            <button
              type="button"
              onClick={() => setStatusFilter("all")}
              className={cn(
                "px-1.5 sm:px-2 py-0.5 rounded-md transition-colors",
                statusFilter === "all" ? "bg-white text-navy-900 font-semibold shadow-sm" : "text-slate-600 hover:text-navy-900"
              )}
            >
              Total: {counts.total}
            </button>
            <button
              type="button"
              onClick={() => setStatusFilter("present")}
              className={cn(
                "px-1.5 sm:px-2 py-0.5 rounded-md transition-colors",
                statusFilter === "present" ? "bg-green-600 text-white font-semibold shadow-sm" : "text-success hover:bg-green-100/50"
              )}
            >
              P: {counts.present}
            </button>
            <button
              type="button"
              onClick={() => setStatusFilter("absent")}
              className={cn(
                "px-1.5 sm:px-2 py-0.5 rounded-md transition-colors",
                statusFilter === "absent" ? "bg-red-600 text-white font-semibold shadow-sm" : "text-critical hover:bg-red-100/50"
              )}
            >
              A: {counts.absent}
            </button>
          </div>

          {/* Mobile quick mark buttons inline with counts */}
          <div className="sm:hidden flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => handleMarkAllVisible("present")}
              className="px-2 py-0.5 text-[10.5px] font-semibold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded"
            >
              All P
            </button>
            <button
              type="button"
              onClick={() => handleMarkAllVisible("absent")}
              className="px-2 py-0.5 text-[10.5px] font-semibold text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 rounded"
            >
              All A
            </button>
          </div>
        </div>

        {/* Combined Branch / Section Filter Tabs & Quick Marking for Combined Sessions */}
        {payload.session.cohorts && payload.session.cohorts.length > 1 ? (
          <div className="mb-1 sm:mb-2 bg-slate-50 border border-border/80 p-1 sm:p-2 rounded-lg sm:flex sm:items-center sm:justify-between sm:gap-2">
            <div className="flex items-center gap-1 w-full sm:w-auto min-w-0">
              <span className="text-xs font-semibold text-slate-500 hidden sm:inline shrink-0 mr-0.5">Combined:</span>
              <div className="flex flex-wrap gap-1 w-full sm:w-auto">
                <button
                  type="button"
                  onClick={() => setSelectedCohortSessionId("all")}
                  className={cn(
                    "px-2 py-0.5 sm:px-2.5 sm:py-1 rounded-md text-[10.5px] sm:text-xs font-semibold transition-all text-center",
                    selectedCohortSessionId === "all"
                      ? "bg-navy-900 text-white shadow-xs"
                      : "bg-white text-slate-700 hover:text-navy-900 border border-border"
                  )}
                >
                  All ({students.length})
                </button>
                {payload.session.cohorts.map((cohort) => {
                  const stat = cohortCounts.get(Number(cohort.sessionId));
                  const isSelected = selectedCohortSessionId === String(cohort.sessionId);
                  return (
                    <button
                      key={cohort.sessionId}
                      type="button"
                      onClick={() => setSelectedCohortSessionId(String(cohort.sessionId))}
                      className={cn(
                        "px-2 py-0.5 sm:px-2.5 sm:py-1 rounded-md text-[10.5px] sm:text-xs font-semibold transition-all text-center",
                        isSelected
                          ? "bg-navy-900 text-white shadow-xs"
                          : "bg-white text-slate-700 hover:text-navy-900 border border-border"
                      )}
                    >
                      <span>{cohort.label}</span>
                      <span className={cn(
                        "ml-1 text-[9.5px] sm:text-[10px] px-1 rounded-full inline-block",
                        isSelected ? "bg-white/20 text-white" : "bg-slate-100 text-slate-700 font-bold"
                      )}>
                        {stat?.total ?? 0}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="hidden sm:flex items-center gap-1.5 shrink-0 justify-end">
              <button
                type="button"
                onClick={() => handleMarkAllVisible("present")}
                className="px-2.5 py-1 text-xs font-semibold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded transition-colors text-center truncate"
                title="Mark all currently visible students as Present"
              >
                Mark All Present
              </button>
              <button
                type="button"
                onClick={() => handleMarkAllVisible("absent")}
                className="px-2.5 py-1 text-xs font-semibold text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 rounded transition-colors text-center truncate"
                title="Mark all currently visible students as Absent"
              >
                Mark All Absent
              </button>
            </div>
          </div>
        ) : payload.session.sections && payload.session.sections.length > 1 && (
          <div className="mb-1 sm:mb-2 bg-slate-50 border border-border/80 p-1 sm:p-2 rounded-lg sm:flex sm:items-center sm:justify-between sm:gap-2">
            {/* Inline Section Filter Segmented Grid (Fits to screen on mobile) */}
            <div className="flex items-center gap-1.5 w-full sm:w-auto min-w-0">
              <span className="text-xs font-semibold text-slate-500 hidden sm:inline shrink-0 mr-0.5">Section:</span>
              <div className="grid grid-flow-col auto-cols-fr gap-1 w-full sm:w-auto">
                <button
                  type="button"
                  onClick={() => setSelectedSectionFilter("all")}
                  className={cn(
                    "px-2 py-1 rounded-md text-xs font-semibold transition-all text-center truncate",
                    selectedSectionFilter === "all"
                      ? "bg-navy-900 text-white shadow-xs"
                      : "bg-white text-slate-700 hover:text-navy-900 border border-border"
                  )}
                >
                  <span className="sm:hidden">All</span>
                  <span className="hidden sm:inline">All Sections</span>
                  <span className="ml-1 opacity-80">({students.length})</span>
                </button>
                {payload.session.sections.map((sec) => {
                  const key = normalizeSectionKey(sec);
                  const stat = sectionCounts.get(key);
                  const isSelected = selectedSectionFilter !== "all" && normalizeSectionKey(selectedSectionFilter) === key;
                  const cleanLabel = sec.replace(/^section\s+/i, "");
                  return (
                    <button
                      key={sec}
                      type="button"
                      onClick={() => setSelectedSectionFilter(sec)}
                      className={cn(
                        "px-2 py-1 rounded-md text-xs font-semibold transition-all text-center truncate",
                        isSelected
                          ? "bg-navy-900 text-white shadow-xs"
                          : "bg-white text-slate-700 hover:text-navy-900 border border-border"
                      )}
                    >
                      <span className="sm:hidden">Sec {cleanLabel}</span>
                      <span className="hidden sm:inline">Section {cleanLabel}</span>
                      <span className={cn(
                        "ml-1 text-[10px] px-1.5 py-0.2 rounded-full inline-block",
                        isSelected ? "bg-white/20 text-white" : "bg-slate-100 text-slate-700 font-bold"
                      )}>
                        {stat?.total ?? 0}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Quick Marking Buttons */}
            <div className="grid grid-cols-2 gap-1.5 w-full sm:w-auto sm:flex sm:items-center sm:gap-1.5 shrink-0 justify-end pt-1 sm:pt-0 border-t sm:border-t-0 border-border/40">
              <button
                type="button"
                onClick={() => handleMarkAllVisible("present")}
                className="px-2.5 py-1 text-xs font-semibold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded transition-colors text-center truncate"
                title="Mark all currently visible students as Present"
              >
                Mark All Present
              </button>
              <button
                type="button"
                onClick={() => handleMarkAllVisible("absent")}
                className="px-2.5 py-1 text-xs font-semibold text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 rounded transition-colors text-center truncate"
                title="Mark all currently visible students as Absent"
              >
                Mark All Absent
              </button>
            </div>
          </div>
        )}

        {error ? <p className="mb-2 text-xs text-critical">{error}</p> : null}
        {saved ? <p className="mb-2 text-xs text-success">{saved}</p> : null}

        {payload.lessonPlan ? (
          <div className="mb-2 rounded-lg border border-indigo-200 bg-indigo-50/70 px-3 py-2 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="font-bold text-indigo-950">
                  {payload.posted ? "Lesson Plan Topic (Posted)" : "Today's Topic (Approved Lesson Plan)"}
                </div>
                <div className="text-[11px] text-indigo-800 flex flex-wrap items-center gap-1.5">
                  {(() => {
                    if (payload.posted) {
                      if (payload.lessonPlan!.savedTopic?.topicName) {
                        const compLabel = getCompletionLabel(payload.lessonPlan!.savedTopic?.completion);
                        return (
                          <>
                            <span>
                              Topic: <strong>{payload.lessonPlan!.savedTopic.topicName}</strong>
                            </span>
                            {compLabel ? (
                              <span
                                className={cn(
                                  "rounded border px-1.5 py-0.5 text-[10px] font-bold",
                                  getCompletionBadgeClass(payload.lessonPlan!.savedTopic?.completion),
                                )}
                              >
                                {compLabel}
                              </span>
                            ) : null}
                          </>
                        );
                      }
                      return <span className="text-indigo-700">No topic selected yet</span>;
                    }
                    const activeTopic = payload.lessonPlan!.topics.find(
                      (t) => t.id === Number(selectedTopicId),
                    );
                    if (activeTopic) {
                      const compLabel = getCompletionLabel(selectedTopicCompletion);
                      return (
                        <>
                          <span>
                            {payload.lessonPlan!.planType === "experiments" ? "Exp" : "Unit"}{" "}
                            {activeTopic.unitNumber} ·{" "}
                            <strong>{activeTopic.topicName}</strong>{" "}
                            <span className="text-indigo-700">
                              ({activeTopic.slotsCount} {activeTopic.slotsCount === 1 ? "hour" : "hours"})
                            </span>
                          </span>
                          {compLabel ? (
                            <span
                              className={cn(
                                "rounded border px-1.5 py-0.5 text-[10px] font-bold",
                                getCompletionBadgeClass(selectedTopicCompletion),
                              )}
                            >
                              {compLabel}
                            </span>
                          ) : null}
                        </>
                      );
                    }
                    return <span className="text-indigo-700">Click Select Topic to choose</span>;
                  })()}
                </div>
              </div>

              <Button
                variant="secondary"
                size="sm"
                onClick={openTopicModal}
              >
                {payload.posted ? "Update Topic" : "Select / Change Topic"}
              </Button>
            </div>
          </div>
        ) : null}

        {payload.posted ? (
          <div className="mb-2 max-w-xl">
            <input
              value={editReason}
              onChange={(e) => setEditReason(e.target.value)}
              placeholder="Edit reason (Required when updating)"
              className="h-8 w-full rounded-md border border-border px-3 text-xs outline-none focus:border-navy-800"
            />
          </div>
        ) : null}

        <div className="mb-1 sm:mb-2">
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search by PIN number or student name..."
            className="h-7 sm:h-8 w-full rounded-md border border-border px-2.5 sm:px-3 text-[11px] sm:text-xs outline-none focus:border-navy-800 bg-slate-50"
          />
        </div>
      </div>

      <Card className="flex-1 overflow-auto p-0">
        {filtered.length === 0 ? (
          <p className="px-4 py-6 text-sm text-slate-500 text-center">
            {statusFilter !== "all"
              ? `No ${statusFilter} students found.`
              : selectedSectionFilter !== "all"
              ? `No students found in Section ${selectedSectionFilter.replace(/^section\s+/i, "")}.`
              : "No regular students on this roster."}
          </p>
        ) : (
          <>
            {/* Mobile View: Compact list (~10 students visible at a time) */}
            <ul className="divide-y divide-border sm:hidden">
              {filtered.map((student) => {
                const displayPin = (student.pinNo && student.pinNo.trim()) ? student.pinNo.trim() : student.admissionNo;
                return (
                  <li
                    key={student.id}
                    className="flex items-center justify-between gap-1.5 px-2.5 py-1 hover:bg-slate-50/50"
                  >
                    <div className="flex items-center gap-2 min-w-0 flex-1">
                      <StudentAvatar
                        name={student.name}
                        photo={null}
                        studentId={student.id}
                        hasPhoto={student.hasPhoto}
                        size="sm"
                        className="!h-7 !w-7 !text-[9px] shrink-0"
                      />
                      <div className="min-w-0 flex-1 leading-tight">
                        <div className="flex items-center gap-1 flex-wrap">
                          <p className="truncate text-[11px] font-bold text-navy-900 tracking-wide leading-tight">
                            {displayPin}
                          </p>
                          {payload.session.sections && payload.session.sections.length > 1 && student.section ? (
                            <span className="inline-flex items-center text-[9px] font-bold px-1 py-0 rounded bg-indigo-50 text-indigo-700 border border-indigo-200 leading-tight">
                              Sec {student.section.replace(/^section\s+/i, "")}
                            </span>
                          ) : null}
                        </div>
                        <p className="truncate text-[10px] font-medium text-slate-600 leading-tight" title={student.name}>
                          {student.name}
                        </p>
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center rounded-md border border-border p-0.5 bg-slate-50">
                      {MARKS.map((mark) => (
                        <button
                          key={mark}
                          type="button"
                          onClick={() => setStatus(student.id, mark)}
                          className={cn(
                            "rounded px-2.5 py-0.5 text-[11px] font-bold uppercase transition-colors",
                            student.status === mark
                              ? markClass[mark] + " shadow-sm ring-1 ring-black/5"
                              : "text-slate-500 hover:text-slate-700 hover:bg-slate-100",
                          )}
                        >
                          {mark === "present" ? "P" : "A"}
                        </button>
                      ))}
                    </div>
                  </li>
                );
              })}
            </ul>

            {/* Desktop View: Clean spacious Data Table */}
            <table className="hidden sm:table w-full min-w-[700px] text-left text-xs sm:text-sm border-collapse table-fixed">
              <thead className="sticky top-0 z-10 border-b border-border bg-slate-100/95 backdrop-blur text-[11px] uppercase tracking-wider text-slate-600 font-semibold shadow-xs">
                <tr>
                  <th className="px-3 py-2.5 text-center w-12 flex-none">#</th>
                  <th className={cn("px-3 py-2.5 min-w-[240px]", payload.session.sections && payload.session.sections.length > 1 ? "w-[30%]" : "w-[34%]")}>
                    Student Name & PIN
                  </th>
                  <th className="px-3 py-2.5 text-center w-40 shrink-0">Attendance</th>
                  {payload.session.sections && payload.session.sections.length > 1 ? (
                    <th className="px-3 py-2.5 text-center w-20 shrink-0">Section</th>
                  ) : null}
                  <th className="px-3 py-2.5 min-w-[90px] w-[12%]">
                    Course
                  </th>
                  <th className="px-3 py-2.5 min-w-[100px] w-[14%]">
                    Branch
                  </th>
                  <th className={cn("px-3 py-2.5 hidden md:table-cell min-w-[120px]", payload.session.sections && payload.session.sections.length > 1 ? "w-[18%]" : "w-[20%]")}>
                    Year & Sem
                  </th>
                  <th className="px-3 py-2.5 text-center w-24 shrink-0">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border bg-white">
                {filtered.map((student, index) => {
                  const displayPin = (student.pinNo && student.pinNo.trim()) ? student.pinNo.trim() : student.admissionNo;
                  const courseBranch = [student.course, student.branch].filter(Boolean).join(" - ") || "—";
                  const yearSem = student.year && student.semester ? `Year ${student.year} • Sem ${student.semester}` : "—";

                  return (
                    <tr key={student.id} className="hover:bg-slate-50/80 transition-colors">
                      {/* 1. S.No */}
                      <td className="px-3 py-2.5 text-center font-bold text-slate-400 text-xs">
                        {index + 1}
                      </td>

                      {/* 2. Photo + Student Name & PIN Number in a single cell */}
                      <td className="px-3 py-2.5">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <StudentAvatar
                            name={student.name}
                            photo={null}
                            studentId={student.id}
                            hasPhoto={student.hasPhoto}
                            size="sm"
                          />
                          <div className="min-w-0 flex-1">
                            <p className="font-bold text-navy-900 text-xs sm:text-sm truncate" title={student.name}>
                              {student.name}
                            </p>
                            <p className="text-xs font-semibold text-slate-500 tracking-wide truncate mt-0.5">
                              {displayPin}
                            </p>
                          </div>
                        </div>
                      </td>

                      {/* 3. Attendance Status Buttons (Moved next to Student Name & PIN) */}
                      <td className="px-3 py-2.5 text-center">
                        <div className="inline-flex shrink-0 items-center rounded-lg border border-border p-0.5 bg-slate-50">
                          {MARKS.map((mark) => (
                            <button
                              key={mark}
                              type="button"
                              onClick={() => setStatus(student.id, mark)}
                              className={cn(
                                "rounded-md px-2.5 py-1 text-xs font-semibold capitalize transition-colors",
                                student.status === mark
                                  ? markClass[mark] + " shadow-sm ring-1 ring-black/5"
                                  : "text-slate-500 hover:text-slate-700 hover:bg-slate-100",
                              )}
                            >
                              {mark === "present" ? "Present" : "Absent"}
                            </button>
                          ))}
                        </div>
                      </td>

                      {/* Section (for merged combined classes) */}
                      {payload.session.sections && payload.session.sections.length > 1 ? (
                        <td className="px-3 py-2.5 text-center truncate">
                          <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-bold bg-indigo-50 text-indigo-700 border border-indigo-200">
                            Sec {student.section?.replace(/^section\s+/i, "") || "—"}
                          </span>
                        </td>
                      ) : null}

                      {/* 4. Course */}
                      <td className="px-3 py-2.5 text-slate-600 truncate">
                        <span className="inline-flex items-center px-2 py-0.5 rounded bg-slate-100 text-xs font-semibold text-slate-700 truncate">
                          {student.course || "—"}
                        </span>
                      </td>

                      {/* 5. Branch */}
                      <td className="px-3 py-2.5 text-slate-700 truncate text-xs font-semibold">
                        {student.branch || "—"}
                      </td>

                      {/* 5. Year & Semester */}
                      <td className="px-3 py-2.5 text-slate-600 hidden md:table-cell truncate text-xs font-medium">
                        {yearSem}
                      </td>

                      {/* 6. Student Status */}
                      <td className="px-3 py-2.5 text-center truncate">
                        <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                          {student.studentStatus || "Regular"}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </>
        )}
      </Card>

      {showConfirmModal ? (
        <Modal
          title={payload.posted ? "Confirm Attendance Update" : "Confirm Attendance Submission"}
          onClose={() => setShowConfirmModal(false)}
        >
          <div className="space-y-4">
            <div className="rounded-lg bg-slate-50 p-3 border border-border">
              <p className="text-xs text-slate-600 mb-2">Regular Students Summary (Click to filter list below):</p>
              <div className="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={() => setModalFilter("all")}
                  className={cn(
                    "flex flex-col items-center justify-center p-2 rounded-md border text-center transition-all",
                    modalFilter === "all"
                      ? "border-navy-800 bg-navy-900 text-white shadow-sm font-semibold"
                      : "border-border bg-white text-navy-900 hover:bg-slate-100"
                  )}
                >
                  <span className="text-[11px] uppercase tracking-wider opacity-80">Total</span>
                  <span className="text-lg font-bold">{counts.total}</span>
                </button>

                <button
                  type="button"
                  onClick={() => setModalFilter("present")}
                  className={cn(
                    "flex flex-col items-center justify-center p-2 rounded-md border text-center transition-all",
                    modalFilter === "present"
                      ? "border-green-600 bg-green-600 text-white shadow-sm font-semibold"
                      : "border-green-200 bg-green-50 text-success hover:bg-green-100"
                  )}
                >
                  <span className="text-[11px] uppercase tracking-wider opacity-80">Present</span>
                  <span className="text-lg font-bold">{counts.present}</span>
                </button>

                <button
                  type="button"
                  onClick={() => setModalFilter("absent")}
                  className={cn(
                    "flex flex-col items-center justify-center p-2 rounded-md border text-center transition-all",
                    modalFilter === "absent"
                      ? "border-red-600 bg-red-600 text-white shadow-sm font-semibold"
                      : "border-red-200 bg-red-50 text-critical hover:bg-red-100"
                  )}
                >
                  <span className="text-[11px] uppercase tracking-wider opacity-80">Absent</span>
                  <span className="text-lg font-bold">{counts.absent}</span>
                </button>
              </div>
            </div>

            {/* Section Breakdown in Modal for Combined Class */}
            {payload.session.sections && payload.session.sections.length > 1 && (
              <div className="rounded-lg bg-indigo-50/70 p-2.5 border border-indigo-100 text-xs">
                <p className="font-bold text-navy-900 mb-1.5 flex items-center justify-between">
                  <span>Merged Section Breakdown:</span>
                  <span className="text-[11px] font-normal text-indigo-800">{payload.session.sections.length} Sections Combined</span>
                </p>
                <div className="grid grid-cols-2 gap-2 text-slate-700">
                  {payload.session.sections.map((sec) => {
                    const key = normalizeSectionKey(sec);
                    const stat = sectionCounts.get(key);
                    const cleanLabel = sec.replace(/^section\s+/i, "");
                    return (
                      <div key={sec} className="bg-white rounded-md p-2 border border-indigo-100 shadow-2xs">
                        <p className="font-bold text-navy-900 text-xs">Section {cleanLabel}</p>
                        <p className="text-[11px] text-slate-600 mt-0.5">
                          Total: <strong>{stat?.total ?? 0}</strong> • P: <strong className="text-success">{stat?.present ?? 0}</strong> • A: <strong className="text-critical">{stat?.absent ?? 0}</strong>
                        </p>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            <div>
              <div className="flex items-center justify-between mb-2">
                <h4 className="text-xs font-semibold uppercase text-slate-500">
                  {modalFilter === "all"
                    ? `All Regular Students (${modalFilteredStudents.length})`
                    : modalFilter === "present"
                    ? `Present Students (${modalFilteredStudents.length})`
                    : `Absent Students (${modalFilteredStudents.length})`}
                </h4>
              </div>

              <div className="max-h-60 overflow-y-auto rounded-lg border border-border">
                {modalFilteredStudents.length === 0 ? (
                  <p className="p-4 text-xs text-slate-500 text-center">
                    No {modalFilter} students.
                  </p>
                ) : (
                  <table className="w-full text-left text-xs border-collapse">
                    <thead className="sticky top-0 border-b border-border bg-slate-100 text-[10px] uppercase font-semibold text-slate-600">
                      <tr>
                        <th className="px-2.5 py-1.5 w-8 text-center">#</th>
                        <th className="px-2.5 py-1.5">Student Name & PIN</th>
                        <th className="px-2.5 py-1.5 text-center w-24">Attendance</th>
                        {payload.session.sections && payload.session.sections.length > 1 ? (
                          <th className="px-2.5 py-1.5 w-20">Section</th>
                        ) : null}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border bg-white">
                      {modalFilteredStudents.map((s, idx) => {
                        const displayPin = (s.pinNo && s.pinNo.trim()) ? s.pinNo.trim() : s.admissionNo;
                        return (
                          <tr key={s.id} className="hover:bg-slate-50/80">
                            <td className="px-2.5 py-2 text-center font-bold text-slate-400 text-[11px]">
                              {idx + 1}
                            </td>
                            <td className="px-2.5 py-2 min-w-0">
                              <p className="font-bold text-navy-900 text-xs truncate" title={s.name}>
                                {s.name}
                              </p>
                              <p className="text-[11px] font-semibold text-slate-500 tracking-wide truncate">
                                {displayPin}
                              </p>
                            </td>
                            <td className="px-2.5 py-2 text-center">
                              <span
                                className={cn(
                                  "px-2 py-0.5 text-[10px] font-bold rounded uppercase inline-block",
                                  s.status === "present"
                                    ? "bg-green-100 text-green-700"
                                    : "bg-red-100 text-red-700"
                                )}
                              >
                                {s.status}
                              </span>
                            </td>
                            {payload.session.sections && payload.session.sections.length > 1 ? (
                              <td className="px-2.5 py-2 text-slate-600 font-semibold whitespace-nowrap">
                                Sec {s.section?.replace(/^section\s+/i, "") || "—"}
                              </td>
                            ) : null}
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                )}
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-border">
              <Button variant="secondary" size="sm" onClick={() => setShowConfirmModal(false)}>
                Cancel
              </Button>
              <Button size="sm" disabled={busy} onClick={() => void executeSubmit()}>
                {busy ? "Saving…" : payload.posted ? "Confirm Update" : "Confirm Submit"}
              </Button>
            </div>
          </div>
        </Modal>
      ) : null}

      {showTopicModal && payload.lessonPlan ? (
        <Modal
          title={payload.posted ? "Update Lesson Plan Topic" : "Select Today's Topic"}
          onClose={() => setShowTopicModal(false)}
        >
          <div className="space-y-4">
            {payload.lessonPlan.planType === "units" ? (
              <div className="space-y-1.5">
                <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
                  1. Select Unit
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5 max-h-36 overflow-y-auto">
                  {lessonPlanUnits.map((u) => {
                    const active = u.unitNumber === modalUnitNumber;
                    return (
                      <button
                        key={u.unitNumber}
                        type="button"
                        onClick={() => {
                          setModalUnitNumber(u.unitNumber);
                          if (u.topics.length > 0 && !u.topics.some((t) => t.id === Number(modalTopicId))) {
                            setModalTopicId(u.topics[0]!.id);
                          }
                        }}
                        className={cn(
                          "rounded-lg border px-2.5 py-2 text-left text-xs transition-colors cursor-pointer",
                          active
                            ? "border-navy-800 bg-navy-900 text-white font-semibold"
                            : "border-border bg-white text-slate-700 hover:bg-slate-50",
                        )}
                      >
                        <div className="truncate font-bold">Unit {u.unitNumber}</div>
                        <div className={cn("truncate text-[10px]", active ? "text-white/80" : "text-slate-500")}>
                          {u.unitTitle}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : null}

            <div className="space-y-1.5">
              <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
                {payload.lessonPlan.planType === "units"
                  ? `2. Select Topic (Unit ${modalUnitNumber})`
                  : "Select Experiment / Topic"}
              </label>
              <div className="max-h-60 space-y-1.5 overflow-y-auto rounded-lg border border-border bg-slate-50/50 p-2">
                {(payload.lessonPlan.planType === "units"
                  ? lessonPlanUnits.find((u) => u.unitNumber === modalUnitNumber)?.topics ?? []
                  : payload.lessonPlan.topics
                ).map((t) => {
                  const isSelected = Number(modalTopicId) === t.id;
                  const isSuggested = t.id === payload.lessonPlan!.suggestedTopic.topicId;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setModalTopicId(t.id)}
                      className={cn(
                        "flex w-full items-center justify-between gap-2 rounded-lg border px-3 py-2 text-left text-xs transition-colors cursor-pointer",
                        isSelected
                          ? "border-indigo-600 bg-indigo-50 text-indigo-950 font-semibold ring-1 ring-indigo-600/20"
                          : "border-border bg-white text-slate-700 hover:bg-slate-50",
                      )}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold text-navy-900">
                            {payload.lessonPlan!.planType === "experiments" ? `E${t.unitNumber}` : `T${t.topicOrder}`}
                          </span>
                          <span className="truncate">{t.topicName}</span>
                          {isSuggested ? (
                            <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-bold text-emerald-800">
                              Today&apos;s Suggested
                            </span>
                          ) : null}
                        </div>
                      </div>
                      <span className="shrink-0 text-[10px] font-semibold text-slate-500">
                        {t.slotsCount} {t.slotsCount === 1 ? "hour" : "hours"}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
                {payload.lessonPlan.planType === "units" ? "3. Completion Status" : "2. Completion Status"}
              </label>
              <div className="grid grid-cols-3 gap-2">
                {TOPIC_COMPLETION_OPTIONS.map((opt) => {
                  const active = modalTopicCompletion === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => setModalTopicCompletion(opt.value)}
                      className={cn(
                        "rounded-lg border px-2.5 py-2 text-xs font-bold transition-colors cursor-pointer text-center",
                        active
                          ? "border-navy-800 bg-navy-900 text-white shadow-xs"
                          : "border-border bg-white text-slate-700 hover:bg-slate-50",
                      )}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
              {modalTopicCompletion === "partial" || modalTopicCompletion === "50_completed" ? (
                <div className="pt-1.5">
                  <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                    What was covered? / Remarks
                  </label>
                  <input
                    type="text"
                    value={modalTopicNotes}
                    onChange={(e) => setModalTopicNotes(e.target.value)}
                    placeholder="Enter subtopics covered or remarks..."
                    className="h-9 w-full rounded-lg border border-border bg-white px-3 text-xs text-slate-800 outline-none focus:border-navy-800"
                  />
                </div>
              ) : null}
            </div>

            <div className="flex items-center justify-end gap-2 pt-1">
              <Button
                variant="secondary"
                size="sm"
                onClick={() => setShowTopicModal(false)}
              >
                Cancel
              </Button>
              {payload.posted ? (
                <Button
                  size="sm"
                  disabled={topicUpdating || !modalTopicId}
                  onClick={() =>
                    void handleUpdateTopicOnly(modalTopicId, modalTopicCompletion, modalTopicNotes)
                  }
                >
                  {topicUpdating ? "Updating..." : "Update Topic"}
                </Button>
              ) : (
                <Button
                  size="sm"
                  disabled={!modalTopicId}
                  onClick={() => {
                    setSelectedTopicId(modalTopicId);
                    setSelectedTopicCompletion(modalTopicCompletion);
                    setSelectedTopicNotes(
                      modalTopicCompletion === "partial" || modalTopicCompletion === "50_completed"
                        ? modalTopicNotes
                        : "",
                    );
                    setShowTopicModal(false);
                  }}
                >
                  Confirm Topic
                </Button>
              )}
            </div>
          </div>
        </Modal>
      ) : null}
    </div>
  );
}


