import { SubjectWiseAttendanceView } from "@/features/attendance-analytics/SubjectWiseAttendanceView";

export const metadata = {
  title: "Subject Wise Attendance | Campo Academic Portal",
  description:
    "View student attendance by subject names across custom date ranges, month-wise, and semester totals.",
};

export default function SubjectWiseAttendancePage() {
  return <SubjectWiseAttendanceView />;
}
