/**
 * UI presentation catalog for Roles & Permissions.
 * Maps existing backend permission keys onto the live sidebar (NAV_GROUPS).
 * Does not invent keys or change authorization behavior.
 */

export type PermissionAccessKind = "read" | "write";

export type MatrixPermissionDef = {
  key: string;
  label: string;
  description: string;
  kind: PermissionAccessKind;
  /** Highlight high-impact actions in the UI only. */
  sensitive?: boolean;
};

export type MatrixModuleDef = {
  /** Sidebar group title from navigation.ts */
  group: string;
  /** Sidebar item label from navigation.ts */
  label: string;
  href: string;
  /** Name of the sidebar icon for rendering in RBAC UI */
  iconName?: string;
  /** Permissions that unlock this item in the sidebar navigation */
  sidebarUnlockPermissions?: string[];
  permissions: MatrixPermissionDef[];
  /**
   * When this nav item is unlocked by a permission owned primarily elsewhere,
   * explain the relationship (still lists the key so admins see coverage).
   */
  accessNote?: string;
};

/** Human labels / descriptions for every existing catalog key. */
export const PERMISSION_PRESENTATION: Record<
  string,
  Omit<MatrixPermissionDef, "kind" | "sensitive"> & {
    kind: PermissionAccessKind;
    sensitive?: boolean;
  }
