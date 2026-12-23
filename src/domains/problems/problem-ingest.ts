import JSZip from "jszip";
import * as XLSX from "xlsx";
import {
  decodeTextFile,
  extractExamProblemsFromDocument,
  isDocxFile,
  isHeicFile,
  isHwpxFile,
  isImageFile,
  isLegacyHwpFile,
  isPdfFile,
  isSpreadsheetFile,
  parseDocxFile,
  parseHwpxFile,
} from "@/domains/files/universal-file-parser";
import { readSource, type SourcePage } from "@/domains/typing/typing-upload";
import type { MathProblemItem, ProblemSourceCategory } from "@/core/types";

export const PROBLEM_UPLOAD_ACCEPT =
  ".pdf,.jpg,.jpeg,.png,.webp,.heic,.heif,.hwpx,.hwp,.docx,.pptx,.xlsx,.xls,.csv,.tsv,.ods,.tex,.txt,.md,.json,application/pdf,image/png,image/jpeg,image/webp,image/heic,image/heif,text/plain,text/csv";

export const PROBLEM_SOURCE_CATEGORY_LABELS: Record<ProblemSourceCategory, string> = {
  workbook: "문제집",
  mock_exam: "모의고사 · 평가원",
  school_exam: "학교 기출",
  custom: "자체 제작 문항",
  generated: "AI 생성 문항",
};

export const ELEMENTARY_GRADES = ["초1", "초2", "초3", "초4", "초5", "초6"] as const;
export const MIDDLE_GRADES = ["중1", "중2", "중3"] as const;
export const HIGH_GRADES = ["고1", "고2", "고3"] as const;

export const ALL_PROBLEM_GRADES = [
  ...ELEMENTARY_GRADES,
  ...MIDDLE_GRADES,
  ...HIGH_GRADES,
] as const;

export type ProblemGradeLabel = (typeof ALL_PROBLEM_GRADES)[number];

export const POINTS_PER_GENERATED_PROBLEM = 3;
export const MAX_GENERATE_PROBLEM_COUNT = 50;

export function calculateGeneratePoints(count: number): number {
  const safe = Math.min(MAX_GENERATE_PROBLEM_COUNT, Math.max(1, Math.floor(Number(count) || 1)));
  return safe * POINTS_PER_GENERATED_PROBLEM;
}

export function formatProblemGrade(prob: Pick<MathProblemItem, "grade" | "gradeLabel">): string {
  if (prob.gradeLabel && prob.gradeLabel.trim()) return prob.gradeLabel.trim();
  return `고${prob.grade || 1}`;
}

export function getSchoolStage(gradeLabel: string): "elementary" | "middle" | "high" {
  if (gradeLabel.startsWith("초")) return "elementary";
  if (gradeLabel.startsWith("중")) return "middle";
  return "high";
}

export function normalizeProblemGradeLabel(
  raw: unknown,
  fallback: ProblemGradeLabel = "고1"
): ProblemGradeLabel {
  const s = String(raw ?? "").replace(/\s+/g, "").trim();
  if (!s) return fallback;
  const exact = s.match(/(초[1-6]|중[1-3]|고[1-3])/);
  if (exact) return exact[1] as ProblemGradeLabel;
  if (/초등학교?|초등/.test(s)) {
    const n = s.match(/[1-6]/)?.[0] || "6";
    return `초${n}` as ProblemGradeLabel;
  }
  if (/중학교?|중등/.test(s)) {
    const n = s.match(/[1-3]/)?.[0] || "3";
    return `중${n}` as ProblemGradeLabel;
  }
  if (/고등|미적|기하|확통/.test(s)) {
    const n = s.match(/[1-3]/)?.[0] || (/미적|기하|확통/.test(s) ? "3" : "1");
    return `고${n}` as ProblemGradeLabel;
  }
  if (/^[1-3]$/.test(s)) return `고${s}` as ProblemGradeLabel;
  return fallback;
}

