"use client";

import { useState } from "react";
import Link from "next/link";
import { motion } from "framer-motion";
import { ArrowDown, ArrowUpRight } from "lucide-react";
import { UnideskLogo } from "@/components/brand/UnideskLogo";
import { UserProfileMenu } from "@/components/auth/UserProfileMenu";
import { LiveKstClock, RollLink } from "@/components/motion/MathiPrimitives";
import { StageScrollShowcase } from "@/components/landing/StageScrollShowcase";

const WORKSPACE_INDEX = [
  {
    no: "01",
    title: "오늘의 데스크",
    subtitle: "Today Hub",
    engine: "1-Line Copilot",
    permission: "Tier 1 · Undo",
    scope: "수업 브리핑 / 미입력 / 1클릭 제안",
    href: "/desk",
  },
  {
    no: "02",
    title: "학생 · 수업 통합 시트",
    subtitle: "Unified Sheet",
    engine: "1-Line Copilot",
    permission: "Tier 1 / 2",
    scope: "출결 · 숙제 · 오답 · 성적 · 진도",
    href: "/students",
  },
  {
    no: "03",
    title: "AI 템플릿",
    subtitle: "Universal Studio",
    engine: "Vision + Visual AI",
    permission: "Tier 1 / 3",
    scope: "보고서 · 분석서 · 추석인사 · 카톡큐",
    href: "/studio",
  },
  {
    no: "04",
    title: "AI 문제 · 쌍둥이 시험지",
    subtitle: "Problem Studio",
    engine: "2-Pass Math AI",
    permission: "2-Pass Verified",
    scope: "쌍둥이 변형 · 오답 클리닉 · 2단 조판",
    href: "/problems",
  },
  {
    no: "05",
    title: "시험지 · 학생 데이터 분석",
    subtitle: "Data Analytics",
    engine: "Vision + Stats AI",
    permission: "Live Insights",
    scope: "성적 추이 · 취약 단원 · 시험지 6축 DNA",
    href: "/analytics",
  },
];

type TemplateFilter = "All" | "Report" | "Analysis" | "Seasonal" | "Notice";

const TEMPLATE_ITEMS: Array<{
  id: string;
  no: string;
  title: string;
  category: Exclude<TemplateFilter, "All">;
  mode: string;
  year: string;
  desc: string;
  palette: [string, string, string];
  badge: string;
  previewBars: number[];
}> = [
  {
    id: "tpl-1",
    no: "01",
    title: "기본형 학습 성장 리포트 (클린 블루)",
    category: "Report",
    mode: "Cosmath Clean Blue",
    year: "2026",
    desc: "출결·과제·오답 점검, 테스트 성취도 그래프, 교재 진도 여정과 선생님 총평이 자동 바인딩됩니다.",
    palette: ["#111827", "#2563EB", "#EFF6FF"],
    badge: "DAILY LEARNING REPORT",
    previewBars: [64, 78, 86, 94],
  },
  {
    id: "tpl-2",
    no: "02",
    title: "시험지 분석 인포그래픽 (에디토리얼 블루)",
    category: "Analysis",
    mode: "Cosmath Editorial Blue",
    year: "2026",
    desc: "웜 페이퍼 지면에 리본 넘버링(01~04), 교재 적중률 도넛, 6축 DNA 레이더, 1등급 전략을 담습니다.",
    palette: ["#1F242D", "#4C9AFF", "#F5F3EC"],
    badge: "SCHOOL EXAM ANALYSIS",
    previewBars: [88, 72, 92, 84],
  },
  {
    id: "tpl-3",
    no: "03",
    title: "추석 명절 인사 & 휴원 안내 카드",
    category: "Seasonal",
    mode: "Freeform Layers",
    year: "2026",
    desc: "AI 텍스트-프리 감성 배경 위에 휴원 일정과 학부모 성함을 자유롭게 편집해 바로 발송합니다.",
    palette: ["#2E1A12", "#B45309", "#FEF3C7"],
    badge: "SEASONAL GREETING",
    previewBars: [52, 68, 74, 62],
  },
  {
    id: "tpl-4",
    no: "04",
    title: "겨울방학 특강 · 설명회 포스터",
    category: "Notice",
    mode: "Freeform Layers",
    year: "2026",
    desc: "모집 대상·개강 일정·혜택 입력 폼만으로 카톡/블로그 배포용 안내 이미지를 즉시 완성합니다.",
    palette: ["#132C63", "#0EA5E9", "#F0F9FF"],
    badge: "ACADEMY NOTICE",
    previewBars: [70, 82, 76, 90],
  },
];

