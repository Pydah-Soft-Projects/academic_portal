"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  CheckCircle2,
  Clock,
  FileText,
  FlaskConical,
  Loader2,
  RefreshCw,
  Rocket,
  Search,
  User,
  Users,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { useAcademicContext } from "@/components/layout/AcademicProvider";
import { apiFetch } from "@/lib/api";
import { cn } from "@/lib/cn";

type SandboxReportTarget = {
  planId: number | null;
  masterPlanId: number | null;
  courseId: number | null;
  courseName: string;
  branchId: number | null;
  branchName: string;
  branchCode: string | null;
  year: number | null;
  semester: number | null;
  section: string | null;
  academicYear: string | null;
  status: string | null;
  versionNo: number | null;
  assignedCount: number | null;
  key: string | null;
};

type SandboxActivityLog = {
  id: number;
  action: string;
  actionLabel: string;
  actorUserId: number | null;
  actorName: string;
  actorEmail: string | null;
  actorHrms: string | null;
  forceOverride: boolean;
  createdAt: string;
  targets: SandboxReportTarget[];
};

type SandboxPlanRow = {
  planId: number;
  key: string;
  collegeId: number;
  collegeName: string;
  courseId: number;
  courseName: string;
  branchId: number;
  branchName: string;
  branchCode: string | null;
  academicYear: string;
  batch: string;
  year: number | null;
  semester: number;
  section: string | null;
  status: string;
  versionNo: number;
  entriesCount: number;
  createdByName: string | null;
  createdByHrms: string | null;
  publishedByName: string | null;
  publishedByHrms: string | null;
  publishedAt: string | null;
  updatedAt: string | null;
  masterPlanId: number | null;
  masterVersionNo: number | null;
  masterSyncStatus?: "no_master" | "matches_master" | "differs_from_master";
  masterDiffSummary?: {
    changedCount: number;
    addedCount: number;
    removedCount: number;
    totalChanges: number;
  } | null;
};

type SandboxReportsResponse = {
  summary: {
    totalSandboxPlans: number;
    publishedInSandboxCount: number;
    draftInSandboxCount: number;
    publishedToMasterCount: number;
    totalAuditEvents: number;
    uniqueContributorsCount: number;
  };
  activityLogs: SandboxActivityLog[];
  sandboxPlans: SandboxPlanRow[];
};

function formatIstDateTime(value: string | Date | null | undefined): string {
  if (!value) return "—";
  let date: Date;
  if (value instanceof Date) {
    date = value;
  } else {
    const raw = String(value).trim();
    const hasTz = /([Zz]|[+-]\d{2}:?\d{2})$/.test(raw);
    const iso = hasTz ? raw : `${raw.replace(" ", "T")}Z`;
    date = new Date(iso);
  }
  if (Number.isNaN(date.getTime())) return String(value);
  return `${date.toLocaleString("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: true,
  })} IST`;
}

