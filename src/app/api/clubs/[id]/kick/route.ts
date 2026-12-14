import { NextResponse } from "next/server";
import { isNextResponse, requireClubMemberAuth } from "@/lib/clubs/auth";
import { clubErrorJson, mapClubError } from "@/lib/clubs/errors";
import { rpcKickMember } from "@/lib/clubs/repository";
import { parseClubUuid, parseUserIdBody } from "@/lib/clubs/validate";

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

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json(
        { error: "잘못된 요청입니다.", code: "club_bad_request" },
        { status: 400 },
      );
    }

    const userId = parseUserIdBody(
      body,
      "userId",
      "club_kick_user_required",
      "내보낼 멤버를 지정해 주세요.",
    );
    if (typeof userId !== "string") {
      return NextResponse.json(
        { error: userId.error, code: userId.code },
        { status: 400 },
      );
    }

    const result = await rpcKickMember(auth.accessToken, clubId, userId);
    if (!result.ok) {
      return NextResponse.json(clubErrorJson(result.error), {
        status: result.error.status,
      });
    }
    return NextResponse.json({ kick: result.data });
  } catch (error) {
    console.error(error);
    const mapped = mapClubError(error);
    return NextResponse.json(clubErrorJson(mapped), { status: mapped.status });
  }
}
