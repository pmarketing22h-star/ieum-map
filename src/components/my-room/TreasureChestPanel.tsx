"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { prepareChestMapNavigation } from "@/lib/auth/chest-fly";
import { allowlistedImageSrc } from "@/lib/auth/save-image";
import {
  classifySaveOrigin,
  hasSaveSnapshotCoords,
  memberSaveInsertFromRow,
  type MemberSaveRow,
  type SaveOriginStatus,
} from "@/lib/auth/saves";
import { useAuth } from "@/lib/auth/use-auth";
import { eventTypeLabelKo } from "@/lib/events/classify";
import { fetchEventsList } from "@/lib/events/client";
import type { EventType } from "@/lib/events/types";
import { loadKoreaPoiCoordIndex } from "@/lib/map/poi-coords";
import { SaveHeartButton } from "@/components/saves/SaveHeartButton";

type ChestTab = "all" | "event" | "place";

/**
 * Phase 7.5.1 — panel feed/POI join phase.
 * Per-row UI then uses loading | checking | present | missing | error
 * (+ ended / ended_missing). Never default present before indexes ready.
 */
type OriginJoinPhase = "loading" | "checking" | "ready" | "error";

/** Per-row origin UI (assignment states + ended overlays). */
type ChestOriginUi =
  | "loading"
  | "checking"
  | "present"
  | "missing"
  | "error"
  | "ended"
  | "ended_missing";

interface TreasureChestPanelProps {
  onClose: () => void;
}

function isEventType(value: string | null): value is EventType {
  return (
    value === "festival" ||
    value === "concert" ||
    value === "classic" ||
    value === "performance" ||
    value === "exhibition" ||
    value === "culture" ||
    value === "film" ||
    value === "sports" ||
    value === "other"
  );
}

function categoryLabel(row: MemberSaveRow): string {
  if (row.item_kind === "place") {
    const kind = (row.place_kind || "landmark").toLowerCase();
    if (kind.includes("station") || kind.includes("metro")) return "교통·역";
    if (kind.includes("airport")) return "공항";
    return "장소·랜드마크";
  }
  if (row.event_type && isEventType(row.event_type)) {
    return eventTypeLabelKo(row.event_type);
  }
  return "문화행사";
}

function periodLabel(row: MemberSaveRow): string | null {
  if (row.item_kind !== "event") return null;
  if (!row.start_at) return null;
  if (row.end_at && row.end_at !== row.start_at) {
    return `${row.start_at} ~ ${row.end_at}`;
  }
  return row.start_at;
}

function originBadge(
  origin: ChestOriginUi,
): { label: string; mod: string } | null {
  if (origin === "checking" || origin === "loading") {
    return { label: "원본 확인 중", mod: "checking" };
  }
  if (origin === "error") {
    return { label: "원본 확인 실패", mod: "error" };
  }
  if (origin === "ended") return { label: "종료", mod: "ended" };
  if (origin === "missing") return { label: "원본 없음", mod: "missing" };
  if (origin === "ended_missing") {
    return { label: "종료 · 원본 없음", mod: "ended" };
  }
  return null;
}

function handoffOrigin(
  ui: ChestOriginUi,
): SaveOriginStatus {
  if (ui === "present") return "present";
  if (ui === "ended") return "ended";
  if (ui === "ended_missing") return "ended_missing";
  // error / missing / checking / loading → safe snapshot path
  return "missing";
}

function ChestRowThumb({
  kind,
  imageUrl,
}: {
  kind: "event" | "place";
  imageUrl: string | null;
}) {
  const [broken, setBroken] = useState(false);
  const img = !broken ? allowlistedImageSrc(imageUrl) : null;
  if (!img) {
    return (
      <span className="chest-row__thumb-fallback" aria-hidden>
        {kind === "place" ? "⌂" : "✦"}
      </span>
    );
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      className="chest-row__thumb"
      src={img}
      alt=""
      loading="lazy"
      referrerPolicy="no-referrer"
      onError={() => setBroken(true)}
    />
  );
}

