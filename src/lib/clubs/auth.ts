/**
 * Club API auth helpers — JWT from Authorization Bearer only.
 * Mutations require member; list/detail allow guest under RLS.
 */

import { NextResponse } from "next/server";
import { resolveRequestAuth } from "@/lib/auth/verify-request-user";
import { clubErrorJson, mapClubErrorCode } from "./errors";

export type ClubMemberAuth = {
  status: "member";
  userId: string;
  accessToken: string;
};

export function extractBearerToken(request: Request): string | null {
  const header = request.headers.get("authorization")?.trim() || "";
  const match = /^Bearer\s+(.+)$/i.exec(header);
  const token = match?.[1]?.trim();
  return token && token.length > 0 ? token : null;
}

export async function requireClubMemberAuth(
  request: Request,
): Promise<ClubMemberAuth | NextResponse> {
  const auth = await resolveRequestAuth(request);
  if (auth.status === "guest") {
    const mapped = mapClubErrorCode("club_not_authenticated");
    return NextResponse.json(clubErrorJson(mapped), { status: mapped.status });
  }
  if (auth.status === "invalid") {
    const mapped = mapClubErrorCode("club_auth_invalid");
    return NextResponse.json(clubErrorJson(mapped), { status: mapped.status });
  }
  const accessToken = extractBearerToken(request);
  if (!accessToken) {
    const mapped = mapClubErrorCode("club_auth_invalid");
    return NextResponse.json(clubErrorJson(mapped), { status: mapped.status });
  }
  return {
    status: "member",
    userId: auth.userId,
    accessToken,
  };
}

/** Optional auth for list/detail — guest OK; bad Bearer still 401. */
export async function resolveClubReadAuth(
  request: Request,
): Promise<
  | { status: "guest" }
  | ClubMemberAuth
  | NextResponse
> {
  const auth = await resolveRequestAuth(request);
  if (auth.status === "guest") {
    return { status: "guest" };
  }
  if (auth.status === "invalid") {
    const mapped = mapClubErrorCode("club_auth_invalid");
    return NextResponse.json(clubErrorJson(mapped), { status: mapped.status });
  }
  const accessToken = extractBearerToken(request);
  if (!accessToken) {
    const mapped = mapClubErrorCode("club_auth_invalid");
    return NextResponse.json(clubErrorJson(mapped), { status: mapped.status });
  }
  return {
    status: "member",
    userId: auth.userId,
    accessToken,
  };
}

export function isNextResponse(value: unknown): value is NextResponse {
  return value instanceof NextResponse;
}
