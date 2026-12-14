import { NextResponse } from "next/server";
import { isNextResponse, requireClubMemberAuth } from "@/lib/clubs/auth";
import { clubErrorJson, mapClubError } from "@/lib/clubs/errors";
import { rpcSetAdmin } from "@/lib/clubs/repository";
import { parseAdminBody, parseClubUuid } from "@/lib/clubs/validate";

type RouteContext = { params: Promise<{ id: string }> };

/** Host-only set/unset admin via SQL `set_club_admin` (≤2 admins). */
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

    const parsed = parseAdminBody(body);
    if ("error" in parsed) {
      return NextResponse.json(
        { error: parsed.error, code: parsed.code },
        { status: 400 },
      );
    }

    const result = await rpcSetAdmin(
      auth.accessToken,
      clubId,
      parsed.userId,
      parsed.makeAdmin,
    );
    if (!result.ok) {
      return NextResponse.json(clubErrorJson(result.error), {
        status: result.error.status,
      });
    }
    return NextResponse.json({ admin: result.data });
  } catch (error) {
    console.error(error);
    const mapped = mapClubError(error);
    return NextResponse.json(clubErrorJson(mapped), { status: mapped.status });
  }
}
