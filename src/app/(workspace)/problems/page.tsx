"use client";

import { useMemo, useRef, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { ImagePlus, Loader2, Printer, Trash2 } from "lucide-react";
import { useUnidesk } from "@/core/store/UnideskStoreProvider";
import { authFetch } from "@/core/auth/auth-fetch";
import { CHOICE_LABELS, renderMathHtml } from "@/core/utils/math-format";
import { ScrambleText } from "@/components/motion/MathiPrimitives";
import TypingStudioWorkspace from "@/components/typing/TypingStudioWorkspace";
import type { MathProblemItem } from "@/core/types";

function MathHtml({ text, className = "" }: { text: string; className?: string }) {
  return <div className={className} dangerouslySetInnerHTML={{ __html: renderMathHtml(text || "") }} />;
}

export default function ProblemStudioPage() {
  const { state, addProblemsDirect, deleteProblemDirect, updateExamStyleDirect } = useUnidesk();

  const [viewMode, setViewMode] = useState<"cards" | "paper" | "typing">("cards");
  const [grade, setGrade] = useState<1 | 2 | 3>(1);
  const [difficulty, setDifficulty] = useState<"하" | "중" | "상" | "킬러">("상");
  const [transformKind, setTransformKind] = useState<"twin" | "modified" | "clinic">("twin");
  const [count, setCount] = useState(2);
  const [prompt, setPrompt] = useState("이차함수의 제한된 범위 최대·최소 4점 기출 스타일 쌍둥이 변형");
  const [seedStudentId, setSeedStudentId] = useState<string>("");
  const [seedImage, setSeedImage] = useState<{ base64: string; mimeType: string; name: string } | null>(null);
  const [generating, setGenerating] = useState(false);
  const [statusMsg, setStatusMsg] = useState("");
  const [openSolutionIds, setOpenSolutionIds] = useState<Record<string, boolean>>({});
  const fileRef = useRef<HTMLInputElement>(null);

  const studentsWithWrong = useMemo(() => {
    return state.students
      .map(s => {
        const rec = state.dailyRecords.find(r => r.studentId === s.id && r.wrongUnits.length > 0);
        return rec ? { student: s, wrongUnits: rec.wrongUnits } : null;
      })
      .filter((x): x is NonNullable<typeof x> => Boolean(x));
  }, [state.students, state.dailyRecords]);

  function handleSelectClinicStudent(studentId: string) {
    setSeedStudentId(studentId);
    const match = studentsWithWrong.find(x => x.student.id === studentId);
    if (match) {
      setTransformKind("clinic");
      const g = match.student.grade.includes("3") ? 3 : match.student.grade.includes("2") ? 2 : 1;
      setGrade(g as 1 | 2 | 3);
      setPrompt(
        `${match.student.name} 학생 오답 단원(${match.wrongUnits.join(", ")}) 집중 쌍둥이 클리닉 문항 출제`
      );
    }
  }

  function handleSeedFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        setSeedImage({ base64: reader.result, mimeType: file.type || "image/png", name: file.name });
      }
    };
    reader.readAsDataURL(file);
    e.target.value = "";
  }

  async function handleGenerate(e: React.FormEvent) {
    e.preventDefault();
    setGenerating(true);
    setStatusMsg("PASS 1: Gemini 4 고추론 변형 출제 → PASS 2: 독립 재풀이 수학 검산 중…");
    try {
      const stu = state.students.find(s => s.id === seedStudentId);
      const res = await authFetch("/api/problems/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prompt,
          grade,
          difficulty,
          count,
          transformKind,
          studentName: stu?.name,
          imageBase64: seedImage?.base64,
          imageMimeType: seedImage?.mimeType,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        problems?: Omit<MathProblemItem, "id" | "createdAt">[];
        modelUsed?: string;
        error?: string;
      };
      if (!res.ok) {
        setStatusMsg(data.error || `문항 생성이 거부되었습니다 (HTTP ${res.status})`);
        return;
      }
      if (Array.isArray(data.problems) && data.problems.length > 0) {
        addProblemsDirect(data.problems);
        setStatusMsg(
          `DONE: ${data.problems.length}문항 출제 및 2-Pass 검산 통과 (${data.modelUsed || "gemini-4-neon"})`
        );
      }
    } catch {
      setStatusMsg("문항 생성 중 오류가 발생했습니다.");
    } finally {
      setGenerating(false);
    }
  }

  return (
    <div className="space-y-7">
      {/* Header + Inline View Switcher */}
      <div className="no-print flex flex-col justify-between gap-4 border-b border-[#E8E8E8] pb-5 sm:flex-row sm:items-end">
        <div>
          <div className="flex items-center gap-2 font-mono-tabular text-[11px] text-[#757575]">
            <span className="inline-block h-1.5 w-1.5 bg-accent" />
            04 — <ScrambleText text="TWIN MATH STUDIO (2-PASS)" />
          </div>
          <h1 className="mt-2 text-2xl font-semibold tracking-[-0.03em] text-black">
            AI 문제 · 쌍둥이 시험지 스튜디오
          </h1>
        </div>

        <div className="flex items-center gap-5 text-xs">
          <button
            type="button"
            onClick={() => setViewMode("cards")}
            className={`pb-1 transition-colors ${
              viewMode === "cards"
                ? "border-b-2 border-accent font-semibold text-black"
                : "text-[#8C8C8C] hover:text-black"
            }`}
          >
            문항 보관함 ({state.problems.length})
          </button>
          <button
            type="button"
            onClick={() => setViewMode("paper")}
            className={`pb-1 transition-colors ${
              viewMode === "paper"
                ? "border-b-2 border-accent font-semibold text-black"
                : "text-[#8C8C8C] hover:text-black"
            }`}
          >
            시험지 조판 프리뷰
          </button>
          <button
            type="button"
            onClick={() => setViewMode("typing")}
            className={`pb-1 transition-colors ${
              viewMode === "typing"
                ? "border-b-2 border-accent font-semibold text-black"
                : "text-[#8C8C8C] hover:text-black"
            }`}
          >
            시험지 타이핑
          </button>
          {viewMode === "paper" && (
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 bg-black px-3.5 py-1.5 font-medium text-white hover:bg-accent-hover hover:text-accent-hover-fg"
            >
              <Printer size={13} /> 인쇄 / PDF
            </button>
          )}
        </div>
      </div>

      {/* Twin / Clinic Generator Panel (shown in Archive & Paper modes) */}
      {viewMode !== "typing" && (
      <form onSubmit={handleGenerate} className="no-print space-y-5 border border-[#E8E8E8] bg-white p-6">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E8E8E8] pb-3 font-mono-tabular text-[10px]">
          <span className="font-semibold text-black">GEMINI 4 REASONING · 1:1 TWIN GENERATOR</span>
          <span className="text-accent">● 2-PASS INDEPENDENT VERIFICATION ACTIVE</span>
        </div>

        {studentsWithWrong.length > 0 && (
          <div className="flex flex-wrap items-center gap-4 text-xs">
            <span className="font-mono-tabular text-[10px] text-[#A9A9A9]">CLINIC SEED:</span>
            {studentsWithWrong.map(({ student, wrongUnits }) => (
              <button
                key={student.id}
                type="button"
                onClick={() => handleSelectClinicStudent(student.id)}
                className={`transition-colors ${
                  seedStudentId === student.id
                    ? "font-semibold text-accent underline underline-offset-4"
                    : "text-[#757575] hover:text-black"
                }`}
              >
                {student.name} ({wrongUnits[0]})
              </button>
            ))}
          </div>
        )}

        <div className="grid gap-4 sm:grid-cols-12">
          <div className="sm:col-span-2">
            <label className="font-mono-tabular text-[10px] text-[#A9A9A9]">GRADE</label>
            <select
              value={grade}
              onChange={e => setGrade(Number(e.target.value) as 1 | 2 | 3)}
              className="mt-1 w-full border-b border-[#D1D1D1] bg-transparent py-1.5 text-xs font-medium focus:border-black focus:outline-none"
            >
              <option value={1}>고1 (공통수학)</option>
              <option value={2}>고2 (수1·수2)</option>
              <option value={3}>고3 (미적·수능)</option>
            </select>
          </div>
          <div className="sm:col-span-2">
            <label className="font-mono-tabular text-[10px] text-[#A9A9A9]">DIFFICULTY</label>
            <select
              value={difficulty}
              onChange={e => setDifficulty(e.target.value as "하" | "중" | "상" | "킬러")}
              className="mt-1 w-full border-b border-[#D1D1D1] bg-transparent py-1.5 text-xs font-medium focus:border-black focus:outline-none"
            >
              <option value="하">하 (기초)</option>
              <option value="중">중 (표준)</option>
              <option value="상">상 (4점)</option>
              <option value="킬러">킬러 (22·30번)</option>
            </select>
          </div>
          <div className="sm:col-span-3">
            <label className="font-mono-tabular text-[10px] text-[#A9A9A9]">TRANSFORM</label>
            <select
              value={transformKind}
              onChange={e => setTransformKind(e.target.value as "twin" | "modified" | "clinic")}
              className="mt-1 w-full border-b border-[#D1D1D1] bg-transparent py-1.5 text-xs font-medium focus:border-black focus:outline-none"
            >
              <option value="twin">1:1 쌍둥이 (구조 보존)</option>
              <option value="modified">조건 변형 (심화 확장)</option>
              <option value="clinic">학생 오답 클리닉</option>
            </select>
          </div>
          <div className="sm:col-span-2">
            <label className="font-mono-tabular text-[10px] text-[#A9A9A9]">COUNT</label>
            <select
              value={count}
              onChange={e => setCount(Number(e.target.value))}
              className="mt-1 w-full border-b border-[#D1D1D1] bg-transparent py-1.5 font-mono-tabular text-xs font-medium focus:border-black focus:outline-none"
            >
              {[1, 2, 3, 4, 5].map(n => (
                <option key={n} value={n}>
                  0{n} 문항
                </option>
              ))}
            </select>
          </div>
          <div className="flex items-end sm:col-span-3">
            <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={handleSeedFile} />
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="inline-flex w-full items-center justify-center gap-1.5 border border-[#D1D1D1] py-1.5 text-xs text-[#757575] transition-colors hover:border-black hover:text-black"
            >
              <ImagePlus size={13} /> {seedImage ? seedImage.name.slice(0, 14) : "기출 이미지 첨부"}
            </button>
          </div>
        </div>

        <div className="flex items-center gap-3 border-b border-black pb-2">
          <input
            type="text"
            value={prompt}
            onChange={e => setPrompt(e.target.value)}
            placeholder="단원, 기출 번호(예: 2025 6평 15번 스타일) 또는 변형 조건을 입력하세요…"
            className="flex-1 bg-transparent text-xs text-black placeholder:text-[#A9A9A9] focus:outline-none"
          />
          <button
            type="submit"
            disabled={generating}
            className="inline-flex items-center gap-1.5 bg-black px-5 py-2 font-mono-tabular text-[11px] font-medium text-white transition-colors hover:bg-accent-hover hover:text-accent-hover-fg disabled:opacity-40"
          >
            {generating && <Loader2 size={12} className="animate-spin" />}
            {generating ? "VERIFYING…" : "GENERATE +"}
          </button>
        </div>

        {statusMsg && (
          <div className="border-l-2 border-accent bg-[#FAFAFA] px-3 py-2 font-mono-tabular text-[11px] text-black">
            {statusMsg}
          </div>
        )}
      </form>
      )}

      {/* VIEW 1: Problem Archive / VIEW 2: Exam Paper / VIEW 3: Exam Typing Studio */}
      <AnimatePresence mode="wait">
        {viewMode === "typing" ? (
          <motion.div key="typing" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
            <TypingStudioWorkspace />
          </motion.div>
        ) : viewMode === "cards" ? (
          <motion.div key="cards" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="space-y-4">
            {state.problems.map((prob, idx) => (
              <article key={prob.id} className="border border-[#E8E8E8] bg-white p-6">
                <div className="flex flex-wrap items-start justify-between gap-2 border-b border-[#E8E8E8] pb-3.5">
                  <div>
                    <div className="flex flex-wrap items-center gap-3 font-mono-tabular text-[10px]">
                      <span className="font-semibold text-black">NO.{String(idx + 1).padStart(2, "0")}</span>
                      <span className="text-[#757575]">고{prob.grade} · {prob.subject}</span>
                      <span className="text-[#757575]">{prob.difficulty} ({prob.points})</span>
                      {prob.verificationStatus === "verified" && (
                        <span className="font-semibold text-accent">● 2-PASS VERIFIED</span>
                      )}
                    </div>
                    <h3 className="mt-1.5 text-sm font-semibold text-black">{prob.title}</h3>
                    <p className="text-[11px] text-[#A9A9A9]">
                      {prob.sourceLabel} {prob.verificationNote ? `· ${prob.verificationNote}` : ""}
                    </p>
                  </div>
                  <div className="flex items-center gap-3 text-xs">
                    <button
                      type="button"
                      onClick={() =>
                        setOpenSolutionIds(prev => ({ ...prev, [prob.id]: !prev[prob.id] }))
                      }
                      className="font-mono-tabular text-[11px] text-[#757575] hover:text-accent"
                    >
                      {openSolutionIds[prob.id] ? "SOLUTION −" : "SOLUTION +"}
                    </button>
                    <button
                      type="button"
                      onClick={() => deleteProblemDirect(prob.id)}
                      className="text-[#A9A9A9] hover:text-black"
                      aria-label="문항 삭제"
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                </div>

                <div className="mt-4 space-y-3 text-sm leading-relaxed text-black">
                  <MathHtml text={prob.question} />
                  {prob.figureSvg && (
                    <div
                      className="my-3 border border-[#E8E8E8] bg-[#FAFAFA] p-4"
                      dangerouslySetInnerHTML={{ __html: prob.figureSvg }}
                    />
                  )}
                  {prob.boxContent && (
                    <div className="border border-black bg-[#FAFAFA] p-3.5 text-xs leading-relaxed">
                      <div className="mb-1 text-center font-mono-tabular text-[10px] text-[#757575]">
                        〈 보 기 〉
                      </div>
                      <MathHtml text={prob.boxContent} />
                    </div>
                  )}
                  {prob.choices.length > 0 && (
                    <div className="grid grid-cols-2 gap-2 pt-1 text-xs sm:grid-cols-5">
                      {prob.choices.map((ch, cIdx) => (
                        <div key={cIdx} className="flex items-baseline gap-1.5 border border-[#F0F0F0] px-2.5 py-2">
                          <span className="text-[#757575]">{CHOICE_LABELS[cIdx]}</span>
                          <MathHtml text={ch} />
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {openSolutionIds[prob.id] && (
                  <div className="mt-4 border-l-2 border-accent bg-[#FAFAFA] p-4 text-xs leading-relaxed text-[#161715]">
                    <div className="mb-2 font-mono-tabular text-[11px] font-semibold text-accent">
                      ANSWER: {prob.answer}
                    </div>
                    <MathHtml text={prob.solution} />
                  </div>
                )}
              </article>
            ))}
          </motion.div>
        ) : (
          /* VIEW 2: Printable CSAT 2-Column Exam Paper */
          <motion.div key="paper" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="space-y-4">
            <div className="no-print flex flex-wrap items-center gap-5 border border-[#E8E8E8] bg-white p-4 text-xs">
              <span className="font-mono-tabular text-[10px] text-[#A9A9A9]">PAPER CONFIG:</span>
              <input
                type="text"
                value={state.examPaperStyle.title}
                onChange={e => updateExamStyleDirect({ title: e.target.value })}
                className="w-64 border-b border-[#D1D1D1] py-1 text-xs font-medium focus:border-black focus:outline-none"
              />
              <select
                value={state.examPaperStyle.columns}
                onChange={e => updateExamStyleDirect({ columns: Number(e.target.value) as 1 | 2 })}
                className="border-b border-[#D1D1D1] bg-transparent py-1 text-xs"
              >
                <option value={2}>2단 (수능형)</option>
                <option value={1}>1단 (클리닉형)</option>
              </select>
              <label className="inline-flex items-center gap-1.5 text-[#757575]">
                <input
                  type="checkbox"
                  checked={state.examPaperStyle.showSolutions}
                  onChange={e => updateExamStyleDirect({ showSolutions: e.target.checked })}
                />
                정답·해설 포함
              </label>
            </div>

            <div className="mx-auto max-w-[820px] border border-black bg-white p-8">
              <div className="border-b-4 border-double border-black pb-4 text-center">
                <div className="flex items-center justify-between text-xs font-semibold text-black">
                  <span className="border border-black px-2.5 py-0.5">{state.examPaperStyle.headerLeft}</span>
                  <span className="text-[#757575]">{state.examPaperStyle.subtitle}</span>
                  <span className="border border-black px-2.5 py-0.5">{state.examPaperStyle.headerRight}</span>
                </div>
                <h2
                  className="mt-3 text-2xl font-bold tracking-tight text-black"
                  style={{ fontFamily: "'Noto Serif KR', serif" }}
                >
                  {state.examPaperStyle.title}
                </h2>
              </div>

              <div
                className={`mt-6 grid gap-8 ${
                  state.examPaperStyle.columns === 2
                    ? "grid-cols-1 divide-y divide-[#E8E8E8] md:grid-cols-2 md:divide-y-0"
                    : "grid-cols-1"
                }`}
              >
                {state.problems.map((prob, i) => (
                  <div
                    key={prob.id}
                    className="space-y-2.5 pt-2 text-[13px] leading-relaxed text-black"
                    style={{
                      paddingBottom: state.examPaperStyle.solutionSpacePx,
                      fontFamily: "'Noto Serif KR', serif",
                    }}
                  >
                    <div className="flex items-baseline gap-2">
                      <span className="text-base font-bold">{i + 1}.</span>
                      <MathHtml text={`${prob.question} [${prob.points}]`} />
                    </div>
                    {prob.figureSvg && (
                      <div className="my-2" dangerouslySetInnerHTML={{ __html: prob.figureSvg }} />
                    )}
                    {prob.boxContent && (
                      <div className="border border-black p-3 text-xs">
                        <div className="mb-1 text-center font-bold">〈 보 기 〉</div>
                        <MathHtml text={prob.boxContent} />
                      </div>
                    )}
                    {prob.choices.length > 0 && (
                      <div className="grid grid-cols-3 gap-x-3 gap-y-1.5 pt-1 text-xs">
                        {prob.choices.map((ch, cIdx) => (
                          <div key={cIdx} className="flex items-baseline gap-1">
                            <span>{CHOICE_LABELS[cIdx]}</span>
                            <MathHtml text={ch} />
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>

              {state.examPaperStyle.showSolutions && (
                <div className="mt-8 border-t-2 border-black pt-5">
                  <div className="mb-3 font-mono-tabular text-xs font-semibold text-black">
                    ANSWER KEY & SOLUTIONS
                  </div>
                  <div className="space-y-3 text-xs leading-relaxed text-[#161715]">
                    {state.problems.map((prob, i) => (
                      <div key={prob.id} className="border-b border-[#E8E8E8] pb-3">
                        <div className="font-semibold text-black">
                          {i + 1}번 정답: {prob.answer} ({prob.unit})
                        </div>
                        <MathHtml text={prob.solution} className="mt-1" />
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="mt-6 text-center font-mono-tabular text-[10px] text-[#A9A9A9]">
                {state.examPaperStyle.footerText}
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
