"use client";
/* eslint-disable @next/next/no-img-element */

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Camera,
  Check,
  ClipboardPaste,
  FileSpreadsheet,
  Loader2,
  Sparkles,
  Upload,
  X,
} from "lucide-react";
import { authFetch } from "@/core/auth/auth-fetch";
import { useAuth } from "@/core/auth/AuthProvider";
import { useUnidesk } from "@/core/store/UnideskStoreProvider";
import { todayIso } from "@/core/data/seed-data";
import { renderMathHtml } from "@/core/utils/math-format";
import { gradeLabelToLegacyGrade } from "@/domains/problems/problem-ingest";

interface ScannedWrongProblem {
  number: string;
  unit: string;
  difficulty: "기본" | "중" | "상" | "킬러";
  title: string;
  question: string;
  boxContent: string;
  choices: string[];
  answer: string;
  solution: string;
}

interface GradeScanResult {
  bookTitle: string;
  pageHint: string;
  totalChecked: number;
  wrongCount: number;
  wrongUnits: string[];
  summaryComment: string;
  wrongProblems: ScannedWrongProblem[];
  modelUsed?: string;
  pointsBalance?: number;
}

interface Props {
  open: boolean;
  onClose: () => void;
  defaultStudentId?: string;
  defaultClassId?: string;
  onAppliedNotice?: (msg: string) => void;
}

function fileToDataUrl(file: File): Promise<{ dataUrl: string; mimeType: string }> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () =>
      resolve({
        dataUrl: String(reader.result || ""),
        mimeType: file.type || "image/jpeg",
      });
    reader.onerror = () => reject(new Error("이미지를 읽지 못했습니다."));
    reader.readAsDataURL(file);
  });
}

