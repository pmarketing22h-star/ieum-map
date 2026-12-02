# IEUM MAP

Seoul map social rooms for the IEUM fashion brand — map → pixel room → realtime chat.

## Phase 4 (current)

- Phaser pixel room with **live movement sync** (SSE hub by default; Supabase Realtime when keys set)
- Presence count updates on join/leave; nickname labels; per-tab `sessionId`
- Map → create → enter room flow from earlier phases; chat dock still a stub

### Test two clients

1. `npm run dev` → open `/room/hongdae-wave` in two browser profiles (or two Playwright contexts).
2. Join with different nicknames — header should show `접속 2명 · SSE`.
3. Move with WASD in one window; the other should see the avatar move.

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
- `NEXT_PUBLIC_SUPABASE_URL` + `NEXT_PUBLIC_SUPABASE_ANON_KEY` — shared DB persistence (run `supabase/migrations/001_rooms.sql`)
