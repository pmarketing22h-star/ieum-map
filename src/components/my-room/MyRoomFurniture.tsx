/**
 * Original IEUM pixel furniture (SVG) — Phase 5.4.1.
 * No third-party / copyrighted / paid assets. Phase 7 can swap layers.
 */
export function MyRoomFurniture() {
  return (
    <svg
      className="my-room-furniture"
      viewBox="0 0 320 200"
      role="img"
      aria-label="픽셀 방 가구"
      shapeRendering="crispEdges"
    >
      {/* Floor boards */}
      <rect x="0" y="140" width="320" height="60" fill="#c9a66b" />
      <rect x="0" y="140" width="320" height="4" fill="#a9844f" />
      <rect x="0" y="160" width="320" height="2" fill="#b8925a" opacity="0.55" />
      <rect x="0" y="178" width="320" height="2" fill="#b8925a" opacity="0.45" />

      {/* Back wall */}
      <rect x="0" y="0" width="320" height="140" fill="#f3e6c8" />
      <rect x="0" y="0" width="320" height="10" fill="#e2d0a8" />
      {/* Window */}
      <rect x="118" y="28" width="84" height="58" fill="#7aa8c8" stroke="#5a7340" strokeWidth="4" />
      <line x1="160" y1="28" x2="160" y2="86" stroke="#5a7340" strokeWidth="3" />
      <line x1="118" y1="57" x2="202" y2="57" stroke="#5a7340" strokeWidth="3" />
      <rect x="122" y="32" width="18" height="12" fill="#dff3ff" opacity="0.55" />

      {/* Bed (left) */}
      <rect x="18" y="118" width="96" height="14" fill="#6b8f71" />
      <rect x="22" y="98" width="88" height="28" fill="#fff4dc" />
      <rect x="22" y="98" width="88" height="8" fill="#e8c48a" />
      <rect x="26" y="104" width="28" height="14" fill="#f7f0e2" />
      <rect x="18" y="128" width="96" height="8" fill="#4f7354" />

      {/* Shelf (right wall) */}
      <rect x="232" y="48" width="70" height="6" fill="#8b5a2b" />
      <rect x="236" y="36" width="14" height="12" fill="#7a9e7e" />
      <rect x="254" y="30" width="12" height="18" fill="#d98b6c" />
      <rect x="272" y="34" width="16" height="14" fill="#5b8fbf" />
      <rect x="232" y="78" width="70" height="6" fill="#8b5a2b" />
      <rect x="240" y="66" width="18" height="12" fill="#c4a878" />
      <rect x="264" y="62" width="22" height="16" fill="#fff8ea" stroke="#5a7340" strokeWidth="2" />

      {/* Plant pot */}
      <rect x="286" y="118" width="18" height="14" fill="#a9844f" />
      <rect x="290" y="100" width="4" height="18" fill="#3f6b45" />
      <rect x="282" y="104" width="10" height="8" fill="#5f8f5a" />
      <rect x="296" y="102" width="10" height="8" fill="#6fa86a" />

      {/* Rug */}
      <ellipse cx="168" cy="168" rx="54" ry="14" fill="#e8d2a8" />
      <ellipse cx="168" cy="168" rx="40" ry="9" fill="#d9bf8c" opacity="0.7" />

      {/* Small plant left of rug */}
      <rect x="96" y="150" width="12" height="10" fill="#b07a45" />
      <rect x="98" y="138" width="3" height="12" fill="#3f6b45" />
      <rect x="92" y="140" width="8" height="6" fill="#6fa86a" />
      <rect x="100" y="136" width="8" height="6" fill="#5f8f5a" />
    </svg>
  );
}
