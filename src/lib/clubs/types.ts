import type { PixelAvatarConfig } from "@/lib/avatar/types";
import type { ClubCapacity, ClubJoinMode, ClubRegionSido } from "./regions";

export type ClubMemberRole = "host" | "admin" | "member";
export type ClubStatus = "active" | "ended";
export type ClubJoinRequestStatus =
  | "pending"
  | "approved"
  | "rejected"
  | "cancelled";

/** Public card fields (anon + authenticated column grant). */
export interface ClubPublicCard {
  id: string;
  name: string;
  intro: string;
  region_sido: ClubRegionSido | string;
  region_sigungu: string | null;
  join_mode: ClubJoinMode | string;
  capacity: number;
  member_count: number;
  status: ClubStatus | string;
  cover_interest_slug: string | null;
  created_at: string;
  interest_tags: string[];
}

/** Extra fields granted only to authenticated (never to guests). */
export interface ClubMemberExtras {
  host_user_id: string | null;
  updated_at: string | null;
  ended_at: string | null;
}

export type ClubDetail = ClubPublicCard & Partial<ClubMemberExtras>;

export interface ClubMembershipState {
  role: ClubMemberRole | string;
  joined_at: string;
}

export interface ClubJoinRequestState {
  id: string;
  status: ClubJoinRequestStatus | string;
  message: string | null;
  created_at: string;
  resolved_at: string | null;
  /** Present for host/admin pending list only (RLS). */
  user_id?: string;
  /** Public display enrich (host/admin pending list). */
  nickname?: string | null;
  avatar?: PixelAvatarConfig | null;
}

/** Roster row — only returned when caller is a club member (RLS). */
export interface ClubMemberView {
  user_id: string;
  role: ClubMemberRole | string;
  joined_at: string;
  nickname: string;
  avatar: PixelAvatarConfig | null;
}

/** Club chat row — membership-gated via list_club_messages / send_club_message. */
export interface ClubChatMessage {
  id: string;
  club_id: string;
  sender_user_id: string | null;
  body: string;
  created_at: string;
  nickname: string;
  avatar: PixelAvatarConfig | null;
  /** Current club role for badge; null if left/tombstoned. */
  role: ClubMemberRole | string | null;
}

export interface CreateClubInput {
  name: string;
  intro: string;
  region_sido: ClubRegionSido;
  region_sigungu: string | null;
  join_mode: ClubJoinMode;
  capacity: ClubCapacity;
  tag_slugs: string[];
  cover_interest_slug: string | null;
}

export interface ClubListQuery {
  page: number;
  limit: number;
  region_sido: string | null;
  join_mode: ClubJoinMode | null;
  tag: string | null;
  q: string | null;
  mine: boolean;
}

/**
 * Phase 8.6 — mine list card. Public club fields + caller's membership.
 * Returned only from GET /api/clubs?mine=1 (never invents membership).
 */
export type ClubMineCard = ClubPublicCard & {
  membership: ClubMembershipState;
};

/** Own pending approval request + public club card (mine panel / FOR YOU exclude). */
export interface ClubPendingJoinItem {
  request: Pick<
    ClubJoinRequestState,
    "id" | "status" | "message" | "created_at" | "resolved_at"
  >;
  club: ClubPublicCard;
}
