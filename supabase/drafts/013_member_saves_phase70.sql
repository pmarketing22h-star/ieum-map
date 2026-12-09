-- =============================================================================
-- IEUM MAP — Phase 7.1-R2 member saves (DRAFT 013 · ASSERTION FIX)
-- =============================================================================
-- DO NOT AUTO-RUN. Preview (ieum-preview / ifdrqrznkrlgkguobjjj) only after
-- explicit user SQL-apply approval. Never Production. ₩0. No new env.
--
-- Design:
--   /cursor/stores/bc-fa7ed586-b54e-4865-aedd-7506cfa9fccd/docs/ieum-map-phase70-saves-design.md
-- Prior review (7.1):
--   /cursor/stores/bc-fa7ed586-b54e-4865-aedd-7506cfa9fccd/docs/ieum-map-phase71-sql013-review.md
-- R1 harden doc:
--   /cursor/stores/bc-fa7ed586-b54e-4865-aedd-7506cfa9fccd/docs/ieum-map-phase71-r1-sql013-harden.md
-- R2 assertion fix doc:
--   /cursor/stores/bc-fa7ed586-b54e-4865-aedd-7506cfa9fccd/docs/ieum-map-phase71-r2-sql013-assertions.md
-- Depends on: public.profiles (006) → auth.users ON DELETE CASCADE.
-- Does NOT touch rooms / messages / Presence / SQL 011 / SQL 012 grants.
-- Does NOT weaken host_token_hash denies. Does NOT alter profiles_public.
-- Does NOT change map / chat / FOR YOU app code (draft SQL only).
--
-- Identity (collision-safe):
--   event + tourapi|seoul + external_id → canonical_key = "{source}:{external_id}"
--   place + ieum_poi + geojson id      → canonical_key = "place:{external_id}"
-- Never accept map UI ids: event:… / cluster:… as canonical_key.
-- Dedup: UNIQUE (user_id, canonical_key)
--        + UNIQUE (user_id, item_kind, source, external_id)
-- Cap: 500 rows / member — serialized per user via pg_advisory_xact_lock
--      under READ COMMITTED (lock → then count). Same-user writers serialize;
--      other users normally do not block, but hashtext(user_id) collisions may
--      briefly wait another member (not absolute non-block).
-- Snapshots: short display fields only — NEVER full provider JSON blobs.
-- RLS: authenticated own-row SELECT/INSERT/DELETE only — NO UPDATE grant/policy.
-- Duplicate save: INSERT conflict keeps existing row (no upsert-on-UPDATE).
--   App contract: concurrent duplicate-at-cap may surface member_saves_cap_500
--   instead of 23505 — treat either as "already saved / cannot add".
-- Ownership: BEFORE INSERT forces user_id := auth.uid(); timestamps := now().
-- Image host allowlist: SQL keeps HTTPS belt only; official host allowlist MUST
--   be enforced in the app phase (7.2+) before rendering <img>.
-- Migration: ABORT if public.member_saves already exists (do not trust unknown
--            RLS/grants). COMMIT-time privilege/RLS assertions.
-- Atomic: single BEGIN…COMMIT.
-- =============================================================================

begin;

-- -----------------------------------------------------------------------------
-- 0) Abort if unexpected existing table (do not harden unknown state)
-- -----------------------------------------------------------------------------
do $$
begin
  if to_regclass('public.member_saves') is not null then
    raise exception
      'member_saves_exists_abort: public.member_saves already exists — refuse to trust unknown RLS/grants; drop only with explicit approval, then re-apply 013'
      using errcode = '42P07';
  end if;
end $$;

