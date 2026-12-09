import { NextResponse } from "next/server";
import { isNextResponse, requireClubMemberAuth } from "@/lib/clubs/auth";
import { clubErrorJson, mapClubError } from "@/lib/clubs/errors";
import { rpcCancelJoinRequest } from "@/lib/clubs/repository";
import { parseClubUuid } from "@/lib/clubs/validate";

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

    void clubId;

    const result = await rpcCancelJoinRequest(auth.accessToken, requestId);
    if (!result.ok) {
      return NextResponse.json(clubErrorJson(result.error), {
        status: result.error.status,
      });
    }
    return NextResponse.json({ cancel: result.data });
  } catch (error) {
    console.error(error);
    const mapped = mapClubError(error);
    return NextResponse.json(clubErrorJson(mapped), { status: mapped.status });
  }
}
