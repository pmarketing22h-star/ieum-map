"use client";

import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import { PixelAvatar } from "@/components/avatar/PixelAvatar";
import {
  INTEREST_CATALOG,
  loadInterestCatalog,
  type InterestTag,
} from "@/lib/auth/interests";
import { resolveCreateNickname } from "@/lib/auth/room-identity";
import { useAuth } from "@/lib/auth/use-auth";
import { MAX_ROOM_INTEREST_TAGS } from "@/lib/matching";
import type { MapPick } from "@/lib/map/types";
import { compressCoverImage } from "@/lib/rooms/compress-cover";
import { postRoom, setHostTokenOwner } from "@/lib/rooms/client";
import {
  ROOM_CATEGORIES,
  type Room,
  type RoomCategory,
} from "@/lib/rooms/types";
import { getSupabaseAuthClient } from "@/lib/supabase/auth-client";
import {
  canUploadRoomCover,
  COVER_PICK_MAX_BYTES,
  isCoverMime,
  uploadRoomCoverDraft,
} from "@/lib/supabase/storage";
import { useVisualViewportOffset } from "@/lib/ui/use-visual-viewport-offset";

interface CreateRoomShellProps {
  open: boolean;
  draftPick: MapPick | null;
  /** Address / place / “현재 위치” label for the draft pin. */
  draftPickLabel?: string | null;
  onClose: () => void;
  onCreated: (
    room: Room,
    isHost: boolean,
    meta?: { hostDeleteSetupRequired: boolean; hostDeleteSetupHint: string | null },
  ) => void;
}

