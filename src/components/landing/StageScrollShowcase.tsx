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
  shortTitle: string;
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
    shortTitle: "한 줄 지시로 끝나는 수업 마감",
    title: "오늘의 데스크 — 한 줄 지시로 끝나는 수업 마감",
    subtitle: "출결·진도·테스트 점수·카톡 준비까지 채팅 한 줄로 일괄 실행",
    prompt: "고1 심화 A반 전원 출석, 쎈 p.72 진도 반영하고 민수 주간테스트 88점 기록해줘",
    engine: "1-Line AI Command · Tier 1 Auto + Undo",
    href: "/desk",
    metrics: [
      { k: "ATTENDANCE", v: "3 / 3 출석" },
      { k: "TEXTBOOK", v: "쎈 p.72" },
      { k: "CLINIC", v: "오답 4문항" },
    ],
    previewTitle: "COMMAND EXECUTION TRACE",
    previewRows: [
      { tag: "AUTO", label: "고1 심화 A반 출결 일괄 반영", value: "3명 출석", accent: true },
      { tag: "AUTO", label: "교재 진도 업데이트", value: "쎈 p.72 완료" },
      { tag: "AUTO", label: "김민수 주간테스트 점수 기록", value: "88점 (+6)" },
      { tag: "GATE", label: "학부모 카카오톡 리포트 초안", value: "발송 대기", accent: true },
    ],
    previewFooter: "1클릭 Undo · 실행 후에도 즉시 복원 가능",
  },
  {
    index: "02",
    code: "UNIFIED SHEET",
    shortTitle: "탭 이동 없는 단일 학생 시트",
    title: "학생 · 수업 통합 시트 — 탭 이동 없는 단일 뷰",
    subtitle: "출결·숙제·오답·시험성적·교재 진도를 한 화면에서 원탭 편집",
    prompt: "고2 내신반 숙제 미완 학생만 표시하고, 오늘 오답 정복률까지 한 화면에서 업데이트해줘",
    engine: "Realtime Sync · Tier 2 Batch Diff",
    href: "/students",
    metrics: [
      { k: "CLASSES", v: "03 개 반" },
      { k: "STUDENTS", v: "원탭 체크" },
      { k: "SPEED", v: "1-Line AI" },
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
    shortTitle: "보고서·명절카드·안내문·카톡",
    title: "AI 템플릿 — 보고서·명절카드·안내문·카톡",
    subtitle: "참조 이미지 한 장으로 학원 맞춤 디자인과 편집 레이어를 자동 생성",
    prompt: "참조 이미지 분위기 그대로 배경을 만들고, 성적 그래프와 휴원 문구는 편집 레이어로 분리해줘",
    engine: "Blocks + Layers · Visual Auto-Fix",
    href: "/studio",
    metrics: [
      { k: "MODES", v: "Blocks + Layers" },
      { k: "CHARTS", v: "자동 바인딩" },
      { k: "KAKAO", v: "1클릭 발송" },
    ],
    previewTitle: "DUAL-MODE TEMPLATE ENGINE",
    previewRows: [
      { tag: "BLOCK", label: "최근 5회 시험 성적 추이 그래프", value: "DB 자동 연동", accent: true },
      { tag: "BLOCK", label: "5축 학습 역량 레이더 & 총평", value: "학생별 생성" },
      { tag: "LAYER", label: "명절·휴원 안내 포스터", value: "자유 편집" },
      { tag: "SEND", label: "카카오톡 PC 브리지 발송 큐", value: "1클릭 발송", accent: true },
    ],
    previewFooter: "이미지 저장 · PDF 인쇄 · 카카오톡 큐 바로 연동",
  },
  {
    index: "04",
    code: "TWIN MATH & TYPING",
    shortTitle: "OCR 타이핑부터 쌍둥이 변형까지",
    title: "시험지 타이핑 & 쌍둥이 변형 — OCR부터 HWPX까지",
    subtitle: "PDF·이미지 OCR 전사, 손글씨 지우개, 2-Pass 검산 쌍둥이 출제를 한곳에서",
    prompt: "스캔 시험지를 수식·표·그림까지 타이핑하고, 오답 문항은 1:1 쌍둥이 변형 시험지로 만들어줘",
    engine: "OCR · 2-Pass Verify · DOCX / HWPX",
    href: "/problems",
    metrics: [
      { k: "PASS 1", v: "1:1 구조 변형" },
      { k: "PASS 2", v: "재풀이 검산" },
      { k: "EXPORT", v: "DOCX · HWPX" },
    ],
    previewTitle: "EXAM STUDIO PIPELINE",
    previewRows: [
      { tag: "OCR", label: "PDF·이미지 수식(LaTeX)·표·그림 추출", value: "최대 30쪽", accent: true },
      { tag: "EDIT", label: "A4 미리보기 클릭 수정 & 손글씨 지우개", value: "2단 조판" },
      { tag: "TWIN", label: "학생 오답 단원 1:1 쌍둥이 변형 출제", value: "2-Pass 통과", accent: true },
      { tag: "FILE", label: "네이티브 수식 문서 내보내기", value: ".docx · .hwpx" },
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
    const nextIdx = Math.min(
      STAGE_SLIDES.length - 1,
      Math.max(0, Math.floor(latest * STAGE_SLIDES.length))
    );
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
    const ratio = (targetIdx + 0.14) / STAGE_SLIDES.length;
    window.scrollTo({
      top: topAbs + scrollable * ratio,
      behavior: "smooth",
    });
  }

  const currentSlide = STAGE_SLIDES[activeIdx];

  return (
    <section id="stage-showcase" className="relative border-t border-[#E8E8E8] bg-white">
      {/* UNIFIED FULL-VIEWPORT STICKY SCROLL SHOWCASE (Works on BOTH Mobile & Desktop!) */}
      <div
        ref={containerRef}
        className="relative h-[340svh] lg:h-[380vh]"
      >
        <div className="sticky top-12 flex h-[calc(100svh-48px)] w-full flex-col justify-between overflow-hidden bg-white lg:top-11 lg:h-[calc(100svh-44px)]">
          {/* Top Stage Bar */}
          <div className="shrink-0 border-b border-[#E8E8E8]">
            <div className="mx-auto flex h-12 w-full max-w-[1440px] items-center justify-between gap-2 px-4 sm:px-8 lg:h-14">
              <div className="flex min-w-0 items-center gap-3 lg:gap-6">
                <span className="inline-flex shrink-0 items-center gap-1.5 font-mono-tabular text-[10.5px] font-semibold tracking-[0.06em] text-black sm:gap-2 sm:text-[11px]">
                  <span className="inline-block h-1.5 w-1.5 bg-accent" />
                  STAGE {currentSlide.index} / 0{STAGE_SLIDES.length}
                </span>

                <div className="flex items-center gap-1 sm:gap-2">
                  {STAGE_SLIDES.map((s, i) => {
                    const active = i === activeIdx;
                    return (
                      <button
                        key={s.index}
                        type="button"
                        onClick={() => jumpToStage(i)}
                        className={`inline-flex min-h-[32px] items-center gap-1.5 border px-2.5 py-1 font-mono-tabular text-[11px] transition-colors sm:min-h-0 sm:px-3 ${
                          active
                            ? "border-accent bg-accent font-semibold text-accent-fg"
                            : "border-[#E8E8E8] bg-white text-[#757575] hover:border-black hover:text-black"
                        }`}
                      >
                        <span>{s.index}</span>
                        <span className="hidden text-[10px] opacity-85 xl:inline">{s.code}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="hidden items-center gap-4 font-mono-tabular text-[11px] text-[#757575] md:flex">
                <ScrambleText text={currentSlide.engine} triggerKey={currentSlide.index} />
              </div>
            </div>
          </div>

          {/* Center Pinned Stage Body with Signature Clip-Glide Transition */}
          <div className="mx-auto flex min-h-0 w-full max-w-[1440px] flex-1 items-center px-4 py-4 sm:px-8 lg:py-8">
            <AnimatePresence mode="wait" custom={direction}>
              <motion.div
                key={currentSlide.index}
                custom={direction}
                initial={{
                  opacity: 0,
                  y: direction > 0 ? 36 : -36,
                  clipPath: direction > 0 ? "inset(12% 0% 0% 0%)" : "inset(0% 0% 12% 0%)",
                }}
                animate={{
                  opacity: 1,
                  y: 0,
                  clipPath: "inset(0% 0% 0% 0%)",
                }}
                exit={{
                  opacity: 0,
                  y: direction > 0 ? -30 : 30,
                  clipPath: direction > 0 ? "inset(0% 0% 12% 0%)" : "inset(12% 0% 0% 0%)",
                }}
                transition={{ duration: 0.48, ease: [0.19, 1, 0.22, 1] }}
                className="grid w-full items-center gap-5 lg:grid-cols-12 lg:gap-12"
              >
                {/* Left 7 Columns: Editorial Copy, Prompt & Metrics */}
                <div className="flex flex-col justify-between space-y-4 lg:col-span-7 lg:space-y-8">
                  <div>
                    <div className="flex items-baseline gap-2.5 lg:gap-4">
                      <span className="font-mono-tabular text-3xl font-bold tracking-[-0.06em] text-accent sm:text-5xl lg:text-6xl xl:text-7xl">
                        {currentSlide.index}
                      </span>
                      <span className="font-mono-tabular text-[11px] tracking-[0.12em] text-[#757575] uppercase lg:text-xs">
                        / {currentSlide.code}
                      </span>
                    </div>

                    <h2 className="mt-2 text-xl font-semibold leading-snug tracking-[-0.03em] text-black sm:text-2xl lg:mt-5 lg:text-3xl xl:text-[46px] xl:leading-[1.18]">
                      <span className="lg:hidden">{currentSlide.shortTitle}</span>
                      <span className="hidden lg:inline">{currentSlide.title}</span>
                    </h2>

                    <p className="mt-1.5 text-xs leading-relaxed text-[#757575] sm:text-sm lg:mt-3 lg:text-base xl:text-lg">
                      {currentSlide.subtitle}
                    </p>

                    <div className="mt-3.5 border-l-2 border-accent bg-[#FAFAFA] px-3.5 py-2.5 lg:mt-7 lg:px-5 lg:py-4">
                      <div className="font-mono-tabular text-[9.5px] tracking-[0.08em] text-[#A9A9A9] lg:text-[10px]">
                        EXAMPLE 1-LINE COMMAND
                      </div>
                      <p className="mt-1 line-clamp-2 text-xs leading-relaxed font-medium text-[#161715] lg:mt-1.5 lg:line-clamp-none lg:text-sm xl:text-[15px]">
                        “{currentSlide.prompt}”
                      </p>
                    </div>
                  </div>

                  {/* 3-Column Metrics (Desktop) */}
                  <div className="hidden grid-cols-3 gap-6 border-t border-[#E8E8E8] pt-6 lg:grid">
                    {currentSlide.metrics.map((m, idx) => (
                      <motion.div
                        key={m.k}
                        initial={{ opacity: 0, y: 12 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{
                          delay: 0.08 + idx * 0.06,
                          duration: 0.4,
                          ease: [0.19, 1, 0.22, 1],
                        }}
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

                  {/* Action Row (Desktop) */}
                  <div className="hidden items-center justify-between border-t border-[#E8E8E8] pt-6 lg:flex">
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
                  <div className="flex flex-col justify-between border border-black bg-[#FAFAFA] p-3.5 shadow-[0_12px_40px_rgba(0,0,0,0.04)] sm:p-5 lg:min-h-[430px] lg:p-7">
                    <div className="flex items-center justify-between border-b border-[#E8E8E8] pb-2.5 font-mono-tabular text-[9.5px] lg:pb-4 lg:text-[10px]">
                      <span className="font-semibold text-black">{currentSlide.previewTitle}</span>
                      <span className="inline-flex items-center gap-1.5 text-accent">
                        <span className="inline-block h-1.5 w-1.5 bg-accent" />
                        LIVE PREVIEW
                      </span>
                    </div>

                    <div className="my-3 space-y-2 lg:my-6 lg:space-y-3">
                      {currentSlide.previewRows.map((row, rIdx) => (
                        <motion.div
                          key={row.label}
                          initial={{ opacity: 0, x: 14 }}
                          animate={{ opacity: 1, x: 0 }}
                          transition={{
                            delay: 0.08 + rIdx * 0.06,
                            duration: 0.38,
                            ease: [0.19, 1, 0.22, 1],
                          }}
                          className={`flex items-center justify-between gap-2.5 border bg-white px-3 py-2 lg:gap-3 lg:px-4 lg:py-3.5 ${
                            row.accent ? "border-accent" : "border-[#E8E8E8]"
                          }`}
                        >
                          <div className="flex min-w-0 items-center gap-2 lg:gap-3">
                            <span
                              className={`shrink-0 px-1.5 py-0.5 font-mono-tabular text-[9px] font-semibold lg:text-[10px] ${
                                row.accent
                                  ? "bg-accent text-accent-fg"
                                  : "border border-[#E8E8E8] bg-[#FAFAFA] text-[#757575]"
                              }`}
                            >
                              {row.tag}
                            </span>
                            <span className="truncate text-[11.5px] font-medium text-black lg:text-xs">
                              {row.label}
                            </span>
                          </div>
                          <span className="shrink-0 font-mono-tabular text-[10.5px] font-semibold text-black lg:text-[11px]">
                            {row.value}
                          </span>
                        </motion.div>
                      ))}
                    </div>

                    <div className="flex items-center justify-between gap-2 border-t border-[#E8E8E8] pt-2.5 text-[10.5px] text-[#757575] lg:pt-4 lg:text-[11px]">
                      <span className="inline-flex min-w-0 items-center gap-1.5 truncate">
                        <Check size={12} className="shrink-0 text-accent" />
                        <span className="truncate">{currentSlide.previewFooter}</span>
                      </span>
                      <Link
                        href={currentSlide.href}
                        className="inline-flex shrink-0 items-center gap-1 bg-black px-3 py-1.5 font-mono-tabular text-[10px] font-semibold text-white lg:hidden"
                      >
                        열기 <ArrowUpRight size={11} />
                      </Link>
                      <span className="hidden font-mono-tabular text-[10px] text-[#A9A9A9] lg:inline">
                        {currentSlide.index} / 04
                      </span>
                    </div>
                  </div>
                </div>
              </motion.div>
            </AnimatePresence>
          </div>

          {/* Bottom Continuous Scroll Progress Strip */}
          <div className="relative shrink-0 border-t border-[#E8E8E8] bg-white">
            <motion.div
              style={{ scaleX: smoothProgress, transformOrigin: "left" }}
              className="absolute top-0 right-0 left-0 h-[2px] bg-accent"
            />
            <div className="mx-auto flex h-10 w-full max-w-[1440px] items-center justify-between px-4 font-mono-tabular text-[10.5px] text-[#757575] sm:px-8 lg:h-11 lg:text-[11px]">
              <span className="truncate">
                {activeIdx < STAGE_SLIDES.length - 1 ? (
                  <span className="inline-flex items-center gap-1.5">
                    <ArrowDown size={12} className="shrink-0 text-accent" />
                    <span>
                      스크롤하여 다음 보기 ({STAGE_SLIDES[activeIdx + 1].index} ·{" "}
                      {STAGE_SLIDES[activeIdx + 1].code})
                    </span>
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 text-black">
                    <ArrowDown size={12} className="shrink-0 text-accent" />
                    <span>아래로 내려 전체 기능 확인하기</span>
                  </span>
                )}
              </span>
              <span className="hidden text-[#A9A9A9] sm:inline">
                SCROLL-DRIVEN SHOWCASE · 01 — 04
              </span>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
