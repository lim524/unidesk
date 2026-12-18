"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  ArrowUpRight,
  Check,
  CheckCheck,
  FileSpreadsheet,
  History,
  Loader2,
  Paperclip,
  Pencil,
  Pin,
  Plus,
  Search,
  Trash2,
  Undo2,
  X,
} from "lucide-react";
import { useUnidesk } from "@/core/store/UnideskStoreProvider";
import { downloadSampleRosterXlsx } from "@/domains/students/roster-import";
import {
  UNIVERSAL_ACCEPT,
  prepareCopilotAttachment,
  type CopilotAttachmentPayload,
} from "@/domains/files/universal-file-parser";
import {
  formatThreadTimestamp,
  groupThreadsByDate,
} from "@/domains/copilot/chat-history";
import type { AiActionLogEntry } from "@/core/types";

const MATHI_EASE: [number, number, number, number] = [0.19, 1, 0.22, 1];

const QUICK_PROMPTS_BY_ROUTE: Record<string, string[]> = {
  "/desk": [
    "오늘 남은 할 일과 인수인계 핵심만 브리핑해줘",
    "고1 심화 A반 전원 출석, 쎈 p.78까지 진도 반영해줘",
    "추석 인사 카드 휴원 날짜 9/15~9/18로 수정하고 카톡 준비해줘",
  ],
  "/students": [
    "고2 수1·수2 내신반 전원 출석, 마플시너지 p.160 진도 기록해줘",
    "고1 심화 A반에 홍길동(고1) 학생 등록해줘",
    "인수인계에 오늘 결석생 보강 일정 적어둬",
  ],
  "/studio": [
    "성적 최근 5개 가져와서 꺾은선 그래프로 띄워줘",
    "최근 5회 숙제 수행률 막대그래프 추가해줘",
    "최근 4회 오답 정복률 영역 그래프로 넣어줘",
    "추석 인사 카드 휴원 날짜 9/15~9/18로 수정해줘",
  ],
  "/problems": [
    "고1 이차함수 제한된 범위 쌍둥이 3문제 출제해줘",
    "고3 미적분 킬러 변형 2문제 만들어줘",
    "고2 삼각함수 코사인법칙 변형 2문제 출제해줘",
  ],
  "/analytics": [
    "최근 성적이 하락한 학생과 공통 취약 단원을 요약해줘",
    "반별 출결·과제·오답 정복률 비교 리포트 만들어줘",
    "이번 시험지 분석 결과를 토대로 기말고사 1등급 전략 정리해줘",
  ],
  "/memo": [
    "달력에 등록된 오늘·이번 주 일정과 인수인계 핵심 브리핑해줘",
    "내일 달력 메모에 고1 보강 일정 및 교재 배부 적어둬",
    "다가오는 일정 기준으로 이번 주 우선순위 정리해줘",
  ],
};

function FormattedMessageText({ text }: { text: string }) {
  const parts = text.split(/(\*\*[^*]+\*\*|\*[^*]+\*)/g);
  return (
    <div>
      {parts.map((part, i) => {
        if (part.startsWith("**") && part.endsWith("**")) {
          return (
            <strong key={i} className="font-semibold text-black">
              {part.slice(2, -2)}
            </strong>
          );
        }
        if (part.startsWith("*") && part.endsWith("*")) {
          return (
            <em key={i} className="italic opacity-85">
              {part.slice(1, -1)}
            </em>
          );
        }
        return <span key={i}>{part}</span>;
      })}
    </div>
  );
}

