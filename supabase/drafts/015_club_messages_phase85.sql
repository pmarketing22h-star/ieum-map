-- =============================================================================
-- IEUM MAP — Phase 8.5.1 I:EUM CLUB chat (DRAFT 015-R1)
-- =============================================================================
-- DO NOT AUTO-RUN. Preview (ieum-preview) only after explicit user
-- 「Phase 8.5.1 SQL OK — apply Preview」. Never Production. ₩0.
--
-- Design (8.5.0 approved tip 07f2a71 · apply WITHHELD → R1 harden):
--   /cursor/stores/bc-fa7ed586-b54e-4865-aedd-7506cfa9fccd/docs/ieum-map-phase850-club-chat-design.md
-- Report:
--   /cursor/stores/bc-fa7ed586-b54e-4865-aedd-7506cfa9fccd/docs/ieum-map-phase851-club-chat-sql-r1.md
-- Priors: Phase 8.0/8.1 D6–D7 · SQL 010 (messages attest deny) · SQL 014 (clubs)
-- Tip base: 07f2a71 (8.5.0 draft) → this R1
--   (PR #11 · cursor/pixel-maplibre-phase21-af12 ONLY)
--
-- Depends on: public.clubs + public.club_members + is_club_member +
--   club_require_completed_member (014-R2 applied).
-- Does NOT modify 006–014 behavior, rooms, messages, Presence, member_saves.
-- Does NOT create club_notices (D7 separate later).
-- Does NOT implement 90-day auto-delete (retention = policy review only).
-- Does NOT ship Next chat API/UI (later phase after apply).
-- Does NOT ADD club_messages to supabase_realtime (poll-first; CLUB RT needs
--   SEPARATE approval after kick/DELETE exposure review). MAP messages RT untouched.
--
-- Locked (from Phase 8.0 OK · D6/D7 + 8.5.0 + 8.5.1 R1):
--   D6 poll-first; no automatic CLUB Realtime publication ADD
--   D7 90d retention design; auto-purge needs later approval; notices separate
--   Members only list/send via JWT RPCs; leave/kick blocks; ended = read-only
--   Policy: NEW members MAY read prior club history (no joined_at filter)
--   sender_user_id := auth.uid() server-side (never client)
--   Text-only body 1–160 (CHAT_RATE / room chat parity)
--   Rate-limit: per-club + per-user cross-club; clock_timestamp() after locks
--
-- Identity: Auth UUID only via auth.uid(). Never store email/phone/real name.
-- Writes/reads: SECURITY DEFINER RPCs only (search_path=''). No client table
--   SELECT/INSERT/UPDATE/DELETE/TRUNCATE. No service_role INSERT/UPDATE/DELETE/TRUNCATE.
-- Atomic: single BEGIN…COMMIT (mid-fail rolls all back).
-- Lock order (align with 014 leave/kick/end):
--   1) club advisory  pg_advisory_xact_lock(8140002, hashtext(club_id))
--   2) user advisory  pg_advisory_xact_lock(8140001, hashtext(user_id))
-- =============================================================================

begin;

-- -----------------------------------------------------------------------------
-- 0) Prerequisites + abort if unexpected existing objects
-- -----------------------------------------------------------------------------
do $$
begin
  if to_regclass('public.clubs') is null
    or to_regclass('public.club_members') is null
  then
    raise exception
      'club_messages_015_clubs_missing: apply 014 (clubs) before 015'
      using errcode = '42P01';
  end if;

  if to_regprocedure('public.is_club_member(uuid)') is null
    or to_regprocedure('public.club_require_completed_member()') is null
  then
    raise exception
      'club_messages_015_helpers_missing: 014 helpers is_club_member / club_require_completed_member required'
      using errcode = '42883';
  end if;

  if to_regclass('public.club_messages') is not null then
    raise exception
      'club_messages_015_exists_abort: club_messages already exists — refuse unknown RLS/grants; drop only with explicit approval, then re-apply 015'
      using errcode = '42P07';
  end if;

  if to_regprocedure('public.send_club_message(uuid,text)') is not null
    or to_regprocedure('public.list_club_messages(uuid,timestamptz,uuid,integer)') is not null
  then
    raise exception
      'club_messages_015_func_exists_abort: club chat functions already exist — refuse silent overwrite'
      using errcode = '42P13';
  end if;
