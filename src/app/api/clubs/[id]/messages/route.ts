import { NextResponse } from "next/server";
import { isNextResponse, requireClubMemberAuth } from "@/lib/clubs/auth";
import { clubErrorJson, mapClubError } from "@/lib/clubs/errors";
import { rpcListClubMessages } from "@/lib/clubs/repository";
import {
  parseClubMessagesQuery,
  parseClubUuid,
} from "@/lib/clubs/validate";

type RouteContext = { params: Promise<{ id: string }> };

const NO_STORE = {
  "Cache-Control": "no-store, no-cache, must-revalidate",
  Pragma: "no-cache",
};

/**
 * Phase 8.5.2 — GET club chat history via JWT list_club_messages RPC.
 * Membership revalidated inside RPC on every call. Poll-first; no cache.
 */
export async function GET(request: Request, context: RouteContext) {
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

    const url = new URL(request.url);
    const query = parseClubMessagesQuery(url);
    const result = await rpcListClubMessages(auth.accessToken, clubId, {
      beforeCreatedAt: query.beforeCreatedAt,
      beforeId: query.beforeId,
      limit: query.limit,
    });
    if (!result.ok) {
      return NextResponse.json(clubErrorJson(result.error), {
        status: result.error.status,
        headers: NO_STORE,
      });
    }

    return NextResponse.json(
      {
        club_id: clubId,
        messages: result.messages,
        limit: result.limit,
      },
      { headers: NO_STORE },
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