> = {
  "dashboard.view": {
    key: "dashboard.view",
    label: "View Dashboard",
    description: "Opens the dashboard overview for your access scope.",
    kind: "read",
  },
  "pending_exceptions.view": {
    key: "pending_exceptions.view",
    label: "View Pending & Exceptions",
    description: "View pending items and operational exceptions.",
    kind: "read",
  },
  "reports.view": {
    key: "reports.view",
    label: "View Reports",
    description: "Access the operational reports hub.",
    kind: "read",
  },
  "alerts.view": {
    key: "alerts.view",
    label: "View Alerts",
    description: "Access operational alerts.",
    kind: "read",
  },
  "students.view": {
    key: "students.view",
    label: "View Students",
    description: "View student list and profiles. Also unlocks Class Teacher Assignment in the sidebar.",
    kind: "read",
  },
  "faculty.view": {
    key: "faculty.view",
    label: "View Staff & Faculty Directory",
    description: "View the Staff directory (/staff), staff profiles, and faculty department listings from HRMS-linked staff.",
    kind: "read",
  },
  "timetable.view": {
    key: "timetable.view",
    label: "View Timetable Planning",
    description: "View timetable plans, published schedules, and timing templates.",
    kind: "read",
  },
  "my_timetable.view": {
    key: "my_timetable.view",
    label: "View My Timetable",
    description: "View personal teaching timetable.",
    kind: "read",
  },
  "materials.view": {
    key: "materials.view",
    label: "View Study Materials",
    description: "Access the Study Materials page and view or download uploaded subject materials.",
    kind: "read",
  },
  "materials.upload": {
    key: "materials.upload",
    label: "Upload & Manage Study Materials",
    description: "Upload, manage, and delete course materials in S3 for assigned subjects and classes.",
    kind: "write",
  },
  "timetable.edit": {
    key: "timetable.edit",
    label: "Create / Edit Draft & Configure Timings",
    description:
      "Create and edit timetable drafts, run review, copy plans, and configure college timing templates.",
    kind: "write",
  },
  "timetable.publish": {
    key: "timetable.publish",
    label: "Publish Timetable",
    description: "Publish an approved timetable so it becomes live for attendance and workload.",
    kind: "write",
    sensitive: true,
  },
  "today_timetable.view": {
    key: "today_timetable.view",
    label: "View Today Timetable",
    description: "View daily schedules, calendar day variations, and change activities.",
    kind: "read",
  },
  "today_timetable.edit": {
    key: "today_timetable.edit",
    label: "Edit Today Timetable",
    description: "Change periods, faculty assignments, or subjects for today and upcoming dates.",
    kind: "write",
    sensitive: true,
  },
  "timetable_requests.view": {
    key: "timetable_requests.view",
    label: "View Time Table Requests",
    description: "View and track master timetable change requests and approval workflows.",
    kind: "read",
  },
  "timetable_requests.approve": {
    key: "timetable_requests.approve",
    label: "Approve Time Table Requests",
    description: "Approve or reject master timetable modification requests submitted by HODs.",
    kind: "write",
    sensitive: true,
  },
  "combined_timetable.view": {
    key: "combined_timetable.view",
    label: "View Combined Classes",
    description: "View combined class timetables, multi-branch schedules, and overview.",
    kind: "read",
  },
  "combined_timetable.edit": {
    key: "combined_timetable.edit",
    label: "Create / Edit Combined Timetables",
    description: "Create and edit combined timetable drafts across multiple branches.",
    kind: "write",
  },
  "combined_timetable.publish": {
    key: "combined_timetable.publish",
    label: "Publish Combined Timetables",
    description: "Publish combined timetables live to all merged branches and sections.",
    kind: "write",
    sensitive: true,
  },
  "attendance.view": {
    key: "attendance.view",
    label: "View Attendance Posting",
    description: "View attendance sessions and posting screens.",
    kind: "read",
  },
  "attendance_analytics.view": {
    key: "attendance_analytics.view",
    label: "View Student Attendance",
    description: "View student attendance and subject-wise reports.",
    kind: "read",
  },
  "attendance.post": {
    key: "attendance.post",
    label: "Post / Edit Attendance",
    description: "Mark and submit class attendance. Editing an already-posted session also requires this action.",
    kind: "write",
    sensitive: true,
  },
  "attendance_calendar.view": {
    key: "attendance_calendar.view",
    label: "View Attendance Calendar",
    description: "View the institute attendance calendar and declared holidays.",
    kind: "read",
  },
  "attendance_calendar.edit": {
    key: "attendance_calendar.edit",
    label: "Edit Holidays / Calendar",
    description: "Create and update institute holidays on the attendance calendar.",
    kind: "write",
    sensitive: true,
  },
  "workload.view": {
    key: "workload.view",
    label: "View Staff Workload",
    description: "View faculty workload summaries and period loads.",
    kind: "read",
  },
  "examinations.view": {
    key: "examinations.view",
    label: "View Examinations",
    description: "View examinations, subjects, scopes, and applications from EMS.",
    kind: "read",
  },
  "results.view": {
    key: "results.view",
    label: "View Results",
    description: "View examination results by exam or student roll number.",
    kind: "read",
  },
  "catalog.view": {
    key: "catalog.view",
    label: "View Curriculum & Subjects",
    description: "View academic masters, subjects, and curriculum catalog data.",
    kind: "read",
  },
  "settings.view": {
    key: "settings.view",
    label: "View Settings",
    description: "Open Settings and view configuration panels (excluding restricted edits).",
    kind: "read",
  },
  "settings.edit": {
    key: "settings.edit",
    label: "Edit Settings",
    description: "Change portal settings such as Faculty & Departments display groups.",
    kind: "write",
    sensitive: true,
  },
  "semester_dates.view": {
    key: "semester_dates.view",
    label: "View Semester Dates",
    description: "View academic semester start and end dates under Settings.",
    kind: "read",
  },
  "semester_dates.edit": {
    key: "semester_dates.edit",
    label: "Edit Semester Dates",
    description: "Update academic semester date windows under Settings.",
    kind: "write",
    sensitive: true,
  },
  "user_management.view": {
    key: "user_management.view",
    label: "View Users",
    description: "View Academic Portal users, assigned roles, and permission summaries.",
    kind: "read",
  },
  "user_management.manage_users": {
    key: "user_management.manage_users",
    label: "Manage Users",
    description:
      "Link HRMS users, assign roles and college/branch scope, and activate/deactivate users.",
    kind: "write",
    sensitive: true,
  },
  "roles.view": {
    key: "roles.view",
    label: "View Roles & Permissions",
    description: "View role definitions and the permission matrix.",
    kind: "read",
  },
  "roles.manage": {
    key: "roles.manage",
    label: "Manage Roles & Permissions",
    description: "Create, edit, and deactivate roles; assign permissions to roles.",
    kind: "write",
    sensitive: true,
  },
  "request.view": {
    key: "request.view",
    label: "View Requests",
    description: "View own requests and pending approvals.",
    kind: "read",
  },
  "request.create": {
    key: "request.create",
    label: "Create Requests",
    description: "Create and submit academic requests.",
    kind: "write",
  },
  "request.approve": {
    key: "request.approve",
    label: "Approve Requests",
    description: "Approve, reject, return, or escalate requests.",
    kind: "write",
    sensitive: true,
  },
  "request.workflow.manage": {
    key: "request.workflow.manage",
    label: "Manage Request Workflows",
    description: "Configure request types and approval workflows.",
    kind: "write",
    sensitive: true,
  },
  "mentoring.view": {
    key: "mentoring.view",
    label: "View Class Teacher Assignment",
    description: "View class teacher assignments, dashboard, mentees, and section overview within academic scope.",
    kind: "read",
  },
  "mentoring.manage": {
    key: "mentoring.manage",
    label: "Manage Class Teacher Scope",
    description: "View all students and sections in scope for class teacher assignment and mentoring.",
    kind: "read",
  },
  "mentoring.assign": {
    key: "mentoring.assign",
    label: "Assign Class Teachers",
    description: "Assign, change, or remove class teacher assignments for sections.",
    kind: "write",
  },
  "mentoring.intervene": {
    key: "mentoring.intervene",
    label: "Record Interventions",
    description: "Add intervention records to complaints.",
    kind: "write",
  },
  "mentoring.case_manage": {
    key: "mentoring.case_manage",
    label: "Manage Complaints",
    description: "Create, monitor, and resolve student complaints.",
    kind: "write",
    sensitive: true,
  },
  "mentoring.escalate": {
    key: "mentoring.escalate",
    label: "Escalate Complaints",
    description: "Escalate complaints for higher-level review.",
    kind: "write",
    sensitive: true,
  },
  "internal_marks.view": {
    key: "internal_marks.view",
    label: "View Internal Marks Entry",
    description: "View assigned subjects, student marks, and pending internal marks submissions.",
    kind: "read",
  },
  "internal_marks.edit": {
    key: "internal_marks.edit",
    label: "Edit & Submit Internal Marks",
    description: "Enter student internal marks, save drafts, resubmit returned marks, and process approvals.",
    kind: "write",
    sensitive: true,
  },
  "internal_marks_mgmt.view": {
    key: "internal_marks_mgmt.view",
    label: "View Internal Marks Management",
    description: "View subject hierarchy, internal marks access status, access rules, approval workflows, and audit logs.",
    kind: "read",
  },
  "internal_marks_mgmt.edit": {
    key: "internal_marks_mgmt.edit",
    label: "Edit Internal Marks Access & Configs",
    description: "Configure college/course/branch/faculty upload access rules, approval workflow levels, and system settings.",
    kind: "write",
    sensitive: true,
  },
};

