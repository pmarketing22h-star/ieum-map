"use client";

import {
  isIosLike,
  setInstallDismissed,
  type BeforeInstallPromptEventLike,
} from "@/lib/pwa/install";

interface IeumInstallPromptProps {
  deferredPrompt: BeforeInstallPromptEventLike | null;
  onDismissed: () => void;
  onInstalled: () => void;
}

/**
 * Phase 10 — cream · deep-green install chip.
 * Android Chrome: beforeinstallprompt button when available.
 * iOS Safari: Share → Add to Home Screen guidance (no BIP).
 * QR / external install still works — this is optional guidance only.
 */
export function IeumInstallPrompt({
  deferredPrompt,
  onDismissed,
  onInstalled,
}: IeumInstallPromptProps) {
  const ios = typeof window !== "undefined" ? isIosLike() : false;
  const canPrompt = Boolean(deferredPrompt);

  async function handleInstall() {
    if (!deferredPrompt) return;
    try {
      await deferredPrompt.prompt();
      const choice = await deferredPrompt.userChoice;
      if (choice.outcome === "accepted") {
        onInstalled();
      }
    } catch {
      /* user dismissed or browser blocked */
    }
  }

  function handleDismiss() {
    setInstallDismissed();
    onDismissed();
  }

  return (
    <aside
      className="ieum-pwa-install"
      role="dialog"
      aria-label="홈 화면에 I:EUM 설치"
    >
      <div className="ieum-pwa-install__pixel" aria-hidden>
        ◆
      </div>
      <div className="ieum-pwa-install__body">
        <p className="ieum-pwa-install__eyebrow">I:EUM APP</p>
        <p className="ieum-pwa-install__title">홈 화면에 추가하기</p>
        {canPrompt ? (
          <p className="ieum-pwa-install__copy">
            설치하면 앱처럼 바로 열 수 있어요. Google 로그인·맵·채팅·클럽은
            그대로입니다.
          </p>
        ) : ios ? (
          <ol className="ieum-pwa-install__steps">
            <li>
              하단 <strong>공유</strong> 버튼을 탭하세요
            </li>
            <li>
              <strong>홈 화면에 추가</strong>를 선택하세요
            </li>
            <li>아이콘 이름으로 <strong>I:EUM</strong>이 보여요</li>
          </ol>
        ) : (
          <p className="ieum-pwa-install__copy">
            브라우저 메뉴에서 <strong>앱 설치</strong> 또는{" "}
            <strong>홈 화면에 추가</strong>를 찾아 주세요. QR로 연 Preview
            주소에서도 같은 방법으로 설치할 수 있어요.
          </p>
        )}
        <div className="ieum-pwa-install__actions">
          {canPrompt ? (
            <button
              type="button"
              className="ieum-pwa-install__primary"
              onClick={() => void handleInstall()}
            >
              지금 설치
            </button>
          ) : null}
          <button
            type="button"
            className="ieum-pwa-install__ghost"
            onClick={handleDismiss}
          >
            나중에
          </button>
        </div>
      </div>
    </aside>
  );
}