export function GradedWorkbookModal({
  open,
  onClose,
  defaultStudentId,
  defaultClassId,
  onAppliedNotice,
}: Props) {
  const router = useRouter();
  const { syncPointsBalance } = useAuth();
  const { state, upsertDailyDirect, addProblemsDirect, updateSettingsDirect } = useUnidesk();
  const today = todayIso();

  const [tab, setTab] = useState<"photo" | "scores">("photo");

  // --- Tab 1: Graded Workbook Photo OCR ---
  const [selectedStudentId, setSelectedStudentId] = useState<string>("");
  const [bookTitleInput, setBookTitleInput] = useState<string>("");
  const [previewDataUrl, setPreviewDataUrl] = useState<string>("");
  const [imageMimeType, setImageMimeType] = useState<string>("image/jpeg");
  const [scanning, setScanning] = useState(false);
  const [scanError, setScanError] = useState("");
  const [scanResult, setScanResult] = useState<GradeScanResult | null>(null);
  const [selectedWrongIdx, setSelectedWrongIdx] = useState<Set<number>>(new Set());
  const [unitsText, setUnitsText] = useState("");

  // --- Tab 2: Class Score Bulk Import ---
  const [scoreClassId, setScoreClassId] = useState<string>("all");
  const [examName, setExamName] = useState<string>("주간 테스트");
  const [maxScore, setMaxScore] = useState<number>(100);
  const [pasteText, setPasteText] = useState<string>("");
  const [scoreByStudentId, setScoreByStudentId] = useState<Record<string, string>>({});
  const [bulkStatus, setBulkStatus] = useState<string>("");

  useEffect(() => {
    if (!open) return;
    if (defaultStudentId && state.students.some(s => s.id === defaultStudentId)) {
      setSelectedStudentId(defaultStudentId);
    } else if (!selectedStudentId && state.students[0]) {
      setSelectedStudentId(state.students[0].id);
    }
    if (defaultClassId && defaultClassId !== "all") {
      setScoreClassId(defaultClassId);
    }
  }, [open, defaultStudentId, defaultClassId, state.students, selectedStudentId]);

  // Support Ctrl+V image paste while Tab 1 is open
  useEffect(() => {
    if (!open || tab !== "photo") return;
    const onPaste = async (e: ClipboardEvent) => {
      const items = e.clipboardData?.items;
      if (!items) return;
      for (const item of Array.from(items)) {
        if (item.type.startsWith("image/")) {
          const file = item.getAsFile();
          if (file) {
            try {
              const { dataUrl, mimeType } = await fileToDataUrl(file);
              setPreviewDataUrl(dataUrl);
              setImageMimeType(mimeType);
              setScanResult(null);
              setScanError("");
            } catch {
              // ignore
            }
          }
          break;
        }
      }
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [open, tab]);

  const selectedStudent = useMemo(
    () => state.students.find(s => s.id === selectedStudentId) ?? state.students[0] ?? null,
    [state.students, selectedStudentId]
  );

  const scoreStudents = useMemo(
    () =>
      state.students.filter(s =>
        scoreClassId === "all" ? true : s.classId === scoreClassId
      ),
    [state.students, scoreClassId]
  );

  if (!open) return null;

  async function handleFileSelect(file: File) {
    if (!file.type.startsWith("image/")) {
      setScanError("JPG, PNG, WebP 이미지 파일만 업로드할 수 있습니다.");
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setScanError("이미지는 10MB 이하로 선택해 주세요.");
      return;
    }
    try {
      const { dataUrl, mimeType } = await fileToDataUrl(file);
      setPreviewDataUrl(dataUrl);
      setImageMimeType(mimeType);
      setScanResult(null);
      setScanError("");
    } catch {
      setScanError("이미지를 읽지 못했습니다.");
    }
  }

  async function handleRunScan() {
    if (!previewDataUrl) {
      setScanError("먼저 채점된 문제집이나 시험지 사진을 업로드(또는 Ctrl+V 붙여넣기)해 주세요.");
      return;
    }
    setScanning(true);
    setScanError("");
    try {
      const res = await authFetch("/api/students/grade-scan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          imageBase64: previewDataUrl,
          mimeType: imageMimeType,
          studentName: selectedStudent?.name || "",
          bookTitle: bookTitleInput.trim(),
          grade: selectedStudent?.grade || "고1",
        }),
      });
      const json = (await res.json().catch(() => ({}))) as Partial<GradeScanResult> & {
        ok?: boolean;
        error?: string;
        pointsBalance?: number;
      };
      if (typeof json.pointsBalance === "number") {
        syncPointsBalance(json.pointsBalance);
        updateSettingsDirect({ aiPointsBalance: json.pointsBalance });
      }
      if (!res.ok || !json.ok) {
        setScanError(json.error || `채점 사진 분석에 실패했습니다 (HTTP ${res.status})`);
        return;
      }
      const parsed: GradeScanResult = {
        bookTitle: json.bookTitle || bookTitleInput.trim() || "시중 교재",
        pageHint: json.pageHint || "",
        totalChecked: json.totalChecked ?? 0,
        wrongCount: json.wrongCount ?? 0,
        wrongUnits: Array.isArray(json.wrongUnits) ? json.wrongUnits : [],
        summaryComment: json.summaryComment || "",
        wrongProblems: Array.isArray(json.wrongProblems) ? json.wrongProblems : [],
        modelUsed: json.modelUsed,
        pointsBalance: json.pointsBalance,
      };
      setScanResult(parsed);
      setUnitsText(parsed.wrongUnits.join(", "));
      setSelectedWrongIdx(new Set(parsed.wrongProblems.map((_, i) => i)));
    } catch {
      setScanError("네트워크 오류로 채점 사진 분석에 실패했습니다.");
    } finally {
      setScanning(false);
    }
  }

  function applyScanToStudentRecord(alsoCreateClinic: boolean) {
    if (!scanResult || !selectedStudent) return;
    const parsedUnits = unitsText
      .split(",")
      .map(s => s.trim())
      .filter(Boolean);

    const existingToday = state.dailyRecords.find(
      r => r.studentId === selectedStudent.id && r.date === today
    );
    const mergedUnits = Array.from(
      new Set([...(existingToday?.wrongUnits || []), ...parsedUnits])
    );
    const nextTotalWrong = (existingToday?.totalWrong || 0) + scanResult.wrongCount;
    const bookLabel = scanResult.pageHint
      ? `${scanResult.bookTitle} (${scanResult.pageHint})`
      : scanResult.bookTitle;

    upsertDailyDirect(selectedStudent.id, {
      date: today,
      totalWrong: nextTotalWrong,
      wrongUnits: mergedUnits,
      bookTitle: existingToday?.bookTitle || scanResult.bookTitle,
      memo: existingToday?.memo
        ? `${existingToday.memo} / ${scanResult.summaryComment || `${bookLabel} 오답 ${scanResult.wrongCount}문항`}`
        : scanResult.summaryComment || `${bookLabel} 오답 ${scanResult.wrongCount}문항 추출`,
    });

    if (alsoCreateClinic) {
      const picked = scanResult.wrongProblems.filter((_, idx) => selectedWrongIdx.has(idx));
      if (picked.length > 0) {
        const sourceFileName = `[오답] ${selectedStudent.name} · ${bookLabel}`;
        addProblemsDirect(
          picked.map(p => ({
            title: p.title || `${p.unit} ${p.number}번`,
            grade: gradeLabelToLegacyGrade(selectedStudent.grade || "고1"),
            gradeLabel: selectedStudent.grade || "고1",
            subject: scanResult.bookTitle,
            unit: p.unit || parsedUnits[0] || "취약 단원",
            difficulty: p.difficulty === "기본" ? "하" : p.difficulty || "중",
            points: "4점",
            sourceKind: "ocr",
            sourceCategory: "workbook",
            sourceLabel: `${bookLabel} #${p.number}`,
            sourceFileName,
            verificationStatus: "verified",
            question: p.question,
            boxContent: p.boxContent || "",
            choices: p.choices.length > 0 ? p.choices : [],
            answer: p.answer || "선생님 확인",
            solution: p.solution || "채점 사진에서 자동 추출된 오답 문항입니다.",
          }))
        );
      }
      onAppliedNotice?.(
        `${selectedStudent.name} 학생 오답 ${scanResult.wrongCount}문항 기록 및 문제은행 등록 완료 — 문제 만들기 화면으로 이동합니다.`
      );
      onClose();
      router.push("/problems?tab=create");
      return;
    }

    onAppliedNotice?.(
      `${selectedStudent.name} 학생 오늘 기록에 오답 ${scanResult.wrongCount}문항(${parsedUnits.join(", ") || "단원"})이 반영되었습니다.`
    );
    onClose();
  }

  function handleParsePastedScores() {
    const lines = pasteText
      .split(/\r?\n/)
      .map(l => l.trim())
      .filter(Boolean);
    if (!lines.length) return;

    const next = { ...scoreByStudentId };
    let matched = 0;

    for (const line of lines) {
      const parts = line.split(/[\t,:/\s]+/).filter(Boolean);
      if (parts.length < 2) continue;
      const numStr = parts[parts.length - 1].replace(/점$/, "");
      const score = Number(numStr);
      if (Number.isNaN(score)) continue;
      const nameToken = parts.slice(0, -1).join("").replace(/\s+/g, "");
      const stu = scoreStudents.find(
        s =>
          s.name.replace(/\s+/g, "") === nameToken ||
          s.name.includes(nameToken) ||
          nameToken.includes(s.name)
      );
      if (stu) {
        next[stu.id] = String(score);
        matched++;
      }
    }

    setScoreByStudentId(next);
    setBulkStatus(
      matched > 0
        ? `${matched}명의 학생 점수가 자동 매칭되었습니다. 확인 후 [성적 일괄 반영]을 누르세요.`
        : "매칭된 학생 이름이 없습니다. '김민수 88' 형식으로 줄바꿈해 붙여넣어 주세요."
    );
  }

  function handleApplyBulkScores() {
    const cleanExamName = examName.trim() || "주간 테스트";
    const safeMax = Math.max(1, Number(maxScore) || 100);
    let updatedCount = 0;

    for (const stu of scoreStudents) {
      const rawVal = scoreByStudentId[stu.id];
      if (rawVal === undefined || rawVal.trim() === "") continue;
      const score = Number(rawVal);
      if (Number.isNaN(score)) continue;

      const existingRec = state.dailyRecords.find(r => r.studentId === stu.id && r.date === today);
      const existingExams = existingRec?.exams || [];
      const sameIdx = existingExams.findIndex(e => e.name === cleanExamName);
      const nextExams =
        sameIdx >= 0
          ? existingExams.map((e, i) =>
              i === sameIdx ? { ...e, score, maxScore: safeMax } : e
            )
          : [
              ...existingExams,
              {
                id: `ex-${crypto.randomUUID().slice(0, 6)}`,
                name: cleanExamName,
                score,
                maxScore: safeMax,
              },
            ];

      upsertDailyDirect(stu.id, { date: today, exams: nextExams });
      updatedCount++;
    }

    if (updatedCount === 0) {
      setBulkStatus("입력된 점수가 없습니다.");
      return;
    }

    onAppliedNotice?.(
      `'${cleanExamName}' 성적 ${updatedCount}명이 오늘 수업 기록과 분석 대시보드에 반영되었습니다.`
    );
    onClose();
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4">
      <div className="flex max-h-[90vh] w-full max-w-3xl flex-col border border-black bg-white shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#E8E8E8] px-6 py-4">
          <div>
            <div className="font-mono-tabular text-[10px] text-[#757575]">
              WORKBOOK OCR &amp; BULK SCORE IMPORT
            </div>
            <h2 className="mt-0.5 text-base font-semibold text-black">
              시중 교재 채점 사진 오답 추출 · 반 전체 성적 일괄 입력
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-[#757575] transition-colors hover:text-black"
          >
            <X size={18} />
          </button>
        </div>

        {/* Mode Tabs */}
        <div className="flex border-b border-[#E8E8E8] bg-[#FAFAFA] px-6">
          <button
            type="button"
            onClick={() => setTab("photo")}
            className={`inline-flex items-center gap-1.5 border-b-2 px-4 py-3 text-xs font-semibold transition-colors ${
              tab === "photo"
                ? "border-black text-black"
                : "border-transparent text-[#757575] hover:text-black"
            }`}
          >
            <Camera size={13} /> 채점 사진 오답 추출 (3P)
          </button>
          <button
            type="button"
            onClick={() => setTab("scores")}
            className={`inline-flex items-center gap-1.5 border-b-2 px-4 py-3 text-xs font-semibold transition-colors ${
              tab === "scores"
                ? "border-black text-black"
                : "border-transparent text-[#757575] hover:text-black"
            }`}
          >
            <FileSpreadsheet size={13} /> 반 전체 성적 일괄 입력 (무료)
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-6">
          {tab === "photo" ? (
            <div className="space-y-5">
              <p className="text-xs leading-relaxed text-[#555555]">
                쎈·마플·학교 프린트 등 <strong className="text-black">채점된 교재 사진 1장</strong>을 올리면 빨간펜 X·체크된 오답 문항과 취약 단원만 자동 추출해 학생 기록과 오답 클리닉 시험지로 바로 연결합니다.
              </p>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="font-mono-tabular text-[10px] text-[#757575]">대상 학생</label>
                  <select
                    value={selectedStudent?.id || ""}
                    onChange={e => setSelectedStudentId(e.target.value)}
                    className="mt-1 w-full border-b border-[#CCCCCC] bg-transparent py-1.5 text-xs font-medium text-black focus:border-black focus:outline-none"
                  >
                    {state.students.length === 0 ? (
                      <option value="">먼저 학생을 등록해 주세요</option>
                    ) : (
                      state.students.map(s => (
                        <option key={s.id} value={s.id}>
                          {s.name} ({s.grade}
                          {s.schoolName ? ` · ${s.schoolName}` : ""})
                        </option>
                      ))
                    )}
                  </select>
                </div>
                <div>
                  <label className="font-mono-tabular text-[10px] text-[#757575]">교재명 (선택 · 비우면 AI 자동 추정)</label>
                  <input
                    type="text"
                    value={bookTitleInput}
                    onChange={e => setBookTitleInput(e.target.value)}
                    placeholder="예: 쎈 공통수학1 / 마플시너지 수1"
                    className="mt-1 w-full border-b border-[#CCCCCC] bg-transparent py-1.5 text-xs text-black focus:border-black focus:outline-none"
                  />
                </div>
              </div>

              {/* Upload Dropzone */}
              <div className="flex flex-col items-center justify-center gap-3 border border-dashed border-[#BDBDBD] bg-[#FAFAFA] p-5 text-center">
                {previewDataUrl ? (
                  <div className="space-y-3">
                    <img
                      src={previewDataUrl}
                      alt="채점 사진 미리보기"
                      className="mx-auto max-h-56 border border-[#E0E0E0] object-contain"
                    />
                    <div className="flex flex-wrap items-center justify-center gap-2">
                      <label className="inline-flex cursor-pointer items-center gap-1.5 border border-[#CCCCCC] bg-white px-3 py-1.5 text-xs text-black hover:border-black">
                        <Upload size={12} /> 다른 사진 선택
                        <input
                          type="file"
                          accept="image/*"
                          className="hidden"
                          onChange={e => {
                            const f = e.target.files?.[0];
                            e.target.value = "";
                            if (f) void handleFileSelect(f);
                          }}
                        />
                      </label>
                      <button
                        type="button"
                        disabled={scanning || !selectedStudent}
                        onClick={() => void handleRunScan()}
                        className="inline-flex items-center gap-1.5 bg-black px-4 py-1.5 text-xs font-semibold text-white hover:bg-accent-hover hover:text-accent-hover-fg disabled:opacity-40"
                      >
                        {scanning ? (
                          <Loader2 size={13} className="animate-spin" />
                        ) : (
                          <Sparkles size={13} />
                        )}
                        {scanning ? "오답 판독 중…" : "AI 오답 자동 추출 (3P · 실패 시 환불)"}
                      </button>
                    </div>
                  </div>
                ) : (
                  <>
                    <Camera size={22} className="text-[#757575]" />
                    <div className="text-xs text-[#555555]">
                      채점된 문제집 사진을 선택하거나 <strong className="text-black">Ctrl+V</strong>로 캡처를 바로 붙여넣으세요.
                    </div>
                    <label className="inline-flex cursor-pointer items-center gap-1.5 bg-black px-4 py-2 text-xs font-medium text-white hover:bg-accent-hover hover:text-accent-hover-fg">
                      <Upload size={12} /> 채점 사진 업로드
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={e => {
                          const f = e.target.files?.[0];
                          e.target.value = "";
                          if (f) void handleFileSelect(f);
                        }}
                      />
                    </label>
                  </>
                )}
              </div>

              {scanError && (
                <div className="border-l-2 border-[#DC2626] bg-[#FEF2F2] px-4 py-2.5 text-xs text-[#B91C1C]">
                  {scanError}
                </div>
              )}

              {/* Scan Result Preview */}
              {scanResult && (
                <div className="space-y-4 border border-black bg-white p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#ECECEC] pb-3">
                    <div>
                      <div className="text-xs font-semibold text-black">
                        판독 완료: {scanResult.bookTitle} {scanResult.pageHint && `(${scanResult.pageHint})`}
                      </div>
                      <div className="mt-0.5 text-[11px] text-[#555555]">
                        확인 {scanResult.totalChecked}문항 중{" "}
                        <strong className="text-accent">오답 {scanResult.wrongCount}문항</strong> 검출
                        {scanResult.summaryComment ? ` · ${scanResult.summaryComment}` : ""}
                      </div>
                    </div>
                  </div>

                  <div>
                    <label className="font-mono-tabular text-[10px] text-[#757575]">
                      추출된 취약 단원 (쉼표로 수정 가능 — 학생 분석/리포트에 반영됨)
                    </label>
                    <input
                      type="text"
                      value={unitsText}
                      onChange={e => setUnitsText(e.target.value)}
                      className="mt-1 w-full border-b border-black bg-transparent py-1 text-xs font-medium text-black focus:outline-none"
                    />
                  </div>

                  {scanResult.wrongProblems.length > 0 && (
                    <div className="space-y-2">
                      <div className="font-mono-tabular text-[10px] text-[#757575]">
                        추출된 오답 문항 ({selectedWrongIdx.size}/{scanResult.wrongProblems.length} 선택됨)
                      </div>
                      <div className="max-h-64 space-y-2 overflow-y-auto pr-1">
                        {scanResult.wrongProblems.map((p, idx) => {
                          const checked = selectedWrongIdx.has(idx);
                          return (
                            <label
                              key={`${p.number}-${idx}`}
                              className={`flex cursor-pointer items-start gap-2.5 border p-3 text-xs ${
                                checked ? "border-black bg-[#FAFAFA]" : "border-[#E8E8E8] bg-white opacity-60"
                              }`}
                            >
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() =>
                                  setSelectedWrongIdx(prev => {
                                    const next = new Set(prev);
                                    if (next.has(idx)) next.delete(idx);
                                    else next.add(idx);
                                    return next;
                                  })
                                }
                                className="mt-0.5 accent-black"
                              />
                              <div className="min-w-0 flex-1 space-y-1">
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="font-mono-tabular font-semibold text-black">
                                    #{p.number}
                                  </span>
                                  <span className="border border-[#D1D1D1] bg-white px-1.5 py-0.5 text-[10px] text-[#555555]">
                                    {p.unit}
                                  </span>
                                  <span className="font-mono-tabular text-[10px] text-[#757575]">
                                    {p.difficulty}
                                  </span>
                                </div>
                                <div
                                  className="leading-relaxed text-black"
                                  dangerouslySetInnerHTML={{ __html: renderMathHtml(p.question) }}
                                />
                              </div>
                            </label>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-end gap-2 border-t border-[#ECECEC] pt-3">
                    <button
                      type="button"
                      onClick={() => applyScanToStudentRecord(false)}
                      className="inline-flex items-center gap-1.5 border border-black bg-white px-4 py-2 text-xs font-semibold text-black hover:bg-black hover:text-white"
                    >
                      <Check size={13} /> 학생 오답 기록만 반영
                    </button>
                    <button
                      type="button"
                      onClick={() => applyScanToStudentRecord(true)}
                      className="inline-flex items-center gap-1.5 bg-black px-4 py-2 text-xs font-semibold text-white hover:bg-accent-hover hover:text-accent-hover-fg"
                    >
                      <Sparkles size={13} /> 오답 기록 + 오답 클리닉 시험지 만들기 →
                    </button>
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-5">
              <p className="text-xs leading-relaxed text-[#555555]">
                외부 문제집 단원평가나 자체 주간 테스트 점수를 반 전체 한 번에 입력하면{" "}
                <strong className="text-black">분석 대시보드 성적 추이·학부모 일일 리포트</strong>에 즉시 연동됩니다.
              </p>

              <div className="grid gap-4 sm:grid-cols-3">
                <div>
                  <label className="font-mono-tabular text-[10px] text-[#757575]">대상 반</label>
                  <select
                    value={scoreClassId}
                    onChange={e => setScoreClassId(e.target.value)}
                    className="mt-1 w-full border-b border-[#CCCCCC] bg-transparent py-1.5 text-xs font-medium text-black focus:border-black focus:outline-none"
                  >
                    <option value="all">전체 반 ({state.students.length}명)</option>
                    {state.classes.map(c => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="font-mono-tabular text-[10px] text-[#757575]">시험명</label>
                  <input
                    type="text"
                    value={examName}
                    onChange={e => setExamName(e.target.value)}
                    placeholder="예: 주간 테스트 4회 / 쎈 단원평가"
                    className="mt-1 w-full border-b border-[#CCCCCC] bg-transparent py-1.5 text-xs text-black focus:border-black focus:outline-none"
                  />
                </div>
                <div>
                  <label className="font-mono-tabular text-[10px] text-[#757575]">만점</label>
                  <input
                    type="number"
                    min={1}
                    max={1000}
                    value={maxScore}
                    onChange={e => setMaxScore(Number(e.target.value) || 100)}
                    className="mt-1 w-full border-b border-[#CCCCCC] bg-transparent py-1.5 font-mono-tabular text-xs text-black focus:border-black focus:outline-none"
                  />
                </div>
              </div>

              {/* Quick Excel / Kakao Paste Box */}
              <div className="space-y-2 border border-[#E8E8E8] bg-[#FAFAFA] p-3.5">
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-1.5 font-mono-tabular text-[10px] font-semibold text-black">
                    <ClipboardPaste size={12} /> 엑셀 / 카톡 성적표 빠른 붙여넣기
                  </span>
                  <button
                    type="button"
                    onClick={handleParsePastedScores}
                    className="border border-black bg-white px-2.5 py-1 font-mono-tabular text-[10px] font-semibold text-black hover:bg-black hover:text-white"
                  >
                    이름·점수 자동 매칭
                  </button>
                </div>
                <textarea
                  rows={3}
                  value={pasteText}
                  onChange={e => setPasteText(e.target.value)}
                  placeholder={"김민수 92\n이서연 85\n박지훈 78"}
                  className="w-full border border-[#E0E0E0] bg-white p-2 font-mono-tabular text-xs text-black focus:border-black focus:outline-none"
                />
              </div>

              {bulkStatus && (
                <div className="border-l-2 border-black bg-[#FAFAFA] px-3 py-2 text-xs text-black">
                  {bulkStatus}
                </div>
              )}

              {/* Direct Quick Score Table */}
              <div className="max-h-64 overflow-y-auto border border-[#E8E8E8]">
                <table className="w-full text-left text-xs">
                  <thead className="sticky top-0 border-b border-[#E8E8E8] bg-[#FAFAFA] font-mono-tabular text-[10px] text-[#757575]">
                    <tr>
                      <th className="px-3 py-2 font-medium">학생</th>
                      <th className="px-3 py-2 font-medium">학년 · 학교</th>
                      <th className="px-3 py-2 text-right font-medium">점수 (/ {maxScore})</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F0F0F0]">
                    {scoreStudents.map(stu => (
                      <tr key={stu.id}>
                        <td className="px-3 py-2 font-medium text-black">{stu.name}</td>
                        <td className="px-3 py-2 text-[11px] text-[#757575]">
                          {stu.grade}
                          {stu.schoolName ? ` · ${stu.schoolName}` : ""}
                        </td>
                        <td className="px-3 py-1.5 text-right">
                          <input
                            type="number"
                            min={0}
                            max={maxScore}
                            value={scoreByStudentId[stu.id] ?? ""}
                            onChange={e =>
                              setScoreByStudentId(prev => ({
                                ...prev,
                                [stu.id]: e.target.value,
                              }))
                            }
                            placeholder="-"
                            className="w-20 border-b border-[#CCCCCC] bg-transparent py-0.5 text-right font-mono-tabular text-xs font-semibold text-black focus:border-black focus:outline-none"
                          />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={handleApplyBulkScores}
                  className="inline-flex items-center gap-1.5 bg-black px-5 py-2 text-xs font-semibold text-white hover:bg-accent-hover hover:text-accent-hover-fg"
                >
                  <Check size={13} /> 반 성적 일괄 반영
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
