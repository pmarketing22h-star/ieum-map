"use client";

import { useEffect, useId, useRef } from "react";

interface ClubConfirmModalProps {
  open: boolean;
  title: string;
  body: string;
  confirmLabel: string;
  cancelLabel?: string;
  danger?: boolean;
  busy?: boolean;
  error?: string | null;
  onConfirm: () => void;
  onCancel: () => void;
}

/**
 * Phase 8.4 — shared confirm dialog for leave/kick/admin/delegate/end.
 */
export function ClubConfirmModal({
  open,
  title,
  body,
  confirmLabel,
  cancelLabel = "취소",
  danger = false,
  busy = false,
  error = null,
  onConfirm,
  onCancel,
}: ClubConfirmModalProps) {
  const titleId = useId();
  const cancelRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    cancelRef.current?.focus();
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape" && !busy) onCancel();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, busy, onCancel]);

  if (!open) return null;

  return (
    <div
      className="ieum-club-confirm"
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      onClick={() => {
        if (!busy) onCancel();
      }}
    >
      <div
        className="ieum-club-confirm__dialog"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 id={titleId} className="ieum-club-confirm__title">
          {title}
        </h2>
        <p className="ieum-club-confirm__body">{body}</p>
        {error ? (
          <p className="ieum-club-confirm__error" role="alert">
            {error}
          </p>
        ) : null}
        <div className="ieum-club-confirm__actions">
          <button
            ref={cancelRef}
            type="button"
            className="ieum-club-confirm__cancel"
            onClick={onCancel}
            disabled={busy}
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            className={
              danger
                ? "ieum-club-confirm__ok ieum-club-confirm__ok--danger"
                : "ieum-club-confirm__ok"
            }
            onClick={onConfirm}
            disabled={busy}
          >
            {busy ? "처리 중…" : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
