"use client";

import Link from "next/link";
import { useEffect, useId, useRef } from "react";
import { APP_PATHS } from "@/lib/auth/app-paths";

interface ClubLoginGuidanceProps {
  open: boolean;
  onClose: () => void;
  /** Why login is needed — create or join. */
  intent?: "create" | "join" | "taste" | "mine";
}

const COPY: Record<
  NonNullable<ClubLoginGuidanceProps["intent"]>,
  { title: string; body: string }
> = {
  create: {
    title: "클럽을 만들려면 로그인이 필요해요",
    body: "게스트도 클럽을 둘러볼 수 있어요. 만들기·가입은 Google 로그인 후 열려요.",
  },
  join: {
    title: "가입하려면 로그인이 필요해요",
    body: "공개 소개는 게스트로 볼 수 있어요. 가입은 회원만 가능해요.",
  },
  taste: {
    title: "내 취향 클럽은 로그인 후 열려요",
    body: "관심사로 맞는 클럽을 보려면 Google로 로그인해 주세요.",
  },
  mine: {
    title: "가입한 클럽은 로그인 후 열려요",
    body: "내가 속한 클럽 목록은 회원만 볼 수 있어요.",
  },
};

/**
 * Phase 8.3 — guest create/join (and gated tabs) → login CTA. No fake clubs.
 */
export function ClubLoginGuidance({
  open,
  onClose,
  intent = "join",
}: ClubLoginGuidanceProps) {
  const titleId = useId();
  const closeRef = useRef<HTMLButtonElement>(null);
  const copy = COPY[intent];

  useEffect(() => {
    if (!open) return;
    closeRef.current?.focus();
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="ieum-club-login"
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      onClick={onClose}
    >
      <div
        className="ieum-club-login__dialog"
        onClick={(e) => e.stopPropagation()}
      >
        <p className="ieum-club-login__eyebrow">CLUB</p>
        <h2 id={titleId} className="ieum-club-login__title">
          {copy.title}
        </h2>
        <p className="ieum-club-login__body">{copy.body}</p>
        <div className="ieum-club-login__actions">
          <Link href={APP_PATHS.landing} className="ieum-club-login__primary">
            Google로 로그인
          </Link>
          <button
            ref={closeRef}
            type="button"
            className="ieum-club-login__secondary"
            onClick={onClose}
          >
            계속 둘러보기
          </button>
        </div>
      </div>
    </div>
  );
}
