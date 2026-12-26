"use client";

import { useEffect, useMemo, useState } from "react";
import { CalendarDays, CheckCircle2, FileEdit, RotateCcw, X } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { apiFetch } from "@/lib/api";
import { cn } from "@/lib/cn";

export type TimetableScopeVersion = {
  planId: number;
  versionNo: number;
  status: string;
  entryCount: number;
  publishedAt: string | null;
  updatedAt: string | null;
  createdAt: string | null;
};

type PreviewSlot = {
  id: number;
  dayOfWeek?: string;
  dayLabel?: string;
  label: string;
  startTime: string;
  endTime: string;
  slotType: string;
  isBreak: boolean;
};

type PreviewEntry = {
  id: number;
  timingSlotId: number;
  dayOfWeek: string;
  subjectId: number | null;
  subjectCode: string | null;
  subjectName: string | null;
  customLabel: string | null;
  periodType: string;
  batchLabel: string | null;
  facultyName: string | null;
  isCombined: boolean;
};

type TimetablePreview = {
  planId: number;
  versionNo: number;
  status: string;
  days: string[];
  headerSlots: PreviewSlot[];
  slots: PreviewSlot[];
  entries: PreviewEntry[];
};

type Props = {
  open: boolean;
  planId: number | null;
  title?: string;
  onClose: () => void;
  onSuccess: (result: {
    planId: number;
    versionNo: number;
    status: "draft" | "published";
  }) => void;
};

function statusBadgeClass(status: string): string {
  switch (status) {
    case "published":
      return "bg-emerald-100 text-emerald-800 border-emerald-200";
    case "draft":
    case "in_review":
      return "bg-amber-100 text-amber-900 border-amber-200";
    case "superseded":
      return "bg-slate-100 text-slate-700 border-slate-200";
    default:
      return "bg-slate-100 text-slate-600 border-slate-200";
  }
}

function statusLabel(status: string): string {
  switch (status) {
    case "published":
      return "Published";
    case "draft":
      return "Draft";
    case "in_review":
      return "In Review";
    case "superseded":
      return "Superseded";
    case "archived":
      return "Archived";
    default:
      return status;
  }
}

