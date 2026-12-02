import L from "leaflet";

export function createRoomDivIcon(name: string, topic: string): L.DivIcon {
  const safeName = escapeHtml(name);
  const safeTopic = escapeHtml(topic);

  return L.divIcon({
    className: "ieum-marker",
    html: `
      <div class="ieum-marker__pin">
        <span class="ieum-marker__glyph">◆</span>
        <div class="ieum-marker__label">
          <strong>${safeName}</strong>
          <span>${safeTopic}</span>
        </div>
      </div>
    `,
    iconSize: [180, 54],
    iconAnchor: [20, 48],
    popupAnchor: [70, -40],
  });
}

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}
