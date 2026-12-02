"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  BookOpen,
  ChevronRight,
  Download,
  ExternalLink,
  File,
  FileArchive,
  FileImage,
  FileSpreadsheet,
  FileText,
  FlaskConical,
  FolderUp,
  GraduationCap,
  Layers,
  Paperclip,
  Search,
  Send,
  Trash2,
  Users,
  X,
} from "lucide-react";
import { useAcademicContext } from "@/components/layout/AcademicProvider";
import { PageHeader } from "@/components/ui/PageHeader";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { apiFetch } from "@/lib/api";
import { cn } from "@/lib/cn";
import { useLoading } from "@/context/LoadingContext";
import type { AssignedSubjectItem } from "@/features/subjects/MySubjectsView";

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

type MaterialItem = {
  id: number;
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
  title: string;
  description: string | null;
  fileName: string;
  mimeType: string;
  fileSize: number;
  fileUrl: string;
  downloadUrl: string;
  createdAt: string;
};

function subjectClassKey(sub: {
  subjectId: number;
  branchId: number;
  yearOfStudy: number | null;
  semesterNumber: number | null;
  sectionName: string | null;
  batch?: string | null;
}) {
  return [
    sub.subjectId,
    sub.branchId,
    sub.yearOfStudy ?? "",
    sub.semesterNumber ?? "",
    sub.sectionName ?? "",
    sub.batch ?? "",
  ].join("::");
}

function formatBytes(bytes: number) {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB"];
  let idx = 0;
  let val = bytes;
  while (val >= 1024 && idx < units.length - 1) {
    val /= 1024;
    idx++;
  }
  return `${val.toFixed(idx === 0 ? 0 : 1)} ${units[idx]}`;
}

