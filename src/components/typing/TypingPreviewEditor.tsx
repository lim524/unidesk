"use client";
/* eslint-disable @next/next/no-img-element */

import { useEffect, useRef, useState } from "react";
import { Eraser, Trash2, X } from "lucide-react";
import TypingImageEraser from "./TypingImageEraser";

export default function TypingPreviewEditor({
  label,
  value,
  image = false,
  required = false,
  onSave,
  onClose,
}: {
  label: string;
  value: string;
  image?: boolean;
  required?: boolean;
  onSave: (value: string) => void;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [text, setText] = useState(value);
  const [erasing, setErasing] = useState(false);

  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);

  return (
    <dialog
      ref={ref}
      onCancel={e => {
        e.preventDefault();
        onClose();
      }}
      onClick={e => {
        if (e.target === ref.current) onClose();
      }}
      aria-label={`미리보기 ${label} 편집`}
      className="m-auto w-[min(640px,92vw)] border border-black bg-white p-0 text-black shadow-2xl backdrop:bg-black/40"
    >
      <form
        onSubmit={e => {
          e.preventDefault();
          if (!required || text.trim()) onSave(text);
        }}
        className="space-y-4 p-6"
      >
        <div className="flex items-center justify-between border-b border-[#E8E8E8] pb-3">
          <div>
            <div className="font-mono-tabular text-[10px] text-accent">DIRECT PREVIEW EDIT</div>
            <h2 className="mt-0.5 text-sm font-semibold text-black">{label}</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="닫기"
            className="p-1 text-[#757575] transition-colors hover:text-black"
          >
            <X size={16} />
          </button>
        </div>

        {image ? (
          erasing ? (
            <TypingImageEraser source={value} onApply={onSave} onCancel={() => setErasing(false)} />
          ) : (
            <div className="space-y-4">
              <div className="flex items-center justify-center border border-[#E8E8E8] bg-[#FAFAFA] p-4">
                <img src={value} alt="선택한 그림" className="max-h-[42vh] max-w-full object-contain" />
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => setErasing(true)}
                  className="inline-flex items-center gap-1.5 border border-black bg-white px-3.5 py-1.5 text-xs font-medium text-black transition-colors hover:bg-black hover:text-white"
                >
                  <Eraser size={13} /> 손글씨 지우기
                </button>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onSave("")}
                    className="inline-flex items-center gap-1 border border-[#FCA5A5] bg-[#FEF2F2] px-3.5 py-1.5 text-xs font-medium text-[#B91C1C] transition-colors hover:bg-[#B91C1C] hover:text-white"
                  >
                    <Trash2 size={12} /> 이미지 삭제
                  </button>
                  <button
                    type="button"
                    onClick={onClose}
                    className="border border-[#D1D1D1] bg-white px-3.5 py-1.5 text-xs text-[#757575] transition-colors hover:border-black hover:text-black"
                  >
                    닫기
                  </button>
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
