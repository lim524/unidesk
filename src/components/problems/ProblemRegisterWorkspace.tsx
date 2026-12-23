"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowRight,
  Check,
  CheckSquare,
  ChevronDown,
  ChevronRight,
  FileText,
  FolderOpen,
  Loader2,
  Search,
  Sparkles,
  Square,
  Trash2,
  Upload,
} from "lucide-react";
import { useUnidesk } from "@/core/store/UnideskStoreProvider";
import { authFetch } from "@/core/auth/auth-fetch";
import { CHOICE_LABELS, renderMathHtml } from "@/core/utils/math-format";
import { cropFigure, paddedFigureBox, type SourcePage } from "@/domains/typing/typing-upload";
import type { FigureBox } from "@/domains/typing/typing-model";
import {
  draftsToMathProblems,
  ELEMENTARY_GRADES,
  formatProblemGrade,
  getSchoolStage,
  gradeLabelToLegacyGrade,
  HIGH_GRADES,
  inferSubjectByGradeLabel,
  MIDDLE_GRADES,
  prepareProblemUploadFile,
  PROBLEM_UPLOAD_ACCEPT,
  type ProblemGradeLabel,
  type ProblemImportDraft,
} from "@/domains/problems/problem-ingest";

function MathHtml({ text, className = "" }: { text: string; className?: string }) {
  return <div className={className} dangerouslySetInnerHTML={{ __html: renderMathHtml(text || "") }} />;
}

interface ProblemRegisterWorkspaceProps {
  onSendToCreate: (problemIds: string[]) => void;
}