function ActionCard({ log }: { log: AiActionLogEntry }) {
  const { commitPendingAction, rejectPendingAction, revertAction } = useUnidesk();

  const tierLabel =
    log.tier === 3
      ? "TIER 03 · FINAL GATE"
      : log.tier === 2
        ? "TIER 02 · BATCH DIFF"
        : "TIER 01 · AUTO + UNDO";

  return (
    <motion.div
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3, ease: MATHI_EASE }}
      className={`mt-2 border bg-white p-3 text-xs ${
        log.tier === 3
          ? "border-accent"
          : log.tier === 2
            ? "border-black"
            : "border-[#E8E8E8]"
      }`}
    >
      <div className="flex items-center justify-between gap-2 font-mono-tabular text-[10px]">
        <span className={log.tier === 3 ? "font-semibold text-accent" : "font-semibold text-black"}>
          {tierLabel}
        </span>
        <span
          className={
            log.status === "applied"
              ? "text-black"
              : log.status === "reverted" || log.status === "rejected"
                ? "text-[#A9A9A9]"
                : "font-semibold text-accent"
          }
        >
          {log.status === "applied"
            ? "● APPLIED"
            : log.status === "reverted"
              ? "REVERTED"
              : log.status === "rejected"
                ? "CANCELED"
                : "PENDING"}
        </span>
      </div>

      <p className="mt-1.5 text-[12px] leading-relaxed text-[#161715]">{log.summary}</p>

      {log.status === "pending_approval" && (
        <div className="mt-3 flex items-center gap-2">
          <button
            type="button"
            onClick={() => commitPendingAction(log.id)}
            className={`flex-1 py-1.5 text-[11px] font-medium transition-colors ${
              log.tier === 3
                ? "bg-accent text-accent-fg hover:bg-black hover:text-white"
                : "bg-black text-white hover:bg-accent-hover hover:text-accent-hover-fg"
            }`}
          >
            {log.action.type === "request_kakao_dispatch" ? "발송 확정" : "적용 승인"}
          </button>
          <button
            type="button"
            onClick={() => rejectPendingAction(log.id)}
            className="border border-[#E8E8E8] bg-white px-3 py-1.5 text-[11px] text-[#757575] transition-colors hover:border-black hover:text-black"
          >
            취소
          </button>
        </div>
      )}

      {log.status === "applied" && log.action.type !== "request_kakao_dispatch" && (
        <div className="mt-2.5 flex justify-end border-t border-[#F0F0F0] pt-2">
          <button
            type="button"
            onClick={() => revertAction(log.id)}
            className="inline-flex items-center gap-1 font-mono-tabular text-[10px] text-[#757575] transition-colors hover:text-accent"
          >
            <Undo2 size={11} /> UNDO / 되돌리기
          </button>
        </div>
      )}
    </motion.div>
  );
}

