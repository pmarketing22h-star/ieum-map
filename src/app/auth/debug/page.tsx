"use client";

/**
 * TEMP Preview diagnosis for Phase 5.2 profile persist.
 * No tokens / API keys / email in UI or stored evidence.
 */

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { AuthShell } from "@/components/auth/AuthShell";
import { guestAvatarIdFromConfig } from "@/lib/avatar/palette";
import { DEFAULT_PIXEL_AVATAR } from "@/lib/avatar/types";
import {
  fetchRemoteMemberProfile,
  saveMemberNickname,
} from "@/lib/auth/profile";
import {
  PERSIST_EVIDENCE_KEY,
  readPersistEvidence,
  recordPersistEvidence,
  type PersistEvidence,
} from "@/lib/auth/persist-evidence";
import {
  hasLocalProfileBasics,
  readLocalMemberNickname,
} from "@/lib/auth/profile-local";
import { useAuth } from "@/lib/auth/use-auth";
import {
  getSupabaseAuthClient,
  hasSupabaseAuthEnv,
} from "@/lib/supabase/auth-client";
import { getSupabasePublicKey } from "@/lib/supabase/client";

interface BuildInfo {
  sha: string;
  shaShort: string;
  supabaseHost: string;
  supabaseRef: string;
  expectedRef: string;
  refMatch: boolean;
  hasSupabaseUrl: boolean;
  vercelEnv: string | null;
}

