import { NextResponse } from "next/server";
import { getCachedEventDetail } from "@/lib/events/cache";

interface RouteContext {
  params: Promise<{ id: string }>;
}

/**
 * GET /api/events/[id] — list hit + optional TourAPI detailCommon2/detailIntro2.
 * Id may be URL-encoded `tourapi%3A123` or raw `tourapi:123`.
 */
export async function GET(_request: Request, context: RouteContext) {
  try {
    // params is enough — avoid request.url during any static probing.
    const { id: raw } = await context.params;
    const id = decodeURIComponent(raw ?? "").trim();
    if (!id || id.length > 120) {
      return NextResponse.json(
        {
          event: null,
          meta: {
            lastUpdatedAt: null,
            stale: false,
            configured: false,
            source: "none",
            callCount: 0,
            message: "Invalid event id",
          },
        },
        { status: 400 },
      );
    }

    const payload = await getCachedEventDetail(id);
    return NextResponse.json(payload, {
      status: 200,
      headers: {
        "Cache-Control": "public, s-maxage=1800, stale-while-revalidate=3600",
      },
    });
  } catch (error) {
    console.error(
      "[ieum-events] GET /api/events/[id] failed:",
      error instanceof Error ? error.message : error,
    );
    return NextResponse.json(
      {
        event: null,
        meta: {
          lastUpdatedAt: null,
          stale: true,
          configured: false,
          source: "none",
          callCount: 0,
          message: "Event detail unavailable",
        },
      },
      { status: 200 },
    );
  }
}