export function gradeLabelToLegacyGrade(label: string): 1 | 2 | 3 {
  if (label.startsWith("고")) {
    const n = Number(label.slice(1));
    if (n === 1 || n === 2 || n === 3) return n;
  }
  if (label.startsWith("중")) {
    const n = Number(label.slice(1));
    if (n === 1 || n === 2 || n === 3) return n;
  }
  return 1;
}

export function inferSubjectByGradeLabel(gradeLabel: string): string {
  if (gradeLabel.startsWith("초")) return `초등 수학 (${gradeLabel})`;
  if (gradeLabel.startsWith("중")) return `중등 수학 (${gradeLabel})`;
  if (gradeLabel === "고3") return "미적분";
  if (gradeLabel === "고2") return "수학I";
  return "공통수학1";
}

export interface ProblemImportDraft {
  draftId: string;
  selected: boolean;
  number: string;
  title: string;
  grade: 1 | 2 | 3;
  gradeLabel: ProblemGradeLabel;
  subject: string;
  unit: string;
  difficulty: "하" | "중" | "상" | "킬러";
  points: string;
  sourceCategory: ProblemSourceCategory;
  sourceLabel: string;
  sourceFileName?: string;
  question: string;
  boxContent: string;
  choices: string[];
  answer: string;
  solution: string;
  figureImageUrl?: string;
  figureSvg?: string;
  figureBox?: number[];
}

export interface ProblemFileParseDefaults {
  grade: 1 | 2 | 3;
  gradeLabel?: ProblemGradeLabel;
  subject: string;
  sourceCategory: ProblemSourceCategory;
  sourceLabel: string;
}

export type PreparedProblemFile =
  | {
      kind: "visual_pages";
      fileName: string;
      formatLabel: string;
      pages: SourcePage[];
    }
  | {
      kind: "local_drafts";
      fileName: string;
      formatLabel: string;
      drafts: ProblemImportDraft[];
      rawText: string;
    };

export function isPptxFile(file: File): boolean {
  return /\.pptx$/i.test(file.name);
}

export function isLatexOrTextFile(file: File): boolean {
  return /\.(tex|txt|md|json)$/i.test(file.name) || /^text\/(plain|markdown)$/.test(file.type);
}

export function normalizeProblemGrade(raw: unknown, fallback: 1 | 2 | 3 = 1): 1 | 2 | 3 {
  const s = String(raw ?? "").trim();
  if (/3|고3|미적|기하|확통/.test(s)) return 3;
  if (/2|고2|수1|수2|수학\s*[12ⅠⅡ]/i.test(s)) return 2;
  if (/1|고1|공통/.test(s)) return 1;
  return fallback;
}

export function normalizeProblemDifficulty(
  raw: unknown,
  fallback: "하" | "중" | "상" | "킬러" = "중"
): "하" | "중" | "상" | "킬러" {
  const s = String(raw ?? "").trim();
  if (/킬러|최상|극상|killer/i.test(s)) return "킬러";
  if (/상|고난도|심화|hard|4점/i.test(s)) return "상";
  if (/하|기초|쉬움|easy|2점/i.test(s)) return "하";
  if (/중|표준|보통|medium|3점/i.test(s)) return "중";
  return fallback;
}

export function inferSubjectByGrade(grade: 1 | 2 | 3): string {
  if (grade === 3) return "미적분";
  if (grade === 2) return "수학I";
  return "공통수학1";
}

