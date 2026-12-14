-- Behavioral suite for draft 016 (run as postgres after apply). Expect PASS lines only.

create temporary table suite_results (
  n int,
  name text,
  ok boolean,
  detail text
);

create or replace function pg_temp.expect_pass(n int, name text, ok boolean, detail text default '')
returns void language plpgsql as $$
begin
  insert into suite_results values (n, name, ok, detail);
  if not ok then
    raise notice 'FAIL % % — %', n, name, detail;
  else
    raise notice 'PASS % %', n, name;
  end if;
end;
$$;

create or replace function pg_temp.expect_exc(n int, name text, want text, fn text)
returns void language plpgsql as $$
declare
  got text;
begin
  begin
    execute fn;
    perform pg_temp.expect_pass(n, name, false, 'expected exception '||want||' but succeeded');
  exception when others then
    got := sqlerrm;
    perform pg_temp.expect_pass(n, name, got like '%'||want||'%', 'got='||got);
  end;
end;
$$;

do $$
declare
  host uuid := 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
  member uuid := 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';
  outsider uuid := 'cccccccc-cccc-cccc-cccc-cccccccccccc';
  incomplete uuid := 'dddddddd-dddd-dddd-dddd-dddddddddddd';
  room_id uuid;
  room2 uuid;
  track_id uuid;
  reco_id uuid;
  item_id uuid;
  item2 uuid;
  j jsonb;
  n int;
  v text;
  parsed record;
