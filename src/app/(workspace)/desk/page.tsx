"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import dayjs from "dayjs";
import "dayjs/locale/ko";
import { ArrowUpRight, Check, Plus, Undo2 } from "lucide-react";
import { useUnidesk } from "@/core/store/UnideskStoreProvider";
import { todayIso } from "@/core/data/seed-data";
import { ScrambleText } from "@/components/motion/MathiPrimitives";

dayjs.locale("ko");

export default function TodayDeskPage() {
  const {
    state,
    hydrated,
    sendCopilotPrompt,
    copilotBusy,
    revertAction,
    setCopilotOpen,
    pushCopilotGuideOnce,
    addMemoDirect,
    toggleMemoDirect,
  } = useUnidesk();
  const [quickCmd, setQuickCmd] = useState("");
  const [quickMemoTitle, setQuickMemoTitle] = useState("");
  const [quickMemoCat, setQuickMemoCat] = useState<"todo" | "handoff" | "plan">("todo");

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
  const todayDow = dayjs().day() === 0 ? 7 : dayjs().day();

  const todayClasses = state.classes.filter(c => c.scheduleDays.includes(todayDow));
  const todayClassIds = new Set(todayClasses.map(c => c.id));
  const todayStudents = state.students.filter(s => todayClassIds.has(s.classId));

  const recordByStudent = new Map(
    state.dailyRecords.filter(r => r.date === today).map(r => [r.studentId, r])
  );

  const missingRecords = todayStudents.filter(s => !recordByStudent.get(s.id)?.attendance);
  const unfinishedWrongStudents = state.students.filter(s => {
    const r = recordByStudent.get(s.id);
    return r && r.totalWrong > 0 && !r.wrongCompleted;
  });
  const pendingKakao = state.kakaoJobs.filter(j => j.status === "draft" || j.status === "approved");

  async function handleQuickRun(e: React.FormEvent) {
    e.preventDefault();
    if (!quickCmd.trim() || copilotBusy) return;
    setCopilotOpen(true);
    const text = quickCmd;
    setQuickCmd("");
    await sendCopilotPrompt(text);
  }

  return (
    <div className="space-y-10">
      {/* Editorial Header + 1-Line Underline AI Command */}
      <section className="border-b border-[#E8E8E8] pb-8">
        <div className="flex flex-wrap items-center justify-between gap-2 font-mono-tabular text-[11px] text-[#757575]">
          <span className="inline-flex items-center gap-2">
            <span className="inline-block h-1.5 w-1.5 bg-accent" />
            01 — <ScrambleText text="TODAY DESK" />
          </span>
          <span>{dayjs().format("YYYY.MM.DD (ddd)")}</span>
        </div>

        <div className="mt-4 flex flex-col justify-between gap-6 lg:flex-row lg:items-end">
          <div>
            <h1 className="text-2xl font-semibold tracking-[-0.03em] text-black sm:text-[32px] sm:leading-[1.2]">
              {state.settings.directorName} 선생님,
              <br />
              오늘 수업을 AI가 정리해 두었습니다.
            </h1>
          </div>
          <div className="flex items-center gap-5 text-xs">
            <Link
              href="/students"
              className="inline-flex items-center gap-1 text-[#757575] transition-colors hover:text-black"
            >
              학생 시트 <ArrowUpRight size={13} />
            </Link>
            <Link
              href="/studio"
              className="inline-flex items-center gap-1 bg-black px-4 py-2 font-medium text-white transition-colors hover:bg-accent-hover hover:text-accent-hover-fg"
            >
              만능 템플릿 · 카톡 <ArrowUpRight size={13} />
            </Link>
          </div>
        </div>

        {/* Minimal Underline Command Input */}
        <form onSubmit={handleQuickRun} className="mt-7 flex items-center gap-3 border-b border-black pb-2.5">
          <span className="font-mono-tabular text-xs font-semibold text-accent">AI &gt;</span>
          <input
            type="text"
            value={quickCmd}
            onChange={e => setQuickCmd(e.target.value)}
            placeholder='한 줄로 바로 지시하세요 — 예: "고1 심화 A반 전원 출석, 쎈 p.78 진도 반영하고 카톡 준비해줘"'
            className="flex-1 bg-transparent text-sm text-black placeholder:text-[#A9A9A9] focus:outline-none"
          />
          <button
            type="submit"
            disabled={copilotBusy || !quickCmd.trim()}
            className="bg-black px-4 py-1.5 font-mono-tabular text-[11px] font-medium text-white transition-colors hover:bg-accent-hover hover:text-accent-hover-fg disabled:opacity-25"
          >
            EXECUTE
          </button>
        </form>
      </section>

      {/* Hairline 4-Column Tabular KPI Strip */}
      <section className="grid grid-cols-2 border-b border-[#E8E8E8] pb-8 lg:grid-cols-4">
        {[
          {
            no: "01",
            label: "오늘 수업 반",
            value: `${String(todayClasses.length).padStart(2, "0")}`,
            unit: "개 반",
            sub: `총 ${todayStudents.length}명 예정`,
          },
          {
            no: "02",
            label: "출결 · 기록 미입력",
            value: `${String(missingRecords.length).padStart(2, "0")}`,
            unit: "명",
            sub: missingRecords.length ? missingRecords.map(s => s.name).join(", ") : "전원 입력 완료",
            highlight: missingRecords.length > 0,
          },
          {
            no: "03",
            label: "오답 클리닉 필요",
            value: `${String(unfinishedWrongStudents.length).padStart(2, "0")}`,
            unit: "명",
            sub: unfinishedWrongStudents.slice(0, 3).map(s => s.name).join(", ") || "모두 오답 완료",
            highlight: unfinishedWrongStudents.length > 0,
          },
          {
            no: "04",
            label: "카톡 발송 대기",
            value: `${String(pendingKakao.length).padStart(2, "0")}`,
            unit: "건",
            sub: "승인 후 PC 브리지 자동 전송",
          },
        ].map((kpi, i) => (
          <div
            key={kpi.no}
            className={`py-2 pr-6 ${i > 0 ? "lg:border-l lg:border-[#E8E8E8] lg:pl-6" : ""}`}
          >
            <div className="flex items-center justify-between font-mono-tabular text-[10px] text-[#A9A9A9]">
              <span>{kpi.no}</span>
              <span>{kpi.label}</span>
            </div>
            <div className="mt-3 flex items-baseline gap-1.5">
              <span
                className={`font-mono-tabular text-4xl font-semibold tracking-[-0.04em] ${
                  kpi.highlight ? "text-accent" : "text-black"
                }`}
              >
                {kpi.value}
              </span>
              <span className="text-xs text-[#757575]">{kpi.unit}</span>
            </div>
            <p className="mt-2 truncate text-[11px] text-[#757575]">{kpi.sub}</p>
          </div>
        ))}
      </section>

      {/* Asymmetric 2-Column Editorial Split */}
      <div className="grid gap-12 lg:grid-cols-12">
        {/* Left: AI 1-Click Automated Suggestions (Hover-Dimming Index) */}
        <section className="lg:col-span-7">
          <div className="flex items-center justify-between border-b border-[#E8E8E8] pb-3">
            <span className="font-mono-tabular text-[11px] font-semibold text-black">
              PROACTIVE AI ACTIONS
            </span>
            <span className="text-[11px] text-[#A9A9A9]">1클릭 실행</span>
          </div>

          <div className="mathi-index-list">
            {unfinishedWrongStudents.length > 0 && (
              <div className="mathi-index-row flex flex-col justify-between gap-3 border-b border-[#E8E8E8] py-5 sm:flex-row sm:items-center">
                <div>
                  <div className="font-mono-tabular text-[10px] text-accent">
                    01 · CLINIC GENERATOR
                  </div>
                  <h3 className="mt-1 text-sm font-medium text-black">
                    {unfinishedWrongStudents[0].name} 학생 오답 단원 쌍둥이 클리닉 2문항 출제
                  </h3>
                  <p className="mt-0.5 text-xs text-[#757575]">
                    미완료 단원:{" "}
                    {recordByStudent.get(unfinishedWrongStudents[0].id)?.wrongUnits.join(", ") || "이차함수"}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={copilotBusy}
                  onClick={() => {
                    setCopilotOpen(true);
                    void sendCopilotPrompt(
                      `${unfinishedWrongStudents[0].name} 오늘 오답 단원으로 쌍둥이 2문제 만들어줘`
                    );
                  }}
                  className="shrink-0 border border-black bg-white px-3.5 py-1.5 font-mono-tabular text-[11px] font-medium text-black transition-colors hover:border-accent hover:bg-accent-hover hover:text-accent-hover-fg"
                >
                  RUN +
                </button>
              </div>
            )}

            <div className="mathi-index-row flex flex-col justify-between gap-3 border-b border-[#E8E8E8] py-5 sm:flex-row sm:items-center">
              <div>
                <div className="font-mono-tabular text-[10px] text-[#757575]">
                  02 · REPORT + KAKAO QUEUE
                </div>
                <h3 className="mt-1 text-sm font-medium text-black">
                  고1 심화 A반 일일 성장 리포트 카카오톡 발송 초안 일괄 준비
                </h3>
                <p className="mt-0.5 text-xs text-[#757575]">
                  학부모별 맞춤 문구와 리포트를 큐에 적재 (실제 발송은 Tier 3 승인 후 실행)
                </p>
              </div>
              <button
                type="button"
                disabled={copilotBusy}
                onClick={() => {
                  setCopilotOpen(true);
                  void sendCopilotPrompt("고1 심화 A반 오늘 리포트 카톡 발송 준비해줘");
                }}
                className="shrink-0 border border-black bg-white px-3.5 py-1.5 font-mono-tabular text-[11px] font-medium text-black transition-colors hover:border-accent hover:bg-accent-hover hover:text-accent-hover-fg"
              >
                QUEUE +
              </button>
            </div>

            <div className="mathi-index-row flex flex-col justify-between gap-3 border-b border-[#E8E8E8] py-5 sm:flex-row sm:items-center">
              <div>
                <div className="font-mono-tabular text-[10px] text-[#757575]">
                  03 · UNIVERSAL STUDIO
                </div>
                <h3 className="mt-1 text-sm font-medium text-black">
                  참조 이미지 기반 새 보고서 · 명절 인사 · 시험 분석 템플릿 제작
                </h3>
                <p className="mt-0.5 text-xs text-[#757575]">
                  Gemini 4 Vision 시각 분해 + Nano Banana 3 비주얼 생성 + 자체 시각 검수
                </p>
              </div>
              <Link
                href="/studio"
                className="inline-flex shrink-0 items-center gap-1 border border-[#E8E8E8] px-3.5 py-1.5 font-mono-tabular text-[11px] text-black transition-colors hover:border-black"
              >
                OPEN <ArrowUpRight size={12} />
              </Link>
            </div>
          </div>
        </section>

        {/* Right: Today's Classes + Action Audit Log */}
        <section className="space-y-8 lg:col-span-5">
          <div>
            <div className="flex items-center justify-between border-b border-[#E8E8E8] pb-3">
              <span className="font-mono-tabular text-[11px] font-semibold text-black">
                TODAY CLASSES
              </span>
              <Link href="/students" className="text-[11px] text-[#757575] hover:text-black">
                전체 시트 →
              </Link>
            </div>
            <div className="mathi-index-list">
              {todayClasses.map((cls, idx) => {
                const stus = state.students.filter(s => s.classId === cls.id);
                const checkedCount = stus.filter(s => Boolean(recordByStudent.get(s.id)?.attendance)).length;
                return (
                  <Link
                    key={cls.id}
                    href="/students"
                    className="mathi-index-row flex items-center justify-between border-b border-[#E8E8E8] py-3.5 text-xs"
                  >
                    <div className="flex items-baseline gap-3">
                      <span className="font-mono-tabular text-[11px] text-[#A9A9A9]">
                        0{idx + 1}
                      </span>
                      <div>
                        <div className="font-medium text-black">{cls.name}</div>
                        <div className="text-[11px] text-[#757575]">{cls.notes}</div>
                      </div>
                    </div>
                    <span className="font-mono-tabular text-[11px] text-black">
                      {checkedCount}/{stus.length}
                    </span>
                  </Link>
                );
              })}
            </div>
          </div>

          {/* Compact Live Memo & Handoff Strip (AI-Synced) */}
          <div>
            <div className="flex items-center justify-between border-b border-[#E8E8E8] pb-3">
              <span className="font-mono-tabular text-[11px] font-semibold text-black">
                MEMO &amp; HANDOFF · AI SYNCED
              </span>
              <Link href="/memo" className="text-[11px] text-[#757575] hover:text-black">
                전체 메모 →
              </Link>
            </div>

            <form
              onSubmit={e => {
                e.preventDefault();
                if (!quickMemoTitle.trim()) return;
                addMemoDirect({
                  category: quickMemoCat,
                  title: quickMemoTitle.trim(),
                  content: "",
                  done: false,
                  pinned: quickMemoCat === "handoff",
                  authorName: state.settings.directorName,
                });
                setQuickMemoTitle("");
              }}
              className="mt-3 flex items-center gap-2 border-b border-[#D1D1D1] pb-2 focus-within:border-black"
            >
              <select
                value={quickMemoCat}
                onChange={e => setQuickMemoCat(e.target.value as "todo" | "handoff" | "plan")}
                className="bg-transparent font-mono-tabular text-[10px] font-semibold text-black focus:outline-none"
              >
                <option value="todo">할 일</option>
                <option value="handoff">인수인계</option>
                <option value="plan">계획</option>
              </select>
              <input
                type="text"
                value={quickMemoTitle}
                onChange={e => setQuickMemoTitle(e.target.value)}
                placeholder="할 일 · 인수인계 빠르게 남기기…"
                className="flex-1 bg-transparent text-xs text-black placeholder:text-[#A9A9A9] focus:outline-none"
              />
              <button
                type="submit"
                disabled={!quickMemoTitle.trim()}
                className="inline-flex items-center gap-0.5 font-mono-tabular text-[10px] font-semibold text-black hover:text-accent disabled:opacity-30"
              >
                <Plus size={11} /> ADD
              </button>
            </form>

            {(state.memos || []).filter(m => !m.done).length === 0 ? (
              <p className="py-4 text-xs text-[#757575]">
                남아 있는 할 일·인수인계가 없습니다. 메모를 남기면 AI 코파일럿도 바로 인지합니다.
              </p>
            ) : (
              <div>
                {(state.memos || [])
                  .filter(m => !m.done)
                  .sort((a, b) => Number(b.pinned) - Number(a.pinned))
                  .slice(0, 5)
                  .map(m => (
                    <div
                      key={m.id}
                      className="flex items-start justify-between gap-2 border-b border-[#E8E8E8] py-2.5 text-xs"
                    >
                      <button
                        type="button"
                        onClick={() => toggleMemoDirect(m.id)}
                        className="flex min-w-0 flex-1 items-start gap-2 text-left"
                      >
                        <span className="mt-0.5 inline-flex h-3.5 w-3.5 shrink-0 items-center justify-center border border-[#A9A9A9] hover:border-black">
                          {m.done && <Check size={9} />}
                        </span>
                        <span className="truncate text-black">{m.title}</span>
                      </button>
                      <span className="shrink-0 font-mono-tabular text-[9px] text-[#757575]">
                        {m.category === "handoff" ? "HANDOFF" : m.category === "plan" ? "PLAN" : "TODO"}
                      </span>
                    </div>
                  ))}
              </div>
            )}
          </div>

          <div>
            <div className="flex items-center justify-between border-b border-[#E8E8E8] pb-3">
              <span className="font-mono-tabular text-[11px] font-semibold text-black">
                AI ACTION AUDIT LOG
              </span>
              <span className="font-mono-tabular text-[10px] text-[#A9A9A9]">
                {state.actionLogs.length} ITEMS
              </span>
            </div>
            {state.actionLogs.length === 0 ? (
              <p className="py-5 text-xs text-[#757575]">
                아직 실행된 AI 편집 기록이 없습니다. 상단 명령창이나 우측 AI 코파일럿에 지시해 보세요.
              </p>
            ) : (
              <div>
                {state.actionLogs.slice(0, 6).map(log => (
                  <div
                    key={log.id}
                    className="flex items-center justify-between gap-2 border-b border-[#E8E8E8] py-3 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="truncate font-medium text-black">{log.summary}</div>
                      <div className="font-mono-tabular text-[10px] text-[#A9A9A9]">
                        T{log.tier} · {log.status.toUpperCase()}
                      </div>
                    </div>
                    {log.status === "applied" && (
                      <button
                        type="button"
                        onClick={() => revertAction(log.id)}
                        className="inline-flex shrink-0 items-center gap-1 font-mono-tabular text-[10px] text-[#757575] hover:text-accent"
                      >
                        <Undo2 size={11} /> UNDO
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
