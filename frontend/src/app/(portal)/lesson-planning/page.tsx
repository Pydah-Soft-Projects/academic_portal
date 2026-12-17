import { LessonPlanningView } from "@/features/lesson-planning/LessonPlanningView";

export const metadata = {
  title: "Lesson Planning | Academic Portal",
  description: "Create and manage unit-wise and experiment-wise lesson plans for assigned subjects.",
};

export default function LessonPlanningPage() {
  return <LessonPlanningView />;
}
