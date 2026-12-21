"use client";
/* eslint-disable @next/next/no-img-element */

import { useEffect, useRef, useState } from "react";
import {
  Archive,
  ArrowDown,
  ArrowUp,
  FileDown,
  FileText,
  FolderOpen,
  Loader2,
  PenTool,
  Plus,
  Printer,
  RefreshCw,
  RotateCcw,
  Save,
  ScanText,
  Sparkles,
  Trash2,
  Upload,
  Wand2,
  X,
} from "lucide-react";
import { useUnidesk } from "@/core/store/UnideskStoreProvider";
import { useAuth } from "@/core/auth/AuthProvider";
import { authFetch } from "@/core/auth/auth-fetch";
import type { MathProblemItem } from "@/core/types";
import {
  COLUMN_HEIGHT,
  choiceLabels,
  choiceRowsEnabled,
  examPages,
  formatBoxContent,
  formatChoiceContent,
  formatTableCell,
  hasStatementChoices,
  normalizeProblems,
  sampleProblems,
  type ExamDocument,
  type ExamProblem,
  type ExamTable,
} from "@/domains/typing/typing-model";
import {
  cleanFigureCanvas,
  cropFigure,
  ensurePngDataUrl,
  paddedFigureBox,
  readSource,
  svgToHighResPng,
  type SourcePage,
} from "@/domains/typing/typing-upload";
import {
  extractExamProblemsFromDocument,
  isDocxFile,
  isHwpxFile,
  isLegacyHwpFile,
  parseDocxFile,
  parseHwpxFile,
} from "@/domains/files/universal-file-parser";
import { buildDocx, buildHwpx, downloadBlob, prepareExportDocument } from "@/domains/typing/typing-export";
import TypingMath from "./TypingMath";
import TypingFigureEditor from "./TypingFigureEditor";
import TypingPreviewEditor from "./TypingPreviewEditor";
import paperStyles from "./TypingPaper.module.css";

interface SavedTypingDoc {
  id: string;
  title: string;
  updatedAt: string;
  document: ExamDocument;
}

const DRAFT_KEY = "unidesk:typing:draft:v1";
const SAVED_KEY = "unidesk:typing:saved:v1";
const BATCH_AI_PROMPT_PRESETS = [
  "손글씨·채점 표시 완전 제거",
  "점·문자 라벨 또렷하게",
  "빗금·음영 영역 유지",
  "좌표축·화살표 선명하게",
  "선 굵기를 얇고 깔끔하게",
];

function PaperTitle({ text }: { text: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    const fit = () => {
      let size = 20;
      node.style.fontSize = size + "px";
      while (size > 8 && (node.scrollHeight > 32 || node.scrollWidth > node.clientWidth + 1)) {
        node.style.fontSize = --size + "px";
      }
    };
    const observer = new ResizeObserver(fit);
    observer.observe(node.parentElement!);
    fit();
    void document.fonts.ready.then(fit);
    return () => observer.disconnect();
  }, [text]);
  return (
    <div className={paperStyles.paperTitle}>
      <span ref={ref}>{text}</span>
    </div>
  );
}

function previewField(field: string, label: string, measure: boolean) {
  return measure
    ? {}
    : {
        "data-preview-field": field,
        "data-preview-label": label,
        role: "button",
        tabIndex: 0,
        "aria-label": label + " 편집",
        title: "클릭하여 편집",
      };
}

function Choices({
  choices,
  choiceLayout,
  choiceFigures,
  measure = false,
}: Pick<ExamProblem, "choices" | "choiceLayout" | "choiceFigures"> & { measure?: boolean }) {
  const rows = choiceRowsEnabled({ choices, choiceLayout });
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const node = ref.current;
    if (!node || !choices.length) return;
    let cancelled = false;
    const fit = () => {
      if (cancelled) return;
      const width = Math.max(
        ...Array.from(node.children).map(item => {
          const label = item.firstElementChild as HTMLElement;
          const content = item.lastElementChild as HTMLElement;
          const probe = content.cloneNode(true) as HTMLElement;
          Object.assign(probe.style, {
            position: "absolute",
            visibility: "hidden",
            width: "max-content",
            maxWidth: "none",
            overflow: "visible",
          });
          content.appendChild(probe);
          const naturalWidth = probe.scrollWidth;
          probe.remove();
          return label.offsetWidth + 5 + naturalWidth;
        })
      );
      const fits = (n: number) => n * width + (n - 1) * 16 <= node.clientWidth;
      const columns = rows
        ? 1
        : choiceFigures?.some(f => f.figure)
          ? 2
          : hasStatementChoices(choices)
            ? fits(3)
              ? 3
              : 1
            : fits(5)
              ? 5
              : fits(3)
                ? 3
                : 1;
      node.style.gridTemplateColumns = `repeat(${columns}, minmax(0, 1fr))`;
    };
    const observer = new ResizeObserver(fit);
    observer.observe(node);
    fit();
    void document.fonts.ready.then(fit);
    return () => {
      cancelled = true;
      observer.disconnect();
    };
  }, [choices, rows, choiceFigures]);

  return (
    <div className={paperStyles.choices} data-prose={rows} ref={ref}>
      {choices.map((c, n) => (
        <div key={n}>
          <span>{choiceLabels[n]}</span>
          <div className={paperStyles.choiceContent}>
            <span {...previewField(`choice:${n}`, `${choiceLabels[n]} 선지`, measure)}>
              <TypingMath text={formatChoiceContent(c)} />
            </span>
            {choiceFigures?.[n]?.figure && (
              <img
                {...previewField(`choiceFigure:${n}`, `${choiceLabels[n]} 선지 그림`, measure)}
                className={paperStyles.choiceFigure}
                src={choiceFigures[n].figure}
                alt={`${choiceLabels[n]} 선지 그림`}
              />
            )}
          </div>
        </div>
      ))}
    </div>
  );
}

