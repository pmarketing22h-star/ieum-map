"use client";

import { useState, type FormEvent } from "react";
import type { User } from "@supabase/supabase-js";
import { PixelAvatar } from "@/components/avatar/PixelAvatar";
import { randomPixelAvatar } from "@/lib/avatar/random";
import {
  ACCESSORIES,
  DEFAULT_PIXEL_AVATAR,
  HAIR_COLORS,
  HAIR_STYLES,
  OUTFIT_COLORS,
  OUTFITS,
  SKIN_TONES,
  type PixelAvatarConfig,
} from "@/lib/avatar/types";
import { saveMemberAvatar } from "@/lib/auth/profile";

interface AvatarStepProps {
  user: User;
  initial?: PixelAvatarConfig | null;
  onDone: (config: PixelAvatarConfig) => void;
  onBack: () => void;
}

const LABELS: Record<string, string> = {
  fair: "밝은",
  light: "연한",
  medium: "중간",
  tan: "햇살",
  deep: "깊은",
  short: "숏",
  bob: "단발",
  long: "롱",
  spiky: "스파이키",
  bun: "번",
  bald: "민머리",
  black: "블랙",
  brown: "브라운",
  blonde: "블론드",
  auburn: "오번",
  pink: "핑크",
  mint: "민트",
  tee: "티",
  hoodie: "후디",
  overalls: "오버롤",
  dress: "원피스",
  cream: "크림",
  forest: "포레스트",
  coral: "코랄",
  sky: "스카이",
  ink: "잉크",
  sun: "선",
  none: "없음",
  glasses: "안경",
  hat: "모자",
  scarf: "스카프",
  flower: "꽃",
};

function OptionRow<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: readonly T[];
  value: T;
  onChange: (next: T) => void;
}) {
  return (
    <fieldset className="onboard-avatar__row">
      <legend>{label}</legend>
      <div className="onboard-avatar__chips">
        {options.map((opt) => (
          <button
            key={opt}
            type="button"
            className={
              "onboard-avatar__chip" + (value === opt ? " is-selected" : "")
            }
            onClick={() => onChange(opt)}
          >
            {LABELS[opt] ?? opt}
          </button>
        ))}
      </div>
    </fieldset>
  );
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

  function patch(partial: Partial<PixelAvatarConfig>) {
    setConfig((prev) => ({ ...prev, ...partial }));
  }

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
      <div className="onboard-avatar__preview" aria-live="polite">
        <PixelAvatar config={config} size="xl" title="미리보기" />
        <button
          type="button"
          className="auth-form__submit auth-form__submit--ghost onboard-avatar__random"
          onClick={() => setConfig(randomPixelAvatar())}
          disabled={busy}
        >
          랜덤
        </button>
      </div>

      <OptionRow
        label="피부"
        options={SKIN_TONES}
        value={config.skin}
        onChange={(skin) => patch({ skin })}
      />
      <OptionRow
        label="머리 모양"
        options={HAIR_STYLES}
        value={config.hairStyle}
        onChange={(hairStyle) => patch({ hairStyle })}
      />
      <OptionRow
        label="머리 색"
        options={HAIR_COLORS}
        value={config.hairColor}
        onChange={(hairColor) => patch({ hairColor })}
      />
      <OptionRow
        label="옷"
        options={OUTFITS}
        value={config.outfit}
        onChange={(outfit) => patch({ outfit })}
      />
      <OptionRow
        label="옷 색"
        options={OUTFIT_COLORS}
        value={config.outfitColor}
        onChange={(outfitColor) => patch({ outfitColor })}
      />
      <OptionRow
        label="액세서리"
        options={ACCESSORIES}
        value={config.accessory}
        onChange={(accessory) => patch({ accessory })}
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
