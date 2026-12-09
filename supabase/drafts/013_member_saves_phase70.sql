-- =============================================================================
-- IEUM MAP — Phase 7.1 member saves (DRAFT 013 · HARDENED FINAL)
-- =============================================================================
-- DO NOT AUTO-RUN. Preview (ieum-preview / ifdrqrznkrlgkguobjjj) only after
-- explicit user SQL-apply approval. Never Production. ₩0. No new env.
--
-- Design:
--   /cursor/stores/bc-fa7ed586-b54e-4865-aedd-7506cfa9fccd/docs/ieum-map-phase70-saves-design.md
-- Review:
--   /cursor/stores/bc-fa7ed586-b54e-4865-aedd-7506cfa9fccd/docs/ieum-map-phase71-sql013-review.md
-- Depends on: public.profiles (006) → auth.users ON DELETE CASCADE.
-- Does NOT touch rooms / messages / Presence / SQL 011 / SQL 012 grants.
-- Does NOT weaken host_token_hash denies. Does NOT alter profiles_public.
--
-- Identity (collision-safe):
--   event + tourapi|seoul + external_id → canonical_key = "{source}:{external_id}"
--   place + ieum_poi + geojson id      → canonical_key = "place:{external_id}"
-- Never accept map UI ids: event:… / cluster:… as canonical_key.
-- Dedup: UNIQUE (user_id, canonical_key)
--        + UNIQUE (user_id, item_kind, source, external_id)
-- Cap: 500 rows per member (free-tier guard).
-- Snapshots: short display fields only — NEVER full provider JSON blobs.
-- RLS: authenticated own-row SELECT/INSERT/UPDATE/DELETE; anon revoked.
-- Ownership: BEFORE INSERT forces user_id := auth.uid() (blocks spoofed UUID).
-- Atomic: single BEGIN…COMMIT.
-- =============================================================================

begin;

-- -----------------------------------------------------------------------------
-- 1) Table
-- -----------------------------------------------------------------------------
create table if not exists public.member_saves (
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

-- Idempotent harden if an earlier draft created the table without new checks.
do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'member_saves_kind_source_check'
      and conrelid = 'public.member_saves'::regclass
  ) then
    alter table public.member_saves
      add constraint member_saves_kind_source_check
      check (
        (item_kind = 'event' and source in ('tourapi', 'seoul'))
        or (item_kind = 'place' and source = 'ieum_poi')
      );
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'member_saves_event_type_len'
      and conrelid = 'public.member_saves'::regclass
  ) then
    alter table public.member_saves
      add constraint member_saves_event_type_len
      check (event_type is null or char_length(event_type) between 1 and 40);
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'member_saves_place_kind_len'
      and conrelid = 'public.member_saves'::regclass
  ) then
    alter table public.member_saves
      add constraint member_saves_place_kind_len
      check (place_kind is null or char_length(place_kind) between 1 and 40);
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'member_saves_venue_label_len'
      and conrelid = 'public.member_saves'::regclass
  ) then
    alter table public.member_saves
      add constraint member_saves_venue_label_len
      check (venue_label is null or char_length(venue_label) between 1 and 200);
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'member_saves_image_url_len'
      and conrelid = 'public.member_saves'::regclass
  ) then
    alter table public.member_saves
      add constraint member_saves_image_url_len
      check (image_url is null or char_length(image_url) between 8 and 500);
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'member_saves_image_url_https'
      and conrelid = 'public.member_saves'::regclass
  ) then
    alter table public.member_saves
      add constraint member_saves_image_url_https
      check (image_url is null or image_url ~* '^https://');
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'member_saves_lat_lng_pair'
      and conrelid = 'public.member_saves'::regclass
  ) then
    alter table public.member_saves
      add constraint member_saves_lat_lng_pair
      check (
        (lat is null and lng is null)
        or (lat is not null and lng is not null)
      );
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'member_saves_lat_bounds'
      and conrelid = 'public.member_saves'::regclass
  ) then
    alter table public.member_saves
      add constraint member_saves_lat_bounds
      check (lat is null or (lat >= -90 and lat <= 90));
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'member_saves_lng_bounds'
      and conrelid = 'public.member_saves'::regclass
  ) then
    alter table public.member_saves
      add constraint member_saves_lng_bounds
      check (lng is null or (lng >= -180 and lng <= 180));
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'member_saves_date_order'
      and conrelid = 'public.member_saves'::regclass
  ) then
    alter table public.member_saves
      add constraint member_saves_date_order
      check (start_at is null or end_at is null or end_at >= start_at);
  end if;
end $$;

create index if not exists member_saves_user_created_idx
  on public.member_saves (user_id, created_at desc);