-- -----------------------------------------------------------------------------
-- 1) Table
-- -----------------------------------------------------------------------------
create table public.member_saves (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (user_id) on delete cascade,
  item_kind text not null,
  source text not null,
  external_id text not null,
  canonical_key text not null,
  title text not null,
  lat double precision null,
  lng double precision null,
  event_type text null,
  place_kind text null,
  start_at date null,
  end_at date null,
  image_url text null,
  venue_label text null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint member_saves_kind_check
    check (item_kind in ('event', 'place')),
  constraint member_saves_source_check
    check (source in ('tourapi', 'seoul', 'ieum_poi')),
  constraint member_saves_kind_source_check
    check (
      (item_kind = 'event' and source in ('tourapi', 'seoul'))
      or (item_kind = 'place' and source = 'ieum_poi')
    ),
  constraint member_saves_external_id_len
    check (char_length(external_id) between 1 and 160),
  constraint member_saves_canonical_len
    check (char_length(canonical_key) between 3 and 200),
  constraint member_saves_title_len
    check (char_length(title) between 1 and 200),
  constraint member_saves_event_type_len
    check (event_type is null or char_length(event_type) between 1 and 40),
  constraint member_saves_place_kind_len
    check (place_kind is null or char_length(place_kind) between 1 and 40),
  constraint member_saves_venue_label_len
    check (venue_label is null or char_length(venue_label) between 1 and 200),
  constraint member_saves_image_url_len
    check (image_url is null or char_length(image_url) between 8 and 500),
  -- Belt: reject javascript:/data:/http:. Host allowlist is APP-LAYER (see header
  -- comments + R1 doc) — HTTPS alone is insufficient for SSRF/hotlink safety.
  constraint member_saves_image_url_https
    check (
      image_url is null
      or image_url ~* '^https://'
    ),
  constraint member_saves_lat_lng_pair
    check (
      (lat is null and lng is null)
      or (lat is not null and lng is not null)
    ),
  constraint member_saves_lat_bounds
    check (lat is null or (lat >= -90 and lat <= 90)),
  constraint member_saves_lng_bounds
    check (lng is null or (lng >= -180 and lng <= 180)),
  constraint member_saves_date_order
    check (start_at is null or end_at is null or end_at >= start_at),
  constraint member_saves_user_canonical_unique
    unique (user_id, canonical_key),
  constraint member_saves_user_identity_unique
    unique (user_id, item_kind, source, external_id)
);

create index member_saves_user_created_idx
  on public.member_saves (user_id, created_at desc);

create index member_saves_user_kind_created_idx
  on public.member_saves (user_id, item_kind, created_at desc);

comment on table public.member_saves is
  'Phase 7 personal saves (events + places). Own-row RLS SELECT/INSERT/DELETE only (no UPDATE). Short snapshot metadata; never peer-visible; never full API JSON; never image binaries.';

comment on column public.member_saves.canonical_key is
  'App key: tourapi:{id} | seoul:{id} | place:{geojsonId}. Collision-safe across sources.';

comment on column public.member_saves.image_url is
  'HTTPS URL only (max 500) — SQL belt. Official host allowlist enforced in UI (7.2+): tong.visitkorea.or.kr, *.visitkorea.or.kr CDN hosts used by TourAPI firstimage; culture.seoul.go.kr and Seoul open-data MAIN_IMG hosts. Unverified host → pixel fallback. Never binary store; never server-fetch arbitrary URLs; never paid image APIs. next/image remotePatterns must match the same allowlist if next/image is adopted.';

comment on column public.member_saves.title is
  'Display snapshot at save time — not an official live catalog field.';

comment on column public.member_saves.created_at is
  'Forced to now() on INSERT by trigger; clients have no INSERT privilege on this column.';

comment on column public.member_saves.updated_at is
  'Forced to now() on INSERT by trigger; no UPDATE path — equals created_at for v1.';

