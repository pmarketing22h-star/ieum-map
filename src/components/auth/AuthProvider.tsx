"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import type { AuthChangeEvent, Session, User } from "@supabase/supabase-js";
import { mapAuthErrorMessage } from "@/lib/auth/errors";
import {
  ensureMemberProfileStub,
  fetchMemberProfile,
  type MemberProfileStub,
} from "@/lib/auth/profile";
import { clearPublicProfileCache } from "@/lib/auth/public-profiles";
import { rotateTabSessionId } from "@/lib/guest/identity";
import {
  setHostTokenOwner,
  type HostTokenOwner,
} from "@/lib/rooms/host-token";
import {
  getSupabaseAuthClient,
  hasSupabaseAuthEnv,
} from "@/lib/supabase/auth-client";

export interface AuthState {
  ready: boolean;
  configured: boolean;
  session: Session | null;
  user: User | null;
  /** auth.uid() — sole auth identity. */
  userId: string | null;
  profile: MemberProfileStub | null;
  /**
   * True once the first profiles load for the current session finished
   * (hit or miss). Callers must not treat profile===null as "new member"
   * while this is false.
   */
  profileReady: boolean;
  error: string | null;
}

type AuthContextValue = AuthState & {
  refresh: () => Promise<void>;
  signOut: () => Promise<void>;
  clearError: () => void;
};

const initial: AuthState = {
  ready: false,
  configured: false,
  session: null,
  user: null,
  userId: null,
  profile: null,
  profileReady: false,
  error: null,
};

const AuthContext = createContext<AuthContextValue | null>(null);

function ownerFromUserId(userId: string | null | undefined): HostTokenOwner {
  const id = userId?.trim();
  if (id) return { kind: "member", userId: id };
  return { kind: "guest" };
}

async function loadProfile(
  user: User | null,
): Promise<MemberProfileStub | null> {
  if (!user) return null;
  try {
    await ensureMemberProfileStub(user);
    let profile = await fetchMemberProfile(user.id);
    // One short retry — avoid treating a transient SELECT miss as a new user
    // right after OAuth (would force nickname onboarding + false "taken").
    if (!profile) {
      await new Promise((r) => setTimeout(r, 200));
      profile = await fetchMemberProfile(user.id);
    }
    return profile;
  } catch {
    return null;
  }
}

function applySession(
  session: Session | null,
  profile: MemberProfileStub | null,
): AuthState {
  const user = session?.user ?? null;
  return {
    ready: true,
    configured: true,
    session,
    user,
    userId: user?.id ?? null,
    profile,
    profileReady: true,
    error: null,
  };
}

/**
 * Single Auth subscription for the app — avoids divergent getSession /
 * onAuthStateChange order across duplicate useAuth mounts.
 * Phase 5.5.1: auth epoch guards stale profile apply after logout/switch.
 */
export function AuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AuthState>(initial);
  const authEpochRef = useRef(0);

  const bumpEpoch = useCallback(() => {
    authEpochRef.current += 1;
    return authEpochRef.current;
  }, []);

  const applyGuestHostScope = useCallback(() => {
    setHostTokenOwner({ kind: "guest" });
  }, []);

  const refresh = useCallback(async () => {
    if (!hasSupabaseAuthEnv()) {
      applyGuestHostScope();
      setState({
        ...initial,
        ready: true,
        configured: false,
        profileReady: true,
      });
      return;
    }
    const epoch = bumpEpoch();
    try {
      const sb = getSupabaseAuthClient();
      const { data, error } = await sb.auth.getSession();
      if (epoch !== authEpochRef.current) return;
      if (error) {
        applyGuestHostScope();
        setState({
          ...initial,
          ready: true,
          configured: true,
          profileReady: true,
          error: mapAuthErrorMessage(error),
        });
        return;
      }
      const session = data.session;
      // Clear prior member chrome while profile loads for a new uid.
      setHostTokenOwner(ownerFromUserId(session?.user?.id));
      setState((prev) => ({
        ...prev,
        ready: true,
        configured: true,
        session,
        user: session?.user ?? null,
        userId: session?.user?.id ?? null,
        profile: null,
        profileReady: false,
        error: null,
      }));
      const profile = await loadProfile(session?.user ?? null);
      if (epoch !== authEpochRef.current) return;
      setHostTokenOwner(ownerFromUserId(session?.user?.id));
      setState(applySession(session, profile));
    } catch (error) {
      if (epoch !== authEpochRef.current) return;
      applyGuestHostScope();
      setState({
        ...initial,
        ready: true,
        configured: hasSupabaseAuthEnv(),
        profileReady: true,
        error: mapAuthErrorMessage(error),
      });
    }
  }, [applyGuestHostScope, bumpEpoch]);

  useEffect(() => {
    void refresh();
    if (!hasSupabaseAuthEnv()) return;
    const sb = getSupabaseAuthClient();
    const { data } = sb.auth.onAuthStateChange(
      (_event: AuthChangeEvent, session) => {
        // INITIAL_SESSION / SIGNED_IN / TOKEN_REFRESHED / SIGNED_OUT —
        // always sync from the event session (do not ignore INITIAL_SESSION).
        void (async () => {
          const epoch = bumpEpoch();
          const nextUserId = session?.user?.id ?? null;
          setHostTokenOwner(ownerFromUserId(nextUserId));

          if (!session?.user) {
            // Logout / signed out — drop member chrome immediately; keep
            // per-uid host tokens in storage (scoped) for re-login restore.
            clearPublicProfileCache();
            setState({
              ready: true,
              configured: true,
              session: null,
              user: null,
              userId: null,
              profile: null,
              profileReady: true,
              error: null,
            });
            return;
          }

          // Account switch / sign-in: clear prior member profile until load.
          clearPublicProfileCache();
          setState({
            ready: true,
            configured: true,
            session,
            user: session.user,
            userId: session.user.id,
            profile: null,
            profileReady: false,
            error: null,
          });

          const profile = await loadProfile(session.user);
          if (epoch !== authEpochRef.current) return;
          setHostTokenOwner(ownerFromUserId(session.user.id));
          setState(applySession(session, profile));
        })();
      },
    );
    return () => {
      data.subscription.unsubscribe();
    };
  }, [refresh, bumpEpoch]);

  const signOut = useCallback(async () => {
    const epoch = bumpEpoch();
    if (!hasSupabaseAuthEnv()) {
      applyGuestHostScope();
      clearPublicProfileCache();
      rotateTabSessionId();
      setState({
        ready: true,
        configured: false,
        session: null,
        user: null,
        userId: null,
        profile: null,
        profileReady: true,
        error: null,
      });
      return;
    }
    const sb = getSupabaseAuthClient();
    // Switch host scope to guest *before* signOut completes so UI cannot
    // briefly use member-scoped tokens as the next actor.
    applyGuestHostScope();
    clearPublicProfileCache();
    rotateTabSessionId();
    setState({
      ready: true,
      configured: true,
      session: null,
      user: null,
      userId: null,
      profile: null,
      profileReady: true,
      error: null,
    });
    try {
      await sb.auth.signOut();
    } catch {
      // Local member state already cleared; ignore provider errors.
    }
    if (epoch !== authEpochRef.current) return;
    applyGuestHostScope();
  }, [applyGuestHostScope, bumpEpoch]);

  const clearError = useCallback(() => {
    setState((prev) => ({ ...prev, error: null }));
  }, []);

  const value = useMemo(
    () => ({ ...state, refresh, signOut, clearError }),
    [state, refresh, signOut, clearError],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used within AuthProvider");
  }
  return ctx;
}
