# IEUM MAP

Seoul map social rooms for the IEUM fashion brand — map → pixel room → realtime chat.

## Phase 2 (current)

- Full-bleed Seoul map (Kakao if key set, else Leaflet + OSM)
- Create room: name, category, topic, intro, click map for position
- Persist via Supabase when URL+anon key exist; otherwise `data/rooms.json` through `/api/rooms`
- Preview panel + stub `/room/[id]`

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
