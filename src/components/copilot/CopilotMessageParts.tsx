"use client";

import { motion } from "framer-motion";
import { CheckCheck, Undo2 } from "lucide-react";
import { useUnidesk } from "@/core/store/UnideskStoreProvider";
import type { AiActionLogEntry, CopilotMessage } from "@/core/types";

export const COPILOT_EASE: [number, number, number, number] = [0.19, 1, 0.22, 1];

export function FormattedMessageText({ text }: { text: string }) {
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

export function CopilotActionCard({ log }: { log: AiActionLogEntry }) {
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
      transition={{ duration: 0.3, ease: COPILOT_EASE }}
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

export function MessageActionCardsGroup({
  msg,
  widthClass = "w-[94%]",
}: {
  msg: CopilotMessage;
  widthClass?: string;
}) {
  const { commitAllPendingActions, rejectAllPendingActions } = useUnidesk();
  if (!msg.actionLogs || msg.actionLogs.length === 0) return null;

  const msgPendingIds = msg.actionLogs
    .filter(l => l.status === "pending_approval")
    .map(l => l.id);

  return (
    <>
      {msgPendingIds.length >= 2 && (
        <div
          className={`mt-2 flex ${widthClass} items-center justify-between gap-2 border border-black bg-[#FAFAFA] px-3 py-2`}
        >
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
      {msg.actionLogs.map(log => (
        <div key={log.id} className={widthClass}>
          <CopilotActionCard log={log} />
        </div>
      ))}
    </>
  );
}
