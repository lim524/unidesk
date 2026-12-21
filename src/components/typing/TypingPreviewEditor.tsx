"use client";
/* eslint-disable @next/next/no-img-element */

import { useEffect, useRef, useState } from "react";
import { Check, Eraser, Loader2, RefreshCw, RotateCcw, Sparkles, Trash2, Wand2, X } from "lucide-react";
import { authFetch } from "@/core/auth/auth-fetch";
import { useAuth } from "@/core/auth/AuthProvider";
import { cleanFigureCanvas } from "@/domains/typing/typing-upload";
import TypingImageEraser from "./TypingImageEraser";

type EnhanceMode = "clean" | "redraw";

export default function TypingPreviewEditor({
  label,
  value,
  image = false,
  required = false,
  problemContext,
  onSave,
  onClose,
}: {
  label: string;
  value: string;
  image?: boolean;
  required?: boolean;
  problemContext?: string;
  onSave: (value: string) => void;
  onClose: () => void;
}) {
  const { syncPointsBalance } = useAuth();
  const ref = useRef<HTMLDialogElement>(null);
  const [text, setText] = useState(value);
  const [erasing, setErasing] = useState(false);

  // Image enhancement state
  const [aiPanelOpen, setAiPanelOpen] = useState(false);
  const [aiMode, setAiMode] = useState<EnhanceMode>("clean");
  const [aiInstruction, setAiInstruction] = useState("");
  const [busyMode, setBusyMode] = useState<"" | "local" | "ai">("");
  const [enhancedImage, setEnhancedImage] = useState<string | null>(null);
  const [enhancedMeta, setEnhancedMeta] = useState<string>("");
  const [enhanceError, setEnhanceError] = useState("");

  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);

  const currentImage = enhancedImage || value;

  async function handleLocalClean() {
    setBusyMode("local");
    setEnhanceError("");
    try {
      const cleaned = await cleanFigureCanvas(value);
      setEnhancedImage(cleaned);
      setEnhancedMeta("로컬 배경·대비 정리 (0P)");
    } catch (err) {
      setEnhanceError(err instanceof Error ? err.message : "배경 정리에 실패했습니다.");
    } finally {
      setBusyMode("");
    }
  }

  async function handleAiEnhance() {
    setBusyMode("ai");
    setEnhanceError("");
    try {
      const res = await authFetch("/api/typing/enhance-figure", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          image: value,
          mode: aiMode,
          instruction: aiInstruction.trim() || undefined,
          problemContext: problemContext?.trim() || undefined,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        image?: string;
        modelUsed?: string;
        pointsBalance?: number;
        error?: string;
      };
      if (typeof data.pointsBalance === "number") {
        syncPointsBalance(data.pointsBalance);
      }
      if (!res.ok || !data.image) {
        setEnhanceError(data.error || `AI 보정에 실패했습니다 (HTTP ${res.status}).`);
        return;
      }
      setEnhancedImage(data.image);
      setEnhancedMeta(
        `${aiMode === "redraw" ? "AI 새로 그리기" : "AI 깔끔 복원"}${data.modelUsed ? ` · ${data.modelUsed}` : ""}`
      );
    } catch {
      setEnhanceError("AI 보정 서버에 연결하지 못했습니다. 잠시 후 다시 시도해 주세요.");
    } finally {
      setBusyMode("");
    }
  }

  return (
    <dialog
      ref={ref}
      onCancel={e => {
        e.preventDefault();
        if (!busyMode) onClose();
      }}
      onClick={e => {
        if (e.target === ref.current && !busyMode) onClose();
      }}
      aria-label={`미리보기 ${label} 편집`}
      className="m-auto w-[min(720px,94vw)] border border-black bg-white p-0 text-black shadow-2xl backdrop:bg-black/40"
    >
      <form
        onSubmit={e => {
          e.preventDefault();
          if (!required || text.trim()) onSave(text);
        }}
        className="max-h-[90vh] space-y-4 overflow-y-auto p-6"
      >
        <div className="flex items-center justify-between border-b border-[#E8E8E8] pb-3">
          <div>
            <div className="font-mono-tabular text-[10px] text-accent">
              {image ? "FIGURE STUDIO · EDIT & AI RESTORE" : "DIRECT PREVIEW EDIT"}
            </div>
            <h2 className="mt-0.5 text-sm font-semibold text-black">{label}</h2>
          </div>
          <button
            type="button"
            disabled={Boolean(busyMode)}
            onClick={onClose}
            aria-label="닫기"
            className="p-1 text-[#757575] transition-colors hover:text-black disabled:opacity-40"
          >
            <X size={16} />
          </button>
        </div>

        {image ? (
          erasing ? (
            <TypingImageEraser
              source={currentImage}
              onApply={next => {
                setEnhancedImage(next);
                setEnhancedMeta("손글씨 수동 지우기 반영");
                setErasing(false);
              }}
              onCancel={() => setErasing(false)}
            />
          ) : (
            <div className="space-y-4">
              {/* Preview Area: Single or Before/After Comparison */}
              {enhancedImage ? (
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                    <span className="font-mono-tabular font-semibold text-accent">BEFORE / AFTER 비교</span>
                    <span className="font-mono-tabular text-[10px] text-[#757575]">{enhancedMeta}</span>
                  </div>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="border border-[#E8E8E8] bg-[#FAFAFA] p-3">
                      <div className="mb-2 font-mono-tabular text-[10px] text-[#757575]">원본 (BEFORE)</div>
                      <div className="flex h-48 items-center justify-center bg-white p-2">
                        <img src={value} alt="원본 그림" className="max-h-full max-w-full object-contain" />
                      </div>
                    </div>
                    <div className="border border-black bg-[#FAFAFA] p-3">
                      <div className="mb-2 font-mono-tabular text-[10px] font-semibold text-accent">
                        보정 결과 (AFTER)
                      </div>
                      <div className="flex h-48 items-center justify-center bg-white p-2">
                        <img src={enhancedImage} alt="보정된 그림" className="max-h-full max-w-full object-contain" />
                      </div>
                    </div>
                  </div>
                  <p className="text-[11px] leading-relaxed text-[#757575]">
                    수학 도형은 기호·숫자·좌표가 원본과 일치하는지 꼭 확인한 뒤 적용해 주세요. 추가 수정이 필요하면
                    아래 <strong>손글씨 지우기</strong>로 미세하게 다듬을 수 있습니다.
                  </p>
                </div>
              ) : (
                <div className="flex items-center justify-center border border-[#E8E8E8] bg-[#FAFAFA] p-4">
                  <img src={value} alt="선택한 그림" className="max-h-[40vh] max-w-full object-contain" />
                </div>
              )}

              {/* Primary Tool Bar */}
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={Boolean(busyMode)}
                  onClick={() => {
                    setAiPanelOpen(v => !v);
                    setEnhanceError("");
                  }}
                  className={`inline-flex items-center gap-1.5 border px-3.5 py-1.5 text-xs font-medium transition-colors disabled:opacity-40 ${
                    aiPanelOpen
                      ? "border-black bg-black text-white"
                      : "border-black bg-black text-white hover:bg-accent-hover hover:text-accent-hover-fg"
                  }`}
                >
                  <Sparkles size={13} /> AI 보정 · 다시 그리기
                </button>

                <button
                  type="button"
                  disabled={Boolean(busyMode)}
                  onClick={() => void handleLocalClean()}
                  title="브라우저에서 회색 배경·그림자를 흰색으로 즉시 정리합니다 (API 비용 없음)"
                  className="inline-flex items-center gap-1.5 border border-[#D1D1D1] bg-white px-3 py-1.5 text-xs font-medium text-black transition-colors hover:border-black disabled:opacity-40"
                >
                  {busyMode === "local" ? <Loader2 size={13} className="animate-spin" /> : <Wand2 size={13} />}
                  배경 흰색 정리 (즉시 · 0P)
                </button>

                <button
                  type="button"
                  disabled={Boolean(busyMode)}
                  onClick={() => setErasing(true)}
                  className="inline-flex items-center gap-1.5 border border-[#D1D1D1] bg-white px-3 py-1.5 text-xs font-medium text-black transition-colors hover:border-black disabled:opacity-40"
                >
                  <Eraser size={13} /> 손글씨 지우기
                </button>
              </div>

              {/* Expandable Nano Banana AI Panel */}
              {aiPanelOpen && (
                <div className="space-y-3 border border-[#E8E8E8] bg-[#FAFAFA] p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-mono-tabular text-[10px] font-semibold text-black">
                      NANO BANANA · AI FIGURE RESTORE (5P)
                    </span>
                    <span className="text-[11px] text-[#757575]">손글씨·그림자 제거 &amp; 인쇄체 흑백 도형 복원</span>
                  </div>

                  <div className="grid gap-2 sm:grid-cols-2">
                    <button
                      type="button"
                      disabled={Boolean(busyMode)}
                      onClick={() => setAiMode("clean")}
                      className={`border p-2.5 text-left transition-colors ${
                        aiMode === "clean" ? "border-black bg-white" : "border-[#E8E8E8] bg-white/60 hover:border-black"
                      }`}
                    >
                      <div className={`text-xs font-semibold ${aiMode === "clean" ? "text-accent" : "text-black"}`}>
                        깔끔 복원 (권장)
                      </div>
                      <p className="mt-0.5 text-[11px] leading-snug text-[#757575]">
                        원본 비율·기호 유지, 손글씨·그림자·구겨짐만 제거
                      </p>
                    </button>
                    <button
                      type="button"
                      disabled={Boolean(busyMode)}
                      onClick={() => setAiMode("redraw")}
                      className={`border p-2.5 text-left transition-colors ${
                        aiMode === "redraw" ? "border-black bg-white" : "border-[#E8E8E8] bg-white/60 hover:border-black"
                      }`}
                    >
                      <div className={`text-xs font-semibold ${aiMode === "redraw" ? "text-accent" : "text-black"}`}>
                        AI 새로 그리기
                      </div>
                      <p className="mt-0.5 text-[11px] leading-snug text-[#757575]">
                        흐리거나 기울어진 도형을 인쇄체 벡터 스타일로 재작도
                      </p>
                    </button>
                  </div>

                  <div>
                    <label className="font-mono-tabular text-[10px] text-[#757575]">
                      추가 요청 (선택)
                    </label>
                    <input
                      type="text"
                      value={aiInstruction}
                      maxLength={300}
                      disabled={Boolean(busyMode)}
                      onChange={e => setAiInstruction(e.target.value)}
                      placeholder="예: 빨간 펜 필기 지워줘, 점 A·B·C와 직각 표시를 또렷하게"
                      className="mt-1 w-full border border-[#D1D1D1] bg-white px-3 py-1.5 text-xs text-black placeholder:text-[#A9A9A9] focus:border-black focus:outline-none disabled:opacity-50"
                    />
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[11px] text-[#757575]">
                      {problemContext ? "문항 본문 컨텍스트를 함께 전달해 흐린 기호 인식률을 높입니다." : "원본 그림을 기준으로 보정합니다."}
                    </span>
                    <button
                      type="button"
                      disabled={Boolean(busyMode)}
                      onClick={() => void handleAiEnhance()}
                      className="inline-flex items-center gap-1.5 bg-black px-4 py-2 font-mono-tabular text-[11px] font-medium text-white transition-colors hover:bg-accent-hover hover:text-accent-hover-fg disabled:opacity-40"
                    >
                      {busyMode === "ai" ? (
                        <>
                          <Loader2 size={12} className="animate-spin" /> AI 그림 보정 중… (10~20초)
                        </>
                      ) : enhancedImage ? (
                        <>
                          <RefreshCw size={12} /> AI 다시 생성 (5P)
                        </>
                      ) : (
                        <>
                          <Sparkles size={12} /> AI 보정 실행 (5P)
                        </>
                      )}
                    </button>
                  </div>
                </div>
              )}

              {enhanceError && (
                <div
                  role="alert"
                  className="border-l-2 border-[#B91C1C] bg-[#FEF2F2] px-3 py-2 text-xs leading-relaxed text-[#991B1B]"
                >
                  {enhanceError}
                </div>
              )}

              {/* Footer Action Bar */}
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#E8E8E8] pt-3">
                <button
                  type="button"
                  disabled={Boolean(busyMode)}
                  onClick={() => onSave("")}
                  className="inline-flex items-center gap-1 border border-[#FCA5A5] bg-[#FEF2F2] px-3.5 py-1.5 text-xs font-medium text-[#B91C1C] transition-colors hover:bg-[#B91C1C] hover:text-white disabled:opacity-40"
                >
                  <Trash2 size={12} /> 이미지 삭제
                </button>

                <div className="flex flex-wrap items-center gap-2">
                  {enhancedImage && (
                    <button
                      type="button"
                      disabled={Boolean(busyMode)}
                      onClick={() => {
                        setEnhancedImage(null);
                        setEnhancedMeta("");
                      }}
                      className="inline-flex items-center gap-1 border border-[#D1D1D1] bg-white px-3 py-1.5 text-xs text-[#757575] transition-colors hover:border-black hover:text-black disabled:opacity-40"
                    >
                      <RotateCcw size={12} /> 원본 유지
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={Boolean(busyMode)}
                    onClick={onClose}
                    className="border border-[#D1D1D1] bg-white px-3.5 py-1.5 text-xs text-[#757575] transition-colors hover:border-black hover:text-black disabled:opacity-40"
                  >
                    닫기
                  </button>
                  {enhancedImage && (
                    <button
                      type="button"
                      disabled={Boolean(busyMode)}
                      onClick={() => onSave(enhancedImage)}
                      className="inline-flex items-center gap-1.5 bg-black px-4 py-1.5 font-mono-tabular text-[11px] font-medium text-white transition-colors hover:bg-accent-hover hover:text-accent-hover-fg disabled:opacity-40"
                    >
                      <Check size={13} /> 보정 결과 적용
                    </button>
                  )}
                </div>
              </div>
            </div>
          )
        ) : (
          <>
            <p className="text-[11px] text-[#757575]">
              글자와 수식을 수정할 수 있습니다. 인라인 수식은 <code className="bg-[#F5F5F5] px-1">$x^2$</code>, 독립 수식은{" "}
              <code className="bg-[#F5F5F5] px-1">$$...$$</code>로 입력하세요.
            </p>
            <textarea
              autoFocus
              aria-label="미리보기 편집 내용"
              required={required}
              maxLength={20000}
              rows={7}
              value={text}
              onChange={e => setText(e.target.value)}
              className="w-full border border-[#D1D1D1] bg-[#FAFAFA] p-3 font-mono-tabular text-xs leading-relaxed text-black focus:border-black focus:bg-white focus:outline-none"
            />
            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={onClose}
                className="border border-[#D1D1D1] bg-white px-3.5 py-1.5 text-xs text-[#757575] transition-colors hover:border-black hover:text-black"
              >
                취소
              </button>
              <button
                type="submit"
                className="bg-black px-4 py-1.5 font-mono-tabular text-[11px] font-medium text-white transition-colors hover:bg-accent-hover hover:text-accent-hover-fg"
              >
                적용
              </button>
            </div>
          </>
        )}
      </form>
    </dialog>
  );
}
