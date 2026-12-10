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
import { fetchOwnInterestSlugs } from "@/lib/auth/interests";
import { shouldRetainProfileDuringSoftSync } from "@/lib/auth/onboarding";
import {
  ensureMemberProfileStub,
  fetchMemberProfile,
  type MemberProfileStub,
} from "@/lib/auth/profile";
import { clearPublicProfileCache } from "@/lib/auth/public-profiles";
import {
  deleteMemberSave,
  fetchOwnMemberSaves,
  insertMemberSave,
  memberSaveRowFromInsert,
  savedKeysFromRows,
  type MemberSaveInsert,
  type MemberSaveRow,
  type SaveToggleResult,
} from "@/lib/auth/saves";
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
  /**
   * Phase 6.1 — own interest slugs only (never peers). null = guest / cleared.
   * Loaded once per session / MY ROOM change — not on every map pan.
   */
  ownInterestSlugs: string[] | null;
  /** True after first own-interests fetch attempt for current uid (or guest). */
  interestsReady: boolean;
  /**
   * Phase 7.2/7.4 — own saved canonical keys only (never peers).
   * Derived from ownSavedRows (one shared SELECT). null = guest / cleared.
   * Not on map pan/zoom/marker.
   */
  ownSavedKeys: ReadonlySet<string> | null;
  /**
   * Phase 7.4 — own member_saves snapshot rows (newest-first, ≤500).
   * Same load as keys; null = guest / cleared / not loaded.
   */
  ownSavedRows: readonly MemberSaveRow[] | null;
  /** True after first own-saves fetch attempt for current uid (or guest). */
  savesReady: boolean;
  /** Last saves fetch failed (rows stay null); UI may show error + retry. */
  savesError: string | null;
  error: string | null;
}

type AuthContextValue = AuthState & {
  refresh: () => Promise<void>;
  /** Re-fetch own profile_interests (MY ROOM edit). No-op for guests. */
  refreshInterests: () => Promise<void>;
  /** Re-fetch own member_saves keys. No-op for guests. */
  refreshSaves: () => Promise<void>;
  /**
   * Save or unsave from shared Set. Local Set updates only on success.
   * Guests → login prompt result. Ignores stale prior-account responses.
   */
  toggleSave: (snapshot: MemberSaveInsert) => Promise<SaveToggleResult>;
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
  ownInterestSlugs: null,
  interestsReady: false,
  ownSavedKeys: null,
  ownSavedRows: null,
  savesReady: false,
  savesError: null,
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
  ownInterestSlugs: string[] | null,
  interestsReady: boolean,
  ownSavedRows: readonly MemberSaveRow[] | null,
  savesReady: boolean,
  savesError: string | null = null,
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
    ownInterestSlugs,
    interestsReady,
    ownSavedKeys: ownSavedRows ? savedKeysFromRows(ownSavedRows) : null,
    ownSavedRows,
    savesReady,
    savesError,
    error: null,
  };
}

async function loadOwnInterests(
  userId: string | null,
  profile: MemberProfileStub | null,
): Promise<string[] | null> {
  if (!userId || !profile?.onboardingCompleted) return null;
  const slugs = await fetchOwnInterestSlugs(userId);
  return slugs ?? [];
}

async function loadOwnSaves(
  userId: string | null,
  profile: MemberProfileStub | null,
): Promise<{
  rows: readonly MemberSaveRow[] | null;
  error: string | null;
}> {
  if (!userId || !profile?.onboardingCompleted) {
    return { rows: null, error: null };
  }
  const rows = await fetchOwnMemberSaves(userId);
  if (!rows) {
    return {
      rows: null,
      error: "저장 목록을 불러오지 못했어요. 다시 시도해 주세요.",
    };
  }
  return { rows, error: null };
}

/**
 * Single Auth subscription for the app — avoids divergent getSession /
 * onAuthStateChange order across duplicate useAuth mounts.
 * Phase 5.5.1: auth epoch guards stale profile apply after logout/switch.
 */