-- -----------------------------------------------------------------------------
-- 2) BEFORE INSERT trigger — ownership + identity + trim + timestamps + cap lock
-- -----------------------------------------------------------------------------
-- Cap concurrency (PostgREST / Supabase):
--   • Each REST call is one DB transaction; default isolation = READ COMMITTED.
--   • Without a lock, two concurrent INSERTs at count=499 can both pass COUNT
--     and land 501 rows (classic TOCTOU under RC).
--   • pg_advisory_xact_lock(namespace, hashtext(user_id)) serializes writers
--     for the SAME user; held until COMMIT/ROLLBACK. Different users normally
--     use different lock keys and do not block each other — but hashtext is
--     32-bit, so a rare collision may briefly wait another member (not absolute
--     non-block).
--   • FOR EACH ROW: multi-row INSERT sees prior rows of the same statement in
--     COUNT (row N+1 includes rows 1..N already inserted in this txn).
--   • Duplicate key: UNIQUE raises 23505 — existing row kept (no ON CONFLICT
--     UPDATE / no upsert path). App contract: a concurrent duplicate insert
--     that loses the race near cap 500 may instead see member_saves_cap_500.
-- -----------------------------------------------------------------------------
create or replace function public.member_saves_before_write()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  n int;
  expected_key text;
begin
  if tg_op <> 'INSERT' then
    raise exception 'member_saves_insert_only'
      using errcode = '0A000';
  end if;

  -- Force Auth UUID ownership (blocks client spoof of another user_id).
  new.user_id := auth.uid();
  if new.user_id is null then
    raise exception 'member_saves_auth_required' using errcode = '42501';
  end if;

  -- Force wall-clock stamps (ignore any client-supplied created_at/updated_at).
  new.created_at := now();
  new.updated_at := now();

  new.title := btrim(coalesce(new.title, ''));
  new.external_id := btrim(coalesce(new.external_id, ''));
  new.canonical_key := btrim(coalesce(new.canonical_key, ''));
  new.item_kind := btrim(coalesce(new.item_kind, ''));
  new.source := btrim(coalesce(new.source, ''));

  if new.event_type is not null then
    new.event_type := nullif(btrim(new.event_type), '');
  end if;
  if new.place_kind is not null then
    new.place_kind := nullif(btrim(new.place_kind), '');
  end if;
  if new.venue_label is not null then
    new.venue_label := nullif(btrim(new.venue_label), '');
  end if;
  if new.image_url is not null then
    new.image_url := nullif(btrim(new.image_url), '');
  end if;

  if new.title = '' or new.external_id = '' or new.canonical_key = '' then
    raise exception 'member_saves_blank_identity_or_title'
      using errcode = '22023';
  end if;

  -- Reject map-layout synthetic ids (zoom/search unstable).
  if new.canonical_key like 'event:%'
    or new.canonical_key like 'cluster:%'
    or new.external_id like 'event:%'
    or new.external_id like 'cluster:%'
  then
    raise exception 'member_saves_reject_map_layout_id'
      using errcode = '22023';
  end if;

  -- Kind ↔ source ↔ canonical_key consistency (TourAPI/Seoul/place collision-safe).
  if new.item_kind = 'event' then
    if new.source not in ('tourapi', 'seoul') then
      raise exception 'member_saves_event_source_mismatch'
        using errcode = '22023';
    end if;
    expected_key := new.source || ':' || new.external_id;
  elsif new.item_kind = 'place' then
    if new.source is distinct from 'ieum_poi' then
      raise exception 'member_saves_place_source_mismatch'
        using errcode = '22023';
    end if;
    expected_key := 'place:' || new.external_id;
  else
    raise exception 'member_saves_bad_item_kind' using errcode = '22023';
  end if;

  if new.canonical_key is distinct from expected_key then
    raise exception 'member_saves_canonical_mismatch'
      using errcode = '22023';
  end if;

  -- Per-user cap serialize: lock FIRST, then count (READ COMMITTED TOCTOU fix).
  -- Namespace 7130013 = IEUM member_saves cap (avoids colliding with other app locks).
  -- Same user always serializes; other users usually free — hashtext collisions
  -- may briefly wait (not absolute non-block).
  perform pg_advisory_xact_lock(7130013, hashtext(new.user_id::text));

  select count(*)::int into n
  from public.member_saves s
  where s.user_id = new.user_id;
  if n >= 500 then
    raise exception 'member_saves_cap_500' using errcode = '54000';
  end if;

  return new;
