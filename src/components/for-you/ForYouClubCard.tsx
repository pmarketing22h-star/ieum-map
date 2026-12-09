"use client";

import Link from "next/link";
import { ClubCoverArt } from "@/components/clubs/ClubCoverArt";
import { INTEREST_CATALOG } from "@/lib/auth/interests";
import {
  clubJoinModeLabel,
  clubRegionLabel,
} from "@/lib/clubs/labels";
import type { ForYouClubItem } from "@/lib/matching";

const SLUG_LABEL = new Map(INTEREST_CATALOG.map((t) => [t.slug, t.labelKo]));

interface ForYouClubCardProps {
  item: ForYouClubItem;
}

/**
 * Phase 8.6 — FOR YOU club recommendation card.
 * Purple star = real interest overlap only (never fake / never already joined).
 */
export function ForYouClubCard({ item }: ForYouClubCardProps) {
  const { club, match } = item;
  const coverSlug =
    club.cover_interest_slug?.trim() || club.interest_tags[0] || "social";
  const region = [
    clubRegionLabel(club.region_sido),
    club.region_sigungu?.trim() || null,
  ]
    .filter(Boolean)
    .join(" · ");
  const href = `/clubs/${club.id}`;

  return (
    <article className="for-you-card for-you-card--club">
      <div className="for-you-card__sprite-wrap" aria-hidden>
        <ClubCoverArt
          slug={coverSlug}
          title=""
          className="for-you-card__club-cover"
        />
      </div>

      <div className="for-you-card__body">
        <p className="for-you-card__eyebrow">
          <span className="for-you-card__match-star" aria-hidden>
            ✦
          </span>
          클럽 · {clubJoinModeLabel(club.join_mode)}
          {` · ${club.member_count}/${club.capacity}명`}
        </p>
        <h3 className="for-you-card__title">{club.name}</h3>
        <p className="for-you-card__meta">{region}</p>
        {club.intro ? (
          <p className="for-you-card__place">{club.intro}</p>
        ) : null}

        <div className="for-you-card__tags" aria-label="일치 취향">
          {match.matchedTags.map((slug) => (
            <span
              key={slug}
              className="for-you-card__tag for-you-card__tag--match"
            >
              {SLUG_LABEL.get(slug) ?? slug}
            </span>
          ))}
          {club.interest_tags
            .filter((slug) => !match.matchedTags.includes(slug))
            .map((slug) => (
              <span key={slug} className="for-you-card__tag">
                {SLUG_LABEL.get(slug) ?? slug}
              </span>
            ))}
        </div>

        <div className="for-you-card__actions">
          <Link href={href} className="for-you-card__btn for-you-card__btn--join">
            클럽 보기
          </Link>
        </div>
      </div>
    </article>
  );
}
