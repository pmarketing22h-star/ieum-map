"use client";

import { useEffect, useMemo, useState } from "react";
import {
  INTEREST_CATALOG,
  MIN_INTERESTS,
  completeMemberOnboarding,
  fetchOwnInterestSlugs,
  loadInterestCatalog,
  type InterestTag,
} from "@/lib/auth/interests";

interface InterestStepProps {
  userId: string;
  nickname?: string | null;
  /** onboarding (default) or map profile edit */
  mode?: "onboarding" | "edit";
  onBack: () => void;
  onEditProfile?: () => void;
  /** Called only after DB RPC success (onboarding_completed_at set / preserved). */
  onCompleted: () => void | Promise<void>;
}

/**
 * Phase 5.3/5.4 — multi-select interests (≥3). Completes via RPC only.
 * Edit mode: cancel = onBack (no write); save keeps first onboarding_completed_at.
 */
export function InterestStep({
  userId,
  nickname,
  mode = "onboarding",
  onBack,
  onEditProfile,
  onCompleted,
}: InterestStepProps) {
  const isEdit = mode === "edit";
  const [tags, setTags] = useState<InterestTag[]>([...INTEREST_CATALOG]);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loadingPrefs, setLoadingPrefs] = useState(true);

  useEffect(() => {
    let cancelled = false;
    setLoadingPrefs(true);
    setError(null);
    void (async () => {
      const catalog = await loadInterestCatalog();
      const owned = await fetchOwnInterestSlugs(userId);
      if (cancelled) return;
      setTags(catalog);
      if (owned?.length) {
        setSelected(new Set(owned.filter((s) => catalog.some((t) => t.slug === s))));
      } else {
        setSelected(new Set());
      }
      setLoadingPrefs(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [userId]);

  const count = selected.size;
  const canSubmit = count >= MIN_INTERESTS && !busy && !loadingPrefs;

  const countLabel = useMemo(() => {
    if (count < MIN_INTERESTS) {
      return `${count}개 선택 · ${MIN_INTERESTS - count}개 더 필요`;
    }
    return `${count}개 선택됨`;
  }, [count]);

  function toggle(slug: string) {
    setError(null);
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(slug)) next.delete(slug);
      else next.add(slug);
      return next;
    });
  }

  async function onSubmit() {
    if (!canSubmit) return;
    setBusy(true);
    setError(null);
    try {
      const result = await completeMemberOnboarding([...selected]);
      if (!result.ok) {
        setError(result.reason ?? "저장에 실패했어요.");
        return;
      }
      // Re-fetch evidence before announcing success.
      const confirmed = await fetchOwnInterestSlugs(userId);
      if (!confirmed || confirmed.length < MIN_INTERESTS) {
        setError("저장 확인에 실패했어요. 다시 시도해 주세요.");
        return;
      }
      await onCompleted();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="onboard-step onboard-interests">
      <h2
        id={isEdit ? "interests-edit-title" : undefined}
        className="onboard-interests__title"
      >
        {isEdit ? "관심사 수정" : "당신의 취향을 알려주세요!"}
      </h2>
      <p className="auth-shell__copy onboard-interests__lead">
        {isEdit
          ? "관심사를 다시 고르면 지도 취향이 바로 반영돼요."
          : "좋아하는 것들이 모여 새로운 인연이 시작돼요."}
      </p>
      {nickname ? (
        <p className="auth-shell__hint">
          {nickname} 님 · 관심사를 3개 이상 선택해 주세요.
        </p>
      ) : (
        <p className="auth-shell__hint">관심사를 3개 이상 선택해 주세요.</p>
      )}

      <div
        className="onboard-interests__count"
        aria-live="polite"
        data-ready={count >= MIN_INTERESTS ? "1" : "0"}
      >
        {loadingPrefs ? "불러오는 중…" : countLabel}
      </div>

      <div className="onboard-interests__grid" role="group" aria-label="관심사">
        {tags.map((tag) => {
          const on = selected.has(tag.slug);
          return (
            <button
              key={tag.slug}
              type="button"
              className={`onboard-interest-chip${on ? " is-selected" : ""}`}
              aria-pressed={on}
              disabled={busy || loadingPrefs}
              onClick={() => toggle(tag.slug)}
            >
              {tag.labelKo}
            </button>
          );
        })}
      </div>

      {error ? (
        <p className="auth-form__error" role="alert">
          {error}
        </p>
      ) : null}

      {!isEdit && onEditProfile ? (
        <button
          type="button"
          className="auth-form__submit auth-form__submit--ghost"
          disabled={busy}
          onClick={onEditProfile}
        >
          닉네임·아바타 수정
        </button>
      ) : null}

      <div className="onboard-step__actions">
        <button
          type="button"
          className="auth-form__submit auth-form__submit--ghost"
          disabled={busy}
          onClick={onBack}
        >
          {isEdit ? "취소" : "뒤로"}
        </button>
        <button
          type="button"
          className="auth-form__submit"
          disabled={!canSubmit}
          aria-busy={busy}
          onClick={() => {
            void onSubmit();
          }}
        >
          {busy
            ? "저장 중…"
            : isEdit
              ? "관심사 저장"
              : "나만의 이음 지도 시작하기"}
        </button>
      </div>
    </div>
  );
}
