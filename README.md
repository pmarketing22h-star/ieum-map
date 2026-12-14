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
- `NEXT_PUBLIC_SUPABASE_URL` + `NEXT_PUBLIC_SUPABASE_ANON_KEY` (or `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`) — shared DB persistence (run `supabase/migrations/001_rooms.sql` … `005_room_host_token.sql`)
- `SUPABASE_SERVICE_ROLE_KEY` — **server-only** (never `NEXT_PUBLIC_*`). Needed for host room delete (`DELETE /api/rooms/[id]`).

### Room cover photos (optional)

1. Apply `supabase/migrations/004_room_cover.sql` (`rooms.cover_url` nullable text).
2. Create public Storage bucket **`room-covers`** and policies documented in that migration (anon insert under `draft/`, public read).
3. Create flow: optional cover → client compress (≤500KB, long edge ≤1280) → upload to Storage → `POST /api/rooms` with `coverUrl` (no UPDATE grant).
4. Without Supabase env, create still works; cover picker is hidden and preview uses the wave placeholder (sample rooms may use `/covers/*.svg`).

### Host room delete (optional)

1. Apply `supabase/migrations/005_room_host_token.sql` (`rooms.host_token_hash`).
2. Set `SUPABASE_SERVICE_ROLE_KEY` on the server (Vercel env). Do **not** grant anon DELETE.
3. Create returns `{ room, hostToken }` once; the creator browser stores the plaintext token in `localStorage`.
4. Host can delete from room header / map preview; wrong/missing token → 401/403. Legacy rooms without hash cannot be deleted.

## Map GPS + place search

- **현재 위치**: map chrome GPS button → browser geolocation → blue pulse marker + pan (does not overwrite create-room draft)
- **주소/장소 검색**: chrome search field → server proxy `/api/geo/search` (Nominatim by default; Kakao Local when `KAKAO_REST_API_KEY` is set). Client debounce ≥1s; server rate-limits + identifying User-Agent.