begin
  insert into public.profiles (user_id, nickname, onboarding_completed_at) values
    (host, 'host_user', now()),
    (member, 'member_u', now()),
    (outsider, 'outsider', now()),
    (incomplete, 'incomp', null)
  on conflict (user_id) do update
    set onboarding_completed_at = excluded.onboarding_completed_at;

  -- 1 guest create denied
  perform set_config('request.jwt.claim.sub', '', true);
  begin
    perform public.create_sound_room('재즈룸', 'intro here', 'jazz', 20, array['music'], 'turntable');
    perform pg_temp.expect_pass(1, 'guest create denied', false, 'succeeded');
  exception when others then
    perform pg_temp.expect_pass(1, 'guest create denied', sqlerrm like '%sound_not_authenticated%', sqlerrm);
  end;

  -- 2 incomplete onboarding
  perform set_config('request.jwt.claim.sub', incomplete::text, true);
  begin
    perform public.create_sound_room('재즈룸', 'intro here', 'jazz', 20, null, 'turntable');
    perform pg_temp.expect_pass(2, 'incomplete denied', false, 'succeeded');
  exception when others then
    perform pg_temp.expect_pass(2, 'incomplete denied', sqlerrm like '%sound_onboarding_required%', sqlerrm);
  end;

  -- 3 create ok
  perform set_config('request.jwt.claim.sub', host::text, true);
  j := public.create_sound_room('재즈룸', '취향 공유', 'jazz', 20, array['music'], 'lp_shelf');
  room_id := (j->>'id')::uuid;
  perform pg_temp.expect_pass(3, 'create sound room', room_id is not null and (j->>'member_count')::int = 1, j::text);

  -- 4 bad genre
  begin
    perform public.create_sound_room('배드장르', 'intro text', 'metalcore', 20, null, 'turntable');
    perform pg_temp.expect_pass(4, 'bad genre rejected', false, 'succeeded');
  exception when others then
    perform pg_temp.expect_pass(4, 'bad genre rejected', true, sqlerrm);
  end;

  -- 5 join as member
  perform set_config('request.jwt.claim.sub', member::text, true);
  j := public.join_sound_room_open(room_id);
  perform pg_temp.expect_pass(5, 'member join', (j->>'already_member')::boolean = false and (j->>'member_count')::int = 2, j::text);

  -- 6 already member idempotent
  j := public.join_sound_room_open(room_id);
  perform pg_temp.expect_pass(6, 'already member', (j->>'already_member')::boolean = true, j::text);

  -- 7 URL allowlist parse
  select * into parsed from public.sound_parse_music_url('https://open.spotify.com/track/4uLU6hMCjMI75M1A2tKUQC?si=abc');
  perform pg_temp.expect_pass(7, 'spotify parse', parsed.provider = 'spotify' and parsed.external_id = 'track:4uLU6hMCjMI75M1A2tKUQC', parsed::text);

  select * into parsed from public.sound_parse_music_url('https://music.youtube.com/watch?v=dQw4w9WgXcQ&list=RD');
  perform pg_temp.expect_pass(8, 'yt music parse', parsed.provider = 'youtube_music' and parsed.external_id = 'dQw4w9WgXcQ', parsed::text);

  select * into parsed from public.sound_parse_music_url('https://youtu.be/dQw4w9WgXcQ');
  perform pg_temp.expect_pass(9, 'youtu.be → youtube', parsed.provider = 'youtube' and parsed.canonical_url = 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', parsed::text);

  begin
    perform public.sound_parse_music_url('https://evil.example/track/1');
    perform pg_temp.expect_pass(10, 'host deny', false, 'succeeded');
  exception when others then
    perform pg_temp.expect_pass(10, 'host deny', sqlerrm like '%sound_url_host_not_allowlisted%', sqlerrm);
  end;

  -- 11 recommend
  perform set_config('request.jwt.claim.sub', member::text, true);
  j := public.recommend_sound_track(
    room_id,
    'https://open.spotify.com/track/4uLU6hMCjMI75M1A2tKUQC',
    'Never Gonna Give You Up',
    'Rick Astley',
    '클래식 밈 추천',
    'Whenever You Need Somebody'
  );
  reco_id := (j->>'recommendation_id')::uuid;
  track_id := (j->>'track_id')::uuid;
  perform pg_temp.expect_pass(11, 'recommend track', reco_id is not null and track_id is not null, j::text);

  -- 12 duplicate recommend same user+track
  begin
    perform public.recommend_sound_track(
      room_id,
      'https://open.spotify.com/track/4uLU6hMCjMI75M1A2tKUQC',
      'Never Gonna Give You Up',
      'Rick Astley',
      '다시 추천',
      null
    );
    perform pg_temp.expect_pass(12, 'dup reco denied', false, 'succeeded');
  exception when others then
    perform pg_temp.expect_pass(12, 'dup reco denied', sqlerrm like '%sound_reco_duplicate_track_user%' or sqlstate = '23505', sqlerrm);
  end;

  -- 13 outsider cannot recommend
  perform set_config('request.jwt.claim.sub', outsider::text, true);
  begin
    perform public.recommend_sound_track(
      room_id,
      'https://www.youtube.com/watch?v=oHg5SJYRHA0',
      'Title',
      'Artist',
      'reason text',
      null
    );
    perform pg_temp.expect_pass(13, 'outsider reco denied', false, 'succeeded');
  exception when others then
    perform pg_temp.expect_pass(13, 'outsider reco denied', sqlerrm like '%sound_not_member%', sqlerrm);
  end;

  -- 14 playlist add + room dedupe
  perform set_config('request.jwt.claim.sub', host::text, true);
  j := public.add_sound_playlist_item(room_id, track_id, reco_id);
  item_id := (j->>'id')::uuid;
  perform pg_temp.expect_pass(14, 'playlist add', item_id is not null and (j->>'sort_order')::int = 0, j::text);

  begin
    perform public.add_sound_playlist_item(room_id, track_id, null);
    perform pg_temp.expect_pass(15, 'playlist dup track', false, 'succeeded');
  exception when others then
    perform pg_temp.expect_pass(15, 'playlist dup track', sqlerrm like '%sound_playlist_duplicate_track%', sqlerrm);
  end;

  -- 16 second track + reorder
  perform set_config('request.jwt.claim.sub', member::text, true);
  j := public.recommend_sound_track(
    room_id,
    'https://www.youtube.com/watch?v=oHg5SJYRHA0',
    'Other Song',
    'Someone',
    '두번째 추천 이유',
    null
  );
  j := public.add_sound_playlist_item(room_id, (j->>'track_id')::uuid, (j->>'recommendation_id')::uuid);
  item2 := (j->>'id')::uuid;

  perform set_config('request.jwt.claim.sub', host::text, true);
  j := public.reorder_sound_playlist_item(room_id, item2, 0);
  perform pg_temp.expect_pass(16, 'host reorder', (j->>'sort_order')::int = 0, j::text);

  select sort_order into n from public.sound_playlist_items where id = item_id;
  perform pg_temp.expect_pass(17, 'reorder shifted prior', n = 1, 'sort='||n);

  -- 18 member cannot reorder
  perform set_config('request.jwt.claim.sub', member::text, true);
  begin
    perform public.reorder_sound_playlist_item(room_id, item_id, 0);
    perform pg_temp.expect_pass(18, 'member reorder deny', false, 'succeeded');
  exception when others then
    perform pg_temp.expect_pass(18, 'member reorder deny', sqlerrm like '%sound_host_admin_required%', sqlerrm);
  end;

  -- 19 like / unlike
  j := public.like_sound_recommendation(reco_id);
  perform pg_temp.expect_pass(19, 'like', (j->>'liked')::boolean = true, j::text);
  j := public.unlike_sound_recommendation(reco_id);
  perform pg_temp.expect_pass(20, 'unlike', (j->>'liked')::boolean = false, j::text);
  j := public.like_sound_recommendation(reco_id);

  -- 21 saves + cap probe (small: duplicate save idempotent)
  j := public.save_member_music_track(track_id);
  perform pg_temp.expect_pass(21, 'music save', (j->>'already_saved')::boolean = false, j::text);
  j := public.save_member_music_track(track_id);
  perform pg_temp.expect_pass(22, 'music save idempotent', (j->>'already_saved')::boolean = true, j::text);

  -- 23 anon cannot select roster
  perform set_config('request.jwt.claim.sub', '', true);
  begin
    execute 'set local role anon';
    select count(*) into n from public.sound_room_members;
    perform pg_temp.expect_pass(23, 'anon roster denied', false, 'count='||n);
  exception when others then
    perform pg_temp.expect_pass(23, 'anon roster denied', true, sqlerrm);
  end;
  execute 'reset role';

  -- 24 privilege: authenticated no INSERT on sound_rooms
  perform pg_temp.expect_pass(
    24,
    'auth no table insert sound_rooms',
    not has_table_privilege('authenticated', 'public.sound_rooms', 'INSERT'),
    ''
  );

  -- 25 host leave blocked while active
  perform set_config('request.jwt.claim.sub', host::text, true);
  begin
    perform public.leave_sound_room(room_id);
    perform pg_temp.expect_pass(25, 'active host leave deny', false, 'succeeded');
  exception when others then
    perform pg_temp.expect_pass(25, 'active host leave deny', sqlerrm like '%sound_host_must_delegate_or_end%', sqlerrm);
  end;

  -- 26 set admin + kick member path
  j := public.set_sound_room_admin(room_id, member, true);
  perform pg_temp.expect_pass(26, 'set admin', j->>'role' = 'admin', j::text);

  -- 27 create cap 3
  j := public.create_sound_room('룸투', 'intro two ok', 'kpop', 10, null, 'cassette');
  room2 := (j->>'id')::uuid;
  j := public.create_sound_room('룸쓰리', 'intro three', 'indie', 10, null, 'speakers');
  begin
    perform public.create_sound_room('룸포', 'intro four', 'ost', 10, null, 'headphones');
    perform pg_temp.expect_pass(27, 'create cap 3', false, 'succeeded');
  exception when others then
    perform pg_temp.expect_pass(27, 'create cap 3', sqlerrm like '%sound_create_cap_3%', sqlerrm);
  end;

  -- 28 end room + ended host leave
  j := public.end_sound_room(room2);
  perform pg_temp.expect_pass(28, 'end room', j->>'status' = 'ended', j::text);
  j := public.leave_sound_room(room2);
  perform pg_temp.expect_pass(29, 'ended host leave', (j->>'ended_host_cleared')::boolean = true, j::text);

  -- 30 residual: no sound_messages; rooms hash still denied
  perform pg_temp.expect_pass(30, 'no sound_messages', to_regclass('public.sound_messages') is null, '');
  perform pg_temp.expect_pass(
    31,
    'rooms hash still denied',
    not has_column_privilege('anon', 'public.rooms', 'host_token_hash', 'SELECT'),
    ''
  );
  perform pg_temp.expect_pass(
    32,
    'member_saves no update',
    not has_table_privilege('authenticated', 'public.member_saves', 'UPDATE'),
    ''
  );
  perform pg_temp.expect_pass(
    33,
    'clubs no insert',
    not has_table_privilege('authenticated', 'public.clubs', 'INSERT'),
    ''
  );

  -- 34 abort-if-exists: re-apply would fail (spot-check existence)
  perform pg_temp.expect_pass(34, 'tables exist after apply', to_regclass('public.sound_rooms') is not null, '');

  -- 35 member leave
  perform set_config('request.jwt.claim.sub', member::text, true);
  -- member is admin of room_id; leave allowed for non-host
  j := public.leave_sound_room(room_id);
  perform pg_temp.expect_pass(35, 'admin leave ok', (j->>'left')::boolean = true, j::text);
end;
$$;

select n, name, ok, detail from suite_results order by n;

select
  count(*) filter (where ok) as pass,
  count(*) filter (where not ok) as fail,
  count(*) as total
from suite_results;
