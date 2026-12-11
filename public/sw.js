/* Phase 10 — I:EUM network-only service worker.
 *
 * Security rules:
 * - NEVER cache auth, PII, chat, or dynamic API responses.
 * - No Cache Storage for app shell / HTML / JS — always hit the network so
 *   Preview redeploys cannot leave classmates on a stale build.
 * - On activate, delete any leftover caches from earlier experiments.
 */
const SW_VERSION = "ieum-pwa-v1-network-only";

self.addEventListener("install", (event) => {
  self.skipWaiting();
  event.waitUntil(Promise.resolve());
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(keys.map((key) => caches.delete(key)));
      await self.clients.claim();
      // eslint-disable-next-line no-console
      console.info("[ieum-sw]", SW_VERSION, "active; caches cleared");
    })(),
  );
});

/* Intentionally no `fetch` handler — browser uses network for every request. */
