"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ArrowLeft,
  BookOpen,
  CheckCircle2,
  ChevronRight,
  FlaskConical,
  Save,
  Search,
  Users,
  XCircle,
} from "lucide-react";
import { PageHeader } from "@/components/ui/PageHeader";
import { Button } from "@/components/ui/Button";
import { TableSkeleton } from "@/components/ui/TableSkeleton";
import { useAcademicContext } from "@/components/layout/AcademicProvider";
import { apiFetch } from "@/lib/api";
import { cn } from "@/lib/cn";

type StaffSubjectRow = {
  subjectId: number;
  subjectCode: string;
  subjectName: string;
  sectionName: string | null;
  batch: string | null;
  yearOfStudy: number | null;
  semesterNumber: number | null;
  academicYear?: string | null;
  branchId: number;
  branchName: string;
  courseName: string;
  slotType: string;
  weeklyPeriods: number;
  studentCount: number;
  subjectStatus?: "active" | "old";
  statusReason?: string | null;
};

type StudentItem = {
  studentDbId: number;
  admissionNumber: string;
  pinNo: string;
  studentName: string;
  sectionName?: string;
  currentYear?: number;
  currentSemester?: number;
};

type AttendanceEntry = {
  classesHeld: number;
  classesPresent: number;
};

export function StaffSubjectAttendanceView() {
  const { filters, masters } = useAcademicContext();

  const currentAY =
    filters.academicYear && filters.academicYear !== "all"
      ? filters.academicYear
      : masters?.defaults?.academicYear ||
        masters?.academicYears?.find((y) => y.isActive)?.label ||
        "2026-2027";

  const [loadingSubjects, setLoadingSubjects] = useState(true);
  const [activeSubjects, setActiveSubjects] = useState<StaffSubjectRow[]>([]);
  const [oldSubjects, setOldSubjects] = useState<StaffSubjectRow[]>([]);
  const [scopeTab, setScopeTab] = useState<"active" | "old">("active");
  const [subjectSearch, setSubjectSearch] = useState("");

  const [selectedSubject, setSelectedSubject] = useState<StaffSubjectRow | null>(null);
  const [loadingRegister, setLoadingRegister] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  const [students, setStudents] = useState<StudentItem[]>([]);
  const [entries, setEntries] = useState<Map<number, AttendanceEntry>>(new Map());
  const [dirty, setDirty] = useState(false);
  const [studentSearch, setStudentSearch] = useState("");
  const [bulkHeld, setBulkHeld] = useState("");
  const [thresholds, setThresholds] = useState({
    eligibleThreshold: 75,
    condonationMinThreshold: 65,
  });

  // Load faculty's allotted subjects
  useEffect(() => {
    let cancelled = false;
    async function loadSubjects() {
      setLoadingSubjects(true);
      setError(null);
      try {
        const params = new URLSearchParams({
          academicYear: currentAY,
          semester: "all",
        });
        const res = await apiFetch(`/faculty/dashboard?${params.toString()}`);
        if (!res.ok) throw new Error("Failed to load your allotted subjects");
        const json = (await res.json()) as {
          assignedSubjects?: StaffSubjectRow[];
          oldSubjects?: StaffSubjectRow[];
        };
        if (cancelled) return;
        setActiveSubjects(Array.isArray(json.assignedSubjects) ? json.assignedSubjects : []);
        setOldSubjects(Array.isArray(json.oldSubjects) ? json.oldSubjects : []);
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Failed to load subjects");
        }
      } finally {
        if (!cancelled) setLoadingSubjects(false);
      }
    }
    void loadSubjects();
    return () => {
      cancelled = true;
    };
  }, [currentAY]);

  const displayedSubjects = useMemo(() => {
    const base = scopeTab === "old" ? oldSubjects : activeSubjects;
    if (!subjectSearch.trim()) return base;
    const q = subjectSearch.toLowerCase();
    return base.filter(
      (s) =>
        s.subjectName.toLowerCase().includes(q) ||
        s.subjectCode.toLowerCase().includes(q) ||
        s.branchName.toLowerCase().includes(q) ||
        (s.sectionName && s.sectionName.toLowerCase().includes(q)),
    );
  }, [scopeTab, activeSubjects, oldSubjects, subjectSearch]);

  const resolveScopeIds = useCallback(
    (sub: StaffSubjectRow) => {
      const branchObj = masters?.branches?.find((b) => b.id === Number(sub.branchId));
      const courseObj = branchObj
        ? masters?.courses?.find((c) => c.id === branchObj.courseId)
        : undefined;
      return {
        collegeId: courseObj?.collegeId ?? masters?.defaults?.collegeId ?? 1,
        courseId: courseObj?.id ?? 1,
        branchId: Number(sub.branchId),
      };
    },
    [masters],
  );

  const openSubjectRegister = useCallback(
    async (sub: StaffSubjectRow) => {
      setSelectedSubject(sub);
      setLoadingRegister(true);
      setError(null);
      setSuccessMessage(null);
      setStudentSearch("");
      setBulkHeld("");
      setDirty(false);

      try {
        const { collegeId, courseId, branchId } = resolveScopeIds(sub);
        const q = new URLSearchParams();
        q.set("collegeId", String(collegeId));
        q.set("courseId", String(courseId));
        q.set("branchId", String(branchId));
        if (sub.yearOfStudy) q.set("year", String(sub.yearOfStudy));
        if (sub.semesterNumber) q.set("semester", String(sub.semesterNumber));
        if (sub.sectionName) q.set("section", sub.sectionName);
        if (sub.batch) q.set("batch", sub.batch);
        q.set("academicYear", sub.academicYear || currentAY);

        const res = await apiFetch(`/subject-attendance?${q.toString()}`);
        if (!res.ok) throw new Error(`Failed to load register (${res.status})`);
        const json = (await res.json()) as {
          students?: StudentItem[];
          entries?: Array<{
            studentDbId: number;
            subjectId: number;
            classesHeld: number;
            classesPresent: number;
          }>;
          thresholds?: {
            eligibleThreshold: number;
            condonationMinThreshold: number;
          };
        };

        if (json.thresholds) setThresholds(json.thresholds);
        const studentList = Array.isArray(json.students) ? json.students : [];
        setStudents(studentList);

        const nextMap = new Map<number, AttendanceEntry>();
        for (const e of json.entries ?? []) {
          if (Number(e.subjectId) === Number(sub.subjectId) && !nextMap.has(e.studentDbId)) {
            nextMap.set(e.studentDbId, {
              classesHeld: Number(e.classesHeld ?? 0),
              classesPresent: Number(e.classesPresent ?? 0),
            });
          }
        }
        setEntries(nextMap);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to load student register");
        setStudents([]);
        setEntries(new Map());
      } finally {
        setLoadingRegister(false);
      }
    },
    [resolveScopeIds, currentAY],
  );

  const handleCellChange = (
    studentDbId: number,
    field: "classesHeld" | "classesPresent",
    value: number,
  ) => {
    const cleanVal = Math.max(0, Number.isFinite(value) ? value : 0);
    setEntries((prev) => {
      const next = new Map(prev);
      const cur = next.get(studentDbId) ?? { classesHeld: 0, classesPresent: 0 };
      const updated = { ...cur, [field]: cleanVal };
      if (field === "classesPresent" && updated.classesPresent > updated.classesHeld) {
        updated.classesHeld = updated.classesPresent;
      }
      if (field === "classesHeld" && updated.classesPresent > updated.classesHeld) {
        updated.classesPresent = updated.classesHeld;
      }
      next.set(studentDbId, updated);
      return next;
    });
    setDirty(true);
    setSuccessMessage(null);
  };

  const applyBulkHeld = () => {
    const val = Number(bulkHeld);
    if (!Number.isFinite(val) || val < 0) return;
    setEntries((prev) => {
      const next = new Map(prev);
      for (const st of students) {
        const cur = next.get(st.studentDbId) ?? { classesHeld: 0, classesPresent: 0 };
        next.set(st.studentDbId, {
          classesHeld: val,
          classesPresent: Math.min(cur.classesPresent, val),
        });
      }
      return next;
    });
    setDirty(true);
    setSuccessMessage(null);
  };

  const handleSave = async () => {
    if (!selectedSubject || students.length === 0) return;
    setSaving(true);
    setError(null);
    setSuccessMessage(null);

    try {
      const { collegeId, courseId, branchId } = resolveScopeIds(selectedSubject);
      const payloadEntries = students.map((st) => {
        const rec = entries.get(st.studentDbId) ?? { classesHeld: 0, classesPresent: 0 };
        return {
          studentDbId: st.studentDbId,
          admissionNumber: st.admissionNumber,
          pinNo: st.pinNo,
          studentName: st.studentName,
          sectionName: st.sectionName || selectedSubject.sectionName || "",
          currentYear: st.currentYear ?? selectedSubject.yearOfStudy ?? 1,
          currentSemester: st.currentSemester ?? selectedSubject.semesterNumber ?? 1,
          subjectId: selectedSubject.subjectId,
          classesHeld: rec.classesHeld,
          classesPresent: rec.classesPresent,
        };
      });

      const res = await apiFetch("/subject-attendance/save", {
        method: "POST",
        body: JSON.stringify({
          collegeId,
          courseId,
          branchId,
          academicYear: selectedSubject.academicYear || currentAY,
          year: selectedSubject.yearOfStudy ?? 1,
          semester: selectedSubject.semesterNumber ?? 1,
          section: selectedSubject.sectionName || "",
          batch: selectedSubject.batch || "",
          entries: payloadEntries,
        }),
      });

      const json = (await res.json().catch(() => ({}))) as {
        success?: boolean;
        message?: string;
        count?: number;
      };
      if (!res.ok || !json.success) {
        throw new Error(json.message || `Failed to save (${res.status})`);
      }

      setDirty(false);
      setSuccessMessage(`Saved attendance for ${payloadEntries.length} students.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save register");
    } finally {
      setSaving(false);
    }
  };

  const filteredStudents = useMemo(() => {
    if (!studentSearch.trim()) return students;
    const q = studentSearch.toLowerCase();
    return students.filter(
      (s) =>
        s.studentName.toLowerCase().includes(q) ||
        (s.pinNo && s.pinNo.toLowerCase().includes(q)) ||
        s.admissionNumber.toLowerCase().includes(q),
    );
  }, [students, studentSearch]);

  // STEP 2: Simple Student Entry Table for selected subject
  if (selectedSubject) {
    const isLab =
      selectedSubject.slotType?.toLowerCase() === "lab" ||
      selectedSubject.subjectName.toLowerCase().includes("lab");

    return (
      <div className="space-y-4 pb-16">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-border/80 pb-3">
          <div className="space-y-1">
            <button
              type="button"
              onClick={() => {
                setSelectedSubject(null);
                setError(null);
                setSuccessMessage(null);
                setDirty(false);
              }}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-brand-700 hover:text-brand-800"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Back to My Subjects</span>
            </button>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-lg sm:text-xl font-bold text-navy-900">
                {selectedSubject.subjectName}
              </h1>
              <span className="rounded bg-slate-100 px-2 py-0.5 font-mono text-xs font-bold text-slate-600">
                {selectedSubject.subjectCode}
              </span>
              <span
                className={cn(
                  "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-bold border",
                  isLab
                    ? "bg-purple-50 text-purple-700 border-purple-200"
                    : "bg-blue-50 text-blue-700 border-blue-200",
                )}
              >
                {isLab ? <FlaskConical className="h-3 w-3" /> : <BookOpen className="h-3 w-3" />}
                <span>{isLab ? "Lab" : "Theory"}</span>
              </span>
            </div>
            <p className="text-xs text-slate-500">
              {selectedSubject.branchName}
              {selectedSubject.courseName && selectedSubject.courseName !== "—"
                ? ` · ${selectedSubject.courseName}`
                : ""}{" "}
              · Year {selectedSubject.yearOfStudy ?? "—"} Sem {selectedSubject.semesterNumber ?? "—"} ·{" "}
              {selectedSubject.sectionName
                ? `Section ${selectedSubject.sectionName}`
                : "No Section"}{" "}
              {selectedSubject.batch ? `(${selectedSubject.batch})` : ""}
            </p>
          </div>

          <Button
            variant="primary"
            size="sm"
            onClick={handleSave}
            disabled={saving || loadingRegister || students.length === 0}
            className="gap-1.5 text-xs font-bold h-9 px-4 shrink-0"
          >
            <Save className="h-4 w-4" />
            <span>{saving ? "Saving..." : dirty ? "Save Register *" : "Save Register"}</span>
          </Button>
        </div>

        {error && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <XCircle className="h-4 w-4 text-rose-600 shrink-0" />
              <span>{error}</span>
            </div>
            <button
              type="button"
              onClick={() => setError(null)}
              className="text-rose-700 font-semibold hover:underline"
            >
              Dismiss
            </button>
          </div>
        )}

        {successMessage && (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800 flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
            <span className="font-medium">{successMessage}</span>
          </div>
        )}

        {/* Simple Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-border/80 bg-white p-2.5 shadow-2xs">
          <div className="relative flex-1 min-w-[200px] sm:max-w-xs">
            <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-400 pointer-events-none" />
            <input
              type="text"
              placeholder="Search PIN or student name..."
              value={studentSearch}
              onChange={(e) => setStudentSearch(e.target.value)}
              className="h-8.5 w-full rounded-lg border border-slate-200 pl-8 pr-3 text-xs font-medium text-slate-700 outline-none focus:border-brand-500"
            />
          </div>

          <div className="flex items-center gap-2">
            <span className="text-xs text-slate-500 font-medium">Set Held for All:</span>
            <input
              type="number"
              min={0}
              placeholder="e.g. 40"
              value={bulkHeld}
              onChange={(e) => setBulkHeld(e.target.value)}
              className="h-8 w-20 rounded-lg border border-slate-200 px-2.5 text-xs font-semibold text-navy-900 outline-none focus:border-brand-500"
            />
            <Button
              size="sm"
              variant="secondary"
              onClick={applyBulkHeld}
              disabled={!bulkHeld.trim() || students.length === 0}
              className="h-8 text-xs font-semibold"
            >
              Apply
            </Button>
          </div>
        </div>

        {/* Students Entry Table */}
        <div className="overflow-x-auto rounded-xl border border-slate-200/90 bg-white shadow-2xs">
          {loadingRegister ? (
            <div className="p-4">
              <TableSkeleton rows={8} />
            </div>
          ) : filteredStudents.length === 0 ? (
            <div className="p-10 text-center text-xs text-slate-500">
              No students found for this subject.
            </div>
          ) : (
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="bg-slate-50 text-[10px] uppercase tracking-wider text-slate-500 border-b border-border">
                  <th className="px-3.5 py-2.5 w-12">#</th>
                  <th className="px-3.5 py-2.5">PIN / Admission No</th>
                  <th className="px-3.5 py-2.5">Student Name</th>
                  <th className="px-3.5 py-2.5 text-center w-32">Classes Held</th>
                  <th className="px-3.5 py-2.5 text-center w-32">Classes Present</th>
                  <th className="px-3.5 py-2.5 text-center w-24">%</th>
                  <th className="px-3.5 py-2.5 text-center w-28">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredStudents.map((st, idx) => {
                  const rec = entries.get(st.studentDbId) ?? {
                    classesHeld: 0,
                    classesPresent: 0,
                  };
                  const pct =
                    rec.classesHeld > 0
                      ? Math.round((rec.classesPresent / rec.classesHeld) * 1000) / 10
                      : 0;
                  const statusLabel =
                    rec.classesHeld === 0
                      ? "—"
                      : pct >= thresholds.eligibleThreshold
                        ? "Eligible"
                        : pct >= thresholds.condonationMinThreshold
                          ? "Condonation"
                          : "Detained";
                  const statusClass =
                    rec.classesHeld === 0
                      ? "bg-slate-100 text-slate-500"
                      : pct >= thresholds.eligibleThreshold
                        ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                        : pct >= thresholds.condonationMinThreshold
                          ? "bg-amber-50 text-amber-800 border border-amber-200"
                          : "bg-rose-50 text-rose-700 border border-rose-200";

                  return (
                    <tr key={st.studentDbId} className="hover:bg-slate-50/70">
                      <td className="px-3.5 py-2 text-slate-400 font-medium">{idx + 1}</td>
                      <td className="px-3.5 py-2 font-mono font-semibold text-slate-700">
                        {st.pinNo || st.admissionNumber}
                      </td>
                      <td className="px-3.5 py-2 font-semibold text-navy-900">
                        {st.studentName}
                      </td>
                      <td className="px-3.5 py-2 text-center">
                        <input
                          type="number"
                          min={0}
                          value={rec.classesHeld}
                          onChange={(e) =>
                            handleCellChange(st.studentDbId, "classesHeld", Number(e.target.value))
                          }
                          className="h-7.5 w-20 rounded border border-slate-200 px-2 text-center text-xs font-semibold text-navy-900 outline-none focus:border-brand-500"
                        />
                      </td>
                      <td className="px-3.5 py-2 text-center">
                        <input
                          type="number"
                          min={0}
                          max={rec.classesHeld}
                          value={rec.classesPresent}
                          onChange={(e) =>
                            handleCellChange(
                              st.studentDbId,
                              "classesPresent",
                              Number(e.target.value),
                            )
                          }
                          className="h-7.5 w-20 rounded border border-slate-200 px-2 text-center text-xs font-semibold text-navy-900 outline-none focus:border-brand-500"
                        />
                      </td>
                      <td className="px-3.5 py-2 text-center font-bold text-navy-900">
                        {rec.classesHeld > 0 ? `${pct}%` : "—"}
                      </td>
                      <td className="px-3.5 py-2 text-center">
                        <span
                          className={cn(
                            "inline-flex rounded-full px-2 py-0.5 text-[10px] font-bold",
                            statusClass,
                          )}
                        >
                          {statusLabel}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </div>
    );
  }

  // STEP 1: Simple Allotted Subjects Table
  return (
    <div className="space-y-4 pb-16">
      <PageHeader
        title="Subject Attendance Register"
        description={`Select one of your allotted subjects (${currentAY}) to view or update student attendance.`}
      />

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800 flex items-center gap-2">
          <XCircle className="h-4 w-4 text-rose-600 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Search & Active / Old Toggle */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-border/80 bg-white p-2.5 shadow-2xs">
        <div className="flex flex-wrap items-center gap-2 flex-1">
          <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-xs font-medium">
            <button
              type="button"
              onClick={() => setScopeTab("active")}
              className={cn(
                "rounded-md px-2.5 py-1 transition-colors flex items-center gap-1.5",
                scopeTab === "active"
                  ? "bg-emerald-600 font-bold text-white shadow-2xs"
                  : "text-slate-600 hover:text-navy-900",
              )}
            >
              <span>Active</span>
              <span
                className={cn(
                  "rounded-full px-1.5 text-[10px] font-bold",
                  scopeTab === "active" ? "bg-white/20 text-white" : "bg-slate-200 text-slate-700",
                )}
              >
                {activeSubjects.length}
              </span>
            </button>
            {oldSubjects.length > 0 && (
              <button
                type="button"
                onClick={() => setScopeTab("old")}
                className={cn(
                  "rounded-md px-2.5 py-1 transition-colors flex items-center gap-1.5",
                  scopeTab === "old"
                    ? "bg-amber-600 font-bold text-white shadow-2xs"
                    : "text-slate-600 hover:text-navy-900",
                )}
              >
                <span>Old / Promoted</span>
                <span
                  className={cn(
                    "rounded-full px-1.5 text-[10px] font-bold",
                    scopeTab === "old" ? "bg-white/20 text-white" : "bg-slate-200 text-slate-700",
                  )}
                >
                  {oldSubjects.length}
                </span>
              </button>
            )}
          </div>

          <div className="relative flex-1 min-w-[200px] sm:max-w-xs">
            <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-400 pointer-events-none" />
            <input
              type="text"
              placeholder="Search subject, code, branch..."
              value={subjectSearch}
              onChange={(e) => setSubjectSearch(e.target.value)}
              className="h-8.5 w-full rounded-lg border border-slate-200 pl-8 pr-3 text-xs font-medium text-slate-700 outline-none focus:border-brand-500"
            />
          </div>
        </div>
      </div>

      {/* Subjects Table */}
      <div className="overflow-x-auto rounded-xl border border-slate-200/90 bg-white shadow-2xs">
        {loadingSubjects ? (
          <div className="p-4">
            <TableSkeleton rows={5} />
          </div>
        ) : displayedSubjects.length === 0 ? (
          <div className="p-10 text-center text-xs text-slate-500">
            No allotted subjects found.
          </div>
        ) : (
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="bg-slate-50 text-[10px] uppercase tracking-wider text-slate-500 border-b border-border">
                <th className="px-4 py-3">Subject</th>
                <th className="px-4 py-3">Branch & Course</th>
                <th className="px-4 py-3 text-center">Year / Sem</th>
                <th className="px-4 py-3 text-center">Section / Batch</th>
                <th className="px-4 py-3 text-center">Students</th>
                <th className="px-4 py-3 text-center">Load / Wk</th>
                <th className="px-4 py-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {displayedSubjects.map((sub, idx) => {
                const isLab =
                  sub.slotType?.toLowerCase() === "lab" ||
                  sub.subjectName.toLowerCase().includes("lab");
                return (
                  <tr
                    key={`${sub.subjectId}-${sub.branchId}-${sub.sectionName}-${idx}`}
                    onClick={() => openSubjectRegister(sub)}
                    className="cursor-pointer hover:bg-slate-50/90 transition-colors"
                  >
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2.5">
                        <div
                          className={cn(
                            "flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-white",
                            isLab ? "bg-purple-600" : "bg-brand-600",
                          )}
                        >
                          {isLab ? (
                            <FlaskConical className="h-3.5 w-3.5" />
                          ) : (
                            <BookOpen className="h-3.5 w-3.5" />
                          )}
                        </div>
                        <div>
                          <p className="font-bold text-navy-900">{sub.subjectName}</p>
                          <p className="text-[10px] text-slate-400 font-mono">
                            {sub.subjectCode} · {isLab ? "Lab" : "Theory"}
                          </p>
                          {scopeTab === "old" && sub.statusReason && (
                            <p className="text-[10px] font-semibold text-amber-700">
                              {sub.statusReason}
                            </p>
                          )}
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3 font-medium text-slate-700">
                      {sub.branchName}
                      {sub.courseName && sub.courseName !== "—" ? ` · ${sub.courseName}` : ""}
                    </td>
                    <td className="px-4 py-3 text-center font-medium text-slate-600">
                      Y{sub.yearOfStudy ?? "—"} · S{sub.semesterNumber ?? "—"}
                    </td>
                    <td className="px-4 py-3 text-center font-semibold text-navy-900">
                      {sub.sectionName || "No Section"} {sub.batch ? `(${sub.batch})` : ""}
                    </td>
                    <td className="px-4 py-3 text-center">
                      <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 font-bold text-slate-700 text-[11px]">
                        <Users className="h-3 w-3" />
                        <span>{sub.studentCount}</span>
                      </span>
                    </td>
                    <td className="px-4 py-3 text-center font-bold text-navy-900">
                      {sub.weeklyPeriods} p/wk
                    </td>
                    <td className="px-4 py-3 text-right">
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={(e) => {
                          e.stopPropagation();
                          void openSubjectRegister(sub);
                        }}
                        className="h-7 text-[11px] px-2.5 font-semibold gap-1"
                      >
                        <span>Open Register</span>
                        <ChevronRight className="h-3.5 w-3.5" />
                      </Button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