function formatDateTime(value: string) {
  const date = new Date(value.replace(" ", "T"));
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString(undefined, {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function isImageFile(mimeType: string, fileName: string) {
  return (
    mimeType.startsWith("image/") ||
    /\.(png|jpe?g|gif|webp|bmp)$/i.test(fileName)
  );
}

function FileTypeIcon({ mimeType, fileName }: { mimeType: string; fileName: string }) {
  const lower = `${mimeType} ${fileName}`.toLowerCase();
  if (isImageFile(mimeType, fileName) || /\.svg$/i.test(lower)) {
    return <FileImage className="h-5 w-5 text-emerald-600" />;
  }
  if (mimeType === "application/pdf" || /\.pdf$/i.test(lower)) {
    return <FileText className="h-5 w-5 text-rose-600" />;
  }
  if (/\.(xlsx?|csv)$/i.test(lower) || lower.includes("spreadsheet") || lower.includes("excel")) {
    return <FileSpreadsheet className="h-5 w-5 text-green-600" />;
  }
  if (/\.(zip|rar|7z|tar|gz)$/i.test(lower) || lower.includes("zip")) {
    return <FileArchive className="h-5 w-5 text-amber-600" />;
  }
  if (/\.(docx?|pptx?|txt|md|rtf)$/i.test(lower) || lower.includes("word") || lower.includes("presentation")) {
    return <FileText className="h-5 w-5 text-blue-600" />;
  }
  return <File className="h-5 w-5 text-text-secondary" />;
}

export function MaterialsView() {
  const { filters, masters } = useAcademicContext();
  const { startLoading, stopLoading } = useLoading();

  const [assignedSubjects, setAssignedSubjects] = useState<AssignedSubjectItem[]>([]);
  const [materials, setMaterials] = useState<MaterialItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [search, setSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState<"all" | "theory" | "lab">("all");
  const [activeSubjectKey, setActiveSubjectKey] = useState<string | null>(null);

  // Chat composer state
  const [caption, setCaption] = useState("");
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<number | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const chatBottomRef = useRef<HTMLDivElement | null>(null);

  const currentAY =
    filters.academicYear ||
    masters?.defaults?.academicYear ||
    masters?.academicYears?.find((y) => y.isActive)?.label ||
    "2026-2027";

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    startLoading();
    try {
      const dashParams = new URLSearchParams();
      if (filters.date) dashParams.set("date", filters.date);
      if (currentAY) dashParams.set("academicYear", currentAY);
      if (filters.semester) dashParams.set("semester", String(filters.semester));

      const matParams = new URLSearchParams();
      if (currentAY) matParams.set("academicYear", currentAY);

      const [dashRes, matRes] = await Promise.all([
        apiFetch(`/faculty/dashboard?${dashParams.toString()}`),
        apiFetch(`/materials?${matParams.toString()}`),
      ]);

      if (!dashRes.ok) {
        throw new Error("Failed to load assigned subjects");
      }
      const dashJson = (await dashRes.json()) as FacultyDashboardPayload;
      setAssignedSubjects(dashJson.assignedSubjects ?? []);

      if (matRes.ok) {
        const matJson = (await matRes.json()) as { materials?: MaterialItem[] };
        setMaterials(matJson.materials ?? []);
      } else {
        setMaterials([]);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load study materials");
    } finally {
      setLoading(false);
      stopLoading();
    }
  }, [currentAY, filters.date, filters.semester, startLoading, stopLoading]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const materialCountsByKey = useMemo(() => {
    const map = new Map<string, number>();
    for (const m of materials) {
      const key = subjectClassKey({
        subjectId: m.subjectId,
        branchId: m.branchId,
        yearOfStudy: m.yearOfStudy,
        semesterNumber: m.semesterNumber,
        sectionName: m.sectionName,
        batch: m.batch,
      });
      map.set(key, (map.get(key) ?? 0) + 1);
    }
    return map;
  }, [materials]);

  const enrichedSubjects = useMemo(() => {
    return assignedSubjects.map((s) => {
      const branchObj = masters?.branches?.find((b) => Number(b.id) === Number(s.branchId));
      const courseObj = branchObj
        ? masters?.courses?.find((c) => Number(c.id) === Number(branchObj.courseId))
        : undefined;
      const resolvedBranch =
        s.branchName && s.branchName !== "—"
          ? s.branchName
          : branchObj?.name || "—";
      const resolvedCourse =
        s.courseName && s.courseName !== "—"
          ? s.courseName
          : courseObj?.code || courseObj?.name || "—";
      return {
        ...s,
        branchName: resolvedBranch,
        courseName: resolvedCourse,
      };
    });
  }, [assignedSubjects, masters?.branches, masters?.courses]);

  const filteredSubjects = useMemo(() => {
    return enrichedSubjects.filter((s) => {
      const isLab =
        s.slotType?.toLowerCase().includes("lab") ||
        s.subjectName?.toLowerCase().includes("lab");
      if (typeFilter === "theory" && isLab) return false;
      if (typeFilter === "lab" && !isLab) return false;
      if (search.trim()) {
        const q = search.trim().toLowerCase();
        const hay = `${s.subjectName} ${s.subjectCode} ${s.branchName} ${s.courseName} ${s.sectionName || ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [enrichedSubjects, search, typeFilter]);

  const activeSubject = useMemo(
    () => enrichedSubjects.find((s) => subjectClassKey(s) === activeSubjectKey) ?? null,
    [enrichedSubjects, activeSubjectKey],
  );

  // Materials for the open subject chat, sorted oldest -> newest like a chat feed
  const activeMaterials = useMemo(() => {
    if (!activeSubjectKey) return [];
    return materials
      .filter(
        (m) =>
          subjectClassKey({
            subjectId: m.subjectId,
            branchId: m.branchId,
            yearOfStudy: m.yearOfStudy,
            semesterNumber: m.semesterNumber,
            sectionName: m.sectionName,
            batch: m.batch,
          }) === activeSubjectKey,
      )
      .slice()
      .sort((a, b) => a.id - b.id);
  }, [materials, activeSubjectKey]);

  useEffect(() => {
    if (activeSubjectKey) {
      chatBottomRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [activeSubjectKey, activeMaterials.length]);

  const openSubjectChat = (sub: AssignedSubjectItem) => {
    setActiveSubjectKey(subjectClassKey(sub));
    setCaption("");
    setSelectedFile(null);
    setUploadError(null);
  };

  const handleSendMaterial = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeSubject) return;
    setUploadError(null);

    if (!selectedFile) {
      fileInputRef.current?.click();
      return;
    }

    setUploading(true);
    try {
      const formData = new FormData();
      formData.append("file", selectedFile);
      formData.append("subjectId", String(activeSubject.subjectId));
      formData.append("subjectCode", activeSubject.subjectCode || "");
      formData.append("subjectName", activeSubject.subjectName);
      formData.append("courseName", activeSubject.courseName || "");
      formData.append("branchId", String(activeSubject.branchId));
      formData.append("branchName", activeSubject.branchName || "");
      if (activeSubject.yearOfStudy != null) {
        formData.append("yearOfStudy", String(activeSubject.yearOfStudy));
      }
      if (activeSubject.semesterNumber != null) {
        formData.append("semesterNumber", String(activeSubject.semesterNumber));
      }
      if (activeSubject.sectionName) {
        formData.append("sectionName", activeSubject.sectionName);
      }
      if (activeSubject.batch) {
        formData.append("batch", activeSubject.batch);
      }
      formData.append("academicYear", currentAY);
      formData.append("title", caption.trim() || selectedFile.name);
      if (caption.trim()) {
        formData.append("description", caption.trim());
      }

      const res = await apiFetch("/materials/upload", {
        method: "POST",
        body: formData,
      });

      const body = (await res.json().catch(() => ({}))) as {
        material?: MaterialItem;
        message?: string;
      };

      if (!res.ok || !body.material) {
        throw new Error(body.message || "Failed to upload material to S3");
      }

      setMaterials((prev) => [...prev, body.material!]);
      setSelectedFile(null);
      setCaption("");
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : "Upload failed");
    } finally {
      setUploading(false);
    }
  };

  const handleDelete = async (item: MaterialItem) => {
    if (!window.confirm(`Delete "${item.title}"? This will remove the file from S3.`)) {
      return;
    }
    setDeletingId(item.id);
    try {
      const res = await apiFetch(`/materials/${item.id}`, { method: "DELETE" });
      if (!res.ok) {
        const errBody = (await res.json().catch(() => ({}))) as { message?: string };
        throw new Error(errBody.message || "Failed to delete material");
      }
      setMaterials((prev) => prev.filter((m) => m.id !== item.id));
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : "Delete failed");
    } finally {
      setDeletingId(null);
    }
  };

  // Chat Screen View when a subject card is opened
  if (activeSubject) {
    const isLab =
      activeSubject.slotType?.toLowerCase().includes("lab") ||
      activeSubject.subjectName?.toLowerCase().includes("lab");

    return (
      <div className="-mx-3 -mt-3.5 -mb-24 sm:-mx-5 sm:-mt-5 sm:-mb-4 flex h-[calc(100dvh-3.25rem-3.75rem)] lg:h-[calc(100dvh-3.6rem)] min-h-0 flex-col bg-surface">
        {/* Top Header: Subject & Class (Compact & Sticky) */}
        <div className="sticky top-0 z-20 flex shrink-0 items-center justify-between gap-2 border-b border-border bg-surface px-3 py-2 sm:px-5 sm:py-2.5">
          <div className="flex min-w-0 items-center gap-2.5">
            <button
              type="button"
              onClick={() => setActiveSubjectKey(null)}
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-border bg-surface-subtle text-text-primary transition hover:bg-surface cursor-pointer"
              aria-label="Back to subjects"
              title="Back to subjects"
            >
              <ArrowLeft className="h-4 w-4" />
            </button>

            <div className="min-w-0">
              <div className="flex items-center gap-1.5 min-w-0">
                <span className="shrink-0 rounded bg-primary/10 px-1.5 py-0.5 text-[10px] font-bold text-primary">
                  {activeSubject.subjectCode || "SUB"}
                </span>
                <h1 className="truncate text-xs font-bold text-text-primary sm:text-sm">
                  {activeSubject.subjectName}
                </h1>
                <span
                  className={cn(
                    "hidden sm:inline-flex shrink-0 items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-semibold",
                    isLab ? "bg-purple-50 text-purple-700" : "bg-sky-50 text-sky-700",
                  )}
                >
                  {isLab ? <FlaskConical className="h-2.5 w-2.5" /> : <BookOpen className="h-2.5 w-2.5" />}
                  {isLab ? "Lab" : "Theory"}
                </span>
              </div>
              <p className="mt-0.5 truncate text-[11px] text-text-secondary">
                <span className="font-medium text-text-primary">{activeSubject.courseName}</span>
                {" • "}
                <span className="font-medium text-text-primary">{activeSubject.branchName}</span>
                {" • Y"}
                {activeSubject.yearOfStudy ?? "—"}
                {" S"}
                {activeSubject.semesterNumber ?? "—"}
                {activeSubject.sectionName ? ` • Sec ${activeSubject.sectionName}` : ""}
                {activeSubject.batch ? ` • ${activeSubject.batch}` : ""}
              </p>
            </div>
          </div>

          <span className="shrink-0 rounded-full bg-surface-subtle px-2.5 py-0.5 text-[11px] font-semibold text-text-secondary">
            {activeMaterials.length} {activeMaterials.length === 1 ? "file" : "files"}
          </span>
        </div>

        {/* Scrollable Chat Body */}
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto bg-surface-subtle/40 p-4 sm:p-6">
          {activeMaterials.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center text-center">
              <div className="mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-primary/10 text-primary">
                <FolderUp className="h-7 w-7" />
              </div>
              <p className="text-sm font-bold text-text-primary">
                No materials shared in this class yet
              </p>
              <p className="mt-1 max-w-sm text-xs text-text-secondary">
                Use the &ldquo;Add File&rdquo; button below to upload PDFs, images, slides, or documents for{" "}
                <span className="font-semibold text-text-primary">{activeSubject.subjectName}</span>.
              </p>
            </div>
          ) : (
            activeMaterials.map((item) => {
              const showPreview = isImageFile(item.mimeType, item.fileName) && item.fileUrl;
              return (
                <div key={item.id} className="flex justify-end">
                  <div className="w-full max-w-xl rounded-2xl rounded-br-sm border border-border bg-surface p-4 shadow-xs">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex min-w-0 items-start gap-3">
                        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-border bg-surface-subtle">
                          <FileTypeIcon mimeType={item.mimeType} fileName={item.fileName} />
                        </div>
                        <div className="min-w-0">
                          <p className="text-sm font-bold text-text-primary break-words">
                            {item.title}
                          </p>
                          <p className="mt-0.5 text-xs text-text-secondary truncate">
                            {item.fileName} &bull; {formatBytes(item.fileSize)}
                          </p>
                        </div>
                      </div>

                      <button
                        type="button"
                        disabled={deletingId === item.id}
                        onClick={() => handleDelete(item)}
                        className="shrink-0 rounded-lg p-1.5 text-text-secondary transition hover:bg-rose-50 hover:text-rose-600 disabled:opacity-50 cursor-pointer"
                        title="Delete file"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>

                    {showPreview && (
                      <a
                        href={item.fileUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="mt-3 block overflow-hidden rounded-xl border border-border bg-surface-subtle"
                      >
                        <img
                          src={item.fileUrl}
                          alt={item.title}
                          className="max-h-64 w-full object-contain"
                        />
                      </a>
                    )}

                    {item.description && item.description !== item.fileName && item.description !== item.title && (
                      <p className="mt-2 text-xs text-text-secondary">{item.description}</p>
                    )}

                    <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-border pt-2.5">
                      <span className="text-[11px] text-text-secondary">
                        {item.facultyName ? `${item.facultyName} • ` : ""}
                        {formatDateTime(item.createdAt)}
                      </span>
                      <div className="flex items-center gap-2">
                        <a
                          href={item.fileUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 rounded-lg border border-border bg-surface-subtle px-2.5 py-1 text-xs font-semibold text-text-primary transition hover:bg-surface"
                        >
                          <ExternalLink className="h-3.5 w-3.5" />
                          View
                        </a>
                        <a
                          href={item.downloadUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 rounded-lg bg-primary/10 px-2.5 py-1 text-xs font-semibold text-primary transition hover:bg-primary/20"
                        >
                          <Download className="h-3.5 w-3.5" />
                          Download
                        </a>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })
          )}
          <div ref={chatBottomRef} />
        </div>

        {/* Bottom Composer Bar (Sticky) */}
        <form
          onSubmit={handleSendMaterial}
          className="sticky bottom-0 z-20 shrink-0 border-t border-border bg-surface px-3 py-2.5 sm:px-5 sm:py-3"
        >
          {uploadError && (
            <div className="mb-2 rounded-lg bg-rose-50 px-3 py-1.5 text-xs font-medium text-rose-700">
              {uploadError}
            </div>
          )}

          {selectedFile && (
            <div className="mb-2 flex items-center justify-between gap-2 rounded-xl border border-primary/25 bg-primary/5 px-3 py-1.5">
              <div className="flex min-w-0 items-center gap-2">
                <FileTypeIcon mimeType={selectedFile.type} fileName={selectedFile.name} />
                <span className="truncate text-xs font-semibold text-text-primary">
                  {selectedFile.name}
                </span>
                <span className="shrink-0 text-[11px] text-text-secondary">
                  ({formatBytes(selectedFile.size)})
                </span>
              </div>
              <button
                type="button"
                disabled={uploading}
                onClick={() => {
                  setSelectedFile(null);
                  if (fileInputRef.current) fileInputRef.current.value = "";
                }}
                className="rounded-md p-1 text-text-secondary hover:bg-surface hover:text-text-primary cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          <input
            ref={fileInputRef}
            type="file"
            accept="*/*"
            onChange={(e) => {
              const f = e.target.files?.[0] ?? null;
              setSelectedFile(f);
              setUploadError(null);
            }}
            className="hidden"
          />

          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <input
              type="text"
              value={caption}
              onChange={(e) => setCaption(e.target.value)}
              disabled={uploading}
              placeholder="Optional title or note for this material..."
              className="min-w-0 flex-1 rounded-xl border border-border bg-surface-subtle px-3 py-2 text-xs sm:text-sm text-text-primary placeholder:text-text-secondary focus:border-primary focus:bg-surface focus:outline-hidden"
            />

            <div className="flex items-center gap-2 sm:shrink-0">
              <Button
                type="button"
                variant="secondary"
                size="sm"
                disabled={uploading}
                onClick={() => fileInputRef.current?.click()}
                className="flex-1 sm:flex-initial"
              >
                <Paperclip className="mr-1.5 h-3.5 w-3.5" />
                Add File
              </Button>

              <Button
                type="submit"
                variant="primary"
                size="sm"
                disabled={uploading || !selectedFile}
                className="flex-1 sm:flex-initial"
              >
                <Send className="mr-1.5 h-3.5 w-3.5" />
                {uploading ? "Uploading..." : "Upload"}
              </Button>
            </div>
          </div>
        </form>
      </div>
    );
  }

  // Default View: Assigned Subjects & Classes Cards Only
  return (
    <div className="space-y-6 pb-10">
      <PageHeader
        title="Study Materials"
        description="Select an assigned subject and class to view or upload study materials in any format."
      />

      {error && (
        <Card className="border-rose-200 bg-rose-50/70 p-4 text-sm text-rose-700">
          {error}
        </Card>
      )}

      {/* Search & Filter Toolbar */}
      <Card className="p-4">
        <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <div className="relative flex-1 max-w-md">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-text-secondary" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search assigned subjects or classes..."
              className="w-full rounded-xl border border-border bg-surface pl-9 pr-3 py-2 text-sm text-text-primary placeholder:text-text-secondary focus:border-primary focus:outline-hidden"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-lg bg-surface-subtle px-2.5 py-1.5 text-xs font-semibold text-text-secondary">
              AY {currentAY}
            </span>
            <div className="inline-flex rounded-xl border border-border bg-surface-subtle p-1">
              {(["all", "theory", "lab"] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setTypeFilter(t)}
                  className={cn(
                    "rounded-lg px-3 py-1 text-xs font-semibold capitalize transition cursor-pointer",
                    typeFilter === t
                      ? "bg-primary text-white shadow-xs"
                      : "text-text-secondary hover:text-text-primary",
                  )}
                >
                  {t}
                </button>
              ))}
            </div>
          </div>
        </div>
      </Card>

      {/* Assigned Subjects & Classes */}
      <section className="space-y-3">
        <h2 className="flex items-center gap-2 text-base font-bold text-text-primary">
          <BookOpen className="h-4 w-4 text-primary" />
          My Assigned Subjects &amp; Classes ({filteredSubjects.length})
        </h2>

        {loading ? (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {[1, 2, 3].map((n) => (
              <Card key={n} className="h-44 animate-pulse bg-surface-subtle p-5" />
            ))}
          </div>
        ) : filteredSubjects.length === 0 ? (
          <Card className="p-8 text-center">
            <GraduationCap className="mx-auto mb-3 h-10 w-10 text-text-secondary opacity-60" />
            <p className="text-sm font-semibold text-text-primary">
              No assigned subjects found
            </p>
            <p className="mt-1 text-xs text-text-secondary">
              Subjects assigned to you in the timetable for AY {currentAY} will appear here.
            </p>
          </Card>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {filteredSubjects.map((sub) => {
              const key = subjectClassKey(sub);
              const isLab =
                sub.slotType?.toLowerCase().includes("lab") ||
                sub.subjectName?.toLowerCase().includes("lab");
              const matCount = materialCountsByKey.get(key) ?? 0;

              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => openSubjectChat(sub)}
                  className="group text-left cursor-pointer"
                >
                  <Card className="flex h-full flex-col justify-between p-5 transition hover:border-primary/50 hover:shadow-md">
                    <div className="space-y-3">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="rounded-md bg-primary/10 px-2 py-0.5 text-[11px] font-bold text-primary">
                              {sub.subjectCode || "SUB"}
                            </span>
                            <span
                              className={cn(
                                "inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-semibold",
                                isLab
                                  ? "bg-purple-50 text-purple-700"
                                  : "bg-sky-50 text-sky-700",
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
                          <h3 className="mt-2 line-clamp-2 text-sm font-bold text-text-primary group-hover:text-primary transition-colors">
                            {sub.subjectName}
                          </h3>
                        </div>

                        <span className="shrink-0 rounded-full bg-surface-subtle px-2.5 py-1 text-xs font-semibold text-text-secondary">
                          {matCount} {matCount === 1 ? "file" : "files"}
                        </span>
                      </div>

                      <div className="space-y-1 text-xs text-text-secondary">
                        <div className="flex items-center gap-1.5">
                          <Layers className="h-3.5 w-3.5 shrink-0" />
                          <span className="truncate">
                            {sub.courseName} &bull; {sub.branchName}
                          </span>
                        </div>
                        <div className="flex items-center gap-3">
                          <span>
                            Year {sub.yearOfStudy ?? "—"} &bull; Sem {sub.semesterNumber ?? "—"}
                          </span>
                          {sub.sectionName && (
                            <span className="font-semibold text-text-primary">
                              Sec {sub.sectionName}
                            </span>
                          )}
                          {sub.batch && <span>Batch {sub.batch}</span>}
                        </div>
                        <div className="flex items-center gap-1.5">
                          <Users className="h-3.5 w-3.5 shrink-0" />
                          <span>{sub.studentCount} students</span>
                        </div>
                      </div>
                    </div>

                    <div className="mt-4 flex items-center justify-between border-t border-border pt-3 text-xs font-semibold text-primary">
                      <span className="flex items-center gap-1.5">
                        <FolderUp className="h-3.5 w-3.5" />
                        Open Materials
                      </span>
                      <ChevronRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
                    </div>
                  </Card>
                </button>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
