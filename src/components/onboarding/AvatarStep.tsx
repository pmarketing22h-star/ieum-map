"use client";

import { useState, type FormEvent } from "react";
import type { User } from "@supabase/supabase-js";
import { PixelAvatarEditor } from "@/components/avatar/PixelAvatarEditor";
import {
  DEFAULT_PIXEL_AVATAR,
  type PixelAvatarConfig,
} from "@/lib/avatar/types";
import { saveMemberAvatar } from "@/lib/auth/profile";

interface AvatarStepProps {
  user: User;
  initial?: PixelAvatarConfig | null;
  onDone: (config: PixelAvatarConfig) => void;
  onBack: () => void;
}

export function AvatarStep({
  user,
  initial,
  onDone,
  onBack,
}: AvatarStepProps) {
  const [config, setConfig] = useState<PixelAvatarConfig>(
    initial ?? DEFAULT_PIXEL_AVATAR,
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const result = await saveMemberAvatar(user, config);
      if (!result.ok) {
        setError(result.reason ?? "저장에 실패했어요.");
        return;
      }
      onDone(config);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="auth-form onboard-step" onSubmit={(e) => void onSubmit(e)}>
      <p className="auth-shell__copy">
        나만의 <strong>픽셀 아바타</strong>를 만들어 보세요. (무료 오리지널 SVG)
      </p>
      <PixelAvatarEditor
        config={config}
        onChange={setConfig}
        disabled={busy}
      />

      {error ? <p className="auth-form__error">{error}</p> : null}
      <div className="onboard-step__actions">
        <button
          type="button"
          className="auth-form__submit auth-form__submit--ghost"
          onClick={onBack}
          disabled={busy}
        >
          뒤로
        </button>
        <button type="submit" className="auth-form__submit" disabled={busy}>
          {busy ? "저장 중…" : "다음 · 관심사"}
        </button>
      </div>
    </form>
  );
}
