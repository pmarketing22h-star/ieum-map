-- =============================================================================
-- IEUM MAP — Phase 8.1 I:EUM CLUB schema (DRAFT 014)
-- =============================================================================
-- DO NOT AUTO-RUN. Preview (ieum-preview / ifdrqrznkrlgkguobjjj) only after
-- explicit user SQL-apply approval (D13). Never Production. ₩0. No new env.
--
-- Design:
--   /cursor/stores/bc-fa7ed586-b54e-4865-aedd-7506cfa9fccd/docs/ieum-map-phase80-club-design.md
-- Report:
--   /cursor/stores/bc-fa7ed586-b54e-4865-aedd-7506cfa9fccd/docs/ieum-map-phase81-club-sql-draft.md
-- Tip base: ed5f594 (PR #11 · cursor/pixel-maplibre-phase21-af12)
--
-- Depends on: public.profiles (006), public.interest_tags (007).
-- Does NOT touch rooms / messages / Presence / member_saves / host_token_hash.
-- Does NOT create club_messages (defer to later migration — D6/D7).
-- Does NOT create club_notices table here (D7: separate; shape documented in 8.1).
-- Does NOT auto-purge chat (retention design only; purge needs later approval).
--
-- Locked decisions (Phase 8.0 OK · D1–D14):
--   D1 capacity ∈ {10,20,30,50}
--   D2 join_mode ∈ {open, approval} (creator chooses)
--   D3 guest: public intro/interests/region/member_count only; no roster/requests/chat
--   D4 host-only end; soft status=ended before hard delete
--   D5 host + ≤2 admins; host leave requires delegate or end
--   D8 create ≤3 active / join ≤10 active (host membership counts); race-safe
--   D9 nationwide sido + optional sigungu + online; no paid geo API
--   D12 cover = interest pixel slug only (no Storage upload column)
--
-- Identity: Auth UUID only via auth.uid() / verified server path.
-- Never store email / phone / real name. Never client-trust member_count.
-- Writes: SECURITY DEFINER RPCs below (search_path='') OR Next service_role
--   calling the same RPC surface. Direct client INSERT/UPDATE/DELETE revoked.
--
-- Lock order (deadlock avoidance — always this order when both needed):
--   1) club advisory  pg_advisory_xact_lock(8140002, hashtext(club_id::text))
--   2) user advisory  pg_advisory_xact_lock(8140001, hashtext(user_id::text))
-- Create (no club yet): user lock only, then INSERT club + host member.
--
-- Atomic: single BEGIN…COMMIT. Abort if any target table already exists.
-- =============================================================================

begin;

-- -----------------------------------------------------------------------------
-- 0) Prerequisites + abort if unexpected existing objects
-- -----------------------------------------------------------------------------
do $$
begin
  if to_regclass('public.profiles') is null then
    raise exception 'clubs_014_profiles_missing: apply 006 before 014'
      using errcode = '42P01';
  end if;
  if to_regclass('public.interest_tags') is null then
    raise exception 'clubs_014_interest_tags_missing: apply 007 before 014'
      using errcode = '42P01';
  end if;
  if to_regclass('public.clubs') is not null
    or to_regclass('public.club_members') is not null
    or to_regclass('public.club_interest_tags') is not null
    or to_regclass('public.club_join_requests') is not null
  then
    raise exception
      'clubs_014_exists_abort: club tables already exist — refuse unknown RLS/grants; drop only with explicit approval, then re-apply 014'
      using errcode = '42P07';
  end if;
end $$;

-- -----------------------------------------------------------------------------
-- 1) clubs
-- -----------------------------------------------------------------------------
create table public.clubs (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  intro text not null,
  region_sido text not null,
  region_sigungu text null,
  join_mode text not null,
  capacity int not null,
  member_count int not null default 1,
  host_user_id uuid not null references public.profiles (user_id) on delete restrict,
  status text not null default 'active',
  cover_interest_slug text null references public.interest_tags (slug) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  ended_at timestamptz null,
  constraint clubs_name_len
    check (
      name = btrim(name)
      and char_length(name) between 2 and 40
      and name ~ '^[가-힣ㄱ-ㅎㅏ-ㅣA-Za-z0-9_ ]+$'
    ),
  constraint clubs_intro_len
    check (
      intro = btrim(intro)
      and char_length(intro) between 1 and 280
    ),
  constraint clubs_join_mode_check
    check (join_mode in ('open', 'approval')),
  constraint clubs_capacity_choices
    check (capacity in (10, 20, 30, 50)),
  constraint clubs_member_count_bounds
    check (member_count >= 1 and member_count <= capacity),
  constraint clubs_status_check
    check (status in ('active', 'ended')),
  constraint clubs_ended_consistency
    check (
      (status = 'active' and ended_at is null)
      or (status = 'ended' and ended_at is not null)
    ),
  -- D9: 17 KR sido + online. Free static codes — no paid geo API.
  constraint clubs_region_sido_check
    check (region_sido in (
      'online',
      'seoul',
      'busan',
      'daegu',
      'incheon',
      'gwangju',
      'daejeon',
      'ulsan',
      'sejong',
      'gyeonggi',
      'gangwon',
      'chungbuk',
      'chungnam',
      'jeonbuk',
      'jeonnam',
      'gyeongbuk',
      'gyeongnam',
      'jeju'
    )),
  constraint clubs_region_sigungu_rules
    check (
      (
        region_sido = 'online'
        and region_sigungu is null
      )
      or (
        region_sido <> 'online'
        and (
          region_sigungu is null
          or (
            region_sigungu = btrim(region_sigungu)
            and char_length(region_sigungu) between 2 and 40
            and region_sigungu ~ '^[가-힣ㄱ-ㅎㅏ-ㅣA-Za-z0-9 ·-]+$'
          )
        )
      )
    )
);

comment on table public.clubs is
  'Phase 8.1 I:EUM CLUB — persistent interest community. Separate from rooms. member_count server-only. Soft end via status=ended.';