function ProblemView({ p, measure = false }: { p: ExamProblem; measure?: boolean }) {
  return (
    <section
      className={paperStyles.problem}
      data-problem={measure ? undefined : true}
      data-problem-id={measure ? undefined : p.id}
    >
      {(p.sourceYear || p.sourceSchool) && (
        <div className={paperStyles.problemSource}>
          <span
            {...previewField("sourceYear", "출제 연도", measure)}
            className={!p.sourceYear ? paperStyles.sourcePlaceholder : ""}
          >
            {p.sourceYear || "연도"}
          </span>
          <span
            {...previewField("sourceSchool", "학교명", measure)}
            className={!p.sourceSchool ? paperStyles.sourcePlaceholder : ""}
          >
            {p.sourceSchool || "학교명"}
          </span>
          {p.points && <span {...previewField("points", "배점", measure)}>{p.points}</span>}
        </div>
      )}

      <div className={paperStyles.question}>
        <strong>{p.number}.</strong>
        <div>
          <span {...previewField("question", `문항 ${p.number} 본문`, measure)}>
            <TypingMath text={p.question} />
          </span>
          {p.points && !p.sourceYear && !p.sourceSchool && <small> [{p.points}]</small>}
        </div>
      </div>

      {p.boxContent && (
        <div className={paperStyles.box}>
          <div className={paperStyles.boxLabel}>〈보기〉</div>
          <span {...previewField("boxContent", "보기 및 조건", measure)}>
            <span className={paperStyles.boxParagraphs}>
              {formatBoxContent(p.boxContent)
                .split("\n")
                .map((line, i) => (
                  <span
                    key={i}
                    className={
                      /^(?:[ㄱㄴㄷㄹㅁ][.)]|[㉠-㉤])/.test(line)
                        ? paperStyles.boxStatement
                        : paperStyles.boxParagraph
                    }
                  >
                    <TypingMath text={line} />
                  </span>
                ))}
            </span>
          </span>
        </div>
      )}

      {p.tables?.map((table, ti) => (
        <table className={paperStyles.examTable} key={ti}>
          {table.caption && <caption>{table.caption}</caption>}
          <tbody>
            {table.rows.map((row, ri) => (
              <tr key={ri}>
                {row.map((cell, ci) => (
                  <td
                    key={ci}
                    {...previewField(`table:${ti}:${ri}:${ci}`, `표 ${ti + 1} ${ri + 1}행 ${ci + 1}열`, measure)}
                  >
                    <TypingMath text={formatTableCell(cell)} />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      ))}

      {p.figure && (
        <img
          {...previewField("figure", `문항 ${p.number} 그림`, measure)}
          className={paperStyles.figure}
          src={p.figure}
          alt={`${p.number}번 문항 그림`}
        />
      )}

      <Choices
        choices={p.choices}
        choiceLayout={p.choiceLayout}
        choiceFigures={p.choiceFigures}
        measure={measure}
      />
    </section>
  );
}

function cleanDocument(doc: ExamDocument): ExamDocument {
  return {
    ...doc,
    problems: normalizeProblems(doc.problems).map((p, i) => ({
      ...p,
      id: doc.problems[i]?.id || p.id,
      figure: doc.problems[i]?.figure,
      sourcePage: doc.problems[i]?.sourcePage,
    })),
  };
}

const createEmptyDoc = (): ExamDocument => ({ title: "", perPage: 4, problems: [] });

export default function TypingStudioWorkspace() {
  const { state, addProblemsDirect } = useUnidesk();
  const { syncPointsBalance } = useAuth();
  const brandLabel = state.settings.academyName || "UNIDESK";

  const [doc, setDoc] = useState<ExamDocument>(createEmptyDoc);
  const [sourceYear, setSourceYear] = useState("");
  const [sourceSchool, setSourceSchool] = useState("");
  const [previewEdit, setPreviewEdit] = useState<{
    id: string;
    field: string;
    label: string;
    value: string;
    image: boolean;
    problemContext?: string;
  } | null>(null);
  const [sources, setSources] = useState<SourcePage[]>([]);
  const [sourceId, setSourceId] = useState("");
  const [tab, setTab] = useState<"source" | "edit">("source");
  const [busy, setBusy] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [figureBackup, setFigureBackup] = useState<
    Record<string, { figure?: string; choiceFigures?: ExamProblem["choiceFigures"] }> | null
  >(null);
  const [batchModalOpen, setBatchModalOpen] = useState(false);
  const [batchMethod, setBatchMethod] = useState<"local" | "svg" | "nanobanana">("local");
  const [batchRemoveColorMarks, setBatchRemoveColorMarks] = useState(true);
  const [batchCleanStrength, setBatchCleanStrength] = useState(50);
  const [batchNanoMode, setBatchNanoMode] = useState<"clean" | "redraw">("clean");
  const [batchInstruction, setBatchInstruction] = useState("");
  const [savedDocs, setSavedDocs] = useState<SavedTypingDoc[]>([]);
  const [activeDocId, setActiveDocId] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);
  const [draftReady, setDraftReady] = useState(false);

  const measurement = useRef<HTMLDivElement>(null);
  const [heights, setHeights] = useState<Record<string, number>>({});
  const preview = useRef<HTMLDivElement>(null);
  const stop = useRef(false);
  const mounted = useRef(true);

  const currentSource = sources.find(s => s.id === sourceId) ?? sources[0];
  const totalFigures = doc.problems.reduce(
    (sum, p) => sum + (p.figure ? 1 : 0) + (p.choiceFigures?.filter(f => Boolean(f.figure)).length ?? 0),
    0
  );

  function change(fn: (current: ExamDocument) => ExamDocument) {
    setDoc(fn);
    setDirty(true);
    setError("");
  }

  function update(id: string, patch: Partial<ExamProblem>) {
    change(d => ({ ...d, problems: d.problems.map(p => (p.id === id ? { ...p, ...patch } : p)) }));
  }

  function openPreviewEdit(target: HTMLElement) {
    if (busy) return;
    const node = target.closest<HTMLElement>("[data-preview-field]");
    const id = node?.closest<HTMLElement>("[data-problem-id]")?.dataset.problemId;
    const problem = doc.problems.find(p => p.id === id);
    const field = node?.dataset.previewField;
    if (!problem || !field) return;
    const [kind, a, b, c] = field.split(":");
    const value =
      kind === "sourceYear" || kind === "sourceSchool" || kind === "points"
        ? problem[kind]
        : kind === "question"
          ? problem.question
          : kind === "boxContent"
            ? problem.boxContent
            : kind === "figure"
              ? problem.figure
              : kind === "choice"
                ? problem.choices[Number(a)]
                : kind === "choiceFigure"
                  ? problem.choiceFigures?.[Number(a)]?.figure
                  : problem.tables?.[Number(a)]?.rows[Number(b)]?.[Number(c)];
    setPreviewEdit({
      id: problem.id,
      field,
      label: node!.dataset.previewLabel ?? "내용",
      value: value ?? "",
      image: kind === "figure" || kind === "choiceFigure",
      problemContext: [problem.question, problem.boxContent].filter(Boolean).join("\n"),
    });
  }

  function savePreviewEdit(value: string) {
    if (!previewEdit) return;
    const problem = doc.problems.find(p => p.id === previewEdit.id);
    if (problem) {
      const [kind, a, b, c] = previewEdit.field.split(":");
      if (kind === "question" || kind === "boxContent") {
        update(problem.id, { [kind]: value });
      } else if (kind === "sourceYear" || kind === "sourceSchool" || kind === "points") {
        update(problem.id, {
          [kind]: value.trim().slice(0, kind === "sourceSchool" ? 80 : kind === "sourceYear" ? 20 : 30),
        });
      } else if (kind === "figure") {
        update(
          problem.id,
          value ? { figure: value } : { figure: undefined, figureBox: undefined, figureSourceId: undefined }
        );
      } else if (kind === "choice") {
        update(problem.id, {
          choices: problem.choices.map((choice, i) => (i === Number(a) ? value : choice)),
        });
      } else if (kind === "choiceFigure") {
        update(problem.id, {
          choiceFigures: problem.choiceFigures?.map((figure, i) =>
            i === Number(a) ? (value ? { ...figure, figure: value } : {}) : figure
          ),
        });
      } else if (kind === "table") {
        update(problem.id, {
          tables: problem.tables?.map((table, ti) =>
            ti === Number(a)
              ? {
                  ...table,
                  rows: table.rows.map((row, ri) =>
                    ri === Number(b) ? row.map((cell, ci) => (ci === Number(c) ? value.slice(0, 2000) : cell)) : row
                  ),
                }
              : table
          ),
        });
      }
    }
    setPreviewEdit(null);
  }

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      stop.current = true;
    };
  }, []);

  useEffect(() => {
    const node = preview.current;
    if (!node) return;
    const observer = new ResizeObserver(entries => {
      const available = Math.max(280, entries[0].contentRect.width - 40);
      node.style.setProperty("--paper-scale", String(Math.min(1, available / 794)));
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    try {
      const savedRaw = localStorage.getItem(SAVED_KEY);
      if (savedRaw) {
        const parsed = JSON.parse(savedRaw) as SavedTypingDoc[];
        if (Array.isArray(parsed)) setSavedDocs(parsed);
      }
      const draftRaw = localStorage.getItem(DRAFT_KEY);
      if (draftRaw) {
        const draft = JSON.parse(draftRaw) as { doc?: ExamDocument; activeDocId?: string | null };
        if (draft.doc && Array.isArray(draft.doc.problems) && draft.doc.problems.length > 0) {
          setDoc(cleanDocument(draft.doc));
          setActiveDocId(draft.activeDocId ?? null);
          setTab("edit");
          setMessage("작성 중이던 타이핑 시험지를 복원했습니다.");
        }
      }
    } catch {
      // Ignore corrupt local draft
    }
    setDraftReady(true);
  }, []);

  useEffect(() => {
    if (!draftReady) return;
    const timeout = setTimeout(() => {
      try {
        localStorage.setItem(DRAFT_KEY, JSON.stringify({ doc, activeDocId }));
      } catch {
        setError("브라우저 임시 저장 공간이 부족합니다. JSON 내보내기로 백업해 주세요.");
      }
    }, 600);
    return () => clearTimeout(timeout);
  }, [doc, activeDocId, draftReady]);

  useEffect(() => {
    const node = measurement.current;
    if (!node) return;
    let cancelled = false;
    const measure = () => {
      if (cancelled) return;
      const next = Object.fromEntries(
        Array.from(node.children).map((child, i) => [
          doc.problems[i]?.id ?? String(i),
          Math.ceil(child.getBoundingClientRect().height),
        ])
      );
      setHeights(previous => (JSON.stringify(previous) === JSON.stringify(next) ? previous : next));
    };
    const observer = new ResizeObserver(measure);
    Array.from(node.children).forEach(child => observer.observe(child));
    measure();
    void document.fonts.ready.then(measure);
    return () => {
      cancelled = true;
      observer.disconnect();
    };
  }, [doc.problems]);

  const oversized = doc.problems.filter(p => (heights[p.id] ?? 0) > COLUMN_HEIGHT);

  function handleSaveLocal() {
    if (!doc.problems.length) return;
    const id = activeDocId || `typing-${crypto.randomUUID().slice(0, 8)}`;
    const title = doc.title.trim() || `시험지 (${doc.problems.length}문항)`;
    const entry: SavedTypingDoc = {
      id,
      title,
      updatedAt: new Date().toISOString(),
      document: { ...doc, title },
    };
    const next = [entry, ...savedDocs.filter(s => s.id !== id)].slice(0, 30);
    try {
      localStorage.setItem(SAVED_KEY, JSON.stringify(next));
      setSavedDocs(next);
      setActiveDocId(id);
      setDirty(false);
      setMessage(`'${title}' 시험지를 워크스페이스에 저장했습니다.`);
    } catch {
      setError("저장 공간이 부족합니다. 오래된 시험지를 정리하거나 JSON으로 내려받아 주세요.");
    }
  }

  function handleLoadLocal(id: string) {
    if (!id) return;
    const found = savedDocs.find(s => s.id === id);
    if (!found) return;
    if (dirty && !confirm("작성 중인 내용을 저장하지 않고 다른 시험지를 열까요?")) return;
    setDoc(cleanDocument(found.document));
    setActiveDocId(found.id);
    setSources([]);
    setFigureBackup(null);
    setDirty(false);
    setTab("edit");
    setMessage(`'${found.title}' 시험지를 불러왔습니다.`);
  }

  async function upload(files: File[]) {
    setBusy("파일을 읽는 중…");
    setError("");
    try {
      let addedPages = 0;
      let addedDocProblems = 0;
      for (const file of files) {
        if (isLegacyHwpFile(file)) {
          throw new Error(
            `${file.name}: 구형 .hwp 파일은 한글에서 [다른 이름으로 저장 → .hwpx 또는 .pdf]로 변환해 올려 주세요.`
          );
        }
        if (isHwpxFile(file) || isDocxFile(file)) {
          const parsed = isHwpxFile(file) ? await parseHwpxFile(file) : await parseDocxFile(file);
          const imported = extractExamProblemsFromDocument(parsed);
          if (!imported.length) {
            throw new Error(`${file.name}: 문서에서 문항 텍스트를 찾지 못했습니다.`);
          }
          change(d => ({
            ...d,
            title: d.title || file.name.replace(/\.(hwpx|docx)$/i, ""),
            problems: [
              ...d.problems,
              ...imported.map((p, idx) => ({
                ...p,
                number: p.number || String(d.problems.length + idx + 1),
              })),
            ],
          }));
          addedDocProblems += imported.length;
          continue;
        }
        const pages = await readSource(file);
        if (sources.length + addedPages + pages.length > 30) {
          throw new Error("한 번에 최대 30페이지까지 올릴 수 있습니다.");
        }
        addedPages += pages.length;
        setSources(prev => [...prev, ...pages]);
        setSourceId(pages[0]?.id ?? "");
      }
      if (addedDocProblems > 0 && addedPages === 0) {
        setTab("edit");
        setMessage(`한글/워드 문서에서 ${addedDocProblems}문항을 0토큰으로 바로 불러왔습니다. 수식과 선지를 확인해 주세요.`);
      } else if (addedDocProblems > 0) {
        setTab("source");
        setMessage(`문서 ${addedDocProblems}문항 불러오기 완료 · 나머지 이미지/PDF ${addedPages}쪽은 ‘선택 페이지 OCR 인식’을 눌러 주세요.`);
      } else {
        setTab("source");
        setMessage("인식할 페이지를 선택하고 ‘선택 페이지 OCR 인식’을 눌러 주세요.");
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "파일을 읽지 못했습니다.");
    } finally {
      setBusy("");
    }
  }

  async function extract() {
    const targets = sources.filter(s => s.selected && s.status !== "done");
    if (!targets.length) {
      setError("인식할 페이지를 선택해 주세요. 완료한 페이지는 중복 인식하지 않습니다.");
      return;
    }
    setError("");
    stop.current = false;
    try {
      for (let i = 0; i < targets.length; i++) {
        if (stop.current || !mounted.current) break;
        const source = targets[i];
        setBusy(`${i + 1}/${targets.length} 페이지 OCR 인식 중…`);
        setSourceId(source.id);
        try {
          const response = await authFetch("/api/typing/extract", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ image: source.image.split(",")[1], mimeType: "image/jpeg" }),
            signal: AbortSignal.timeout(65_000),
          });
          const result = await response.json().catch(() => null);
          if (!response.ok) {
            throw new Error(
              result?.error
                ? `${result.error}${result.code ? ` [${result.code}]` : ""}`
                : `OCR 응답 오류 (HTTP ${response.status})`
            );
          }
          if (!result) throw new Error("OCR 응답을 읽지 못했습니다.");
          const pageNumber = sources.findIndex(s => s.id === source.id) + 1;
          const problems = normalizeProblems(result.problems, pageNumber);
          for (const problem of problems) {
            for (const figure of problem.choiceFigures ?? []) {
              if (!figure.figureBox) continue;
              figure.figureBox = paddedFigureBox(figure.figureBox);
              try {
                figure.figure = await cropFigure(source.image, figure.figureBox);
                figure.figureSourceId = source.id;
              } catch {
                problem.review = [problem.review, "선지 그림 자르기 실패 — 직접 영역을 선택해 주세요."]
                  .filter(Boolean)
                  .join(" / ");
              }
            }
            if (!problem.figureBox) continue;
            problem.figureBox = paddedFigureBox(problem.figureBox);
            try {
              problem.figure = await cropFigure(source.image, problem.figureBox);
              problem.figureSourceId = source.id;
            } catch {
              problem.review = [problem.review, "그림 자동 자르기 실패 — 원본에서 영역을 직접 선택해 주세요."]
                .filter(Boolean)
                .join(" / ");
            }
          }
          if (!problems.length) throw new Error("인식된 문항이 없습니다.");
          if (!mounted.current) break;
          change(d => ({ ...d, problems: [...d.problems, ...problems] }));
          setSources(prev =>
            prev.map(s => (s.id === source.id ? { ...s, status: "done", selected: false, error: undefined } : s))
          );
        } catch (e) {
          const reason = e instanceof Error ? e.message : "인식 실패";
          setSources(prev => prev.map(s => (s.id === source.id ? { ...s, status: "error", error: reason } : s)));
          setError(`${source.name}: ${reason}`);
        }
      }
      setTab("edit");
      setMessage("인식 결과를 원본과 대조해 주세요. 미리보기에서 각 항목을 클릭해 바로 수정할 수 있습니다.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "인식에 실패했습니다.");
    } finally {
      if (mounted.current) setBusy("");
    }
  }

  function collectFigureTargets() {
    const targets: Array<{
      problemId: string;
      problemNumber: string;
      choiceIndex?: number;
      image: string;
      context: string;
      label: string;
    }> = [];
    for (const p of doc.problems) {
      if (p.figure) {
        targets.push({
          problemId: p.id,
          problemNumber: p.number,
          image: p.figure,
          context: [p.question, p.boxContent].filter(Boolean).join("\n"),
          label: `${p.number}번 그림`,
        });
      }
      p.choiceFigures?.forEach((cf, idx) => {
        if (cf.figure) {
          targets.push({
            problemId: p.id,
            problemNumber: p.number,
            choiceIndex: idx,
            image: cf.figure,
            context: [p.question, p.choices[idx]].filter(Boolean).join("\n"),
            label: `${p.number}번 ${choiceLabels[idx] ?? idx + 1} 그림`,
          });
        }
      });
    }
    return targets;
  }

  function snapshotFigures() {
    const snap: Record<string, { figure?: string; choiceFigures?: ExamProblem["choiceFigures"] }> = {};
    for (const p of doc.problems) {
      snap[p.id] = {
        figure: p.figure,
        choiceFigures: p.choiceFigures ? p.choiceFigures.map(cf => ({ ...cf })) : undefined,
      };
    }
    setFigureBackup(snap);
  }

  function revertBatchFigures() {
    if (!figureBackup) return;
    change(d => ({
      ...d,
      problems: d.problems.map(p => {
        const prev = figureBackup[p.id];
        return prev ? { ...p, figure: prev.figure, choiceFigures: prev.choiceFigures } : p;
      }),
    }));
    setFigureBackup(null);
    setMessage("일괄 보정 이전 원본 그림으로 되돌렸습니다.");
  }

  function applyFigureResult(problemId: string, choiceIndex: number | undefined, nextImage: string) {
    change(d => ({
      ...d,
      problems: d.problems.map(p => {
        if (p.id !== problemId) return p;
        if (choiceIndex === undefined) {
          return { ...p, figure: nextImage };
        }
        return {
          ...p,
          choiceFigures: p.choiceFigures?.map((cf, idx) =>
            idx === choiceIndex ? { ...cf, figure: nextImage } : cf
          ),
        };
      }),
    }));
  }

  async function batchCleanAllFigures(options?: { removeColorMarks?: boolean; strength?: number }) {
    const targets = collectFigureTargets();
    if (!targets.length) {
      setError("정리할 그림이 없습니다.");
      return;
    }
    const removeColorMarks = options?.removeColorMarks ?? batchRemoveColorMarks;
    const strength = options?.strength ?? batchCleanStrength;
    snapshotFigures();
    setError("");
    setMessage("");
    let okCount = 0;
    let failCount = 0;
    try {
      for (let i = 0; i < targets.length; i++) {
        if (!mounted.current) break;
        const item = targets[i];
        setBusy(`${i + 1}/${targets.length} 로컬 그림 정리 진행 중… (${item.label})`);
        try {
          const cleaned = await cleanFigureCanvas(item.image, { removeColorMarks, strength });
          if (!mounted.current) break;
          applyFigureResult(item.problemId, item.choiceIndex, cleaned);
          okCount++;
        } catch {
          failCount++;
        }
      }
      if (mounted.current) {
        setMessage(
          `총 ${okCount}개 그림을 로컬 즉시 정리했습니다 (0P${removeColorMarks ? " · 채점펜 제거" : ""}).${
            failCount ? ` (${failCount}개는 원본 유지)` : ""
          } 마음에 들지 않으면 '보정 되돌리기'로 복구할 수 있습니다.`
        );
      }
    } finally {
      if (mounted.current) setBusy("");
    }
  }

  async function batchEnhanceAllFigures(mode: "svg" | "clean" | "redraw", instruction?: string) {
    const targets = collectFigureTargets();
    if (!targets.length) {
      setError("AI로 보정할 그림이 없습니다.");
      return;
    }
    const cleanInstruction = (instruction ?? batchInstruction).trim();
    const modeLabel =
      mode === "svg"
        ? "AI 벡터(SVG) 재작도"
        : mode === "redraw"
          ? "나노바나나 AI 새로 그리기"
          : "나노바나나 깔끔 복원";
    snapshotFigures();
    setError("");
    setMessage("");
    stop.current = false;
    let okCount = 0;
    let failCount = 0;
    let stoppedEarly = false;
    let fatalError = "";
    try {
      for (let i = 0; i < targets.length; i++) {
        if (stop.current || !mounted.current) {
          stoppedEarly = true;
          break;
        }
        const item = targets[i];
        setBusy(`${i + 1}/${targets.length} ${modeLabel} 진행 중… (${item.label})`);
        try {
          const endpoint = mode === "svg" ? "/api/typing/enhance-figure?mode=svg" : "/api/typing/enhance-figure";
          const res = await authFetch(endpoint, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              image: item.image,
              mode,
              instruction: cleanInstruction || undefined,
              problemContext: item.context || undefined,
            }),
            signal: AbortSignal.timeout(65_000),
          });
          const data = (await res.json().catch(() => ({}))) as {
            image?: string;
            svg?: string;
            pointsBalance?: number;
            error?: string;
          };
          if (typeof data.pointsBalance === "number") {
            syncPointsBalance(data.pointsBalance);
          }
          if (!res.ok || (mode === "svg" ? !data.svg : !data.image)) {
            const errMsg = data.error || `HTTP ${res.status}`;
            if (res.status === 401 || res.status === 402 || res.status === 403 || res.status === 503) {
              fatalError = errMsg;
              break;
            }
            failCount++;
            continue;
          }
          const finalPng =
            mode === "svg" ? await svgToHighResPng(data.svg!, 3) : await ensurePngDataUrl(data.image!);
          if (!mounted.current) break;
          applyFigureResult(item.problemId, item.choiceIndex, finalPng);
          okCount++;
        } catch {
          failCount++;
        }
      }
      if (mounted.current) {
        if (fatalError) {
          setError(`${fatalError}${okCount ? ` (이전 ${okCount}개 그림은 반영됨)` : ""}`);
        } else {
          const suffix = [
            failCount ? `${failCount}개 실패·원본 유지` : "",
            stoppedEarly ? "중간 중지됨" : "",
          ]
            .filter(Boolean)
            .join(", ");
          setMessage(
            `${modeLabel} 완료: ${okCount}/${targets.length}개 그림 반영.${suffix ? ` (${suffix})` : ""} 기호·수치를 확인해 주세요.`
          );
        }
      }
    } finally {
      if (mounted.current) setBusy("");
    }
  }

  function runSelectedBatchMethod() {
    setBatchModalOpen(false);
    if (batchMethod === "local") {
      void batchCleanAllFigures({ removeColorMarks: batchRemoveColorMarks, strength: batchCleanStrength });
    } else if (batchMethod === "svg") {
      void batchEnhanceAllFigures("svg", batchInstruction);
    } else {
      void batchEnhanceAllFigures(batchNanoMode, batchInstruction);
    }
  }

  function appendBatchPromptPreset(preset: string) {
    setBatchInstruction(prev => {
      const trimmed = prev.trim();
      if (!trimmed) return preset;
      if (trimmed.includes(preset)) return trimmed;
      return `${trimmed}, ${preset}`;
    });
  }

  async function exportFile(format: "docx" | "hwpx" | "json") {
    if (!doc.problems.length) return;
    if (format !== "json" && oversized.length) {
      setError("한 단보다 긴 문항이 있습니다. 본문이나 그림 크기를 줄인 후 다운로드해 주세요.");
      return;
    }
    setBusy(`${format.toUpperCase()} 파일 생성 중…`);
    setError("");
    try {
      const choiceColumns = Object.fromEntries(
        Array.from(preview.current?.querySelectorAll<HTMLElement>("[data-problem]") ?? []).map(node => {
          const choices = node.querySelector<HTMLElement>(`.${paperStyles.choices}`);
          return [
            node.getAttribute("data-problem-id") ?? "",
            Number(choices?.style.gridTemplateColumns.match(/repeat\((\d+)/)?.[1] ?? 1),
          ];
        })
      );
      let blob: Blob;
      const prepared = format === "json" ? { document: doc, warnings: [] } : prepareExportDocument(doc, format);
      if (format === "json") {
        blob = new Blob([JSON.stringify(doc, null, 2)], { type: "application/json" });
      } else if (format === "docx") {
        blob = await buildDocx({ ...prepared.document, brandLabel, choiceColumns, problemHeights: heights });
      } else {
        const response = await fetch("/typing/blank.hwpx");
        if (!response.ok) throw new Error("한글 문서 양식(blank.hwpx)을 불러오지 못했습니다.");
        blob = await buildHwpx(
          { ...prepared.document, brandLabel, choiceColumns, problemHeights: heights },
          await response.arrayBuffer()
        );
      }
      downloadBlob(blob, `${doc.title.trim() || "UNIDESK_시험지"}.${format}`);
      setMessage(`${format.toUpperCase()} 편집본을 내려받았습니다.`);
      if (prepared.warnings.length) {
        setError(
          `문항 ${prepared.warnings.join(", ")}: 변환할 수 없는 수식은 파일에 편집 가능한 원문으로 보존했습니다.`
        );
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "내보내기에 실패했습니다.");
    } finally {
      setBusy("");
    }
  }

  async function importJson(file: File) {
    setBusy("편집본 여는 중…");
    setError("");
    try {
      if (file.size > 20 * 1024 * 1024) throw new Error("편집본은 20MB 이하로 선택해 주세요.");
      const data = JSON.parse(await file.text());
      const problems = normalizeProblems(data.problems).map((p, i) => ({
        ...p,
        figure: /^data:image\/(png|jpeg);base64,[A-Za-z0-9+/=]+$/.test(data.problems[i]?.figure ?? "")
          ? data.problems[i].figure
          : undefined,
      }));
      if (dirty && !confirm("작성 중인 내용을 편집본으로 바꿀까요?")) return;
      setActiveDocId(null);
      setFigureBackup(null);
      change(() => ({
        title: typeof data.title === "string" ? data.title.slice(0, 150) : "",
        perPage: [2, 4, 6].includes(data.perPage) ? data.perPage : 4,
        problems,
      }));
      setSources([]);
      setTab("edit");
      setMessage("JSON 편집본을 불러왔습니다.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "올바른 편집본 JSON을 선택해 주세요.");
    } finally {
      setBusy("");
    }
  }

  async function printPaper() {
    await document.fonts.ready;
    if (oversized.length) {
      setError("한 단보다 긴 문항이 있습니다. 본문이나 그림 크기를 줄여 주세요.");
      return;
    }
    if (preview.current?.querySelector("[data-problem] mark")) {
      setError("수식 문법을 먼저 확인해 주세요. 강조 표시된 수식을 수정한 뒤 PDF를 저장할 수 있습니다.");
      return;
    }
    if (
      preview.current &&
      Array.from(preview.current.querySelectorAll("[data-problem]")).some(
        el => el.scrollHeight > el.clientHeight + 2
      )
    ) {
      setError("문항이 풀이 공간을 넘습니다. 페이지당 문항 수를 줄인 뒤 인쇄해 주세요.");
      return;
    }
    window.print();
  }

  function move(index: number, direction: number) {
    change(d => {
      const next = [...d.problems];
      const other = index + direction;
      if (other >= 0 && other < next.length) {
        [next[index], next[other]] = [next[other], next[index]];
      }
      return { ...d, problems: next };
    });
  }

  function importFromArchive() {
    if (!state.problems.length) {
      setError("문항 보관함에 가져올 문항이 없습니다.");
      return;
    }
    if (doc.problems.length && !confirm(`현재 타이핑 문항 뒤에 보관함 ${state.problems.length}문항을 추가할까요?`)) {
      return;
    }
    const mapped = normalizeProblems(
      state.problems.map((p, idx) => ({
        number: String(doc.problems.length + idx + 1),
        points: p.points || "",
        question: p.question,
        boxContent: p.boxContent || "",
        choices: p.choices || [],
        boxLayout: p.boxContent ? "box" : "none",
      }))
    );
    change(d => ({
      ...d,
      title: d.title || state.examPaperStyle.title || "",
      problems: [...d.problems, ...mapped],
    }));
    setTab("edit");
    setMessage(`문항 보관함의 ${mapped.length}문항을 타이핑 시험지로 가져왔습니다.`);
  }

  function saveToArchive(p: ExamProblem) {
    const newItem: Omit<MathProblemItem, "id" | "createdAt"> = {
      title: `${doc.title.trim() || "타이핑 문항"} #${p.number}`,
      grade: 1,
      subject: "공통수학1",
      unit: p.sourceSchool || "타이핑 추출",
      difficulty: "상",
      points: p.points || "4점",
      sourceKind: "original",
      sourceLabel: [p.sourceYear, p.sourceSchool].filter(Boolean).join(" ") || "시험지 타이핑",
      question: p.question,
      boxContent: p.boxContent || "",
      choices: p.choices,
      answer: "확인 필요",
      solution: "타이핑 스튜디오에서 보관함으로 저장된 문항입니다.",
      verificationStatus: "manual_checked",
    };
    addProblemsDirect([newItem]);
    setMessage(`${p.number}번 문항을 UNIDESK 문항 보관함에 저장했습니다.`);
  }

  async function generateTwinForProblem(p: ExamProblem) {
    if (busy) return;
    setBusy(`문항 ${p.number}번 1:1 쌍둥이 변형 출제 중…`);
    setError("");
    try {
      const boxPart = p.boxContent ? `\n[보기]\n${p.boxContent}` : "";
      const choicePart = p.choices.length
        ? `\n[선지]\n${p.choices.map((c, i) => `${choiceLabels[i]} ${c}`).join(" / ")}`
        : "";
      const res = await authFetch("/api/problems/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prompt: `다음 문항의 구조와 난이도를 유지하되 계수·조건을 새롭게 바꾼 1:1 쌍둥이 변형 1문항을 출제해 주세요.\n${p.question}${boxPart}${choicePart}`,
          grade: 1,
          difficulty: "상",
          count: 1,
          transformKind: "twin",
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        problems?: Omit<MathProblemItem, "id" | "createdAt">[];
        error?: string;
      };
      if (!res.ok) throw new Error(data.error || `요청이 거부되었습니다 (HTTP ${res.status})`);
      const generated = data.problems?.[0];
      if (!generated) throw new Error("쌍둥이 변형 문항을 생성하지 못했습니다.");
      const nextNumber = String(doc.problems.length + 1);
      const twin = normalizeProblems([
        {
          number: nextNumber,
          points: generated.points || p.points || "4점",
          question: generated.question,
          boxContent: generated.boxContent || "",
          choices: generated.choices || [],
          boxLayout: generated.boxContent ? "box" : "none",
        },
      ])[0];
      change(d => ({ ...d, problems: [...d.problems, twin] }));
      addProblemsDirect([generated]);
      setMessage(`문항 ${p.number}번의 쌍둥이 변형을 ${nextNumber}번으로 추가하고 보관함에도 저장했습니다.`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "쌍둥이 변형 생성 중 오류가 발생했습니다.");
    } finally {
      setBusy("");
    }
  }

  return (
    <div className="space-y-5">
      {/* Top Action Strip */}
      <div className="no-print flex flex-wrap items-center justify-between gap-3 border border-[#E8E8E8] bg-white px-5 py-3.5">
        <div className="space-y-0.5">
          <div className="font-mono-tabular text-[10px] font-semibold text-black">
            EXAM TYPING STUDIO · PDF / IMAGE OCR → EDITABLE DOCX &amp; HWPX
          </div>
          <p className="text-[11px] text-[#757575]">
            PDF·이미지 문항을 수식(LaTeX)과 표·그림까지 구조화해 Word(OMML)·한글(HWPX)·PDF로 바로 출력합니다.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <button
            type="button"
            disabled={!!busy || !doc.problems.length}
            onClick={handleSaveLocal}
            className="inline-flex items-center gap-1.5 border border-[#D1D1D1] bg-white px-3 py-1.5 text-xs text-black transition-colors hover:border-black disabled:opacity-40"
          >
            <Save size={13} /> 저장
          </button>
          <button
            type="button"
            disabled={!!busy || !doc.problems.length}
            onClick={() => void exportFile("docx")}
            className="inline-flex items-center gap-1.5 border border-[#D1D1D1] bg-white px-3 py-1.5 text-xs text-black transition-colors hover:border-black disabled:opacity-40"
          >
            <FileDown size={13} /> Word (.docx)
          </button>
          <button
            type="button"
            disabled={!!busy || !doc.problems.length}
            onClick={() => void exportFile("hwpx")}
            className="inline-flex items-center gap-1.5 border border-[#D1D1D1] bg-white px-3 py-1.5 text-xs text-black transition-colors hover:border-accent hover:text-accent disabled:opacity-40"
          >
            <FileDown size={13} /> 한글 (.hwpx)
          </button>
          <button
            type="button"
            disabled={!!busy || !doc.problems.length}
            onClick={() => void printPaper()}
            className="inline-flex items-center gap-1.5 bg-black px-3.5 py-1.5 font-medium text-white transition-colors hover:bg-accent-hover hover:text-accent-hover-fg disabled:opacity-40"
          >
            <Printer size={13} /> PDF / 인쇄
          </button>
        </div>
      </div>

      {/* Live Status / Error Bar */}
      {(busy || error || message) && (
        <div
          aria-live="polite"
          className={`no-print flex flex-wrap items-center justify-between gap-2 border-l-2 px-4 py-2.5 text-xs ${
            error
              ? "border-[#B91C1C] bg-[#FEF2F2] text-[#991B1B]"
              : "border-accent bg-[#FAFAFA] text-black"
          }`}
        >
          <div className="flex items-center gap-2 font-mono-tabular text-[11px]">
            {busy && <Loader2 size={13} className="animate-spin text-accent" />}
            <span>{busy || error || message}</span>
          </div>
          {(busy.includes("인식 중") || busy.includes("진행 중")) && (
            <button
              type="button"
              onClick={() => {
                stop.current = true;
              }}
              className="font-mono-tabular text-[11px] font-semibold text-accent underline underline-offset-4"
            >
              {busy.includes("인식 중") ? "현재 페이지 후 중지" : "현재 그림 후 중지"}
            </button>
          )}
        </div>
      )}

      {/* Main Split Workspace */}
      <div className="grid items-start gap-5 xl:grid-cols-[380px_minmax(0,1fr)]">
        {/* LEFT PANEL: Source OCR & Problem Editor */}
        <aside className="no-print border border-[#E8E8E8] bg-white xl:sticky xl:top-4">
          <div className="grid grid-cols-2 border-b border-[#E8E8E8] bg-[#FAFAFA] font-mono-tabular text-[11px]">
            <button
              type="button"
              aria-pressed={tab === "source"}
              onClick={() => setTab("source")}
              className={`flex items-center justify-center gap-1.5 py-3 transition-colors ${
                tab === "source"
                  ? "border-b-2 border-accent bg-white font-semibold text-black"
                  : "text-[#757575] hover:text-black"
              }`}
            >
              <Upload size={13} /> 01 원본 업로드
            </button>
            <button
              type="button"
              aria-pressed={tab === "edit"}
              onClick={() => setTab("edit")}
              className={`flex items-center justify-center gap-1.5 py-3 transition-colors ${
                tab === "edit"
                  ? "border-b-2 border-accent bg-white font-semibold text-black"
                  : "text-[#757575] hover:text-black"
              }`}
            >
              <ScanText size={13} /> 02 문항 편집 ({doc.problems.length})
            </button>
          </div>

          <fieldset disabled={!!busy} className="max-h-[calc(100vh-210px)] space-y-4 overflow-y-auto p-5">
            {tab === "source" ? (
              <>
                <label className="relative flex cursor-pointer flex-col items-center justify-center gap-2 border border-dashed border-[#A9A9A9] bg-[#FAFAFA] px-4 py-7 text-center transition-colors hover:border-accent hover:bg-white">
                  <Upload size={22} className="text-accent" />
                  <strong className="text-xs font-semibold text-black">시험지 파일 올리기</strong>
                  <span className="font-mono-tabular text-[10px] text-[#757575]">
                    PDF · HWPX · DOCX · JPG · PNG · WebP · HEIC
                  </span>
                  <input
                    type="file"
                    accept="application/pdf,.hwpx,.docx,.heic,.heif,image/png,image/jpeg,image/webp,image/heic,image/heif"
                    multiple
                    className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
                    onChange={e => {
                      void upload(Array.from(e.target.files ?? []));
                      e.target.value = "";
                    }}
                  />
                </label>

                {sources.length > 0 && (
                  <div className="space-y-3">
                    <div className="flex items-center justify-between border-b border-[#E8E8E8] pb-2 text-[11px]">
                      <strong className="font-mono-tabular text-black">{sources.length} PAGES</strong>
                      <div className="flex items-center gap-3 text-[#757575]">
                        <button
                          type="button"
                          onClick={() => setSources(prev => prev.map(s => ({ ...s, selected: s.status !== "done" })))}
                          className="underline underline-offset-2 hover:text-black"
                        >
                          미인식 모두 선택
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setSources([]);
                            setSourceId("");
                          }}
                          className="underline underline-offset-2 hover:text-black"
                        >
                          비우기
                        </button>
                      </div>
                    </div>

                    <div className="max-h-44 space-y-1 overflow-y-auto">
                      {sources.map((s, i) => (
                        <div key={s.id} className="flex items-center gap-2">
                          <input
                            type="checkbox"
                            aria-label={`${s.name} 인식 선택`}
                            checked={s.selected}
                            disabled={s.status === "done"}
                            onChange={e =>
                              setSources(prev =>
                                prev.map(p => (p.id === s.id ? { ...p, selected: e.target.checked } : p))
                              )
                            }
                            className="accent-accent"
                          />
                          <button
                            type="button"
                            onClick={() => setSourceId(s.id)}
                            className={`flex-1 border px-2.5 py-1.5 text-left text-[11px] transition-colors ${
                              s.id === currentSource?.id
                                ? "border-accent bg-[#FAFAFA] font-medium text-black"
                                : "border-transparent hover:bg-[#FAFAFA] text-[#555555]"
                            }`}
                          >
                            <div className="truncate">
                              {i + 1}. {s.name}
                            </div>
                            <div
                              className={`mt-0.5 font-mono-tabular text-[10px] ${
                                s.status === "done"
                                  ? "text-accent"
                                  : s.status === "error"
                                    ? "text-[#B91C1C]"
                                    : "text-[#A9A9A9]"
                              }`}
                            >
                              {s.status === "done" ? "DONE" : s.status === "error" ? s.error : "READY"}
                            </div>
                          </button>
                        </div>
                      ))}
                    </div>

                    <button
                      type="button"
                      onClick={() => void extract()}
                      className="flex w-full items-center justify-center gap-2 bg-black py-2.5 font-mono-tabular text-[11px] font-medium text-white transition-colors hover:bg-accent-hover hover:text-accent-hover-fg"
                    >
                      <ScanText size={14} /> 선택 페이지 OCR 인식
                    </button>

                    {currentSource && (
                      <a
                        href={currentSource.image}
                        target="_blank"
                        rel="noreferrer"
                        title="원본 크게 보기"
                        className="block border border-[#E8E8E8] bg-[#FAFAFA] p-1"
                      >
                        <img
                          src={currentSource.image}
                          alt={currentSource.name}
                          className="max-h-72 w-full object-contain"
                        />
                      </a>
                    )}
                  </div>
                )}

                <div className="space-y-2 border-t border-[#E8E8E8] pt-4">
                  <button
                    type="button"
                    onClick={() => {
                      if (doc.problems.length && !confirm("현재 문항 뒤에 예시 4문항을 추가할까요?")) return;
                      change(d => ({
                        ...d,
                        problems: [...d.problems, ...sampleProblems.map(p => ({ ...p, id: crypto.randomUUID() }))],
                      }));
                      setTab("edit");
                      setMessage("예시 시험지 4문항을 추가했습니다.");
                    }}
                    className="flex w-full items-center justify-between border border-[#E8E8E8] bg-white px-3.5 py-2.5 text-xs text-black transition-colors hover:border-black"
                  >
                    <span>예시 시험지 4문항으로 시작</span>
                    <span className="font-mono-tabular text-[10px] text-accent">SAMPLE →</span>
                  </button>

                  {state.problems.length > 0 && (
                    <button
                      type="button"
                      onClick={importFromArchive}
                      className="flex w-full items-center justify-between border border-[#E8E8E8] bg-[#FAFAFA] px-3.5 py-2.5 text-xs text-black transition-colors hover:border-accent"
                    >
                      <span>문항 보관함 ({state.problems.length}문항) 불러오기</span>
                      <span className="font-mono-tabular text-[10px] text-accent">IMPORT →</span>
                    </button>
                  )}
                </div>
              </>
            ) : (
              <>
                {/* Edit Toolbar */}
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      change(d => ({
                        ...d,
                        problems: [
                          ...d.problems,
                          {
                            id: crypto.randomUUID(),
                            number: String(d.problems.length + 1),
                            points: "",
                            question: "문제 내용을 입력하세요.",
                            boxContent: "",
                            choices: [],
                          },
                        ],
                      }))
                    }
                    className="inline-flex items-center gap-1 bg-black px-3 py-1.5 font-mono-tabular text-[11px] text-white transition-colors hover:bg-accent-hover hover:text-accent-hover-fg"
                  >
                    <Plus size={12} /> 문항 추가
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      change(d => ({
                        ...d,
                        problems: d.problems.map((p, i) => ({ ...p, number: String(i + 1) })),
                      }))
                    }
                    className="border border-[#D1D1D1] bg-white px-2.5 py-1.5 text-[11px] text-black transition-colors hover:border-black"
                  >
                    번호 정리
                  </button>
                </div>

                <p className="text-[11px] leading-relaxed text-[#757575]">
                  수식은 <code className="bg-[#F5F5F5] px-1">$x^2$</code>, 독립 수식은{" "}
                  <code className="bg-[#F5F5F5] px-1">$$...$$</code>로 입력하세요. 노란색 강조는 문법 확인이 필요한
                  수식입니다.
                </p>

                {/* Bulk Source Metadata */}
                <section className="space-y-2.5 border border-[#E8E8E8] bg-[#FAFAFA] p-3.5">
                  <div className="font-mono-tabular text-[10px] font-semibold text-black">BULK SOURCE METADATA</div>
                  <div className="grid grid-cols-2 gap-3">
                    <label className="block">
                      <span className="font-mono-tabular text-[10px] text-[#A9A9A9]">YEAR</span>
                      <input
                        value={sourceYear}
                        maxLength={20}
                        placeholder="2026"
                        onChange={e => setSourceYear(e.target.value)}
                        className="mt-0.5 w-full border-b border-[#D1D1D1] bg-transparent py-1 text-xs text-black focus:border-black focus:outline-none"
                      />
                    </label>
                    <label className="block">
                      <span className="font-mono-tabular text-[10px] text-[#A9A9A9]">SCHOOL</span>
                      <input
                        value={sourceSchool}
                        maxLength={80}
                        placeholder="예: 세화고 1학년"
                        onChange={e => setSourceSchool(e.target.value)}
                        className="mt-0.5 w-full border-b border-[#D1D1D1] bg-transparent py-1 text-xs text-black focus:border-black focus:outline-none"
                      />
                    </label>
                  </div>
                  <button
                    type="button"
                    disabled={!doc.problems.length}
                    onClick={() => {
                      if (
                        doc.problems.some(p => p.sourceYear || p.sourceSchool) &&
                        !confirm("모든 문항의 연도·학교명을 입력한 값으로 바꿀까요?")
                      ) {
                        return;
                      }
                      change(d => ({
                        ...d,
                        problems: d.problems.map(p => ({
                          ...p,
                          sourceYear: sourceYear.trim(),
                          sourceSchool: sourceSchool.trim(),
                        })),
                      }));
                    }}
                    className="border border-black bg-white px-3 py-1 font-mono-tabular text-[10px] text-black transition-colors hover:bg-black hover:text-white disabled:opacity-40"
                  >
                    모든 문항에 적용
                  </button>
                </section>

                {/* Bulk Figure AI Restore / Redraw */}
                {totalFigures > 0 && (
                  <section className="space-y-2.5 border border-[#E8E8E8] bg-[#FAFAFA] p-3.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono-tabular text-[10px] font-semibold text-black">
                        BULK FIGURE ENHANCE ({totalFigures}개 그림)
                      </span>
                      {figureBackup && (
                        <button
                          type="button"
                          onClick={revertBatchFigures}
                          className="inline-flex items-center gap-1 font-mono-tabular text-[10px] font-semibold text-accent underline underline-offset-4"
                        >
                          <RotateCcw size={10} /> 보정 되돌리기
                        </button>
                      )}
                    </div>
                    <p className="text-[11px] leading-relaxed text-[#757575]">
                      로컬 정리(0P) · AI 벡터 SVG(1P) · 나노바나나 AI(5P) 3가지 방식 중 선택해 전체 그림을 일괄 보정합니다.
                    </p>
                    <button
                      type="button"
                      onClick={() => setBatchModalOpen(true)}
                      className="inline-flex items-center gap-1.5 bg-black px-3 py-1.5 font-mono-tabular text-[10px] font-medium text-white transition-colors hover:bg-accent-hover hover:text-accent-hover-fg"
                    >
                      <Sparkles size={11} /> 전체 그림 일괄 보정 ({totalFigures}개 · 3가지 방식)
                    </button>
                  </section>
                )}

                {!doc.problems.length && (
                  <p className="py-6 text-center text-xs text-[#A9A9A9]">
                    원본을 인식하거나 문항을 직접 추가해 주세요.
                  </p>
                )}

                {/* Problem Cards */}
                {doc.problems.map((p, i) => (
                  <section key={p.id} className="space-y-3 border-t border-[#E8E8E8] pt-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <strong className="font-mono-tabular text-xs font-semibold text-black">
                        NO.{p.number.padStart(2, "0")}
                      </strong>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          title="이 문항의 1:1 쌍둥이 변형 문제를 출제해 추가합니다"
                          onClick={() => void generateTwinForProblem(p)}
                          className="inline-flex items-center gap-1 border border-accent/40 bg-[#FAFAFA] px-2 py-0.5 font-mono-tabular text-[10px] font-medium text-accent transition-colors hover:bg-accent-hover hover:text-accent-hover-fg"
                        >
                          <RefreshCw size={10} /> 쌍둥이
                        </button>
                        <button
                          type="button"
                          title="UNIDESK 문항 보관함에 저장"
                          onClick={() => saveToArchive(p)}
                          className="inline-flex items-center gap-1 border border-[#D1D1D1] bg-white px-2 py-0.5 font-mono-tabular text-[10px] text-[#757575] transition-colors hover:border-black hover:text-black"
                        >
                          <Archive size={10} /> 보관함
                        </button>
                        <button
                          type="button"
                          aria-label="문항 위로"
                          disabled={i === 0}
                          onClick={() => move(i, -1)}
                          className="p-1 text-[#757575] hover:text-black disabled:opacity-30"
                        >
                          <ArrowUp size={13} />
                        </button>
                        <button
                          type="button"
                          aria-label="문항 아래로"
                          disabled={i === doc.problems.length - 1}
                          onClick={() => move(i, 1)}
                          className="p-1 text-[#757575] hover:text-black disabled:opacity-30"
                        >
                          <ArrowDown size={13} />
                        </button>
                        <button
                          type="button"
                          aria-label="문항 삭제"
                          onClick={() => {
                            if (confirm(`${p.number}번 문항을 삭제할까요?`)) {
                              change(d => ({ ...d, problems: d.problems.filter(q => q.id !== p.id) }));
                            }
                          }}
                          className="p-1 text-[#A9A9A9] hover:text-[#B91C1C]"
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </div>

                    {p.review && (
                      <p className="border-l-2 border-[#D97706] bg-[#FFFBEB] px-2.5 py-1.5 text-[11px] text-[#92400E]">
                        확인 필요: {p.review}
                      </p>
                    )}

                    <div className="grid grid-cols-2 gap-3">
                      <label className="block">
                        <span className="font-mono-tabular text-[10px] text-[#A9A9A9]">NUMBER</span>
                        <input
                          value={p.number}
                          maxLength={30}
                          onChange={e => update(p.id, { number: e.target.value })}
                          className="mt-0.5 w-full border-b border-[#D1D1D1] bg-transparent py-1 font-mono-tabular text-xs text-black focus:border-black focus:outline-none"
                        />
                      </label>
                      <label className="block">
                        <span className="font-mono-tabular text-[10px] text-[#A9A9A9]">POINTS</span>
                        <input
                          value={p.points}
                          maxLength={30}
                          placeholder="3점"
                          onChange={e => update(p.id, { points: e.target.value })}
                          className="mt-0.5 w-full border-b border-[#D1D1D1] bg-transparent py-1 text-xs text-black focus:border-black focus:outline-none"
                        />
                      </label>
                    </div>

                    <label className="block">
                      <span className="font-mono-tabular text-[10px] text-[#A9A9A9]">QUESTION (LaTeX)</span>
                      <textarea
                        value={p.question}
                        rows={4}
                        onChange={e => update(p.id, { question: e.target.value })}
                        className="mt-1 w-full border border-[#E8E8E8] bg-[#FAFAFA] p-2 font-mono-tabular text-xs leading-relaxed text-black focus:border-black focus:bg-white focus:outline-none"
                      />
                    </label>

                    <label className="block">
                      <span className="font-mono-tabular text-[10px] text-[#A9A9A9]">BOX / CONDITION</span>
                      <textarea
                        value={p.boxContent}
                        rows={2}
                        onChange={e => update(p.id, { boxContent: e.target.value })}
                        className="mt-1 w-full border border-[#E8E8E8] bg-[#FAFAFA] p-2 font-mono-tabular text-xs leading-relaxed text-black focus:border-black focus:bg-white focus:outline-none"
                      />
                    </label>

                    <label className="block">
                      <span className="font-mono-tabular text-[10px] text-[#A9A9A9]">
                        CHOICES (한 줄에 하나씩, 최대 5개)
                      </span>
                      <textarea
                        value={p.choices.join("\n")}
                        rows={3}
                        onChange={e => {
                          const choices = e.target.value ? e.target.value.split("\n").slice(0, 5) : [];
                          const count = Math.max(
                            choices.length,
                            ...(p.choiceFigures ?? []).map((figure, idx) => (figure.figure ? idx + 1 : 0))
                          );
                          update(p.id, {
                            choices: Array.from({ length: count }, (_, idx) => choices[idx] ?? ""),
                          });
                        }}
                        className="mt-1 w-full border border-[#E8E8E8] bg-[#FAFAFA] p-2 font-mono-tabular text-xs leading-relaxed text-black focus:border-black focus:bg-white focus:outline-none"
                      />
                    </label>

                    <label className="block">
                      <span className="font-mono-tabular text-[10px] text-[#A9A9A9]">CHOICE LAYOUT</span>
                      <select
                        aria-label={`문항 ${p.number} 선택지 배치`}
                        value={p.choiceLayout ?? "auto"}
                        onChange={e => update(p.id, { choiceLayout: e.target.value as ExamProblem["choiceLayout"] })}
                        className="mt-0.5 w-full border-b border-[#D1D1D1] bg-transparent py-1 text-xs text-black focus:border-black focus:outline-none"
                      >
                        <option value="auto">자동 · 문장형은 한 줄에 하나</option>
                        <option value="rows">한 줄에 하나씩</option>
                        <option value="grid">짧은 선지 나란히</option>
                      </select>
                    </label>

                    {/* Table Editor */}
                    <div className="space-y-2 border-t border-[#E8E8E8] pt-3">
                      <div className="flex items-center justify-between">
                        <span className="font-mono-tabular text-[10px] font-semibold text-black">TABLES</span>
                        <button
                          type="button"
                          disabled={(p.tables?.length ?? 0) >= 6}
                          onClick={() =>
                            update(p.id, {
                              tables: [
                                ...(p.tables ?? []),
                                {
                                  caption: "",
                                  rows: [
                                    ["", ""],
                                    ["", ""],
                                  ],
                                },
                              ],
                            })
                          }
                          className="inline-flex items-center gap-1 font-mono-tabular text-[10px] text-accent hover:underline disabled:opacity-40"
                        >
                          <Plus size={11} /> 표 추가
                        </button>
                      </div>

                      {p.tables?.map((table, ti) => {
                        const changeTable = (patch: Partial<ExamTable>) =>
                          update(p.id, {
                            tables: p.tables!.map((t, index) => (index === ti ? { ...t, ...patch } : t)),
                          });
                        return (
                          <div key={ti} className="space-y-2 border border-[#E8E8E8] bg-[#FAFAFA] p-2.5">
                            <input
                              value={table.caption}
                              maxLength={150}
                              placeholder="표 제목 (선택)"
                              onChange={e => changeTable({ caption: e.target.value })}
                              className="w-full border-b border-[#D1D1D1] bg-transparent py-0.5 text-xs text-black focus:border-black focus:outline-none"
                            />
                            <div className="overflow-x-auto">
                              <table className="w-full border-collapse bg-white">
                                <tbody>
                                  {table.rows.map((row, ri) => (
                                    <tr key={ri}>
                                      {row.map((cell, ci) => (
                                        <td key={ci} className="min-w-[60px] border border-[#D1D1D1] p-0.5">
                                          <input
                                            aria-label={`문항 ${p.number} 표 ${ti + 1} ${ri + 1}행 ${ci + 1}열`}
                                            value={cell}
                                            maxLength={2000}
                                            onChange={e =>
                                              changeTable({
                                                rows: table.rows.map((r, rowIndex) =>
                                                  rowIndex === ri
                                                    ? r.map((c, colIndex) =>
                                                        colIndex === ci ? e.target.value : c
                                                      )
                                                    : r
                                                ),
                                              })
                                            }
                                            className="w-full px-1 py-0.5 font-mono-tabular text-[11px] focus:outline-none"
                                          />
                                        </td>
                                      ))}
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </div>
                            <div className="flex flex-wrap gap-2 font-mono-tabular text-[10px] text-[#757575]">
                              <button
                                type="button"
                                disabled={table.rows.length >= 20}
                                onClick={() => changeTable({ rows: [...table.rows, table.rows[0].map(() => "")] })}
                                className="hover:text-black disabled:opacity-40"
                              >
                                +행
                              </button>
                              <button
                                type="button"
                                disabled={table.rows.length <= 1}
                                onClick={() => changeTable({ rows: table.rows.slice(0, -1) })}
                                className="hover:text-black disabled:opacity-40"
                              >
                                -행
                              </button>
                              <button
                                type="button"
                                disabled={table.rows[0].length >= 10}
                                onClick={() => changeTable({ rows: table.rows.map(row => [...row, ""]) })}
                                className="hover:text-black disabled:opacity-40"
                              >
                                +열
                              </button>
                              <button
                                type="button"
                                disabled={table.rows[0].length <= 1}
                                onClick={() => changeTable({ rows: table.rows.map(row => row.slice(0, -1)) })}
                                className="hover:text-black disabled:opacity-40"
                              >
                                -열
                              </button>
                              <button
                                type="button"
                                onClick={() => update(p.id, { tables: p.tables!.filter((_, idx) => idx !== ti) })}
                                className="ml-auto text-[#B91C1C] hover:underline"
                              >
                                표 삭제
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    {/* Common Figure Editor */}
                    <TypingFigureEditor
                      problem={p}
                      sources={sources}
                      onSources={pages => setSources(prev => [...prev, ...pages].slice(-30))}
                      onChange={patch => update(p.id, patch)}
                      onError={setError}
                      onOpenAiEdit={
                        p.figure
                          ? () =>
                              setPreviewEdit({
                                id: p.id,
                                field: "figure",
                                label: `문항 ${p.number} 그림`,
                                value: p.figure!,
                                image: true,
                                problemContext: [p.question, p.boxContent].filter(Boolean).join("\n"),
                              })
                          : undefined
                      }
                    />

                    {/* Per-choice Figure Editor */}
                    <details className="border border-[#E8E8E8] bg-[#FAFAFA] px-3 py-2">
                      <summary className="cursor-pointer font-mono-tabular text-[10px] font-medium text-[#757575] hover:text-black">
                        객관식 선지별 그림 편집 (①~⑤)
                      </summary>
                      <div className="mt-2 space-y-3">
                        {Array.from({ length: 5 }, (_, index) => (
                          <div key={index} className="border-t border-[#E8E8E8] pt-2">
                            <strong className="font-mono-tabular text-[10px] text-black">
                              {choiceLabels[index]} 선지 그림
                            </strong>
                            <TypingFigureEditor
                              problem={{
                                ...p,
                                number: `${p.number}-${choiceLabels[index]}`,
                                figure: p.choiceFigures?.[index]?.figure,
                                figureBox: p.choiceFigures?.[index]?.figureBox,
                                figureSourceId: p.choiceFigures?.[index]?.figureSourceId,
                              }}
                              sources={sources}
                              onSources={pages => setSources(prev => [...prev, ...pages].slice(-30))}
                              onChange={patch => {
                                const choiceFigures = Array.from(
                                  { length: Math.max(p.choices.length, index + 1) },
                                  (_, idx) =>
                                    idx === index
                                      ? {
                                          figure: patch.figure,
                                          figureBox: patch.figureBox,
                                          figureSourceId: patch.figureSourceId,
                                        }
                                      : (p.choiceFigures?.[idx] ?? {})
                                );
                                update(p.id, {
                                  choiceFigures,
                                  choices: Array.from(
                                    { length: Math.max(p.choices.length, index + 1) },
                                    (_, idx) => p.choices[idx] ?? ""
                                  ),
                                });
                              }}
                              onError={setError}
                              onOpenAiEdit={
                                p.choiceFigures?.[index]?.figure
                                  ? () =>
                                      setPreviewEdit({
                                        id: p.id,
                                        field: `choiceFigure:${index}`,
                                        label: `${p.number}번 ${choiceLabels[index]} 선지 그림`,
                                        value: p.choiceFigures![index].figure!,
                                        image: true,
                                        problemContext: [p.question, p.choices[index]].filter(Boolean).join("\n"),
                                      })
                                  : undefined
                              }
                            />
                          </div>
                        ))}
                      </div>
                    </details>
                  </section>
                ))}
              </>
            )}
          </fieldset>
        </aside>

        {/* RIGHT PANEL: A4 2-Column Live Preview */}
        <section className="min-w-0 border border-[#E8E8E8] bg-[#F5F5F5] print:border-0 print:bg-white">
          {/* Preview Controls Header */}
          <div className="no-print flex flex-wrap items-center justify-between gap-3 border-b border-[#E8E8E8] bg-white px-5 py-3">
            <div className="flex items-center gap-2">
              <span className="inline-block h-1.5 w-1.5 bg-accent" />
              <span className="font-mono-tabular text-[11px] font-semibold text-black">A4 2-COL PREVIEW</span>
              <span className="font-mono-tabular text-[10px] text-[#757575]">
                · {doc.problems.length}문항 · 자동 조판
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2 text-xs">
              {totalFigures > 0 && (
                <div className="flex flex-wrap items-center gap-2 border-r border-[#E8E8E8] pr-2.5">
                  <button
                    type="button"
                    disabled={!!busy}
                    onClick={() => setBatchModalOpen(true)}
                    title="로컬 정리(0P) · AI 벡터 SVG(1P) · 나노바나나 AI(5P) 중 선택해 전체 그림을 한꺼번에 보정"
                    className="inline-flex items-center gap-1.5 bg-black px-3 py-1 font-mono-tabular text-[10px] font-medium text-white transition-colors hover:bg-accent-hover hover:text-accent-hover-fg disabled:opacity-40"
                  >
                    <Sparkles size={11} /> 전체 그림 일괄 보정 ({totalFigures})
                  </button>
                  {figureBackup && (
                    <button
                      type="button"
                      disabled={!!busy}
                      onClick={revertBatchFigures}
                      className="inline-flex items-center gap-1 font-mono-tabular text-[10px] font-semibold text-accent underline underline-offset-4 disabled:opacity-40"
                    >
                      <RotateCcw size={10} /> 되돌리기
                    </button>
                  )}
                </div>
              )}

              <label className="flex items-center gap-2">
                <span className="font-mono-tabular text-[10px] text-[#A9A9A9]">PER PAGE</span>
                <select
                  value={doc.perPage}
                  disabled={!!busy}
                  onChange={e => change(d => ({ ...d, perPage: Number(e.target.value) }))}
                  className="border-b border-[#D1D1D1] bg-transparent py-0.5 font-mono-tabular text-xs text-black focus:border-black focus:outline-none"
                >
                  {[2, 4, 6].map(n => (
                    <option key={n} value={n}>
                      {n}문항
                    </option>
                  ))}
                </select>
              </label>
            </div>
          </div>

          {/* Document Title & Saved Switcher */}
          <div className="no-print flex flex-wrap items-center gap-3 border-b border-[#E8E8E8] bg-[#FAFAFA] px-5 py-2.5 text-xs">
            <label className="flex min-w-[200px] flex-1 items-center gap-2">
              <span className="font-mono-tabular text-[10px] text-[#A9A9A9]">TITLE</span>
              <input
                aria-label="시험지 제목"
                value={doc.title}
                maxLength={150}
                disabled={!!busy}
                placeholder="시험지 제목 입력 (예: 고1 중간고사 대비 모의평가)"
                onChange={e => change(d => ({ ...d, title: e.target.value }))}
                className="w-full border-b border-[#D1D1D1] bg-transparent py-1 text-xs font-medium text-black placeholder:text-[#A9A9A9] focus:border-black focus:outline-none"
              />
            </label>

            {savedDocs.length > 0 && (
              <select
                aria-label="저장된 시험지 열기"
                disabled={!!busy}
                value=""
                onChange={e => handleLoadLocal(e.target.value)}
                className="max-w-[180px] border-b border-[#D1D1D1] bg-transparent py-1 text-xs text-[#757575] focus:border-black focus:outline-none"
              >
                <option value="">저장된 시험지 ({savedDocs.length})</option>
                {savedDocs.map(s => (
                  <option key={s.id} value={s.id}>
                    {s.title}
                  </option>
                ))}
              </select>
            )}

            <button
              type="button"
              disabled={!!busy}
              onClick={() => {
                if (dirty && !confirm("저장하지 않은 내용을 비우고 새 시험지를 만들까요?")) return;
                setActiveDocId(null);
                setDoc(createEmptyDoc());
                setSources([]);
                setFigureBackup(null);
                setDirty(false);
                setMessage("");
              }}
              className="border border-[#D1D1D1] bg-white px-2.5 py-1 font-mono-tabular text-[10px] text-[#757575] transition-colors hover:border-black hover:text-black"
            >
              새 시험지
            </button>
          </div>

          {/* Hidden Height Measurement Container */}
          <div className={paperStyles.measurement} ref={measurement} aria-hidden="true">
            {doc.problems.map(p => (
              <ProblemView key={p.id} p={p} measure />
            ))}
          </div>

          {oversized.length > 0 && (
            <p className="no-print border-b border-[#FCA5A5] bg-[#FEF2F2] px-5 py-2 text-xs text-[#991B1B]">
              문항 {oversized.map(p => p.number).join(", ")}: 한 단보다 긴 내용입니다. 본문을 줄이거나 그림 크기를
              조정해 주세요.
            </p>
          )}

          <p className="no-print px-5 pt-2.5 font-mono-tabular text-[10px] text-[#757575]">
            TIP: 미리보기에서 본문·보기·선지·표 셀을 클릭해 바로 수정하고, 그림을 클릭하면 손글씨 지우개/삭제가
            열립니다.
          </p>

          {/* A4 Pages */}
          <div
            className={paperStyles.paperScroll}
            ref={preview}
            onClick={e => openPreviewEdit(e.target as HTMLElement)}
            onKeyDown={e => {
              if ((e.key === "Enter" || e.key === " ") && (e.target as HTMLElement).matches("[data-preview-field]")) {
                e.preventDefault();
                openPreviewEdit(e.target as HTMLElement);
              }
            }}
          >
            {!doc.problems.length ? (
              <div className="no-print flex min-h-[520px] w-full flex-col items-center justify-center gap-3 border border-[#E8E8E8] bg-white px-6 text-center">
                <FileText size={32} className="text-[#A9A9A9]" />
                <h2 className="text-sm font-semibold text-black">타이핑할 시험지를 준비해 보세요</h2>
                <p className="max-w-xs text-xs leading-relaxed text-[#757575]">
                  왼쪽에서 PDF·이미지를 올려 OCR로 인식하거나, 예시 4문항 또는 문항 보관함에서 바로 불러올 수
                  있습니다.
                </p>
              </div>
            ) : (
              examPages(doc.problems, doc.perPage, heights).map((page, index) => (
                <article key={index} className={paperStyles.paper}>
                  <div className={paperStyles.paperHeader}>
                    <div className={paperStyles.paperBrand}>{brandLabel}</div>
                    <PaperTitle text={doc.title === "MATHTYPING" ? "" : doc.title} />
                    <strong>{index + 1}</strong>
                  </div>
                  <div className={paperStyles.columns}>
                    {[page.left, page.right].map((col, ci) => (
                      <div
                        key={ci}
                        className={paperStyles.column}
                        style={{ gridTemplateRows: `repeat(${page.capacity / 2}, minmax(0, 1fr))` }}
                      >
                        {col.map(p => (
                          <ProblemView key={p.id} p={p} />
                        ))}
                      </div>
                    ))}
                  </div>
                </article>
              ))
            )}
          </div>

          {/* Footer: Draft state + JSON Export/Import */}
          <div className="no-print flex flex-wrap items-center justify-between gap-2 border-t border-[#E8E8E8] bg-white px-5 py-2.5 font-mono-tabular text-[10px] text-[#757575]">
            <span>{dirty ? "DRAFT · 브라우저 자동 임시 저장됨" : activeDocId ? "SAVED · 워크스페이스 저장됨" : "READY"}</span>
            <div className="flex items-center gap-4">
              <button
                type="button"
                disabled={!!busy || !doc.problems.length}
                onClick={() => void exportFile("json")}
                className="underline underline-offset-2 hover:text-black disabled:opacity-40"
              >
                JSON 내보내기
              </button>
              <label className="inline-flex cursor-pointer items-center gap-1 underline underline-offset-2 hover:text-black">
                <FolderOpen size={11} />
                <span>JSON 열기</span>
                <input
                  type="file"
                  accept="application/json,.json"
                  disabled={!!busy}
                  className="hidden"
                  onChange={e => {
                    const file = e.target.files?.[0];
                    if (file) void importJson(file);
                    e.target.value = "";
                  }}
                />
              </label>
            </div>
          </div>
        </section>
      </div>

      {previewEdit && (
        <TypingPreviewEditor
          key={previewEdit.id + previewEdit.field}
          label={previewEdit.label}
          value={previewEdit.value}
          image={previewEdit.image}
          required={previewEdit.field === "question"}
          problemContext={previewEdit.problemContext}
          onSave={savePreviewEdit}
          onClose={() => setPreviewEdit(null)}
        />
      )}

      {/* 3-Way Batch Figure Enhance Modal */}
      {batchModalOpen && (
        <div
          className="no-print fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4"
          role="dialog"
          aria-modal="true"
          aria-label="전체 그림 일괄 보정 방식 선택"
          onClick={e => {
            if (e.target === e.currentTarget) setBatchModalOpen(false);
          }}
        >
          <div className="max-h-[90vh] w-[min(740px,95vw)] space-y-4 overflow-y-auto border border-black bg-white p-6 text-black shadow-2xl">
            <div className="flex items-center justify-between border-b border-[#E8E8E8] pb-3">
              <div>
                <div className="font-mono-tabular text-[10px] text-accent">
                  BULK FIGURE ENHANCE · 3-WAY SELECTOR
                </div>
                <h2 className="mt-0.5 text-sm font-semibold text-black">
                  전체 그림 일괄 보정 ({totalFigures}개 그림)
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setBatchModalOpen(false)}
                aria-label="닫기"
                className="p-1 text-[#757575] transition-colors hover:text-black"
              >
                <X size={16} />
              </button>
            </div>

            <div className="grid gap-2.5 sm:grid-cols-3">
              <button
                type="button"
                onClick={() => setBatchMethod("local")}
                className={`border p-3.5 text-left transition-colors ${
                  batchMethod === "local"
                    ? "border-black bg-[#FAFAFA]"
                    : "border-[#E8E8E8] bg-white hover:border-black"
                }`}
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-black">
                    <Wand2 size={12} className={batchMethod === "local" ? "text-accent" : "text-[#757575]"} />
                    01 로컬 즉시 정리
                  </span>
                  <span className="bg-[#EEFDF3] px-1.5 py-0.5 font-mono-tabular text-[10px] font-semibold text-[#15803D]">
                    총 0P
                  </span>
                </div>
                <p className="mt-1.5 text-[11px] leading-snug text-[#757575]">
                  회색 종이 배경·그림자·빨간/파란 채점 펜을 1초 만에 일괄 제거 (무료 · 원본 기호 100% 보존)
                </p>
              </button>

              <button
                type="button"
                onClick={() => setBatchMethod("svg")}
                className={`border p-3.5 text-left transition-colors ${
                  batchMethod === "svg"
                    ? "border-black bg-[#FAFAFA]"
                    : "border-[#E8E8E8] bg-white hover:border-black"
                }`}
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-black">
                    <PenTool size={12} className={batchMethod === "svg" ? "text-accent" : "text-[#757575]"} />
                    02 AI 벡터(SVG)
                  </span>
                  <span className="bg-[#EFF6FF] px-1.5 py-0.5 font-mono-tabular text-[10px] font-semibold text-[#1D4ED8]">
                    총 {totalFigures}P
                  </span>
                </div>
                <p className="mt-1.5 text-[11px] leading-snug text-[#757575]">
                  장당 1P · 도형·그래프를 흑백 벡터로 재작도 후 한글(.hwpx)·워드 호환 3x PNG 변환
                </p>
              </button>

              <button
                type="button"
                onClick={() => setBatchMethod("nanobanana")}
                className={`border p-3.5 text-left transition-colors ${
                  batchMethod === "nanobanana"
                    ? "border-black bg-[#FAFAFA]"
                    : "border-[#E8E8E8] bg-white hover:border-black"
                }`}
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-black">
                    <Sparkles size={12} className={batchMethod === "nanobanana" ? "text-accent" : "text-[#757575]"} />
                    03 나노바나나 AI
                  </span>
                  <span className="bg-[#F5F3FF] px-1.5 py-0.5 font-mono-tabular text-[10px] font-semibold text-accent">
                    총 {totalFigures * 5}P
                  </span>
                </div>
                <p className="mt-1.5 text-[11px] leading-snug text-[#757575]">
                  장당 5P · 연필 풀이가 심하게 겹쳤거나 복잡한 입체·과학 삽화를 고화질 복원
                </p>
              </button>
            </div>

            {/* Per-Method Sub-options */}
            {batchMethod === "local" && (
              <div className="flex flex-wrap items-center justify-between gap-3 border border-[#E8E8E8] bg-[#FAFAFA] p-4">
                <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-black">
                  <input
                    type="checkbox"
                    checked={batchRemoveColorMarks}
                    onChange={e => setBatchRemoveColorMarks(e.target.checked)}
                    className="accent-accent"
                  />
                  <span>빨간·파란 채점 펜 · 형광펜 자동 제거 (권장)</span>
                </label>
                <label className="inline-flex items-center gap-2 text-xs text-[#555555]">
                  <span className="font-mono-tabular text-[10px]">정리 강도</span>
                  <input
                    type="range"
                    min={10}
                    max={90}
                    step={5}
                    value={batchCleanStrength}
                    onChange={e => setBatchCleanStrength(Number(e.target.value))}
                    className="w-24 accent-accent"
                  />
                  <span className="w-8 font-mono-tabular text-[10px] text-black">{batchCleanStrength}%</span>
                </label>
              </div>
            )}

            {batchMethod === "svg" && (
              <div className="space-y-3 border border-[#E8E8E8] bg-[#FAFAFA] p-4">
                <p className="text-[11px] leading-relaxed text-[#555555]">
                  <strong className="text-black">AI 벡터(SVG) 일괄 재작도 안내:</strong> 그림당 약 3~5초 소요되며,
                  삼각형·원·함수 그래프·좌표평면 등 수학 도형에 가장 적합합니다. 생성된 SVG는 한글(`.hwpx`)·워드(`.docx`)
                  다운로드 시 깨지지 않도록 3배 초고해상도 PNG로 자동 변환됩니다.
                </p>
                <div className="space-y-1.5">
                  <label className="font-mono-tabular text-[10px] font-semibold text-black">
                    AI 공통 추가 프롬프트 (선택 · 모든 그림에 함께 적용)
                  </label>
                  <textarea
                    rows={2}
                    value={batchInstruction}
                    maxLength={300}
                    onChange={e => setBatchInstruction(e.target.value)}
                    placeholder="예: 손글씨 풀이는 모두 제거하고, 수능 시험지 스타일의 얇은 검은 선과 또렷한 라벨로 통일해줘"
                    className="w-full border border-[#D1D1D1] bg-white px-3 py-1.5 text-xs leading-relaxed text-black placeholder:text-[#A9A9A9] focus:border-black focus:outline-none"
                  />
                  <div className="flex flex-wrap gap-1">
                    {BATCH_AI_PROMPT_PRESETS.map(preset => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => appendBatchPromptPreset(preset)}
                        className="border border-[#E0E0E0] bg-white px-2 py-0.5 text-[10px] text-[#555555] transition-colors hover:border-black hover:text-black"
                      >
                        + {preset}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {batchMethod === "nanobanana" && (
              <div className="space-y-3 border border-[#E8E8E8] bg-[#FAFAFA] p-4">
                <div className="grid gap-2 sm:grid-cols-2">
                  <button
                    type="button"
                    onClick={() => setBatchNanoMode("clean")}
                    className={`border p-2.5 text-left transition-colors ${
                      batchNanoMode === "clean" ? "border-black bg-white" : "border-[#E8E8E8] bg-white/60 hover:border-black"
                    }`}
                  >
                    <div className={`text-xs font-semibold ${batchNanoMode === "clean" ? "text-accent" : "text-black"}`}>
                      깔끔 복원 (권장)
                    </div>
                    <p className="mt-0.5 text-[11px] text-[#757575]">원본 비율·기호 유지, 손글씨·그림자만 제거</p>
                  </button>
                  <button
                    type="button"
                    onClick={() => setBatchNanoMode("redraw")}
                    className={`border p-2.5 text-left transition-colors ${
                      batchNanoMode === "redraw" ? "border-black bg-white" : "border-[#E8E8E8] bg-white/60 hover:border-black"
                    }`}
                  >
                    <div className={`text-xs font-semibold ${batchNanoMode === "redraw" ? "text-accent" : "text-black"}`}>
                      AI 새로 그리기
                    </div>
                    <p className="mt-0.5 text-[11px] text-[#757575]">흐리거나 복잡한 그림을 인쇄체 스타일로 재작도</p>
                  </button>
                </div>

                <div className="space-y-1.5">
                  <label className="font-mono-tabular text-[10px] font-semibold text-black">
                    AI 공통 추가 프롬프트 (선택 · 모든 그림에 함께 적용)
                  </label>
                  <textarea
                    rows={2}
                    value={batchInstruction}
                    maxLength={300}
                    onChange={e => setBatchInstruction(e.target.value)}
                    placeholder="예: 연필·빨간펜 필기 완전히 제거하고, 순백색 배경에 선명한 흑백 인쇄체 도형으로 복원해줘"
                    className="w-full border border-[#D1D1D1] bg-white px-3 py-1.5 text-xs leading-relaxed text-black placeholder:text-[#A9A9A9] focus:border-black focus:outline-none"
                  />
                  <div className="flex flex-wrap gap-1">
                    {BATCH_AI_PROMPT_PRESETS.map(preset => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => appendBatchPromptPreset(preset)}
                        className="border border-[#E0E0E0] bg-white px-2 py-0.5 text-[10px] text-[#555555] transition-colors hover:border-black hover:text-black"
                      >
                        + {preset}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#E8E8E8] pt-3">
              <span className="text-[11px] text-[#757575]">
                실행 중 <strong>중지</strong>할 수 있으며, 완료 후에도 <strong>보정 되돌리기</strong>로 원본 복구가 가능합니다.
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setBatchModalOpen(false)}
                  className="border border-[#D1D1D1] bg-white px-3.5 py-1.5 text-xs text-[#757575] transition-colors hover:border-black hover:text-black"
                >
                  취소
                </button>
                <button
                  type="button"
                  onClick={runSelectedBatchMethod}
                  className="inline-flex items-center gap-1.5 bg-black px-4 py-1.5 font-mono-tabular text-[11px] font-medium text-white transition-colors hover:bg-accent-hover hover:text-accent-hover-fg"
                >
                  {batchMethod === "local"
                    ? `로컬 일괄 정리 실행 (0P)`
                    : batchMethod === "svg"
                      ? `AI 벡터 일괄 실행 (${totalFigures}P)`
                      : `나노바나나 일괄 실행 (${totalFigures * 5}P)`}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
