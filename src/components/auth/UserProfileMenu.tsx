"use client";
/* eslint-disable @next/next/no-img-element */

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowUpRight, ChevronDown, LogIn, LogOut, Settings, User } from "lucide-react";
import { useAuth } from "@/core/auth/AuthProvider";

interface UserProfileMenuProps {
  /** Show "워크스페이스 열기" shortcut inside menu (useful on landing page) */
  showWorkspaceLink?: boolean;
  /** Optional fallback display name in local dev mode */
  localFallbackName?: string;
}

export function UserProfileMenu({
  showWorkspaceLink = false,
  localFallbackName = "원장님",
}: UserProfileMenuProps) {
  const { authMode, loading, user, profile, workspace, serverPoints, signOut } = useAuth();
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("mousedown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  // Logged out on Supabase-enabled site -> crisp Login button
  if (authMode === "supabase" && !loading && !user) {
    return (
      <Link
        href="/login"
        className="inline-flex items-center gap-1.5 border border-black bg-black px-2.5 py-1 font-mono-tabular text-[11px] font-medium text-white transition-colors hover:border-accent-hover hover:bg-accent-hover hover:text-accent-hover-fg"
      >
        <LogIn size={11} />
        로그인
      </Link>
    );
  }

  // Loading placeholder
  if (authMode === "supabase" && loading) {
    return (
      <span className="inline-block h-6 w-16 animate-pulse border border-[#E8E8E8] bg-[#FAFAFA]" />
    );
  }

  const displayName = profile?.displayName || localFallbackName;
  const email = profile?.email || (authMode === "local_dev" ? "로컬 데모 모드" : "");
  const avatarUrl = profile?.avatarUrl || "";
  const initial = (profile?.initial || displayName.slice(0, 1) || "U").toUpperCase();

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen(v => !v)}
        aria-expanded={open}
        aria-haspopup="menu"
        className="inline-flex items-center gap-2 border border-[#E8E8E8] bg-white px-2 py-1 text-[11px] text-black transition-colors hover:border-black"
      >
        {avatarUrl ? (
          <img
            src={avatarUrl}
            alt={displayName}
            referrerPolicy="no-referrer"
            className="h-5 w-5 object-cover"
          />
        ) : (
          <span className="inline-flex h-5 w-5 items-center justify-center bg-accent font-mono-tabular text-[10px] font-bold text-accent-fg">
            {initial}
          </span>
        )}
        <span className="hidden max-w-[96px] truncate font-medium sm:inline">{displayName}</span>
        <ChevronDown size={11} className={`text-[#757575] transition-transform ${open ? "rotate-180" : ""}`} />
      </button>

      {open && (
        <div
          role="menu"
          className="absolute right-0 mt-1.5 z-50 w-64 border border-black bg-white p-4 text-left shadow-[0_12px_32px_rgba(0,0,0,0.08)]"
        >
          <div className="flex items-center gap-3 border-b border-[#E8E8E8] pb-3">
            {avatarUrl ? (
              <img
                src={avatarUrl}
                alt={displayName}
                referrerPolicy="no-referrer"
                className="h-9 w-9 shrink-0 border border-[#E8E8E8] object-cover"
              />
            ) : (
              <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center bg-accent font-mono-tabular text-xs font-bold text-accent-fg">
                {initial}
              </span>
            )}
            <div className="min-w-0">
              <div className="truncate text-xs font-semibold text-black">{displayName}</div>
              <div className="truncate font-mono-tabular text-[10px] text-[#757575]">{email}</div>
              <div className="mt-1 flex items-center gap-1.5 font-mono-tabular text-[9px] text-[#A9A9A9]">
                <span className="inline-block h-1.5 w-1.5 bg-accent" />
                {workspace
                  ? `${workspace.name} · ${workspace.role}`
                  : authMode === "supabase"
                    ? `${profile?.provider?.toUpperCase() || "AUTH"} SIGNED IN`
                    : "LOCAL DEV MODE"}
              </div>
            </div>
          </div>

          {typeof serverPoints?.balance === "number" && (
            <div className="flex items-center justify-between border-b border-[#E8E8E8] py-2.5 font-mono-tabular text-[11px]">
              <span className="text-[#757575]">AI CREDITS</span>
              <span className="font-semibold text-black">{serverPoints.balance.toLocaleString()}P</span>
            </div>
          )}

          <div className="mt-2 space-y-1 text-xs">
            {showWorkspaceLink && (
              <Link
                href="/desk"
                onClick={() => setOpen(false)}
                className="flex items-center justify-between px-2 py-1.5 text-black transition-colors hover:bg-[#FAFAFA]"
              >
                <span className="inline-flex items-center gap-2">
                  <User size={13} className="text-[#757575]" /> 워크스페이스 열기
                </span>
                <ArrowUpRight size={12} className="text-[#A9A9A9]" />
              </Link>
            )}
            <Link
              href="/settings"
              onClick={() => setOpen(false)}
              className="flex items-center gap-2 px-2 py-1.5 text-black transition-colors hover:bg-[#FAFAFA]"
            >
              <Settings size={13} className="text-[#757575]" /> 프로필 · 설정
            </Link>

            {authMode === "supabase" ? (
              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  void signOut();
                }}
                className="flex w-full items-center gap-2 border-t border-[#E8E8E8] px-2 pt-2.5 pb-1 text-left text-[#B91C1C] transition-colors hover:bg-[#FEF2F2]"
              >
                <LogOut size={13} /> 로그아웃
              </button>
            ) : (
              <Link
                href="/login"
                onClick={() => setOpen(false)}
                className="flex items-center gap-2 border-t border-[#E8E8E8] px-2 pt-2.5 pb-1 text-[#757575] transition-colors hover:text-black"
              >
                <LogIn size={13} /> 로그인 화면 보기
              </Link>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
