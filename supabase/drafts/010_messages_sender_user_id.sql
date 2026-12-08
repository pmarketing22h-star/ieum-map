-- =============================================================================
-- IEUM MAP — Phase 5.5.4 B2.2 A — messages sender_user_id + INSERT deny
-- DRAFT 010 (HARDENED) — DO NOT APPLY without explicit approval
-- Target: ieum-preview ONLY · NO Production · NO DELETE/TRUNCATE of message rows
-- Keep drafts/migrations 006–009 · $0 · Phase 6 off · no B3/B4
--
-- App prerequisites (B2.2 A — shipped before apply):
--   • POST /api/rooms/:id/chat uses service_role ONLY (anon INSERT fallback removed)
--   • Pre-010: legacy insert without sender_user_id after confirmed missing-column
--   • Post-010: writes sender_user_id (member=auth.uid, guest=NULL); UUID write
--     failures are never hidden as success
--   • Clients never send sender_user_id. No backfill of existing rows.
--   • Remote DB member chrome gated OFF until post-apply verify
--     (DB_MEMBER_CHAT_TRUST_ENABLED in src/lib/chat/db-trust.ts)
--
-- session_id remains a tab presence key — NOT an auth secret / join ticket
-- (B3 HMAC tickets are separate; do not overload session_id).
--
-- Why sender_user_id SELECT is public to anon/authenticated:
--   Peers need the attested UUID from history / postgres_changes to show 회원
--   badge + profiles_public enrich AFTER 010. UUID is already a public directory
--   key via profiles_public. Exposure scope = anyone who can read messages
--   (already world-readable SELECT). Not a secret; attestation comes from
--   INSERT deny (only service_role writes the column).
--
-- Rollback A (APPROVED rewrite — REJECT old client INSERT restore):
--   • Keep column + all rows
--   • Keep client INSERT/UPDATE/DELETE blocked + RESTRICTIVE INSERT deny
--   • NEVER reopen forge-friendly client INSERT
--   • Recover via app rollback to server-only chat OR forward fix
--   • Optionally disable member chrome only (DB_MEMBER_CHAT_TRUST_ENABLED=false)
--   • No mass DELETE · no DROP COLUMN
-- =============================================================================

begin;

-- -----------------------------------------------------------------------------
-- 0) Assert RLS stays enabled
-- -----------------------------------------------------------------------------
alter table public.messages enable row level security;

-- -----------------------------------------------------------------------------
-- 1) Additive column — nullable; NO backfill; preserve all existing rows
-- -----------------------------------------------------------------------------
alter table public.messages
  add column if not exists sender_user_id uuid null
    references auth.users (id) on delete set null;

comment on column public.messages.sender_user_id is
  'Attested Auth UUID from server chat API (service_role) only; null = guest, legacy pre-010, or user deleted (ON DELETE SET NULL). Never client-stamped. No backfill.';

create index if not exists messages_room_sender_created_idx
  on public.messages (room_id, sender_user_id, created_at desc);

-- -----------------------------------------------------------------------------
-- 2) Table privileges — PUBLIC cleanup + revoke mutate (incl. TRUNCATE)
-- -----------------------------------------------------------------------------
revoke all on table public.messages from public;
revoke insert, update, delete, truncate, references, trigger
  on table public.messages from anon, authenticated;
revoke select on table public.messages from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- 3) Column INSERT/UPDATE — static list (009 lesson) + dynamic loop
-- -----------------------------------------------------------------------------
-- Known columns after ADD:
--   id, room_id, session_id, nickname, body, created_at, sender_user_id

revoke insert (
  id,
  room_id,
  session_id,
  nickname,
  body,
  created_at,
  sender_user_id
) on table public.messages from public, anon, authenticated;

revoke update (
  id,
  room_id,
  session_id,
  nickname,
  body,
  created_at,
  sender_user_id
) on table public.messages from public, anon, authenticated;

do $$
declare
  col text;
begin
  for col in
    select c.column_name
    from information_schema.columns c
    where c.table_schema = 'public' and c.table_name = 'messages'
    order by c.ordinal_position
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

-- SELECT for history + postgres_changes (include sender_user_id for attestation)
grant select on table public.messages to anon, authenticated;

-- No GRANT INSERT/UPDATE/DELETE/TRUNCATE to anon/authenticated/PUBLIC.
-- service_role: bypasses GRANT/RLS — chat API INSERT + room-delete messages DELETE.

-- -----------------------------------------------------------------------------
-- 4) RLS — drop permissive INSERT; RESTRICTIVE deny; keep SELECT policy
-- -----------------------------------------------------------------------------
drop policy if exists "messages are insertable by anon" on public.messages;

