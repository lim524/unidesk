"use client";

import { useEffect, useMemo, useState } from "react";
import {
  BookOpen,
  Check,
  CheckSquare,
  ChevronDown,
  ChevronRight,
  Download,
  FilePlus2,
  FileText,
  FolderOpen,
  ImagePlus,
  Library,
  Loader2,
  Pencil,
  Printer,
  Search,
  Sparkles,
  Square,
  Trash2,
  X,
} from "lucide-react";
import { useUnidesk } from "@/core/store/UnideskStoreProvider";
import { authFetch } from "@/core/auth/auth-fetch";
import { CHOICE_LABELS, renderMathHtml } from "@/core/utils/math-format";
import { buildDocx, buildHwpx, downloadBlob } from "@/domains/typing/typing-export";
import type { ExamDocument, ExamProblem } from "@/domains/typing/typing-model";
import {
  calculateGeneratePoints,
  ELEMENTARY_GRADES,
  formatProblemGrade,
  getSchoolStage,
  gradeLabelToLegacyGrade,
  HIGH_GRADES,
  inferSubjectByGradeLabel,
  MAX_GENERATE_PROBLEM_COUNT,
  MIDDLE_GRADES,
  POINTS_PER_GENERATED_PROBLEM,
  type ProblemGradeLabel,
} from "@/domains/problems/problem-ingest";
import type { MathProblemItem, SavedExamPaper } from "@/core/types";

const EXAM_SHEET_CSS = `
.ue-stack { display:flex; flex-direction:column; align-items:center; gap:28px; padding:12px 0 28px; }
.ue-paper { box-sizing:border-box; width:100%; max-width:820px; min-height:1080px; background:#fff; color:#111; border:1px solid #1a1a1a; box-shadow:0 8px 30px rgba(0,0,0,0.06); padding:46px 50px 40px; display:flex; flex-direction:column; font-family:"Noto Serif KR","Batang","바탕","Times New Roman",serif; }
.ue-header { border-bottom:3px double #111; padding-bottom:14px; }
.ue-header-row { display:flex; align-items:center; justify-content:space-between; gap:12px; font-family:"Inter","Pretendard Variable",sans-serif; font-size:11px; font-weight:600; color:#111; }
.ue-badge { border:1px solid #111; padding:2px 10px; font-size:11px; font-weight:700; letter-spacing:0.02em; }
.ue-subtitle { color:#666; font-size:11px; font-weight:500; text-align:center; }
.ue-title { margin:14px 0 0; text-align:center; font-size:24px; font-weight:700; line-height:1.3; letter-spacing:-0.02em; color:#111; }
.ue-student-strip { margin-top:14px; padding-top:9px; border-top:1px solid #111; display:flex; flex-wrap:wrap; align-items:center; justify-content:space-between; gap:12px; font-family:"Inter","Pretendard Variable",sans-serif; font-size:11px; color:#222; }
.ue-student-blanks { display:flex; align-items:center; gap:18px; }
.ue-running-header { display:flex; align-items:baseline; justify-content:space-between; border-bottom:1.5px solid #111; padding-bottom:8px; margin-bottom:4px; }
.ue-running-title { font-size:14px; font-weight:700; color:#111; }
.ue-running-page { font-family:"Inter","Pretendard Variable",sans-serif; font-size:12px; font-weight:700; color:#111; }
.ue-cols-2 { display:grid; grid-template-columns:minmax(0,1fr) minmax(0,1fr); flex:1; margin-top:22px; }
.ue-cols-1 { display:flex; flex-direction:column; flex:1; margin-top:22px; }
.ue-col-left { display:flex; flex-direction:column; gap:32px; padding-right:26px; min-width:0; }
.ue-col-right { display:flex; flex-direction:column; gap:32px; padding-left:26px; border-left:1px solid #1f1f1f; min-width:0; }
.ue-col-single { display:flex; flex-direction:column; gap:36px; min-width:0; }
.ue-problem { position:relative; font-size:13.5px; line-height:1.82; color:#111; overflow-wrap:anywhere; padding-bottom:24px; }
.ue-prob-actions { position:absolute; top:0; right:0; display:flex; align-items:center; gap:2px; opacity:0; transition:opacity 0.15s ease; background:rgba(255,255,255,0.92); padding:1px 3px; border:1px solid #e5e5e5; }
.ue-problem:hover .ue-prob-actions { opacity:1; }
.ue-del-btn { padding:3px; color:#888; transition:color 0.15s ease; background:transparent; border:none; cursor:pointer; display:inline-flex; align-items:center; }
.ue-del-btn:hover { color:#111; }
.ue-stem-row { display:flex; align-items:baseline; gap:7px; padding-right:42px; }
.ue-num { flex-shrink:0; font-size:15.5px; font-weight:700; color:#111; }
.ue-stem { min-width:0; flex:1; }
.ue-fig-wrap { margin:14px 0; display:flex; justify-content:center; }
.ue-fig-img { max-width:100%; max-height:200px; object-fit:contain; }
.ue-box { margin:12px 0; border:1px solid #1a1a1a; padding:12px 15px; font-size:12.5px; line-height:1.8; background:#fff; }
.ue-box-head { text-align:center; font-size:12px; font-weight:700; letter-spacing:0.14em; margin-bottom:8px; color:#111; }
.ue-choices-5 { margin-top:12px; display:grid; grid-template-columns:repeat(5,minmax(0,1fr)); gap:8px 6px; font-size:12.5px; line-height:1.65; }
.ue-choices-3 { margin-top:12px; display:grid; grid-template-columns:repeat(3,minmax(0,1fr)); gap:8px 12px; font-size:12.5px; line-height:1.65; }
.ue-choices-1 { margin-top:12px; display:flex; flex-direction:column; gap:6px; font-size:12.5px; line-height:1.7; }
.ue-choice { display:flex; align-items:baseline; gap:5px; min-width:0; }
.ue-choice-label { flex-shrink:0; font-size:12.5px; color:#111; }
.ue-footer { margin-top:auto; padding-top:14px; border-top:1px solid #e2e2e2; display:flex; align-items:center; justify-content:space-between; font-family:"Inter","Pretendard Variable",sans-serif; font-size:10.5px; color:#757575; }
.ue-page-pill { font-weight:700; color:#111; border:1px solid #d4d4d4; padding:1px 8px; }
.ue-sol-paper { box-sizing:border-box; width:100%; max-width:820px; background:#fff; color:#111; border:1px solid #1a1a1a; box-shadow:0 8px 30px rgba(0,0,0,0.06); padding:44px 50px 40px; font-family:"Inter","Pretendard Variable","Noto Sans KR",sans-serif; break-before:page; page-break-before:always; }
.ue-sol-header { display:flex; align-items:baseline; justify-content:space-between; gap:12px; border-bottom:2px solid #111; padding-bottom:12px; }
.ue-sol-title { font-size:17px; font-weight:700; letter-spacing:-0.02em; color:#111; }
.ue-sol-sub { font-size:11.5px; color:#666; }
.ue-ans-wrap { margin-top:18px; border:1px solid #1a1a1a; overflow-x:auto; }
.ue-ans-table { width:100%; border-collapse:collapse; font-size:12px; text-align:center; }
.ue-ans-table th { background:#f5f5f5; color:#444; font-weight:600; padding:6px 8px; border-right:1px solid #dcdcdc; border-bottom:1px solid #1a1a1a; }
.ue-ans-table td { font-weight:700; color:#111; padding:8px; border-right:1px solid #dcdcdc; }
.ue-ans-table th:last-child, .ue-ans-table td:last-child { border-right:none; }
.ue-sol-list { margin-top:24px; display:flex; flex-direction:column; gap:20px; }
.ue-sol-card { padding-bottom:18px; border-bottom:1px solid #e6e6e6; }
.ue-sol-card:last-child { border-bottom:none; padding-bottom:0; }
.ue-sol-card-head { display:flex; flex-wrap:wrap; align-items:center; gap:8px; margin-bottom:10px; }
.ue-sol-num { display:inline-flex; align-items:center; justify-content:center; background:#111; color:#fff; font-size:11px; font-weight:700; padding:2px 8px; }
.ue-sol-ans { font-size:12.5px; font-weight:700; color:#111; }
.ue-sol-meta { font-size:11px; color:#757575; }
.ue-sol-body { font-size:13px; line-height:1.95; color:#222; padding-left:2px; white-space:pre-line; }
@media (max-width:760px) {
  .ue-paper, .ue-sol-paper { padding:24px 20px; min-height:auto; }
  .ue-cols-2 { grid-template-columns:1fr; }
  .ue-col-left { padding-right:0; padding-bottom:24px; }
  .ue-col-right { padding-left:0; border-left:none; border-top:1px solid #e5e5e5; padding-top:24px; }
  .ue-choices-5 { grid-template-columns:repeat(2,minmax(0,1fr)); }
}
@media print {
  .ue-stack { gap:0; padding:0; }
  .ue-paper { max-width:none; width:100%; min-height:100vh; border:none; box-shadow:none; padding:12mm 14mm; break-after:page; page-break-after:always; }
  .ue-sol-paper { max-width:none; width:100%; border:none; box-shadow:none; padding:12mm 14mm; }
  .ue-del-btn, .ue-prob-actions { display:none !important; }
}
`;

