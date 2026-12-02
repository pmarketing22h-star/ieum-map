import { notFound } from "next/navigation";
import { Suspense } from "react";
import { RoomExperience } from "@/components/room/RoomExperience";
import { getRoom } from "@/lib/rooms/repository";

interface RoomPageProps {
  params: Promise<{ id: string }>;
}

async function RoomContent({ params }: RoomPageProps) {
  const { id } = await params;
  const room = await getRoom(id);
  if (!room) notFound();
  return <RoomExperience room={room} />;
}

export default function RoomPage({ params }: RoomPageProps) {
  return (
    <main className="room-page">
      <Suspense
        fallback={
          <div className="join-gate">
            <div className="join-gate__panel">
              <p className="join-gate__eyebrow">LOADING…</p>
              <h1 className="join-gate__title">픽셀 룸</h1>
            </div>
          </div>
        }
      >
        <RoomContent params={params} />
      </Suspense>
    </main>
  );
}
