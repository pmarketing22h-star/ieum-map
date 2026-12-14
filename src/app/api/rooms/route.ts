import { NextResponse } from "next/server";
import {
  fetchProfileNicknameForUser,
  resolveRequestAuth,
} from "@/lib/auth/verify-request-user";
import { HOST_DELETE_SCHEMA_HINT } from "@/lib/rooms/host-token-schema";
import { createRoom, listRooms } from "@/lib/rooms/repository";
import type { CreateRoomInput } from "@/lib/rooms/types";
import { parseCreateRoomBody } from "@/lib/rooms/validate";

export async function GET() {
  try {
    const rooms = await listRooms();
    return NextResponse.json({ rooms });
  } catch (error) {
    console.error(error);
    return NextResponse.json(
      { error: "방을 불러오지 못했습니다." },
      { status: 500 },
    );
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const parsed = parseCreateRoomBody(body);
    if ("error" in parsed) {
      return NextResponse.json({ error: parsed.error }, { status: 400 });
    }

    // Phase 5.5.3 C — never treat bad/expired JWT as guest.
    const auth = await resolveRequestAuth(request);
    if (auth.status === "invalid") {
      return NextResponse.json(
        { error: "로그인이 만료되었거나 유효하지 않습니다. 다시 로그인해 주세요." },
        { status: 401 },
      );
    }

    // Ignore any client-supplied creator id / hash / count (not in allowlist).
    let input: CreateRoomInput = {
      ...parsed,
      createdByUserId: null,
    };

    if (auth.status === "member") {
      const profileNick = await fetchProfileNicknameForUser(auth.userId);
      input = {
        ...input,
        createdByUserId: auth.userId,
        createdByNickname:
          profileNick ||
          (parsed.createdByNickname?.trim() || "회원").slice(0, 16),
      };
    } else {
      // Guest — no Bearer; UUID null; nick from validated body or default.
      input = {
        ...input,
        createdByUserId: null,
        createdByNickname:
          (parsed.createdByNickname?.trim() || "게스트").slice(0, 16),
      };
    }

    const { room, hostToken, hostTokenOmitReason } = await createRoom(input);
    // hostToken only on create — never included in Room or subsequent GETs.
    // Never return host_token_hash.
    const issued = Boolean(hostToken);
    return NextResponse.json(
      {
        room,
        ...(issued ? { hostToken } : {}),
        hostDelete: issued
          ? { issued: true as const }
          : {
              issued: false as const,
              reason: hostTokenOmitReason ?? "missing_host_token_hash_column",
              hint: HOST_DELETE_SCHEMA_HINT,
            },
      },
      { status: 201 },
    );
  } catch (error) {
    console.error(error);
    const detail = error instanceof Error ? error.message : "";
    // Keep generic default; surface known setup failures without leaking secrets.
    if (
      detail.includes("Supabase 연결이 필요합니다") ||
      detail.includes("host_token_hash") ||
      detail.includes("SUPABASE_SERVICE_ROLE_KEY")
    ) {
      // Never echo env var names to clients.
      return NextResponse.json(
        { error: "방 만들기를 잠시 사용할 수 없습니다. 잠시 후 다시 시도해 주세요." },
        { status: 503 },
      );
    }
    return NextResponse.json(
      { error: "방을 만들지 못했습니다." },
      { status: 500 },
    );
  }
}
