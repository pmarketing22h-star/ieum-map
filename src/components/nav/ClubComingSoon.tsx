"use client";

import { useEffect, useId, useRef } from "react";

interface ClubComingSoonProps {
  open: boolean;
  onClose: () => void;
}

/**
 * Phase 7.7 — CLUB is not live. Toast/modal only; no fake events/clubs/stats.
 */
export function ClubComingSoon({ open, onClose }: ClubComingSoonProps) {
  const titleId = useId();
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    closeRef.current?.focus();
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="ieum-club-soon"
      role="presentation"
      onClick={onClose}
    >
      <div
        className="ieum-club-soon__dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onClick={(e) => e.stopPropagation()}
      >
        <p className="ieum-club-soon__eyebrow">CLUB</p>
        <h2 id={titleId} className="ieum-club-soon__title">
          곧 만나요
        </h2>
        <p className="ieum-club-soon__body">
          같은 취향을 가진 사람들과 이어지는 CLUB 공간은 준비 중이에요.
          가짜 모임·통계는 보여 드리지 않아요.
        </p>
        <button
          ref={closeRef}
          type="button"
          className="ieum-club-soon__close"
          onClick={onClose}
        >
          알겠어요
        </button>
      </div>
    </div>
  );
}
