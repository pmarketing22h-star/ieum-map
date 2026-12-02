"use client";

interface MapChromeProps {
  providerLabel: string;
  roomCount: number;
  onCreateRoom: () => void;
}

export function MapChrome({
  providerLabel,
  roomCount,
  onCreateRoom,
}: MapChromeProps) {
  return (
    <>
      <header className="map-chrome">
        <div className="map-chrome__brand">
          <span className="map-chrome__mark" aria-hidden>
            ▣
          </span>
          <div>
            <p className="map-chrome__title">IEUM MAP</p>
            <p className="map-chrome__tag">Seoul · PIXEL / WAVE</p>
          </div>
        </div>

        <div className="map-chrome__actions">
          <span className="map-chrome__stat">
            {roomCount}개 방 · {providerLabel}
          </span>
          <button
            type="button"
            className="map-chrome__create"
            onClick={onCreateRoom}
          >
            + 방 만들기
          </button>
        </div>
      </header>

      <div className="map-chrome__hint" aria-hidden>
        <span>드래그로 이동</span>
        <span className="map-chrome__wave">〜</span>
        <span>스크롤로 확대</span>
      </div>
    </>
  );
}
