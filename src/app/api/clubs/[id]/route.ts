import { NextResponse } from "next/server";
import { isNextResponse, resolveClubReadAuth } from "@/lib/clubs/auth";
import { clubErrorJson, mapClubError } from "@/lib/clubs/errors";
import { getClubDetail } from "@/lib/clubs/repository";
import { parseClubUuid } from "@/lib/clubs/validate";

type RouteContext = { params: Promise<{ id: string }> };

export async function GET(request: Request, context: RouteContext) {
  try {
    const { id: rawId } = await context.params;
    const clubId = parseClubUuid(rawId);
    if (typeof clubId !== "string") {
      return NextResponse.json(
        { error: clubId.error, code: clubId.code },
        { status: 400 },
      );
    }

    const auth = await resolveClubReadAuth(request);
    if (isNextResponse(auth)) return auth;

    const result = await getClubDetail({
      clubId,
      accessToken: auth.status === "member" ? auth.accessToken : null,
      userId: auth.status === "member" ? auth.userId : null,
    });
    if (!result.ok) {
      return NextResponse.json(clubErrorJson(result.error), {
        status: result.error.status,
      });
    }

    return NextResponse.json({
      club: result.club,
      membership: result.membership,
      join_request: result.join_request,
      pending_requests: result.pending_requests,
      // Empty for guests / non-members — never leak private roster UUIDs.
      members: result.members,
    });
  } catch (error) {
    console.error(error);
    const mapped = mapClubError(error);
    return NextResponse.json(clubErrorJson(mapped), { status: mapped.status });
  }
}
