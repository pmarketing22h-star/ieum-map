"use client";

import { InterestStep } from "@/components/onboarding/InterestStep";

interface InterestsEditSheetProps {
  userId: string;
  nickname?: string | null;
  onCancel: () => void;
  onSaved: () => void | Promise<void>;
}

/**
 * Phase 5.4 — interest edit via complete_member_onboarding RPC only.
 * Cancel keeps previous selection (no write). Never forces nick re-onboarding.
 */
export function InterestsEditSheet({
  userId,
  nickname,
  onCancel,
  onSaved,
}: InterestsEditSheetProps) {
  return (
    <div
      className="profile-sheet"
      role="dialog"
      aria-modal="true"
      aria-labelledby="interests-edit-title"
    >
      <div className="profile-sheet__card profile-sheet__card--interests">
        <InterestStep
          userId={userId}
          nickname={nickname}
          mode="edit"
          onBack={onCancel}
          onCompleted={onSaved}
        />
      </div>
    </div>
  );
}
