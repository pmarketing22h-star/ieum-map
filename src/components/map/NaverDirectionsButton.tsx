"use client";

import type {
  MouseEvent,
  PointerEvent as ReactPointerEvent,
} from "react";
import {
  buildNaverDirectionsUrls,
  detectNaverClientKind,
  naverDirectionsButtonLabel,
  openNaverDirections,
  resolveNaverDestination,
  type NaverPlaceInput,
  type NaverRouteMode,
} from "@/lib/map/naver-directions";

interface NaverDirectionsButtonProps extends NaverPlaceInput {
  /** Default public transit per Phase 4.5. */
  mode?: NaverRouteMode;
  className?: string;
}

/**
 * Shared Naver directions CTA — events, landmarks, future reuse.
 * Hidden when coords invalid or place text insufficient (never event-title search).
 * Never used for private rooms.
 */
export function NaverDirectionsButton({
  lat,
  lng,
  title,
  venue,
  address,
  roadAddress,
  jibunAddress,
  district,
  placeName,
  mode = "public",
  className,
}: NaverDirectionsButtonProps) {
  const resolved = resolveNaverDestination({
    lat,
    lng,
    title,
    venue,
    address,
    roadAddress,
    jibunAddress,
    district,
    placeName,
  });
  if (!resolved) return null;
  const dest = resolved;

  const urls = buildNaverDirectionsUrls(dest, mode);
  if (!urls) return null;

  const kind = detectNaverClientKind();
  const label = naverDirectionsButtonLabel(kind);
  // Always expose http(s) href for native new-tab progressive enhancement.
  // Mobile click handler may preventDefault and try nmap:// without leaving MAP.
  const href = urls.pcSearchUrl;

  function handlePointerDown(event: ReactPointerEvent<HTMLAnchorElement>) {
    event.stopPropagation();
  }

  function handleClick(event: MouseEvent<HTMLAnchorElement>) {
    // Keep MapLibre/Leaflet from eating the gesture.
    event.stopPropagation();
    if (
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey ||
      event.button !== 0
    ) {
      return;
    }

    // Desktop http(s): native <a target="_blank"> only — no preventDefault,
    // no window.open / synthetic re-open (avoids duplicate MAP navigation).
    if (kind === "desktop") {
      return;
    }

    // Mobile: separate app-scheme path; keep MAP tab URL (no location.assign).
    event.preventDefault();
    openNaverDirections(dest, mode);
  }

  return (
    <a
      className={
        className
          ? `naver-directions-btn ${className}`
          : "naver-directions-btn"
      }
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      onPointerDown={handlePointerDown}
      onClick={handleClick}
      aria-label={label}
      data-naver-query-source={dest.querySource ?? undefined}
    >
      <span className="naver-directions-btn__icon" aria-hidden>
        <NaverMapGlyph />
      </span>
      <span className="naver-directions-btn__label">{label}</span>
    </a>
  );
}

function NaverMapGlyph() {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 16 16"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
    >
      <rect x="1" y="1" width="14" height="14" rx="3" fill="#03C75A" />
      <path
        d="M8 3.2c-1.9 0-3.4 1.45-3.4 3.25 0 2.35 3.4 6.35 3.4 6.35s3.4-4 3.4-6.35C11.4 4.65 9.9 3.2 8 3.2Zm0 4.45a1.2 1.2 0 1 1 0-2.4 1.2 1.2 0 0 1 0 2.4Z"
        fill="#fff"
      />
    </svg>
  );
}