const TRANSFORM_KIND_LABELS: Record<SavedExamPaper["transformKind"], string> = {
  twin: "1:1 쌍둥이",
  modified: "조건 변형",
  synthesis: "복합 · 융합",
  clinic: "오답 클리닉",
};

function getChoiceLayoutClass(choices: string[]): string {
  const maxLen = Math.max(
    0,
    ...choices.map(c =>
      c
        .replace(/\\[a-zA-Z]+/g, "x")
        .replace(/[${}\s]/g, "")
        .length
    )
  );
  if (maxLen <= 7 && choices.length <= 5) return "ue-choices-5";
  if (maxLen <= 18) return "ue-choices-3";
  return "ue-choices-1";
}

function chunkIntoPages<T>(items: T[], perPage: number): Array<{ startIdx: number; items: T[] }> {
  const pages: Array<{ startIdx: number; items: T[] }> = [];
  for (let i = 0; i < items.length; i += perPage) {
    pages.push({ startIdx: i, items: items.slice(i, i + perPage) });
  }
  return pages;
}

function MathHtml({ text, className = "" }: { text: string; className?: string }) {
  return <div className={className} dangerouslySetInnerHTML={{ __html: renderMathHtml(text || "") }} />;
}

function toExportExamDoc(
  title: string,
  academyName: string,
  problems: MathProblemItem[]
): ExamDocument {
  const mapped: ExamProblem[] = problems.map((p, idx) => ({
    id: p.id,
    number: String(idx + 1),
    points: p.points || "4점",
    question: p.question,
    boxContent: p.boxContent || "",
    choices: p.choices || [],
    boxLayout: p.boxContent ? "box" : undefined,
    figure: p.figureImageUrl,
    sourceSchool: p.sourceLabel,
  }));

  return {
    title: title.trim() || "UNIDESK 맞춤 시험지",
    problems: mapped,
    perPage: 4,
    brandLabel: academyName || "UNIDESK",
  };
}

interface ProblemCreateWorkspaceProps {
  selectedSeedIds: string[];
  onChangeSeedIds: (ids: string[]) => void;
  onGoRegister: () => void;
}