end $$;

-- -----------------------------------------------------------------------------
-- 1) club_messages (separate from public.messages)
-- -----------------------------------------------------------------------------
create table public.club_messages (
  id uuid primary key default gen_random_uuid(),
  club_id uuid not null references public.clubs (id) on delete cascade,
  -- Attested Auth UUID from send_club_message ONLY.
  -- Nullable so profiles ON DELETE SET NULL can tombstone display ("탈퇴한 회원").
  -- RPC always inserts auth.uid() (never null on send). Never client-stamped.
  sender_user_id uuid null references public.profiles (user_id) on delete set null,
  body text not null,
  -- Default unused by RPC (RPC stamps clock_timestamp() after advisory locks).
  created_at timestamptz not null default clock_timestamp(),
  constraint club_messages_body_len
    check (
      body = btrim(body)
      and char_length(body) between 1 and 160
    )
);

comment on table public.club_messages is
  'Phase 8.5.1 CLUB chat — members-only text. Separate from public.messages. RPC-only list/send. No guest columns. No media. Poll-first (no Realtime ADD).';

comment on column public.club_messages.sender_user_id is
  'Attested Auth UUID from send_club_message (auth.uid()) only. Null only after profile delete (ON DELETE SET NULL). Never client-stamped.';

comment on column public.club_messages.body is
  'Text only 1–160 chars (CHAT_RATE / room chat parity). No image/file/voice upload columns.';

comment on column public.club_messages.created_at is
  'Stamped with clock_timestamp() inside send_club_message AFTER advisory locks (not transaction-start now()).';

-- Pagination / history: club + time + id
create index club_messages_club_created_id_idx
  on public.club_messages (club_id, created_at desc, id desc);

-- Per-club rate-limit lookups: recent sends by (club, sender)
create index club_messages_club_sender_created_idx
  on public.club_messages (club_id, sender_user_id, created_at desc);

-- Cross-club per-user rate-limit lookups (alternating-club bypass)
create index club_messages_sender_created_idx
  on public.club_messages (sender_user_id, created_at desc);

-- -----------------------------------------------------------------------------
-- 2) RLS — FORCE; member SELECT policy as belt; deny client mutate
--    Table SELECT grant is REVOKED (RPC-only reads). Policy remains so an
--    accidental re-grant still requires is_club_member.
-- -----------------------------------------------------------------------------
alter table public.club_messages enable row level security;
alter table public.club_messages force row level security;

-- Active OR ended: remaining members may read history (incl. NEW members → prior).
-- Leave/kick deletes club_members → is_club_member false → no SELECT.
create policy "club_messages select member"
  on public.club_messages for select
  to authenticated
  using (public.is_club_member(club_id));

create policy "club_messages insert denied for clients"
  on public.club_messages as restrictive for insert
  to anon, authenticated
  with check (false);

create policy "club_messages update denied for clients"
  on public.club_messages as restrictive for update
  to anon, authenticated
  using (false)
  with check (false);

create policy "club_messages delete denied for clients"
  on public.club_messages as restrictive for delete
  to anon, authenticated
  using (false);

-- -----------------------------------------------------------------------------
-- 3) Grants — RPC-only path; no client table SELECT; no service_role mutate
-- -----------------------------------------------------------------------------
revoke all on table public.club_messages from public, anon, authenticated;

revoke select, insert, update, delete, truncate, references, trigger
  on table public.club_messages from public, anon, authenticated;

-- Column belt (static + dynamic) — same spirit as 010 / 014-R2
revoke insert (
  id, club_id, sender_user_id, body, created_at
) on table public.club_messages from public, anon, authenticated;

revoke update (
  id, club_id, sender_user_id, body, created_at
) on table public.club_messages from public, anon, authenticated;

do $$
declare
  col text;
begin
  for col in
    select c.column_name
    from information_schema.columns c
    where c.table_schema = 'public' and c.table_name = 'club_messages'
    order by c.ordinal_position
  loop
    execute format(
      'revoke insert (%I) on table public.club_messages from public, anon, authenticated',
      col
    );
    execute format(
      'revoke update (%I) on table public.club_messages from public, anon, authenticated',
      col
    );
  end loop;
end $$;