/**
 * Sidebar-ordered matrix. Mirrors NAV_GROUPS labels/hrefs and groups.
 * Each module uses its own permission keys so access can be granted independently.
 */
export const PERMISSION_MATRIX_MODULES: MatrixModuleDef[] = [
  // 1. Overview
  {
    group: "Overview",
    label: "Dashboard",
    href: "/dashboard",
    iconName: "LayoutDashboard",
    sidebarUnlockPermissions: ["dashboard.view"],
    permissions: [asDef("dashboard.view")],
  },

  // 2. Academics
  {
    group: "Academics",
    label: "Students",
    href: "/students",
    iconName: "GraduationCap",
    sidebarUnlockPermissions: ["students.view"],
    permissions: [asDef("students.view")],
  },
  {
    group: "Academics",
    label: "Staff",
    href: "/staff",
    iconName: "Users",
    sidebarUnlockPermissions: ["faculty.view", "workload.view"],
    accessNote: "Unlocks the Staff directory (/staff) and staff profile details.",
    permissions: [asDef("faculty.view")],
  },
  {
    group: "Academics",
    label: "My Timetable",
    href: "/my-timetable",
    iconName: "CalendarCheck",
    sidebarUnlockPermissions: ["my_timetable.view"],
    permissions: [asDef("my_timetable.view")],
  },
  {
    group: "Academics",
    label: "Study Materials",
    href: "/materials",
    iconName: "FolderUp",
    sidebarUnlockPermissions: ["materials.view", "materials.upload"],
    permissions: [asDef("materials.view"), asDef("materials.upload")],
  },
  {
    group: "Academics",
    label: "Master Timetable",
    href: "/timetables",
    iconName: "CalendarDays",
    sidebarUnlockPermissions: ["timetable.view"],
    permissions: [asDef("timetable.view"), asDef("timetable.edit"), asDef("timetable.publish")],
  },
  {
    group: "Academics",
    label: "Combined Classes",
    href: "/timetables/combined",
    iconName: "GitMerge",
    sidebarUnlockPermissions: ["combined_timetable.view"],
    permissions: [
      asDef("combined_timetable.view"),
      asDef("combined_timetable.edit"),
      asDef("combined_timetable.publish"),
    ],
  },
  {
    group: "Academics",
    label: "Timetable Sandbox",
    href: "/timetables/sandbox",
    iconName: "FlaskConical",
    sidebarUnlockPermissions: ["timetable.view", "combined_timetable.view"],
    accessNote: "Isolated sandbox to create and compare 2+ timetables without outer conflict validation.",
    permissions: [asDef("timetable.view"), asDef("timetable.edit"), asDef("timetable.publish")],
  },
  {
    group: "Academics",
    label: "Today Timetable",
    href: "/today-timetable",
    iconName: "CalendarCheck",
    sidebarUnlockPermissions: ["today_timetable.view", "timetable.view"],
    permissions: [asDef("today_timetable.view"), asDef("today_timetable.edit")],
  },
  {
    group: "Academics",
    label: "Today Staff Workloads",
    href: "/today-staff",
    iconName: "Users",
    sidebarUnlockPermissions: ["today_timetable.view", "timetable.view", "faculty.view", "workload.view"],
    accessNote: "View daily staff workloads, exam-free slots, slot adjustments, and assign invigilation.",
    permissions: [
      asDef("today_timetable.view"),
      asDef("today_timetable.edit"),
      asDef("workload.view"),
    ],
  },
  {
    group: "Academics",
    label: "Staff Workload",
    href: "/staff-workload",
    iconName: "Briefcase",
    sidebarUnlockPermissions: ["workload.view"],
    permissions: [asDef("workload.view")],
  },
  {
    group: "Academics",
    label: "Class Teacher Assignment",
    href: "/class-teacher-assignment",
    iconName: "UserCheck",
    sidebarUnlockPermissions: ["timetable.view", "mentoring.view", "students.view"],
    accessNote: "Unlocks Class Teacher Assignment and section management under Academics.",
    permissions: [
      asDef("mentoring.view"),
      asDef("mentoring.manage"),
      asDef("mentoring.assign"),
      asDef("mentoring.intervene"),
      asDef("mentoring.case_manage"),
      asDef("mentoring.escalate"),
    ],
  },
  {
    group: "Academics",
    label: "Attendance Posting",
    href: "/attendance-posting",
    iconName: "ClipboardCheck",
    sidebarUnlockPermissions: ["attendance.view", "attendance.post"],
    permissions: [asDef("attendance.view"), asDef("attendance.post")],
  },
  {
    group: "Academics",
    label: "Student Attendance",
    href: "/attendance-analytics",
    iconName: "LineChart",
    sidebarUnlockPermissions: ["attendance_analytics.view", "attendance.view"],
    permissions: [asDef("attendance_analytics.view")],
  },
  {
    group: "Academics",
    label: "Subject Wise Attendance",
    href: "/attendance-analytics/subject-wise",
    iconName: "BookOpen",
    sidebarUnlockPermissions: ["attendance_analytics.view", "attendance.view"],
    permissions: [asDef("attendance_analytics.view")],
  },

  // 3. Requests
  {
    group: "Requests",
    label: "My Requests",
    href: "/requests",
    iconName: "Inbox",
    sidebarUnlockPermissions: ["request.view"],
    permissions: [asDef("request.view"), asDef("request.create")],
  },
  {
    group: "Requests",
    label: "Pending Requests & Approvals",
    href: "/requests/pending",
    iconName: "Clock3",
    sidebarUnlockPermissions: ["request.approve", "request.view"],
    permissions: [asDef("request.view"), asDef("request.approve")],
  },
  {
    group: "Requests",
    label: "Time Table Requests",
    href: "/timetable-requests",
    iconName: "CalendarCheck",
    sidebarUnlockPermissions: ["timetable_requests.view", "timetable.view", "request.approve"],
    permissions: [
      asDef("timetable_requests.view"),
      asDef("timetable_requests.approve"),
    ],
  },

  // 4. Examinations
  {
    group: "Examinations",
    label: "Examinations",
    href: "/examinations",
    iconName: "Layers3",
    sidebarUnlockPermissions: ["examinations.view"],
    permissions: [asDef("examinations.view")],
  },
  {
    group: "Examinations",
    label: "Internal Marks Management",
    href: "/internal-marks-management",
    iconName: "FileBarChart2",
    sidebarUnlockPermissions: ["internal_marks_mgmt.view", "internal_marks_mgmt.edit"],
    permissions: [asDef("internal_marks_mgmt.view"), asDef("internal_marks_mgmt.edit")],
  },
  {
    group: "Examinations",
    label: "Internal Marks",
    href: "/internal-marks",
    iconName: "ClipboardCheck",
    sidebarUnlockPermissions: ["internal_marks.view", "internal_marks.edit"],
    permissions: [asDef("internal_marks.view"), asDef("internal_marks.edit")],
  },
  {
    group: "Examinations",
    label: "Results",
    href: "/results",
    iconName: "Gauge",
    sidebarUnlockPermissions: ["results.view"],
    permissions: [asDef("results.view")],
  },

  // 5. Reports
  {
    group: "Reports",
    label: "Reports Hub & Analytics",
    href: "/reports",
    iconName: "FileBarChart2",
    sidebarUnlockPermissions: ["reports.view"],
    accessNote: "Unlocks reports navigation including Timetables, Staff Reports, Subject Analytics, and Student Reports.",
    permissions: [asDef("reports.view")],
  },


  // 7. Operations
  {
    group: "Operations",
    label: "Pending & Exceptions",
    href: "/pending-exceptions",
    iconName: "AlertTriangle",
    sidebarUnlockPermissions: ["pending_exceptions.view"],
    permissions: [asDef("pending_exceptions.view")],
  },
  {
    group: "Operations",
    label: "Alerts",
    href: "/alerts",
    iconName: "Bell",
    sidebarUnlockPermissions: ["alerts.view"],
    permissions: [asDef("alerts.view")],
  },

  // 8. System
  {
    group: "System",
    label: "Attendance Calendar",
    href: "/attendance-calendar",
    iconName: "CalendarRange",
    sidebarUnlockPermissions: ["attendance_calendar.view"],
    permissions: [asDef("attendance_calendar.view"), asDef("attendance_calendar.edit")],
  },
  {
    group: "System",
    label: "Faculty & Departments",
    href: "/faculty-departments",
    iconName: "Users",
    sidebarUnlockPermissions: ["faculty.view"],
    permissions: [asDef("faculty.view")],
  },
  {
    group: "System",
    label: "Curriculum & Subjects",
    href: "/curriculum-subjects",
    iconName: "BookOpen",
    sidebarUnlockPermissions: ["catalog.view"],
    permissions: [asDef("catalog.view")],
  },
  {
    group: "System",
    label: "User Management",
    href: "/user-management",
    iconName: "UserCog",
    sidebarUnlockPermissions: ["user_management.view", "user_management.manage_users"],
    permissions: [asDef("user_management.view"), asDef("user_management.manage_users")],
  },
  {
    group: "System",
    label: "Roles & Permissions",
    href: "/settings/roles",
    iconName: "ShieldAlert",
    sidebarUnlockPermissions: ["roles.view", "roles.manage"],
    permissions: [asDef("roles.view"), asDef("roles.manage")],
  },
  {
    group: "System",
    label: "Settings",
    href: "/settings",
    iconName: "Settings",
    sidebarUnlockPermissions: ["settings.view"],
    permissions: [
      asDef("settings.view"),
      asDef("settings.edit"),
      asDef("semester_dates.view"),
      asDef("semester_dates.edit"),
    ],
  },
  {
    group: "System",
    label: "Request Workflows",
    href: "/settings/request-workflows",
    iconName: "GitMerge",
    sidebarUnlockPermissions: ["request.workflow.manage"],
    permissions: [asDef("request.workflow.manage")],
  },
];

