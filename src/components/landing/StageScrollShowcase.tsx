"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import {
  AnimatePresence,
  motion,
  useMotionValueEvent,
  useScroll,
  useSpring,
} from "framer-motion";
import { ArrowDown, ArrowUpRight, Check } from "lucide-react";
import { ScrambleText } from "@/components/motion/MathiPrimitives";

export interface StageSlideItem {
  index: string;
  code: string;
  title: string;
  subtitle: string;
  prompt: string;
  engine: string;
  href: string;
  metrics: Array<{ k: string; v: string }>;
  previewTitle: string;
  previewRows: Array<{ tag: string; label: string; value: string; accent?: boolean }>;
  previewFooter: string;
}

const STAGE_SLIDES: StageSlideItem[] = [
  {
    index: "01",
    code: "TODAY DESK",
    title: "오늘의 데스크 — 한 줄 지시로 끝나는 수업 마감",
    subtitle: "출결·진도·테스트 점수·카톡 준비까지 채팅 한 줄로 일괄 실행",
    prompt: "고1 심화 A반 전원 출석, 쎈 p.72 진도 반영하고 민수 주간테스트 88점 기록해줘",
    engine: "1-Line AI Command · Tier 1 Auto + Undo",
    href: "/desk",
    metrics: [
      { k: "ATTENDANCE", v: "3 / 3 출석" },
      { k: "TEXTBOOK", v: "쎈 p.72 (40%)" },
      { k: "CLINIC ALERT", v: "박도윤 오답 4문항" },
    ],
    previewTitle: "COMMAND EXECUTION TRACE",
    previewRows: [
      { tag: "AUTO", label: "고1 심화 A반 출결 일괄 반영", value: "3명 출석", accent: true },
      { tag: "AUTO", label: "교재 진도 업데이트", value: "쎈 p.72 완료" },
      { tag: "AUTO", label: "김민수 주간테스트 점수 기록", value: "88점 (+6)" },
      { tag: "GATE", label: "학부모 카카오톡 리포트 초안", value: "발송 승인 대기", accent: true },
    ],
    previewFooter: "1클릭 Undo · 실행 후에도 즉시 복원 가능",
  },
  {
    index: "02",
    code: "UNIFIED SHEET",
    title: "학생 · 수업 통합 시트 — 탭 이동 없는 단일 뷰",
    subtitle: "출결·숙제·오답·시험성적·교재 진도를 학생 1줄 시트에서 동시 편집",
    prompt: "고2 내신반 숙제 미완 학생만 표시하고, 오늘 오답 정복률까지 한 화면에서 업데이트해줘",
    engine: "Realtime Sync · Tier 2 Batch Diff",
    href: "/students",
    metrics: [
      { k: "ACTIVE CLASSES", v: "03 개 반" },
      { k: "STUDENTS", v: "08 명 관리" },
      { k: "INPUT SPEED", v: "1-Line AI Batch" },
    ],
    previewTitle: "UNIFIED ROSTER SNAPSHOT",
    previewRows: [
      { tag: "고1", label: "김민수 · 출석 · 숙제 O", value: "주간 88점", accent: true },
      { tag: "고1", label: "이서연 · 출석 · 숙제 O", value: "주간 98점" },
      { tag: "고1", label: "박도윤 · 출석 · 숙제 △", value: "오답 4문항", accent: true },
      { tag: "고2", label: "최지우 · 출석 · 숙제 O", value: "진도 64%" },
    ],
    previewFooter: "단건 즉시 반영 · 반 일괄 변경 Diff 미리보기",
  },
  {
    index: "03",
    code: "UNIVERSAL STUDIO",
    title: "만능 템플릿 — 보고서·시험분석·명절카드·안내문",
    subtitle: "참조 이미지 한 장으로 학원 맞춤 디자인과 편집 가능한 레이어를 자동 생성",
    prompt: "참조 이미지의 분위기 그대로 배경을 만들고, 학생 성적 그래프와 휴원 안내 문구는 편집 레이어로 분리해줘",
    engine: "Blocks + Layers · Visual Auto-Fix",
    href: "/studio",
    metrics: [
      { k: "MODES", v: "Blocks + Layers" },
      { k: "CHARTS", v: "실데이터 자동 바인딩" },
      { k: "KAKAO QUEUE", v: "Tier 3 Final Gate" },
    ],
    previewTitle: "DUAL-MODE TEMPLATE ENGINE",
    previewRows: [
      { tag: "BLOCK", label: "최근 5회 시험 성적 추이 그래프", value: "DB 자동 바인딩", accent: true },
      { tag: "BLOCK", label: "5축 학습 역량 레이더 & 총평", value: "학생별 자동 생성" },
      { tag: "LAYER", label: "명절·휴원 안내 포스터", value: "텍스트 자유 편집" },
      { tag: "SEND", label: "카카오톡 PC 브리지 발송 큐", value: "1클릭 일괄 발송", accent: true },
    ],
    previewFooter: "이미지 저장 · PDF 인쇄 · 카카오톡 큐 바로 연동",
  },
  {
    index: "04",
    code: "TWIN MATH & TYPING",
    title: "시험지 타이핑 & 쌍둥이 변형 — OCR부터 HWPX까지",
    subtitle: "PDF·이미지 시험지 OCR 전사, 손글씨 지우개, 2-Pass 검산 쌍둥이 출제를 한곳에서",
    prompt: "스캔 시험지를 수식·표·그림까지 타이핑하고, 오답 문항은 1:1 쌍둥이 변형으로 2단 수능형 시험지 만들어줘",
    engine: "OCR · 2-Pass Verify · DOCX / HWPX",
    href: "/problems",
    metrics: [
      { k: "PASS 1", v: "1:1 구조 변형" },
      { k: "PASS 2", v: "독립 재풀이 일치" },
      { k: "EXPORT", v: "PDF · Word · HWPX" },
    ],
    previewTitle: "EXAM STUDIO PIPELINE",
    previewRows: [
      { tag: "OCR", label: "PDF·이미지 수식(LaTeX)·표·그림 추출", value: "최대 30쪽", accent: true },
      { tag: "EDIT", label: "A4 미리보기 클릭 수정 & 손글씨 지우개", value: "실시간 2단 조판" },
      { tag: "TWIN", label: "학생 오답 단원 1:1 쌍둥이 변형 출제", value: "2-Pass 검산 통과", accent: true },
      { tag: "FILE", label: "네이티브 수식 문서 내보내기", value: ".docx · .hwpx · PDF" },
    ],
    previewFooter: "한글(HWPX)·워드(OMML)에서 수식 직접 수정 가능",
  },
];

