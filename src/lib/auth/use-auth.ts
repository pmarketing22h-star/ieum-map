"use client";

import { useCallback, useEffect, useState } from "react";
import type { Session, User } from "@supabase/supabase-js";
import {
  getSupabaseAuthClient,
  hasSupabaseAuthEnv,
} from "@/lib/supabase/auth-client";
import { mapAuthErrorMessage } from "./errors";
import {
  ensureMemberProfileStub,
  fetchMemberProfile,
  type MemberProfileStub,
} from "./profile";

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

const initial: AuthState = {
  ready: false,
  configured: false,
  session: null,
  user: null,
  userId: null,
  profile: null,
  error: null,
};

async function loadProfile(user: User | null): Promise<MemberProfileStub | null> {
  if (!user) return null;
  // Best-effort stub; never blocks Auth if SQL not applied.
  await ensureMemberProfileStub(user);
  return fetchMemberProfile(user.id);
}

/**
 * Member Auth state (Google OAuth). Independent from guest JoinGate / hostToken.
 * Does not transfer guest room ownership on login. Never treats email as public id.
 */
export function useAuth(): AuthState & {
  refresh: () => Promise<void>;
  signOut: () => Promise<void>;
  clearError: () => void;
} {
  const [state, setState] = useState<AuthState>(initial);

  const refresh = useCallback(async () => {
    if (!hasSupabaseAuthEnv()) {
      setState({
        ...initial,
        ready: true,
        configured: false,
      });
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
          error: mapAuthErrorMessage(error),
        });
        return;
      }
      const session = data.session;
      const user = session?.user ?? null;
      const profile = await loadProfile(user);
      setState({
        ready: true,
        configured: true,
        session,
        user,
        userId: user?.id ?? null,
        profile,
        error: null,
      });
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
    const { data } = sb.auth.onAuthStateChange((_event, session) => {
      const user = session?.user ?? null;
      void (async () => {
        const profile = await loadProfile(user);
        setState((prev) => ({
          ...prev,
          ready: true,
          configured: true,
          session,
          user,
          userId: user?.id ?? null,
          profile,
          error: null,
        }));
      })();
    });
    return () => {
      data.subscription.unsubscribe();
    };
  }, [refresh]);

  const signOut = useCallback(async () => {
    if (!hasSupabaseAuthEnv()) return;
    const sb = getSupabaseAuthClient();
    await sb.auth.signOut();
    // Guest localStorage / hostToken intentionally untouched.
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

  return { ...state, refresh, signOut, clearError };
}