function makeDraftFromPartial(
  partial: Partial<ProblemImportDraft>,
  index: number,
  defaults: ProblemFileParseDefaults,
  fileName?: string
): ProblemImportDraft {
  const defaultLabel = defaults.gradeLabel || (`고${defaults.grade}` as ProblemGradeLabel);
  const gradeLabel = normalizeProblemGradeLabel(partial.gradeLabel ?? partial.grade, defaultLabel);
  const grade = gradeLabelToLegacyGrade(gradeLabel);
  const subject = (partial.subject || "").trim() || defaults.subject || inferSubjectByGradeLabel(gradeLabel);
  const unit = (partial.unit || "").trim() || "미분류 단원";
  const number = String(partial.number || index + 1).trim();
  const sourceLabel =
    (partial.sourceLabel || "").trim() ||
    defaults.sourceLabel.trim() ||
    (fileName ? fileName.replace(/\.[^.]+$/, "") : "직접 등록");
  const title =
    (partial.title || "").trim() ||
    `[${sourceLabel}] ${number}번 ${unit !== "미분류 단원" ? unit : "문항"}`;

  return {
    draftId: crypto.randomUUID(),
    selected: true,
    number,
    title: title.slice(0, 120),
    grade,
    gradeLabel,
    subject: subject.slice(0, 40),
    unit: unit.slice(0, 60),
    difficulty: normalizeProblemDifficulty(partial.difficulty, "중"),
    points: (partial.points || "").trim() || "4점",
    sourceCategory: partial.sourceCategory || defaults.sourceCategory,
    sourceLabel: sourceLabel.slice(0, 80),
    sourceFileName: fileName,
    question: (partial.question || "").trim(),
    boxContent: (partial.boxContent || "").trim(),
    choices: Array.isArray(partial.choices)
      ? partial.choices.map(c => String(c ?? "").trim()).filter(Boolean).slice(0, 5)
      : [],
    answer: (partial.answer || "").trim() || "미입력",
    solution: (partial.solution || "").trim(),
    figureImageUrl: partial.figureImageUrl,
    figureSvg: partial.figureSvg,
    figureBox: partial.figureBox,
  };
}

/**
 * Parses PowerPoint `.pptx` slides completely in the browser (0 tokens).
 */
export async function parsePptxText(file: File): Promise<{ slides: string[]; fullText: string }> {
  const zip = await JSZip.loadAsync(await file.arrayBuffer());
  const slidePaths = Object.keys(zip.files)
    .filter(p => /^ppt\/slides\/slide\d+\.xml$/i.test(p) && !zip.files[p].dir)
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));

  if (!slidePaths.length) {
    throw new Error("올바른 PowerPoint(.pptx) 파일이 아닙니다.");
  }

  const parser = new DOMParser();
  const slides: string[] = [];

  for (const path of slidePaths) {
    const xmlStr = await zip.file(path)!.async("string");
    const doc = parser.parseFromString(xmlStr, "application/xml");
    const paragraphs: string[] = [];
    const pEls = Array.from(doc.getElementsByTagName("*")).filter(el => el.localName === "p");

    for (const pEl of pEls) {
      const texts = Array.from(pEl.getElementsByTagName("*"))
        .filter(n => n.localName === "t")
        .map(n => n.textContent ?? "")
        .join("")
        .replace(/\s+/g, " ")
        .trim();
      if (texts) paragraphs.push(texts);
    }

    const slideText = paragraphs.join("\n").trim();
    if (slideText) slides.push(slideText);
  }

  return {
    slides,
    fullText: slides.map((s, i) => `[슬라이드 ${i + 1}]\n${s}`).join("\n\n"),
  };
}

/**
 * Parses spreadsheets (.xlsx, .xls, .csv, .tsv, .ods) containing problem bank rows (0 tokens).
 */