export default function ProblemRegisterWorkspace({ onSendToCreate }: ProblemRegisterWorkspaceProps) {
  const { state, addProblemsDirect, deleteProblemDirect } = useUnidesk();

  // Default metadata applied to uploaded items
  const [sourceLabel, setSourceLabel] = useState("");
  const [defaultGradeLabel, setDefaultGradeLabel] = useState<ProblemGradeLabel>("고1");
  const [defaultSubject, setDefaultSubject] = useState("공통수학1");

  // Upload & extraction state
  const [isDragging, setIsDragging] = useState(false);
  const [pendingPages, setPendingPages] = useState<SourcePage[]>([]);
  const [lastRawDoc, setLastRawDoc] = useState<{ text: string; fileName: string; formatLabel: string } | null>(null);
  const [drafts, setDrafts] = useState<ProblemImportDraft[]>([]);
  const [editingDraftId, setEditingDraftId] = useState<string | null>(null);
  const [busyMsg, setBusyMsg] = useState("");
  const [statusMsg, setStatusMsg] = useState("");
  const [errorMsg, setErrorMsg] = useState("");

  // Library filter & selection state
  const [libSearch, setLibSearch] = useState("");
  const [libScope, setLibScope] = useState<"all" | "registered_only" | "generated">("all");
  const [libGradeFilter, setLibGradeFilter] = useState<string>("all");
  const [libSort, setLibSort] = useState<"latest" | "name" | "count">("latest");
  const [expandedGroups, setExpandedGroups] = useState<Record<string, boolean>>({});
  const [selectedLibraryIds, setSelectedLibraryIds] = useState<string[]>([]);
  const [openSolutionIds, setOpenSolutionIds] = useState<Record<string, boolean>>({});

  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleGradeChange = (nextGradeLabel: ProblemGradeLabel) => {
    setDefaultGradeLabel(nextGradeLabel);
    setDefaultSubject(inferSubjectByGradeLabel(nextGradeLabel));
  };

  const processFiles = useCallback(
    async (files: FileList | File[]) => {
      const list = Array.from(files);
      if (!list.length) return;
      setErrorMsg("");
      setStatusMsg("");
      setBusyMsg(`파일 ${list.length}개 분석 중…`);

      try {
        const addedPages: SourcePage[] = [];
        const addedDrafts: ProblemImportDraft[] = [];
        const formatNames: string[] = [];

        for (const file of list) {
          const effectiveSource = sourceLabel.trim() || file.name.replace(/\.[^.]+$/, "");
          const prepared = await prepareProblemUploadFile(file, {
            grade: gradeLabelToLegacyGrade(defaultGradeLabel),
            gradeLabel: defaultGradeLabel,
            subject: defaultSubject,
            sourceCategory: "custom",
            sourceLabel: effectiveSource,
          });
          formatNames.push(prepared.formatLabel);

          if (prepared.kind === "visual_pages") {
            addedPages.push(...prepared.pages);
          } else {
            addedDrafts.push(...prepared.drafts);
            if (prepared.rawText) {
              setLastRawDoc({
                text: prepared.rawText,
                fileName: prepared.fileName,
                formatLabel: prepared.formatLabel,
              });
            }
          }
        }

        if (addedPages.length > 0) {
          setPendingPages(prev => [...prev, ...addedPages]);
        }
        if (addedDrafts.length > 0) {
          setDrafts(prev => [...addedDrafts, ...prev]);
        }

        const msgParts: string[] = [];
        if (addedPages.length > 0) {
          msgParts.push(`PDF/이미지 ${addedPages.length}쪽 준비됨 (추출할 페이지를 선택한 뒤 AI 추출을 눌러 주세요)`);
        }
        if (addedDrafts.length > 0) {
          msgParts.push(`${[...new Set(formatNames)].join(", ")}에서 ${addedDrafts.length}문항을 로컬 무료 파싱(0P)으로 추출했습니다`);
        }
        setStatusMsg(msgParts.join(" · "));
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : "파일을 읽는 중 오류가 발생했습니다.");
      } finally {
        setBusyMsg("");
      }
    },
    [defaultGradeLabel, defaultSubject, sourceLabel]
  );

  // Support Ctrl+V image paste anywhere on this tab
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName)) return;
      const items = Array.from(e.clipboardData?.items || []);
      const imageFiles = items
        .filter(item => item.type.startsWith("image/"))
        .map((item, idx) => {
          const f = item.getAsFile();
          if (!f) return null;
          return new File([f], `clipboard-${Date.now()}-${idx + 1}.png`, { type: f.type || "image/png" });
        })
        .filter((f): f is File => Boolean(f));
      if (imageFiles.length > 0) {
        e.preventDefault();
        void processFiles(imageFiles);
      }
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [processFiles]);

  // Run AI vision extraction on selected PDF/Image pages
  async function handleExtractVisualPages() {
    const targets = pendingPages.filter(p => p.selected);
    if (!targets.length) {
      setErrorMsg("추출할 페이지를 1쪽 이상 선택해 주세요.");
      return;
    }

    setErrorMsg("");
    setStatusMsg("");
    let totalExtracted = 0;

    for (let i = 0; i < targets.length; i++) {
      const page = targets[i];
      setBusyMsg(`AI 문항 추출 중 (${i + 1}/${targets.length}쪽: ${page.name})…`);
      try {
        const mimeMatch = /^data:(image\/(?:jpeg|png|webp));base64,/.exec(page.image);
        const mimeType = mimeMatch?.[1] || "image/jpeg";
        const base64 = page.image.replace(/^data:[^;]+;base64,/, "");

        const cleanBaseFileName = page.name.replace(/\s*·\s*\d+쪽$/, "").trim();
        const res = await authFetch("/api/problems/ingest", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            image: base64,
            mimeType,
            fileName: cleanBaseFileName,
            defaultGrade: gradeLabelToLegacyGrade(defaultGradeLabel),
            defaultGradeLabel,
            defaultSubject,
            sourceCategory: "custom",
            sourceLabel: sourceLabel.trim() || cleanBaseFileName.replace(/\.[^.]+$/, ""),
          }),
        });

        const data = (await res.json().catch(() => ({}))) as {
          problems?: ProblemImportDraft[];
          error?: string;
        };

        if (!res.ok) {
          setPendingPages(prev =>
            prev.map(p => (p.id === page.id ? { ...p, status: "error", error: data.error || `HTTP ${res.status}` } : p))
          );
          setErrorMsg(data.error || `${page.name} 추출 실패 (HTTP ${res.status})`);
          continue;
        }

        const extracted = Array.isArray(data.problems) ? data.problems : [];
        // Auto-crop figures for problems that returned a valid figureBox
        const withFigures = await Promise.all(
          extracted.map(async prob => {
            if (Array.isArray(prob.figureBox) && prob.figureBox.length === 4) {
              try {
                const cropped = await cropFigure(page.image, paddedFigureBox(prob.figureBox as FigureBox));
                return { ...prob, figureImageUrl: cropped };
              } catch {
                return prob;
              }
            }
            return prob;
          })
        );

        totalExtracted += withFigures.length;
        setDrafts(prev => [...withFigures, ...prev]);
        setPendingPages(prev =>
          prev.map(p => (p.id === page.id ? { ...p, status: "done", selected: false, error: undefined } : p))
        );
      } catch (err) {
        const msg = err instanceof Error ? err.message : "네트워크 오류";
        setPendingPages(prev => prev.map(p => (p.id === page.id ? { ...p, status: "error", error: msg } : p)));
        setErrorMsg(`${page.name}: ${msg}`);
      }
    }

    setBusyMsg("");
    if (totalExtracted > 0) {
      setStatusMsg(`총 ${totalExtracted}개 문항을 추출했습니다. 아래 초안을 검수한 뒤 문제 은행에 등록해 주세요.`);
    }
  }

  // Optional AI structuring for document text / pasted text (auto-tags unit, difficulty, LaTeX cleanup)
  async function handleAiTextIngest(rawText: string, fileName?: string) {
    if (!rawText.trim()) {
      setErrorMsg("추출할 텍스트를 입력해 주세요.");
      return;
    }
    setErrorMsg("");
    setStatusMsg("");
    setBusyMsg("AI 정밀 문항 구조화 및 단원·난이도 자동 태깅 중…");
    try {
      const res = await authFetch("/api/problems/ingest", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          text: rawText,
          fileName: fileName || "텍스트 입력",
          defaultGrade: gradeLabelToLegacyGrade(defaultGradeLabel),
          defaultGradeLabel,
          defaultSubject,
          sourceCategory: "custom",
          sourceLabel: sourceLabel.trim() || fileName?.replace(/\.[^.]+$/, "") || "문서 등록",
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        problems?: ProblemImportDraft[];
        error?: string;
      };
      if (!res.ok) {
        setErrorMsg(data.error || `AI 구조화 실패 (HTTP ${res.status})`);
        return;
      }
      const items = Array.isArray(data.problems) ? data.problems : [];
      if (!items.length) {
        setErrorMsg("문항을 찾지 못했습니다. 문항 번호와 본문이 포함되어 있는지 확인해 주세요.");
        return;
      }
      setDrafts(prev => [...items, ...prev]);
      setStatusMsg(`AI가 ${items.length}개 문항을 단원·난이도와 함께 구조화했습니다.`);
    } catch {
      setErrorMsg("AI 문항 구조화 중 오류가 발생했습니다.");
    } finally {
      setBusyMsg("");
    }
  }

  function updateDraft(draftId: string, patch: Partial<ProblemImportDraft>) {
    setDrafts(prev => prev.map(d => (d.draftId === draftId ? { ...d, ...patch } : d)));
  }

  function handleCommitDrafts() {
    const ready = draftsToMathProblems(drafts);
    if (!ready.length) {
      setErrorMsg("등록할 문항을 1개 이상 선택해 주세요.");
      return;
    }
    addProblemsDirect(ready);
    setDrafts(prev => prev.filter(d => !d.selected));
    setEditingDraftId(null);
    setErrorMsg("");
    setStatusMsg(`${ready.length}개 문항을 문제 은행에 등록했습니다! 이제 [문제 만들기] 탭에서 이 문제들로 새 문제를 만들 수 있습니다.`);
  }

  // Filtered & File-Grouped Problem Bank
  const fileGroups = useMemo(() => {
    const q = libSearch.trim().toLowerCase();
    const filtered = state.problems.filter(p => {
      const isGenerated =
        p.sourceCategory === "generated" ||
        (!p.sourceCategory && ["twin", "modified", "synthesis", "clinic"].includes(p.sourceKind));

      if (libScope === "registered_only" && isGenerated) return false;
      if (libScope === "generated" && !isGenerated) return false;

      const probGradeLabel = formatProblemGrade(p);
      if (libGradeFilter === "elementary" && getSchoolStage(probGradeLabel) !== "elementary") return false;
      if (libGradeFilter === "middle" && getSchoolStage(probGradeLabel) !== "middle") return false;
      if (libGradeFilter === "high" && getSchoolStage(probGradeLabel) !== "high") return false;
      if (
        libGradeFilter !== "all" &&
        !["elementary", "middle", "high"].includes(libGradeFilter) &&
        probGradeLabel !== libGradeFilter
      ) {
        return false;
      }

      if (q) {
        const hay = `${p.sourceFileName || ""} ${p.sourceLabel} ${p.title} ${probGradeLabel} ${p.subject} ${p.unit} ${p.question}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    type Group = {
      groupKey: string;
      displayName: string;
      subLabel?: string;
      isGenerated: boolean;
      grades: string[];
      subjects: string[];
      latestCreatedAt: string;
      problems: typeof filtered;
    };

    const map = new Map<string, Group>();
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
    if (libSort === "name") {
      list.sort((a, b) => a.displayName.localeCompare(b.displayName, "ko"));
    } else if (libSort === "count") {
      list.sort((a, b) => b.problems.length - a.problems.length);
    } else {
      list.sort((a, b) => b.latestCreatedAt.localeCompare(a.latestCreatedAt));
    }
    return list;
  }, [state.problems, libSearch, libScope, libGradeFilter, libSort]);

  const totalFilteredProblems = useMemo(
    () => fileGroups.reduce((sum, g) => sum + g.problems.length, 0),
    [fileGroups]
  );

  const selectedDraftCount = drafts.filter(d => d.selected).length;
  const selectedPageCount = pendingPages.filter(p => p.selected).length;

  function toggleLibrarySelect(id: string) {
    setSelectedLibraryIds(prev => (prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]));
  }

  function toggleGroupExpand(groupKey: string) {
    setExpandedGroups(prev => ({ ...prev, [groupKey]: !prev[groupKey] }));
  }

  function handleDeleteGroup(problemIds: string[]) {
    setSelectedLibraryIds(prev => prev.filter(id => !problemIds.includes(id)));
    for (const id of problemIds) {
      deleteProblemDirect(id);
    }
  }

  return (
    <div className="space-y-6">
      {/* Top Ingest Card */}
      <section className="border border-[#E8E8E8] bg-white p-6 space-y-5">
        <div className="border-b border-[#E8E8E8] pb-3.5">
          <div className="font-mono-tabular text-[10px] font-semibold text-black">
            PROBLEM BANK INGESTION · MULTI-FORMAT REGISTER
          </div>
          <p className="mt-1 text-xs text-[#757575]">
            문제집·모의고사·학교 기출·자체 제작 문항을 올려 문제 은행에 등록하세요. 등록된 문제는 <strong>문제 만들기</strong> 탭에서 바로 변형·융합할 수 있습니다.
          </p>
        </div>

        {/* Common Source Metadata Strip */}
        <div className="grid gap-4 sm:grid-cols-12">
          <div className="sm:col-span-6">
            <label className="font-mono-tabular text-[10px] text-[#A9A9A9]">출처명 / 교재명</label>
            <input
              type="text"
              value={sourceLabel}
              onChange={e => setSourceLabel(e.target.value)}
              placeholder="예: 2026 6월 모평, 쎈 공통수학1, 세화고 1-1 중간"
              className="mt-1 w-full border-b border-[#D1D1D1] bg-transparent py-1.5 text-xs text-black placeholder:text-[#A9A9A9] focus:border-black focus:outline-none"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="font-mono-tabular text-[10px] text-[#A9A9A9]">기본 학년</label>
            <select
              value={defaultGradeLabel}
              onChange={e => handleGradeChange(e.target.value as ProblemGradeLabel)}
              className="mt-1 w-full border-b border-[#D1D1D1] bg-transparent py-1.5 text-xs font-medium focus:border-black focus:outline-none"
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
          <div className="sm:col-span-4">
            <label className="font-mono-tabular text-[10px] text-[#A9A9A9]">기본 과목</label>
            <input
              type="text"
              value={defaultSubject}
              onChange={e => setDefaultSubject(e.target.value)}
              placeholder="예: 공통수학1, 수학I, 미적분"
              className="mt-1 w-full border-b border-[#D1D1D1] bg-transparent py-1.5 text-xs text-black placeholder:text-[#A9A9A9] focus:border-black focus:outline-none"
            />
          </div>
        </div>

        {/* Multi-Format File Dropzone */}
        <div className="space-y-4">
            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept={PROBLEM_UPLOAD_ACCEPT}
              className="hidden"
              onChange={e => {
                if (e.target.files) void processFiles(e.target.files);
                e.target.value = "";
              }}
            />

            <div
              onDragOver={e => {
                e.preventDefault();
                setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={e => {
                e.preventDefault();
                setIsDragging(false);
                if (e.dataTransfer.files?.length) void processFiles(e.dataTransfer.files);
              }}
              onClick={() => fileInputRef.current?.click()}
              className={`cursor-pointer border border-dashed px-6 py-8 text-center transition-colors ${
                isDragging
                  ? "border-accent bg-[#F5F9FF]"
                  : "border-[#CCCCCC] bg-[#FAFAFA] hover:border-black hover:bg-white"
              }`}
            >
              <div className="mx-auto flex h-10 w-10 items-center justify-center border border-[#E0E0E0] bg-white text-black">
                {busyMsg ? <Loader2 size={18} className="animate-spin" /> : <Upload size={18} />}
              </div>
              <p className="mt-3 text-sm font-semibold text-black">
                문제 파일을 끌어다 놓거나 클릭해 업로드하세요
              </p>
              <p className="mt-1.5 text-xs text-[#757575]">
                PDF · 이미지 · 한글(HWPX) · 워드(DOCX) · PPT · 엑셀 · 텍스트 · Ctrl+V 붙여넣기
              </p>
            </div>

            {/* Optional AI enrichment banner for uploaded text/document files */}
            {lastRawDoc && (
              <div className="flex flex-wrap items-center justify-between gap-3 border border-[#E8E8E8] bg-[#FAFAFA] px-4 py-2.5 text-xs">
                <div className="flex items-center gap-2 text-[#555555]">
                  <FileText size={14} className="text-black" />
                  <span>
                    최근 문서: <strong className="text-black">{lastRawDoc.fileName}</strong> ({lastRawDoc.formatLabel}) — 단원·난이도·LaTeX 수식을 AI로 한 번 더 정밀 정리할 수 있습니다.
                  </span>
                </div>
                <button
                  type="button"
                  disabled={Boolean(busyMsg)}
                  onClick={() => void handleAiTextIngest(lastRawDoc.text, lastRawDoc.fileName)}
                  className="inline-flex items-center gap-1.5 border border-black bg-white px-3 py-1 font-mono-tabular text-[11px] font-medium text-black hover:bg-black hover:text-white disabled:opacity-40"
                >
                  <Sparkles size={12} /> AI 정밀 구조화 (2P)
                </button>
              </div>
            )}

            {/* Visual pages selector for PDF / Images */}
            {pendingPages.length > 0 && (
              <div className="space-y-3 border border-[#E8E8E8] bg-[#FAFAFA] p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-3 text-xs">
                    <span className="font-mono-tabular text-[10px] font-semibold text-black">
                      UPLOADED PAGES ({pendingPages.length}쪽 · {selectedPageCount}쪽 선택)
                    </span>
                    <button
                      type="button"
                      onClick={() => setPendingPages(prev => prev.map(p => ({ ...p, selected: true })))}
                      className="text-[11px] text-[#757575] underline underline-offset-2 hover:text-black"
                    >
                      전체 선택
                    </button>
                    <button
                      type="button"
                      onClick={() => setPendingPages(prev => prev.map(p => ({ ...p, selected: false })))}
                      className="text-[11px] text-[#757575] underline underline-offset-2 hover:text-black"
                    >
                      선택 해제
                    </button>
                    <button
                      type="button"
                      onClick={() => setPendingPages([])}
                      className="text-[11px] text-[#A9A9A9] hover:text-black"
                    >
                      목록 비우기
                    </button>
                  </div>

                  <button
                    type="button"
                    disabled={Boolean(busyMsg) || selectedPageCount === 0}
                    onClick={() => void handleExtractVisualPages()}
                    className="inline-flex items-center gap-1.5 bg-black px-4 py-1.5 font-mono-tabular text-[11px] font-medium text-white hover:bg-accent-hover hover:text-accent-hover-fg disabled:opacity-40"
                  >
                    {busyMsg ? <Loader2 size={12} className="animate-spin" /> : <Sparkles size={12} />}
                    선택 {selectedPageCount}쪽 AI 문항 추출 ({selectedPageCount * 5}P)
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 md:grid-cols-6">
                  {pendingPages.map(page => (
                    <div
                      key={page.id}
                      onClick={() =>
                        setPendingPages(prev =>
                          prev.map(p => (p.id === page.id ? { ...p, selected: !p.selected } : p))
                        )
                      }
                      className={`group relative cursor-pointer border bg-white p-1.5 transition-colors ${
                        page.selected ? "border-accent ring-1 ring-accent" : "border-[#E0E0E0] opacity-75 hover:opacity-100"
                      }`}
                    >
                      <div className="aspect-[3/4] overflow-hidden bg-[#F5F5F5]">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={page.image} alt={page.name} className="h-full w-full object-cover object-top" />
                      </div>
                      <div className="mt-1.5 flex items-center justify-between gap-1 text-[10px]">
                        <span className="truncate font-medium text-black">{page.name}</span>
                        {page.status === "done" && <span className="font-mono-tabular text-accent">DONE</span>}
                        {page.status === "error" && <span className="font-mono-tabular text-red-600">ERR</span>}
                      </div>
                      <div className="absolute right-2 top-2 flex h-5 w-5 items-center justify-center border border-black bg-white text-black">
                        {page.selected && <Check size={12} />}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
        </div>

        {/* Status / Error Feedback */}
        {busyMsg && (
          <div className="flex items-center gap-2 border-l-2 border-black bg-[#FAFAFA] px-3.5 py-2.5 font-mono-tabular text-[11px] text-black">
            <Loader2 size={13} className="animate-spin" /> {busyMsg}
          </div>
        )}
        {statusMsg && !busyMsg && (
          <div className="border-l-2 border-accent bg-[#FAFAFA] px-3.5 py-2.5 text-xs text-black">
            {statusMsg}
          </div>
        )}
        {errorMsg && (
          <div className="border-l-2 border-red-600 bg-red-50 px-3.5 py-2.5 text-xs text-red-700">
            {errorMsg}
          </div>
        )}
      </section>

      {/* Staging Review Area for Extracted Drafts */}
      {drafts.length > 0 && (
        <section className="space-y-4 border-2 border-black bg-white p-6">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E8E8E8] pb-3.5">
            <div>
              <div className="font-mono-tabular text-[10px] font-semibold text-accent">
                EXTRACTED DRAFTS · 등록 전 검수 ({selectedDraftCount}/{drafts.length}문항 선택)
              </div>
              <p className="mt-0.5 text-xs text-[#757575]">
                추출된 문항을 확인·수정하고 문제 은행에 일괄 등록하세요.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setDrafts(prev => prev.map(d => ({ ...d, selected: true })))}
                className="border border-[#D1D1D1] px-2.5 py-1.5 text-[11px] text-[#555555] hover:border-black hover:text-black"
              >
                전체 선택
              </button>
              <button
                type="button"
                onClick={() => setDrafts([])}
                className="border border-[#D1D1D1] px-2.5 py-1.5 text-[11px] text-[#757575] hover:border-black hover:text-black"
              >
                초안 비우기
              </button>
              <button
                type="button"
                disabled={selectedDraftCount === 0}
                onClick={handleCommitDrafts}
                className="inline-flex items-center gap-1.5 bg-black px-4 py-1.5 font-mono-tabular text-[11px] font-semibold text-white hover:bg-accent-hover hover:text-accent-hover-fg disabled:opacity-40"
              >
                <Check size={13} /> 선택 {selectedDraftCount}문항 문제 은행에 등록
              </button>
            </div>
          </div>

          <div className="space-y-3">
            {drafts.map(draft => {
              const isEditing = editingDraftId === draft.draftId;
              return (
                <div
                  key={draft.draftId}
                  className={`border p-4 transition-colors ${
                    draft.selected ? "border-[#D8D8D8] bg-white" : "border-[#EFEFEF] bg-[#FAFAFA] opacity-60"
                  }`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-2 border-b border-[#F0F0F0] pb-2.5">
                    <div className="flex items-start gap-2.5">
                      <button
                        type="button"
                        onClick={() => updateDraft(draft.draftId, { selected: !draft.selected })}
                        className="mt-0.5 text-black"
                        aria-label="문항 선택"
                      >
                        {draft.selected ? <CheckSquare size={15} /> : <Square size={15} className="text-[#A9A9A9]" />}
                      </button>
                      <div>
                        <div className="flex flex-wrap items-center gap-2 font-mono-tabular text-[10px]">
                          <span className="font-semibold text-black">#{draft.number}</span>
                          <span className="text-[#757575]">{draft.gradeLabel} · {draft.subject}</span>
                          <span className="text-[#757575]">{draft.unit}</span>
                          <span className="font-semibold text-accent">{draft.difficulty} ({draft.points})</span>
                          {draft.answer && draft.answer !== "미입력" && (
                            <span className="text-black">정답: {draft.answer}</span>
                          )}
                        </div>
                        <div className="mt-1 text-xs font-semibold text-black">{draft.title}</div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 text-[11px]">
                      <button
                        type="button"
                        onClick={() => setEditingDraftId(isEditing ? null : draft.draftId)}
                        className="font-mono-tabular text-[#555555] hover:text-black"
                      >
                        {isEditing ? "편집 닫기" : "수정"}
                      </button>
                      <button
                        type="button"
                        onClick={() => setDrafts(prev => prev.filter(d => d.draftId !== draft.draftId))}
                        className="text-[#A9A9A9] hover:text-black"
                        aria-label="초안 삭제"
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </div>

                  {isEditing ? (
                    <div className="mt-3 space-y-3 text-xs">
                      <div className="grid gap-2 sm:grid-cols-5">
                        <input
                          type="text"
                          value={draft.title}
                          onChange={e => updateDraft(draft.draftId, { title: e.target.value })}
                          placeholder="제목"
                          className="border border-[#D1D1D1] px-2 py-1 sm:col-span-2"
                        />
                        <input
                          type="text"
                          value={draft.unit}
                          onChange={e => updateDraft(draft.draftId, { unit: e.target.value })}
                          placeholder="단원"
                          className="border border-[#D1D1D1] px-2 py-1"
                        />
                        <select
                          value={draft.difficulty}
                          onChange={e =>
                            updateDraft(draft.draftId, {
                              difficulty: e.target.value as "하" | "중" | "상" | "킬러",
                            })
                          }
                          className="border border-[#D1D1D1] bg-white px-2 py-1"
                        >
                          <option value="하">하</option>
                          <option value="중">중</option>
                          <option value="상">상</option>
                          <option value="킬러">킬러</option>
                        </select>
                        <input
                          type="text"
                          value={draft.answer}
                          onChange={e => updateDraft(draft.draftId, { answer: e.target.value })}
                          placeholder="정답"
                          className="border border-[#D1D1D1] px-2 py-1"
                        />
                      </div>
                      <textarea
                        rows={3}
                        value={draft.question}
                        onChange={e => updateDraft(draft.draftId, { question: e.target.value })}
                        className="w-full border border-[#D1D1D1] p-2 leading-relaxed"
                      />
                      <textarea
                        rows={2}
                        value={draft.boxContent}
                        onChange={e => updateDraft(draft.draftId, { boxContent: e.target.value })}
                        placeholder="〈보기〉 내용 (선택)"
                        className="w-full border border-[#D1D1D1] p-2 leading-relaxed"
                      />
                      <textarea
                        rows={2}
                        value={draft.solution}
                        onChange={e => updateDraft(draft.draftId, { solution: e.target.value })}
                        placeholder="해설 (선택)"
                        className="w-full border border-[#D1D1D1] p-2 leading-relaxed"
                      />
                    </div>
                  ) : (
                    <div className="mt-3 space-y-2 text-xs leading-relaxed text-black">
                      <MathHtml text={draft.question} />
                      {draft.figureImageUrl && (
                        <div className="my-2 inline-block border border-[#E8E8E8] bg-[#FAFAFA] p-2">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img src={draft.figureImageUrl} alt="추출 도형" className="max-h-40 object-contain" />
                        </div>
                      )}
                      {draft.boxContent && (
                        <div className="border border-black bg-[#FAFAFA] p-2.5">
                          <MathHtml text={draft.boxContent} />
                        </div>
                      )}
                      {draft.choices.length > 0 && (
                        <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-5">
                          {draft.choices.map((ch, idx) => (
                            <div key={idx} className="flex items-baseline gap-1 border border-[#F0F0F0] px-2 py-1">
                              <span className="text-[#757575]">{CHOICE_LABELS[idx]}</span>
                              <MathHtml text={ch} />
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Registered Problem Bank Library (Grouped by File) */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-3 border-b border-[#E8E8E8] pb-3.5">
          <div>
            <div className="font-mono-tabular text-[10px] font-semibold text-black">
              REGISTERED FILES · 등록된 파일 ({fileGroups.length}개 파일 · 총 {totalFilteredProblems}문항)
            </div>
            <p className="mt-0.5 text-xs text-[#757575]">
              파일을 클릭하면 해당 파일 안에 들어 있는 문항들을 확인하고 선택할 수 있습니다.
            </p>
          </div>

          {selectedLibraryIds.length > 0 && (
            <button
              type="button"
              onClick={() => onSendToCreate(selectedLibraryIds)}
              className="inline-flex items-center gap-1.5 bg-black px-4 py-2 font-mono-tabular text-[11px] font-semibold text-white hover:bg-accent-hover hover:text-accent-hover-fg"
            >
              선택 {selectedLibraryIds.length}문항으로 문제 만들기 <ArrowRight size={13} />
            </button>
          )}
        </div>

        {/* Filters & File Sort */}
        <div className="flex flex-wrap items-center gap-3 border border-[#E8E8E8] bg-white px-4 py-3 text-xs">
          <div className="flex min-w-[200px] flex-1 items-center gap-2 border-b border-[#E0E0E0] pb-1">
            <Search size={13} className="text-[#A9A9A9]" />
            <input
              type="text"
              value={libSearch}
              onChange={e => setLibSearch(e.target.value)}
              placeholder="파일명, 출처, 단원, 문제 키워드 검색…"
              className="w-full bg-transparent text-xs focus:outline-none"
            />
          </div>

          <select
            value={libScope}
            onChange={e => setLibScope(e.target.value as "all" | "registered_only" | "generated")}
            className="border border-[#E0E0E0] bg-white px-2.5 py-1 text-xs"
          >
            <option value="all">전체 목록</option>
            <option value="registered_only">등록 파일만</option>
            <option value="generated">AI 생성 문항</option>
          </select>

          <select
            value={libGradeFilter}
            onChange={e => setLibGradeFilter(e.target.value)}
            className="border border-[#E0E0E0] bg-white px-2.5 py-1 text-xs"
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
            value={libSort}
            onChange={e => setLibSort(e.target.value as "latest" | "name" | "count")}
            className="border border-[#E0E0E0] bg-white px-2.5 py-1 text-xs"
          >
            <option value="latest">최신 등록순</option>
            <option value="name">파일명 가나다순</option>
            <option value="count">문항 많은순</option>
          </select>
        </div>

        {/* File Group List */}
        {fileGroups.length === 0 ? (
          <div className="border border-dashed border-[#D8D8D8] bg-white p-10 text-center text-xs text-[#757575]">
            조건에 맞는 등록 파일이 없습니다. 위에서 문제 파일을 올려 등록해 보세요.
          </div>
        ) : (
          <div className="space-y-2.5">
            {fileGroups.map(group => {
              const isOpen = Boolean(expandedGroups[group.groupKey]);
              const groupIds = group.problems.map(p => p.id);
              const selectedInGroup = groupIds.filter(id => selectedLibraryIds.includes(id)).length;
              const allInGroupSelected = selectedInGroup === groupIds.length && groupIds.length > 0;

              return (
                <div
                  key={group.groupKey}
                  className={`border bg-white transition-colors ${
                    isOpen ? "border-black" : "border-[#E8E8E8] hover:border-[#BDBDBD]"
                  }`}
                >
                  {/* File Header Row (Clickable to toggle problems inside) */}
                  <div
                    onClick={() => toggleGroupExpand(group.groupKey)}
                    className="flex cursor-pointer flex-wrap items-center justify-between gap-3 px-5 py-4"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <span className="shrink-0 text-[#555555]">
                        {isOpen ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
                      </span>
                      <span className="flex h-9 w-9 shrink-0 items-center justify-center border border-[#E5E5E5] bg-[#FAFAFA] text-black">
                        {isOpen ? <FolderOpen size={16} /> : <FileText size={16} />}
                      </span>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="truncate text-sm font-semibold text-black">
                            {group.displayName}
                          </h3>
                          <span
                            className={`px-1.5 py-0.5 font-mono-tabular text-[10px] ${
                              group.isGenerated
                                ? "bg-[#F3F4F6] text-[#555555]"
                                : "border border-black text-black"
                            }`}
                          >
                            {group.isGenerated ? "AI 생성" : "등록 파일"}
                          </span>
                          <span className="font-mono-tabular text-[11px] font-semibold text-accent">
                            {group.problems.length}문항
                          </span>
                          {selectedInGroup > 0 && (
                            <span className="bg-accent px-1.5 py-0.5 font-mono-tabular text-[9.5px] font-semibold text-white">
                              {selectedInGroup}개 선택됨
                            </span>
                          )}
                        </div>
                        <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[11px] text-[#8C8C8C]">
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

                    <div
                      className="flex items-center gap-2 text-xs"
                      onClick={e => e.stopPropagation()}
                    >
                      <button
                        type="button"
                        onClick={() => onSendToCreate(groupIds.slice(0, 8))}
                        className="inline-flex items-center gap-1 border border-black px-3 py-1.5 font-mono-tabular text-[10px] font-medium text-black hover:bg-black hover:text-white"
                      >
                        이 파일로 문제 만들기 <ArrowRight size={11} />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteGroup(groupIds)}
                        className="p-1.5 text-[#A9A9A9] hover:text-black"
                        title="이 파일의 문항 전체 삭제"
                        aria-label="파일 묶음 삭제"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>

                  {/* Expanded File Problems */}
                  {isOpen && (
                    <div className="border-t border-[#E8E8E8] bg-[#FAFAFA] p-4 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <div className="flex items-center gap-3">
                          <span className="font-mono-tabular text-[10px] font-semibold text-[#555555]">
                            수록 문항 ({group.problems.length}개)
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              if (allInGroupSelected) {
                                setSelectedLibraryIds(prev => prev.filter(id => !groupIds.includes(id)));
                              } else {
                                setSelectedLibraryIds(prev => [...new Set([...prev, ...groupIds])]);
                              }
                            }}
                            className="text-[11px] text-[#555555] underline underline-offset-2 hover:text-black"
                          >
                            {allInGroupSelected ? "이 파일 선택 해제" : "이 파일 전체 선택"}
                          </button>
                        </div>
                        {selectedInGroup > 0 && (
                          <button
                            type="button"
                            onClick={() =>
                              onSendToCreate(groupIds.filter(id => selectedLibraryIds.includes(id)))
                            }
                            className="inline-flex items-center gap-1 bg-black px-3 py-1 font-mono-tabular text-[10px] font-semibold text-white hover:bg-accent-hover hover:text-accent-hover-fg"
                          >
                            선택 {selectedInGroup}문항으로 문제 만들기 <ArrowRight size={11} />
                          </button>
                        )}
                      </div>

                      <div className="space-y-2.5">
                        {group.problems.map((prob, idx) => {
                          const isSelected = selectedLibraryIds.includes(prob.id);
                          return (
                            <article
                              key={prob.id}
                              className={`border bg-white p-4 transition-colors ${
                                isSelected ? "border-accent ring-1 ring-accent" : "border-[#E5E5E5]"
                              }`}
                            >
                              <div className="flex flex-wrap items-start justify-between gap-2 border-b border-[#F2F2F2] pb-2.5">
                                <div className="flex items-start gap-2.5">
                                  <button
                                    type="button"
                                    onClick={() => toggleLibrarySelect(prob.id)}
                                    className="mt-0.5 text-black"
                                    aria-label="문항 선택"
                                  >
                                    {isSelected ? (
                                      <CheckSquare size={15} className="text-accent" />
                                    ) : (
                                      <Square size={15} className="text-[#A9A9A9]" />
                                    )}
                                  </button>
                                  <div>
                                    <div className="flex flex-wrap items-center gap-2 font-mono-tabular text-[10px]">
                                      <span className="font-semibold text-black">
                                        {String(idx + 1).padStart(2, "0")}번
                                      </span>
                                      <span className="text-[#757575]">
                                        {formatProblemGrade(prob)} · {prob.subject}
                                      </span>
                                      <span className="text-[#757575]">{prob.unit}</span>
                                      <span className="font-semibold text-black">
                                        {prob.difficulty} ({prob.points})
                                      </span>
                                    </div>
                                    <h4 className="mt-1 text-xs font-semibold text-black">{prob.title}</h4>
                                  </div>
                                </div>

                                <div className="flex items-center gap-3 text-xs">
                                  <button
                                    type="button"
                                    onClick={() => onSendToCreate([prob.id])}
                                    className="inline-flex items-center gap-1 border border-[#D4D4D4] px-2 py-0.5 font-mono-tabular text-[10px] text-[#555555] hover:border-black hover:text-black"
                                  >
                                    변형 <ArrowRight size={10} />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setOpenSolutionIds(prev => ({ ...prev, [prob.id]: !prev[prob.id] }))
                                    }
                                    className="font-mono-tabular text-[11px] text-[#757575] hover:text-accent"
                                  >
                                    {openSolutionIds[prob.id] ? "해설 접기" : "정답·해설"}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setSelectedLibraryIds(prev => prev.filter(id => id !== prob.id));
                                      deleteProblemDirect(prob.id);
                                    }}
                                    className="text-[#A9A9A9] hover:text-black"
                                    aria-label="문항 삭제"
                                  >
                                    <Trash2 size={13} />
                                  </button>
                                </div>
                              </div>

                              <div className="mt-3 space-y-2 text-xs leading-relaxed text-black">
                                <MathHtml text={prob.question} />
                                {prob.figureImageUrl && (
                                  <div className="my-2 inline-block border border-[#E8E8E8] bg-[#FAFAFA] p-2">
                                    {/* eslint-disable-next-line @next/next/no-img-element */}
                                    <img src={prob.figureImageUrl} alt="문항 그림" className="max-h-44 object-contain" />
                                  </div>
                                )}
                                {prob.figureSvg && (
                                  <div
                                    className="my-2 border border-[#E8E8E8] bg-[#FAFAFA] p-3"
                                    dangerouslySetInnerHTML={{ __html: prob.figureSvg }}
                                  />
                                )}
                                {prob.boxContent && (
                                  <div className="border border-black bg-[#FAFAFA] p-2.5 text-xs leading-relaxed">
                                    <div className="mb-1 text-center font-mono-tabular text-[10px] text-[#757575]">
                                      〈 보 기 〉
                                    </div>
                                    <MathHtml text={prob.boxContent} />
                                  </div>
                                )}
                                {prob.choices.length > 0 && (
                                  <div className="grid grid-cols-2 gap-1.5 pt-1 text-xs sm:grid-cols-5">
                                    {prob.choices.map((ch, cIdx) => (
                                      <div
                                        key={cIdx}
                                        className="flex items-baseline gap-1.5 border border-[#F0F0F0] px-2 py-1"
                                      >
                                        <span className="text-[#757575]">{CHOICE_LABELS[cIdx]}</span>
                                        <MathHtml text={ch} />
                                      </div>
                                    ))}
                                  </div>
                                )}
                              </div>

                              {openSolutionIds[prob.id] && (
                                <div className="mt-3 border-l-2 border-accent bg-[#FAFAFA] p-3 text-xs leading-relaxed text-[#161715]">
                                  <div className="mb-1 font-mono-tabular text-[11px] font-semibold text-accent">
                                    ANSWER: {prob.answer}
                                  </div>
                                  <MathHtml text={prob.solution} />
                                </div>
                              )}
                            </article>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
