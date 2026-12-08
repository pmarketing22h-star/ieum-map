import { NextResponse } from "next/server";
import {
  chatRateLimitMessage,
  checkAndConsumeChatRate,
} from "@/lib/chat/rate-limit";
import {
  fetchServerChatProfile,
  mintServerChatMessage,
  persistServerChatMessage,
  toOpenChatFanout,
} from "@/lib/chat/server-message";
import { resolveRequestAuth } from "@/lib/auth/verify-request-user";
import { hubPublishChatFanout } from "@/lib/realtime/hub";
import { getRoom } from "@/lib/rooms/repository";
import { hasSupabaseEnv } from "@/lib/supabase/client";

interface RouteContext {
  params: Promise<{ id: string }>;
}

/**
 * Phase 5.5.4 B2 — server-verified chat write.
 *
 * - Bad/expired JWT → 401 (never silent guest)
 * - Member: stamp auth.uid + profiles nick/avatar_json; ignore client UUID/nick/verified
 * - Guest (no Bearer): nick from body allowlist only
 * - Rate limits → 429
 * - Does NOT revoke direct PostgREST INSERT (C7 residual until optional 010)
 */
export async function POST(request: Request, context: RouteContext) {
  const { id: roomIdRaw } = await context.params;
  const roomId = roomIdRaw?.trim();
  if (!roomId) {
    return NextResponse.json({ error: "방이 없습니다." }, { status: 400 });
  }

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "잘못된 요청입니다." }, { status: 400 });
  }

  const sessionId =
    typeof body.sessionId === "string" ? body.sessionId.trim() : "";
  if (!sessionId || sessionId.length > 80) {
    return NextResponse.json(
      { error: "세션이 필요합니다." },
      { status: 400 },
    );
  }

  const text = typeof body.body === "string" ? body.body : "";
  // Ignore client: userId, verified, serverVerified, avatar, id, displayTier
  const guestNickname =
    typeof body.nickname === "string" ? body.nickname : null;

  const room = await getRoom(roomId);
  if (!room) {
    return NextResponse.json(
      { error: "방을 찾을 수 없습니다." },
      { status: 404 },
    );
  }

  const auth = await resolveRequestAuth(request);
  if (auth.status === "invalid") {
    return NextResponse.json(
      {
        error:
          "로그인이 만료되었거나 유효하지 않습니다. 다시 로그인해 주세요.",
      },
      { status: 401 },
    );
  }

  const rate = checkAndConsumeChatRate({
    roomId,
    sessionId,
    body: text,
  });
  if (!rate.ok) {
    if (rate.reason === "blank" || rate.reason === "too_long") {
      return NextResponse.json(
        { error: chatRateLimitMessage(rate.reason) },
        { status: 400 },
      );
    }
    const headers: Record<string, string> = {};
    if (rate.retryAfterMs != null) {
      headers["Retry-After"] = String(
        Math.max(1, Math.ceil(rate.retryAfterMs / 1000)),
      );
    }
    return NextResponse.json(
      { error: chatRateLimitMessage(rate.reason), reason: rate.reason },
      { status: 429, headers },
    );
  }

  let memberUserId: string | null = null;
  let memberProfile = null;
  if (auth.status === "member") {
    memberUserId = auth.userId;
    memberProfile = await fetchServerChatProfile(auth.userId);
  }

  const minted = mintServerChatMessage({
    roomId,
    sessionId,
    guestNickname: memberUserId ? null : guestNickname,
    body: text,
    memberUserId,
    memberProfile,
  });
  if (!minted) {
    return NextResponse.json(
      { error: "메시지를 입력해 주세요." },
      { status: 400 },
    );
  }

  try {
    let stored = minted;
    if (hasSupabaseEnv()) {
      // B2.2 A — service_role only; fail closed (no anon INSERT fallback).
      stored = await persistServerChatMessage(roomId, minted);
    }

    // SSE / same-isolate peers: fan out open (stripped) copy only.
    hubPublishChatFanout(roomId, toOpenChatFanout(stored));

    return NextResponse.json({ message: stored }, { status: 201 });
  } catch (error) {
    console.error(error);
    const detail = error instanceof Error ? error.message : "";
    if (detail.includes("SUPABASE_SERVICE_ROLE_KEY") || detail.includes("anon INSERT")) {
      return NextResponse.json(
        {
          error:
            "채팅 저장을 잠시 사용할 수 없습니다. 잠시 후 다시 시도해 주세요.",
        },
        { status: 503 },
      );
    }
    return NextResponse.json(
      { error: "메시지를 보내지 못했습니다. 잠시 후 다시 시도해 주세요." },
      { status: 500 },
    );
  }
}
