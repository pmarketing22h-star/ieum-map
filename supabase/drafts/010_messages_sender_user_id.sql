-- =============================================================================
-- IEUM MAP — Phase 5.5.4 B2.2 C — messages sender_user_id + INSERT deny
-- DRAFT 010 (HARDENED vs live ieum-preview inventory) — DO NOT APPLY without approval
-- Target: ieum-preview ONLY · NO Production · NO DELETE/TRUNCATE of existing rows
-- Keep drafts/migrations 006–009 · $0 · Phase 6 off · no B3/B4
-- Preserve current message rows (baseline count from paste: 12)
--
-- Live Preview facts that drove this revision (user paste, ground truth):
--   • cols: id, room_id, session_id, nickname, body, created_at — NO sender_user_id
--   • anon/authenticated: SELECT T, INSERT T, UPDATE F, DELETE F, TRUNCATE T  ← unexpected
--   • service_role: SELECT F, INSERT F, UPDATE F, DELETE F, TRUNCATE T
--     (RLS bypass true ≠ table GRANT — must GRANT explicitly)
--   • RLS: permissive insertable + readable; RLS on
--   • supabase_realtime publication includes public.messages: FALSE
--
-- App prerequisites (B2.2 A tip 4df385a — already shipped):
--   • POST /api/rooms/:id/chat = service_role ONLY (anon INSERT fallback removed)
--   • Pre-010: legacy insert without sender_user_id after confirmed missing-column
--   • Post-010: write sender_user_id (member=auth.uid, guest=NULL)
--   • DB_MEMBER_CHAT_TRUST_ENABLED stays false until post-apply verify + approval
--
-- Rollback A: NEVER restore client INSERT. Keep deny + column + rows.
--   Recover via app rollback / forward fix / keep trust gate OFF.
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
-- 2) Table privileges — PUBLIC cleanup + revoke client mutate (incl. TRUNCATE)
-- -----------------------------------------------------------------------------
revoke all on table public.messages from public;

-- Live paste: anon/authenticated had TRUNCATE true — revoke explicitly
revoke insert, update, delete, truncate, references, trigger
  on table public.messages from anon, authenticated;
revoke select on table public.messages from public, anon, authenticated;

-- service_role: live paste showed SELECT/INSERT/UPDATE/DELETE false, TRUNCATE true.
-- RLS bypass does NOT imply table GRANT. Grant minimum for chat + room-delete cleanup.
-- UPDATE not required (app never UPDATEs messages) — omit UPDATE.
-- TRUNCATE not required (room delete uses DELETE WHERE room_id) — revoke TRUNCATE.
revoke truncate, references, trigger on table public.messages from service_role;
grant select, insert, delete on table public.messages to service_role;
-- (No GRANT UPDATE to service_role — least privilege)

-- -----------------------------------------------------------------------------
-- 3) Column INSERT/UPDATE — static list (009 lesson) + dynamic loop
-- -----------------------------------------------------------------------------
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

-- Client SELECT for history (include sender_user_id after ADD — attestation key, not secret)
grant select on table public.messages to anon, authenticated;

-- Belt: never leave TRUNCATE on PUBLIC
revoke truncate on table public.messages from public;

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
-- service_role bypasses RLS AND now has explicit SELECT/INSERT/DELETE grants

commit;

-- =============================================================================
-- 5) Realtime publication — safe conditional ADD (separate from privilege txn)
-- =============================================================================
-- Live: public.messages NOT in supabase_realtime → postgres_changes silent.
-- App still uses open broadcast for latency; after 010, DB should be canonical
-- for attested identity (when trust gate ON). Keep SSE hub path unchanged.
-- Free tier: +1 table in publication; chat INSERT volume already exists; no
-- move→DB. Adding messages only increases fanout for chat rows (low vs moves).
--
-- Run AFTER the privilege commit above (or in same session). Idempotent:

do $$
begin
  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'messages'
  ) then
    alter publication supabase_realtime add table public.messages;
  end if;
end $$;

-- Verify (read-only):
--   select * from pg_publication_tables
--   where pubname = 'supabase_realtime' and tablename = 'messages';
-- EXPECT: one row (public.messages)
-- Other publication members: untouched (ADD only when missing)
-- =============================================================================

-- =============================================================================
-- POST-APPLY privilege verify (READ-ONLY) + row preservation
-- =============================================================================
-- select count(*) as message_rows from public.messages;
-- -- EXPECT: >= 12 (same as pre-apply baseline; no row loss)
--
-- select
--   has_table_privilege('anon','public.messages','SELECT') as anon_sel,
--   has_table_privilege('anon','public.messages','INSERT') as anon_ins,
--   has_table_privilege('anon','public.messages','UPDATE') as anon_upd,
--   has_table_privilege('anon','public.messages','DELETE') as anon_del,
--   has_table_privilege('anon','public.messages','TRUNCATE') as anon_trunc,
--   has_table_privilege('authenticated','public.messages','INSERT') as auth_ins,
--   has_table_privilege('authenticated','public.messages','TRUNCATE') as auth_trunc,
--   has_table_privilege('service_role','public.messages','SELECT') as sr_sel,
--   has_table_privilege('service_role','public.messages','INSERT') as sr_ins,
--   has_table_privilege('service_role','public.messages','UPDATE') as sr_upd,
--   has_table_privilege('service_role','public.messages','DELETE') as sr_del,
--   has_table_privilege('service_role','public.messages','TRUNCATE') as sr_trunc;
-- -- EXPECT clients: sel T, ins/upd/del/trunc F
-- -- EXPECT service_role: sel T, ins T, upd F, del T, trunc F
--
-- select c.column_name,
--   has_column_privilege('anon','public.messages',c.column_name,'INSERT') as anon_ins,
--   has_column_privilege('service_role','public.messages',c.column_name,'INSERT') as sr_ins,
--   has_column_privilege('anon','public.messages',c.column_name,'SELECT') as anon_sel
-- from information_schema.columns c
-- where c.table_schema='public' and c.table_name='messages'
-- order by c.ordinal_position;
-- -- EXPECT: anon_ins all F; sr_ins T (or table-level sufficient); anon_sel T incl sender_user_id
--
-- select pol.polname, pol.polcmd, pol.polpermissive,
--   pg_get_expr(pol.polwithcheck, pol.polrelid) as with_check
-- from pg_policy pol where pol.polrelid='public.messages'::regclass;
-- -- EXPECT: restrictive INSERT deny; SELECT readable; NOT old insertable
--
-- select * from pg_publication_tables
-- where pubname='supabase_realtime' and tablename='messages';
-- -- EXPECT: present
--
-- After verify: Preview redeploy (clear absent cache) OR call
-- refreshMessagesSchemaCompatibilityCache(); confirm member chat row has
-- sender_user_id non-null BEFORE flipping DB_MEMBER_CHAT_TRUST_ENABLED.
-- PostgREST schema cache: Supabase Dashboard → Settings → API → Reload schema
--   (or NOTIFY pgrst, 'reload schema';) so sender_user_id is visible to REST.
-- =============================================================================
