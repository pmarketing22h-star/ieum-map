"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { ClubComingSoon } from "@/components/nav/ClubComingSoon";
import { IeumAppNav } from "@/components/nav/IeumAppNav";
import { APP_PATHS } from "@/lib/auth/app-paths";

/**
 * Phase 7.7 — CLUB reserved. Coming-soon modal only (no fake clubs/events/stats).
 */
export default function ClubPage() {
  const router = useRouter();
  const [open, setOpen] = useState(true);

  useEffect(() => {
    setOpen(true);
  }, []);

  return (
    <div className="ieum-home">
      <IeumAppNav active="club" variant="page" />
      <main className="ieum-home__main">
        <header className="ieum-home__hero">
          <h1 className="ieum-home__headline">CLUB</h1>
          <p className="ieum-home__sub">
            같은 취향을 가진 사람들과 이어지는 공간은 준비 중이에요.
          </p>
        </header>
      </main>
      <ClubComingSoon
        open={open}
        onClose={() => {
          setOpen(false);
          router.replace(APP_PATHS.home);
        }}
      />
    </div>
  );
}
