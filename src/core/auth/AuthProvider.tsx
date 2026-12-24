"use client";

import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import type { Session, User } from "@supabase/supabase-js";
import { Loader2 } from "lucide-react";
import { getSupabaseBrowserClient, isSupabaseConfigured } from "@/core/supabase/client";
import { LoginPanel } from "@/components/auth/LoginPanel";

export interface AuthWorkspaceInfo {
  id: string;
  name: string;
  role: "owner" | "staff" | string;
}

export interface ServerAiPointsStatus {
  balance: number;
  total_used?: number;
  enforce_balance?: boolean;
  is_blocked?: boolean;
  allowed?: boolean;
  plan_code?: string;
  plan_expires_at?: string | null;
}

export interface UserProfileView {
  displayName: string;
  email: string;
  avatarUrl: string;
  initial: string;
  provider: string;
}

interface AuthContextValue {
  authMode: "supabase" | "local_dev";
  loading: boolean;
  session: Session | null;
  user: User | null;
  profile: UserProfileView | null;
  workspace: AuthWorkspaceInfo | null;
  serverPoints: ServerAiPointsStatus | null;
  signInWithGoogle: () => Promise<string | null>;
  signInWithEmail: (email: string, password: string) => Promise<string | null>;
  signUpWithEmail: (email: string, password: string) => Promise<string | null>;
  updateProfile: (patch: { fullName?: string; avatarUrl?: string | null }) => Promise<string | null>;
  signOut: () => Promise<void>;
  refreshServerStatus: () => Promise<void>;
  syncPointsBalance: (balance: number) => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function deriveProfile(user: User | null): UserProfileView | null {
  if (!user) return null;
  const meta = (user.user_metadata ?? {}) as Record<string, unknown>;
  const email = user.email ?? "";
  const rawName =
    (typeof meta.full_name === "string" && meta.full_name.trim()) ||
    (typeof meta.name === "string" && meta.name.trim()) ||
    email.split("@")[0] ||
    "선생님";
  const avatarUrl =
    (typeof meta.custom_avatar_url === "string" && meta.custom_avatar_url) ||
    (typeof meta.avatar_url === "string" && meta.avatar_url) ||
    (typeof meta.picture === "string" && meta.picture) ||
    "";
  const provider = String(user.app_metadata?.provider || "email");
  return {
    displayName: rawName,
    email,
    avatarUrl,
    initial: rawName.slice(0, 1).toUpperCase(),
    provider,
  };
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    return {
      authMode: isSupabaseConfigured ? "supabase" : "local_dev",
      loading: false,
      session: null,
      user: null,
      profile: null,
      workspace: null,
      serverPoints: null,
      signInWithGoogle: async () => null,
      signInWithEmail: async () => null,
      signUpWithEmail: async () => null,
      updateProfile: async () => null,
      signOut: async () => {},
      refreshServerStatus: async () => {},
      syncPointsBalance: () => {},
    };
  }
  return ctx;
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const supabase = useMemo(() => getSupabaseBrowserClient(), []);
  const [loading, setLoading] = useState(isSupabaseConfigured);
  const [session, setSession] = useState<Session | null>(null);
  const [workspace, setWorkspace] = useState<AuthWorkspaceInfo | null>(null);
  const [serverPoints, setServerPoints] = useState<ServerAiPointsStatus | null>(null);

  const loadWorkspaceAndPoints = useCallback(
    async (activeSession: Session | null) => {
      if (!supabase || !activeSession) {
        setWorkspace(null);
        setServerPoints(null);
        return;
      }

      const [wsRes, ptRes] = await Promise.all([
        supabase.rpc("cosmath_get_my_workspace").then(
          r => r,
          () => ({ data: null, error: null })
        ),
        supabase.rpc("cosmath_get_ai_points_status").then(
          r => r,
          () => ({ data: null, error: null })
        ),
      ]);

      if (!wsRes.error && wsRes.data && typeof wsRes.data === "object") {
        setWorkspace(wsRes.data as AuthWorkspaceInfo);
      } else {
        setWorkspace(null);
      }

      if (!ptRes.error && ptRes.data && typeof ptRes.data === "object") {
        const d = ptRes.data as ServerAiPointsStatus;
        if (typeof d.balance === "number") {
          setServerPoints(d);
          return;
        }
      }

      // Fallback to standalone UNIDESK wallet RPC when cosmath_* tables are not installed
      const unideskPtRes = await supabase.rpc("unidesk_get_my_points").then(
        r => r,
        () => ({ data: null, error: null })
      );
      if (!unideskPtRes.error && unideskPtRes.data && typeof unideskPtRes.data === "object") {
        const d = unideskPtRes.data as ServerAiPointsStatus & { ok?: boolean };
        if (typeof d.balance === "number") {
          setServerPoints({
            balance: d.balance,
            plan_code: d.plan_code,
            plan_expires_at: d.plan_expires_at ?? null,
            allowed: true,
          });
        }
      }
    },
    [supabase]
  );

