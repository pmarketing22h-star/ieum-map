"use client";

import { IeumAppNav } from "@/components/nav/IeumAppNav";

/**
 * Phase 6.3 / 7.7 — FOR YOU chrome with shared I:EUM nav (return HOME).
 */
export function ForYouHeader() {
  return (
    <header className="for-you-header for-you-header--nav">
      <IeumAppNav active="for-you" variant="page" />
      <div className="for-you-header__title-wrap">
        <h1 className="for-you-header__title">FOR YOU</h1>
        <p className="for-you-header__tagline">나만의 취향 추천</p>
      </div>
    </header>
  );
}