drop policy if exists "messages insert denied for clients" on public.messages;
create policy "messages insert denied for clients"
  on public.messages
  as restrictive
  for insert
  to anon, authenticated
  with check (false);

-- Keep: "messages are readable by anon" (SELECT USING true)
-- No UPDATE/DELETE policies for clients (default deny under RLS)

commit;

-- =============================================================================
-- Realtime publication / postgres_changes (ops check — not auto-run here)
-- =============================================================================
-- Dashboard: Database → Publications → supabase_realtime → include `messages`
-- Or (superuser):
--   alter publication supabase_realtime add table public.messages;
-- Verify:
--   select * from pg_publication_tables where tablename = 'messages';
-- App listens: postgres_changes INSERT filter room_id=eq.{id}
-- =============================================================================

-- =============================================================================
-- PRE-APPLY READ-ONLY inventory (paste on ieum-preview BEFORE apply)
-- =============================================================================
-- select column_name, data_type, is_nullable
-- from information_schema.columns
-- where table_schema='public' and table_name='messages'
-- order by ordinal_position;
-- -- Expect: no sender_user_id yet
--
-- select
--   has_table_privilege('anon','public.messages','INSERT') as anon_ins,
--   has_table_privilege('anon','public.messages','UPDATE') as anon_upd,
--   has_table_privilege('anon','public.messages','DELETE') as anon_del,
--   has_table_privilege('anon','public.messages','TRUNCATE') as anon_trunc,
--   has_table_privilege('authenticated','public.messages','INSERT') as auth_ins;
-- -- Expect today (003): INSERT true; UPDATE/DELETE/TRUNCATE false
--
-- select pol.polname, pol.polcmd, pol.polpermissive,
--   pg_get_expr(pol.polwithcheck, pol.polrelid) as with_check
-- from pg_policy pol where pol.polrelid='public.messages'::regclass;
-- -- Expect: readable SELECT + insertable body-length
--
-- select * from pg_publication_tables where tablename='messages';
-- select count(*) from public.messages;
-- =============================================================================

-- =============================================================================
-- POST-APPLY VERIFY (READ-ONLY first; mutate tests = separate approval)
-- =============================================================================
-- select column_name, data_type, is_nullable
-- from information_schema.columns
-- where table_schema='public' and table_name='messages'
--   and column_name='sender_user_id';
-- -- Expect: uuid, YES
--
-- select count(*) as total,
--   count(sender_user_id) as with_sender,
--   count(*) filter (where sender_user_id is null) as null_sender
-- from public.messages;
-- -- Expect: pre-010 rows all null_sender (no backfill)
--
-- select c.column_name,
--   has_column_privilege('anon','public.messages',c.column_name,'INSERT') as anon_ins,
--   has_column_privilege('anon','public.messages',c.column_name,'UPDATE') as anon_upd,
--   has_column_privilege('authenticated','public.messages',c.column_name,'INSERT') as auth_ins,
--   has_column_privilege('authenticated','public.messages',c.column_name,'UPDATE') as auth_upd,
--   has_column_privilege('anon','public.messages',c.column_name,'SELECT') as anon_sel
-- from information_schema.columns c
-- where c.table_schema='public' and c.table_name='messages'
-- order by c.ordinal_position;
-- -- Expect: all *_ins/*_upd false; *_sel true (incl. sender_user_id)
--
-- select has_table_privilege('anon','public.messages','DELETE') as anon_del,
--        has_table_privilege('anon','public.messages','TRUNCATE') as anon_trunc,
--        has_table_privilege('authenticated','public.messages','DELETE') as auth_del;
-- -- Expect: false
--
-- select pol.polname, pol.polcmd, pol.polpermissive,
--   pg_get_expr(pol.polwithcheck, pol.polrelid) as with_check
-- from pg_policy pol where pol.polrelid='public.messages'::regclass;
-- -- Expect: INSERT restrictive deny (polpermissive=false, with_check=false)
-- -- Expect: SELECT readable remains; NOT old insertable policy
--
-- select conname, pg_get_constraintdef(oid)
-- from pg_constraint
-- where conrelid='public.messages'::regclass and contype='f';
-- -- Expect: sender_user_id → auth.users(id) ON DELETE SET NULL
--
-- select relrowsecurity from pg_class where oid='public.messages'::regclass;
-- -- Expect: true
--
-- After verify: flip DB_MEMBER_CHAT_TRUST_ENABLED=true (separate app approval)
-- + refreshMessagesSchemaCompatibilityCache() / redeploy so absent cache clears
-- =============================================================================
