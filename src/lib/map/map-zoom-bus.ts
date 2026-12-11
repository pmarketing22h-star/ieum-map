/**
 * Phase 10.1.1 — mobile FAB zoom buttons talk to the active map engine
 * (MapLibre / Leaflet) without lifting map refs through MapChrome.
 */

type ZoomHandler = (delta: number) => void;

let handler: ZoomHandler | null = null;

export function registerMapZoomHandler(next: ZoomHandler): () => void {
  handler = next;
  return () => {
    if (handler === next) handler = null;
  };
}

export function requestMapZoom(delta: number): void {
  handler?.(delta);
}
