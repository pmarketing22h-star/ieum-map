import {
  chatRateLimitMessage,
  checkAndConsumeChatRate,
} from "@/lib/chat/rate-limit";
import type { AvatarId } from "@/lib/guest/identity";
import { AVATAR_OPTIONS } from "@/lib/guest/identity";
import {
  hubChat,
  hubHeartbeat,
  hubJoin,
  hubLeave,
  hubMove,
  hubSubscribe,
} from "@/lib/realtime/hub";
import type { Facing } from "@/lib/realtime/types";

interface RouteContext {
  params: Promise<{ id: string }>;
}

function isAvatarId(value: unknown): value is AvatarId {
  return (
    typeof value === "string" &&
    AVATAR_OPTIONS.some((option) => option.id === value)
  );
}

function isFacing(value: unknown): value is Facing {
  return value === 1 || value === -1;
}

/** SSE stream for room presence / movement. */
export async function GET(request: Request, context: RouteContext) {
  const { id: roomId } = await context.params;
  const url = new URL(request.url);
  const sessionId = url.searchParams.get("sessionId")?.trim();
  const nickname = url.searchParams.get("nickname")?.trim() || "게스트";
  const avatarId = url.searchParams.get("avatarId");
  // Phase 5.5.4 B1 — query userId / avatarJson are client-claimed, not attested.
  // Do not store as member identity on the hub (peers treat remotes as guest).
  // Member stamp returns in B2 (server JWT) / B3 (join ticket).
  const x = Number(url.searchParams.get("x") ?? 320);
  const y = Number(url.searchParams.get("y") ?? 240);
  const facingRaw = Number(url.searchParams.get("facing") ?? 1);

  if (!sessionId || !isAvatarId(avatarId) || !isFacing(facingRaw)) {
    return new Response("Missing session identity", { status: 400 });
  }

  hubJoin({
    roomId,
    sessionId,
    nickname: nickname.slice(0, 16),
    avatarId,
    userId: null,
    avatar: null,
    x: Number.isFinite(x) ? x : 320,
    y: Number.isFinite(y) ? y : 240,
    facing: facingRaw,
  });

  let unsubscribe = () => {};
  const stream = new ReadableStream({
    start(controller) {
      const encoder = new TextEncoder();
      const push = (chunk: string) => {
        try {
          controller.enqueue(encoder.encode(chunk));
        } catch {
          // stream closed
        }
      };
      push(`event: ready\ndata: ok\n\n`);
      unsubscribe = hubSubscribe(roomId, sessionId, push);
    },
    cancel() {
      unsubscribe();
      hubLeave(roomId, sessionId);
    },
  });

  request.signal.addEventListener("abort", () => {
    unsubscribe();
    hubLeave(roomId, sessionId);
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
    },
  });
}

/** Client → hub movement / heartbeat / explicit leave. */
export async function POST(request: Request, context: RouteContext) {
  const { id: roomId } = await context.params;
  let body: Record<string, unknown>;
  try {
    const contentType = request.headers.get("content-type") ?? "";
    if (contentType.includes("application/json")) {
      body = (await request.json()) as Record<string, unknown>;
    } else {
      // sendBeacon may post as text/plain Blob
      body = JSON.parse(await request.text()) as Record<string, unknown>;
    }
  } catch {
    return Response.json({ error: "invalid json" }, { status: 400 });
  }

  const sessionId =
    typeof body.sessionId === "string" ? body.sessionId.trim() : "";
  if (!sessionId) {
    return Response.json({ error: "sessionId required" }, { status: 400 });
  }

  const action = typeof body.action === "string" ? body.action : "";

  if (action === "move") {
    const x = Number(body.x);
    const y = Number(body.y);
    const facing = body.facing;
    if (!Number.isFinite(x) || !Number.isFinite(y) || !isFacing(facing)) {
      return Response.json({ error: "bad pose" }, { status: 400 });
    }
    const peer = hubMove({ roomId, sessionId, x, y, facing });
    if (!peer) return Response.json({ error: "not joined" }, { status: 404 });
    return Response.json({ ok: true });
  }

  if (action === "heartbeat") {
    hubHeartbeat(roomId, sessionId);
    return Response.json({ ok: true });
  }

  if (action === "leave") {
    hubLeave(roomId, sessionId);
    return Response.json({ ok: true });
  }

  if (action === "chat") {
    // Legacy SSE path — prefer POST /api/rooms/:id/chat (B2).
    // Keep guest hub chat; apply same anti-spam; never stamp member identity.
    const text = typeof body.body === "string" ? body.body : "";
    const rate = checkAndConsumeChatRate({ roomId, sessionId, body: text });
    if (!rate.ok) {
      if (rate.reason === "blank" || rate.reason === "too_long") {
        return Response.json(
          { error: chatRateLimitMessage(rate.reason) },
          { status: 400 },
        );
      }
      return Response.json(
        { error: chatRateLimitMessage(rate.reason), reason: rate.reason },
        { status: 429 },
      );
    }
    const message = hubChat({ roomId, sessionId, body: text });
    if (!message) {
      return Response.json({ error: "invalid chat" }, { status: 400 });
    }
    return Response.json({ ok: true, message });
  }

  return Response.json({ error: "unknown action" }, { status: 400 });
}
