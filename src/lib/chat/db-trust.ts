/**
 * Phase 5.5.4 B2.2 A — remote DB chat member-trust gate.
 *
 * Default OFF so Preview before SQL 010 stays guest-tier for remote DB rows
 * even if a forged/legacy non-null UUID somehow appeared.
 *
 * Activation (ALL required — flip only after post-apply verify):
 * 1) SQL 010 applied on ieum-preview
 * 2) Post-apply privilege paste: anon/authenticated INSERT/UPDATE/DELETE false
 *    on every messages column + RESTRICTIVE INSERT deny present
 * 3) App persists sender_user_id via service_role (this slice)
 * 4) Set DB_MEMBER_CHAT_TRUST_ENABLED = true in a follow-up after verify
 *    (or approve flipping here once paste-back is archived)
 *
 * Never enable from broadcast claims. No nickname→UUID guessing. No backfill.
 */

/** Remote DB non-null sender_user_id → 회원 chrome. Default false until 010 verify. */
export const DB_MEMBER_CHAT_TRUST_ENABLED = false;

export function isDbMemberChatTrustEnabled(): boolean {
  return DB_MEMBER_CHAT_TRUST_ENABLED;
}
