import { connection } from "next/server";
import { NextResponse } from "next/server";
import { listCachedEvents } from "@/lib/events/cache";

/**
 * GET /api/events — multi-source event snapshot (TourAPI + Seoul, server cache).
 * Missing keys → empty or partial list; map/chat otherwise healthy.
 * Always returns map-visible events (validated coords, not ended/cancelled).
 * `connection()` keeps this dynamic so Preview env keys are read at runtime
 * (not baked empty at build).
 */
export async function GET() {
  await connection();
  try {
    const payload = await listCachedEvents({ mapOnly: true });

    const headers = new Headers({
      "Content-Type": "application/json; charset=utf-8",
      // Edge/browser cache so serverless instances are not hit every pan.
      "Cache-Control": payload.meta.configured
        ? "public, s-maxage=3600, stale-while-revalidate=7200"
        : "public, s-maxage=60, stale-while-revalidate=300",
    });

    return NextResponse.json(payload, { status: 200, headers });
  } catch (error) {
    console.error(
      "[ieum-events] GET /api/events failed:",
      error instanceof Error ? error.message : error,
    );
    return NextResponse.json(
      {
        events: [],
        meta: {
          lastUpdatedAt: null,
          stale: true,
          configured: false,
          source: "none",
          sources: { tourapi: false, seoul: false },
          callCount: 0,
          callCounts: { tourapi: 0, seoul: 0 },
          message: "Events temporarily unavailable",
        },
      },
      {
        status: 200,
        headers: {
          "Cache-Control": "public, s-maxage=30, stale-while-revalidate=60",
        },
      },
    );
  }
}
