import { SandboxReportsView } from "@/features/reports/SandboxReportsView";

export const metadata = {
  title: "Sandbox Timetable Reports | Campo Academic Portal",
  description:
    "View audit history of who created, modified, and published sandbox timetables to Master Timetables.",
};

export default function SandboxReportsPage() {
  return <SandboxReportsView />;
}
