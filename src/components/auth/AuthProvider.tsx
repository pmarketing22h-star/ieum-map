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
import { authLog } from "@/lib/auth/auth-log";
import { mapAuthErrorMessage } from "@/lib/auth/errors";
import {
  ensureMemberProfileStub,
  fetchMemberProfile,
  type MemberProfileStub,
} from "@/lib/auth/profile";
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
  error: null,
};

const AuthContext = createContext<AuthContextValue | null>(null);

async function loadProfile(
  user: User | null,
): Promise<MemberProfileStub | null> {
  if (!user) return null;
  try {
    await ensureMemberProfileStub(user);
    return await fetchMemberProfile(user.id);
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
      setState({ ...initial, ready: true, configured: false });
      authLog("session", "refresh_unconfigured");
      return;
    }
    try {
      const sb = getSupabaseAuthClient();
      const { data, error } = await sb.auth.getSession();
      if (error) {
        authLog("session", "refresh_error", { name: error.name });
        setState({
          ...initial,
          ready: true,
          configured: true,
          error: mapAuthErrorMessage(error),
        });
        return;
      }
      const session = data.session;
      const profile = await loadProfile(session?.user ?? null);
      authLog("session", "refresh_ok", {
        hasSession: Boolean(session),
        hasUser: Boolean(session?.user?.id),
      });
      setState(applySession(session, profile));
    } catch (error) {
      setState({
        ...initial,
        ready: true,
        configured: hasSupabaseAuthEnv(),
        error: mapAuthErrorMessage(error),
      });
    }
  }, []);

  useEffect(() => {
    void refresh();
    if (!hasSupabaseAuthEnv()) return;
    const sb = getSupabaseAuthClient();
    const { data } = sb.auth.onAuthStateChange(
      (event: AuthChangeEvent, session) => {
        authLog("session", "auth_event", {
          event,
          hasSession: Boolean(session),
          hasUser: Boolean(session?.user?.id),
        });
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
    authLog("session", "signed_out");
    setState({
      ready: true,
      configured: true,
      session: null,
      user: null,
      userId: null,
      profile: null,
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
