"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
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
 */
export function AuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AuthState>(initial);

  const refresh = useCallback(async () => {
    if (!hasSupabaseAuthEnv()) {
      setState({ ...initial, ready: true, configured: false, profileReady: true });
      return;
    }
    try {
      const sb = getSupabaseAuthClient();
      const { data, error } = await sb.auth.getSession();
      if (error) {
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
      const profile = await loadProfile(session?.user ?? null);
      setState(applySession(session, profile));
    } catch (error) {
      setState({
        ...initial,
        ready: true,
        configured: hasSupabaseAuthEnv(),
        profileReady: true,
        error: mapAuthErrorMessage(error),
      });
    }
  }, []);

  useEffect(() => {
    void refresh();
    if (!hasSupabaseAuthEnv()) return;
    const sb = getSupabaseAuthClient();
    const { data } = sb.auth.onAuthStateChange(
      (_event: AuthChangeEvent, session) => {
        // INITIAL_SESSION / SIGNED_IN / TOKEN_REFRESHED / SIGNED_OUT —
        // always sync from the event session (do not ignore INITIAL_SESSION).
        void (async () => {
          const profile = await loadProfile(session?.user ?? null);
          setState(applySession(session, profile));
        })();
      },
    );
    return () => {
      data.subscription.unsubscribe();
    };
  }, [refresh]);

  const signOut = useCallback(async () => {
    if (!hasSupabaseAuthEnv()) return;
    const sb = getSupabaseAuthClient();
    await sb.auth.signOut();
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
  }, []);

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
