"use client";

import {
  useEffect,
  useState,
  type MouseEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from "react";
import { INTEREST_CATALOG } from "@/lib/auth/interests";
import { allowlistedImageSrc } from "@/lib/auth/save-image";
import { snapshotFromEvent } from "@/lib/auth/saves";
import { eventTypeLabelKo } from "@/lib/events/classify";
import { fetchEventDetail } from "@/lib/events/client";
import { formatSeoulTimestamp } from "@/lib/events/status";
import type { EventsSnapshotMeta, IeumEventView } from "@/lib/events/types";
import { sanitizeExternalHttpUrl } from "@/lib/events/urls";
import type { InterestMatch } from "@/lib/matching";
import { SaveHeartButton } from "@/components/saves/SaveHeartButton";
import { NaverDirectionsButton } from "./NaverDirectionsButton";

interface EventPreviewProps {
  event: IeumEventView;
  meta: EventsSnapshotMeta | null;
  onClose: () => void;
  /** Phase 6.2 — member ∩ event tags; purple star copy when matched. */
  interestMatch?: InterestMatch | null;
}

const SLUG_LABEL = new Map(INTEREST_CATALOG.map((t) => [t.slug, t.labelKo]));

function typeLabel(type: IeumEventView["type"]): string {
  return eventTypeLabelKo(type);
}

function sourceAttribution(event: IeumEventView): string {
  if (event.source === "seoul") {
    return "출처: 서울 열린데이터광장 · 서울문화포털 (서울시 문화행사) — 서울 한정, 전국 데이터 아님";
  }
  return "출처: 한국관광공사 TourAPI (VisitKorea)";
}

function calendarLabel(event: IeumEventView): string {
  if (event.calendarState === "ends_today") return "오늘 종료";
  if (event.calendarState === "ongoing") return "진행 중";
  if (event.calendarState === "upcoming" && event.dDay !== null) {
    return event.dDay === 0 ? "D-DAY" : `D-${event.dDay}`;
  }
  return event.startAt;
}

/**
 * Open a real http(s) URL in a new tab only.
 *
 * Single path: native `<a target="_blank" rel="noopener noreferrer">`.
 * Do NOT preventDefault + window.open / synthetic `<a>.click()` — that
 * dual path caused new-tab + IEUM MAP same-tab navigation (noopener null
 * → location.assign historically; synthetic re-open remained fragile).
 * stopPropagation only — keep MapLibre/Leaflet from eating the gesture.
 */
function ExternalEventLink({
  href,
  children,
}: {
  href: string;
  children: ReactNode;
}) {
  const sanitized = sanitizeExternalHttpUrl(href);
  if (!sanitized) return null;
  const url: string = sanitized;

  function stopMapGesture(event: ReactPointerEvent<HTMLAnchorElement> | MouseEvent<HTMLAnchorElement>) {
    event.stopPropagation();
  }

  return (
    <a
      className="event-preview__link"
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      onPointerDown={stopMapGesture}
      onClick={stopMapGesture}
    >
      {children}
    </a>
  );
}

export function EventPreview({
  event,
  meta,
  onClose,
  interestMatch = null,
}: EventPreviewProps) {
  const [detail, setDetail] = useState<IeumEventView>(event);
  const [loadingDetail, setLoadingDetail] = useState(true);

  useEffect(() => {
    setDetail(event);
    setLoadingDetail(true);
    let cancelled = false;
    void (async () => {
      const next = await fetchEventDetail(event.id);
      if (cancelled) return;
      if (next) setDetail(next);
      setLoadingDetail(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [event.id, event]);

  const lastUpdated = formatSeoulTimestamp(
    meta?.lastUpdatedAt ?? detail.updatedAt,
  );
  const period =
    detail.endAt && detail.endAt !== detail.startAt
      ? `${detail.startAt} ~ ${detail.endAt}`
      : detail.startAt;

  // 공식·예매 only — prefer org/ticket URL; TourAPI uses homepage when no ticket field.
  // Never show a separate 문화포털 button.
  const orgOrTicketUrl =
    sanitizeExternalHttpUrl(detail.ticketUrl) ??
    (detail.source === "tourapi"
      ? sanitizeExternalHttpUrl(detail.homepageUrl)
      : null);

  const coverSrc = allowlistedImageSrc(detail.imageUrl);
  const saveSnapshot = snapshotFromEvent(detail);

  return (
    <aside
      className="event-preview"
      role="dialog"
      aria-label={`${detail.title} 행사 정보`}
      onPointerDown={(event) => event.stopPropagation()}
      onClick={(event) => event.stopPropagation()}
    >
      <div className="event-preview__cover" aria-hidden={!coverSrc}>
        {coverSrc ? (
          // eslint-disable-next-line @next/next/no-img-element -- allowlisted provider thumbs only
          <img
            className="event-preview__cover-img"
            src={coverSrc}
            alt=""
            loading="lazy"
            decoding="async"
            referrerPolicy="no-referrer"
          />
        ) : (
          <div className="event-preview__wave" />
        )}
      </div>

      <button
        type="button"
        className="event-preview__close"
        onClick={onClose}
        aria-label="행사 정보 닫기"
      >
        ×
      </button>

      <div className="event-preview__body">
        <div className="event-preview__title-row">
          <p className="event-preview__category">
            {typeLabel(detail.type)} · {calendarLabel(detail)}
          </p>
          <SaveHeartButton snapshot={saveSnapshot} />
        </div>
        <h2 className="event-preview__name">{detail.title}</h2>
        {detail.interestTags?.length ? (
          <p className="event-preview__interest-tags" aria-label="행사 관심사">
            {detail.interestTags.map((slug) => (
              <span key={slug} className="event-preview__interest-tag">
                {SLUG_LABEL.get(slug) ?? slug}
              </span>
            ))}
          </p>
        ) : null}
        {interestMatch?.matched ? (
          <p className="event-preview__match" role="status">
            <span className="event-preview__match-star" aria-hidden>
              ✦
            </span>
            내 취향과 일치해요!
            {interestMatch.matchedTags.length > 0 ? (
              <span className="event-preview__match-tags">
                {" "}
                ·{" "}
                {interestMatch.matchedTags
                  .map((s) => SLUG_LABEL.get(s) ?? s)
                  .join(", ")}
              </span>
            ) : null}
          </p>
        ) : null}
        {detail.venue ? (
          <p className="event-preview__venue">장소: {detail.venue}</p>
        ) : null}
        {detail.address || detail.roadAddress || detail.jibunAddress ? (
          <p className="event-preview__address">
            주소:{" "}
            {detail.address ||
              [detail.roadAddress, detail.jibunAddress]
                .filter(Boolean)
                .join(" ")}
          </p>
        ) : detail.district ? (
          <p className="event-preview__address">지역: 서울 {detail.district}</p>
        ) : null}
        <p className="event-preview__period">{period}</p>
        {detail.hours ? (
          <p className="event-preview__hours">시간: {detail.hours}</p>
        ) : (
          <p className="event-preview__hours event-preview__hours--unknown">
            시간 정보 없음
          </p>
        )}
        {detail.fee ? <p className="event-preview__fee">요금: {detail.fee}</p> : null}
        {detail.intro ? (
          <p className="event-preview__intro">{detail.intro}</p>
        ) : loadingDetail ? (
          <p className="event-preview__intro event-preview__intro--muted">
            상세 불러오는 중…
          </p>
        ) : null}

        {orgOrTicketUrl ||
        (detail.coordsValidated &&
          detail.lat !== null &&
          detail.lng !== null) ? (
          <div className="event-preview__actions">
            {orgOrTicketUrl ? (
              <ExternalEventLink href={orgOrTicketUrl}>공식·예매</ExternalEventLink>
            ) : null}
            {/* Place fields only — never title. Hidden if dest insufficient. */}
            <NaverDirectionsButton
              lat={detail.coordsValidated ? detail.lat : null}
              lng={detail.coordsValidated ? detail.lng : null}
              title={detail.title}
              venue={detail.venue}
              address={detail.address}
              roadAddress={detail.roadAddress}
              jibunAddress={detail.jibunAddress}
              district={detail.district}
            />
          </div>
        ) : null}

        <footer className="event-preview__source">
          <p>
            {sourceAttribution(detail)}
            {detail.imageLicense ? ` · 이미지 ${detail.imageLicense}` : ""}
          </p>
          {lastUpdated ? (
            <p>
              마지막 갱신: {lastUpdated} (Asia/Seoul)
              {meta?.stale ? " · 캐시(지연)" : ""}
            </p>
          ) : null}
        </footer>
      </div>
    </aside>
  );
}