export default function LandingPage() {
  const [filterOpen, setFilterOpen] = useState(true);
  const [activeFilter, setActiveFilter] = useState<TemplateFilter>("All");
  const [viewMode, setViewMode] = useState<"gallery" | "list">("gallery");
  const [labInfoOpen, setLabInfoOpen] = useState(true);

  const filteredTemplates =
    activeFilter === "All"
      ? TEMPLATE_ITEMS
      : TEMPLATE_ITEMS.filter(item => item.category === activeFilter);

  return (
    <div className="min-h-screen bg-white text-black">
      {/* Clean Fixed Mathi Navbar — zero overflowing links on mobile, crisp full links on lg+ */}
      <header className="mathi-glass fixed top-0 right-0 left-0 z-50 border-b border-[#E8E8E8]">
        <div className="mx-auto flex h-12 max-w-[1440px] items-center justify-between gap-3 px-4 sm:px-8 lg:h-11">
          <Link href="/" className="shrink-0 focus:outline-none">
            <UnideskLogo size="sm" showTagline />
          </Link>

          {/* Desktop Navigation (lg+ only so links never clip or overflow) */}
          <nav aria-label="주요 메뉴" className="hidden items-center gap-6 lg:flex">
            <RollLink href="/desk" label="Desk" />
            <RollLink href="/students" label="Students" />
            <RollLink href="/studio" label="Studio" />
            <RollLink href="/problems" label="Problems" />
            <RollLink href="/analytics" label="Analytics" />
            <RollLink href="/chat" label="Chat" />
            <span className="h-3 w-px bg-[#E8E8E8]" />
            <UserProfileMenu showWorkspaceLink />
          </nav>

          {/* Mobile / Tablet Minimal Right Actions (no cramped hidden links) */}
          <div className="flex shrink-0 items-center gap-2 lg:hidden">
            <Link
              href="/desk"
              className="inline-flex min-h-[34px] items-center gap-1 bg-black px-3 py-1 font-mono-tabular text-[11px] font-semibold text-white transition-colors active:opacity-85"
            >
              시작하기 <ArrowUpRight size={12} />
            </Link>
            <UserProfileMenu showWorkspaceLink />
          </div>
        </div>
      </header>

      {/* 100svh Architectural Stage Hero */}
      <section className="relative flex h-[100svh] min-h-[580px] flex-col justify-between overflow-hidden pt-12 sm:min-h-[680px] lg:pt-11">
        {/* Subtle Architectural Hairline Grid Backdrop */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 mx-auto max-w-[1440px]"
        >
          <div className="absolute inset-y-0 left-1/4 hidden w-px bg-black/[0.035] sm:block" />
          <div className="absolute inset-y-0 left-1/2 w-px bg-black/[0.03]" />
          <div className="absolute inset-y-0 left-3/4 hidden w-px bg-black/[0.035] sm:block" />
        </div>

        {/* Top Stage Telemetry Bar */}
        <div className="relative z-10 mx-auto flex w-full max-w-[1440px] items-center justify-between px-4 pt-3 text-[11px] text-[#757575] sm:px-8">
          <div className="flex items-center gap-2.5 sm:gap-3">
            <span>(Seoul, Korea)</span>
            <LiveKstClock />
          </div>
          <span className="font-mono-tabular text-[10px] tracking-[0.08em] text-[#A9A9A9]">
            ACADEMY OS · V2
          </span>
        </div>

        {/* Center Editorial Statement */}
        <div className="relative z-10 mx-auto my-auto flex w-full max-w-[1440px] flex-col items-center px-5 py-4 text-center sm:px-8 sm:py-6">
          <motion.div
            initial={{ opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.65, ease: [0.19, 1, 0.22, 1] }}
            className="w-full max-w-3xl space-y-5 sm:space-y-6"
          >
            <div className="inline-flex items-center gap-2 border border-[#E8E8E8] bg-white/90 px-3 py-1 font-mono-tabular text-[10px] tracking-[0.08em] text-[#555555] sm:text-[11px]">
              <span className="inline-block h-1.5 w-1.5 bg-accent" />
              AI-FIRST ACADEMY WORKSPACE
            </div>

            <h1 className="text-[28px] font-semibold leading-[1.2] tracking-[-0.04em] text-black sm:text-5xl sm:leading-[1.15] lg:text-[58px]">
              선생님의 클릭을 1/10로 줄이는
              <br />
              하나의 학원 AI 데스크
            </h1>

            <p className="mx-auto max-w-lg text-[13px] leading-[1.7] text-[#666666] sm:max-w-xl sm:text-base">
              출결·진도 마감, 원탭 학생 시트, 만능 리포트 템플릿, 시험지 타이핑·쌍둥이 출제와
              카카오톡 자동 발송까지 한 줄의 지시로 연결합니다.
            </p>

            <div className="mx-auto flex max-w-sm flex-col items-stretch justify-center gap-2.5 pt-1 sm:max-w-none sm:flex-row sm:items-center sm:gap-3 sm:pt-2">
              <Link
                href="/desk"
                className="inline-flex min-h-[44px] items-center justify-center gap-2 bg-black px-6 py-3 text-xs font-semibold text-white transition-colors hover:bg-accent-hover hover:text-accent-hover-fg"
              >
                워크스페이스 시작하기 <ArrowUpRight size={14} />
              </Link>
              <a
                href="#stage-showcase"
                className="inline-flex min-h-[44px] items-center justify-center gap-2 border border-[#D1D1D1] bg-white px-6 py-3 text-xs font-semibold text-black transition-colors hover:border-black"
              >
                핵심 기능 둘러보기 <ArrowDown size={14} />
              </a>
            </div>

            {/* Crisp Editorial Capability Index Strip */}
            <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1.5 pt-1 font-mono-tabular text-[10.5px] text-[#8C8C8C]">
              <span>01 원탭 출결·과제</span>
              <span className="text-[#DCDCDC]">/</span>
              <span>02 만능 리포트·카톡</span>
              <span className="text-[#DCDCDC]">/</span>
              <span>03 2-Pass 쌍둥이 출제</span>
            </div>
          </motion.div>
        </div>

        {/* Monumental Bottom-Anchored Wordmark + Soft Floor Reflection (Signature Mathi) */}
        <div className="pointer-events-none relative z-10 mx-auto w-full max-w-[1440px] px-3 pb-1 select-none sm:px-8">
          <div className="text-center font-bold tracking-[-0.06em] text-black leading-[0.82] text-[clamp(54px,16vw,210px)]">
            <span className="text-accent">u</span>nidesk
          </div>
          <div
            aria-hidden="true"
            className="h-5 overflow-hidden text-center font-bold tracking-[-0.06em] text-black/10 leading-[0.82] text-[clamp(54px,16vw,210px)] sm:h-7"
            style={{
              transform: "scaleY(-1)",
              maskImage: "linear-gradient(to bottom, rgba(0,0,0,0.45), transparent 85%)",
              WebkitMaskImage: "linear-gradient(to bottom, rgba(0,0,0,0.45), transparent 85%)",
            }}
          >
            <span className="text-accent/35">u</span>nidesk
          </div>
        </div>

        {/* Ultra-thin Stage Footer */}
        <div className="relative z-10 border-t border-[#E8E8E8] bg-white/90">
          <div className="mx-auto flex h-9 max-w-[1440px] items-center justify-between px-4 text-[10.5px] text-[#757575] sm:px-8 sm:text-[11px]">
            <span>© 2026 unidesk</span>
            <a href="#stage-showcase" className="transition hover:text-black">
              Scroll to Explore ↓
            </a>
            <Link
              href="/desk"
              className="font-medium text-black transition hover:text-accent"
            >
              Open Workspace +
            </Link>
          </div>
        </div>
      </section>

      {/* Page 2: Full-Viewport Scroll-Driven Stage Showcase (01 -> 04, Sticky on BOTH Mobile & Desktop) */}
      <StageScrollShowcase />

      {/* Section 2: Asymmetric Swiss Editorial Index (Hover-Dimming Table) */}
      <section id="system-index" className="border-t border-[#E8E8E8] py-16 sm:py-28 lg:py-32">
        <div className="mx-auto grid max-w-[1440px] gap-10 px-4 sm:gap-12 sm:px-8 lg:grid-cols-12">
          <div className="lg:col-span-4">
            <div className="space-y-4 lg:sticky lg:top-20 lg:space-y-5">
              <div className="flex items-center gap-2 font-mono-tabular text-[11px] text-[#757575]">
                <span className="inline-block h-1.5 w-1.5 bg-accent" />
                01 — WORKSPACE ARCHITECTURE
              </div>
              <h2 className="text-2xl font-semibold tracking-[-0.03em] text-black sm:text-[30px] sm:leading-[1.25]">
                복잡한 학원 메뉴를
                <br />
                5개의 직선 동선으로
              </h2>
              <p className="max-w-xs text-[13px] leading-[1.75] text-[#757575]">
                모든 화면에 상시 AI 코파일럿이 연결됩니다.
                선생님은 자연어로 지시하고, AI가 직접 읽고·작성하고·편집하며,
                위험한 작업만 1클릭으로 승인합니다.
              </p>
              <Link
                href="/desk"
                className="inline-flex min-h-[42px] items-center gap-2 bg-black px-5 py-2.5 text-xs font-medium text-white transition-colors hover:bg-accent-hover hover:text-accent-hover-fg"
              >
                오늘의 데스크 시작하기 <ArrowUpRight size={14} />
              </Link>
            </div>
          </div>

          <div className="lg:col-span-8">
            <div className="border-t border-[#E8E8E8]">
              <div className="hidden grid-cols-12 border-b border-[#E8E8E8] py-3 font-mono-tabular text-[10px] tracking-[0.06em] text-[#A9A9A9] uppercase sm:grid">
                <span className="col-span-1">No.</span>
                <span className="col-span-4">Workspace</span>
                <span className="col-span-3">Scope</span>
                <span className="col-span-2">AI Engine</span>
                <span className="col-span-2 text-right">Guardrail</span>
              </div>

              <div className="mathi-index-list">
                {WORKSPACE_INDEX.map(row => (
                  <Link
                    key={row.no}
                    href={row.href}
                    className="mathi-index-row group grid grid-cols-1 gap-2 border-b border-[#E8E8E8] py-4 active:bg-[#FAFAFA] sm:grid-cols-12 sm:items-center sm:gap-0 sm:py-5"
                  >
                    <div className="flex items-center justify-between sm:contents">
                      <span className="font-mono-tabular text-xs font-semibold text-[#A9A9A9] group-hover:text-accent sm:col-span-1">
                        {row.no}
                      </span>
                      <span className="font-mono-tabular text-[10.5px] text-black sm:hidden">
                        {row.permission}
                      </span>
                    </div>
                    <div className="sm:col-span-4">
                      <div className="flex items-center justify-between gap-2 sm:block">
                        <div className="text-[15px] font-semibold tracking-[-0.02em] text-black sm:font-medium">
                          {row.title}
                        </div>
                        <ArrowUpRight
                          size={15}
                          className="shrink-0 text-[#A9A9A9] sm:hidden"
                        />
                      </div>
                      <div className="text-[11px] text-[#A9A9A9]">{row.subtitle}</div>
                    </div>
                    <span className="text-xs text-[#666666] sm:col-span-3 sm:text-[#757575]">
                      {row.scope}
                    </span>
                    <span className="hidden font-mono-tabular text-[11px] text-[#757575] sm:col-span-2 sm:inline">
                      {row.engine}
                    </span>
                    <span className="hidden items-center justify-end gap-2 font-mono-tabular text-[11px] text-black sm:col-span-2 sm:inline-flex">
                      <span>{row.permission}</span>
                      <ArrowUpRight
                        size={14}
                        className="text-[#A9A9A9] transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-accent"
                      />
                    </span>
                  </Link>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Section 3: Universal Template Gallery (/works/ style Filter + □ | ー View Switcher) */}
      <section className="border-t border-[#E8E8E8] py-16 sm:py-28 lg:py-32">
        <div className="mx-auto max-w-[1440px] px-4 sm:px-8">
          <div className="flex flex-col justify-between gap-4 border-b border-[#E8E8E8] pb-5 sm:flex-row sm:items-end">
            <div>
              <div className="flex items-center gap-2 font-mono-tabular text-[11px] text-[#757575]">
                <span className="inline-block h-1.5 w-1.5 bg-accent" />
                02 — UNIVERSAL TEMPLATE ENGINE
              </div>
              <h2 className="mt-2 text-2xl font-semibold tracking-[-0.03em] text-black sm:text-[30px]">
                참조 디자인 하나로 — 보고서부터 명절 인사까지
              </h2>
            </div>

            {/* Inline Typographic Filter + □ | ー View Switcher */}
            <div className="flex flex-wrap items-center justify-between gap-4 text-xs sm:gap-6">
              <div className="flex flex-wrap items-center gap-3 sm:gap-4">
                <button
                  type="button"
                  onClick={() => setFilterOpen(v => !v)}
                  className="min-h-[34px] font-medium text-black sm:min-h-0"
                >
                  Filter {filterOpen ? "−" : "+"}
                </button>
                {filterOpen &&
                  (["All", "Report", "Analysis", "Seasonal", "Notice"] as TemplateFilter[]).map(f => (
                    <button
                      key={f}
                      type="button"
                      onClick={() => setActiveFilter(f)}
                      className={`min-h-[34px] transition-colors sm:min-h-0 ${
                        activeFilter === f
                          ? "font-semibold text-accent"
                          : "text-[#A0A0A0] hover:text-black"
                      }`}
                    >
                      {f}
                    </button>
                  ))}
              </div>

              <div className="flex items-center gap-2 border-l border-[#E8E8E8] pl-4 font-mono-tabular text-xs">
                <button
                  type="button"
                  onClick={() => setViewMode("gallery")}
                  className={`min-h-[34px] px-1 sm:min-h-0 sm:px-0 ${
                    viewMode === "gallery" ? "text-black" : "text-[#A9A9A9] hover:text-black"
                  }`}
                  aria-label="갤러리 보기"
                >
                  □
                </button>
                <span className="text-[#E8E8E8]">|</span>
                <button
                  type="button"
                  onClick={() => setViewMode("list")}
                  className={`min-h-[34px] px-1 sm:min-h-0 sm:px-0 ${
                    viewMode === "list" ? "text-black" : "text-[#A9A9A9] hover:text-black"
                  }`}
                  aria-label="리스트 보기"
                >
                  ー
                </button>
              </div>
            </div>
          </div>

          {/* Gallery View (Full color on mobile touch, Signature monochrome -> full color hover on desktop) */}
          {viewMode === "gallery" ? (
            <div className="mt-6 grid gap-3 sm:grid-cols-2 sm:gap-[8px]">
              {filteredTemplates.map(item => (
                <Link
                  key={item.id}
                  href="/studio"
                  className="group block border border-[#E8E8E8] bg-white transition-colors hover:border-black"
                >
                  <div
                    className="relative flex h-56 flex-col justify-between overflow-hidden p-5 transition-all duration-500 sm:h-64 sm:p-7 md:grayscale md:group-hover:grayscale-0"
                    style={{
                      background: `linear-gradient(145deg, ${item.palette[0]} 0%, ${item.palette[1]} 100%)`,
                    }}
                  >
                    {/* Subtle Architectural Mini-Card Decorative Preview */}
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute top-5 right-5 flex items-end gap-1.5 opacity-30 transition-opacity duration-300 group-hover:opacity-65"
                    >
                      {item.previewBars.map((h, idx) => (
                        <span
                          key={idx}
                          className="w-2 bg-white"
                          style={{ height: `${Math.round(h * 0.42)}px` }}
                        />
                      ))}
                    </div>

                    <div className="flex items-center justify-between text-[10px] font-mono-tabular text-white/80">
                      <span>{item.no}</span>
                      <span className="border border-white/25 px-2 py-0.5">{item.badge}</span>
                    </div>
                    <div>
                      <div className="h-px w-10 bg-white/45" />
                      <div className="mt-3 text-lg font-semibold tracking-[-0.02em] text-white sm:mt-4 sm:text-xl">
                        {item.title}
                      </div>
                      <p className="mt-1.5 max-w-md text-xs leading-relaxed text-white/85">
                        {item.desc}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center justify-between gap-2 px-4 py-3 text-xs">
                    <span className="truncate font-medium text-black">{item.title}</span>
                    <span className="shrink-0 font-mono-tabular text-[11px] text-[#757575]">
                      {item.mode} · {item.year}
                    </span>
                  </div>
                </Link>
              ))}
            </div>
          ) : (
            <div className="mathi-index-list mt-2">
              {filteredTemplates.map(item => (
                <Link
                  key={item.id}
                  href="/studio"
                  className="mathi-index-row grid grid-cols-12 items-center gap-2 border-b border-[#E8E8E8] py-4 text-xs"
                >
                  <span className="col-span-2 font-mono-tabular text-[#A9A9A9] sm:col-span-1">
                    {item.no}
                  </span>
                  <span className="col-span-6 truncate font-medium text-black sm:col-span-4">
                    {item.title}
                  </span>
                  <span className="col-span-4 hidden text-[#757575] sm:inline">{item.desc}</span>
                  <span className="col-span-4 truncate text-right font-mono-tabular text-[#757575] sm:col-span-3">
                    {item.mode}
                  </span>
                </Link>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Section 4: Versuch-inspired AI Architecture & Permission Lab */}
      <section className="relative overflow-hidden border-t border-[#E8E8E8] py-16 sm:py-28 lg:py-32">
        <div className="mx-auto grid max-w-[1440px] gap-10 px-4 sm:px-8 lg:grid-cols-12">
          <div className="lg:col-span-5">
            <div className="flex items-center gap-2 font-mono-tabular text-[11px] text-[#757575]">
              <span className="inline-block h-1.5 w-1.5 bg-accent" />
              03 — AI AUTONOMY & SAFETY LAB
            </div>
            <h2 className="mt-3 text-2xl font-semibold tracking-[-0.03em] text-black sm:text-[30px] sm:leading-[1.28]">
              AI에게 편집 전권을 주되,
              <br />
              되돌리기와 승인 게이트로 지킵니다
            </h2>

            <div className="mt-6 space-y-0 border-t border-[#E8E8E8] sm:mt-8">
              {[
                {
                  tier: "TIER 01",
                  name: "즉시 실행 + 1클릭 Undo",
                  desc: "단건 수업 기록, 템플릿 컬러·문구 패치, 쌍둥이 문항 출제는 기다림 없이 반영하고 언제든 복원합니다.",
                },
                {
                  tier: "TIER 02",
                  name: "반 일괄 변경 Diff 미리보기",
                  desc: "반 전체 출결·진도 일괄 수정은 변경 전후 요약을 확인하고 1클릭으로 확정합니다.",
                },
                {
                  tier: "TIER 03",
                  name: "삭제 · 카카오톡 실제 발송 게이트",
                  desc: "AI가 학부모별 이미지와 인사말을 100% 세팅해 두고, 최종 [발송 확정] 시에만 PC 앱으로 전송합니다.",
                },
              ].map(t => (
                <div key={t.tier} className="border-b border-[#E8E8E8] py-4">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-medium text-black">{t.name}</span>
                    <span className="shrink-0 font-mono-tabular text-[11px] font-semibold text-accent">
                      {t.tier}
                    </span>
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-[#757575]">{t.desc}</p>
                </div>
              ))}
            </div>
          </div>

          {/* Interactive Draggable Versuch-Style Letter Tiles & Frosted Glass Drawer */}
          <div className="relative flex min-h-[320px] flex-col justify-between border border-[#E8E8E8] bg-[#FAFAFA] p-5 sm:min-h-[380px] sm:p-6 lg:col-span-7">
            <div className="flex items-center justify-between gap-2 font-mono-tabular text-[10.5px] text-[#757575] sm:text-[11px]">
              <span className="truncate">INTERACTIVE AI STACK (DRAG TILES)</span>
              <button
                type="button"
                onClick={() => setLabInfoOpen(v => !v)}
                className="shrink-0 text-black hover:text-accent"
              >
                Info {labInfoOpen ? "−" : "+"}
              </button>
            </div>

            <div className="relative my-6 flex flex-wrap items-center justify-center gap-3 sm:my-8 sm:gap-4">
              {[
                { glyph: "AI", sub: "Reasoning", violet: true },
                { glyph: "VIS", sub: "Visual", violet: false },
                { glyph: "2P", sub: "Verify", violet: false },
                { glyph: "KK", sub: "Bridge", violet: false },
                { glyph: "U", sub: "Desk", violet: true },
              ].map((tile, idx) => (
                <motion.div
                  key={tile.glyph}
                  drag
                  dragConstraints={{ left: -32, right: 32, top: -24, bottom: 24 }}
                  whileHover={{ y: -6, scale: 1.04 }}
                  whileTap={{ scale: 0.96, cursor: "grabbing" }}
                  transition={{ type: "spring", stiffness: 360, damping: 24 }}
                  className="flex h-[74px] w-[74px] cursor-grab flex-col items-center justify-center border border-[#E8E8E8] bg-white select-none sm:h-24 sm:w-24"
                  style={{ rotate: `${(idx - 2) * 3}deg` }}
                >
                  <span
                    className={`text-2xl font-bold tracking-[-0.05em] sm:text-3xl ${
                      tile.violet ? "text-accent" : "text-black"
                    }`}
                  >
                    {tile.glyph}
                  </span>
                  <span className="mt-1 font-mono-tabular text-[9.5px] text-[#757575] sm:text-[10px]">
                    {tile.sub}
                  </span>
                </motion.div>
              ))}
            </div>

            <div className="flex flex-col items-stretch justify-between gap-4 sm:flex-row sm:items-end">
              {labInfoOpen && (
                <div className="mathi-glass max-w-md border border-[#E8E8E8] p-3.5 text-[11px] leading-relaxed text-[#757575]">
                  <strong className="font-medium text-black">AI Pipeline:</strong> 고난도 수학 변형·검산은{" "}
                  <span className="text-accent">수학 추론 엔진</span>, 상시 코파일럿·참조 분해는{" "}
                  <span className="text-black">멀티모달 엔진</span>, 텍스트-프리 배경·일러스트는{" "}
                  <span className="text-black">비주얼 생성 엔진</span>이 자동 분담합니다.
                </div>
              )}

              {/* The single intentional 999px monospace pill CTA matching mathi Versuch */}
              <Link
                href="/desk"
                className="inline-flex min-h-[42px] items-center justify-center gap-2 rounded-full border border-[#111111] bg-white px-5 py-2 font-mono-tabular text-[11px] font-medium tracking-[0.08em] text-black uppercase transition-colors hover:border-accent hover:bg-accent-hover hover:text-accent-hover-fg"
              >
                LAUNCH WORKSPACE →
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* Pale-gray Oversized Watermark Footer */}
      <footer className="relative overflow-hidden border-t border-[#E8E8E8] pt-12 sm:pt-16">
        <div
          aria-hidden="true"
          className="pointer-events-none select-none text-center font-bold tracking-[-0.06em] text-[#EFEFEF] leading-[0.82] text-[clamp(52px,15vw,190px)]"
        >
          unidesk
        </div>
        <div className="border-t border-[#E8E8E8] bg-white pb-[env(safe-area-inset-bottom)]">
          <div className="mx-auto flex max-w-[1440px] flex-col items-center justify-between gap-2 px-4 py-3 text-[11px] text-[#757575] sm:h-11 sm:flex-row sm:px-8 sm:py-0">
            <span>© 2026 unidesk — AI Academy Desk</span>
            <div className="flex flex-wrap items-center justify-center gap-4 sm:gap-5">
              <RollLink href="/desk" label="Desk" />
              <RollLink href="/students" label="Students" />
              <RollLink href="/studio" label="Studio" />
              <RollLink href="/problems" label="Problems" />
            </div>
          </div>
        </div>
      </footer>
    </div>
  );
}