export async function parseSpreadsheetProblems(
  file: File,
  defaults: ProblemFileParseDefaults
): Promise<{ drafts: ProblemImportDraft[]; rawText: string }> {
  const buffer = await file.arrayBuffer();
  const wb = XLSX.read(buffer, { type: "array" });

  const HEADER_RULES: Record<string, RegExp[]> = {
    number: [/^(?:번호|문항\s*번호|no\.?|#)$/i],
    title: [/제목|문항명|title/i],
    grade: [/학년|grade/i],
    subject: [/과목|영역|subject/i],
    unit: [/단원|주제|개념|unit|topic/i],
    difficulty: [/난이도|레벨|level|diff/i],
    points: [/배점|점수|points?/i],
    sourceLabel: [/출처|교재|시험명|source/i],
    question: [/문제|발문|문항\s*내용|질문|question/i],
    boxContent: [/보기|조건|박스|box/i],
    choices: [/^선지$|^선택지$|^보기\s*선지$|^choices?$/i],
    choice1: [/^(?:선지|보기|선택지)?\s*[1①]$/],
    choice2: [/^(?:선지|보기|선택지)?\s*[2②]$/],
    choice3: [/^(?:선지|보기|선택지)?\s*[3③]$/],
    choice4: [/^(?:선지|보기|선택지)?\s*[4④]$/],
    choice5: [/^(?:선지|보기|선택지)?\s*[5⑤]$/],
    answer: [/정답|답안|답|answer/i],
    solution: [/해설|풀이|solution/i],
  };

  const matchHeader = (cell: string): string | null => {
    const clean = cell.replace(/\s+/g, " ").trim();
    for (const [key, patterns] of Object.entries(HEADER_RULES)) {
      if (patterns.some(re => re.test(clean))) return key;
    }
    return null;
  };

  const drafts: ProblemImportDraft[] = [];
  const rawChunks: string[] = [];

  for (const sheetName of wb.SheetNames) {
    const sheet = wb.Sheets[sheetName];
    const rows = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, defval: "" });
    if (!rows.length) continue;

    rawChunks.push(
      `[시트: ${sheetName}]\n` +
        rows
          .slice(0, 120)
          .map(r => r.map(c => String(c ?? "").trim()).filter(Boolean).join(" | "))
          .filter(Boolean)
          .join("\n")
    );

    let headerRowIdx = -1;
    let colMap: Record<string, number> = {};
    for (let r = 0; r < Math.min(6, rows.length); r++) {
      const candidate: Record<string, number> = {};
      rows[r].forEach((cell, cIdx) => {
        const key = matchHeader(String(cell ?? ""));
        if (key && candidate[key] === undefined) candidate[key] = cIdx;
      });
      if (candidate.question !== undefined) {
        headerRowIdx = r;
        colMap = candidate;
        break;
      }
    }

    if (headerRowIdx === -1) continue;

    for (let r = headerRowIdx + 1; r < rows.length; r++) {
      const row = rows[r];
      const getVal = (key: string) =>
        colMap[key] !== undefined ? String(row[colMap[key]] ?? "").trim() : "";

      const question = getVal("question");
      if (!question) continue;

      let choices: string[] = [];
      const numberedChoices = [
        getVal("choice1"),
        getVal("choice2"),
        getVal("choice3"),
        getVal("choice4"),
        getVal("choice5"),
      ].filter(Boolean);
      if (numberedChoices.length > 0) {
        choices = numberedChoices;
      } else {
        const rawChoices = getVal("choices");
        if (rawChoices) {
          choices = rawChoices
            .split(/(?=[①②③④⑤])|\s*\|\s*|\n+/)
            .map(s => s.replace(/^[①②③④⑤]\s*/, "").trim())
            .filter(Boolean)
            .slice(0, 5);
        }
      }

      drafts.push(
        makeDraftFromPartial(
          {
            number: getVal("number") || String(drafts.length + 1),
            title: getVal("title"),
            gradeLabel: normalizeProblemGradeLabel(
              getVal("grade"),
              defaults.gradeLabel || (`고${defaults.grade}` as ProblemGradeLabel)
            ),
            subject: getVal("subject"),
            unit: getVal("unit"),
            difficulty: normalizeProblemDifficulty(getVal("difficulty"), "중"),
            points: getVal("points"),
            sourceLabel: getVal("sourceLabel") || defaults.sourceLabel || sheetName,
            question,
            boxContent: getVal("boxContent"),
            choices,
            answer: getVal("answer"),
            solution: getVal("solution"),
          },
          drafts.length,
          defaults,
          file.name
        )
      );
    }
  }

  return {
    drafts: drafts.slice(0, 200),
    rawText: rawChunks.join("\n\n").slice(0, 18000),
  };
}

/**
 * Parses plain text, Markdown, LaTeX (.tex), or JSON into structured ProblemImportDraft items (0 tokens).
 */