export function GlobalCopilotSidebar() {
  const {
    state,
    copilotOpen,
    setCopilotOpen,
    copilotBusy,
    uiContext,
    sendCopilotPrompt,
    chatThreads,
    activeThreadId,
    activeThreadMessages,
    chatCloudStatus,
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

  const [input, setInput] = useState("");
  const [attachment, setAttachment] = useState<CopilotAttachmentPayload | null>(null);
  const [parsingFile, setParsingFile] = useState(false);
  const [fileError, setFileError] = useState("");
  const [dragOver, setDragOver] = useState(false);

  // ChatGPT-style History Drawer states
  const [historyOpen, setHistoryOpen] = useState(false);
  const [historySearch, setHistorySearch] = useState("");
  const [editingThreadId, setEditingThreadId] = useState<string | null>(null);
  const [editingTitle, setEditingTitle] = useState("");
  const [pruneNotice, setPruneNotice] = useState("");

  const endRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!historyOpen) {
      endRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [activeThreadMessages.length, copilotBusy, activeThreadId, historyOpen]);

  const activeThread = useMemo(
    () => chatThreads.find(t => t.id === activeThreadId) ?? chatThreads[0],
    [chatThreads, activeThreadId]
  );

  const groupedThreads = useMemo(
    () => groupThreadsByDate(chatThreads, historySearch),
    [chatThreads, historySearch]
  );

  const pinnedCount = useMemo(
    () => chatThreads.filter(t => t.pinned).length,
    [chatThreads]
  );

  const quotaPct = Math.min(
    100,
    Math.round((chatThreads.length / Math.max(1, chatLimits.maxThreads)) * 100)
  );

  const pendingApprovals = useMemo(
    () => state.actionLogs.filter(l => l.status === "pending_approval"),
    [state.actionLogs]
  );

  const quickPrompts = QUICK_PROMPTS_BY_ROUTE[uiContext.route] || QUICK_PROMPTS_BY_ROUTE["/desk"];

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if ((!input.trim() && !attachment) || copilotBusy || parsingFile) return;
    const text = input;
    const file = attachment ?? undefined;
    setInput("");
    setAttachment(null);
    setFileError("");
    setHistoryOpen(false);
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

  function handleStartNewChat() {
    createNewChatThread();
    setHistoryOpen(false);
    setEditingThreadId(null);
  }

  async function handleSelectThread(threadId: string) {
    if (editingThreadId) return;
    await selectChatThread(threadId);
    setHistoryOpen(false);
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
        ? `오래된 미고정 대화 ${removed}개를 정리했습니다.`
        : "정리할 오래된 대화가 없습니다 (최근 20개 및 고정 대화 유지)."
    );
    window.setTimeout(() => setPruneNotice(""), 3200);
  }

  return (
    <AnimatePresence>
      {copilotOpen && (
        <motion.aside
          initial={{ width: 0, opacity: 0 }}
          animate={{ width: 356, opacity: 1 }}
          exit={{ width: 0, opacity: 0 }}
          transition={{ duration: 0.4, ease: MATHI_EASE }}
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
          className={`no-print mathi-glass relative flex h-full shrink-0 flex-col overflow-hidden border-l transition-colors ${
            dragOver ? "border-accent bg-[#FAFAFA]" : "border-[#E8E8E8]"
          }`}
        >
          {dragOver && (
            <div className="pointer-events-none absolute inset-2 z-30 flex flex-col items-center justify-center gap-1.5 border-2 border-dashed border-accent bg-white/90 text-center">
              <Paperclip size={18} className="text-accent" />
              <div className="text-xs font-semibold text-black">여기에 파일을 놓아 첨부하세요</div>
              <div className="font-mono-tabular text-[10px] text-[#757575]">
                XLSX · CSV · HWPX · DOCX · PDF · IMAGE · TXT
              </div>
            </div>
          )}

          {/* Minimal Editorial Header with History Drawer & New Chat Controls */}
          <div className="flex items-center justify-between gap-2 border-b border-[#E8E8E8] px-4 py-3">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <span className="inline-block h-1.5 w-1.5 shrink-0 bg-accent" />
                <span className="font-mono-tabular text-[11px] font-semibold tracking-[0.06em] text-black uppercase">
                  AI COPILOT
                </span>
                {state.settings.alwaysApproveActions && (
                  <span className="bg-black px-1.5 py-0.5 font-mono-tabular text-[9px] font-semibold text-white">
                    항상 승인
                  </span>
                )}
              </div>
              <p
                className="mt-0.5 truncate text-[11px] text-[#757575]"
                title={activeThread?.title || "새 대화"}
              >
                {activeThread?.title || "새 대화"}
              </p>
            </div>

            <div className="flex shrink-0 items-center gap-1">
              <button
                type="button"
                onClick={() => setHistoryOpen(v => !v)}
                className={`inline-flex items-center gap-1 border px-2 py-1 font-mono-tabular text-[10px] transition-colors ${
                  historyOpen
                    ? "border-black bg-black text-white"
                    : "border-[#E8E8E8] bg-white text-[#555555] hover:border-black hover:text-black"
                }`}
                title="날짜별 대화 기록"
              >
                <History size={11} />
                <span>{chatThreads.length}</span>
              </button>

              <button
                type="button"
                onClick={handleStartNewChat}
                className="inline-flex items-center justify-center border border-[#E8E8E8] bg-white p-1 text-[#555555] transition-colors hover:border-black hover:text-black"
                title="새 대화 시작"
                aria-label="새 대화 시작"
              >
                <Plus size={13} />
              </button>

              <button
                type="button"
                onClick={() => setCopilotOpen(false)}
                className="p-1 text-[#757575] transition-colors hover:text-black"
                aria-label="코파일럿 닫기"
              >
                <X size={15} />
              </button>
            </div>
          </div>

          {/* Sticky Batch Approval Bar when multiple actions await approval */}
          <AnimatePresence>
            {pendingApprovals.length >= 2 && !historyOpen && (
              <motion.div
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: "auto" }}
                exit={{ opacity: 0, height: 0 }}
                transition={{ duration: 0.25, ease: MATHI_EASE }}
                className="overflow-hidden border-b border-black bg-[#FAFAFA]"
              >
                <div className="flex items-center justify-between gap-2 px-4 py-2.5">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 font-mono-tabular text-[10px] font-semibold text-accent">
                      <span className="inline-block h-1.5 w-1.5 rounded-full bg-accent" />
                      승인 대기 {pendingApprovals.length}건
                    </div>
                    <p className="mt-0.5 truncate text-[10px] text-[#666666]">
                      대기 중인 항목을 한 번에 처리할 수 있습니다
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => commitAllPendingActions()}
                      className="inline-flex items-center gap-1 whitespace-nowrap bg-black px-2.5 py-1.5 text-[11px] font-semibold text-white transition-colors hover:bg-accent-hover hover:text-accent-hover-fg"
                    >
                      <CheckCheck size={12} /> 모두 승인
                    </button>
                    <button
                      type="button"
                      onClick={() => rejectAllPendingActions()}
                      className="whitespace-nowrap border border-[#D4D4D4] bg-white px-2 py-1.5 text-[11px] text-[#666666] transition-colors hover:border-black hover:text-black"
                    >
                      취소
                    </button>
                  </div>
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          {/* Main Body Container (Messages + Sliding ChatGPT-style History Drawer) */}
          <div className="relative flex min-h-0 flex-1 flex-col overflow-hidden">
            {/* Messages */}
            <div className="flex-1 space-y-4 overflow-y-auto px-4 py-4">
              {chatLoadingThread ? (
                <div className="flex h-32 items-center justify-center gap-2 font-mono-tabular text-[11px] text-[#757575]">
                  <Loader2 size={13} className="animate-spin text-accent" /> 대화 불러오는 중…
                </div>
              ) : (
                activeThreadMessages.map(msg => (
                  <motion.div
                    key={msg.id}
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.25, ease: MATHI_EASE }}
                    className={`flex flex-col ${msg.role === "user" ? "items-end" : "items-start"}`}
                  >
                    <div
                      className={`max-w-[94%] text-[12.5px] leading-[1.65] whitespace-pre-wrap ${
                        msg.role === "user"
                          ? "bg-[#161715] px-3.5 py-2.5 text-white"
                          : "border-l-2 border-accent bg-[#F8F8F8] px-3.5 py-2.5 text-[#161715]"
                      }`}
                    >
                      {msg.attachments?.length ? (
                        <div className="mb-1.5 font-mono-tabular text-[10px] opacity-80">
                          [FILE] {msg.attachments[0].name}
                        </div>
                      ) : null}
                      {msg.role === "user" ? (
                        <div>{msg.content}</div>
                      ) : (
                        <FormattedMessageText text={msg.content} />
                      )}
                    </div>

                    {(() => {
                      const msgPendingIds = (msg.actionLogs || [])
                        .filter(l => l.status === "pending_approval")
                        .map(l => l.id);
                      return (
                        <>
                          {msgPendingIds.length >= 2 && (
                            <div className="mt-2 flex w-[94%] items-center justify-between gap-2 border border-black bg-[#FAFAFA] px-3 py-2">
                              <span className="font-mono-tabular text-[10px] font-semibold text-black">
                                대기 {msgPendingIds.length}건
                              </span>
                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => commitAllPendingActions(msgPendingIds)}
                                  className="inline-flex items-center gap-1 bg-black px-2.5 py-1 text-[10px] font-semibold text-white transition-colors hover:bg-accent-hover hover:text-accent-hover-fg"
                                >
                                  <CheckCheck size={11} /> 한 번에 승인
                                </button>
                                <button
                                  type="button"
                                  onClick={() => rejectAllPendingActions(msgPendingIds)}
                                  className="border border-[#D4D4D4] bg-white px-2 py-1 text-[10px] text-[#666666] hover:border-black hover:text-black"
                                >
                                  모두 취소
                                </button>
                              </div>
                            </div>
                          )}
                          {msg.actionLogs?.map(log => (
                            <div key={log.id} className="w-[94%]">
                              <ActionCard log={log} />
                            </div>
                          ))}
                        </>
                      );
                    })()}
                  </motion.div>
                ))
              )}

              {copilotBusy && (
                <div className="inline-flex items-center gap-2 border-l-2 border-accent bg-[#F8F8F8] px-3 py-2 font-mono-tabular text-[11px] text-accent">
                  <Loader2 size={12} className="animate-spin" /> EXECUTING TOOL CALL…
                </div>
              )}
              <div ref={endRef} />
            </div>

            {/* ChatGPT-Style Date-Grouped History Drawer Overlay */}
            <AnimatePresence>
              {historyOpen && (
                <motion.div
                  initial={{ opacity: 0, x: 24 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: 24 }}
                  transition={{ duration: 0.28, ease: MATHI_EASE }}
                  className="absolute inset-0 z-20 flex flex-col bg-white"
                >
                  {/* Drawer Toolbar: New Chat + Search */}
                  <div className="space-y-2.5 border-b border-[#E8E8E8] p-3.5">
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={handleStartNewChat}
                        className="inline-flex flex-1 items-center justify-center gap-1.5 bg-black py-2 text-xs font-medium text-white transition-colors hover:bg-accent-hover hover:text-accent-hover-fg"
                      >
                        <Plus size={13} /> 새 대화 시작
                      </button>
                      <button
                        type="button"
                        onClick={() => setHistoryOpen(false)}
                        className="border border-[#E8E8E8] px-2.5 py-2 text-[11px] text-[#757575] transition-colors hover:border-black hover:text-black"
                      >
                        닫기
                      </button>
                    </div>

                    <div className="flex items-center gap-2 border-b border-[#E0E0E0] pb-1.5">
                      <Search size={12} className="shrink-0 text-[#A9A9A9]" />
                      <input
                        type="text"
                        value={historySearch}
                        onChange={e => setHistorySearch(e.target.value)}
                        placeholder="대화 제목 검색…"
                        className="min-w-0 flex-1 bg-transparent text-xs text-black placeholder:text-[#A9A9A9] focus:outline-none"
                      />
                      {historySearch && (
                        <button
                          type="button"
                          onClick={() => setHistorySearch("")}
                          className="text-[#A9A9A9] hover:text-black"
                        >
                          <X size={11} />
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Date-Grouped Thread List */}
                  <div className="flex-1 space-y-5 overflow-y-auto px-3.5 py-3.5">
                    {groupedThreads.length === 0 ? (
                      <div className="py-12 text-center text-xs text-[#8C8C8C]">
                        검색 결과가 없습니다.
                      </div>
                    ) : (
                      groupedThreads.map(group => (
                        <div key={group.key} className="space-y-1">
                          <div className="flex items-center justify-between px-1 pb-1 font-mono-tabular text-[10px] font-semibold text-[#A9A9A9]">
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
                                      ? "border-accent bg-[#F5F5F5]"
                                      : "border-transparent hover:bg-[#FAFAFA]"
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
                                          if (e.key === "Escape") {
                                            setEditingThreadId(null);
                                          }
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
                                      onClick={() => void handleSelectThread(thread.id)}
                                      className="min-w-0 flex-1 text-left"
                                    >
                                      <div className="flex items-center gap-1.5">
                                        {thread.pinned && (
                                          <Pin size={10} className="shrink-0 text-accent" />
                                        )}
                                        <span
                                          className={`truncate text-xs ${
                                            isActive
                                              ? "font-semibold text-black"
                                              : "font-medium text-[#222222]"
                                          }`}
                                          title={thread.title}
                                        >
                                          {thread.title}
                                        </span>
                                      </div>
                                      <div className="mt-0.5 flex items-center gap-2 font-mono-tabular text-[10px] text-[#A9A9A9]">
                                        <span>{formatThreadTimestamp(thread.lastMessageAt)}</span>
                                        <span>· {thread.messageCount}개 메시지</span>
                                      </div>
                                    </button>
                                  )}

                                  {!isEditing && (
                                    <div className="flex shrink-0 items-center gap-0.5 opacity-0 transition-opacity group-hover:opacity-100">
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

                  {/* Storage Quota Footer (Max 50 Threads) */}
                  <div className="space-y-2 border-t border-[#E8E8E8] bg-[#FAFAFA] px-4 py-3">
                    <div className="flex items-center justify-between font-mono-tabular text-[10px]">
                      <span className="font-semibold text-black">
                        저장 공간 {chatThreads.length} / {chatLimits.maxThreads} 대화
                      </span>
                      <span className="text-[#8C8C8C]">
                        고정 {pinnedCount} · {chatCloudStatus === "cloud" ? "클라우드" : "로컬"}
                      </span>
                    </div>

                    <div className="h-1.5 w-full overflow-hidden bg-[#E8E8E8]">
                      <motion.div
                        className="h-full"
                        initial={{ width: 0 }}
                        animate={{ width: `${quotaPct}%` }}
                        transition={{ duration: 0.45, ease: MATHI_EASE }}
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
                          오래된 대화 정리
                        </button>
                      )}
                    </div>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          {/* Inline Typographic Quick Prompts */}
          <div className="border-t border-[#E8E8E8] bg-[#FAFAFA] px-4 py-2.5">
            <div className="mb-1.5 flex items-center justify-between font-mono-tabular text-[9px] tracking-[0.08em] text-[#A9A9A9] uppercase">
              <span>QUICK COMMANDS</span>
              {state.students.length === 0 && (
                <button
                  type="button"
                  onClick={downloadSampleRosterXlsx}
                  className="inline-flex items-center gap-1 font-medium text-accent normal-case hover:underline"
                >
                  <FileSpreadsheet size={10} /> 샘플 엑셀(.xlsx)
                </button>
              )}
            </div>
            <div className="space-y-1">
              {quickPrompts.map(q => (
                <button
                  key={q}
                  type="button"
                  disabled={copilotBusy}
                  onClick={() => {
                    setHistoryOpen(false);
                    void sendCopilotPrompt(q);
                  }}
                  className="flex w-full items-center justify-between text-left text-[11px] text-[#757575] transition-colors hover:text-accent"
                >
                  <span className="truncate pr-2">→ {q}</span>
                  <ArrowUpRight size={11} className="shrink-0 opacity-60" />
                </button>
              ))}
            </div>
          </div>

          {/* Underline-Style Minimal Composer */}
          <form onSubmit={handleSubmit} className="border-t border-[#E8E8E8] bg-white p-3.5">
            {fileError && (
              <div className="mb-2 border-l-2 border-[#B91C1C] bg-[#FEF2F2] px-2.5 py-1.5 text-[11px] text-[#991B1B]">
                {fileError}
              </div>
            )}
            {parsingFile && (
              <div className="mb-2 flex items-center gap-2 border border-[#E8E8E8] bg-[#FAFAFA] px-2.5 py-1.5 font-mono-tabular text-[10px] text-[#757575]">
                <Loader2 size={11} className="animate-spin text-accent" /> 파일 내용 추출 중…
              </div>
            )}
            {attachment && (
              <div className="mb-2 flex items-center justify-between gap-2 border border-[#E8E8E8] bg-[#F8F8F8] px-2.5 py-1.5 text-[11px] text-black">
                <div className="min-w-0">
                  <div className="truncate font-mono-tabular">{attachment.name}</div>
                  {attachment.summary && (
                    <div className="truncate font-mono-tabular text-[9px] text-[#757575]">
                      {attachment.summary}
                    </div>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => setAttachment(null)}
                  className="shrink-0 text-[#757575] hover:text-black"
                >
                  <X size={12} />
                </button>
              </div>
            )}
            <div className="flex items-end gap-2 border-b border-black pb-1.5">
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
                className="p-1 text-[#757575] transition-colors hover:text-accent disabled:opacity-40"
                title="엑셀·한글(HWPX)·워드(DOCX)·PDF·이미지(HEIC)·텍스트 첨부"
              >
                <Paperclip size={15} />
              </button>
              <textarea
                rows={1}
                value={input}
                onChange={e => setInput(e.target.value)}
                onKeyDown={e => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    void handleSubmit(e);
                  }
                }}
                placeholder="지시 또는 파일 첨부 (엑셀·HWPX·DOCX·PDF·이미지)…"
                className="max-h-24 flex-1 resize-none bg-transparent py-1 text-xs text-black placeholder:text-[#A9A9A9] focus:outline-none"
              />
              <button
                type="submit"
                disabled={copilotBusy || parsingFile || (!input.trim() && !attachment)}
                className="bg-black px-3 py-1.5 font-mono-tabular text-[10px] font-medium text-white transition-colors hover:bg-accent-hover hover:text-accent-hover-fg disabled:opacity-30"
              >
                RUN
              </button>
            </div>
          </form>
        </motion.aside>
      )}
    </AnimatePresence>
  );
}
