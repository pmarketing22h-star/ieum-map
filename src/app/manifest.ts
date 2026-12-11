import type { MetadataRoute } from "next";

/**
 * Phase 10 — I:EUM installable PWA manifest.
 * Relative start_url/scope so Preview share hosts stay correct (never hardcode
 * Vercel deployment URLs or share tokens).
 */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "I:EUM",
    short_name: "I:EUM",
    description:
      "취향이 닿는 곳, 인연이 시작되는 곳. 장소·취향·사람이 이어지는 I:EUM.",
    start_url: "/",
    scope: "/",
    id: "/",
    display: "standalone",
    orientation: "portrait-primary",
    background_color: "#fff8ea",
    theme_color: "#1f5c3a",
    lang: "ko",
    dir: "ltr",
    categories: ["social", "lifestyle", "navigation"],
    icons: [
      {
        src: "/icons/icon-192.png",
        sizes: "192x192",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icons/icon-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icons/icon-192-maskable.png",
        sizes: "192x192",
        type: "image/png",
        purpose: "maskable",
      },
      {
        src: "/icons/icon-512-maskable.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
  };
}
