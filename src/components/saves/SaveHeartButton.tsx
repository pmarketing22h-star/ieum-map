"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useAuth } from "@/lib/auth/use-auth";
import type { MemberSaveInsert } from "@/lib/auth/saves";

interface SaveHeartButtonProps {
  /** Pre-built INSERT snapshot; null → control hidden / disabled. */
  snapshot: MemberSaveInsert | null;
  className?: string;
  /** Compact FOR YOU / panel layout */
  size?: "md" | "sm";
}

function PixelHeart({ filled }: { filled: boolean }) {
  // Crisp 9×8 pixel heart — filled pink or sage outline (no emoji).
  if (filled) {
    return (
      <svg
        width="18"
        height="16"
        viewBox="0 0 9 8"
        shapeRendering="crispEdges"
        aria-hidden
      >
        <rect x="1" y="0" width="2" height="1" fill="#E88CA8" />
        <rect x="6" y="0" width="2" height="1" fill="#E88CA8" />
        <rect x="0" y="1" width="4" height="1" fill="#E88CA8" />
        <rect x="5" y="1" width="4" height="1" fill="#E88CA8" />
        <rect x="0" y="2" width="9" height="1" fill="#E88CA8" />
        <rect x="0" y="3" width="9" height="1" fill="#E88CA8" />
        <rect x="1" y="4" width="7" height="1" fill="#E88CA8" />
        <rect x="2" y="5" width="5" height="1" fill="#E88CA8" />
        <rect x="3" y="6" width="3" height="1" fill="#E88CA8" />
        <rect x="4" y="7" width="1" height="1" fill="#E88CA8" />
      </svg>
    );
  }
  return (
    <svg
      width="18"
      height="16"
      viewBox="0 0 9 8"
      shapeRendering="crispEdges"
      aria-hidden
    >
      <rect x="1" y="0" width="2" height="1" fill="#4f7354" />
      <rect x="6" y="0" width="2" height="1" fill="#4f7354" />
      <rect x="0" y="1" width="1" height="1" fill="#4f7354" />
      <rect x="3" y="1" width="1" height="1" fill="#4f7354" />
      <rect x="5" y="1" width="1" height="1" fill="#4f7354" />
      <rect x="8" y="1" width="1" height="1" fill="#4f7354" />
      <rect x="0" y="2" width="1" height="1" fill="#4f7354" />
      <rect x="8" y="2" width="1" height="1" fill="#4f7354" />
      <rect x="0" y="3" width="1" height="1" fill="#4f7354" />
      <rect x="8" y="3" width="1" height="1" fill="#4f7354" />
      <rect x="1" y="4" width="1" height="1" fill="#4f7354" />
      <rect x="7" y="4" width="1" height="1" fill="#4f7354" />
      <rect x="2" y="5" width="1" height="1" fill="#4f7354" />
      <rect x="6" y="5" width="1" height="1" fill="#4f7354" />
      <rect x="3" y="6" width="1" height="1" fill="#4f7354" />
      <rect x="5" y="6" width="1" height="1" fill="#4f7354" />
      <rect x="4" y="7" width="1" height="1" fill="#4f7354" />
    </svg>
  );
}

/**
 * Phase 7.2 — cream/sage pixel heart toggle.
 * Outline = unsaved · pink filled = saved · busy lock · guest → login CTA.
 */
export function SaveHeartButton({
  snapshot,
  className = "",
  size = "md",
}: SaveHeartButtonProps) {
  const { ready, userId, ownSavedKeys, savesReady, toggleSave } = useAuth();
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [toastLogin, setToastLogin] = useState(false);
  const debounceRef = useRef(0);
  const toastTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    };
  }, []);

  if (!snapshot) return null;

  const saveRow: MemberSaveInsert = snapshot;
  const key = saveRow.canonical_key;
  const saved = Boolean(ownSavedKeys?.has(key));
  const guest = ready && !userId;

  function showToast(message: string, needsLogin = false) {
    setToast(message);
    setToastLogin(needsLogin);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
      setToastLogin(false);
    }, 3200);
  }

  async function onToggle() {
    if (busy) return;
    const now = Date.now();
    if (now - debounceRef.current < 450) return;
    debounceRef.current = now;

    if (guest || !userId) {
      showToast("저장하려면 로그인해 주세요.", true);
      return;
    }
    if (!savesReady) {
      showToast("저장 목록을 불러오는 중이에요.");
      return;
    }

    setBusy(true);
    try {
      const result = await toggleSave(saveRow);
      if (!result.ok) {
        // Fail → no success UI (saved state unchanged by Auth).
        showToast(
          result.reason,
          result.code === "guest" || result.code === "rls",
        );
        return;
      }
      showToast(result.saved ? "저장했어요." : "저장을 해제했어요.");
    } finally {
      setBusy(false);
    }
  }

  const label = guest
    ? "로그인 후 저장"
    : saved
      ? "저장 해제"
      : "저장하기";

  return (
    <div
      className={`save-heart ${size === "sm" ? "save-heart--sm" : ""} ${className}`.trim()}
    >
      <button
        type="button"
        className={`save-heart__btn${saved ? " is-saved" : ""}${busy ? " is-busy" : ""}`}
        aria-pressed={saved}
        aria-busy={busy}
        aria-label={label}
        disabled={busy}
        onPointerDown={(e) => e.stopPropagation()}
        onClick={(e) => {
          e.stopPropagation();
          e.preventDefault();
          void onToggle();
        }}
      >
        <span className="save-heart__pixel">
          <PixelHeart filled={saved} />
        </span>
        <span className="save-heart__text">{saved ? "저장됨" : "저장"}</span>
      </button>
      {toast ? (
        <p className="save-heart__toast" role="status" aria-live="polite">
          {toast}
          {toastLogin ? (
            <>
              {" "}
              <Link href="/login" className="save-heart__toast-link">
                로그인
              </Link>
            </>
          ) : null}
        </p>
      ) : null}
    </div>
  );
}
