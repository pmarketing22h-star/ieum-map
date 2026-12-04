import { RoomPageClient } from "@/components/room/RoomPageClient";

interface RoomPageProps {
  params: Promise<{ id: string }>;
}

/**
 * Client-bootstrapped room route: uses enter/map session snapshot for the first
 * paint so soft-nav from the map does not flash a full-page Suspense reload.
 * Server getRoom is intentionally not awaited here — confirmation is via
 * GET /api/rooms/[id] inside RoomPageClient.
 */
export default function RoomPage({ params }: RoomPageProps) {
  return (
    <main className="room-page">
      <RoomPageClient params={params} />
    </main>
  );
}
