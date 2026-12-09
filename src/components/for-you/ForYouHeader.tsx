"use client";

import Link from "next/link";

/**
 * Phase 6.3 — FOR YOU chrome. MAP ↔ FOR YOU nav; MY ROOM edit link nearby.
 */
export function ForYouHeader() {
  return (
    <header className="for-you-header">
      <Link href="/map" className="for-you-header__map">
        ← MAP
      </Link>
      <div className="for-you-header__brand">
        <span className="for-you-header__mark" aria-hidden>
          ✦
        </span>
        <div>
          <p className="for-you-header__logo">IEUM MAP</p>
          <p className="for-you-header__tag">PIXEL · cream &amp; sage · lavender</p>
        </div>
      </div>
      <div className="for-you-header__title-wrap">
        <h1 className="for-you-header__title">FOR YOU</h1>
        <p className="for-you-header__tagline">나만의 취향 추천</p>
      </div>
    </header>
  );
}