export function parseTextProblemsLocally(
  rawText: string,
  defaults: ProblemFileParseDefaults,
  fileName?: string
): ProblemImportDraft[] {
  const trimmed = (rawText || "").trim();
  if (!trimmed) return [];

  // 1. JSON array or { problems: [...] }
  if (trimmed.startsWith("[") || trimmed.startsWith("{")) {
    try {
      const parsed = JSON.parse(trimmed) as unknown;
      const arr = Array.isArray(parsed)
        ? parsed
        : parsed && typeof parsed === "object" && Array.isArray((parsed as { problems?: unknown[] }).problems)
          ? (parsed as { problems: unknown[] }).problems
          : null;
      if (arr && arr.length > 0) {
        const jsonDrafts = arr
          .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === "object"))
          .map((item, idx) =>
            makeDraftFromPartial(
              {
                number: String(item.number ?? idx + 1),
                title: typeof item.title === "string" ? item.title : undefined,
                grade: normalizeProblemGrade(item.grade, defaults.grade),
                subject: typeof item.subject === "string" ? item.subject : undefined,
                unit: typeof item.unit === "string" ? item.unit : undefined,
                difficulty: normalizeProblemDifficulty(item.difficulty, "중"),
                points: typeof item.points === "string" ? item.points : undefined,
                sourceLabel: typeof item.sourceLabel === "string" ? item.sourceLabel : undefined,
                question: String(item.question ?? item.prompt ?? "").trim(),
                boxContent: typeof item.boxContent === "string" ? item.boxContent : "",
                choices: Array.isArray(item.choices) ? item.choices.map(String) : [],
                answer: typeof item.answer === "string" ? item.answer : "",
                solution: typeof item.solution === "string" ? item.solution : "",
                figureSvg: typeof item.figureSvg === "string" ? item.figureSvg : undefined,
                figureImageUrl: typeof item.figureImageUrl === "string" ? item.figureImageUrl : undefined,
              },
              idx,
              defaults,
              fileName
            )
          )
          .filter(d => d.question.length > 0);
        if (jsonDrafts.length > 0) return jsonDrafts.slice(0, 200);
      }
    } catch {
      // Not valid JSON; continue to text parser
    }
  }

  // 2. Normalize LaTeX `.tex` wrappers lightly if present
  let text = trimmed.replace(/\r\n?/g, "\n");
  if (/\\begin\{document\}|\\item\b|\\question\b/.test(text)) {
    const docMatch = text.match(/\\begin\{document\}([\s\S]*?)\\end\{document\}/);
    if (docMatch) text = docMatch[1];
    let itemIdx = 0;
    text = text
      .replace(/\\(?:begin|end)\{(?:enumerate|itemize|questions)\}/g, "\n")
      .replace(/\\(?:item|question)\b\s*/g, () => {
        itemIdx += 1;
        return `\n${itemIdx}. `;
      });
  }

  // 3. Numbered problem splitting (supports `1.`, `01.`, `1)`, `[문제 1]`, `문제 1.`, `## 1.`)
  const lines = text.split("\n");
  type RawChunk = {
    number: string;
    points: string;
    questionLines: string[];
    boxLines: string[];
    choices: string[];
    answer: string;
    solutionLines: string[];
    mode: "question" | "box" | "solution";
  };

  const chunks: RawChunk[] = [];
  let current: RawChunk | null = null;

  const startPattern =
    /^(?:#{1,3}\s*)?(?:\[?\s*(?:문제|문항|Q)?\s*(\d{1,3})\s*(?:번)?\]?[.)]?|\b(\d{1,3})\.)\s+(.+)$/i;

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;

    // Avoid mistaking `ㄱ. ...` or choices for problem start
    const m = !/^[①②③④⑤ㄱㄴㄷㄹㅁ]/.test(line) ? line.match(startPattern) : null;
    if (m) {
      if (current) chunks.push(current);
      const num = m[1] || m[2] || String(chunks.length + 1);
      let body = m[3].trim();
      const ptMatch = body.match(/\[(\d(?:\.\d)?점)\]\s*$/);
      const points = ptMatch ? ptMatch[1] : "";
      if (ptMatch) body = body.slice(0, ptMatch.index).trim();
      current = {
        number: num,
        points,
        questionLines: [body],
        boxLines: [],
        choices: [],
        answer: "",
        solutionLines: [],
        mode: "question",
      };
      continue;
    }

    if (!current) {
      current = {
        number: "1",
        points: "",
        questionLines: [line],
        boxLines: [],
        choices: [],
        answer: "",
        solutionLines: [],
        mode: "question",
      };
      continue;
    }

    if (/^[〈<＜\[]?\s*보\s*기\s*[〉>＞\]]?$/.test(line)) {
      current.mode = "box";
      continue;
    }

    const ansMatch = line.match(/^(?:\[?\s*(?:정답|답)\s*\]?\s*[:：]?)\s*(.+)$/);
    if (ansMatch) {
      current.answer = ansMatch[1].trim();
      current.mode = "solution";
      continue;
    }

    const solMatch = line.match(/^(?:\[?\s*(?:해설|풀이)\s*\]?\s*[:：]?)\s*(.*)$/);
    if (solMatch) {
      current.mode = "solution";
      if (solMatch[1].trim()) current.solutionLines.push(solMatch[1].trim());
      continue;
    }

    if (current.mode !== "solution" && /[①②③④⑤]/.test(line)) {
      current.mode = "question";
      const parts = line
        .split(/(?=[①②③④⑤])/)
        .map(s => s.replace(/^[①②③④⑤]\s*/, "").trim())
        .filter(Boolean);
      for (const ch of parts) {
        if (current.choices.length < 5) current.choices.push(ch);
      }
      continue;
    }

    if (current.mode === "solution") {
      current.solutionLines.push(line);
    } else if (current.mode === "box" || /^(?:[ㄱㄴㄷㄹㅁ][.)]|[㉠-㉤])/.test(line)) {
      current.boxLines.push(line);
    } else {
      current.questionLines.push(line);
    }
  }
  if (current) chunks.push(current);

  return chunks
    .filter(c => c.questionLines.join("\n").trim().length > 0)
    .slice(0, 150)
    .map((c, idx) =>
      makeDraftFromPartial(
        {
          number: c.number,
          points: c.points || "4점",
          question: c.questionLines.join("\n").trim(),
          boxContent: c.boxLines.join("\n").trim(),
          choices: c.choices,
          answer: c.answer,
          solution: c.solutionLines.join("\n").trim(),
        },
        idx,
        defaults,
        fileName
      )
    );
}

