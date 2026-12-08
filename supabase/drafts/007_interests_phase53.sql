-- =============================================================================
-- IEUM MAP — Phase 5.3 interests + onboarding completion (DRAFT)
-- =============================================================================
-- DO NOT AUTO-RUN. Preview (ieum-preview / ifdrqrznkrlgkguobjjj) only after
-- explicit user approval. Never Production. $0.
--
-- Depends on: 006_profiles_phase51.sql already applied (profiles + before_write).
-- Does NOT drop/alter Auth users. Does NOT delete profiles rows.
-- Does NOT weaken profiles RLS. Clients still cannot UPDATE onboarding_completed_at
-- via grants; only SECURITY DEFINER RPC below may set it (via local GUC flag).
--
-- Hardening (vs first draft):
--   • profile_interests: authenticated SELECT only — no client INSERT/DELETE grants
--     or write policies (RPC-only writes via SECURITY DEFINER).
--   • RPC locks own profiles row FOR UPDATE (serialize concurrent completes).
--   • onboarding_completed_at = coalesce(existing, now()) — first completion kept.
--
-- Extensibility: interest_tags.slug is the stable join key for future
-- room / event / place / club matching tables (not created here).
-- =============================================================================

begin;

-- -----------------------------------------------------------------------------
-- 1) Master tags (slug ↔ display label)
-- -----------------------------------------------------------------------------
create table if not exists public.interest_tags (
  slug text primary key,
  label_ko text not null,
  sort_order int not null default 0,
  active boolean not null default true,
  -- Hint for future matchers (room/event/place/club). Not consumed in 5.3 UI.
  match_domains text[] not null default array['room','event','place','club']::text[],
  created_at timestamptz not null default now()
);

comment on table public.interest_tags is
  'Phase 5.3 interest master. slug is stable; label_ko is display-only.';

insert into public.interest_tags (slug, label_ko, sort_order) values
  ('cafe', '카페', 10),
  ('dessert', '디저트', 20),
  ('food', '맛집', 30),
  ('exhibition', '전시', 40),
  ('music', '음악', 50),
  ('performance', '공연', 60),
  ('festival', '페스티벌', 70),
  ('popup_store', '팝업스토어', 80),
  ('fashion', '패션', 90),
  ('photo', '사진', 100),
  ('running', '러닝', 110),
  ('bike', '자전거', 120),
  ('hiking', '등산', 130),
  ('fitness', '운동', 140),
  ('travel', '여행', 150),
  ('walk', '산책', 160),
  ('movie', '영화', 170),
  ('reading', '독서', 180),
  ('game', '게임', 190),
  ('pet', '반려동물', 200),
  ('craft', '공예', 210),
  ('nature', '자연', 220),
  ('tech', 'IT·테크', 230),
  ('social', '소셜 모임', 240)
on conflict (slug) do update
set
  label_ko = excluded.label_ko,
  sort_order = excluded.sort_order,
  active = true;

-- -----------------------------------------------------------------------------
-- 2) Member ↔ tag junction (Auth UUID)
-- -----------------------------------------------------------------------------
create table if not exists public.profile_interests (
  user_id uuid not null references public.profiles (user_id) on delete cascade,
  tag_slug text not null references public.interest_tags (slug) on delete restrict,
  created_at timestamptz not null default now(),
  primary key (user_id, tag_slug)
);

create index if not exists profile_interests_tag_slug_idx
  on public.profile_interests (tag_slug);

comment on table public.profile_interests is
  'Phase 5.3 member interests. Own-row SELECT RLS; writes only via complete_member_onboarding RPC.';

-- -----------------------------------------------------------------------------
-- 3) RLS
-- -----------------------------------------------------------------------------
alter table public.interest_tags enable row level security;
alter table public.profile_interests enable row level security;

drop policy if exists "interest_tags read" on public.interest_tags;
create policy "interest_tags read"
  on public.interest_tags for select
  to anon, authenticated
  using (active = true);

-- No INSERT/UPDATE/DELETE policies for interest_tags → master is read-only to clients.

drop policy if exists "profile_interests select own" on public.profile_interests;
drop policy if exists "profile_interests insert own" on public.profile_interests;
drop policy if exists "profile_interests update own" on public.profile_interests;
drop policy if exists "profile_interests delete own" on public.profile_interests;
drop policy if exists "profile_interests write own" on public.profile_interests;
drop policy if exists "profile_interests read" on public.profile_interests;

-- Own-row read for re-login restore / UI prefill. Writes: RPC only (no write policies).
create policy "profile_interests select own"
  on public.profile_interests for select
  to authenticated
  using (auth.uid() = user_id);

-- -----------------------------------------------------------------------------
-- 4) Grants — junction is SELECT-only for clients (RPC-only writes)
-- -----------------------------------------------------------------------------
revoke all on table public.interest_tags from public;
revoke all on table public.interest_tags from anon;
revoke all on table public.interest_tags from authenticated;
grant select on table public.interest_tags to anon, authenticated;

revoke all on table public.profile_interests from public;
revoke all on table public.profile_interests from anon;
revoke all on table public.profile_interests from authenticated;
grant select on table public.profile_interests to authenticated;
-- No INSERT/UPDATE/DELETE grant to authenticated/anon/public.
-- SECURITY DEFINER RPC owns writes.

