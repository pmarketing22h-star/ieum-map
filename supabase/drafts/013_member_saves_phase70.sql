-- =============================================================================
-- IEUM MAP — Phase 7.0 member saves (DRAFT 013)
-- =============================================================================
-- DO NOT AUTO-RUN. Preview (ieum-preview / ifdrqrznkrlgkguobjjj) only after
-- explicit user approval. Never Production. ₩0. No new env.
--
-- Design doc:
--   /cursor/stores/bc-fa7ed586-b54e-4865-aedd-7506cfa9fccd/docs/ieum-map-phase70-saves-design.md
-- Depends on: public.profiles (006).
-- Does NOT touch rooms / messages / Presence / SQL 011 / SQL 012 grants.
-- Does NOT weaken host_token_hash denies.
--
-- Identity:
--   event  + tourapi|seoul + external_id → canonical_key = "{source}:{external_id}"
--   place  + ieum_poi + geojson id      → canonical_key = "place:{external_id}"
-- Dedup: UNIQUE (user_id, canonical_key) + UNIQUE (user_id, item_kind, source, external_id)
-- Cap: 500 rows per member (free-tier guard).
-- RLS: authenticated own-row CRUD only; anon revoked.
-- =============================================================================

begin;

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
  constraint member_saves_external_id_len
    check (char_length(external_id) between 1 and 160),
  constraint member_saves_canonical_len
    check (char_length(canonical_key) between 3 and 200),
  constraint member_saves_title_len
    check (char_length(title) between 1 and 200),
  constraint member_saves_user_canonical_unique
    unique (user_id, canonical_key),
  constraint member_saves_user_identity_unique
    unique (user_id, item_kind, source, external_id)
);

create index if not exists member_saves_user_created_idx
  on public.member_saves (user_id, created_at desc);

create index if not exists member_saves_user_kind_created_idx
  on public.member_saves (user_id, item_kind, created_at desc);

comment on table public.member_saves is
  'Phase 7 personal saves (events + places). Own-row RLS; snapshot metadata only; never peer-visible.';

create or replace function public.member_saves_before_write()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  n int;
begin
  if tg_op = 'INSERT' then
    new.user_id := auth.uid();
    if new.user_id is null then
      raise exception 'member_saves_auth_required' using errcode = '42501';
    end if;
    new.title := btrim(new.title);
    new.external_id := btrim(new.external_id);
    new.canonical_key := btrim(new.canonical_key);
    new.created_at := coalesce(new.created_at, now());
    new.updated_at := now();

    select count(*) into n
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
    -- Freeze identity columns
    new.id := old.id;
    new.user_id := old.user_id;
    new.item_kind := old.item_kind;
    new.source := old.source;
    new.external_id := old.external_id;
    new.canonical_key := old.canonical_key;
    new.created_at := old.created_at;
    new.title := btrim(new.title);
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

alter table public.member_saves enable row level security;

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

create policy "member_saves update own"
  on public.member_saves for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create policy "member_saves delete own"
  on public.member_saves for delete
  to authenticated
  using (auth.uid() = user_id);

revoke all on table public.member_saves from public;
revoke all on table public.member_saves from anon;
revoke all on table public.member_saves from authenticated;
grant select, insert, update, delete on table public.member_saves to authenticated;

revoke all on function public.member_saves_before_write() from public, anon, authenticated;

commit;

-- =============================================================================
-- PRE-VERIFY (read-only; run before apply)
-- =============================================================================
-- select to_regclass('public.member_saves') is not null as member_saves_exists;
-- select to_regclass('public.profiles') is not null as profiles_exists;

-- =============================================================================
-- POST-VERIFY (after approved apply)
-- =============================================================================
-- select to_regclass('public.member_saves') is not null as member_saves_exists;
-- select relrowsecurity from pg_class where oid = 'public.member_saves'::regclass;
-- select
--   has_table_privilege('anon', 'public.member_saves', 'SELECT') as anon_select,
--   has_table_privilege('anon', 'public.member_saves', 'INSERT') as anon_insert,
--   has_table_privilege('authenticated', 'public.member_saves', 'SELECT') as auth_select,
--   has_table_privilege('authenticated', 'public.member_saves', 'INSERT') as auth_insert,
--   has_table_privilege('authenticated', 'public.member_saves', 'DELETE') as auth_delete;
-- select polname, polcmd from pg_policy
--   where polrelid = 'public.member_saves'::regclass order by polname;
-- -- 012 residual belt (must stay false; 013 must not change rooms):
-- select
--   has_column_privilege('anon', 'public.rooms', 'host_token_hash', 'SELECT') as anon_hash_select,
--   has_column_privilege('authenticated', 'public.rooms', 'host_token_hash', 'SELECT') as auth_hash_select;