const CLEAR_SAVES_STATE = {
  ownSavedKeys: null as ReadonlySet<string> | null,
  ownSavedRows: null as readonly MemberSaveRow[] | null,
  savesReady: true,
  savesError: null as string | null,
};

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
        interestsReady: true,
        ownInterestSlugs: null,
        ...CLEAR_SAVES_STATE,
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
          interestsReady: true,
          ownInterestSlugs: null,
          ...CLEAR_SAVES_STATE,
          error: mapAuthErrorMessage(error),
        });
        return;
      }
      const session = data.session;
      const nextUserId = session?.user?.id ?? null;
      // Clear prior member chrome while profile loads for a new uid.
      // Same-uid soft refresh: keep prior profile painted so onboarding /
      // MY ROOM do not unmount (Phase 8.6.4 flicker).
      setHostTokenOwner(ownerFromUserId(nextUserId));
      setState((prev) => {
        const sameUser = shouldRetainProfileDuringSoftSync(
          prev.userId,
          nextUserId,
        );
        return {
          ...prev,
          ready: true,
          configured: true,
          session,
          user: session?.user ?? null,
          userId: nextUserId,
          profile: sameUser ? prev.profile : null,
          profileReady: sameUser ? prev.profileReady : false,
          ownInterestSlugs: sameUser ? prev.ownInterestSlugs : null,
          interestsReady: sameUser ? prev.interestsReady : false,
          ownSavedKeys: sameUser ? prev.ownSavedKeys : null,
          ownSavedRows: sameUser ? prev.ownSavedRows : null,
          savesReady: sameUser ? prev.savesReady : false,
          savesError: sameUser ? prev.savesError : null,
          error: null,
        };
      });
      const profile = await loadProfile(session?.user ?? null);
      if (epoch !== authEpochRef.current) return;
      const ownInterestSlugs = await loadOwnInterests(
        session?.user?.id ?? null,
        profile,
      );
      if (epoch !== authEpochRef.current) return;
      const saves = await loadOwnSaves(session?.user?.id ?? null, profile);
      if (epoch !== authEpochRef.current) return;
      setHostTokenOwner(ownerFromUserId(session?.user?.id));
      setState(
        applySession(
          session,
          profile,
          ownInterestSlugs,
          true,
          saves.rows,
          true,
          saves.error,
        ),
      );
    } catch (error) {
      if (epoch !== authEpochRef.current) return;
      applyGuestHostScope();
      setState({
        ...initial,
        ready: true,
        configured: hasSupabaseAuthEnv(),
        profileReady: true,
        interestsReady: true,
        ownInterestSlugs: null,
        ...CLEAR_SAVES_STATE,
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
              ownInterestSlugs: null,
              interestsReady: true,
              ...CLEAR_SAVES_STATE,
              error: null,
            });
            return;
          }

          // Account switch / first sign-in: clear prior member chrome.
          // TOKEN_REFRESHED / same uid: keep profile painted (8.6.4 flicker).
          clearPublicProfileCache();
          setState((prev) => {
            const sameUser = shouldRetainProfileDuringSoftSync(
              prev.userId,
              session.user.id,
            );
            return {
              ready: true,
              configured: true,
              session,
              user: session.user,
              userId: session.user.id,
              profile: sameUser ? prev.profile : null,
              profileReady: sameUser ? prev.profileReady : false,
              ownInterestSlugs: sameUser ? prev.ownInterestSlugs : null,
              interestsReady: sameUser ? prev.interestsReady : false,
              ownSavedKeys: sameUser ? prev.ownSavedKeys : null,
              ownSavedRows: sameUser ? prev.ownSavedRows : null,
              savesReady: sameUser ? prev.savesReady : false,
              savesError: sameUser ? prev.savesError : null,
              error: null,
            };
          });

          const profile = await loadProfile(session.user);
          if (epoch !== authEpochRef.current) return;
          const ownInterestSlugs = await loadOwnInterests(
            session.user.id,
            profile,
          );
          if (epoch !== authEpochRef.current) return;
          const saves = await loadOwnSaves(session.user.id, profile);
          if (epoch !== authEpochRef.current) return;
          setHostTokenOwner(ownerFromUserId(session.user.id));
          setState(
            applySession(
              session,
              profile,
              ownInterestSlugs,
              true,
              saves.rows,
              true,
              saves.error,
            ),
          );
        })();
      },
    );
    return () => {
      data.subscription.unsubscribe();
    };
  }, [refresh, bumpEpoch]);

  const refreshInterests = useCallback(async () => {
    const userId = state.userId;
    const profile = state.profile;
    if (!userId || !profile?.onboardingCompleted) {
      setState((prev) => ({
        ...prev,
        ownInterestSlugs: null,
        interestsReady: true,
      }));
      return;
    }
    const epoch = authEpochRef.current;
    const slugs = await loadOwnInterests(userId, profile);
    if (epoch !== authEpochRef.current) return;
    setState((prev) => ({
      ...prev,
      ownInterestSlugs: slugs,
      interestsReady: true,
    }));
  }, [state.userId, state.profile]);

  const refreshSaves = useCallback(async () => {
    const userId = state.userId;
    const profile = state.profile;
    if (!userId || !profile?.onboardingCompleted) {
      setState((prev) => ({
        ...prev,
        ownSavedKeys: null,
        ownSavedRows: null,
        savesReady: true,
        savesError: null,
      }));
      return;
    }
    const epoch = authEpochRef.current;
    const saves = await loadOwnSaves(userId, profile);
    if (epoch !== authEpochRef.current) return;
    setState((prev) => ({
      ...prev,
      ownSavedKeys: saves.rows ? savedKeysFromRows(saves.rows) : null,
      ownSavedRows: saves.rows,
      savesReady: true,
      savesError: saves.error,
    }));
  }, [state.userId, state.profile]);

  const toggleSave = useCallback(
    async (snapshot: MemberSaveInsert): Promise<SaveToggleResult> => {
      const userId = state.userId;
      if (!userId) {
        return {
          ok: false,
          saved: false,
          reason: "저장하려면 로그인해 주세요.",
          code: "guest",
        };
      }
      const epoch = authEpochRef.current;
      const key = snapshot.canonical_key;
      const currentlySaved = Boolean(state.ownSavedKeys?.has(key));

      const result = currentlySaved
        ? await deleteMemberSave(userId, key)
        : await insertMemberSave(userId, snapshot);

      // Ignore stale prior-account responses after logout / switch.
      if (epoch !== authEpochRef.current) {
        return {
          ok: false,
          saved: currentlySaved,
          reason: "세션이 바뀌었어요. 다시 시도해 주세요.",
          code: "unknown",
        };
      }

      if (!result.ok) {
        // Fail → keep Set/rows unchanged (no optimistic rollback needed).
        return result;
      }

      setState((prev) => {
        // Drop updates if uid changed mid-flight.
        if (prev.userId !== userId) return prev;
        const nextKeys = new Set(prev.ownSavedKeys ?? []);
        let nextRows = [...(prev.ownSavedRows ?? [])];
        if (result.saved) {
          nextKeys.add(key);
          if (!nextRows.some((r) => r.canonical_key === key)) {
            nextRows = [memberSaveRowFromInsert(snapshot), ...nextRows];
          }
        } else {
          nextKeys.delete(key);
          nextRows = nextRows.filter((r) => r.canonical_key !== key);
        }
        return {
          ...prev,
          ownSavedKeys: nextKeys,
          ownSavedRows: nextRows,
          savesReady: true,
          savesError: null,
        };
      });
      return result;
    },
    [state.userId, state.ownSavedKeys],
  );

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
        ownInterestSlugs: null,
        interestsReady: true,
        ...CLEAR_SAVES_STATE,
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
      ownInterestSlugs: null,
      interestsReady: true,
      ...CLEAR_SAVES_STATE,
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
    () => ({
      ...state,
      refresh,
      refreshInterests,
      refreshSaves,
      toggleSave,
      signOut,
      clearError,
    }),
    [
      state,
      refresh,
      refreshInterests,
      refreshSaves,
      toggleSave,
      signOut,
      clearError,
    ],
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
