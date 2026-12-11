/**
 * Phase 5.5.4 B2.2 F — remote DB chat member-trust gate.
 *
 * ON after: SQL 010 on ieum-preview · privilege paste OK · service_role persist
 * · member UUID / guest NULL verified · receive path hardened (broadcast ≠ display).
 *
 * Never enable from broadcast claims. No nickname→UUID guessing. No backfill.
 * NULL sender_user_id stays unattested. Profile fetch fail → guest chrome safe.
 */

/** Remote DB non-null sender_user_id → 회원 chrome (+ profiles_public avatar). */
export const DB_MEMBER_CHAT_TRUST_ENABLED = true;

export function isDbMemberChatTrustEnabled(): boolean {
  return DB_MEMBER_CHAT_TRUST_ENABLED;
}
