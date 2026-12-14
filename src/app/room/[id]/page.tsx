import { Suspense } from "react";
import { RoomPageClient } from "@/components/room/RoomPageClient";

interface RoomPageProps {
  params: Promise<{ id: string }>;
}

/**
 * Soft enter: RoomPageClient paints from the enter/map snapshot as soon as
 * params resolve. Suspense is required by Cache Components for runtime params;
 * fallback stays empty so soft-nav does not flash a full-page "LOADING" reload.
 */
export default function RoomPage({ params }: RoomPageProps) {
  return (
    <main className="room-page">
      <Suspense fallback={null}>
        <RoomPageClient params={params} />
      </Suspense>
    </main>
  );
}