create index if not exists member_saves_user_kind_created_idx
  on public.member_saves (user_id, item_kind, created_at desc);

comment on table public.member_saves is
  'Phase 7 personal saves (events + places). Own-row RLS; short snapshot metadata only; never peer-visible; never full API JSON.';

comment on column public.member_saves.canonical_key is
  'App key: tourapi:{id} | seoul:{id} | place:{geojsonId}. Collision-safe across sources.';

comment on column public.member_saves.image_url is
  'HTTPS URL only (max 500). Never binary; never data:/javascript:. Hotlink with attribution in UI.';

comment on column public.member_saves.title is
  'Display snapshot at save time — not an official live catalog field.';

-- -----------------------------------------------------------------------------
-- 2) BEFORE write trigger — ownership + identity freeze + trim + cap + key rules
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
  if tg_op = 'INSERT' then
    -- Force Auth UUID ownership (blocks client spoof of another user_id).
    new.user_id := auth.uid();
    if new.user_id is null then
      raise exception 'member_saves_auth_required' using errcode = '42501';
    end if;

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

    new.created_at := coalesce(new.created_at, now());
    new.updated_at := now();

    select count(*)::int into n
    from public.member_saves s
    where s.user_id = new.user_id;
    if n >= 500 then
      raise exception 'member_saves_cap_500' using errcode = '54000';
    end if;

    return new;

  elsif tg_op = 'UPDATE' then
    if auth.uid() is null or auth.uid() is distinct from old.user_id then
      raise exception 'member_saves_auth_required' using errcode = '42501';
    end if;

    -- Freeze identity + row timestamps that must not drift under client UPDATE.
    new.id := old.id;
    new.user_id := old.user_id;
    new.item_kind := old.item_kind;
    new.source := old.source;
    new.external_id := old.external_id;
    new.canonical_key := old.canonical_key;
    new.created_at := old.created_at;

    new.title := btrim(coalesce(new.title, ''));
    if new.title = '' then
      raise exception 'member_saves_blank_identity_or_title'
        using errcode = '22023';
    end if;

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

    new.updated_at := now();
    return new;
  end if;

  return new;
end;
$$;

drop trigger if exists member_saves_before_write on public.member_saves;
create trigger member_saves_before_write
  before insert or update on public.member_saves
  for each row execute function public.member_saves_before_write();

-- -----------------------------------------------------------------------------
-- 3) RLS — own-row only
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

-- UPDATE kept for snapshot metadata refresh only (identity frozen in trigger).
create policy "member_saves update own"
  on public.member_saves for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create policy "member_saves delete own"
  on public.member_saves for delete
  to authenticated
  using (auth.uid() = user_id);

-- -----------------------------------------------------------------------------
-- 4) Grants — authenticated CRUD; anon/public none
-- -----------------------------------------------------------------------------
revoke all on table public.member_saves from public;
revoke all on table public.member_saves from anon;
revoke all on table public.member_saves from authenticated;
grant select, insert, update, delete on table public.member_saves to authenticated;

revoke all on function public.member_saves_before_write() from public, anon, authenticated;
-- Trigger fires via table owner/invoker path; clients never CALL this function.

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
-- POST-VERIFY (after approved apply) — 013 only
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
-- select relrowsecurity, relforcerowsecurity
-- from pg_class where oid = 'public.member_saves'::regclass;
-- select polname, polcmd, polroles::regrole[]
-- from pg_policy where polrelid = 'public.member_saves'::regclass order by polname;
-- select
--   has_table_privilege('anon', 'public.member_saves', 'SELECT') as anon_select,
--   has_table_privilege('anon', 'public.member_saves', 'INSERT') as anon_insert,
--   has_table_privilege('anon', 'public.member_saves', 'UPDATE') as anon_update,
--   has_table_privilege('anon', 'public.member_saves', 'DELETE') as anon_delete,
--   has_table_privilege('authenticated', 'public.member_saves', 'SELECT') as auth_select,
--   has_table_privilege('authenticated', 'public.member_saves', 'INSERT') as auth_insert,
--   has_table_privilege('authenticated', 'public.member_saves', 'UPDATE') as auth_update,
--   has_table_privilege('authenticated', 'public.member_saves', 'DELETE') as auth_delete;
-- -- FK: member_saves.user_id → profiles → auth.users cascade:
-- select conname, confdeltype, confrelid::regclass
-- from pg_constraint
-- where conrelid = 'public.member_saves'::regclass and contype = 'f';
-- -- profiles_public must NOT expose member_saves (expect 0):
-- select column_name from information_schema.columns
-- where table_schema = 'public' and table_name = 'profiles_public'
--   and column_name ilike '%save%';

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
