"use client";

import { useMemo, useRef, useState } from "react";
import Link from "next/link";
import { AnimatePresence, motion } from "framer-motion";
import { toPng } from "html-to-image";
import {
  ArrowDownRight,
  ArrowUpRight,
  BarChart3,
  Download,
  FileSpreadsheet,
  FileText,
  Loader2,
  Printer,
  Sparkles,
  Trash2,
  Upload,
} from "lucide-react";
import { useUnidesk } from "@/core/store/UnideskStoreProvider";
import { authFetch } from "@/core/auth/auth-fetch";
import {
  UNIVERSAL_ACCEPT,
  prepareCopilotAttachment,
} from "@/domains/files/universal-file-parser";
import {
  computeStudentAnalytics,
  createSampleExamAnalysis,
  createSampleStudentDataset,
  type AnalyticsPeriod,
  type TrendMetric,
} from "@/domains/analytics/analytics-engine";
import {
  AnimatedMetricValue,
  DifficultyBreakdownChart,
  DonutDistributionChart,
  MiniSparkline,
  QuestionMatrixHeatmap,
  RadarPolygonChart,
  TrendAreaChart,
} from "@/components/analytics/AnalyticsCharts";
import { ScrambleText } from "@/components/motion/MathiPrimitives";
import type { ExamAnalysisReport } from "@/core/types";

const MATHI_EASE: [number, number, number, number] = [0.19, 1, 0.22, 1];

const DIFF_BADGE_STYLE: Record<"하" | "중" | "상" | "킬러", string> = {
  하: "border-[#E2E8F0] bg-[#F8FAFC] text-[#475569]",
  중: "border-[#BFDBFE] bg-[#EFF6FF] text-[#1D4ED8]",
  상: "border-[#FDE68A] bg-[#FFFBEB] text-[#B45309]",
  킬러: "border-[#FECACA] bg-[#FEF2F2] text-[#B91C1C]",
};

const STUDENT_STATUS_STYLE: Record<string, string> = {
  우수: "border-black bg-black text-white",
  상승세: "border-[#BFDBFE] bg-[#EFF6FF] text-[#1D4ED8]",
  안정: "border-[#E8E8E8] bg-[#FAFAFA] text-[#555555]",
  "집중 케어": "border-[#FECACA] bg-[#FEF2F2] text-[#B91C1C]",
  "기록 대기": "border-[#E8E8E8] bg-white text-[#A9A9A9]",
};

const METRIC_META: Record<TrendMetric, { label: string; unit: string }> = {
  score: { label: "시험 성적", unit: "점" },
  homework: { label: "과제 수행률", unit: "%" },
  wrong_rate: { label: "오답 정복률", unit: "%" },
  attendance: { label: "출석률", unit: "%" },
};

type StudentSortKey = "avgScore" | "homeworkRate" | "wrongConquestRate" | "attendanceRate";

function RevealChapter({
  children,
  className = "",
  delay = 0,
}: {
  children: React.ReactNode;
  className?: string;
  delay?: number;
}) {
  return (
    <motion.section
      initial={{ opacity: 0, y: 18 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.08 }}
      transition={{ duration: 0.65, delay, ease: MATHI_EASE }}
      className={className}
    >
      {children}
    </motion.section>
  );
}