/**
 * Main entry point: prepares any supported problem file for registration.
 * - PDF / Images (incl. HEIC): rendered to selectable pages for AI vision extraction + figure cropping.
 * - HWPX / DOCX / PPTX / XLSX / CSV / TEX / TXT / MD / JSON: parsed locally at 0 tokens (with rawText kept for optional AI enrichment).
 */
export async function prepareProblemUploadFile(
  file: File,
  defaults: ProblemFileParseDefaults
): Promise<PreparedProblemFile> {
  if (file.size > 30 * 1024 * 1024) {
    throw new Error("파일 크기는 30MB 이하로 올려 주세요.");
  }

  if (isLegacyHwpFile(file)) {
    throw new Error(
      "구형 바이너리 .hwp 파일은 브라우저에서 직접 읽을 수 없습니다. 한글에서 [다른 이름으로 저장 → .hwpx 또는 .pdf]로 저장해 올려 주세요."
    );
  }

  if (isPdfFile(file) || isImageFile(file)) {
    const pages = await readSource(file);
    return {
      kind: "visual_pages",
      fileName: file.name,
      formatLabel: isPdfFile(file) ? "PDF" : isHeicFile(file) ? "HEIC → 이미지" : "이미지",
      pages,
    };
  }

  if (isHwpxFile(file)) {
    const parsed = await parseHwpxFile(file);
    const examProblems = extractExamProblemsFromDocument(parsed);
    const drafts = examProblems.map((p, idx) =>
      makeDraftFromPartial(
        {
          number: p.number,
          points: p.points || "4점",
          question: p.question,
          boxContent: p.boxContent,
          choices: p.choices,
        },
        idx,
        defaults,
        file.name
      )
    );
    return {
      kind: "local_drafts",
      fileName: file.name,
      formatLabel: "한글(HWPX)",
      drafts,
      rawText: parsed.fullText.slice(0, 18000),
    };
  }

  if (isDocxFile(file)) {
    const parsed = await parseDocxFile(file);
    const examProblems = extractExamProblemsFromDocument(parsed);
    const drafts = examProblems.map((p, idx) =>
      makeDraftFromPartial(
        {
          number: p.number,
          points: p.points || "4점",
          question: p.question,
          boxContent: p.boxContent,
          choices: p.choices,
        },
        idx,
        defaults,
        file.name
      )
    );
    return {
      kind: "local_drafts",
      fileName: file.name,
      formatLabel: "워드(DOCX)",
      drafts,
      rawText: parsed.fullText.slice(0, 18000),
    };
  }

  if (isPptxFile(file)) {
    const parsed = await parsePptxText(file);
    const drafts = parsed.slides.flatMap(slide => {
      const extracted = parseTextProblemsLocally(slide, defaults, file.name);
      return extracted;
    });
    const renumbered = drafts.map((d, idx) => ({
      ...d,
      number: String(idx + 1),
    }));
    return {
      kind: "local_drafts",
      fileName: file.name,
      formatLabel: "파워포인트(PPTX)",
      drafts: renumbered,
      rawText: parsed.fullText.slice(0, 18000),
    };
  }

  if (isSpreadsheetFile(file)) {
    const { drafts, rawText } = await parseSpreadsheetProblems(file, defaults);
    return {
      kind: "local_drafts",
      fileName: file.name,
      formatLabel: "엑셀/CSV",
      drafts,
      rawText,
    };
  }

  if (isLatexOrTextFile(file)) {
    const text = await decodeTextFile(file);
    const drafts = parseTextProblemsLocally(text, defaults, file.name);
    const ext = file.name.split(".").pop()?.toUpperCase() || "TEXT";
    return {
      kind: "local_drafts",
      fileName: file.name,
      formatLabel: ext,
      drafts,
      rawText: text.slice(0, 18000),
    };
  }

  throw new Error(
    "지원하지 않는 파일 형식입니다. PDF, 이미지(JPG/PNG/WebP/HEIC), 한글(HWPX), 워드(DOCX), 파워포인트(PPTX), 엑셀/CSV, LaTeX(.tex), TXT/MD/JSON 파일을 올려 주세요."
  );
}

