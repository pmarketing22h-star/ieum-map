-- =============================================================================
-- IEUM MAP Phase 5.2 — profiles 006 PREFLIGHT (READ ONLY)
-- Run on Preview BEFORE applying 006_profiles_phase51.sql
-- STATUS: Safe SELECTs + NOTICE diagnostics — does not modify data.
-- =============================================================================

select current_database() as db, current_user as db_user, now() as checked_at;

select to_regclass('public.profiles') as profiles_table,
       to_regclass('public.profiles_public') as profiles_public_view,
       to_regclass('public.rooms') as rooms,
       to_regclass('public.messages') as messages;

select column_name, data_type, is_nullable, column_default
from information_schema.columns
where table_schema = 'public' and table_name = 'profiles'
order by ordinal_position;

select pol.polname, pol.polcmd
from pg_policy pol
join pg_class c on c.oid = pol.polrelid
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public' and c.relname = 'profiles';

do $$
declare
  rec record;
  n int;
begin
  if to_regclass('public.profiles') is null then
    raise notice 'preflight: public.profiles missing — fresh install OK';
    return;
  end if;

  execute 'select count(*) from public.profiles' into n;
  raise notice 'preflight: profile_row_count=%', n;

  raise notice 'preflight: nickname collisions (need 0 rows):';
  for rec in
    execute $q$
      select lower(trim(nickname)) as nick_key, count(*) as n
      from public.profiles
      group by 1
      having count(*) > 1
    $q$
  loop
    raise notice 'collision: % count=%', rec.nick_key, rec.n;
  end loop;

  raise notice 'preflight: nickname format outliers:';
  for rec in
    execute $q$
      select user_id::text as user_id, nickname
      from public.profiles
      where nickname is distinct from trim(nickname)
         or char_length(trim(nickname)) not between 2 and 16
         or trim(nickname) !~ '^[가-힣ㄱ-ㅎㅏ-ㅣA-Za-z0-9_]+$'
    $q$
  loop
    raise notice 'nick outlier: % %', rec.user_id, rec.nickname;
  end loop;

  raise notice 'preflight: avatar_json outliers:';
  for rec in
    execute $q$
      select user_id::text as user_id
      from public.profiles
      where avatar_json is null
         or jsonb_typeof(avatar_json) is distinct from 'object'
         or not (avatar_json ? 'skin')
         or not (avatar_json ? 'hairStyle')
         or not (avatar_json ? 'hairColor')
         or not (avatar_json ? 'outfit')
         or not (avatar_json ? 'outfitColor')
         or not (avatar_json ? 'accessory')
         or (select count(*) from jsonb_object_keys(avatar_json) k) <> 6
    $q$
  loop
    raise notice 'avatar outlier: %', rec.user_id;
  end loop;
end $$;
