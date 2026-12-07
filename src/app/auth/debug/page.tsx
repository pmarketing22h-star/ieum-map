"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { AuthShell } from "@/components/auth/AuthShell";
import {
  clearAuthDebugRing,
  currentUrlFlags,
  inspectAuthStorageFlags,
  isAuthDebugEnabled,
  readAuthDebugRing,
  type AuthDebugStep,
} from "@/lib/auth/auth-debug";
import {
  readAuthLastAttempt,
  type AuthLastAttempt,
} from "@/lib/auth/last-attempt";
import { useAuth } from "@/lib/auth/use-auth";
import {
  getSupabaseAuthClient,
  hasSupabaseAuthEnv,
} from "@/lib/supabase/auth-client";

type BuildInfo = {
  ok?: boolean;
  vercelEnv?: string | null;
  gitCommitSha?: string | null;
  gitCommitRef?: string | null;
  matchesExpectedTip?: boolean;
  error?: string;
};

/**
 * TEMP Preview diagnosis UI — step flags only.
 * Not a product Auth fix. Remove or keep gated after investigation.
 */
export default function AuthDebugPage() {
  const allowed = isAuthDebugEnabled();
  const auth = useAuth();
  const [steps, setSteps] = useState<AuthDebugStep[]>([]);
  const [lastAttempt, setLastAttempt] = useState<AuthLastAttempt | null>(null);
  const [storage, setStorage] = useState(() => inspectAuthStorageFlags());
  const [urlFlags, setUrlFlags] = useState(() => currentUrlFlags());
  const [build, setBuild] = useState<BuildInfo | null>(null);
  const [liveSession, setLiveSession] = useState<{
    hasSession: boolean;
    hasUser: boolean;
  } | null>(null);

  const refresh = useCallback(() => {
    setSteps(readAuthDebugRing());
    setLastAttempt(readAuthLastAttempt());
    setStorage(inspectAuthStorageFlags());
    setUrlFlags(currentUrlFlags());
    if (hasSupabaseAuthEnv()) {
      void getSupabaseAuthClient()
        .auth.getSession()
        .then(({ data }) => {
          setLiveSession({
            hasSession: Boolean(data.session),
            hasUser: Boolean(data.session?.user?.id),
          });
        });
    } else {
      setLiveSession({ hasSession: false, hasUser: false });
    }
  }, []);

  useEffect(() => {
    if (!allowed) return;
    refresh();
    void fetch("/api/auth/build-info")
      .then((r) => r.json())
      .then((j: BuildInfo) => setBuild(j))
      .catch(() => setBuild({ error: "fetch_failed" }));
    const id = window.setInterval(refresh, 1500);
    return () => window.clearInterval(id);
  }, [allowed, refresh]);

  if (!allowed) {
    return (
      <AuthShell title="Auth debug">
        <p className="auth-shell__copy">
          이 페이지는 Preview / localhost 전용이에요.
        </p>
        <p className="auth-shell__guest">
          <Link href="/">지도로</Link>
        </p>
      </AuthShell>
    );
  }

  return (
    <AuthShell title="Auth debug (TEMP)" eyebrow="PREVIEW DIAGNOSIS">
      <p className="auth-shell__copy">
        Step flags only — no tokens / codes / cookies / PII. Product Auth는
        바꾸지 않는 진단용이에요.
      </p>

      <section className="auth-debug-block">
        <h2>Build</h2>
        <pre className="auth-debug-pre">{JSON.stringify(build, null, 2)}</pre>
      </section>

      <section className="auth-debug-block">
        <h2>URL flags</h2>
        <pre className="auth-debug-pre">{JSON.stringify(urlFlags, null, 2)}</pre>
      </section>

      <section className="auth-debug-block">
        <h2>AuthProvider UI</h2>
        <pre className="auth-debug-pre">
          {JSON.stringify(
            {
              ready: auth.ready,
              configured: auth.configured,
              hasUser: Boolean(auth.userId),
              userIdPrefix: auth.userId ? auth.userId.slice(0, 8) : null,
              hasProfile: Boolean(auth.profile),
              onboardingCompleted: Boolean(auth.profile?.onboardingCompleted),
              hasError: Boolean(auth.error),
            },
            null,
            2,
          )}
        </pre>
      </section>

      <section className="auth-debug-block">
        <h2>getSession() now</h2>
        <pre className="auth-debug-pre">
          {JSON.stringify(liveSession, null, 2)}
        </pre>
      </section>

      <section className="auth-debug-block">
        <h2>Storage presence</h2>
        <pre className="auth-debug-pre">{JSON.stringify(storage, null, 2)}</pre>
      </section>

      <section className="auth-debug-block">
        <h2>Last Google attempt</h2>
        <pre className="auth-debug-pre">
          {lastAttempt
            ? JSON.stringify(lastAttempt, null, 2)
            : "(none — complete one Google login, then reopen /auth/debug)"}
        </pre>
      </section>

      <section className="auth-debug-block">
        <h2>Step ring ({steps.length})</h2>
        <pre className="auth-debug-pre">
          {steps.length === 0
            ? "(empty — run Google login once, then reopen /auth/debug)"
            : JSON.stringify(steps, null, 2)}
        </pre>
      </section>

      <div className="auth-debug-actions">
        <button type="button" className="auth-form__submit" onClick={refresh}>
          Refresh flags
        </button>
        <button
          type="button"
          className="auth-form__submit auth-form__submit--ghost"
          onClick={() => {
            clearAuthDebugRing();
            refresh();
          }}
        >
          Clear step ring
        </button>
      </div>
      <p className="auth-shell__guest">
        <Link href="/login">/login</Link> · <Link href="/">map</Link>
      </p>
    </AuthShell>
  );
}