/**
 * Converts reviewed ProblemImportDraft items into MathProblemItem payloads ready for the store.
 */
export function draftsToMathProblems(
  drafts: ProblemImportDraft[]
): Omit<MathProblemItem, "id" | "createdAt">[] {
  return drafts
    .filter(d => d.selected && d.question.trim().length > 0)
    .map(d => ({
      title: d.title.trim() || `[${d.sourceLabel}] ${d.number}번`,
      grade: d.grade,
      gradeLabel: d.gradeLabel,
      subject: d.subject.trim() || inferSubjectByGradeLabel(d.gradeLabel),
      unit: d.unit.trim() || "미분류 단원",
      difficulty: d.difficulty,
      points: d.points.trim() || "4점",
      sourceKind: d.figureImageUrl ? "ocr" : "original",
      sourceCategory: d.sourceCategory,
      sourceLabel: d.sourceLabel.trim() || "직접 등록",
      sourceFileName: d.sourceFileName,
      question: d.question.trim(),
      boxContent: d.boxContent.trim(),
      choices: d.choices.map(c => c.trim()).filter(Boolean),
      answer: d.answer.trim() || "확인 필요",
      solution: d.solution.trim() || "등록된 문항입니다. 해설은 필요 시 직접 보완해 주세요.",
      figureImageUrl: d.figureImageUrl,
      figureSvg: d.figureSvg,
      verificationStatus: "manual_checked",
      verificationNote: `${PROBLEM_SOURCE_CATEGORY_LABELS[d.sourceCategory]} 등록 문항`,
    }));
}