end;
$$;

drop trigger if exists member_saves_before_write on public.member_saves;
create trigger member_saves_before_write
  before insert on public.member_saves
  for each row execute function public.member_saves_before_write();

-- -----------------------------------------------------------------------------
-- 3) RLS — own-row SELECT / INSERT / DELETE only (no UPDATE)
-- -----------------------------------------------------------------------------
alter table public.member_saves enable row level security;
alter table public.member_saves force row level security;

drop policy if exists "member_saves select own" on public.member_saves;
drop policy if exists "member_saves insert own" on public.member_saves;
drop policy if exists "member_saves update own" on public.member_saves;
drop policy if exists "member_saves delete own" on public.member_saves;

create policy "member_saves select own"
  on public.member_saves for select
  to authenticated
  using (auth.uid() = user_id);

create policy "member_saves insert own"
  on public.member_saves for insert
  to authenticated
  with check (auth.uid() = user_id);

-- Intentionally NO update policy: snapshot refresh is out of scope for v1.
-- Re-save of the same key → UNIQUE conflict → keep existing row (app treats as saved).

create policy "member_saves delete own"
  on public.member_saves for delete
  to authenticated
  using (auth.uid() = user_id);

-- -----------------------------------------------------------------------------
-- 4) Grants — least privilege
--    Table: SELECT + DELETE for authenticated; anon/PUBLIC revoked.
--    INSERT: column-level only on client-writable snapshot/identity fields.
--    Clients must NOT set id / user_id / created_at / updated_at (trigger/default).
-- -----------------------------------------------------------------------------
revoke all on table public.member_saves from public;
revoke all on table public.member_saves from anon;
revoke all on table public.member_saves from authenticated;

grant select, delete on table public.member_saves to authenticated;

grant insert (
  item_kind,
  source,
  external_id,
  canonical_key,
  title,
  lat,
  lng,
  event_type,
  place_kind,
  start_at,
  end_at,
  image_url,
  venue_label
) on table public.member_saves to authenticated;
-- id / user_id / created_at / updated_at: no INSERT grant (defaults + trigger).

revoke all on function public.member_saves_before_write() from public, anon, authenticated;
-- Trigger fires via table owner/invoker path; clients never CALL this function.

-- -----------------------------------------------------------------------------
-- 5) COMMIT-time privilege / RLS assertions (abort txn if wrong)
--    R2: PUBLIC via relacl/acldefault/aclexplode (grantee=0) — NOT
--        has_table_privilege('public', …). Column-level INSERT only —
--        table-level INSERT is FALSE; has_any_column_privilege + 13 cols.
-- -----------------------------------------------------------------------------
do $$
declare
  r record;
  pol_count int;
  has_update_pol boolean;
  public_priv boolean;
  public_col_priv boolean;
  col text;
  allowed_insert_cols text[] := array[
    'item_kind',
    'source',
    'external_id',
    'canonical_key',
    'title',
    'lat',
    'lng',
    'event_type',
    'place_kind',
    'start_at',
    'end_at',
    'image_url',
    'venue_label'
  ];
