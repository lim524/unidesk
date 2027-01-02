"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import dayjs from "dayjs";
import "dayjs/locale/ko";
import { AnimatePresence, motion } from "framer-motion";
import {
  ArrowUp,
  BarChart3,
  Camera,
  Check,
  CheckCheck,
  Copy,
  FileText,
  Loader2,
  Menu,
  Paperclip,
  Pin,
  Plus,
  Settings,
  Sparkles,
  SquarePen,
  Trash2,
  X,
} from "lucide-react";
import { useAuth } from "@/core/auth/AuthProvider";
import { useUnidesk } from "@/core/store/UnideskStoreProvider";
import { todayIso } from "@/core/data/seed-data";
import {
  UNIVERSAL_ACCEPT,
  prepareCopilotAttachment,
  type CopilotAttachmentPayload,
} from "@/domains/files/universal-file-parser";
import {
  formatThreadTimestamp,
  groupThreadsByDate,
} from "@/domains/copilot/chat-history";
import {
  COPILOT_EASE,
  FormattedMessageText,
  MessageActionCardsGroup,
} from "@/components/copilot/CopilotMessageParts";
import { UnideskLogo } from "@/components/brand/UnideskLogo";
import { MobileVisualHub } from "@/components/mobile/MobileVisualHub";

dayjs.locale("ko");

type MobileMode = "ai" | "visual";

