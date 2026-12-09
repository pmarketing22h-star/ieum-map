import { NextResponse } from "next/server";
import { isNextResponse, requireClubMemberAuth } from "@/lib/clubs/auth";
import { clubErrorJson, mapClubError } from "@/lib/clubs/errors";
import { rpcLeaveClub } from "@/lib/clubs/repository";
import { parseClubUuid } from "@/lib/clubs/validate";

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

    const result = await rpcLeaveClub(auth.accessToken, clubId);
    if (!result.ok) {
      return NextResponse.json(clubErrorJson(result.error), {
        status: result.error.status,
      });
    }
    return NextResponse.json({ leave: result.data });
  } catch (error) {
    console.error(error);
    const mapped = mapClubError(error);
    return NextResponse.json(clubErrorJson(mapped), { status: mapped.status });
  }
}
