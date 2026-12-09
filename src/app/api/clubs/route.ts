import { NextResponse } from "next/server";
import {
  isNextResponse,
  requireClubMemberAuth,
  resolveClubReadAuth,
} from "@/lib/clubs/auth";
import { clubErrorJson, mapClubError } from "@/lib/clubs/errors";
import { listClubs, rpcCreateClub } from "@/lib/clubs/repository";
import { parseClubListQuery, parseCreateClubBody } from "@/lib/clubs/validate";

export async function GET(request: Request) {
  try {
    const auth = await resolveClubReadAuth(request);
    if (isNextResponse(auth)) return auth;

    const url = new URL(request.url);
    const query = parseClubListQuery(url);

    if (query.mine && auth.status !== "member") {
      const mapped = mapClubError({ message: "club_not_authenticated" });
      return NextResponse.json(clubErrorJson(mapped), { status: mapped.status });
    }

    const result = await listClubs({
      query,
      accessToken: auth.status === "member" ? auth.accessToken : null,
      userId: auth.status === "member" ? auth.userId : null,
    });
    if (!result.ok) {
      return NextResponse.json(clubErrorJson(result.error), {
        status: result.error.status,
      });
    }
    return NextResponse.json({
      clubs: result.clubs,
      // Phase 8.6 — only populated for mine=1 (own pending join requests).
      pending_requests: result.pending_requests,
      page: result.page,
      limit: result.limit,
    });
  } catch (error) {
    console.error(error);
    const mapped = mapClubError(error);
    return NextResponse.json(clubErrorJson(mapped), { status: mapped.status });
  }
}

export async function POST(request: Request) {
  try {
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

    const parsed = parseCreateClubBody(body);
    if ("error" in parsed) {
      return NextResponse.json(
        { error: parsed.error, code: parsed.code },
        { status: 400 },
      );
    }

    const result = await rpcCreateClub(auth.accessToken, parsed);
    if (!result.ok) {
      return NextResponse.json(clubErrorJson(result.error), {
        status: result.error.status,
      });
    }
    return NextResponse.json({ club: result.data }, { status: 201 });
  } catch (error) {
    console.error(error);
    const mapped = mapClubError(error);
    return NextResponse.json(clubErrorJson(mapped), { status: mapped.status });
  }
}
