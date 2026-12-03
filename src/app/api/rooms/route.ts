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
    return NextResponse.json({ room, hostToken }, { status: 201 });
  } catch (error) {
    console.error(error);
    return NextResponse.json(
      { error: "방을 만들지 못했습니다." },
      { status: 500 },
    );
  }
}
