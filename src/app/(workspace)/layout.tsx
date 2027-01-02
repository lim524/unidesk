"use client";

import { useEffect } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { motion } from "framer-motion";
import { UnideskLogo } from "@/components/brand/UnideskLogo";
import { UserProfileMenu } from "@/components/auth/UserProfileMenu";
import { LiveKstClock, RollLink } from "@/components/motion/MathiPrimitives";
import { WorkspaceAuthGate, useAuth } from "@/core/auth/AuthProvider";
import { UnideskStoreProvider, useUnidesk } from "@/core/store/UnideskStoreProvider";
import { GlobalCopilotSidebar } from "@/components/copilot/GlobalCopilotSidebar";

const NAV_ITEMS = [
  { href: "/desk", no: "01", label: "Desk", kor: "오늘의 데스크" },
  { href: "/students", no: "02", label: "Students", kor: "학생 시트" },
  { href: "/studio", no: "03", label: "Studio", kor: "AI 템플릿" },
  { href: "/problems", no: "04", label: "Problems", kor: "문제 · 시험지" },
  { href: "/analytics", no: "05", label: "Analytics", kor: "데이터 분석" },
  { href: "/chat", no: "06", label: "Chat", kor: "AI 채팅" },
  { href: "/memo", no: "07", label: "Memo", kor: "메모 · 인수인계" },
  { href: "/tools", no: "08", label: "Tools", kor: "기타 기능" },
  { href: "/settings", no: "09", label: "Settings", kor: "설정" },
];