export default function ProblemCreateWorkspace({
  selectedSeedIds,
  onChangeSeedIds,
  onGoRegister,
}: ProblemCreateWorkspaceProps) {
  const {
    state,
    addSavedExamPaperDirect,
    updateSavedExamPaperDirect,
    deleteSavedExamPaperDirect,
    updateExamStyleDirect,
  } = useUnidesk();

  // Reference problem modal state
  const [pickerOpen, setPickerOpen] = useState(false);
  const [seedSearch, setSeedSearch] = useState("");
  const [seedFilter, setSeedFilter] = useState<"all" | "registered_only">("all");
  const [seedGradeFilter, setSeedGradeFilter] = useState<string>("all");
  const [seedSort, setSeedSort] = useState<"latest" | "name" | "count">("latest");
  const [expandedSeedGroups, setExpandedSeedGroups] = useState<Record<string, boolean>>({});

  // Created Exam Papers Library modal state
  const [libraryOpen, setLibraryOpen] = useState(false);
  const [librarySearch, setLibrarySearch] = useState("");
  const [libraryGradeFilter, setLibraryGradeFilter] = useState<string>("all");
  const [librarySort, setLibrarySort] = useState<"latest" | "name" | "count">("latest");
  const [activePaperId, setActivePaperId] = useState<string | null>(null);

  // Generator controls
  const [gradeLabel, setGradeLabel] = useState<ProblemGradeLabel>("고1");
  const [transformKind, setTransformKind] = useState<"twin" | "modified" | "synthesis" | "clinic">("twin");
  const [difficultyShift, setDifficultyShift] = useState<"same" | "easier" | "harder">("same");
  const [targetDifficulty, setTargetDifficulty] = useState<"하" | "중" | "상" | "킬러">("상");
  const [countInput, setCountInput] = useState("4");
  const [customInstruction, setCustomInstruction] = useState("");
  const [clinicStudentId, setClinicStudentId] = useState("");
  const [generating, setGenerating] = useState(false);
  const [exporting, setExporting] = useState<"" | "docx" | "hwpx">("");
  const [statusMsg, setStatusMsg] = useState("");
  const [errorMsg, setErrorMsg] = useState("");

  const savedPapers = useMemo(() => state.savedExamPapers || [], [state.savedExamPapers]);

  const activePaper = useMemo<SavedExamPaper | null>(() => {
    if (activePaperId) {
      const found = savedPapers.find(p => p.id === activePaperId);
      if (found) return found;
    }
    return savedPapers[0] || null;
  }, [savedPapers, activePaperId]);

  const parsedCount = useMemo(() => {
    const n = Number(countInput);
    if (!Number.isFinite(n) || n < 1) return 1;
    return Math.min(MAX_GENERATE_PROBLEM_COUNT, Math.floor(n));
  }, [countInput]);

  const estimatedPoints = useMemo(() => calculateGeneratePoints(parsedCount), [parsedCount]);

  const problemMap = useMemo(
    () => new Map(state.problems.map(p => [p.id, p])),
    [state.problems]
  );

  const selectedSeeds = useMemo(
    () => selectedSeedIds.map(id => problemMap.get(id)).filter((p): p is MathProblemItem => Boolean(p)),
    [selectedSeedIds, problemMap]
  );

  const studentsWithWrong = useMemo(() => {
    return state.students
      .map(s => {
        const rec = state.dailyRecords.find(r => r.studentId === s.id && r.wrongUnits.length > 0);
        return rec ? { student: s, wrongUnits: rec.wrongUnits } : null;
      })
      .filter((x): x is NonNullable<typeof x> => Boolean(x));
  }, [state.students, state.dailyRecords]);

  // Close open modals on Escape
  useEffect(() => {
    if (!pickerOpen && !libraryOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setPickerOpen(false);
        setLibraryOpen(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [pickerOpen, libraryOpen]);

  const seedFileGroups = useMemo(() => {
    const q = seedSearch.trim().toLowerCase();
    const filtered = state.problems.filter(p => {
      const isGenerated =
        p.sourceCategory === "generated" ||
        (!p.sourceCategory && ["twin", "modified", "synthesis", "clinic"].includes(p.sourceKind));
      if (seedFilter === "registered_only" && isGenerated) return false;

      const pGrade = formatProblemGrade(p);
      if (seedGradeFilter === "elementary" && getSchoolStage(pGrade) !== "elementary") return false;
      if (seedGradeFilter === "middle" && getSchoolStage(pGrade) !== "middle") return false;
      if (seedGradeFilter === "high" && getSchoolStage(pGrade) !== "high") return false;
      if (
        seedGradeFilter !== "all" &&
        !["elementary", "middle", "high"].includes(seedGradeFilter) &&
        pGrade !== seedGradeFilter
      ) {
        return false;
      }

      if (q) {
        const hay = `${p.sourceFileName || ""} ${p.title} ${pGrade} ${p.subject} ${p.unit} ${p.sourceLabel} ${p.question}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    type SeedGroup = {
      groupKey: string;
      displayName: string;
      subLabel?: string;
      isGenerated: boolean;
      grades: string[];
      subjects: string[];
      latestCreatedAt: string;
      problems: MathProblemItem[];
    };

    const map = new Map<string, SeedGroup>();
    for (const p of filtered) {
      const cleanFile = (p.sourceFileName || "").replace(/\s*·\s*\d+쪽$/, "").trim();
      const isGenerated =
        p.sourceCategory === "generated" ||
        (!p.sourceCategory && ["twin", "modified", "synthesis", "clinic"].includes(p.sourceKind));
      const groupKey = cleanFile
        ? `file:${cleanFile}`
        : `src:${(p.sourceLabel || "기타 등록 문항").trim()}`;
      const displayName = cleanFile || (p.sourceLabel || "기타 등록 문항").trim();
      const stem = cleanFile ? cleanFile.replace(/\.[^.]+$/, "") : "";
      const subLabel =
        cleanFile && p.sourceLabel && p.sourceLabel.trim() !== stem && p.sourceLabel.trim() !== cleanFile
          ? p.sourceLabel.trim()
          : undefined;
      const gLabel = formatProblemGrade(p);

      const existing = map.get(groupKey);
      if (existing) {
        existing.problems.push(p);
        if (!existing.grades.includes(gLabel)) existing.grades.push(gLabel);
        if (p.subject && !existing.subjects.includes(p.subject)) existing.subjects.push(p.subject);
        if (p.createdAt > existing.latestCreatedAt) existing.latestCreatedAt = p.createdAt;
        if (!isGenerated) existing.isGenerated = false;
      } else {
        map.set(groupKey, {
          groupKey,
          displayName,
          subLabel,
          isGenerated,
          grades: [gLabel],
          subjects: p.subject ? [p.subject] : [],
          latestCreatedAt: p.createdAt || "",
          problems: [p],
        });
      }
    }

    const list = Array.from(map.values());
    if (seedSort === "name") {
      list.sort((a, b) => a.displayName.localeCompare(b.displayName, "ko"));
    } else if (seedSort === "count") {
      list.sort((a, b) => b.problems.length - a.problems.length);
    } else {
      list.sort((a, b) => b.latestCreatedAt.localeCompare(a.latestCreatedAt));
    }
    return list;
  }, [state.problems, seedSearch, seedFilter, seedGradeFilter, seedSort]);

  const filteredLibraryPapers = useMemo(() => {
    const q = librarySearch.trim().toLowerCase();
    const filtered = savedPapers.filter(paper => {
      const pGrade = paper.gradeLabel || "고1";
      if (libraryGradeFilter === "elementary" && getSchoolStage(pGrade) !== "elementary") return false;
      if (libraryGradeFilter === "middle" && getSchoolStage(pGrade) !== "middle") return false;
      if (libraryGradeFilter === "high" && getSchoolStage(pGrade) !== "high") return false;
      if (
        libraryGradeFilter !== "all" &&
        !["elementary", "middle", "high"].includes(libraryGradeFilter) &&
        pGrade !== libraryGradeFilter
      ) {
        return false;
      }
      if (q) {
        const hay = `${paper.title} ${pGrade} ${paper.subject} ${paper.referenceSummary || ""} ${paper.problems
          .map(pr => `${pr.unit} ${pr.title}`)
          .join(" ")}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const list = [...filtered];
    if (librarySort === "name") {
      list.sort((a, b) => a.title.localeCompare(b.title, "ko"));
    } else if (librarySort === "count") {
      list.sort((a, b) => b.problems.length - a.problems.length);
    } else {
      list.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    }
    return list;
  }, [savedPapers, librarySearch, libraryGradeFilter, librarySort]);

  const paperProblems = useMemo(() => activePaper?.problems || [], [activePaper]);
  const activePaperTitle = activePaper?.title || state.examPaperStyle.title;

  function toggleSeed(id: string) {
    if (selectedSeedIds.includes(id)) {
      onChangeSeedIds(selectedSeedIds.filter(x => x !== id));
    } else {
      if (selectedSeedIds.length >= 8) {
        setErrorMsg("참고 문제는 한 번에 최대 8개까지 선택할 수 있습니다.");
        return;
      }
      const next = [...selectedSeedIds, id];
      onChangeSeedIds(next);
      const picked = problemMap.get(id);
      if (picked && next.length === 1) {
        setTargetDifficulty(picked.difficulty);
        setGradeLabel(formatProblemGrade(picked) as ProblemGradeLabel);
      }
      if (next.length >= 2 && transformKind === "twin") {
        setTransformKind("synthesis");
      }
      setErrorMsg("");
    }
  }

  function handleSelectClinicStudent(studentId: string) {
    if (clinicStudentId === studentId) {
      setClinicStudentId("");
      return;
    }
    setClinicStudentId(studentId);
    const match = studentsWithWrong.find(x => x.student.id === studentId);
    if (!match) return;
    setTransformKind("clinic");
    const matchedGrade = match.student.grade.match(/(초[1-6]|중[1-3]|고[1-3])/)?.[1];
    if (matchedGrade) setGradeLabel(matchedGrade as ProblemGradeLabel);
    setCustomInstruction(
      `${match.student.name} 학생 오답 단원(${match.wrongUnits.join(", ")}) 집중 극복용 맞춤 클리닉 시험지 출제`
    );
    const unitMatched = state.problems
      .filter(p =>
        match.wrongUnits.some(
          u => p.unit.includes(u) || p.title.includes(u) || p.question.includes(u)
        )
      )
      .slice(0, 3)
      .map(p => p.id);
    if (unitMatched.length > 0) {
      onChangeSeedIds(unitMatched);
    }
  }

  async function handleGenerate(e: React.FormEvent) {
    e.preventDefault();
    const safeCount = parsedCount;
    setCountInput(String(safeCount));

    if (selectedSeeds.length === 0 && !customInstruction.trim()) {
      setErrorMsg("참고 문제를 선택하거나 출제할 단원·요청 내용을 입력해 주세요.");
      return;
    }

    setGenerating(true);
    setErrorMsg("");

    // Split large requests (>10) into sequential 10-problem chunks to avoid serverless timeouts
    const chunkSizes: number[] = [];
    let left = safeCount;
    while (left > 0) {
      chunkSizes.push(Math.min(10, left));
      left -= 10;
    }

    try {
      const stu = state.students.find(s => s.id === clinicStudentId);
      const firstSeed = selectedSeeds[0];
      const paperId = `paper-${crypto.randomUUID().slice(0, 8)}`;
      const nowIso = new Date().toISOString();
      const paperSubject = firstSeed?.subject || inferSubjectByGradeLabel(gradeLabel);
      const generatedTitle = stu
        ? `${stu.name} 맞춤 클리닉 시험지 (${gradeLabel})`
        : firstSeed
          ? `${gradeLabel} ${firstSeed.unit || paperSubject} ${TRANSFORM_KIND_LABELS[transformKind]} 시험지`
          : customInstruction.trim()
            ? `${gradeLabel} ${customInstruction.trim().slice(0, 22)} 시험지`
            : `${gradeLabel} ${paperSubject} 맞춤 시험지 (${safeCount}문항)`;
      const referenceSummary =
        selectedSeeds.length === 1
          ? selectedSeeds[0].sourceFileName || selectedSeeds[0].sourceLabel || selectedSeeds[0].title
          : selectedSeeds.length > 1
            ? `${selectedSeeds[0].sourceFileName || selectedSeeds[0].title} 외 ${selectedSeeds.length - 1}건`
            : undefined;

      const accumulatedProblems: MathProblemItem[] = [];
      let totalCharged = 0;

      for (let chunkIdx = 0; chunkIdx < chunkSizes.length; chunkIdx++) {
        const batchCount = chunkSizes[chunkIdx];
        const doneSoFar = accumulatedProblems.length;
        setStatusMsg(
          chunkSizes.length > 1
            ? `${gradeLabel} 시험지 출제 중 (${doneSoFar}/${safeCount}문항 완료 · 이번 세트 ${batchCount}문항 생성·검산 중)…`
            : `${gradeLabel} ${safeCount}문항 시험지 출제 중 (예상 차감 ${calculateGeneratePoints(safeCount)}P · PASS 1 출제 → PASS 2 독립 검산)…`
        );

        const batchHint =
          chunkSizes.length > 1
            ? ` (전체 ${safeCount}문항 시험지 중 ${doneSoFar + 1}~${doneSoFar + batchCount}번 파트, 이전 문항과 중복되지 않게 출제)`
            : "";

        const res = await authFetch("/api/problems/generate", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            prompt:
              (customInstruction.trim() ||
                (selectedSeeds.length >= 2
                  ? `선택된 ${selectedSeeds.length}개 참고 문제의 핵심 개념과 조건을 결합·변형한 ${gradeLabel} 시험지 출제`
                  : `선택된 참고 문제의 출제의도를 바탕으로 수치·함수·조건을 새로 설계한 ${gradeLabel} 시험지 출제`)) +
              batchHint,
            grade: gradeLabelToLegacyGrade(gradeLabel),
            gradeLabel,
            subject: paperSubject,
            unit: firstSeed?.unit,
            difficulty: targetDifficulty,
            difficultyShift,
            count: batchCount,
            transformKind,
            studentName: stu?.name,
            seedProblems: selectedSeeds.map(s => ({
              id: s.id,
              title: s.title,
              grade: s.grade,
              gradeLabel: formatProblemGrade(s),
              subject: s.subject,
              unit: s.unit,
              difficulty: s.difficulty,
              points: s.points,
              sourceLabel: s.sourceLabel,
              question: s.question,
              boxContent: s.boxContent,
              choices: s.choices,
              answer: s.answer,
              solution: s.solution,
              figureImageUrl: s.figureImageUrl,
            })),
          }),
        });

        const data = (await res.json().catch(() => ({}))) as {
          problems?: Omit<MathProblemItem, "id" | "createdAt">[];
          pointsCharged?: number;
          error?: string;
        };

        if (!res.ok) {
          setErrorMsg(data.error || `시험지 생성이 거부되었습니다 (HTTP ${res.status})`);
          if (accumulatedProblems.length === 0) setStatusMsg("");
          break;
        }

        if (Array.isArray(data.problems) && data.problems.length > 0) {
          const stamped: MathProblemItem[] = data.problems.map(item => ({
            ...item,
            id: `prob-${crypto.randomUUID().slice(0, 8)}`,
            createdAt: nowIso.slice(0, 10),
          }));
          accumulatedProblems.push(...stamped);
          totalCharged += data.pointsCharged ?? calculateGeneratePoints(batchCount);

          addSavedExamPaperDirect({
            id: paperId,
            title: generatedTitle,
            gradeLabel,
            subject: paperSubject,
            transformKind,
            referenceSummary,
            problems: [...accumulatedProblems],
          });
          setActivePaperId(paperId);
        }
      }

      if (accumulatedProblems.length > 0) {
        updateExamStyleDirect({ title: generatedTitle });
        setStatusMsg(
          `완료: ${accumulatedProblems.length}문항 시험지가 생성되어 라이브러리에 저장되었습니다. (${totalCharged}P 차감 · 2-Pass 검산 통과)`
        );
      }
    } catch {
      setErrorMsg("시험지 생성 중 네트워크 오류가 발생했습니다.");
      setStatusMsg("");
    } finally {
      setGenerating(false);
    }
  }

  async function handleExport(format: "docx" | "hwpx", targetPaper?: SavedExamPaper) {
    const problemsToExport = targetPaper ? targetPaper.problems : paperProblems;
    const titleToExport = targetPaper ? targetPaper.title : activePaperTitle;
    if (!problemsToExport.length || exporting) return;
    setExporting(format);
    setErrorMsg("");
    try {
      const doc = toExportExamDoc(
        titleToExport,
        state.settings.academyName,
        problemsToExport
      );
      if (format === "docx") {
        const blob = await buildDocx(doc);
        downloadBlob(blob, `${doc.title}.docx`);
      } else {
        const tplRes = await fetch("/typing/blank.hwpx");
        if (!tplRes.ok) throw new Error("HWPX 템플릿을 불러오지 못했습니다.");
        const template = await tplRes.arrayBuffer();
        const blob = await buildHwpx(doc, template);
        downloadBlob(blob, `${doc.title}.hwpx`);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : `${format.toUpperCase()} 내보내기에 실패했습니다.`);
    } finally {
      setExporting("");
    }
  }

  const [editingProblem, setEditingProblem] = useState<MathProblemItem | null>(null);

  function handleSaveEditedProblem() {
    if (!activePaper || !editingProblem) return;
    updateSavedExamPaperDirect(activePaper.id, {
      problems: activePaper.problems.map(p =>
        p.id === editingProblem.id ? editingProblem : p
      ),
    });
    setEditingProblem(null);
    setStatusMsg("문항 수정 내용이 시험지와 라이브러리에 저장되었습니다.");
  }

  function handleReplaceProblemFigure(file: File) {
    if (!editingProblem) return;
    if (!file.type.startsWith("image/")) return;
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || "");
      if (dataUrl) {
        setEditingProblem(prev =>
          prev ? { ...prev, figureImageUrl: dataUrl, figureSvg: undefined } : null
        );
      }
    };
    reader.readAsDataURL(file);
  }

  function handleRemoveProblemFromActivePaper(problemId: string) {
    if (!activePaper) return;
    updateSavedExamPaperDirect(activePaper.id, {
      problems: activePaper.problems.filter(p => p.id !== problemId),
    });
  }

  function handleTitleChange(nextTitle: string) {
    updateExamStyleDirect({ title: nextTitle });
    if (activePaper) {
      updateSavedExamPaperDirect(activePaper.id, { title: nextTitle });
    }
  }

  return (
    <div className="space-y-6">
      {/* Compact Exam Generator Control Panel */}
      <form onSubmit={handleGenerate} className="no-print space-y-5 border border-[#E8E8E8] bg-white p-6">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E8E8E8] pb-3.5">
          <div>
            <div className="font-mono-tabular text-[10px] font-semibold text-black">
              EXAM PAPER GENERATOR · GEMINI 4 REASONING (2-PASS 검산)
            </div>
            <p className="mt-0.5 text-xs text-[#757575]">
              옵션을 설정하고 생성하면 아래에 바로 인쇄·내보내기 가능한 실제 시험지가 만들어집니다.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setPickerOpen(true)}
              className={`inline-flex items-center gap-1.5 border px-3.5 py-2 text-xs font-medium transition-colors ${
                selectedSeeds.length > 0
                  ? "border-accent bg-[#F5F9FF] text-accent"
                  : "border-black bg-white text-black hover:bg-black hover:text-white"
              }`}
            >
              <BookOpen size={13} />
              {selectedSeeds.length > 0
                ? `참고 문제 선택됨 (${selectedSeeds.length}개)`
                : "참고 문제 선택"}
            </button>

            <button
              type="button"
              onClick={() => setLibraryOpen(true)}
              className="inline-flex items-center gap-1.5 border border-[#D1D1D1] bg-white px-3.5 py-2 text-xs font-medium text-black transition-colors hover:border-black"
            >
              <Library size={13} />
              라이브러리
              <span className="font-mono-tabular text-[10px] font-semibold text-accent">
                ({savedPapers.length})
              </span>
            </button>
          </div>
        </div>

        {/* Clinic Student Quick Chips (if any) */}
        {studentsWithWrong.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="font-mono-tabular text-[10px] text-[#A9A9A9]">오답 클리닉:</span>
            {studentsWithWrong.map(({ student, wrongUnits }) => (
              <button
                key={student.id}
                type="button"
                onClick={() => handleSelectClinicStudent(student.id)}
                className={`border px-2 py-0.5 text-[11px] transition-colors ${
                  clinicStudentId === student.id
                    ? "border-accent bg-accent font-medium text-white"
                    : "border-[#E0E0E0] text-[#555555] hover:border-black hover:text-black"
                }`}
              >
                {student.name} · {wrongUnits[0]}
              </button>
            ))}
          </div>
        )}

        {/* Selected Reference Problem Chips (only shown when selected) */}
        {selectedSeeds.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 border border-[#E8E8E8] bg-[#FAFAFA] px-3.5 py-2.5">
            <span className="font-mono-tabular text-[10px] font-semibold text-[#555555]">참고 문제:</span>
            {selectedSeeds.map((seed, idx) => (
              <span
                key={seed.id}
                className="inline-flex items-center gap-1.5 border border-[#D4D4D4] bg-white px-2 py-0.5 text-[11px] text-black"
              >
                <span className="font-mono-tabular text-[10px] text-accent">#{idx + 1}</span>
                <span className="text-[10px] text-[#757575]">{formatProblemGrade(seed)}</span>
                <span className="max-w-[180px] truncate font-medium">{seed.title}</span>
                <button
                  type="button"
                  onClick={() => toggleSeed(seed.id)}
                  className="text-[#8C8C8C] hover:text-black"
                  aria-label="참고 문제 제거"
                >
                  <X size={11} />
                </button>
              </span>
            ))}
            <button
              type="button"
              onClick={() => onChangeSeedIds([])}
              className="ml-auto text-[11px] text-[#8C8C8C] underline underline-offset-2 hover:text-black"
            >
              전체 해제
            </button>
          </div>
        )}

        {/* Options Row */}
        <div className="grid items-end gap-4 sm:grid-cols-12">
          <div className="sm:col-span-2">
            <label className="block font-mono-tabular text-[10px] leading-4 text-[#A9A9A9]">대상 학년</label>
            <select
              value={gradeLabel}
              onChange={e => setGradeLabel(e.target.value as ProblemGradeLabel)}
              className="mt-1 h-9 w-full border-b border-[#D1D1D1] bg-transparent text-xs font-medium focus:border-black focus:outline-none"
            >
              <optgroup label="초등학교">
                {ELEMENTARY_GRADES.map(g => (
                  <option key={g} value={g}>{g}</option>
                ))}
              </optgroup>
              <optgroup label="중학교">
                {MIDDLE_GRADES.map(g => (
                  <option key={g} value={g}>{g}</option>
                ))}
              </optgroup>
              <optgroup label="고등학교">
                {HIGH_GRADES.map(g => (
                  <option key={g} value={g}>{g}</option>
                ))}
              </optgroup>
            </select>
          </div>

          <div className="sm:col-span-3">
            <label className="block font-mono-tabular text-[10px] leading-4 text-[#A9A9A9]">생성 방식</label>
            <select
              value={transformKind}
              onChange={e =>
                setTransformKind(e.target.value as "twin" | "modified" | "synthesis" | "clinic")
              }
              className="mt-1 h-9 w-full border-b border-[#D1D1D1] bg-transparent text-xs font-medium focus:border-black focus:outline-none"
            >
              <option value="twin">1:1 쌍둥이 (구조·난이도 유지)</option>
              <option value="modified">조건 변형 (심화·응용)</option>
              <option value="synthesis">복합·융합 변형 (2개+ 결합)</option>
              <option value="clinic">학생 오답 클리닉</option>
            </select>
          </div>

          <div className="sm:col-span-2">
            <label className="block font-mono-tabular text-[10px] leading-4 text-[#A9A9A9]">난이도 조절</label>
            <select
              value={difficultyShift}
              onChange={e => setDifficultyShift(e.target.value as "same" | "easier" | "harder")}
              className="mt-1 h-9 w-full border-b border-[#D1D1D1] bg-transparent text-xs font-medium focus:border-black focus:outline-none"
            >
              <option value="same">기준 유지</option>
              <option value="easier">한 단계 쉽게</option>
              <option value="harder">한 단계 어렵게</option>
            </select>
          </div>

          <div className="sm:col-span-2">
            <label className="block font-mono-tabular text-[10px] leading-4 text-[#A9A9A9]">목표 난이도</label>
            <select
              value={targetDifficulty}
              onChange={e => setTargetDifficulty(e.target.value as "하" | "중" | "상" | "킬러")}
              className="mt-1 h-9 w-full border-b border-[#D1D1D1] bg-transparent text-xs font-medium focus:border-black focus:outline-none"
            >
              <option value="하">하 (기초)</option>
              <option value="중">중 (표준)</option>
              <option value="상">상 (4점)</option>
              <option value="킬러">킬러 (고난도)</option>
            </select>
          </div>

          <div className="sm:col-span-3">
            <label className="flex items-center justify-between font-mono-tabular text-[10px] leading-4 text-[#A9A9A9]">
              <span>생성 문항 수 (1~{MAX_GENERATE_PROBLEM_COUNT})</span>
              <span className="font-semibold text-accent">예상 {estimatedPoints}P</span>
            </label>
            <div className="mt-1 flex h-9 items-center gap-2 border-b border-[#D1D1D1] focus-within:border-black">
              <input
                type="number"
                min={1}
                max={MAX_GENERATE_PROBLEM_COUNT}
                value={countInput}
                onChange={e => setCountInput(e.target.value)}
                onBlur={() => setCountInput(String(parsedCount))}
                className="h-full w-full bg-transparent font-mono-tabular text-xs font-semibold text-black focus:outline-none"
                placeholder="문항 수"
              />
              <span className="shrink-0 font-mono-tabular text-[10px] text-[#757575]">
                문항 · {POINTS_PER_GENERATED_PROBLEM}P/문항
              </span>
            </div>
          </div>
        </div>

        {/* Prompt Input + Submit */}
        <div className="flex flex-col gap-3 border-b border-black pb-2.5 sm:flex-row sm:items-center">
          <input
            type="text"
            value={customInstruction}
            onChange={e => setCustomInstruction(e.target.value)}
            placeholder="출제할 단원 또는 추가 요청을 입력하세요 (예: 분수의 덧셈 서술형 포함, 이차함수 최대·최소, 계산 정수로 떨어지게)…"
            className="flex-1 bg-transparent text-xs text-black placeholder:text-[#A9A9A9] focus:outline-none"
          />
          <button
            type="submit"
            disabled={generating}
            className="inline-flex shrink-0 items-center justify-center gap-1.5 bg-black px-5 py-2.5 font-mono-tabular text-[11px] font-semibold text-white transition-colors hover:bg-accent-hover hover:text-accent-hover-fg disabled:opacity-40"
          >
            {generating ? <Loader2 size={13} className="animate-spin" /> : <Sparkles size={13} />}
            {generating
              ? "시험지 생성·검산 중…"
              : `시험지 만들기 (${parsedCount}문항 · ${estimatedPoints}P)`}
          </button>
        </div>

        {statusMsg && (
          <div className="border-l-2 border-accent bg-[#FAFAFA] px-3 py-2 font-mono-tabular text-[11px] text-black">
            {statusMsg}
          </div>
        )}
        {errorMsg && (
          <div className="border-l-2 border-red-600 bg-red-50 px-3 py-2 text-xs text-red-700">
            {errorMsg}
          </div>
        )}
      </form>

      {/* Instant Printable Real Exam Paper */}
      <section className="space-y-4">
        {/* Paper Toolbar */}
        <div className="no-print flex flex-wrap items-center justify-between gap-3 border border-[#E8E8E8] bg-white px-4 py-3 text-xs">
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => setLibraryOpen(true)}
              className="inline-flex items-center gap-1.5 border border-[#E0E0E0] bg-[#FAFAFA] px-2.5 py-1 text-[11px] font-medium text-black hover:border-black"
            >
              <Library size={12} />
              라이브러리 ({savedPapers.length})
            </button>

            <input
              type="text"
              value={activePaperTitle}
              onChange={e => handleTitleChange(e.target.value)}
              placeholder="시험지 제목"
              className="w-60 border-b border-[#D1D1D1] py-1 text-xs font-medium text-black focus:border-black focus:outline-none"
            />

            <select
              value={state.examPaperStyle.columns}
              onChange={e => updateExamStyleDirect({ columns: Number(e.target.value) as 1 | 2 })}
              className="border border-[#E0E0E0] bg-white px-2 py-1 text-xs"
            >
              <option value={2}>2단 (수능·내신형)</option>
              <option value={1}>1단 (클리닉형)</option>
            </select>

            <label className="inline-flex items-center gap-1.5 text-[#555555]">
              <input
                type="checkbox"
                checked={state.examPaperStyle.showSolutions}
                onChange={e => updateExamStyleDirect({ showSolutions: e.target.checked })}
              />
              정답·해설 포함
            </label>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={!paperProblems.length || Boolean(exporting)}
              onClick={() => void handleExport("hwpx")}
              className="inline-flex items-center gap-1 border border-[#D1D1D1] bg-white px-3 py-1.5 text-[11px] font-medium text-black hover:border-black disabled:opacity-40"
            >
              {exporting === "hwpx" ? <Loader2 size={12} className="animate-spin" /> : <Download size={12} />}
              한글 (.hwpx)
            </button>
            <button
              type="button"
              disabled={!paperProblems.length || Boolean(exporting)}
              onClick={() => void handleExport("docx")}
              className="inline-flex items-center gap-1 border border-[#D1D1D1] bg-white px-3 py-1.5 text-[11px] font-medium text-black hover:border-black disabled:opacity-40"
            >
              {exporting === "docx" ? <Loader2 size={12} className="animate-spin" /> : <Download size={12} />}
              워드 (.docx)
            </button>
            <button
              type="button"
              disabled={!paperProblems.length}
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 bg-black px-3.5 py-1.5 text-[11px] font-semibold text-white hover:bg-accent-hover hover:text-accent-hover-fg disabled:opacity-40"
            >
              <Printer size={12} /> 인쇄 / PDF
            </button>
          </div>
        </div>

        {/* Actual A4 Exam Paper Pages + Separate Solutions Paper */}
        {paperProblems.length === 0 ? (
          <div className="border border-dashed border-[#D8D8D8] bg-white p-12 text-center text-xs text-[#757575]">
            <p>
              위에서 옵션과 문항 수를 입력하고 <strong>시험지 만들기</strong>를 누르면 실제 시험지가 바로 생성되고 <strong>라이브러리</strong>에 자동 저장됩니다.
            </p>
            {savedPapers.length > 0 && (
              <button
                type="button"
                onClick={() => setLibraryOpen(true)}
                className="mt-3 inline-flex items-center gap-1.5 border border-black bg-white px-3.5 py-1.5 text-xs font-medium text-black hover:bg-black hover:text-white"
              >
                <Library size={13} /> 저장된 시험지 {savedPapers.length}개 불러오기
              </button>
            )}
          </div>
        ) : (() => {
          const isTwoCol = state.examPaperStyle.columns === 2;
          const examPages = chunkIntoPages(paperProblems, isTwoCol ? 4 : 3);
          const answerChunks = chunkIntoPages(paperProblems, 10);

          const renderExamProblem = (prob: MathProblemItem, globalIdx: number) => (
            <div key={prob.id} className="ue-problem">
              <div className="no-print ue-prob-actions">
                <button
                  type="button"
                  onClick={() => setEditingProblem({ ...prob, choices: [...(prob.choices || [])] })}
                  title="문항·수식·그림 직접 수정"
                  className="ue-del-btn"
                >
                  <Pencil size={12} />
                </button>
                <button
                  type="button"
                  onClick={() => handleRemoveProblemFromActivePaper(prob.id)}
                  title="시험지에서 문항 삭제"
                  className="ue-del-btn"
                >
                  <Trash2 size={12} />
                </button>
              </div>

              <div className="ue-stem-row">
                <span className="ue-num">{globalIdx + 1}.</span>
                <div className="ue-stem">
                  <MathHtml text={`${prob.question} [${prob.points || "4점"}]`} />
                </div>
              </div>

              {prob.figureImageUrl && (
                <div className="ue-fig-wrap">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={prob.figureImageUrl} alt="문항 그림" className="ue-fig-img" />
                </div>
              )}

              {prob.figureSvg && (
                <div
                  className="ue-fig-wrap"
                  dangerouslySetInnerHTML={{ __html: prob.figureSvg }}
                />
              )}

              {prob.boxContent && (
                <div className="ue-box">
                  <div className="ue-box-head">〈 보 기 〉</div>
                  <MathHtml text={prob.boxContent} />
                </div>
              )}

              {prob.choices.length > 0 && (
                <div className={getChoiceLayoutClass(prob.choices)}>
                  {prob.choices.map((ch, cIdx) => (
                    <div key={cIdx} className="ue-choice">
                      <span className="ue-choice-label">{CHOICE_LABELS[cIdx]}</span>
                      <MathHtml text={ch} />
                    </div>
                  ))}
                </div>
              )}
            </div>
          );

          return (
            <div className="ue-stack">
              <style dangerouslySetInnerHTML={{ __html: EXAM_SHEET_CSS }} />
              {/* Question Pages (Column-First 2-Column or 1-Column A4 Sheets) */}
              {examPages.map((page, pageIdx) => {
                const splitIdx = Math.ceil(page.items.length / 2);
                const leftItems = page.items.slice(0, splitIdx);
                const rightItems = page.items.slice(splitIdx);

                return (
                  <div key={`exam-page-${pageIdx}`} className="ue-paper">
                    {pageIdx === 0 ? (
                      <div className="ue-header">
                        <div className="ue-header-row">
                          <span className="ue-badge">{state.examPaperStyle.headerLeft}</span>
                          <span className="ue-subtitle">{state.examPaperStyle.subtitle}</span>
                          <span className="ue-badge">{state.examPaperStyle.headerRight}</span>
                        </div>
                        <h2 className="ue-title">{activePaperTitle}</h2>
                        <div className="ue-student-strip">
                          <span>
                            {state.settings.academyName || "UNIDESK"} · 총 {paperProblems.length}문항
                          </span>
                          <div className="ue-student-blanks">
                            <span>반: ______________</span>
                            <span>이름: ______________</span>
                            <span>점수: ______ / 100</span>
                          </div>
                        </div>
                      </div>
                    ) : (
                      <div className="ue-running-header">
                        <span className="ue-running-title">{activePaperTitle}</span>
                        <span className="ue-running-page">{pageIdx + 1}</span>
                      </div>
                    )}

                    {isTwoCol ? (
                      <div className="ue-cols-2">
                        <div className="ue-col-left">
                          {leftItems.map((prob, i) => renderExamProblem(prob, page.startIdx + i))}
                        </div>
                        <div className="ue-col-right">
                          {rightItems.map((prob, i) =>
                            renderExamProblem(prob, page.startIdx + splitIdx + i)
                          )}
                        </div>
                      </div>
                    ) : (
                      <div className="ue-cols-1">
                        <div className="ue-col-single">
                          {page.items.map((prob, i) => renderExamProblem(prob, page.startIdx + i))}
                        </div>
                      </div>
                    )}

                    <div className="ue-footer">
                      <span>{state.examPaperStyle.footerText}</span>
                      <span className="ue-page-pill">
                        {pageIdx + 1} / {examPages.length}
                      </span>
                    </div>
                  </div>
                );
              })}

              {/* Separate Answer Key & Solutions Sheet (Starts on New Page When Printed) */}
              {state.examPaperStyle.showSolutions && (
                <div className="ue-sol-paper">
                  <div className="ue-sol-header">
                    <span className="ue-sol-title">정답 및 해설</span>
                    <span className="ue-sol-sub">
                      {activePaperTitle} · 총 {paperProblems.length}문항
                    </span>
                  </div>

                  {/* Quick Answer Table (up to 10 columns per row) */}
                  {answerChunks.map((chunk, chunkIdx) => (
                    <div key={`ans-chunk-${chunkIdx}`} className="ue-ans-wrap">
                      <table className="ue-ans-table">
                        <thead>
                          <tr>
                            {chunk.items.map((_, i) => (
                              <th key={i}>{chunk.startIdx + i + 1}번</th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          <tr>
                            {chunk.items.map((prob, i) => (
                              <td key={i}>{prob.answer}</td>
                            ))}
                          </tr>
                        </tbody>
                      </table>
                    </div>
                  ))}

                  {/* Detailed Step-by-Step Solutions */}
                  <div className="ue-sol-list">
                    {paperProblems.map((prob, i) => (
                      <div key={prob.id} className="ue-sol-card">
                        <div className="ue-sol-card-head">
                          <span className="ue-sol-num">{i + 1}번</span>
                          <span className="ue-sol-ans">정답 {prob.answer}</span>
                          <span className="ue-sol-meta">
                            {formatProblemGrade(prob)} · {prob.unit}
                          </span>
                        </div>
                        <div className="ue-sol-body">
                          <MathHtml text={prob.solution} />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          );
        })()}
      </section>

      {/* Reference Problem Search & Select Modal */}
      {pickerOpen && (
        <div
          className="no-print fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          onClick={() => setPickerOpen(false)}
        >
          <div
            className="flex max-h-[85vh] w-full max-w-3xl flex-col border border-black bg-white shadow-xl"
            onClick={e => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div className="flex items-center justify-between border-b border-[#E8E8E8] px-5 py-4">
              <div>
                <div className="font-mono-tabular text-[10px] font-semibold text-accent">
                  REFERENCE PROBLEM PICKER
                </div>
                <h3 className="mt-0.5 text-base font-semibold text-black">
                  참고 문제 검색 · 선택 ({selectedSeeds.length}/8)
                </h3>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setPickerOpen(false);
                    onGoRegister();
                  }}
                  className="inline-flex items-center gap-1 border border-[#D1D1D1] px-2.5 py-1.5 text-[11px] text-[#555555] hover:border-black hover:text-black"
                >
                  <FilePlus2 size={12} /> 새 문제 등록
                </button>
                <button
                  type="button"
                  onClick={() => setPickerOpen(false)}
                  className="p-1 text-[#757575] hover:text-black"
                  aria-label="닫기"
                >
                  <X size={18} />
                </button>
              </div>
            </div>

            {/* Modal Search & Filters */}
            <div className="flex flex-wrap items-center gap-2.5 border-b border-[#E8E8E8] bg-[#FAFAFA] px-5 py-3 text-xs">
              <div className="flex min-w-[200px] flex-1 items-center gap-2 border border-[#D4D4D4] bg-white px-3 py-1.5">
                <Search size={13} className="text-[#8C8C8C]" />
                <input
                  type="text"
                  autoFocus
                  value={seedSearch}
                  onChange={e => setSeedSearch(e.target.value)}
                  placeholder="파일명, 출처, 단원, 발문으로 검색…"
                  className="w-full bg-transparent text-xs focus:outline-none"
                />
              </div>

              <select
                value={seedFilter}
                onChange={e => setSeedFilter(e.target.value as "all" | "registered_only")}
                className="border border-[#D4D4D4] bg-white px-2.5 py-1.5 text-xs"
              >
                <option value="all">전체 목록</option>
                <option value="registered_only">등록 파일만</option>
              </select>

              <select
                value={seedGradeFilter}
                onChange={e => setSeedGradeFilter(e.target.value)}
                className="border border-[#D4D4D4] bg-white px-2.5 py-1.5 text-xs"
              >
                <option value="all">전체 학년</option>
                <optgroup label="학교급">
                  <option value="elementary">초등학교 전체</option>
                  <option value="middle">중학교 전체</option>
                  <option value="high">고등학교 전체</option>
                </optgroup>
                <optgroup label="초등학교">
                  {ELEMENTARY_GRADES.map(g => (
                    <option key={g} value={g}>{g}</option>
                  ))}
                </optgroup>
                <optgroup label="중학교">
                  {MIDDLE_GRADES.map(g => (
                    <option key={g} value={g}>{g}</option>
                  ))}
                </optgroup>
                <optgroup label="고등학교">
                  {HIGH_GRADES.map(g => (
                    <option key={g} value={g}>{g}</option>
                  ))}
                </optgroup>
              </select>

              <select
                value={seedSort}
                onChange={e => setSeedSort(e.target.value as "latest" | "name" | "count")}
                className="border border-[#D4D4D4] bg-white px-2.5 py-1.5 text-xs"
              >
                <option value="latest">최신 등록순</option>
                <option value="name">파일명 가나다순</option>
                <option value="count">문항 많은순</option>
              </select>
            </div>

            {/* Modal File-Grouped List */}
            <div className="flex-1 space-y-2.5 overflow-y-auto p-5">
              {seedFileGroups.length === 0 ? (
                <div className="border border-dashed border-[#D8D8D8] p-10 text-center text-xs text-[#757575]">
                  검색 조건에 맞는 파일이 없습니다.
                </div>
              ) : (
                seedFileGroups.map(group => {
                  const isOpen = Boolean(expandedSeedGroups[group.groupKey]);
                  const groupIds = group.problems.map(p => p.id);
                  const selectedInGroup = groupIds.filter(id => selectedSeedIds.includes(id)).length;

                  const handleSelectGroup = () => {
                    if (selectedInGroup > 0) {
                      onChangeSeedIds(selectedSeedIds.filter(id => !groupIds.includes(id)));
                    } else {
                      const remainingSlots = Math.max(0, 8 - selectedSeedIds.length);
                      if (remainingSlots === 0) {
                        setErrorMsg("참고 문제는 한 번에 최대 8개까지 선택할 수 있습니다.");
                        return;
                      }
                      const toAdd = groupIds.slice(0, remainingSlots);
                      const next = [...new Set([...selectedSeedIds, ...toAdd])];
                      onChangeSeedIds(next);
                      const first = group.problems[0];
                      if (first && selectedSeedIds.length === 0) {
                        setTargetDifficulty(first.difficulty);
                        setGradeLabel(formatProblemGrade(first) as ProblemGradeLabel);
                      }
                      if (next.length >= 2 && transformKind === "twin") {
                        setTransformKind("synthesis");
                      }
                    }
                  };

                  return (
                    <div
                      key={group.groupKey}
                      className={`border bg-white transition-colors ${
                        isOpen ? "border-black" : "border-[#E8E8E8] hover:border-[#BDBDBD]"
                      }`}
                    >
                      {/* File Row */}
                      <div
                        onClick={() =>
                          setExpandedSeedGroups(prev => ({
                            ...prev,
                            [group.groupKey]: !prev[group.groupKey],
                          }))
                        }
                        className="flex cursor-pointer items-center justify-between gap-3 px-4 py-3"
                      >
                        <div className="flex min-w-0 items-center gap-2.5">
                          <span className="shrink-0 text-[#555555]">
                            {isOpen ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
                          </span>
                          <span className="flex h-8 w-8 shrink-0 items-center justify-center border border-[#E5E5E5] bg-[#FAFAFA] text-black">
                            {isOpen ? <FolderOpen size={15} /> : <FileText size={15} />}
                          </span>
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="truncate text-xs font-semibold text-black">
                                {group.displayName}
                              </span>
                              <span
                                className={`px-1.5 py-0.5 font-mono-tabular text-[9.5px] ${
                                  group.isGenerated
                                    ? "bg-[#F3F4F6] text-[#555555]"
                                    : "border border-black text-black"
                                }`}
                              >
                                {group.isGenerated ? "AI 생성" : "등록 파일"}
                              </span>
                              <span className="font-mono-tabular text-[10.5px] font-semibold text-accent">
                                {group.problems.length}문항
                              </span>
                              {selectedInGroup > 0 && (
                                <span className="bg-accent px-1.5 py-0.5 font-mono-tabular text-[9.5px] font-semibold text-white">
                                  {selectedInGroup}개 선택
                                </span>
                              )}
                            </div>
                            <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[10.5px] text-[#8C8C8C]">
                              {group.subLabel && <span>{group.subLabel} ·</span>}
                              <span>{group.grades.slice(0, 3).join(", ")}</span>
                              {group.subjects.length > 0 && (
                                <span>· {group.subjects.slice(0, 2).join(", ")}</span>
                              )}
                              {group.latestCreatedAt && (
                                <span className="font-mono-tabular">· {group.latestCreatedAt.slice(0, 10)}</span>
                              )}
                            </div>
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={e => {
                            e.stopPropagation();
                            handleSelectGroup();
                          }}
                          className={`shrink-0 border px-2.5 py-1 font-mono-tabular text-[10px] font-medium transition-colors ${
                            selectedInGroup > 0
                              ? "border-accent bg-[#F5F9FF] text-accent"
                              : "border-[#D4D4D4] bg-white text-[#555555] hover:border-black hover:text-black"
                          }`}
                        >
                          {selectedInGroup > 0 ? "선택 해제" : "파일 선택"}
                        </button>
                      </div>

                      {/* Expanded Problems inside this File */}
                      {isOpen && (
                        <div className="space-y-2 border-t border-[#E8E8E8] bg-[#FAFAFA] p-3">
                          {group.problems.map((prob, idx) => {
                            const checked = selectedSeedIds.includes(prob.id);
                            return (
                              <button
                                key={prob.id}
                                type="button"
                                onClick={() => toggleSeed(prob.id)}
                                className={`flex w-full items-start gap-2.5 border p-3 text-left transition-colors ${
                                  checked
                                    ? "border-accent bg-[#F8FAFF] ring-1 ring-accent"
                                    : "border-[#E5E5E5] bg-white hover:border-black"
                                }`}
                              >
                                <span className="mt-0.5 shrink-0">
                                  {checked ? (
                                    <CheckSquare size={15} className="text-accent" />
                                  ) : (
                                    <Square size={15} className="text-[#A9A9A9]" />
                                  )}
                                </span>
                                <div className="min-w-0 flex-1 space-y-1">
                                  <div className="flex flex-wrap items-center gap-2 font-mono-tabular text-[10px]">
                                    <span className="font-semibold text-black">
                                      {String(idx + 1).padStart(2, "0")}번
                                    </span>
                                    <span className="text-[#757575]">
                                      {formatProblemGrade(prob)} · {prob.subject} · {prob.unit}
                                    </span>
                                    <span className="font-semibold text-black">{prob.difficulty}</span>
                                  </div>
                                  <div className="text-xs font-semibold text-black">{prob.title}</div>
                                  <div className="line-clamp-2 text-[11px] leading-relaxed text-[#555555]">
                                    <MathHtml text={prob.question} />
                                  </div>
                                </div>
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>

            {/* Modal Footer */}
            <div className="flex items-center justify-between border-t border-[#E8E8E8] bg-[#FAFAFA] px-5 py-3.5">
              <div className="flex items-center gap-3 text-xs">
                <span className="font-semibold text-black">{selectedSeeds.length}개 선택됨</span>
                {selectedSeeds.length > 0 && (
                  <button
                    type="button"
                    onClick={() => onChangeSeedIds([])}
                    className="text-[11px] text-[#757575] underline underline-offset-2 hover:text-black"
                  >
                    선택 초기화
                  </button>
                )}
              </div>
              <button
                type="button"
                onClick={() => setPickerOpen(false)}
                className="bg-black px-5 py-2 font-mono-tabular text-[11px] font-semibold text-white hover:bg-accent-hover hover:text-accent-hover-fg"
              >
                선택 완료
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Created Exam Papers Library Modal */}
      {libraryOpen && (
        <div
          className="no-print fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          onClick={() => setLibraryOpen(false)}
        >
          <div
            className="flex max-h-[85vh] w-full max-w-3xl flex-col border border-black bg-white shadow-xl"
            onClick={e => e.stopPropagation()}
          >
            {/* Library Header */}
            <div className="flex items-center justify-between border-b border-[#E8E8E8] px-5 py-4">
              <div>
                <div className="font-mono-tabular text-[10px] font-semibold text-accent">
                  GENERATED EXAM LIBRARY
                </div>
                <h3 className="mt-0.5 text-base font-semibold text-black">
                  만든 시험지 라이브러리 ({savedPapers.length}개)
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setLibraryOpen(false)}
                className="p-1 text-[#757575] hover:text-black"
                aria-label="닫기"
              >
                <X size={18} />
              </button>
            </div>

            {/* Library Search & Filters */}
            <div className="flex flex-wrap items-center gap-2.5 border-b border-[#E8E8E8] bg-[#FAFAFA] px-5 py-3 text-xs">
              <div className="flex min-w-[200px] flex-1 items-center gap-2 border border-[#D4D4D4] bg-white px-3 py-1.5">
                <Search size={13} className="text-[#8C8C8C]" />
                <input
                  type="text"
                  autoFocus
                  value={librarySearch}
                  onChange={e => setLibrarySearch(e.target.value)}
                  placeholder="시험지 제목, 학년, 단원, 참고 출처 검색…"
                  className="w-full bg-transparent text-xs focus:outline-none"
                />
              </div>

              <select
                value={libraryGradeFilter}
                onChange={e => setLibraryGradeFilter(e.target.value)}
                className="border border-[#D4D4D4] bg-white px-2.5 py-1.5 text-xs"
              >
                <option value="all">전체 학년</option>
                <optgroup label="학교급">
                  <option value="elementary">초등학교 전체</option>
                  <option value="middle">중학교 전체</option>
                  <option value="high">고등학교 전체</option>
                </optgroup>
                <optgroup label="초등학교">
                  {ELEMENTARY_GRADES.map(g => (
                    <option key={g} value={g}>{g}</option>
                  ))}
                </optgroup>
                <optgroup label="중학교">
                  {MIDDLE_GRADES.map(g => (
                    <option key={g} value={g}>{g}</option>
                  ))}
                </optgroup>
                <optgroup label="고등학교">
                  {HIGH_GRADES.map(g => (
                    <option key={g} value={g}>{g}</option>
                  ))}
                </optgroup>
              </select>

              <select
                value={librarySort}
                onChange={e => setLibrarySort(e.target.value as "latest" | "name" | "count")}
                className="border border-[#D4D4D4] bg-white px-2.5 py-1.5 text-xs"
              >
                <option value="latest">최신 생성순</option>
                <option value="name">제목 가나다순</option>
                <option value="count">문항 많은순</option>
              </select>
            </div>

            {/* Library Paper List */}
            <div className="flex-1 space-y-2.5 overflow-y-auto p-5">
              {filteredLibraryPapers.length === 0 ? (
                <div className="border border-dashed border-[#D8D8D8] p-10 text-center text-xs text-[#757575]">
                  {savedPapers.length === 0
                    ? "아직 생성해 저장된 시험지가 없습니다. 시험지를 만들면 여기에 자동으로 추가됩니다."
                    : "검색 조건에 맞는 시험지가 없습니다."}
                </div>
              ) : (
                filteredLibraryPapers.map(paper => {
                  const isActive = activePaper?.id === paper.id;
                  return (
                    <div
                      key={paper.id}
                      onClick={() => {
                        setActivePaperId(paper.id);
                        updateExamStyleDirect({ title: paper.title });
                        setLibraryOpen(false);
                      }}
                      className={`flex cursor-pointer flex-wrap items-center justify-between gap-3 border p-4 transition-colors ${
                        isActive
                          ? "border-accent bg-[#F8FAFF] ring-1 ring-accent"
                          : "border-[#E8E8E8] bg-white hover:border-black"
                      }`}
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        <span className="flex h-9 w-9 shrink-0 items-center justify-center border border-[#E5E5E5] bg-[#FAFAFA] text-black">
                          <FileText size={16} />
                        </span>
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="truncate text-sm font-semibold text-black">
                              {paper.title}
                            </span>
                            {isActive && (
                              <span className="bg-accent px-1.5 py-0.5 font-mono-tabular text-[9.5px] font-semibold text-white">
                                열람 중
                              </span>
                            )}
                            <span className="border border-[#D4D4D4] bg-white px-1.5 py-0.5 font-mono-tabular text-[10px] text-[#555555]">
                              {TRANSFORM_KIND_LABELS[paper.transformKind]}
                            </span>
                            <span className="font-mono-tabular text-[11px] font-semibold text-accent">
                              {paper.problems.length}문항
                            </span>
                          </div>
                          <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[11px] text-[#8C8C8C]">
                            <span>{paper.gradeLabel} · {paper.subject}</span>
                            {paper.referenceSummary && <span>· 참고: {paper.referenceSummary}</span>}
                            <span className="font-mono-tabular">· {paper.createdAt.slice(0, 10)}</span>
                          </div>
                        </div>
                      </div>

                      <div
                        className="flex items-center gap-1.5"
                        onClick={e => e.stopPropagation()}
                      >
                        <button
                          type="button"
                          disabled={Boolean(exporting)}
                          onClick={() => void handleExport("hwpx", paper)}
                          className="border border-[#D4D4D4] bg-white px-2.5 py-1 text-[10.5px] font-medium text-black hover:border-black disabled:opacity-40"
                        >
                          한글
                        </button>
                        <button
                          type="button"
                          disabled={Boolean(exporting)}
                          onClick={() => void handleExport("docx", paper)}
                          className="border border-[#D4D4D4] bg-white px-2.5 py-1 text-[10.5px] font-medium text-black hover:border-black disabled:opacity-40"
                        >
                          워드
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            if (activePaperId === paper.id) setActivePaperId(null);
                            deleteSavedExamPaperDirect(paper.id);
                          }}
                          className="p-1.5 text-[#A9A9A9] hover:text-black"
                          title="라이브러리에서 삭제"
                          aria-label="시험지 삭제"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {/* Library Footer */}
            <div className="flex items-center justify-between border-t border-[#E8E8E8] bg-[#FAFAFA] px-5 py-3 text-xs text-[#757575]">
              <span>시험지를 클릭하면 화면에 바로 불러와 수정·인쇄할 수 있습니다.</span>
              <button
                type="button"
                onClick={() => setLibraryOpen(false)}
                className="bg-black px-4 py-1.5 font-mono-tabular text-[11px] font-semibold text-white"
              >
                닫기
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Inline Problem Editor Modal (Edit Stem, Choices, Answer, Solution, and Replace/Remove Figure) */}
      {editingProblem && (
        <div
          className="no-print fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          onClick={() => setEditingProblem(null)}
        >
          <div
            className="flex max-h-[90vh] w-full max-w-3xl flex-col border border-black bg-white shadow-2xl"
            onClick={e => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-[#E8E8E8] px-5 py-3.5">
              <div>
                <div className="font-mono-tabular text-[10px] font-semibold text-accent">
                  INLINE PROBLEM EDITOR · LIVE LATEX PREVIEW
                </div>
                <h3 className="mt-0.5 text-sm font-semibold text-black">
                  시험지 문항 · 수식 · 그림 직접 수정
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setEditingProblem(null)}
                className="p-1 text-[#757575] hover:text-black"
                aria-label="닫기"
              >
                <X size={17} />
              </button>
            </div>

            <div className="flex-1 space-y-4 overflow-y-auto p-5 text-xs">
              <div className="grid gap-3 sm:grid-cols-3">
                <div>
                  <label className="font-mono-tabular text-[10px] text-[#757575]">단원</label>
                  <input
                    type="text"
                    value={editingProblem.unit}
                    onChange={e =>
                      setEditingProblem(prev => (prev ? { ...prev, unit: e.target.value } : null))
                    }
                    className="mt-1 w-full border-b border-[#CCCCCC] py-1 text-xs focus:border-black focus:outline-none"
                  />
                </div>
                <div>
                  <label className="font-mono-tabular text-[10px] text-[#757575]">배점</label>
                  <input
                    type="text"
                    value={editingProblem.points}
                    onChange={e =>
                      setEditingProblem(prev => (prev ? { ...prev, points: e.target.value } : null))
                    }
                    placeholder="4점"
                    className="mt-1 w-full border-b border-[#CCCCCC] py-1 text-xs focus:border-black focus:outline-none"
                  />
                </div>
                <div>
                  <label className="font-mono-tabular text-[10px] text-[#757575]">정답</label>
                  <input
                    type="text"
                    value={editingProblem.answer}
                    onChange={e =>
                      setEditingProblem(prev => (prev ? { ...prev, answer: e.target.value } : null))
                    }
                    placeholder="예: ③ 또는 12"
                    className="mt-1 w-full border-b border-[#CCCCCC] py-1 text-xs font-semibold focus:border-black focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid gap-3 lg:grid-cols-2">
                <div>
                  <label className="font-mono-tabular text-[10px] text-[#757575]">
                    문제 발문 (LaTeX: $...$)
                  </label>
                  <textarea
                    rows={5}
                    value={editingProblem.question}
                    onChange={e =>
                      setEditingProblem(prev =>
                        prev ? { ...prev, question: e.target.value } : null
                      )
                    }
                    className="mt-1 w-full border border-[#D4D4D4] p-2.5 font-mono-tabular text-xs leading-relaxed focus:border-black focus:outline-none"
                  />
                </div>
                <div>
                  <label className="font-mono-tabular text-[10px] text-[#757575]">
                    실시간 수식 미리보기
                  </label>
                  <div className="mt-1 min-h-[118px] border border-[#E8E8E8] bg-[#FAFAFA] p-3 leading-relaxed text-black">
                    <MathHtml text={editingProblem.question} />
                  </div>
                </div>
              </div>

              {/* Figure Image / SVG Management */}
              <div className="space-y-2 border border-[#E8E8E8] bg-[#FAFAFA] p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-mono-tabular text-[10px] font-semibold text-black">
                    도형 · 그래프 이미지 관리
                  </span>
                  <div className="flex items-center gap-2">
                    <label className="inline-flex cursor-pointer items-center gap-1 border border-black bg-white px-2.5 py-1 text-[11px] font-medium text-black hover:bg-black hover:text-white">
                      <ImagePlus size={12} /> 그림 교체 / 첨부
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        className="hidden"
                        onChange={e => {
                          const f = e.target.files?.[0];
                          e.target.value = "";
                          if (f) handleReplaceProblemFigure(f);
                        }}
                      />
                    </label>
                    {(editingProblem.figureImageUrl || editingProblem.figureSvg) && (
                      <button
                        type="button"
                        onClick={() =>
                          setEditingProblem(prev =>
                            prev ? { ...prev, figureImageUrl: undefined, figureSvg: undefined } : null
                          )
                        }
                        className="border border-[#DC2626] bg-white px-2.5 py-1 text-[11px] font-medium text-[#B91C1C] hover:bg-[#FEF2F2]"
                      >
                        그림 제거
                      </button>
                    )}
                  </div>
                </div>
                {editingProblem.figureImageUrl ? (
                  /* eslint-disable-next-line @next/next/no-img-element */
                  <img
                    src={editingProblem.figureImageUrl}
                    alt="편집 중인 문항 그림"
                    className="mx-auto max-h-40 border border-[#E0E0E0] bg-white object-contain p-1"
                  />
                ) : editingProblem.figureSvg ? (
                  <div
                    className="mx-auto flex max-h-40 justify-center overflow-hidden border border-[#E0E0E0] bg-white p-2"
                    dangerouslySetInnerHTML={{ __html: editingProblem.figureSvg }}
                  />
                ) : (
                  <p className="text-[11px] text-[#757575]">첨부된 그림이 없습니다. 필요 시 새 도형 이미지를 업로드할 수 있습니다.</p>
                )}
              </div>

              <div>
                <label className="font-mono-tabular text-[10px] text-[#757575]">
                  〈보기〉 박스 내용 (비워두면 표시되지 않음)
                </label>
                <textarea
                  rows={2}
                  value={editingProblem.boxContent || ""}
                  onChange={e =>
                    setEditingProblem(prev =>
                      prev ? { ...prev, boxContent: e.target.value } : null
                    )
                  }
                  placeholder="ㄱ. ... &#10;ㄴ. ..."
                  className="mt-1 w-full border border-[#D4D4D4] p-2 font-mono-tabular text-xs focus:border-black focus:outline-none"
                />
              </div>

              {/* Choices Editor */}
              <div>
                <div className="mb-1 flex items-center justify-between">
                  <label className="font-mono-tabular text-[10px] text-[#757575]">
                    객관식 선지 (주관식은 모두 비워두세요)
                  </label>
                  {editingProblem.choices.length === 0 && (
                    <button
                      type="button"
                      onClick={() =>
                        setEditingProblem(prev =>
                          prev ? { ...prev, choices: ["", "", "", "", ""] } : null
                        )
                      }
                      className="text-[10.5px] font-medium text-accent hover:underline"
                    >
                      + 5지선다 추가
                    </button>
                  )}
                </div>
                {editingProblem.choices.length > 0 && (
                  <div className="grid gap-2 sm:grid-cols-5">
                    {editingProblem.choices.map((ch, idx) => (
                      <div key={idx} className="flex items-center gap-1 border border-[#D4D4D4] px-2 py-1">
                        <span className="font-mono-tabular text-[11px] text-[#757575]">
                          {CHOICE_LABELS[idx]}
                        </span>
                        <input
                          type="text"
                          value={ch}
                          onChange={e =>
                            setEditingProblem(prev => {
                              if (!prev) return null;
                              const next = [...prev.choices];
                              next[idx] = e.target.value;
                              return { ...prev, choices: next };
                            })
                          }
                          className="min-w-0 flex-1 bg-transparent text-xs focus:outline-none"
                        />
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div>
                <label className="font-mono-tabular text-[10px] text-[#757575]">해설 (LaTeX 지원)</label>
                <textarea
                  rows={4}
                  value={editingProblem.solution}
                  onChange={e =>
                    setEditingProblem(prev =>
                      prev ? { ...prev, solution: e.target.value } : null
                    )
                  }
                  className="mt-1 w-full border border-[#D4D4D4] p-2.5 font-mono-tabular text-xs leading-relaxed focus:border-black focus:outline-none"
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 border-t border-[#E8E8E8] bg-[#FAFAFA] px-5 py-3">
              <button
                type="button"
                onClick={() => setEditingProblem(null)}
                className="border border-[#D1D1D1] bg-white px-4 py-1.5 text-xs text-[#555555] hover:border-black hover:text-black"
              >
                취소
              </button>
              <button
                type="button"
                onClick={handleSaveEditedProblem}
                className="inline-flex items-center gap-1.5 bg-black px-5 py-1.5 text-xs font-semibold text-white hover:bg-accent-hover hover:text-accent-hover-fg"
              >
                <Check size={13} /> 수정 저장
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
