import { NextResponse } from "next/server";
import { HOST_DELETE_SCHEMA_HINT } from "@/lib/rooms/host-token-schema";
import { createRoom, listRooms } from "@/lib/rooms/repository";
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
    const { room, hostToken, hostTokenOmitReason } = await createRoom(parsed);
    // hostToken only on create — never included in Room or subsequent GETs.
    // Empty when Preview DB lacks host_token_hash (legacy create) → no delete UI.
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
      detail.includes("host_token_hash")
    ) {
      return NextResponse.json({ error: detail }, { status: 503 });
    }
    return NextResponse.json(
      { error: "방을 만들지 못했습니다." },
      { status: 500 },
    );
  }
}
