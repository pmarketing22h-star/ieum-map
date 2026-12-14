/**
 * Phase 5.5.4 B2 — client helper for server-verified chat write API.
 */

import type { ChatMessage, PublishChatResult } from "@/lib/realtime/types";
import { getSupabaseAuthClient } from "@/lib/supabase/auth-client";
import { hasSupabaseEnv } from "@/lib/supabase/client";

async function readAccessToken(wantMember: boolean): Promise<string | null> {
  if (!wantMember || !hasSupabaseEnv()) return null;
  try {
    const { data } = await getSupabaseAuthClient().auth.getSession();
    return data.session?.access_token ?? null;
  } catch {
    return null;
  }
}

/**
 * POST /api/rooms/:id/chat — server mints id/sender; bad JWT → 401.
 */
export async function postRoomChat(input: {
  roomId: string;
  sessionId: string;
  body: string;
  /** Guest nick only; ignored for members server-side. */
  nickname?: string;
  /** When true, attach Bearer from Auth session. */
  asMember?: boolean;
}): Promise<PublishChatResult> {
  const accessToken = await readAccessToken(Boolean(input.asMember));
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  if (accessToken) {
    headers.Authorization = `Bearer ${accessToken}`;
  }

  let res: Response;
  try {
    res = await fetch(
      `/api/rooms/${encodeURIComponent(input.roomId)}/chat`,
      {
        method: "POST",
        headers,
        body: JSON.stringify({
          sessionId: input.sessionId,
          body: input.body,
          nickname: input.nickname,
          // Never send client userId / verified / avatar / id
        }),
      },
    );
  } catch {
    return {
      ok: false,
      error: "네트워크 오류로 메시지를 보내지 못했습니다.",
      status: 0,
    };
  }

  const data = (await res.json().catch(() => ({}))) as {
    message?: ChatMessage;
    error?: string;
  };

  if (res.status === 401) {
    return {
      ok: false,
      status: 401,
      error:
        data.error ??
        "로그인이 만료되었거나 유효하지 않습니다. 다시 로그인해 주세요.",
    };
  }

  if (res.status === 429) {
    return {
      ok: false,
      status: 429,
      error: data.error ?? "채팅이 너무 빨라요. 잠시만 기다려 주세요.",
    };
  }

  if (!res.ok || !data.message?.id) {
    return {
      ok: false,
      status: res.status,
      error: data.error ?? "메시지를 보내지 못했습니다.",
    };
  }

  // Trust only the API JSON — mark server provenance locally.
  const message: ChatMessage = {
    ...data.message,
    serverVerified: true,
    trustSource: "server",
    displayTier:
      data.message.displayTier === "member" ? "member" : "guest",
  };

  return { ok: true, message };
}
