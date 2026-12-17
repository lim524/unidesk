"use client";
/* eslint-disable @next/next/no-img-element */

import { useEffect, useRef, useState, type PointerEvent } from "react";
import { RotateCcw, Undo2 } from "lucide-react";

export default function TypingImageEraser({
  source,
  onApply,
  onCancel,
}: {
  source: string;
  onApply: (image: string) => void;
  onCancel: () => void;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const original = useRef<HTMLImageElement | null>(null);
  const history = useRef<ImageData[]>([]);
  const stroke = useRef<{ x: number; y: number; pointer: number } | null>(null);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState("");
  const [size, setSize] = useState(12);
  const [zoom, setZoom] = useState(1);
  const [compare, setCompare] = useState(false);
  const [steps, setSteps] = useState(0);

  useEffect(() => {
    let active = true;
    const image = new Image();
    image.onload = () => {
      if (!active || !canvas.current) return;
      const node = canvas.current;
      node.width = image.naturalWidth;
      node.height = image.naturalHeight;
      const ctx = node.getContext("2d");
      if (!ctx) {
        setError("이미지 편집을 시작하지 못했습니다.");
        return;
      }
      ctx.drawImage(image, 0, 0);
      original.current = image;
      setReady(true);
    };
    image.onerror = () => {
      if (active) setError("이미지를 읽지 못했습니다.");
    };
    image.src = source;
    return () => {
      active = false;
    };
  }, [source]);

  const point = (event: PointerEvent<HTMLCanvasElement>) => {
    const node = event.currentTarget;
    const rect = node.getBoundingClientRect();
    return {
      x: ((event.clientX - rect.left) * node.width) / rect.width,
      y: ((event.clientY - rect.top) * node.height) / rect.height,
    };
  };

  function paint(event: PointerEvent<HTMLCanvasElement>, first = false) {
    const node = event.currentTarget;
    const ctx = node.getContext("2d");
    if (!ctx || !ready || compare) return;
    if (first) {
      if (event.button !== 0) return;
      const limit = Math.max(1, Math.min(10, Math.floor((64 * 1024 * 1024) / (node.width * node.height * 4))));
      history.current.push(ctx.getImageData(0, 0, node.width, node.height));
      while (history.current.length > limit) history.current.shift();
      setSteps(history.current.length);
      node.focus({ preventScroll: true });
      node.setPointerCapture(event.pointerId);
      stroke.current = { ...point(event), pointer: event.pointerId };
    }
    const previous = stroke.current;
    if (!previous || previous.pointer !== event.pointerId) return;
    event.preventDefault();
    const next = point(event);
    ctx.strokeStyle = "#ffffff";
    ctx.fillStyle = "#ffffff";
    ctx.lineWidth = size;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.beginPath();
    ctx.moveTo(previous.x, previous.y);
    ctx.lineTo(next.x, next.y);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(next.x, next.y, size / 2, 0, Math.PI * 2);
    ctx.fill();
    stroke.current = { ...next, pointer: event.pointerId };
  }

  function undo() {
    if (compare) return;
    const node = canvas.current;
    const ctx = node?.getContext("2d");
    if (!node || !ctx || !history.current.length) return;
    const pointer = stroke.current?.pointer;
    stroke.current = null;
    if (pointer !== undefined && node.hasPointerCapture(pointer)) {
      node.releasePointerCapture(pointer);
    }
    ctx.putImageData(history.current.pop()!, 0, 0);
    setSteps(history.current.length);
  }

  function restore() {
    const node = canvas.current;
    const ctx = node?.getContext("2d");
    if (!node || !ctx || !original.current) return;
    ctx.clearRect(0, 0, node.width, node.height);
    ctx.drawImage(original.current, 0, 0);
    history.current = [];
    stroke.current = null;
    setSteps(0);
  }

  return (
    <section
      className="space-y-3"
      aria-label="손글씨 지우기"
      onKeyDown={event => {
        if ((event.ctrlKey || event.metaKey) && !event.shiftKey && !event.altKey && event.key.toLowerCase() === "z") {
          event.preventDefault();
          event.stopPropagation();
          if (!event.repeat) undo();
        }
      }}
    >
      <p className="text-[11px] leading-relaxed text-[#757575]">
        지울 손글씨를 드래그해 흰색으로 지웁니다. 도형이나 숫자와 겹친 부분도 함께 지워지므로 결과를 확인해 주세요. (브라우저 로컬 처리 · API 비용 없음)
      </p>

      <div className="flex flex-wrap items-center gap-3 border border-[#E8E8E8] bg-[#FAFAFA] px-3 py-2 text-[11px] text-black">
        <label className="inline-flex items-center gap-2">
          <span className="font-mono-tabular text-[10px] text-[#757575]">BRUSH</span>
          <input
            aria-label="브러시 크기"
            type="range"
            min="2"
            max="60"
            value={size}
            onChange={e => setSize(Number(e.target.value))}
            className="w-20 accent-accent"
          />
          <output className="w-8 font-mono-tabular text-[10px] text-black">{size}px</output>
        </label>

        <label className="inline-flex items-center gap-1.5">
          <span className="font-mono-tabular text-[10px] text-[#757575]">ZOOM</span>
          <select
            aria-label="그림 확대"
            value={zoom}
            onChange={e => setZoom(Number(e.target.value))}
            className="border-b border-[#D1D1D1] bg-transparent py-0.5 font-mono-tabular text-[11px] focus:border-black focus:outline-none"
          >
            <option value="1">100%</option>
            <option value="1.5">150%</option>
            <option value="2">200%</option>
            <option value="3">300%</option>
          </select>
        </label>

        <button
          type="button"
          disabled={!steps || compare}
          onClick={undo}
          aria-keyshortcuts="Control+Z Meta+Z"
          title="되돌리기 (Ctrl+Z)"
          className="inline-flex items-center gap-1 border border-[#D1D1D1] bg-white px-2 py-1 text-[11px] transition-colors hover:border-black disabled:opacity-40"
        >
          <Undo2 size={11} /> 되돌리기
        </button>

        <button
          type="button"
          disabled={!ready}
          onClick={restore}
          className="inline-flex items-center gap-1 border border-[#D1D1D1] bg-white px-2 py-1 text-[11px] transition-colors hover:border-black disabled:opacity-40"
        >
          <RotateCcw size={11} /> 원본 복원
        </button>

        <label className="ml-auto inline-flex cursor-pointer items-center gap-1.5 text-[11px] text-[#757575]">
          <input
            type="checkbox"
            checked={compare}
            onChange={e => setCompare(e.target.checked)}
            className="accent-accent"
          />
          원본 비교
        </label>
      </div>

      {error && (
        <p role="alert" className="border-l-2 border-[#B91C1C] bg-[#FEF2F2] px-3 py-2 text-xs text-[#991B1B]">
          {error}
        </p>
      )}

      <div className="max-h-[46vh] overflow-auto border border-[#E8E8E8] bg-[#F5F5F5] p-3">
        <div style={{ width: `${zoom * 100}%` }} className="mx-auto">
          <canvas
            ref={canvas}
            tabIndex={0}
            aria-label="손글씨 지우기 캔버스"
            style={{ display: compare ? "none" : "block" }}
            className="w-full cursor-crosshair border border-[#D1D1D1] bg-white touch-none"
            onPointerDown={e => paint(e, true)}
            onPointerMove={e => paint(e)}
            onPointerUp={e => {
              if (stroke.current?.pointer === e.pointerId) {
                paint(e);
                stroke.current = null;
              }
            }}
            onPointerCancel={() => {
              stroke.current = null;
            }}
            onLostPointerCapture={() => {
              stroke.current = null;
            }}
          />
          {compare && <img src={source} alt="지우기 전 원본" className="w-full border border-[#D1D1D1] bg-white" />}
        </div>
      </div>

      <div className="flex items-center justify-end gap-2 pt-1">
        <button
          type="button"
          onClick={onCancel}
          className="border border-[#D1D1D1] bg-white px-3.5 py-1.5 text-xs text-[#757575] transition-colors hover:border-black hover:text-black"
        >
          취소
        </button>
        <button
          type="button"
          disabled={!ready || !!error}
          onClick={() => {
            try {
              if (canvas.current) onApply(canvas.current.toDataURL("image/png"));
            } catch {
              setError("이미지를 저장하지 못했습니다.");
            }
          }}
          className="bg-black px-4 py-1.5 font-mono-tabular text-[11px] font-medium text-white transition-colors hover:bg-accent-hover hover:text-accent-hover-fg disabled:opacity-40"
        >
          지우기 적용
        </button>
      </div>
    </section>
  );
}
