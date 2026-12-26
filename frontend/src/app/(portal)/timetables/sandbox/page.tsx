import { TimetableSandboxView } from "@/features/timetables/TimetableSandboxView";

export const metadata = {
  title: "Timetable Sandbox | Campo Academic Portal",
  description:
    "Create and compare 2 or more timetables in an isolated sandbox without outer published timetable conflict validation.",
};

export default function TimetableSandboxPage() {
  return <TimetableSandboxView />;
}
