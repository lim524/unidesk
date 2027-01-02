"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import dayjs from "dayjs";
import "dayjs/locale/ko";
import {
  ArrowUpRight,
  Camera,
  Check,
  ChevronDown,
  Minus,
  Plus,
  Search,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import { useUnidesk } from "@/core/store/UnideskStoreProvider";
import { todayIso } from "@/core/data/seed-data";
import {
  getEnabledCustomBlocks,
  isBlockEnabled,
  normalizeBlockConfig,
} from "@/core/blocks/academy-blocks";
import {
  getTextbookPct,
  resolveRecordTextbooks,
  TEXTBOOK_ROLES,
} from "@/core/utils/textbooks";
import { LearningBlocksModal } from "@/components/students/LearningBlocksModal";
import { GradedWorkbookModal } from "@/components/students/GradedWorkbookModal";
import type {
  AttendanceStatus,
  AttitudeStatus,
  HomeworkStatus,
  TextbookProgress,
  VocabStatus,
} from "@/core/types";

dayjs.locale("ko");

const ATTENDANCE_OPTIONS: Array<Exclude<AttendanceStatus, "">> = ["출석", "지각", "결석", "조퇴"];
const HOMEWORK_OPTIONS: Array<{ value: Exclude<HomeworkStatus, "">; label: string }> = [
  { value: "O", label: "O 완료" },
  { value: "△", label: "△ 일부" },
  { value: "X", label: "X 미완료" },
];
const ATTITUDE_OPTIONS: Array<Exclude<AttitudeStatus, "">> = ["상", "중", "하"];
const VOCAB_OPTIONS: Array<Exclude<VocabStatus, "">> = ["통과", "재시", "미응시"];

export function MobileStudentsView() {
  const {
    state,
    upsertDailyDirect,
    addClassDirect,
    addStudentDirect,
    setCopilotOpen,
  } = useUnidesk();

  const [selectedClassId, setSelectedClassId] = useState<string>("all");
  const [search, setSearch] = useState("");
  const [onlyUnchecked, setOnlyUnchecked] = useState(false);
  const [expandedStudentId, setExpandedStudentId] = useState<string | null>(null);
  const [scoreDrafts, setScoreDrafts] = useState<Record<string, string>>({});
  const [toastMsg, setToastMsg] = useState("");

  const [showAddModal, setShowAddModal] = useState<"class" | "student" | null>(null);
  const [showBlocksModal, setShowBlocksModal] = useState(false);
  const [showGradeModal, setShowGradeModal] = useState(false);
  const [newClassName, setNewClassName] = useState("");
  const [newStuName, setNewStuName] = useState("");
  const [newStuGrade, setNewStuGrade] = useState("고1");
  const [newStuSchool, setNewStuSchool] = useState("");
  const [newStuClassId, setNewStuClassId] = useState(state.classes[0]?.id || "");

  const today = todayIso();

  const recordMap = useMemo(
    () => new Map(state.dailyRecords.filter(r => r.date === today).map(r => [r.studentId, r])),
    [state.dailyRecords, today]
  );

  const classMap = useMemo(
    () => new Map(state.classes.map(c => [c.id, c.name])),
    [state.classes]
  );

  const blockConfig = useMemo(
    () => normalizeBlockConfig(state.settings.blockConfig),
    [state.settings.blockConfig]
  );
  const enabledCustom = useMemo(() => getEnabledCustomBlocks(blockConfig), [blockConfig]);
  const attEnabled = isBlockEnabled(blockConfig, "attendance");
  const hwEnabled = isBlockEnabled(blockConfig, "homework");
  const wrongEnabled = isBlockEnabled(blockConfig, "wrong_clinic");
  const examEnabled = isBlockEnabled(blockConfig, "exam");
  const progressEnabled = isBlockEnabled(blockConfig, "progress");
  const attitudeEnabled = isBlockEnabled(blockConfig, "attitude");
  const vocabEnabled = isBlockEnabled(blockConfig, "vocab");
  const commentEnabled = isBlockEnabled(blockConfig, "comment");

  const classFilteredStudents = useMemo(() => {
    return state.students.filter(s => {
      if (selectedClassId !== "all" && s.classId !== selectedClassId) return false;
      if (search.trim()) {
        const q = search.trim();
        return s.name.includes(q) || s.schoolName.includes(q) || s.grade.includes(q);
      }
      return true;
    });
  }, [state.students, selectedClassId, search]);

  const uncheckedCount = useMemo(() => {
    return classFilteredStudents.filter(s => !recordMap.get(s.id)?.attendance).length;
  }, [classFilteredStudents, recordMap]);

  const visibleStudents = useMemo(() => {
    if (!onlyUnchecked) return classFilteredStudents;
    return classFilteredStudents.filter(s => !recordMap.get(s.id)?.attendance);
  }, [classFilteredStudents, onlyUnchecked, recordMap]);

  function flashToast(msg: string) {
    setToastMsg(msg);
    window.setTimeout(() => setToastMsg(""), 2400);
  }

  function handleMarkAllPresent() {
    const targets = classFilteredStudents.filter(s => !recordMap.get(s.id)?.attendance);
    if (targets.length === 0) {
      flashToast("이미 모든 학생의 출결이 입력되었습니다.");
      return;
    }
    for (const s of targets) {
      upsertDailyDirect(s.id, { attendance: "출석" });
    }
    flashToast(`${targets.length}명 일괄 출석 처리했습니다.`);
  }

  function handleSaveExamScore(studentId: string) {
    const raw = (scoreDrafts[studentId] ?? "").trim();
    if (!raw) return;
    const score = Math.max(0, Math.min(100, Number(raw)));
    if (Number.isNaN(score)) return;

    const rec = recordMap.get(studentId);
    const existingExams = rec?.exams || [];
    const nextExams = existingExams.length
      ? existingExams.map((ex, i) => (i === existingExams.length - 1 ? { ...ex, score } : ex))
      : [
          {
            id: `ex-${crypto.randomUUID().slice(0, 6)}`,
            name: "오늘 테스트",
            score,
            maxScore: 100,
          },
        ];
    upsertDailyDirect(studentId, { exams: nextExams });
    setScoreDrafts(prev => {
      const next = { ...prev };
      delete next[studentId];
      return next;
    });
    flashToast(`테스트 점수 ${score}점 저장 완료`);
  }

  function handleClearExamScore(studentId: string) {
    const rec = recordMap.get(studentId);
    if (!rec?.exams?.length) return;
    upsertDailyDirect(studentId, { exams: rec.exams.slice(0, -1) });
    flashToast("오늘 테스트 기록을 삭제했습니다.");
  }

  function handleAddClass(e: React.FormEvent) {
    e.preventDefault();
    if (!newClassName.trim()) return;
    addClassDirect(newClassName.trim());
    setNewClassName("");
    setShowAddModal(null);
    flashToast("새 반이 추가되었습니다.");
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
    flashToast("학생이 등록되었습니다.");
  }

  const checkedCount = classFilteredStudents.length - uncheckedCount;

  return (
    <div className="space-y-4 pb-4">
      {/* Compact Mobile Header & Primary Actions */}
      <div className="flex items-start justify-between gap-2 border-b border-[#E8E8E8] pb-3.5">
        <div>
          <div className="flex items-center gap-2 font-mono-tabular text-[10px] text-[#757575]">
            <span className="inline-block h-1.5 w-1.5 bg-accent" />
            <span>{dayjs(today).format("MM.DD (ddd)")}</span>
            <span>·</span>
            <span className="font-semibold text-black">
              체크 {checkedCount}/{classFilteredStudents.length}
            </span>
          </div>
          <h1 className="mt-1 text-lg font-bold tracking-[-0.02em] text-black">
            오늘 학생 원탭 체크
          </h1>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            onClick={() => setShowGradeModal(true)}
            className="inline-flex h-9 w-9 items-center justify-center border border-[#E0E0E0] bg-white text-black active:bg-[#F5F5F5]"
            aria-label="채점 사진 스캔"
            title="채점 사진 스캔"
          >
            <Camera size={16} />
          </button>
          <button
            type="button"
            onClick={() => setShowBlocksModal(true)}
            className="inline-flex h-9 w-9 items-center justify-center border border-[#E0E0E0] bg-white text-black active:bg-[#F5F5F5]"
            aria-label="학습 항목 설정"
            title="학습 항목 설정"
          >
            <SlidersHorizontal size={16} />
          </button>
          <button
            type="button"
            onClick={() => {
              setNewStuClassId(state.classes[0]?.id || "");
              setShowAddModal("student");
            }}
            className="inline-flex h-9 items-center gap-1 bg-black px-3 text-xs font-semibold text-white active:opacity-85"
          >
            <Plus size={14} /> 학생
          </button>
        </div>
      </div>

      {/* Horizontal Class Filter Pills */}
      <div className="no-scrollbar -mx-3.5 flex items-center gap-1.5 overflow-x-auto px-3.5">
        <button
          type="button"
          onClick={() => setSelectedClassId("all")}
          className={`min-h-[36px] shrink-0 border px-3 text-xs font-semibold transition-colors ${
            selectedClassId === "all"
              ? "border-black bg-black text-white"
              : "border-[#E0E0E0] bg-white text-[#555555]"
          }`}
        >
          전체 <span className="font-mono-tabular opacity-75">{state.students.length}</span>
        </button>
        {state.classes.map(c => {
          const count = state.students.filter(s => s.classId === c.id).length;
          const active = selectedClassId === c.id;
          return (
            <button
              key={c.id}
              type="button"
              onClick={() => setSelectedClassId(c.id)}
              className={`min-h-[36px] shrink-0 border px-3 text-xs font-semibold transition-colors ${
                active
                  ? "border-black bg-black text-white"
                  : "border-[#E0E0E0] bg-white text-[#555555]"
              }`}
            >
              {c.name} <span className="font-mono-tabular opacity-75">{count}</span>
            </button>
          );
        })}
        <button
          type="button"
          onClick={() => setShowAddModal("class")}
          className="inline-flex min-h-[36px] shrink-0 items-center gap-1 border border-dashed border-[#CCCCCC] bg-[#FAFAFA] px-2.5 text-xs font-medium text-[#555555]"
        >
          <Plus size={12} /> 반
        </button>
      </div>

      {/* Search + Quick Batch Controls */}
      <div className="space-y-2">
        <div className="flex items-center gap-2 border border-[#E0E0E0] bg-[#FAFAFA] px-3 py-1.5 focus-within:border-black focus-within:bg-white">
          <Search size={15} className="shrink-0 text-[#8C8C8C]" />
          <input
            type="text"
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder="학생 이름·학교 검색"
            className="min-w-0 flex-1 bg-transparent py-1 text-[16px] text-black placeholder:text-[#A9A9A9] focus:outline-none"
          />
          {search && (
            <button
              type="button"
              onClick={() => setSearch("")}
              className="p-1 text-[#8C8C8C]"
              aria-label="검색어 지우기"
            >
              <X size={14} />
            </button>
          )}
        </div>

        {attEnabled && classFilteredStudents.length > 0 && (
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setOnlyUnchecked(v => !v)}
              className={`min-h-[36px] border px-3 text-xs font-semibold transition-colors ${
                onlyUnchecked
                  ? "border-accent bg-accent text-accent-fg"
                  : "border-[#E0E0E0] bg-white text-[#555555]"
              }`}
            >
              미입력만 보기 ({uncheckedCount})
            </button>
            <button
              type="button"
              onClick={handleMarkAllPresent}
              disabled={uncheckedCount === 0}
              className="inline-flex min-h-[36px] items-center gap-1.5 border border-black bg-white px-3 text-xs font-semibold text-black active:bg-black active:text-white disabled:opacity-35"
            >
              <Check size={13} /> 미입력 전원 출석
            </button>
          </div>
        )}
      </div>

      {/* Inline Toast Feedback */}
      {toastMsg && (
        <div className="border-l-2 border-black bg-[#FAFAFA] px-3 py-2 text-xs font-medium text-black">
          {toastMsg}
        </div>
      )}

      {/* Empty State */}
      {state.students.length === 0 ? (
        <div className="space-y-3 border border-[#E8E8E8] bg-[#FAFAFA] p-5 text-center">
          <p className="text-sm font-semibold text-black">아직 등록된 학생이 없습니다</p>
          <p className="text-xs leading-relaxed text-[#757575]">
            학생을 직접 추가하거나 AI 코파일럿에 명단 사진·엑셀을 올려 한 번에 등록할 수 있습니다.
          </p>
          <div className="grid grid-cols-2 gap-2 pt-1">
            <button
              type="button"
              onClick={() => setShowAddModal("class")}
              className="min-h-[42px] border border-black bg-white text-xs font-semibold text-black"
            >
              + 반 추가
            </button>
            <button
              type="button"
              onClick={() => setShowAddModal("student")}
              className="min-h-[42px] bg-black text-xs font-semibold text-white"
            >
              + 학생 등록
            </button>
          </div>
          <button
            type="button"
            onClick={() => setCopilotOpen(true)}
            className="inline-flex min-h-[42px] w-full items-center justify-center gap-1.5 border border-[#D4D4D4] bg-white text-xs font-semibold text-black"
          >
            <Sparkles size={14} className="text-accent" /> AI로 명단 파일 올리기
          </button>
        </div>
      ) : visibleStudents.length === 0 ? (
        <div className="border border-[#E8E8E8] bg-[#FAFAFA] p-6 text-center text-xs text-[#757575]">
          {onlyUnchecked
            ? "모든 학생의 출결 체크를 완료했습니다!"
            : "검색 조건에 맞는 학생이 없습니다."}
        </div>
      ) : (
        /* ==================== ONE-TAP STUDENT CARDS ==================== */
        <div className="space-y-3">
          {visibleStudents.map((stu, idx) => {
            const rec = recordMap.get(stu.id);
            const att: AttendanceStatus = rec?.attendance || "";
            const hw: HomeworkStatus = rec?.homework || "";
            const attitude: AttitudeStatus = rec?.attitude || "";
            const vocab: VocabStatus = rec?.vocabStatus || "";
            const latestExam = rec?.exams?.[rec.exams.length - 1];
            const totalWrong = rec?.totalWrong ?? 0;
            const correctedCount = rec?.correctedCount ?? 0;
            const wrongCompleted = Boolean(rec?.wrongCompleted);
            const books = resolveRecordTextbooks(rec);
            const isExpanded = expandedStudentId === stu.id;
            const draftScore = scoreDrafts[stu.id] ?? "";

            const editableBooks: TextbookProgress[] =
              books.length > 0
                ? books
                : [
                    {
                      id: "tb-1",
                      title: rec?.bookTitle || "쎈 수학",
                      role: "정규수업",
                      progressScope: rec?.progressScope || "",
                      nextHomework: rec?.nextHomework || "",
                      completedPage: rec?.completedPage || 0,
                      totalPages: rec?.totalPages || 180,
                    },
                  ];

            const saveBooks = (nextList: TextbookProgress[]) => {
              const primary = nextList[0];
              upsertDailyDirect(stu.id, {
                textbooks: nextList,
                bookTitle: primary?.title || "",
                progressScope: primary?.progressScope || "",
                nextHomework: primary?.nextHomework || "",
                completedPage: primary?.completedPage || 0,
                totalPages: primary?.totalPages || 180,
              });
            };

            const updateBookField = (bookId: string, patch: Partial<TextbookProgress>) => {
              saveBooks(editableBooks.map(b => (b.id === bookId ? { ...b, ...patch } : b)));
            };

            const addBook = () => {
              saveBooks([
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
              ]);
            };

            const removeBook = (bookId: string) => {
              const next = editableBooks.filter(b => b.id !== bookId);
              if (next.length > 0) saveBooks(next);
            };

            return (
              <article
                key={stu.id}
                className={`border bg-white transition-colors ${
                  att ? "border-[#D4D4D4]" : "border-[#E8E8E8]"
                }`}
              >
                {/* Card Header */}
                <div className="flex items-start justify-between gap-2 border-b border-[#F2F2F2] px-3.5 py-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-mono-tabular text-[10px] font-semibold text-[#A9A9A9]">
                        {String(idx + 1).padStart(2, "0")}
                      </span>
                      <h2 className="truncate text-[15px] font-bold text-black">{stu.name}</h2>
                      <span className="shrink-0 text-[11px] text-[#757575]">
                        {stu.grade}
                        {stu.schoolName ? ` · ${stu.schoolName}` : ""}
                      </span>
                    </div>
                    <div className="mt-0.5 pl-6 text-[11px] text-[#8C8C8C]">
                      {classMap.get(stu.classId) || "반 미지정"}
                    </div>
                  </div>

                  {/* Quick Live Summary Pills */}
                  <div className="flex shrink-0 flex-wrap items-center justify-end gap-1">
                    {att && (
                      <span
                        className={`px-2 py-0.5 text-[10px] font-semibold ${
                          att === "출석"
                            ? "bg-black text-white"
                            : att === "지각" || att === "결석"
                              ? "border border-accent text-accent"
                              : "border border-black text-black"
                        }`}
                      >
                        {att}
                      </span>
                    )}
                    {hw && (
                      <span className="border border-[#D4D4D4] bg-[#FAFAFA] px-1.5 py-0.5 font-mono-tabular text-[10px] font-bold text-black">
                        과제 {hw}
                      </span>
                    )}
                    {latestExam && (
                      <span className="bg-[#F4F4F5] px-1.5 py-0.5 font-mono-tabular text-[10px] font-bold text-black">
                        {latestExam.score}점
                      </span>
                    )}
                  </div>
                </div>

                {/* One-Tap Controls Body */}
                <div className="space-y-3 px-3.5 py-3">
                  {/* 1. Attendance 1-Tap Segmented Row */}
                  {attEnabled && (
                    <div>
                      <div className="mb-1.5 font-mono-tabular text-[10px] font-semibold text-[#8C8C8C]">
                        출결
                      </div>
                      <div className="grid grid-cols-4 gap-1.5">
                        {ATTENDANCE_OPTIONS.map(opt => {
                          const active = att === opt;
                          const isAlert = opt === "지각" || opt === "결석";
                          return (
                            <button
                              key={opt}
                              type="button"
                              onClick={() =>
                                upsertDailyDirect(stu.id, { attendance: active ? "" : opt })
                              }
                              className={`min-h-[40px] border text-xs font-semibold transition-colors active:scale-[0.98] ${
                                active
                                  ? isAlert
                                    ? "border-accent bg-accent text-accent-fg"
                                    : "border-black bg-black text-white"
                                  : "border-[#E4E4E4] bg-[#FAFAFA] text-[#444444]"
                              }`}
                            >
                              {opt}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* 2. Homework 1-Tap Segmented Row */}
                  {hwEnabled && (
                    <div>
                      <div className="mb-1.5 font-mono-tabular text-[10px] font-semibold text-[#8C8C8C]">
                        과제
                      </div>
                      <div className="grid grid-cols-3 gap-1.5">
                        {HOMEWORK_OPTIONS.map(opt => {
                          const active = hw === opt.value;
                          const isWarn = opt.value === "△" || opt.value === "X";
                          return (
                            <button
                              key={opt.value}
                              type="button"
                              onClick={() =>
                                upsertDailyDirect(stu.id, { homework: active ? "" : opt.value })
                              }
                              className={`min-h-[40px] border text-xs font-semibold transition-colors active:scale-[0.98] ${
                                active
                                  ? isWarn
                                    ? "border-accent bg-accent text-accent-fg"
                                    : "border-black bg-black text-white"
                                  : "border-[#E4E4E4] bg-[#FAFAFA] text-[#444444]"
                              }`}
                            >
                              {opt.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* 3. Wrong Clinic Stepper + 1-Tap Done */}
                  {wrongEnabled && (
                    <div>
                      <div className="mb-1.5 flex items-center justify-between font-mono-tabular text-[10px] font-semibold text-[#8C8C8C]">
                        <span>오답 클리닉</span>
                        {totalWrong > 0 && (
                          <span className={wrongCompleted ? "text-[#16A34A]" : "text-black"}>
                            {wrongCompleted ? "해결 완료" : `${correctedCount}/${totalWrong} 해결`}
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-2">
                        <div className="flex items-center border border-[#E0E0E0] bg-[#FAFAFA]">
                          <button
                            type="button"
                            onClick={() => {
                              const nextTotal = Math.max(0, totalWrong - 1);
                              upsertDailyDirect(stu.id, {
                                totalWrong: nextTotal,
                                correctedCount: Math.min(correctedCount, nextTotal),
                                wrongCompleted: nextTotal === 0 ? false : wrongCompleted,
                              });
                            }}
                            className="inline-flex h-10 w-10 items-center justify-center text-black active:bg-[#EAEAEA]"
                            aria-label="오답 수 감소"
                          >
                            <Minus size={15} />
                          </button>
                          <span className="min-w-[54px] text-center font-mono-tabular text-xs font-bold text-black">
                            {totalWrong}문항
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              upsertDailyDirect(stu.id, {
                                totalWrong: totalWrong + 1,
                                wrongCompleted: false,
                              })
                            }
                            className="inline-flex h-10 w-10 items-center justify-center text-black active:bg-[#EAEAEA]"
                            aria-label="오답 수 증가"
                          >
                            <Plus size={15} />
                          </button>
                        </div>

                        <button
                          type="button"
                          onClick={() => {
                            const nextDone = !wrongCompleted;
                            upsertDailyDirect(stu.id, {
                              wrongCompleted: nextDone,
                              correctedCount: nextDone ? totalWrong : 0,
                            });
                          }}
                          className={`inline-flex min-h-[40px] flex-1 items-center justify-center gap-1.5 border text-xs font-semibold transition-colors active:scale-[0.98] ${
                            wrongCompleted
                              ? "border-black bg-black text-white"
                              : "border-[#E0E0E0] bg-white text-[#444444]"
                          }`}
                        >
                          <Check size={14} />
                          {wrongCompleted ? "오답 완료됨" : "오답 완료 처리"}
                        </button>
                      </div>
                    </div>
                  )}

                  {/* 4. Test Score Quick Input */}
                  {examEnabled && (
                    <div>
                      <div className="mb-1.5 flex items-center justify-between font-mono-tabular text-[10px] font-semibold text-[#8C8C8C]">
                        <span>당일 테스트 점수</span>
                        {latestExam ? (
                          <button
                            type="button"
                            onClick={() => handleClearExamScore(stu.id)}
                            className="inline-flex items-center gap-1 text-[#757575] underline underline-offset-2"
                          >
                            {latestExam.name} · {latestExam.score}/{latestExam.maxScore}점 (삭제)
                          </button>
                        ) : (
                          <span>미응시</span>
                        )}
                      </div>
                      <form
                        onSubmit={e => {
                          e.preventDefault();
                          handleSaveExamScore(stu.id);
                        }}
                        className="flex items-center gap-2"
                      >
                        <input
                          type="number"
                          inputMode="numeric"
                          min={0}
                          max={100}
                          value={draftScore}
                          onChange={e =>
                            setScoreDrafts(prev => ({ ...prev, [stu.id]: e.target.value }))
                          }
                          placeholder={
                            latestExam ? `현재 ${latestExam.score}점 (변경 시 입력)` : "점수 입력 (예: 92)"
                          }
                          className="min-h-[40px] min-w-0 flex-1 border border-[#E0E0E0] bg-[#FAFAFA] px-3 font-mono-tabular text-[16px] text-black placeholder:text-xs placeholder:text-[#A9A9A9] focus:border-black focus:bg-white focus:outline-none"
                        />
                        <button
                          type="submit"
                          disabled={!draftScore.trim()}
                          className="min-h-[40px] shrink-0 bg-black px-4 text-xs font-semibold text-white disabled:opacity-25"
                        >
                          저장
                        </button>
                      </form>
                    </div>
                  )}

                  {/* 5. Attitude 1-Tap (if enabled) */}
                  {attitudeEnabled && (
                    <div>
                      <div className="mb-1.5 font-mono-tabular text-[10px] font-semibold text-[#8C8C8C]">
                        수업 태도 · 집중도
                      </div>
                      <div className="grid grid-cols-3 gap-1.5">
                        {ATTITUDE_OPTIONS.map(opt => {
                          const active = attitude === opt;
                          return (
                            <button
                              key={opt}
                              type="button"
                              onClick={() =>
                                upsertDailyDirect(stu.id, { attitude: active ? "" : opt })
                              }
                              className={`min-h-[38px] border text-xs font-semibold transition-colors ${
                                active
                                  ? opt === "하"
                                    ? "border-accent bg-accent text-accent-fg"
                                    : "border-black bg-black text-white"
                                  : "border-[#E4E4E4] bg-[#FAFAFA] text-[#444444]"
                              }`}
                            >
                              {opt}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* 6. Vocab 1-Tap (if enabled) */}
                  {vocabEnabled && (
                    <div>
                      <div className="mb-1.5 font-mono-tabular text-[10px] font-semibold text-[#8C8C8C]">
                        단어 · 암기 테스트
                      </div>
                      <div className="grid grid-cols-3 gap-1.5">
                        {VOCAB_OPTIONS.map(opt => {
                          const active = vocab === opt;
                          const isWarn = opt === "재시" || opt === "미응시";
                          return (
                            <button
                              key={opt}
                              type="button"
                              onClick={() =>
                                upsertDailyDirect(stu.id, { vocabStatus: active ? "" : opt })
                              }
                              className={`min-h-[38px] border text-xs font-semibold transition-colors ${
                                active
                                  ? isWarn
                                    ? "border-accent bg-accent text-accent-fg"
                                    : "border-black bg-black text-white"
                                  : "border-[#E4E4E4] bg-[#FAFAFA] text-[#444444]"
                              }`}
                            >
                              {opt}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>

                {/* Expandable Footer for Progress, Comment & Custom Blocks */}
                {(progressEnabled || commentEnabled || enabledCustom.length > 0) && (
                  <>
                    <button
                      type="button"
                      onClick={() => setExpandedStudentId(isExpanded ? null : stu.id)}
                      className="flex min-h-[42px] w-full items-center justify-between gap-2 border-t border-[#F0F0F0] bg-[#FAFAFA] px-3.5 py-2 text-left text-xs text-[#555555] active:bg-[#F2F2F2]"
                    >
                      <span className="truncate">
                        {isExpanded
                          ? "진도 · 코멘트 접기"
                          : rec?.progressScope || rec?.memo
                            ? [rec.progressScope, rec.memo].filter(Boolean).join(" · ")
                            : "진도 · 다음 과제 · 코멘트 입력"}
                      </span>
                      <ChevronDown
                        size={15}
                        className={`shrink-0 transition-transform ${
                          isExpanded ? "rotate-180 text-black" : "text-[#8C8C8C]"
                        }`}
                      />
                    </button>

                    {isExpanded && (
                      <div className="space-y-4 border-t border-[#E8E8E8] bg-[#FAFAFA] px-3.5 py-4">
                        {progressEnabled && (
                          <div className="space-y-2.5">
                            <div className="flex items-center justify-between">
                              <span className="font-mono-tabular text-[10px] font-semibold text-[#757575]">
                                교재 · 오늘 진도 ({editableBooks.length}권)
                              </span>
                              <button
                                type="button"
                                onClick={addBook}
                                className="inline-flex min-h-[30px] items-center gap-1 border border-black bg-white px-2.5 text-[11px] font-semibold text-black"
                              >
                                <Plus size={11} /> 교재 추가
                              </button>
                            </div>

                            {editableBooks.map(tb => {
                              const tbPct = getTextbookPct(tb);
                              return (
                                <div
                                  key={tb.id}
                                  className="space-y-2.5 border border-[#E4E4E4] bg-white p-3"
                                >
                                  <div className="flex items-center gap-2">
                                    <input
                                      type="text"
                                      value={tb.title}
                                      onChange={e => updateBookField(tb.id, { title: e.target.value })}
                                      placeholder="교재명 (예: 쎈 공통수학1)"
                                      className="min-h-[38px] min-w-0 flex-1 border-b border-[#D4D4D4] bg-transparent py-1 text-[16px] font-semibold text-black focus:border-black focus:outline-none"
                                    />
                                    <select
                                      value={tb.role || "정규수업"}
                                      onChange={e => updateBookField(tb.id, { role: e.target.value })}
                                      className="min-h-[36px] border border-[#E0E0E0] bg-[#FAFAFA] px-2 text-[14px] text-black"
                                    >
                                      {TEXTBOOK_ROLES.map(r => (
                                        <option key={r} value={r}>
                                          {r}
                                        </option>
                                      ))}
                                    </select>
                                    {editableBooks.length > 1 && (
                                      <button
                                        type="button"
                                        onClick={() => removeBook(tb.id)}
                                        className="inline-flex h-9 w-9 shrink-0 items-center justify-center text-[#8C8C8C]"
                                        aria-label="교재 삭제"
                                      >
                                        <Trash2 size={14} />
                                      </button>
                                    )}
                                  </div>

                                  <input
                                    type="text"
                                    value={tb.progressScope}
                                    onChange={e =>
                                      updateBookField(tb.id, { progressScope: e.target.value })
                                    }
                                    placeholder="오늘 진도 (예: p.64~72 이차함수)"
                                    className="min-h-[38px] w-full border-b border-[#E0E0E0] bg-transparent py-1 text-[16px] text-black focus:border-black focus:outline-none"
                                  />

                                  <input
                                    type="text"
                                    value={tb.nextHomework}
                                    onChange={e =>
                                      updateBookField(tb.id, { nextHomework: e.target.value })
                                    }
                                    placeholder="다음 과제 (예: p.73~78 짝수번)"
                                    className="min-h-[38px] w-full border-b border-[#E0E0E0] bg-transparent py-1 text-[16px] text-black focus:border-black focus:outline-none"
                                  />

                                  <div className="flex items-center justify-between gap-2 pt-1 text-xs">
                                    <span className="font-mono-tabular text-[11px] text-[#757575]">
                                      페이지 ({tbPct}%)
                                    </span>
                                    <div className="flex items-center gap-1.5">
                                      <input
                                        type="number"
                                        inputMode="numeric"
                                        min={0}
                                        value={tb.completedPage}
                                        onChange={e =>
                                          updateBookField(tb.id, {
                                            completedPage: Math.max(0, Number(e.target.value) || 0),
                                          })
                                        }
                                        className="min-h-[36px] w-16 border border-[#E0E0E0] bg-[#FAFAFA] px-2 text-center font-mono-tabular text-[16px]"
                                      />
                                      <span className="text-[#A9A9A9]">/</span>
                                      <input
                                        type="number"
                                        inputMode="numeric"
                                        min={1}
                                        value={tb.totalPages}
                                        onChange={e =>
                                          updateBookField(tb.id, {
                                            totalPages: Math.max(1, Number(e.target.value) || 180),
                                          })
                                        }
                                        className="min-h-[36px] w-16 border border-[#E0E0E0] bg-[#FAFAFA] px-2 text-center font-mono-tabular text-[16px]"
                                      />
                                    </div>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        )}

                        {commentEnabled && (
                          <div>
                            <label className="font-mono-tabular text-[10px] font-semibold text-[#757575]">
                              담당 선생님 일일 코멘트
                            </label>
                            <textarea
                              rows={2}
                              value={rec?.memo || ""}
                              onChange={e => upsertDailyDirect(stu.id, { memo: e.target.value })}
                              placeholder="오늘 수업 특이사항이나 학부모 전달 메모"
                              className="mt-1.5 w-full border border-[#E0E0E0] bg-white p-2.5 text-[16px] text-black focus:border-black focus:outline-none"
                            />
                          </div>
                        )}

                        {enabledCustom.length > 0 && (
                          <div className="space-y-2">
                            <div className="font-mono-tabular text-[10px] font-semibold text-[#757575]">
                              학원 맞춤 항목
                            </div>
                            {enabledCustom.map(cb => {
                              const curVal = rec?.customBlockValues?.[cb.id];
                              if (cb.type === "check") {
                                const checked = Boolean(curVal);
                                return (
                                  <button
                                    key={cb.id}
                                    type="button"
                                    onClick={() =>
                                      upsertDailyDirect(stu.id, {
                                        customBlockValues: {
                                          ...(rec?.customBlockValues || {}),
                                          [cb.id]: !checked,
                                        },
                                      })
                                    }
                                    className={`flex min-h-[42px] w-full items-center justify-between border px-3 text-xs font-semibold ${
                                      checked
                                        ? "border-black bg-black text-white"
                                        : "border-[#E0E0E0] bg-white text-[#444444]"
                                    }`}
                                  >
                                    <span>{cb.label}</span>
                                    <span>{checked ? "✓ 완료" : "미완료"}</span>
                                  </button>
                                );
                              }
                              return (
                                <div key={cb.id} className="border border-[#E0E0E0] bg-white px-3 py-2">
                                  <label className="font-mono-tabular text-[10px] text-[#757575]">
                                    {cb.label} {cb.unit ? `(${cb.unit})` : ""}
                                  </label>
                                  <input
                                    type={cb.type === "number" ? "number" : "text"}
                                    inputMode={cb.type === "number" ? "decimal" : "text"}
                                    value={curVal === undefined ? "" : String(curVal)}
                                    onChange={e =>
                                      upsertDailyDirect(stu.id, {
                                        customBlockValues: {
                                          ...(rec?.customBlockValues || {}),
                                          [cb.id]:
                                            cb.type === "number"
                                              ? e.target.value === ""
                                                ? ""
                                                : Number(e.target.value)
                                              : e.target.value,
                                        },
                                      })
                                    }
                                    placeholder={cb.placeholder || "입력"}
                                    className="mt-1 min-h-[36px] w-full border-b border-[#E0E0E0] bg-transparent py-1 text-[16px] text-black focus:border-black focus:outline-none"
                                  />
                                </div>
                              );
                            })}
                          </div>
                        )}

                        <div className="flex justify-end pt-1">
                          <Link
                            href="/studio"
                            className="inline-flex min-h-[38px] items-center gap-1 border border-black bg-white px-3.5 text-xs font-semibold text-black"
                          >
                            리포트 만들기 <ArrowUpRight size={13} />
                          </Link>
                        </div>
                      </div>
                    )}
                  </>
                )}
              </article>
            );
          })}
        </div>
      )}

      {/* Bottom Sheet Add Class / Add Student Modal */}
      {showAddModal && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/40"
          onClick={() => setShowAddModal(null)}
        >
          <div
            className="w-full border-t border-black bg-white p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))]"
            onClick={e => e.stopPropagation()}
          >
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-base font-bold text-black">
                {showAddModal === "class" ? "새 반 추가" : "새 학생 등록"}
              </h3>
              <button
                type="button"
                onClick={() => setShowAddModal(null)}
                className="inline-flex h-9 w-9 items-center justify-center border border-[#E8E8E8] text-black"
                aria-label="닫기"
              >
                <X size={16} />
              </button>
            </div>

            {showAddModal === "class" ? (
              <form onSubmit={handleAddClass} className="space-y-4">
                <input
                  autoFocus
                  type="text"
                  value={newClassName}
                  onChange={e => setNewClassName(e.target.value)}
                  placeholder="예: 고1 심화 A반"
                  className="min-h-[44px] w-full border border-[#D4D4D4] px-3 text-[16px] text-black focus:border-black focus:outline-none"
                />
                <button
                  type="submit"
                  className="min-h-[46px] w-full bg-black text-sm font-semibold text-white"
                >
                  반 추가하기
                </button>
              </form>
            ) : (
              <form onSubmit={handleAddStudent} className="space-y-3">
                <input
                  autoFocus
                  type="text"
                  value={newStuName}
                  onChange={e => setNewStuName(e.target.value)}
                  placeholder="학생 이름 (필수)"
                  className="min-h-[44px] w-full border border-[#D4D4D4] px-3 text-[16px] text-black focus:border-black focus:outline-none"
                />
                <div className="grid grid-cols-2 gap-2">
                  <select
                    value={newStuGrade}
                    onChange={e => setNewStuGrade(e.target.value)}
                    className="min-h-[44px] border border-[#D4D4D4] bg-white px-3 text-[16px] text-black"
                  >
                    {["초4", "초5", "초6", "중1", "중2", "중3", "고1", "고2", "고3"].map(g => (
                      <option key={g} value={g}>
                        {g}
                      </option>
                    ))}
                  </select>
                  <input
                    type="text"
                    value={newStuSchool}
                    onChange={e => setNewStuSchool(e.target.value)}
                    placeholder="학교명 (선택)"
                    className="min-h-[44px] border border-[#D4D4D4] px-3 text-[16px] text-black focus:border-black focus:outline-none"
                  />
                </div>
                {state.classes.length > 0 && (
                  <select
                    value={newStuClassId}
                    onChange={e => setNewStuClassId(e.target.value)}
                    className="min-h-[44px] w-full border border-[#D4D4D4] bg-white px-3 text-[16px] text-black"
                  >
                    {state.classes.map(c => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                )}
                <button
                  type="submit"
                  className="min-h-[46px] w-full bg-black text-sm font-semibold text-white"
                >
                  학생 등록하기
                </button>
              </form>
            )}
          </div>
        </div>
      )}

      <LearningBlocksModal open={showBlocksModal} onClose={() => setShowBlocksModal(false)} />
      <GradedWorkbookModal
        open={showGradeModal}
        onClose={() => setShowGradeModal(false)}
        defaultClassId={selectedClassId !== "all" ? selectedClassId : undefined}
        onAppliedNotice={flashToast}
      />
    </div>
  );
}
