"use client";

import Link from "next/link";
import { INTEREST_CATALOG } from "@/lib/auth/interests";
import { snapshotFromEvent } from "@/lib/auth/saves";
import { eventSpriteModifier, eventTypeLabelKo } from "@/lib/events/classify";
import type { ForYouEventItem } from "@/lib/matching";
import { SaveHeartButton } from "@/components/saves/SaveHeartButton";

const SLUG_LABEL = new Map(INTEREST_CATALOG.map((t) => [t.slug, t.labelKo]));

function calendarLabel(event: ForYouEventItem["event"]): string {
  if (event.calendarState === "ends_today") return "오늘 종료";
  if (event.calendarState === "ongoing") return "진행 중";
  if (event.calendarState === "upcoming" && event.dDay !== null) {
    return event.dDay === 0 ? "D-DAY" : `D-${event.dDay}`;
  }
  return "예정";
}

function placeLabel(event: ForYouEventItem["event"]): string {
  return (
    event.venue ||
    event.roadAddress ||
    event.address ||
    event.district ||
    "장소 미정"
  );
}

function periodLabel(event: ForYouEventItem["event"]): string {
  if (event.endAt && event.endAt !== event.startAt) {
    return `${event.startAt} ~ ${event.endAt}`;
  }
  return event.startAt;
}

interface ForYouEventCardProps {
  item: ForYouEventItem;
}

/**
 * Section A card — TourAPI/Seoul event with matched tags + sprite + map deep-link.
 */
export function ForYouEventCard({ item }: ForYouEventCardProps) {
  const { event, match } = item;
  const sprite = eventSpriteModifier(event.type);
  const ongoing =
    event.calendarState === "ongoing" || event.calendarState === "ends_today";
  const hasCoords =
    event.coordsValidated &&
    typeof event.lat === "number" &&
    typeof event.lng === "number";
  const mapHref = hasCoords
    ? `/map?event=${encodeURIComponent(event.id)}`
    : null;
  const saveSnapshot = snapshotFromEvent(event);

  return (
    <article
      className={`for-you-card for-you-card--event${ongoing ? " is-ongoing" : ""}`}
    >
      <div className="for-you-card__sprite-wrap" aria-hidden>
        <div
          className={`ieum-event-sprite ieum-event-sprite--${sprite} for-you-card__sprite${ongoing ? " is-ongoing-sprite" : ""}`}
        >
          <span className="ieum-event-sprite__shadow" />
          <span className="ieum-event-sprite__art" />
        </div>
      </div>

      <div className="for-you-card__body">
        <div className="for-you-card__eyebrow-row">
          <p className="for-you-card__eyebrow">
            <span className="for-you-card__match-star" aria-hidden>
              ✦
            </span>
            {eventTypeLabelKo(event.type)} · {calendarLabel(event)}
          </p>
          <SaveHeartButton snapshot={saveSnapshot} size="sm" />
        </div>
        <h3 className="for-you-card__title">{event.title}</h3>
        <p className="for-you-card__meta">{periodLabel(event)}</p>
        <p className="for-you-card__place">{placeLabel(event)}</p>

        <div className="for-you-card__tags" aria-label="일치 취향">
          {match.matchedTags.map((slug) => (
            <span key={slug} className="for-you-card__tag for-you-card__tag--match">
              {SLUG_LABEL.get(slug) ?? slug}
            </span>
          ))}
        </div>

        <div className="for-you-card__actions">
          {mapHref ? (
            <Link href={mapHref} className="for-you-card__btn for-you-card__btn--map">
              지도에서 보기
            </Link>
          ) : (
            <span className="for-you-card__btn for-you-card__btn--disabled">
              좌표 없음
            </span>
          )}
        </div>
      </div>
    </article>
  );
}