export default function AuthDebugPage() {
  const { ready, user, userId, profile, refresh } = useAuth();
  const [build, setBuild] = useState<BuildInfo | null>(null);
  const [buildErr, setBuildErr] = useState<string | null>(null);
  const [evidence, setEvidence] = useState<PersistEvidence | null>(null);
  const [remoteJson, setRemoteJson] = useState<string>("(not loaded)");
  const [probeLog, setProbeLog] = useState<string>("");
  const [busy, setBusy] = useState(false);

  const reloadEvidence = useCallback(() => {
    setEvidence(readPersistEvidence());
  }, []);

  useEffect(() => {
    void (async () => {
      try {
        const res = await fetch("/api/auth/build-info", { cache: "no-store" });
        if (!res.ok) {
          setBuildErr(`build-info HTTP ${res.status}`);
          return;
        }
        setBuild((await res.json()) as BuildInfo);
      } catch (e) {
        setBuildErr(e instanceof Error ? e.message : String(e));
      }
    })();
    reloadEvidence();
  }, [reloadEvidence]);

  async function loadRemote() {
    if (!userId) return;
    const remote = await fetchRemoteMemberProfile(userId);
    setRemoteJson(
      remote ? JSON.stringify(remote, null, 2) : "null (no DB row)",
    );
    reloadEvidence();
  }

  /** Raw REST INSERT — captures HTTP status + body. Token never rendered. */
  async function rawInsertProbe() {
    if (!user || !userId) return;
    setBusy(true);
    setProbeLog("running…");
    try {
      const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
      const anon = getSupabasePublicKey();
      if (!url || !anon) {
        setProbeLog("missing NEXT_PUBLIC_SUPABASE_URL or anon/publishable key");
        return;
      }
      const sb = getSupabaseAuthClient();
      const { data: sess, error: sessErr } = await sb.auth.getSession();
      if (sessErr || !sess.session?.access_token) {
        setProbeLog(
          `no session: ${sessErr?.message || "missing access_token"}`,
        );
        return;
      }
      const token = sess.session.access_token;
      const nick = `dbg${userId.replace(/-/g, "").slice(0, 8)}`;
      const avatar = DEFAULT_PIXEL_AVATAR;
      const body = {
        user_id: userId,
        nickname: nick,
        avatar_id: guestAvatarIdFromConfig(avatar),
        avatar_json: avatar,
      };
      const res = await fetch(`${url.replace(/\/$/, "")}/rest/v1/profiles`, {
        method: "POST",
        headers: {
          apikey: anon,
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
          Prefer: "return=representation",
        },
        body: JSON.stringify(body),
      });
      const text = await res.text();
      let parsed: unknown = text;
      try {
        parsed = JSON.parse(text);
      } catch {
        /* keep text */
      }
      const errObj =
        parsed && typeof parsed === "object" && !Array.isArray(parsed)
          ? (parsed as Record<string, unknown>)
          : null;
      recordPersistEvidence({
        op: "probe",
        ok: res.ok,
        httpStatus: res.status,
        code: errObj && typeof errObj.code === "string" ? errObj.code : null,
        message:
          errObj && typeof errObj.message === "string"
            ? errObj.message
            : text.slice(0, 240),
        details:
          errObj && typeof errObj.details === "string" ? errObj.details : null,
        hint: errObj && typeof errObj.hint === "string" ? errObj.hint : null,
        userIdPrefix: userId.slice(0, 8),
        payloadKeys: Object.keys(body),
        rowCountAfter: Array.isArray(parsed) ? parsed.length : res.ok ? 1 : 0,
        note: "raw REST INSERT Prefer return=representation",
      });
      setProbeLog(
        JSON.stringify(
          {
            httpStatus: res.status,
            ok: res.ok,
            body: parsed,
            payloadKeys: Object.keys(body),
            nicknameUsed: nick,
          },
          null,
          2,
        ),
      );
      reloadEvidence();
      await loadRemote();
    } catch (e) {
      setProbeLog(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  async function appSaveProbe() {
    if (!user || !userId) return;
    setBusy(true);
    try {
      const nick =
        readLocalMemberNickname(userId) ||
        `dbg${userId.replace(/-/g, "").slice(0, 8)}`;
      const result = await saveMemberNickname(user, nick);
      setProbeLog(JSON.stringify(result, null, 2));
      reloadEvidence();
      await refresh();
      await loadRemote();
    } finally {
      setBusy(false);
    }
  }

  const localNick = userId ? readLocalMemberNickname(userId) : null;
  const localBasics = userId ? hasLocalProfileBasics(userId) : false;

  return (
    <AuthShell title="Auth Debug" eyebrow="TEMP · PREVIEW">
      <p className="auth-shell__copy">
        Phase 5.2 persist diagnosis. No tokens/keys/email shown.
      </p>

      <section className="auth-form" style={{ marginTop: "1rem" }}>
        <h2 className="auth-shell__eyebrow">Build / project</h2>
        {buildErr ? <p className="auth-form__error">{buildErr}</p> : null}
        <pre className="auth-shell__hint" style={{ whiteSpace: "pre-wrap" }}>
          {build
            ? JSON.stringify(build, null, 2)
            : "loading /api/auth/build-info…"}
        </pre>
        {build && !build.refMatch ? (
          <p className="auth-form__error" role="alert">
            supabaseRef ≠ expected ieum-preview ({build.expectedRef}). Saves may
            hit another project while Table Editor on ieum-preview stays at 0
            rows.
          </p>
        ) : null}
      </section>

      <section className="auth-form" style={{ marginTop: "1rem" }}>
        <h2 className="auth-shell__eyebrow">Session (safe)</h2>
        <pre className="auth-shell__hint" style={{ whiteSpace: "pre-wrap" }}>
          {JSON.stringify(
            {
              ready,
              configured: hasSupabaseAuthEnv(),
              loggedIn: Boolean(user && userId),
              userIdPrefix: userId ? userId.slice(0, 8) : null,
              persistedToDb: profile?.persistedToDb ?? false,
              profileNickname: profile?.nickname ?? null,
              hasLocalDraftNick: Boolean(localNick),
              hasLocalBasics: localBasics,
            },
            null,
            2,
          )}
        </pre>
      </section>

      <section className="auth-form" style={{ marginTop: "1rem" }}>
        <h2 className="auth-shell__eyebrow">Actions</h2>
        <button
          type="button"
          className="auth-form__submit"
          disabled={!userId || busy}
          onClick={() => void loadRemote()}
        >
          Re-SELECT own profiles row
        </button>
        <button
          type="button"
          className="auth-form__submit auth-form__submit--ghost"
          disabled={!userId || busy}
          onClick={() => void rawInsertProbe()}
        >
          Raw REST INSERT probe
        </button>
        <button
          type="button"
          className="auth-form__submit auth-form__submit--ghost"
          disabled={!userId || busy}
          onClick={() => void appSaveProbe()}
        >
          App saveMemberNickname probe
        </button>
      </section>

      <section className="auth-form" style={{ marginTop: "1rem" }}>
        <h2 className="auth-shell__eyebrow">Remote row</h2>
        <pre className="auth-shell__hint" style={{ whiteSpace: "pre-wrap" }}>
          {remoteJson}
        </pre>
      </section>

      <section className="auth-form" style={{ marginTop: "1rem" }}>
        <h2 className="auth-shell__eyebrow">Last evidence</h2>
        <pre className="auth-shell__hint" style={{ whiteSpace: "pre-wrap" }}>
          {evidence
            ? JSON.stringify(evidence, null, 2)
            : `(none in sessionStorage ${PERSIST_EVIDENCE_KEY})`}
        </pre>
        <pre className="auth-shell__hint" style={{ whiteSpace: "pre-wrap" }}>
          {probeLog || "(no probe log yet)"}
        </pre>
      </section>

      <p className="auth-shell__guest">
        <Link href="/onboarding">← onboarding</Link> · <Link href="/">map</Link>
      </p>
    </AuthShell>
  );
}
