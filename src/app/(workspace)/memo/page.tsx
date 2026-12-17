"use client";

import { useMemo, useState } from "react";
import {
  ArrowUpRight,
  Calendar,
  Check,
  Pencil,
  Pin,
  Plus,
  Sparkles,
  Trash2,
} from "lucide-react";
import { useAuth } from "@/core/auth/AuthProvider";
import { useUnidesk } from "@/core/store/UnideskStoreProvider";
import { ScrambleText } from "@/components/motion/MathiPrimitives";
import type { MemoCategory, WorkspaceMemo } from "@/core/types";

const CATEGORY_META: Record<
  MemoCategory,
  { code: string; label: string; desc: string; placeholder: string }
> = {
  todo: {
    code: "TODO",
    label: "오늘 할 일",
    desc: "오늘 수업·상담·행정 체크리스트",
    placeholder: "예) 고1 A반 중간고사 기출 프린트 인쇄 및 오답 클리닉 확인",
  },
  handoff: {
    code: "HANDOFF",
    label: "인수인계",
    desc: "강사·원장·조교 간 전달 및 특이사항",
    placeholder: "예) 금요일 고2 내신반 2교시 대강 예정 — 마플 p.140부터 진행",
  },
  plan: {
    code: "PLAN",
    label: "앞으로의 계획",
    desc: "주간·월간 커리큘럼, 특강, 시험 대비 일정",
    placeholder: "예) 다음 주 수요일까지 중간고사 직전 보강 시간표 확정 및 학부모 안내 발송",
  },
};

