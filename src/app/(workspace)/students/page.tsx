"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { motion, AnimatePresence } from "framer-motion";
import { ArrowUpRight, ChevronDown, Upload } from "lucide-react";
import { useUnidesk } from "@/core/store/UnideskStoreProvider";
import { todayIso } from "@/core/data/seed-data";
import { ScrambleText } from "@/components/motion/MathiPrimitives";
import { RosterImportModal } from "@/components/students/RosterImportModal";
import type { AttendanceStatus, HomeworkStatus } from "@/core/types";

const ATT_CYCLE: AttendanceStatus[] = ["", "출석", "지각", "결석", "조퇴"];
const HW_CYCLE: HomeworkStatus[] = ["", "O", "△", "X"];

export default function UnifiedStudentsPage() {
  const {
    state,
    upsertDailyDirect,
    addClassDirect,
    addStudentDirect,
    sendCopilotPrompt,
    copilotBusy,
    setCopilotOpen,
  } = useUnidesk();

  const [selectedClassId, setSelectedClassId] = useState<string>("all");
  const [search, setSearch] = useState("");
  const [expandedStudentId, setExpandedStudentId] = useState<string | null>(null);
  const [aiLine, setAiLine] = useState("");
  const [showAddModal, setShowAddModal] = useState<"class" | "student" | null>(null);
  const [showImportModal, setShowImportModal] = useState(false);
  const [importNotice, setImportNotice] = useState("");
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
      classId: newStuClassId || state.classes[0]?.id || "cls-1",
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
            onClick={() => setShowImportModal(true)}
            className="inline-flex items-center gap-1.5 border border-black bg-white px-3.5 py-2 font-medium text-black transition-colors hover:bg-black hover:text-white"
          >
            <Upload size={13} /> 파일 일괄 등록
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

      {importNotice && (
        <div className="flex items-center justify-between border-l-2 border-accent bg-[#FAFAFA] px-4 py-2.5 text-xs text-black">
          <span>{importNotice}</span>
          <button
            type="button"
            onClick={() => setImportNotice("")}
            className="font-mono-tabular text-[10px] text-[#757575] hover:text-black"
          >
            닫기
          </button>
        </div>
      )}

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
                  value={newStuClassId || state.classes[0]?.id}
                  onChange={e => setNewStuClassId(e.target.value)}
                  className="border-b border-[#D1D1D1] bg-transparent py-1.5 text-xs focus:border-black focus:outline-none"
                >
                  {state.classes.map(c => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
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
                  {["중1", "중2", "중3", "고1", "고2", "고3"].map(g => (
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

      {/* Hairline Unified Student Table */}
      <div className="overflow-x-auto border-t border-[#E8E8E8]">
        <table className="w-full min-w-[780px] border-collapse text-left text-xs">
          <thead>
            <tr className="border-b border-[#E8E8E8] font-mono-tabular text-[10px] tracking-[0.06em] text-[#A9A9A9] uppercase">
              <th className="py-3 pr-3">Student</th>
              <th className="px-3 py-3 text-center">Att.</th>
              <th className="px-3 py-3 text-center">HW</th>
              <th className="px-3 py-3">Wrong Clinic</th>
              <th className="px-3 py-3">Latest Exam</th>
              <th className="px-3 py-3">Progress</th>
              <th className="py-3 pl-3 text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#E8E8E8]">
            {filteredStudents.length === 0 && (
              <tr>
                <td colSpan={7} className="py-14 text-center text-xs text-[#757575]">
                  <p>
                    등록된 학생이 없습니다. 상단의 <strong className="text-black">Student +</strong> 버튼이나
                    엑셀·PDF·이미지 파일로 한 번에 등록해 보세요.
                  </p>
                  <button
                    type="button"
                    onClick={() => setShowImportModal(true)}
                    className="mt-3 inline-flex items-center gap-1.5 bg-black px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-accent-hover hover:text-accent-hover-fg"
                  >
                    <Upload size={13} /> 엑셀 · PDF · 이미지로 일괄 등록
                  </button>
                </td>
              </tr>
            )}
            {filteredStudents.map((stu, idx) => {
              const rec = recordMap.get(stu.id);
              const att = rec?.attendance || "";
              const hw = rec?.homework || "";
              const latestExam = rec?.exams?.[rec.exams.length - 1];
              const pct =
                rec && rec.totalPages > 0
                  ? Math.min(100, Math.round((rec.completedPage / rec.totalPages) * 100))
                  : 0;
              const isExpanded = expandedStudentId === stu.id;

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

                    <td className="px-3 py-3.5 text-center">
                      <button
                        type="button"
                        onClick={() => cycleAttendance(stu.id, att)}
                        className={`min-w-[46px] border px-2 py-0.5 text-[11px] font-medium transition-colors ${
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

                    <td className="px-3 py-3.5 text-center">
                      <button
                        type="button"
                        onClick={() => cycleHomework(stu.id, hw)}
                        className={`w-8 border py-0.5 font-mono-tabular text-[11px] font-semibold transition-colors ${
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

                    <td className="px-3 py-3.5">
                      {rec && rec.totalWrong > 0 ? (
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() =>
                              upsertDailyDirect(stu.id, {
                                wrongCompleted: !rec.wrongCompleted,
                                correctedCount: !rec.wrongCompleted ? rec.totalWrong : rec.correctedCount,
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

                    <td className="px-3 py-3.5 font-mono-tabular">
                      {latestExam ? (
                        <div>
                          <span className="font-semibold text-black">
                            {latestExam.score}/{latestExam.maxScore}
                          </span>
                          <div className="font-sans text-[10px] text-[#757575]">{latestExam.name}</div>
                        </div>
                      ) : (
                        <span className="text-[#A9A9A9]">—</span>
                      )}
                    </td>

                    <td className="px-3 py-3.5">
                      <div className="max-w-[190px]">
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="truncate font-medium text-black">
                            {rec?.bookTitle || "교재 미지정"}
                          </span>
                          <span className="font-mono-tabular text-[10px] text-accent">{pct}%</span>
                        </div>
                        <div className="mt-1 h-[2px] w-full bg-[#E8E8E8]">
                          <div className="h-full bg-accent" style={{ width: `${pct}%` }} />
                        </div>
                        <div className="mt-1 truncate text-[10px] text-[#757575]">
                          {rec?.progressScope || "오늘 진도 미입력"}
                        </div>
                      </div>
                    </td>

                    <td className="py-3.5 pl-3 text-right">
                      <div className="inline-flex items-center gap-3 text-[11px]">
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
                      <td colSpan={7} className="px-6 py-4">
                        <div className="grid gap-4 sm:grid-cols-4">
                          <div>
                            <label className="font-mono-tabular text-[10px] text-[#A9A9A9]">
                              TODAY SCOPE
                            </label>
                            <input
                              type="text"
                              value={rec?.progressScope || ""}
                              onChange={e => upsertDailyDirect(stu.id, { progressScope: e.target.value })}
                              placeholder="p.64~72 이차함수"
                              className="mt-1 w-full border-b border-[#D1D1D1] bg-transparent py-1 text-xs focus:border-black focus:outline-none"
                            />
                          </div>
                          <div>
                            <label className="font-mono-tabular text-[10px] text-[#A9A9A9]">
                              NEXT HOMEWORK
                            </label>
                            <input
                              type="text"
                              value={rec?.nextHomework || ""}
                              onChange={e => upsertDailyDirect(stu.id, { nextHomework: e.target.value })}
                              placeholder="p.73~78 짝수번"
                              className="mt-1 w-full border-b border-[#D1D1D1] bg-transparent py-1 text-xs focus:border-black focus:outline-none"
                            />
                          </div>
                          <div>
                            <label className="font-mono-tabular text-[10px] text-[#A9A9A9]">
                              COMPLETED PAGE
                            </label>
                            <input
                              type="number"
                              value={rec?.completedPage ?? 0}
                              onChange={e =>
                                upsertDailyDirect(stu.id, { completedPage: Number(e.target.value) || 0 })
                              }
                              className="mt-1 w-full border-b border-[#D1D1D1] bg-transparent py-1 font-mono-tabular text-xs focus:border-black focus:outline-none"
                            />
                          </div>
                          <div>
                            <label className="font-mono-tabular text-[10px] text-[#A9A9A9]">
                              KAKAO RECIPIENT · MEMO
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
      <RosterImportModal
        open={showImportModal}
        onClose={() => setShowImportModal(false)}
        onImported={({ addedClasses, addedStudents, skippedDuplicates }) => {
          const parts = [
            addedClasses > 0 ? `신규 반 ${addedClasses}개 생성` : "",
            `학생 ${addedStudents}명 등록 완료`,
            skippedDuplicates > 0 ? `(중복 ${skippedDuplicates}명 제외)` : "",
          ].filter(Boolean);
          setImportNotice(parts.join(" · "));
        }}
      />
    </div>
  );
}
