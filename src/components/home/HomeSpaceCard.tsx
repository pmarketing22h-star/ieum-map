"use client";

import Link from "next/link";
import type { KeyboardEvent } from "react";

export type HomeSpaceId = "map" | "my" | "club" | "for-you";

interface HomeSpaceCardProps {
  id: HomeSpaceId;
  title: string;
  description: string;
  artSrc: string;
  artAlt: string;
  href?: string;
  featured?: boolean;
  accent?: "sage" | "wood" | "lavender" | "forest";
  badge?: string;
  onActivate?: () => void;
}

/**
 * Full-surface clickable space card (mouse + keyboard).
 */
export function HomeSpaceCard({
  id,
  title,
  description,
  artSrc,
  artAlt,
  href,
  featured = false,
  accent = "sage",
  badge,
  onActivate,
}: HomeSpaceCardProps) {
  const className = [
    "ieum-home-card",
    `ieum-home-card--${accent}`,
    featured ? "ieum-home-card--featured" : "",
    `ieum-home-card--${id}`,
  ]
    .filter(Boolean)
    .join(" ");

  const body = (
    <>
      <div className="ieum-home-card__art">
        {/* eslint-disable-next-line @next/next/no-img-element -- original pixel SVG */}
        <img src={artSrc} alt={artAlt} width={480} height={220} />
      </div>
      <div className="ieum-home-card__copy">
        <div className="ieum-home-card__title-row">
          <h2 className="ieum-home-card__title">{title}</h2>
          {badge ? <span className="ieum-home-card__badge">{badge}</span> : null}
        </div>
        <p className="ieum-home-card__desc">{description}</p>
      </div>
    </>
  );

  if (href) {
    return (
      <Link href={href} className={className} data-space={id}>
        {body}
      </Link>
    );
  }

  function onKeyDown(e: KeyboardEvent<HTMLButtonElement>) {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      onActivate?.();
    }
  }

  return (
    <button
      type="button"
      className={className}
      data-space={id}
      onClick={onActivate}
      onKeyDown={onKeyDown}
    >
      {body}
    </button>
  );
}