begin
  select c.relrowsecurity, c.relforcerowsecurity
  into r
  from pg_class c
  where c.oid = 'public.member_saves'::regclass;

  if r.relrowsecurity is not true or r.relforcerowsecurity is not true then
    raise exception 'member_saves_assert_force_rls_failed'
      using errcode = '42501';
  end if;

  select count(*)::int into pol_count
  from pg_policy
  where polrelid = 'public.member_saves'::regclass;

  if pol_count <> 3 then
    raise exception 'member_saves_assert_policy_count_failed: expected 3 (select/insert/delete), got %',
      pol_count
      using errcode = '42501';
  end if;

  select exists (
    select 1 from pg_policy
    where polrelid = 'public.member_saves'::regclass
      and polcmd = 'u'
  ) into has_update_pol;

  if has_update_pol then
    raise exception 'member_saves_assert_no_update_policy_failed'
      using errcode = '42501';
  end if;

  -- anon: table blocked (SELECT/INSERT/UPDATE/DELETE/TRUNCATE)
  if has_table_privilege('anon', 'public.member_saves', 'SELECT')
    or has_table_privilege('anon', 'public.member_saves', 'INSERT')
    or has_table_privilege('anon', 'public.member_saves', 'UPDATE')
    or has_table_privilege('anon', 'public.member_saves', 'DELETE')
    or has_table_privilege('anon', 'public.member_saves', 'TRUNCATE')
    or has_any_column_privilege('anon', 'public.member_saves', 'INSERT')
    or has_any_column_privilege('anon', 'public.member_saves', 'UPDATE')
  then
    raise exception 'member_saves_assert_anon_revoked_failed'
      using errcode = '42501';
  end if;

  -- PUBLIC (grantee=0): inspect relacl / acldefault via aclexplode.
  -- Do NOT use has_table_privilege('public', …) — that is not the ACL probe.
  select exists (
    select 1
    from pg_class c
    cross join lateral aclexplode(
      coalesce(c.relacl, acldefault('r'::"char", c.relowner))
    ) as a(grantor, grantee, privilege_type, is_grantable)
    where c.oid = 'public.member_saves'::regclass
      and a.grantee = 0
      and a.privilege_type in (
        'SELECT', 'INSERT', 'UPDATE', 'DELETE', 'TRUNCATE',
        'REFERENCES', 'TRIGGER'
      )
  ) into public_priv;

  if public_priv then
    raise exception 'member_saves_assert_public_revoked_failed'
      using errcode = '42501';
  end if;

  -- Optional: no PUBLIC column ACL leftovers either.
  select exists (
    select 1
    from pg_attribute att
    cross join lateral aclexplode(
      coalesce(att.attacl, acldefault('c'::"char", (
        select c.relowner from pg_class c where c.oid = att.attrelid
      )))
    ) as a(grantor, grantee, privilege_type, is_grantable)
    where att.attrelid = 'public.member_saves'::regclass
      and att.attnum > 0
      and not att.attisdropped
      and att.attacl is not null
      and a.grantee = 0
      and a.privilege_type in ('SELECT', 'INSERT', 'UPDATE', 'REFERENCES')
  ) into public_col_priv;

  if public_col_priv then
    raise exception 'member_saves_assert_public_col_revoked_failed'
      using errcode = '42501';
  end if;

  -- authenticated table-level: SELECT + DELETE true; INSERT/UPDATE/TRUNCATE false.
  -- Column-level INSERT is the intended grant path (has_any_column_privilege).
  if not has_table_privilege('authenticated', 'public.member_saves', 'SELECT')
    or not has_table_privilege('authenticated', 'public.member_saves', 'DELETE')
  then
    raise exception 'member_saves_assert_authenticated_sd_failed'
      using errcode = '42501';
  end if;

  if has_table_privilege('authenticated', 'public.member_saves', 'INSERT') then
    raise exception 'member_saves_assert_no_table_insert_grant_failed: table INSERT must be false (column-level only)'
      using errcode = '42501';
  end if;

  if has_table_privilege('authenticated', 'public.member_saves', 'UPDATE') then
    raise exception 'member_saves_assert_no_update_grant_failed'
      using errcode = '42501';
  end if;

  if has_table_privilege('authenticated', 'public.member_saves', 'TRUNCATE') then
    raise exception 'member_saves_assert_no_truncate_grant_failed'
      using errcode = '42501';
  end if;

  if not has_any_column_privilege('authenticated', 'public.member_saves', 'INSERT') then
    raise exception 'member_saves_assert_any_column_insert_failed'
      using errcode = '42501';
  end if;

  if has_any_column_privilege('authenticated', 'public.member_saves', 'UPDATE') then
    raise exception 'member_saves_assert_any_column_update_denied_failed'
      using errcode = '42501';
  end if;

  -- 13 allowed client INSERT columns must be true.
  foreach col in array allowed_insert_cols loop
    if not has_column_privilege('authenticated', 'public.member_saves', col, 'INSERT') then
      raise exception 'member_saves_assert_client_col_insert_failed: %', col
        using errcode = '42501';
    end if;
    if has_column_privilege('authenticated', 'public.member_saves', col, 'UPDATE') then
      raise exception 'member_saves_assert_client_col_update_denied_failed: %', col
        using errcode = '42501';
    end if;
  end loop;

  -- System cols: INSERT false; UPDATE false.
  if has_column_privilege('authenticated', 'public.member_saves', 'id', 'INSERT')
    or has_column_privilege('authenticated', 'public.member_saves', 'user_id', 'INSERT')
    or has_column_privilege('authenticated', 'public.member_saves', 'created_at', 'INSERT')
    or has_column_privilege('authenticated', 'public.member_saves', 'updated_at', 'INSERT')
  then
    raise exception 'member_saves_assert_system_col_insert_denied_failed'
      using errcode = '42501';
  end if;

  if has_column_privilege('authenticated', 'public.member_saves', 'id', 'UPDATE')
    or has_column_privilege('authenticated', 'public.member_saves', 'user_id', 'UPDATE')
    or has_column_privilege('authenticated', 'public.member_saves', 'created_at', 'UPDATE')
    or has_column_privilege('authenticated', 'public.member_saves', 'updated_at', 'UPDATE')
  then
    raise exception 'member_saves_assert_system_col_update_denied_failed'
      using errcode = '42501';
  end if;
