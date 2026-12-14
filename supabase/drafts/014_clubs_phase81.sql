-- =============================================================================
-- IEUM MAP — Phase 8.1 / 8.1.1 / 8.1.2 I:EUM CLUB schema (DRAFT 014-R2)
-- =============================================================================
-- DO NOT AUTO-RUN. Preview (ieum-preview / ifdrqrznkrlgkguobjjj) only after
-- explicit user SQL-apply approval (D13). Never Production. ₩0. No new env.
--
-- Design:
--   /cursor/stores/bc-fa7ed586-b54e-4865-aedd-7506cfa9fccd/docs/ieum-map-phase80-club-design.md
-- Reports:
--   /cursor/stores/bc-fa7ed586-b54e-4865-aedd-7506cfa9fccd/docs/ieum-map-phase81-club-sql-draft.md
--   /cursor/stores/bc-fa7ed586-b54e-4865-aedd-7506cfa9fccd/docs/ieum-map-phase811-club-sql-r1.md
--   /cursor/stores/bc-fa7ed586-b54e-4865-aedd-7506cfa9fccd/docs/ieum-map-phase812-club-sql-r2.md
-- Tip base: ed5f594 → c004351 (8.1) → 7883199 (R1) → this R2 harden
--   (PR #11 · cursor/pixel-maplibre-phase21-af12)
--
-- Depends on: public.profiles (006), public.interest_tags (007).
-- Does NOT touch rooms / messages / Presence / member_saves / host_token_hash.
-- Does NOT create club_messages (defer to later migration — D6/D7).
-- Does NOT create club_notices table here (D7: separate; shape documented in 8.1).
-- Does NOT auto-purge chat (retention design only; purge needs later approval).
-- Does NOT ship edit_club RPC (M4: edit is a separate later RPC).
-- Does NOT auto-delete join-request rows (M3: caps + cooldown only; no paid jobs).
--
-- Locked decisions (Phase 8.0 OK · D1–D14):
--   D1 capacity ∈ {10,20,30,50}
--   D2 join_mode ∈ {open, approval} (creator chooses)
--   D3 guest: public intro/interests/region/member_count only; no roster/requests/chat
--   D4 host-only end; soft status=ended before hard delete
--   D5 host + ≤2 admins; active host leave requires delegate or end;
--      ended host MAY leave (clears host_user_id + host membership; count frozen)
--   D8 create ≤3 active / join ≤10 active (host membership counts); race-safe
--   D9 nationwide sido + optional sigungu + online; no paid geo API
--   D12 cover = interest pixel slug only (no Storage upload column)
--
-- 8.1.1 R1 harden (H1–H4 / M1–M4) — preserved:
--   H1 delegate: target active-host count ≤3 under user advisory (same as create_club)
--   H2 member_count SoT = club_members AFTER INSERT/DELETE trigger (active only; ended frozen)
--   H3 host_user_id nullable + ON DELETE SET NULL; active requires non-null host;
--      ended retains host_user_id + host member row until wipe OR ended-host leave
--   H4 resolve/cancel: unlocked fetch club_id → club lock → re-read+revalidate; authz after lock
--   M1 DEFINER helpers + FORCE RLS recursion proof; search_path=''; revoke manage EXECUTE
--   M2 COMMIT assertions: DML/TRUNCATE/cols/PUBLIC/anon/RPC allowlist; rooms residual
--   M4 reject NULL booleans; already-member before capacity; approvee revalidate;
--      join_mode change + kick-rejoin = PROPOSALS; edit RPC not in 014
--
-- 8.1.2 R2 harden (user-approved):
--   M3 ENFORCED in request_club_join under club→user advisories:
--     pending ≤10 / member; pending ≤50 / club; creates ≤20 / member / 24h
--     (count creates even if later cancelled/rejected); reject cooldown 24h same club+user
--   Ended host leave: allow; atomically NULL host_user_id + delete host membership;
--     member_count stays frozen snapshot (H2)
--   Privilege: assert ALL columns of 4 club tables deny INSERT/UPDATE for clients;
--     DEFINER owner must be superuser OR BYPASSRLS
--   delegate_club_host: sort user advisories by actual hashtext key values
--   resolve approve: re-check applicant onboarding_completed_at
--   Rollback comments: tables before funcs; destructive wipe needs SEPARATE user approval
--
-- Identity: Auth UUID only via auth.uid() / verified server path.
-- Never store email / phone / real name. Never client-trust member_count.
-- Never trust client-supplied user_id as actor (JWT auth.uid() only).
-- Writes: SECURITY DEFINER RPCs (search_path='') OR Next service_role calling same RPCs.
-- Direct client INSERT/UPDATE/DELETE/TRUNCATE revoked.
--
-- Lock order (deadlock avoidance — always this order when both needed):
--   1) club advisory  pg_advisory_xact_lock(8140002, hashtext(club_id::text))
--   2) user advisory  pg_advisory_xact_lock(8140001, hashtext(user_id::text))
-- Create (no club yet): user lock only, then INSERT club + host member.
-- Delegate: club lock → two user locks sorted by hashtext(uid) key values (not UUID text).
-- Resolve/cancel by request_id: unlocked club_id fetch → club lock → row locks (never
--   lock request before club — that deadlocks with end_club updating pendings).
-- Deadlock SQLSTATE 40P01: client should retry the RPC (xact advisory locks release on abort).
--
-- Atomic: single BEGIN…COMMIT. Abort if any target table OR club RPC already exists.
-- =============================================================================

