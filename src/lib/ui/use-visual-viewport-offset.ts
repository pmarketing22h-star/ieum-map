"use client";

import { useEffect } from "react";

const CSS_VAR = "--ieum-vv-keyboard-offset";

/**
 * Phase 9.1 — track iOS/Android visualViewport shrink so sticky composers
 * can lift above the on-screen keyboard. Writes a CSS custom property on
 * `:root`. Desktop / unsupported browsers leave the offset at 0.
 */
export function useVisualViewportOffset(): void {
  useEffect(() => {
    const root = document.documentElement;
    const vv = window.visualViewport;

    function apply(offsetPx: number) {
      const next = Math.max(0, Math.round(offsetPx));
      root.style.setProperty(CSS_VAR, `${next}px`);
    }

    if (!vv) {
      apply(0);
      return;
    }

    function sync() {
      if (!vv) {
        apply(0);
        return;
      }
      // Layout viewport height minus visible visual viewport → keyboard chrome.
      const obscured = Math.max(
        0,
        window.innerHeight - vv.height - vv.offsetTop,
      );
      apply(obscured);
    }

    sync();
    vv.addEventListener("resize", sync);
    vv.addEventListener("scroll", sync);
    window.addEventListener("resize", sync);
    return () => {
      vv.removeEventListener("resize", sync);
      vv.removeEventListener("scroll", sync);
      window.removeEventListener("resize", sync);
      root.style.removeProperty(CSS_VAR);
    };
  }, []);
}
