"use client";

import type { ChestFlyPayload } from "@/lib/auth/chest-fly";
import { hasSaveSnapshotCoords } from "@/lib/auth/saves";
import { NaverDirectionsButton } from "./NaverDirectionsButton";

interface SaveSnapshotNoticeProps {
  payload: ChestFlyPayload;
  onClose: () => void;
}

function originCopy(origin: ChestFlyPayload["origin"]): string {
  if (origin === "ended") {
    return "종료된 행사예요. 저장 당시 스냅샷만 보여 드려요.";
  }
  if (origin === "ended_missing") {
    return "종료됐고 원본 피드에도 없어요. 저장 스냅샷만 표시해요.";
  }
  if (origin === "missing") {
    return "원본을 찾지 못했어요. 저장 당시 스냅샷만 표시해요.";
  }
  return "저장 스냅샷이에요. 공식 실시간 정보가 아닐 수 있어요.";
}

/**
 * Phase 7.4 — safe notice when chest deep-link hits ended/missing origin.
 * Snapshots ≠ live official detail panels.
 */
export function SaveSnapshotNotice({
  payload,
  onClose,
}: SaveSnapshotNoticeProps) {
  const hasCoords = hasSaveSnapshotCoords(payload);
  const kindLabel = payload.item_kind === "place" ? "장소" : "문화행사";

  return (
    <aside
      className="save-snapshot-notice"
      role="dialog"
      aria-label={`${payload.title} 저장 스냅샷`}
      onPointerDown={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
    >
      <button
        type="button"
        className="save-snapshot-notice__close"
        onClick={onClose}
        aria-label="스냅샷 안내 닫기"
      >
        ×
      </button>
      <p className="save-snapshot-notice__eyebrow">
        {kindLabel} · 저장 스냅샷
      </p>
      <h2 className="save-snapshot-notice__title">{payload.title}</h2>
      <p className="save-snapshot-notice__body">{originCopy(payload.origin)}</p>
      {payload.venue_label ? (
        <p className="save-snapshot-notice__meta">{payload.venue_label}</p>
      ) : null}
      {payload.start_at ? (
        <p className="save-snapshot-notice__meta">
          {payload.end_at && payload.end_at !== payload.start_at
            ? `${payload.start_at} ~ ${payload.end_at}`
            : payload.start_at}
        </p>
      ) : null}
      {hasCoords && payload.lat != null && payload.lng != null ? (
        <div className="save-snapshot-notice__actions">
          <NaverDirectionsButton
            lat={payload.lat}
            lng={payload.lng}
            placeName={payload.title}
          />
        </div>
      ) : (
        <p className="save-snapshot-notice__meta">좌표가 없어 길찾기를 열 수 없어요.</p>
      )}
    </aside>
  );
}
