# IEUM MAP

Seoul map social rooms for the IEUM fashion brand — map → pixel room → realtime chat.

## Phase 1 (current)

- Next.js App Router + TypeScript + Tailwind
- Full-bleed Seoul map (Kakao Maps if `NEXT_PUBLIC_KAKAO_MAP_APP_KEY` is set, else Leaflet + OSM)
- Sample room markers with preview panel + enter → stub `/room/[id]`

## Run locally

```bash
cd ieum-map
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

## Optional secrets

Copy `.env.example` → `.env.local` and set:

- `NEXT_PUBLIC_KAKAO_MAP_APP_KEY` — Kakao Maps JavaScript key
- (later) `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`