-- -----------------------------------------------------------------------------
-- 5) Allow onboarding_completed_at only via RPC-local GUC
--    (preserves 006 freeze for normal client UPDATEs)
-- -----------------------------------------------------------------------------
create or replace function public.profiles_before_write()
returns trigger
language plpgsql
as $$
begin
  if tg_op = 'INSERT' then
    new.nickname := trim(new.nickname);
    new.created_at := coalesce(new.created_at, now());
    new.updated_at := now();
    new.onboarding_completed_at := null;
    return new;
  elsif tg_op = 'UPDATE' then
    new.user_id := old.user_id;
    new.nickname := trim(new.nickname);
    new.created_at := old.created_at;
    new.updated_at := now();
    -- Default: freeze completion. RPC sets ieum.allow_onboarding_complete=1 (txn-local).
    if coalesce(current_setting('ieum.allow_onboarding_complete', true), '') = '1' then
      -- keep new.onboarding_completed_at from the SECURITY DEFINER writer
      null;
    else
      new.onboarding_completed_at := old.onboarding_completed_at;
    end if;
    return new;
  end if;
  return new;
end;
$$;

-- -----------------------------------------------------------------------------
-- 6) Atomic complete: replace interests (≥3 valid) + set onboarding_completed_at
-- -----------------------------------------------------------------------------
create or replace function public.complete_member_onboarding(p_tag_slugs text[])
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  cleaned text[];
  distinct_n int;
  valid_n int;
  completed_at timestamptz;
  prior_completed_at timestamptz;
begin
  if uid is null then
    raise exception 'not_authenticated' using errcode = '42501';
  end if;

  if p_tag_slugs is null then
    raise exception 'min_three_interests' using errcode = '22023';
  end if;

  select array_agg(distinct trim(s))
  into cleaned
  from unnest(p_tag_slugs) as s
  where s is not null and length(trim(s)) > 0;

  distinct_n := coalesce(cardinality(cleaned), 0);
  if distinct_n < 3 then
    raise exception 'min_three_interests' using errcode = '22023';
  end if;

  select count(*)::int into valid_n
  from public.interest_tags t
  where t.active = true
    and t.slug = any (cleaned);

  if valid_n <> distinct_n then
    raise exception 'invalid_interest_tags' using errcode = '22023';
  end if;

  -- Serialize concurrent completes for this member; require nick + avatar_json.
  select p.onboarding_completed_at
  into prior_completed_at
  from public.profiles p
  where p.user_id = uid
    and p.nickname is not null
    and length(trim(p.nickname)) >= 2
    and p.avatar_json is not null
  for update;

  if not found then
    raise exception 'profile_incomplete' using errcode = 'P0001';
  end if;

  delete from public.profile_interests
  where user_id = uid;

  insert into public.profile_interests (user_id, tag_slug)
  select uid, t.slug
  from public.interest_tags t
  where t.active = true
    and t.slug = any (cleaned);

  -- Permit completion column for this transaction only.
  perform set_config('ieum.allow_onboarding_complete', '1', true);

  -- Keep first completion timestamp; allow interest refresh after complete.
  update public.profiles
  set onboarding_completed_at = coalesce(onboarding_completed_at, now())
  where user_id = uid
  returning onboarding_completed_at into completed_at;

  if completed_at is null then
    raise exception 'completion_failed' using errcode = 'P0001';
  end if;

  return jsonb_build_object(
    'ok', true,
    'user_id', uid,
    'tag_slugs', cleaned,
    'onboarding_completed_at', completed_at,
    'completion_preserved', (prior_completed_at is not null)
  );
end;
$$;

comment on function public.complete_member_onboarding(text[]) is
  'Phase 5.3: lock own profile FOR UPDATE; replace profile_interests (≥3 valid); coalesce onboarding_completed_at (keep first). SECURITY DEFINER; auth.uid() only; clients have no junction write grants.';

revoke all on function public.complete_member_onboarding(text[]) from public;
revoke all on function public.complete_member_onboarding(text[]) from anon;
grant execute on function public.complete_member_onboarding(text[]) to authenticated;

commit;

-- =============================================================================
-- ROLLBACK A — data-preserving feature removal (keeps profiles nick/avatar/uuid)
-- Ready-to-run form (uncommented copy lives in phase53-sql-final-review.md).
-- =============================================================================
-- begin;
-- revoke all on function public.complete_member_onboarding(text[]) from authenticated;
-- drop function if exists public.complete_member_onboarding(text[]);
-- drop policy if exists "profile_interests select own" on public.profile_interests;
-- drop policy if exists "interest_tags read" on public.interest_tags;
-- drop table if exists public.profile_interests;
-- drop table if exists public.interest_tags;
-- -- Optional: restore 006 freeze-only profiles_before_write (see review doc).
-- commit;

-- =============================================================================
-- ROLLBACK B — A + clear onboarding_completed_at (Preview test reset)
-- Still keeps nick/avatar/uuid. Naming: A = drop 5.3 objects; B = A + clear completion.
-- =============================================================================
-- begin;
-- -- run ROLLBACK A objects, then:
-- update public.profiles set onboarding_completed_at = null;
-- commit;
