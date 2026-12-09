"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import { PixelAvatar } from "@/components/avatar/PixelAvatar";
import { ClubComingSoon } from "@/components/nav/ClubComingSoon";
import { APP_PATHS } from "@/lib/auth/app-paths";
import { publicMemberLabel } from "@/lib/auth/profile";
import { useAuth } from "@/lib/auth/use-auth";

export type IeumNavSpace = "home" | "map" | "my" | "club" | "for-you";

interface IeumAppNavProps {
  /** Highlighted space; defaults from pathname. */
  active?: IeumNavSpace;
  /**
   * `page` — full bar for HOME / MY / FOR YOU.
   * `overlay` — compact floating chrome for MAP (does not steal canvas).
   */
  variant?: "page" | "overlay";
}

const NAV_ITEMS: {
  id: IeumNavSpace;
  label: string;
  href?: string;
  clubSoon?: boolean;
}[] = [
  { id: "home", label: "HOME", href: APP_PATHS.home },
  { id: "map", label: "MAP", href: APP_PATHS.map },
  { id: "my", label: "MY ROOM", href: APP_PATHS.my },
  { id: "club", label: "CLUB", clubSoon: true },
  { id: "for-you", label: "FOR YOU", href: APP_PATHS.forYou },
];

function spaceFromPath(pathname: string | null): IeumNavSpace {
  if (!pathname) return "home";
  if (pathname === APP_PATHS.home || pathname.startsWith(`${APP_PATHS.home}/`)) {
    return "home";
  }
  if (pathname === APP_PATHS.map || pathname.startsWith("/room/")) return "map";
  if (pathname === APP_PATHS.my || pathname.startsWith(`${APP_PATHS.my}/`)) {
    return "my";
  }
  if (pathname === APP_PATHS.forYou) return "for-you";
  if (pathname === APP_PATHS.club) return "club";
  return "home";
}

/**
 * Phase 7.7 — shared I:EUM nav (logo → HOME, spaces, avatar menu, logout).
 */
export function IeumAppNav({
  active: activeProp,
  variant = "page",
}: IeumAppNavProps) {
  const pathname = usePathname();
  const router = useRouter();
  const {
    ready,
    configured,
    user,
    userId,
    profile,
    profileReady,
    signOut,
  } = useAuth();
  const [menuOpen, setMenuOpen] = useState(false);
  const [clubOpen, setClubOpen] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const menuBtnId = useId();
  const menuId = useId();

  const active = activeProp ?? spaceFromPath(pathname);

  useEffect(() => {
    setMenuOpen(false);
    setMobileOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!menuOpen) return;
    function onDoc(e: MouseEvent) {
      if (!menuRef.current?.contains(e.target as Node)) setMenuOpen(false);
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setMenuOpen(false);
    }
    document.addEventListener("mousedown", onDoc);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDoc);
      window.removeEventListener("keydown", onKey);
    };
  }, [menuOpen]);

  async function handleLogout() {
    setMenuOpen(false);
    await signOut();
    router.replace(APP_PATHS.landing);
  }

  const memberReady = Boolean(
    ready && configured && user && userId && profileReady,
  );
  const label =
    memberReady && userId ? publicMemberLabel(profile, userId) : null;
  const pixelAvatar = memberReady ? profile?.avatar ?? null : null;
  const profileHref =
    memberReady && profile?.onboardingCompleted
      ? APP_PATHS.my
      : memberReady
        ? APP_PATHS.onboarding
        : APP_PATHS.landing;

  const rootClass =
    variant === "overlay" ? "ieum-nav ieum-nav--overlay" : "ieum-nav";

  return (
    <>
      <nav className={rootClass} aria-label="I:EUM 주요 메뉴">
        <Link
          href={APP_PATHS.home}
          className="ieum-nav__logo"
          title="HOME"
          aria-label="I:EUM HOME"
        >
          {/* eslint-disable-next-line @next/next/no-img-element -- brand SVG */}
          <img
            src="/brand/ieum-logo.svg"
            alt="I:EUM"
            width={140}
            height={42}
          />
        </Link>

        <button
          type="button"
          className="ieum-nav__burger"
          aria-expanded={mobileOpen}
          aria-controls="ieum-nav-links"
          onClick={() => setMobileOpen((v) => !v)}
        >
          {mobileOpen ? "닫기" : "메뉴"}
        </button>

        <ul
          id="ieum-nav-links"
          className={
            mobileOpen
              ? "ieum-nav__links ieum-nav__links--open"
              : "ieum-nav__links"
          }
        >
          {NAV_ITEMS.map((item) => {
            const isActive = active === item.id;
            if (item.clubSoon) {
              return (
                <li key={item.id}>
                  <button
                    type="button"
                    className={
                      isActive
                        ? "ieum-nav__link is-active"
                        : "ieum-nav__link"
                    }
                    aria-current={isActive ? "page" : undefined}
                    onClick={() => {
                      setMobileOpen(false);
                      setClubOpen(true);
                    }}
                  >
                    {item.label}
                  </button>
                </li>
              );
            }
            return (
              <li key={item.id}>
                <Link
                  href={item.href!}
                  className={
                    isActive ? "ieum-nav__link is-active" : "ieum-nav__link"
                  }
                  aria-current={isActive ? "page" : undefined}
                  onClick={() => setMobileOpen(false)}
                >
                  {item.label}
                </Link>
              </li>
            );
          })}
        </ul>

        <div className="ieum-nav__account" ref={menuRef}>
          {!ready || (configured && user && userId && !profileReady) ? (
            <span className="ieum-nav__muted" aria-live="polite">
              …
            </span>
          ) : !configured || !user || !userId ? (
            <Link href={APP_PATHS.landing} className="ieum-nav__login">
              로그인
            </Link>
          ) : (
            <>
              <button
                type="button"
                id={menuBtnId}
                className="ieum-nav__avatar-btn"
                aria-haspopup="menu"
                aria-expanded={menuOpen}
                aria-controls={menuId}
                title={label ?? "프로필"}
                onClick={() => setMenuOpen((v) => !v)}
              >
                {pixelAvatar ? (
                  <PixelAvatar
                    config={pixelAvatar}
                    size="xs"
                    className="ieum-nav__avatar"
                    title={label ?? undefined}
                  />
                ) : (
                  <span className="ieum-nav__avatar-fallback" aria-hidden>
                    ◇
                  </span>
                )}
                <span className="ieum-nav__nick">{label}</span>
              </button>
              {menuOpen ? (
                <div
                  id={menuId}
                  className="ieum-nav__menu"
                  role="menu"
                  aria-labelledby={menuBtnId}
                >
                  <Link
                    href={profileHref}
                    role="menuitem"
                    className="ieum-nav__menu-item"
                    onClick={() => setMenuOpen(false)}
                  >
                    {profile?.onboardingCompleted
                      ? "MY ROOM · 프로필"
                      : "온보딩 이어하기"}
                  </Link>
                  <Link
                    href={APP_PATHS.home}
                    role="menuitem"
                    className="ieum-nav__menu-item"
                    onClick={() => setMenuOpen(false)}
                  >
                    HOME
                  </Link>
                  <button
                    type="button"
                    role="menuitem"
                    className="ieum-nav__menu-item ieum-nav__menu-item--danger"
                    onClick={() => {
                      void handleLogout();
                    }}
                  >
                    로그아웃
                  </button>
                </div>
              ) : null}
            </>
          )}
        </div>
      </nav>
      <ClubComingSoon open={clubOpen} onClose={() => setClubOpen(false)} />
    </>
  );
}