/**
 * Phase 7.4 — 보물 상자 panel: real member_saves via Auth shared load.
 * Tabs All/Events/Places · newest-first · unsave heart · map deep-link.
 * Phase 7.5.1 — origin check states; no present default before feed/POI ready.
 */
export function TreasureChestPanel({ onClose }: TreasureChestPanelProps) {
  const router = useRouter();
  const {
    ownSavedRows,
    savesReady,
    savesError,
    refreshSaves,
    userId,
  } = useAuth();

  const [tab, setTab] = useState<ChestTab>("all");
  const [liveEventIds, setLiveEventIds] = useState<ReadonlySet<string>>(
    () => new Set(),
  );
  const [livePlaceIds, setLivePlaceIds] = useState<ReadonlySet<string>>(
    () => new Set(),
  );
  /** Panel-level join: loading → checking → ready | error */
  const [originJoin, setOriginJoin] = useState<OriginJoinPhase>("loading");

  // One-shot live join for badges — reuse events cache + POI index (no per-item DB).
  useEffect(() => {
    let cancelled = false;
    setOriginJoin("checking");
    void (async () => {
      try {
        const [eventsPayload, poi] = await Promise.all([
          fetchEventsList(),
          loadKoreaPoiCoordIndex(),
        ]);
        if (cancelled) return;
        const eventIds = new Set<string>();
        for (const e of eventsPayload.events) {
          if (e?.id) eventIds.add(e.id);
        }
        setLiveEventIds(eventIds);
        setLivePlaceIds(new Set(poi.keys()));
        // Indexes loaded — per-row present/missing via classifySaveOrigin.
        setOriginJoin("ready");
      } catch {
        if (!cancelled) {
          setOriginJoin("error");
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [userId]);

  const rows = ownSavedRows ?? [];

  const counts = useMemo(() => {
    let event = 0;
    let place = 0;
    for (const row of rows) {
      if (row.item_kind === "event") event += 1;
      else place += 1;
    }
    return { all: rows.length, event, place };
  }, [rows]);

  const filtered = useMemo(() => {
    if (tab === "all") return rows;
    return rows.filter((r) => r.item_kind === tab);
  }, [rows, tab]);

  function originFor(row: MemberSaveRow): ChestOriginUi {
    if (!savesReady) return "loading";
    if (originJoin === "loading" || originJoin === "checking") {
      return "checking";
    }
    if (originJoin === "error") return "error";
    // Indexes ready — classify; never invent present before this branch.
    return classifySaveOrigin(row, { liveEventIds, livePlaceIds });
  }

  function mapCtaEnabled(row: MemberSaveRow, origin: ChestOriginUi): boolean {
    if (!hasSaveSnapshotCoords(row)) return false;
    // Wait for feed/POI join; on error still allow deep-link with snapshot handoff.
    if (origin === "loading" || origin === "checking") return false;
    return true;
  }

  function onOpenMap(row: MemberSaveRow) {
    const origin = originFor(row);
    if (!mapCtaEnabled(row, origin)) return;
    const href = prepareChestMapNavigation(row, handoffOrigin(origin));
    if (!href) return;
    onClose();
    router.push(href);
  }

  return (
    <div
      className="my-room-panel"
      role="dialog"
      aria-modal="true"
      aria-labelledby="treasure-chest-title"
    >
      <div className="my-room-panel__card my-room-panel__card--wide chest-panel">
        <header className="chest-panel__header">
          <div>
            <h2 id="treasure-chest-title" className="my-room-panel__title">
              보물 상자
            </h2>
            <p className="my-room-panel__lead">
              저장한 문화행사와 장소예요. 스냅샷은 공식 실시간 정보가 아니에요.
            </p>
          </div>
          <button
            type="button"
            className="chest-panel__close"
            onClick={onClose}
            aria-label="보물 상자 닫기"
          >
            ×
          </button>
        </header>

        <div className="chest-tabs" role="tablist" aria-label="저장 종류">
          {(
            [
              ["all", "전체", counts.all],
              ["event", "문화행사", counts.event],
              ["place", "장소", counts.place],
            ] as const
          ).map(([id, label, count]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              className={`chest-tabs__btn${tab === id ? " is-active" : ""}`}
              onClick={() => setTab(id)}
            >
              {label}
              <span className="chest-tabs__count">{count}</span>
            </button>
          ))}
        </div>

        {!savesReady ? (
          <p className="chest-panel__status" aria-live="polite">
            저장 목록 불러오는 중…
          </p>
        ) : null}

        {savesReady && savesError ? (
          <div className="chest-panel__error" role="alert">
            <p>{savesError}</p>
            <button
              type="button"
              className="chest-panel__retry"
              onClick={() => void refreshSaves()}
            >
              다시 시도
            </button>
          </div>
        ) : null}

        {savesReady && !savesError && originJoin === "checking" ? (
          <p className="chest-panel__note" role="status">
            지도 원본 상태 확인 중…
          </p>
        ) : null}

        {originJoin === "error" ? (
          <p className="chest-panel__note" role="status">
            지도 원본 상태를 확인하지 못했어요. 스냅샷만 표시해요. 지도 이동은
            가능해요.
          </p>
        ) : null}

        {savesReady && !savesError && filtered.length === 0 ? (
          <div className="chest-panel__empty">
            <p>
              {tab === "all"
                ? "아직 저장한 보물이 없어요."
                : tab === "event"
                  ? "저장한 문화행사가 없어요."
                  : "저장한 장소가 없어요."}
            </p>
            <p className="chest-panel__empty-hint">
              지도나 FOR YOU에서 분홍 하트로 저장해 보세요.
            </p>
            <div className="chest-panel__empty-actions">
              <Link href="/map" className="auth-form__submit">
                지도 보기
              </Link>
              <Link
                href="/for-you"
                className="auth-form__submit auth-form__submit--ghost"
              >
                FOR YOU
              </Link>
            </div>
          </div>
        ) : null}

        {savesReady && !savesError && filtered.length > 0 ? (
          <ul className="chest-list" aria-label="저장 목록">
            {filtered.map((row) => {
              const origin = originFor(row);
              const badge = originBadge(origin);
              const canMap = mapCtaEnabled(row, origin);
              const dates = periodLabel(row);
              const showSnapshotNote =
                origin !== "present" &&
                origin !== "loading" &&
                origin !== "checking";
              return (
                <li key={row.id} className="chest-row">
                  <div className="chest-row__media" aria-hidden>
                    <ChestRowThumb kind={row.item_kind} imageUrl={row.image_url} />
                  </div>

                  <div className="chest-row__body">
                    <div className="chest-row__top">
                      <p className="chest-row__category">
                        {categoryLabel(row)}
                        {badge ? (
                          <span
                            className={`chest-row__badge chest-row__badge--${badge.mod}`}
                          >
                            {badge.label}
                          </span>
                        ) : null}
                      </p>
                      <SaveHeartButton
                        snapshot={memberSaveInsertFromRow(row)}
                        size="sm"
                      />
                    </div>
                    <h3 className="chest-row__title">{row.title}</h3>
                    {row.venue_label ? (
                      <p className="chest-row__venue">{row.venue_label}</p>
                    ) : null}
                    {dates ? <p className="chest-row__dates">{dates}</p> : null}
                    {showSnapshotNote ? (
                      <p className="chest-row__snapshot-note">
                        저장 당시 스냅샷 · 공식 실시간 정보 아님
                      </p>
                    ) : null}
                    <div className="chest-row__actions">
                      {canMap ? (
                        <button
                          type="button"
                          className="chest-row__map"
                          onClick={() => onOpenMap(row)}
                        >
                          지도에서 보기
                        </button>
                      ) : hasSaveSnapshotCoords(row) ? (
                        <span className="chest-row__map chest-row__map--disabled">
                          원본 확인 중…
                        </span>
                      ) : (
                        <span className="chest-row__map chest-row__map--disabled">
                          좌표 없음
                        </span>
                      )}
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        ) : null}
      </div>
    </div>
  );
}
