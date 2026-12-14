"use client";

import { useState, type FormEvent } from "react";
import { INTEREST_CATALOG } from "@/lib/auth/interests";
import { createClub } from "@/lib/clubs/browser-client";
import { CLUB_CAPACITIES } from "@/lib/clubs/regions";
import { CLUB_JOIN_MODE_LABELS, CLUB_REGION_OPTIONS } from "@/lib/clubs/labels";
import type { ClubJoinMode, ClubRegionSido } from "@/lib/clubs/regions";
import type { ClubPublicCard } from "@/lib/clubs/types";

const MAX_TAGS = 3;

interface ClubCreateFormProps {
  onCreated: (club: ClubPublicCard) => void;
  onCancel?: () => void;
}

/**
 * Phase 8.3 — create form → POST /api/clubs; refresh list on success.
 */
export function ClubCreateForm({ onCreated, onCancel }: ClubCreateFormProps) {
  const [name, setName] = useState("");
  const [intro, setIntro] = useState("");
  const [regionSido, setRegionSido] = useState<ClubRegionSido>("seoul");
  const [regionSigungu, setRegionSigungu] = useState("");
  const [joinMode, setJoinMode] = useState<ClubJoinMode>("open");
  const [capacity, setCapacity] = useState<(typeof CLUB_CAPACITIES)[number]>(20);
  const [tagSlugs, setTagSlugs] = useState<string[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function toggleTag(slug: string) {
    setTagSlugs((prev) => {
      if (prev.includes(slug)) return prev.filter((s) => s !== slug);
      if (prev.length >= MAX_TAGS) return prev;
      return [...prev, slug];
    });
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (submitting) return;
    setError(null);
    setSubmitting(true);
    try {
      const result = await createClub({
        name: name.trim(),
        intro: intro.trim(),
        region_sido: regionSido,
        region_sigungu:
          regionSido === "online" ? null : regionSigungu.trim() || null,
        join_mode: joinMode,
        capacity,
        tag_slugs: tagSlugs,
        cover_interest_slug: tagSlugs[0] ?? null,
      });
      if (!result.ok) {
        setError(result.error);
        return;
      }
      onCreated(result.data.club);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form className="ieum-club-create" onSubmit={onSubmit} noValidate>
      <header className="ieum-club-create__head">
        <h2 className="ieum-club-create__title">새 클럽 만들기</h2>
        <p className="ieum-club-create__sub">
          취향이 맞는 사람들과 오래 이어질 모임을 열어 보세요.
        </p>
      </header>

      <label className="ieum-club-create__field">
        <span>클럽 이름</span>
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          maxLength={40}
          minLength={2}
          placeholder="예: 성수 카페 산책"
          required
          disabled={submitting}
        />
      </label>

      <label className="ieum-club-create__field">
        <span>소개</span>
        <textarea
          value={intro}
          onChange={(e) => setIntro(e.target.value)}
          maxLength={280}
          rows={3}
          placeholder="어떤 취향으로 모이는지 짧게 적어 주세요"
          required
          disabled={submitting}
        />
      </label>

      <div className="ieum-club-create__row">
        <label className="ieum-club-create__field">
          <span>지역</span>
          <select
            value={regionSido}
            onChange={(e) => {
              const next = e.target.value as ClubRegionSido;
              setRegionSido(next);
              if (next === "online") setRegionSigungu("");
            }}
            disabled={submitting}
          >
            {CLUB_REGION_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </label>

        <label className="ieum-club-create__field">
          <span>시·군·구 (선택)</span>
          <input
            value={regionSigungu}
            onChange={(e) => setRegionSigungu(e.target.value)}
            maxLength={40}
            placeholder="예: 성동구"
            disabled={submitting || regionSido === "online"}
          />
        </label>
      </div>

      <div className="ieum-club-create__row">
        <label className="ieum-club-create__field">
          <span>가입 방식</span>
          <select
            value={joinMode}
            onChange={(e) => setJoinMode(e.target.value as ClubJoinMode)}
            disabled={submitting}
          >
            {(Object.keys(CLUB_JOIN_MODE_LABELS) as ClubJoinMode[]).map(
              (mode) => (
                <option key={mode} value={mode}>
                  {CLUB_JOIN_MODE_LABELS[mode]}
                </option>
              ),
            )}
          </select>
        </label>

        <label className="ieum-club-create__field">
          <span>정원</span>
          <select
            value={capacity}
            onChange={(e) =>
              setCapacity(Number(e.target.value) as (typeof CLUB_CAPACITIES)[number])
            }
            disabled={submitting}
          >
            {CLUB_CAPACITIES.map((n) => (
              <option key={n} value={n}>
                {n}명
              </option>
            ))}
          </select>
        </label>
      </div>

      <div className="ieum-club-create__field ieum-club-create__field--tags">
        <span>관심사 (1~3개)</span>
        <div
          className="ieum-club-create__tags"
          role="group"
          aria-label="클럽 관심사"
        >
          {INTEREST_CATALOG.map((tag) => {
            const on = tagSlugs.includes(tag.slug);
            const disabled =
              submitting || (!on && tagSlugs.length >= MAX_TAGS);
            return (
              <button
                key={tag.slug}
                type="button"
                className={
                  on
                    ? "ieum-club-create__chip is-selected"
                    : "ieum-club-create__chip"
                }
                aria-pressed={on}
                disabled={disabled}
                onClick={() => toggleTag(tag.slug)}
              >
                {tag.labelKo}
              </button>
            );
          })}
        </div>
        <p className="ieum-club-create__hint" aria-live="polite">
          {tagSlugs.length}/{MAX_TAGS} 선택
        </p>
      </div>

      {error ? (
        <p className="ieum-club-create__error" role="alert">
          {error}
        </p>
      ) : null}

      <div className="ieum-club-create__actions">
        {onCancel ? (
          <button
            type="button"
            className="ieum-club-create__cancel"
            onClick={onCancel}
            disabled={submitting}
          >
            닫기
          </button>
        ) : null}
        <button
          type="submit"
          className="ieum-club-create__submit"
          disabled={submitting || tagSlugs.length < 1}
        >
          {submitting ? "만드는 중…" : "클럽 만들기"}
        </button>
      </div>
    </form>
  );
}
