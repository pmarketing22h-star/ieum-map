import { NextResponse } from "next/server";
import { isNextResponse, requireClubMemberAuth } from "@/lib/clubs/auth";
import { clubErrorJson, mapClubError } from "@/lib/clubs/errors";
import {
  fetchClubJoinMode,
  rpcJoinOpen,
  rpcRequestJoin,
} from "@/lib/clubs/repository";
import { parseClubUuid, parseJoinBody } from "@/lib/clubs/validate";

type RouteContext = { params: Promise<{ id: string }> };

export async function POST(request: Request, context: RouteContext) {
  try {
    const { id: rawId } = await context.params;
    const clubId = parseClubUuid(rawId);
    if (typeof clubId !== "string") {
      return NextResponse.json(
        { error: clubId.error, code: clubId.code },
        { status: 400 },
      );
    }

    const auth = await requireClubMemberAuth(request);
    if (isNextResponse(auth)) return auth;

    let body: unknown = null;
    const contentType = request.headers.get("content-type") || "";
    if (contentType.includes("application/json")) {
      try {
        body = await request.json();
      } catch {
        return NextResponse.json(
          { error: "잘못된 요청입니다.", code: "club_bad_request" },
          { status: 400 },
        );
      }
    }

    const joinBody = parseJoinBody(body);
    if ("error" in joinBody) {
      return NextResponse.json(
        { error: joinBody.error, code: joinBody.code },
        { status: 400 },
      );
    }

    const meta = await fetchClubJoinMode(auth.accessToken, clubId);
    if (!meta.ok) {
      return NextResponse.json(clubErrorJson(meta.error), {
        status: meta.error.status,
      });
    }
    if (meta.status !== "active") {
      const mapped = mapClubError({ message: "club_not_active" });
      return NextResponse.json(clubErrorJson(mapped), { status: mapped.status });
    }

    if (meta.join_mode === "open") {
      const result = await rpcJoinOpen(auth.accessToken, clubId);
      if (!result.ok) {
        return NextResponse.json(clubErrorJson(result.error), {
          status: result.error.status,
        });
      }
      return NextResponse.json({ join: result.data });
    }

    if (meta.join_mode === "approval") {
      const result = await rpcRequestJoin(
        auth.accessToken,
        clubId,
        joinBody.message,
      );
      if (!result.ok) {
        return NextResponse.json(clubErrorJson(result.error), {
          status: result.error.status,
        });
      }
      return NextResponse.json({ request: result.data }, { status: 201 });
    }

    const mapped = mapClubError({ message: "club_not_active" });
    return NextResponse.json(clubErrorJson(mapped), { status: mapped.status });
  } catch (error) {
    console.error(error);
    const mapped = mapClubError(error);
    return NextResponse.json(clubErrorJson(mapped), { status: mapped.status });
  }
}
