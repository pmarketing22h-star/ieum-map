"use client";

import { useState, type FormEvent } from "react";
import type { User } from "@supabase/supabase-js";
import { PixelAvatarEditor } from "@/components/avatar/PixelAvatarEditor";
import { BIO_MAX, validateBio } from "@/lib/auth/bio";
import { validateNickname } from "@/lib/auth/nickname";
import {
  checkNicknameAvailable,
  saveMemberProfileEdit,
  type MemberProfileStub,
} from "@/lib/auth/profile";
import {
  DEFAULT_PIXEL_AVATAR,
  type PixelAvatarConfig,
} from "@/lib/avatar/types";

interface ProfileEditSheetProps {
  user: User;
  profile: MemberProfileStub;
  onCancel: () => void;
  onSaved: (profile: MemberProfileStub) => void | Promise<void>;
}

/**
 * Phase 5.4 — nick + pixel avatar + bio editor.
 * Success only after DB confirm (no localStorage-only success).
 * Remount with key when opening so fields reset from DB profile.
 */
export function ProfileEditSheet({
  user,
  profile,
  onCancel,
  onSaved,
}: ProfileEditSheetProps) {
  const [nickname, setNickname] = useState(profile.nickname ?? "");
  const [bio, setBio] = useState(profile.bio ?? "");
  const [avatar, setAvatar] = useState<PixelAvatarConfig>(
    profile.avatar ?? DEFAULT_PIXEL_AVATAR,
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hint, setHint] = useState<string | null>(null);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    setError(null);
    setHint(null);

    const nick = validateNickname(nickname);
    if (!nick.ok) {
      setError(nick.message ?? "닉네임을 확인해 주세요.");
      return;
    }
    const bioParsed = validateBio(bio);
    if (!bioParsed.ok) {
      setError(bioParsed.message ?? "소개를 확인해 주세요.");
      return;
    }

    setBusy(true);
    try {
      const avail = await checkNicknameAvailable(nick.value, user.id);
      if (!avail.available && avail.reason === "taken") {
        setError("이미 사용 중인 닉네임이에요. 다른 이름을 골라 주세요.");
        return;
      }
      if (avail.reason === "offline") {
        setHint("닉네임 중복 확인을 못 했어요. 저장은 DB에 직접 시도합니다.");
      }

      const result = await saveMemberProfileEdit(user, {
        nickname: nick.value,
        avatar,
        bio: bioParsed.value,
      });
      if (!result.ok || !result.profile?.persistedToDb) {
        setError(result.reason ?? "저장에 실패했어요. DB에 반영되지 않았어요.");
        return;
      }
      await onSaved(result.profile);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      className="profile-sheet"
      role="dialog"
      aria-modal="true"
      aria-labelledby="profile-edit-title"
    >
      <div className="profile-sheet__card">
        <header className="profile-sheet__head">
          <h2 id="profile-edit-title" className="profile-sheet__title">
            프로필 수정
          </h2>
          <p className="profile-sheet__lead">
            닉네임·아바타·소개를 바꿔요. Google 이메일·실명은 공개되지 않아요.
          </p>
        </header>

        <form
          className="auth-form profile-sheet__form"
          onSubmit={(e) => void onSubmit(e)}
        >
          <label className="auth-form__field">
            닉네임 (한글/영문 2–16자)
            <input
              value={nickname}
              onChange={(e) => setNickname(e.target.value)}
              maxLength={16}
              autoComplete="off"
              spellCheck={false}
              placeholder="예: 이음민트"
              disabled={busy}
            />
          </label>

          <label className="auth-form__field">
            소개 (선택 · {BIO_MAX}자)
            <textarea
              className="profile-sheet__bio"
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              maxLength={BIO_MAX}
              rows={3}
              placeholder="간단한 한 줄 소개"
              disabled={busy}
            />
            <span className="profile-sheet__bio-count" aria-live="polite">
              {bio.trim().length}/{BIO_MAX}
            </span>
          </label>

          <PixelAvatarEditor
            config={avatar}
            onChange={setAvatar}
            disabled={busy}
            size="lg"
          />

          {error ? (
            <p className="auth-form__error" role="alert">
              {error}
            </p>
          ) : null}
          {hint ? <p className="auth-form__ok">{hint}</p> : null}

          <div className="onboard-step__actions">
            <button
              type="button"
              className="auth-form__submit auth-form__submit--ghost"
              disabled={busy}
              onClick={onCancel}
            >
              취소
            </button>
            <button
              type="submit"
              className="auth-form__submit"
              disabled={busy}
              aria-busy={busy}
            >
              {busy ? "저장 중…" : "저장"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
