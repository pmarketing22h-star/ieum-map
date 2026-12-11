"use client";

import { IeumAppNav } from "@/components/nav/IeumAppNav";

/**
 * Phase 7.7 — MY ROOM uses shared I:EUM nav (HOME return via logo / HOME).
 */
export function MyRoomHeader(_props?: { mapHref?: string }) {
  return (
    <header className="my-room-header my-room-header--nav">
      <IeumAppNav active="my" variant="page" />
      <div className="my-room-header__title-wrap">
        <h1 className="my-room-header__title">MY ROOM</h1>
        <p className="my-room-header__tagline">나의 작은 픽셀 방</p>
      </div>
    </header>
  );
}
