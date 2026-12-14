"use client";

import { useState, type FormEvent } from "react";
import type { User } from "@supabase/supabase-js";
import { PixelAvatarEditor } from "@/components/avatar/PixelAvatarEditor";
import { saveMemberAvatar, type MemberProfileStub } from "@/lib/auth/profile";
import {
  DEFAULT_PIXEL_AVATAR,
  type PixelAvatarConfig,
} from "@/lib/avatar/types";

interface WardrobeEditPanelProps {
  user: User;
  profile: MemberProfileStub;
  onCancel: () => void;
  onSaved: (profile: MemberProfileStub) => void | Promise<void>;
}

/** 옷장 — avatar only (Phase 5.4.1). */
export function WardrobeEditPanel({
  user,
  profile,
  onCancel,
  onSaved,
}: WardrobeEditPanelProps) {
  const [avatar, setAvatar] = useState<PixelAvatarConfig>(
    profile.avatar ?? DEFAULT_PIXEL_AVATAR,
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const result = await saveMemberAvatar(user, avatar);
      if (!result.ok || !result.profile?.persistedToDb) {
        setError(result.reason ?? "저장에 실패했어요.");
        return;
      }
      await onSaved(result.profile);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      className="my-room-panel"
      role="dialog"
      aria-modal="true"
      aria-labelledby="wardrobe-edit-title"
    >
      <div className="my-room-panel__card">
        <h2 id="wardrobe-edit-title" className="my-room-panel__title">
          옷장
        </h2>
        <p className="my-room-panel__lead">픽셀 아바타를 바꿔요.</p>
        <form
          className="auth-form"
          onSubmit={(e) => {
            void onSubmit(e);
          }}
        >
          <PixelAvatarEditor
            config={avatar}
            onChange={setAvatar}
            disabled={busy}
            size="lg"
          />
          {error ? (
            <p className="auth-form__error" role="alert">
              {error}
            </p>
          ) : null}
          <div className="onboard-step__actions">
            <button
              type="button"
              className="auth-form__submit auth-form__submit--ghost"
              disabled={busy}
              onClick={onCancel}
            >
              취소
            </button>
            <button
              type="submit"
              className="auth-form__submit"
              disabled={busy}
              aria-busy={busy}
            >
              {busy ? "저장 중…" : "저장"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
