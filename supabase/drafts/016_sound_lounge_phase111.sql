-- =============================================================================
-- IEUM MAP — Phase 11.1 SOUND LOUNGE schema (DRAFT 016)
-- =============================================================================
-- DO NOT AUTO-RUN. Preview (ieum-preview) only after explicit user
-- 「Phase 11.1 SQL OK — apply Preview」. Never Production. ₩0. No new env.
--
-- Design (Phase 11.0 approved):
--   /cursor/stores/bc-fa7ed586-b54e-4865-aedd-7506cfa9fccd/docs/ieum-map-phase110-sound-lounge-architecture.md
-- Report:
--   /cursor/stores/bc-fa7ed586-b54e-4865-aedd-7506cfa9fccd/docs/ieum-map-phase111-sound-lounge-db-rls.md
-- Tip base: 3630a9d (PR #11 · cursor/pixel-maplibre-phase21-af12 ONLY)
--
-- Depends on: public.profiles (006), public.interest_tags (007).
-- Does NOT touch rooms / messages / Presence / clubs / club_* / member_saves.
-- Does NOT create sound_messages (chat deferred — Phase 11.4).
-- Does NOT create sound_room_join_requests (v1 open-only; approval later).
-- Does NOT ADD any table to supabase_realtime (poll-first; RT HOLD).
-- Does NOT store audio bytes / Storage uploads / paid music API keys.
--
-- Locked (11.0 arch · user design OK):
--   Independent SOUND LOUNGE tables (not MAP rooms / not CLUB)
--   Link-first: Spotify · YouTube · YouTube Music allowlist only
--   User-authored title / artist / reason (album optional)
--   Collaborative playlist + likes + member_music_saves (MY ROOM shelf hook)
--   Dedupe: UNIQUE(provider, external_id); room playlist UNIQUE(room, track)
--   Host / admin / member split (mirror CLUB D5 spirit)
--   Caps: create≤3 · join≤10 · reco/room/day≤30 · playlist≤100 · saves≤200
--   join_mode v1 = open only; cover_motif = pixel id (no upload)
--
-- Identity: Auth UUID only via auth.uid() / DEFINER RPC.
-- Never store email / phone / real name. Never client-trust member_count.
-- Writes: SECURITY DEFINER RPCs (search_path='') OR Next service_role calling RPCs.
-- Direct client INSERT/UPDATE/DELETE/TRUNCATE revoked on all sound_* + member_music_saves.
--
-- Lock order (deadlock avoidance — always this order when both needed):
--   1) room advisory  pg_advisory_xact_lock(8160002, hashtext(room_id::text))
--   2) user advisory  pg_advisory_xact_lock(8160001, hashtext(user_id::text))
-- Create (no room yet): user lock only.
-- Namespaces 8160001/8160002 are DISTINCT from clubs 8140001/8140002.
-- Deadlock SQLSTATE 40P01: client should retry the RPC.
--
-- Atomic: single BEGIN…COMMIT. Abort if any target table OR sound RPC already exists.
-- =============================================================================

begin;

-- -----------------------------------------------------------------------------
-- 0) Prerequisites + abort if unexpected existing objects (no silent overwrite)
-- -----------------------------------------------------------------------------
do $$
begin
  if to_regclass('public.profiles') is null then
    raise exception 'sound_016_profiles_missing: apply 006 before 016'
      using errcode = '42P01';
  end if;
  if to_regclass('public.interest_tags') is null then
    raise exception 'sound_016_interest_tags_missing: apply 007 before 016'
      using errcode = '42P01';
  end if;

  if to_regclass('public.sound_rooms') is not null
    or to_regclass('public.sound_room_members') is not null
    or to_regclass('public.sound_room_interest_tags') is not null
    or to_regclass('public.sound_tracks') is not null
    or to_regclass('public.sound_recommendations') is not null
    or to_regclass('public.sound_playlist_items') is not null
    or to_regclass('public.sound_likes') is not null
    or to_regclass('public.member_music_saves') is not null
  then
    raise exception
      'sound_016_exists_abort: sound lounge tables already exist — refuse unknown RLS/grants; drop only with explicit approval, then re-apply 016'
      using errcode = '42P07';
  end if;

  if to_regprocedure('public.is_sound_room_member(uuid)') is not null
    or to_regprocedure('public.is_sound_room_host_or_admin(uuid)') is not null
    or to_regprocedure('public.is_sound_room_host(uuid)') is not null
    or to_regprocedure('public.sound_require_completed_member()') is not null
    or to_regprocedure('public.sound_parse_music_url(text)') is not null
    or to_regprocedure('public.create_sound_room(text,text,text,integer,text[],text)') is not null
    or to_regprocedure('public.join_sound_room_open(uuid)') is not null
    or to_regprocedure('public.leave_sound_room(uuid)') is not null
    or to_regprocedure('public.kick_sound_room_member(uuid,uuid)') is not null
    or to_regprocedure('public.delegate_sound_room_host(uuid,uuid)') is not null
    or to_regprocedure('public.set_sound_room_admin(uuid,uuid,boolean)') is not null
    or to_regprocedure('public.end_sound_room(uuid)') is not null
    or to_regprocedure('public.recommend_sound_track(uuid,text,text,text,text,text)') is not null
    or to_regprocedure('public.add_sound_playlist_item(uuid,uuid,uuid)') is not null
    or to_regprocedure('public.remove_sound_playlist_item(uuid,uuid)') is not null
    or to_regprocedure('public.reorder_sound_playlist_item(uuid,uuid,integer)') is not null
    or to_regprocedure('public.like_sound_recommendation(uuid)') is not null
    or to_regprocedure('public.unlike_sound_recommendation(uuid)') is not null
    or to_regprocedure('public.save_member_music_track(uuid)') is not null
    or to_regprocedure('public.unsave_member_music_track(uuid)') is not null
    or to_regprocedure('public.sound_room_members_sync_member_count()') is not null
  then
    raise exception
      'sound_016_func_exists_abort: sound lounge functions already exist — refuse silent overwrite; drop only with explicit approval'
      using errcode = '42P13';
  end if;
end $$;

-- -----------------------------------------------------------------------------
-- 1) sound_rooms — genre meetup lounges (NOT map rooms)
-- -----------------------------------------------------------------------------
create table public.sound_rooms (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  intro text not null,
  genre_slug text not null,
  join_mode text not null default 'open',
  capacity int not null,
  -- SoT via sound_room_members_sync_member_count for status=active.
  -- Ended lounges FREEZE member_count at end time (trigger no-ops).
  member_count int not null default 0,
  host_user_id uuid null references public.profiles (user_id) on delete set null,
  status text not null default 'active',
  -- Pixel cover motif id only — no Storage upload column.
  cover_motif text not null default 'turntable',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  ended_at timestamptz null,
  constraint sound_rooms_name_len
    check (
      name = btrim(name)
      and char_length(name) between 2 and 40
      and name ~ '^[가-힣ㄱ-ㅎㅏ-ㅣA-Za-z0-9_ ]+$'
    ),
  constraint sound_rooms_intro_len
    check (
      intro = btrim(intro)
      and char_length(intro) between 1 and 280
    ),
  -- Curated genre allowlist (11.0: curated genre_slug; not free-text).
  constraint sound_rooms_genre_slug_check
    check (genre_slug in (
      'kpop',
      'indie',
      'jazz',
      'hiphop',
      'ost',
      'rnb',
      'electronic',
      'classical',
      'folk',
      'rock',
      'lofi',
      'ballad',
      'other'
    )),
  -- v1 open-only (approval deferred with join_requests).
  constraint sound_rooms_join_mode_check
    check (join_mode = 'open'),
  constraint sound_rooms_capacity_choices
    check (capacity in (10, 20, 30, 50)),
  constraint sound_rooms_member_count_bounds
    check (member_count >= 0 and member_count <= capacity),
  constraint sound_rooms_status_check
    check (status in ('active', 'ended')),
  constraint sound_rooms_ended_consistency
    check (
      (status = 'active' and ended_at is null)
      or (status = 'ended' and ended_at is not null)
    ),
  constraint sound_rooms_active_host_required
    check (
      (status = 'active' and host_user_id is not null)
      or (status = 'ended')
    ),
  constraint sound_rooms_cover_motif_check
    check (cover_motif in (
      'turntable',
      'lp_shelf',
      'speakers',
      'cassette',
      'headphones',
      'neon_lounge'
    ))
);

comment on table public.sound_rooms is
  'Phase 11.1 SOUND LOUNGE — genre meetup rooms. Separate from public.rooms and public.clubs. Soft end via status=ended. No map pin.';

comment on column public.sound_rooms.member_count is
  'SoT: maintained ONLY by sound_room_members_sync_member_count for status=active. Ended = frozen. Never client-trusted.';

comment on column public.sound_rooms.host_user_id is
  'Auth UUID of current/ending host. ON DELETE SET NULL. Active CHECK requires NOT NULL. Forced to auth.uid() on create RPC.';

comment on column public.sound_rooms.genre_slug is
  'Curated genre allowlist (kpop/indie/jazz/…). Not free-text. Optional interest_tags junction is separate.';

comment on column public.sound_rooms.cover_motif is
  'Pixel motif key only — no Storage upload. App maps to local SVG art.';

comment on column public.sound_rooms.join_mode is
  'v1 open only. approval + join_requests deferred.';

create index sound_rooms_status_created_idx
  on public.sound_rooms (status, created_at desc);

create index sound_rooms_host_status_idx
  on public.sound_rooms (host_user_id, status);

create index sound_rooms_genre_status_idx
  on public.sound_rooms (genre_slug, status);