export default function MemoWorkspacePage() {
  const { profile } = useAuth();
  const {
    state,
    addMemoDirect,
    updateMemoDirect,
    toggleMemoDirect,
    deleteMemoDirect,
    sendCopilotPrompt,
    setCopilotOpen,
    copilotBusy,
  } = useUnidesk();

  const memos = state.memos || [];

  const [filterCat, setFilterCat] = useState<"all" | MemoCategory>("all");
  const [hideDone, setHideDone] = useState(false);
  const [search, setSearch] = useState("");

  // Composer state
  const [category, setCategory] = useState<MemoCategory>("todo");
  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [pinned, setPinned] = useState(false);
  const [showDetailInput, setShowDetailInput] = useState(false);

  // Inline editing state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [editContent, setEditContent] = useState("");
  const [editCat, setEditCat] = useState<MemoCategory>("todo");
  const [editDue, setEditDue] = useState("");

  const counts = useMemo(() => {
    const res = {
      todo: { open: 0, total: 0 },
      handoff: { open: 0, total: 0 },
      plan: { open: 0, total: 0 },
    };
    for (const m of memos) {
      res[m.category].total++;
      if (!m.done) res[m.category].open++;
    }
    return res;
  }, [memos]);

  const visibleMemos = useMemo(() => {
    const q = search.trim().toLowerCase();
    return [...memos]
      .filter(m => {
        if (filterCat !== "all" && m.category !== filterCat) return false;
        if (hideDone && m.done) return false;
        if (q) {
          return (
            m.title.toLowerCase().includes(q) ||
            m.content.toLowerCase().includes(q) ||
            (m.authorName || "").toLowerCase().includes(q)
          );
        }
        return true;
      })
      .sort((a, b) => {
        if (a.done !== b.done) return a.done ? 1 : -1;
        if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
        return b.updatedAt.localeCompare(a.updatedAt);
      });
  }, [memos, filterCat, hideDone, search]);

  function handleAdd(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim()) return;
    addMemoDirect({
      category,
      title: title.trim(),
      content: content.trim(),
      dueDate: dueDate || undefined,
      done: false,
      pinned,
      authorName: profile?.displayName || state.settings.directorName || "선생님",
    });
    setTitle("");
    setContent("");
    setDueDate("");
    setPinned(false);
    setShowDetailInput(false);
  }

  function startEdit(m: WorkspaceMemo) {
    setEditingId(m.id);
    setEditTitle(m.title);
    setEditContent(m.content);
    setEditCat(m.category);
    setEditDue(m.dueDate || "");
  }

  function saveEdit(id: string) {
    if (!editTitle.trim()) return;
    updateMemoDirect(id, {
      title: editTitle.trim(),
      content: editContent.trim(),
      category: editCat,
      dueDate: editDue || undefined,
    });
    setEditingId(null);
  }

  async function askAiBriefing() {
    setCopilotOpen(true);
    await sendCopilotPrompt(
      "현재 등록된 메모(오늘 할 일, 인수인계, 앞으로의 계획)를 바탕으로 지금 당장 챙겨야 할 핵심 우선순위와 실행 제안을 브리핑해줘."
    );
  }

  async function askAiExecuteMemo(m: WorkspaceMemo) {
    setCopilotOpen(true);
    const catLabel = CATEGORY_META[m.category].label;
    await sendCopilotPrompt(
      `[${catLabel}] 메모 "${m.title}"${m.content ? ` (상세: ${m.content})` : ""} 내용을 바탕으로 지금 바로 처리하거나 준비할 수 있는 작업을 진행해 줘.`
    );
  }

  return (
    <div className="space-y-8">
      {/* Editorial Header */}
      <div className="flex flex-col justify-between gap-4 border-b border-[#E8E8E8] pb-6 sm:flex-row sm:items-end">
        <div>
          <div className="flex items-center gap-2 font-mono-tabular text-[11px] text-[#757575]">
            <span className="inline-block h-1.5 w-1.5 bg-accent" />
            05 — <ScrambleText text="MEMO & HANDOFF" />
            <span className="ml-2 font-semibold text-accent">● AI CO-PILOT SYNCED</span>
          </div>
          <h1 className="mt-2 text-2xl font-semibold tracking-[-0.03em] text-black">
            오늘 할 일 · 인수인계 · 앞으로의 계획
          </h1>
          <p className="mt-1 text-xs text-[#757575]">
            여기에 적어둔 메모와 인수인계는 우측 AI 코파일럿이 실시간으로 인지하며, 대화로 추가·완료 처리도 가능합니다.
          </p>
        </div>

        <button
          type="button"
          disabled={copilotBusy}
          onClick={() => void askAiBriefing()}
          className="inline-flex shrink-0 items-center gap-1.5 bg-black px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-accent-hover hover:text-accent-hover-fg disabled:opacity-40"
        >
          <Sparkles size={13} /> AI 브리핑 받기
        </button>
      </div>

      {/* 3-Column Category KPI Strip */}
      <section className="grid grid-cols-1 gap-4 border-b border-[#E8E8E8] pb-7 sm:grid-cols-3">
        {(["todo", "handoff", "plan"] as MemoCategory[]).map((cat, idx) => {
          const meta = CATEGORY_META[cat];
          const c = counts[cat];
          const active = filterCat === cat;
          return (
            <button
              key={cat}
              type="button"
              onClick={() => setFilterCat(prev => (prev === cat ? "all" : cat))}
              className={`border p-4 text-left transition-colors ${
                active ? "border-accent bg-[#FAFAFA]" : "border-[#E8E8E8] bg-white hover:border-black"
              }`}
            >
              <div className="flex items-center justify-between font-mono-tabular text-[10px]">
                <span className={active ? "font-semibold text-accent" : "text-[#A9A9A9]"}>
                  0{idx + 1} · {meta.code}
                </span>
                <span className="text-[#757575]">전체 {c.total}</span>
              </div>
              <div className="mt-2 flex items-baseline justify-between">
                <span className="text-sm font-semibold text-black">{meta.label}</span>
                <span className="font-mono-tabular text-2xl font-semibold tracking-[-0.03em] text-black">
                  {String(c.open).padStart(2, "0")}
                  <span className="ml-1 text-[11px] font-normal text-[#757575]">미완료</span>
                </span>
              </div>
              <p className="mt-1 text-[11px] text-[#757575]">{meta.desc}</p>
            </button>
          );
        })}
      </section>

      {/* Fast Editorial Composer */}
      <form onSubmit={handleAdd} className="space-y-3 border border-[#E8E8E8] bg-white p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 font-mono-tabular text-[10px]">
            {(["todo", "handoff", "plan"] as MemoCategory[]).map(cat => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategory(cat)}
                className={`border px-2.5 py-1 transition-colors ${
                  category === cat
                    ? "border-accent bg-accent font-semibold text-accent-fg"
                    : "border-[#E8E8E8] bg-white text-[#757575] hover:border-black hover:text-black"
                }`}
              >
                {CATEGORY_META[cat].label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-3 text-xs">
            <label className="inline-flex items-center gap-1.5 text-[#757575]">
              <Calendar size={12} />
              <input
                type="date"
                value={dueDate}
                onChange={e => setDueDate(e.target.value)}
                className="border-b border-[#D1D1D1] bg-transparent py-0.5 font-mono-tabular text-[11px] text-black focus:border-black focus:outline-none"
              />
            </label>
            <button
              type="button"
              onClick={() => setPinned(v => !v)}
              className={`inline-flex items-center gap-1 border px-2.5 py-1 font-mono-tabular text-[10px] transition-colors ${
                pinned
                  ? "border-accent bg-[#FAFAFA] font-semibold text-accent"
                  : "border-[#E8E8E8] text-[#757575] hover:border-black hover:text-black"
              }`}
            >
              <Pin size={11} /> {pinned ? "상단 고정됨" : "중요 고정"}
            </button>
            <button
              type="button"
              onClick={() => setShowDetailInput(v => !v)}
              className="font-mono-tabular text-[10px] text-[#757575] underline underline-offset-2 hover:text-black"
            >
              {showDetailInput ? "상세 내용 접기" : "+ 상세 내용"}
            </button>
          </div>
        </div>

        <div className="flex items-center gap-3 border-b border-black pb-2">
          <input
            type="text"
            value={title}
            onChange={e => setTitle(e.target.value)}
            maxLength={140}
            placeholder={CATEGORY_META[category].placeholder}
            className="flex-1 bg-transparent py-1 text-xs text-black placeholder:text-[#A9A9A9] focus:outline-none"
          />
          <button
            type="submit"
            disabled={!title.trim()}
            className="inline-flex items-center gap-1 bg-black px-4 py-1.5 font-mono-tabular text-[11px] font-medium text-white transition-colors hover:bg-accent-hover hover:text-accent-hover-fg disabled:opacity-30"
          >
            <Plus size={12} /> ADD
          </button>
        </div>

        {showDetailInput && (
          <textarea
            rows={3}
            value={content}
            onChange={e => setContent(e.target.value)}
            maxLength={2000}
            placeholder="인수인계 세부 사항, 담당 반, 참고할 학생 정보나 준비물을 자유롭게 적어 두세요. (AI가 함께 읽습니다)"
            className="w-full border border-[#E8E8E8] bg-[#FAFAFA] p-3 text-xs leading-relaxed text-black placeholder:text-[#A9A9A9] focus:border-black focus:bg-white focus:outline-none"
          />
        )}
      </form>

      {/* Filter & Search Strip */}
      <div className="flex flex-wrap items-center justify-between gap-4 text-xs">
        <div className="flex flex-wrap items-center gap-5">
          {[
            { id: "all" as const, label: `All (${memos.length})` },
            { id: "todo" as const, label: `오늘 할 일 (${counts.todo.total})` },
            { id: "handoff" as const, label: `인수인계 (${counts.handoff.total})` },
            { id: "plan" as const, label: `앞으로의 계획 (${counts.plan.total})` },
          ].map(tab => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilterCat(tab.id)}
              className={`transition-colors ${
                filterCat === tab.id ? "font-semibold text-accent" : "text-[#A0A0A0] hover:text-black"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-4">
          <label className="inline-flex cursor-pointer items-center gap-1.5 text-[11px] text-[#757575]">
            <input
              type="checkbox"
              checked={hideDone}
              onChange={e => setHideDone(e.target.checked)}
              className="accent-accent"
            />
            완료 숨기기
          </label>
          <input
            type="text"
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder="메모 검색…"
            className="w-40 border-b border-[#E8E8E8] bg-transparent py-1 text-xs text-black placeholder:text-[#A9A9A9] focus:border-black focus:outline-none"
          />
        </div>
      </div>

      {/* Memo List */}
      <div className="border-t border-[#E8E8E8]">
        {visibleMemos.length === 0 ? (
          <div className="py-16 text-center text-xs text-[#757575]">
            <p>등록된 메모가 없습니다.</p>
            <p className="mt-1 text-[11px] text-[#A9A9A9]">
              위 입력창에 오늘 할 일·인수인계·계획을 남기거나, 우측 AI 코파일럿에 &quot;인수인계에 … 적어둬&quot;라고
              지시해 보세요.
            </p>
          </div>
        ) : (
          visibleMemos.map(m => {
            const meta = CATEGORY_META[m.category];
            const isEditing = editingId === m.id;
            return (
              <article
                key={m.id}
                className={`border-b border-[#E8E8E8] py-4 transition-colors ${
                  m.done ? "bg-[#FAFAFA]/60 opacity-60" : "bg-white hover:bg-[#FAFAFA]/50"
                }`}
              >
                {isEditing ? (
                  <div className="space-y-3 border border-black bg-white p-4">
                    <div className="flex flex-wrap items-center gap-2">
                      {(["todo", "handoff", "plan"] as MemoCategory[]).map(cat => (
                        <button
                          key={cat}
                          type="button"
                          onClick={() => setEditCat(cat)}
                          className={`border px-2 py-0.5 font-mono-tabular text-[10px] ${
                            editCat === cat
                              ? "border-accent bg-accent font-semibold text-accent-fg"
                              : "border-[#E8E8E8] text-[#757575]"
                          }`}
                        >
                          {CATEGORY_META[cat].label}
                        </button>
                      ))}
                      <input
                        type="date"
                        value={editDue}
                        onChange={e => setEditDue(e.target.value)}
                        className="ml-auto border-b border-[#D1D1D1] py-0.5 font-mono-tabular text-[11px]"
                      />
                    </div>
                    <input
                      value={editTitle}
                      onChange={e => setEditTitle(e.target.value)}
                      className="w-full border-b border-black py-1 text-sm font-medium text-black focus:outline-none"
                    />
                    <textarea
                      rows={3}
                      value={editContent}
                      onChange={e => setEditContent(e.target.value)}
                      placeholder="상세 내용"
                      className="w-full border border-[#E8E8E8] bg-[#FAFAFA] p-2.5 text-xs focus:border-black focus:outline-none"
                    />
                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setEditingId(null)}
                        className="border border-[#D1D1D1] px-3 py-1 text-xs text-[#757575]"
                      >
                        취소
                      </button>
                      <button
                        type="button"
                        onClick={() => saveEdit(m.id)}
                        className="bg-black px-4 py-1 text-xs font-medium text-white hover:bg-accent-hover hover:text-accent-hover-fg"
                      >
                        저장
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="flex items-start justify-between gap-4">
                    <div className="flex min-w-0 flex-1 items-start gap-3">
                      <button
                        type="button"
                        onClick={() => toggleMemoDirect(m.id)}
                        aria-label={m.done ? "완료 해제" : "완료 표시"}
                        className={`mt-0.5 inline-flex h-4 w-4 shrink-0 items-center justify-center border transition-colors ${
                          m.done
                            ? "border-accent bg-accent text-accent-fg"
                            : "border-[#A9A9A9] bg-white hover:border-black"
                        }`}
                      >
                        {m.done && <Check size={11} strokeWidth={3} />}
                      </button>

                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2 font-mono-tabular text-[10px]">
                          <span
                            className={`px-1.5 py-0.5 font-semibold ${
                              m.category === "handoff"
                                ? "bg-accent text-accent-fg"
                                : "border border-[#E8E8E8] bg-[#FAFAFA] text-[#555555]"
                            }`}
                          >
                            {meta.code}
                          </span>
                          {m.pinned && (
                            <span className="inline-flex items-center gap-0.5 font-semibold text-accent">
                              <Pin size={10} /> PINNED
                            </span>
                          )}
                          {m.dueDate && <span className="text-[#757575]">DUE {m.dueDate}</span>}
                          {m.authorName && <span className="text-[#A9A9A9]">· {m.authorName}</span>}
                        </div>

                        <h3
                          className={`mt-1.5 text-sm font-medium text-black ${
                            m.done ? "line-through text-[#757575]" : ""
                          }`}
                        >
                          {m.title}
                        </h3>

                        {m.content && (
                          <p className="mt-1 whitespace-pre-wrap text-xs leading-relaxed text-[#757575]">
                            {m.content}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-2">
                      {!m.done && (
                        <button
                          type="button"
                          disabled={copilotBusy}
                          onClick={() => void askAiExecuteMemo(m)}
                          title="이 메모를 참고해 AI에게 바로 처리를 요청합니다"
                          className="inline-flex items-center gap-1 border border-[#E8E8E8] bg-white px-2.5 py-1 font-mono-tabular text-[10px] text-black transition-colors hover:border-accent hover:text-accent disabled:opacity-40"
                        >
                          AI 실행 <ArrowUpRight size={10} />
                        </button>
                      )}
                      <button
                        type="button"
                        aria-label="상단 고정 전환"
                        onClick={() => updateMemoDirect(m.id, { pinned: !m.pinned })}
                        className={`p-1 transition-colors ${
                          m.pinned ? "text-accent" : "text-[#A9A9A9] hover:text-black"
                        }`}
                      >
                        <Pin size={13} />
                      </button>
                      <button
                        type="button"
                        aria-label="메모 수정"
                        onClick={() => startEdit(m)}
                        className="p-1 text-[#A9A9A9] transition-colors hover:text-black"
                      >
                        <Pencil size={13} />
                      </button>
                      <button
                        type="button"
                        aria-label="메모 삭제"
                        onClick={() => deleteMemoDirect(m.id)}
                        className="p-1 text-[#A9A9A9] transition-colors hover:text-[#B91C1C]"
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </div>
                )}
              </article>
            );
          })
        )}
      </div>
    </div>
  );
}