export default function AnalyticsPage() {
  const {
    state,
    addExamAnalysisDirect,
    deleteExamAnalysisDirect,
    sendCopilotPrompt,
    setCopilotOpen,
    copilotBusy,
  } = useUnidesk();

  const [activeTab, setActiveTab] = useState<"students" | "exam">("students");

  // Student analytics controls
  const hasRealStudentData = state.students.length > 0 && state.dailyRecords.length > 0;
  const [dataSourceOverride, setDataSourceOverride] = useState<"auto" | "live" | "sample">("auto");
  const useSampleStudents =
    dataSourceOverride === "sample" || (dataSourceOverride === "auto" && !hasRealStudentData);

  const [period, setPeriod] = useState<AnalyticsPeriod>("30d");
  const [selectedClassId, setSelectedClassId] = useState<string>("all");
  const [selectedStudentId, setSelectedStudentId] = useState<string>("all");
  const [trendMetric, setTrendMetric] = useState<TrendMetric>("score");
  const [studentSort, setStudentSort] = useState<StudentSortKey>("avgScore");

  // Exam paper analysis controls
  const savedExamReports = useMemo(() => state.examAnalyses || [], [state.examAnalyses]);
  const sampleExamReport = useMemo(() => createSampleExamAnalysis(), []);
  const allExamReports = useMemo(
    () => (savedExamReports.length > 0 ? savedExamReports : [sampleExamReport]),
    [savedExamReports, sampleExamReport]
  );
  const [selectedExamId, setSelectedExamId] = useState<string>("");
  const activeExamReport: ExamAnalysisReport = useMemo(
    () => allExamReports.find(r => r.id === selectedExamId) ?? allExamReports[0],
    [allExamReports, selectedExamId]
  );

  const [uploadPanelOpen, setUploadPanelOpen] = useState(false);
  const [examTitleInput, setExamTitleInput] = useState("");
  const [schoolInput, setSchoolInput] = useState("");
  const [gradeInput, setGradeInput] = useState("고1");
  const [semesterInput, setSemesterInput] = useState("1학기 중간고사");
  const [subjectInput, setSubjectInput] = useState("수학");
  const [notesInput, setNotesInput] = useState("");
  const [examFile, setExamFile] = useState<{
    name: string;
    mimeType: string;
    base64?: string;
    extractedText?: string;
    summary?: string;
  } | null>(null);
  const [parsingFile, setParsingFile] = useState(false);
  const [analyzingExam, setAnalyzingExam] = useState(false);
  const [examStatusMsg, setExamStatusMsg] = useState("");

  // Quick AI analytics query bar
  const [aiQuery, setAiQuery] = useState("");
  const [exportingPng, setExportingPng] = useState(false);

  const exportAreaRef = useRef<HTMLDivElement>(null);
  const examFileInputRef = useRef<HTMLInputElement>(null);

  const sampleDataset = useMemo(() => createSampleStudentDataset(), []);
  const activeDataset = useMemo(
    () =>
      useSampleStudents
        ? sampleDataset
        : {
            classes: state.classes,
            students: state.students,
            dailyRecords: state.dailyRecords,
          },
    [useSampleStudents, sampleDataset, state.classes, state.students, state.dailyRecords]
  );

  const effectiveClassId = useMemo(() => {
    if (selectedClassId === "all") return "all";
    return activeDataset.classes.some(c => c.id === selectedClassId) ? selectedClassId : "all";
  }, [selectedClassId, activeDataset.classes]);

  const studentsInScope = useMemo(
    () =>
      effectiveClassId === "all"
        ? activeDataset.students
        : activeDataset.students.filter(s => s.classId === effectiveClassId),
    [activeDataset.students, effectiveClassId]
  );

  const effectiveStudentId = useMemo(() => {
    if (selectedStudentId === "all") return "all";
    return studentsInScope.some(s => s.id === selectedStudentId) ? selectedStudentId : "all";
  }, [selectedStudentId, studentsInScope]);

  const summary = useMemo(
    () =>
      computeStudentAnalytics({
        classes: activeDataset.classes,
        students: activeDataset.students,
        dailyRecords: activeDataset.dailyRecords,
        period,
        classId: effectiveClassId,
        studentId: effectiveStudentId,
      }),
    [activeDataset, period, effectiveClassId, effectiveStudentId]
  );

  const sortedStudentRows = useMemo(() => {
    return [...summary.studentRows].sort((a, b) => (b[studentSort] ?? -1) - (a[studentSort] ?? -1));
  }, [summary.studentRows, studentSort]);

  const selectedStudentObj = useMemo(
    () => studentsInScope.find(s => s.id === effectiveStudentId) ?? null,
    [studentsInScope, effectiveStudentId]
  );

  const selectedStudentRow = useMemo(
    () =>
      selectedStudentObj
        ? summary.studentRows.find(r => r.student.id === selectedStudentObj.id) ?? null
        : null,
    [selectedStudentObj, summary.studentRows]
  );

  const selectedClassObj = useMemo(
    () => activeDataset.classes.find(c => c.id === effectiveClassId) ?? null,
    [activeDataset.classes, effectiveClassId]
  );

  const trendChartData = useMemo(
    () =>
      summary.trendSeries.map(pt => ({
        label: pt.label,
        date: pt.date,
        value:
          trendMetric === "score"
            ? pt.score
            : trendMetric === "homework"
              ? pt.homeworkRate
              : trendMetric === "wrong_rate"
                ? pt.wrongConquestRate
                : pt.attendanceRate,
        benchmark: trendMetric === "score" ? pt.classAvgScore : null,
        meta:
          trendMetric === "score" && pt.examCount > 0
            ? `응시 ${pt.examCount}건`
            : `기록 ${pt.sampleSize}건`,
      })),
    [summary.trendSeries, trendMetric]
  );

  const maxUnitShare = useMemo(
    () => Math.max(1, ...activeExamReport.unitBreakdown.map(u => u.sharePct)),
    [activeExamReport.unitBreakdown]
  );

  async function handleExportPng() {
    if (!exportAreaRef.current || exportingPng) return;
    setExportingPng(true);
    try {
      const dataUrl = await toPng(exportAreaRef.current, {
        cacheBust: true,
        pixelRatio: 2,
        backgroundColor: "#FFFFFF",
      });
      const link = document.createElement("a");
      link.download =
        activeTab === "students"
          ? `unidesk-student-analytics.png`
          : `unidesk-exam-analysis-${activeExamReport.schoolName || "report"}.png`;
      link.href = dataUrl;
      link.click();
    } finally {
      setExportingPng(false);
    }
  }

  async function handleExamFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setParsingFile(true);
    setExamStatusMsg("시험지 파일을 읽는 중...");
    try {
      const parsed = await prepareCopilotAttachment(file);
      setExamFile(parsed);
      if (!examTitleInput.trim()) {
        setExamTitleInput(file.name.replace(/\.[^.]+$/, ""));
      }
      setExamStatusMsg(`첨부 준비 완료: ${parsed.name}${parsed.summary ? ` (${parsed.summary})` : ""}`);
    } catch (err) {
      setExamStatusMsg(err instanceof Error ? err.message : "파일을 읽지 못했습니다.");
    } finally {
      setParsingFile(false);
      e.target.value = "";
    }
  }

  async function handleRunExamAnalysis(e: React.FormEvent) {
    e.preventDefault();
    if (analyzingExam) return;
    if (!examFile && !examTitleInput.trim() && !notesInput.trim()) {
      setExamStatusMsg("시험지 파일을 올리거나 시험명·분석 메모를 입력해 주세요.");
      return;
    }

    setAnalyzingExam(true);
    setExamStatusMsg("AI가 시험지의 단원 배점, 난이도 분포, 6축 출제 DNA를 분석하고 있습니다...");
    try {
      const res = await authFetch("/api/analytics/exam-paper", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: examTitleInput.trim() || undefined,
          schoolName: schoolInput.trim() || undefined,
          grade: gradeInput.trim() || undefined,
          semester: semesterInput.trim() || undefined,
          subject: subjectInput.trim() || undefined,
          notes: notesInput.trim() || undefined,
          extractedText: examFile?.extractedText,
          imageBase64: examFile?.base64,
          imageMimeType: examFile?.mimeType,
          filename: examFile?.name,
        }),
      });
      const data = (await res.json()) as {
        report?: ExamAnalysisReport;
        error?: string;
        usedFallback?: boolean;
      };
      if (!res.ok || !data.report) {
        setExamStatusMsg(data.error || "시험지 분석에 실패했습니다.");
        return;
      }

      const saved = addExamAnalysisDirect(data.report);
      setSelectedExamId(saved.id);
      setUploadPanelOpen(false);
      setExamFile(null);
      setNotesInput("");
      setExamStatusMsg(
        data.usedFallback
          ? "분석 완료 (구조화 기본 엔진 적용 · API 키 연동 시 실제 문항을 정밀 판독합니다)."
          : `정밀 분석이 완료되어 저장되었습니다: ${saved.title}`
      );
    } catch {
      setExamStatusMsg("네트워크 오류로 시험지 분석에 실패했습니다.");
    } finally {
      setAnalyzingExam(false);
    }
  }

  async function handleAskAiInsight(promptText: string) {
    const clean = promptText.trim();
    if (!clean || copilotBusy) return;
    setCopilotOpen(true);
    setAiQuery("");

    const contextHeader =
      activeTab === "exam"
        ? `[현재 보고 있는 시험지 분석: ${activeExamReport.title} / 난이도 ${activeExamReport.overallDifficulty}/10 / 예상 1등급 컷 ${activeExamReport.expectedCutoffs.grade1}점]\n`
        : `[현재 데이터 분석 범위: ${selectedClassObj?.name || "전체 반"} · ${selectedStudentObj?.name || "전체 학생"} / 평균 ${summary.avgScore ?? "-"}점 / 출석률 ${summary.attendanceRate ?? "-"}% / 과제율 ${summary.homeworkRate ?? "-"}%]\n`;

    await sendCopilotPrompt(`${contextHeader}${clean}`);
  }

  const aiPresets =
    activeTab === "students"
      ? [
          "집중 케어 학생과 공통 취약 단원 대응책 정리",
          "반별 성적·과제·오답 격차 및 개선 액션 제안",
          "상승세 학생 학부모 칭찬 코멘트 초안 작성",
        ]
      : [
          `${activeExamReport.schoolName} 킬러 문항 대비 쌍둥이 3문제 출제`,
          `${activeExamReport.schoolName} 시험 학부모 설명회 3줄 브리핑`,
          "취약 단원 중심 기말고사 4주 커리큘럼 설계",
        ];

  return (
    <div className="min-w-0 space-y-12 pb-16">
      {/* ==================== EDITORIAL HERO HEADER (MATHI STYLE) ==================== */}
      <motion.header
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.55, ease: MATHI_EASE }}
        className="space-y-8 border-b border-[#E8E8E8] pb-8"
      >
        <div className="flex flex-wrap items-center justify-between gap-3 font-mono-tabular text-[11px] text-[#757575]">
          <span className="inline-flex items-center gap-2">
            <span className="inline-block h-1.5 w-1.5 shrink-0 bg-accent" />
            05 — <ScrambleText text="DATA & EXAM ANALYTICS" triggerKey={activeTab} />
          </span>

          <div className="no-print flex items-center gap-4 text-[11px]">
            <button
              type="button"
              onClick={handleExportPng}
              disabled={exportingPng}
              className="inline-flex items-center gap-1.5 whitespace-nowrap text-[#757575] transition-colors hover:text-black disabled:opacity-40"
            >
              {exportingPng ? <Loader2 size={12} className="animate-spin" /> : <Download size={12} />}
              PNG 저장
            </button>
            <span className="h-3 w-px bg-[#E8E8E8]" />
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 whitespace-nowrap text-[#757575] transition-colors hover:text-black"
            >
              <Printer size={12} />
              인쇄 · PDF
            </button>
          </div>
        </div>

        <div className="flex flex-col justify-between gap-6 lg:flex-row lg:items-end">
          <div className="min-w-0">
            <h1 className="text-3xl font-semibold leading-[1.16] tracking-[-0.04em] text-black sm:text-[38px]">
              시험지 · 학생 데이터 분석
            </h1>
            <p className="mt-3 max-w-2xl break-keep text-[13px] leading-relaxed text-[#757575]">
              학생 학습 기록과 학교 시험지를 한 화면에서 시각화해 성취 추이, 취약 단원, 출제 DNA까지 넓고 선명하게 파악합니다.
            </p>
          </div>

          {/* Animated Sliding Underline Tabs */}
          <div className="flex shrink-0 items-center gap-7 border-b border-transparent text-xs">
            {[
              { id: "students" as const, no: "01", label: "학생 · 반 데이터" },
              {
                id: "exam" as const,
                no: "02",
                label: `시험지 정밀 분석 (${savedExamReports.length})`,
              },
            ].map(tab => {
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`relative inline-flex items-center gap-2 whitespace-nowrap pb-2.5 transition-colors ${
                    active ? "font-semibold text-black" : "text-[#8C8C8C] hover:text-black"
                  }`}
                >
                  <span className="font-mono-tabular text-[10px] text-[#A9A9A9]">{tab.no}</span>
                  <span>{tab.label}</span>
                  {active && (
                    <motion.span
                      layoutId="analytics-main-tab-indicator"
                      transition={{ type: "spring", stiffness: 420, damping: 34 }}
                      className="absolute right-0 bottom-0 left-0 h-[2px] bg-accent"
                    />
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Minimal Underline AI Command Bar */}
        <div className="no-print space-y-3 pt-1">
          <form
            onSubmit={e => {
              e.preventDefault();
              void handleAskAiInsight(aiQuery);
            }}
            className="flex items-center gap-3 border-b border-black pb-2.5"
          >
            <span className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap font-mono-tabular text-xs font-semibold text-accent">
              <Sparkles size={12} /> AI ANALYST &gt;
            </span>
            <input
              type="text"
              value={aiQuery}
              onChange={e => setAiQuery(e.target.value)}
              placeholder={
                activeTab === "students"
                  ? '데이터에 대해 바로 물어보세요 — 예: "최근 성적이 떨어진 학생과 공통 취약 단원을 표로 정리해줘"'
                  : '시험지 분석 결과를 활용해 지시하세요 — 예: "킬러 문항과 유사한 쌍둥이 문제 3개 만들어줘"'
              }
              className="min-w-0 flex-1 bg-transparent text-xs text-black placeholder:text-[#A9A9A9] focus:outline-none sm:text-sm"
            />
            <button
              type="submit"
              disabled={copilotBusy || !aiQuery.trim()}
              className="shrink-0 bg-black px-4 py-1.5 font-mono-tabular text-[11px] font-medium text-white transition-colors hover:bg-accent-hover hover:text-accent-hover-fg disabled:opacity-25"
            >
              ANALYZE
            </button>
          </form>

          <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-[11px]">
            <span className="font-mono-tabular text-[10px] text-[#A9A9A9]">QUICK INSIGHT</span>
            {aiPresets.map(preset => (
              <button
                key={preset}
                type="button"
                onClick={() => void handleAskAiInsight(preset)}
                className="max-w-full truncate text-left text-[#666666] underline decoration-[#E0E0E0] underline-offset-4 transition-colors hover:text-black hover:decoration-black"
              >
                {preset}
              </button>
            ))}
          </div>
        </div>
      </motion.header>

      {/* ==================== ANIMATED TAB STAGE ==================== */}
      <AnimatePresence mode="wait">
        {/* ==================== TAB 1: STUDENT & CLASS ANALYTICS ==================== */}
        {activeTab === "students" && (
          <motion.div
            key="tab-students"
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.4, ease: MATHI_EASE }}
            ref={exportAreaRef}
            className="min-w-0 space-y-14 bg-white"
          >
            {/* Open Hairline Filter & Live-Mode Strip */}
            <div className="no-print flex flex-col justify-between gap-4 border-b border-[#E8E8E8] pb-5 xl:flex-row xl:items-center">
              <div className="flex min-w-0 flex-wrap items-center gap-3 text-xs">
                {useSampleStudents ? (
                  <span className="break-keep text-xs text-[#666666]">
                    {hasRealStudentData
                      ? "샘플 미리보기 모드입니다."
                      : "등록된 학습 기록이 없어 샘플 데이터로 시각화 중입니다."}
                    {!hasRealStudentData && (
                      <Link
                        href="/students"
                        className="ml-2 whitespace-nowrap font-semibold text-black underline underline-offset-4"
                      >
                        학생 시트 입력 →
                      </Link>
                    )}
                  </span>
                ) : (
                  <span className="text-xs text-[#666666]">
                    원생 {state.students.length}명 · 누적 기록 {state.dailyRecords.length}건 실시간 반영
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-3 text-xs">
                {/* Sliding Pill Period Switcher */}
                <div className="inline-flex shrink-0 items-center gap-1 border border-[#E8E8E8] bg-[#FAFAFA] p-0.5">
                  {(
                    [
                      { id: "7d", label: "7일" },
                      { id: "30d", label: "30일" },
                      { id: "all", label: "전체" },
                    ] as const
                  ).map(p => {
                    const active = period === p.id;
                    return (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => setPeriod(p.id)}
                        className={`relative whitespace-nowrap px-3 py-1 font-mono-tabular text-[11px] transition-colors ${
                          active ? "font-semibold text-white" : "text-[#757575] hover:text-black"
                        }`}
                      >
                        {active && (
                          <motion.span
                            layoutId="analytics-period-pill"
                            transition={{ type: "spring", stiffness: 450, damping: 34 }}
                            className="absolute inset-0 bg-black"
                          />
                        )}
                        <span className="relative z-10">{p.label}</span>
                      </button>
                    );
                  })}
                </div>

                <select
                  value={effectiveClassId}
                  onChange={e => {
                    setSelectedClassId(e.target.value);
                    setSelectedStudentId("all");
                  }}
                  className="max-w-[180px] border-b border-[#CCCCCC] bg-transparent py-1 pr-2 text-xs text-black focus:border-black focus:outline-none"
                >
                  <option value="all">전체 반 ({activeDataset.classes.length})</option>
                  {activeDataset.classes.map(c => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>

                <select
                  value={effectiveStudentId}
                  onChange={e => setSelectedStudentId(e.target.value)}
                  className="max-w-[180px] border-b border-[#CCCCCC] bg-transparent py-1 pr-2 text-xs text-black focus:border-black focus:outline-none"
                >
                  <option value="all">전체 학생 ({studentsInScope.length}명)</option>
                  {studentsInScope.map(s => (
                    <option key={s.id} value={s.id}>
                      {s.name} ({s.grade})
                    </option>
                  ))}
                </select>

                <button
                  type="button"
                  onClick={() =>
                    setDataSourceOverride(useSampleStudents ? "live" : "sample")
                  }
                  className="whitespace-nowrap border border-[#E8E8E8] px-3 py-1 font-mono-tabular text-[10px] font-medium text-[#555555] transition-colors hover:border-black hover:text-black"
                >
                  {useSampleStudents ? "실제 데이터" : "샘플 보기"}
                </button>
              </div>
            </div>

            {/* SPACIOUS 4-COLUMN EDITORIAL KPI BAND */}
            <RevealChapter className="border-b border-[#E8E8E8] pb-12">
              <div className="grid grid-cols-1 gap-8 sm:grid-cols-2 lg:grid-cols-4 lg:gap-0">
                {/* KPI 01 */}
                <div className="min-w-0 lg:pr-8">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono-tabular text-[10px] font-semibold text-[#A9A9A9]">01</span>
                    <span className="text-[11px] font-medium text-[#757575]">평균 시험 성적</span>
                  </div>
                  <div className="mt-4 flex flex-wrap items-baseline gap-x-2 gap-y-1">
                    <AnimatedMetricValue
                      value={summary.avgScore}
                      decimals={1}
                      className="font-mono-tabular text-4xl font-semibold leading-none tracking-[-0.05em] text-black xl:text-[42px]"
                    />
                    <span className="text-xs text-[#757575]">점</span>
                    {summary.scoreDelta !== null && (
                      <span
                        className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 font-mono-tabular text-[10px] font-semibold ${
                          summary.scoreDelta >= 0
                            ? "bg-[#F0FDF4] text-[#15803D]"
                            : "bg-[#FEF2F2] text-[#B91C1C]"
                        }`}
                      >
                        {summary.scoreDelta >= 0 ? (
                          <ArrowUpRight size={11} />
                        ) : (
                          <ArrowDownRight size={11} />
                        )}
                        {summary.scoreDelta >= 0 ? `+${summary.scoreDelta}` : summary.scoreDelta}
                      </span>
                    )}
                  </div>
                  <p className="mt-4 text-xs text-[#757575]">
                    집계 시험 {summary.totalExams}건 · 대상 {summary.totalStudents}명
                  </p>
                </div>

                {/* KPI 02 */}
                <div className="min-w-0 border-t border-[#F0F0F0] pt-6 sm:border-t-0 sm:pt-0 lg:border-l lg:border-[#E8E8E8] lg:px-8">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono-tabular text-[10px] font-semibold text-[#A9A9A9]">02</span>
                    <span className="text-[11px] font-medium text-[#757575]">출석 성실도</span>
                  </div>
                  <div className="mt-4 flex items-baseline gap-1.5">
                    <AnimatedMetricValue
                      value={summary.attendanceRate}
                      decimals={1}
                      className="font-mono-tabular text-4xl font-semibold leading-none tracking-[-0.05em] text-black xl:text-[42px]"
                    />
                    <span className="text-xs text-[#757575]">%</span>
                  </div>
                  <p className="mt-4 font-mono-tabular text-xs text-[#757575]">
                    출석 {summary.attendanceSplit.present} · 지각 {summary.attendanceSplit.late} · 결석{" "}
                    {summary.attendanceSplit.absent}
                  </p>
                </div>

                {/* KPI 03 */}
                <div className="min-w-0 border-t border-[#F0F0F0] pt-6 lg:border-t-0 lg:border-l lg:border-[#E8E8E8] lg:px-8 lg:pt-0">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono-tabular text-[10px] font-semibold text-[#A9A9A9]">03</span>
                    <span className="text-[11px] font-medium text-[#757575]">과제 수행률</span>
                  </div>
                  <div className="mt-4 flex items-baseline gap-1.5">
                    <AnimatedMetricValue
                      value={summary.homeworkRate}
                      decimals={1}
                      className="font-mono-tabular text-4xl font-semibold leading-none tracking-[-0.05em] text-black xl:text-[42px]"
                    />
                    <span className="text-xs text-[#757575]">%</span>
                  </div>
                  <p className="mt-4 font-mono-tabular text-xs text-[#757575]">
                    완료 {summary.homeworkSplit.done} · 부분 {summary.homeworkSplit.partial} · 미이행{" "}
                    {summary.homeworkSplit.missing}
                  </p>
                </div>

                {/* KPI 04 */}
                <div className="min-w-0 border-t border-[#F0F0F0] pt-6 lg:border-t-0 lg:border-l lg:border-[#E8E8E8] lg:pt-0 lg:pl-8">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono-tabular text-[10px] font-semibold text-[#A9A9A9]">04</span>
                    <span className="text-[11px] font-medium text-[#757575]">오답 정복률</span>
                  </div>
                  <div className="mt-4 flex items-baseline gap-1.5">
                    <AnimatedMetricValue
                      value={summary.wrongConquestRate}
                      decimals={1}
                      className="font-mono-tabular text-4xl font-semibold leading-none tracking-[-0.05em] text-accent xl:text-[42px]"
                    />
                    <span className="text-xs text-[#757575]">%</span>
                  </div>
                  <div className="mt-4 flex items-center justify-between gap-2 text-xs text-[#757575]">
                    <span className="truncate font-mono-tabular">
                      해결 {summary.wrongCounts.corrected}/{summary.wrongCounts.total}문항
                    </span>
                    {selectedStudentRow ? (
                      <span
                        className={`shrink-0 border px-2 py-0.5 text-[10px] font-semibold ${
                          STUDENT_STATUS_STYLE[selectedStudentRow.status] || STUDENT_STATUS_STYLE["안정"]
                        }`}
                      >
                        {selectedStudentRow.status}
                      </span>
                    ) : (
                      <span
                        className={`shrink-0 whitespace-nowrap font-mono-tabular ${
                          summary.careNeededCount > 0 ? "font-semibold text-[#DC2626]" : ""
                        }`}
                      >
                        케어 {summary.careNeededCount}명
                      </span>
                    )}
                  </div>
                </div>
              </div>
            </RevealChapter>

            {/* CHAPTER 01: TREND & SCORE DISTRIBUTION (OPEN ASYMMETRIC SPLIT) */}
            <RevealChapter className="grid gap-12 border-b border-[#E8E8E8] pb-14 lg:grid-cols-12">
              <div className="min-w-0 lg:col-span-8 lg:pr-4">
                <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
                  <div className="min-w-0">
                    <div className="font-mono-tabular text-[10px] tracking-[0.06em] text-[#A9A9A9]">
                      01 / TREND ANALYTICS
                    </div>
                    <h2 className="mt-1.5 text-lg font-semibold tracking-[-0.02em] text-black">
                      {selectedStudentObj
                        ? `${selectedStudentObj.name} 학생 ${METRIC_META[trendMetric].label} 추이`
                        : `${selectedClassObj?.name || "전체 원생"} ${METRIC_META[trendMetric].label} 추이`}
                    </h2>
                  </div>

                  {/* Animated Metric Switcher */}
                  <div className="no-print flex shrink-0 flex-wrap items-center gap-1 border border-[#E8E8E8] bg-[#FAFAFA] p-0.5">
                    {(Object.keys(METRIC_META) as TrendMetric[]).map(key => {
                      const active = trendMetric === key;
                      return (
                        <button
                          key={key}
                          type="button"
                          onClick={() => setTrendMetric(key)}
                          className={`relative whitespace-nowrap px-3 py-1 text-[11px] transition-colors ${
                            active ? "font-semibold text-white" : "text-[#757575] hover:text-black"
                          }`}
                        >
                          {active && (
                            <motion.span
                              layoutId="analytics-trend-metric-pill"
                              transition={{ type: "spring", stiffness: 450, damping: 34 }}
                              className="absolute inset-0 bg-black"
                            />
                          )}
                          <span className="relative z-10">{METRIC_META[key].label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <TrendAreaChart
                  data={trendChartData}
                  unit={METRIC_META[trendMetric].unit}
                  primaryLabel={
                    selectedStudentObj
                      ? selectedStudentObj.name
                      : selectedClassObj?.name || "전체 평균"
                  }
                  benchmarkLabel={selectedClassObj ? `${selectedClassObj.name} 평균` : "전체 평균"}
                  showBenchmark={trendMetric === "score" && effectiveStudentId !== "all"}
                  accentHex={trendMetric === "score" ? "#111111" : "#2563EB"}
                  seriesKey={`${trendMetric}-${effectiveClassId}-${effectiveStudentId}-${period}`}
                />
              </div>

              <div className="min-w-0 border-t border-[#E8E8E8] pt-10 lg:col-span-4 lg:border-t-0 lg:border-l lg:border-[#E8E8E8] lg:pt-0 lg:pl-10">
                <div className="mb-6">
                  <div className="font-mono-tabular text-[10px] tracking-[0.06em] text-[#A9A9A9]">
                    02 / SCORE DISTRIBUTION
                  </div>
                  <h2 className="mt-1.5 text-lg font-semibold tracking-[-0.02em] text-black">
                    성적 등급대 분포
                  </h2>
                </div>
                <DonutDistributionChart buckets={summary.scoreTiers} totalLabel="총 응시" />
              </div>
            </RevealChapter>

            {/* CHAPTER 02: 5-AXIS COMPETENCY & WEAK UNITS */}
            <RevealChapter className="grid gap-12 border-b border-[#E8E8E8] pb-14 lg:grid-cols-12">
              <div className="min-w-0 lg:col-span-5">
                <div className="mb-6">
                  <div className="font-mono-tabular text-[10px] tracking-[0.06em] text-[#A9A9A9]">
                    03 / COMPETENCY RADAR
                  </div>
                  <h2 className="mt-1.5 text-lg font-semibold tracking-[-0.02em] text-black">
                    5축 학습 역량 밸런스
                  </h2>
                  <p className="mt-1 text-xs text-[#757575]">
                    학원 전체 평균 대비 선택 대상의 영역별 균형을 비교합니다.
                  </p>
                </div>
                <RadarPolygonChart
                  axes={summary.radarAxes}
                  targetLabel={
                    selectedStudentObj
                      ? `${selectedStudentObj.name} 학생`
                      : selectedClassObj?.name || "전체 원생"
                  }
                  benchmarkLabel="학원 전체 평균"
                  accentHex="#2563EB"
                />
              </div>

              <div className="min-w-0 border-t border-[#E8E8E8] pt-10 lg:col-span-7 lg:border-t-0 lg:border-l lg:border-[#E8E8E8] lg:pt-0 lg:pl-10">
                <div className="mb-6 flex items-end justify-between gap-3">
                  <div className="min-w-0">
                    <div className="font-mono-tabular text-[10px] tracking-[0.06em] text-[#A9A9A9]">
                      04 / WEAK UNIT HEAT RANKING
                    </div>
                    <h2 className="mt-1.5 text-lg font-semibold tracking-[-0.02em] text-black">
                      취약 단원 오답 집중도 TOP {Math.max(1, summary.weakUnits.length)}
                    </h2>
                  </div>
                  <Link
                    href="/problems"
                    className="no-print inline-flex shrink-0 items-center gap-1 whitespace-nowrap text-xs font-medium text-[#757575] transition-colors hover:text-black"
                  >
                    클리닉 출제 <ArrowUpRight size={13} />
                  </Link>
                </div>

                {summary.weakUnits.length === 0 ? (
                  <div className="flex h-56 items-center justify-center border border-dashed border-[#E8E8E8] bg-[#FAFAFA] px-4 text-center text-xs text-[#8C8C8C]">
                    기록된 취약 단원(오답 단원)이 아직 없습니다.
                  </div>
                ) : (
                  <div className="mathi-index-list space-y-4">
                    {summary.weakUnits.map((item, idx) => {
                      const maxOcc = summary.weakUnits[0]?.occurrences || 1;
                      const barPct = Math.max(8, Math.round((item.occurrences / maxOcc) * 100));
                      return (
                        <div key={item.unit} className="mathi-index-row min-w-0 space-y-2 py-0.5">
                          <div className="flex items-center justify-between gap-3 text-xs">
                            <div className="flex min-w-0 flex-1 items-center gap-2.5">
                              <span className="shrink-0 font-mono-tabular text-[10px] text-[#A9A9A9]">
                                {String(idx + 1).padStart(2, "0")}
                              </span>
                              <span className="truncate font-medium text-black" title={item.unit}>
                                {item.unit}
                              </span>
                              <span className="hidden truncate text-[11px] text-[#8C8C8C] sm:inline">
                                ({item.students.slice(0, 3).join(", ")}
                                {item.students.length > 3 ? ` 외 ${item.students.length - 3}명` : ""})
                              </span>
                            </div>
                            <span className="shrink-0 whitespace-nowrap font-mono-tabular text-xs text-[#161715]">
                              <strong>{item.occurrences}회</strong>
                              <span className="ml-2 text-[#8C8C8C]">{item.sharePct}%</span>
                            </span>
                          </div>
                          <div className="h-1.5 w-full overflow-hidden bg-[#F2F2F2]">
                            <motion.div
                              className="h-full"
                              initial={{ width: 0 }}
                              whileInView={{ width: `${barPct}%` }}
                              viewport={{ once: true }}
                              transition={{
                                duration: 0.7,
                                delay: idx * 0.05,
                                ease: MATHI_EASE,
                              }}
                              style={{
                                backgroundColor:
                                  idx === 0 ? "#DC2626" : idx === 1 ? "#D97706" : "#111111",
                              }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </RevealChapter>

            {/* CHAPTER 03: CLASS BENCHMARK (OPEN 3-COL AIRY GRID WITH MATHI HOVER DIMMING) */}
            {effectiveClassId === "all" && summary.classComparison.length > 0 && (
              <RevealChapter className="border-b border-[#E8E8E8] pb-14">
                <div className="mb-7 flex items-end justify-between gap-3">
                  <div>
                    <div className="font-mono-tabular text-[10px] tracking-[0.06em] text-[#A9A9A9]">
                      05 / CLASS BENCHMARK
                    </div>
                    <h2 className="mt-1.5 text-lg font-semibold tracking-[-0.02em] text-black">
                      반별 핵심 지표 비교
                    </h2>
                  </div>
                  <span className="font-mono-tabular text-xs text-[#757575]">
                    {summary.classComparison.length}개 반 · 클릭하여 상세 필터
                  </span>
                </div>

                <div className="mathi-index-list grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
                  {summary.classComparison.map((cls, clsIdx) => (
                    <motion.button
                      key={cls.classId}
                      type="button"
                      whileHover={{ y: -3 }}
                      transition={{ duration: 0.3, ease: MATHI_EASE }}
                      onClick={() => {
                        setSelectedClassId(cls.classId);
                        setSelectedStudentId("all");
                      }}
                      className="mathi-index-row group min-w-0 border-t-2 border-black bg-[#FAFAFA] p-6 text-left transition-colors hover:bg-[#F3F4F6]"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate text-sm font-semibold text-black">
                          {cls.className}
                        </span>
                        <span className="shrink-0 font-mono-tabular text-[11px] text-[#757575]">
                          {cls.studentCount}명
                        </span>
                      </div>

                      <div className="mt-5 space-y-3.5">
                        {[
                          { label: "평균 성적", value: cls.avgScore, unit: "점", color: "#111111" },
                          { label: "과제 수행", value: cls.homeworkRate, unit: "%", color: "#2563EB" },
                          { label: "오답 정복", value: cls.wrongConquestRate, unit: "%", color: "#0D9488" },
                        ].map(bar => (
                          <div key={bar.label}>
                            <div className="flex items-center justify-between text-[11px]">
                              <span className="text-[#757575]">{bar.label}</span>
                              <span className="font-mono-tabular font-semibold text-black">
                                {bar.value !== null ? `${bar.value}${bar.unit}` : "—"}
                              </span>
                            </div>
                            <div className="mt-1.5 h-1.5 w-full overflow-hidden bg-[#E8E8E8]">
                              <motion.div
                                className="h-full"
                                initial={{ width: 0 }}
                                whileInView={{ width: `${Math.min(100, bar.value ?? 0)}%` }}
                                viewport={{ once: true }}
                                transition={{
                                  duration: 0.75,
                                  delay: clsIdx * 0.08,
                                  ease: MATHI_EASE,
                                }}
                                style={{ backgroundColor: bar.color }}
                              />
                            </div>
                          </div>
                        ))}
                      </div>
                    </motion.button>
                  ))}
                </div>
              </RevealChapter>
            )}

            {/* CHAPTER 04: STUDENT PERFORMANCE INDEX (MATHI HOVER-DIMMING EDITORIAL TABLE) */}
            <RevealChapter>
              <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
                <div>
                  <div className="font-mono-tabular text-[10px] tracking-[0.06em] text-[#A9A9A9]">
                    06 / STUDENT PERFORMANCE INDEX
                  </div>
                  <h2 className="mt-1.5 text-lg font-semibold tracking-[-0.02em] text-black">
                    학생별 성취도 · 리스크 진단표
                  </h2>
                </div>

                <div className="no-print flex flex-wrap items-center gap-2 text-[11px]">
                  <span className="font-mono-tabular text-[10px] text-[#A9A9A9]">SORT</span>
                  {(
                    [
                      { key: "avgScore", label: "평균 성적" },
                      { key: "homeworkRate", label: "과제율" },
                      { key: "wrongConquestRate", label: "오답 정복" },
                      { key: "attendanceRate", label: "출석률" },
                    ] as const
                  ).map(opt => (
                    <button
                      key={opt.key}
                      type="button"
                      onClick={() => setStudentSort(opt.key)}
                      className={`whitespace-nowrap pb-0.5 transition-colors ${
                        studentSort === opt.key
                          ? "border-b border-black font-semibold text-black"
                          : "text-[#8C8C8C] hover:text-black"
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              {sortedStudentRows.length === 0 ? (
                <div className="border-y border-[#E8E8E8] py-14 text-center text-xs text-[#8C8C8C]">
                  표시할 학생 데이터가 없습니다.{" "}
                  <Link href="/students" className="font-semibold text-black underline underline-offset-4">
                    학생 시트에서 원생을 등록해 주세요
                  </Link>
                </div>
              ) : (
                <div className="overflow-x-auto border-t border-black">
                  <table className="w-full min-w-[780px] border-collapse text-left text-xs">
                    <thead>
                      <tr className="border-b border-[#E8E8E8] font-mono-tabular text-[10px] text-[#8C8C8C]">
                        <th className="whitespace-nowrap py-3.5 pr-4 font-medium">학생 / 반</th>
                        <th className="whitespace-nowrap px-3 py-3.5 font-medium">평균 성적</th>
                        <th className="whitespace-nowrap px-3 py-3.5 font-medium">최근 추이</th>
                        <th className="whitespace-nowrap px-3 py-3.5 font-medium">출석률</th>
                        <th className="whitespace-nowrap px-3 py-3.5 font-medium">과제율</th>
                        <th className="whitespace-nowrap px-3 py-3.5 font-medium">오답 정복</th>
                        <th className="whitespace-nowrap px-3 py-3.5 font-medium">주요 취약 단원</th>
                        <th className="whitespace-nowrap py-3.5 pl-4 text-right font-medium">진단</th>
                      </tr>
                    </thead>
                    <tbody className="mathi-index-list divide-y divide-[#EFEFEF]">
                      {sortedStudentRows.map(row => {
                        const isSelected = effectiveStudentId === row.student.id;
                        return (
                          <tr
                            key={row.student.id}
                            onClick={() =>
                              setSelectedStudentId(isSelected ? "all" : row.student.id)
                            }
                            className={`mathi-index-row cursor-pointer ${
                              isSelected ? "bg-[#F5F7FF]" : "hover:bg-[#FAFAFA]"
                            }`}
                          >
                            <td className="py-4 pr-4">
                              <div className="flex items-center gap-2 whitespace-nowrap">
                                <span className="text-[13px] font-semibold text-black">
                                  {row.student.name}
                                </span>
                                <span className="text-[11px] text-[#8C8C8C]">
                                  {row.student.grade} · {row.student.schoolName || row.className}
                                </span>
                              </div>
                              <div className="mt-0.5 truncate text-[10px] text-[#A9A9A9]">
                                {row.className}
                              </div>
                            </td>
                            <td className="whitespace-nowrap px-3 py-4 font-mono-tabular">
                              <span className="text-[13px] font-semibold text-black">
                                {row.avgScore !== null ? `${row.avgScore}점` : "—"}
                              </span>
                              {row.scoreDelta !== null && (
                                <span
                                  className={`ml-1.5 text-[10px] font-semibold ${
                                    row.scoreDelta >= 0 ? "text-[#16A34A]" : "text-[#DC2626]"
                                  }`}
                                >
                                  {row.scoreDelta >= 0 ? `+${row.scoreDelta}` : row.scoreDelta}
                                </span>
                              )}
                            </td>
                            <td className="whitespace-nowrap px-3 py-4">
                              <MiniSparkline
                                values={row.sparkline}
                                color={
                                  row.status === "집중 케어"
                                    ? "#DC2626"
                                    : row.status === "상승세"
                                      ? "#2563EB"
                                      : "#111111"
                                }
                              />
                            </td>
                            <td className="whitespace-nowrap px-3 py-4 font-mono-tabular text-[#161715]">
                              {row.attendanceRate !== null ? `${row.attendanceRate}%` : "—"}
                            </td>
                            <td className="whitespace-nowrap px-3 py-4 font-mono-tabular text-[#161715]">
                              {row.homeworkRate !== null ? `${row.homeworkRate}%` : "—"}
                            </td>
                            <td className="whitespace-nowrap px-3 py-4 font-mono-tabular text-[#161715]">
                              {row.wrongConquestRate !== null ? `${row.wrongConquestRate}%` : "—"}
                            </td>
                            <td className="px-3 py-4">
                              <div className="flex flex-wrap gap-1.5">
                                {row.weakUnits.length > 0 ? (
                                  row.weakUnits.map(u => (
                                    <span
                                      key={u}
                                      className="max-w-[140px] truncate border border-[#E8E8E8] bg-white px-2 py-0.5 text-[10px] text-[#555555]"
                                      title={u}
                                    >
                                      {u}
                                    </span>
                                  ))
                                ) : (
                                  <span className="text-[10px] text-[#A9A9A9]">—</span>
                                )}
                              </div>
                            </td>
                            <td className="whitespace-nowrap py-4 pl-4 text-right">
                              <span
                                className={`inline-block border px-2 py-0.5 text-[10px] font-semibold ${
                                  STUDENT_STATUS_STYLE[row.status] || STUDENT_STATUS_STYLE["안정"]
                                }`}
                              >
                                {row.status}
                              </span>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </RevealChapter>
          </motion.div>
        )}

        {/* ==================== TAB 2: EXAM PAPER ANALYTICS ==================== */}
        {activeTab === "exam" && (
          <motion.div
            key="tab-exam"
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.4, ease: MATHI_EASE }}
            className="min-w-0 space-y-12"
          >
            {/* Exam Library Strip + New Upload Toggle */}
            <div className="no-print flex flex-wrap items-center justify-between gap-4 border-b border-[#E8E8E8] pb-5">
              <div className="flex min-w-0 flex-wrap items-center gap-2.5">
                <span className="shrink-0 font-mono-tabular text-[10px] font-semibold text-[#A9A9A9]">
                  ANALYZED EXAMS
                </span>
                {allExamReports.map(rep => {
                  const isActive = rep.id === activeExamReport.id;
                  const isSample = rep.id === sampleExamReport.id && savedExamReports.length === 0;
                  return (
                    <div key={rep.id} className="inline-flex max-w-full items-center">
                      <button
                        type="button"
                        onClick={() => setSelectedExamId(rep.id)}
                        title={rep.title}
                        className={`max-w-[280px] truncate border px-3 py-1.5 text-xs transition-colors ${
                          isActive
                            ? "border-black bg-black font-semibold text-white"
                            : "border-[#E8E8E8] bg-white text-[#555555] hover:border-black hover:text-black"
                        }`}
                      >
                        {rep.title}
                        {isSample ? " (샘플)" : ""}
                      </button>
                      {!isSample && (
                        <button
                          type="button"
                          onClick={() => deleteExamAnalysisDirect(rep.id)}
                          title="분석 기록 삭제"
                          className="shrink-0 border border-l-0 border-[#E8E8E8] bg-white px-2 py-1.5 text-[#A9A9A9] transition-colors hover:text-[#DC2626]"
                        >
                          <Trash2 size={12} />
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>

              <button
                type="button"
                onClick={() => setUploadPanelOpen(v => !v)}
                className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap bg-black px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-accent-hover hover:text-accent-hover-fg"
              >
                <Upload size={13} />
                {uploadPanelOpen ? "업로드 닫기" : "새 시험지 AI 분석"}
              </button>
            </div>

            {examStatusMsg && (
              <div className="no-print break-keep border-l-2 border-black bg-[#FAFAFA] px-4 py-3 text-xs text-[#161715]">
                {examStatusMsg}
              </div>
            )}

            {/* Animated Collapsible Upload Drawer */}
            <AnimatePresence>
              {uploadPanelOpen && (
                <motion.form
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: "auto" }}
                  exit={{ opacity: 0, height: 0 }}
                  transition={{ duration: 0.35, ease: MATHI_EASE }}
                  onSubmit={handleRunExamAnalysis}
                  className="no-print overflow-hidden"
                >
                  <div className="space-y-5 border border-black bg-white p-6">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E8E8E8] pb-3.5">
                      <div>
                        <div className="font-mono-tabular text-[10px] font-semibold text-accent">
                          NEW EXAM PAPER UPLOAD
                        </div>
                        <h2 className="mt-1 text-base font-semibold text-black">
                          시험지 파일(PDF · 사진 · 한글 · 워드) 업로드 후 자동 통계화
                        </h2>
                      </div>
                      <span className="font-mono-tabular text-[10px] text-[#8C8C8C]">
                        단원 비중 · 난이도 · 6축 DNA · 문항 맵 자동 생성
                      </span>
                    </div>

                    <div className="grid gap-5 lg:grid-cols-12">
                      <div className="min-w-0 lg:col-span-5">
                        <input
                          ref={examFileInputRef}
                          type="file"
                          accept={UNIVERSAL_ACCEPT}
                          onChange={handleExamFileChange}
                          className="hidden"
                        />
                        <button
                          type="button"
                          onClick={() => examFileInputRef.current?.click()}
                          disabled={parsingFile}
                          className="flex h-full min-h-[160px] w-full flex-col items-center justify-center gap-2.5 border border-dashed border-[#CFCFCF] bg-[#FAFAFA] p-6 text-center transition-colors hover:border-black hover:bg-white"
                        >
                          {parsingFile ? (
                            <Loader2 size={22} className="animate-spin text-black" />
                          ) : examFile ? (
                            <FileText size={22} className="text-accent" />
                          ) : (
                            <FileSpreadsheet size={22} className="text-[#757575]" />
                          )}
                          <div className="max-w-full truncate text-xs font-semibold text-black">
                            {examFile ? examFile.name : "시험지 파일 선택 (PDF / JPG / PNG / HWPX / DOCX)"}
                          </div>
                          <div className="break-keep text-[11px] text-[#757575]">
                            {examFile?.summary || "사진으로 찍은 학교 내신 시험지도 바로 분석합니다"}
                          </div>
                        </button>
                      </div>

                      <div className="grid min-w-0 gap-3.5 sm:grid-cols-2 lg:col-span-7">
                        <div className="sm:col-span-2">
                          <label className="block font-mono-tabular text-[10px] text-[#757575]">
                            시험명 (선택 — 비워두면 파일에서 자동 인식)
                          </label>
                          <input
                            type="text"
                            value={examTitleInput}
                            onChange={e => setExamTitleInput(e.target.value)}
                            placeholder="예: 반포고 1학년 1학기 기말고사 수학"
                            className="mt-1 w-full border border-[#E8E8E8] px-3 py-2 text-xs text-black focus:border-black focus:outline-none"
                          />
                        </div>
                        <div>
                          <label className="block font-mono-tabular text-[10px] text-[#757575]">학교명</label>
                          <input
                            type="text"
                            value={schoolInput}
                            onChange={e => setSchoolInput(e.target.value)}
                            placeholder="예: 반포고"
                            className="mt-1 w-full border border-[#E8E8E8] px-3 py-2 text-xs text-black focus:border-black focus:outline-none"
                          />
                        </div>
                        <div className="grid grid-cols-2 gap-2">
                          <div>
                            <label className="block font-mono-tabular text-[10px] text-[#757575]">학년</label>
                            <input
                              type="text"
                              value={gradeInput}
                              onChange={e => setGradeInput(e.target.value)}
                              className="mt-1 w-full border border-[#E8E8E8] px-2.5 py-2 text-xs text-black focus:border-black focus:outline-none"
                            />
                          </div>
                          <div>
                            <label className="block font-mono-tabular text-[10px] text-[#757575]">과목</label>
                            <input
                              type="text"
                              value={subjectInput}
                              onChange={e => setSubjectInput(e.target.value)}
                              className="mt-1 w-full border border-[#E8E8E8] px-2.5 py-2 text-xs text-black focus:border-black focus:outline-none"
                            />
                          </div>
                        </div>
                        <div className="sm:col-span-2">
                          <label className="block font-mono-tabular text-[10px] text-[#757575]">
                            추가 분석 메모 / 시험 특징 (선택)
                          </label>
                          <textarea
                            rows={2}
                            value={notesInput}
                            onChange={e => setNotesInput(e.target.value)}
                            placeholder="예: 객관식 16번, 서술형 2번이 모의고사 4점 변형으로 체감 난이도가 높았음"
                            className="mt-1 w-full border border-[#E8E8E8] px-3 py-2 text-xs text-black focus:border-black focus:outline-none"
                          />
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center justify-end gap-3 pt-1">
                      <button
                        type="button"
                        onClick={() => setUploadPanelOpen(false)}
                        className="border border-[#E8E8E8] px-4 py-2 text-xs text-[#555555] hover:border-black hover:text-black"
                      >
                        취소
                      </button>
                      <button
                        type="submit"
                        disabled={analyzingExam || parsingFile}
                        className="inline-flex items-center gap-1.5 bg-black px-5 py-2 text-xs font-semibold text-white transition-colors hover:bg-accent-hover hover:text-accent-hover-fg disabled:opacity-40"
                      >
                        {analyzingExam ? (
                          <>
                            <Loader2 size={13} className="animate-spin" /> AI 정밀 분석 중...
                          </>
                        ) : (
                          <>
                            <BarChart3 size={13} /> AI 시험지 정밀 분석 실행
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                </motion.form>
              )}
            </AnimatePresence>

            {/* Exportable Spacious Exam Analysis Report */}
            <div ref={exportAreaRef} className="min-w-0 space-y-14 bg-white">
              {/* Executive Editorial Diagnosis */}
              <RevealChapter className="border-l-2 border-black pl-6">
                <div className="flex flex-col justify-between gap-5 lg:flex-row lg:items-start">
                  <div className="min-w-0 space-y-3">
                    <div className="flex flex-wrap items-center gap-2 font-mono-tabular text-[10px]">
                      <span className="shrink-0 bg-black px-2 py-0.5 font-semibold text-white">
                        EXAM PAPER REPORT
                      </span>
                      <span className="text-[#555555]">
                        {activeExamReport.schoolName} · {activeExamReport.grade} · {activeExamReport.subject}
                      </span>
                      <span className="text-[#A9A9A9]">/ {activeExamReport.semester}</span>
                      {activeExamReport.sourceFileName && (
                        <span
                          className="max-w-[260px] truncate text-[#A9A9A9]"
                          title={activeExamReport.sourceFileName}
                        >
                          ({activeExamReport.sourceFileName})
                        </span>
                      )}
                    </div>
                    <h2 className="break-keep text-2xl font-semibold tracking-[-0.035em] text-black sm:text-[30px]">
                      {activeExamReport.title}
                    </h2>
                    <p className="max-w-3xl break-keep text-sm leading-relaxed text-[#444444]">
                      {activeExamReport.headline}
                    </p>
                  </div>

                  <div className="no-print flex shrink-0 items-center gap-2">
                    <Link
                      href="/studio"
                      className="inline-flex items-center gap-1.5 whitespace-nowrap border border-black bg-white px-3.5 py-2 text-xs font-medium text-black transition-colors hover:bg-black hover:text-white"
                    >
                      AI 템플릿 카드 제작 <ArrowUpRight size={13} />
                    </Link>
                  </div>
                </div>
              </RevealChapter>

              {/* Spacious 4-Column Exam KPI Band */}
              <RevealChapter className="border-y border-[#E8E8E8] py-10">
                <div className="grid grid-cols-1 gap-8 sm:grid-cols-2 lg:grid-cols-4 lg:gap-0">
                  <div className="min-w-0 lg:pr-8">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono-tabular text-[10px] font-semibold text-[#A9A9A9]">01</span>
                      <span className="text-[11px] font-medium text-[#757575]">총 문항 · 배점</span>
                    </div>
                    <div className="mt-4 flex flex-wrap items-baseline gap-1.5 font-mono-tabular">
                      <AnimatedMetricValue
                        value={activeExamReport.totalQuestions}
                        decimals={0}
                        className="text-4xl font-semibold leading-none tracking-[-0.05em] text-black xl:text-[42px]"
                      />
                      <span className="text-xs text-[#757575]">문항</span>
                      <span className="ml-1 text-xs text-[#8C8C8C]">
                        / {activeExamReport.totalPoints}점
                      </span>
                    </div>
                    <p className="mt-4 font-mono-tabular text-xs text-[#757575]">
                      객관 {activeExamReport.questionTypes.objectiveCount} · 단답{" "}
                      {activeExamReport.questionTypes.shortAnswerCount} · 서술{" "}
                      {activeExamReport.questionTypes.essayCount}
                    </p>
                  </div>

                  <div className="min-w-0 border-t border-[#F0F0F0] pt-6 sm:border-t-0 sm:pt-0 lg:border-l lg:border-[#E8E8E8] lg:px-8">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono-tabular text-[10px] font-semibold text-[#A9A9A9]">02</span>
                      <span className="text-[11px] font-medium text-[#757575]">종합 체감 난이도</span>
                    </div>
                    <div className="mt-4 flex items-baseline gap-1.5 font-mono-tabular">
                      <AnimatedMetricValue
                        value={activeExamReport.overallDifficulty}
                        decimals={1}
                        className="text-4xl font-semibold leading-none tracking-[-0.05em] text-[#DC2626] xl:text-[42px]"
                      />
                      <span className="text-xs text-[#757575]">/ 10.0</span>
                    </div>
                    <div className="mt-4 h-1.5 w-full overflow-hidden bg-[#F0F0F0]">
                      <motion.div
                        className="h-full bg-[#DC2626]"
                        initial={{ width: 0 }}
                        animate={{
                          width: `${Math.min(100, activeExamReport.overallDifficulty * 10)}%`,
                        }}
                        transition={{ duration: 0.75, ease: MATHI_EASE }}
                      />
                    </div>
                  </div>

                  <div className="min-w-0 border-t border-[#F0F0F0] pt-6 lg:border-t-0 lg:border-l lg:border-[#E8E8E8] lg:px-8 lg:pt-0">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono-tabular text-[10px] font-semibold text-[#A9A9A9]">03</span>
                      <span className="text-[11px] font-medium text-[#757575]">예상 등급 컷</span>
                    </div>
                    <div className="mt-4 flex flex-wrap items-center gap-2 font-mono-tabular">
                      <span className="inline-flex items-baseline gap-1 bg-black px-2 py-0.5 text-white">
                        <span className="text-[10px] text-[#CCCCCC]">1등급</span>
                        <strong className="text-sm font-semibold">
                          {activeExamReport.expectedCutoffs.grade1}
                        </strong>
                      </span>
                      <span className="inline-flex items-baseline gap-1 border border-[#E8E8E8] bg-[#FAFAFA] px-2 py-0.5 text-[#333333]">
                        <span className="text-[10px] text-[#757575]">2등급</span>
                        <strong className="text-xs font-semibold">
                          {activeExamReport.expectedCutoffs.grade2}
                        </strong>
                      </span>
                      <span className="inline-flex items-baseline gap-1 border border-[#E8E8E8] bg-[#FAFAFA] px-2 py-0.5 text-[#555555]">
                        <span className="text-[10px] text-[#8C8C8C]">3등급</span>
                        <strong className="text-xs font-semibold">
                          {activeExamReport.expectedCutoffs.grade3}
                        </strong>
                      </span>
                    </div>
                    <p
                      className="mt-4 line-clamp-2 break-keep text-[11px] leading-relaxed text-[#757575]"
                      title={activeExamReport.prevYearDiffNote}
                    >
                      {activeExamReport.prevYearDiffNote}
                    </p>
                  </div>

                  <div className="min-w-0 border-t border-[#F0F0F0] pt-6 lg:border-t-0 lg:border-l lg:border-[#E8E8E8] lg:pt-0 lg:pl-8">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono-tabular text-[10px] font-semibold text-[#A9A9A9]">04</span>
                      <span className="text-[11px] font-medium text-[#757575]">유형별 배점 비중</span>
                    </div>
                    <div className="mt-5 flex h-4 w-full overflow-hidden border border-[#E8E8E8]">
                      <motion.div
                        initial={{ width: 0 }}
                        animate={{
                          width: `${Math.min(100, activeExamReport.questionTypes.objectivePoints)}%`,
                        }}
                        transition={{ duration: 0.7, ease: MATHI_EASE }}
                        className="bg-black"
                        title={`객관식 ${activeExamReport.questionTypes.objectivePoints}점`}
                      />
                      <motion.div
                        initial={{ width: 0 }}
                        animate={{
                          width: `${Math.min(100, activeExamReport.questionTypes.shortAnswerPoints)}%`,
                        }}
                        transition={{ duration: 0.7, delay: 0.08, ease: MATHI_EASE }}
                        className="bg-[#2563EB]"
                        title={`단답형 ${activeExamReport.questionTypes.shortAnswerPoints}점`}
                      />
                      <motion.div
                        initial={{ width: 0 }}
                        animate={{
                          width: `${Math.min(100, activeExamReport.questionTypes.essayPoints)}%`,
                        }}
                        transition={{ duration: 0.7, delay: 0.16, ease: MATHI_EASE }}
                        className="bg-[#D97706]"
                        title={`서술형 ${activeExamReport.questionTypes.essayPoints}점`}
                      />
                    </div>
                    <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-1 font-mono-tabular text-[11px] text-[#555555]">
                      <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                        <span className="h-2 w-2 bg-black" /> 객관 {activeExamReport.questionTypes.objectivePoints}
                      </span>
                      <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                        <span className="h-2 w-2 bg-[#2563EB]" /> 단답 {activeExamReport.questionTypes.shortAnswerPoints}
                      </span>
                      <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                        <span className="h-2 w-2 bg-[#D97706]" /> 서술 {activeExamReport.questionTypes.essayPoints}
                      </span>
                    </div>
                  </div>
                </div>
              </RevealChapter>

              {/* CHAPTER 01: UNIT WEIGHT & 6-AXIS EXAM DNA */}
              <RevealChapter className="grid gap-12 border-b border-[#E8E8E8] pb-14 lg:grid-cols-12">
                <div className="min-w-0 lg:col-span-7">
                  <div className="mb-6 flex items-end justify-between gap-2">
                    <div>
                      <div className="font-mono-tabular text-[10px] tracking-[0.06em] text-[#A9A9A9]">
                        01 / UNIT WEIGHT DISTRIBUTION
                      </div>
                      <h3 className="mt-1.5 text-lg font-semibold tracking-[-0.02em] text-black">
                        단원별 문항 수 · 배점 비중
                      </h3>
                    </div>
                    <span className="shrink-0 font-mono-tabular text-xs text-[#757575]">
                      {activeExamReport.unitBreakdown.length}개 단원
                    </span>
                  </div>

                  <div className="mathi-index-list space-y-5">
                    {activeExamReport.unitBreakdown.map((u, idx) => {
                      const barPct = Math.max(10, Math.round((u.sharePct / maxUnitShare) * 100));
                      return (
                        <div key={u.unit} className="mathi-index-row min-w-0 space-y-2">
                          <div className="flex items-center justify-between gap-3 text-xs">
                            <div className="flex min-w-0 flex-1 items-center gap-2.5">
                              <span className="shrink-0 font-mono-tabular text-[10px] text-[#A9A9A9]">
                                {String(idx + 1).padStart(2, "0")}
                              </span>
                              <span className="truncate text-[13px] font-semibold text-black" title={u.unit}>
                                {u.unit}
                              </span>
                              <span
                                className={`shrink-0 border px-1.5 py-0.5 text-[10px] font-semibold ${
                                  DIFF_BADGE_STYLE[u.avgDifficulty]
                                }`}
                              >
                                {u.avgDifficulty}
                              </span>
                            </div>
                            <span className="shrink-0 whitespace-nowrap font-mono-tabular text-xs text-[#161715]">
                              {u.questionCount}문항 · <strong>{u.points}점</strong>
                              <span className="ml-1.5 text-[#8C8C8C]">({u.sharePct}%)</span>
                            </span>
                          </div>
                          <div className="h-2 w-full overflow-hidden bg-[#F2F2F2]">
                            <motion.div
                              className="h-full"
                              initial={{ width: 0 }}
                              whileInView={{ width: `${barPct}%` }}
                              viewport={{ once: true }}
                              transition={{
                                duration: 0.75,
                                delay: idx * 0.06,
                                ease: MATHI_EASE,
                              }}
                              style={{
                                backgroundColor:
                                  u.avgDifficulty === "킬러"
                                    ? "#DC2626"
                                    : u.avgDifficulty === "상"
                                      ? "#2563EB"
                                      : "#111111",
                              }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                <div className="min-w-0 border-t border-[#E8E8E8] pt-10 lg:col-span-5 lg:border-t-0 lg:border-l lg:border-[#E8E8E8] lg:pt-0 lg:pl-10">
                  <div className="mb-6">
                    <div className="font-mono-tabular text-[10px] tracking-[0.06em] text-[#A9A9A9]">
                      02 / 6-AXIS EXAM DNA RADAR
                    </div>
                    <h3 className="mt-1.5 text-lg font-semibold tracking-[-0.02em] text-black">
                      6축 출제 성향 DNA
                    </h3>
                  </div>
                  <RadarPolygonChart
                    axes={activeExamReport.dnaAxes.map(a => ({
                      label: a.label,
                      target: a.score,
                      benchmark: a.baseline,
                    }))}
                    targetLabel="이번 시험"
                    benchmarkLabel="일반 내신 평균"
                    accentHex="#111111"
                  />
                </div>
              </RevealChapter>

              {/* CHAPTER 02: DIFFICULTY SPECTRUM & QUESTION MATRIX */}
              <RevealChapter className="grid gap-12 border-b border-[#E8E8E8] pb-14 lg:grid-cols-12">
                <div className="min-w-0 lg:col-span-5">
                  <div className="mb-6">
                    <div className="font-mono-tabular text-[10px] tracking-[0.06em] text-[#A9A9A9]">
                      03 / DIFFICULTY SPECTRUM
                    </div>
                    <h3 className="mt-1.5 text-lg font-semibold tracking-[-0.02em] text-black">
                      난이도별 문항 · 배점 분포
                    </h3>
                  </div>
                  <DifficultyBreakdownChart items={activeExamReport.difficultyBreakdown} />
                </div>

                <div className="min-w-0 border-t border-[#E8E8E8] pt-10 lg:col-span-7 lg:border-t-0 lg:border-l lg:border-[#E8E8E8] lg:pt-0 lg:pl-10">
                  <div className="mb-6">
                    <div className="font-mono-tabular text-[10px] tracking-[0.06em] text-[#A9A9A9]">
                      04 / QUESTION-BY-QUESTION MATRIX
                    </div>
                    <h3 className="mt-1.5 text-lg font-semibold tracking-[-0.02em] text-black">
                      문항별 난이도 · 배점 인터랙티브 맵
                    </h3>
                  </div>
                  <QuestionMatrixHeatmap questions={activeExamReport.questionMap} />
                </div>
              </RevealChapter>

              {/* CHAPTER 03: KEY FINDINGS & ACTION PLAN (OPEN 2-COL EDITORIAL SPLIT) */}
              <RevealChapter className="grid grid-cols-1 gap-12 lg:grid-cols-2">
                <div className="min-w-0">
                  <div className="border-b border-[#E8E8E8] pb-4">
                    <div className="font-mono-tabular text-[10px] tracking-[0.06em] text-[#A9A9A9]">
                      05 / KEY FINDINGS
                    </div>
                    <h3 className="mt-1.5 text-lg font-semibold tracking-[-0.02em] text-black">
                      출제 경향 핵심 진단
                    </h3>
                  </div>
                  <ul className="mt-6 space-y-5 text-[13px] leading-relaxed text-[#333333]">
                    {activeExamReport.keyFindings.map((item, i) => (
                      <li key={i} className="flex gap-4 break-keep">
                        <span className="shrink-0 font-mono-tabular text-xs font-semibold text-accent">
                          0{i + 1}
                        </span>
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="min-w-0 border-t border-[#E8E8E8] pt-10 lg:border-t-0 lg:border-l lg:border-[#E8E8E8] lg:pt-0 lg:pl-10">
                  <div className="flex flex-wrap items-end justify-between gap-3 border-b border-[#E8E8E8] pb-4">
                    <div>
                      <div className="font-mono-tabular text-[10px] tracking-[0.06em] text-accent">
                        06 / ACTION PLAN
                      </div>
                      <h3 className="mt-1.5 text-lg font-semibold tracking-[-0.02em] text-black">
                        다음 시험 1등급 공략 전략
                      </h3>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        void handleAskAiInsight(
                          `${activeExamReport.title}의 킬러 문항과 핵심 취약 단원을 바탕으로 쌍둥이 대비 문항 3개를 출제해줘`
                        )
                      }
                      className="no-print shrink-0 whitespace-nowrap border border-black bg-white px-3 py-1.5 text-[11px] font-semibold text-black transition-colors hover:bg-black hover:text-white"
                    >
                      AI 쌍둥이 대비 출제 →
                    </button>
                  </div>
                  <ul className="mt-6 space-y-5 text-[13px] leading-relaxed text-[#161715]">
                    {activeExamReport.strategyTips.map((tip, i) => (
                      <li key={i} className="flex gap-3 break-keep border-l-2 border-black pl-4">
                        <span>{tip}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </RevealChapter>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