function WorkspaceShellInner({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { workspace, serverPoints } = useAuth();
  const { state, cloudSync, copilotOpen, setCopilotOpen, setUiContext } = useUnidesk();

  useEffect(() => {
    setUiContext(prev => ({ ...prev, route: pathname || "/desk" }));
  }, [pathname, setUiContext]);

  const pendingApprovals = state.actionLogs.filter(a => a.status === "pending_approval").length;
  const draftKakao = state.kakaoJobs.filter(j => j.status === "draft" || j.status === "approved").length;
  const openMemos = (state.memos || []).filter(m => !m.done).length;
  const isFullChatPage = pathname === "/chat" || pathname.startsWith("/chat/");

  return (
    <div className="flex h-[100dvh] w-full flex-col overflow-hidden bg-white text-black print:block print:h-auto print:w-auto print:overflow-visible">
      {/* Ultra-Thin Fixed Mathi Top Bar (~44px desktop, clean 2-row touch nav on mobile) */}
      <header className="no-print mathi-glass z-40 shrink-0 border-b border-[#E8E8E8]">
        <div className="flex h-12 items-center justify-between gap-2 px-3.5 sm:px-6 md:h-11 md:gap-3">
          <div className="flex min-w-0 items-center gap-3 lg:gap-5">
            <Link href="/" className="shrink-0 focus:outline-none">
              <UnideskLogo size="sm" />
            </Link>
            <span className="hidden h-3 w-px shrink-0 bg-[#E8E8E8] lg:inline-block" />
            <nav className="no-scrollbar hidden min-w-0 items-center gap-3 overflow-x-auto sm:gap-4 md:flex lg:gap-5">
              {NAV_ITEMS.map(item => {
                const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
                return (
                  <div key={item.href} className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap">
                    {active && <span className="inline-block h-1.5 w-1.5 shrink-0 bg-accent" />}
                    <RollLink
                      href={item.href}
                      label={item.label}
                      active={active}
                      className="text-[12px]"
                    />
                    {item.href === "/studio" && draftKakao > 0 && (
                      <span className="font-mono-tabular text-[10px] font-semibold text-accent">
                        ({draftKakao})
                      </span>
                    )}
                    {item.href === "/memo" && openMemos > 0 && (
                      <span className="font-mono-tabular text-[10px] font-semibold text-accent">
                        ({openMemos})
                      </span>
                    )}
                  </div>
                );
              })}
            </nav>
          </div>

          {/* Right Telemetry, Profile & Copilot Toggle */}
          <div className="flex shrink-0 items-center gap-2 text-[11px] sm:gap-3.5">
            <div className="hidden items-center gap-3 2xl:flex">
              <span className="max-w-[140px] truncate text-[#757575]">
                {workspace?.name || state.settings.academyName}
              </span>
              <LiveKstClock />
              <span
                className="inline-flex shrink-0 items-center gap-1.5 font-mono-tabular text-[#757575]"
                title={
                  cloudSync.bridgeOnline
                    ? `PC 카톡 발송 앱 연결됨 (${cloudSync.bridgeHostname || "Windows"})`
                    : cloudSync.status === "synced"
                      ? "클라우드 자동 저장 중"
                      : "자동 저장 대기"
                }
              >
                <span
                  className={`inline-block h-1.5 w-1.5 ${
                    cloudSync.bridgeOnline
                      ? "bg-[#16A34A]"
                      : cloudSync.status === "synced"
                        ? "bg-accent"
                        : "bg-[#A9A9A9]"
                  }`}
                />
                {(serverPoints?.balance ?? state.settings.aiPointsBalance).toLocaleString()}P
              </span>
            </div>

            {pendingApprovals > 0 && !isFullChatPage && (
              <button
                type="button"
                onClick={() => setCopilotOpen(true)}
                className="min-h-[34px] px-1 font-mono-tabular text-[11px] font-semibold text-accent underline underline-offset-4 md:min-h-0 md:px-0"
              >
                <span className="sm:hidden">승인 ({pendingApprovals})</span>
                <span className="hidden sm:inline">APPROVAL ({pendingApprovals})</span>
              </button>
            )}

            <UserProfileMenu localFallbackName={state.settings.directorName} />

            {!isFullChatPage && (
              <button
                type="button"
                onClick={() => setCopilotOpen(v => !v)}
                className={`min-h-[34px] px-2.5 py-1 font-mono-tabular text-[11px] font-medium tracking-[0.04em] transition-colors md:min-h-0 ${
                  copilotOpen
                    ? "bg-accent text-accent-fg"
                    : "border border-black bg-white text-black hover:bg-black hover:text-white"
                }`}
              >
                <span className="sm:hidden">AI {copilotOpen ? "−" : "+"}</span>
                <span className="hidden sm:inline">AI COPILOT {copilotOpen ? "−" : "+"}</span>
              </button>
            )}
          </div>
        </div>

        {/* Mobile Touch-Friendly Horizontal Navigation Strip (hidden on md+) */}
        <nav
          aria-label="모바일 메뉴"
          className="no-scrollbar flex items-center gap-1 overflow-x-auto border-t border-[#F0F0F0] bg-white/95 px-2.5 md:hidden"
        >
          {NAV_ITEMS.map(item => {
            const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`inline-flex min-h-[40px] shrink-0 items-center gap-1.5 whitespace-nowrap border-b-2 px-2.5 text-[12px] transition-colors ${
                  active
                    ? "border-black font-semibold text-black"
                    : "border-transparent text-[#666666] active:text-black"
                }`}
              >
                {active && <span className="inline-block h-1.5 w-1.5 shrink-0 bg-accent" />}
                <span>{item.label}</span>
                {item.href === "/studio" && draftKakao > 0 && (
                  <span className="font-mono-tabular text-[10px] font-semibold text-accent">
                    ({draftKakao})
                  </span>
                )}
                {item.href === "/memo" && openMemos > 0 && (
                  <span className="font-mono-tabular text-[10px] font-semibold text-accent">
                    ({openMemos})
                  </span>
                )}
              </Link>
            );
          })}
        </nav>
      </header>

      {/* Main Workspace + Right Editorial AI Copilot Rail */}
      <div className="flex min-h-0 flex-1 overflow-hidden print:block print:overflow-visible">
        <main
          className={`relative flex-1 bg-white print:overflow-visible ${
            isFullChatPage ? "overflow-hidden" : "overflow-y-auto"
          }`}
        >
          {isFullChatPage ? (
            children
          ) : (
            <motion.div
              key={pathname}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.35, ease: [0.19, 1, 0.22, 1] }}
              className="mx-auto max-w-[1220px] px-4 py-5 pb-[calc(1.5rem+env(safe-area-inset-bottom))] sm:px-8 sm:py-7 print:max-w-none print:p-0"
            >
              {children}
            </motion.div>
          )}
        </main>

        {!isFullChatPage && <GlobalCopilotSidebar />}
      </div>
    </div>
  );
}

export default function WorkspaceLayout({ children }: { children: React.ReactNode }) {
  return (
    <WorkspaceAuthGate>
      <UnideskStoreProvider>
        <WorkspaceShellInner>{children}</WorkspaceShellInner>
      </UnideskStoreProvider>
    </WorkspaceAuthGate>
  );
}
