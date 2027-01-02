"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { motion, AnimatePresence } from "framer-motion";
import {
  ArrowUpRight,
  CheckCheck,
  FileSpreadsheet,
  Loader2,
  Paperclip,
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
  COPILOT_EASE,
  FormattedMessageText,
  MessageActionCardsGroup,
} from "@/components/copilot/CopilotMessageParts";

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

export function GlobalCopilotSidebar() {
  const {
    state,
    copilotOpen,
    setCopilotOpen,
    copilotBusy,
    uiContext,
    sendCopilotPrompt,
    activeThreadMessages,
    commitAllPendingActions,
    rejectAllPendingActions,
  } = useUnidesk();

  const [input, setInput] = useState("");
  const [attachment, setAttachment] = useState<CopilotAttachmentPayload | null>(null);
  const [parsingFile, setParsingFile] = useState(false);
  const [fileError, setFileError] = useState("");
  const [dragOver, setDragOver] = useState(false);
  const [isMobile, setIsMobile] = useState(false);
  const listRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const mq = window.matchMedia("(max-width: 767px)");
    const sync = () => setIsMobile(mq.matches);
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);

  useEffect(() => {
    const sc = listRef.current;
    if (!sc) return;
    sc.scrollTo({ top: sc.scrollHeight, behavior: "smooth" });
  }, [activeThreadMessages.length, copilotBusy]);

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

  return (
    <AnimatePresence>
      {copilotOpen && (
        <motion.aside
          initial={isMobile ? { x: "100%", opacity: 0 } : { width: 0, opacity: 0 }}
          animate={isMobile ? { x: 0, opacity: 1 } : { width: 356, opacity: 1 }}
          exit={isMobile ? { x: "100%", opacity: 0 } : { width: 0, opacity: 0 }}
          transition={{ duration: 0.32, ease: COPILOT_EASE }}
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
          className={`no-print mathi-glass flex shrink-0 flex-col overflow-hidden border-l transition-colors ${
            isMobile
              ? "fixed inset-0 z-50 h-[100dvh] w-full bg-white"
              : "relative h-full"
          } ${dragOver ? "border-accent bg-[#FAFAFA]" : "border-[#E8E8E8]"}`}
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

          {/* Clean Minimal Editorial Header */}
          <div className="flex items-center justify-between gap-2 border-b border-[#E8E8E8] px-4 py-3">
            <div className="min-w-0">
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
              <p className="mt-0.5 font-mono-tabular text-[10px] text-[#757575]">
                WORKSPACE CO-PILOT · FULL EDIT ACCESS
              </p>
            </div>

            <div className="flex shrink-0 items-center gap-1.5">
              <Link
                href="/chat"
                onClick={() => isMobile && setCopilotOpen(false)}
                className="inline-flex min-h-[34px] items-center gap-1 border border-[#E8E8E8] bg-white px-2.5 py-1 font-mono-tabular text-[10px] text-[#555555] transition-colors hover:border-black hover:text-black md:min-h-0 md:px-2"
                title="전용 Chat 화면에서 전체 기록 보기"
              >
                CHAT <ArrowUpRight size={10} />
              </Link>
              <button
                type="button"
                onClick={() => setCopilotOpen(false)}
                className="inline-flex min-h-[36px] min-w-[36px] items-center justify-center p-1 text-[#757575] transition-colors hover:text-black md:min-h-0 md:min-w-0"
                aria-label="코파일럿 닫기"
              >
                <X size={16} />
              </button>
            </div>
          </div>

          {/* Sticky Batch Approval Bar when multiple actions await approval */}
          <AnimatePresence>
            {pendingApprovals.length >= 2 && (
              <motion.div
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: "auto" }}
                exit={{ opacity: 0, height: 0 }}
                transition={{ duration: 0.25, ease: COPILOT_EASE }}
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

          {/* Messages */}
          <div ref={listRef} className="flex-1 space-y-4 overflow-y-auto overscroll-contain px-4 py-4">
            {activeThreadMessages.map(msg => (
              <motion.div
                key={msg.id}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.25, ease: COPILOT_EASE }}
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

                <MessageActionCardsGroup msg={msg} />
              </motion.div>
            ))}

            {copilotBusy && (
              <div className="inline-flex items-center gap-2 border-l-2 border-accent bg-[#F8F8F8] px-3 py-2 font-mono-tabular text-[11px] text-accent">
                <Loader2 size={12} className="animate-spin" /> EXECUTING TOOL CALL…
              </div>
            )}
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
                  onClick={() => void sendCopilotPrompt(q)}
                  className="flex w-full items-center justify-between text-left text-[11px] text-[#757575] transition-colors hover:text-accent"
                >
                  <span className="truncate pr-2">→ {q}</span>
                  <ArrowUpRight size={11} className="shrink-0 opacity-60" />
                </button>
              ))}
            </div>
          </div>

          {/* Underline-Style Minimal Composer */}
          <form
            onSubmit={handleSubmit}
            className="border-t border-[#E8E8E8] bg-white p-3.5 pb-[calc(0.875rem+env(safe-area-inset-bottom))] md:pb-3.5"
          >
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
                className="inline-flex min-h-[36px] min-w-[36px] items-center justify-center p-1 text-[#757575] transition-colors hover:text-accent disabled:opacity-40 md:min-h-0 md:min-w-0"
                title="엑셀·한글(HWPX)·워드(DOCX)·PDF·이미지(HEIC)·텍스트 첨부"
              >
                <Paperclip size={16} />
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
                className="max-h-24 flex-1 resize-none bg-transparent py-1.5 text-[16px] text-black placeholder:text-[#A9A9A9] focus:outline-none md:py-1 md:text-xs"
              />
              <button
                type="submit"
                disabled={copilotBusy || parsingFile || (!input.trim() && !attachment)}
                className="min-h-[36px] bg-black px-3.5 py-1.5 font-mono-tabular text-[11px] font-medium text-white transition-colors hover:bg-accent-hover hover:text-accent-hover-fg disabled:opacity-30 md:min-h-0 md:px-3 md:text-[10px]"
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
