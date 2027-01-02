import {
  AlertTriangle,
  Award,
  BookOpen,
  CalendarCheck,
  CalendarDays,
  ClipboardCheck,
  FileBarChart2,
  FileText,
  Gauge,
  GraduationCap,
  Inbox,
  LayoutDashboard,
  Settings,
  Users,
  Briefcase,
  LineChart,
  Layers3,
  Clock3,
  ArrowLeftRight,
  GitMerge,
  UserCheck,
  MessageSquare,
  FileSpreadsheet,
  FlaskConical,
  FolderUp,
  ListChecks,
} from "lucide-react";

export type NavItem = {
  label: string;
  href: string;
  icon: typeof LayoutDashboard;
  /** Any of these permissions unlocks the nav item (UX only). */
  permissions?: string[];
};

export type NavGroup = {
  title: string;
  icon: typeof LayoutDashboard;
  items: NavItem[];
};

export const NAV_GROUPS: NavGroup[] = [
  {
    title: "Overview",
    icon: LayoutDashboard,
    items: [
      {
        label: "Dashboard",
        href: "/dashboard",
        icon: LayoutDashboard,
        permissions: ["dashboard.view"],
      },
    ],
  },
  {
    title: "Students &   Staff",
    icon: Users,
    items: [
      {
        label: "Students",
        href: "/students",
        icon: GraduationCap,
        permissions: ["students.view"],
      },
      {
        label: "Staff",
        href: "/staff",
        icon: Users,
        permissions: ["faculty.view", "workload.view"],
      },
      {
        label: "Staff Workload",
        href: "/staff-workload",
        icon: Briefcase,
        permissions: ["workload.view"],
      },
      {
        label: "Class Teacher Assignment",
        href: "/class-teacher-assignment",
        icon: UserCheck,
        permissions: ["timetable.view", "timetable.edit", "workload.view"],
      },
    ],
  },
  {
    title: "Subjects & Materials",
    icon: BookOpen,
    items: [
      {
        label: "My Subjects",
        href: "/my-subjects",
        icon: BookOpen,
        permissions: ["dashboard.view", "my_timetable.view", "attendance.view"],
      },
      {
        label: "Study Materials",
        href: "/materials",
        icon: FolderUp,
        permissions: ["materials.view", "materials.upload"],
      },
      {
        label: "Lesson Planning",
        href: "/lesson-planning",
        icon: ListChecks,
        permissions: [
          "lesson_plan.view",
          "lesson_plan.edit",
          "my_timetable.view",
          "dashboard.view",
          "timetable.view",
          "combined_timetable.view",
          "faculty.view",
          "workload.view",
          "reports.view",
          "settings.view",
          "attendance_analytics.view",
        ],
      },
      {
        label: "My Achievements",
        href: "/achievements",
        icon: Award,
        permissions: ["dashboard.view", "faculty.view", "my_timetable.view", "workload.view"],
      },
    ],
  },
  {
    title: "Timetables",
    icon: CalendarDays,
    items: [
      {
        label: "My Timetable",
        href: "/my-timetable",
        icon: CalendarCheck,
        permissions: ["my_timetable.view"],
      },
      {
        label: "Master Timetable",
        href: "/timetables",
        icon: CalendarDays,
        permissions: ["timetable.view"],
      },
      {
        label: "Combined Time Table",
        href: "/timetables/combined",
        icon: GitMerge,
        permissions: ["combined_timetable.view"],
      },
      {
        label: "Timetable Sandbox",
        href: "/timetables/sandbox",
        icon: FlaskConical,
        permissions: ["timetable.view", "combined_timetable.view"],
      },
      {
        label: "Today Timetable",
        href: "/today-timetable",
        icon: CalendarCheck,
        permissions: ["today_timetable.view", "timetable.view"],
      },
      {
        label: "Today Staff Workloads",
        href: "/today-staff",
        icon: Users,
        permissions: ["today_timetable.view", "timetable.view", "faculty.view", "workload.view"],
      },
      {
        label: "Academic Planning",
        href: "/academic-planning",
        icon: CalendarDays,
        permissions: ["attendance_calendar.view", "semester_dates.view"],
      },
      {
        label: "Department Events",
        href: "/department-events",
        icon: CalendarDays,
        permissions: [
          "dashboard.view",
          "timetable.view",
          "my_timetable.view",
          "attendance_calendar.view",
          "faculty.view",
          "lesson_plan.view",
        ],
      },
    ],
  },
  {
    title: "Attendance",
    icon: ClipboardCheck,
    items: [
      {
        label: "Attendance Posting",
        href: "/attendance-posting",
        icon: ClipboardCheck,
        permissions: ["attendance.view", "attendance.post"],
      },
      {
        label: "Student Attendance",
        href: "/attendance-analytics",
        icon: LineChart,
        permissions: ["attendance_analytics.view", "attendance.view"],
      },
      {
        label: "Subject Wise Attendance",
        href: "/attendance-analytics/subject-wise",
        icon: BookOpen,
        permissions: ["attendance_analytics.view", "attendance.view"],
      },
      {
        label: "Subject Attendance Register",
        href: "/subject-attendance",
        icon: FileSpreadsheet,
        permissions: ["attendance.view", "attendance.post", "students.view", "dashboard.view"],
      },
    ],
  },
  {
    title: "Requests",
    icon: Inbox,
    items: [
      {
        label: "My Requests",
        href: "/requests",
        icon: Inbox,
        permissions: ["request.view"],
      },
      {
        label: "Pending Requests",
        href: "/requests/pending",
        icon: Clock3,
        permissions: ["request.approve"],
      },
      {
        label: "Time Table Requests",
        href: "/timetable-requests",
        icon: CalendarCheck,
        permissions: ["timetable_requests.view", "timetable.view", "request.approve"],
      },
    ],
  },
  {
    title: "Examinations",
    icon: Layers3,
    items: [
      {
        label: "Examinations",
        href: "/examinations",
        icon: Layers3,
        permissions: ["examinations.view"],
      },
      {
        label: "Internal Marks Mgmt",
        href: "/internal-marks-management",
        icon: FileBarChart2,
        permissions: ["internal_marks_mgmt.view", "internal_marks_mgmt.edit"],
      },
      {
        label: "Internal Marks",
        href: "/internal-marks",
        icon: ClipboardCheck,
        permissions: ["internal_marks.view", "internal_marks.edit"],
      },
      {
        label: "Results",
        href: "/results",
        icon: Gauge,
        permissions: ["results.view"],
      },
    ],
  },
  {
    title: "Reports",
    icon: FileBarChart2,
    items: [
      {
        label: "Master vs Changed Timetable",
        href: "/reports?tab=master-vs-changed",
        icon: ArrowLeftRight,
        permissions: ["today_timetable.view", "timetable.view", "reports.view"],
      },
      {
        label: "Subject Analytics",
        href: "/reports?tab=subject-analytics",
        icon: BookOpen,
        permissions: ["today_timetable.view", "timetable.view", "reports.view"],
      },
      {
        label: "Staff Reports",
        href: "/reports?tab=staff-analytics",
        icon: Users,
        permissions: ["today_timetable.view", "workload.view", "reports.view"],
      },
      {
        label: "Change Audit Log",
        href: "/reports?tab=change-audit",
        icon: AlertTriangle,
        permissions: ["today_timetable.view", "timetable.view", "reports.view"],
      },
      {
        label: "Department Timetables",
        href: "/reports?tab=department-timetables",
        icon: CalendarDays,
        permissions: ["timetable.view", "reports.view"],
      },
      {
        label: "Staff Timetable Reports",
        href: "/reports?tab=staff-timetables",
        icon: Briefcase,
        permissions: ["workload.view", "reports.view"],
      },
      {
        label: "Student Analytics Reports",
        href: "/reports?tab=student-analytics",
        icon: LineChart,
        permissions: ["attendance_analytics.view", "reports.view"],
      },
      {
        label: "Feedback Application Reports",
        href: "/reports?tab=feedback-reports",
        icon: MessageSquare,
        permissions: ["reports.view", "settings.view", "today_timetable.view"],
      },
      {
        label: "Sandbox Reports",
        href: "/reports?tab=sandbox-reports",
        icon: FileText,
        permissions: ["timetable.view", "combined_timetable.view", "reports.view"],
      },
    ],
  },
  {
    title: "System",
    icon: Settings,
    items: [
      {
        label: "Settings",
        href: "/settings",
        icon: Settings,
        permissions: [
          "settings.view",
          "settings.edit",
          "user_management.manage_users",
          "roles.view",
          "roles.manage",
          "faculty.view",
          "request.workflow.manage",
          "pending_exceptions.view",
          "alerts.view",
        ],
      },
    ],
  },
  {
    title: "Account",
    icon: UserCheck,
    items: [
      {
        label: "My Profile",
        href: "/staff/me",
        icon: UserCheck,
        permissions: ["dashboard.view", "my_timetable.view"],
      },
    ],
  },
];

