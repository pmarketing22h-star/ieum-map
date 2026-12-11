#!/usr/bin/env bash
# Isolated local Postgres 16 verify for draft 016. Never touches Preview/Production.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/../../.." && pwd)"
DRAFT="$ROOT/supabase/drafts/016_sound_lounge_phase111.sql"
STUB="$(cd "$(dirname "$0")" && pwd)/00_stub.sql"
SUITE="$(cd "$(dirname "$0")" && pwd)/02_suite.sql"
DB="ieum_016_sound"
LOG_DIR="${LOG_DIR:-/cursor/stores/bc-fa7ed586-b54e-4865-aedd-7506cfa9fccd/internal/phase111}"
mkdir -p "$LOG_DIR"

echo "== drop/create $DB =="
sudo -u postgres psql -v ON_ERROR_STOP=1 -c "drop database if exists $DB;"
sudo -u postgres psql -v ON_ERROR_STOP=1 -c "create database $DB;"

echo "== stub =="
sudo -u postgres psql -v ON_ERROR_STOP=1 -d "$DB" -f "$STUB" | tee "$LOG_DIR/stub.txt"

echo "== apply 016 =="
sudo -u postgres psql -v ON_ERROR_STOP=1 -d "$DB" -f "$DRAFT" | tee "$LOG_DIR/apply.txt"

echo "== post privilege probes =="
sudo -u postgres psql -v ON_ERROR_STOP=1 -d "$DB" -c "
select
  has_table_privilege('anon','public.sound_room_members','SELECT') as anon_roster,
  has_column_privilege('anon','public.sound_rooms','host_user_id','SELECT') as anon_host,
  has_column_privilege('anon','public.sound_rooms','member_count','SELECT') as anon_count,
  has_table_privilege('authenticated','public.sound_rooms','INSERT') as auth_ins,
  has_table_privilege('authenticated','public.sound_rooms','TRUNCATE') as auth_trunc,
  has_function_privilege('authenticated','public.create_sound_room(text,text,text,integer,text[],text)','EXECUTE') as auth_create,
  has_function_privilege('anon','public.create_sound_room(text,text,text,integer,text[],text)','EXECUTE') as anon_create,
  to_regclass('public.sound_messages') is not null as sound_messages_exists;
select relname, relrowsecurity, relforcerowsecurity
from pg_class
where relname in (
  'sound_rooms','sound_room_members','sound_room_interest_tags','sound_tracks',
  'sound_recommendations','sound_playlist_items','sound_likes','member_music_saves'
)
order by 1;
" | tee "$LOG_DIR/post_verify.txt"

echo "== suite =="
sudo -u postgres psql -v ON_ERROR_STOP=1 -d "$DB" -f "$SUITE" | tee "$LOG_DIR/suite_results.txt"

echo "== sha256 =="
sha256sum "$DRAFT" | tee "$LOG_DIR/sha256.txt"
echo "OK local verify complete for $DB"