-- service_role: SELECT only (ops/monitor). No INSERT/UPDATE/DELETE/TRUNCATE.
-- Club chat writes/reads go through authenticated JWT RPCs (DEFINER), not service_role DML.
revoke all on table public.club_messages from service_role;
revoke insert, update, delete, truncate, references, trigger
  on table public.club_messages from service_role;
grant select on table public.club_messages to service_role;

revoke truncate on table public.club_messages from public;

-- -----------------------------------------------------------------------------
-- 4) RPCs — send (write) + list (cursor read) — authenticated JWT only
-- -----------------------------------------------------------------------------

-- send_club_message: members of ACTIVE clubs only; rate-limit; stamp auth.uid()
create function public.send_club_message(
  p_club_id uuid,
  p_body text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid;
  c_status text;
  cleaned text;
  recent_club_n int;
  recent_user_n int;
  dup_hit boolean;
  repeat_n int;
  new_id uuid;
  new_created timestamptz;
  now_ts timestamptz;
begin
  uid := public.club_require_completed_member();

  if p_club_id is null then
    raise exception 'club_chat_club_required' using errcode = '22023';
  end if;

  cleaned := btrim(coalesce(p_body, ''));
  if cleaned = '' then
    raise exception 'club_chat_blank' using errcode = '22023';
  end if;
  if char_length(cleaned) > 160 then
    raise exception 'club_chat_too_long' using errcode = '22023';
  end if;

  -- Align with 014 leave/kick/end: club → user (serialize send vs kick/leave/end)
  perform pg_advisory_xact_lock(8140002, hashtext(p_club_id::text));
  perform pg_advisory_xact_lock(8140001, hashtext(uid::text));

  -- Wall-clock AFTER locks (now() is xact-start; would under-count concurrent spam)
  now_ts := clock_timestamp();

  select c.status into c_status
  from public.clubs c
  where c.id = p_club_id
  for share;
  if c_status is null then
    raise exception 'club_not_found' using errcode = 'P0002';
  end if;

  if not exists (
    select 1 from public.club_members m
    where m.club_id = p_club_id and m.user_id = uid
  ) then
    raise exception 'club_not_member' using errcode = '42501';
  end if;

  -- Ended = read-only for remaining members
  if c_status is distinct from 'active' then
    raise exception 'club_chat_read_only' using errcode = '42501';
  end if;

  -- -------------------------------------------------------------------------
  -- Rate-limit inspired by CHAT_RATE (src/lib/chat/rate-limit.ts) / SQL 010 path
  --   maxLength 160 (CHECK + above)
  --   burst 5 / ~0.5 msg/s → ≤5 sends in last 10s (per club AND cross-club)
  --   dupWindow 5s → identical body blocked (per club)
  --   repeatCount 3 / 30s → same body ≥3 in window blocked (per club)
  -- Cross-club burst blocks alternating-club spam bypass of the per-club cap.
  -- -------------------------------------------------------------------------
  select count(*)::int into recent_club_n
  from public.club_messages m
  where m.club_id = p_club_id
    and m.sender_user_id = uid
    and m.created_at >= now_ts - interval '10 seconds';
  if recent_club_n >= 5 then
    raise exception 'club_chat_rate_burst' using errcode = '54000';
  end if;

  select count(*)::int into recent_user_n
  from public.club_messages m
  where m.sender_user_id = uid
    and m.created_at >= now_ts - interval '10 seconds';
  if recent_user_n >= 5 then
    raise exception 'club_chat_rate_user_burst' using errcode = '54000';
  end if;

  select exists (
    select 1
    from public.club_messages m
    where m.club_id = p_club_id
      and m.sender_user_id = uid
      and m.body = cleaned
      and m.created_at >= now_ts - interval '5 seconds'
  ) into dup_hit;
  if dup_hit then
    raise exception 'club_chat_rate_dup' using errcode = '54000';
  end if;

  select count(*)::int into repeat_n
  from public.club_messages m
  where m.club_id = p_club_id
    and m.sender_user_id = uid
    and m.body = cleaned
    and m.created_at >= now_ts - interval '30 seconds';
  if repeat_n >= 2 then
    -- this send would be the 3rd identical body in 30s
    raise exception 'club_chat_rate_repeat' using errcode = '54000';
  end if;

  insert into public.club_messages (
    club_id,
    sender_user_id,
    body,
    created_at
  ) values (
    p_club_id,
    uid,              -- never client-supplied
    cleaned,
    clock_timestamp() -- wall clock after rate checks
  )
  returning id, created_at into new_id, new_created;

  return jsonb_build_object(
    'id', new_id,
    'club_id', p_club_id,
    'sender_user_id', uid,
    'body', cleaned,
    'created_at', new_created
  );
end;
$$;

comment on function public.send_club_message(uuid, text) is
  'Members-only club chat send. Stamps sender_user_id=auth.uid(). Active only. Per-club + cross-club burst via clock_timestamp() after club→user advisories. Text 1–160.';

-- list_club_messages: membership-gated cursor page (created_at,id desc)
-- NEW members may read prior club history (no joined_at lower bound).
create function public.list_club_messages(
  p_club_id uuid,
  p_before_created_at timestamptz default null,
  p_before_id uuid default null,
  p_limit integer default 40
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  uid uuid;
  lim int;
  rows jsonb;
begin
  uid := auth.uid();
  if uid is null then
    raise exception 'club_not_authenticated' using errcode = '42501';
  end if;
  if p_club_id is null then
    raise exception 'club_chat_club_required' using errcode = '22023';
  end if;

  if not public.is_club_member(p_club_id) then
    raise exception 'club_not_member' using errcode = '42501';
  end if;

  -- Soft page 30–50; clamp 1–50
  lim := least(greatest(coalesce(p_limit, 40), 1), 50);

  -- Cursor: strictly older than (created_at, id) when created_at provided.
  -- If id omitted, treat as "older than created_at" only (no NULL tuple compare).
  select coalesce(jsonb_agg(row_to_json(q)::jsonb), '[]'::jsonb)
  into rows
  from (
    select
      m.id,
      m.club_id,
      m.sender_user_id,
      m.body,
      m.created_at
    from public.club_messages m
    where m.club_id = p_club_id
      and (
        p_before_created_at is null
        or m.created_at < p_before_created_at
        or (
          p_before_id is not null
          and m.created_at = p_before_created_at
          and m.id < p_before_id
        )
      )
    order by m.created_at desc, m.id desc
    limit lim
  ) q;

  return jsonb_build_object(
    'club_id', p_club_id,
    'messages', rows,
    'limit', lim
  );
end;
$$;

comment on function public.list_club_messages(uuid, timestamptz, uuid, integer) is
  'Members-only cursor history (created_at,id desc). New members may read prior history. Leave/kick → club_not_member. Ended members still read. RPC-only (no table SELECT grant).';

revoke all on function public.send_club_message(uuid, text) from public, anon;
revoke all on function public.list_club_messages(uuid, timestamptz, uuid, integer) from public, anon;

grant execute on function public.send_club_message(uuid, text) to authenticated;
grant execute on function public.list_club_messages(uuid, timestamptz, uuid, integer) to authenticated;

-- -----------------------------------------------------------------------------
-- 5) COMMIT-time assertions (RPC-only + least privilege + PUBLIC ACL)
-- -----------------------------------------------------------------------------
do $$
declare
  r record;
  public_priv boolean;
  public_col_priv boolean;
  col_name text;
  foid oid;
  prosecdef boolean;
  owner_ok boolean;
  helper text;
  rt_club boolean;
  definer_funcs text[] := array[
    'send_club_message(uuid,text)',
    'list_club_messages(uuid,timestamptz,uuid,integer)'
  ];
begin
  select c.relrowsecurity, c.relforcerowsecurity
  into r
  from pg_class c
  where c.oid = 'public.club_messages'::regclass;
  if r.relrowsecurity is not true or r.relforcerowsecurity is not true then
    raise exception 'club_messages_015_assert_force_rls_failed'
      using errcode = '42501';
  end if;

  -- anon: no table privileges
  if has_table_privilege('anon', 'public.club_messages', 'SELECT')
    or has_table_privilege('anon', 'public.club_messages', 'INSERT')
    or has_table_privilege('anon', 'public.club_messages', 'UPDATE')
    or has_table_privilege('anon', 'public.club_messages', 'DELETE')
    or has_table_privilege('anon', 'public.club_messages', 'TRUNCATE')
  then
    raise exception 'club_messages_015_assert_anon_denied_failed'
      using errcode = '42501';
  end if;

  -- authenticated: RPC-only — NO table SELECT / DML / TRUNCATE
  if has_table_privilege('authenticated', 'public.club_messages', 'SELECT')
    or has_table_privilege('authenticated', 'public.club_messages', 'INSERT')
    or has_table_privilege('authenticated', 'public.club_messages', 'UPDATE')
    or has_table_privilege('authenticated', 'public.club_messages', 'DELETE')
    or has_table_privilege('authenticated', 'public.club_messages', 'TRUNCATE')
  then
    raise exception 'club_messages_015_assert_no_client_table_priv_failed'
      using errcode = '42501';
  end if;

  -- ALL columns: deny INSERT/UPDATE for anon + authenticated
  for col_name in
    select a.attname
    from pg_attribute a
    where a.attrelid = 'public.club_messages'::regclass
      and a.attnum > 0
      and not a.attisdropped
  loop
    if has_column_privilege('anon', 'public.club_messages', col_name, 'INSERT')
      or has_column_privilege('anon', 'public.club_messages', col_name, 'UPDATE')
      or has_column_privilege('authenticated', 'public.club_messages', col_name, 'INSERT')
      or has_column_privilege('authenticated', 'public.club_messages', col_name, 'UPDATE')
      or has_column_privilege('anon', 'public.club_messages', col_name, 'SELECT')
      or has_column_privilege('authenticated', 'public.club_messages', col_name, 'SELECT')
    then
      raise exception 'club_messages_015_assert_col_no_client_priv_failed: %', col_name
        using errcode = '42501';
    end if;
  end loop;

  -- PUBLIC role ACL must be empty (table)
  select exists (
    select 1
    from pg_class c
    cross join lateral aclexplode(
      coalesce(c.relacl, acldefault('r'::"char", c.relowner))
    ) as a(grantor, grantee, privilege_type, is_grantable)
    where c.oid = 'public.club_messages'::regclass
      and a.grantee = 0
      and a.privilege_type in (
        'SELECT', 'INSERT', 'UPDATE', 'DELETE', 'TRUNCATE',
        'REFERENCES', 'TRIGGER'
      )
  ) into public_priv;
  if public_priv then
    raise exception 'club_messages_015_assert_public_revoked_failed'
      using errcode = '42501';
  end if;

  -- PUBLIC column ACL empty when attacl set
  select exists (
    select 1
    from pg_attribute att
    cross join lateral aclexplode(
      coalesce(att.attacl, acldefault('c'::"char", (
        select c.relowner from pg_class c where c.oid = att.attrelid
      )))
    ) as a(grantor, grantee, privilege_type, is_grantable)
    where att.attrelid = 'public.club_messages'::regclass
      and att.attnum > 0
      and not att.attisdropped
      and att.attacl is not null
      and a.grantee = 0
      and a.privilege_type in ('SELECT', 'INSERT', 'UPDATE', 'REFERENCES')
  ) into public_col_priv;
  if public_col_priv then
    raise exception 'club_messages_015_assert_public_col_revoked_failed'
      using errcode = '42501';
  end if;

  -- RPC allowlist
  if has_function_privilege('anon', 'public.send_club_message(uuid,text)', 'EXECUTE')
    or has_function_privilege('anon', 'public.list_club_messages(uuid,timestamptz,uuid,integer)', 'EXECUTE')
  then
    raise exception 'club_messages_015_assert_anon_rpc_denied_failed'
      using errcode = '42501';
  end if;
  if not has_function_privilege('authenticated', 'public.send_club_message(uuid,text)', 'EXECUTE')
    or not has_function_privilege(
      'authenticated',
      'public.list_club_messages(uuid,timestamptz,uuid,integer)',
      'EXECUTE'
    )
  then
    raise exception 'club_messages_015_assert_auth_rpc_grant_failed'
      using errcode = '42501';
  end if;

  -- service_role: SELECT only; no INSERT/UPDATE/DELETE/TRUNCATE
  if not has_table_privilege('service_role', 'public.club_messages', 'SELECT') then
    raise exception 'club_messages_015_assert_service_role_select_failed'
      using errcode = '42501';
  end if;
  if has_table_privilege('service_role', 'public.club_messages', 'INSERT')
    or has_table_privilege('service_role', 'public.club_messages', 'UPDATE')
    or has_table_privilege('service_role', 'public.club_messages', 'DELETE')
    or has_table_privilege('service_role', 'public.club_messages', 'TRUNCATE')
  then
    raise exception 'club_messages_015_assert_service_role_mutate_denied_failed'
      using errcode = '42501';
  end if;

  foreach helper in array definer_funcs loop
    select p.oid, p.prosecdef into foid, prosecdef
    from pg_proc p
    where p.oid = ('public.' || helper)::regprocedure;
    if prosecdef is not true then
      raise exception 'club_messages_015_assert_definer_failed: %', helper
        using errcode = '42501';
    end if;
    select (rol.rolbypassrls or rol.rolsuper) into owner_ok
    from pg_proc p
    join pg_roles rol on rol.oid = p.proowner
    where p.oid = foid;
    if owner_ok is not true then
      raise exception
        'club_messages_015_assert_owner_bypassrls_or_superuser_failed: %',
        helper
        using errcode = '42501';
    end if;
  end loop;

  -- R1: club_messages must NOT be in supabase_realtime (poll-first; no auto ADD)
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    select exists (
      select 1
      from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = 'club_messages'
    ) into rt_club;
    if rt_club then
      raise exception 'club_messages_015_assert_realtime_not_added_failed'
        using errcode = '42501';
    end if;
  end if;

  -- Residual belt: do not weaken rooms / messages (MAP chat RT / privileges)
  if to_regclass('public.rooms') is not null then
    if has_column_privilege('anon', 'public.rooms', 'host_token_hash', 'SELECT') then
      raise exception 'club_messages_015_assert_rooms_hash_leaked'
        using errcode = '42501';
    end if;
  end if;
  if to_regclass('public.messages') is not null then
    if has_table_privilege('anon', 'public.messages', 'INSERT')
      or has_table_privilege('authenticated', 'public.messages', 'INSERT')
    then
      raise exception 'club_messages_015_assert_messages_client_insert_regressed'
        using errcode = '42501';
    end if;
  end if;
end $$;

commit;

-- =============================================================================
-- Realtime — POLL-FIRST (R1). NO automatic publication ADD.
-- =============================================================================
-- D6 / 8.5.1: app polls via list_club_messages (cursor). Do NOT add
-- public.club_messages to supabase_realtime in this draft.
-- Future CLUB Realtime needs SEPARATE user approval after kick/DELETE
-- exposure review (Realtime may deliver rows after membership ends until
-- channel drop). MAP public.messages Realtime publication is NOT modified.
--
-- Verify (read-only; expect ZERO rows for club_messages):
--   select * from pg_publication_tables
--   where pubname = 'supabase_realtime' and tablename = 'club_messages';
-- EXPECT: 0 rows
--
-- MAP residual (do not change):
--   select * from pg_publication_tables
--   where pubname = 'supabase_realtime' and tablename = 'messages';

-- =============================================================================
-- PRE-CHECK (read-only; run BEFORE apply) — expect deps true / messages absent
-- =============================================================================
-- select to_regclass('public.clubs') is not null as clubs_ok;
-- select to_regclass('public.club_members') is not null as members_ok;
-- select to_regprocedure('public.is_club_member(uuid)') is not null as helper_ok;
-- select to_regclass('public.club_messages') is not null as messages_exists; -- expect false
-- select to_regprocedure('public.send_club_message(uuid,text)') is not null as send_exists; -- false
-- select to_regprocedure('public.list_club_messages(uuid,timestamptz,uuid,integer)') is not null as list_exists; -- false
-- -- residual rooms/messages belt unchanged:
-- select
--   has_column_privilege('anon','public.rooms','host_token_hash','SELECT') as anon_hash, -- false
--   has_table_privilege('anon','public.messages','INSERT') as anon_msg_ins,             -- false
--   has_table_privilege('authenticated','public.messages','INSERT') as auth_msg_ins;    -- false
-- -- MAP Realtime residual (untouched by 015):
-- select count(*) as messages_rt
-- from pg_publication_tables
-- where pubname='supabase_realtime' and tablename='messages';

-- =============================================================================
-- POST-VERIFY (after approved Preview apply) — DO NOT RUN until SQL OK + apply
-- =============================================================================
-- select to_regclass('public.club_messages') is not null as club_messages_ok;
-- select column_name from information_schema.columns
-- where table_schema='public' and table_name='club_messages' order by ordinal_position;
-- -- EXPECT: id, club_id, sender_user_id, body, created_at
--
-- select relname, relrowsecurity, relforcerowsecurity
-- from pg_class where relname = 'club_messages';
-- -- EXPECT: rls true, force true
--
-- select
--   has_table_privilege('anon','public.club_messages','SELECT') as anon_sel,          -- false
--   has_table_privilege('anon','public.club_messages','INSERT') as anon_ins,          -- false
--   has_table_privilege('authenticated','public.club_messages','SELECT') as auth_sel, -- false (RPC-only)
--   has_table_privilege('authenticated','public.club_messages','INSERT') as auth_ins, -- false
--   has_table_privilege('authenticated','public.club_messages','UPDATE') as auth_upd, -- false
--   has_table_privilege('authenticated','public.club_messages','DELETE') as auth_del, -- false
--   has_table_privilege('authenticated','public.club_messages','TRUNCATE') as auth_tr, -- false
--   has_table_privilege('service_role','public.club_messages','SELECT') as sr_sel,     -- true
--   has_table_privilege('service_role','public.club_messages','INSERT') as sr_ins,     -- false
--   has_table_privilege('service_role','public.club_messages','UPDATE') as sr_upd,     -- false
--   has_table_privilege('service_role','public.club_messages','DELETE') as sr_del,     -- false
--   has_table_privilege('service_role','public.club_messages','TRUNCATE') as sr_trunc, -- false
--   has_function_privilege('authenticated','public.send_club_message(uuid,text)','EXECUTE') as auth_send, -- true
--   has_function_privilege('anon','public.send_club_message(uuid,text)','EXECUTE') as anon_send, -- false
--   has_function_privilege('authenticated','public.list_club_messages(uuid,timestamptz,uuid,integer)','EXECUTE') as auth_list, -- true
--   has_function_privilege('anon','public.list_club_messages(uuid,timestamptz,uuid,integer)','EXECUTE') as anon_list; -- false
--
-- -- ALL columns client write/select deny sample:
-- select a.attname,
--   has_column_privilege('authenticated','public.club_messages',a.attname,'SELECT') as auth_c_sel,
--   has_column_privilege('authenticated','public.club_messages',a.attname,'INSERT') as auth_c_ins
-- from pg_attribute a
-- where a.attrelid='public.club_messages'::regclass and a.attnum>0 and not a.attisdropped
-- order by a.attnum;
-- -- EXPECT: all auth_c_sel/auth_c_ins false
--
-- select count(*) as club_rt
-- from pg_publication_tables
-- where pubname='supabase_realtime' and tablename='club_messages';
-- -- EXPECT: 0 (poll-first; no ADD)
--
-- select count(*) as messages_rt
-- from pg_publication_tables
-- where pubname='supabase_realtime' and tablename='messages';
-- -- EXPECT: unchanged from pre-apply (015 does not touch MAP RT)
--
-- -- Behavioral (JWT; not auto):
-- --   guest/anon → no SELECT / no EXECUTE
-- --   non-member / pending → club_not_member
-- --   member/admin/host active → send OK; list returns row (prior history OK for new member)
-- --   leave/kick → list denied
-- --   ended + still member → list OK; send → club_chat_read_only
-- --   sender spoof via client INSERT → privilege deny
-- --   spam: 6th in 10s → club_chat_rate_burst; alternating clubs → club_chat_rate_user_burst
-- --   pagination cursor older page
-- --   residual: messages INSERT still false for clients
--
-- Retention: 90-day auto-delete NOT implemented — policy review only (D7).

-- =============================================================================
-- ROLLBACK (Preview only)
-- *** DESTRUCTIVE DATA WIPE — REQUIRES SEPARATE EXPLICIT USER APPROVAL ***
-- *** DO NOT AUTO-RUN. Do not paste unless user separately OK'd rollback. ***
-- *** No auto-delete / data destroy in the apply path. ***
-- =============================================================================
-- begin;
-- drop function if exists public.list_club_messages(uuid, timestamptz, uuid, integer);
-- drop function if exists public.send_club_message(uuid, text);
-- drop table if exists public.club_messages;
-- -- No realtime DROP needed (015-R1 never ADDs club_messages).
-- commit;
