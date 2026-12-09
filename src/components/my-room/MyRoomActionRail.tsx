"use client";

export type MyRoomActionId =
  | "wardrobe"
  | "profile"
  | "interests"
  | "logout"
  | "saved_places"
  | "clubs"
  // Still reserved (not implemented):
  | "meetups"
  | "furniture_shop";

interface ActionCard {
  id: MyRoomActionId;
  label: string;
  hint: string;
  danger?: boolean;
  enabled: boolean;
}

const CARDS: ActionCard[] = [
  {
    id: "wardrobe",
    label: "옷장",
    hint: "픽셀 아바타",
    enabled: true,
  },
  {
    id: "profile",
    label: "프로필",
    hint: "닉네임 · 소개",
    enabled: true,
  },
  {
    id: "interests",
    label: "취향 노트",
    hint: "관심사",
    enabled: true,
  },
  {
    id: "saved_places",
    label: "보물 상자",
    hint: "저장한 장소·행사",
    enabled: true,
  },
  {
    id: "clubs",
    label: "내 클럽",
    hint: "가입·호스트·대기",
    enabled: true,
  },
  {
    id: "logout",
    label: "로그아웃",
    hint: "게스트 지도로",
    danger: true,
    enabled: true,
  },
];

interface MyRoomActionRailProps {
  onAction: (id: MyRoomActionId) => void;
  disabled?: boolean;
}

/**
 * Bottom action cards. Phase 7 can append saved places / clubs / meetups /
 * furniture shop without changing this rail’s contract — keep ids stable.
 */
export function MyRoomActionRail({
  onAction,
  disabled = false,
}: MyRoomActionRailProps) {
  return (
    <nav className="my-room-actions" aria-label="MY ROOM 메뉴">
      {CARDS.filter((c) => c.enabled).map((card) => (
        <button
          key={card.id}
          type="button"
          className={
            "my-room-actions__card" +
            (card.danger ? " my-room-actions__card--danger" : "")
          }
          disabled={disabled}
          onClick={() => onAction(card.id)}
        >
          <span className="my-room-actions__label">{card.label}</span>
          <span className="my-room-actions__hint">{card.hint}</span>
        </button>
      ))}
    </nav>
  );
}
