"use client";

import { useMemo } from "react";
import { Bell, Menu, Calendar, ChevronDown } from "lucide-react";
import Link from "next/link";
import { usePathname, useSearchParams, useRouter } from "next/navigation";
import { breadcrumbsForPath } from "@/lib/navigation";
import { useAuth } from "@/components/auth/AuthProvider";
import { isTeachingStaffOnly, isPrincipalOrVpUser, isSuperAdminUser, isHodUser } from "@/lib/teaching-scope";
import { useAcademicContext } from "@/components/layout/AcademicProvider";
import { useLoading } from "@/context/LoadingContext";
import { FacultyAvatar } from "@/components/ui/FacultyAvatar";
import { cn } from "@/lib/cn";

type Props = {
  onMenuClick: () => void;
};

export function TopHeader({ onMenuClick }: Props) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const { user, authorization } = useAuth();
  const { filters, setFilters, masters } = useAcademicContext();
  const { activeCount } = useLoading();
  const teachingStaffOnly = isTeachingStaffOnly(authorization);
  const breadcrumbs = breadcrumbsForPath(pathname, searchParams);
  const currentTitle = breadcrumbs.length > 0 ? breadcrumbs[breadcrumbs.length - 1].label : "Staff Portal";

  const isDashboard = pathname === "/dashboard" || pathname.startsWith("/dashboard/");
  const isMaterialsPage = pathname === "/materials" || pathname.startsWith("/materials/");
  const isAttendancePosting =
    pathname === "/attendance-posting" || pathname.startsWith("/attendance-posting/");
  const showDateAndScopeControls =
    !isMaterialsPage && !isAttendancePosting && (isDashboard || teachingStaffOnly);
  const isPrincipal = isPrincipalOrVpUser(authorization);
  const isSuperAdmin = isSuperAdminUser(authorization);
  const accessibleColleges = useMemo(() => {
    const allColleges = masters?.colleges ?? [];
    if (!authorization?.scope) return allColleges;
    if (authorization.scope.isGlobal) return allColleges;
    const cIds = authorization.scope.collegeIds;
    if (!cIds || cIds.length === 0) return allColleges;
    return allColleges.filter((c) => cIds.includes(c.id));
  }, [masters?.colleges, authorization?.scope]);
  const hasMultipleColleges = (isPrincipal || isSuperAdmin) && accessibleColleges.length >= 2;
  const isHod = isHodUser(authorization);
  const accessibleBranches = useMemo(() => {
    return masters?.branches ?? [];
  }, [masters?.branches]);

  return (
    <header className="sticky top-0 z-20 shrink-0 border-b border-navbar-border bg-navbar/95 backdrop-blur-md shadow-2xs">
      <div className="flex flex-wrap items-center justify-between gap-2 sm:gap-3 px-3 py-2 sm:px-6 sm:py-2.5">
        <div className="flex min-w-0 items-center gap-2 sm:gap-2.5">
          <button
            type="button"
            className="rounded-lg bg-background p-1.5 sm:p-2 text-text-main hover:bg-primary-light lg:hidden active:scale-95 transition-transform"
            onClick={onMenuClick}
            aria-label="Open navigation"
          >
            <Menu className="h-4 w-4" />
          </button>

          {/* Mobile Title View with increased text size */}
          <div className="flex sm:hidden items-center gap-1.5 min-w-0">
            <span className="truncate text-sm sm:text-base font-bold text-primary tracking-tight">
              {currentTitle}
            </span>
            {teachingStaffOnly && (
              <span className="shrink-0 rounded-full bg-primary-light px-2 py-0.5 text-[10px] font-bold text-primary border border-primary/25">
                Staff
              </span>
            )}
          </div>

          {/* Desktop Breadcrumbs View with increased text size */}
          <div className="hidden sm:flex items-center gap-1.5 truncate text-[14.5px] lg:text-[15.5px] font-medium text-text-sub">
            <Link href="/dashboard" className="hover:text-primary transition-colors">
              Academic Portal
            </Link>
            {breadcrumbs.map((segment, index) => {
              const isLast = index === breadcrumbs.length - 1;
              return (
                <span key={`${segment.label}-${index}`} className="flex items-center gap-1.5 truncate">
                  <span className="text-text-muted font-normal select-none">/</span>
                  {segment.href && !isLast ? (
                    <Link href={segment.href} className="hover:text-primary transition-colors">
                      {segment.label}
                    </Link>
                  ) : (
                    <span className={cn("truncate", isLast ? "font-bold text-primary" : "font-medium text-text-main")}>
                      {segment.label}
                    </span>
                  )}
                </span>
              );
            })}
          </div>
        </div>

        {/* Date, Academic Year, and Semester Controls in Top Header */}
        {showDateAndScopeControls && (
          <div className="order-last sm:order-none w-full sm:w-auto flex items-center justify-between sm:justify-start gap-1 sm:gap-2 pt-1 sm:pt-0 border-t sm:border-t-0 border-border">
            {/* College Dropdown (Displayed only if Principal has access to 2 or more colleges) */}
            {hasMultipleColleges && (
              <div className="relative">
                <select
                  value={filters.collegeId != null && filters.collegeId !== "all" ? String(filters.collegeId) : "all"}
                  onChange={(e) => {
                    const val = e.target.value;
                    setFilters({
                      collegeId: val === "all" ? "all" : Number(val),
                      branchId: "all",
                      section: "all",
                    });
                  }}
                  className="appearance-none h-7 sm:h-8 rounded-lg border border-border-strong bg-background pl-2 pr-6 text-[10.5px] sm:text-xs font-semibold text-text-main outline-none hover:bg-primary-light/60 transition-colors cursor-pointer max-w-[130px] sm:max-w-[180px] truncate"
                  title="Select College"
                >
                  <option value="all">All Colleges</option>
                  {accessibleColleges.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name || c.code}
                    </option>
                  ))}
                </select>
                <ChevronDown className="absolute right-1.5 top-2 sm:top-2.5 h-3 w-3 text-text-muted pointer-events-none" />
              </div>
            )}

            {/* Branch Filter Dropdown (Shifted to left side of date range for HOD) */}
            {isHod && accessibleBranches.length > 0 && (
              <div className="relative">
                <select
                  value={filters.branchId != null && filters.branchId !== "all" ? String(filters.branchId) : (accessibleBranches[0]?.id ? String(accessibleBranches[0].id) : "all")}
                  onChange={(e) => {
                    const val = e.target.value;
                    setFilters({
                      branchId: val === "all" ? "all" : Number(val),
                      section: "all",
                    });
                  }}
                  className="appearance-none h-7 sm:h-8 rounded-lg border border-border-strong bg-background pl-2 pr-6 text-[10.5px] sm:text-xs font-semibold text-text-main outline-none hover:bg-primary-light/60 transition-colors cursor-pointer max-w-[150px] sm:max-w-[210px] truncate"
                  title="Select Department / Branch"
                >
                  {accessibleBranches.map((b) => {
                    const course = masters?.courses?.find((c) => c.id === b.courseId);
                    const label = course ? `${b.name} (${course.code || course.name})` : b.name;
                    return (
                      <option key={b.id} value={b.id}>
                        {label}
                      </option>
                    );
                  })}
                </select>
                <ChevronDown className="absolute right-1.5 top-2 sm:top-2.5 h-3 w-3 text-text-muted pointer-events-none" />
              </div>
            )}

            {/* Single Date Picker */}
            <div className="flex items-center gap-1 sm:gap-1.5 px-2 sm:px-2.5 py-0.5 sm:py-1 rounded-lg border border-border-strong bg-background text-[10.5px] sm:text-xs font-semibold text-text-main shadow-2xs hover:bg-primary-light/60 transition-colors h-7 sm:h-8">
              <Calendar className="h-3 w-3 sm:h-3.5 sm:w-3.5 text-text-sub shrink-0" />
              <input
                type="date"
                value={filters.date || filters.startDate || ""}
                onChange={(e) => {
                  const newDate = e.target.value;
                  setFilters({ date: newDate, startDate: newDate, endDate: newDate });
                }}
                className="bg-transparent text-[10.5px] sm:text-xs font-semibold text-text-main outline-none cursor-pointer w-[108px] sm:w-[118px]"
                title="Select Date"
              />
            </div>
          </div>
        )}

        <div className="flex items-center gap-2 sm:gap-3 ml-auto sm:ml-0">
          {activeCount > 0 && (
            <div
              role="status"
              aria-label="Synchronizing academic data"
              className="hidden sm:flex items-center gap-1.5 rounded-full border border-info/30 bg-info-light px-2 sm:px-2.5 py-0.5 text-[11px] font-semibold text-info shadow-2xs"
            >
              <span className="h-2 w-2 rounded-full border-[1.5px] border-info border-t-transparent animate-spin shrink-0" />
              <span className="hidden sm:inline">Updating…</span>
            </div>
          )}

          <Link
            href="/settings/alerts"
            aria-label="Alerts"
            className="relative rounded-lg border border-border p-2 text-text-sub hover:bg-primary-light/60 hover:text-primary active:scale-95 transition-transform"
            title="Alerts"
          >
            <Bell className="h-4 w-4" />
          </Link>

          {/* User Profile Mini Badge rendering HRMS Photo */}
          {user?.name && (
            <button
              type="button"
              onClick={() => router.push("/staff/me")}
              className="group flex items-center gap-2 rounded-full p-0.5 focus:outline-hidden focus:ring-2 focus:ring-primary/40 hover:opacity-90 transition cursor-pointer"
              title={`View Profile & Faculty Dossier — ${user.name}`}
              aria-label="View Profile & Faculty Dossier"
            >
              <FacultyAvatar
                name={user.name}
                photo={user.profilePhoto}
                hrmsEmployeeId={user.hrmsEmployeeId}
                size="sm"
                className="ring-1 ring-border group-hover:ring-primary/50 transition cursor-pointer"
              />
            </button>
          )}
        </div>
      </div>
    </header>
  );
}
