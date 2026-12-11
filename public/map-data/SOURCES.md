# Korea POI coordinate sources (Phase 2.6 nationwide)

## Files

- `korea-poi.geojson` — combined FeatureCollection (MapLibre primary)
- `korea-poi.manifest.json` — regional index (capacity hint ≥500; future viewport load)
- `korea-poi/*.geojson` — regional splits (seoul, gyeonggi-incheon, …)
- `seoul-poi.geojson` — **deprecated** alias kept for older bookmarks; prefer `korea-poi.geojson`

## Licenses

- **Coordinates** approximate WGS84 from:
  - [OpenStreetMap](https://www.openstreetmap.org/copyright) — **ODbL**
  - [Wikidata](https://www.wikidata.org/) — generally **CC0**
- **Sprites** in `src/lib/map/poi-sprites.ts` are original IEUM canvas pixel art (repo license).
- Reference cozy pixel art in the Project store is aesthetic only — not map geography.

## Attribution

© OpenStreetMap contributors; Wikidata. Map tiles: OpenFreeMap / OpenMapTiles / OpenStreetMap.