  useEffect(() => {
    if (!supabase) {
      setLoading(false);
      return;
    }

    let alive = true;
    void supabase.auth.getSession().then(async ({ data }) => {
      if (!alive) return;
      setSession(data.session);
      await loadWorkspaceAndPoints(data.session);
      if (alive) setLoading(false);
    });

    const { data: sub } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession);
      window.setTimeout(() => {
        if (alive) void loadWorkspaceAndPoints(nextSession);
      }, 0);
    });

    return () => {
      alive = false;
      sub.subscription.unsubscribe();
    };
  }, [supabase, loadWorkspaceAndPoints]);

  const signInWithGoogle = useCallback(async (): Promise<string | null> => {
    if (!supabase) return "Supabase가 설정되지 않았습니다.";
    const { error } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: `${window.location.origin}/desk` },
    });
    return error?.message ?? null;
  }, [supabase]);

  const signInWithEmail = useCallback(
    async (inputEmail: string, inputPassword: string): Promise<string | null> => {
      if (!supabase) return "Supabase가 설정되지 않았습니다.";
      const { error } = await supabase.auth.signInWithPassword({
        email: inputEmail.trim(),
        password: inputPassword,
      });
      return error?.message ?? null;
    },
    [supabase]
  );

  const signUpWithEmail = useCallback(
    async (inputEmail: string, inputPassword: string): Promise<string | null> => {
      if (!supabase) return "Supabase가 설정되지 않았습니다.";
      const { error } = await supabase.auth.signUp({
        email: inputEmail.trim(),
        password: inputPassword,
        options: { emailRedirectTo: `${window.location.origin}/desk` },
      });
      return error?.message ?? null;
    },
    [supabase]
  );

  const updateProfile = useCallback(
    async (patch: { fullName?: string; avatarUrl?: string | null }): Promise<string | null> => {
      if (!supabase) return "로컬 개발 모드에서는 프로필을 서버에 저장할 수 없습니다.";
      const data: Record<string, unknown> = {};
      if (typeof patch.fullName === "string") {
        data.full_name = patch.fullName.trim();
      }
      if (patch.avatarUrl !== undefined) {
        data.custom_avatar_url = patch.avatarUrl || "";
      }
      const { data: updated, error } = await supabase.auth.updateUser({ data });
      if (error) return error.message;
      if (updated.user) {
        setSession(prev => (prev ? { ...prev, user: updated.user } : prev));
      }
      return null;
    },
    [supabase]
  );

  const signOut = useCallback(async () => {
    if (!supabase) return;
    await supabase.auth.signOut();
    setSession(null);
    setWorkspace(null);
    setServerPoints(null);
  }, [supabase]);

  const refreshServerStatus = useCallback(async () => {
    await loadWorkspaceAndPoints(session);
  }, [loadWorkspaceAndPoints, session]);

  const syncPointsBalance = useCallback((balance: number) => {
    setServerPoints(prev => (prev ? { ...prev, balance } : { balance }));
  }, []);

  const profile = useMemo(() => deriveProfile(session?.user ?? null), [session?.user]);

  const value = useMemo<AuthContextValue>(
    () => ({
      authMode: isSupabaseConfigured ? "supabase" : "local_dev",
      loading,
      session,
      user: session?.user ?? null,
      profile,
      workspace,
      serverPoints,
      signInWithGoogle,
      signInWithEmail,
      signUpWithEmail,
      updateProfile,
      signOut,
      refreshServerStatus,
      syncPointsBalance,
    }),
    [
      loading,
      session,
      profile,
      workspace,
      serverPoints,
      signInWithGoogle,
      signInWithEmail,
      signUpWithEmail,
      updateProfile,
      signOut,
      refreshServerStatus,
      syncPointsBalance,
    ]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

/**
 * Protects workspace routes (`/(workspace)/*`) when Supabase Auth is configured.
 */
export function WorkspaceAuthGate({ children }: { children: React.ReactNode }) {
  const { authMode, loading, session } = useAuth();

  if (authMode === "supabase" && loading) {
    return (
      <div className="flex h-screen w-screen flex-col items-center justify-center gap-3 bg-white text-black">
        <Loader2 size={20} className="animate-spin text-accent" />
        <span className="font-mono-tabular text-[11px] text-[#757575]">
          VERIFYING WORKSPACE SESSION…
        </span>
      </div>
    );
  }

  if (authMode === "supabase" && !session) {
    return <LoginPanel />;
  }

  return <>{children}</>;
}