begin;

-- -----------------------------------------------------------------------------
-- 0) Prerequisites + abort if unexpected existing objects (no silent overwrite)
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

  -- Refuse silent CREATE OR REPLACE of same-named club funcs from a partial apply.
  if to_regprocedure('public.is_club_member(uuid)') is not null
    or to_regprocedure('public.is_club_host_or_admin(uuid)') is not null
    or to_regprocedure('public.is_club_host(uuid)') is not null
    or to_regprocedure('public.club_require_completed_member()') is not null
    or to_regprocedure('public.create_club(text,text,text,text,text,integer,text[],text)') is not null
    or to_regprocedure('public.join_club_open(uuid)') is not null
    or to_regprocedure('public.request_club_join(uuid,text)') is not null
    or to_regprocedure('public.resolve_club_join_request(uuid,boolean)') is not null
    or to_regprocedure('public.leave_club(uuid)') is not null
    or to_regprocedure('public.kick_club_member(uuid,uuid)') is not null
    or to_regprocedure('public.delegate_club_host(uuid,uuid)') is not null
    or to_regprocedure('public.set_club_admin(uuid,uuid,boolean)') is not null
    or to_regprocedure('public.end_club(uuid)') is not null
    or to_regprocedure('public.cancel_club_join_request(uuid)') is not null
    or to_regprocedure('public.club_members_sync_member_count()') is not null
  then
    raise exception
      'clubs_014_func_exists_abort: club functions already exist — refuse silent overwrite; drop only with explicit approval'
      using errcode = '42P13';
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
  -- SoT via club_members_sync_member_count trigger for status=active.
  -- Ended clubs FREEZE member_count at end time (trigger no-ops).
  -- Create inserts 0 then host member trigger bumps to 1.
  member_count int not null default 0,
  -- H3: nullable + ON DELETE SET NULL so ended clubs do not permanently block
  -- host account delete. Active requires non-null (CHECK). SET NULL on an active
  -- host delete violates CHECK → profile delete aborts (active still exactly 1 host).
  host_user_id uuid null references public.profiles (user_id) on delete set null,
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
    check (member_count >= 0 and member_count <= capacity),
  constraint clubs_status_check
    check (status in ('active', 'ended')),
  constraint clubs_ended_consistency
    check (
      (status = 'active' and ended_at is null)
      or (status = 'ended' and ended_at is not null)
    ),
  -- H3: active club always has a host UUID; ended may retain or null after wipe
  constraint clubs_active_host_required
    check (
      (status = 'active' and host_user_id is not null)
      or (status = 'ended')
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
  'Phase 8.1 I:EUM CLUB — persistent interest community. Separate from rooms. member_count server SoT via member trigger. Soft end via status=ended.';

comment on column public.clubs.member_count is
  'H2 SoT: maintained ONLY by club_members_sync_member_count for status=active. Ended = frozen snapshot. Never client-trusted. Leave/kick/join RPCs must NOT also ± count.';

comment on column public.clubs.host_user_id is
  'H3: Auth UUID of current/ending host. ON DELETE SET NULL. Active CHECK requires NOT NULL (blocks host account wipe). Ended retains host id + host member row until account wipe; then NULL. Forced to auth.uid() on create RPC.';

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
  'Durable CLUB membership. PK blocks dup join. D5: one host + ≤2 admins enforced by trigger/RPC. Profile CASCADE deletes rows; count sync trigger keeps active member_count consistent.';

create index club_members_user_joined_idx
  on public.club_members (user_id, joined_at desc);

create index club_members_club_role_idx
  on public.club_members (club_id, role);

-- Exactly one host row per club (active invariant; ended may lose host row on account wipe)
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
  'Approval-mode join queue. One pending per (club,user). Guests have no SELECT. M3 pending/resubmit caps are proposals — not enforced in 014-R1.';

create unique index club_join_requests_pending_uidx
  on public.club_join_requests (club_id, user_id)
  where status = 'pending';

create index club_join_requests_club_status_idx
  on public.club_join_requests (club_id, status, created_at desc);

create index club_join_requests_user_idx
  on public.club_join_requests (user_id, created_at desc);

-- M3 R2: pending-per-user + reject-cooldown lookups (₩0; no paid jobs)
create index club_join_requests_user_pending_idx
  on public.club_join_requests (user_id)
  where status = 'pending';

create index club_join_requests_reject_lookup_idx
  on public.club_join_requests (club_id, user_id, resolved_at desc)
  where status = 'rejected';

-- -----------------------------------------------------------------------------
-- 5) Helpers (SECURITY DEFINER) — membership / role probes for RLS
--    MUST be DEFINER: INVOKER probes on club_members recurse into the same
--    table's RLS and break roster / ended-club policies (FORCE RLS recursion).
--    auth.uid() remains the JWT caller under DEFINER. search_path=''.
--    Owner role is expected to have BYPASSRLS (Supabase postgres) so DEFINER
--    body can read club_members under FORCE RLS. JWT path uses auth.uid();
--    service_role may call RPCs but must NOT pass a client-trusted user_id.
-- -----------------------------------------------------------------------------
create function public.is_club_member(p_club_id uuid)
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