function formatDateTime(value: string | null): string {
  if (!value) return "—";
  const d = new Date(value.replace(" ", "T"));
  if (Number.isNaN(d.getTime())) return value;
  return d.toLocaleString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function RevokeTimetableModal({
  open,
  planId,
  title,
  onClose,
  onSuccess,
}: Props) {
  const [versions, setVersions] = useState<TimetableScopeVersion[]>([]);
  const [selectedPlanId, setSelectedPlanId] = useState<number | null>(null);
  const [targetStatus, setTargetStatus] = useState<"draft" | "published">("draft");
  const [reason, setReason] = useState("");
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [previewCache, setPreviewCache] = useState<Record<number, TimetablePreview>>({});
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewError, setPreviewError] = useState<string | null>(null);

  useEffect(() => {
    if (!open || !planId) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    setReason("");
    setTargetStatus("draft");
    setPreviewCache({});
    setPreviewError(null);

    apiFetch(`/timetables/${planId}/scope-versions`, { cache: "no-store" })
      .then(async (res) => {
        const body = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(body?.message || "Failed to load timetable versions");
        }
        return body as { versions?: TimetableScopeVersion[] };
      })
      .then((body) => {
        if (cancelled) return;
        const list = body.versions ?? [];
        setVersions(list);
        const preferred =
          list.find((v) => v.planId === planId) ??
          list.find((v) => v.status === "published") ??
          list[0] ??
          null;
        setSelectedPlanId(preferred ? preferred.planId : planId);
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Failed to load versions");
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [open, planId]);

  useEffect(() => {
    if (!open || !selectedPlanId) return;
    if (previewCache[selectedPlanId]) {
      setPreviewError(null);
      return;
    }
    let cancelled = false;
    setPreviewLoading(true);
    setPreviewError(null);

    apiFetch(`/timetables/${selectedPlanId}/preview`, { cache: "no-store" })
      .then(async (res) => {
        const body = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(body?.message || "Failed to load timetable preview");
        }
        return body as TimetablePreview;
      })
      .then((preview) => {
        if (cancelled) return;
        setPreviewCache((prev) => ({ ...prev, [selectedPlanId]: preview }));
      })
      .catch((err) => {
        if (!cancelled) {
          setPreviewError(
            err instanceof Error ? err.message : "Failed to load timetable preview",
          );
        }
      })
      .finally(() => {
        if (!cancelled) setPreviewLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [open, selectedPlanId, previewCache]);

  const activePreview = selectedPlanId ? previewCache[selectedPlanId] ?? null : null;

  const entriesBySlotId = useMemo(() => {
    const map = new Map<number, PreviewEntry[]>();
    if (!activePreview) return map;
    for (const e of activePreview.entries) {
      const list = map.get(e.timingSlotId) ?? [];
      list.push(e);
      map.set(e.timingSlotId, list);
    }
    return map;
  }, [activePreview]);

  const slotByDayAndKey = useMemo(() => {
    const map = new Map<string, PreviewSlot>();
    if (!activePreview) return map;
    for (const s of activePreview.slots) {
      const dayKey = s.dayLabel || s.dayOfWeek;
      if (!dayKey) continue;
      map.set(`${dayKey}::${s.label}::${s.startTime}::${s.endTime}`, s);
    }
    return map;
  }, [activePreview]);

  if (!open || !planId) return null;

  async function handleConfirm() {
    if (!planId || !selectedPlanId) return;
    setSubmitting(true);
    setError(null);
    try {
      const res = await apiFetch(`/timetables/${planId}/revoke`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          targetPlanId: selectedPlanId,
          targetStatus,
          reason: reason.trim() || null,
        }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(body?.message || "Failed to revoke timetable");
      }
      onSuccess(
        body as {
          planId: number;
          versionNo: number;
          status: "draft" | "published";
        },
      );
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to revoke timetable");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="fixed inset-0 z-[90] flex items-center justify-center bg-slate-900/60 p-3 sm:p-4 backdrop-blur-xs">
      <button
        type="button"
        className="absolute inset-0"
        onClick={onClose}
        aria-label="Close"
      />
      <div
        role="dialog"
        aria-modal="true"
        className="relative z-10 flex w-full max-w-7xl 2xl:max-w-[1440px] flex-col overflow-hidden rounded-2xl border border-border bg-white shadow-2xl max-h-[94vh]"
      >
        <div className="flex items-start justify-between gap-3 border-b border-slate-200 px-5 py-3.5 shrink-0">
          <div>
            <div className="flex items-center gap-2">
              <RotateCcw className="h-4 w-4 text-rose-600" />
              <h3 className="text-base font-bold text-slate-900">
                Revoke Timetable
              </h3>
            </div>
            {title && (
              <p className="mt-0.5 text-xs font-medium text-slate-500">
                {title}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {error && (
            <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-800">
              {error}
            </div>
          )}

          {/* Top Controls: Version Selector + Action */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
            <div className="lg:col-span-5 space-y-2">
              <label
                htmlFor="revoke-version-select"
                className="block text-xs font-bold uppercase tracking-wide text-slate-600"
              >
                1. Select Timetable Version
              </label>
              {loading ? (
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs text-slate-500">
                  Loading versions...
                </div>
              ) : versions.length === 0 ? (
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs text-slate-500">
                  No versions found for this timetable.
                </div>
              ) : (
                <>
                  <select
                    id="revoke-version-select"
                    value={selectedPlanId ?? ""}
                    onChange={(e) => setSelectedPlanId(Number(e.target.value))}
                    className="h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-900 focus:border-indigo-500 focus:outline-none"
                  >
                    {versions.map((v) => {
                      const timeText = v.publishedAt
                        ? `Published ${formatDateTime(v.publishedAt)}`
                        : `Updated ${formatDateTime(v.updatedAt || v.createdAt)}`;
                      return (
                        <option key={v.planId} value={v.planId}>
                          Version {v.versionNo} (#{v.planId}) — {statusLabel(v.status)} • {v.entryCount} slot{v.entryCount === 1 ? "" : "s"} • {timeText}
                        </option>
                      );
                    })}
                  </select>
                  {(() => {
                    const selectedVersion = versions.find(
                      (v) => v.planId === selectedPlanId,
                    );
                    if (!selectedVersion) return null;
                    return (
                      <div className="flex flex-wrap items-center gap-2 rounded-lg border border-slate-200 bg-slate-50/70 px-3 py-2 text-[11px] text-slate-600">
                        <span className="font-bold text-slate-900">
                          Version {selectedVersion.versionNo} (#{selectedVersion.planId})
                        </span>
                        <span
                          className={cn(
                            "inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-bold",
                            statusBadgeClass(selectedVersion.status),
                          )}
                        >
                          {statusLabel(selectedVersion.status)}
                        </span>
                        <span>
                          {selectedVersion.entryCount} slot
                          {selectedVersion.entryCount === 1 ? "" : "s"}
                        </span>
                        <span>&bull;</span>
                        <span>
                          {selectedVersion.publishedAt
                            ? `Published ${formatDateTime(selectedVersion.publishedAt)}`
                            : `Updated ${formatDateTime(selectedVersion.updatedAt || selectedVersion.createdAt)}`}
                        </span>
                      </div>
                    );
                  })()}
                </>
              )}
            </div>

            <div className="lg:col-span-7 space-y-2.5">
              <div>
                <label className="mb-1.5 block text-xs font-bold uppercase tracking-wide text-slate-600">
                  2. Choose Action for Selected Version
                </label>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <button
                    type="button"
                    onClick={() => setTargetStatus("draft")}
                    className={cn(
                      "flex items-start gap-2 rounded-xl border p-2.5 text-left transition cursor-pointer",
                      targetStatus === "draft"
                        ? "border-amber-500 bg-amber-50/70 ring-1 ring-amber-300"
                        : "border-slate-200 bg-white hover:border-slate-300",
                    )}
                  >
                    <FileEdit className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                    <div>
                      <div className="text-xs font-bold text-slate-900">
                        Move to Draft
                      </div>
                      <div className="mt-0.5 text-[11px] leading-snug text-slate-600">
                        Revokes live published timetable and opens this version as Draft.
                      </div>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setTargetStatus("published")}
                    className={cn(
                      "flex items-start gap-2 rounded-xl border p-2.5 text-left transition cursor-pointer",
                      targetStatus === "published"
                        ? "border-emerald-500 bg-emerald-50/70 ring-1 ring-emerald-300"
                        : "border-slate-200 bg-white hover:border-slate-300",
                    )}
                  >
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                    <div>
                      <div className="text-xs font-bold text-slate-900">
                        Publish Again
                      </div>
                      <div className="mt-0.5 text-[11px] leading-snug text-slate-600">
                        Restores and publishes the selected version live.
                      </div>
                    </div>
                  </button>
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">
                  Reason / Remarks (Optional)
                </label>
                <input
                  type="text"
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="e.g. Reverting to previous version or moving back to draft for edits"
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none"
                />
              </div>
            </div>
          </div>

          {/* Timetable Preview for Selected Version */}
          <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-3">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <CalendarDays className="h-4 w-4 text-indigo-600" />
                <span className="text-xs font-bold uppercase tracking-wide text-slate-700">
                  Timetable Preview
                </span>
                {activePreview && (
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-indigo-200 bg-white px-2.5 py-0.5 text-[11px] font-semibold text-indigo-900">
                    Version {activePreview.versionNo} (#{activePreview.planId}) &bull;{" "}
                    {statusLabel(activePreview.status)}
                  </span>
                )}
              </div>
              {activePreview && (
                <span className="text-[11px] font-medium text-slate-500">
                  {activePreview.entries.length} configured period
                  {activePreview.entries.length === 1 ? "" : "s"}
                </span>
              )}
            </div>

            {previewLoading ? (
              <div className="rounded-lg border border-slate-200 bg-white p-6 text-center text-xs text-slate-500">
                Loading timetable preview...
              </div>
            ) : previewError ? (
              <div className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800">
                {previewError}
              </div>
            ) : !activePreview || activePreview.headerSlots.length === 0 ? (
              <div className="rounded-lg border border-slate-200 bg-white p-6 text-center text-xs text-slate-500">
                No timing slots configured for this version.
              </div>
            ) : (
              <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
                <table className="w-full min-w-[820px] table-fixed border-collapse text-xs">
                  <colgroup>
                    <col style={{ width: "3.75rem" }} />
                    {activePreview.headerSlots.map((slot) => (
                      <col key={slot.id} />
                    ))}
                  </colgroup>
                  <thead>
                    <tr className="bg-slate-100/80 text-[11px] font-bold uppercase tracking-wide text-slate-600">
                      <th className="border-b border-r border-slate-200 px-2 py-1.5 text-left">
                        Day
                      </th>
                      {activePreview.headerSlots.map((slot) => (
                        <th
                          key={slot.id}
                          className="border-b border-r last:border-r-0 border-slate-200 px-1.5 py-1.5 text-center"
                        >
                          <div className="truncate">{slot.label}</div>
                          <div className="truncate text-[10px] font-normal normal-case text-slate-400">
                            {slot.startTime}–{slot.endTime}
                          </div>
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {activePreview.days.map((day) => (
                      <tr key={day} className="even:bg-slate-50/40">
                        <td className="border-b border-r border-slate-200 px-2 py-2 font-bold text-slate-800">
                          {day}
                        </td>
                        {activePreview.headerSlots.map((hSlot) => {
                          const daySlot =
                            slotByDayAndKey.get(
                              `${day}::${hSlot.label}::${hSlot.startTime}::${hSlot.endTime}`,
                            ) ?? hSlot;
                          const isBreak = daySlot.isBreak;
                          const cellEntries = entriesBySlotId.get(daySlot.id) ?? [];

                          if (isBreak) {
                            return (
                              <td
                                key={hSlot.id}
                                className="border-b border-r last:border-r-0 border-slate-200 bg-amber-50/60 px-1.5 py-2 text-center text-[10px] font-semibold text-amber-700"
                              >
                                {daySlot.label}
                              </td>
                            );
                          }

                          if (cellEntries.length === 0) {
                            return (
                              <td
                                key={hSlot.id}
                                className="border-b border-r last:border-r-0 border-slate-200 px-1.5 py-2 text-center text-[10px] text-slate-400"
                              >
                                Free
                              </td>
                            );
                          }

                          return (
                            <td
                              key={hSlot.id}
                              className="border-b border-r last:border-r-0 border-slate-200 p-1.5 align-top"
                            >
                              <div className="space-y-1">
                                {cellEntries.map((entry) => {
                                  const displayTitle =
                                    entry.subjectName ||
                                    entry.customLabel ||
                                    entry.subjectCode ||
                                    "Period";
                                  return (
                                    <div
                                      key={entry.id}
                                      className={cn(
                                        "rounded border px-1.5 py-1",
                                        entry.periodType === "special"
                                          ? "border-violet-200 bg-violet-50/70"
                                          : "border-emerald-200 bg-emerald-50/60",
                                      )}
                                    >
                                      {entry.batchLabel && (
                                        <div className="text-[9px] font-bold uppercase text-indigo-700">
                                          {entry.batchLabel}
                                        </div>
                                      )}
                                      <div
                                        className="truncate text-[11px] font-semibold text-slate-900"
                                        title={displayTitle}
                                      >
                                        {displayTitle}
                                      </div>
                                      {entry.facultyName && (
                                        <div
                                          className="truncate text-[10px] text-slate-600"
                                          title={entry.facultyName}
                                        >
                                          {entry.facultyName}
                                        </div>
                                      )}
                                    </div>
                                  );
                                })}
                              </div>
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-slate-200 bg-slate-50 px-5 py-3 shrink-0">
          <Button type="button" size="sm" variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button
            type="button"
            size="sm"
            variant={targetStatus === "draft" ? "danger" : "primary"}
            disabled={loading || submitting || !selectedPlanId}
            onClick={handleConfirm}
          >
            {submitting
              ? "Updating..."
              : targetStatus === "draft"
                ? "Revoke to Draft"
                : "Publish Selected Version"}
          </Button>
        </div>
      </div>
    </div>
  );
}
