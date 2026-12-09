import { NextResponse } from "next/server";
import {
  chatRateLimitMessage,
  checkAndConsumeChatRate,
} from "@/lib/chat/rate-limit";
import { isNextResponse, requireClubMemberAuth } from "@/lib/clubs/auth";
import { clubErrorJson, mapClubError, mapClubErrorCode } from "@/lib/clubs/errors";
import { rpcSendClubMessage } from "@/lib/clubs/repository";
import { parseClubChatBody, parseClubUuid } from "@/lib/clubs/validate";

type RouteContext = { params: Promise<{ id: string }> };

const NO_STORE = {
  "Cache-Control": "no-store, no-cache, must-revalidate",
  Pragma: "no-cache",
};

/**
 * Phase 8.5.2 — POST club chat via JWT send_club_message RPC.
 * App CHAT_RATE belt + SQL rate limits. Sender attested by auth.uid() in RPC.
 */
export async function POST(request: Request, context: RouteContext) {
  try {
    const { id: rawId } = await context.params;
    const clubId = parseClubUuid(rawId);
    if (typeof clubId !== "string") {
      return NextResponse.json(
        { error: clubId.error, code: clubId.code },
        { status: 400, headers: NO_STORE },
      );
    }

    const auth = await requireClubMemberAuth(request);
    if (isNextResponse(auth)) {
      auth.headers.set("Cache-Control", NO_STORE["Cache-Control"]);
      auth.headers.set("Pragma", NO_STORE.Pragma);
      return auth;
    }

    let rawBody: unknown;
    try {
      rawBody = await request.json();
    } catch {
      return NextResponse.json(
        { error: "잘못된 요청입니다.", code: "club_bad_request" },
        { status: 400, headers: NO_STORE },
      );
    }

    const parsed = parseClubChatBody(rawBody);
    if ("error" in parsed) {
      return NextResponse.json(
        { error: parsed.error, code: parsed.code },
        { status: 400, headers: NO_STORE },
      );
    }

    // App belt (isolate-local); SQL RPC still enforces per-club + cross-club.
    const rate = checkAndConsumeChatRate({
      roomId: `club:${clubId}`,
      sessionId: auth.userId,
      body: parsed.body,
    });
    if (!rate.ok) {
      if (rate.reason === "blank" || rate.reason === "too_long") {
        const code =
          rate.reason === "blank" ? "club_chat_blank" : "club_chat_too_long";
        const mapped = mapClubErrorCode(code);
        return NextResponse.json(clubErrorJson(mapped), {
          status: mapped.status,
          headers: NO_STORE,
        });
      }
      const code =
        rate.reason === "dup"
          ? "club_chat_rate_dup"
          : rate.reason === "repeat"
            ? "club_chat_rate_repeat"
            : "club_chat_rate_burst";
      const mapped = mapClubErrorCode(code);
      const headers: Record<string, string> = { ...NO_STORE };
      if (rate.retryAfterMs != null) {
        headers["Retry-After"] = String(
          Math.max(1, Math.ceil(rate.retryAfterMs / 1000)),
        );
      }
      return NextResponse.json(
        {
          error: mapped.message,
          code: mapped.code,
          reason: rate.reason,
          detail: chatRateLimitMessage(rate.reason),
        },
        { status: mapped.status, headers },
      );
    }

    const result = await rpcSendClubMessage(
      auth.accessToken,
      clubId,
      parsed.body,
    );
    if (!result.ok) {
      return NextResponse.json(clubErrorJson(result.error), {
        status: result.error.status,
        headers: NO_STORE,
      });
    }

    return NextResponse.json(
      { message: result.message },
      { status: 201, headers: NO_STORE },
    );
  } catch (error) {
    console.error(error);
    const mapped = mapClubError(error);
    return NextResponse.json(clubErrorJson(mapped), {
      status: mapped.status,
      headers: NO_STORE,
    });
  }
}
