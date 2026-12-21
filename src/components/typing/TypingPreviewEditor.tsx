"use client";
/* eslint-disable @next/next/no-img-element */

import { useEffect, useRef, useState } from "react";
import {
  Check,
  Eraser,
  Loader2,
  PenTool,
  RefreshCw,
  RotateCcw,
  Sparkles,
  Trash2,
  Wand2,
  X,
} from "lucide-react";
import { authFetch } from "@/core/auth/auth-fetch";
import { useAuth } from "@/core/auth/AuthProvider";
import { cleanFigureCanvas, ensurePngDataUrl, svgToHighResPng } from "@/domains/typing/typing-upload";
import TypingImageEraser from "./TypingImageEraser";

type MethodTab = "local" | "svg" | "nanobanana";
type NanoBananaMode = "clean" | "redraw";

const AI_PROMPT_PRESETS = [
  "손글씨·채점 표시 완전 제거",
  "점·문자 라벨 또렷하게",
  "빗금·음영 영역 유지",
  "좌표축·화살표 선명하게",
  "선 굵기를 얇고 깔끔하게",
];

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

  // 3-way figure enhancement state
  const [method, setMethod] = useState<MethodTab>("local");
  const [removeColorMarks, setRemoveColorMarks] = useState(true);
  const [cleanStrength, setCleanStrength] = useState(50);
  const [nanoMode, setNanoMode] = useState<NanoBananaMode>("clean");
  const [aiInstruction, setAiInstruction] = useState("");
  const [refineFromResult, setRefineFromResult] = useState(false);
  const [busyMode, setBusyMode] = useState<"" | "local" | "svg" | "nanobanana">("");
  const [enhancedImage, setEnhancedImage] = useState<string | null>(null);
  const [enhancedMeta, setEnhancedMeta] = useState<string>("");
  const [enhanceError, setEnhanceError] = useState("");

  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);

  const currentImage = enhancedImage || value;

  function appendPromptPreset(preset: string) {
    setAiInstruction(prev => {
      const trimmed = prev.trim();
      if (!trimmed) return preset;
      if (trimmed.includes(preset)) return trimmed;
      return `${trimmed}, ${preset}`;
    });
  }

  async function handleLocalClean() {
    setBusyMode("local");
    setEnhanceError("");
    try {
      const cleaned = await cleanFigureCanvas(value, {
        removeColorMarks,
        strength: cleanStrength,
      });
      setEnhancedImage(cleaned);
      setEnhancedMeta(
        `로컬 즉시 정리 (0P${removeColorMarks ? " · 채점펜 제거" : ""} · 강도 ${cleanStrength}%)`
      );
    } catch (err) {
      setEnhanceError(err instanceof Error ? err.message : "배경 정리에 실패했습니다.");
    } finally {
      setBusyMode("");
    }
  }

  async function handleSvgRedraw() {
    setBusyMode("svg");
    setEnhanceError("");
    const sourceForAi = refineFromResult && enhancedImage ? enhancedImage : value;
    try {
      const res = await authFetch("/api/typing/enhance-figure?mode=svg", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          image: sourceForAi,
          mode: "svg",
          instruction: aiInstruction.trim() || undefined,
          problemContext: problemContext?.trim() || undefined,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        svg?: string;
        modelUsed?: string;
        pointsBalance?: number;
        error?: string;
      };
      if (typeof data.pointsBalance === "number") {
        syncPointsBalance(data.pointsBalance);
      }
      if (!res.ok || !data.svg) {
        setEnhanceError(data.error || `AI 벡터(SVG) 재작도에 실패했습니다 (HTTP ${res.status}).`);
        return;
      }
      const png = await svgToHighResPng(data.svg, 3);
      setEnhancedImage(png);
      setEnhancedMeta(`AI 벡터(SVG) 재작도 · 3x PNG 변환${data.modelUsed ? ` · ${data.modelUsed}` : ""}`);
    } catch (err) {
      setEnhanceError(err instanceof Error ? err.message : "SVG 재작도 서버에 연결하지 못했습니다.");
    } finally {
      setBusyMode("");
    }
  }

  async function handleNanoBanana() {
    setBusyMode("nanobanana");
    setEnhanceError("");
    const sourceForAi = refineFromResult && enhancedImage ? enhancedImage : value;
    try {
      const res = await authFetch("/api/typing/enhance-figure", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          image: sourceForAi,
          mode: nanoMode,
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
        setEnhanceError(data.error || `나노바나나 AI 보정에 실패했습니다 (HTTP ${res.status}).`);
        return;
      }
      const png = await ensurePngDataUrl(data.image);
      setEnhancedImage(png);
      setEnhancedMeta(
        `나노바나나 ${nanoMode === "redraw" ? "AI 새로 그리기" : "깔끔 복원"}${
          data.modelUsed ? ` · ${data.modelUsed}` : ""
        }`
      );
    } catch {
      setEnhanceError("나노바나나 AI 보정 서버에 연결하지 못했습니다. 잠시 후 다시 시도해 주세요.");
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
      className="m-auto w-[min(760px,95vw)] border border-black bg-white p-0 text-black shadow-2xl backdrop:bg-black/40"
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
              {image ? "FIGURE STUDIO · 3-WAY ENHANCE & EDIT" : "DIRECT PREVIEW EDIT"}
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
                    기호·숫자·좌표가 원본과 일치하는지 확인 후 적용해 주세요. 추가 미세 수정은{" "}
                    <strong>손글씨 지우기</strong>로 바로 다듬을 수 있습니다.
                  </p>
                </div>
              ) : (
                <div className="flex items-center justify-center border border-[#E8E8E8] bg-[#FAFAFA] p-4">
                  <img src={value} alt="선택한 그림" className="max-h-[34vh] max-w-full object-contain" />
                </div>
              )}

              {/* 3-Way Method Selector */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-mono-tabular text-[10px] font-semibold text-black">
                    보정 방식 선택 (3가지)
                  </span>
                  <button
                    type="button"
                    disabled={Boolean(busyMode)}
                    onClick={() => setErasing(true)}
                    className="inline-flex items-center gap-1 border border-[#D1D1D1] bg-white px-2.5 py-1 text-[11px] font-medium text-black transition-colors hover:border-black disabled:opacity-40"
                  >
                    <Eraser size={12} /> 수동 브러시 지우개
                  </button>
                </div>

                <div className="grid gap-2 sm:grid-cols-3">
                  <button
                    type="button"
                    disabled={Boolean(busyMode)}
                    onClick={() => {
                      setMethod("local");
                      setEnhanceError("");
                    }}
                    className={`border p-3 text-left transition-colors disabled:opacity-40 ${
                      method === "local"
                        ? "border-black bg-[#FAFAFA]"
                        : "border-[#E8E8E8] bg-white hover:border-black"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="inline-flex items-center gap-1 text-xs font-semibold text-black">
                        <Wand2 size={12} className={method === "local" ? "text-accent" : "text-[#757575]"} />
                        01 로컬 즉시 정리
                      </span>
                      <span className="bg-[#EEFDF3] px-1.5 py-0.5 font-mono-tabular text-[10px] font-semibold text-[#15803D]">
                        0P · 무료
                      </span>
                    </div>
                    <p className="mt-1.5 text-[11px] leading-snug text-[#757575]">
                      회색 배경·그림자·빨간/파란 채점 펜을 브라우저에서 1초 만에 제거
                    </p>
                  </button>

                  <button
                    type="button"
                    disabled={Boolean(busyMode)}
                    onClick={() => {
                      setMethod("svg");
                      setEnhanceError("");
                    }}
                    className={`border p-3 text-left transition-colors disabled:opacity-40 ${
                      method === "svg"
                        ? "border-black bg-[#FAFAFA]"
                        : "border-[#E8E8E8] bg-white hover:border-black"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="inline-flex items-center gap-1 text-xs font-semibold text-black">
                        <PenTool size={12} className={method === "svg" ? "text-accent" : "text-[#757575]"} />
                        02 AI 벡터(SVG)
                      </span>
                      <span className="bg-[#EFF6FF] px-1.5 py-0.5 font-mono-tabular text-[10px] font-semibold text-[#1D4ED8]">
                        1P · 초저가
                      </span>
                    </div>
                    <p className="mt-1.5 text-[11px] leading-snug text-[#757575]">
                      도형·그래프를 흑백 벡터로 재작도 후 한글 호환 3x PNG 변환
                    </p>
                  </button>

                  <button
                    type="button"
                    disabled={Boolean(busyMode)}
                    onClick={() => {
                      setMethod("nanobanana");
                      setEnhanceError("");
                    }}
                    className={`border p-3 text-left transition-colors disabled:opacity-40 ${
                      method === "nanobanana"
                        ? "border-black bg-[#FAFAFA]"
                        : "border-[#E8E8E8] bg-white hover:border-black"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="inline-flex items-center gap-1 text-xs font-semibold text-black">
                        <Sparkles size={12} className={method === "nanobanana" ? "text-accent" : "text-[#757575]"} />
                        03 나노바나나 AI
                      </span>
                      <span className="bg-[#F5F3FF] px-1.5 py-0.5 font-mono-tabular text-[10px] font-semibold text-accent">
                        5P · 고화질
                      </span>
                    </div>
                    <p className="mt-1.5 text-[11px] leading-snug text-[#757575]">
                      연필 필기가 심하거나 복잡한 입체·과학 삽화를 정밀 복원
                    </p>
                  </button>
                </div>
              </div>

              {/* Active Method Options Panel */}
              {method === "local" && (
                <div className="space-y-3 border border-[#E8E8E8] bg-[#FAFAFA] p-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-black">
                      <input
                        type="checkbox"
                        checked={removeColorMarks}
                        disabled={Boolean(busyMode)}
                        onChange={e => setRemoveColorMarks(e.target.checked)}
                        className="accent-accent"
                      />
                      <span>빨간·파란 채점 펜 · 형광펜 자동 제거 (권장)</span>
                    </label>

                    <label className="inline-flex items-center gap-2 text-xs text-[#555555]">
                      <span className="font-mono-tabular text-[10px]">정리 강도</span>
                      <input
                        type="range"
                        min={10}
                        max={90}
                        step={5}
                        value={cleanStrength}
                        disabled={Boolean(busyMode)}
                        onChange={e => setCleanStrength(Number(e.target.value))}
                        className="w-24 accent-accent"
                      />
                      <span className="w-8 font-mono-tabular text-[10px] text-black">{cleanStrength}%</span>
                    </label>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[11px] text-[#757575]">
                      원본 도형과 글자 모양을 그대로 유지하면서 종이 배경과 컬러 필기만 날립니다.
                    </span>
                    <button
                      type="button"
                      disabled={Boolean(busyMode)}
                      onClick={() => void handleLocalClean()}
                      className="inline-flex items-center gap-1.5 bg-black px-4 py-2 font-mono-tabular text-[11px] font-medium text-white transition-colors hover:bg-accent-hover hover:text-accent-hover-fg disabled:opacity-40"
                    >
                      {busyMode === "local" ? (
                        <>
                          <Loader2 size={12} className="animate-spin" /> 정리 중…
                        </>
                      ) : (
                        <>
                          <Wand2 size={12} /> 로컬 즉시 정리 실행 (0P)
                        </>
                      )}
                    </button>
                  </div>
                </div>
              )}

              {method === "svg" && (
                <div className="space-y-3 border border-[#E8E8E8] bg-[#FAFAFA] p-4">
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label className="font-mono-tabular text-[10px] font-semibold text-black">
                        AI 추가 프롬프트 (선택 · 수정 지시)
                      </label>
                      {enhancedImage && (
                        <label className="inline-flex cursor-pointer items-center gap-1.5 text-[11px] text-[#555555]">
                          <input
                            type="checkbox"
                            checked={refineFromResult}
                            disabled={Boolean(busyMode)}
                            onChange={e => setRefineFromResult(e.target.checked)}
                            className="accent-accent"
                          />
                          <span>현재 보정 결과(AFTER)에서 이어서 수정</span>
                        </label>
                      )}
                    </div>
                    <textarea
                      rows={2}
                      value={aiInstruction}
                      maxLength={300}
                      disabled={Boolean(busyMode)}
                      onChange={e => setAiInstruction(e.target.value)}
                      placeholder="예: 점 A·B·C 라벨과 직각 기호를 또렷하게, 부채꼴 호 AB를 굵게 그려줘"
                      className="w-full border border-[#D1D1D1] bg-white px-3 py-1.5 text-xs leading-relaxed text-black placeholder:text-[#A9A9A9] focus:border-black focus:outline-none disabled:opacity-50"
                    />
                    <div className="flex flex-wrap gap-1">
                      {AI_PROMPT_PRESETS.map(preset => (
                        <button
                          key={preset}
                          type="button"
                          disabled={Boolean(busyMode)}
                          onClick={() => appendPromptPreset(preset)}
                          className="border border-[#E0E0E0] bg-white px-2 py-0.5 text-[10px] text-[#555555] transition-colors hover:border-black hover:text-black disabled:opacity-40"
                        >
                          + {preset}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[11px] text-[#757575]">
                      삼각형·원·함수 그래프·좌표평면에 최적 · 한글(.hwpx)/워드(.docx) 3x 초고해상도 PNG 자동 변환
                    </span>
                    <button
                      type="button"
                      disabled={Boolean(busyMode)}
                      onClick={() => void handleSvgRedraw()}
                      className="inline-flex items-center gap-1.5 bg-black px-4 py-2 font-mono-tabular text-[11px] font-medium text-white transition-colors hover:bg-accent-hover hover:text-accent-hover-fg disabled:opacity-40"
                    >
                      {busyMode === "svg" ? (
                        <>
                          <Loader2 size={12} className="animate-spin" /> AI 벡터 재작도 중… (3~5초)
                        </>
                      ) : enhancedImage ? (
                        <>
                          <RefreshCw size={12} /> {refineFromResult ? "결과 이어서 수정 (1P)" : "SVG 다시 그리기 (1P)"}
                        </>
                      ) : (
                        <>
                          <PenTool size={12} /> AI 벡터(SVG) 재작도 실행 (1P)
                        </>
                      )}
                    </button>
                  </div>
                </div>
              )}

              {method === "nanobanana" && (
                <div className="space-y-3 border border-[#E8E8E8] bg-[#FAFAFA] p-4">
                  <div className="grid gap-2 sm:grid-cols-2">
                    <button
                      type="button"
                      disabled={Boolean(busyMode)}
                      onClick={() => setNanoMode("clean")}
                      className={`border p-2.5 text-left transition-colors ${
                        nanoMode === "clean"
                          ? "border-black bg-white"
                          : "border-[#E8E8E8] bg-white/60 hover:border-black"
                      }`}
                    >
                      <div className={`text-xs font-semibold ${nanoMode === "clean" ? "text-accent" : "text-black"}`}>
                        깔끔 복원 (권장)
                      </div>
                      <p className="mt-0.5 text-[11px] leading-snug text-[#757575]">
                        원본 비율·기호 유지, 연필 손글씨·그림자·구겨짐 제거
                      </p>
                    </button>
                    <button
                      type="button"
                      disabled={Boolean(busyMode)}
                      onClick={() => setNanoMode("redraw")}
                      className={`border p-2.5 text-left transition-colors ${
                        nanoMode === "redraw"
                          ? "border-black bg-white"
                          : "border-[#E8E8E8] bg-white/60 hover:border-black"
                      }`}
                    >
                      <div className={`text-xs font-semibold ${nanoMode === "redraw" ? "text-accent" : "text-black"}`}>
                        AI 새로 그리기
                      </div>
                      <p className="mt-0.5 text-[11px] leading-snug text-[#757575]">
                        흐리거나 복잡한 도형·삽화를 출판 인쇄체 스타일로 재작도
                      </p>
                    </button>
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label className="font-mono-tabular text-[10px] font-semibold text-black">
                        AI 추가 프롬프트 (선택 · 수정 지시)
                      </label>
                      {enhancedImage && (
                        <label className="inline-flex cursor-pointer items-center gap-1.5 text-[11px] text-[#555555]">
                          <input
                            type="checkbox"
                            checked={refineFromResult}
                            disabled={Boolean(busyMode)}
                            onChange={e => setRefineFromResult(e.target.checked)}
                            className="accent-accent"
                          />
                          <span>현재 보정 결과(AFTER)에서 이어서 수정</span>
                        </label>
                      )}
                    </div>
                    <textarea
                      rows={2}
                      value={aiInstruction}
                      maxLength={300}
                      disabled={Boolean(busyMode)}
                      onChange={e => setAiInstruction(e.target.value)}
                      placeholder="예: 연필 풀이 흔적 완전히 지우고, 빗금 영역과 점 P·각도 표시를 또렷하게"
                      className="w-full border border-[#D1D1D1] bg-white px-3 py-1.5 text-xs leading-relaxed text-black placeholder:text-[#A9A9A9] focus:border-black focus:outline-none disabled:opacity-50"
                    />
                    <div className="flex flex-wrap gap-1">
                      {AI_PROMPT_PRESETS.map(preset => (
                        <button
                          key={preset}
                          type="button"
                          disabled={Boolean(busyMode)}
                          onClick={() => appendPromptPreset(preset)}
                          className="border border-[#E0E0E0] bg-white px-2 py-0.5 text-[10px] text-[#555555] transition-colors hover:border-black hover:text-black disabled:opacity-40"
                        >
                          + {preset}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[11px] text-[#757575]">
                      {problemContext
                        ? "문항 본문을 함께 전달해 흐린 기호 판독 정확도를 높입니다."
                        : "원본 그림을 기준으로 정밀 복원합니다."}
                    </span>
                    <button
                      type="button"
                      disabled={Boolean(busyMode)}
                      onClick={() => void handleNanoBanana()}
                      className="inline-flex items-center gap-1.5 bg-black px-4 py-2 font-mono-tabular text-[11px] font-medium text-white transition-colors hover:bg-accent-hover hover:text-accent-hover-fg disabled:opacity-40"
                    >
                      {busyMode === "nanobanana" ? (
                        <>
                          <Loader2 size={12} className="animate-spin" /> 나노바나나 보정 중… (10~20초)
                        </>
                      ) : enhancedImage ? (
                        <>
                          <RefreshCw size={12} /> {refineFromResult ? "결과 이어서 수정 (5P)" : "나노바나나 다시 생성 (5P)"}
                        </>
                      ) : (
                        <>
                          <Sparkles size={12} /> 나노바나나 AI 실행 (5P)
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
