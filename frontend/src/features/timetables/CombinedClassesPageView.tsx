"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { GitMerge, Layers } from "lucide-react";
import { CombinedTimetableCreationView } from "@/features/timetables/CombinedTimetableCreationView";
import { CombineSubjectsView } from "@/features/timetables/CombineSubjectsView";
import { cn } from "@/lib/cn";

export function CombinedClassesPageView() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const activeTab = searchParams.get("tab") === "subjects" ? "subjects" : "classes";

  const switchTab = (tab: "classes" | "subjects") => {
    const params = new URLSearchParams(searchParams.toString());
    if (tab === "classes") {
      params.delete("tab");
    } else {
      params.set("tab", "subjects");
    }
    const qs = params.toString();
    router.replace(qs ? `/timetables/combined?${qs}` : "/timetables/combined");
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-3">
        <div className="inline-flex rounded-xl border border-border bg-surface-subtle p-1">
          <button
            type="button"
            onClick={() => switchTab("classes")}
            className={cn(
              "inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-bold transition cursor-pointer",
              activeTab === "classes"
                ? "bg-primary text-white shadow-xs"
                : "text-text-secondary hover:text-text-primary",
            )}
          >
            <GitMerge className="h-3.5 w-3.5" />
            Combined Time Table
          </button>
          <button
            type="button"
            onClick={() => switchTab("subjects")}
            className={cn(
              "inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-bold transition cursor-pointer",
              activeTab === "subjects"
                ? "bg-primary text-white shadow-xs"
                : "text-text-secondary hover:text-text-primary",
            )}
          >
            <Layers className="h-3.5 w-3.5" />
            Combine Subjects
          </button>
        </div>
      </div>

      {activeTab === "classes" ? (
        <CombinedTimetableCreationView />
      ) : (
        <CombineSubjectsView />
      )}
    </div>
  );
}