end $$;

commit;

-- =============================================================================
-- PRE-VERIFY (read-only; run BEFORE apply) — expect member_saves_exists = false
-- =============================================================================
-- select to_regclass('public.member_saves') is not null as member_saves_exists;
-- select to_regclass('public.profiles') is not null as profiles_exists;
-- select extname from pg_extension where extname in ('pgcrypto', 'uuid-ossp');
-- -- auth.users → profiles CASCADE chain present:
-- select confdeltype, confrelid::regclass, conrelid::regclass
-- from pg_constraint
-- where conrelid = 'public.profiles'::regclass
--   and contype = 'f'
--   and confrelid = 'auth.users'::regclass;
-- -- 012 residual belt (must already be false BEFORE 013; unchanged by 013):
-- select
--   has_table_privilege('anon', 'public.rooms', 'INSERT') as anon_rooms_insert,
--   has_table_privilege('authenticated', 'public.rooms', 'INSERT') as auth_rooms_insert,
--   has_table_privilege('anon', 'public.rooms', 'UPDATE') as anon_rooms_update,
--   has_table_privilege('authenticated', 'public.rooms', 'UPDATE') as auth_rooms_update,
--   has_column_privilege('anon', 'public.rooms', 'host_token_hash', 'SELECT') as anon_hash_select,
--   has_column_privilege('authenticated', 'public.rooms', 'host_token_hash', 'SELECT') as auth_hash_select;

