"use client";

import { useRouter } from "next/navigation";
import { useAuth } from "@/components/auth/AuthProvider";
import { SelfProfileModal } from "@/components/layout/Sidebar";
import { InlineLoader } from "@/components/ui/InlineLoader";
import { StaffProfileModal } from "./StaffProfileModal";

type Props = {
  identifier: string;
  initialDate?: string;
};

export function StaffProfileDetailView({ identifier, initialDate }: Props) {
  const router = useRouter();
  const { user, loading, refresh } = useAuth();

  const handleClose = () => {
    if (typeof window !== "undefined" && window.history.length > 1) {
      router.back();
    } else {
      router.push(initialDate ? `/staff?date=${initialDate}` : "/staff");
    }
  };

  if (identifier === "me" && loading) {
    return (
      <div className="flex min-h-[360px] flex-col items-center justify-center rounded-2xl border border-slate-200 bg-white p-10 shadow-xs">
        <InlineLoader />
        <p className="mt-2 text-xs font-medium text-slate-500">Loading your profile...</p>
      </div>
    );
  }

  if (identifier === "me" && user && !user.hrmsEmployeeId) {
    return (
      <div className="w-full">
        <SelfProfileModal
          userId={user.id}
          inline={true}
          onClose={handleClose}
          onSaved={async () => {
            await refresh();
          }}
        />
      </div>
    );
  }

  const effectiveIdentifier =
    identifier === "me" && user?.hrmsEmployeeId ? user.hrmsEmployeeId : identifier;

  return (
    <div className="w-full">
      <StaffProfileModal
        identifier={effectiveIdentifier}
        isOpen={true}
        inline={true}
        onClose={handleClose}
        selectedDate={initialDate}
      />
    </div>
  );
}