export function MobileAiNativeApp() {
  const pathname = usePathname();
  const { serverPoints, workspace } = useAuth();
  const {
    state,
    copilotBusy,
    sendCopilotPrompt,
    chatThreads,
    activeThreadId,
    activeThreadMessages,
    chatLoadingThread,
    createNewChatThread,
    selectChatThread,
    deleteChatThread,
    commitAllPendingActions,
    rejectAllPendingActions,
  } = useUnidesk();

  const initialMode: MobileMode =
    pathname === "/students" || pathname === "/analytics" || pathname === "/studio"
      ? "visual"
      : "ai";
  const initialVisualSub =
    pathname === "/analytics" || pathname === "/students"
      ? "analytics"
      : pathname === "/studio"
        ? "gallery"
        : "today";

  const [mode, setMode] = useState<MobileMode>(initialMode);
  const [visualSubTab, setVisualSubTab] = useState<"today" | "analytics" | "gallery">(
    initialVisualSub
  );
  const [drawerOpen, setDrawerOpen] = useState(false);

  const [input, setInput] = useState("");
  const [attachment, setAttachment] = useState<CopilotAttachmentPayload | null>(null);
  const [parsingFile, setParsingFile] = useState(false);
  const [fileError, setFileError] = useState("");
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const chatScrollRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const [viewportBox, setViewportBox] = useState<{ top: number; height: number } | null>(null);

  const today = todayIso();
  const todayDow = dayjs().day() === 0 ? 7 : dayjs().day();
  const pointsBalance = serverPoints?.balance ?? state.settings.aiPointsBalance;

  const groupedThreads = useMemo(
    () => groupThreadsByDate(chatThreads, ""),
    [chatThreads]
  );

  const pendingApprovals = useMemo(
    () => state.actionLogs.filter(l => l.status === "pending_approval"),
    [state.actionLogs]
  );

  const hasUserMessages = useMemo(
    () => activeThreadMessages.some(m => m.role === "user"),
    [activeThreadMessages]
  );

  // Quick glance pulse counts for the AI welcome canvas
  const pulse = useMemo(() => {
    const todayClasses = state.classes.filter(c => c.scheduleDays.includes(todayDow));
    const todayRecords = new Map(
      state.dailyRecords.filter(r => r.date === today).map(r => [r.studentId, r])
    );
    const unchecked = state.students.filter(s => !todayRecords.get(s.id)?.attendance).length;
    const openMemos = (state.memos || []).filter(m => !m.done).length;
    return {
      todayClassCount: todayClasses.length || state.classes.length,
      unchecked,
      openMemos,
    };
  }, [state.classes, state.students, state.dailyRecords, state.memos, today, todayDow]);

  // Lock outer document scroll & track mobile visualViewport so switching tabs or focusing inputs never shifts the screen upward
  useEffect(() => {
    const html = document.documentElement;
    const body = document.body;
    const prevHtmlOverflow = html.style.overflow;
    const prevBodyOverflow = body.style.overflow;
    html.style.overflow = "hidden";
    body.style.overflow = "hidden";
    window.scrollTo(0, 0);

    const vv = window.visualViewport;
    const syncViewport = () => {
      if (window.scrollY !== 0) window.scrollTo(0, 0);
      if (!vv) return;
      setViewportBox({
        top: Math.max(0, Math.round(vv.offsetTop)),
        height: Math.round(vv.height),
      });
    };
    syncViewport();
    vv?.addEventListener("resize", syncViewport);
    vv?.addEventListener("scroll", syncViewport);
    window.addEventListener("scroll", syncViewport);

    return () => {
      html.style.overflow = prevHtmlOverflow;
      body.style.overflow = prevBodyOverflow;
      vv?.removeEventListener("resize", syncViewport);
      vv?.removeEventListener("scroll", syncViewport);
      window.removeEventListener("scroll", syncViewport);
    };
  }, []);

  // Scroll ONLY the inner chat container (never scrollIntoView, which shifts window/viewport upward on mobile)
  useEffect(() => {
    if (mode !== "ai" || !hasUserMessages) return;
    const sc = chatScrollRef.current;
    if (!sc) return;
    const raf = window.requestAnimationFrame(() => {
      sc.scrollTo({ top: sc.scrollHeight, behavior: "smooth" });
    });
    return () => window.cancelAnimationFrame(raf);
  }, [activeThreadMessages.length, copilotBusy, activeThreadId, mode, hasUserMessages]);

  // Auto-grow composer textarea smoothly
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(120, Math.max(24, el.scrollHeight))}px`;
  }, [input]);

  async function handleSubmit(e?: React.FormEvent) {
    e?.preventDefault();
    if ((!input.trim() && !attachment) || copilotBusy || parsingFile) return;
    const text = input;
    const file = attachment ?? undefined;
    setInput("");
    setAttachment(null);
    setFileError("");
    await sendCopilotPrompt(text, file);
  }

  async function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setParsingFile(true);
    setFileError("");
    try {
      const prepared = await prepareCopilotAttachment(file);
      setAttachment(prepared);
      setMode("ai");
      window.setTimeout(() => textareaRef.current?.focus({ preventScroll: true }), 60);
    } catch (err) {
      setFileError(err instanceof Error ? err.message : "파일을 읽지 못했습니다.");
    } finally {
      setParsingFile(false);
    }
  }

  function handleAskFromVisual(prefillPrompt: string, autoSend = false) {
    setMode("ai");
    if (autoSend) {
      void sendCopilotPrompt(prefillPrompt);
      return;
    }
    setInput(prefillPrompt);
    window.setTimeout(() => {
      const el = textareaRef.current;
      if (el) {
        el.focus({ preventScroll: true });
        el.setSelectionRange(el.value.length, el.value.length);
      }
    }, 80);
  }

  async function handleCopy(id: string, text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      window.setTimeout(() => setCopiedId(null), 1500);
    } catch {
      // ignore
    }
  }

  const starterCards = [
    {
      title: "오늘 수업 브리핑",
      sub: "미입력·오답·오늘 메모 한 번에",
      icon: Sparkles,
      onClick: () => void sendCopilotPrompt("오늘 남은 할 일과 출결·오답 현황 핵심만 브리핑해줘"),
    },
    {
      title: "출결 · 진도 마감",
      sub: "한 줄로 반 전체 기록 반영",
      icon: FileText,
      onClick: () => {
        const firstClass = state.classes[0]?.name || "고1 심화 A반";
        handleAskFromVisual(`${firstClass} 전원 출석, `);
      },
    },
    {
      title: "사진 · 파일 분석",
      sub: "채점 사진·명단 엑셀 바로 첨부",
      icon: Camera,
      onClick: () => fileRef.current?.click(),
    },
    {
      title: "시각 현황 보기",
      sub: "성적 그래프 · 학생 리포트",
      icon: BarChart3,
      onClick: () => {
        setVisualSubTab("analytics");
        setMode("visual");
      },
    },
  ];

  return (
    <div
      style={
        viewportBox
          ? { top: viewportBox.top, height: viewportBox.height }
          : undefined
      }
      className="fixed inset-x-0 top-0 flex h-[100dvh] w-full flex-col overflow-hidden overscroll-none bg-white text-black"
    >
      {/* Hidden universal file/camera input */}
      <input
        ref={fileRef}
        type="file"
        accept={UNIVERSAL_ACCEPT}
        className="hidden"
        onChange={e => void handleFileChange(e)}
      />

      {/* ==================== MINIMAL AI-NATIVE TOP HEADER ==================== */}
      <header className="z-30 flex h-14 shrink-0 items-center justify-between gap-2 bg-white/90 px-3 backdrop-blur-md">
        <button
          type="button"
          onClick={() => setDrawerOpen(true)}
          className="inline-flex h-10 w-10 items-center justify-center rounded-full text-black transition-colors active:bg-[#F2F2F3]"
          aria-label="대화 목록 및 메뉴 열기"
        >
          <Menu size={20} strokeWidth={1.9} />
        </button>

        {/* Center Floating Mode Pill: AI | 현황 */}
        <div
          role="tablist"
          aria-label="모바일 모드 전환"
          className="inline-flex items-center rounded-full bg-[#F2F2F3] p-1"
        >
          <button
            type="button"
            role="tab"
            aria-selected={mode === "ai"}
            onClick={() => setMode("ai")}
            className={`inline-flex min-h-[32px] items-center gap-1.5 rounded-full px-4 text-xs font-semibold transition-all ${
              mode === "ai"
                ? "bg-white text-black shadow-[0_1px_4px_rgba(0,0,0,0.1)]"
                : "text-[#666666]"
            }`}
          >
            <Sparkles size={12} className={mode === "ai" ? "text-accent" : "text-[#8C8C8C]"} />
            AI
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === "visual"}
            onClick={() => setMode("visual")}
            className={`relative inline-flex min-h-[32px] items-center gap-1.5 rounded-full px-4 text-xs font-semibold transition-all ${
              mode === "visual"
                ? "bg-white text-black shadow-[0_1px_4px_rgba(0,0,0,0.1)]"
                : "text-[#666666]"
            }`}
          >
            현황
            {pulse.unchecked > 0 && mode !== "visual" && (
              <span className="h-1.5 w-1.5 rounded-full bg-accent" />
            )}
          </button>
        </div>

        {/* Right: New Chat Icon (ChatGPT / Gemini Signature) */}
        <button
          type="button"
          onClick={() => {
            createNewChatThread();
            setMode("ai");
            setInput("");
            setAttachment(null);
          }}
          className="inline-flex h-10 w-10 items-center justify-center rounded-full text-black transition-colors active:bg-[#F2F2F3]"
          aria-label="새 대화 시작"
          title="새 대화 시작"
        >
          <SquarePen size={19} strokeWidth={1.9} />
        </button>
      </header>

      {/* ==================== MAIN BODY: AI CANVAS OR VISUAL HUB ==================== */}
      <div className="min-h-0 flex-1 overflow-hidden">
        {mode === "visual" ? (
          <MobileVisualHub
            initialSubTab={visualSubTab}
            onAskAi={handleAskFromVisual}
          />
        ) : (
          <div className="flex h-full flex-col">
            {/* Scrollable ChatGPT/Gemini Message Canvas */}
            <div
              ref={chatScrollRef}
              className="flex-1 overflow-y-auto overscroll-contain px-4 pt-2 pb-4"
            >
              {chatLoadingThread ? (
                <div className="flex h-full items-center justify-center gap-2 font-mono-tabular text-xs text-[#8C8C8C]">
                  <Loader2 size={15} className="animate-spin text-accent" />
                  대화 불러오는 중…
                </div>
              ) : !hasUserMessages ? (
                /* ---- AIRY AI-FIRST WELCOME CANVAS ---- */
                <div className="mx-auto flex min-h-full max-w-md flex-col justify-center py-6">
                  <motion.div
                    initial={{ opacity: 0, y: 12 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.45, ease: COPILOT_EASE }}
                    className="space-y-6"
                  >
                    {/* Minimal Brand Mark + Greeting */}
                    <div className="space-y-3 px-1">
                      <div className="inline-flex h-11 w-11 items-center justify-center rounded-[16px] bg-black font-bold text-white shadow-[0_10px_28px_rgba(0,0,0,0.14)]">
                        <span className="text-lg tracking-[-0.06em]">u</span>
                      </div>
                      <h1 className="text-[24px] font-semibold leading-[1.28] tracking-[-0.03em] text-black">
                        {state.settings.directorName} 선생님,
                        <br />
                        <span className="text-[#757575]">무엇을 도와드릴까요?</span>
                      </h1>

                      {/* Quiet Live Academy Pulse Pills */}
                      <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                        <button
                          type="button"
                          onClick={() => {
                            setVisualSubTab("today");
                            setMode("visual");
                          }}
                          className="inline-flex items-center gap-1.5 rounded-full border border-[#EBEBEB] bg-[#FAFAFA] px-3 py-1 text-[11px] font-medium text-[#555555] active:bg-[#EFEFEF]"
                        >
                          <span className="h-1.5 w-1.5 rounded-full bg-black" />
                          오늘 수업 {pulse.todayClassCount}반
                        </button>
                        {pulse.unchecked > 0 && (
                          <button
                            type="button"
                            onClick={() => {
                              setVisualSubTab("analytics");
                              setMode("visual");
                            }}
                            className="inline-flex items-center gap-1.5 rounded-full border border-[#EBEBEB] bg-[#FAFAFA] px-3 py-1 text-[11px] font-semibold text-black active:bg-[#EFEFEF]"
                          >
                            <span className="h-1.5 w-1.5 rounded-full bg-accent" />
                            미체크 {pulse.unchecked}명
                          </button>
                        )}
                        {pulse.openMemos > 0 && (
                          <button
                            type="button"
                            onClick={() => {
                              setVisualSubTab("today");
                              setMode("visual");
                            }}
                            className="inline-flex items-center gap-1.5 rounded-full border border-[#EBEBEB] bg-[#FAFAFA] px-3 py-1 text-[11px] font-medium text-[#555555] active:bg-[#EFEFEF]"
                          >
                            메모 {pulse.openMemos}건
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Clean 2x2 Gemini-Style Suggestion Cards */}
                    <div className="grid grid-cols-2 gap-2.5">
                      {starterCards.map(card => {
                        const Icon = card.icon;
                        return (
                          <button
                            key={card.title}
                            type="button"
                            disabled={copilotBusy}
                            onClick={card.onClick}
                            className="flex min-h-[104px] flex-col justify-between rounded-[20px] border border-[#EBEBEB] bg-[#FAFAFA] p-3.5 text-left transition-all active:scale-[0.98] active:bg-[#F2F2F3] disabled:opacity-40"
                          >
                            <span className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-white text-black shadow-[0_1px_3px_rgba(0,0,0,0.06)]">
                              <Icon size={15} />
                            </span>
                            <div className="mt-2.5">
                              <div className="text-[13px] font-semibold tracking-[-0.01em] text-black">
                                {card.title}
                              </div>
                              <p className="mt-0.5 text-[11px] leading-snug text-[#8C8C8C]">
                                {card.sub}
                              </p>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </motion.div>
                </div>
              ) : (
                /* ---- CONVERSATION STREAM (ChatGPT / Gemini Open Typographic Flow) ---- */
                <div className="mx-auto max-w-xl space-y-5 py-2">
                  {activeThreadMessages.map(msg => {
                    const isUser = msg.role === "user";
                    return (
                      <motion.div
                        key={msg.id}
                        initial={{ opacity: 0, y: 8 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ duration: 0.25, ease: COPILOT_EASE }}
                        className={`flex flex-col ${isUser ? "items-end" : "items-start"}`}
                      >
                        {isUser ? (
                          <div className="max-w-[85%] rounded-[22px] rounded-br-[6px] bg-[#161715] px-4 py-2.5 text-[14.5px] leading-[1.55] text-white whitespace-pre-wrap shadow-[0_2px_8px_rgba(0,0,0,0.06)]">
                            {msg.attachments?.length ? (
                              <div className="mb-1.5 inline-flex items-center gap-1 rounded-full bg-white/15 px-2.5 py-0.5 font-mono-tabular text-[10px]">
                                <Paperclip size={10} /> {msg.attachments[0].name}
                              </div>
                            ) : null}
                            <div>{msg.content}</div>
                          </div>
                        ) : (
                          <div className="w-full space-y-1.5">
                            <div className="flex items-start gap-2.5">
                              <span className="mt-0.5 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-black text-[11px] font-bold text-white">
                                u
                              </span>
                              <div className="min-w-0 flex-1 text-[14.5px] leading-[1.7] text-[#161715] whitespace-pre-wrap">
                                <FormattedMessageText text={msg.content} />
                              </div>
                            </div>

                            <div className="pl-8">
                              <MessageActionCardsGroup msg={msg} widthClass="w-full" />
                              <div className="mt-1.5 flex items-center gap-3 text-[11px] text-[#999999]">
                                <button
                                  type="button"
                                  onClick={() => void handleCopy(msg.id, msg.content)}
                                  className="inline-flex min-h-[28px] items-center gap-1 active:text-black"
                                >
                                  {copiedId === msg.id ? (
                                    <>
                                      <Check size={12} className="text-black" /> 복사됨
                                    </>
                                  ) : (
                                    <>
                                      <Copy size={12} /> 복사
                                    </>
                                  )}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setMode("visual")}
                                  className="inline-flex min-h-[28px] items-center gap-1 active:text-black"
                                >
                                  <BarChart3 size={12} /> 현황 보기
                                </button>
                              </div>
                            </div>
                          </div>
                        )}
                      </motion.div>
                    );
                  })}

                  {copilotBusy && (
                    <div className="flex items-center gap-2.5">
                      <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-black text-[11px] font-bold text-white">
                        u
                      </span>
                      <span className="inline-flex items-center gap-2 rounded-full bg-[#F4F4F5] px-3.5 py-1.5 text-xs font-medium text-[#555555]">
                        <Loader2 size={13} className="animate-spin text-black" />
                        UNIDESK AI 처리 중…
                      </span>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Sticky Batch Approval Pill when multiple actions await confirmation */}
            <AnimatePresence>
              {pendingApprovals.length >= 2 && (
                <motion.div
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: 8 }}
                  className="mx-3 mb-2 flex items-center justify-between gap-2 rounded-2xl bg-[#141414] px-3.5 py-2.5 text-white shadow-[0_8px_20px_rgba(0,0,0,0.16)]"
                >
                  <span className="text-xs font-semibold">
                    승인 대기 {pendingApprovals.length}건
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => commitAllPendingActions()}
                      className="inline-flex min-h-[32px] items-center gap-1 rounded-full bg-white px-3 text-[11px] font-bold text-black"
                    >
                      <CheckCheck size={13} /> 모두 승인
                    </button>
                    <button
                      type="button"
                      onClick={() => rejectAllPendingActions()}
                      className="min-h-[32px] rounded-full border border-white/25 px-3 text-[11px] text-white/80"
                    >
                      취소
                    </button>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>

            {/* ==================== SIGNATURE FLOATING PILL COMPOSER ==================== */}
            <div className="shrink-0 bg-gradient-to-t from-white via-white to-white/0 px-3 pt-1 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
              {fileError && (
                <div className="mb-2 rounded-2xl bg-[#FEF2F2] px-3.5 py-2 text-xs text-[#B91C1C]">
                  {fileError}
                </div>
              )}
              {parsingFile && (
                <div className="mb-2 inline-flex items-center gap-2 rounded-full bg-[#F4F4F5] px-3.5 py-1.5 text-xs text-[#555555]">
                  <Loader2 size={12} className="animate-spin text-black" /> 파일 내용 읽는 중…
                </div>
              )}

              <form
                onSubmit={handleSubmit}
                className="mx-auto max-w-xl rounded-[28px] border border-[#E2E2E2] bg-[#F5F5F7] px-2 py-2 shadow-[0_6px_24px_rgba(0,0,0,0.06)] transition-colors focus-within:border-black/35 focus-within:bg-white"
              >
                {attachment && (
                  <div className="mx-1.5 mb-2 flex items-center justify-between gap-2 rounded-2xl bg-white px-3 py-2 text-xs shadow-[0_1px_3px_rgba(0,0,0,0.05)]">
                    <div className="min-w-0">
                      <div className="truncate font-mono-tabular font-medium text-black">
                        {attachment.name}
                      </div>
                      {attachment.summary && (
                        <div className="truncate text-[10.5px] text-[#757575]">
                          {attachment.summary}
                        </div>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => setAttachment(null)}
                      className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[#757575] active:bg-[#F2F2F2]"
                      aria-label="첨부 제거"
                    >
                      <X size={14} />
                    </button>
                  </div>
                )}

                <div className="flex items-end gap-2">
                  <button
                    type="button"
                    disabled={parsingFile || copilotBusy}
                    onClick={() => fileRef.current?.click()}
                    className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-[#E6E6E6] bg-white text-black transition-colors active:bg-[#EFEFEF] disabled:opacity-40"
                    aria-label="사진 또는 파일 첨부"
                    title="사진·엑셀·PDF·한글 첨부"
                  >
                    <Plus size={19} strokeWidth={2} />
                  </button>

                  <textarea
                    ref={textareaRef}
                    rows={1}
                    value={input}
                    onChange={e => setInput(e.target.value)}
                    onKeyDown={e => {
                      if (e.key === "Enter" && !e.shiftKey) {
                        e.preventDefault();
                        void handleSubmit();
                      }
                    }}
                    placeholder="UNIDESK AI에게 말해보세요…"
                    className="max-h-[120px] min-h-[24px] flex-1 resize-none bg-transparent py-2 text-[16px] leading-[1.45] text-black placeholder:text-[#9A9A9A] focus:outline-none"
                  />

                  <button
                    type="submit"
                    disabled={copilotBusy || parsingFile || (!input.trim() && !attachment)}
                    className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-black text-white transition-all active:scale-95 disabled:bg-[#D4D4D4]"
                    aria-label="전송"
                  >
                    {copilotBusy ? (
                      <Loader2 size={16} className="animate-spin" />
                    ) : (
                      <ArrowUp size={18} strokeWidth={2.3} />
                    )}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}
      </div>

      {/* ==================== CHATGPT / GEMINI LEFT SLIDE-OVER DRAWER ==================== */}
      <AnimatePresence>
        {drawerOpen && (
          <>
            <motion.div
              key="ai-drawer-backdrop"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.18 }}
              onClick={() => setDrawerOpen(false)}
              className="fixed inset-0 z-40 bg-black/30 backdrop-blur-[1px]"
            />
            <motion.aside
              key="ai-drawer-panel"
              initial={{ x: "-100%" }}
              animate={{ x: 0 }}
              exit={{ x: "-100%" }}
              transition={{ duration: 0.26, ease: COPILOT_EASE }}
              className="fixed inset-y-0 left-0 z-50 flex h-[100dvh] w-[84vw] max-w-[310px] flex-col bg-white shadow-[8px_0_32px_rgba(0,0,0,0.12)]"
            >
              {/* Drawer Header */}
              <div className="flex h-14 shrink-0 items-center justify-between border-b border-[#F0F0F0] px-4">
                <UnideskLogo size="sm" />
                <button
                  type="button"
                  onClick={() => setDrawerOpen(false)}
                  className="inline-flex h-9 w-9 items-center justify-center rounded-full text-[#555555] active:bg-[#F2F2F2]"
                  aria-label="닫기"
                >
                  <X size={18} />
                </button>
              </div>

              {/* New Chat Pill CTA */}
              <div className="p-3.5">
                <button
                  type="button"
                  onClick={() => {
                    createNewChatThread();
                    setMode("ai");
                    setDrawerOpen(false);
                  }}
                  className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-full bg-black text-xs font-semibold text-white active:opacity-85"
                >
                  <SquarePen size={15} /> 새 대화 시작
                </button>
              </div>

              {/* Date-Grouped Conversation History */}
              <div className="flex-1 space-y-4 overflow-y-auto px-3 pb-4">
                {groupedThreads.map(group => (
                  <div key={group.key} className="space-y-1">
                    <div className="px-2.5 font-mono-tabular text-[10px] font-semibold text-[#A0A0A0]">
                      {group.label}
                    </div>
                    {group.threads.map(thread => {
                      const active = thread.id === activeThreadId;
                      return (
                        <div
                          key={thread.id}
                          className={`flex items-center justify-between gap-1 rounded-xl px-2.5 py-2 transition-colors ${
                            active ? "bg-[#F2F2F3]" : "active:bg-[#F7F7F7]"
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => {
                              void selectChatThread(thread.id);
                              setMode("ai");
                              setDrawerOpen(false);
                            }}
                            className="min-w-0 flex-1 text-left"
                          >
                            <div className="flex items-center gap-1.5">
                              {thread.pinned && (
                                <Pin size={10} className="shrink-0 text-accent" />
                              )}
                              <span
                                className={`truncate text-xs ${
                                  active ? "font-semibold text-black" : "font-medium text-[#333333]"
                                }`}
                              >
                                {thread.title}
                              </span>
                            </div>
                            <div className="mt-0.5 font-mono-tabular text-[10px] text-[#A0A0A0]">
                              {formatThreadTimestamp(thread.lastMessageAt)}
                            </div>
                          </button>
                          <button
                            type="button"
                            onClick={e => {
                              e.stopPropagation();
                              deleteChatThread(thread.id);
                            }}
                            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[#A0A0A0] active:text-[#DC2626]"
                            aria-label="대화 삭제"
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                ))}
              </div>

              {/* Bottom Utility Shortcuts */}
              <div className="space-y-1.5 border-t border-[#F0F0F0] bg-[#FAFAFA] p-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
                <div className="mb-1 flex items-center justify-between px-2 text-[11px] text-[#757575]">
                  <span className="truncate font-medium text-black">
                    {workspace?.name || state.settings.academyName}
                  </span>
                  <span className="shrink-0 font-mono-tabular font-semibold text-accent">
                    {pointsBalance.toLocaleString()}P
                  </span>
                </div>

                <Link
                  href="/settings"
                  onClick={() => setDrawerOpen(false)}
                  className="flex min-h-[40px] items-center gap-2.5 rounded-xl px-2.5 text-xs font-medium text-black active:bg-[#EFEFEF]"
                >
                  <Settings size={15} className="text-[#555555]" />
                  설정 · 포인트 충전
                </Link>
              </div>
            </motion.aside>
          </>
        )}
      </AnimatePresence>
    </div>
  );
}
