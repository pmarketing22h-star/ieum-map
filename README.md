# IEUM MAP

Seoul map social rooms for the IEUM fashion brand — map → pixel room → realtime chat.

## Phase 5 / MVP (current)

- Map → create room → pixel room → **live move + chat** (SSE by default; Supabase when keys set)
- Chat dock: send/receive with nickname; recent history on join; trim + 160-char cap

### Test two clients

1. `npm run dev` → open the same `/room/[id]` in two browser profiles.
2. Header shows `접속 2명 · SSE`; WASD syncs; type in the bottom chat — both sides see messages.

## Run locally

```bash
cd ieum-map
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000). Click **+ 방 만들기**, tap the map, fill the form, submit.

## Optional secrets

Copy `.env.example` → `.env.local` and set:

- `NEXT_PUBLIC_KAKAO_MAP_APP_KEY` — Kakao Maps JavaScript key
- `KAKAO_REST_API_KEY` — optional server-only Kakao Local key for place search (otherwise Nominatim via `/api/geo/search`)
- `NEXT_PUBLIC_SUPABASE_URL` + `NEXT_PUBLIC_SUPABASE_ANON_KEY` (or `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`) — shared DB persistence (run `supabase/migrations/001_rooms.sql` … `003_grants.sql`)

## Map GPS + place search

- **현재 위치**: map chrome GPS button → browser geolocation → blue pulse marker + pan (does not overwrite create-room draft)
- **주소/장소 검색**: chrome search field → server proxy `/api/geo/search` (Nominatim by default; Kakao Local when `KAKAO_REST_API_KEY` is set). Client debounce ≥1s; server rate-limits + identifying User-Agent.