create index sound_rooms_active_created_idx
  on public.sound_rooms (created_at desc)
  where status = 'active';

-- -----------------------------------------------------------------------------
-- 2) sound_room_members
-- -----------------------------------------------------------------------------
create table public.sound_room_members (
  room_id uuid not null references public.sound_rooms (id) on delete cascade,
  user_id uuid not null references public.profiles (user_id) on delete cascade,
  role text not null default 'member',
  joined_at timestamptz not null default now(),
  primary key (room_id, user_id),
  constraint sound_room_members_role_check
    check (role in ('host', 'admin', 'member'))
);

comment on table public.sound_room_members is
  'SOUND LOUNGE membership. PK blocks dup join. Host + ≤2 admins via trigger/RPC. Profile CASCADE deletes rows.';

create index sound_room_members_user_joined_idx
  on public.sound_room_members (user_id, joined_at desc);

create index sound_room_members_room_role_idx
  on public.sound_room_members (room_id, role);

create unique index sound_room_members_one_host_uidx
  on public.sound_room_members (room_id)
  where role = 'host';

-- -----------------------------------------------------------------------------
-- 3) sound_room_interest_tags (0–3 optional FOR YOU hooks)
-- -----------------------------------------------------------------------------
create table public.sound_room_interest_tags (
  room_id uuid not null references public.sound_rooms (id) on delete cascade,
  tag_slug text not null references public.interest_tags (slug) on delete restrict,
  sort_order int not null default 0,
  primary key (room_id, tag_slug),
  constraint sound_room_interest_tags_sort_order
    check (sort_order between 0 and 2)
);

comment on table public.sound_room_interest_tags is
  'Optional lounge ↔ interest_tags (max 3). Genre is primary via sound_rooms.genre_slug.';

create index sound_room_interest_tags_slug_idx
  on public.sound_room_interest_tags (tag_slug);

-- -----------------------------------------------------------------------------
-- 4) sound_tracks — deduped link identity (no audio bytes)
-- -----------------------------------------------------------------------------
create table public.sound_tracks (
  id uuid primary key default gen_random_uuid(),
  provider text not null,
  external_id text not null,
  canonical_url text not null,
  title text not null,
  artist text not null,
  album text null,
  thumbnail_url text null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint sound_tracks_provider_check
    check (provider in ('spotify', 'youtube', 'youtube_music')),
  constraint sound_tracks_external_id_len
    check (
      external_id = btrim(external_id)
      and char_length(external_id) between 1 and 160
    ),
  constraint sound_tracks_canonical_url_https
    check (
      canonical_url = btrim(canonical_url)
      and char_length(canonical_url) between 12 and 500
      and canonical_url ~* '^https://'
    ),
  constraint sound_tracks_title_len
    check (
      title = btrim(title)
      and char_length(title) between 1 and 200
    ),
  constraint sound_tracks_artist_len
    check (
      artist = btrim(artist)
      and char_length(artist) between 1 and 200
    ),
  constraint sound_tracks_album_len
    check (
      album is null
      or (
        album = btrim(album)
        and char_length(album) between 1 and 200
      )
    ),
  -- HTTPS belt only; host allowlist enforced in parse helper + app render.
  constraint sound_tracks_thumbnail_url_https
    check (
      thumbnail_url is null
      or (
        thumbnail_url = btrim(thumbnail_url)
        and char_length(thumbnail_url) between 8 and 500
        and thumbnail_url ~* '^https://'
      )
    ),
  constraint sound_tracks_provider_external_unique
    unique (provider, external_id)
);

comment on table public.sound_tracks is
  'Deduped music link identity. Snapshots only — NEVER audio bytes / Storage. UNIQUE(provider, external_id).';

comment on column public.sound_tracks.canonical_url is
  'Normalized https URL from allowlisted hosts only (Spotify / YouTube / YT Music).';

comment on column public.sound_tracks.thumbnail_url is
  'Optional https snapshot (oEmbed later). Host allowlist is app/RPC belt; SQL enforces https.';

create index sound_tracks_provider_created_idx
  on public.sound_tracks (provider, created_at desc);

-- -----------------------------------------------------------------------------
-- 5) sound_recommendations — share + reason in a lounge
-- -----------------------------------------------------------------------------
create table public.sound_recommendations (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.sound_rooms (id) on delete cascade,
  track_id uuid not null references public.sound_tracks (id) on delete restrict,
  recommender_user_id uuid null references public.profiles (user_id) on delete set null,
  reason text not null,
  created_at timestamptz not null default now(),
  constraint sound_recommendations_reason_len
    check (
      reason = btrim(reason)
      and char_length(reason) between 1 and 280
    ),
  -- Same member cannot re-recommend the same track in the same room.
  constraint sound_recommendations_room_track_user_unique
    unique (room_id, track_id, recommender_user_id)
);

comment on table public.sound_recommendations is
  'Member track recommendation + reason inside a lounge. Attested recommender via RPC auth.uid().';

create index sound_recommendations_room_created_idx
  on public.sound_recommendations (room_id, created_at desc);

create index sound_recommendations_track_idx
  on public.sound_recommendations (track_id);

create index sound_recommendations_recommender_created_idx
  on public.sound_recommendations (recommender_user_id, created_at desc);

-- Day-cap lookups: recommendations per room in rolling 24h
create index sound_recommendations_room_day_idx
  on public.sound_recommendations (room_id, created_at desc);

-- -----------------------------------------------------------------------------
-- 6) sound_playlist_items — collaborative playlist
-- -----------------------------------------------------------------------------
create table public.sound_playlist_items (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.sound_rooms (id) on delete cascade,
  track_id uuid not null references public.sound_tracks (id) on delete restrict,
  added_by_user_id uuid null references public.profiles (user_id) on delete set null,
  sort_order int not null,
  source_recommendation_id uuid null
    references public.sound_recommendations (id) on delete set null,
  created_at timestamptz not null default now(),
  constraint sound_playlist_items_sort_order_bounds
    check (sort_order >= 0 and sort_order <= 100000),
  -- Room-level track dedupe: one playlist slot per track per lounge.
  constraint sound_playlist_items_room_track_unique
    unique (room_id, track_id)
);

comment on table public.sound_playlist_items is
  'Collaborative lounge playlist. UNIQUE(room_id, track_id). Cap 100 items/room enforced in RPC. sort_order is dense 0..n-1 (not UNIQUE — reorder rewrites under room lock).';

create index sound_playlist_items_room_sort_idx
  on public.sound_playlist_items (room_id, sort_order asc, created_at asc);

-- -----------------------------------------------------------------------------
-- 7) sound_likes — like a recommendation
-- -----------------------------------------------------------------------------
create table public.sound_likes (
  user_id uuid not null references public.profiles (user_id) on delete cascade,
  recommendation_id uuid not null
    references public.sound_recommendations (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, recommendation_id)
);

comment on table public.sound_likes is
  'Per-member like on a recommendation. PK (user, recommendation) dedupes.';

create index sound_likes_recommendation_idx
  on public.sound_likes (recommendation_id, created_at desc);

-- -----------------------------------------------------------------------------
-- 8) member_music_saves — personal record shelf (NOT member_saves)
-- -----------------------------------------------------------------------------
create table public.member_music_saves (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (user_id) on delete cascade,
  track_id uuid not null references public.sound_tracks (id) on delete restrict,
  -- Display snapshots at save time (track may later be edited via RPC upsert path).
  title text not null,
  artist text not null,
  album text null,
  provider text not null,
  canonical_url text not null,
  thumbnail_url text null,
  created_at timestamptz not null default now(),
  constraint member_music_saves_title_len
    check (
      title = btrim(title)
      and char_length(title) between 1 and 200
    ),
  constraint member_music_saves_artist_len
    check (
      artist = btrim(artist)
      and char_length(artist) between 1 and 200
    ),
  constraint member_music_saves_album_len
    check (
      album is null
      or (
        album = btrim(album)
        and char_length(album) between 1 and 200
      )
    ),
  constraint member_music_saves_provider_check
    check (provider in ('spotify', 'youtube', 'youtube_music')),
  constraint member_music_saves_canonical_https
    check (
      canonical_url = btrim(canonical_url)
      and char_length(canonical_url) between 12 and 500
      and canonical_url ~* '^https://'
    ),
  constraint member_music_saves_thumbnail_https
    check (
      thumbnail_url is null
      or (
        thumbnail_url = btrim(thumbnail_url)
        and char_length(thumbnail_url) between 8 and 500
        and thumbnail_url ~* '^https://'
      )
    ),
  constraint member_music_saves_user_track_unique
    unique (user_id, track_id)
);

comment on table public.member_music_saves is
  'Phase 11.1 personal music shelf. Separate from member_saves (events/places). Cap 200/member. MY ROOM record-shelf hook — schema only.';

create index member_music_saves_user_created_idx
  on public.member_music_saves (user_id, created_at desc);

-- -----------------------------------------------------------------------------
-- 9) Helpers (SECURITY DEFINER) — membership probes + URL parse
-- -----------------------------------------------------------------------------
create function public.is_sound_room_member(p_room_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.sound_room_members m
    where m.room_id = p_room_id
      and m.user_id = auth.uid()
  );
$$;

create function public.is_sound_room_host_or_admin(p_room_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.sound_room_members m
    where m.room_id = p_room_id
      and m.user_id = auth.uid()
      and m.role in ('host', 'admin')
  );
$$;

create function public.is_sound_room_host(p_room_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.sound_room_members m
    where m.room_id = p_room_id
      and m.user_id = auth.uid()
      and m.role = 'host'
  );