export function CreateRoomShell({
  open,
  draftPick,
  draftPickLabel = null,
  onClose,
  onCreated,
}: CreateRoomShellProps) {
  const { ready, userId, profile, profileReady } = useAuth();
  const [name, setName] = useState("");
  const [topic, setTopic] = useState("");
  const [category, setCategory] = useState<RoomCategory>(ROOM_CATEGORIES[0]);
  const [intro, setIntro] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  /** Phase 9.1.2 — mobile sheet starts collapsed so the map stays visible while picking. */
  const [sheetExpanded, setSheetExpanded] = useState(false);
  useVisualViewportOffset();
  const [coverPreview, setCoverPreview] = useState<string | null>(null);
  const [coverBlob, setCoverBlob] = useState<Blob | null>(null);
  const [coverMime, setCoverMime] = useState<"image/jpeg" | "image/png" | "image/webp" | null>(
    null,
  );
  const [coverBusy, setCoverBusy] = useState(false);
  const [interestCatalog, setInterestCatalog] = useState<InterestTag[]>([
    ...INTEREST_CATALOG,
  ]);
  const [interestSlugs, setInterestSlugs] = useState<string[]>([]);
  const coverPreviewRef = useRef<string | null>(null);
  /** Blocks double-submit before React re-renders `submitting`. */
  const inFlightRef = useRef(false);
  const storageReady = canUploadRoomCover();

  useEffect(() => {
    if (!open) return;
    setName("");
    setTopic("");
    setCategory(ROOM_CATEGORIES[0]);
    setIntro("");
    setInterestSlugs([]);
    setError(null);
    setSubmitting(false);
    inFlightRef.current = false;
    setCoverBusy(false);
    setCoverBlob(null);
    setCoverMime(null);
    setSheetExpanded(false);
    if (coverPreviewRef.current) {
      URL.revokeObjectURL(coverPreviewRef.current);
      coverPreviewRef.current = null;
    }
    setCoverPreview(null);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    void (async () => {
      const catalog = await loadInterestCatalog();
      if (cancelled) return;
      setInterestCatalog(catalog.length ? catalog : [...INTEREST_CATALOG]);
    })();
    return () => {
      cancelled = true;
    };
  }, [open]);

  function toggleInterest(slug: string) {
    setInterestSlugs((prev) => {
      if (prev.includes(slug)) return prev.filter((s) => s !== slug);
      if (prev.length >= MAX_ROOM_INTEREST_TAGS) return prev;
      return [...prev, slug];
    });
  }

  useEffect(() => {
    return () => {
      if (coverPreviewRef.current) {
        URL.revokeObjectURL(coverPreviewRef.current);
      }
    };
  }, []);

  if (!open) return null;

  async function handleCoverChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;

    if (!isCoverMime(file.type)) {
      setError("JPEG, PNG, WebP 이미지만 올릴 수 있습니다.");
      return;
    }
    if (file.size > COVER_PICK_MAX_BYTES) {
      setError("원본은 3MB 이하만 선택할 수 있습니다.");
      return;
    }

    setCoverBusy(true);
    setError(null);
    try {
      const compressed = await compressCoverImage(file);
      if (coverPreviewRef.current) {
        URL.revokeObjectURL(coverPreviewRef.current);
      }
      coverPreviewRef.current = compressed.previewUrl;
      setCoverPreview(compressed.previewUrl);
      setCoverBlob(compressed.blob);
      setCoverMime(compressed.mime);
    } catch (err) {
      setError(err instanceof Error ? err.message : "이미지 처리에 실패했습니다.");
    } finally {
      setCoverBusy(false);
    }
  }

  function clearCover() {
    if (coverPreviewRef.current) {
      URL.revokeObjectURL(coverPreviewRef.current);
      coverPreviewRef.current = null;
    }
    setCoverPreview(null);
    setCoverBlob(null);
    setCoverMime(null);
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (!draftPick) {
      setError("지도에서 방 위치를 먼저 선택해 주세요.");
      return;
    }
    if (inFlightRef.current || submitting || coverBusy) return;
    // Block create until Auth hydrates — otherwise a logged-in member can
    // create while owner is still guest and lose 「방 삭제」 after refresh.
    if (!ready) {
      setError("로그인 상태를 확인하는 중이에요. 잠시 후 다시 시도해 주세요.");
      return;
    }
    if (userId && !profileReady) {
      setError("프로필을 불러오는 중이에요. 잠시 후 다시 시도해 주세요.");
      return;
    }
    const nickResolved = resolveCreateNickname({
      userId,
      profileReady,
      profile,
    });
    if (!nickResolved.ok) {
      setError(
        nickResolved.reason === "profile_loading"
          ? "프로필을 불러오는 중이에요. 잠시 후 다시 시도해 주세요."
          : "회원 프로필(닉·아바타·관심사)을 먼저 완료해 주세요.",
      );
      return;
    }
    inFlightRef.current = true;
    setSubmitting(true);
    setError(null);
    try {
      let coverUrl: string | null = null;
      if (coverBlob && coverMime) {
        if (!storageReady) {
          throw new Error("Supabase가 없어 커버를 올릴 수 없습니다. 사진 없이 만들어 주세요.");
        }
        coverUrl = await uploadRoomCoverDraft(coverBlob, coverMime);
      }

      let accessToken: string | null = null;
      if (userId) {
        const { data } = await getSupabaseAuthClient().auth.getSession();
        accessToken = data.session?.access_token ?? null;
      }

      const hostOwner = userId
        ? ({ kind: "member", userId } as const)
        : ({ kind: "guest" } as const);
      setHostTokenOwner(hostOwner);

      const { room, isHost, hostDeleteSetupRequired, hostDeleteSetupHint } =
        await postRoom(
          {
            name,
            topic,
            category,
            intro,
            lat: draftPick.lat,
            lng: draftPick.lng,
            createdByNickname: nickResolved.nickname,
            coverUrl,
            interestSlugs,
          },
          { accessToken, hostOwner },
        );
      onCreated(room, isHost, {
        hostDeleteSetupRequired,
        hostDeleteSetupHint,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "방 만들기에 실패했습니다.");
      setSubmitting(false);
      inFlightRef.current = false;
    }
  }

  const authHydrating = !ready;
  const memberProfileBlocking = Boolean(userId) && !profileReady;
  const createBlocked = authHydrating || memberProfileBlocking;
  const locationLine = draftPick
    ? draftPickLabel
      ? `위치 · ${draftPickLabel}`
      : `위치 · ${draftPick.lat.toFixed(5)}, ${draftPick.lng.toFixed(5)}`
    : "주소 검색 · 지도 탭 · 현재 위치로 핀을 놓으세요";

  const panelClass = sheetExpanded
    ? "create-panel create-panel--sheet is-expanded"
    : "create-panel create-panel--sheet is-collapsed";

  return (
    <aside className={panelClass} role="dialog" aria-modal="true" aria-label="방 만들기">
      <div className="create-panel__wave" aria-hidden />
      <header className="create-panel__head">
        <div>
          <p className="create-panel__eyebrow">NEW ROOM</p>
          <h2 className="create-panel__title">방 만들기</h2>
        </div>
        <div className="create-panel__head-actions">
          <button
            type="button"
            className="create-panel__sheet-toggle"
            aria-expanded={sheetExpanded}
            onClick={() => setSheetExpanded((v) => !v)}
          >
            {sheetExpanded ? "지도 보기" : "정보 입력"}
          </button>
          <button
            type="button"
            className="create-panel__close"
            onClick={onClose}
            aria-label="닫기"
          >
            ✕
          </button>
        </div>
      </header>

      <p className="create-panel__hint create-panel__hint--host">
        {locationLine}
        {draftPick ? (
          <span className="create-panel__coords">
            {" "}
            ({draftPick.lat.toFixed(5)}, {draftPick.lng.toFixed(5)})
          </span>
        ) : null}
        {userId && profile?.nickname ? (
          <>
            {" · 방장 "}
            {profile.avatar ? (
              <PixelAvatar
                config={profile.avatar}
                size="xs"
                className="create-panel__host-avatar"
                title={profile.nickname}
              />
            ) : null}
            <strong>{profile.nickname}</strong>
          </>
        ) : null}
      </p>

      {!sheetExpanded ? (
        <div className="create-panel__collapsed-actions">
          <button
            type="button"
            className="create-panel__expand"
            disabled={!draftPick}
            onClick={() => setSheetExpanded(true)}
          >
            {draftPick ? "이 위치로 정보 입력" : "먼저 위치를 선택하세요"}
          </button>
          <p className="create-field__hint">
            핀만으로는 방이 만들어지지 않아요. 정보 입력 후 「방 만들기」로 확정하세요.
          </p>
        </div>
      ) : null}

      {sheetExpanded && authHydrating ? (
        <p className="create-panel__hint" role="status">
          로그인 상태 확인 중… 방장 권한이 올바르게 저장될 때까지 기다려 주세요.
        </p>
      ) : null}
      {sheetExpanded && memberProfileBlocking ? (
        <p className="create-panel__hint" role="status">
          회원 프로필 불러오는 중… 게스트로 만들지 않아요.
        </p>
      ) : null}

      <form
        className={
          sheetExpanded
            ? "create-panel__form"
            : "create-panel__form create-panel__form--hidden"
        }
        onSubmit={handleSubmit}
        aria-hidden={!sheetExpanded}
      >
        <label className="create-field">
          <span>방 이름</span>
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={40}
            placeholder="예: 합정 PIXEL"
            required
          />
        </label>

        <label className="create-field">
          <span>주제 / 카테고리</span>
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value as RoomCategory)}
          >
            {ROOM_CATEGORIES.map((item) => (
              <option key={item} value={item}>
                {item}
              </option>
            ))}
          </select>
        </label>

        <label className="create-field">
          <span>한줄 주제</span>
          <input
            value={topic}
            onChange={(e) => setTopic(e.target.value)}
            maxLength={60}
            placeholder="맵 핀에 보일 짧은 주제"
            required
          />
        </label>

        <label className="create-field">
          <span>소개</span>
          <textarea
            value={intro}
            onChange={(e) => setIntro(e.target.value)}
            maxLength={280}
            rows={3}
            placeholder="어떤 분위기의 방인지 짧게 적어 주세요"
            required
          />
        </label>

        <div className="create-field create-field--interests">
          <span>
            관심사 태그 (선택 · 최대 {MAX_ROOM_INTEREST_TAGS})
          </span>
          <p className="create-field__hint">
            같은 관심사 회원에게 맞춰 보여 줄 태그예요. 없어도 방은 만들어져요.
          </p>
          <div
            className="create-interest-grid"
            role="group"
            aria-label="방 관심사 태그"
          >
            {interestCatalog.map((tag) => {
              const on = interestSlugs.includes(tag.slug);
              const disabled =
                !on && interestSlugs.length >= MAX_ROOM_INTEREST_TAGS;
              return (
                <button
                  key={tag.slug}
                  type="button"
                  className={`create-interest-chip${on ? " is-selected" : ""}`}
                  aria-pressed={on}
                  disabled={disabled || submitting}
                  onClick={() => toggleInterest(tag.slug)}
                >
                  {tag.labelKo}
                </button>
              );
            })}
          </div>
          <p className="create-field__hint" aria-live="polite">
            {interestSlugs.length}/{MAX_ROOM_INTEREST_TAGS} 선택
          </p>
        </div>

        <div className="create-field create-field--cover">
          <span>커버 사진 (선택)</span>
          {storageReady ? (
            <>
              <div className="create-cover">
                {coverPreview ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    className="create-cover__preview"
                    src={coverPreview}
                    alt="선택한 커버 미리보기"
                  />
                ) : (
                  <div className="create-cover__placeholder">사진 없음 · wave 배경</div>
                )}
                <div className="create-cover__actions">
                  <label className="create-cover__pick">
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      onChange={handleCoverChange}
                      disabled={coverBusy || submitting}
                    />
                    {coverBusy ? "압축 중…" : coverPreview ? "다시 고르기" : "사진 고르기"}
                  </label>
                  {coverPreview ? (
                    <button
                      type="button"
                      className="create-cover__clear"
                      onClick={clearCover}
                      disabled={coverBusy || submitting}
                    >
                      제거
                    </button>
                  ) : null}
                </div>
              </div>
              <p className="create-field__hint">
                JPEG/PNG/WebP · 원본 3MB 이하 · 업로드 전 자동 압축(≤500KB)
              </p>
            </>
          ) : (
            <p className="create-field__hint">
              Supabase가 연결되면 커버 사진을 올릴 수 있습니다. 지금은 사진 없이 만들 수 있어요.
            </p>
          )}
        </div>

        {error ? <p className="create-panel__error">{error}</p> : null}

        <div className="create-panel__actions">
          <button type="button" className="create-panel__cancel" onClick={onClose}>
            취소
          </button>
          <button
            type="submit"
            className="create-panel__submit"
            disabled={
              submitting || coverBusy || !draftPick || createBlocked
            }
          >
            {submitting ? "만드는 중…" : "방 만들기"}
          </button>
        </div>
        <p className="create-field__hint create-panel__confirm-hint">
          핀을 놓는 것만으로는 방이 생기지 않습니다. 이 버튼을 눌러야 생성돼요.
        </p>
      </form>
    </aside>
  );
}