comment on column public.clubs.member_count is
  'Server-maintained active membership count. Never client-trusted. Updated only inside club RPCs under club lock.';

comment on column public.clubs.host_user_id is
  'Current host Auth UUID. ON DELETE RESTRICT — host must delegate or end before account wipe. Forced to auth.uid() on create RPC.';

comment on column public.clubs.region_sido is
  'D9 soft region filter: 17 KR sido codes + online. Not GPS. App may further validate sigungu against a static free allowlist.';

comment on column public.clubs.cover_interest_slug is
  'D12 pixel cover key → interest_tags.slug. No Storage upload column in v1.';

comment on column public.clubs.status is
  'D4: active | ended (soft). Hard DELETE is a later ops path, not client-callable.';

create index clubs_status_created_idx
  on public.clubs (status, created_at desc);

create index clubs_host_status_idx
  on public.clubs (host_user_id, status);

create index clubs_region_status_idx
  on public.clubs (region_sido, status);

create index clubs_active_created_idx
  on public.clubs (created_at desc)
  where status = 'active';

-- -----------------------------------------------------------------------------
-- 2) club_members
-- -----------------------------------------------------------------------------
create table public.club_members (
  club_id uuid not null references public.clubs (id) on delete cascade,
  user_id uuid not null references public.profiles (user_id) on delete cascade,
  role text not null default 'member',
  joined_at timestamptz not null default now(),
  primary key (club_id, user_id),
  constraint club_members_role_check
    check (role in ('host', 'admin', 'member'))
);

comment on table public.club_members is
  'Durable CLUB membership. PK blocks dup join. D5: one host + ≤2 admins enforced by trigger/RPC.';

create index club_members_user_joined_idx
  on public.club_members (user_id, joined_at desc);

create index club_members_club_role_idx
  on public.club_members (club_id, role);

-- Exactly one host row per club
create unique index club_members_one_host_uidx
  on public.club_members (club_id)
  where role = 'host';

-- -----------------------------------------------------------------------------
-- 3) club_interest_tags (1–3 required at create via RPC)
-- -----------------------------------------------------------------------------
create table public.club_interest_tags (
  club_id uuid not null references public.clubs (id) on delete cascade,
  tag_slug text not null references public.interest_tags (slug) on delete restrict,
  sort_order int not null default 0,
  primary key (club_id, tag_slug),
  constraint club_interest_tags_sort_order
    check (sort_order between 0 and 2)
);

comment on table public.club_interest_tags is
  'Club ↔ interest_tags junction. Max 3 per club (trigger). Public for active clubs via RLS.';

create index club_interest_tags_slug_idx
  on public.club_interest_tags (tag_slug);

-- -----------------------------------------------------------------------------
-- 4) club_join_requests
-- -----------------------------------------------------------------------------
create table public.club_join_requests (
  id uuid primary key default gen_random_uuid(),
  club_id uuid not null references public.clubs (id) on delete cascade,
  user_id uuid not null references public.profiles (user_id) on delete cascade,
  message text null,
  status text not null default 'pending',
  created_at timestamptz not null default now(),
  resolved_at timestamptz null,
  resolved_by uuid null references public.profiles (user_id) on delete set null,
  constraint club_join_requests_status_check
    check (status in ('pending', 'approved', 'rejected', 'cancelled')),
  constraint club_join_requests_message_len
    check (
      message is null
      or (
        message = btrim(message)
        and char_length(message) between 1 and 120
      )
    ),
  constraint club_join_requests_resolved_consistency
    check (
      (status = 'pending' and resolved_at is null and resolved_by is null)
      or (status <> 'pending' and resolved_at is not null)
    )
);

comment on table public.club_join_requests is
  'Approval-mode join queue. One pending per (club,user). Guests have no SELECT.';

create unique index club_join_requests_pending_uidx
  on public.club_join_requests (club_id, user_id)
  where status = 'pending';

create index club_join_requests_club_status_idx
  on public.club_join_requests (club_id, status, created_at desc);

create index club_join_requests_user_idx
  on public.club_join_requests (user_id, created_at desc);

-- -----------------------------------------------------------------------------
-- 5) Helpers (SECURITY DEFINER) — membership / role probes for RLS
--    MUST be DEFINER: INVOKER probes on club_members recurse into the same
--    table's RLS and break roster / ended-club policies.
--    auth.uid() remains the JWT caller under DEFINER. search_path=''.
-- -----------------------------------------------------------------------------
create or replace function public.is_club_member(p_club_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.club_members m
    where m.club_id = p_club_id
      and m.user_id = auth.uid()
  );
$$;

create or replace function public.is_club_host_or_admin(p_club_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.club_members m
    where m.club_id = p_club_id
      and m.user_id = auth.uid()
      and m.role in ('host', 'admin')
  );
$$;

create or replace function public.is_club_host(p_club_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.club_members m
    where m.club_id = p_club_id
      and m.user_id = auth.uid()
      and m.role = 'host'
  );
$$;

