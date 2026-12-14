"use client";

import { PixelAvatar } from "@/components/avatar/PixelAvatar";
import { randomPixelAvatar } from "@/lib/avatar/random";
import {
  ACCESSORIES,
  HAIR_COLORS,
  HAIR_STYLES,
  OUTFIT_COLORS,
  OUTFITS,
  SKIN_TONES,
  type PixelAvatarConfig,
} from "@/lib/avatar/types";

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
  disabled,
}: {
  label: string;
  options: readonly T[];
  value: T;
  onChange: (next: T) => void;
  disabled?: boolean;
}) {
  return (
    <fieldset className="onboard-avatar__row" disabled={disabled}>
      <legend>{label}</legend>
      <div className="onboard-avatar__chips">
        {options.map((opt) => (
          <button
            key={opt}
            type="button"
            className={
              "onboard-avatar__chip" + (value === opt ? " is-selected" : "")
            }
            disabled={disabled}
            onClick={() => onChange(opt)}
          >
            {LABELS[opt] ?? opt}
          </button>
        ))}
      </div>
    </fieldset>
  );
}

interface PixelAvatarEditorProps {
  config: PixelAvatarConfig;
  onChange: (next: PixelAvatarConfig) => void;
  disabled?: boolean;
  size?: "lg" | "xl";
}

/** Shared pixel avatar controls (onboarding + Phase 5.4 profile edit). */
export function PixelAvatarEditor({
  config,
  onChange,
  disabled = false,
  size = "xl",
}: PixelAvatarEditorProps) {
  function patch(partial: Partial<PixelAvatarConfig>) {
    onChange({ ...config, ...partial });
  }

  return (
    <div className="pixel-avatar-editor">
      <div className="onboard-avatar__preview" aria-live="polite">
        <PixelAvatar config={config} size={size} title="미리보기" />
        <button
          type="button"
          className="auth-form__submit auth-form__submit--ghost onboard-avatar__random"
          onClick={() => onChange(randomPixelAvatar())}
          disabled={disabled}
        >
          랜덤
        </button>
      </div>

      <OptionRow
        label="피부"
        options={SKIN_TONES}
        value={config.skin}
        onChange={(skin) => patch({ skin })}
        disabled={disabled}
      />
      <OptionRow
        label="머리 모양"
        options={HAIR_STYLES}
        value={config.hairStyle}
        onChange={(hairStyle) => patch({ hairStyle })}
        disabled={disabled}
      />
      <OptionRow
        label="머리 색"
        options={HAIR_COLORS}
        value={config.hairColor}
        onChange={(hairColor) => patch({ hairColor })}
        disabled={disabled}
      />
      <OptionRow
        label="옷"
        options={OUTFITS}
        value={config.outfit}
        onChange={(outfit) => patch({ outfit })}
        disabled={disabled}
      />
      <OptionRow
        label="옷 색"
        options={OUTFIT_COLORS}
        value={config.outfitColor}
        onChange={(outfitColor) => patch({ outfitColor })}
        disabled={disabled}
      />
      <OptionRow
        label="액세서리"
        options={ACCESSORIES}
        value={config.accessory}
        onChange={(accessory) => patch({ accessory })}
        disabled={disabled}
      />
    </div>
  );
}
