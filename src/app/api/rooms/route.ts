import { NextResponse } from "next/server";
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
    const { room, hostToken } = await createRoom(parsed);
    // hostToken only on create — never included in Room or subsequent GETs.
    // Empty string when Preview DB lacks host_token_hash (legacy create).
    return NextResponse.json(
      { room, ...(hostToken ? { hostToken } : {}) },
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