-- =============================================================================
-- POST-VERIFY (after approved apply) — 013 only · R2 privilege expectations
-- =============================================================================
-- select to_regclass('public.member_saves') is not null as member_saves_exists;
-- select column_name, data_type, is_nullable
-- from information_schema.columns
-- where table_schema = 'public' and table_name = 'member_saves'
-- order by ordinal_position;
-- select conname from pg_constraint
-- where conrelid = 'public.member_saves'::regclass order by conname;
-- select indexname from pg_indexes
-- where schemaname = 'public' and tablename = 'member_saves' order by indexname;
-- select tgname, pg_get_triggerdef(oid)
-- from pg_trigger
-- where tgrelid = 'public.member_saves'::regclass and not tgisinternal;
-- -- expect: BEFORE INSERT only (no UPDATE)
-- select relrowsecurity, relforcerowsecurity
-- from pg_class where oid = 'public.member_saves'::regclass;
-- -- expect: true, true
-- select polname, polcmd
-- from pg_policy where polrelid = 'public.member_saves'::regclass order by polname;
-- -- expect: 3 policies — select/insert/delete (NO update)
--
-- -- Table privileges (R2): auth table INSERT is FALSE (column-level only).
-- select
--   has_table_privilege('anon', 'public.member_saves', 'SELECT') as anon_select,
--   has_table_privilege('anon', 'public.member_saves', 'INSERT') as anon_insert,
--   has_table_privilege('anon', 'public.member_saves', 'UPDATE') as anon_update,
--   has_table_privilege('anon', 'public.member_saves', 'DELETE') as anon_delete,
--   has_table_privilege('anon', 'public.member_saves', 'TRUNCATE') as anon_truncate,
--   has_table_privilege('authenticated', 'public.member_saves', 'SELECT') as auth_select,
--   has_table_privilege('authenticated', 'public.member_saves', 'INSERT') as auth_table_insert,
--   has_table_privilege('authenticated', 'public.member_saves', 'UPDATE') as auth_update,
--   has_table_privilege('authenticated', 'public.member_saves', 'DELETE') as auth_delete,
--   has_table_privilege('authenticated', 'public.member_saves', 'TRUNCATE') as auth_truncate,
--   has_any_column_privilege('authenticated', 'public.member_saves', 'INSERT') as auth_any_col_insert,
--   has_any_column_privilege('authenticated', 'public.member_saves', 'UPDATE') as auth_any_col_update;
-- -- expect: anon all false; auth_select/delete true; auth_table_insert FALSE;
-- --         auth_update/truncate false; auth_any_col_insert true; auth_any_col_update false
--
-- -- PUBLIC ACL via relacl/acldefault/aclexplode (grantee=0) — not has_table_privilege('public'):
-- select a.privilege_type as public_table_priv
-- from pg_class c
-- cross join lateral aclexplode(
--   coalesce(c.relacl, acldefault('r'::"char", c.relowner))
-- ) as a(grantor, grantee, privilege_type, is_grantable)
-- where c.oid = 'public.member_saves'::regclass
--   and a.grantee = 0;
-- -- expect: 0 rows
--
-- -- Column INSERT/UPDATE matrix (13 allowed INSERT true; system 4 INSERT false; all UPDATE false):
-- select a.attname,
--   has_column_privilege('authenticated', 'public.member_saves', a.attname, 'INSERT') as ins,
--   has_column_privilege('authenticated', 'public.member_saves', a.attname, 'UPDATE') as upd
-- from pg_attribute a
-- where a.attrelid = 'public.member_saves'::regclass
--   and a.attnum > 0 and not a.attisdropped
-- order by a.attnum;
-- -- expect INSERT true only for:
-- --   item_kind, source, external_id, canonical_key, title, lat, lng,
-- --   event_type, place_kind, start_at, end_at, image_url, venue_label
-- -- expect INSERT false for: id, user_id, created_at, updated_at
-- -- expect UPDATE false for all columns
--
-- select conname, confdeltype, confrelid::regclass
-- from pg_constraint
-- where conrelid = 'public.member_saves'::regclass and contype = 'f';
-- -- expect: confrelid = profiles, confdeltype = 'c'
-- select column_name from information_schema.columns
-- where table_schema = 'public' and table_name = 'profiles_public'
--   and column_name ilike '%save%';
-- -- expect: 0 rows

