"use client";

interface ClubShelfButtonProps {
  clubCount: number;
  pendingCount?: number;
  onOpen: () => void;
  disabled?: boolean;
}

/**
 * Phase 8.6 — clickable pixel club shelf (wood board + soft violet club badge).
 * Mirrors treasure chest: keyboard + screen-reader accessible; shows count badge.
 */
export function ClubShelfButton({
  clubCount,
  pendingCount = 0,
  onOpen,
  disabled = false,
}: ClubShelfButtonProps) {
  const total = clubCount + pendingCount;
  const countLabel =
    total > 0
      ? `클럽 ${clubCount > 99 ? "99+" : clubCount}개` +
        (pendingCount > 0 ? `, 대기 ${pendingCount}건` : "")
      : "가입한 클럽 없음";

  return (
    <button
      type="button"
      className="club-shelf"
      disabled={disabled}
      onClick={onOpen}
      aria-label={`내 클럽 열기, ${countLabel}`}
      title="내 클럽 — 가입·호스트·대기 신청"
    >
      <span className="club-shelf__art" aria-hidden>
        <svg
          width="56"
          height="48"
          viewBox="0 0 28 24"
          shapeRendering="crispEdges"
        >
          {/* Shelf board */}
          <rect x="2" y="16" width="24" height="3" fill="#8b5a2b" />
          <rect x="3" y="15" width="22" height="1" fill="#a06a35" />
          <rect x="4" y="19" width="3" height="3" fill="#6b3f1f" />
          <rect x="21" y="19" width="3" height="3" fill="#6b3f1f" />
          {/* Book / board stack */}
          <rect x="5" y="8" width="5" height="8" fill="#6b8f71" />
          <rect x="6" y="9" width="3" height="6" fill="#7fa37f" />
          <rect x="11" y="6" width="6" height="10" fill="#5b8fbf" />
          <rect x="12" y="7" width="4" height="8" fill="#7aa8c8" />
          <rect x="18" y="9" width="5" height="7" fill="#c4844a" />
          <rect x="19" y="10" width="3" height="5" fill="#d4995c" />
          {/* Soft violet club star (FOR YOU accent, not purple SaaS) */}
          <rect x="13" y="2" width="1" height="1" fill="#8B7BB8" />
          <rect x="12" y="3" width="3" height="1" fill="#8B7BB8" />
          <rect x="13" y="4" width="1" height="1" fill="#8B7BB8" />
          <rect x="11" y="3" width="1" height="1" fill="#B8A9D9" />
          <rect x="15" y="3" width="1" height="1" fill="#B8A9D9" />
        </svg>
      </span>
      <span className="club-shelf__label">내 클럽</span>
      <span className="club-shelf__count" aria-hidden={total === 0}>
        {total > 99 ? "99+" : total}
      </span>
      {pendingCount > 0 ? (
        <span className="club-shelf__pending" aria-hidden>
          대기
        </span>
      ) : null}
    </button>
  );
}
