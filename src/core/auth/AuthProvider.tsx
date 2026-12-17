"use client";

import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import type { Session, User } from "@supabase/supabase-js";
import { ArrowLeft, Loader2, LockKeyhole, LogIn, Mail } from "lucide-react";
import { getSupabaseBrowserClient, isSupabaseConfigured } from "@/core/supabase/client";
import { UnideskLogo } from "@/components/brand/UnideskLogo";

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
}

interface AuthContextValue {
  authMode: "supabase" | "local_dev";
  loading: boolean;
  session: Session | null;
  user: User | null;
  workspace: AuthWorkspaceInfo | null;
  serverPoints: ServerAiPointsStatus | null;
  signInWithGoogle: () => Promise<void>;
  signInWithEmail: (email: string, password: string) => Promise<string | null>;
  signUpWithEmail: (email: string, password: string) => Promise<string | null>;
  signOut: () => Promise<void>;
  refreshServerStatus: () => Promise<void>;
  syncPointsBalance: (balance: number) => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    return {
      authMode: isSupabaseConfigured ? "supabase" : "local_dev",
      loading: false,
      session: null,
      user: null,
      workspace: null,
      serverPoints: null,
      signInWithGoogle: async () => {},
      signInWithEmail: async () => null,
      signUpWithEmail: async () => null,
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

  // Login form state
  const [authError, setAuthError] = useState("");
  const [authNotice, setAuthNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [emailMode, setEmailMode] = useState<"signin" | "signup">("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");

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

  const signInWithGoogle = useCallback(async () => {
    if (!supabase) return;
    setBusy(true);
    setAuthError("");
    setAuthNotice("");
    const { error } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: `${window.location.origin}/desk` },
    });
    if (error) {
      setAuthError(error.message);
      setBusy(false);
    }
  }, [supabase]);

  const signInWithEmail = useCallback(
    async (inputEmail: string, inputPassword: string): Promise<string | null> => {
      if (!supabase) return null;
      setBusy(true);
      setAuthError("");
      setAuthNotice("");
      const { error } = await supabase.auth.signInWithPassword({
        email: inputEmail.trim(),
        password: inputPassword,
      });
      setBusy(false);
      if (error) {
        setAuthError(error.message);
        return error.message;
      }
      return null;
    },
    [supabase]
  );

  const signUpWithEmail = useCallback(
    async (inputEmail: string, inputPassword: string): Promise<string | null> => {
      if (!supabase) return null;
      setBusy(true);
      setAuthError("");
      setAuthNotice("");
      const { error } = await supabase.auth.signUp({
        email: inputEmail.trim(),
        password: inputPassword,
        options: { emailRedirectTo: `${window.location.origin}/desk` },
      });
      setBusy(false);
      if (error) {
        setAuthError(error.message);
        return error.message;
      }
      setAuthNotice("인증 메일을 발송했습니다. 이메일 확인 후 로그인해 주세요.");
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

  const value = useMemo<AuthContextValue>(
    () => ({
      authMode: isSupabaseConfigured ? "supabase" : "local_dev",
      loading,
      session,
      user: session?.user ?? null,
      workspace,
      serverPoints,
      signInWithGoogle,
      signInWithEmail,
      signUpWithEmail,
      signOut,
      refreshServerStatus,
      syncPointsBalance,
    }),
    [
      loading,
      session,
      workspace,
      serverPoints,
      signInWithGoogle,
      signInWithEmail,
      signUpWithEmail,
      signOut,
      refreshServerStatus,
      syncPointsBalance,
    ]
  );

  // Loading state while verifying Supabase session
  if (isSupabaseConfigured && loading) {
    return (
      <AuthContext.Provider value={value}>
        <div className="flex h-screen w-screen flex-col items-center justify-center gap-3 bg-white text-black">
          <Loader2 size={20} className="animate-spin text-accent" />
          <span className="font-mono-tabular text-[11px] text-[#757575]">
            VERIFYING WORKSPACE SESSION…
          </span>
        </div>
      </AuthContext.Provider>
    );
  }

  // Editorial Auth Gate when Supabase is configured and user is not signed in
  if (isSupabaseConfigured && !session) {
    return (
      <AuthContext.Provider value={value}>
        <main className="flex min-h-screen w-full flex-col justify-between bg-white px-5 py-8 text-black sm:px-8">
          <div className="mx-auto flex w-full max-w-[1220px] items-center justify-between">
            <Link href="/" className="focus:outline-none">
              <UnideskLogo size="sm" showTagline />
            </Link>
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 font-mono-tabular text-[11px] text-[#757575] transition-colors hover:text-black"
            >
              <ArrowLeft size={12} /> LANDING
            </Link>
          </div>

          <section className="mx-auto my-auto w-full max-w-[420px] border border-[#E8E8E8] bg-white p-7 sm:p-9">
            <div className="flex items-center gap-2 font-mono-tabular text-[10px] text-[#757575]">
              <span className="inline-block h-1.5 w-1.5 bg-accent" />
              WORKSPACE AUTHENTICATION
            </div>

            <h1 className="mt-3 text-2xl font-semibold tracking-[-0.03em] text-black">
              유니데스크 로그인
            </h1>
            <p className="mt-1.5 text-xs leading-relaxed text-[#757575]">
              학원 데이터와 AI 크레딧 보호를 위해 승인된 계정으로 로그인해 주세요.
            </p>

            <div className="mt-6 space-y-4">
              <button
                type="button"
                disabled={busy}
                onClick={() => void signInWithGoogle()}
                className="flex w-full items-center justify-center gap-2 bg-black px-4 py-3 text-xs font-medium text-white transition-colors hover:bg-accent-hover hover:text-accent-hover-fg disabled:opacity-40"
              >
                {busy ? <Loader2 size={14} className="animate-spin" /> : <LogIn size={14} />}
                Google 계정으로 계속하기
              </button>

              <div className="flex items-center gap-3 py-1">
                <span className="h-px flex-1 bg-[#E8E8E8]" />
                <span className="font-mono-tabular text-[10px] text-[#A9A9A9]">OR EMAIL</span>
                <span className="h-px flex-1 bg-[#E8E8E8]" />
              </div>

              <form
                onSubmit={e => {
                  e.preventDefault();
                  if (emailMode === "signin") {
                    void signInWithEmail(email, password);
                  } else {
                    void signUpWithEmail(email, password);
                  }
                }}
                className="space-y-3"
              >
                <div>
                  <label className="font-mono-tabular text-[10px] text-[#A9A9A9]">EMAIL</label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={e => setEmail(e.target.value)}
                    placeholder="teacher@academy.kr"
                    className="mt-1 w-full border-b border-[#D1D1D1] bg-transparent py-1.5 text-xs text-black placeholder:text-[#A9A9A9] focus:border-black focus:outline-none"
                  />
                </div>
                <div>
                  <label className="font-mono-tabular text-[10px] text-[#A9A9A9]">PASSWORD</label>
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={password}
                    onChange={e => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="mt-1 w-full border-b border-[#D1D1D1] bg-transparent py-1.5 text-xs text-black placeholder:text-[#A9A9A9] focus:border-black focus:outline-none"
                  />
                </div>
                <button
                  type="submit"
                  disabled={busy}
                  className="flex w-full items-center justify-center gap-1.5 border border-black bg-white px-4 py-2.5 text-xs font-medium text-black transition-colors hover:bg-black hover:text-white disabled:opacity-40"
                >
                  <Mail size={13} />
                  {emailMode === "signin" ? "이메일로 로그인" : "이메일로 회원가입"}
                </button>
              </form>

              <div className="flex items-center justify-between pt-1 text-[11px] text-[#757575]">
                <button
                  type="button"
                  onClick={() => {
                    setEmailMode(m => (m === "signin" ? "signup" : "signin"));
                    setAuthError("");
                    setAuthNotice("");
                  }}
                  className="underline underline-offset-4 hover:text-black"
                >
                  {emailMode === "signin" ? "계정이 없으신가요? 회원가입" : "이미 계정이 있으신가요? 로그인"}
                </button>
                <span className="inline-flex items-center gap-1 font-mono-tabular text-[10px] text-[#A9A9A9]">
                  <LockKeyhole size={11} /> JWT PROTECTED
                </span>
              </div>

              {authError && (
                <div role="alert" className="border-l-2 border-[#B91C1C] bg-[#FEF2F2] px-3 py-2 text-xs text-[#991B1B]">
                  {authError}
                </div>
              )}
              {authNotice && (
                <div className="border-l-2 border-accent bg-[#FAFAFA] px-3 py-2 text-xs text-black">
                  {authNotice}
                </div>
              )}
            </div>
          </section>

          <div className="mx-auto flex w-full max-w-[1220px] items-center justify-between font-mono-tabular text-[10px] text-[#A9A9A9]">
            <span>© 2026 unidesk</span>
            <span>SUPABASE AUTH · SERVER-SIDE API GUARD</span>
          </div>
        </main>
      </AuthContext.Provider>
    );
  }

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
