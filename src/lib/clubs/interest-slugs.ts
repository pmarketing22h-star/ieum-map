/**
 * Club create allowlist — mirrors INTEREST_CATALOG slugs (src/lib/auth/interests.ts).
 * Kept local so validate/smoke do not pull the Auth Supabase client.
 */
export const CLUB_INTEREST_SLUGS = [
  "cafe",
  "dessert",
  "food",
  "exhibition",
  "music",
  "performance",
  "festival",
  "popup_store",
  "fashion",
  "photo",
  "running",
  "bike",
  "hiking",
  "fitness",
  "travel",
  "walk",
  "movie",
  "reading",
  "game",
  "pet",
  "craft",
  "nature",
  "tech",
  "social",
] as const;

export const CATALOG_SLUGS_EXPORT = new Set<string>(CLUB_INTEREST_SLUGS);

export function normalizeInterestSlugs(slugs: string[]): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const raw of slugs) {
    const s = raw.trim();
    if (!s || seen.has(s)) continue;
    if (!CATALOG_SLUGS_EXPORT.has(s)) continue;
    seen.add(s);
    out.push(s);
  }
  return out;
}