function asDef(key: string): MatrixPermissionDef {
  const meta = PERMISSION_PRESENTATION[key];
  if (!meta) {
    return {
      key,
      label: key,
      description: "Application permission",
      kind: key.endsWith(".view") ? "read" : "write",
    };
  }
  return {
    key: meta.key,
    label: meta.label,
    description: meta.description,
    kind: meta.kind,
    sensitive: meta.sensitive,
  };
}

/** Every known catalog key that must appear somewhere in the matrix. */
export function allMatrixPermissionKeys(): string[] {
  return Object.keys(PERMISSION_PRESENTATION);
}

export function summarizeRoleAccess(enabledKeys: Set<string> | string[]) {
  const enabled = enabledKeys instanceof Set ? enabledKeys : new Set(enabledKeys);
  let modulesWithAccess = 0;
  let read = 0;
  let write = 0;
  const counted = new Set<string>();

  for (const mod of PERMISSION_MATRIX_MODULES) {
    const keys = mod.permissions.map((p) => p.key);
    if (keys.some((k) => enabled.has(k))) modulesWithAccess += 1;
  }

  for (const meta of Object.values(PERMISSION_PRESENTATION)) {
    if (!enabled.has(meta.key) || counted.has(meta.key)) continue;
    counted.add(meta.key);
    if (meta.kind === "read") read += 1;
    else write += 1;
  }

  return { modulesWithAccess, read, write };
}

export function moduleAccessState(
  mod: MatrixModuleDef,
  enabled: Set<string>,
): "none" | "view" | "manage" | "partial" {
  const reads = mod.permissions.filter((p) => p.kind === "read").map((p) => p.key);
  const writes = mod.permissions.filter((p) => p.kind === "write").map((p) => p.key);
  const allReads = reads.length === 0 || reads.every((k) => enabled.has(k));
  const anyRead = reads.some((k) => enabled.has(k));
  const allWrites = writes.length > 0 && writes.every((k) => enabled.has(k));
  const anyWrite = writes.some((k) => enabled.has(k));
  const any = anyRead || anyWrite;

  if (!any) return "none";
  if (writes.length === 0) {
    return allReads ? "view" : "partial";
  }
  if (allReads && allWrites) return "manage";
  if (allReads && !anyWrite) return "view";
  return "partial";
}
