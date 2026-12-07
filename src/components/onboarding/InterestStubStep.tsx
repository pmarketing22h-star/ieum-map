"use client";

interface InterestStubStepProps {
  onContinue: () => void;
  onBack: () => void;
  /** Jump to nickname step to UPDATE existing DB profile via normal UI. */
  onEditProfile?: () => void;
  nickname?: string | null;
}

/**
 * Phase 5.3 placeholder — does NOT mark onboarding_completed.
 * Soft-complete + map is owned by the parent wizard after this step.
 */
export function InterestStubStep({
  onContinue,
  onBack,
  onEditProfile,
  nickname,
}: InterestStubStepProps) {
  return (
    <div className="onboard-step">
      <p className="auth-shell__copy">
        <strong>관심사</strong> 태그는 다음 단계(Phase 5.3)에서 고를 수 있어요.
        지금은 지도를 먼저 둘러봐도 괜찮아요.
      </p>
      {nickname ? (
        <p className="auth-shell__hint">
          현재 닉네임: <strong>{nickname}</strong>
        </p>
      ) : null}
      <ul className="onboard-interest-stub">
        <li>K-POP · 패션 · 음악/영화</li>
        <li>스포츠 · 일상 · 축제/공연</li>
        <li>전시 · 문화 체험</li>
      </ul>
      <p className="auth-shell__hint">
        이 화면을 지나도 온보딩은 &quot;완료&quot;로 표시되지 않아요. 관심사 저장은 5.3에서
        이어집니다.
      </p>
      {onEditProfile ? (
        <button
          type="button"
          className="auth-form__submit auth-form__submit--ghost"
          onClick={onEditProfile}
        >
          닉네임·아바타 수정
        </button>
      ) : null}
      <div className="onboard-step__actions">
        <button
          type="button"
          className="auth-form__submit auth-form__submit--ghost"
          onClick={onBack}
        >
          뒤로
        </button>
        <button type="button" className="auth-form__submit" onClick={onContinue}>
          지도로 가기
        </button>
      </div>
    </div>
  );
}
