import { hubSubscribeMapOccupancy } from "@/lib/realtime/hub";

/**
 * Phase 3 SSE fallback — map-wide active room counts from the in-memory hub.
 * Only rooms with real presence ≥ 1. No mock occupantCount.
 */
export async function GET(request: Request) {
  let unsubscribe = () => {};
  const stream = new ReadableStream({
    start(controller) {
      const encoder = new TextEncoder();
      const push = (counts: Record<string, number>) => {
        try {
          controller.enqueue(
            encoder.encode(
              `data: ${JSON.stringify({ type: "occupancy", counts })}\n\n`,
            ),
          );
        } catch {
          // stream closed
        }
      };
      unsubscribe = hubSubscribeMapOccupancy(push);
      // Keepalive comments so proxies don't idle-close.
      const beat = setInterval(() => {
        try {
          controller.enqueue(encoder.encode(`: keepalive\n\n`));
        } catch {
          clearInterval(beat);
        }
      }, 15_000);
      request.signal.addEventListener("abort", () => {
        clearInterval(beat);
        unsubscribe();
        try {
          controller.close();
        } catch {
          // ignore
        }
      });
    },
    cancel() {
      unsubscribe();
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
    },
  });
}
