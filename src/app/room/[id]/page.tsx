import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { getRoom } from "@/lib/rooms/repository";

interface RoomPageProps {
  params: Promise<{ id: string }>;
}

async function RoomContent({ params }: RoomPageProps) {
  const { id } = await params;
  const room = await getRoom(id);
  if (!room) notFound();

  return (
    <div className="room-stub__card">
      <p className="room-stub__pixel">PIXEL ROOM · PHASE 3</p>
      <h1 className="room-stub__title">{room.name}</h1>
      <p className="room-stub__copy">
        <strong>{room.topic}</strong>
        <br />
        {room.intro}
        <br />
        <br />
        Phaser 픽셀 룸·이동·실시간 채팅은 이후 단계에서 연결됩니다. 지금은 맵
        네비게이션 확인용 플레이스홀더입니다.
      </p>
      <Link href="/" className="room-stub__back">
        ← 서울 맵으로
      </Link>
    </div>
  );
}

export default function RoomPage({ params }: RoomPageProps) {
  return (
    <main className="room-stub">
      <Suspense
        fallback={
          <div className="room-stub__card">
            <p className="room-stub__pixel">LOADING…</p>
          </div>
        }
      >
        <RoomContent params={params} />
      </Suspense>
    </main>
  );
}
