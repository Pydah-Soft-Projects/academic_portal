"use client";

import Link from "next/link";
import { PageHeader } from "@/components/ui/PageHeader";
import { Card } from "@/components/ui/Card";
import { useAuth } from "@/components/auth/AuthProvider";

type SettingsSection = {
  title: string;
  description: string;
  href?: string;
  /** User needs any one of these permissions to see the card. */
  permissions?: string[];
};

const sections: SettingsSection[] = [
  {
    title: "User Management",
    description: "Create portal users, link HRMS staff, assign roles, and set college/branch scope.",
    href: "/settings/user-management",
    permissions: ["user_management.view", "user_management.manage_users"],
  },
  {
    title: "Roles & Permissions",
    description: "Manage role definitions and the permission matrix for Academic Portal access.",
    href: "/settings/roles",
    permissions: ["roles.view", "roles.manage"],
  },
  {
    title: "Attendance Percentage Setup & Thresholds",
    description: "Configure dynamic percentage setups for semester exam eligibility (≥75%), condonation range, and detention limits.",
    href: "/settings/attendance-thresholds",
    permissions: ["settings.view", "settings.edit", "attendance.view", "attendance.edit"],
  },
  {
    title: "Attendance Calendar",
    description: "Configure working days, institutional holidays, events, and monthly attendance calendar schedules.",
    href: "/settings/attendance-calendar",
    permissions: ["attendance_calendar.view", "settings.view"],
  },
  {
    title: "Faculty & Departments",
    description: "Browse departments, division mappings, and HRMS-linked faculty profiles across colleges.",
    href: "/settings/faculty-departments",
    permissions: ["settings.view", "faculty.view"],
  },
  {
    title: "Curriculum & Subjects",
    description: "Inspect regulation-wise subject mappings, credits, and curriculum structure.",
    href: "/settings/curriculum-subjects",
    permissions: ["settings.view", "catalog.view"],
  },
  {
    title: "Semester Dates",
    description: "View and update academic start / end dates from Student Database.",
    href: "/settings/semester-dates",
    permissions: ["settings.view", "semester_dates.view", "semester_dates.edit"],
  },
  {
    title: "Faculty & Departments Display",
    description: "Enable which HRMS employee groups appear on Faculty & Departments.",
    href: "/settings/faculty-display",
    permissions: ["settings.view", "settings.edit"],
  },
  {
    title: "Timetable Course Exclusions",
    description: "Exclude specific degree courses across colleges from timetable configuration and scheduling.",
    href: "/settings/course-exclusions",
    permissions: ["settings.view", "settings.edit", "timetables.manage", "timetables.edit"],
  },
  {
    title: "Request Workflows",
    description: "Configure request types and dynamic approval hierarchies.",
    href: "/settings/request-workflows",
    permissions: ["request.workflow.manage"],
  },
  {
    title: "Workload Thresholds",
    description: "Minimum / maximum teaching periods and hours per week for staff workload status.",
    href: "/settings/workload-thresholds",
    permissions: ["settings.view", "settings.edit"],
  },
  {
    title: "Mentoring Complaint Types",
    description: "Manage the dynamic list of complaint/risk types for student mentoring.",
    href: "/settings/complaint-types",
    permissions: ["settings.view", "settings.edit"],
  },
  {
    title: "Academic Feedback Forms",
    description: "Configure student academic feedback forms, questions, rating scales, and activation periods.",
    href: "/settings/feedback-forms",
    permissions: ["settings.view", "settings.edit"],
  },
  {
    title: "Pending & Exceptions",
    description: "Review pending attendance postings, unconfigured sections, and operational exceptions.",
    href: "/settings/pending-exceptions",
    permissions: ["pending_exceptions.view"],
  },
  {
    title: "Alerts",
    description: "Inspect operational notifications and signals across attendance, timetable, and mentoring.",
    href: "/settings/alerts",
    permissions: ["alerts.view"],
  },
  {
    title: "Academic Configuration",
    description: "College-wide academic defaults (coming soon).",
    permissions: ["settings.view"],
  },
  {
    title: "Integration Status",
    description: "HRMS and database connection health (coming soon).",
    permissions: ["settings.view"],
  },
];

export function SettingsView() {
  const { hasAnyPermission } = useAuth();
  const visibleSections = sections.filter(
    (section) =>
      !section.permissions?.length || hasAnyPermission(...section.permissions),
  );

  return (
    <div>
      <PageHeader
        title="Settings, Roles & Access Control"
        description="Portal configuration, role permissions, thresholds, and integration health."
      />
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {visibleSections.map((section) =>
          section.href ? (
            <Link key={section.title} href={section.href} className="block">
              <Card className="h-full transition-colors hover:border-navy-700/40">
                <h3 className="font-semibold text-navy-900">{section.title}</h3>
                <p className="mt-1 text-sm text-slate-500">{section.description}</p>
              </Card>
            </Link>
          ) : (
            <Card key={section.title} className="h-full opacity-80">
              <h3 className="font-semibold text-navy-900">{section.title}</h3>
              <p className="mt-1 text-sm text-slate-500">{section.description}</p>
            </Card>
          ),
        )}
      </div>
      <p className="mt-4 text-sm text-slate-500">
        College timing schedules are managed from{" "}
        <Link href="/timetables" className="text-navy-800 hover:underline">
          Timetable Planning → Edit Timings
        </Link>
        .
      </p>
    </div>
  );
}