create function public.is_club_host_or_admin(p_club_id uuid)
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

create function public.is_club_host(p_club_id uuid)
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
  'RLS helper: caller is a club_members row. SECURITY DEFINER + search_path='''' (FORCE RLS recursion proof).';
comment on function public.is_club_host_or_admin(uuid) is
  'RLS helper: caller is host or admin of club. SECURITY DEFINER.';
comment on function public.is_club_host(uuid) is
  'RLS helper: caller is host of club. SECURITY DEFINER.';

-- -----------------------------------------------------------------------------
-- 6) Triggers — admin ≤2; tag max 3; host row ↔ clubs.host_user_id; member_count SoT
-- -----------------------------------------------------------------------------
create function public.club_members_enforce_roles()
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

create trigger club_members_enforce_roles_trg
  before insert or update of role, user_id, club_id on public.club_members
  for each row execute function public.club_members_enforce_roles();

create function public.club_interest_tags_enforce_max_3()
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

create trigger club_interest_tags_enforce_max_3_trg
  before insert or update on public.club_interest_tags
  for each row execute function public.club_interest_tags_enforce_max_3();

-- H2: single source of truth for member_count (active only). Ended frozen.
-- Handles RPC join/leave/kick AND profiles CASCADE account delete without
-- double-decrement (RPCs must not also ± member_count).
create function public.club_members_sync_member_count()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  cid uuid;
  st text;
begin
  cid := coalesce(new.club_id, old.club_id);
  select c.status into st from public.clubs c where c.id = cid;
  if st is distinct from 'active' then
    -- ended (or missing): leave frozen snapshot; do not ±
    return coalesce(new, old);
  end if;

  if tg_op = 'INSERT' then
    update public.clubs
    set member_count = member_count + 1,
        updated_at = now()
    where id = cid
      and status = 'active'
      and member_count < capacity;
    if not found then
      raise exception 'club_full' using errcode = '54000';
    end if;
  elsif tg_op = 'DELETE' then
    update public.clubs
    set member_count = greatest(member_count - 1, 0),
        updated_at = now()
    where id = cid
      and status = 'active';
  end if;
  return coalesce(new, old);
end;
$$;

create trigger club_members_sync_member_count_trg
  after insert or delete on public.club_members
  for each row execute function public.club_members_sync_member_count();

comment on function public.club_members_sync_member_count() is
  'H2 SoT: active clubs.member_count ±1 on club_members INSERT/DELETE. Ended frozen. No RPC double-count.';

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
create policy "clubs insert denied for clients"
  on public.clubs as restrictive for insert
  to anon, authenticated
  with check (false);

create policy "clubs update denied for clients"
  on public.clubs as restrictive for update
  to anon, authenticated
  using (false)
  with check (false);

create policy "clubs delete denied for clients"
  on public.clubs as restrictive for delete
  to anon, authenticated
  using (false);

-- club_members: own rows + fellow members of same club (D3: guests blocked)
create policy "club_members select own"
  on public.club_members for select
  to authenticated
  using (user_id = auth.uid());

create policy "club_members select roster if member"
  on public.club_members for select
  to authenticated
  using (public.is_club_member(club_id));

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

grant select on table public.club_members to authenticated;

grant select (
  club_id,
  tag_slug,
  sort_order
) on table public.club_interest_tags to anon, authenticated;

grant select on table public.club_join_requests to authenticated;

-- M1: minimal RLS helper EXECUTE. Manage/internal helpers revoked from clients.
revoke all on function public.is_club_member(uuid) from public;
revoke all on function public.is_club_host_or_admin(uuid) from public;
revoke all on function public.is_club_host(uuid) from public;
grant execute on function public.is_club_member(uuid) to anon, authenticated;
grant execute on function public.is_club_host_or_admin(uuid) to authenticated;
grant execute on function public.is_club_host(uuid) to authenticated;
revoke all on function public.club_members_enforce_roles() from public, anon, authenticated;
revoke all on function public.club_interest_tags_enforce_max_3() from public, anon, authenticated;
revoke all on function public.club_members_sync_member_count() from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- 9) SECURITY DEFINER RPCs — race-safe mutations (auth.uid() only)
-- -----------------------------------------------------------------------------

-- Internal: require completed onboarding (not client-callable)
create function public.club_require_completed_member()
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

create function public.create_club(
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
  final_count int;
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
    0,                -- host INSERT trigger bumps to 1 (H2 SoT)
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

  select c.member_count into final_count from public.clubs c where c.id = new_id;

  return jsonb_build_object(
    'id', new_id,
    'member_count', final_count,
    'host_user_id', uid,
    'cover_interest_slug', cover
  );
end;
$$;

create function public.join_club_open(p_club_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid;
  c record;
  joined_n int;
  final_count int;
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

  -- M4: already-member before capacity
  if exists (
    select 1 from public.club_members m
    where m.club_id = p_club_id and m.user_id = uid
  ) then
    return jsonb_build_object('id', p_club_id, 'already_member', true);
  end if;

  if c.member_count >= c.capacity then
    raise exception 'club_full' using errcode = '54000';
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
  -- H2: trigger +1; no RPC double-increment

  select c2.member_count into final_count
  from public.clubs c2 where c2.id = p_club_id;

  return jsonb_build_object(
    'id', p_club_id,
    'already_member', false,
    'member_count', final_count
  );
end;
$$;

create function public.request_club_join(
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
  pending_user_n int;
  pending_club_n int;
  recent_n int;
  req_id uuid;
  msg text;
begin
  uid := public.club_require_completed_member();
  msg := nullif(btrim(coalesce(p_message, '')), '');

  -- Lock order: club → user (caps counted under both advisories)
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

  -- M3 R2 (user-approved): spam limits under existing advisories. No auto-delete jobs.
  -- After reject: same user+club blocked 24h (cancel does NOT start cooldown).
  if exists (
    select 1
    from public.club_join_requests r
    where r.club_id = p_club_id
      and r.user_id = uid
      and r.status = 'rejected'
      and r.resolved_at >= now() - interval '24 hours'
  ) then
    raise exception 'club_join_request_reject_cooldown_24h' using errcode = '54000';
  end if;

  select count(*)::int into pending_user_n
  from public.club_join_requests r
  where r.user_id = uid
    and r.status = 'pending';
  if pending_user_n >= 10 then
    raise exception 'club_join_request_user_pending_cap_10' using errcode = '54000';
  end if;

  select count(*)::int into pending_club_n
  from public.club_join_requests r
  where r.club_id = p_club_id
    and r.status = 'pending';
  if pending_club_n >= 50 then
    raise exception 'club_join_request_club_pending_cap_50' using errcode = '54000';
  end if;

  -- Count creates in last 24h even if later cancelled/rejected/approved.
  select count(*)::int into recent_n
  from public.club_join_requests r
  where r.user_id = uid
    and r.created_at >= now() - interval '24 hours';
  if recent_n >= 20 then
    raise exception 'club_join_request_rate_20_per_24h' using errcode = '54000';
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

create function public.resolve_club_join_request(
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
  admin_ok boolean;
  v_club_id uuid;
  v_user_id uuid;
  final_count int;
begin
  actor := public.club_require_completed_member();

  -- M4: reject NULL boolean (PostgREST may omit → NULL)
  if p_approve is null then
    raise exception 'club_approve_required' using errcode = '22023';
  end if;

  -- H4: unlocked fetch club_id (no row lock yet) → club advisory → re-read
  select r.club_id, r.user_id into v_club_id, v_user_id
  from public.club_join_requests r
  where r.id = p_request_id;
  if v_club_id is null then
    raise exception 'club_join_request_not_found' using errcode = 'P0002';
  end if;

  perform pg_advisory_xact_lock(8140002, hashtext(v_club_id::text));
  perform pg_advisory_xact_lock(8140001, hashtext(v_user_id::text));

  select r.* into req
  from public.club_join_requests r
  where r.id = p_request_id
  for update;
  if not found then
    raise exception 'club_join_request_not_found' using errcode = 'P0002';
  end if;
  -- Revalidate after lock (end_club may have cancelled; club_id must match fetch)
  if req.club_id is distinct from v_club_id then
    raise exception 'club_join_request_club_mismatch' using errcode = '24000';
  end if;
  if req.status <> 'pending' then
    raise exception 'club_join_request_not_pending' using errcode = '22023';
  end if;

  select * into c from public.clubs where id = req.club_id for update;
  if not found or c.status <> 'active' then
    raise exception 'club_not_active' using errcode = '22023';
  end if;

  -- Authz AFTER locks (H4)
  select public.is_club_host_or_admin(req.club_id) into admin_ok;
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

  -- M4 / R2: already-member before capacity; revalidate approvee profile + onboarding
  if not exists (
    select 1 from public.profiles p where p.user_id = req.user_id
  ) then
    raise exception 'club_approvee_gone' using errcode = 'P0002';
  end if;
  if not exists (
    select 1
    from public.profiles p
    where p.user_id = req.user_id
      and p.onboarding_completed_at is not null
  ) then
    raise exception 'club_approvee_onboarding_required' using errcode = '42501';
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

  if c.member_count >= c.capacity then
    raise exception 'club_full' using errcode = '54000';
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
  -- H2: trigger +1

  update public.club_join_requests
  set status = 'approved',
      resolved_at = now(),
      resolved_by = actor
  where id = p_request_id;

  select c2.member_count into final_count
  from public.clubs c2 where c2.id = req.club_id;

  return jsonb_build_object(
    'request_id', p_request_id,
    'status', 'approved',
    'already_member', false,
    'member_count', final_count
  );
end;
$$;

create function public.leave_club(p_club_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid;
  c record;
  my_role text;
  frozen_count int;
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

  -- Active host: still must delegate or end. Ended host MAY leave.
  if my_role = 'host' then
    if c.status = 'active' then
      raise exception 'club_host_must_delegate_or_end' using errcode = '42501';
    end if;
    -- R2: ended host leave — atomically clear host_user_id + host membership.
    -- member_count stays frozen snapshot (H2 trigger no-ops when status=ended).
    frozen_count := c.member_count;
    update public.clubs
    set host_user_id = null,
        updated_at = now()
    where id = p_club_id
      and status = 'ended';
    delete from public.club_members
    where club_id = p_club_id and user_id = uid;
    return jsonb_build_object(
      'id', p_club_id,
      'left', true,
      'ended_host_cleared', true,
      'member_count', frozen_count
    );
  end if;

  delete from public.club_members
  where club_id = p_club_id and user_id = uid;
  -- H2: trigger −1 if active; ended frozen; no RPC double-decrement

  return jsonb_build_object('id', p_club_id, 'left', true);
end;
$$;

create function public.kick_club_member(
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
begin
  actor := public.club_require_completed_member();
  if p_user_id is null then
    raise exception 'club_kick_user_required' using errcode = '22023';
  end if;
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
  -- H2: trigger −1; M4 kick-rejoin policy = PROPOSAL (allow immediate rejoin in 014)

  return jsonb_build_object('id', p_club_id, 'kicked', p_user_id);
end;
$$;

create function public.delegate_club_host(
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
  created_n int;
  k_actor int;
  k_target int;
begin
  uid := public.club_require_completed_member();
  if p_new_host_user_id is null then
    raise exception 'club_delegate_target_required' using errcode = '22023';
  end if;

  perform pg_advisory_xact_lock(8140002, hashtext(p_club_id::text));
  -- R2: sort by actual advisory key values (hashtext), not UUID text — deterministic
  -- lock order matching the keys that create_club / join use.
  k_actor := hashtext(uid::text);
  k_target := hashtext(p_new_host_user_id::text);
  if k_actor < k_target then
    perform pg_advisory_xact_lock(8140001, k_actor);
    perform pg_advisory_xact_lock(8140001, k_target);
  elsif k_target < k_actor then
    perform pg_advisory_xact_lock(8140001, k_target);
    perform pg_advisory_xact_lock(8140001, k_actor);
  else
    -- identical hashtext keys: one lock covers both
    perform pg_advisory_xact_lock(8140001, k_actor);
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

  -- H1: target active host clubs ≤3 under user advisory (same order/count as create_club).
  -- Concurrent create_club by target serializes on the same 8140001 lock.
  select count(*)::int into created_n
  from public.clubs x
  where x.host_user_id = p_new_host_user_id
    and x.status = 'active';
  if created_n >= 3 then
    raise exception 'club_create_cap_3' using errcode = '54000';
  end if;

  -- Old host → member (already a member; join cap unchanged). New host already member.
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

create function public.set_club_admin(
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

  -- M4: reject NULL boolean
  if p_make_admin is null then
    raise exception 'club_make_admin_required' using errcode = '22023';
  end if;
  if p_user_id is null then
    raise exception 'club_admin_user_required' using errcode = '22023';
  end if;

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

create function public.end_club(p_club_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid;
  c record;
  ended_ts timestamptz := now();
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

  -- Soft end: retain host_user_id + host member row (H3 host-row retention).
  -- member_count FREEZES (H2 trigger no-ops after status=ended).
  update public.clubs
  set status = 'ended',
      ended_at = ended_ts,
      updated_at = ended_ts
  where id = p_club_id;

  -- Cancel pending join requests (holds club lock first — compatible with H4 resolve)
  update public.club_join_requests
  set status = 'cancelled',
      resolved_at = ended_ts,
      resolved_by = uid
  where club_id = p_club_id
    and status = 'pending';

  return jsonb_build_object('id', p_club_id, 'status', 'ended', 'ended_at', ended_ts);
end;
$$;

create function public.cancel_club_join_request(p_request_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid;
  req record;
  v_club_id uuid;
begin
  uid := public.club_require_completed_member();

  -- H4: unlocked club_id fetch → club lock → re-read (same order as end_club)
  select r.club_id into v_club_id
  from public.club_join_requests r
  where r.id = p_request_id;
  if v_club_id is null then
    raise exception 'club_join_request_not_found' using errcode = 'P0002';
  end if;

  perform pg_advisory_xact_lock(8140002, hashtext(v_club_id::text));

  select r.* into req
  from public.club_join_requests r
  where r.id = p_request_id
  for update;
  if not found then
    raise exception 'club_join_request_not_found' using errcode = 'P0002';
  end if;
  if req.club_id is distinct from v_club_id then
    raise exception 'club_join_request_club_mismatch' using errcode = '24000';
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
  'Open join: club→user locks, FOR UPDATE, already-member before capacity, join≤10; H2 trigger count.';
comment on function public.request_club_join is
  'M3 R2: under club→user locks — pending≤10/user, ≤50/club, creates≤20/user/24h, reject cooldown 24h. No auto-delete.';
comment on function public.leave_club is
  'Active host blocked (delegate/end). Ended host may leave: NULL host_user_id + delete host row; count frozen.';
comment on function public.delegate_club_host is
  'H1/R2: club lock → user locks sorted by hashtext key values → target active-host ≤3. Old host → member.';
comment on function public.end_club is
  'D4/H3 host-only soft end. Retains host_user_id + host row. Freezes member_count. Cancels pendings under club lock.';
comment on function public.resolve_club_join_request is
  'H4 lock order; M4 NULL approve reject; R2 approvee onboarding re-check; already-member before capacity.';

-- -----------------------------------------------------------------------------
-- 10) COMMIT-time assertions (M2 + R2 privilege polish)
-- -----------------------------------------------------------------------------
do $$
declare
  r record;
  public_priv boolean;
  public_col_priv boolean;
  t text;
  col_name text;
  tables text[] := array[
    'clubs',
    'club_members',
    'club_interest_tags',
    'club_join_requests'
  ];
  rpc text;
  allowed_rpcs text[] := array[
    'create_club(text,text,text,text,text,integer,text[],text)',
    'join_club_open(uuid)',
    'request_club_join(uuid,text)',
    'resolve_club_join_request(uuid,boolean)',
    'leave_club(uuid)',
    'kick_club_member(uuid,uuid)',
    'delegate_club_host(uuid,uuid)',
    'set_club_admin(uuid,uuid,boolean)',
    'end_club(uuid)',
    'cancel_club_join_request(uuid)'
  ];
  helper text;
  foid oid;
  prosecdef boolean;
  owner_ok boolean;
  definer_funcs text[] := array[
    'is_club_member(uuid)',
    'is_club_host_or_admin(uuid)',
    'is_club_host(uuid)',
    'club_require_completed_member()',
    'club_members_sync_member_count()',
    'create_club(text,text,text,text,text,integer,text[],text)',
    'join_club_open(uuid)',
    'request_club_join(uuid,text)',
    'resolve_club_join_request(uuid,boolean)',
    'leave_club(uuid)',
    'kick_club_member(uuid,uuid)',
    'delegate_club_host(uuid,uuid)',
    'set_club_admin(uuid,uuid,boolean)',
    'end_club(uuid)',
    'cancel_club_join_request(uuid)'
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
      or has_table_privilege('anon', 'public.' || t, 'TRUNCATE')
      or has_table_privilege('authenticated', 'public.' || t, 'INSERT')
      or has_table_privilege('authenticated', 'public.' || t, 'UPDATE')
      or has_table_privilege('authenticated', 'public.' || t, 'DELETE')
      or has_table_privilege('authenticated', 'public.' || t, 'TRUNCATE')
    then
      raise exception 'clubs_014_assert_no_client_dml_failed: %', t
        using errcode = '42501';
    end if;

    -- R2: EVERY column denies INSERT/UPDATE for client roles
    for col_name in
      select a.attname
      from pg_attribute a
      where a.attrelid = ('public.' || t)::regclass
        and a.attnum > 0
        and not a.attisdropped
    loop
      if has_column_privilege('anon', 'public.' || t, col_name, 'INSERT')
        or has_column_privilege('anon', 'public.' || t, col_name, 'UPDATE')
        or has_column_privilege('authenticated', 'public.' || t, col_name, 'INSERT')
        or has_column_privilege('authenticated', 'public.' || t, col_name, 'UPDATE')
      then
        raise exception 'clubs_014_assert_col_no_client_write_failed: %.%', t, col_name
          using errcode = '42501';
      end if;
    end loop;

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

  -- PUBLIC column ACL leftovers
  select exists (
    select 1
    from pg_attribute att
    cross join lateral aclexplode(
      coalesce(att.attacl, acldefault('c'::"char", (
        select c.relowner from pg_class c where c.oid = att.attrelid
      )))
    ) as a(grantor, grantee, privilege_type, is_grantable)
    where att.attrelid in (
      'public.clubs'::regclass,
      'public.club_members'::regclass,
      'public.club_interest_tags'::regclass,
      'public.club_join_requests'::regclass
    )
      and att.attnum > 0
      and not att.attisdropped
      and att.attacl is not null
      and a.grantee = 0
      and a.privilege_type in ('SELECT', 'INSERT', 'UPDATE', 'REFERENCES')
  ) into public_col_priv;
  if public_col_priv then
    raise exception 'clubs_014_assert_public_col_revoked_failed'
      using errcode = '42501';
  end if;

  -- anon must not SELECT club_members / club_join_requests
  if has_table_privilege('anon', 'public.club_members', 'SELECT')
    or has_table_privilege('anon', 'public.club_join_requests', 'SELECT')
  then
    raise exception 'clubs_014_assert_anon_roster_requests_denied_failed'
      using errcode = '42501';
  end if;

  -- anon must not SELECT host_user_id / ended_at
  if has_column_privilege('anon', 'public.clubs', 'host_user_id', 'SELECT')
    or has_column_privilege('anon', 'public.clubs', 'ended_at', 'SELECT')
  then
    raise exception 'clubs_014_assert_anon_host_col_denied_failed'
      using errcode = '42501';
  end if;

  -- Public allowlist: anon SELECT on card cols
  if not has_column_privilege('anon', 'public.clubs', 'member_count', 'SELECT')
    or not has_column_privilege('anon', 'public.clubs', 'name', 'SELECT')
  then
    raise exception 'clubs_014_assert_public_allowlist_failed'
      using errcode = '42501';
  end if;

  -- anon RPC deny + authenticated only on allowlist
  foreach rpc in array allowed_rpcs loop
    if has_function_privilege('anon', 'public.' || rpc, 'EXECUTE') then
      raise exception 'clubs_014_assert_anon_rpc_denied_failed: %', rpc
        using errcode = '42501';
    end if;
    if not has_function_privilege('authenticated', 'public.' || rpc, 'EXECUTE') then
      raise exception 'clubs_014_assert_auth_rpc_grant_failed: %', rpc
        using errcode = '42501';
    end if;
  end loop;

  -- Manage helpers must NOT be executable by clients
  if has_function_privilege('anon', 'public.club_require_completed_member()', 'EXECUTE')
    or has_function_privilege('authenticated', 'public.club_require_completed_member()', 'EXECUTE')
    or has_function_privilege('anon', 'public.club_members_sync_member_count()', 'EXECUTE')
    or has_function_privilege('authenticated', 'public.club_members_sync_member_count()', 'EXECUTE')
  then
    raise exception 'clubs_014_assert_manage_helper_exec_denied_failed'
      using errcode = '42501';
  end if;

  -- R2: every SECURITY DEFINER club func owner is superuser OR BYPASSRLS
  foreach helper in array definer_funcs loop
    select p.oid, p.prosecdef into foid, prosecdef
    from pg_proc p
    where p.oid = ('public.' || helper)::regprocedure;
    if prosecdef is not true then
      raise exception 'clubs_014_assert_definer_failed: %', helper
        using errcode = '42501';
    end if;
    select (rol.rolbypassrls or rol.rolsuper) into owner_ok
    from pg_proc p
    join pg_roles rol on rol.oid = p.proowner
    where p.oid = foid;
    if owner_ok is not true then
      raise exception
        'clubs_014_assert_owner_bypassrls_or_superuser_failed: % — FORCE RLS + DEFINER needs owner BYPASSRLS or superuser',
        helper
        using errcode = '42501';
    end if;
  end loop;

  -- rooms / messages / member_saves residual belt unchanged (if present)
  if to_regclass('public.rooms') is not null then
    if has_column_privilege('anon', 'public.rooms', 'host_token_hash', 'SELECT') then
      raise exception 'clubs_014_assert_rooms_hash_leaked'
        using errcode = '42501';
    end if;
  end if;
end $$;

commit;

-- =============================================================================
-- M3 APPLIED (R2) · M4 remaining PROPOSALS (product OK still needed; ₩0; no paid)
-- =============================================================================
-- M3 (ENFORCED in request_club_join under advisories):
--   • pending ≤10 / member · pending ≤50 / club · creates ≤20 / member / 24h
--   • reject → same club+user cooldown 24h (cancel does not start cooldown)
--   • no auto-delete jobs / no paid services
-- M4 join_mode change pending policy (PROPOSAL; edit_club RPC separate later):
--   • approval → open: cancel all pending with status=cancelled, resolved_by=host
--   • open → approval: no pending to migrate; new joins use request path
-- M4 kick rejoin policy (PROPOSAL):
--   • v1 (014): immediate rejoin allowed (open join / new request)
--   • alt: 24h block via club_join_requests rejected marker or kick_audit table
--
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
--   has_table_privilege('authenticated','public.clubs','TRUNCATE') as auth_clubs_trunc, -- false
--   has_column_privilege('authenticated','public.clubs','host_user_id','INSERT') as auth_host_ins, -- false
--   has_column_privilege('authenticated','public.club_members','role','UPDATE') as auth_role_upd, -- false
--   has_function_privilege('authenticated','public.create_club(text,text,text,text,text,int,text[],text)','EXECUTE') as auth_create_rpc,
--   has_function_privilege('anon','public.create_club(text,text,text,text,text,int,text[],text)','EXECUTE') as anon_create_rpc; -- false
-- -- residual:
-- select has_column_privilege('anon','public.rooms','host_token_hash','SELECT') as rooms_hash; -- false
-- -- H3: ended club host may delete profile (SET NULL); active host delete fails CHECK
-- -- H2: delete non-host profile member → active member_count decrements once
-- -- R2: ended host leave_club clears host_user_id; member_count unchanged
-- -- R2: 11th pending / user → club_join_request_user_pending_cap_10
-- -- R2: reject then re-request <24h → club_join_request_reject_cooldown_24h

-- =============================================================================
-- ROLLBACK (Preview only)
-- *** DESTRUCTIVE DATA WIPE — REQUIRES SEPARATE EXPLICIT USER APPROVAL ***
-- *** DO NOT AUTO-RUN. Do not paste unless user separately OK'd rollback. ***
-- Dependency order: DROP TABLES first (cascades policies + triggers), THEN
-- functions (avoids "cannot drop function … because other objects depend on it").
-- =============================================================================
-- begin;
-- -- 1) Tables first — destroys all club rows / policies / triggers
-- drop table if exists public.club_join_requests;
-- drop table if exists public.club_interest_tags;
-- drop table if exists public.club_members;
-- drop table if exists public.clubs;
-- -- 2) Then RPCs + helpers + trigger functions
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
-- drop function if exists public.club_members_sync_member_count();
-- drop function if exists public.club_interest_tags_enforce_max_3();
-- drop function if exists public.club_members_enforce_roles();
-- drop function if exists public.is_club_host(uuid);
-- drop function if exists public.is_club_host_or_admin(uuid);
-- drop function if exists public.is_club_member(uuid);
-- commit;
