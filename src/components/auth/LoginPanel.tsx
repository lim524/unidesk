"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowLeft, Loader2, LockKeyhole, LogIn, Mail } from "lucide-react";
import { useAuth } from "@/core/auth/AuthProvider";
import { UnideskLogo } from "@/components/brand/UnideskLogo";

export function LoginPanel({ showBackLink = true }: { showBackLink?: boolean }) {
  const { authMode, signInWithGoogle, signInWithEmail, signUpWithEmail } = useAuth();
  const [busy, setBusy] = useState(false);
  const [authError, setAuthError] = useState("");
  const [authNotice, setAuthNotice] = useState("");
  const [emailMode, setEmailMode] = useState<"signin" | "signup">("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");

  async function handleGoogle() {
    setBusy(true);
    setAuthError("");
    setAuthNotice("");
    const err = await signInWithGoogle();
    if (err) {
      setAuthError(err);
      setBusy(false);
    }
  }

  async function handleEmailSubmit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setAuthError("");
    setAuthNotice("");
    if (emailMode === "signin") {
      const err = await signInWithEmail(email, password);
      if (err) setAuthError(err);
    } else {
      const err = await signUpWithEmail(email, password);
      if (err) {
        setAuthError(err);
      } else {
        setAuthNotice("인증 메일을 발송했습니다. 이메일 확인 후 로그인해 주세요.");
      }
    }
    setBusy(false);
  }

  return (
    <main className="flex min-h-screen w-full flex-col justify-between bg-white px-5 py-8 text-black sm:px-8">
      <div className="mx-auto flex w-full max-w-[1220px] items-center justify-between">
        <Link href="/" className="focus:outline-none">
          <UnideskLogo size="sm" showTagline />
        </Link>
        {showBackLink && (
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 font-mono-tabular text-[11px] text-[#757575] transition-colors hover:text-black"
          >
            <ArrowLeft size={12} /> LANDING
          </Link>
        )}
      </div>

      <section className="mx-auto my-auto w-full max-w-[420px] border border-[#E8E8E8] bg-white p-7 sm:p-9">
        <div className="flex items-center gap-2 font-mono-tabular text-[10px] text-[#757575]">
          <span className="inline-block h-1.5 w-1.5 bg-accent" />
          WORKSPACE AUTHENTICATION
        </div>

        <h1 className="mt-3 text-2xl font-semibold tracking-[-0.03em] text-black">
          {emailMode === "signin" ? "유니데스크 로그인" : "유니데스크 회원가입"}
        </h1>
        <p className="mt-1.5 text-xs leading-relaxed text-[#757575]">
          학원 데이터와 AI 크레딧 보호를 위해 승인된 계정으로 로그인해 주세요.
        </p>

        {authMode === "local_dev" && (
          <div className="mt-4 border-l-2 border-accent bg-[#FAFAFA] px-3 py-2.5 text-[11px] leading-relaxed text-[#555555]">
            현재 로컬 개발 모드(Supabase 미설정)입니다.{" "}
            <Link href="/desk" className="font-semibold text-black underline underline-offset-2">
              워크스페이스로 바로 이동 →
            </Link>
          </div>
        )}

        <div className="mt-6 space-y-4">
          <button
            type="button"
            disabled={busy || authMode === "local_dev"}
            onClick={() => void handleGoogle()}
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

          <form onSubmit={e => void handleEmailSubmit(e)} className="space-y-3">
            <div>
              <label className="font-mono-tabular text-[10px] text-[#A9A9A9]">EMAIL</label>
              <input
                type="email"
                required
                disabled={authMode === "local_dev"}
                value={email}
                onChange={e => setEmail(e.target.value)}
                placeholder="teacher@academy.kr"
                className="mt-1 w-full border-b border-[#D1D1D1] bg-transparent py-1.5 text-xs text-black placeholder:text-[#A9A9A9] focus:border-black focus:outline-none disabled:opacity-50"
              />
            </div>
            <div>
              <label className="font-mono-tabular text-[10px] text-[#A9A9A9]">PASSWORD</label>
              <input
                type="password"
                required
                minLength={6}
                disabled={authMode === "local_dev"}
                value={password}
                onChange={e => setPassword(e.target.value)}
                placeholder="6자 이상 입력"
                className="mt-1 w-full border-b border-[#D1D1D1] bg-transparent py-1.5 text-xs text-black placeholder:text-[#A9A9A9] focus:border-black focus:outline-none disabled:opacity-50"
              />
            </div>
            <button
              type="submit"
              disabled={busy || authMode === "local_dev"}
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
  );
}
