"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { AnimatePresence, motion } from "framer-motion";
import {
  ArrowUp,
  ArrowUpRight,
  Check,
  CheckCheck,
  Copy,
  FileSpreadsheet,
  Loader2,
  PanelLeftClose,
  PanelLeftOpen,
  Paperclip,
  Pencil,
  Pin,
  Plus,
  Search,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import { useUnidesk } from "@/core/store/UnideskStoreProvider";
import {
  UNIVERSAL_ACCEPT,
  prepareCopilotAttachment,
  type CopilotAttachmentPayload,
} from "@/domains/files/universal-file-parser";
import { downloadSampleRosterXlsx } from "@/domains/students/roster-import";
import {
  formatThreadTimestamp,
  groupThreadsByDate,
} from "@/domains/copilot/chat-history";
import {
  COPILOT_EASE,
  FormattedMessageText,
  MessageActionCardsGroup,
} from "@/components/copilot/CopilotMessageParts";
import { ScrambleText } from "@/components/motion/MathiPrimitives";

const STARTER_CARDS = [
  {
    no: "01",
    category: "학생 · 출결 일괄",
    title: "오늘 수업 출결·진도 한 줄 정리",
    prompt: "고1 심화 A반 전원 출석, 쎈 p.78까지 진도 반영하고 오답 미완료 학생 정리해줘",
  },
  {
    no: "02",
    category: "데이터 · 시험지 분석",
    title: "취약 단원 & 집중 케어 진단",
    prompt: "최근 성적이 하락한 학생과 공통 취약 단원을 표로 정리하고 대응 전략 제안해줘",
  },
  {
    no: "03",
    category: "AI 템플릿 · 카톡",
    title: "안내 카드 수정 및 카톡 발송 준비",
    prompt: "추석 인사 카드 휴원 날짜를 9/15~9/18로 수정하고 전체 원생 카톡 발송 초안 준비해줘",
  },
  {
    no: "04",
    category: "쌍둥이 문제 출제",
    title: "오답 단원 맞춤 쌍둥이 클리닉",
    prompt: "고1 이차함수 제한된 범위 최대·최소 유형으로 쌍둥이 변형 3문제 출제해줘",
  },
];

export default function DedicatedChatPage() {
  const {
    state,
    copilotBusy,
    sendCopilotPrompt,
    chatThreads,
    activeThreadId,
    activeThreadMessages,
    chatLoadingThread,
    chatLimits,
    createNewChatThread,
    selectChatThread,
    renameChatThread,
    togglePinChatThread,
    deleteChatThread,
    pruneOldChatThreads,
    commitAllPendingActions,
    rejectAllPendingActions,
  } = useUnidesk();

  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [isMobile, setIsMobile] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [editingThreadId, setEditingThreadId] = useState<string | null>(null);
  const [editingTitle, setEditingTitle] = useState("");
  const [pruneNotice, setPruneNotice] = useState("");

  const [input, setInput] = useState("");
  const [attachment, setAttachment] = useState<CopilotAttachmentPayload | null>(null);
  const [parsingFile, setParsingFile] = useState(false);
  const [fileError, setFileError] = useState("");
  const [dragOver, setDragOver] = useState(false);
  const [copiedMsgId, setCopiedMsgId] = useState<string | null>(null);

  const listRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const activeThread = useMemo(
    () => chatThreads.find(t => t.id === activeThreadId) ?? chatThreads[0],
    [chatThreads, activeThreadId]
  );

  const groupedThreads = useMemo(
    () => groupThreadsByDate(chatThreads, searchQuery),
    [chatThreads, searchQuery]
  );

  const pinnedCount = useMemo(
    () => chatThreads.filter(t => t.pinned).length,
    [chatThreads]
  );

  const pendingApprovals = useMemo(
    () => state.actionLogs.filter(l => l.status === "pending_approval"),
    [state.actionLogs]
  );

  const quotaPct = Math.min(
    100,
    Math.round((chatThreads.length / Math.max(1, chatLimits.maxThreads)) * 100)
  );

  const hasUserMessages = useMemo(
    () => activeThreadMessages.some(m => m.role === "user"),
    [activeThreadMessages]
  );

  useEffect(() => {
    const mq = window.matchMedia("(max-width: 767px)");
    const sync = () => {
      setIsMobile(mq.matches);
      if (mq.matches) setSidebarOpen(false);
    };
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);

  useEffect(() => {
    const sc = listRef.current;
    if (!sc || !hasUserMessages) return;
    sc.scrollTo({ top: sc.scrollHeight, behavior: "smooth" });
  }, [activeThreadMessages.length, copilotBusy, activeThreadId, hasUserMessages]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if ((!input.trim() && !attachment) || copilotBusy || parsingFile) return;
    const text = input;
    const file = attachment ?? undefined;
    setInput("");
    setAttachment(null);
    setFileError("");
    await sendCopilotPrompt(text, file);
  }

  async function attachSingleFile(file: File) {
    setParsingFile(true);
    setFileError("");
    try {
      const prepared = await prepareCopilotAttachment(file);
      setAttachment(prepared);
    } catch (err) {
      setFileError(err instanceof Error ? err.message : "파일을 읽지 못했습니다.");
    } finally {
      setParsingFile(false);
    }
  }

  async function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    await attachSingleFile(file);
  }

  function handleCommitRename(threadId: string) {
    if (editingTitle.trim()) {
      renameChatThread(threadId, editingTitle);
    }
    setEditingThreadId(null);
    setEditingTitle("");
  }

  function handlePruneOld() {
    const removed = pruneOldChatThreads(20);
    setPruneNotice(
      removed > 0
        ? `미고정 오래된 대화 ${removed}개를 정리했습니다.`
        : "정리할 오래된 대화가 없습니다 (최근 20개 및 고정 대화 보호)."
    );
    window.setTimeout(() => setPruneNotice(""), 3500);
  }

  async function handleCopyMessage(msgId: string, text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedMsgId(msgId);
      window.setTimeout(() => setCopiedMsgId(null), 1600);
    } catch {
      // ignore clipboard errors
    }
  }

  return (
    <div
      onDragOver={e => {
        e.preventDefault();
        setDragOver(true);
      }}
      onDragLeave={e => {
        if (e.currentTarget === e.target) setDragOver(false);
      }}
      onDrop={e => {
        e.preventDefault();
        setDragOver(false);
        const dropped = e.dataTransfer.files?.[0];
        if (dropped && !parsingFile && !copilotBusy) {
          void attachSingleFile(dropped);
        }
      }}
      className="relative flex h-full w-full overflow-hidden bg-white"
    >
      {/* Full-Canvas Drag Overlay */}
      {dragOver && (
        <div className="pointer-events-none absolute inset-4 z-40 flex flex-col items-center justify-center gap-2 border-2 border-dashed border-accent bg-white/95 text-center">
          <Paperclip size={22} className="text-accent" />
          <div className="text-sm font-semibold text-black">여기에 파일을 놓아 바로 분석하세요</div>
          <div className="font-mono-tabular text-[11px] text-[#757575]">
            XLSX · CSV · HWPX · DOCX · PDF · IMAGE · TXT
          </div>
        </div>
      )}

      {/* ==================== LEFT SIDEBAR: CHATGPT-STYLE DATE-GROUPED THREADS ==================== */}
      <AnimatePresence initial={false}>
        {sidebarOpen && isMobile && (
          <motion.div
            key="chat-mobile-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setSidebarOpen(false)}
            className="fixed inset-0 z-30 bg-black/30 md:hidden"
          />
        )}
        {sidebarOpen && (
          <motion.aside
            key="chat-sidebar"
            initial={isMobile ? { x: "-100%", opacity: 0 } : { width: 0, opacity: 0 }}
            animate={isMobile ? { x: 0, opacity: 1 } : { width: 280, opacity: 1 }}
            exit={isMobile ? { x: "-100%", opacity: 0 } : { width: 0, opacity: 0 }}
            transition={{ duration: 0.28, ease: COPILOT_EASE }}
            className={`flex shrink-0 flex-col overflow-hidden border-r border-[#E8E8E8] bg-[#FAFAFA] ${
              isMobile ? "fixed inset-y-0 left-0 z-40 h-[100dvh] w-[84vw] max-w-[300px]" : "h-full"
            }`}
          >
            {/* Top: New Chat CTA + Search */}
            <div className="space-y-3 border-b border-[#E8E8E8] p-4">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 font-mono-tabular text-[10px] font-semibold tracking-[0.06em] text-[#757575]">
                  <span className="inline-block h-1.5 w-1.5 bg-accent" />
                  06 — CHAT HISTORY
                </span>
                <button
                  type="button"
                  onClick={() => setSidebarOpen(false)}
                  className="p-1 text-[#8C8C8C] transition-colors hover:text-black"
                  title="대화 목록 접기"
                >
                  <PanelLeftClose size={14} />
                </button>
              </div>

              <button
                type="button"
                onClick={() => {
                  createNewChatThread();
                  setEditingThreadId(null);
                  if (isMobile) setSidebarOpen(false);
                  textareaRef.current?.focus();
                }}
                className="flex min-h-[40px] w-full items-center justify-center gap-2 bg-black py-2.5 text-xs font-semibold text-white transition-colors hover:bg-accent-hover hover:text-accent-hover-fg md:min-h-0"
              >
                <Plus size={14} /> 새 대화 시작
              </button>

              <div className="flex items-center gap-2 border-b border-[#DCDCDC] pb-1.5 focus-within:border-black">
                <Search size={12} className="shrink-0 text-[#A9A9A9]" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={e => setSearchQuery(e.target.value)}
                  placeholder="대화 제목 검색…"
                  className="min-w-0 flex-1 bg-transparent text-xs text-black placeholder:text-[#A9A9A9] focus:outline-none"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery("")}
                    className="text-[#A9A9A9] hover:text-black"
                  >
                    <X size={11} />
                  </button>
                )}
              </div>
            </div>

            {/* Middle: Scrollable Date-Grouped Thread List */}
            <div className="flex-1 space-y-5 overflow-y-auto px-3 py-4">
              {groupedThreads.length === 0 ? (
                <div className="py-12 text-center text-xs text-[#8C8C8C]">
                  일치하는 대화가 없습니다.
                </div>
              ) : (
                groupedThreads.map(group => (
                  <div key={group.key} className="space-y-1">
                    <div className="flex items-center justify-between px-2 pb-1 font-mono-tabular text-[10px] font-semibold text-[#A9A9A9]">
                      <span>{group.label}</span>
                      <span>{group.threads.length}</span>
                    </div>

                    <div className="space-y-0.5">
                      {group.threads.map(thread => {
                        const isActive = thread.id === activeThreadId;
                        const isEditing = editingThreadId === thread.id;

                        return (
                          <div
                            key={thread.id}
                            className={`group flex items-center justify-between gap-2 border-l-2 px-2.5 py-2 transition-colors ${
                              isActive
                                ? "border-black bg-white shadow-[0_1px_2px_rgba(0,0,0,0.03)]"
                                : "border-transparent hover:bg-white/80"
                            }`}
                          >
                            {isEditing ? (
                              <form
                                onSubmit={e => {
                                  e.preventDefault();
                                  handleCommitRename(thread.id);
                                }}
                                className="flex min-w-0 flex-1 items-center gap-1.5"
                              >
                                <input
                                  type="text"
                                  autoFocus
                                  value={editingTitle}
                                  onChange={e => setEditingTitle(e.target.value)}
                                  onKeyDown={e => {
                                    if (e.key === "Escape") setEditingThreadId(null);
                                  }}
                                  className="min-w-0 flex-1 border-b border-black bg-transparent py-0.5 text-xs text-black focus:outline-none"
                                />
                                <button
                                  type="submit"
                                  className="p-0.5 text-black hover:text-accent"
                                  title="저장"
                                >
                                  <Check size={12} />
                                </button>
                              </form>
                            ) : (
                              <button
                                type="button"
                                onClick={() => {
                                  void selectChatThread(thread.id);
                                  if (isMobile) setSidebarOpen(false);
                                }}
                                className="min-w-0 flex-1 py-1 text-left md:py-0"
                              >
                                <div className="flex items-center gap-1.5">
                                  {thread.pinned && (
                                    <Pin size={10} className="shrink-0 text-accent" />
                                  )}
                                  <span
                                    className={`truncate text-xs ${
                                      isActive
                                        ? "font-semibold text-black"
                                        : "font-medium text-[#333333]"
                                    }`}
                                    title={thread.title}
                                  >
                                    {thread.title}
                                  </span>
                                </div>
                                <div className="mt-0.5 flex items-center gap-1.5 font-mono-tabular text-[10px] text-[#A9A9A9]">
                                  <span>{formatThreadTimestamp(thread.lastMessageAt)}</span>
                                  <span>· {thread.messageCount}개</span>
                                </div>
                              </button>
                            )}

                            {!isEditing && (
                              <div className="flex shrink-0 items-center gap-0.5 opacity-100 transition-opacity md:opacity-0 md:group-hover:opacity-100">
                                <button
                                  type="button"
                                  onClick={e => {
                                    e.stopPropagation();
                                    togglePinChatThread(thread.id);
                                  }}
                                  title={thread.pinned ? "고정 해제" : "상단 고정 (자동 삭제 제외)"}
                                  className={`p-1 transition-colors ${
                                    thread.pinned
                                      ? "text-accent"
                                      : "text-[#8C8C8C] hover:text-black"
                                  }`}
                                >
                                  <Pin size={11} />
                                </button>
                                <button
                                  type="button"
                                  onClick={e => {
                                    e.stopPropagation();
                                    setEditingThreadId(thread.id);
                                    setEditingTitle(thread.title);
                                  }}
                                  title="이름 변경"
                                  className="p-1 text-[#8C8C8C] transition-colors hover:text-black"
                                >
                                  <Pencil size={11} />
                                </button>
                                <button
                                  type="button"
                                  onClick={e => {
                                    e.stopPropagation();
                                    deleteChatThread(thread.id);
                                  }}
                                  title="대화 삭제"
                                  className="p-1 text-[#8C8C8C] transition-colors hover:text-[#DC2626]"
                                >
                                  <Trash2 size={11} />
                                </button>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ))
              )}
            </div>

            {/* Bottom: 50-Thread Storage Quota Bar */}
            <div className="space-y-2 border-t border-[#E8E8E8] bg-white px-4 py-3.5">
              <div className="flex items-center justify-between font-mono-tabular text-[10px]">
                <span className="font-semibold text-black">
                  저장 공간 {chatThreads.length} / {chatLimits.maxThreads}
                </span>
                <span className="text-[#8C8C8C]">고정 {pinnedCount}</span>
              </div>

              <div className="h-1.5 w-full overflow-hidden bg-[#EFEFEF]">
                <motion.div
                  className="h-full"
                  initial={{ width: 0 }}
                  animate={{ width: `${quotaPct}%` }}
                  transition={{ duration: 0.45, ease: COPILOT_EASE }}
                  style={{
                    backgroundColor:
                      quotaPct >= 95
                        ? "#DC2626"
                        : quotaPct >= 80
                          ? "#D97706"
                          : "#111111",
                  }}
                />
              </div>

              <div className="flex items-center justify-between gap-2 text-[10px] text-[#757575]">
                <span className="truncate">
                  {pruneNotice || "50개 초과 시 미고정 오래된 대화 자동 정리"}
                </span>
                {chatThreads.length > 1 && (
                  <button
                    type="button"
                    onClick={handlePruneOld}
                    className="shrink-0 whitespace-nowrap font-medium text-black underline underline-offset-2 hover:text-accent"
                  >
                    정리
                  </button>
                )}
              </div>
            </div>
          </motion.aside>
        )}
      </AnimatePresence>

      {/* ==================== RIGHT MAIN STAGE: SPACIOUS CHATGPT-STYLE CONVERSATION ==================== */}
      <div className="flex min-w-0 flex-1 flex-col bg-white">
        {/* Top Thread Toolbar */}
        <div className="flex h-12 shrink-0 items-center justify-between gap-3 border-b border-[#E8E8E8] px-5">
          <div className="flex min-w-0 items-center gap-3">
            {!sidebarOpen && (
              <button
                type="button"
                onClick={() => setSidebarOpen(true)}
                className="inline-flex items-center gap-1.5 border border-[#E8E8E8] px-2 py-1 font-mono-tabular text-[10px] text-[#555555] transition-colors hover:border-black hover:text-black"
                title="대화 목록 열기"
              >
                <PanelLeftOpen size={13} />
                <span>{chatThreads.length}</span>
              </button>
            )}

            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h1 className="truncate text-sm font-semibold text-black">
                  {activeThread?.title || "새 대화"}
                </h1>
                {activeThread?.pinned && <Pin size={11} className="shrink-0 text-accent" />}
              </div>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <Link
              href="/settings#ai"
              className={`inline-flex items-center gap-1.5 whitespace-nowrap border px-2.5 py-1 font-mono-tabular text-[10px] font-semibold transition-colors ${
                state.settings.alwaysApproveActions
                  ? "border-black bg-black text-white"
                  : "border-[#E8E8E8] bg-white text-[#757575] hover:border-black hover:text-black"
              }`}
              title="설정에서 AI 승인 권한 변경"
            >
              <span
                className={`inline-block h-1.5 w-1.5 rounded-full ${
                  state.settings.alwaysApproveActions ? "bg-[#22C55E]" : "bg-[#CCCCCC]"
                }`}
              />
              {state.settings.alwaysApproveActions ? "항상 승인 ON" : "승인 모드 설정"}
            </Link>

            {activeThread && (
              <>
                <button
                  type="button"
                  onClick={() => togglePinChatThread(activeThread.id)}
                  title={activeThread.pinned ? "고정 해제" : "이 대화 고정"}
                  className={`border p-1.5 transition-colors ${
                    activeThread.pinned
                      ? "border-accent text-accent"
                      : "border-[#E8E8E8] text-[#757575] hover:border-black hover:text-black"
                  }`}
                >
                  <Pin size={12} />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setEditingThreadId(activeThread.id);
                    setEditingTitle(activeThread.title);
                    setSidebarOpen(true);
                  }}
                  title="제목 수정"
                  className="border border-[#E8E8E8] p-1.5 text-[#757575] transition-colors hover:border-black hover:text-black"
                >
                  <Pencil size={12} />
                </button>
              </>
            )}
          </div>
        </div>

        {/* Sticky Batch Approval Banner (when 2+ actions pending) */}
        <AnimatePresence>
          {pendingApprovals.length >= 2 && (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: "auto" }}
              exit={{ opacity: 0, height: 0 }}
              transition={{ duration: 0.25, ease: COPILOT_EASE }}
              className="overflow-hidden border-b border-black bg-[#FAFAFA]"
            >
              <div className="mx-auto flex max-w-[820px] flex-wrap items-center justify-between gap-3 px-6 py-3">
                <div className="flex items-center gap-2.5">
                  <span className="inline-block h-2 w-2 rounded-full bg-accent" />
                  <span className="font-mono-tabular text-xs font-semibold text-black">
                    승인 대기 {pendingApprovals.length}건
                  </span>
                  <span className="hidden text-xs text-[#666666] sm:inline">
                    여러 개의 변경 작업을 한 번에 승인하거나 취소할 수 있습니다.
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => commitAllPendingActions()}
                    className="inline-flex items-center gap-1.5 bg-black px-3.5 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-accent-hover hover:text-accent-hover-fg"
                  >
                    <CheckCheck size={13} /> {pendingApprovals.length}건 모두 승인
                  </button>
                  <button
                    type="button"
                    onClick={() => rejectAllPendingActions()}
                    className="border border-[#D4D4D4] bg-white px-3 py-1.5 text-xs text-[#666666] transition-colors hover:border-black hover:text-black"
                  >
                    모두 취소
                  </button>
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Scrollable Message Stream */}
        <div ref={listRef} className="flex-1 overflow-y-auto overscroll-contain px-5 py-8 sm:px-8">
          <div className="mx-auto w-full max-w-[780px]">
            {chatLoadingThread ? (
              <div className="flex h-64 items-center justify-center gap-2 font-mono-tabular text-xs text-[#757575]">
                <Loader2 size={15} className="animate-spin text-accent" /> 대화 기록 불러오는 중…
              </div>
            ) : !hasUserMessages ? (
              /* Spacious Mathi Empty-Thread Welcome Stage */
              <motion.div
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.45, ease: COPILOT_EASE }}
                className="space-y-10 pt-8 sm:pt-14"
              >
                <div className="space-y-3">
                  <div className="inline-flex items-center gap-2 font-mono-tabular text-[11px] text-[#757575]">
                    <span className="inline-block h-1.5 w-1.5 bg-accent" />
                    <ScrambleText text="UNIDESK AI WORKSPACE CHAT" />
                  </div>
                  <h2 className="text-3xl font-semibold tracking-[-0.04em] text-black sm:text-[36px]">
                    무엇을 도와드릴까요?
                  </h2>
                  <p className="max-w-xl break-keep text-sm leading-relaxed text-[#757575]">
                    학생 기록, 시험지 분석, AI 템플릿 제작, 쌍둥이 문제 출제, 카톡 발송 준비까지 대화로 바로 실행하고 날짜별로 기록을 관리하세요.
                  </p>
                </div>

                {/* 2x2 Editorial Starter Cards */}
                <div className="mathi-index-list grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                  {STARTER_CARDS.map(card => (
                    <button
                      key={card.no}
                      type="button"
                      disabled={copilotBusy}
                      onClick={() => void sendCopilotPrompt(card.prompt)}
                      className="mathi-index-row group flex flex-col justify-between border border-[#E8E8E8] bg-white p-5 text-left transition-colors hover:border-black hover:bg-[#FAFAFA]"
                    >
                      <div>
                        <div className="flex items-center justify-between font-mono-tabular text-[10px] text-[#A9A9A9]">
                          <span>
                            {card.no} / {card.category}
                          </span>
                          <ArrowUpRight
                            size={12}
                            className="transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-black"
                          />
                        </div>
                        <div className="mt-2.5 text-sm font-semibold text-black">{card.title}</div>
                        <p className="mt-1.5 break-keep text-xs leading-relaxed text-[#757575]">
                          “{card.prompt}”
                        </p>
                      </div>
                    </button>
                  ))}
                </div>

                {state.students.length === 0 && (
                  <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#E8E8E8] pt-5 text-xs text-[#757575]">
                    <span>
                      아직 학생 명단이 없다면 엑셀·한글·PDF·사진 파일을 이 채팅창에 바로 끌어다 놓으세요.
                    </span>
                    <button
                      type="button"
                      onClick={downloadSampleRosterXlsx}
                      className="inline-flex items-center gap-1.5 font-semibold text-black underline underline-offset-4 hover:text-accent"
                    >
                      <FileSpreadsheet size={13} /> 샘플 명단 엑셀(.xlsx) 받기
                    </button>
                  </div>
                )}
              </motion.div>
            ) : (
              /* Spacious Conversation Thread Messages */
              <div className="space-y-7 pb-6">
                {activeThreadMessages.map(msg => (
                  <motion.div
                    key={msg.id}
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.3, ease: COPILOT_EASE }}
                    className={`flex flex-col ${msg.role === "user" ? "items-end" : "items-start"}`}
                  >
                    {msg.role === "user" ? (
                      <div className="max-w-[82%] bg-[#161715] px-4 py-3 text-[13.5px] leading-[1.7] whitespace-pre-wrap text-white">
                        {msg.attachments?.length ? (
                          <div className="mb-2 inline-flex items-center gap-1.5 border border-white/20 px-2 py-0.5 font-mono-tabular text-[10px] text-white/85">
                            <Paperclip size={10} /> {msg.attachments[0].name}
                          </div>
                        ) : null}
                        <div>{msg.content}</div>
                      </div>
                    ) : (
                      <div className="group w-full max-w-[92%]">
                        <div className="mb-1.5 flex items-center justify-between gap-2 font-mono-tabular text-[10px] text-[#A9A9A9]">
                          <span className="inline-flex items-center gap-1.5 font-semibold text-black">
                            <Sparkles size={10} className="text-accent" /> UNIDESK AI
                          </span>
                          <div className="flex items-center gap-3">
                            {msg.modelUsed && <span>{msg.modelUsed}</span>}
                            <button
                              type="button"
                              onClick={() => void handleCopyMessage(msg.id, msg.content)}
                              className="inline-flex items-center gap-1 text-[#8C8C8C] opacity-0 transition-opacity hover:text-black group-hover:opacity-100"
                              title="답변 복사"
                            >
                              {copiedMsgId === msg.id ? (
                                <>
                                  <Check size={10} /> 복사됨
                                </>
                              ) : (
                                <>
                                  <Copy size={10} /> 복사
                                </>
                              )}
                            </button>
                          </div>
                        </div>

                        <div className="border-l-2 border-[#E8E8E8] pl-4 text-[13.5px] leading-[1.75] whitespace-pre-wrap text-[#161715]">
                          <FormattedMessageText text={msg.content} />
                        </div>

                        <div className="pl-4">
                          <MessageActionCardsGroup msg={msg} widthClass="w-full max-w-[540px]" />
                        </div>
                      </div>
                    )}
                  </motion.div>
                ))}

                {copilotBusy && (
                  <div className="inline-flex items-center gap-2 border-l-2 border-accent bg-[#FAFAFA] px-4 py-2.5 font-mono-tabular text-xs text-accent">
                    <Loader2 size={13} className="animate-spin" /> AI가 워크스페이스 작업을 처리하고 있습니다…
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Centered Floating Mathi Composer */}
        <div className="shrink-0 border-t border-[#E8E8E8] bg-white px-5 pt-3.5 pb-4 sm:px-8">
          <form onSubmit={handleSubmit} className="mx-auto w-full max-w-[780px] space-y-2">
            {fileError && (
              <div className="border-l-2 border-[#B91C1C] bg-[#FEF2F2] px-3 py-2 text-xs text-[#991B1B]">
                {fileError}
              </div>
            )}
            {parsingFile && (
              <div className="flex items-center gap-2 border border-[#E8E8E8] bg-[#FAFAFA] px-3 py-2 font-mono-tabular text-[11px] text-[#757575]">
                <Loader2 size={12} className="animate-spin text-accent" /> 파일 내용 추출 중…
              </div>
            )}
            {attachment && (
              <div className="flex items-center justify-between gap-3 border border-[#E8E8E8] bg-[#FAFAFA] px-3 py-2 text-xs text-black">
                <div className="min-w-0">
                  <div className="truncate font-mono-tabular font-medium">{attachment.name}</div>
                  {attachment.summary && (
                    <div className="truncate font-mono-tabular text-[10px] text-[#757575]">
                      {attachment.summary}
                    </div>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => setAttachment(null)}
                  className="shrink-0 text-[#757575] hover:text-black"
                >
                  <X size={13} />
                </button>
              </div>
            )}

            <div className="flex items-end gap-2 border border-[#D4D4D4] bg-white px-3.5 py-2.5 transition-colors focus-within:border-black">
              <input
                ref={fileRef}
                type="file"
                accept={UNIVERSAL_ACCEPT}
                className="hidden"
                onChange={e => void handleFileChange(e)}
              />
              <button
                type="button"
                disabled={parsingFile || copilotBusy}
                onClick={() => fileRef.current?.click()}
                className="p-1.5 text-[#757575] transition-colors hover:text-black disabled:opacity-40"
                title="엑셀·한글(HWPX)·워드(DOCX)·PDF·이미지 첨부"
              >
                <Paperclip size={16} />
              </button>
              <textarea
                ref={textareaRef}
                rows={1}
                value={input}
                onChange={e => setInput(e.target.value)}
                onKeyDown={e => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    void handleSubmit(e);
                  }
                }}
                placeholder="AI에게 자유롭게 질문하거나 학원 업무를 지시하세요 (Shift+Enter 줄바꿈 · 파일 드래그 첨부 가능)"
                className="max-h-36 min-h-[28px] flex-1 resize-none bg-transparent py-1 text-sm text-black placeholder:text-[#A9A9A9] focus:outline-none"
              />
              <button
                type="submit"
                disabled={copilotBusy || parsingFile || (!input.trim() && !attachment)}
                className="inline-flex h-8 w-8 shrink-0 items-center justify-center bg-black text-white transition-colors hover:bg-accent-hover hover:text-accent-hover-fg disabled:opacity-25"
                aria-label="전송"
              >
                <ArrowUp size={15} />
              </button>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 font-mono-tabular text-[10px] text-[#A9A9A9]">
              <span>학생 · AI 템플릿 · 시험지 · 분석 · 메모와 실시간 연동</span>
              <span>최대 {chatLimits.maxThreads}개 대화 보관 · 고정 대화 자동 보호</span>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