/** Sidebar routes shown to teaching staff without institute-wide admin permissions. */
export const TEACHING_STAFF_NAV_HREFS = new Set([
  "/dashboard",
  "/staff",
  "/my-subjects",
  "/materials",
  "/lesson-planning",
  "/my-timetable",
  "/attendance-posting",
  "/subject-attendance",
  "/internal-marks",
  "/requests",
  "/timetable-requests",
  "/mentoring-risks",
  "/staff/me",
]);

/** Sidebar routes hidden for global super admin (institute oversight only). */
export const SUPER_ADMIN_HIDDEN_NAV_HREFS = new Set([
  "/my-timetable",
  "/attendance-posting",
  "/my-subjects",
  "/materials",
  "/achievements",
]);

/** Resolve the most specific nav item for a pathname (longest href wins). */
export function navItemForPath(pathname: string): NavItem | null {
  let best: NavItem | null = null;
  for (const group of NAV_GROUPS) {
    for (const item of group.items) {
      const itemBase = item.href.split("?")[0];
      if (pathname === itemBase || pathname.startsWith(`${itemBase}/`)) {
        if (!best || itemBase.length > best.href.split("?")[0].length) {
          best = item;
        }
      }
    }
  }
  return best;
}

export type BreadcrumbSegment = { label: string; href?: string };

