import { SeoulMap } from "@/components/map/SeoulMap";
import { getKakaoAppKey, resolveMapProvider } from "@/lib/map/provider";
import { listRooms } from "@/lib/rooms/repository";

export default async function HomePage() {
  const rooms = await listRooms();
  const provider = resolveMapProvider();
  const kakaoAppKey = getKakaoAppKey();

  return (
    <main>
      <SeoulMap
        rooms={rooms}
        provider={provider}
        kakaoAppKey={kakaoAppKey}
      />
    </main>
  );
}