$$;

comment on function public.is_sound_room_member(uuid) is
  'RLS helper: caller is a sound_room_members row. SECURITY DEFINER + search_path=''''.';
comment on function public.is_sound_room_host_or_admin(uuid) is
  'RLS helper: caller is host or admin. SECURITY DEFINER.';
comment on function public.is_sound_room_host(uuid) is
  'RLS helper: caller is host. SECURITY DEFINER.';

-- Parse + allowlist music URLs → (provider, external_id, canonical_url)
create function public.sound_parse_music_url(p_url text)
returns table (
  provider text,
  external_id text,
  canonical_url text
)
language plpgsql
immutable
security invoker
set search_path = ''
as $$
declare
  u text;
  host text;
  path text;
  qs text;
  vid text;
  sid text;
  kind text;
begin
  u := btrim(coalesce(p_url, ''));
  if u = '' or char_length(u) > 500 then
    raise exception 'sound_url_invalid' using errcode = '22023';
  end if;
  if u !~* '^https://' then
    raise exception 'sound_url_https_required' using errcode = '22023';
  end if;

  -- Strip fragment
  u := regexp_replace(u, '#.*$', '');
  host := lower(substring(u from '^https://([^/]+)'));
  path := coalesce(substring(u from '^https://[^/]+(/[^?]*)'), '/');
  qs := coalesce(substring(u from '\?(.*)$'), '');

  -- Spotify: open.spotify.com/{track|album|playlist}/{id}
  if host in ('open.spotify.com', 'www.open.spotify.com') then
    kind := lower(substring(path from '^/(track|album|playlist)/'));
    sid := substring(path from '^/(?:track|album|playlist)/([A-Za-z0-9]+)');
    if kind is null or sid is null or sid = '' then
      raise exception 'sound_url_spotify_unsupported' using errcode = '22023';
    end if;
    provider := 'spotify';
    external_id := kind || ':' || sid;
    canonical_url := 'https://open.spotify.com/' || kind || '/' || sid;
    return next;
    return;
  end if;

  -- YouTube Music first (music.youtube.com)
  if host in ('music.youtube.com', 'www.music.youtube.com') then
    vid := substring(qs from '(?:^|&)v=([A-Za-z0-9_-]{6,32})');
    if vid is null then
      raise exception 'sound_url_youtube_music_unsupported' using errcode = '22023';
    end if;
    provider := 'youtube_music';
    external_id := vid;
    canonical_url := 'https://music.youtube.com/watch?v=' || vid;
    return next;
    return;
  end if;

  -- YouTube watch / youtu.be
  if host in ('www.youtube.com', 'youtube.com', 'm.youtube.com') then
    vid := substring(qs from '(?:^|&)v=([A-Za-z0-9_-]{6,32})');
    if vid is null then
      raise exception 'sound_url_youtube_unsupported' using errcode = '22023';
    end if;
    provider := 'youtube';
    external_id := vid;
    canonical_url := 'https://www.youtube.com/watch?v=' || vid;
    return next;
    return;
  end if;

  if host = 'youtu.be' then
    vid := substring(path from '^/([A-Za-z0-9_-]{6,32})');
    if vid is null then
      raise exception 'sound_url_youtube_unsupported' using errcode = '22023';
    end if;
    provider := 'youtube';
    external_id := vid;
    canonical_url := 'https://www.youtube.com/watch?v=' || vid;
    return next;
    return;
  end if;

  raise exception 'sound_url_host_not_allowlisted' using errcode = '22023';
end;
$$;

comment on function public.sound_parse_music_url(text) is
  'Allowlisted parse: Spotify track/album/playlist · YouTube watch · YT Music watch → provider+external_id+canonical_url.';

-- -----------------------------------------------------------------------------
-- 10) Triggers — admin ≤2; tags ≤3; host row match; member_count SoT
-- -----------------------------------------------------------------------------
create function public.sound_room_members_enforce_roles()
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
      from public.sound_room_members m
      where m.room_id = new.room_id
        and m.role = 'admin'
        and (tg_op = 'INSERT' or m.user_id is distinct from old.user_id);
      if admin_n >= 2 then
        raise exception 'sound_admins_max_2' using errcode = '54000';
      end if;
    end if;

    if new.role = 'host' then
      select r.host_user_id into host_uid
      from public.sound_rooms r
      where r.id = new.room_id;
      if host_uid is distinct from new.user_id then
        raise exception 'sound_host_row_mismatch' using errcode = '23514';
      end if;
    end if;
  end if;
  return coalesce(new, old);
end;
$$;

create trigger sound_room_members_enforce_roles_trg
  before insert or update of role, user_id, room_id on public.sound_room_members
  for each row execute function public.sound_room_members_enforce_roles();

create function public.sound_room_interest_tags_enforce_max_3()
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
    raise exception 'sound_interest_tag_inactive_or_missing: %', new.tag_slug
      using errcode = '22023';
  end if;

  select count(*)::int into n
  from public.sound_room_interest_tags t
  where t.room_id = new.room_id
    and (tg_op = 'INSERT' or t.tag_slug is distinct from old.tag_slug);
  if n >= 3 then
    raise exception 'sound_interest_tags_max_3' using errcode = '54000';
  end if;
  return new;
end;
$$;

create trigger sound_room_interest_tags_enforce_max_3_trg
  before insert or update on public.sound_room_interest_tags
  for each row execute function public.sound_room_interest_tags_enforce_max_3();

create function public.sound_room_members_sync_member_count()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  rid uuid;
  st text;
begin
  rid := coalesce(new.room_id, old.room_id);
  select r.status into st from public.sound_rooms r where r.id = rid;
  if st is distinct from 'active' then
    return coalesce(new, old);
  end if;

  if tg_op = 'INSERT' then
    update public.sound_rooms
    set member_count = member_count + 1,
        updated_at = now()
    where id = rid
      and status = 'active'
      and member_count < capacity;
    if not found then
      raise exception 'sound_room_full' using errcode = '54000';
    end if;
  elsif tg_op = 'DELETE' then
    update public.sound_rooms
    set member_count = greatest(member_count - 1, 0),
        updated_at = now()
    where id = rid
      and status = 'active';
  end if;
  return coalesce(new, old);
end;
$$;

create trigger sound_room_members_sync_member_count_trg
  after insert or delete on public.sound_room_members
  for each row execute function public.sound_room_members_sync_member_count();

comment on function public.sound_room_members_sync_member_count() is
  'SoT: active sound_rooms.member_count ±1 on membership INSERT/DELETE. Ended frozen.';

-- -----------------------------------------------------------------------------
-- 11) RLS — FORCE; deny client DML; allowlisted SELECT
-- -----------------------------------------------------------------------------
alter table public.sound_rooms enable row level security;
alter table public.sound_rooms force row level security;
alter table public.sound_room_members enable row level security;
alter table public.sound_room_members force row level security;
alter table public.sound_room_interest_tags enable row level security;
alter table public.sound_room_interest_tags force row level security;
alter table public.sound_tracks enable row level security;
alter table public.sound_tracks force row level security;
alter table public.sound_recommendations enable row level security;
alter table public.sound_recommendations force row level security;
alter table public.sound_playlist_items enable row level security;
alter table public.sound_playlist_items force row level security;
alter table public.sound_likes enable row level security;
alter table public.sound_likes force row level security;
alter table public.member_music_saves enable row level security;
alter table public.member_music_saves force row level security;

-- sound_rooms: public meta for active; members may also see ended lounges
create policy "sound_rooms select public active"
  on public.sound_rooms for select
  to anon, authenticated
  using (status = 'active');

create policy "sound_rooms select member ended"
  on public.sound_rooms for select
  to authenticated
  using (
    status = 'ended'
    and public.is_sound_room_member(id)
  );

create policy "sound_rooms insert denied for clients"
  on public.sound_rooms as restrictive for insert
  to anon, authenticated
  with check (false);
create policy "sound_rooms update denied for clients"
  on public.sound_rooms as restrictive for update
  to anon, authenticated
  using (false) with check (false);
create policy "sound_rooms delete denied for clients"
  on public.sound_rooms as restrictive for delete
  to anon, authenticated
  using (false);

-- members roster: own + fellow members
create policy "sound_room_members select own"
  on public.sound_room_members for select
  to authenticated
  using (user_id = auth.uid());

create policy "sound_room_members select roster if member"
  on public.sound_room_members for select
  to authenticated
  using (public.is_sound_room_member(room_id));

create policy "sound_room_members insert denied for clients"
  on public.sound_room_members as restrictive for insert
  to anon, authenticated with check (false);
create policy "sound_room_members update denied for clients"
  on public.sound_room_members as restrictive for update
  to anon, authenticated using (false) with check (false);
create policy "sound_room_members delete denied for clients"
  on public.sound_room_members as restrictive for delete
  to anon, authenticated using (false);

-- interest tags: public for active lounges
create policy "sound_room_interest_tags select public active"
  on public.sound_room_interest_tags for select
  to anon, authenticated
  using (
    exists (
      select 1 from public.sound_rooms r
      where r.id = room_id and r.status = 'active'
    )
  );

create policy "sound_room_interest_tags select member ended"
  on public.sound_room_interest_tags for select
  to authenticated
  using (public.is_sound_room_member(room_id));

create policy "sound_room_interest_tags insert denied for clients"
  on public.sound_room_interest_tags as restrictive for insert
  to anon, authenticated with check (false);
create policy "sound_room_interest_tags update denied for clients"
  on public.sound_room_interest_tags as restrictive for update
  to anon, authenticated using (false) with check (false);
create policy "sound_room_interest_tags delete denied for clients"
  on public.sound_room_interest_tags as restrictive for delete
  to anon, authenticated using (false);

-- tracks: authenticated if saved OR in a lounge the caller belongs to
create policy "sound_tracks select if saved or member room"
  on public.sound_tracks for select
  to authenticated
  using (
    exists (
      select 1 from public.member_music_saves s
      where s.track_id = id and s.user_id = auth.uid()
    )
    or exists (
      select 1
      from public.sound_recommendations rec
      join public.sound_room_members m on m.room_id = rec.room_id
      where rec.track_id = id and m.user_id = auth.uid()
    )
    or exists (
      select 1
      from public.sound_playlist_items pi
      join public.sound_room_members m on m.room_id = pi.room_id
      where pi.track_id = id and m.user_id = auth.uid()
    )
  );

create policy "sound_tracks insert denied for clients"
  on public.sound_tracks as restrictive for insert
  to anon, authenticated with check (false);
create policy "sound_tracks update denied for clients"
  on public.sound_tracks as restrictive for update
  to anon, authenticated using (false) with check (false);
create policy "sound_tracks delete denied for clients"
  on public.sound_tracks as restrictive for delete
  to anon, authenticated using (false);

-- recommendations / playlist / likes: members only
create policy "sound_recommendations select member"
  on public.sound_recommendations for select
  to authenticated
  using (public.is_sound_room_member(room_id));

create policy "sound_recommendations insert denied for clients"
  on public.sound_recommendations as restrictive for insert
  to anon, authenticated with check (false);
create policy "sound_recommendations update denied for clients"
  on public.sound_recommendations as restrictive for update
  to anon, authenticated using (false) with check (false);
create policy "sound_recommendations delete denied for clients"
  on public.sound_recommendations as restrictive for delete
  to anon, authenticated using (false);

create policy "sound_playlist_items select member"
  on public.sound_playlist_items for select
  to authenticated
  using (public.is_sound_room_member(room_id));

create policy "sound_playlist_items insert denied for clients"
  on public.sound_playlist_items as restrictive for insert
  to anon, authenticated with check (false);
create policy "sound_playlist_items update denied for clients"
  on public.sound_playlist_items as restrictive for update
  to anon, authenticated using (false) with check (false);
create policy "sound_playlist_items delete denied for clients"
  on public.sound_playlist_items as restrictive for delete
  to anon, authenticated using (false);

create policy "sound_likes select own"
  on public.sound_likes for select
  to authenticated
  using (user_id = auth.uid());

create policy "sound_likes select same room member"
  on public.sound_likes for select
  to authenticated
  using (
    exists (
      select 1
      from public.sound_recommendations rec
      where rec.id = recommendation_id
        and public.is_sound_room_member(rec.room_id)
    )
  );

create policy "sound_likes insert denied for clients"
  on public.sound_likes as restrictive for insert
  to anon, authenticated with check (false);
create policy "sound_likes update denied for clients"
  on public.sound_likes as restrictive for update
  to anon, authenticated using (false) with check (false);
create policy "sound_likes delete denied for clients"
  on public.sound_likes as restrictive for delete
  to anon, authenticated using (false);

-- personal shelf: own-row SELECT only
create policy "member_music_saves select own"
  on public.member_music_saves for select
  to authenticated
  using (user_id = auth.uid());

create policy "member_music_saves insert denied for clients"
  on public.member_music_saves as restrictive for insert
  to anon, authenticated with check (false);
create policy "member_music_saves update denied for clients"
  on public.member_music_saves as restrictive for update
  to anon, authenticated using (false) with check (false);
create policy "member_music_saves delete denied for clients"
  on public.member_music_saves as restrictive for delete
  to anon, authenticated using (false);

-- -----------------------------------------------------------------------------
-- 12) Grants — column allowlist; revoke client DML
-- -----------------------------------------------------------------------------
revoke all on table public.sound_rooms from public, anon, authenticated;
revoke all on table public.sound_room_members from public, anon, authenticated;
revoke all on table public.sound_room_interest_tags from public, anon, authenticated;
revoke all on table public.sound_tracks from public, anon, authenticated;
revoke all on table public.sound_recommendations from public, anon, authenticated;
revoke all on table public.sound_playlist_items from public, anon, authenticated;
revoke all on table public.sound_likes from public, anon, authenticated;
revoke all on table public.member_music_saves from public, anon, authenticated;

-- Public lounge card fields (no host_user_id / ended_at for anon)
grant select (
  id,
  name,
  intro,
  genre_slug,
  join_mode,
  capacity,
  member_count,
  status,
  cover_motif,
  created_at
) on table public.sound_rooms to anon, authenticated;

grant select (
  host_user_id,
  updated_at,
  ended_at
) on table public.sound_rooms to authenticated;

grant select on table public.sound_room_members to authenticated;

grant select (
  room_id,
  tag_slug,
  sort_order
) on table public.sound_room_interest_tags to anon, authenticated;

grant select on table public.sound_tracks to authenticated;
grant select on table public.sound_recommendations to authenticated;
grant select on table public.sound_playlist_items to authenticated;
grant select on table public.sound_likes to authenticated;
grant select on table public.member_music_saves to authenticated;

-- Helpers EXECUTE
revoke all on function public.is_sound_room_member(uuid) from public;
revoke all on function public.is_sound_room_host_or_admin(uuid) from public;
revoke all on function public.is_sound_room_host(uuid) from public;
grant execute on function public.is_sound_room_member(uuid) to anon, authenticated;
grant execute on function public.is_sound_room_host_or_admin(uuid) to authenticated;
grant execute on function public.is_sound_room_host(uuid) to authenticated;

revoke all on function public.sound_parse_music_url(text) from public;
grant execute on function public.sound_parse_music_url(text) to authenticated;

revoke all on function public.sound_room_members_enforce_roles() from public, anon, authenticated;
revoke all on function public.sound_room_interest_tags_enforce_max_3() from public, anon, authenticated;
revoke all on function public.sound_room_members_sync_member_count() from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- 13) SECURITY DEFINER RPCs
-- -----------------------------------------------------------------------------
create function public.sound_require_completed_member()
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
    raise exception 'sound_not_authenticated' using errcode = '42501';
  end if;
  select p.onboarding_completed_at into completed
  from public.profiles p
  where p.user_id = uid;
  if completed is null then
    raise exception 'sound_onboarding_required' using errcode = '42501';
  end if;
  return uid;
end;
$$;

revoke all on function public.sound_require_completed_member() from public, anon, authenticated;

create function public.create_sound_room(
  p_name text,
  p_intro text,
  p_genre_slug text,
  p_capacity int,
  p_tag_slugs text[] default null,
  p_cover_motif text default 'turntable'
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
  motif text;
  i int;
  final_count int;
begin
  uid := public.sound_require_completed_member();
  perform pg_advisory_xact_lock(8160001, hashtext(uid::text));

  select count(*)::int into created_n
  from public.sound_rooms r
  where r.host_user_id = uid
    and r.status = 'active';
  if created_n >= 3 then
    raise exception 'sound_create_cap_3' using errcode = '54000';
  end if;

  select count(*)::int into joined_n
  from public.sound_room_members m
  join public.sound_rooms r on r.id = m.room_id
  where m.user_id = uid
    and r.status = 'active';
  if joined_n >= 10 then
    raise exception 'sound_join_cap_10' using errcode = '54000';
  end if;

  motif := nullif(btrim(coalesce(p_cover_motif, '')), '');
  if motif is null then
    motif := 'turntable';
  end if;

  cleaned := null;
  distinct_n := 0;
  if p_tag_slugs is not null then
    select array_agg(distinct btrim(s))
    into cleaned
    from unnest(p_tag_slugs) as s
    where s is not null and length(btrim(s)) > 0;
    distinct_n := coalesce(cardinality(cleaned), 0);
    if distinct_n > 3 then
      raise exception 'sound_tags_max_3' using errcode = '22023';
    end if;
    if distinct_n > 0 then
      select count(*)::int into valid_n
      from public.interest_tags t
      where t.active = true
        and t.slug = any (cleaned);
      if valid_n <> distinct_n then
        raise exception 'sound_invalid_interest_tags' using errcode = '22023';
      end if;
    end if;
  end if;

  insert into public.sound_rooms (
    name, intro, genre_slug, join_mode, capacity, member_count,
    host_user_id, status, cover_motif, created_at, updated_at, ended_at
  ) values (
    btrim(p_name),
    btrim(p_intro),
    btrim(p_genre_slug),
    'open',
    p_capacity,
    0,
    uid,
    'active',
    motif,
    now(), now(), null
  )
  returning id into new_id;

  insert into public.sound_room_members (room_id, user_id, role, joined_at)
  values (new_id, uid, 'host', now());

  if distinct_n > 0 then
    for i in 1..distinct_n loop
      insert into public.sound_room_interest_tags (room_id, tag_slug, sort_order)
      values (new_id, cleaned[i], i - 1);
    end loop;
  end if;

  select r.member_count into final_count from public.sound_rooms r where r.id = new_id;

  return jsonb_build_object(
    'id', new_id,
    'member_count', final_count,
    'host_user_id', uid,
    'genre_slug', btrim(p_genre_slug),
    'cover_motif', motif
  );
end;
$$;

create function public.join_sound_room_open(p_room_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid;
  r record;
  joined_n int;
  final_count int;
begin
  uid := public.sound_require_completed_member();

  perform pg_advisory_xact_lock(8160002, hashtext(p_room_id::text));
  perform pg_advisory_xact_lock(8160001, hashtext(uid::text));

  select * into r from public.sound_rooms where id = p_room_id for update;
  if not found then
    raise exception 'sound_room_not_found' using errcode = 'P0002';
  end if;
  if r.status <> 'active' then
    raise exception 'sound_room_not_active' using errcode = '22023';
  end if;
  if r.join_mode <> 'open' then
    raise exception 'sound_room_not_open_mode' using errcode = '22023';
  end if;

  if exists (
    select 1 from public.sound_room_members m
    where m.room_id = p_room_id and m.user_id = uid
  ) then
    return jsonb_build_object('id', p_room_id, 'already_member', true);
  end if;

  if r.member_count >= r.capacity then
    raise exception 'sound_room_full' using errcode = '54000';
  end if;

  select count(*)::int into joined_n
  from public.sound_room_members m
  join public.sound_rooms x on x.id = m.room_id
  where m.user_id = uid
    and x.status = 'active';
  if joined_n >= 10 then
    raise exception 'sound_join_cap_10' using errcode = '54000';
  end if;

  insert into public.sound_room_members (room_id, user_id, role, joined_at)
  values (p_room_id, uid, 'member', now());

  select r2.member_count into final_count
  from public.sound_rooms r2 where r2.id = p_room_id;

  return jsonb_build_object(
    'id', p_room_id,
    'already_member', false,
    'member_count', final_count
  );
end;
$$;

create function public.leave_sound_room(p_room_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid;
  r record;
  my_role text;
  frozen_count int;
begin
  uid := public.sound_require_completed_member();

  perform pg_advisory_xact_lock(8160002, hashtext(p_room_id::text));
  perform pg_advisory_xact_lock(8160001, hashtext(uid::text));

  select * into r from public.sound_rooms where id = p_room_id for update;
  if not found then
    raise exception 'sound_room_not_found' using errcode = 'P0002';
  end if;

  select m.role into my_role
  from public.sound_room_members m
  where m.room_id = p_room_id and m.user_id = uid;
  if my_role is null then
    raise exception 'sound_not_member' using errcode = 'P0002';
  end if;

  if my_role = 'host' then
    if r.status = 'active' then
      raise exception 'sound_host_must_delegate_or_end' using errcode = '42501';
    end if;
    frozen_count := r.member_count;
    update public.sound_rooms
    set host_user_id = null,
        updated_at = now()
    where id = p_room_id
      and status = 'ended';
    delete from public.sound_room_members
    where room_id = p_room_id and user_id = uid;
    return jsonb_build_object(
      'id', p_room_id,
      'left', true,
      'ended_host_cleared', true,
      'member_count', frozen_count
    );
  end if;

  delete from public.sound_room_members
  where room_id = p_room_id and user_id = uid;

  return jsonb_build_object('id', p_room_id, 'left', true);
end;
$$;

create function public.kick_sound_room_member(
  p_room_id uuid,
  p_user_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor uuid;
  r record;
  target_role text;
begin
  actor := public.sound_require_completed_member();
  if p_user_id is null then
    raise exception 'sound_kick_user_required' using errcode = '22023';
  end if;
  if p_user_id = actor then
    raise exception 'sound_cannot_kick_self' using errcode = '22023';
  end if;

  perform pg_advisory_xact_lock(8160002, hashtext(p_room_id::text));
  perform pg_advisory_xact_lock(8160001, hashtext(p_user_id::text));

  select * into r from public.sound_rooms where id = p_room_id for update;
  if not found or r.status <> 'active' then
    raise exception 'sound_room_not_active' using errcode = '22023';
  end if;

  if not public.is_sound_room_host_or_admin(p_room_id) then
    raise exception 'sound_host_admin_required' using errcode = '42501';
  end if;

  select m.role into target_role
  from public.sound_room_members m
  where m.room_id = p_room_id and m.user_id = p_user_id;
  if target_role is null then
    raise exception 'sound_target_not_member' using errcode = 'P0002';
  end if;
  if target_role = 'host' then
    raise exception 'sound_cannot_kick_host' using errcode = '42501';
  end if;
  if target_role = 'admin' and not public.is_sound_room_host(p_room_id) then
    raise exception 'sound_admin_kick_requires_host' using errcode = '42501';
  end if;

  delete from public.sound_room_members
  where room_id = p_room_id and user_id = p_user_id;

  return jsonb_build_object('id', p_room_id, 'kicked', p_user_id);
end;
$$;

create function public.delegate_sound_room_host(
  p_room_id uuid,
  p_new_host_user_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid;
  r record;
  created_n int;
  k_actor int;
  k_target int;
begin
  uid := public.sound_require_completed_member();
  if p_new_host_user_id is null then
    raise exception 'sound_delegate_target_required' using errcode = '22023';
  end if;

  perform pg_advisory_xact_lock(8160002, hashtext(p_room_id::text));
  k_actor := hashtext(uid::text);
  k_target := hashtext(p_new_host_user_id::text);
  if k_actor < k_target then
    perform pg_advisory_xact_lock(8160001, k_actor);
    perform pg_advisory_xact_lock(8160001, k_target);
  elsif k_target < k_actor then
    perform pg_advisory_xact_lock(8160001, k_target);
    perform pg_advisory_xact_lock(8160001, k_actor);
  else
    perform pg_advisory_xact_lock(8160001, k_actor);
  end if;

  select * into r from public.sound_rooms where id = p_room_id for update;
  if not found or r.status <> 'active' then
    raise exception 'sound_room_not_active' using errcode = '22023';
  end if;
  if r.host_user_id <> uid or not public.is_sound_room_host(p_room_id) then
    raise exception 'sound_host_required' using errcode = '42501';
  end if;
  if p_new_host_user_id = uid then
    raise exception 'sound_delegate_same_user' using errcode = '22023';
  end if;
  if not exists (
    select 1 from public.sound_room_members m
    where m.room_id = p_room_id and m.user_id = p_new_host_user_id
  ) then
    raise exception 'sound_delegate_target_not_member' using errcode = 'P0002';
  end if;

  select count(*)::int into created_n
  from public.sound_rooms x
  where x.host_user_id = p_new_host_user_id
    and x.status = 'active';
  if created_n >= 3 then
    raise exception 'sound_create_cap_3' using errcode = '54000';
  end if;

  update public.sound_room_members
  set role = 'member'
  where room_id = p_room_id and user_id = uid;

  update public.sound_rooms
  set host_user_id = p_new_host_user_id,
      updated_at = now()
  where id = p_room_id;

  update public.sound_room_members
  set role = 'host'
  where room_id = p_room_id and user_id = p_new_host_user_id;

  return jsonb_build_object(
    'id', p_room_id,
    'host_user_id', p_new_host_user_id,
    'prior_host_user_id', uid
  );
end;
$$;

create function public.set_sound_room_admin(
  p_room_id uuid,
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
  r record;
  target_role text;
begin
  uid := public.sound_require_completed_member();
  if p_user_id is null then
    raise exception 'sound_admin_user_required' using errcode = '22023';
  end if;
  if p_make_admin is null then
    raise exception 'sound_admin_flag_required' using errcode = '22023';
  end if;

  perform pg_advisory_xact_lock(8160002, hashtext(p_room_id::text));
  perform pg_advisory_xact_lock(8160001, hashtext(p_user_id::text));

  select * into r from public.sound_rooms where id = p_room_id for update;
  if not found or r.status <> 'active' then
    raise exception 'sound_room_not_active' using errcode = '22023';
  end if;
  if not public.is_sound_room_host(p_room_id) then
    raise exception 'sound_host_required' using errcode = '42501';
  end if;
  if p_user_id = uid then
    raise exception 'sound_cannot_admin_self' using errcode = '22023';
  end if;

  select m.role into target_role
  from public.sound_room_members m
  where m.room_id = p_room_id and m.user_id = p_user_id;
  if target_role is null then
    raise exception 'sound_target_not_member' using errcode = 'P0002';
  end if;
  if target_role = 'host' then
    raise exception 'sound_cannot_admin_host' using errcode = '42501';
  end if;

  if p_make_admin then
    update public.sound_room_members
    set role = 'admin'
    where room_id = p_room_id and user_id = p_user_id;
  else
    update public.sound_room_members
    set role = 'member'
    where room_id = p_room_id and user_id = p_user_id;
  end if;

  return jsonb_build_object(
    'id', p_room_id,
    'user_id', p_user_id,
    'role', case when p_make_admin then 'admin' else 'member' end
  );
end;
$$;

create function public.end_sound_room(p_room_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid;
  r record;
begin
  uid := public.sound_require_completed_member();

  perform pg_advisory_xact_lock(8160002, hashtext(p_room_id::text));
  perform pg_advisory_xact_lock(8160001, hashtext(uid::text));

  select * into r from public.sound_rooms where id = p_room_id for update;
  if not found then
    raise exception 'sound_room_not_found' using errcode = 'P0002';
  end if;
  if r.status <> 'active' then
    raise exception 'sound_room_not_active' using errcode = '22023';
  end if;
  if r.host_user_id <> uid or not public.is_sound_room_host(p_room_id) then
    raise exception 'sound_host_required' using errcode = '42501';
  end if;

  update public.sound_rooms
  set status = 'ended',
      ended_at = now(),
      updated_at = now()
  where id = p_room_id
    and status = 'active';

  return jsonb_build_object(
    'id', p_room_id,
    'status', 'ended',
    'member_count', r.member_count
  );
end;
$$;

-- Recommend: parse URL → upsert track → insert recommendation (day cap)
create function public.recommend_sound_track(
  p_room_id uuid,
  p_url text,
  p_title text,
  p_artist text,
  p_reason text,
  p_album text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid;
  r record;
  parsed record;
  track_uuid uuid;
  reco_id uuid;
  day_n int;
  title_t text;
  artist_t text;
  album_t text;
  reason_t text;
begin
  uid := public.sound_require_completed_member();

  perform pg_advisory_xact_lock(8160002, hashtext(p_room_id::text));
  perform pg_advisory_xact_lock(8160001, hashtext(uid::text));

  select * into r from public.sound_rooms where id = p_room_id for update;
  if not found or r.status <> 'active' then
    raise exception 'sound_room_not_active' using errcode = '22023';
  end if;
  if not public.is_sound_room_member(p_room_id) then
    raise exception 'sound_not_member' using errcode = '42501';
  end if;

  select * into parsed from public.sound_parse_music_url(p_url);
  if parsed.provider is null then
    raise exception 'sound_url_invalid' using errcode = '22023';
  end if;

  title_t := btrim(coalesce(p_title, ''));
  artist_t := btrim(coalesce(p_artist, ''));
  album_t := nullif(btrim(coalesce(p_album, '')), '');
  reason_t := btrim(coalesce(p_reason, ''));

  select count(*)::int into day_n
  from public.sound_recommendations rec
  where rec.room_id = p_room_id
    and rec.created_at > now() - interval '24 hours';
  if day_n >= 30 then
    raise exception 'sound_reco_room_day_cap_30' using errcode = '54000';
  end if;

  select t.id into track_uuid
  from public.sound_tracks t
  where t.provider = parsed.provider
    and t.external_id = parsed.external_id;

  if track_uuid is null then
    insert into public.sound_tracks (
      provider, external_id, canonical_url, title, artist, album,
      thumbnail_url, created_at, updated_at
    ) values (
      parsed.provider, parsed.external_id, parsed.canonical_url,
      title_t, artist_t, album_t, null, now(), now()
    )
    returning id into track_uuid;
  else
    -- Refresh user-authored display fields on re-recommend of existing identity.
    update public.sound_tracks
    set title = title_t,
        artist = artist_t,
        album = album_t,
        canonical_url = parsed.canonical_url,
        updated_at = now()
    where id = track_uuid;
  end if;

  insert into public.sound_recommendations (
    room_id, track_id, recommender_user_id, reason, created_at
  ) values (
    p_room_id, track_uuid, uid, reason_t, now()
  )
  returning id into reco_id;

  return jsonb_build_object(
    'recommendation_id', reco_id,
    'track_id', track_uuid,
    'room_id', p_room_id,
    'provider', parsed.provider,
    'external_id', parsed.external_id,
    'canonical_url', parsed.canonical_url
  );
exception
  when unique_violation then
    raise exception 'sound_reco_duplicate_track_user' using errcode = '23505';
end;
$$;

create function public.add_sound_playlist_item(
  p_room_id uuid,
  p_track_id uuid,
  p_source_recommendation_id uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid;
  r record;
  item_n int;
  next_order int;
  item_id uuid;
  src_ok boolean;
begin
  uid := public.sound_require_completed_member();

  perform pg_advisory_xact_lock(8160002, hashtext(p_room_id::text));
  perform pg_advisory_xact_lock(8160001, hashtext(uid::text));

  select * into r from public.sound_rooms where id = p_room_id for update;
  if not found or r.status <> 'active' then
    raise exception 'sound_room_not_active' using errcode = '22023';
  end if;
  if not public.is_sound_room_member(p_room_id) then
    raise exception 'sound_not_member' using errcode = '42501';
  end if;
  if p_track_id is null then
    raise exception 'sound_track_required' using errcode = '22023';
  end if;
  if not exists (select 1 from public.sound_tracks t where t.id = p_track_id) then
    raise exception 'sound_track_not_found' using errcode = 'P0002';
  end if;

  if exists (
    select 1 from public.sound_playlist_items pi
    where pi.room_id = p_room_id and pi.track_id = p_track_id
  ) then
    raise exception 'sound_playlist_duplicate_track' using errcode = '23505';
  end if;

  select count(*)::int into item_n
  from public.sound_playlist_items pi
  where pi.room_id = p_room_id;
  if item_n >= 100 then
    raise exception 'sound_playlist_cap_100' using errcode = '54000';
  end if;

  if p_source_recommendation_id is not null then
    select exists (
      select 1 from public.sound_recommendations rec
      where rec.id = p_source_recommendation_id
        and rec.room_id = p_room_id
        and rec.track_id = p_track_id
    ) into src_ok;
    if not src_ok then
      raise exception 'sound_playlist_source_reco_mismatch' using errcode = '22023';
    end if;
  end if;

  select coalesce(max(pi.sort_order), -1) + 1 into next_order
  from public.sound_playlist_items pi
  where pi.room_id = p_room_id;

  insert into public.sound_playlist_items (
    room_id, track_id, added_by_user_id, sort_order,
    source_recommendation_id, created_at
  ) values (
    p_room_id, p_track_id, uid, next_order,
    p_source_recommendation_id, now()
  )
  returning id into item_id;

  return jsonb_build_object(
    'id', item_id,
    'room_id', p_room_id,
    'track_id', p_track_id,
    'sort_order', next_order
  );
end;
$$;

create function public.remove_sound_playlist_item(
  p_room_id uuid,
  p_item_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid;
  r record;
  item record;
begin
  uid := public.sound_require_completed_member();

  perform pg_advisory_xact_lock(8160002, hashtext(p_room_id::text));
  perform pg_advisory_xact_lock(8160001, hashtext(uid::text));

  select * into r from public.sound_rooms where id = p_room_id for update;
  if not found or r.status <> 'active' then
    raise exception 'sound_room_not_active' using errcode = '22023';
  end if;

  select * into item
  from public.sound_playlist_items pi
  where pi.id = p_item_id and pi.room_id = p_room_id
  for update;
  if not found then
    raise exception 'sound_playlist_item_not_found' using errcode = 'P0002';
  end if;

  -- Host/admin may remove any; member may remove own adds only.
  if not public.is_sound_room_host_or_admin(p_room_id) then
    if item.added_by_user_id is distinct from uid then
      raise exception 'sound_playlist_remove_forbidden' using errcode = '42501';
    end if;
    if not public.is_sound_room_member(p_room_id) then
      raise exception 'sound_not_member' using errcode = '42501';
    end if;
  end if;

  delete from public.sound_playlist_items
  where id = p_item_id and room_id = p_room_id;

  return jsonb_build_object('id', p_item_id, 'removed', true);
end;
$$;

create function public.reorder_sound_playlist_item(
  p_room_id uuid,
  p_item_id uuid,
  p_new_sort_order int
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid;
  r record;
  ids uuid[];
  filtered uuid[] := '{}';
  i int;
  old_pos int;
  new_pos int;
begin
  uid := public.sound_require_completed_member();
  if p_new_sort_order is null or p_new_sort_order < 0 then
    raise exception 'sound_playlist_sort_invalid' using errcode = '22023';
  end if;

  perform pg_advisory_xact_lock(8160002, hashtext(p_room_id::text));
  perform pg_advisory_xact_lock(8160001, hashtext(uid::text));

  select * into r from public.sound_rooms where id = p_room_id for update;
  if not found or r.status <> 'active' then
    raise exception 'sound_room_not_active' using errcode = '22023';
  end if;
  if not public.is_sound_room_host_or_admin(p_room_id) then
    raise exception 'sound_host_admin_required' using errcode = '42501';
  end if;

  if not exists (
    select 1 from public.sound_playlist_items pi
    where pi.id = p_item_id and pi.room_id = p_room_id
  ) then
    raise exception 'sound_playlist_item_not_found' using errcode = 'P0002';
  end if;

  -- Dense rewrite under room lock: move p_item_id to p_new_sort_order, renumber 0..n-1.
  select array_agg(pi.id order by pi.sort_order asc, pi.created_at asc, pi.id asc)
  into ids
  from public.sound_playlist_items pi
  where pi.room_id = p_room_id;

  old_pos := array_position(ids, p_item_id);
  if old_pos is null then
    raise exception 'sound_playlist_item_not_found' using errcode = 'P0002';
  end if;

  new_pos := least(p_new_sort_order + 1, cardinality(ids)); -- 1-based target
  if new_pos < 1 then
    new_pos := 1;
  end if;

  for i in 1..cardinality(ids) loop
    if ids[i] is distinct from p_item_id then
      filtered := array_append(filtered, ids[i]);
    end if;
  end loop;

  -- Insert moved id at new_pos among remaining
  if new_pos > cardinality(filtered) + 1 then
    new_pos := cardinality(filtered) + 1;
  end if;
  ids := filtered[1:new_pos - 1] || p_item_id || filtered[new_pos:cardinality(filtered)];

  for i in 1..cardinality(ids) loop
    update public.sound_playlist_items
    set sort_order = i - 1
    where id = ids[i]
      and room_id = p_room_id;
  end loop;

  return jsonb_build_object(
    'id', p_item_id,
    'sort_order', array_position(ids, p_item_id) - 1
  );
end;
$$;

create function public.like_sound_recommendation(p_recommendation_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid;
  rid uuid;
begin
  uid := public.sound_require_completed_member();
  if p_recommendation_id is null then
    raise exception 'sound_like_reco_required' using errcode = '22023';
  end if;

  select rec.room_id into rid
  from public.sound_recommendations rec
  where rec.id = p_recommendation_id;
  if rid is null then
    raise exception 'sound_recommendation_not_found' using errcode = 'P0002';
  end if;

  perform pg_advisory_xact_lock(8160002, hashtext(rid::text));
  perform pg_advisory_xact_lock(8160001, hashtext(uid::text));

  if not exists (
    select 1 from public.sound_rooms r where r.id = rid and r.status = 'active'
  ) then
    raise exception 'sound_room_not_active' using errcode = '22023';
  end if;
  if not public.is_sound_room_member(rid) then
    raise exception 'sound_not_member' using errcode = '42501';
  end if;

  insert into public.sound_likes (user_id, recommendation_id, created_at)
  values (uid, p_recommendation_id, now())
  on conflict do nothing;

  return jsonb_build_object(
    'recommendation_id', p_recommendation_id,
    'liked', true
  );
end;
$$;

create function public.unlike_sound_recommendation(p_recommendation_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid;
  rid uuid;
begin
  uid := public.sound_require_completed_member();
  if p_recommendation_id is null then
    raise exception 'sound_like_reco_required' using errcode = '22023';
  end if;

  select rec.room_id into rid
  from public.sound_recommendations rec
  where rec.id = p_recommendation_id;
  if rid is null then
    raise exception 'sound_recommendation_not_found' using errcode = 'P0002';
  end if;

  perform pg_advisory_xact_lock(8160002, hashtext(rid::text));
  perform pg_advisory_xact_lock(8160001, hashtext(uid::text));

  if not public.is_sound_room_member(rid) then
    raise exception 'sound_not_member' using errcode = '42501';
  end if;

  delete from public.sound_likes
  where user_id = uid and recommendation_id = p_recommendation_id;

  return jsonb_build_object(
    'recommendation_id', p_recommendation_id,
    'liked', false
  );
end;
$$;

create function public.save_member_music_track(p_track_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid;
  t record;
  n int;
  save_id uuid;
begin
  uid := public.sound_require_completed_member();
  if p_track_id is null then
    raise exception 'sound_track_required' using errcode = '22023';
  end if;

  perform pg_advisory_xact_lock(8160001, hashtext(uid::text));

  select * into t from public.sound_tracks where id = p_track_id;
  if not found then
    raise exception 'sound_track_not_found' using errcode = 'P0002';
  end if;

  if exists (
    select 1 from public.member_music_saves s
    where s.user_id = uid and s.track_id = p_track_id
  ) then
    select s.id into save_id
    from public.member_music_saves s
    where s.user_id = uid and s.track_id = p_track_id;
    return jsonb_build_object('id', save_id, 'already_saved', true, 'track_id', p_track_id);
  end if;

  select count(*)::int into n
  from public.member_music_saves s
  where s.user_id = uid;
  if n >= 200 then
    raise exception 'member_music_saves_cap_200' using errcode = '54000';
  end if;

  insert into public.member_music_saves (
    user_id, track_id, title, artist, album, provider,
    canonical_url, thumbnail_url, created_at
  ) values (
    uid, p_track_id, t.title, t.artist, t.album, t.provider,
    t.canonical_url, t.thumbnail_url, now()
  )
  returning id into save_id;

  return jsonb_build_object(
    'id', save_id,
    'already_saved', false,
    'track_id', p_track_id
  );
end;
$$;

create function public.unsave_member_music_track(p_track_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid;
begin
  uid := public.sound_require_completed_member();
  if p_track_id is null then
    raise exception 'sound_track_required' using errcode = '22023';
  end if;

  perform pg_advisory_xact_lock(8160001, hashtext(uid::text));

  delete from public.member_music_saves
  where user_id = uid and track_id = p_track_id;

  return jsonb_build_object('track_id', p_track_id, 'unsaved', true);
end;
$$;

-- RPC grants
revoke all on function public.create_sound_room(text, text, text, int, text[], text) from public, anon;
revoke all on function public.join_sound_room_open(uuid) from public, anon;
revoke all on function public.leave_sound_room(uuid) from public, anon;
revoke all on function public.kick_sound_room_member(uuid, uuid) from public, anon;
revoke all on function public.delegate_sound_room_host(uuid, uuid) from public, anon;
revoke all on function public.set_sound_room_admin(uuid, uuid, boolean) from public, anon;
revoke all on function public.end_sound_room(uuid) from public, anon;
revoke all on function public.recommend_sound_track(uuid, text, text, text, text, text) from public, anon;
revoke all on function public.add_sound_playlist_item(uuid, uuid, uuid) from public, anon;
revoke all on function public.remove_sound_playlist_item(uuid, uuid) from public, anon;
revoke all on function public.reorder_sound_playlist_item(uuid, uuid, int) from public, anon;
revoke all on function public.like_sound_recommendation(uuid) from public, anon;
revoke all on function public.unlike_sound_recommendation(uuid) from public, anon;
revoke all on function public.save_member_music_track(uuid) from public, anon;
revoke all on function public.unsave_member_music_track(uuid) from public, anon;

grant execute on function public.create_sound_room(text, text, text, int, text[], text) to authenticated;
grant execute on function public.join_sound_room_open(uuid) to authenticated;
grant execute on function public.leave_sound_room(uuid) to authenticated;
grant execute on function public.kick_sound_room_member(uuid, uuid) to authenticated;
grant execute on function public.delegate_sound_room_host(uuid, uuid) to authenticated;
grant execute on function public.set_sound_room_admin(uuid, uuid, boolean) to authenticated;
grant execute on function public.end_sound_room(uuid) to authenticated;
grant execute on function public.recommend_sound_track(uuid, text, text, text, text, text) to authenticated;
grant execute on function public.add_sound_playlist_item(uuid, uuid, uuid) to authenticated;
grant execute on function public.remove_sound_playlist_item(uuid, uuid) to authenticated;
grant execute on function public.reorder_sound_playlist_item(uuid, uuid, int) to authenticated;
grant execute on function public.like_sound_recommendation(uuid) to authenticated;
grant execute on function public.unlike_sound_recommendation(uuid) to authenticated;
grant execute on function public.save_member_music_track(uuid) to authenticated;
grant execute on function public.unsave_member_music_track(uuid) to authenticated;

comment on function public.create_sound_room is
  'Race-safe create: user lock → create≤3 + join≤10 → room + host member + 0–3 tags.';
comment on function public.join_sound_room_open is
  'Open join: room→user locks; already-member before capacity; join≤10.';
comment on function public.recommend_sound_track is
  'Allowlisted URL parse → upsert sound_tracks → recommendation; room day cap 30.';
comment on function public.save_member_music_track is
  'Personal shelf save; cap 200; UNIQUE(user, track); snapshot fields.';

-- -----------------------------------------------------------------------------
-- 14) COMMIT-time assertions (privilege / FORCE RLS / residual belts)
-- -----------------------------------------------------------------------------
do $$
declare
  r record;
  public_priv boolean;
  public_col_priv boolean;
  t text;
  col_name text;
  tables text[] := array[
    'sound_rooms',
    'sound_room_members',
    'sound_room_interest_tags',
    'sound_tracks',
    'sound_recommendations',
    'sound_playlist_items',
    'sound_likes',
    'member_music_saves'
  ];
  rpc text;
  allowed_rpcs text[] := array[
    'create_sound_room(text,text,text,integer,text[],text)',
    'join_sound_room_open(uuid)',
    'leave_sound_room(uuid)',
    'kick_sound_room_member(uuid,uuid)',
    'delegate_sound_room_host(uuid,uuid)',
    'set_sound_room_admin(uuid,uuid,boolean)',
    'end_sound_room(uuid)',
    'recommend_sound_track(uuid,text,text,text,text,text)',
    'add_sound_playlist_item(uuid,uuid,uuid)',
    'remove_sound_playlist_item(uuid,uuid)',
    'reorder_sound_playlist_item(uuid,uuid,integer)',
    'like_sound_recommendation(uuid)',
    'unlike_sound_recommendation(uuid)',
    'save_member_music_track(uuid)',
    'unsave_member_music_track(uuid)'
  ];
  helper text;
  foid oid;
  prosecdef boolean;
  owner_ok boolean;
  definer_funcs text[] := array[
    'is_sound_room_member(uuid)',
    'is_sound_room_host_or_admin(uuid)',
    'is_sound_room_host(uuid)',
    'sound_require_completed_member()',
    'sound_room_members_sync_member_count()',
    'create_sound_room(text,text,text,integer,text[],text)',
    'join_sound_room_open(uuid)',
    'leave_sound_room(uuid)',
    'kick_sound_room_member(uuid,uuid)',
    'delegate_sound_room_host(uuid,uuid)',
    'set_sound_room_admin(uuid,uuid,boolean)',
    'end_sound_room(uuid)',
    'recommend_sound_track(uuid,text,text,text,text,text)',
    'add_sound_playlist_item(uuid,uuid,uuid)',
    'remove_sound_playlist_item(uuid,uuid)',
    'reorder_sound_playlist_item(uuid,uuid,integer)',
    'like_sound_recommendation(uuid)',
    'unlike_sound_recommendation(uuid)',
    'save_member_music_track(uuid)',
    'unsave_member_music_track(uuid)'
  ];
begin
  foreach t in array tables loop
    select c.relrowsecurity, c.relforcerowsecurity
    into r
    from pg_class c
    where c.oid = ('public.' || t)::regclass;
    if r.relrowsecurity is not true or r.relforcerowsecurity is not true then
      raise exception 'sound_016_assert_force_rls_failed: %', t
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
      raise exception 'sound_016_assert_no_client_dml_failed: %', t
        using errcode = '42501';
    end if;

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
        raise exception 'sound_016_assert_col_no_client_write_failed: %.%', t, col_name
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
      raise exception 'sound_016_assert_public_revoked_failed: %', t
        using errcode = '42501';
    end if;
  end loop;

  select exists (
    select 1
    from pg_attribute att
    cross join lateral aclexplode(
      coalesce(att.attacl, acldefault('c'::"char", (
        select c.relowner from pg_class c where c.oid = att.attrelid
      )))
    ) as a(grantor, grantee, privilege_type, is_grantable)
    where att.attrelid in (
      'public.sound_rooms'::regclass,
      'public.sound_room_members'::regclass,
      'public.sound_room_interest_tags'::regclass,
      'public.sound_tracks'::regclass,
      'public.sound_recommendations'::regclass,
      'public.sound_playlist_items'::regclass,
      'public.sound_likes'::regclass,
      'public.member_music_saves'::regclass
    )
      and att.attnum > 0
      and not att.attisdropped
      and att.attacl is not null
      and a.grantee = 0
      and a.privilege_type in ('SELECT', 'INSERT', 'UPDATE', 'REFERENCES')
  ) into public_col_priv;
  if public_col_priv then
    raise exception 'sound_016_assert_public_col_revoked_failed'
      using errcode = '42501';
  end if;

  -- anon must not SELECT roster / tracks / reco / playlist / likes / saves
  if has_table_privilege('anon', 'public.sound_room_members', 'SELECT')
    or has_table_privilege('anon', 'public.sound_tracks', 'SELECT')
    or has_table_privilege('anon', 'public.sound_recommendations', 'SELECT')
    or has_table_privilege('anon', 'public.sound_playlist_items', 'SELECT')
    or has_table_privilege('anon', 'public.sound_likes', 'SELECT')
    or has_table_privilege('anon', 'public.member_music_saves', 'SELECT')
  then
    raise exception 'sound_016_assert_anon_private_tables_denied_failed'
      using errcode = '42501';
  end if;

  if has_column_privilege('anon', 'public.sound_rooms', 'host_user_id', 'SELECT')
    or has_column_privilege('anon', 'public.sound_rooms', 'ended_at', 'SELECT')
  then
    raise exception 'sound_016_assert_anon_host_col_denied_failed'
      using errcode = '42501';
  end if;

  if not has_column_privilege('anon', 'public.sound_rooms', 'member_count', 'SELECT')
    or not has_column_privilege('anon', 'public.sound_rooms', 'name', 'SELECT')
    or not has_column_privilege('anon', 'public.sound_rooms', 'genre_slug', 'SELECT')
  then
    raise exception 'sound_016_assert_public_allowlist_failed'
      using errcode = '42501';
  end if;

  foreach rpc in array allowed_rpcs loop
    if has_function_privilege('anon', 'public.' || rpc, 'EXECUTE') then
      raise exception 'sound_016_assert_anon_rpc_denied_failed: %', rpc
        using errcode = '42501';
    end if;
    if not has_function_privilege('authenticated', 'public.' || rpc, 'EXECUTE') then
      raise exception 'sound_016_assert_auth_rpc_grant_failed: %', rpc
        using errcode = '42501';
    end if;
  end loop;

  if has_function_privilege('anon', 'public.sound_require_completed_member()', 'EXECUTE')
    or has_function_privilege('authenticated', 'public.sound_require_completed_member()', 'EXECUTE')
    or has_function_privilege('anon', 'public.sound_room_members_sync_member_count()', 'EXECUTE')
    or has_function_privilege('authenticated', 'public.sound_room_members_sync_member_count()', 'EXECUTE')
  then
    raise exception 'sound_016_assert_manage_helper_exec_denied_failed'
      using errcode = '42501';
  end if;

  foreach helper in array definer_funcs loop
    select p.oid, p.prosecdef into foid, prosecdef
    from pg_proc p
    where p.oid = ('public.' || helper)::regprocedure;
    if prosecdef is not true then
      raise exception 'sound_016_assert_definer_failed: %', helper
        using errcode = '42501';
    end if;
    select (rol.rolbypassrls or rol.rolsuper) into owner_ok
    from pg_proc p
    join pg_roles rol on rol.oid = p.proowner
    where p.oid = foid;
    if owner_ok is not true then
      raise exception
        'sound_016_assert_owner_bypassrls_or_superuser_failed: %',
        helper
        using errcode = '42501';
    end if;
  end loop;

  -- Residual: do not leak MAP host_token_hash; do not grant mutate on clubs/saves
  if to_regclass('public.rooms') is not null then
    if has_column_privilege('anon', 'public.rooms', 'host_token_hash', 'SELECT') then
      raise exception 'sound_016_assert_rooms_hash_leaked'
        using errcode = '42501';
    end if;
  end if;

  if to_regclass('public.member_saves') is not null then
    if has_table_privilege('authenticated', 'public.member_saves', 'UPDATE') then
      raise exception 'sound_016_assert_member_saves_update_leaked'
        using errcode = '42501';
    end if;
  end if;

  if to_regclass('public.clubs') is not null then
    if has_table_privilege('authenticated', 'public.clubs', 'INSERT') then
      raise exception 'sound_016_assert_clubs_insert_leaked'
        using errcode = '42501';
    end if;
  end if;

  -- sound_messages must NOT exist in this draft
  if to_regclass('public.sound_messages') is not null then
    raise exception 'sound_016_assert_sound_messages_must_not_exist'
      using errcode = '42501';
  end if;
end $$;

commit;

-- =============================================================================
-- PRE-CHECK (read-only; run BEFORE apply) — expect all false / deps true
-- =============================================================================
-- select to_regclass('public.profiles') is not null as profiles_ok;
-- select to_regclass('public.interest_tags') is not null as interest_tags_ok;
-- select to_regclass('public.sound_rooms') is not null as sound_rooms_exists; -- expect false
-- select to_regclass('public.member_music_saves') is not null as music_saves_exists; -- false
-- select to_regclass('public.sound_messages') is not null as sound_messages_exists; -- false
-- -- residual rooms / clubs / member_saves unchanged:
-- select
--   has_column_privilege('anon', 'public.rooms', 'host_token_hash', 'SELECT') as anon_hash_select,
--   has_table_privilege('authenticated', 'public.clubs', 'INSERT') as auth_clubs_ins,
--   has_table_privilege('authenticated', 'public.member_saves', 'UPDATE') as auth_saves_upd;

-- =============================================================================
-- POST-VERIFY (after approved Preview apply)
-- =============================================================================
-- select to_regclass('public.sound_rooms') is not null as sound_rooms_ok;
-- select column_name from information_schema.columns
-- where table_schema='public' and table_name='sound_rooms' order by ordinal_position;
-- select relname, relrowsecurity, relforcerowsecurity
-- from pg_class where relname like 'sound_%' or relname = 'member_music_saves';
-- select
--   has_table_privilege('anon','public.sound_room_members','SELECT') as anon_roster, -- false
--   has_column_privilege('anon','public.sound_rooms','host_user_id','SELECT') as anon_host, -- false
--   has_column_privilege('anon','public.sound_rooms','member_count','SELECT') as anon_count, -- true
--   has_table_privilege('authenticated','public.sound_rooms','INSERT') as auth_rooms_ins, -- false
--   has_function_privilege('authenticated','public.create_sound_room(text,text,text,int,text[],text)','EXECUTE') as auth_create,
--   has_function_privilege('anon','public.create_sound_room(text,text,text,int,text[],text)','EXECUTE') as anon_create; -- false
-- select to_regclass('public.sound_messages') is not null as chat_deferred; -- false

-- =============================================================================
-- ROLLBACK (Preview only)
-- *** DESTRUCTIVE DATA WIPE — REQUIRES SEPARATE EXPLICIT USER APPROVAL ***
-- =============================================================================
-- begin;
-- drop table if exists public.sound_likes;
-- drop table if exists public.sound_playlist_items;
-- drop table if exists public.sound_recommendations;
-- drop table if exists public.member_music_saves;
-- drop table if exists public.sound_tracks;
-- drop table if exists public.sound_room_interest_tags;
-- drop table if exists public.sound_room_members;
-- drop table if exists public.sound_rooms;
-- drop function if exists public.unsave_member_music_track(uuid);
-- drop function if exists public.save_member_music_track(uuid);
-- drop function if exists public.unlike_sound_recommendation(uuid);
-- drop function if exists public.like_sound_recommendation(uuid);
-- drop function if exists public.reorder_sound_playlist_item(uuid, uuid, int);
-- drop function if exists public.remove_sound_playlist_item(uuid, uuid);
-- drop function if exists public.add_sound_playlist_item(uuid, uuid, uuid);
-- drop function if exists public.recommend_sound_track(uuid, text, text, text, text, text);
-- drop function if exists public.end_sound_room(uuid);
-- drop function if exists public.set_sound_room_admin(uuid, uuid, boolean);
-- drop function if exists public.delegate_sound_room_host(uuid, uuid);
-- drop function if exists public.kick_sound_room_member(uuid, uuid);
-- drop function if exists public.leave_sound_room(uuid);
-- drop function if exists public.join_sound_room_open(uuid);
-- drop function if exists public.create_sound_room(text, text, text, int, text[], text);
-- drop function if exists public.sound_require_completed_member();
-- drop function if exists public.sound_room_members_sync_member_count();
-- drop function if exists public.sound_room_interest_tags_enforce_max_3();
-- drop function if exists public.sound_room_members_enforce_roles();
-- drop function if exists public.sound_parse_music_url(text);
-- drop function if exists public.is_sound_room_host(uuid);
-- drop function if exists public.is_sound_room_host_or_admin(uuid);
-- drop function if exists public.is_sound_room_member(uuid);
-- commit;
