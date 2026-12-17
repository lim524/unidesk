"use client";

import { useMemo, useRef, useState } from "react";
import dayjs from "dayjs";
import "dayjs/locale/ko";
import { AnimatePresence, motion } from "framer-motion";
import {
  ArrowUpRight,
  Check,
  ChevronLeft,
  ChevronRight,
  Pencil,
  Pin,
  Plus,
  Sparkles,
  Trash2,
} from "lucide-react";
import { useAuth } from "@/core/auth/AuthProvider";
import { useUnidesk } from "@/core/store/UnideskStoreProvider";
import { todayIso } from "@/core/data/seed-data";
import { ScrambleText } from "@/components/motion/MathiPrimitives";
import type { WorkspaceMemo } from "@/core/types";

dayjs.locale("ko");

const WEEKDAYS = ["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"];

function getMemoDate(m: WorkspaceMemo): string {
  if (m.dueDate && /^\d{4}-\d{2}-\d{2}$/.test(m.dueDate)) return m.dueDate;
  if (m.createdAt && /^\d{4}-\d{2}-\d{2}/.test(m.createdAt)) return m.createdAt.slice(0, 10);
  return todayIso();
}

export default function MemoCalendarPage() {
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

  const today = todayIso();
  const memos = state.memos || [];

  const [selectedDate, setSelectedDate] = useState<string>(today);
  const [viewMonth, setViewMonth] = useState<string>(dayjs(today).format("YYYY-MM"));
  const [monthDir, setMonthDir] = useState<1 | -1>(1);

  // Composer state for selectedDate
  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const [pinned, setPinned] = useState(false);
  const [showDetail, setShowDetail] = useState(false);
  const titleInputRef = useRef<HTMLInputElement>(null);

  // Inline edit state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [editContent, setEditContent] = useState("");
  const [editDate, setEditDate] = useState("");

  // Group memos by YYYY-MM-DD
  const memosByDate = useMemo(() => {
    const map = new Map<string, WorkspaceMemo[]>();
    for (const m of memos) {
      const d = getMemoDate(m);
      const list = map.get(d) ?? [];
      list.push(m);
      map.set(d, list);
    }
    for (const [k, list] of map.entries()) {
      list.sort((a, b) => {
        if (a.done !== b.done) return a.done ? 1 : -1;
        if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
        return b.updatedAt.localeCompare(a.updatedAt);
      });
      map.set(k, list);
    }
    return map;
  }, [memos]);

  // 42-cell (6 rows × 7 cols) calendar matrix for viewMonth
  const calendarDays = useMemo(() => {
    const first = dayjs(`${viewMonth}-01`);
    const startOffset = first.day(); // 0 (Sun) .. 6 (Sat)
    const gridStart = first.subtract(startOffset, "day");
    return Array.from({ length: 42 }, (_, idx) => {
      const d = gridStart.add(idx, "day");
      const iso = d.format("YYYY-MM-DD");
      return {
        iso,
        dayNum: d.date(),
        inCurrentMonth: d.format("YYYY-MM") === viewMonth,
        isToday: iso === today,
        isSunday: idx % 7 === 0,
        isSaturday: idx % 7 === 6,
      };
    });
  }, [viewMonth, today]);

  const selectedDayMemos = useMemo(
    () => memosByDate.get(selectedDate) ?? [],
    [memosByDate, selectedDate]
  );

  const upcomingOrPinned = useMemo(() => {
    return memos
      .filter(m => !m.done && (m.pinned || getMemoDate(m) >= today))
      .sort((a, b) => {
        if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
        return getMemoDate(a).localeCompare(getMemoDate(b));
      })
      .slice(0, 6);
  }, [memos, today]);

  const monthMemoCount = useMemo(() => {
    let total = 0;
    let open = 0;
    for (const m of memos) {
      if (getMemoDate(m).startsWith(viewMonth)) {
        total++;
        if (!m.done) open++;
      }
    }
    return { total, open };
  }, [memos, viewMonth]);

  function shiftMonth(delta: -1 | 1) {
    setMonthDir(delta);
    setViewMonth(prev => dayjs(`${prev}-01`).add(delta, "month").format("YYYY-MM"));
  }

  function jumpToDate(iso: string) {
    const nextMonth = iso.slice(0, 7);
    if (nextMonth !== viewMonth) {
      setMonthDir(nextMonth > viewMonth ? 1 : -1);
      setViewMonth(nextMonth);
    }
    setSelectedDate(iso);
  }

  function handleAdd(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim()) return;
    addMemoDirect({
      category: "todo",
      title: title.trim(),
      content: content.trim(),
      dueDate: selectedDate,
      done: false,
      pinned,
      authorName: profile?.displayName || state.settings.directorName || "선생님",
    });
    setTitle("");
    setContent("");
    setPinned(false);
    setShowDetail(false);
  }

  function startEdit(m: WorkspaceMemo) {
    setEditingId(m.id);
    setEditTitle(m.title);
    setEditContent(m.content);
    setEditDate(getMemoDate(m));
  }

  function saveEdit(id: string) {
    if (!editTitle.trim()) return;
    updateMemoDirect(id, {
      title: editTitle.trim(),
      content: editContent.trim(),
      dueDate: editDate || selectedDate,
    });
    if (editDate && editDate !== selectedDate) {
      jumpToDate(editDate);
    }
    setEditingId(null);
  }

  async function askAiBriefing() {
    setCopilotOpen(true);
    await sendCopilotPrompt(
      `달력 메모(${dayjs(selectedDate).format("M월 D일")} 및 다가오는 일정 포함)를 확인해서 오늘 꼭 챙겨야 할 일과 인수인계 핵심을 브리핑해줘.`
    );
  }

  async function askAiExecuteMemo(m: WorkspaceMemo) {
    setCopilotOpen(true);
    await sendCopilotPrompt(
      `${getMemoDate(m)} 메모 "${m.title}"${m.content ? ` (상세: ${m.content})` : ""} 내용을 바탕으로 지금 바로 처리하거나 준비할 수 있는 작업을 진행해 줘.`
    );
  }

  const selectedDayObj = dayjs(selectedDate);
  const viewMonthObj = dayjs(`${viewMonth}-01`);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col justify-between gap-4 border-b border-[#E8E8E8] pb-5 sm:flex-row sm:items-end">
        <div>
          <div className="flex items-center gap-2 font-mono-tabular text-[11px] text-[#757575]">
            <span className="inline-block h-1.5 w-1.5 bg-accent" />
            05 — <ScrambleText text="CALENDAR MEMO" />
            <span className="ml-2 font-semibold text-accent">● AI CO-PILOT SYNCED</span>
          </div>
          <h1 className="mt-2 text-2xl font-semibold tracking-[-0.03em] text-black">
            일정 · 인수인계 캘린더 메모
          </h1>
          <p className="mt-1 text-xs text-[#757575]">
            날짜를 선택해 할 일·인수인계·계획을 자유롭게 기록하세요. AI 코파일럿이 달력 메모를 실시간으로 인지합니다.
          </p>
        </div>

        <button
          type="button"
          disabled={copilotBusy}
          onClick={() => void askAiBriefing()}
          className="inline-flex shrink-0 items-center gap-1.5 bg-black px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-accent-hover hover:text-accent-hover-fg disabled:opacity-40"
        >
          <Sparkles size={13} /> AI 일정 브리핑
        </button>
      </div>

      {/* Main Split: Animated Month Calendar (Left) + Selected Day Panel (Right) */}
      <div className="grid items-start gap-6 lg:grid-cols-12">
        {/* LEFT: Animated Calendar */}
        <section className="border border-[#E8E8E8] bg-white lg:col-span-7 xl:col-span-8">
          {/* Month Navigation Toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E8E8E8] px-5 py-4">
            <div className="flex items-baseline gap-3">
              <div className="overflow-hidden">
                <AnimatePresence mode="wait" initial={false}>
                  <motion.div
                    key={viewMonth}
                    initial={{ opacity: 0, y: monthDir > 0 ? 12 : -12 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: monthDir > 0 ? -12 : 12 }}
                    transition={{ duration: 0.24, ease: [0.19, 1, 0.22, 1] }}
                    className="flex items-baseline gap-2.5"
                  >
                    <span className="font-mono-tabular text-2xl font-semibold tracking-[-0.04em] text-black">
                      {viewMonthObj.format("YYYY.MM")}
                    </span>
                    <span className="text-xs font-medium text-[#757575]">
                      {viewMonthObj.format("M월")}
                    </span>
                  </motion.div>
                </AnimatePresence>
              </div>
              <span className="font-mono-tabular text-[10px] text-[#A9A9A9]">
                · 미완료 {monthMemoCount.open} / 전체 {monthMemoCount.total}
              </span>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => jumpToDate(today)}
                className="border border-[#D1D1D1] bg-white px-2.5 py-1 font-mono-tabular text-[10px] font-medium text-black transition-colors hover:border-black"
              >
                TODAY
              </button>
              <button
                type="button"
                onClick={() => shiftMonth(-1)}
                aria-label="이전 달"
                className="border border-[#E8E8E8] bg-white p-1.5 text-black transition-colors hover:border-black"
              >
                <ChevronLeft size={14} />
              </button>
              <button
                type="button"
                onClick={() => shiftMonth(1)}
                aria-label="다음 달"
                className="border border-[#E8E8E8] bg-white p-1.5 text-black transition-colors hover:border-black"
              >
                <ChevronRight size={14} />
              </button>
            </div>
          </div>

          {/* Weekday Strip */}
          <div className="grid grid-cols-7 border-b border-[#E8E8E8] bg-[#FAFAFA]">
            {WEEKDAYS.map((day, idx) => (
              <div
                key={day}
                className={`py-2.5 text-center font-mono-tabular text-[10px] font-medium ${
                  idx === 0 ? "text-[#B91C1C]/70" : idx === 6 ? "text-[#555555]" : "text-[#A9A9A9]"
                }`}
              >
                {day}
              </div>
            ))}
          </div>

          {/* Animated 7x6 Month Grid */}
          <div className="overflow-hidden">
            <AnimatePresence mode="wait" initial={false}>
              <motion.div
                key={viewMonth}
                initial={{ opacity: 0, x: monthDir * 24 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: monthDir * -24 }}
                transition={{ duration: 0.28, ease: [0.19, 1, 0.22, 1] }}
                className="grid grid-cols-7"
              >
                {calendarDays.map(cell => {
                  const dayMemos = memosByDate.get(cell.iso) ?? [];
                  const openCount = dayMemos.filter(m => !m.done).length;
                  const isSelected = cell.iso === selectedDate;

                  return (
                    <button
                      key={cell.iso}
                      type="button"
                      onClick={() => {
                        setSelectedDate(cell.iso);
                        if (!cell.inCurrentMonth) {
                          jumpToDate(cell.iso);
                        }
                      }}
                      onDoubleClick={() => {
                        setSelectedDate(cell.iso);
                        setTimeout(() => titleInputRef.current?.focus(), 40);
                      }}
                      className={`group relative flex min-h-[92px] flex-col items-start justify-start border-r border-b border-[#E8E8E8] p-2 text-left transition-colors sm:min-h-[104px] ${
                        cell.inCurrentMonth ? "bg-white hover:bg-[#FAFAFA]" : "bg-[#FAFAFA]/60 text-[#B8B8B8]"
                      }`}
                    >
                      {/* Smooth Shared-Layout Selected Frame */}
                      {isSelected && (
                        <motion.span
                          layoutId="calendar-selected-day"
                          transition={{ type: "spring", stiffness: 440, damping: 34 }}
                          className="pointer-events-none absolute inset-0 z-10 border-2 border-accent bg-accent/[0.04]"
                        />
                      )}

                      {/* Top row: Day number + Today pill */}
                      <div className="relative z-20 flex w-full items-center justify-between">
                        <span
                          className={`inline-flex h-6 w-6 items-center justify-center font-mono-tabular text-[11px] font-medium ${
                            cell.isToday
                              ? "bg-accent font-semibold text-accent-fg"
                              : isSelected
                                ? "font-bold text-black"
                                : cell.inCurrentMonth
                                  ? cell.isSunday
                                    ? "text-[#B91C1C]"
                                    : "text-black"
                                  : "text-[#B8B8B8]"
                          }`}
                        >
                          {cell.dayNum}
                        </span>

                        {openCount > 0 && (
                          <span className="font-mono-tabular text-[9px] font-semibold text-accent">
                            {openCount}
                          </span>
                        )}
                      </div>

                      {/* Compact Memo Preview Pills inside Day Cell */}
                      {dayMemos.length > 0 && (
                        <div className="relative z-20 mt-1.5 w-full space-y-1">
                          {dayMemos.slice(0, 2).map(m => (
                            <div
                              key={m.id}
                              className={`truncate px-1 py-0.5 text-[10px] leading-tight ${
                                m.done
                                  ? "text-[#A9A9A9] line-through"
                                  : m.pinned
                                    ? "border-l-2 border-accent bg-[#FAFAFA] font-medium text-black"
                                    : "bg-[#F5F5F5] text-[#222222]"
                              }`}
                            >
                              {m.title}
                            </div>
                          ))}
                          {dayMemos.length > 2 && (
                            <div className="px-1 font-mono-tabular text-[9px] text-[#757575]">
                              +{dayMemos.length - 2} more
                            </div>
                          )}
                        </div>
                      )}
                    </button>
                  );
                })}
              </motion.div>
            </AnimatePresence>
          </div>
        </section>

        {/* RIGHT: Selected Date Memo Drawer */}
        <aside className="space-y-5 lg:sticky lg:top-4 lg:col-span-5 xl:col-span-4">
          <div className="border border-black bg-white p-5">
            {/* Selected Date Heading */}
            <AnimatePresence mode="wait" initial={false}>
              <motion.div
                key={selectedDate}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.2, ease: [0.19, 1, 0.22, 1] }}
                className="flex items-end justify-between border-b border-[#E8E8E8] pb-3.5"
              >
                <div>
                  <div className="flex items-center gap-2 font-mono-tabular text-[10px] text-[#757575]">
                    <span>{selectedDate}</span>
                    {selectedDate === today && (
                      <span className="bg-accent px-1.5 py-0.5 font-semibold text-accent-fg">TODAY</span>
                    )}
                  </div>
                  <h2 className="mt-1 text-lg font-semibold tracking-[-0.02em] text-black">
                    {selectedDayObj.format("M월 D일 (ddd)")}
                  </h2>
                </div>
                <span className="font-mono-tabular text-[11px] text-[#757575]">
                  {selectedDayMemos.length} MEMO{selectedDayMemos.length === 1 ? "" : "S"}
                </span>
              </motion.div>
            </AnimatePresence>

            {/* Quick Add Form for Selected Date */}
            <form onSubmit={handleAdd} className="mt-4 space-y-2.5">
              <div className="flex items-center gap-2 border-b border-black pb-2">
                <input
                  ref={titleInputRef}
                  type="text"
                  value={title}
                  onChange={e => setTitle(e.target.value)}
                  maxLength={140}
                  placeholder={`${selectedDayObj.format("M/D")} 메모·할 일·인수인계 추가…`}
                  className="flex-1 bg-transparent py-0.5 text-xs text-black placeholder:text-[#A9A9A9] focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={!title.trim()}
                  className="inline-flex items-center gap-1 bg-black px-3 py-1.5 font-mono-tabular text-[10px] font-medium text-white transition-colors hover:bg-accent-hover hover:text-accent-hover-fg disabled:opacity-30"
                >
                  <Plus size={11} /> ADD
                </button>
              </div>

              <div className="flex items-center justify-between font-mono-tabular text-[10px] text-[#757575]">
                <button
                  type="button"
                  onClick={() => setShowDetail(v => !v)}
                  className="underline underline-offset-2 hover:text-black"
                >
                  {showDetail ? "상세 메모 접기" : "+ 상세 메모 추가"}
                </button>
                <button
                  type="button"
                  onClick={() => setPinned(v => !v)}
                  className={`inline-flex items-center gap-1 transition-colors ${
                    pinned ? "font-semibold text-accent" : "hover:text-black"
                  }`}
                >
                  <Pin size={10} /> {pinned ? "중요 고정됨" : "중요 고정"}
                </button>
              </div>

              <AnimatePresence>
                {showDetail && (
                  <motion.div
                    initial={{ opacity: 0, height: 0 }}
                    animate={{ opacity: 1, height: "auto" }}
                    exit={{ opacity: 0, height: 0 }}
                    className="overflow-hidden"
                  >
                    <textarea
                      rows={3}
                      value={content}
                      onChange={e => setContent(e.target.value)}
                      maxLength={2000}
                      placeholder="인수인계 세부 내용이나 준비물, 학생 특이사항을 적어두세요. (AI도 함께 읽습니다)"
                      className="mt-1 w-full border border-[#E8E8E8] bg-[#FAFAFA] p-2.5 text-xs leading-relaxed text-black placeholder:text-[#A9A9A9] focus:border-black focus:bg-white focus:outline-none"
                    />
                  </motion.div>
                )}
              </AnimatePresence>
            </form>

            {/* Selected Day Memo List */}
            <div className="mt-5 space-y-2">
              <AnimatePresence mode="popLayout">
                {selectedDayMemos.length === 0 ? (
                  <motion.p
                    key="empty"
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    className="py-8 text-center text-xs text-[#A9A9A9]"
                  >
                    이 날짜에 등록된 메모가 없습니다.
                    <br />위 입력창이나 AI 코파일럿으로 바로 추가해 보세요.
                  </motion.p>
                ) : (
                  selectedDayMemos.map(m => {
                    const isEditing = editingId === m.id;
                    return (
                      <motion.article
                        key={m.id}
                        layout
                        initial={{ opacity: 0, y: 10 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, scale: 0.96 }}
                        transition={{ duration: 0.22, ease: [0.19, 1, 0.22, 1] }}
                        className={`border p-3 transition-colors ${
                          m.done
                            ? "border-[#E8E8E8] bg-[#FAFAFA] opacity-60"
                            : m.pinned
                              ? "border-accent bg-[#FAFAFA]/60"
                              : "border-[#E8E8E8] bg-white"
                        }`}
                      >
                        {isEditing ? (
                          <div className="space-y-2.5">
                            <input
                              type="date"
                              value={editDate}
                              onChange={e => setEditDate(e.target.value)}
                              className="border-b border-[#D1D1D1] py-0.5 font-mono-tabular text-[11px]"
                            />
                            <input
                              value={editTitle}
                              onChange={e => setEditTitle(e.target.value)}
                              className="w-full border-b border-black py-1 text-xs font-semibold text-black focus:outline-none"
                            />
                            <textarea
                              rows={3}
                              value={editContent}
                              onChange={e => setEditContent(e.target.value)}
                              placeholder="상세 내용"
                              className="w-full border border-[#E8E8E8] bg-[#FAFAFA] p-2 text-xs focus:border-black focus:outline-none"
                            />
                            <div className="flex justify-end gap-2">
                              <button
                                type="button"
                                onClick={() => setEditingId(null)}
                                className="border border-[#D1D1D1] px-2.5 py-1 text-[11px] text-[#757575]"
                              >
                                취소
                              </button>
                              <button
                                type="button"
                                onClick={() => saveEdit(m.id)}
                                className="bg-black px-3 py-1 text-[11px] font-medium text-white hover:bg-accent-hover hover:text-accent-hover-fg"
                              >
                                저장
                              </button>
                            </div>
                          </div>
                        ) : (
                          <div className="space-y-2">
                            <div className="flex items-start justify-between gap-2">
                              <div className="flex min-w-0 flex-1 items-start gap-2.5">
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
                                  {m.done && <Check size={10} strokeWidth={3} />}
                                </button>
                                <div className="min-w-0 flex-1">
                                  <div
                                    className={`text-xs font-medium leading-snug text-black ${
                                      m.done ? "text-[#757575] line-through" : ""
                                    }`}
                                  >
                                    {m.title}
                                  </div>
                                  {m.content && (
                                    <p className="mt-1 whitespace-pre-wrap text-[11px] leading-relaxed text-[#757575]">
                                      {m.content}
                                    </p>
                                  )}
                                </div>
                              </div>
                            </div>

                            <div className="flex items-center justify-between border-t border-[#F0F0F0] pt-2">
                              <span className="font-mono-tabular text-[9px] text-[#A9A9A9]">
                                {m.pinned ? "PINNED · " : ""}
                                {m.authorName || "선생님"}
                              </span>
                              <div className="flex items-center gap-1.5">
                                {!m.done && (
                                  <button
                                    type="button"
                                    disabled={copilotBusy}
                                    onClick={() => void askAiExecuteMemo(m)}
                                    className="inline-flex items-center gap-0.5 border border-[#E8E8E8] bg-white px-2 py-0.5 font-mono-tabular text-[9px] text-black hover:border-accent hover:text-accent disabled:opacity-40"
                                  >
                                    AI 실행 <ArrowUpRight size={9} />
                                  </button>
                                )}
                                <button
                                  type="button"
                                  aria-label="고정 전환"
                                  onClick={() => updateMemoDirect(m.id, { pinned: !m.pinned })}
                                  className={`p-1 ${m.pinned ? "text-accent" : "text-[#A9A9A9] hover:text-black"}`}
                                >
                                  <Pin size={11} />
                                </button>
                                <button
                                  type="button"
                                  aria-label="수정"
                                  onClick={() => startEdit(m)}
                                  className="p-1 text-[#A9A9A9] hover:text-black"
                                >
                                  <Pencil size={11} />
                                </button>
                                <button
                                  type="button"
                                  aria-label="삭제"
                                  onClick={() => deleteMemoDirect(m.id)}
                                  className="p-1 text-[#A9A9A9] hover:text-[#B91C1C]"
                                >
                                  <Trash2 size={11} />
                                </button>
                              </div>
                            </div>
                          </div>
                        )}
                      </motion.article>
                    );
                  })
                )}
              </AnimatePresence>
            </div>
          </div>

          {/* Upcoming & Pinned Overview */}
          <div className="border border-[#E8E8E8] bg-[#FAFAFA] p-4">
            <div className="flex items-center justify-between border-b border-[#E8E8E8] pb-2.5 font-mono-tabular text-[10px]">
              <span className="font-semibold text-black">UPCOMING &amp; PINNED</span>
              <span className="text-[#A9A9A9]">{upcomingOrPinned.length} ITEMS</span>
            </div>
            {upcomingOrPinned.length === 0 ? (
              <p className="py-4 text-center text-[11px] text-[#A9A9A9]">
                예정된 메모가 없습니다. 달력 날짜를 클릭해 추가해 보세요.
              </p>
            ) : (
              <div className="mt-1 divide-y divide-[#E8E8E8]">
                {upcomingOrPinned.map(m => {
                  const d = getMemoDate(m);
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => jumpToDate(d)}
                      className="flex w-full items-center justify-between gap-2 py-2.5 text-left text-xs transition-colors hover:text-accent"
                    >
                      <span className="flex min-w-0 items-center gap-1.5">
                        {m.pinned && <Pin size={10} className="shrink-0 text-accent" />}
                        <span className="truncate text-black">{m.title}</span>
                      </span>
                      <span className="shrink-0 font-mono-tabular text-[10px] text-[#757575]">
                        {dayjs(d).format("MM/DD")}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}
