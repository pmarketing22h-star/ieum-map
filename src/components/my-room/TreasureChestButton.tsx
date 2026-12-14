"use client";

interface TreasureChestButtonProps {
  saveCount: number;
  onOpen: () => void;
  disabled?: boolean;
}

/**
 * Phase 7.4 — clickable pixel treasure chest (warm wood, gold latch, pink heart).
 * Keyboard + screen-reader accessible; shows save count badge.
 */
export function TreasureChestButton({
  saveCount,
  onOpen,
  disabled = false,
}: TreasureChestButtonProps) {
  const countLabel =
    saveCount > 0 ? `저장 ${saveCount > 499 ? "500+" : saveCount}개` : "저장 없음";

  return (
    <button
      type="button"
      className="treasure-chest"
      disabled={disabled}
      onClick={onOpen}
      aria-label={`보물 상자 열기, ${countLabel}`}
      title="보물 상자 — 저장한 장소·행사"
    >
      <span className="treasure-chest__art" aria-hidden>
        <svg
          width="56"
          height="48"
          viewBox="0 0 28 24"
          shapeRendering="crispEdges"
        >
          {/* Lid shadow */}
          <rect x="2" y="6" width="24" height="3" fill="#6b3f1f" />
          {/* Lid */}
          <rect x="3" y="3" width="22" height="5" fill="#a86b3c" />
          <rect x="4" y="2" width="20" height="2" fill="#c4844a" />
          <rect x="5" y="1" width="18" height="1" fill="#d4995c" />
          {/* Body */}
          <rect x="2" y="9" width="24" height="12" fill="#8b5a2b" />
          <rect x="3" y="10" width="22" height="10" fill="#a06a35" />
          {/* Wood grain */}
          <rect x="4" y="12" width="20" height="1" fill="#7a4a24" opacity="0.55" />
          <rect x="4" y="16" width="20" height="1" fill="#7a4a24" opacity="0.4" />
          {/* Gold band */}
          <rect x="2" y="8" width="24" height="2" fill="#d4a017" />
          <rect x="2" y="14" width="24" height="2" fill="#c99612" />
          {/* Gold latch */}
          <rect x="12" y="7" width="4" height="5" fill="#f0c84a" />
          <rect x="13" y="8" width="2" height="3" fill="#e6b422" />
          <rect x="13" y="11" width="2" height="1" fill="#b8860b" />
          {/* Small pink heart on lid */}
          <rect x="20" y="3" width="1" height="1" fill="#E88CA8" />
          <rect x="22" y="3" width="1" height="1" fill="#E88CA8" />
          <rect x="19" y="4" width="5" height="1" fill="#E88CA8" />
          <rect x="20" y="5" width="3" height="1" fill="#E88CA8" />
          <rect x="21" y="6" width="1" height="1" fill="#E88CA8" />
          {/* Feet */}
          <rect x="3" y="21" width="3" height="2" fill="#6b3f1f" />
          <rect x="22" y="21" width="3" height="2" fill="#6b3f1f" />
        </svg>
      </span>
      <span className="treasure-chest__label">보물 상자</span>
      <span className="treasure-chest__count" aria-hidden={saveCount === 0}>
        {saveCount > 499 ? "500+" : saveCount}
      </span>
    </button>
  );
}
