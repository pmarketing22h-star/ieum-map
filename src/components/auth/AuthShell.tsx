"use client";

import Link from "next/link";
import type { ReactNode } from "react";

interface AuthShellProps {
  title: string;
  eyebrow?: string;
  children: ReactNode;
  footer?: ReactNode;
}

/** Cozy auth layout — cream / forest, not purple SaaS. Allows scroll. */
export function AuthShell({
  title,
  eyebrow = "IEUM MAP",
  children,
  footer,
}: AuthShellProps) {
  return (
    <div className="auth-shell">
      <div className="auth-shell__panel">
        <p className="auth-shell__eyebrow">{eyebrow}</p>
        <h1 className="auth-shell__title">{title}</h1>
        {children}
        {footer ? <div className="auth-shell__footer">{footer}</div> : null}
        <p className="auth-shell__guest">
          <Link href="/map">게스트로 지도 둘러보기</Link>
        </p>
      </div>
    </div>
  );
}
