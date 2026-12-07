"use client";

import { useEffect, useState } from "react";
import { fetchEventDetail } from "@/lib/events/client";
import { formatSeoulTimestamp } from "@/lib/events/status";
import type { EventsSnapshotMeta, IeumEventView } from "@/lib/events/types";

interface EventPreviewProps {
  event: IeumEventView;
  meta: EventsSnapshotMeta | null;
  onClose: () => void;
}

function typeLabel(type: IeumEventView["type"]): string {
  switch (type) {
    case "festival":
      return "축제";
    case "concert":
      return "콘서트·음악";
    case "performance":
      return "뮤지컬·연극";
    case "exhibition":
      return "전시";
    case "culture":
      return "문화·체험";
    default:
      return "기타 행사";
  }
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

export function EventPreview({ event, meta, onClose }: EventPreviewProps) {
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

  return (
    <aside
      className="event-preview"
      role="dialog"
      aria-label={`${detail.title} 행사 정보`}
    >
      <div className="event-preview__cover" aria-hidden={!detail.imageUrl}>
        {detail.imageUrl ? (
          // eslint-disable-next-line @next/next/no-img-element -- provider remote thumbs
          <img
            className="event-preview__cover-img"
            src={detail.imageUrl}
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
        <p className="event-preview__category">
          {typeLabel(detail.type)} · {calendarLabel(detail)}
        </p>
        <h2 className="event-preview__name">{detail.title}</h2>
        {detail.venue || detail.address ? (
          <p className="event-preview__place">
            {[detail.venue, detail.address].filter(Boolean).join(" · ")}
          </p>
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

        <div className="event-preview__actions">
          {detail.homepageUrl ? (
            <a
              className="event-preview__link"
              href={detail.homepageUrl}
              target="_blank"
              rel="noopener noreferrer"
            >
              {detail.source === "seoul" ? "문화포털" : "홈페이지"}
            </a>
          ) : null}
          {detail.ticketUrl && detail.ticketUrl !== detail.homepageUrl ? (
            <a
              className="event-preview__link"
              href={detail.ticketUrl}
              target="_blank"
              rel="noopener noreferrer"
            >
              예매·안내
            </a>
          ) : null}
        </div>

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
