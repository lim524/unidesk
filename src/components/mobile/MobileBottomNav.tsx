"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import {
  ArrowUpRight,
  BarChart3,
  BookOpenCheck,
  CheckSquare,
  FileSpreadsheet,
  Grid2x2,
  LayoutGrid,
  Menu,
  Settings,
  Sparkles,
  Users,
  X,
} from "lucide-react";

interface MobileBottomNavProps {
  openMemos: number;
  draftKakao: number;
  pointsBalance: number;
  academyName: string;
  onOpenCopilot: () => void;
}

const PRIMARY_TABS = [
  { href: "/desk", label: "데스크", Icon: LayoutGrid },
  { href: "/students", label: "학생", Icon: Users },
  { href: "/chat", label: "AI", Icon: Sparkles },
  { href: "/memo", label: "메모", Icon: CheckSquare },
] as const;

const MORE_ITEMS = [
  {
    href: "/studio",
    no: "03",
    label: "스튜디오 · 카톡",
    desc: "일일 리포트 & 카톡 발송",
    Icon: FileSpreadsheet,
  },
  {
    href: "/tools",
    no: "08",
    label: "자리배치 · 툴즈",
    desc: "자리 배치 & 학원 맞춤 도구",
    Icon: Grid2x2,
  },
  {
    href: "/problems",
    no: "04",
    label: "문제 · 시험지",
    desc: "쌍둥이 출제 & 타이핑",
    Icon: BookOpenCheck,
  },
  {
    href: "/analytics",
    no: "05",
    label: "데이터 분석",
    desc: "성적 추이 & 시험지 분석",
    Icon: BarChart3,
  },
  {
    href: "/settings",
    no: "09",
    label: "설정 · 포인트",
    desc: "학원 정보 & 포인트 충전",
    Icon: Settings,
  },
] as const;

