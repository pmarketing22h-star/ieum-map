-- =============================================================================
-- IEUM MAP — Phase 5.5.4 B2 optional — messages sender_user_id + INSERT deny
-- DRAFT 010 — DO NOT APPLY without separate approval
-- =============================================================================
-- Context: App chat write is POST /api/rooms/:id/chat (service_role insert).
-- Until this draft is applied, anon/authenticated can still PostgREST INSERT
-- arbitrary nick/session_id (C7 residual from 002_messages.sql).
--
-- Rules for this draft:
--   • ieum-preview ONLY after explicit approval
--   • NO Production · NO auto-run by agents · NO DELETE/TRUNCATE of messages
--   • Keep drafts/migrations 006–009
--   • Preserve all existing message rows (ADD COLUMN nullable)
--   • Rollback A = re-enable client INSERT WITHOUT restoring forge-friendly
--     member stamp semantics (never claim rollback restores spoof)
--
-- Before grants (002 today — analyze):
--   SELECT: anon, authenticated (policy "messages are readable by anon")
--   INSERT: anon, authenticated WITH CHECK (body length only)
--   No sender_user_id column
--
-- After grants (this draft):
--   SELECT: unchanged (clients still read history)
--   INSERT: revoked from PUBLIC/anon/authenticated (table + columns)
--   RESTRICTIVE INSERT deny policy WITH CHECK (false)
--   sender_user_id uuid null — written only by service_role API
--   Clients never UPDATE/DELETE messages
--
-- Residual WITHOUT this SQL (current B2 app-only state):
--   • Direct PostgREST INSERT still forges nick/session
--   • postgres_changes / history cannot attest member badge (no sender col)
--   • Remote member badge + custom avatar in chat remain residual
--   • Open Realtime broadcast still carries nick text spoof (guest-tier OK)
-- =============================================================================

begin;

-- -----------------------------------------------------------------------------
-- 1) Additive column — nullable so existing rows stay valid (no rewrite)
-- -----------------------------------------------------------------------------
alter table public.messages
  add column if not exists sender_user_id uuid null
    references auth.users (id) on delete set null;

comment on column public.messages.sender_user_id is
  'Attested Auth UUID from server chat API only; null = guest. Never client-stamped.';

create index if not exists messages_room_sender_created_idx
  on public.messages (room_id, sender_user_id, created_at desc);

-- -----------------------------------------------------------------------------
-- 2) Revoke client INSERT (table + every column) — keep SELECT
-- -----------------------------------------------------------------------------
revoke insert on table public.messages from public, anon, authenticated;
revoke update on table public.messages from public, anon, authenticated;
revoke delete on table public.messages from public, anon, authenticated;

-- Column-level INSERT/UPDATE revoke (defense if prior col grants exist)
do $$
declare
  col text;
begin
  for col in
    select column_name
    from information_schema.columns
    where table_schema = 'public' and table_name = 'messages'
    order by ordinal_position
  loop
    execute format(
      'revoke insert (%I) on table public.messages from public, anon, authenticated',
      col
    );
    execute format(
      'revoke update (%I) on table public.messages from public, anon, authenticated',
      col
    );
  end loop;
end $$;

-- Keep SELECT for history (anon + authenticated)
grant select on table public.messages to anon, authenticated;

-- -----------------------------------------------------------------------------
-- 3) Drop permissive INSERT policy; add RESTRICTIVE deny
-- -----------------------------------------------------------------------------
drop policy if exists "messages are insertable by anon" on public.messages;

drop policy if exists "messages insert denied for clients" on public.messages;
create policy "messages insert denied for clients"
  on public.messages
  as restrictive
  for insert
  to anon, authenticated
  with check (false);

-- SELECT policy kept (002 name)
-- drop only if recreating — leave "messages are readable by anon" intact

-- -----------------------------------------------------------------------------
-- 4) Optional: clients must not UPDATE sender_user_id even if grants drift
--    (no UPDATE policy = deny under RLS default when no policy)
-- -----------------------------------------------------------------------------

commit;

-- =============================================================================
-- Rollback A (data-preserving — Preview only — DO NOT run casually)
-- =============================================================================
-- begin;
-- drop policy if exists "messages insert denied for clients" on public.messages;
-- -- Re-enable body-length INSERT only (still NO client-writable sender_user_id):
-- grant insert (id, room_id, session_id, nickname, body, created_at)
--   on table public.messages to anon, authenticated;
-- -- Explicitly keep sender_user_id INSERT revoked:
-- revoke insert (sender_user_id) on table public.messages from public, anon, authenticated;
-- create policy "messages are insertable by anon"
--   on public.messages for insert to anon, authenticated
--   with check (
--     char_length(trim(body)) > 0
--     and char_length(body) <= 160
--     and sender_user_id is null
--   );
-- commit;
-- NOTE: Keep column; do NOT DELETE rows; do NOT restore forge of member UUID.
-- App should keep using service_role chat API even after Rollback A.
-- =============================================================================
