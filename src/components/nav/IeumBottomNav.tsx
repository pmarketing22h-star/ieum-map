"use client";

import Link from "next/link";
import { APP_PATHS } from "@/lib/auth/app-paths";
import type { IeumNavSpace } from "./IeumAppNav";

const BOTTOM_ITEMS: {
  id: IeumNavSpace;
  label: string;
  short: string;
  href: string;
}[] = [
  { id: "home", label: "HOME", short: "홈", href: APP_PATHS.home },
  { id: "map", label: "MAP", short: "맵", href: APP_PATHS.map },
  { id: "club", label: "CLUB", short: "클럽", href: APP_PATHS.club },
  { id: "for-you", label: "FOR YOU", short: "추천", href: APP_PATHS.forYou },
  { id: "my", label: "MY ROOM", short: "내방", href: APP_PATHS.my },
];

interface IeumBottomNavProps {
  active: IeumNavSpace;
  /** Map overlay uses a slightly lighter shell so the canvas peeks through. */
  overlay?: boolean;
}

/**
 * Phase 9.1 — fixed mobile bottom shell (HOME / MAP / CLUB / FOR YOU / MY ROOM).
 * Desktop keeps the top `IeumAppNav` links; this bar is CSS-hidden ≥721px.
 */
export function IeumBottomNav({ active, overlay = false }: IeumBottomNavProps) {
  return (
    <nav
      className={
        overlay
          ? "ieum-bottom-nav ieum-bottom-nav--overlay"
          : "ieum-bottom-nav"
      }
      aria-label="I:EUM 하단 메뉴"
    >
      <ul className="ieum-bottom-nav__list">
        {BOTTOM_ITEMS.map((item) => {
          const isActive = active === item.id;
          return (
            <li key={item.id} className="ieum-bottom-nav__item">
              <Link
                href={item.href}
                className={
                  isActive
                    ? "ieum-bottom-nav__link is-active"
                    : "ieum-bottom-nav__link"
                }
                aria-current={isActive ? "page" : undefined}
                title={item.label}
              >
                <span className="ieum-bottom-nav__label" aria-hidden="true">
                  {item.short}
                </span>
                <span className="ieum-bottom-nav__full">{item.label}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