export function MobileBottomNav({
  openMemos,
  draftKakao,
  pointsBalance,
  academyName,
  onOpenCopilot,
}: MobileBottomNavProps) {
  const pathname = usePathname();
  const [menuOpen, setMenuOpen] = useState(false);

  // Close drawer automatically whenever route changes
  useEffect(() => {
    setMenuOpen(false);
  }, [pathname]);

  const isMoreRouteActive = MORE_ITEMS.some(
    item => pathname === item.href || pathname.startsWith(`${item.href}/`)
  );

  return (
    <>
      {/* Full-featured Mobile Menu Sheet */}
      <AnimatePresence>
        {menuOpen && (
          <>
            <motion.div
              key="mob-menu-backdrop"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.18 }}
              onClick={() => setMenuOpen(false)}
              className="fixed inset-0 z-50 bg-black/35 md:hidden"
            />
            <motion.div
              key="mob-menu-sheet"
              initial={{ y: "100%" }}
              animate={{ y: 0 }}
              exit={{ y: "100%" }}
              transition={{ duration: 0.26, ease: [0.19, 1, 0.22, 1] }}
              className="fixed inset-x-0 bottom-0 z-50 max-h-[82dvh] overflow-y-auto border-t border-black bg-white pb-[calc(1rem+env(safe-area-inset-bottom))] md:hidden"
            >
              {/* Sheet Header */}
              <div className="flex items-center justify-between border-b border-[#E8E8E8] px-4 py-3.5">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 font-mono-tabular text-[10px] font-semibold tracking-[0.06em] text-[#757575]">
                    <span className="inline-block h-1.5 w-1.5 bg-accent" />
                    ALL WORKSPACES
                  </div>
                  <div className="mt-0.5 truncate text-sm font-semibold text-black">
                    {academyName} ·{" "}
                    <span className="font-mono-tabular text-accent">
                      {pointsBalance.toLocaleString()}P
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setMenuOpen(false)}
                  className="inline-flex h-10 w-10 items-center justify-center border border-[#E8E8E8] text-black"
                  aria-label="메뉴 닫기"
                >
                  <X size={18} />
                </button>
              </div>

              {/* Quick AI Copilot Trigger */}
              <div className="px-4 pt-3.5">
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    onOpenCopilot();
                  }}
                  className="flex min-h-[46px] w-full items-center justify-between bg-black px-4 py-3 text-left text-white active:opacity-85"
                >
                  <span className="flex items-center gap-2.5">
                    <Sparkles size={16} />
                    <span className="text-xs font-semibold">AI 코파일럿 바로 열기</span>
                  </span>
                  <span className="font-mono-tabular text-[10px] opacity-80">OPEN →</span>
                </button>
              </div>

              {/* Remaining Workspace Tiles */}
              <div className="grid grid-cols-2 gap-2.5 p-4">
                {MORE_ITEMS.map(item => {
                  const Icon = item.Icon;
                  const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      className={`flex min-h-[84px] flex-col justify-between border p-3.5 transition-colors active:bg-[#F5F5F5] ${
                        active
                          ? "border-black bg-[#FAFAFA]"
                          : "border-[#E8E8E8] bg-white"
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="inline-flex items-center gap-1.5 font-mono-tabular text-[10px] text-[#8C8C8C]">
                          {active && <span className="inline-block h-1.5 w-1.5 bg-accent" />}
                          {item.no}
                        </span>
                        <Icon size={16} className={active ? "text-black" : "text-[#555555]"} />
                      </div>
                      <div className="mt-2.5">
                        <div className="flex items-center justify-between gap-1 text-[13px] font-semibold text-black">
                          <span className="truncate">{item.label}</span>
                          {item.href === "/studio" && draftKakao > 0 ? (
                            <span className="shrink-0 font-mono-tabular text-[10px] font-bold text-accent">
                              {draftKakao}
                            </span>
                          ) : (
                            <ArrowUpRight size={13} className="shrink-0 text-[#A9A9A9]" />
                          )}
                        </div>
                        <p className="mt-0.5 truncate text-[11px] text-[#757575]">{item.desc}</p>
                      </div>
                    </Link>
                  );
                })}
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>

      {/* Fixed-feel Mobile Bottom Tab Bar */}
      <nav
        aria-label="하단 메뉴"
        className="no-print z-40 grid shrink-0 grid-cols-5 border-t border-[#E8E8E8] bg-white pb-[env(safe-area-inset-bottom)] md:hidden"
      >
        {PRIMARY_TABS.map(tab => {
          const Icon = tab.Icon;
          const active = pathname === tab.href || pathname.startsWith(`${tab.href}/`);
          return (
            <Link
              key={tab.href}
              href={tab.href}
              className={`relative flex min-h-[56px] flex-col items-center justify-center gap-1 px-1 transition-colors active:bg-[#FAFAFA] ${
                active ? "text-black" : "text-[#8C8C8C]"
              }`}
            >
              {active && <span className="absolute inset-x-3 top-0 h-[2px] bg-black" />}
              <span className="relative">
                <Icon size={19} strokeWidth={active ? 2.2 : 1.75} />
                {tab.href === "/memo" && openMemos > 0 && (
                  <span className="absolute -top-1.5 -right-2.5 inline-flex min-w-[16px] items-center justify-center bg-accent px-1 font-mono-tabular text-[9px] font-bold text-accent-fg">
                    {openMemos > 9 ? "9+" : openMemos}
                  </span>
                )}
              </span>
              <span className={`text-[10.5px] leading-none ${active ? "font-semibold" : "font-medium"}`}>
                {tab.label}
              </span>
            </Link>
          );
        })}

        <button
          type="button"
          onClick={() => setMenuOpen(v => !v)}
          className={`relative flex min-h-[56px] flex-col items-center justify-center gap-1 px-1 transition-colors active:bg-[#FAFAFA] ${
            menuOpen || isMoreRouteActive ? "text-black" : "text-[#8C8C8C]"
          }`}
        >
          {(menuOpen || isMoreRouteActive) && (
            <span className="absolute inset-x-3 top-0 h-[2px] bg-black" />
          )}
          <span className="relative">
            {menuOpen ? <X size={19} strokeWidth={2.2} /> : <Menu size={19} strokeWidth={isMoreRouteActive ? 2.2 : 1.75} />}
            {!menuOpen && draftKakao > 0 && (
              <span className="absolute -top-1 -right-1.5 h-2 w-2 rounded-full bg-accent" />
            )}
          </span>
          <span
            className={`text-[10.5px] leading-none ${
              menuOpen || isMoreRouteActive ? "font-semibold" : "font-medium"
            }`}
          >
            메뉴
          </span>
        </button>
      </nav>
    </>
  );
}
