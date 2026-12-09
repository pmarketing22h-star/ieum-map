"use client";

import { INTEREST_CATALOG } from "@/lib/auth/interests";
import {
  clubJoinModeLabel,
  clubRegionLabel,
} from "@/lib/clubs/labels";
import type { ClubPublicCard } from "@/lib/clubs/types";
import { ClubCoverArt } from "@/components/clubs/ClubCoverArt";

const SLUG_LABEL = new Map(INTEREST_CATALOG.map((t) => [t.slug, t.labelKo]));

interface ClubCardProps {
  club: ClubPublicCard;
  /** Highlight tags that match the viewer's interests. */
  matchedTags?: string[];
  onJoinIntent?: () => void;
}

/**
 * Phase 8.3 — public club card (list only; detail/join UI deferred to 8.4).
 */
export function ClubCard({ club, matchedTags = [], onJoinIntent }: ClubCardProps) {
  const coverSlug =
    club.cover_interest_slug?.trim() || club.interest_tags[0] || "social";
  const region = [
    clubRegionLabel(club.region_sido),
    club.region_sigungu?.trim() || null,
  ]
    .filter(Boolean)
    .join(" · ");
  const matched = new Set(matchedTags);

  return (
    <article className="ieum-club-card" data-club-id={club.id}>
      <div className="ieum-club-card__cover" aria-hidden={false}>
        <ClubCoverArt
          slug={coverSlug}
          title={`${club.name} 커버`}
          className="ieum-club-card__cover-art"
        />
      </div>
      <div className="ieum-club-card__body">
        <div className="ieum-club-card__title-row">
          <h3 className="ieum-club-card__name">{club.name}</h3>
          <span
            className={
              club.join_mode === "open"
                ? "ieum-club-card__mode ieum-club-card__mode--open"
                : "ieum-club-card__mode ieum-club-card__mode--approval"
            }
          >
            {clubJoinModeLabel(club.join_mode)}
          </span>
        </div>
        <p className="ieum-club-card__intro">{club.intro}</p>
        <p className="ieum-club-card__meta">
          <span>{region}</span>
          <span aria-hidden>·</span>
          <span>
            {club.member_count}/{club.capacity}명
          </span>
        </p>
        {club.interest_tags.length > 0 ? (
          <ul className="ieum-club-card__tags" aria-label="관심사">
            {club.interest_tags.map((slug) => (
              <li
                key={slug}
                className={
                  matched.has(slug)
                    ? "ieum-club-card__tag ieum-club-card__tag--match"
                    : "ieum-club-card__tag"
                }
              >
                {SLUG_LABEL.get(slug) ?? slug}
              </li>
            ))}
          </ul>
        ) : null}
        {onJoinIntent ? (
          <div className="ieum-club-card__actions">
            <button
              type="button"
              className="ieum-club-card__join"
              onClick={onJoinIntent}
            >
              가입하기
            </button>
          </div>
        ) : null}
      </div>
    </article>
  );
}