-- =============================================================================
-- A/B cross-member RLS + concurrency test plan (manual · two JWTs · AFTER apply)
-- =============================================================================
-- Use authenticated client keys for User A and User B (never service_role to
-- "prove" RLS). Clean up probe rows after.
--
-- | #  | Actor | Action                                              | Expect                          |
-- |----|-------|-----------------------------------------------------|---------------------------------|
-- | 1  | A     | INSERT own event tourapi:013-r1-probe               | success                         |
-- | 2  | A     | INSERT with spoofed user_id = B (if column allowed) | privilege fail OR stored as A   |
-- | 3  | B     | SELECT * WHERE user_id = A                          | 0 rows                          |
-- | 4  | B     | SELECT by A's id                                    | 0 rows                          |
-- | 5  | B     | UPDATE A's title                                   | fail (no UPDATE privilege)      |
-- | 6  | A     | UPDATE own title                                   | fail (no UPDATE privilege)      |
-- | 7  | B     | DELETE A's id                                       | 0 / fail                        |
-- | 8  | anon  | any SELECT/INSERT                                   | fail (privilege)                |
-- | 9  | A     | INSERT canonical_key = 'event:tourapi:x'            | fail layout reject              |
-- | 10 | A     | INSERT place place:lm-namsan-tower matching parts    | success                         |
-- | 11 | A     | re-INSERT same canonical_key                        | 23505 unique; existing kept     |
-- | 12 | A     | seed to 499 rows, then 2 concurrent different keys  | exactly 1 success + 1 cap_500   |
-- | 13 | A     | at 499, multi-row INSERT of 2 new keys (one stmt)   | statement fails (cap); 0 added  |
-- | 14 | A     | two concurrent duplicate-key INSERTs                | 1 success or both 23505; 1 row  |
-- | 14b| A     | duplicate insert while peer holds cap lock near 500 | may return cap_500 (app contract)|
-- | 15 | A     | DELETE own probes                                   | success                         |
--
-- Concurrency notes:
--   • PostgREST = 1 HTTP request → 1 transaction → READ COMMITTED (cap needs lock).
--   • Advisory lock key = (7130013, hashtext(user_id)); same user serializes.
--   • Other users normally do not wait — hashtext collisions may briefly wait
--     (not absolute non-block).
--   • Multi-row: FOR EACH ROW count includes earlier rows of the same statement;
--     raising on row 2 aborts the whole statement (row 1 rolls back too).
--   • Image host allowlist is app-phase (7.2+); SQL only enforces HTTPS belt.

-- =============================================================================
-- SEPARATE residual — SQL 012 client-write + host_token_hash deny (NOT part of 013)
-- Re-run anytime; expect all false / 0 rows. 013 must not change these.
-- =============================================================================
-- select
--   has_table_privilege('anon', 'public.rooms', 'INSERT') as anon_rooms_insert,
--   has_table_privilege('authenticated', 'public.rooms', 'INSERT') as auth_rooms_insert,
--   has_table_privilege('anon', 'public.rooms', 'UPDATE') as anon_rooms_update,
--   has_table_privilege('authenticated', 'public.rooms', 'UPDATE') as auth_rooms_update,
--   has_column_privilege('anon', 'public.rooms', 'interest_slugs', 'UPDATE') as anon_slugs_update,
--   has_column_privilege('authenticated', 'public.rooms', 'interest_slugs', 'UPDATE') as auth_slugs_update,
--   has_column_privilege('anon', 'public.rooms', 'interest_slugs', 'INSERT') as anon_slugs_insert,
--   has_column_privilege('authenticated', 'public.rooms', 'interest_slugs', 'INSERT') as auth_slugs_insert,
--   has_column_privilege('anon', 'public.rooms', 'host_token_hash', 'SELECT') as anon_hash_select,
--   has_column_privilege('authenticated', 'public.rooms', 'host_token_hash', 'SELECT') as auth_hash_select;
-- select grantee, privilege_type
-- from information_schema.column_privileges
-- where table_schema = 'public' and table_name = 'rooms'
--   and column_name = 'host_token_hash'
--   and grantee in ('anon', 'authenticated', 'PUBLIC');
-- -- expect: 0 rows
-- select polname, polpermissive
-- from pg_policy
-- where polrelid = 'public.rooms'::regclass
--   and polname = 'rooms insert denied for clients';
-- -- expect: 1 row, polpermissive = false
