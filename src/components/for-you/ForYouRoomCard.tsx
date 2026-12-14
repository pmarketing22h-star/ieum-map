"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { INTEREST_CATALOG } from "@/lib/auth/interests";
import type { ForYouRoomItem } from "@/lib/matching";
import { writeEnterRoom } from "@/lib/rooms/enter-session";

const SLUG_LABEL = new Map(INTEREST_CATALOG.map((t) => [t.slug, t.labelKo]));

interface ForYouRoomCardProps {
  item: ForYouRoomItem;
}

/**
 * Section B card — room with public interest_slugs + house UI + map/join.
 * Never shows other members' profile interests.
 */
export function ForYouRoomCard({ item }: ForYouRoomCardProps) {
  const { room, match, activeCount } = item;
  const router = useRouter();
  const [entering, setEntering] = useState(false);
  const active = activeCount >= 1;
  const mapHref = `/map?room=${encodeURIComponent(room.id)}`;

  function handleJoin() {
    if (entering) return;
    setEntering(true);
    writeEnterRoom(room);
    router.push(`/room/${room.id}`, { scroll: false });
  }

  return (
    <article
      className={`for-you-card for-you-card--room${active ? " is-active" : ""}`}
    >
      <div className="for-you-card__house-wrap" aria-hidden>
        <div className="ieum-marker__house for-you-card__house">
          <span className="ieum-marker__chimney" />
          <span className="ieum-marker__roof" />
          <span className="ieum-marker__wall">
            <span className="ieum-marker__window" />
            <span className="ieum-marker__door" />
          </span>
          {active ? (
            <span className="ieum-marker__badge">{activeCount}명</span>
          ) : null}
        </div>
      </div>

      <div className="for-you-card__body">
        <p className="for-you-card__eyebrow">
          <span className="for-you-card__match-star" aria-hidden>
            ✦
          </span>
          {room.category}
          {active ? ` · ${activeCount}명 접속` : " · 쉬는 중"}
        </p>
        <h3 className="for-you-card__title">{room.name}</h3>
        {room.topic ? (
          <p className="for-you-card__meta">{room.topic}</p>
        ) : null}

        <div className="for-you-card__tags" aria-label="일치 취향">
          {match.matchedTags.map((slug) => (
            <span key={slug} className="for-you-card__tag for-you-card__tag--match">
              {SLUG_LABEL.get(slug) ?? slug}
            </span>
          ))}
          {(room.interestSlugs ?? [])
            .filter((slug) => !match.matchedTags.includes(slug))
            .map((slug) => (
              <span key={slug} className="for-you-card__tag">
                {SLUG_LABEL.get(slug) ?? slug}
              </span>
            ))}
        </div>

        <div className="for-you-card__actions">
          <Link href={mapHref} className="for-you-card__btn for-you-card__btn--map">
            지도에서 보기
          </Link>
          <button
            type="button"
            className="for-you-card__btn for-you-card__btn--join"
            onClick={handleJoin}
            disabled={entering}
          >
            {entering ? "입장 중…" : "채팅 입장"}
          </button>
        </div>
      </div>
    </article>
  );
}
