import { NextResponse } from "next/server";
import { isNextResponse, requireClubMemberAuth } from "@/lib/clubs/auth";
import { clubErrorJson, mapClubError } from "@/lib/clubs/errors";
import { rpcResolveJoinRequest } from "@/lib/clubs/repository";
import { parseClubUuid, parseResolveBody } from "@/lib/clubs/validate";

type RouteContext = { params: Promise<{ id: string; rid: string }> };

export async function POST(request: Request, context: RouteContext) {
  try {
    const { id: rawId, rid: rawRid } = await context.params;
    const clubId = parseClubUuid(rawId);
    if (typeof clubId !== "string") {
      return NextResponse.json(
        { error: clubId.error, code: clubId.code },
        { status: 400 },
      );
    }
    const requestId = parseClubUuid(rawRid, "가입 신청");
    if (typeof requestId !== "string") {
      return NextResponse.json(
        { error: requestId.error, code: requestId.code },
        { status: 400 },
      );
    }

    const auth = await requireClubMemberAuth(request);
    if (isNextResponse(auth)) return auth;

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json(
        { error: "잘못된 요청입니다.", code: "club_bad_request" },
        { status: 400 },
      );
    }

    const parsed = parseResolveBody(body);
    if ("error" in parsed) {
      return NextResponse.json(
        { error: parsed.error, code: parsed.code },
        { status: 400 },
      );
    }

    // clubId is path-validated for URL shape; RPC revalidates request ownership/club.
    void clubId;

    const result = await rpcResolveJoinRequest(
      auth.accessToken,
      requestId,
      parsed.approve,
    );
    if (!result.ok) {
      return NextResponse.json(clubErrorJson(result.error), {
        status: result.error.status,
      });
    }
    return NextResponse.json({ resolve: result.data });
  } catch (error) {
    console.error(error);
    const mapped = mapClubError(error);
    return NextResponse.json(clubErrorJson(mapped), { status: mapped.status });
  }
}
