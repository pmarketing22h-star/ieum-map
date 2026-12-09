"use client";

import Link from "next/link";

interface MyRoomHeaderProps {
  mapHref?: string;
}

export function MyRoomHeader({ mapHref = "/map" }: MyRoomHeaderProps) {
  return (
    <header className="my-room-header">
      <Link href={mapHref} className="my-room-header__back">
        ← 지도로
      </Link>
      <div className="my-room-header__brand">
        <span className="my-room-header__mark" aria-hidden>
          ▣
        </span>
        <div>
          <p className="my-room-header__logo">IEUM MAP</p>
          <p className="my-room-header__tag">PIXEL ROOM · cream &amp; sage</p>
        </div>
      </div>
      <div className="my-room-header__title-wrap">
        <h1 className="my-room-header__title">MY ROOM</h1>
        <p className="my-room-header__tagline">나의 작은 픽셀 방</p>
      </div>
    </header>
  );
}
