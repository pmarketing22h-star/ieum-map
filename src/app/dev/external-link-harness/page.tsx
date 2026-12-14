"use client";

/**
 * Phase 4.6.1 R1 — local/Preview browser harness for external-link CTAs.
 * Renders real EventPreview + NaverDirectionsButton with fixture place fields.
 * Not linked from product chrome.
 */

import { EventPreview } from "@/components/map/EventPreview";
import type { IeumEventView } from "@/lib/events/types";

const FIXTURE_EVENT: IeumEventView = {
  id: "harness-event-1",
  title: "Harness Festival (title never for Naver)",
  type: "festival",
  intro: "External link harness — 공식·예매 / 네이버 지도 CTA proof.",
  venue: "서울시청",
  address: "서울특별시 중구 세종대로 110",
  roadAddress: "서울특별시 중구 세종대로 110",
  jibunAddress: null,
  district: "중구",
  lat: 37.5665,
  lng: 126.978,
  coordsValidated: true,
  startAt: "2026-12-09",
  endAt: "2026-12-31",
  hours: "10:00–18:00",
  hoursKnown: true,
  fee: null,
  homepageUrl: "https://example.com/homepage",
  ticketUrl: "https://example.com/ticket",
  imageUrl: null,
  imageLicense: null,
  source: "seoul",
  sourceId: "harness-1",
  updatedAt: "2026-12-09T00:00:00.000Z",
  status: "ongoing",
  relatedRoomId: null,
  interestTags: ["festival"],
  calendarState: "ongoing",
  openNow: "unknown",
  dDay: null,
};

export default function ExternalLinkHarnessPage() {
  return (
    <main
      data-harness="external-link"
      data-map-center="37.5665,126.978"
      data-map-zoom="12"
      data-selected={FIXTURE_EVENT.id}
      style={{
        minHeight: "100vh",
        background:
          "radial-gradient(circle at 20% 20%, #dfe9f5, #f3efe6 55%, #e8f0e4)",
        padding: "24px",
      }}
    >
      <p id="status">map-alive</p>
      <EventPreview event={FIXTURE_EVENT} meta={null} onClose={() => undefined} />
    </main>
  );
}