comment on function public.is_club_member(uuid) is
  'RLS helper: caller is a club_members row. SECURITY DEFINER + search_path='''' (avoid RLS recursion).';
comment on function public.is_club_host_or_admin(uuid) is
  'RLS helper: caller is host or admin of club. SECURITY DEFINER.';
comment on function public.is_club_host(uuid) is
  'RLS helper: caller is host of club. SECURITY DEFINER.';

-- -----------------------------------------------------------------------------
-- 6) Triggers — admin ≤2; tag max 3; host row ↔ clubs.host_user_id
-- -----------------------------------------------------------------------------
create or replace function public.club_members_enforce_roles()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  admin_n int;
  host_uid uuid;
begin
  if tg_op = 'INSERT' or tg_op = 'UPDATE' then
    if new.role = 'admin' then
      select count(*)::int into admin_n
      from public.club_members m
      where m.club_id = new.club_id
        and m.role = 'admin'
        and (tg_op = 'INSERT' or m.user_id is distinct from old.user_id);
      if admin_n >= 2 then
        raise exception 'club_admins_max_2' using errcode = '54000';
      end if;
    end if;

    if new.role = 'host' then
      select c.host_user_id into host_uid
      from public.clubs c
      where c.id = new.club_id;
      if host_uid is distinct from new.user_id then
        raise exception 'club_host_row_mismatch' using errcode = '23514';
      end if;
    end if;
  end if;
  return coalesce(new, old);
end;
$$;

drop trigger if exists club_members_enforce_roles_trg on public.club_members;
create trigger club_members_enforce_roles_trg
  before insert or update of role, user_id, club_id on public.club_members
  for each row execute function public.club_members_enforce_roles();

create or replace function public.club_interest_tags_enforce_max_3()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  n int;
  active_ok boolean;
begin
  select t.active into active_ok
  from public.interest_tags t
  where t.slug = new.tag_slug;
  if active_ok is distinct from true then
    raise exception 'club_interest_tag_inactive_or_missing: %', new.tag_slug
      using errcode = '22023';
  end if;

  select count(*)::int into n
  from public.club_interest_tags t
  where t.club_id = new.club_id
    and (tg_op = 'INSERT' or t.tag_slug is distinct from old.tag_slug);
  if n >= 3 then
    raise exception 'club_interest_tags_max_3' using errcode = '54000';
  end if;
  return new;
end;
$$;

drop trigger if exists club_interest_tags_enforce_max_3_trg on public.club_interest_tags;
create trigger club_interest_tags_enforce_max_3_trg
  before insert or update on public.club_interest_tags
  for each row execute function public.club_interest_tags_enforce_max_3();

-- -----------------------------------------------------------------------------
-- 7) RLS — least privilege (FORCE)
-- -----------------------------------------------------------------------------
alter table public.clubs enable row level security;
alter table public.clubs force row level security;
alter table public.club_members enable row level security;
alter table public.club_members force row level security;
alter table public.club_interest_tags enable row level security;
alter table public.club_interest_tags force row level security;
alter table public.club_join_requests enable row level security;
alter table public.club_join_requests force row level security;

-- clubs: public meta for active; members may also see ended clubs they belong to
drop policy if exists "clubs select public active" on public.clubs;
drop policy if exists "clubs select member ended" on public.clubs;
create policy "clubs select public active"
  on public.clubs for select
  to anon, authenticated
  using (status = 'active');

create policy "clubs select member ended"
  on public.clubs for select
  to authenticated
  using (
    status = 'ended'
    and public.is_club_member(id)
  );

-- No client INSERT/UPDATE/DELETE policies on clubs (RPC / service_role only).
drop policy if exists "clubs insert denied for clients" on public.clubs;
create policy "clubs insert denied for clients"
  on public.clubs as restrictive for insert
  to anon, authenticated
  with check (false);

drop policy if exists "clubs update denied for clients" on public.clubs;
create policy "clubs update denied for clients"
  on public.clubs as restrictive for update
  to anon, authenticated
  using (false)
  with check (false);

drop policy if exists "clubs delete denied for clients" on public.clubs;
create policy "clubs delete denied for clients"
  on public.clubs as restrictive for delete
  to anon, authenticated
  using (false);

-- club_members: own rows + fellow members of same club (D3: guests blocked)
drop policy if exists "club_members select own" on public.club_members;
drop policy if exists "club_members select roster if member" on public.club_members;
create policy "club_members select own"
  on public.club_members for select
  to authenticated
  using (user_id = auth.uid());

create policy "club_members select roster if member"
  on public.club_members for select
  to authenticated
  using (public.is_club_member(club_id));

drop policy if exists "club_members mutate denied for clients" on public.club_members;
create policy "club_members insert denied for clients"
  on public.club_members as restrictive for insert
  to anon, authenticated
  with check (false);
create policy "club_members update denied for clients"
  on public.club_members as restrictive for update
  to anon, authenticated
  using (false) with check (false);
create policy "club_members delete denied for clients"
  on public.club_members as restrictive for delete
  to anon, authenticated
  using (false);

-- club_interest_tags: readable when club is active (public card) or member of ended
drop policy if exists "club_interest_tags select public" on public.club_interest_tags;
create policy "club_interest_tags select public"
  on public.club_interest_tags for select
  to anon, authenticated
  using (
    exists (
      select 1 from public.clubs c
      where c.id = club_id
        and (
          c.status = 'active'
          or (c.status = 'ended' and public.is_club_member(c.id))
        )
    )
  );

create policy "club_interest_tags insert denied for clients"
  on public.club_interest_tags as restrictive for insert
  to anon, authenticated
  with check (false);
create policy "club_interest_tags update denied for clients"
  on public.club_interest_tags as restrictive for update
  to anon, authenticated
  using (false) with check (false);
create policy "club_interest_tags delete denied for clients"
  on public.club_interest_tags as restrictive for delete
  to anon, authenticated
  using (false);

-- club_join_requests: own requests OR host/admin of club (D3 guests blocked)
drop policy if exists "club_join_requests select own" on public.club_join_requests;
drop policy if exists "club_join_requests select host admin" on public.club_join_requests;
create policy "club_join_requests select own"
  on public.club_join_requests for select
  to authenticated
  using (user_id = auth.uid());

create policy "club_join_requests select host admin"
  on public.club_join_requests for select
  to authenticated
  using (public.is_club_host_or_admin(club_id));

create policy "club_join_requests insert denied for clients"
  on public.club_join_requests as restrictive for insert
  to anon, authenticated
  with check (false);
create policy "club_join_requests update denied for clients"
  on public.club_join_requests as restrictive for update
  to anon, authenticated
  using (false) with check (false);
create policy "club_join_requests delete denied for clients"
  on public.club_join_requests as restrictive for delete
  to anon, authenticated
  using (false);

-- -----------------------------------------------------------------------------
-- 8) Grants — column allowlist for public club cards (D3)
-- -----------------------------------------------------------------------------
revoke all on table public.clubs from public, anon, authenticated;
revoke all on table public.club_members from public, anon, authenticated;
revoke all on table public.club_interest_tags from public, anon, authenticated;
revoke all on table public.club_join_requests from public, anon, authenticated;

-- Public card fields only (no host_user_id / ended_at exposure via column grant).
-- host_user_id SELECT withheld from anon; authenticated members need it for manage UX
-- via RPC/detail API preferentially — grant SELECT host_user_id only to authenticated.
grant select (
  id,
  name,
  intro,
  region_sido,
  region_sigungu,
  join_mode,
  capacity,
  member_count,
  status,
  cover_interest_slug,
  created_at
) on table public.clubs to anon, authenticated;

grant select (
  host_user_id,
  updated_at,
  ended_at
) on table public.clubs to authenticated;
-- Note: anon still blocked from host_user_id by missing GRANT even if RLS allows row.
-- Authenticated non-members can see host_user_id on active clubs — display nick via
-- profiles_public only; never email. Detail API should omit host for guests (anon).

grant select on table public.club_members to authenticated;
-- anon: no SELECT grant (D3 hide roster)

grant select (
  club_id,
  tag_slug,
  sort_order
) on table public.club_interest_tags to anon, authenticated;

grant select on table public.club_join_requests to authenticated;
-- anon: no SELECT (D3 hide requests)

-- Helper EXECUTE for RLS (authenticated + anon for is_club_member used in ended path —
-- anon never matches auth.uid(), returns false safely)
grant execute on function public.is_club_member(uuid) to anon, authenticated;
grant execute on function public.is_club_host_or_admin(uuid) to authenticated;
grant execute on function public.is_club_host(uuid) to authenticated;
revoke all on function public.club_members_enforce_roles() from public, anon, authenticated;
revoke all on function public.club_interest_tags_enforce_max_3() from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- 9) SECURITY DEFINER RPCs — race-safe mutations (auth.uid() only)
-- -----------------------------------------------------------------------------

-- Internal: require completed onboarding
create or replace function public.club_require_completed_member()
returns uuid
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  completed timestamptz;
begin
  if uid is null then
    raise exception 'club_not_authenticated' using errcode = '42501';
  end if;
  select p.onboarding_completed_at into completed
  from public.profiles p
  where p.user_id = uid;
  if completed is null then
    raise exception 'club_onboarding_required' using errcode = '42501';
  end if;
  return uid;
end;
$$;

revoke all on function public.club_require_completed_member() from public, anon, authenticated;

create or replace function public.create_club(
  p_name text,
  p_intro text,
  p_region_sido text,
  p_region_sigungu text,
  p_join_mode text,
  p_capacity int,
  p_tag_slugs text[],
  p_cover_interest_slug text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid;
  cleaned text[];
  distinct_n int;
  valid_n int;
  created_n int;
  joined_n int;
  new_id uuid;
  cover text;
  i int;
begin
  uid := public.club_require_completed_member();

  -- Lock order: user only (club id not yet known)
  perform pg_advisory_xact_lock(8140001, hashtext(uid::text));

  select count(*)::int into created_n
  from public.clubs c
  where c.host_user_id = uid
    and c.status = 'active';
  if created_n >= 3 then
    raise exception 'club_create_cap_3' using errcode = '54000';
  end if;

  -- Host counts toward join cap (D8)
  select count(*)::int into joined_n
  from public.club_members m
  join public.clubs c on c.id = m.club_id
  where m.user_id = uid
    and c.status = 'active';
  if joined_n >= 10 then
    raise exception 'club_join_cap_10' using errcode = '54000';
  end if;

  if p_tag_slugs is null then
    raise exception 'club_tags_required' using errcode = '22023';
  end if;

  select array_agg(distinct btrim(s))
  into cleaned
  from unnest(p_tag_slugs) as s
  where s is not null and length(btrim(s)) > 0;

  distinct_n := coalesce(cardinality(cleaned), 0);
  if distinct_n < 1 or distinct_n > 3 then
    raise exception 'club_tags_1_to_3' using errcode = '22023';
  end if;

  select count(*)::int into valid_n
  from public.interest_tags t
  where t.active = true
    and t.slug = any (cleaned);
  if valid_n <> distinct_n then
    raise exception 'club_invalid_interest_tags' using errcode = '22023';
  end if;

  cover := nullif(btrim(coalesce(p_cover_interest_slug, '')), '');
  if cover is null then
    cover := cleaned[1];
  elsif not (cover = any (cleaned)) then
    raise exception 'club_cover_must_be_one_of_tags' using errcode = '22023';
  end if;

  insert into public.clubs (
    name,
    intro,
    region_sido,
    region_sigungu,
    join_mode,
    capacity,
    member_count,
    host_user_id,
    status,
    cover_interest_slug,
    created_at,
    updated_at,
    ended_at
  ) values (
    btrim(p_name),
    btrim(p_intro),
    btrim(p_region_sido),
    nullif(btrim(coalesce(p_region_sigungu, '')), ''),
    btrim(p_join_mode),
    p_capacity,
    1,
    uid,              -- never client-supplied host
    'active',
    cover,
    now(),
    now(),
    null
  )
  returning id into new_id;

  insert into public.club_members (club_id, user_id, role, joined_at)
  values (new_id, uid, 'host', now());

  for i in 1..distinct_n loop
    insert into public.club_interest_tags (club_id, tag_slug, sort_order)
    values (new_id, cleaned[i], i - 1);
  end loop;

  return jsonb_build_object(
    'id', new_id,
    'member_count', 1,
    'host_user_id', uid,
    'cover_interest_slug', cover
  );
end;
$$;

create or replace function public.join_club_open(p_club_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid;
  c record;
  joined_n int;
  updated_n int;
begin
  uid := public.club_require_completed_member();

  -- Lock order: club → user
  perform pg_advisory_xact_lock(8140002, hashtext(p_club_id::text));
  perform pg_advisory_xact_lock(8140001, hashtext(uid::text));

  select * into c
  from public.clubs
  where id = p_club_id
  for update;
  if not found then
    raise exception 'club_not_found' using errcode = 'P0002';
  end if;
  if c.status <> 'active' then
    raise exception 'club_not_active' using errcode = '22023';
  end if;
  if c.join_mode <> 'open' then
    raise exception 'club_not_open_mode' using errcode = '22023';
  end if;
  if c.member_count >= c.capacity then
    raise exception 'club_full' using errcode = '54000';
  end if;

  if exists (
    select 1 from public.club_members m
    where m.club_id = p_club_id and m.user_id = uid
  ) then
    return jsonb_build_object('id', p_club_id, 'already_member', true);
  end if;

  select count(*)::int into joined_n
  from public.club_members m
  join public.clubs x on x.id = m.club_id
  where m.user_id = uid
    and x.status = 'active';
  if joined_n >= 10 then
    raise exception 'club_join_cap_10' using errcode = '54000';
  end if;

  insert into public.club_members (club_id, user_id, role, joined_at)
  values (p_club_id, uid, 'member', now());

  update public.clubs
  set member_count = member_count + 1,
      updated_at = now()
  where id = p_club_id
    and status = 'active'
    and member_count < capacity;
  get diagnostics updated_n = row_count;
  if updated_n <> 1 then
    raise exception 'club_full' using errcode = '54000';
  end if;

  return jsonb_build_object(
    'id', p_club_id,
    'already_member', false,
    'member_count', c.member_count + 1
  );
end;
$$;

create or replace function public.request_club_join(
  p_club_id uuid,
  p_message text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid;
  c record;
  joined_n int;
  req_id uuid;
  msg text;
begin
  uid := public.club_require_completed_member();
  msg := nullif(btrim(coalesce(p_message, '')), '');

  perform pg_advisory_xact_lock(8140002, hashtext(p_club_id::text));
  perform pg_advisory_xact_lock(8140001, hashtext(uid::text));

  select * into c from public.clubs where id = p_club_id for update;
  if not found then
    raise exception 'club_not_found' using errcode = 'P0002';
  end if;
  if c.status <> 'active' then
    raise exception 'club_not_active' using errcode = '22023';
  end if;
  if c.join_mode <> 'approval' then
    raise exception 'club_not_approval_mode' using errcode = '22023';
  end if;
  if exists (
    select 1 from public.club_members m
    where m.club_id = p_club_id and m.user_id = uid
  ) then
    raise exception 'club_already_member' using errcode = '23505';
  end if;

  select count(*)::int into joined_n
  from public.club_members m
  join public.clubs x on x.id = m.club_id
  where m.user_id = uid and x.status = 'active';
  if joined_n >= 10 then
    raise exception 'club_join_cap_10' using errcode = '54000';
  end if;

  insert into public.club_join_requests (
    club_id, user_id, message, status, created_at
  ) values (
    p_club_id, uid, msg, 'pending', now()
  )
  returning id into req_id;

  return jsonb_build_object('request_id', req_id, 'status', 'pending');
exception
  when unique_violation then
    raise exception 'club_join_request_pending' using errcode = '23505';
end;
$$;

create or replace function public.resolve_club_join_request(
  p_request_id uuid,
  p_approve boolean
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor uuid;
  req record;
  c record;
  joined_n int;
  updated_n int;
  admin_ok boolean;
begin
  actor := public.club_require_completed_member();

  select r.* into req
  from public.club_join_requests r
  where r.id = p_request_id
  for update;
  if not found then
    raise exception 'club_join_request_not_found' using errcode = 'P0002';
  end if;
  if req.status <> 'pending' then
    raise exception 'club_join_request_not_pending' using errcode = '22023';
  end if;

  -- Lock order: club → requester user
  perform pg_advisory_xact_lock(8140002, hashtext(req.club_id::text));
  perform pg_advisory_xact_lock(8140001, hashtext(req.user_id::text));

  select * into c from public.clubs where id = req.club_id for update;
  if not found or c.status <> 'active' then
    raise exception 'club_not_active' using errcode = '22023';
  end if;

  select public.is_club_host_or_admin(req.club_id) into admin_ok;
  -- is_club_host_or_admin uses auth.uid(); under DEFINER auth.uid() is still caller
  if not coalesce(admin_ok, false) then
    raise exception 'club_host_admin_required' using errcode = '42501';
  end if;

  if not p_approve then
    update public.club_join_requests
    set status = 'rejected',
        resolved_at = now(),
        resolved_by = actor
    where id = p_request_id;
    return jsonb_build_object('request_id', p_request_id, 'status', 'rejected');
  end if;

  if c.member_count >= c.capacity then
    raise exception 'club_full' using errcode = '54000';
  end if;

  if exists (
    select 1 from public.club_members m
    where m.club_id = req.club_id and m.user_id = req.user_id
  ) then
    update public.club_join_requests
    set status = 'approved',
        resolved_at = now(),
        resolved_by = actor
    where id = p_request_id;
    return jsonb_build_object(
      'request_id', p_request_id,
      'status', 'approved',
      'already_member', true
    );
  end if;

  select count(*)::int into joined_n
  from public.club_members m
  join public.clubs x on x.id = m.club_id
  where m.user_id = req.user_id and x.status = 'active';
  if joined_n >= 10 then
    raise exception 'club_join_cap_10' using errcode = '54000';
  end if;

  insert into public.club_members (club_id, user_id, role, joined_at)
  values (req.club_id, req.user_id, 'member', now());

  update public.clubs
  set member_count = member_count + 1,
      updated_at = now()
  where id = req.club_id
    and status = 'active'
    and member_count < capacity;
  get diagnostics updated_n = row_count;
  if updated_n <> 1 then
    raise exception 'club_full' using errcode = '54000';
  end if;

  update public.club_join_requests
  set status = 'approved',
      resolved_at = now(),
      resolved_by = actor
  where id = p_request_id;

  return jsonb_build_object(
    'request_id', p_request_id,
    'status', 'approved',
    'already_member', false,
    'member_count', c.member_count + 1
  );
end;
$$;

create or replace function public.leave_club(p_club_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid;
  c record;
  my_role text;
  updated_n int;
begin
  uid := public.club_require_completed_member();

  perform pg_advisory_xact_lock(8140002, hashtext(p_club_id::text));
  perform pg_advisory_xact_lock(8140001, hashtext(uid::text));

  select * into c from public.clubs where id = p_club_id for update;
  if not found then
    raise exception 'club_not_found' using errcode = 'P0002';
  end if;

  select m.role into my_role
  from public.club_members m
  where m.club_id = p_club_id and m.user_id = uid;
  if my_role is null then
    raise exception 'club_not_member' using errcode = 'P0002';
  end if;
  if my_role = 'host' then
    raise exception 'club_host_must_delegate_or_end' using errcode = '42501';
  end if;

  delete from public.club_members
  where club_id = p_club_id and user_id = uid;

  if c.status = 'active' then
    update public.clubs
    set member_count = greatest(member_count - 1, 1),
        updated_at = now()
    where id = p_club_id
      and member_count > 1;
    get diagnostics updated_n = row_count;
    -- If somehow count would drop below 1 with non-host leave, refuse
    if updated_n <> 1 then
      raise exception 'club_member_count_underflow' using errcode = '23514';
    end if;
  end if;

  return jsonb_build_object('id', p_club_id, 'left', true);
end;
$$;

create or replace function public.kick_club_member(
  p_club_id uuid,
  p_user_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor uuid;
  c record;
  target_role text;
  updated_n int;
begin
  actor := public.club_require_completed_member();
  if p_user_id = actor then
    raise exception 'club_cannot_kick_self' using errcode = '22023';
  end if;

  perform pg_advisory_xact_lock(8140002, hashtext(p_club_id::text));
  perform pg_advisory_xact_lock(8140001, hashtext(p_user_id::text));

  select * into c from public.clubs where id = p_club_id for update;
  if not found or c.status <> 'active' then
    raise exception 'club_not_active' using errcode = '22023';
  end if;

  if not public.is_club_host_or_admin(p_club_id) then
    raise exception 'club_host_admin_required' using errcode = '42501';
  end if;

  select m.role into target_role
  from public.club_members m
  where m.club_id = p_club_id and m.user_id = p_user_id;
  if target_role is null then
    raise exception 'club_target_not_member' using errcode = 'P0002';
  end if;
  if target_role = 'host' then
    raise exception 'club_cannot_kick_host' using errcode = '42501';
  end if;
  -- Admins may kick members only; host may kick admin or member
  if target_role = 'admin' and not public.is_club_host(p_club_id) then
    raise exception 'club_admin_kick_requires_host' using errcode = '42501';
  end if;

  delete from public.club_members
  where club_id = p_club_id and user_id = p_user_id;

  update public.clubs
  set member_count = greatest(member_count - 1, 1),
      updated_at = now()
  where id = p_club_id
    and member_count > 1;
  get diagnostics updated_n = row_count;
  if updated_n <> 1 then
    raise exception 'club_member_count_underflow' using errcode = '23514';
  end if;

  return jsonb_build_object('id', p_club_id, 'kicked', p_user_id);
end;
$$;

create or replace function public.delegate_club_host(
  p_club_id uuid,
  p_new_host_user_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid;
  c record;
begin
  uid := public.club_require_completed_member();

  perform pg_advisory_xact_lock(8140002, hashtext(p_club_id::text));
  -- Lock both users in UUID order to avoid deadlock on concurrent delegate
  if uid::text < p_new_host_user_id::text then
    perform pg_advisory_xact_lock(8140001, hashtext(uid::text));
    perform pg_advisory_xact_lock(8140001, hashtext(p_new_host_user_id::text));
  else
    perform pg_advisory_xact_lock(8140001, hashtext(p_new_host_user_id::text));
    perform pg_advisory_xact_lock(8140001, hashtext(uid::text));
  end if;

  select * into c from public.clubs where id = p_club_id for update;
  if not found or c.status <> 'active' then
    raise exception 'club_not_active' using errcode = '22023';
  end if;
  if c.host_user_id <> uid or not public.is_club_host(p_club_id) then
    raise exception 'club_host_required' using errcode = '42501';
  end if;
  if p_new_host_user_id = uid then
    raise exception 'club_delegate_same_user' using errcode = '22023';
  end if;
  if not exists (
    select 1 from public.club_members m
    where m.club_id = p_club_id and m.user_id = p_new_host_user_id
  ) then
    raise exception 'club_delegate_target_not_member' using errcode = 'P0002';
  end if;

  -- Temporarily demote old host to member so unique host index allows promote
  update public.club_members
  set role = 'member'
  where club_id = p_club_id and user_id = uid;

  update public.clubs
  set host_user_id = p_new_host_user_id,
      updated_at = now()
  where id = p_club_id;

  update public.club_members
  set role = 'host'
  where club_id = p_club_id and user_id = p_new_host_user_id;

  return jsonb_build_object(
    'id', p_club_id,
    'host_user_id', p_new_host_user_id,
    'prior_host_user_id', uid
  );
end;
$$;

create or replace function public.set_club_admin(
  p_club_id uuid,
  p_user_id uuid,
  p_make_admin boolean
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid;
  c record;
  target_role text;
  admin_n int;
begin
  uid := public.club_require_completed_member();

  perform pg_advisory_xact_lock(8140002, hashtext(p_club_id::text));
  perform pg_advisory_xact_lock(8140001, hashtext(p_user_id::text));

  select * into c from public.clubs where id = p_club_id for update;
  if not found or c.status <> 'active' then
    raise exception 'club_not_active' using errcode = '22023';
  end if;
  if not public.is_club_host(p_club_id) then
    raise exception 'club_host_required' using errcode = '42501';
  end if;
  if p_user_id = uid then
    raise exception 'club_host_is_not_admin_slot' using errcode = '22023';
  end if;

  select m.role into target_role
  from public.club_members m
  where m.club_id = p_club_id and m.user_id = p_user_id;
  if target_role is null then
    raise exception 'club_target_not_member' using errcode = 'P0002';
  end if;
  if target_role = 'host' then
    raise exception 'club_cannot_change_host_via_admin' using errcode = '22023';
  end if;

  if p_make_admin then
    select count(*)::int into admin_n
    from public.club_members m
    where m.club_id = p_club_id and m.role = 'admin';
    if target_role <> 'admin' and admin_n >= 2 then
      raise exception 'club_admins_max_2' using errcode = '54000';
    end if;
    update public.club_members
    set role = 'admin'
    where club_id = p_club_id and user_id = p_user_id;
  else
    update public.club_members
    set role = 'member'
    where club_id = p_club_id and user_id = p_user_id;
  end if;

  return jsonb_build_object(
    'id', p_club_id,
    'user_id', p_user_id,
    'admin', p_make_admin
  );
end;
$$;

create or replace function public.end_club(p_club_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid;
  c record;
begin
  uid := public.club_require_completed_member();

  perform pg_advisory_xact_lock(8140002, hashtext(p_club_id::text));
  perform pg_advisory_xact_lock(8140001, hashtext(uid::text));

  select * into c from public.clubs where id = p_club_id for update;
  if not found then
    raise exception 'club_not_found' using errcode = 'P0002';
  end if;
  if c.status <> 'active' then
    raise exception 'club_already_ended' using errcode = '22023';
  end if;
  if c.host_user_id <> uid or not public.is_club_host(p_club_id) then
    raise exception 'club_host_required' using errcode = '42501';
  end if;

  update public.clubs
  set status = 'ended',
      ended_at = now(),
      updated_at = now()
  where id = p_club_id;

  -- Cancel pending join requests
  update public.club_join_requests
  set status = 'cancelled',
      resolved_at = now(),
      resolved_by = uid
  where club_id = p_club_id
    and status = 'pending';

  return jsonb_build_object('id', p_club_id, 'status', 'ended', 'ended_at', now());
end;
$$;

create or replace function public.cancel_club_join_request(p_request_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid;
  req record;
begin
  uid := public.club_require_completed_member();

  select r.* into req
  from public.club_join_requests r
  where r.id = p_request_id
  for update;
  if not found then
    raise exception 'club_join_request_not_found' using errcode = 'P0002';
  end if;
  if req.user_id <> uid then
    raise exception 'club_join_request_not_owner' using errcode = '42501';
  end if;
  if req.status <> 'pending' then
    raise exception 'club_join_request_not_pending' using errcode = '22023';
  end if;

  update public.club_join_requests
  set status = 'cancelled',
      resolved_at = now(),
      resolved_by = uid
  where id = p_request_id;

  return jsonb_build_object('request_id', p_request_id, 'status', 'cancelled');
end;
$$;

-- RPC grants: authenticated EXECUTE only; revoke from anon/PUBLIC
revoke all on function public.create_club(text, text, text, text, text, int, text[], text) from public, anon;
revoke all on function public.join_club_open(uuid) from public, anon;
revoke all on function public.request_club_join(uuid, text) from public, anon;
revoke all on function public.resolve_club_join_request(uuid, boolean) from public, anon;
revoke all on function public.leave_club(uuid) from public, anon;
revoke all on function public.kick_club_member(uuid, uuid) from public, anon;
revoke all on function public.delegate_club_host(uuid, uuid) from public, anon;
revoke all on function public.set_club_admin(uuid, uuid, boolean) from public, anon;
revoke all on function public.end_club(uuid) from public, anon;
revoke all on function public.cancel_club_join_request(uuid) from public, anon;

grant execute on function public.create_club(text, text, text, text, text, int, text[], text) to authenticated;
grant execute on function public.join_club_open(uuid) to authenticated;
grant execute on function public.request_club_join(uuid, text) to authenticated;
grant execute on function public.resolve_club_join_request(uuid, boolean) to authenticated;
grant execute on function public.leave_club(uuid) to authenticated;
grant execute on function public.kick_club_member(uuid, uuid) to authenticated;
grant execute on function public.delegate_club_host(uuid, uuid) to authenticated;
grant execute on function public.set_club_admin(uuid, uuid, boolean) to authenticated;
grant execute on function public.end_club(uuid) to authenticated;
grant execute on function public.cancel_club_join_request(uuid) to authenticated;

comment on function public.create_club is
  'D8 race-safe create: user lock → create≤3 + join≤10 → club + host member + 1–3 tags. host_user_id := auth.uid().';
comment on function public.join_club_open is
  'Open join: club→user locks, FOR UPDATE, capacity, join≤10, UNIQUE member.';
comment on function public.end_club is
  'D4 host-only soft end. Cancels pending requests. No hard delete.';

-- -----------------------------------------------------------------------------
-- 10) COMMIT-time assertions
-- -----------------------------------------------------------------------------
do $$
declare
  r record;
  public_priv boolean;
  t text;
  tables text[] := array[
    'clubs',
    'club_members',
    'club_interest_tags',
    'club_join_requests'
  ];
begin
  foreach t in array tables loop
    select c.relrowsecurity, c.relforcerowsecurity
    into r
    from pg_class c
    where c.oid = ('public.' || t)::regclass;
    if r.relrowsecurity is not true or r.relforcerowsecurity is not true then
      raise exception 'clubs_014_assert_force_rls_failed: %', t
        using errcode = '42501';
    end if;

    if has_table_privilege('anon', 'public.' || t, 'INSERT')
      or has_table_privilege('anon', 'public.' || t, 'UPDATE')
      or has_table_privilege('anon', 'public.' || t, 'DELETE')
      or has_table_privilege('authenticated', 'public.' || t, 'INSERT')
      or has_table_privilege('authenticated', 'public.' || t, 'UPDATE')
      or has_table_privilege('authenticated', 'public.' || t, 'DELETE')
    then
      raise exception 'clubs_014_assert_no_client_dml_failed: %', t
        using errcode = '42501';
    end if;

    select exists (
      select 1
      from pg_class c
      cross join lateral aclexplode(
        coalesce(c.relacl, acldefault('r'::"char", c.relowner))
      ) as a(grantor, grantee, privilege_type, is_grantable)
      where c.oid = ('public.' || t)::regclass
        and a.grantee = 0
        and a.privilege_type in (
          'SELECT', 'INSERT', 'UPDATE', 'DELETE', 'TRUNCATE',
          'REFERENCES', 'TRIGGER'
        )
    ) into public_priv;
    if public_priv then
      raise exception 'clubs_014_assert_public_revoked_failed: %', t
        using errcode = '42501';
    end if;
  end loop;

  -- anon must not SELECT club_members / club_join_requests
  if has_table_privilege('anon', 'public.club_members', 'SELECT')
    or has_table_privilege('anon', 'public.club_join_requests', 'SELECT')
  then
    raise exception 'clubs_014_assert_anon_roster_requests_denied_failed'
      using errcode = '42501';
  end if;

  -- anon must not SELECT host_user_id
  if has_column_privilege('anon', 'public.clubs', 'host_user_id', 'SELECT') then
    raise exception 'clubs_014_assert_anon_host_col_denied_failed'
      using errcode = '42501';
  end if;

  -- member_count SELECT ok for public cards; INSERT/UPDATE on member_count denied
  if has_column_privilege('anon', 'public.clubs', 'member_count', 'UPDATE')
    or has_column_privilege('authenticated', 'public.clubs', 'member_count', 'UPDATE')
    or has_column_privilege('anon', 'public.clubs', 'member_count', 'INSERT')
    or has_column_privilege('authenticated', 'public.clubs', 'member_count', 'INSERT')
  then
    raise exception 'clubs_014_assert_member_count_immutable_failed'
      using errcode = '42501';
  end if;
end $$;

commit;

-- =============================================================================
-- PRE-CHECK (read-only; run BEFORE apply) — expect all false / deps true
-- =============================================================================
-- select to_regclass('public.profiles') is not null as profiles_ok;
-- select to_regclass('public.interest_tags') is not null as interest_tags_ok;
-- select to_regclass('public.clubs') is not null as clubs_exists;           -- expect false
-- select to_regclass('public.club_members') is not null as members_exists; -- expect false
-- select to_regclass('public.club_interest_tags') is not null as tags_exists;
-- select to_regclass('public.club_join_requests') is not null as req_exists;
-- select to_regclass('public.club_messages') is not null as messages_exists; -- expect false (deferred)
-- -- residual rooms belt unchanged:
-- select
--   has_table_privilege('anon', 'public.rooms', 'INSERT') as anon_rooms_insert,
--   has_table_privilege('authenticated', 'public.rooms', 'INSERT') as auth_rooms_insert,
--   has_column_privilege('anon', 'public.rooms', 'host_token_hash', 'SELECT') as anon_hash_select;

-- =============================================================================
-- POST-VERIFY (after approved Preview apply)
-- =============================================================================
-- select to_regclass('public.clubs') is not null as clubs_ok;
-- select column_name from information_schema.columns
-- where table_schema='public' and table_name='clubs' order by ordinal_position;
-- select conname from pg_constraint where conrelid='public.clubs'::regclass order by 1;
-- select indexname from pg_indexes where schemaname='public' and tablename like 'club%' order by 1;
-- select relname, relrowsecurity, relforcerowsecurity
-- from pg_class where relname in ('clubs','club_members','club_interest_tags','club_join_requests');
-- select
--   has_table_privilege('anon','public.club_members','SELECT') as anon_roster,         -- false
--   has_table_privilege('anon','public.club_join_requests','SELECT') as anon_requests, -- false
--   has_column_privilege('anon','public.clubs','host_user_id','SELECT') as anon_host,  -- false
--   has_column_privilege('anon','public.clubs','member_count','SELECT') as anon_count, -- true
--   has_table_privilege('authenticated','public.clubs','INSERT') as auth_clubs_ins,    -- false
--   has_function_privilege('authenticated','public.create_club(text,text,text,text,text,int,text[],text)','EXECUTE') as auth_create_rpc;
-- -- residual:
-- select has_column_privilege('anon','public.rooms','host_token_hash','SELECT') as rooms_hash; -- false

-- =============================================================================
-- ROLLBACK (Preview only · explicit approval · DESTROYS club data)
-- =============================================================================
-- begin;
-- drop function if exists public.cancel_club_join_request(uuid);
-- drop function if exists public.end_club(uuid);
-- drop function if exists public.set_club_admin(uuid, uuid, boolean);
-- drop function if exists public.delegate_club_host(uuid, uuid);
-- drop function if exists public.kick_club_member(uuid, uuid);
-- drop function if exists public.leave_club(uuid);
-- drop function if exists public.resolve_club_join_request(uuid, boolean);
-- drop function if exists public.request_club_join(uuid, text);
-- drop function if exists public.join_club_open(uuid);
-- drop function if exists public.create_club(text, text, text, text, text, int, text[], text);
-- drop function if exists public.club_require_completed_member();
-- drop function if exists public.club_interest_tags_enforce_max_3();
-- drop function if exists public.club_members_enforce_roles();
-- drop function if exists public.is_club_host(uuid);
-- drop function if exists public.is_club_host_or_admin(uuid);
-- drop function if exists public.is_club_member(uuid);
-- drop table if exists public.club_join_requests;
-- drop table if exists public.club_interest_tags;
-- drop table if exists public.club_members;
-- drop table if exists public.clubs;
-- commit;
