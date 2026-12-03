import { NextResponse } from "next/server";
import { notifyRoomClosed } from "@/lib/realtime/notify-room-closed";
import { deleteRoom, getRoom } from "@/lib/rooms/repository";
import { removeRoomCoverObject } from "@/lib/supabase/storage-admin";

interface RouteContext {
  params: Promise<{ id: string }>;
}

function extractHostToken(request: Request, body: unknown): string | null {
  const header =
    request.headers.get("x-host-token")?.trim() ||
    request.headers.get("authorization")?.replace(/^Bearer\s+/i, "").trim() ||
    "";
  if (header) return header;

  if (body && typeof body === "object") {
    const token = (body as { hostToken?: unknown }).hostToken;
    if (typeof token === "string" && token.trim()) return token.trim();
  }
  return null;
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

export async function DELETE(request: Request, context: RouteContext) {
  try {
    const { id } = await context.params;
    let body: unknown = null;
    const contentType = request.headers.get("content-type") ?? "";
    if (contentType.includes("application/json")) {
      try {
        body = await request.json();
      } catch {
        body = null;
      }
    }

    const hostToken = extractHostToken(request, body);
    if (!hostToken) {
      return NextResponse.json(
        { error: "방장 토큰이 필요합니다." },
        { status: 401 },
      );
    }

    const result = await deleteRoom(id, hostToken);
    if (!result.ok) {
      if (result.reason === "not_found") {
        return NextResponse.json(
          { error: "방을 찾을 수 없습니다." },
          { status: 404 },
        );
      }
      if (result.reason === "no_host_token") {
        return NextResponse.json(
          { error: "이 방은 삭제할 수 없습니다. (호스트 토큰 없음)" },
          { status: 403 },
        );
      }
      if (result.reason === "forbidden") {
        return NextResponse.json(
          { error: "방장만 삭제할 수 있습니다." },
          { status: 403 },
        );
      }
      return NextResponse.json(
        {
          error:
            "서버 삭제 권한이 설정되지 않았습니다. SUPABASE_SERVICE_ROLE_KEY를 확인해 주세요.",
        },
        { status: 503 },
      );
    }

    // Storage after DB — failure must not undo the delete.
    const storage = await removeRoomCoverObject(result.coverUrl);
    if (storage.attempted && !storage.removed) {
      console.warn(
        "[ieum-rooms] cover leftover after room delete",
        result.coverUrl,
        storage.error,
      );
    }

    await notifyRoomClosed(id);

    return NextResponse.json({
      ok: true,
      id,
      coverRemoved: storage.removed,
    });
  } catch (error) {
    console.error(error);
    return NextResponse.json(
      { error: "방을 삭제하지 못했습니다." },
      { status: 500 },
    );
  }
}
