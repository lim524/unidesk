"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import dayjs from "dayjs";
import "dayjs/locale/ko";
import { toPng } from "html-to-image";
import { AnimatePresence, motion } from "framer-motion";
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Download,
  FileText,
  Loader2,
  Pin,
  Search,
  Share2,
  Sparkles,
  TrendingUp,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { useUnidesk } from "@/core/store/UnideskStoreProvider";
import { todayIso } from "@/core/data/seed-data";
import { computeStudentAnalytics } from "@/domains/analytics/analytics-engine";
import { normalizeBlockConfig } from "@/core/blocks/academy-blocks";
import { UniversalTemplateRenderer } from "@/domains/templates/UniversalTemplateRenderer";

dayjs.locale("ko");

type VisualSubTab = "today" | "analytics" | "gallery";

interface MobileVisualHubProps {
  onAskAi: (prefillPrompt: string, autoSend?: boolean) => void;
  initialSubTab?: VisualSubTab;
}

export function MobileVisualHub({
  onAskAi,
  initialSubTab = "today",
}: MobileVisualHubProps) {
  const { state, toggleMemoDirect } = useUnidesk();
  const [subTab, setSubTab] = useState<VisualSubTab>(initialSubTab);
  const [selectedClassId, setSelectedClassId] = useState<string>("all");
  const [reportSearch, setReportSearch] = useState("");
  const [selectedTemplateId, setSelectedTemplateId] = useState<string>("");
  const [previewStudentId, setPreviewStudentId] = useState<string>(
    state.students[0]?.id || ""
  );
  const modalStageRef = useRef<HTMLDivElement>(null);
  const modalReportRef = useRef<HTMLDivElement>(null);
  const [reportModalOpen, setReportModalOpen] = useState(false);
  const [modalBaseScale, setModalBaseScale] = useState(0.52);
  const [modalZoomed, setModalZoomed] = useState(false);
  const [modalReportHeight, setModalReportHeight] = useState(980);
  const [exportingPng, setExportingPng] = useState(false);
  const [sharingPng, setSharingPng] = useState(false);

  const today = todayIso();
  const todayDow = dayjs().day() === 0 ? 7 : dayjs().day();

  const recordByStudent = useMemo(
    () =>
      new Map(
        state.dailyRecords
          .filter(r => r.date === today)
          .map(r => [r.studentId, r])
      ),
    [state.dailyRecords, today]
  );

  const todayClasses = useMemo(
    () => state.classes.filter(c => c.scheduleDays.includes(todayDow)),
    [state.classes, todayDow]
  );

  const classMap = useMemo(
    () => new Map(state.classes.map(c => [c.id, c.name])),
    [state.classes]
  );

  // Today's visual completion percentages
  const todayStats = useMemo(() => {
    const total = state.students.length;
    if (total === 0) {
      return {
        total: 0,
        checked: 0,
        presentPct: 0,
        hwPct: 0,
        wrongPct: 0,
        pendingKakao: state.kakaoJobs.filter(
          j => j.status === "draft" || j.status === "approved"
        ).length,
      };
    }

    let checked = 0;
    let present = 0;
    let hwTotal = 0;
    let hwDone = 0;
    let wrongTotal = 0;
    let wrongSolved = 0;

    for (const s of state.students) {
      const r = recordByStudent.get(s.id);
      if (!r) continue;
      if (r.attendance) {
        checked++;
        if (r.attendance === "출석") present++;
      }
      if (r.homework) {
        hwTotal++;
        if (r.homework === "O") hwDone += 1;
        else if (r.homework === "△") hwDone += 0.5;
      }
      if (r.totalWrong > 0) {
        wrongTotal += r.totalWrong;
        wrongSolved += r.wrongCompleted ? r.totalWrong : r.correctedCount;
      }
    }

    return {
      total,
      checked,
      presentPct: checked > 0 ? Math.round((present / checked) * 100) : 0,
      hwPct: hwTotal > 0 ? Math.round((hwDone / hwTotal) * 100) : 0,
      wrongPct: wrongTotal > 0 ? Math.round((wrongSolved / wrongTotal) * 100) : 0,
      pendingKakao: state.kakaoJobs.filter(
        j => j.status === "draft" || j.status === "approved"
      ).length,
    };
  }, [state.students, state.kakaoJobs, recordByStudent]);

  // Priority memos
  const priorityMemos = useMemo(() => {
    const allMemos = state.memos || [];
    const getDate = (m: (typeof allMemos)[number]) =>
      m.dueDate && /^\d{4}-\d{2}-\d{2}$/.test(m.dueDate)
        ? m.dueDate
        : m.createdAt.slice(0, 10);

    return allMemos
      .filter(m => !m.done)
      .sort((a, b) => {
        if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
        return getDate(a).localeCompare(getDate(b));
      })
      .slice(0, 5)
      .map(m => {
        const d = getDate(m);
        const tag =
          d < today
            ? "지연"
            : d === today
              ? "오늘"
              : m.pinned
                ? "고정"
                : dayjs(d).format("MM.DD");
        return { memo: m, tag, urgent: d <= today };
      });
  }, [state.memos, today]);

  // Analytics summary
  const analytics = useMemo(
    () =>
      computeStudentAnalytics({
        classes: state.classes,
        students: state.students,
        dailyRecords: state.dailyRecords,
        period: "30d",
        classId: selectedClassId,
        studentId: "all",
      }),
    [state.classes, state.students, state.dailyRecords, selectedClassId]
  );

  const scorePoints = useMemo(
    () => analytics.trendSeries.filter(p => p.score !== null).slice(-7),
    [analytics.trendSeries]
  );

  const filteredStudents = useMemo(
    () =>
      selectedClassId === "all"
        ? state.students
        : state.students.filter(s => s.classId === selectedClassId),
    [state.students, selectedClassId]
  );

  // Report template & student list
  const reportTemplates = useMemo(() => {
    const reportsFirst = [...state.templates].sort((a, b) =>
      a.category === "student_report" && b.category !== "student_report"
        ? -1
        : a.category !== "student_report" && b.category === "student_report"
          ? 1
          : 0
    );
    return reportsFirst;
  }, [state.templates]);

  const reportTemplate = useMemo(
    () =>
      reportTemplates.find(t => t.id === selectedTemplateId) ??
      reportTemplates[0],
    [reportTemplates, selectedTemplateId]
  );

  const reportStudents = useMemo(() => {
    const q = reportSearch.trim();
    return filteredStudents.filter(
      s => !q || s.name.includes(q) || s.schoolName.includes(q) || s.grade.includes(q)
    );
  }, [filteredStudents, reportSearch]);

  const previewStudent = useMemo(
    () =>
      reportStudents.find(s => s.id === previewStudentId) ??
      state.students.find(s => s.id === previewStudentId) ??
      reportStudents[0] ??
      state.students[0],
    [reportStudents, state.students, previewStudentId]
  );

  const currentStudentIndex = useMemo(() => {
    if (!previewStudent) return -1;
    return reportStudents.findIndex(s => s.id === previewStudent.id);
  }, [reportStudents, previewStudent]);

  const previewHistory = useMemo(() => {
    if (!previewStudent) return [];
    return state.dailyRecords
      .filter(r => r.studentId === previewStudent.id)
      .sort((a, b) => a.date.localeCompare(b.date));
  }, [state.dailyRecords, previewStudent]);
  const previewRecord = useMemo(
    () =>
      previewHistory.find(r => r.date === today) ||
      previewHistory[previewHistory.length - 1],
    [previewHistory, today]
  );
  const blockConfig = useMemo(
    () => normalizeBlockConfig(state.settings.blockConfig),
    [state.settings.blockConfig]
  );

  useEffect(() => {
    if (!reportModalOpen || !modalStageRef.current || !reportTemplate) return;
    const stageEl = modalStageRef.current;
    const targetW = reportTemplate.dsl.canvas.widthPx || 680;
    const calcScale = () => {
      const usable = Math.max(280, stageEl.clientWidth - 24);
      setModalBaseScale(Math.min(1, Math.max(0.42, usable / targetW)));
    };
    calcScale();
    const roStage = new ResizeObserver(calcScale);
    roStage.observe(stageEl);

    let roReport: ResizeObserver | null = null;
    if (modalReportRef.current) {
      const syncH = () => {
        if (modalReportRef.current) {
          setModalReportHeight(modalReportRef.current.offsetHeight || 980);
        }
      };
      syncH();
      roReport = new ResizeObserver(syncH);
      roReport.observe(modalReportRef.current);
    }

    return () => {
      roStage.disconnect();
      roReport?.disconnect();
    };
  }, [reportModalOpen, reportTemplate, previewStudent?.id, previewRecord?.id]);

  function openStudentReport(studentId?: string) {
    if (studentId) setPreviewStudentId(studentId);
    setModalZoomed(false);
    setReportModalOpen(true);
  }

  function stepModalStudent(delta: -1 | 1) {
    if (reportStudents.length <= 1) return;
    const idx = currentStudentIndex >= 0 ? currentStudentIndex : 0;
    const nextIdx = (idx + delta + reportStudents.length) % reportStudents.length;
    setPreviewStudentId(reportStudents[nextIdx].id);
  }

  async function handleExportModalPng() {
    if (!modalReportRef.current || !reportTemplate || exportingPng) return;
    setExportingPng(true);
    try {
      const dataUrl = await toPng(modalReportRef.current, {
        pixelRatio: 2,
        cacheBust: true,
      });
      const a = document.createElement("a");
      a.href = dataUrl;
      a.download = `${reportTemplate.name}_${previewStudent?.name || "unidesk"}.png`;
      a.click();
    } catch {
      // ignore export errors silently
    } finally {
      setExportingPng(false);
    }
  }

  async function handleShareModalPng() {
    if (!modalReportRef.current || !reportTemplate || sharingPng) return;
    setSharingPng(true);
    try {
      const dataUrl = await toPng(modalReportRef.current, {
        pixelRatio: 2,
        cacheBust: true,
      });
      const fileName = `${reportTemplate.name}_${previewStudent?.name || "unidesk"}.png`;
      const res = await fetch(dataUrl);
      const blob = await res.blob();
      const file = new File([blob], fileName, { type: "image/png" });

      if (typeof navigator !== "undefined" && navigator.canShare?.({ files: [file] })) {
        await navigator.share({
          title: `${previewStudent?.name || ""} ${reportTemplate.name}`.trim(),
          files: [file],
        });
      } else {
        const a = document.createElement("a");
        a.href = dataUrl;
        a.download = fileName;
        a.click();
      }
    } catch {
      // user canceled share or unsupported
    } finally {
      setSharingPng(false);
    }
  }

  const activeModalScale = modalZoomed ? Math.min(1.15, modalBaseScale * 1.42) : modalBaseScale;
  const reportFeedbackText =
    previewRecord?.memo ||
    "오늘 수업에 집중하여 핵심 개념을 잘 소화했습니다. 다음 시간 오답 복습까지 마무리하면 더욱 탄탄해질 것입니다.";

  return (
    <div className="flex h-full flex-col overflow-y-auto px-4 pt-3 pb-[calc(1.5rem+env(safe-area-inset-bottom))]">
      {/* Sleek Sub-Pill Navigation */}
      <div className="mb-4 flex items-center gap-1.5">
        {(
          [
            ["today", "오늘 요약"],
            ["analytics", "학생 · 차트"],
            ["gallery", "리포트"],
          ] as const
        ).map(([id, label]) => {
          const active = subTab === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => setSubTab(id)}
              className={`min-h-[36px] flex-1 rounded-full text-xs font-semibold transition-all ${
                active
                  ? "bg-black text-white shadow-[0_2px_8px_rgba(0,0,0,0.12)]"
                  : "bg-[#F3F3F4] text-[#666666] active:bg-[#EAEAEB]"
              }`}
            >
              {label}
            </button>
          );
        })}
      </div>

      {/* ==================== TAB 1: TODAY VISUAL PULSE ==================== */}
      {subTab === "today" && (
        <div className="space-y-4">
          {/* Monumental Dark Summary Card */}
          <div className="rounded-[22px] bg-[#141414] p-5 text-white shadow-[0_12px_32px_rgba(0,0,0,0.12)]">
            <div className="flex items-center justify-between text-[11px] text-white/60">
              <span className="font-mono-tabular">
                {dayjs(today).format("YYYY.MM.DD (ddd)")}
              </span>
              <span className="rounded-full bg-white/10 px-2.5 py-0.5 font-mono-tabular text-[10px] text-white">
                {state.settings.academyName}
              </span>
            </div>

            <div className="mt-4 flex items-end justify-between">
              <div>
                <div className="text-[11px] text-white/60">오늘 출결 체크 현황</div>
                <div className="mt-0.5 flex items-baseline gap-1.5 font-mono-tabular">
                  <span className="text-3xl font-bold tracking-tight">
                    {todayStats.checked}
                  </span>
                  <span className="text-sm text-white/50">/ {todayStats.total}명</span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => onAskAi("오늘 수업 현황과 미입력 학생 핵심만 브리핑해줘", true)}
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-full bg-white px-3.5 text-xs font-semibold text-black active:scale-[0.97]"
              >
                <Sparkles size={13} /> AI 브리핑
              </button>
            </div>

            {/* 3 Visual Progress Bars */}
            <div className="mt-5 grid grid-cols-3 gap-3 border-t border-white/10 pt-4">
              {[
                { label: "출석률", pct: todayStats.presentPct },
                { label: "과제 수행", pct: todayStats.hwPct },
                { label: "오답 정복", pct: todayStats.wrongPct },
              ].map(bar => (
                <div key={bar.label}>
                  <div className="flex items-center justify-between text-[10.5px] text-white/70">
                    <span>{bar.label}</span>
                    <span className="font-mono-tabular font-semibold text-white">
                      {bar.pct}%
                    </span>
                  </div>
                  <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-white/15">
                    <div
                      className="h-full rounded-full bg-white transition-all duration-500"
                      style={{ width: `${bar.pct}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Today's Classes Visual Progress */}
          <div className="rounded-[20px] border border-[#ECECEC] bg-white p-4">
            <div className="mb-3 flex items-center justify-between">
              <span className="text-xs font-bold text-black">
                오늘 수업 반 ({todayClasses.length || state.classes.length})
              </span>
              <span className="font-mono-tabular text-[10px] text-[#8C8C8C]">
                탭하여 AI로 바로 기록
              </span>
            </div>

            {(todayClasses.length > 0 ? todayClasses : state.classes).length === 0 ? (
              <div className="py-5 text-center text-xs text-[#8C8C8C]">
                등록된 반이 없습니다. AI 채팅에 반·학생 명단 사진을 올려보세요.
              </div>
            ) : (
              <div className="space-y-2.5">
                {(todayClasses.length > 0 ? todayClasses : state.classes).map(cls => {
                  const members = state.students.filter(s => s.classId === cls.id);
                  const done = members.filter(s => Boolean(recordByStudent.get(s.id)?.attendance)).length;
                  const pct = members.length > 0 ? Math.round((done / members.length) * 100) : 0;
                  return (
                    <button
                      key={cls.id}
                      type="button"
                      onClick={() => onAskAi(`${cls.name} 전원 출석, `)}
                      className="w-full rounded-2xl border border-[#F0F0F0] bg-[#FAFAFA] p-3.5 text-left transition-colors active:bg-[#F2F2F2]"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate text-[13px] font-semibold text-black">
                          {cls.name}
                        </span>
                        <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-white px-2.5 py-1 font-mono-tabular text-[10.5px] font-semibold text-black shadow-[0_1px_2px_rgba(0,0,0,0.05)]">
                          {done}/{members.length}명
                        </span>
                      </div>
                      <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-[#E8E8E8]">
                        <div
                          className="h-full rounded-full bg-black transition-all duration-300"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Priority Memos Visual Checklist */}
          <div className="rounded-[20px] border border-[#ECECEC] bg-white p-4">
            <div className="mb-3 flex items-center justify-between">
              <span className="text-xs font-bold text-black">오늘 · 다가오는 메모</span>
              <button
                type="button"
                onClick={() => onAskAi("오늘 메모에 추가해줘: ")}
                className="font-mono-tabular text-[10.5px] font-semibold text-accent"
              >
                + AI로 메모 추가
              </button>
            </div>
            {priorityMemos.length === 0 ? (
              <p className="py-4 text-center text-xs text-[#8C8C8C]">
                남은 일정·인수인계 메모가 없습니다.
              </p>
            ) : (
              <div className="space-y-2">
                {priorityMemos.map(({ memo, tag, urgent }) => (
                  <div
                    key={memo.id}
                    className="flex min-h-[48px] items-center gap-3 rounded-2xl bg-[#FAFAFA] px-3.5 py-2.5"
                  >
                    <button
                      type="button"
                      onClick={() => toggleMemoDirect(memo.id)}
                      aria-label="완료 표시"
                      className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-[#CCCCCC] bg-white text-transparent active:border-black active:bg-black active:text-white"
                    >
                      <Check size={12} strokeWidth={2.5} />
                    </button>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <span
                          className={`shrink-0 rounded-full px-2 py-0.5 font-mono-tabular text-[9.5px] font-bold ${
                            urgent
                              ? "bg-black text-white"
                              : "bg-[#EAEAEA] text-[#666666]"
                          }`}
                        >
                          {tag}
                        </span>
                        {memo.pinned && <Pin size={10} className="shrink-0 text-accent" />}
                        <span className="truncate text-xs font-semibold text-black">
                          {memo.title}
                        </span>
                      </div>
                      {memo.content && (
                        <p className="mt-0.5 truncate text-[11px] text-[#757575]">
                          {memo.content}
                        </p>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ==================== TAB 2: VISUAL STUDENTS & CHARTS ==================== */}
      {subTab === "analytics" && (
        <div className="space-y-4">
          {/* Class Filter Chips */}
          <div className="no-scrollbar -mx-4 flex items-center gap-1.5 overflow-x-auto px-4">
            <button
              type="button"
              onClick={() => setSelectedClassId("all")}
              className={`min-h-[34px] shrink-0 rounded-full px-3.5 text-xs font-semibold transition-colors ${
                selectedClassId === "all"
                  ? "bg-black text-white"
                  : "bg-[#F3F3F4] text-[#666666]"
              }`}
            >
              전체
            </button>
            {state.classes.map(c => (
              <button
                key={c.id}
                type="button"
                onClick={() => setSelectedClassId(c.id)}
                className={`min-h-[34px] shrink-0 rounded-full px-3.5 text-xs font-semibold transition-colors ${
                  selectedClassId === c.id
                    ? "bg-black text-white"
                    : "bg-[#F3F3F4] text-[#666666]"
                }`}
              >
                {c.name}
              </button>
            ))}
          </div>

          {/* Mini SVG Score Trend Card */}
          <div className="rounded-[20px] border border-[#ECECEC] bg-white p-4">
            <div className="flex items-center justify-between">
              <div>
                <div className="flex items-center gap-1.5 text-xs font-bold text-black">
                  <TrendingUp size={14} className="text-accent" /> 최근 성적 추이
                </div>
                <div className="mt-0.5 text-[11px] text-[#8C8C8C]">
                  최근 30일 · 응시 {analytics.totalExams}건
                </div>
              </div>
              <div className="text-right font-mono-tabular">
                <div className="text-xl font-bold text-black">
                  {analytics.avgScore !== null ? `${analytics.avgScore}점` : "—"}
                </div>
                <div className="text-[10px] text-[#8C8C8C]">평균 성취도</div>
              </div>
            </div>

            {scorePoints.length >= 2 ? (
              <div className="mt-3">
                <svg viewBox="0 0 320 110" className="h-[110px] w-full">
                  <defs>
                    <linearGradient id="mobTrendGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#111111" stopOpacity="0.18" />
                      <stop offset="100%" stopColor="#111111" stopOpacity="0.01" />
                    </linearGradient>
                  </defs>
                  {(() => {
                    const padX = 22;
                    const padY = 18;
                    const w = 320 - padX * 2;
                    const h = 110 - padY * 2 - 14;
                    const coords = scorePoints.map((pt, i) => {
                      const x = padX + (w / Math.max(1, scorePoints.length - 1)) * i;
                      const y = padY + h - (Math.max(0, Math.min(100, pt.score ?? 0)) / 100) * h;
                      return { x, y, pt };
                    });
                    const line = coords.map(c => `${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(" ");
                    const area = `${coords[0].x.toFixed(1)},${(padY + h).toFixed(1)} ${line} ${coords[coords.length - 1].x.toFixed(1)},${(padY + h).toFixed(1)}`;
                    return (
                      <>
                        <polygon points={area} fill="url(#mobTrendGrad)" />
                        <polyline
                          points={line}
                          fill="none"
                          stroke="#111111"
                          strokeWidth="2.2"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                        {coords.map((c, idx) => (
                          <g key={c.pt.date + idx}>
                            <circle cx={c.x} cy={c.y} r="3.5" fill="#FFFFFF" stroke="#111111" strokeWidth="2" />
                            <text
                              x={c.x}
                              y={c.y - 7}
                              textAnchor="middle"
                              fontSize="9"
                              fontWeight="700"
                              fill="#111111"
                            >
                              {c.pt.score}
                            </text>
                            <text
                              x={c.x}
                              y={104}
                              textAnchor="middle"
                              fontSize="8.5"
                              fill="#8C8C8C"
                            >
                              {c.pt.label}
                            </text>
                          </g>
                        ))}
                      </>
                    );
                  })()}
                </svg>
              </div>
            ) : (
              <div className="mt-3 rounded-xl bg-[#FAFAFA] py-6 text-center text-xs text-[#8C8C8C]">
                테스트 점수가 2회 이상 쌓이면 성적 추이 그래프가 표시됩니다.
              </div>
            )}
          </div>

          {/* Weak Units Visual Bars */}
          {analytics.weakUnits.length > 0 && (
            <div className="rounded-[20px] border border-[#ECECEC] bg-white p-4">
              <div className="mb-3 flex items-center justify-between">
                <span className="text-xs font-bold text-black">공통 취약 단원 TOP</span>
                <button
                  type="button"
                  onClick={() => onAskAi("최근 취약 단원별 쌍둥이 클리닉 전략 정리해줘", true)}
                  className="text-[11px] font-semibold text-accent"
                >
                  AI 분석 →
                </button>
              </div>
              <div className="space-y-2.5">
                {analytics.weakUnits.slice(0, 4).map(u => (
                  <div key={u.unit}>
                    <div className="flex items-center justify-between text-xs">
                      <span className="truncate font-medium text-black">{u.unit}</span>
                      <span className="shrink-0 font-mono-tabular text-[11px] text-[#757575]">
                        {u.studentCount}명 · {u.sharePct}%
                      </span>
                    </div>
                    <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-[#F0F0F0]">
                      <div
                        className="h-full rounded-full bg-black"
                        style={{ width: `${Math.min(100, Math.max(12, u.sharePct))}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Read-Only Visual Student Board (Tap -> AI Prefill) */}
          <div className="space-y-2">
            <div className="flex items-center justify-between px-1">
              <span className="text-xs font-bold text-black">
                학생 현황 보드 ({filteredStudents.length}명)
              </span>
              <span className="text-[10.5px] text-[#8C8C8C]">학생 탭 → AI로 바로 입력</span>
            </div>

            {filteredStudents.length === 0 ? (
              <div className="rounded-[20px] border border-[#ECECEC] bg-[#FAFAFA] p-6 text-center text-xs text-[#8C8C8C]">
                등록된 학생이 없습니다. AI 채팅에 명단이나 사진을 올려보세요.
              </div>
            ) : (
              <div className="space-y-2">
                {filteredStudents.map(stu => {
                  const rec = recordByStudent.get(stu.id);
                  const exam = rec?.exams?.[rec.exams.length - 1];
                  return (
                    <button
                      key={stu.id}
                      type="button"
                      onClick={() => onAskAi(`${stu.name} `)}
                      className="flex w-full items-center justify-between gap-3 rounded-[18px] border border-[#ECECEC] bg-white px-4 py-3 text-left transition-colors active:bg-[#F7F7F7]"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="truncate text-[14px] font-bold text-black">
                            {stu.name}
                          </span>
                          <span className="shrink-0 text-[11px] text-[#8C8C8C]">
                            {stu.grade} · {classMap.get(stu.classId) || ""}
                          </span>
                        </div>
                        <div className="mt-1.5 flex flex-wrap items-center gap-1">
                          {rec?.attendance ? (
                            <span
                              className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                                rec.attendance === "출석"
                                  ? "bg-black text-white"
                                  : "bg-[#FEE2E2] text-[#B91C1C]"
                              }`}
                            >
                              {rec.attendance}
                            </span>
                          ) : (
                            <span className="rounded-full bg-[#F3F3F4] px-2 py-0.5 text-[10px] text-[#8C8C8C]">
                              미체크
                            </span>
                          )}
                          {rec?.homework && (
                            <span className="rounded-full bg-[#F3F3F4] px-2 py-0.5 font-mono-tabular text-[10px] font-semibold text-black">
                              과제 {rec.homework}
                            </span>
                          )}
                          {rec && rec.totalWrong > 0 && (
                            <span className="rounded-full bg-[#F3F3F4] px-2 py-0.5 font-mono-tabular text-[10px] font-semibold text-black">
                              {rec.wrongCompleted
                                ? "오답 완료"
                                : `오답 ${rec.correctedCount}/${rec.totalWrong}`}
                            </span>
                          )}
                          {exam && (
                            <span className="rounded-full bg-[#EFF6FF] px-2 py-0.5 font-mono-tabular text-[10px] font-bold text-[#1D4ED8]">
                              {exam.score}점
                            </span>
                          )}
                        </div>
                      </div>

                      <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#F4F4F5] text-black">
                        <Sparkles size={14} />
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ==================== TAB 3: CLEAN TAP-TO-OPEN REPORT LIST ==================== */}
      {subTab === "gallery" && (
        <div className="space-y-3.5">
          {/* Template Selector Strip (when multiple templates exist) */}
          {reportTemplates.length > 1 && (
            <div className="no-scrollbar -mx-4 flex items-center gap-1.5 overflow-x-auto px-4">
              {reportTemplates.map(tpl => {
                const active = reportTemplate?.id === tpl.id;
                return (
                  <button
                    key={tpl.id}
                    type="button"
                    onClick={() => setSelectedTemplateId(tpl.id)}
                    className={`min-h-[34px] shrink-0 rounded-full border px-3.5 text-xs font-semibold transition-colors ${
                      active
                        ? "border-black bg-black text-white"
                        : "border-[#E6E6E6] bg-white text-[#555555]"
                    }`}
                  >
                    {tpl.name.split(" (")[0]}
                  </button>
                );
              })}
            </div>
          )}

          {/* Class Filter Strip */}
          {state.classes.length > 0 && (
            <div className="no-scrollbar -mx-4 flex items-center gap-1.5 overflow-x-auto px-4">
              <button
                type="button"
                onClick={() => setSelectedClassId("all")}
                className={`min-h-[32px] shrink-0 rounded-full px-3 text-xs font-semibold transition-colors ${
                  selectedClassId === "all"
                    ? "bg-[#161715] text-white"
                    : "bg-[#F3F3F4] text-[#666666]"
                }`}
              >
                전체 {state.students.length}
              </button>
              {state.classes.map(c => {
                const cnt = state.students.filter(s => s.classId === c.id).length;
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setSelectedClassId(c.id)}
                    className={`min-h-[32px] shrink-0 rounded-full px-3 text-xs font-semibold transition-colors ${
                      selectedClassId === c.id
                        ? "bg-[#161715] text-white"
                        : "bg-[#F3F3F4] text-[#666666]"
                    }`}
                  >
                    {c.name} {cnt}
                  </button>
                );
              })}
            </div>
          )}

          {/* Compact Search + Batch AI Action */}
          <div className="flex items-center gap-2">
            {state.students.length > 5 && (
              <div className="flex min-h-[38px] min-w-0 flex-1 items-center gap-2 rounded-full border border-[#E6E6E6] bg-[#FAFAFA] px-3.5 focus-within:border-black focus-within:bg-white">
                <Search size={14} className="shrink-0 text-[#8C8C8C]" />
                <input
                  type="text"
                  value={reportSearch}
                  onChange={e => setReportSearch(e.target.value)}
                  placeholder="학생 검색"
                  className="min-w-0 flex-1 bg-transparent text-[16px] text-black placeholder:text-xs placeholder:text-[#A9A9A9] focus:outline-none"
                />
                {reportSearch && (
                  <button
                    type="button"
                    onClick={() => setReportSearch("")}
                    className="text-[#8C8C8C]"
                    aria-label="검색 지우기"
                  >
                    <X size={13} />
                  </button>
                )}
              </div>
            )}
            <button
              type="button"
              onClick={() => {
                const clsName =
                  selectedClassId === "all"
                    ? "전체 학생"
                    : classMap.get(selectedClassId) || "선택 반";
                onAskAi(
                  `${clsName} 오늘 학습 리포트 코멘트 작성하고 카톡 발송 초안 준비해줘`,
                  true
                );
              }}
              className={`inline-flex min-h-[38px] shrink-0 items-center justify-center gap-1.5 rounded-full bg-black px-4 text-xs font-semibold text-white active:opacity-85 ${
                state.students.length <= 5 ? "w-full" : ""
              }`}
            >
              <Sparkles size={13} /> AI 일괄 리포트 · 카톡
            </button>
          </div>

          {/* Fast Student Report List (Opens Full Report Only On Tap!) */}
          {reportStudents.length === 0 ? (
            <div className="space-y-3 rounded-[20px] border border-[#ECECEC] bg-[#FAFAFA] p-5 text-center">
              <div className="mx-auto inline-flex h-11 w-11 items-center justify-center rounded-2xl bg-white text-black shadow-[0_2px_8px_rgba(0,0,0,0.06)]">
                <FileText size={20} />
              </div>
              <div>
                <div className="text-sm font-bold text-black">
                  {state.students.length === 0
                    ? "등록된 학생이 아직 없습니다"
                    : "일치하는 학생이 없습니다"}
                </div>
                <p className="mt-1 text-xs text-[#757575]">
                  {state.students.length === 0
                    ? "기본 리포트 양식을 먼저 눌러 확인하거나 AI로 명단을 등록해 보세요."
                    : "검색어나 반 필터를 변경해 보세요."}
                </p>
              </div>
              {reportTemplate && (
                <button
                  type="button"
                  onClick={() => openStudentReport()}
                  className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-full bg-black px-5 text-xs font-semibold text-white"
                >
                  <FileText size={13} /> 기본 리포트 샘플 보기
                </button>
              )}
            </div>
          ) : (
            <div className="space-y-2">
              {reportStudents.map(stu => {
                const rec = recordByStudent.get(stu.id);
                const latestExam = rec?.exams?.[rec.exams.length - 1];
                const hasAnyRecord = Boolean(
                  rec &&
                    (rec.attendance ||
                      rec.homework ||
                      rec.totalWrong > 0 ||
                      rec.wrongCompleted ||
                      latestExam ||
                      rec.memo?.trim())
                );
                return (
                  <button
                    key={stu.id}
                    type="button"
                    onClick={() => openStudentReport(stu.id)}
                    className="flex w-full items-center justify-between gap-3 rounded-[20px] border border-[#ECECEC] bg-white px-4 py-3.5 text-left transition-colors active:scale-[0.99] active:bg-[#F7F7F7]"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="truncate text-[14.5px] font-bold text-black">
                          {stu.name}
                        </span>
                        <span className="shrink-0 text-[11px] text-[#8C8C8C]">
                          {stu.grade} · {classMap.get(stu.classId) || ""}
                        </span>
                      </div>

                      <div className="mt-1.5 flex flex-wrap items-center gap-1">
                        {rec?.attendance && (
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                              rec.attendance === "출석"
                                ? "bg-black text-white"
                                : "bg-[#FEE2E2] text-[#B91C1C]"
                            }`}
                          >
                            {rec.attendance}
                          </span>
                        )}
                        {rec?.homework && (
                          <span className="rounded-full bg-[#F3F3F4] px-2 py-0.5 font-mono-tabular text-[10px] font-semibold text-black">
                            과제 {rec.homework}
                          </span>
                        )}
                        {rec && (rec.wrongCompleted || rec.totalWrong > 0) && (
                          <span className="rounded-full bg-[#F3F3F4] px-2 py-0.5 font-mono-tabular text-[10px] font-semibold text-black">
                            {rec.wrongCompleted
                              ? "오답 완료"
                              : `오답 ${rec.correctedCount}/${rec.totalWrong}`}
                          </span>
                        )}
                        {latestExam ? (
                          <span className="rounded-full bg-[#EFF6FF] px-2 py-0.5 font-mono-tabular text-[10px] font-bold text-[#1D4ED8]">
                            {latestExam.score}점
                          </span>
                        ) : (
                          <span className="rounded-full bg-[#F3F3F4] px-2 py-0.5 text-[10px] text-[#8C8C8C]">
                            테스트 미응시
                          </span>
                        )}
                        {!hasAnyRecord && (
                          <span className="text-[10.5px] text-[#A0A0A0]">· 오늘 기록 대기</span>
                        )}
                      </div>

                      {rec?.memo && (
                        <p className="mt-1.5 truncate text-[11px] text-[#666666]">
                          “{rec.memo}”
                        </p>
                      )}
                    </div>

                    <span className="inline-flex min-h-[34px] shrink-0 items-center gap-0.5 rounded-full bg-[#F3F3F4] px-3 text-[11.5px] font-semibold text-black">
                      보기 <ChevronRight size={14} />
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ==================== FULLSCREEN REPORT DETAIL VIEWER MODAL ==================== */}
      <AnimatePresence>
        {reportModalOpen && reportTemplate && (
          <motion.div
            key="mobile-report-detail"
            initial={{ opacity: 0, y: 24 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 24 }}
            transition={{ duration: 0.22, ease: [0.19, 1, 0.22, 1] }}
            className="fixed inset-0 z-50 flex h-[100dvh] w-full flex-col bg-[#F5F5F7]"
          >
            {/* Top Viewer Header with Prev/Next Student Navigation */}
            <div className="flex h-14 shrink-0 items-center justify-between gap-2 border-b border-[#E8E8E8] bg-white px-3">
              <div className="flex min-w-0 items-center gap-1.5">
                {reportStudents.length > 1 && (
                  <button
                    type="button"
                    onClick={() => stepModalStudent(-1)}
                    className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#F3F3F4] text-black active:bg-[#E5E5E7]"
                    aria-label="이전 학생 리포트"
                  >
                    <ChevronLeft size={17} />
                  </button>
                )}
                <div className="min-w-0 px-1">
                  <div className="flex items-center gap-1.5">
                    <span className="truncate text-sm font-bold text-black">
                      {previewStudent?.name || "샘플 리포트"}
                    </span>
                    {reportStudents.length > 1 && currentStudentIndex >= 0 && (
                      <span className="shrink-0 font-mono-tabular text-[10.5px] text-[#8C8C8C]">
                        {currentStudentIndex + 1}/{reportStudents.length}
                      </span>
                    )}
                  </div>
                  <div className="truncate text-[10.5px] text-[#8C8C8C]">
                    {reportTemplate.name.split(" (")[0]}
                  </div>
                </div>
                {reportStudents.length > 1 && (
                  <button
                    type="button"
                    onClick={() => stepModalStudent(1)}
                    className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#F3F3F4] text-black active:bg-[#E5E5E7]"
                    aria-label="다음 학생 리포트"
                  >
                    <ChevronRight size={17} />
                  </button>
                )}
              </div>

              <div className="flex shrink-0 items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setModalZoomed(v => !v)}
                  className={`inline-flex min-h-[36px] items-center gap-1 rounded-full border px-3 text-[11px] font-semibold transition-colors ${
                    modalZoomed
                      ? "border-black bg-black text-white"
                      : "border-[#E0E0E0] bg-[#FAFAFA] text-black"
                  }`}
                >
                  {modalZoomed ? <ZoomOut size={13} /> : <ZoomIn size={13} />}
                  {modalZoomed ? "맞춤" : "확대"}
                </button>
                <button
                  type="button"
                  onClick={() => setReportModalOpen(false)}
                  className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-[#F3F3F4] text-black active:bg-[#E5E5E7]"
                  aria-label="리포트 상세 닫기"
                >
                  <X size={18} />
                </button>
              </div>
            </div>

            {/* Full-Height Scrollable & Zoomable Report Canvas */}
            <div
              ref={modalStageRef}
              className="min-h-0 flex-1 overflow-auto p-3"
              style={{ WebkitOverflowScrolling: "touch" }}
            >
              <div
                style={{
                  width: (reportTemplate.dsl.canvas.widthPx || 680) * activeModalScale,
                  height: modalReportHeight * activeModalScale,
                  margin: modalZoomed ? "0" : "0 auto",
                }}
              >
                <div
                  style={{
                    transform: `scale(${activeModalScale})`,
                    transformOrigin: "top left",
                    width: reportTemplate.dsl.canvas.widthPx || 680,
                  }}
                >
                  <UniversalTemplateRenderer
                    ref={modalReportRef}
                    template={reportTemplate}
                    student={previewStudent}
                    classNameLabel={
                      previewStudent
                        ? classMap.get(previewStudent.classId) || "정규반"
                        : "고1 심화 A반"
                    }
                    record={previewRecord}
                    studentHistory={previewHistory}
                    customValues={{}}
                    aiFeedback={reportFeedbackText}
                    academyName={state.settings.academyName}
                    blockConfig={blockConfig}
                  />
                </div>
              </div>
            </div>

            {/* Bottom Action Bar: Share / Save PNG / AI Comment */}
            <div className="flex shrink-0 items-center gap-2 border-t border-[#E8E8E8] bg-white px-3.5 py-2.5 pb-[calc(0.625rem+env(safe-area-inset-bottom))]">
              <button
                type="button"
                disabled={sharingPng}
                onClick={() => void handleShareModalPng()}
                className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-full border border-[#D4D4D4] bg-white text-xs font-semibold text-black active:bg-[#F5F5F5] disabled:opacity-40"
              >
                {sharingPng ? (
                  <Loader2 size={14} className="animate-spin" />
                ) : (
                  <Share2 size={14} />
                )}
                공유
              </button>
              <button
                type="button"
                disabled={exportingPng}
                onClick={() => void handleExportModalPng()}
                className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-full border border-black bg-white text-xs font-semibold text-black active:bg-[#F5F5F5] disabled:opacity-40"
              >
                {exportingPng ? (
                  <Loader2 size={14} className="animate-spin" />
                ) : (
                  <Download size={14} />
                )}
                저장
              </button>
              <button
                type="button"
                onClick={() => {
                  setReportModalOpen(false);
                  onAskAi(
                    `${previewStudent?.name || "오늘"} 학생 리포트 코멘트 다듬고 카톡 초안 준비해줘`,
                    true
                  );
                }}
                className="inline-flex min-h-[44px] flex-[1.2] items-center justify-center gap-1.5 rounded-full bg-black text-xs font-semibold text-white active:opacity-85"
              >
                <Sparkles size={14} /> AI 코멘트
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
