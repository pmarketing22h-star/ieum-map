"use client";

import { useEffect, useState, type FormEvent } from "react";
import {
  checkNicknameAvailable,
  saveMemberNickname,
} from "@/lib/auth/profile";
import { validateNickname } from "@/lib/auth/nickname";
import type { User } from "@supabase/supabase-js";

interface NicknameStepProps {
  user: User;
  initial?: string;
  onDone: (nickname: string) => void;
}

export function NicknameStep({ user, initial = "", onDone }: NicknameStepProps) {
  const [value, setValue] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const [hint, setHint] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setValue(initial);
  }, [initial]);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setHint(null);
    const v = validateNickname(value);
    if (!v.ok) {
      setError(v.message ?? "닉네임을 확인해 주세요.");
      return;
    }
    setBusy(true);
    try {
      const avail = await checkNicknameAvailable(v.value, user.id);
      if (!avail.available && avail.reason === "taken") {
        setError("이미 사용 중인 닉네임이에요. 다른 이름을 골라 주세요.");
        return;
      }
      if (avail.reason === "offline") {
        setHint("닉네임 중복 확인을 못 했어요. 저장은 DB에 직접 시도합니다.");
      }
      const result = await saveMemberNickname(user, v.value);
      if (!result.ok) {
        setError(result.reason ?? "저장에 실패했어요. DB에 반영되지 않았어요.");
        return;
      }
      if (!result.profile?.persistedToDb && !result.profile?.nickname) {
        setError("저장 확인에 실패했어요. 다시 시도해 주세요.");
        return;
      }
      onDone(v.value);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="auth-form onboard-step" onSubmit={(e) => void onSubmit(e)}>
      <p className="auth-shell__copy">
        지도·채팅에 보일 <strong>닉네임</strong>을 정해 주세요. Google 이메일·실명은
        공개되지 않아요.
      </p>
      <label className="auth-form__field">
        닉네임 (한글/영문 2–16자)
        <input
          value={value}
          onChange={(e) => setValue(e.target.value)}
          maxLength={16}
          autoComplete="off"
          spellCheck={false}
          placeholder="예: 이음민트"
          disabled={busy}
        />
      </label>
      {error ? <p className="auth-form__error">{error}</p> : null}
      {hint ? <p className="auth-form__ok">{hint}</p> : null}
      <button type="submit" className="auth-form__submit" disabled={busy}>
        {busy ? "확인 중…" : "다음 · 아바타"}
      </button>
    </form>
  );
}
