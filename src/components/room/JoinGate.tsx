"use client";

import { useState } from "react";
import {
  AVATAR_OPTIONS,
  saveGuestIdentity,
  type AvatarId,
  type GuestIdentity,
} from "@/lib/guest/identity";

interface JoinGateProps {
  roomName: string;
  initialNickname?: string;
  initialAvatarId?: AvatarId;
  onJoin: (identity: GuestIdentity) => void;
}

export function JoinGate({
  roomName,
  initialNickname = "",
  initialAvatarId = "mint",
  onJoin,
}: JoinGateProps) {
  const [nickname, setNickname] = useState(initialNickname);
  const [avatarId, setAvatarId] = useState<AvatarId>(initialAvatarId);

  function handleJoin() {
    const identity = saveGuestIdentity(nickname, avatarId);
    onJoin(identity);
  }

  return (
    <div className="join-gate" role="dialog" aria-modal="true">
      <div className="join-gate__panel">
        <p className="join-gate__eyebrow">PIXEL ENTER</p>
        <h1 className="join-gate__title">{roomName}</h1>
        <p className="join-gate__copy">
          닉네임과 아바타를 고른 뒤 픽셀 룸에 입장하세요. 설정은 이 브라우저에
          저장됩니다.
        </p>

        <label className="join-gate__field">
          <span>닉네임</span>
          <input
            value={nickname}
            onChange={(event) => setNickname(event.target.value)}
            maxLength={16}
            placeholder="예: pixel_mina"
            autoFocus
          />
        </label>

        <div className="join-gate__avatars" role="listbox" aria-label="아바타">
          {AVATAR_OPTIONS.map((option) => (
            <button
              key={option.id}
              type="button"
              role="option"
              aria-selected={avatarId === option.id}
              className={`join-gate__avatar${
                avatarId === option.id ? " is-selected" : ""
              }`}
              style={{ ["--avatar-color" as string]: `#${option.color.toString(16).padStart(6, "0")}` }}
              onClick={() => setAvatarId(option.id)}
            >
              <span className="join-gate__avatar-swatch" aria-hidden />
              {option.label}
            </button>
          ))}
        </div>

        <button type="button" className="join-gate__enter" onClick={handleJoin}>
          입장하기
        </button>
      </div>
    </div>
  );
}