export function navLabelForItem(item: NavItem, options?: { superAdminUser?: boolean }) {
  if (options?.superAdminUser && item.href === "/requests") {
    return "All Requests";
  }
  return item.label;
}

export function breadcrumbsForPath(
  pathname: string,
  searchParams?: { get: (key: string) => string | null } | null,
): BreadcrumbSegment[] {
  if (pathname === "/reports") {
    const tab = searchParams?.get("tab") || "master-vs-changed";
    for (const group of NAV_GROUPS) {
      for (const item of group.items) {
        if (item.href === `/reports?tab=${tab}`) {
          return [{ label: "Reports", href: "/reports" }, { label: item.label }];
        }
      }
    }
    return [{ label: "Reports", href: "/reports" }, { label: "Master vs Changed Timetable" }];
  }

  if (pathname.startsWith("/requests")) {
    const segments: BreadcrumbSegment[] = [{ label: "Requests", href: "/requests" }];
    if (pathname === "/requests") return segments;

    if (pathname === "/requests/pending") {
      segments.push({ label: "Pending Requests" });
      return segments;
    }
    if (pathname === "/requests/new") {
      segments.push({ label: "Create request" });
      return segments;
    }
    if (/^\/requests\/\d+/.test(pathname)) {
      segments.push({ label: "Request details" });
      return segments;
    }

    const current = navItemForPath(pathname);
    if (current && current.href !== "/requests") {
      segments.push({ label: current.label, href: current.href });
    }
    return segments;
  }

  if (pathname.startsWith("/timetable-requests")) {
    return [{ label: "Requests", href: "/requests" }, { label: "Time Table Requests" }];
  }

  if (pathname.startsWith("/settings")) {
    const segments: BreadcrumbSegment[] = [{ label: "Settings", href: "/settings" }];
    if (pathname === "/settings") return segments;

    const SETTINGS_LABELS: Record<string, string> = {
      "/settings/course-exclusions": "Timetable Course Exclusions",
      "/settings/roles": "Roles & Permissions",
      "/settings/user-management": "User Management",
      "/settings/faculty-departments": "Faculty & Departments",
      "/settings/curriculum-subjects": "Curriculum & Subjects",
      "/settings/semester-dates": "Semester Dates",
      "/settings/faculty-display": "Faculty & Departments Display",
      "/settings/attendance-calendar": "Attendance Calendar",
      "/settings/request-workflows": "Request Workflows",
      "/settings/workload-thresholds": "Workload Thresholds",
      "/settings/complaint-types": "Mentoring Complaint Types",
      "/settings/feedback-forms": "Academic Feedback Forms",
      "/settings/attendance-thresholds": "Attendance Percentage Setup & Thresholds",
      "/settings/pending-exceptions": "Pending & Exceptions",
      "/settings/alerts": "Alerts",
    };

    const label = SETTINGS_LABELS[pathname] || pathname.split("/").pop()?.replace(/-/g, " ");
    if (label) {
      segments.push({ label });
    }
    return segments;
  }

  const current = navItemForPath(pathname);
  return [{ label: current?.label ?? "Academic Portal" }];
}

export function filterNavGroups(
  groups: NavGroup[],
  hasAnyPermission: (...permissions: string[]) => boolean,
  options?: { teachingStaffOnly?: boolean; superAdminUser?: boolean },
): NavGroup[] {
  return groups
    .map((group) => ({
      ...group,
      items: group.items.filter((item) => {
        if (options?.superAdminUser && SUPER_ADMIN_HIDDEN_NAV_HREFS.has(item.href)) {
          return false;
        }
        if (options?.teachingStaffOnly && !TEACHING_STAFF_NAV_HREFS.has(item.href)) {
          return false;
        }
        if (!item.permissions?.length) return true;
        return hasAnyPermission(...item.permissions);
      }),
    }))
    .filter((group) => group.items.length > 0);
}
