import { NextResponse } from "next/server";
import { getRoom } from "@/lib/rooms/repository";

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function GET(_request: Request, context: RouteContext) {
  try {
    const { id } = await context.params;
    const room = await getRoom(id);
    if (!room) {
      return NextResponse.json({ error: "방을 찾을 수 없습니다." }, { status: 404 });
    }
    return NextResponse.json({ room });
  } catch (error) {
    console.error(error);
    return NextResponse.json(
      { error: "방을 불러오지 못했습니다." },
      { status: 500 },
    );
  }
}
