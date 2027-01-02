"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { motion, AnimatePresence } from "framer-motion";
import { ArrowUpRight, Camera, Check, ChevronDown, Copy, Plus, SlidersHorizontal, Trash2 } from "lucide-react";
import { useUnidesk } from "@/core/store/UnideskStoreProvider";
import { todayIso } from "@/core/data/seed-data";
import {
  BUILT_IN_BLOCK_MAP,
  getEnabledBuiltInBlocks,
  getEnabledCustomBlocks,
  isBlockEnabled,
  normalizeBlockConfig,
} from "@/core/blocks/academy-blocks";
import {
  computeBooksProgressPct,
  getTextbookPct,
  resolveRecordTextbooks,
  TEXTBOOK_ROLES,
} from "@/core/utils/textbooks";
import { ScrambleText } from "@/components/motion/MathiPrimitives";
import { LearningBlocksModal } from "@/components/students/LearningBlocksModal";
import { GradedWorkbookModal } from "@/components/students/GradedWorkbookModal";
import { MobileStudentsView } from "@/components/mobile/MobileStudentsView";
import { useIsMobile } from "@/core/hooks/useIsMobile";
import type {
  AttendanceStatus,
  AttitudeStatus,
  HomeworkStatus,
  TextbookProgress,
  VocabStatus,
} from "@/core/types";

const ATT_CYCLE: AttendanceStatus[] = ["", "출석", "지각", "결석", "조퇴"];
const HW_CYCLE: HomeworkStatus[] = ["", "O", "△", "X"];
const ATTITUDE_CYCLE: AttitudeStatus[] = ["", "상", "중", "하"];
const VOCAB_CYCLE: VocabStatus[] = ["", "통과", "재시", "미응시"];

export default function UnifiedStudentsPage() {
  const isMobile = useIsMobile();
  if (isMobile) return <MobileStudentsView />;
  return <DesktopStudentsPage />;
}