export function SandboxReportsView({ embedded = false }: { embedded?: boolean }) {
  const { masters, filters } = useAcademicContext();

  const [collegeId, setCollegeId] = useState<number>(0);
  const [academicYear, setAcademicYear] = useState<string>("");
  const [branchId, setBranchId] = useState<number>(0);
  const [actionFilter, setActionFilter] = useState<string>("all");
  const [search, setSearch] = useState<string>("");

  const [data, setData] = useState<SandboxReportsResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!masters) return;
    if (!collegeId) {
      const def =
        (filters.collegeId ? Number(filters.collegeId) : 0) ||
        masters.defaults?.collegeId ||
        masters.colleges?.[0]?.id ||
        0;
      if (def) setCollegeId(def);
    }
    if (!academicYear) {
      const defYr =
        filters.academicYear ||
        masters.defaults?.academicYear ||
        masters.academicYears?.find((y) => y.isActive)?.label ||
        masters.academicYears?.[0]?.label ||
        "";
      if (defYr) setAcademicYear(defYr);
    }
  }, [masters, filters.collegeId, filters.academicYear, collegeId, academicYear]);

  const branchOptions = useMemo(() => {
    if (!masters?.branches) return [];
    const collegeCourseIds = new Set(
      (masters.courses ?? [])
        .filter((c) => !collegeId || c.collegeId === collegeId)
        .map((c) => c.id),
    );
    return masters.branches.filter((b) => collegeCourseIds.has(b.courseId));
  }, [masters, collegeId]);

  const fetchReports = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (collegeId) params.set("collegeId", String(collegeId));
      if (academicYear) params.set("academicYear", academicYear);
      if (branchId) params.set("branchId", String(branchId));
      if (actionFilter && actionFilter !== "all") params.set("action", actionFilter);
      if (search.trim()) params.set("search", search.trim());

      const res = await apiFetch(`/timetables/sandbox/reports?${params.toString()}`);
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.message || "Failed to load sandbox reports.");
      }
      setData(json as SandboxReportsResponse);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load sandbox reports.");
    } finally {
      setLoading(false);
    }
  }, [collegeId, academicYear, branchId, actionFilter, search]);

  useEffect(() => {
    void fetchReports();
  }, [fetchReports]);

  const summary = data?.summary;
  const logs = data?.activityLogs ?? [];
  const plans = data?.sandboxPlans ?? [];

  return (
    <div className="space-y-5">
      {!embedded && (
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-border pb-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary/10 text-primary">
              <FileText className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-xl font-bold text-text-primary">Sandbox Timetable Reports</h1>
              <p className="text-xs text-text-secondary">
                Audit trail of who created, modified, published in Sandbox, and promoted timetables
                to Master Timetables.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <Link
              href="/timetables/sandbox"
              className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-white px-3 py-1.5 text-xs font-medium text-text-primary hover:bg-surface-muted"
            >
              <FlaskConical className="h-3.5 w-3.5 text-primary" />
              Open Timetable Sandbox
            </Link>
            <Button
              variant="secondary"
              size="sm"
              disabled={loading}
              onClick={() => void fetchReports()}
            >
              <RefreshCw className={cn("mr-1.5 h-3.5 w-3.5", loading && "animate-spin")} />
              Refresh
            </Button>
          </div>
        </div>
      )}

      {/* KPI Summary */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        <Card className="p-3.5">
          <div className="text-[11px] font-medium text-text-secondary">Sandbox Timetables</div>
          <div className="mt-1 text-xl font-bold text-text-primary">
            {summary?.totalSandboxPlans ?? 0}
          </div>
        </Card>
        <Card className="p-3.5">
          <div className="text-[11px] font-medium text-text-secondary">Published in Sandbox</div>
          <div className="mt-1 text-xl font-bold text-emerald-700">
            {summary?.publishedInSandboxCount ?? 0}
          </div>
        </Card>
        <Card className="p-3.5">
          <div className="text-[11px] font-medium text-text-secondary">Promoted to Master</div>
          <div className="mt-1 text-xl font-bold text-primary">
            {summary?.publishedToMasterCount ?? 0}
          </div>
        </Card>
        <Card className="p-3.5">
          <div className="text-[11px] font-medium text-text-secondary">Total Change Events</div>
          <div className="mt-1 text-xl font-bold text-text-primary">
            {summary?.totalAuditEvents ?? 0}
          </div>
        </Card>
        <Card className="p-3.5">
          <div className="text-[11px] font-medium text-text-secondary">Contributors</div>
          <div className="mt-1 flex items-center gap-1.5 text-xl font-bold text-text-primary">
            <Users className="h-4 w-4 text-text-secondary" />
            {summary?.uniqueContributorsCount ?? 0}
          </div>
        </Card>
      </div>

      {/* Filters */}
      <Card className="p-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <div>
            <label className="mb-1 block text-[11px] font-semibold text-text-secondary">
              College
            </label>
            <select
              value={collegeId || ""}
              onChange={(e) => {
                setCollegeId(Number(e.target.value) || 0);
                setBranchId(0);
              }}
              className="w-full rounded-lg border border-border bg-white px-2.5 py-1.5 text-xs text-text-primary"
            >
              <option value="">All Colleges</option>
              {(masters?.colleges ?? []).map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-semibold text-text-secondary">
              Academic Year
            </label>
            <select
              value={academicYear}
              onChange={(e) => setAcademicYear(e.target.value)}
              className="w-full rounded-lg border border-border bg-white px-2.5 py-1.5 text-xs text-text-primary"
            >
              <option value="">All Academic Years</option>
              {(masters?.academicYears ?? []).map((y) => (
                <option key={y.label} value={y.label}>
                  {y.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-semibold text-text-secondary">
              Branch
            </label>
            <select
              value={branchId || ""}
              onChange={(e) => setBranchId(Number(e.target.value) || 0)}
              className="w-full rounded-lg border border-border bg-white px-2.5 py-1.5 text-xs text-text-primary"
            >
              <option value="">All Branches</option>
              {branchOptions.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.code ? `${b.code} - ${b.name}` : b.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-semibold text-text-secondary">
              Action
            </label>
            <select
              value={actionFilter}
              onChange={(e) => setActionFilter(e.target.value)}
              className="w-full rounded-lg border border-border bg-white px-2.5 py-1.5 text-xs text-text-primary"
            >
              <option value="all">All Actions</option>
              <option value="timetable.sandbox_draft_saved">Saved Sandbox Draft</option>
              <option value="timetable.sandbox_published">Published in Sandbox</option>
              <option value="timetable.sandbox_published_to_master">Published to Master</option>
            </select>
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-semibold text-text-secondary">
              Search User / Branch / Section
            </label>
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-text-secondary" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Name, HRMS, branch..."
                className="w-full rounded-lg border border-border bg-white py-1.5 pl-8 pr-2.5 text-xs text-text-primary"
              />
            </div>
          </div>
        </div>
      </Card>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-700">
          {error}
        </div>
      )}

      {/* Activity Log: Who Changed Which Timetables */}
      <Card className="overflow-hidden">
        <div className="flex items-center justify-between border-b border-border px-4 py-3">
          <div>
            <h2 className="text-sm font-semibold text-text-primary">
              Sandbox Change &amp; Publish Log (Who Changed Which Timetables)
            </h2>
            <p className="text-[11px] text-text-secondary">
              Every sandbox draft save, sandbox publish, and master promotion recorded with actor
              and affected timetables.
            </p>
          </div>
          {loading && <Loader2 className="h-4 w-4 animate-spin text-primary" />}
        </div>

        {logs.length === 0 ? (
          <div className="p-6 text-center text-xs text-text-secondary">
            No sandbox change activity logs found for the selected filters.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-surface-muted text-[11px] font-semibold uppercase tracking-wide text-text-secondary">
                <tr>
                  <th className="px-4 py-2.5">Date &amp; Time</th>
                  <th className="px-4 py-2.5">Changed By</th>
                  <th className="px-4 py-2.5">Action</th>
                  <th className="px-4 py-2.5">Timetables Changed</th>
                  <th className="px-4 py-2.5 text-right">Sandbox</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border bg-white">
                {logs.map((log) => {
                  const batchPlanIds = [
                    ...new Set(
                      log.targets
                        .map((t) => t.planId)
                        .filter((id): id is number => typeof id === "number" && id > 0),
                    ),
                  ];
                  return (
                  <tr key={log.id} className="align-top hover:bg-surface-muted/30">
                    <td className="whitespace-nowrap px-4 py-3 text-text-secondary">
                      <div className="flex items-center gap-1.5">
                        <Clock className="h-3.5 w-3.5" />
                        <span>{formatIstDateTime(log.createdAt)}</span>
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-1.5 font-semibold text-text-primary">
                        <User className="h-3.5 w-3.5 text-primary" />
                        <span>{log.actorName}</span>
                      </div>
                      {(log.actorHrms || log.actorEmail) && (
                        <div className="mt-0.5 text-[11px] text-text-secondary">
                          {[log.actorHrms, log.actorEmail].filter(Boolean).join(" · ")}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={cn(
                          "inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold",
                          log.action === "timetable.sandbox_published_to_master"
                            ? "bg-primary/10 text-primary"
                            : log.action === "timetable.sandbox_published"
                              ? "bg-emerald-50 text-emerald-700"
                              : "bg-slate-100 text-slate-700",
                        )}
                      >
                        {log.action === "timetable.sandbox_published_to_master" ? (
                          <Rocket className="h-3 w-3" />
                        ) : log.action === "timetable.sandbox_published" ? (
                          <CheckCircle2 className="h-3 w-3" />
                        ) : null}
                        {log.actionLabel}
                      </span>
                      {log.forceOverride && (
                        <div className="mt-1 text-[10px] font-medium text-amber-700">
                          Force-published with conflict override
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      {log.targets.length === 0 ? (
                        <span className="text-text-secondary">—</span>
                      ) : (
                        <div className="flex flex-wrap gap-1.5">
                          {log.targets.map((t, idx) => (
                            <span
                              key={`${log.id}-${idx}`}
                              className="inline-flex items-center gap-1 rounded-lg border border-border bg-surface-muted/40 px-2 py-1 text-[11px]"
                            >
                              <span className="font-semibold text-text-primary">
                                {t.branchCode || t.branchName}
                              </span>
                              <span className="text-text-secondary">
                                {[
                                  t.year ? `Yr ${t.year}` : null,
                                  t.semester ? `Sem ${t.semester}` : null,
                                  t.section ? `Sec ${t.section}` : null,
                                  t.versionNo ? `v${t.versionNo}` : null,
                                  t.assignedCount != null ? `${t.assignedCount} slots` : null,
                                ]
                                  .filter(Boolean)
                                  .join(" · ")}
                              </span>
                            </span>
                          ))}
                        </div>
                      )}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-right">
                      {batchPlanIds.length > 0 ? (
                        <Link
                          href={`/timetables/sandbox?planIds=${batchPlanIds.join(",")}`}
                          className="inline-flex items-center gap-1 rounded-lg border border-primary/30 bg-primary/5 px-2.5 py-1 text-[11px] font-semibold text-primary transition-colors hover:bg-primary/10"
                        >
                          <FlaskConical className="h-3 w-3" />
                          Open in Sandbox ({batchPlanIds.length})
                        </Link>
                      ) : (
                        <span className="text-text-secondary">—</span>
                      )}
                    </td>
                  </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {/* Current Sandbox Plans Summary */}
      <Card className="overflow-hidden">
        <div className="border-b border-border px-4 py-3">
          <h2 className="text-sm font-semibold text-text-primary">
            Current Sandbox Timetables ({plans.length})
          </h2>
          <p className="text-[11px] text-text-secondary">
            Snapshot of all sandbox plans and whether they have been promoted to live Master
            Timetables.
          </p>
        </div>
        {plans.length === 0 ? (
          <div className="p-6 text-center text-xs text-text-secondary">
            No sandbox timetables found.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-surface-muted text-[11px] font-semibold uppercase tracking-wide text-text-secondary">
                <tr>
                  <th className="px-4 py-2.5">Class / Timetable</th>
                  <th className="px-4 py-2.5">Sandbox Status</th>
                  <th className="px-4 py-2.5">Master Timetable</th>
                  <th className="px-4 py-2.5">Created By</th>
                  <th className="px-4 py-2.5">Published By</th>
                  <th className="px-4 py-2.5">Last Updated</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border bg-white">
                {plans.map((p) => (
                  <tr key={p.planId} className="hover:bg-surface-muted/30">
                    <td className="px-4 py-2.5">
                      <div className="font-semibold text-text-primary">
                        {p.courseName} · {p.branchCode || p.branchName}
                      </div>
                      <div className="text-[11px] text-text-secondary">
                        {p.academicYear}
                        {p.year ? ` · Yr ${p.year}` : ""} · Sem {p.semester}
                        {p.section ? ` · Sec ${p.section}` : ""} · {p.entriesCount} slots
                      </div>
                    </td>
                    <td className="px-4 py-2.5">
                      <StatusBadge status={p.status === "published" ? "published" : "draft"} />
                      <span className="ml-1.5 text-[11px] text-text-secondary">v{p.versionNo}</span>
                    </td>
                    <td className="px-4 py-2.5">
                      {p.masterSyncStatus === "matches_master" && p.masterPlanId ? (
                        <span className="inline-flex items-center rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700">
                          Matches Live Master v{p.masterVersionNo}
                        </span>
                      ) : p.masterSyncStatus === "differs_from_master" && p.masterPlanId ? (
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="inline-flex items-center rounded-full bg-indigo-50 px-2 py-0.5 text-[11px] font-medium text-indigo-700">
                            Modified vs Master v{p.masterVersionNo}
                          </span>
                          {p.masterDiffSummary && p.masterDiffSummary.totalChanges > 0 && (
                            <span
                              title={`${p.masterDiffSummary.changedCount} changed, ${p.masterDiffSummary.addedCount} added, ${p.masterDiffSummary.removedCount} removed`}
                              className="inline-flex items-center rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-800"
                            >
                              {p.masterDiffSummary.totalChanges} change
                              {p.masterDiffSummary.totalChanges === 1 ? "" : "s"}
                            </span>
                          )}
                        </div>
                      ) : p.masterPlanId ? (
                        <span className="inline-flex items-center rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700">
                          Live Master v{p.masterVersionNo}
                        </span>
                      ) : (
                        <span className="inline-flex items-center rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-700">
                          Not on Master
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-2.5 text-text-primary">
                      {p.createdByName || "—"}
                    </td>
                    <td className="px-4 py-2.5 text-text-primary">
                      {p.publishedByName || "—"}
                    </td>
                    <td className="px-4 py-2.5 text-text-secondary">
                      {p.publishedAt || p.updatedAt
                        ? formatIstDateTime(p.publishedAt || p.updatedAt)
                        : "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