export function StageScrollShowcase() {
  const containerRef = useRef<HTMLDivElement>(null);
  const [activeIdx, setActiveIdx] = useState(0);
  const [direction, setDirection] = useState(1);

  const { scrollYProgress } = useScroll({
    target: containerRef,
    offset: ["start start", "end end"],
  });

  const smoothProgress = useSpring(scrollYProgress, {
    stiffness: 180,
    damping: 30,
    mass: 0.25,
  });

  useMotionValueEvent(scrollYProgress, "change", latest => {
    const nextIdx = Math.min(STAGE_SLIDES.length - 1, Math.max(0, Math.floor(latest * STAGE_SLIDES.length)));
    setActiveIdx(prev => {
      if (prev === nextIdx) return prev;
      setDirection(nextIdx > prev ? 1 : -1);
      return nextIdx;
    });
  });

  function jumpToStage(targetIdx: number) {
    const el = containerRef.current;
    if (!el) {
      setDirection(targetIdx > activeIdx ? 1 : -1);
      setActiveIdx(targetIdx);
      return;
    }
    const rect = el.getBoundingClientRect();
    const topAbs = window.scrollY + rect.top;
    const scrollable = Math.max(1, el.offsetHeight - window.innerHeight);
    const ratio = (targetIdx + 0.12) / STAGE_SLIDES.length;
    window.scrollTo({
      top: topAbs + scrollable * ratio,
      behavior: "smooth",
    });
  }

  const currentSlide = STAGE_SLIDES[activeIdx];

  return (
    <section id="stage-showcase" className="relative border-t border-[#E8E8E8] bg-white">
      {/* DESKTOP: Full-Viewport Sticky Scroll-Driven Showcase (2nd Page = 100% viewport across 4 scroll steps) */}
      <div ref={containerRef} className="relative hidden lg:block" style={{ height: "380vh" }}>
        <div className="sticky top-10 flex h-[calc(100svh-40px)] w-full flex-col justify-between overflow-hidden bg-white">
          {/* Top Stage Bar */}
          <div className="border-b border-[#E8E8E8]">
            <div className="mx-auto flex h-14 w-full max-w-[1440px] items-center justify-between px-8">
              <div className="flex items-center gap-6">
                <span className="inline-flex items-center gap-2 font-mono-tabular text-[11px] font-semibold tracking-[0.06em] text-black">
                  <span className="inline-block h-1.5 w-1.5 bg-accent" />
                  STAGE {currentSlide.index} / 0{STAGE_SLIDES.length}
                </span>

                <div className="flex items-center gap-2">
                  {STAGE_SLIDES.map((s, i) => {
                    const active = i === activeIdx;
                    return (
                      <button
                        key={s.index}
                        type="button"
                        onClick={() => jumpToStage(i)}
                        className={`inline-flex items-center gap-2 border px-3 py-1 font-mono-tabular text-[11px] transition-colors ${
                          active
                            ? "border-accent bg-accent font-semibold text-accent-fg"
                            : "border-[#E8E8E8] bg-white text-[#757575] hover:border-black hover:text-black"
                        }`}
                      >
                        <span>{s.index}</span>
                        <span className="hidden xl:inline text-[10px] opacity-85">{s.code}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex items-center gap-4 font-mono-tabular text-[11px] text-[#757575]">
                <ScrambleText text={currentSlide.engine} triggerKey={currentSlide.index} />
              </div>
            </div>
          </div>

          {/* Center Full-Viewport Stage Body */}
          <div className="mx-auto flex w-full max-w-[1440px] flex-1 items-center px-8 py-8">
            <AnimatePresence mode="wait" custom={direction}>
              <motion.div
                key={currentSlide.index}
                custom={direction}
                initial={{ opacity: 0, y: direction > 0 ? 44 : -44, clipPath: direction > 0 ? "inset(14% 0% 0% 0%)" : "inset(0% 0% 14% 0%)" }}
                animate={{ opacity: 1, y: 0, clipPath: "inset(0% 0% 0% 0%)" }}
                exit={{ opacity: 0, y: direction > 0 ? -36 : 36, clipPath: direction > 0 ? "inset(0% 0% 14% 0%)" : "inset(14% 0% 0% 0%)" }}
                transition={{ duration: 0.52, ease: [0.19, 1, 0.22, 1] }}
                className="grid w-full items-center gap-12 lg:grid-cols-12"
              >
                {/* Left 7 Columns: Monumental Stage Copy & Metrics */}
                <div className="flex flex-col justify-between space-y-8 lg:col-span-7">
                  <div>
                    <div className="flex items-baseline gap-4">
                      <span className="font-mono-tabular text-6xl font-bold tracking-[-0.06em] text-accent xl:text-7xl">
                        {currentSlide.index}
                      </span>
                      <span className="font-mono-tabular text-xs tracking-[0.12em] text-[#757575] uppercase">
                        / {currentSlide.code}
                      </span>
                    </div>

                    <h2 className="mt-5 text-3xl font-semibold tracking-[-0.035em] text-black xl:text-[46px] xl:leading-[1.18]">
                      {currentSlide.title}
                    </h2>

                    <p className="mt-3 text-base text-[#757575] xl:text-lg">
                      {currentSlide.subtitle}
                    </p>

                    <div className="mt-7 border-l-2 border-accent bg-[#FAFAFA] px-5 py-4">
                      <div className="font-mono-tabular text-[10px] tracking-[0.08em] text-[#A9A9A9]">
                        EXAMPLE 1-LINE COMMAND
                      </div>
                      <p className="mt-1.5 text-sm leading-relaxed font-medium text-[#161715] xl:text-[15px]">
                        “{currentSlide.prompt}”
                      </p>
                    </div>
                  </div>

                  {/* 3-Column Metrics */}
                  <div className="grid grid-cols-3 gap-6 border-t border-[#E8E8E8] pt-6">
                    {currentSlide.metrics.map((m, idx) => (
                      <motion.div
                        key={m.k}
                        initial={{ opacity: 0, y: 12 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ delay: 0.08 + idx * 0.06, duration: 0.4, ease: [0.19, 1, 0.22, 1] }}
                      >
                        <div className="font-mono-tabular text-[10px] tracking-[0.08em] text-[#A9A9A9]">
                          {m.k}
                        </div>
                        <div className="mt-1.5 text-base font-semibold text-black xl:text-lg">
                          {m.v}
                        </div>
                      </motion.div>
                    ))}
                  </div>

                  {/* Action Row */}
                  <div className="flex items-center justify-between border-t border-[#E8E8E8] pt-6">
                    <span className="text-xs text-[#757575]">
                      선생님의 클릭을 1/10로 줄이는 AI 전권 데스크
                    </span>
                    <Link
                      href={currentSlide.href}
                      className="inline-flex items-center gap-2 bg-black px-6 py-3 text-xs font-medium text-white transition-colors hover:bg-accent-hover hover:text-accent-hover-fg"
                    >
                      {currentSlide.code} 열기 <ArrowUpRight size={15} />
                    </Link>
                  </div>
                </div>

                {/* Right 5 Columns: Architectural Live Stage Card */}
                <div className="lg:col-span-5">
                  <div className="flex min-h-[430px] flex-col justify-between border border-black bg-[#FAFAFA] p-7 shadow-[0_12px_40px_rgba(0,0,0,0.04)]">
                    <div className="flex items-center justify-between border-b border-[#E8E8E8] pb-4 font-mono-tabular text-[10px]">
                      <span className="font-semibold text-black">{currentSlide.previewTitle}</span>
                      <span className="inline-flex items-center gap-1.5 text-accent">
                        <span className="inline-block h-1.5 w-1.5 bg-accent" />
                        LIVE PREVIEW
                      </span>
                    </div>

                    <div className="my-6 space-y-3">
                      {currentSlide.previewRows.map((row, rIdx) => (
                        <motion.div
                          key={row.label}
                          initial={{ opacity: 0, x: 18 }}
                          animate={{ opacity: 1, x: 0 }}
                          transition={{
                            delay: 0.1 + rIdx * 0.07,
                            duration: 0.42,
                            ease: [0.19, 1, 0.22, 1],
                          }}
                          className={`flex items-center justify-between gap-3 border bg-white px-4 py-3.5 ${
                            row.accent ? "border-accent" : "border-[#E8E8E8]"
                          }`}
                        >
                          <div className="flex min-w-0 items-center gap-3">
                            <span
                              className={`shrink-0 px-1.5 py-0.5 font-mono-tabular text-[10px] font-semibold ${
                                row.accent
                                  ? "bg-accent text-accent-fg"
                                  : "border border-[#E8E8E8] bg-[#FAFAFA] text-[#757575]"
                              }`}
                            >
                              {row.tag}
                            </span>
                            <span className="truncate text-xs font-medium text-black">{row.label}</span>
                          </div>
                          <span className="shrink-0 font-mono-tabular text-[11px] font-semibold text-black">
                            {row.value}
                          </span>
                        </motion.div>
                      ))}
                    </div>

                    <div className="flex items-center justify-between border-t border-[#E8E8E8] pt-4 text-[11px] text-[#757575]">
                      <span className="inline-flex items-center gap-1.5">
                        <Check size={12} className="text-accent" />
                        {currentSlide.previewFooter}
                      </span>
                      <span className="font-mono-tabular text-[10px] text-[#A9A9A9]">
                        {currentSlide.index} / 04
                      </span>
                    </div>
                  </div>
                </div>
              </motion.div>
            </AnimatePresence>
          </div>

          {/* Bottom Continuous Scroll Progress Strip */}
          <div className="relative border-t border-[#E8E8E8]">
            <motion.div
              style={{ scaleX: smoothProgress, transformOrigin: "left" }}
              className="absolute top-0 right-0 left-0 h-[2px] bg-accent"
            />
            <div className="mx-auto flex h-11 w-full max-w-[1440px] items-center justify-between px-8 font-mono-tabular text-[11px] text-[#757575]">
              <span>
                {activeIdx < STAGE_SLIDES.length - 1 ? (
                  <span className="inline-flex items-center gap-1.5">
                    <ArrowDown size={12} className="text-accent" />
                    스크롤하여 다음 기능 보기 ({STAGE_SLIDES[activeIdx + 1].index} · {STAGE_SLIDES[activeIdx + 1].code})
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 text-black">
                    <ArrowDown size={12} className="text-accent" />
                    아래로 내려 전체 아키텍처 확인하기
                  </span>
                )}
              </span>
              <span className="text-[#A9A9A9]">SCROLL-DRIVEN SHOWCASE · 01 — 04</span>
            </div>
          </div>
        </div>
      </div>

      {/* MOBILE / TABLET (< lg): Spacious Stacked Cards with Scroll-Triggered Reveal Animations */}
      <div className="space-y-12 px-5 py-16 sm:px-8 lg:hidden">
        <div className="border-b border-[#E8E8E8] pb-4">
          <div className="flex items-center gap-2 font-mono-tabular text-[11px] text-[#757575]">
            <span className="inline-block h-1.5 w-1.5 bg-accent" />
            CORE WORKFLOWS · 01 — 04
          </div>
          <h2 className="mt-2 text-2xl font-semibold tracking-[-0.03em] text-black">
            스크롤하며 살펴보는 UNIDESK 핵심 흐름
          </h2>
        </div>

        {STAGE_SLIDES.map(slide => (
          <motion.article
            key={slide.index}
            initial={{ opacity: 0, y: 28 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: false, amount: 0.25 }}
            transition={{ duration: 0.55, ease: [0.19, 1, 0.22, 1] }}
            className="space-y-6 border border-[#E8E8E8] bg-white p-6"
          >
            <div className="flex items-center justify-between border-b border-[#E8E8E8] pb-3 font-mono-tabular text-[11px]">
              <span className="font-semibold text-black">
                STAGE {slide.index} / 04 · {slide.code}
              </span>
              <span className="text-[#757575]">{slide.engine}</span>
            </div>

            <div>
              <h3 className="text-xl font-semibold tracking-[-0.03em] text-black">{slide.title}</h3>
              <p className="mt-2 text-xs text-[#757575]">{slide.subtitle}</p>
              <p className="mt-4 border-l-2 border-accent bg-[#FAFAFA] px-3.5 py-2.5 text-xs leading-relaxed text-[#161715]">
                “{slide.prompt}”
              </p>
            </div>

            <div className="space-y-2 border border-[#E8E8E8] bg-[#FAFAFA] p-4">
              {slide.previewRows.map(row => (
                <div
                  key={row.label}
                  className="flex items-center justify-between gap-2 border border-[#E8E8E8] bg-white px-3 py-2 text-xs"
                >
                  <span className="truncate text-black">{row.label}</span>
                  <span className="shrink-0 font-mono-tabular text-[11px] font-semibold text-black">
                    {row.value}
                  </span>
                </div>
              ))}
            </div>

            <div className="grid grid-cols-3 gap-3 border-t border-[#E8E8E8] pt-4">
              {slide.metrics.map(m => (
                <div key={m.k}>
                  <div className="font-mono-tabular text-[10px] text-[#A9A9A9]">{m.k}</div>
                  <div className="mt-1 text-xs font-semibold text-black">{m.v}</div>
                </div>
              ))}
            </div>

            <div className="flex justify-end border-t border-[#E8E8E8] pt-4">
              <Link
                href={slide.href}
                className="inline-flex items-center gap-1.5 bg-black px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-accent-hover hover:text-accent-hover-fg"
              >
                열기 <ArrowUpRight size={14} />
              </Link>
            </div>
          </motion.article>
        ))}
      </div>
    </section>
  );
}