function DesktopStudentsPage() {
  const {
    state,
    hydrated,
    upsertDailyDirect,
    addClassDirect,
    addStudentDirect,
    sendCopilotPrompt,
    copilotBusy,
    setCopilotOpen,
    pushCopilotGuideOnce,
  } = useUnidesk();

  const [selectedClassId, setSelectedClassId] = useState<string>("all");
  const [search, setSearch] = useState("");
  const [expandedStudentId, setExpandedStudentId] = useState<string | null>(null);
  const [aiLine, setAiLine] = useState("");
  const [showAddModal, setShowAddModal] = useState<"class" | "student" | null>(null);
  const [showBlocksModal, setShowBlocksModal] = useState(false);
  const [showGradeModal, setShowGradeModal] = useState(false);
  const [newClassName, setNewClassName] = useState("");
  const [newStuName, setNewStuName] = useState("");
  const [newStuGrade, setNewStuGrade] = useState("고1");
  const [newStuSchool, setNewStuSchool] = useState("");
  const [newStuClassId, setNewStuClassId] = useState(state.classes[0]?.id || "");
  const [inlineNotice, setInlineNotice] = useState("");

  // When there are no classes or no students yet, automatically open AI Copilot with onboarding guidance
  useEffect(() => {
    if (!hydrated) return;
    if (state.classes.length === 0 || state.students.length === 0) {
      setCopilotOpen(true);
      pushCopilotGuideOnce(
        "guide-empty-roster",
        "아직 등록된 **학생이나 반**이 없습니다! 하나하나 입력하지 마시고, 아래 **클립(📎) 버튼**이나 **이 채팅창에 파일을 바로 끌어다 놓으세요**.\n\n**한 번에 등록 가능한 파일:**\n• **엑셀(`.xlsx`/`.xls`) · CSV** — 반·학생·학교·연락처 자동 인식\n• **한글(`.hwpx`) · 워드(`.docx`)** — 문서 속 명단표 즉시 추출\n• **PDF · 출석부/카톡 사진(`.jpg`/`.png`/`.heic`)** — AI 자동 판독\n• **카톡·메모 붙여넣기** — 예: *\"고1 심화 A반: 홍길동(세화고), 김영희(반포고)\"*"
      );
    }
  }, [hydrated, state.classes.length, state.students.length, setCopilotOpen, pushCopilotGuideOnce]);

  const today = todayIso();

  const recordMap = useMemo(
    () => new Map(state.dailyRecords.filter(r => r.date === today).map(r => [r.studentId, r])),
    [state.dailyRecords, today]
  );

  const classMap = useMemo(
    () => new Map(state.classes.map(c => [c.id, c.name])),
    [state.classes]
  );

  const filteredStudents = useMemo(() => {
    return state.students.filter(s => {
      if (selectedClassId !== "all" && s.classId !== selectedClassId) return false;
      if (search.trim()) {
        const q = search.trim();
        return s.name.includes(q) || s.schoolName.includes(q) || s.grade.includes(q);
      }
      return true;
    });
  }, [state.students, selectedClassId, search]);

  function cycleAttendance(studentId: string, current: AttendanceStatus) {
    const next = ATT_CYCLE[(ATT_CYCLE.indexOf(current) + 1) % ATT_CYCLE.length];
    upsertDailyDirect(studentId, { attendance: next });
  }

  function cycleHomework(studentId: string, current: HomeworkStatus) {
    const next = HW_CYCLE[(HW_CYCLE.indexOf(current) + 1) % HW_CYCLE.length];
    upsertDailyDirect(studentId, { homework: next });
  }

  function cycleAttitude(studentId: string, current: AttitudeStatus) {
    const next = ATTITUDE_CYCLE[(ATTITUDE_CYCLE.indexOf(current) + 1) % ATTITUDE_CYCLE.length];
    upsertDailyDirect(studentId, { attitude: next });
  }

  function cycleVocab(studentId: string, current: VocabStatus) {
    const next = VOCAB_CYCLE[(VOCAB_CYCLE.indexOf(current) + 1) % VOCAB_CYCLE.length];
    upsertDailyDirect(studentId, { vocabStatus: next });
  }

  const blockConfig = useMemo(
    () => normalizeBlockConfig(state.settings.blockConfig),
    [state.settings.blockConfig]
  );
  const enabledBuiltIn = useMemo(() => getEnabledBuiltInBlocks(blockConfig), [blockConfig]);
  const enabledCustom = useMemo(() => getEnabledCustomBlocks(blockConfig), [blockConfig]);
  const totalColCount = 2 + enabledBuiltIn.length + enabledCustom.length;
  const wrongClinicEnabled = isBlockEnabled(blockConfig, "wrong_clinic");
  const progressEnabled = isBlockEnabled(blockConfig, "progress");
  const commentEnabled = isBlockEnabled(blockConfig, "comment");
  const examEnabled = isBlockEnabled(blockConfig, "exam");

  async function handleAiBatch(e: React.FormEvent) {
    e.preventDefault();
    if (!aiLine.trim() || copilotBusy) return;
    setCopilotOpen(true);
    const text = aiLine;
    setAiLine("");
    await sendCopilotPrompt(text);
  }

  function handleAddClass(e: React.FormEvent) {
    e.preventDefault();
    if (!newClassName.trim()) return;
    addClassDirect(newClassName.trim());
    setNewClassName("");
    setShowAddModal(null);
  }

  function handleAddStudent(e: React.FormEvent) {
    e.preventDefault();
    if (!newStuName.trim()) return;
    addStudentDirect({
      classId: newStuClassId || state.classes[0]?.id || "",
      name: newStuName.trim(),
      grade: newStuGrade,
      schoolName: newStuSchool.trim(),
      parentKakaoName: `${newStuName.trim()} 어머님`,
      parentPhone: "",
      tags: [],
      aiMemo: "",
    });
    setNewStuName("");
    setNewStuSchool("");
    setShowAddModal(null);
  }

  return (
    <div className="space-y-7">
      {/* Header */}
      <div className="flex flex-col justify-between gap-4 border-b border-[#E8E8E8] pb-6 sm:flex-row sm:items-end">
        <div>
          <div className="flex items-center gap-2 font-mono-tabular text-[11px] text-[#757575]">
            <span className="inline-block h-1.5 w-1.5 bg-accent" />
            02 — <ScrambleText text="UNIFIED STUDENT SHEET" />
          </div>
          <h1 className="mt-2 text-2xl font-semibold tracking-[-0.03em] text-black">
            학생 · 수업 통합 시트
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-3 text-xs">
          <button
            type="button"
            onClick={() => setShowGradeModal(true)}
            className="inline-flex items-center gap-1.5 border border-black bg-white px-3 py-1.5 font-medium text-black transition-colors hover:bg-black hover:text-white"
          >
            <Camera size={12} /> 채점 사진 · 성적 일괄
          </button>
          <button
            type="button"
            onClick={() => setShowBlocksModal(true)}
            className="inline-flex items-center gap-1 text-[#757575] transition-colors hover:text-black"
          >
            <SlidersHorizontal size={12} /> 블록 구성
          </button>
          <button
            type="button"
            onClick={() => setShowAddModal(v => (v === "class" ? null : "class"))}
            className="text-[#757575] transition-colors hover:text-black"
          >
            Class +
          </button>
          <button
            type="button"
            onClick={() => setShowAddModal(v => (v === "student" ? null : "student"))}
            className="bg-black px-3.5 py-2 font-medium text-white transition-colors hover:bg-accent-hover hover:text-accent-hover-fg"
          >
            Student +
          </button>
        </div>
      </div>

      {/* Inline Add Drawer */}
      <AnimatePresence>
        {showAddModal && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={{ opacity: 0, height: 0 }}
            className="overflow-hidden border border-[#E8E8E8] bg-[#FAFAFA] p-5"
          >
            {showAddModal === "class" ? (
              <form onSubmit={handleAddClass} className="flex flex-wrap items-center gap-4">
                <input
                  type="text"
                  value={newClassName}
                  onChange={e => setNewClassName(e.target.value)}
                  placeholder="새 반 이름 (예: 예비고1 선행반)"
                  className="flex-1 border-b border-black bg-transparent py-1.5 text-xs focus:outline-none"
                />
                <button
                  type="submit"
                  className="bg-black px-4 py-1.5 text-xs font-medium text-white hover:bg-accent-hover hover:text-accent-hover-fg"
                >
                  생성
                </button>
              </form>
            ) : (
              <form onSubmit={handleAddStudent} className="grid gap-4 sm:grid-cols-5">
                <select
                  value={newStuClassId || state.classes[0]?.id || ""}
                  onChange={e => setNewStuClassId(e.target.value)}
                  className="border-b border-[#D1D1D1] bg-transparent py-1.5 text-xs focus:border-black focus:outline-none"
                >
                  {state.classes.length === 0 ? (
                    <option value="">기본 반 (자동 생성)</option>
                  ) : (
                    state.classes.map(c => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))
                  )}
                </select>
                <input
                  type="text"
                  value={newStuName}
                  onChange={e => setNewStuName(e.target.value)}
                  placeholder="학생 이름"
                  className="border-b border-[#D1D1D1] bg-transparent py-1.5 text-xs focus:border-black focus:outline-none"
                />
                <select
                  value={newStuGrade}
                  onChange={e => setNewStuGrade(e.target.value)}
                  className="border-b border-[#D1D1D1] bg-transparent py-1.5 text-xs focus:border-black focus:outline-none"
                >
                  <optgroup label="초등학교">
                    {["초1", "초2", "초3", "초4", "초5", "초6"].map(g => (
                      <option key={g} value={g}>
                        {g}
                      </option>
                    ))}
                  </optgroup>
                  <optgroup label="중학교">
                    {["중1", "중2", "중3"].map(g => (
                      <option key={g} value={g}>
                        {g}
                      </option>
                    ))}
                  </optgroup>
                  <optgroup label="고등학교">
                    {["고1", "고2", "고3"].map(g => (
                      <option key={g} value={g}>
                        {g}
                      </option>
                    ))}
                  </optgroup>
                </select>
                <input
                  type="text"
                  value={newStuSchool}
                  onChange={e => setNewStuSchool(e.target.value)}
                  placeholder="학교명 (선택)"
                  className="border-b border-[#D1D1D1] bg-transparent py-1.5 text-xs focus:border-black focus:outline-none"
                />
                <button
                  type="submit"
                  className="bg-black px-4 py-1.5 text-xs font-medium text-white hover:bg-accent-hover hover:text-accent-hover-fg"
                >
                  등록
                </button>
              </form>
            )}
          </motion.div>
        )}
      </AnimatePresence>

      {/* 1-Line AI Natural Language Batch Input */}
      {inlineNotice && (
        <div className="flex items-center justify-between border-l-2 border-accent bg-[#FAFAFA] px-3.5 py-2 text-xs text-black">
          <span>{inlineNotice}</span>
          <button
            type="button"
            onClick={() => setInlineNotice("")}
            className="font-mono-tabular text-[10px] text-[#757575] hover:text-black"
          >
            닫기
          </button>
        </div>
      )}
      <form
        onSubmit={handleAiBatch}
        className="flex items-center gap-3 border-b border-black pb-2.5"
      >
        <span className="font-mono-tabular text-[11px] font-semibold text-accent">BATCH AI &gt;</span>
        <input
          type="text"
          value={aiLine}
          onChange={e => setAiLine(e.target.value)}
          placeholder='예) "고1 심화 A반 전원 출석, 쎈 p.78 진도 완료" 또는 "박도윤 오답 완료, 테스트 86점"'
          className="flex-1 bg-transparent text-xs text-black placeholder:text-[#A9A9A9] focus:outline-none"
        />
        <button
          type="submit"
          disabled={copilotBusy || !aiLine.trim()}
          className="bg-black px-3.5 py-1.5 font-mono-tabular text-[10px] font-medium text-white transition-colors hover:bg-accent-hover hover:text-accent-hover-fg disabled:opacity-25"
        >
          APPLY
        </button>
      </form>

      {/* Inline Typographic Filter (Mathi style, no pill outlines) + Minimal Search */}
      <div className="flex flex-wrap items-center justify-between gap-4 text-xs">
        <div className="flex flex-wrap items-center gap-5">
          <button
            type="button"
            onClick={() => setSelectedClassId("all")}
            className={`transition-colors ${
              selectedClassId === "all"
                ? "font-semibold text-accent"
                : "text-[#A0A0A0] hover:text-black"
            }`}
          >
            All ({state.students.length})
          </button>
          {state.classes.map(cls => {
            const cnt = state.students.filter(s => s.classId === cls.id).length;
            const active = selectedClassId === cls.id;
            return (
              <button
                key={cls.id}
                type="button"
                onClick={() => setSelectedClassId(cls.id)}
                className={`transition-colors ${
                  active ? "font-semibold text-accent" : "text-[#A0A0A0] hover:text-black"
                }`}
              >
                {cls.name} ({cnt})
              </button>
            );
          })}
        </div>

        <input
          type="text"
          value={search}
          onChange={e => setSearch(e.target.value)}
          placeholder="Search student / school…"
          className="w-48 border-b border-[#E8E8E8] bg-transparent py-1 text-xs text-black placeholder:text-[#A9A9A9] focus:border-black focus:outline-none"
        />
      </div>

      {/* Hairline Unified Student Table (Columns dynamically follow Academy Block Config) */}
      <div className="overflow-x-auto border-t border-[#E8E8E8]">
        <table className="w-full min-w-[680px] border-collapse text-left text-xs">
          <thead>
            <tr className="border-b border-[#E8E8E8] font-mono-tabular text-[10px] tracking-[0.06em] text-[#A9A9A9] uppercase">
              <th className="py-3 pr-3">Student</th>
              {enabledBuiltIn.map(b => {
                const meta = BUILT_IN_BLOCK_MAP[b.id];
                const centered =
                  b.id === "attendance" ||
                  b.id === "homework" ||
                  b.id === "attitude" ||
                  b.id === "vocab";
                return (
                  <th
                    key={b.id}
                    className={`px-3 py-3 ${centered ? "text-center" : ""}`}
                  >
                    {meta.shortLabel}
                  </th>
                );
              })}
              {enabledCustom.map(cb => (
                <th
                  key={cb.id}
                  className={`px-3 py-3 ${cb.type === "check" ? "text-center" : ""}`}
                >
                  {cb.label}
                </th>
              ))}
              <th className="py-3 pl-3 text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#E8E8E8]">
            {filteredStudents.length === 0 && (
              <tr>
                <td colSpan={totalColCount} className="py-14 text-center text-xs text-[#757575]">
                  등록된 학생이 없습니다. 우측 <strong className="text-black">AI 코파일럿</strong>에 엑셀·한글·워드·PDF·사진
                  파일을 올리거나 직접 등록해 주세요.
                </td>
              </tr>
            )}
            {filteredStudents.map((stu, idx) => {
              const rec = recordMap.get(stu.id);
              const att = rec?.attendance || "";
              const hw = rec?.homework || "";
              const attitude = rec?.attitude || "";
              const vocabStatus = rec?.vocabStatus || "";
              const latestExam = rec?.exams?.[rec.exams.length - 1];
              const books = resolveRecordTextbooks(rec);
              const editableBooks: TextbookProgress[] =
                books.length > 0
                  ? books
                  : [
                      {
                        id: "tb-1",
                        title: "",
                        role: "정규수업",
                        progressScope: "",
                        nextHomework: "",
                        completedPage: 0,
                        totalPages: 180,
                      },
                    ];
              const pct = computeBooksProgressPct(books);
              const isExpanded = expandedStudentId === stu.id;

              const updateStudentBooks = (nextBooks: TextbookProgress[]) => {
                upsertDailyDirect(stu.id, { textbooks: nextBooks });
              };

              const updateBookField = (bookId: string, patch: Partial<TextbookProgress>) => {
                const nextBooks = editableBooks.map(tb => (tb.id === bookId ? { ...tb, ...patch } : tb));
                updateStudentBooks(nextBooks);
              };

              const addBook = () => {
                const nextBooks: TextbookProgress[] = [
                  ...editableBooks,
                  {
                    id: `tb-${crypto.randomUUID().slice(0, 6)}`,
                    title: "",
                    role: editableBooks.length === 0 ? "정규수업" : "유형서",
                    progressScope: "",
                    nextHomework: "",
                    completedPage: 0,
                    totalPages: 180,
                  },
                ];
                updateStudentBooks(nextBooks);
              };

              const removeBook = (bookId: string) => {
                if (editableBooks.length <= 1) return;
                updateStudentBooks(editableBooks.filter(tb => tb.id !== bookId));
              };

              const applyBooksToClass = () => {
                const classmates = state.students.filter(s => s.classId === stu.classId && s.id !== stu.id);
                for (const mate of classmates) {
                  const mateRec = recordMap.get(mate.id);
                  const mateBooks = resolveRecordTextbooks(mateRec);
                  const synced: TextbookProgress[] = editableBooks.map((src, i) => {
                    const existing =
                      mateBooks.find(m => m.id === src.id || (src.title && m.title === src.title)) ||
                      mateBooks[i];
                    return {
                      id: existing?.id || `tb-${crypto.randomUUID().slice(0, 6)}`,
                      title: src.title,
                      role: src.role,
                      progressScope: src.progressScope || existing?.progressScope || "",
                      nextHomework: src.nextHomework || existing?.nextHomework || "",
                      completedPage: src.completedPage || existing?.completedPage || 0,
                      totalPages: src.totalPages || 180,
                    };
                  });
                  upsertDailyDirect(mate.id, { textbooks: synced });
                }
                setInlineNotice(
                  classmates.length > 0
                    ? `같은 반 ${classmates.length}명에게 교재 구성(${editableBooks.length}권)을 적용했습니다.`
                    : "같은 반에 다른 학생이 없습니다."
                );
              };

              return (
                <React.Fragment key={stu.id}>
                  <tr className="transition-colors hover:bg-[#FAFAFA]">
                    <td className="py-3.5 pr-3">
                      <button
                        type="button"
                        onClick={() => setExpandedStudentId(isExpanded ? null : stu.id)}
                        className="flex items-center gap-2.5 text-left"
                      >
                        <span className="font-mono-tabular text-[10px] text-[#A9A9A9]">
                          {String(idx + 1).padStart(2, "0")}
                        </span>
                        <ChevronDown
                          size={12}
                          className={`text-[#A9A9A9] transition-transform ${isExpanded ? "rotate-180 text-black" : ""}`}
                        />
                        <div>
                          <div className="font-medium text-black">
                            {stu.name}{" "}
                            <span className="text-[11px] font-normal text-[#757575]">
                              {stu.grade} {stu.schoolName}
                            </span>
                          </div>
                          <div className="text-[10px] text-[#A9A9A9]">{classMap.get(stu.classId)}</div>
                        </div>
                      </button>
                    </td>

                    {enabledBuiltIn.map(b => {
                      if (b.id === "attendance") {
                        return (
                          <td key={b.id} className="px-2.5 py-3 text-center sm:px-3 sm:py-3.5">
                            <button
                              type="button"
                              onClick={() => cycleAttendance(stu.id, att)}
                              className={`min-h-[34px] min-w-[54px] border px-2 py-1 text-[11px] font-medium transition-colors sm:min-h-0 sm:min-w-[46px] sm:py-0.5 ${
                                att === "출석"
                                  ? "border-black bg-black text-white"
                                  : att === "지각" || att === "결석"
                                    ? "border-accent text-accent"
                                    : att === "조퇴"
                                      ? "border-black text-black"
                                      : "border-[#E8E8E8] text-[#A9A9A9] hover:border-black"
                              }`}
                            >
                              {att || "—"}
                            </button>
                          </td>
                        );
                      }

                      if (b.id === "homework") {
                        return (
                          <td key={b.id} className="px-2.5 py-3 text-center sm:px-3 sm:py-3.5">
                            <button
                              type="button"
                              onClick={() => cycleHomework(stu.id, hw)}
                              className={`min-h-[34px] min-w-[38px] border py-1 font-mono-tabular text-[11px] font-semibold transition-colors sm:min-h-0 sm:w-8 sm:min-w-0 sm:py-0.5 ${
                                hw === "O"
                                  ? "border-black bg-black text-white"
                                  : hw === "△" || hw === "X"
                                    ? "border-accent text-accent"
                                    : "border-[#E8E8E8] text-[#A9A9A9] hover:border-black"
                              }`}
                            >
                              {hw || "—"}
                            </button>
                          </td>
                        );
                      }

                      if (b.id === "wrong_clinic") {
                        return (
                          <td key={b.id} className="px-3 py-3.5">
                            {rec && rec.totalWrong > 0 ? (
                              <div className="flex items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() =>
                                    upsertDailyDirect(stu.id, {
                                      wrongCompleted: !rec.wrongCompleted,
                                      correctedCount: !rec.wrongCompleted
                                        ? rec.totalWrong
                                        : rec.correctedCount,
                                    })
                                  }
                                  className={`font-mono-tabular text-[11px] underline underline-offset-4 ${
                                    rec.wrongCompleted ? "text-[#757575]" : "font-semibold text-accent"
                                  }`}
                                >
                                  {rec.wrongCompleted
                                    ? "DONE"
                                    : `${rec.correctedCount}/${rec.totalWrong}`}
                                </button>
                                {rec.wrongUnits[0] && (
                                  <span className="max-w-[120px] truncate text-[11px] text-[#757575]">
                                    {rec.wrongUnits[0]}
                                  </span>
                                )}
                              </div>
                            ) : (
                              <span className="text-[#A9A9A9]">—</span>
                            )}
                          </td>
                        );
                      }

                      if (b.id === "exam") {
                        return (
                          <td key={b.id} className="px-3 py-3.5 font-mono-tabular">
                            {latestExam ? (
                              <div>
                                <span className="font-semibold text-black">
                                  {latestExam.score}/{latestExam.maxScore}
                                </span>
                                <div className="font-sans text-[10px] text-[#757575]">
                                  {latestExam.name}
                                </div>
                              </div>
                            ) : (
                              <span className="text-[#A9A9A9]">—</span>
                            )}
                          </td>
                        );
                      }

                      if (b.id === "progress") {
                        return (
                          <td key={b.id} className="px-3 py-3.5">
                            <div className="max-w-[210px] space-y-1.5">
                              {books.length <= 1 ? (
                                <>
                                  <div className="flex items-center justify-between gap-2 text-[11px]">
                                    <span className="truncate font-medium text-black">
                                      {books[0]?.title || "교재 미지정"}
                                    </span>
                                    <span className="shrink-0 font-mono-tabular text-[10px] text-accent">
                                      {pct}%
                                    </span>
                                  </div>
                                  <div className="h-[2px] w-full bg-[#E8E8E8]">
                                    <div className="h-full bg-accent" style={{ width: `${pct}%` }} />
                                  </div>
                                  <div className="truncate text-[10px] text-[#757575]">
                                    {books[0]?.progressScope || "클릭해 교재 · 진도 입력"}
                                  </div>
                                </>
                              ) : (
                                <>
                                  {books.slice(0, 2).map(tb => {
                                    const tbPct = getTextbookPct(tb);
                                    return (
                                      <div key={tb.id}>
                                        <div className="flex items-center justify-between gap-2 text-[10.5px]">
                                          <span className="truncate font-medium text-black">
                                            {tb.title}
                                          </span>
                                          <span className="shrink-0 font-mono-tabular text-[9.5px] text-accent">
                                            {tbPct}%
                                          </span>
                                        </div>
                                        <div className="mt-0.5 h-[2px] w-full bg-[#E8E8E8]">
                                          <div className="h-full bg-accent" style={{ width: `${tbPct}%` }} />
                                        </div>
                                      </div>
                                    );
                                  })}
                                  {books.length > 2 && (
                                    <div className="font-mono-tabular text-[9.5px] text-[#757575]">
                                      +{books.length - 2}권 더 있음
                                    </div>
                                  )}
                                </>
                              )}
                            </div>
                          </td>
                        );
                      }

                      if (b.id === "attitude") {
                        return (
                          <td key={b.id} className="px-3 py-3.5 text-center">
                            <button
                              type="button"
                              onClick={() => cycleAttitude(stu.id, attitude)}
                              className={`min-w-[36px] border px-2 py-0.5 text-[11px] font-medium transition-colors ${
                                attitude === "상"
                                  ? "border-black bg-black text-white"
                                  : attitude === "중"
                                    ? "border-black text-black"
                                    : attitude === "하"
                                      ? "border-accent text-accent"
                                      : "border-[#E8E8E8] text-[#A9A9A9] hover:border-black"
                              }`}
                            >
                              {attitude || "—"}
                            </button>
                          </td>
                        );
                      }

                      if (b.id === "vocab") {
                        return (
                          <td key={b.id} className="px-3 py-3.5 text-center">
                            <button
                              type="button"
                              onClick={() => cycleVocab(stu.id, vocabStatus)}
                              className={`min-w-[46px] border px-2 py-0.5 text-[11px] font-medium transition-colors ${
                                vocabStatus === "통과"
                                  ? "border-black bg-black text-white"
                                  : vocabStatus === "재시" || vocabStatus === "미응시"
                                    ? "border-accent text-accent"
                                    : "border-[#E8E8E8] text-[#A9A9A9] hover:border-black"
                              }`}
                            >
                              {vocabStatus || "—"}
                            </button>
                          </td>
                        );
                      }

                      if (b.id === "comment") {
                        return (
                          <td key={b.id} className="max-w-[180px] px-3 py-3.5">
                            <button
                              type="button"
                              onClick={() => setExpandedStudentId(isExpanded ? null : stu.id)}
                              className="max-w-full truncate text-left text-[11px] text-[#555555] hover:text-black"
                            >
                              {rec?.memo || <span className="text-[#A9A9A9]">메모 입력…</span>}
                            </button>
                          </td>
                        );
                      }

                      return null;
                    })}

                    {enabledCustom.map(cb => {
                      const val = rec?.customBlockValues?.[cb.id];
                      if (cb.type === "check") {
                        const checked = Boolean(val);
                        return (
                          <td key={cb.id} className="px-3 py-3.5 text-center">
                            <button
                              type="button"
                              onClick={() =>
                                upsertDailyDirect(stu.id, {
                                  customBlockValues: { [cb.id]: !checked },
                                })
                              }
                              className={`inline-flex h-6 w-6 items-center justify-center border transition-colors ${
                                checked
                                  ? "border-black bg-black text-white"
                                  : "border-[#E8E8E8] text-[#A9A9A9] hover:border-black"
                              }`}
                            >
                              {checked ? <Check size={11} strokeWidth={2.5} /> : "—"}
                            </button>
                          </td>
                        );
                      }
                      return (
                        <td key={cb.id} className="px-3 py-3.5">
                          <div className="flex items-center gap-1">
                            <input
                              type={cb.type === "number" ? "number" : "text"}
                              value={val === undefined || val === null ? "" : String(val)}
                              onChange={e =>
                                upsertDailyDirect(stu.id, {
                                  customBlockValues: {
                                    [cb.id]:
                                      cb.type === "number"
                                        ? e.target.value === ""
                                          ? ""
                                          : Number(e.target.value)
                                        : e.target.value,
                                  },
                                })
                              }
                              placeholder="—"
                              className="w-20 border-b border-transparent bg-transparent py-0.5 text-xs text-black placeholder:text-[#A9A9A9] focus:border-black focus:outline-none"
                            />
                            {cb.unit && (
                              <span className="font-mono-tabular text-[10px] text-[#A9A9A9]">
                                {cb.unit}
                              </span>
                            )}
                          </div>
                        </td>
                      );
                    })}

                    <td className="py-3.5 pl-3 text-right">
                      <div className="inline-flex items-center gap-3 text-[11px]">
                        {wrongClinicEnabled && (
                          <button
                            type="button"
                            onClick={() => {
                              setCopilotOpen(true);
                              void sendCopilotPrompt(`${stu.name} 오답 단원으로 쌍둥이 2문제 만들어줘`);
                            }}
                            className="text-[#757575] transition-colors hover:text-accent"
                          >
                            클리닉
                          </button>
                        )}
                        <Link
                          href={`/studio?studentId=${stu.id}`}
                          className="inline-flex items-center gap-0.5 font-medium text-black transition-colors hover:text-accent"
                        >
                          리포트 <ArrowUpRight size={12} />
                        </Link>
                      </div>
                    </td>
                  </tr>

                  {isExpanded && (
                    <tr className="bg-[#FAFAFA]">
                      <td colSpan={totalColCount} className="space-y-4 px-6 py-4">
                        {progressEnabled && (
                          <div className="space-y-2.5 border border-[#E5E5E5] bg-white p-4">
                            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#EFEFEF] pb-2">
                              <div className="font-mono-tabular text-[10px] font-semibold text-black">
                                TEXTBOOKS &amp; PROGRESS · 진행 교재 ({editableBooks.length}권)
                              </div>
                              <div className="flex items-center gap-2">
                                <button
                                  type="button"
                                  onClick={applyBooksToClass}
                                  className="inline-flex items-center gap-1 border border-[#D4D4D4] px-2.5 py-1 text-[10.5px] text-[#555555] hover:border-black hover:text-black"
                                >
                                  <Copy size={11} /> 같은 반 전체 적용
                                </button>
                                <button
                                  type="button"
                                  onClick={addBook}
                                  className="inline-flex items-center gap-1 bg-black px-2.5 py-1 font-mono-tabular text-[10.5px] font-medium text-white hover:bg-accent-hover hover:text-accent-hover-fg"
                                >
                                  <Plus size={11} /> 교재 추가
                                </button>
                              </div>
                            </div>

                            <div className="space-y-2.5">
                              {editableBooks.map((tb, tbIdx) => {
                                const tbPct = getTextbookPct(tb);
                                return (
                                  <div
                                    key={tb.id}
                                    className="grid items-end gap-3 border-b border-[#F3F3F3] pb-2.5 last:border-b-0 last:pb-0 sm:grid-cols-12"
                                  >
                                    <div className="sm:col-span-3">
                                      <label className="block font-mono-tabular text-[9.5px] text-[#A9A9A9]">
                                        교재 {tbIdx + 1} 이름
                                      </label>
                                      <input
                                        type="text"
                                        value={tb.title}
                                        onChange={e => updateBookField(tb.id, { title: e.target.value })}
                                        placeholder="예: 개념원리, 쎈 공통수학1"
                                        className="mt-1 w-full border-b border-[#D1D1D1] bg-transparent py-1 text-xs font-medium text-black focus:border-black focus:outline-none"
                                      />
                                    </div>
                                    <div className="sm:col-span-2">
                                      <label className="block font-mono-tabular text-[9.5px] text-[#A9A9A9]">
                                        구분
                                      </label>
                                      <select
                                        value={tb.role || "정규수업"}
                                        onChange={e => updateBookField(tb.id, { role: e.target.value })}
                                        className="mt-1 w-full border-b border-[#D1D1D1] bg-transparent py-1 text-xs focus:border-black focus:outline-none"
                                      >
                                        {TEXTBOOK_ROLES.map(role => (
                                          <option key={role} value={role}>
                                            {role}
                                          </option>
                                        ))}
                                      </select>
                                    </div>
                                    <div className="sm:col-span-2">
                                      <label className="block font-mono-tabular text-[9.5px] text-[#A9A9A9]">
                                        오늘 진도
                                      </label>
                                      <input
                                        type="text"
                                        value={tb.progressScope}
                                        onChange={e =>
                                          updateBookField(tb.id, { progressScope: e.target.value })
                                        }
                                        placeholder="p.64~72 이차함수"
                                        className="mt-1 w-full border-b border-[#D1D1D1] bg-transparent py-1 text-xs focus:border-black focus:outline-none"
                                      />
                                    </div>
                                    <div className="sm:col-span-2">
                                      <label className="block font-mono-tabular text-[9.5px] text-[#A9A9A9]">
                                        다음 숙제
                                      </label>
                                      <input
                                        type="text"
                                        value={tb.nextHomework}
                                        onChange={e =>
                                          updateBookField(tb.id, { nextHomework: e.target.value })
                                        }
                                        placeholder="p.73~78 짝수번"
                                        className="mt-1 w-full border-b border-[#D1D1D1] bg-transparent py-1 text-xs focus:border-black focus:outline-none"
                                      />
                                    </div>
                                    <div className="sm:col-span-2">
                                      <label className="flex items-center justify-between font-mono-tabular text-[9.5px] text-[#A9A9A9]">
                                        <span>완료 / 전체 p</span>
                                        <span className="font-semibold text-accent">{tbPct}%</span>
                                      </label>
                                      <div className="mt-1 flex items-center gap-1 border-b border-[#D1D1D1] py-1 focus-within:border-black">
                                        <input
                                          type="number"
                                          min={0}
                                          value={tb.completedPage}
                                          onChange={e =>
                                            updateBookField(tb.id, {
                                              completedPage: Math.max(0, Number(e.target.value) || 0),
                                            })
                                          }
                                          className="w-1/2 bg-transparent font-mono-tabular text-xs font-medium text-black focus:outline-none"
                                        />
                                        <span className="text-[10px] text-[#A9A9A9]">/</span>
                                        <input
                                          type="number"
                                          min={1}
                                          value={tb.totalPages}
                                          onChange={e =>
                                            updateBookField(tb.id, {
                                              totalPages: Math.max(1, Number(e.target.value) || 1),
                                            })
                                          }
                                          className="w-1/2 bg-transparent font-mono-tabular text-xs text-[#555555] focus:outline-none"
                                        />
                                      </div>
                                    </div>
                                    <div className="flex justify-end sm:col-span-1">
                                      {editableBooks.length > 1 && (
                                        <button
                                          type="button"
                                          onClick={() => removeBook(tb.id)}
                                          className="p-1 text-[#A9A9A9] hover:text-black"
                                          title="교재 삭제"
                                          aria-label="교재 삭제"
                                        >
                                          <Trash2 size={13} />
                                        </button>
                                      )}
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        )}

                        <div className="grid gap-4 sm:grid-cols-4">
                          {wrongClinicEnabled && (
                            <div>
                              <label className="font-mono-tabular text-[10px] text-[#A9A9A9]">
                                WRONG COUNT
                              </label>
                              <input
                                type="number"
                                min={0}
                                value={rec?.totalWrong ?? 0}
                                onChange={e =>
                                  upsertDailyDirect(stu.id, {
                                    totalWrong: Math.max(0, Number(e.target.value) || 0),
                                  })
                                }
                                className="mt-1 w-full border-b border-[#D1D1D1] bg-transparent py-1 font-mono-tabular text-xs focus:border-black focus:outline-none"
                              />
                            </div>
                          )}
                          {examEnabled && (
                            <div>
                              <label className="font-mono-tabular text-[10px] text-[#A9A9A9]">
                                QUICK EXAM SCORE (오늘 테스트)
                              </label>
                              <input
                                type="number"
                                min={0}
                                max={100}
                                defaultValue={latestExam?.score ?? ""}
                                onBlur={e => {
                                  const raw = e.target.value.trim();
                                  if (!raw) return;
                                  const score = Number(raw);
                                  if (Number.isNaN(score)) return;
                                  const existingExams = rec?.exams || [];
                                  const nextExams = existingExams.length
                                    ? existingExams.map((ex, i) =>
                                        i === existingExams.length - 1 ? { ...ex, score } : ex
                                      )
                                    : [
                                        {
                                          id: `ex-${crypto.randomUUID().slice(0, 6)}`,
                                          name: "오늘 테스트",
                                          score,
                                          maxScore: 100,
                                        },
                                      ];
                                  upsertDailyDirect(stu.id, { exams: nextExams });
                                }}
                                placeholder="예: 88"
                                className="mt-1 w-full border-b border-[#D1D1D1] bg-transparent py-1 font-mono-tabular text-xs focus:border-black focus:outline-none"
                              />
                            </div>
                          )}
                          {commentEnabled && (
                            <div className="sm:col-span-2">
                              <label className="font-mono-tabular text-[10px] text-[#A9A9A9]">
                                DAILY COMMENT / MEMO
                              </label>
                              <input
                                type="text"
                                value={rec?.memo || ""}
                                onChange={e => upsertDailyDirect(stu.id, { memo: e.target.value })}
                                placeholder="오늘 수업 특이사항이나 학부모 전달 메모"
                                className="mt-1 w-full border-b border-[#D1D1D1] bg-transparent py-1 text-xs focus:border-black focus:outline-none"
                              />
                            </div>
                          )}
                          <div>
                            <label className="font-mono-tabular text-[10px] text-[#A9A9A9]">
                              KAKAO RECIPIENT · AI MEMO
                            </label>
                            <div className="mt-1 py-1 text-xs text-[#757575]">
                              {stu.parentKakaoName} · {stu.aiMemo || "메모 없음"}
                            </div>
                          </div>
                        </div>
                      </td>
                    </tr>
                  )}
                </React.Fragment>
              );
            })}
          </tbody>
        </table>
      </div>

      <LearningBlocksModal open={showBlocksModal} onClose={() => setShowBlocksModal(false)} />
      <GradedWorkbookModal
        open={showGradeModal}
        onClose={() => setShowGradeModal(false)}
        defaultClassId={selectedClassId}
        onAppliedNotice={msg => setInlineNotice(msg)}
      />
    </div>
  );
}
