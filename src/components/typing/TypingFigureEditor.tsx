"use client";
/* eslint-disable @next/next/no-img-element */

import { useRef, useState, type PointerEvent } from "react";
import { Crop, ImagePlus, Sparkles, Trash2, Upload, X } from "lucide-react";
import { cropFigure, imageData, readSource, type SourcePage } from "@/domains/typing/typing-upload";
import type { ExamProblem, FigureBox } from "@/domains/typing/typing-model";

export default function TypingFigureEditor({
  problem,
  sources,
  onSources,
  onChange,
  onError,
  onOpenAiEdit,
}: {
  problem: ExamProblem;
  sources: SourcePage[];
  onSources: (pages: SourcePage[]) => void;
  onChange: (patch: Partial<ExamProblem>) => void;
  onError: (message: string) => void;
  onOpenAiEdit?: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [sourceId, setSourceId] = useState("");
  const [box, setBox] = useState<FigureBox>(problem.figureBox ?? [200, 100, 600, 900]);
  const start = useRef<[number, number] | null>(null);
  const source =
    sources.find(s => s.id === (sourceId || problem.figureSourceId)) ??
    sources[(problem.sourcePage ?? 1) - 1] ??
    sources[0];

  const point = (e: PointerEvent<HTMLDivElement>): [number, number] => {
    const rect = e.currentTarget.getBoundingClientRect();
    return [
      Math.max(0, Math.min(1000, Math.round(((e.clientY - rect.top) / rect.height) * 1000))),
      Math.max(0, Math.min(1000, Math.round(((e.clientX - rect.left) / rect.width) * 1000))),
    ];
  };

  function drag(e: PointerEvent<HTMLDivElement>) {
    if (!start.current) return;
    const [y, x] = point(e);
    const [sy, sx] = start.current;
    setBox([Math.min(y, sy), Math.min(x, sx), Math.max(y, sy), Math.max(x, sx)]);
  }

  async function apply() {
    if (!source) return;
    setBusy(true);
    try {
      onChange({ figure: await cropFigure(source.image, box), figureBox: box, figureSourceId: source.id });
      setOpen(false);
    } catch (e) {
      onError(e instanceof Error ? e.message : "그림을 자르지 못했습니다.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mt-3 space-y-2 border-t border-[#E8E8E8] pt-3">
      <div className="flex flex-wrap items-center gap-2">
        <label className="inline-flex cursor-pointer items-center gap-1.5 border border-[#D1D1D1] bg-white px-2.5 py-1 text-[11px] text-black transition-colors hover:border-black">
          <ImagePlus size={12} />
          <span>{problem.figure ? "그림 교체" : "그림 첨부"}</span>
          <input
            type="file"
            className="hidden"
            disabled={busy}
            accept="image/png,image/jpeg,image/webp"
            onChange={async e => {
              const file = e.target.files?.[0];
              e.target.value = "";
              if (!file) return;
              setBusy(true);
              try {
                if (file.size > 10 * 1024 * 1024) throw new Error("그림은 10MB 이하로 올려 주세요.");
                onChange({ figure: await imageData(file, 1200), figureBox: undefined, figureSourceId: undefined });
                setOpen(false);
              } catch (err) {
                onError(err instanceof Error ? err.message : "그림을 읽지 못했습니다.");
              } finally {
                setBusy(false);
              }
            }}
          />
        </label>

        <label className="inline-flex cursor-pointer items-center gap-1.5 border border-[#D1D1D1] bg-white px-2.5 py-1 text-[11px] text-[#757575] transition-colors hover:border-black hover:text-black">
          <Upload size={11} />
          <span>자르기용 원본</span>
          <input
            type="file"
            className="hidden"
            aria-label={`${problem.number}번 그림 자르기용 원본`}
            disabled={busy}
            accept="application/pdf,image/png,image/jpeg,image/webp,.pdf"
            onChange={async e => {
              const file = e.target.files?.[0];
              e.target.value = "";
              if (!file) return;
              setBusy(true);
              try {
                const pages = await readSource(file);
                onSources(pages);
                setSourceId(pages[0]?.id ?? "");
                setOpen(true);
              } catch (err) {
                onError(err instanceof Error ? err.message : "원본을 읽지 못했습니다.");
              } finally {
                setBusy(false);
              }
            }}
          />
        </label>

        <button
          type="button"
          disabled={!sources.length || busy}
          onClick={() => {
            setBox(problem.figureBox ?? [200, 100, 600, 900]);
            setOpen(!open);
          }}
          className="inline-flex items-center gap-1 border border-[#D1D1D1] bg-white px-2.5 py-1 text-[11px] text-[#757575] transition-colors hover:border-accent hover:text-accent disabled:opacity-40"
        >
          <Crop size={11} /> {problem.figure ? "영역 재선택" : "원본에서 자르기"}
        </button>
      </div>

      {problem.figure && (
        <div className="flex flex-wrap items-center justify-between gap-2 border border-[#E8E8E8] bg-[#FAFAFA] p-2">
          <img
            src={problem.figure}
            alt={`${problem.number}번 첨부 그림 미리보기`}
            className="max-h-24 max-w-[60%] object-contain"
          />
          <div className="flex items-center gap-2">
            {onOpenAiEdit && (
              <button
                type="button"
                disabled={busy}
                onClick={onOpenAiEdit}
                className="inline-flex items-center gap-1 border border-black bg-white px-2.5 py-1 text-[11px] font-medium text-black transition-colors hover:bg-black hover:text-white disabled:opacity-40"
              >
                <Sparkles size={11} /> AI 보정·편집
              </button>
            )}
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                onChange({ figure: undefined, figureBox: undefined, figureSourceId: undefined });
                setOpen(false);
              }}
              className="inline-flex items-center gap-1 text-[11px] text-[#757575] transition-colors hover:text-[#B91C1C]"
            >
              <Trash2 size={11} /> 삭제
            </button>
          </div>
        </div>
      )}

      {open && source && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-label={`${problem.number}번 그림 영역 편집`}
        >
          <div className="max-h-[90vh] w-[min(680px,95vw)] space-y-4 overflow-y-auto border border-black bg-white p-5 shadow-2xl">
            <div className="flex items-center justify-between border-b border-[#E8E8E8] pb-3">
              <div>
                <div className="font-mono-tabular text-[10px] text-accent">FIGURE CROP</div>
                <strong className="text-sm font-semibold text-black">원본에서 그림 영역 선택</strong>
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={() => setOpen(false)}
                className="p-1 text-[#757575] hover:text-black"
              >
                <X size={16} />
              </button>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="flex items-center gap-2 text-xs text-[#757575]">
                <span className="font-mono-tabular text-[10px]">PAGE</span>
                <select
                  value={source.id}
                  disabled={busy}
                  onChange={e => {
                    setSourceId(e.target.value);
                    setBox([200, 100, 600, 900]);
                  }}
                  className="border-b border-[#D1D1D1] bg-transparent py-1 text-xs text-black focus:border-black focus:outline-none"
                >
                  {sources.map(s => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </label>
              <span className="text-[11px] text-[#757575]">축·눈금·글자가 모두 들어가게 드래그하세요.</span>
            </div>

            <div
              className="relative mx-auto max-h-[52vh] w-fit cursor-crosshair select-none overflow-hidden border border-black bg-[#FAFAFA] touch-none"
              onPointerDown={e => {
                if (busy || e.button !== 0) return;
                start.current = point(e);
                e.currentTarget.setPointerCapture(e.pointerId);
              }}
              onPointerMove={drag}
              onPointerUp={e => {
                drag(e);
                start.current = null;
              }}
              onPointerCancel={() => {
                start.current = null;
              }}
            >
              <img
                draggable={false}
                src={source.image}
                alt={`${problem.number}번 그림 자르기 원본`}
                className="block max-h-[52vh] w-auto"
              />
              <div
                className="pointer-events-none absolute border-2 border-accent bg-accent/15"
                style={{
                  top: `${box[0] / 10}%`,
                  left: `${box[1] / 10}%`,
                  width: `${(box[3] - box[1]) / 10}%`,
                  height: `${(box[2] - box[0]) / 10}%`,
                }}
              />
            </div>

            <div className="grid grid-cols-4 gap-3">
              {["상단", "왼쪽", "하단", "오른쪽"].map((label, i) => (
                <label key={label} className="block">
                  <span className="font-mono-tabular text-[10px] text-[#A9A9A9]">{label} (%)</span>
                  <input
                    type="number"
                    aria-label={`${problem.number}번 그림 ${label} (%)`}
                    min={0}
                    max={100}
                    step={0.1}
                    value={box[i] / 10}
                    disabled={busy}
                    onChange={e =>
                      setBox(
                        prev =>
                          prev.map((v, j) =>
                            j === i ? Math.max(0, Math.min(1000, Math.round(Number(e.target.value) * 10))) : v
                          ) as FigureBox
                      )
                    }
                    className="mt-0.5 w-full border-b border-[#D1D1D1] bg-transparent py-1 font-mono-tabular text-xs text-black focus:border-black focus:outline-none"
                  />
                </label>
              ))}
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => setOpen(false)}
                className="border border-[#D1D1D1] bg-white px-3.5 py-1.5 text-xs text-[#757575] transition-colors hover:border-black hover:text-black"
              >
                취소
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void apply()}
                className="bg-black px-4 py-1.5 font-mono-tabular text-[11px] font-medium text-white transition-colors hover:bg-accent-hover hover:text-accent-hover-fg disabled:opacity-40"
              >
                {busy ? "처리 중…" : "선택 영역 적용"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
