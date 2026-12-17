"use client";

import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { ArrowDown, ArrowUp, Eye, EyeOff, Plus, Trash2, X } from "lucide-react";
import { useUnidesk } from "@/core/store/UnideskStoreProvider";
import {
  ACADEMY_PRESETS,
  BUILT_IN_BLOCK_MAP,
  getDefaultBlockConfig,
  normalizeBlockConfig,
} from "@/core/blocks/academy-blocks";
import type { AcademyPresetId, BuiltInBlockId, CustomAcademyBlock } from "@/core/types";

interface LearningBlocksModalProps {
  open: boolean;
  onClose: () => void;
}

export function LearningBlocksModal({ open, onClose }: LearningBlocksModalProps) {
  const { state, updateSettingsDirect } = useUnidesk();
  const [newBlockLabel, setNewBlockLabel] = useState("");
  const [newBlockType, setNewBlockType] = useState<CustomAcademyBlock["type"]>("text");
  const [newBlockUnit, setNewBlockUnit] = useState("");

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  const blockConfig = normalizeBlockConfig(state.settings.blockConfig);

  function applyPreset(presetId: Exclude<AcademyPresetId, "custom">) {
    const next = getDefaultBlockConfig(presetId);
    updateSettingsDirect({
      blockConfig: {
        ...next,
        customBlocks: blockConfig.customBlocks,
      },
    });
  }

  function toggleBuiltInEnabled(id: BuiltInBlockId) {
    const nextBlocks = blockConfig.blocks.map(b => {
      if (b.id !== id) return b;
      const nextEnabled = !b.enabled;
      return {
        ...b,
        enabled: nextEnabled,
        showInReport: nextEnabled ? true : false,
      };
    });
    updateSettingsDirect({
      blockConfig: {
        ...blockConfig,
        presetId: "custom",
        blocks: nextBlocks,
      },
    });
  }

  function toggleBuiltInReport(id: BuiltInBlockId) {
    const nextBlocks = blockConfig.blocks.map(b =>
      b.id === id && b.enabled ? { ...b, showInReport: !b.showInReport } : b
    );
    updateSettingsDirect({
      blockConfig: {
        ...blockConfig,
        blocks: nextBlocks,
      },
    });
  }

  function moveBuiltInBlock(index: number, delta: -1 | 1) {
    const target = index + delta;
    if (target < 0 || target >= blockConfig.blocks.length) return;
    const nextBlocks = [...blockConfig.blocks];
    const [moved] = nextBlocks.splice(index, 1);
    nextBlocks.splice(target, 0, moved);
    updateSettingsDirect({
      blockConfig: {
        ...blockConfig,
        presetId: "custom",
        blocks: nextBlocks,
      },
    });
  }

  function handleAddCustomBlock(e: React.FormEvent) {
    e.preventDefault();
    const label = newBlockLabel.trim();
    if (!label || blockConfig.customBlocks.length >= 3) return;
    const item: CustomAcademyBlock = {
      id: `cb-${crypto.randomUUID().slice(0, 6)}`,
      label,
      type: newBlockType,
      unit: newBlockType === "number" ? newBlockUnit.trim() || undefined : undefined,
      enabled: true,
      showInReport: true,
    };
    updateSettingsDirect({
      blockConfig: {
        ...blockConfig,
        presetId: "custom",
        customBlocks: [...blockConfig.customBlocks, item],
      },
    });
    setNewBlockLabel("");
    setNewBlockUnit("");
    setNewBlockType("text");
  }

  function toggleCustomBlockField(id: string, field: "enabled" | "showInReport") {
    const nextCustom = blockConfig.customBlocks.map(c => {
      if (c.id !== id) return c;
      if (field === "enabled") {
        const nextEnabled = !c.enabled;
        return { ...c, enabled: nextEnabled, showInReport: nextEnabled ? true : false };
      }
      return c.enabled ? { ...c, showInReport: !c.showInReport } : c;
    });
    updateSettingsDirect({
      blockConfig: {
        ...blockConfig,
        presetId: "custom",
        customBlocks: nextCustom,
      },
    });
  }

  function deleteCustomBlock(id: string) {
    updateSettingsDirect({
      blockConfig: {
        ...blockConfig,
        presetId: "custom",
        customBlocks: blockConfig.customBlocks.filter(c => c.id !== id),
      },
    });
  }

  const activeTotal =
    blockConfig.blocks.filter(b => b.enabled).length +
    blockConfig.customBlocks.filter(c => c.enabled).length;

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18 }}
          onClick={onClose}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-[2px]"
        >
          <motion.div
            initial={{ opacity: 0, y: 14, scale: 0.985 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 10, scale: 0.985 }}
            transition={{ duration: 0.22, ease: [0.19, 1, 0.22, 1] }}
            onClick={e => e.stopPropagation()}
            className="flex max-h-[88vh] w-full max-w-2xl flex-col border border-black bg-white shadow-2xl"
          >
            {/* Modal Header */}
            <div className="flex items-start justify-between gap-4 border-b border-[#E8E8E8] px-6 py-4">
              <div>
                <div className="flex items-center gap-2 font-mono-tabular text-[10px] text-[#757575]">
                  <span className="inline-block h-1.5 w-1.5 bg-accent" />
                  LEARNING BLOCKS · PRESETS
                </div>
                <h2 className="mt-1 text-base font-semibold tracking-[-0.02em] text-black">
                  학원 관리 블록 구성
                </h2>
                <p className="mt-0.5 text-[11px] text-[#757575]">
                  켜둔 블록만 학생 시트 · Today Desk · 학습 리포트 · AI 코파일럿에 자동 반영됩니다.
                </p>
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

            {/* Scrollable Modal Body */}
            <div className="flex-1 space-y-6 overflow-y-auto px-6 py-5">
              {/* 1. One-Click Academy Presets */}
              <div>
                <div className="mb-2.5 flex items-center justify-between font-mono-tabular text-[10px] text-[#A9A9A9]">
                  <span>ACADEMY PRESETS (원클릭 프리셋)</span>
                  {blockConfig.presetId === "custom" && (
                    <span className="font-semibold text-accent">CUSTOMIZED</span>
                  )}
                </div>
                <div className="grid gap-2.5 sm:grid-cols-2">
                  {ACADEMY_PRESETS.map(preset => {
                    const active = blockConfig.presetId === preset.id;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => applyPreset(preset.id)}
                        className={`border p-3 text-left transition-colors ${
                          active
                            ? "border-accent bg-[#FAFAFA]"
                            : "border-[#E8E8E8] bg-white hover:border-black"
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono-tabular text-[9px] text-[#A9A9A9]">
                            {preset.badge}
                          </span>
                          {active && (
                            <span className="bg-accent px-1.5 py-0.5 font-mono-tabular text-[9px] font-semibold text-accent-fg">
                              ACTIVE
                            </span>
                          )}
                        </div>
                        <div className="mt-1 text-xs font-semibold text-black">{preset.name}</div>
                        <p className="mt-0.5 text-[11px] text-[#757575]">{preset.description}</p>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* 2. Standard Blocks */}
              <div>
                <div className="mb-2 flex items-center justify-between font-mono-tabular text-[10px] text-[#A9A9A9]">
                  <span>STANDARD BLOCKS (순서 · 사용 · 보고서 노출)</span>
                  <span>
                    {blockConfig.blocks.filter(b => b.enabled).length} / {blockConfig.blocks.length} ON
                  </span>
                </div>
                <div className="divide-y divide-[#E8E8E8] border-y border-[#E8E8E8]">
                  {blockConfig.blocks.map((entry, idx) => {
                    const meta = BUILT_IN_BLOCK_MAP[entry.id];
                    return (
                      <div
                        key={entry.id}
                        className={`flex flex-wrap items-center justify-between gap-3 py-2.5 text-xs transition-opacity ${
                          entry.enabled ? "opacity-100" : "opacity-55"
                        }`}
                      >
                        <div className="flex min-w-0 flex-1 items-center gap-2.5">
                          <div className="flex flex-col gap-0.5">
                            <button
                              type="button"
                              disabled={idx === 0}
                              onClick={() => moveBuiltInBlock(idx, -1)}
                              aria-label="위로 이동"
                              className="text-[#A9A9A9] hover:text-black disabled:opacity-25"
                            >
                              <ArrowUp size={10} />
                            </button>
                            <button
                              type="button"
                              disabled={idx === blockConfig.blocks.length - 1}
                              onClick={() => moveBuiltInBlock(idx, 1)}
                              aria-label="아래로 이동"
                              className="text-[#A9A9A9] hover:text-black disabled:opacity-25"
                            >
                              <ArrowDown size={10} />
                            </button>
                          </div>
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <span className="font-semibold text-black">{meta.label}</span>
                              <span className="font-mono-tabular text-[10px] text-[#A9A9A9]">
                                {meta.reportSectionLabel}
                              </span>
                            </div>
                            <div className="truncate text-[11px] text-[#757575]">
                              {meta.description}
                            </div>
                          </div>
                        </div>

                        <div className="flex shrink-0 items-center gap-2">
                          <button
                            type="button"
                            onClick={() => toggleBuiltInEnabled(entry.id)}
                            className={`border px-2.5 py-1 font-mono-tabular text-[10px] font-medium transition-colors ${
                              entry.enabled
                                ? "border-accent bg-accent text-accent-fg"
                                : "border-[#D1D1D1] bg-white text-[#757575] hover:border-black hover:text-black"
                            }`}
                          >
                            {entry.enabled ? "사용 ON" : "사용 OFF"}
                          </button>
                          <button
                            type="button"
                            disabled={!entry.enabled}
                            onClick={() => toggleBuiltInReport(entry.id)}
                            title="학부모 학습 리포트 노출 여부"
                            className={`inline-flex items-center gap-1 border px-2.5 py-1 font-mono-tabular text-[10px] transition-colors disabled:opacity-30 ${
                              entry.enabled && entry.showInReport
                                ? "border-black bg-white text-black"
                                : "border-[#E8E8E8] bg-[#FAFAFA] text-[#A9A9A9]"
                            }`}
                          >
                            {entry.enabled && entry.showInReport ? (
                              <Eye size={10} />
                            ) : (
                              <EyeOff size={10} />
                            )}
                            {entry.enabled && entry.showInReport ? "보고서 노출" : "내부 전용"}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* 3. Custom Academy Blocks (up to 3) */}
              <div className="space-y-3">
                <div className="flex items-center justify-between font-mono-tabular text-[10px] text-[#A9A9A9]">
                  <span>CUSTOM BLOCKS (학원 고유 항목 · 최대 3개)</span>
                  <span>{blockConfig.customBlocks.length} / 3</span>
                </div>

                {blockConfig.customBlocks.length > 0 && (
                  <div className="divide-y divide-[#E8E8E8] border-y border-[#E8E8E8]">
                    {blockConfig.customBlocks.map(cb => (
                      <div
                        key={cb.id}
                        className={`flex flex-wrap items-center justify-between gap-3 py-2.5 text-xs ${
                          cb.enabled ? "" : "opacity-55"
                        }`}
                      >
                        <div className="flex items-center gap-2">
                          <span className="font-semibold text-black">{cb.label}</span>
                          <span className="border border-[#E8E8E8] px-1.5 py-0.5 font-mono-tabular text-[9px] text-[#757575]">
                            {cb.type === "check"
                              ? "체크"
                              : cb.type === "number"
                                ? `숫자${cb.unit ? `(${cb.unit})` : ""}`
                                : "텍스트"}
                          </span>
                        </div>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => toggleCustomBlockField(cb.id, "enabled")}
                            className={`border px-2.5 py-1 font-mono-tabular text-[10px] ${
                              cb.enabled
                                ? "border-accent bg-accent text-accent-fg"
                                : "border-[#D1D1D1] text-[#757575]"
                            }`}
                          >
                            {cb.enabled ? "사용 ON" : "사용 OFF"}
                          </button>
                          <button
                            type="button"
                            disabled={!cb.enabled}
                            onClick={() => toggleCustomBlockField(cb.id, "showInReport")}
                            className={`inline-flex items-center gap-1 border px-2 py-1 font-mono-tabular text-[10px] disabled:opacity-30 ${
                              cb.enabled && cb.showInReport
                                ? "border-black text-black"
                                : "border-[#E8E8E8] text-[#A9A9A9]"
                            }`}
                          >
                            {cb.enabled && cb.showInReport ? <Eye size={10} /> : <EyeOff size={10} />}
                            {cb.enabled && cb.showInReport ? "보고서" : "내부"}
                          </button>
                          <button
                            type="button"
                            onClick={() => deleteCustomBlock(cb.id)}
                            aria-label="커스텀 블록 삭제"
                            className="p-1 text-[#A9A9A9] hover:text-[#B91C1C]"
                          >
                            <Trash2 size={12} />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {blockConfig.customBlocks.length < 3 && (
                  <form
                    onSubmit={handleAddCustomBlock}
                    className="flex flex-wrap items-center gap-3 border-b border-[#D1D1D1] pb-2 focus-within:border-black"
                  >
                    <input
                      type="text"
                      value={newBlockLabel}
                      onChange={e => setNewBlockLabel(e.target.value)}
                      maxLength={24}
                      placeholder="새 항목명 (예: 자습 시간, 복습 영상, 모의고사 등급)"
                      className="min-w-[180px] flex-1 bg-transparent py-1 text-xs text-black placeholder:text-[#A9A9A9] focus:outline-none"
                    />
                    <select
                      value={newBlockType}
                      onChange={e => setNewBlockType(e.target.value as CustomAcademyBlock["type"])}
                      className="border border-[#E8E8E8] bg-white px-2 py-1 text-[11px] text-black focus:border-black focus:outline-none"
                    >
                      <option value="text">텍스트</option>
                      <option value="number">숫자</option>
                      <option value="check">체크(O/X)</option>
                    </select>
                    {newBlockType === "number" && (
                      <input
                        type="text"
                        value={newBlockUnit}
                        onChange={e => setNewBlockUnit(e.target.value)}
                        maxLength={8}
                        placeholder="단위 (예: 시간)"
                        className="w-24 border-b border-[#D1D1D1] bg-transparent py-1 text-[11px] focus:border-black focus:outline-none"
                      />
                    )}
                    <button
                      type="submit"
                      disabled={!newBlockLabel.trim()}
                      className="inline-flex items-center gap-1 bg-black px-3 py-1.5 font-mono-tabular text-[10px] font-medium text-white transition-colors hover:bg-accent-hover hover:text-accent-hover-fg disabled:opacity-30"
                    >
                      <Plus size={11} /> ADD
                    </button>
                  </form>
                )}
              </div>
            </div>

            {/* Modal Footer */}
            <div className="flex items-center justify-between border-t border-[#E8E8E8] bg-[#FAFAFA] px-6 py-3.5 text-xs">
              <span className="font-mono-tabular text-[11px] text-[#757575]">
                현재 활성 블록 <strong className="text-black">{activeTotal}개</strong> · 변경 즉시 자동 저장됨
              </span>
              <button
                type="button"
                onClick={onClose}
                className="bg-black px-5 py-1.5 font-mono-tabular text-[11px] font-medium text-white transition-colors hover:bg-accent-hover hover:text-accent-hover-fg"
              >
                DONE
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
