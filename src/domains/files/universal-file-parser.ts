import JSZip from "jszip";
import { normalizeProblems, type ExamProblem, type ExamTable } from "@/domains/typing/typing-model";
import {
  normalizeGrade,
  normalizePhone,
  parseSpreadsheetFile,
  type ImportedStudentDraft,
} from "@/domains/students/roster-import";

export interface ParsedDocumentData {
  paragraphs: string[];
  tables: string[][][];
  fullText: string;
}

export interface CopilotAttachmentPayload {
  name: string;
  mimeType: string;
  base64?: string;
  extractedText?: string;
  summary?: string;
}

export const UNIVERSAL_ACCEPT =
  ".xlsx,.xls,.csv,.tsv,.ods,.hwpx,.docx,.pdf,.txt,.md,.heic,.heif,image/png,image/jpeg,image/webp,image/heic,image/heif,application/pdf,text/csv,text/plain";

export function isHeicFile(file: File): boolean {
  return /\.(heic|heif)$/i.test(file.name) || /^image\/(heic|heif)$/i.test(file.type);
}

export function isLegacyHwpFile(file: File): boolean {
  return /\.hwp$/i.test(file.name);
}

export function isHwpxFile(file: File): boolean {
  return /\.hwpx$/i.test(file.name);
}

export function isDocxFile(file: File): boolean {
  return /\.docx$/i.test(file.name);
}

export function isSpreadsheetFile(file: File): boolean {
  return /\.(xlsx|xls|csv|tsv|ods)$/i.test(file.name) || file.type === "text/csv";
}

export function isPdfFile(file: File): boolean {
  return /\.pdf$/i.test(file.name) || file.type === "application/pdf";
}

export function isImageFile(file: File): boolean {
  return (
    isHeicFile(file) ||
    /^image\/(png|jpeg|webp)$/i.test(file.type) ||
    /\.(png|jpe?g|webp)$/i.test(file.name)
  );
}

export function isTextLikeFile(file: File): boolean {
  return /\.(txt|md|json)$/i.test(file.name) || /^text\/(plain|markdown)$/.test(file.type);
}

/**
 * Converts iPhone HEIC/HEIF photos into standard JPEG in the browser on demand.
 */
export async function convertHeicIfNeeded(file: File): Promise<File> {
  if (!isHeicFile(file)) return file;
  const heicModule = await import("heic2any");
  const heic2any = heicModule.default ?? (heicModule as unknown as (opts: unknown) => Promise<Blob | Blob[]>);
  const converted = await heic2any({
    blob: file,
    toType: "image/jpeg",
    quality: 0.88,
  });
  const blob = Array.isArray(converted) ? converted[0] : converted;
  const nextName = file.name.replace(/\.(heic|heif)$/i, ".jpg");
  return new File([blob], nextName, { type: "image/jpeg" });
}

export async function decodeTextFile(file: File): Promise<string> {
  const buffer = await file.arrayBuffer();
  let text = new TextDecoder("utf-8").decode(buffer);
  if (text.includes("\uFFFD")) {
    try {
      text = new TextDecoder("euc-kr").decode(buffer);
    } catch {
      // keep utf-8
    }
  }
  return text;
}

/**
 * Best-effort conversion of Hancom Equation script (`hp:script`) into standard LaTeX.
 */
export function hancomScriptToLatex(raw: string): string {
  let s = String(raw || "").trim();
  if (!s) return "";

  // Helper: replace `{A} over {B}` supporting arbitrarily nested braces inside A and B
  const findGroupEnd = (str: string, openIdx: number): number => {
    let depth = 0;
    for (let i = openIdx; i < str.length; i++) {
      if (str[i] === "{") depth++;
      else if (str[i] === "}") {
        depth--;
        if (depth === 0) return i;
      }
    }
    return -1;
  };
  const findGroupStart = (str: string, closeIdx: number): number => {
    let depth = 0;
    for (let i = closeIdx; i >= 0; i--) {
      if (str[i] === "}") depth++;
      else if (str[i] === "{") {
        depth--;
        if (depth === 0) return i;
      }
    }
    return -1;
  };

  for (let pass = 0; pass < 8; pass++) {
    const m = /\}\s+over\s+\{/i.exec(s);
    if (!m) break;
    const leftClose = m.index;
    const rightOpen = m.index + m[0].length - 1;
    const leftOpen = findGroupStart(s, leftClose);
    const rightClose = findGroupEnd(s, rightOpen);
    if (leftOpen === -1 || rightClose === -1) break;
    const num = s.slice(leftOpen + 1, leftClose).trim();
    const den = s.slice(rightOpen + 1, rightClose).trim();
    s = `${s.slice(0, leftOpen)}\\frac{${num}}{${den}}${s.slice(rightClose + 1)}`;
  }

  s = s.replace(/([A-Za-z0-9]+)\s+over\s+([A-Za-z0-9]+)/gi, "\\frac{$1}{$2}");
  s = s.replace(/\broot\s+\{([^{}]+)\}\s+of\s+\{([^{}]+)\}/gi, "\\sqrt[$1]{$2}");
  s = s.replace(/\bsqrt\s*\{([^{}]+)\}/gi, "\\sqrt{$1}");
  s = s.replace(/\bleft\s*([(\[{|])/gi, "\\left$1").replace(/\bright\s*([)\]}|])/gi, "\\right$1");

  // Hancom accent / decoration commands (braced and bare forms), including arc/sector `arch`
  const accentRules: Array<[string, (inner: string) => string]> = [
    ["arch", inner => `\\overset{\\frown}{${inner}}`],
    ["dyad", inner => `\\overleftrightarrow{${inner}}`],
    ["vec", inner => `\\overrightarrow{${inner}}`],
    ["bar", inner => `\\overline{${inner}}`],
    ["hat", inner => `\\widehat{${inner}}`],
    ["check", inner => `\\check{${inner}}`],
    ["tilde", inner => `\\widetilde{${inner}}`],
    ["dot", inner => `\\dot{${inner}}`],
    ["ddot", inner => `\\ddot{${inner}}`],
    ["under", inner => `\\underline{${inner}}`],
    ["overbrace", inner => `\\overbrace{${inner}}`],
    ["rm", inner => `\\mathrm{${inner}}`],
  ];
  for (const [cmd, format] of accentRules) {
    const bracedRe = new RegExp(`(?<!\\\\)\\b${cmd}\\s*\\{([^{}]+)\\}`, "gi");
    const bareRe = new RegExp(`(?<!\\\\)\\b${cmd}\\s+([A-Za-z0-9']{1,6})\\b`, "gi");
    s = s.replace(bracedRe, (_, inner: string) => format(inner.trim()));
    s = s.replace(bareRe, (_, inner: string) => format(inner.trim()));
  }

  const tokenMap: Record<string, string> = {
    inf: "\\infty",
    le: "\\le",
    ge: "\\ge",
    ne: "\\ne",
    times: "\\times",
    div: "\\div",
    cdot: "\\cdot",
    pm: "\\pm",
    mp: "\\mp",
    sum: "\\sum",
    int: "\\int",
    lim: "\\lim",
    sin: "\\sin",
    cos: "\\cos",
    tan: "\\tan",
    log: "\\log",
    ln: "\\ln",
    alpha: "\\alpha",
    beta: "\\beta",
    gamma: "\\gamma",
    delta: "\\delta",
    theta: "\\theta",
    lambda: "\\lambda",
    mu: "\\mu",
    pi: "\\pi",
    rho: "\\rho",
    sigma: "\\sigma",
    phi: "\\phi",
    omega: "\\omega",
    DELTA: "\\Delta",
    THETA: "\\Theta",
    PI: "\\Pi",
    SIGMA: "\\Sigma",
    OMEGA: "\\Omega",
    DEG: "^{\\circ}",
    deg: "^{\\circ}",
    angle: "\\angle",
    triangle: "\\triangle",
    bot: "\\perp",
    parallel: "\\parallel",
    sim: "\\sim",
    cong: "\\cong",
    equiv: "\\equiv",
    approx: "\\approx",
    in: "\\in",
    notin: "\\notin",
    subset: "\\subset",
    subseteq: "\\subseteq",
    cup: "\\cup",
    cap: "\\cap",
    emptyset: "\\emptyset",
    larrow: "\\leftarrow",
    rarrow: "\\rightarrow",
    RARROW: "\\Rightarrow",
    LRARROW: "\\Leftrightarrow",
    lbrace: "\\{",
    rbrace: "\\}",
    langle: "\\langle",
    rangle: "\\rangle",
    cdots: "\\cdots",
    ldots: "\\ldots",
    therefore: "\\therefore",
    because: "\\because",
  };

  s = s.replace(/\+\-/g, "\\pm").replace(/\-\+/g, "\\mp").replace(/\-\>/g, "\\to").replace(/<\->/g, "\\leftrightarrow");
  s = s.replace(/(?<!\\)\b([A-Za-z]+)\b/g, (_, word: string) => tokenMap[word] ?? word);
  s = s.replace(/`/g, " ").replace(/\s{2,}/g, " ").trim();
  return s;
}

function collectHwpxParagraphText(pEl: Element): string {
  const parts: string[] = [];
  const walk = (node: Node) => {
    if (node.nodeType !== 1) return;
    const el = node as Element;
    const name = el.localName;
    if (name === "tbl") return; // tables handled separately
    if (name === "t") {
      parts.push(el.textContent ?? "");
      return;
    }
    if (name === "lineBreak") {
      parts.push("\n");
      return;
    }
    if (name === "equation") {
      const scriptEl = Array.from(el.getElementsByTagName("*")).find(n => n.localName === "script");
      const latex = hancomScriptToLatex(scriptEl?.textContent ?? "");
      if (latex) parts.push(`$${latex}$`);
      return;
    }
    for (const child of Array.from(el.childNodes)) walk(child);
  };
  walk(pEl);
  return parts.join("").replace(/[ \t]+/g, " ").trim();
}

/**
 * Parses Hancom `.hwpx` documents completely in the browser (paragraphs, tables, and equations).
 */
export async function parseHwpxFile(file: File): Promise<ParsedDocumentData> {
  const zip = await JSZip.loadAsync(await file.arrayBuffer());
  const sectionPaths = Object.keys(zip.files)
    .filter(p => /^Contents\/section\d+\.xml$/i.test(p) && !zip.files[p].dir)
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));

  if (!sectionPaths.length) {
    throw new Error("올바른 HWPX 문서가 아닙니다. (Contents/section0.xml 없음)");
  }

  const paragraphs: string[] = [];
  const tables: string[][][] = [];
  const parser = new DOMParser();

  for (const path of sectionPaths) {
    const xmlStr = await zip.file(path)!.async("string");
    const doc = parser.parseFromString(xmlStr, "application/xml");
    const allElements = Array.from(doc.getElementsByTagName("*"));

    // Extract tables first
    for (const el of allElements) {
      if (el.localName !== "tbl") continue;
      // Skip nested tables inside another table to avoid duplication
      let parent = el.parentElement;
      let nested = false;
      while (parent) {
        if (parent.localName === "tbl") {
          nested = true;
          break;
        }
        parent = parent.parentElement;
      }
      if (nested) continue;

      const rows: string[][] = [];
      for (const child of Array.from(el.children)) {
        if (child.localName !== "tr") continue;
        const cells: string[] = [];
        for (const tc of Array.from(child.children)) {
          if (tc.localName !== "tc") continue;
          const cellParas = Array.from(tc.getElementsByTagName("*"))
            .filter(n => n.localName === "p")
            .map(collectHwpxParagraphText)
            .filter(Boolean);
          cells.push(cellParas.join("\n"));
        }
        if (cells.length) rows.push(cells);
      }
      if (rows.length) {
        tables.push(rows);
      }
    }

    // Extract top-level paragraphs (not inside a table cell)
    for (const el of allElements) {
      if (el.localName !== "p") continue;
      let parent = el.parentElement;
      let insideTable = false;
      while (parent) {
        if (parent.localName === "tc" || parent.localName === "tbl") {
          insideTable = true;
          break;
        }
        parent = parent.parentElement;
      }
      if (insideTable) continue;
      const text = collectHwpxParagraphText(el);
      if (text) paragraphs.push(text);
    }
  }

  const tableStrings = tables.map((t, idx) => {
    const body = t.map(row => row.map(c => c.replace(/\n/g, " ")).join(" | ")).join("\n");
    return `[표 ${idx + 1}]\n${body}`;
  });

  const fullText = [...paragraphs, ...tableStrings].join("\n").trim();
  return { paragraphs, tables, fullText };
}

function collectDocxParagraphText(pEl: Element): string {
  const parts: string[] = [];
  const walk = (node: Node) => {
    if (node.nodeType !== 1) return;
    const el = node as Element;
    const name = el.localName;
    if (name === "t") {
      parts.push(el.textContent ?? "");
      return;
    }
    if (name === "br" || name === "cr") {
      parts.push("\n");
      return;
    }
    if (name === "tab") {
      parts.push(" ");
      return;
    }
    if (name === "oMath" || name === "oMathPara") {
      const mathTexts = Array.from(el.getElementsByTagName("*"))
        .filter(n => n.localName === "t")
        .map(n => n.textContent ?? "")
        .join("")
        .trim();
      if (mathTexts) parts.push(`$${mathTexts}$`);
      return;
    }
    for (const child of Array.from(el.childNodes)) walk(child);
  };
  walk(pEl);
  return parts.join("").replace(/[ \t]+/g, " ").trim();
}

/**
 * Parses Word `.docx` documents completely in the browser (paragraphs, tables, OMML text).
 */
export async function parseDocxFile(file: File): Promise<ParsedDocumentData> {
  const zip = await JSZip.loadAsync(await file.arrayBuffer());
  const docFile = zip.file("word/document.xml");
  if (!docFile) {
    throw new Error("올바른 Word(.docx) 문서가 아닙니다.");
  }

  const xmlStr = await docFile.async("string");
  const doc = new DOMParser().parseFromString(xmlStr, "application/xml");
  const body = Array.from(doc.getElementsByTagName("*")).find(n => n.localName === "body");
  if (!body) return { paragraphs: [], tables: [], fullText: "" };

  const paragraphs: string[] = [];
  const tables: string[][][] = [];

  for (const child of Array.from(body.children)) {
    if (child.localName === "p") {
      const text = collectDocxParagraphText(child);
      if (text) paragraphs.push(text);
    } else if (child.localName === "tbl") {
      const rows: string[][] = [];
      for (const tr of Array.from(child.children)) {
        if (tr.localName !== "tr") continue;
        const cells: string[] = [];
        for (const tc of Array.from(tr.children)) {
          if (tc.localName !== "tc") continue;
          const cellParas = Array.from(tc.children)
            .filter(n => n.localName === "p")
            .map(collectDocxParagraphText)
            .filter(Boolean);
          cells.push(cellParas.join("\n"));
        }
        if (cells.length) rows.push(cells);
      }
      if (rows.length) tables.push(rows);
    }
  }

  const tableStrings = tables.map((t, idx) => {
    const bodyStr = t.map(row => row.map(c => c.replace(/\n/g, " ")).join(" | ")).join("\n");
    return `[표 ${idx + 1}]\n${bodyStr}`;
  });

  const fullText = [...paragraphs, ...tableStrings].join("\n").trim();
  return { paragraphs, tables, fullText };
}

/**
 * Extracts structured student rows from tables found in `.hwpx` or `.docx` files (0 tokens!).
 */
export function extractRosterFromDocumentTables(
  tables: string[][][],
  defaultClassName: string,
  sourceLabel: string
): ImportedStudentDraft[] {
  const HEADER_PATTERNS: Record<string, RegExp[]> = {
    className: [/^반$/, /반\s*이름/, /반명/, /수업\s*반/, /클래스/, /^class/i],
    name: [/^이름$/, /학생\s*이름/, /학생명/, /원생명/, /성명/, /^학생$/, /^name$/i],
    grade: [/^학년$/, /^grade$/i],
    schoolName: [/학교/, /^school/i],
    parentKakaoName: [/카톡/, /학부모\s*성함/, /학부모명/, /보호자/, /어머님/],
    parentPhone: [/전화/, /연락처/, /휴대폰/, /핸드폰/, /번호/, /phone/i, /tel/i],
    aiMemo: [/메모/, /비고/, /특이사항/, /참고/],
  };

  const matchField = (cell: string) => {
    const clean = cell.replace(/\s+/g, " ").trim();
    for (const [key, res] of Object.entries(HEADER_PATTERNS)) {
      if (res.some(re => re.test(clean))) return key;
    }
    return null;
  };

  const students: ImportedStudentDraft[] = [];

  for (const table of tables) {
    if (table.length < 2) continue;
    let headerIdx = -1;
    let colMap: Record<string, number> = {};

    for (let r = 0; r < Math.min(5, table.length); r++) {
      const candidate: Record<string, number> = {};
      table[r].forEach((cell, cIdx) => {
        const field = matchField(cell);
        if (field && candidate[field] === undefined) candidate[field] = cIdx;
      });
      if (candidate.name !== undefined) {
        headerIdx = r;
        colMap = candidate;
        break;
      }
    }
    if (headerIdx === -1) continue;

    let currentClass = defaultClassName;
    for (let r = headerIdx + 1; r < table.length; r++) {
      const row = table[r];
      const rawName = (row[colMap.name] ?? "").trim();
      const rawClass = colMap.className !== undefined ? (row[colMap.className] ?? "").trim() : "";
      if (rawClass) currentClass = rawClass;
      if (!rawName || /^(이름|학생명|성명|합계|총원|계)$/.test(rawName)) continue;

      const cls = rawClass || currentClass || defaultClassName;
      students.push({
        id: crypto.randomUUID(),
        className: cls.slice(0, 40),
        name: rawName.slice(0, 30),
        grade: normalizeGrade(colMap.grade !== undefined ? row[colMap.grade] ?? "" : "", cls),
        schoolName: (colMap.schoolName !== undefined ? row[colMap.schoolName] ?? "" : "").trim().slice(0, 40),
        parentKakaoName:
          (colMap.parentKakaoName !== undefined ? row[colMap.parentKakaoName] ?? "" : "").trim().slice(0, 40) ||
          `${rawName} 어머님`,
        parentPhone: normalizePhone(colMap.parentPhone !== undefined ? row[colMap.parentPhone] ?? "" : ""),
        aiMemo: (colMap.aiMemo !== undefined ? row[colMap.aiMemo] ?? "" : "").trim().slice(0, 200),
        sourceLabel,
        selected: true,
      });
    }
  }

  return students;
}

/**
 * Extracts editable ExamProblem items from parsed `.hwpx` or `.docx` exam files directly (0 tokens!).
 */
export function extractExamProblemsFromDocument(doc: ParsedDocumentData): ExamProblem[] {
  // Collect all text lines (including cells of layout tables used in 2-col HWPX/DOCX exams)
  const candidateBlocks: string[] = [...doc.paragraphs];
  const dataTables: ExamTable[] = [];

  for (const tbl of doc.tables) {
    const flatText = tbl.flat().join("\n");
    const looksLikeProblemLayout = /(?:^|\n)\s*\d{1,2}\.\s+\S/.test(flatText);
    if (looksLikeProblemLayout) {
      // Exam 2-column layout table: read left column top-to-bottom, then right column
      const colCount = tbl[0]?.length ?? 1;
      for (let col = 0; col < colCount; col++) {
        for (const row of tbl) {
          const cell = (row[col] ?? "").trim();
          if (cell) candidateBlocks.push(cell);
        }
      }
    } else if (tbl.length >= 2 && (tbl[0]?.length ?? 0) >= 2 && tbl.length <= 20) {
      const width = tbl[0].length;
      const uniform = tbl.every(r => r.length === width);
      if (uniform) {
        dataTables.push({ caption: "", rows: tbl });
      }
    }
  }

  const lines = candidateBlocks
    .join("\n")
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .map(l => l.trim())
    .filter(Boolean);

  type RawItem = {
    number: string;
    points: string;
    questionLines: string[];
    boxLines: string[];
    choices: string[];
    inBox: boolean;
  };

  const items: RawItem[] = [];
  let current: RawItem | null = null;

  for (const line of lines) {
    const startMatch = line.match(/^(\d{1,2})\.\s+(.+)$/);
    if (startMatch) {
      if (current) items.push(current);
      let body = startMatch[2].trim();
      const ptMatch = body.match(/\[(\d(?:\.\d)?점)\]\s*$/);
      const points = ptMatch ? ptMatch[1] : "";
      if (ptMatch) body = body.slice(0, ptMatch.index).trim();
      current = { number: startMatch[1], points, questionLines: [body], boxLines: [], choices: [], inBox: false };
      continue;
    }

    if (!current) continue;

    if (/^[〈<＜]\s*보기\s*[〉>＞]$/.test(line)) {
      current.inBox = true;
      continue;
    }

    // Inline circled choices like "① 1 ② 2 ③ 3 ④ 4 ⑤ 5"
    if (/[①②③④⑤]/.test(line)) {
      current.inBox = false;
      const chunks = line
        .split(/(?=[①②③④⑤])/)
        .map(s => s.replace(/^[①②③④⑤]\s*/, "").trim())
        .filter(Boolean);
      for (const ch of chunks) {
        if (current.choices.length < 5) current.choices.push(ch);
      }
      continue;
    }

    if (current.inBox || /^(?:[ㄱㄴㄷㄹㅁ][.)]|[㉠-㉤])/.test(line)) {
      current.boxLines.push(line);
    } else {
      current.questionLines.push(line);
    }
  }
  if (current) items.push(current);

  if (!items.length && lines.length > 0) {
    // Fallback: import entire document text as problem #1 so user can split/edit
    items.push({
      number: "1",
      points: "",
      questionLines: lines.slice(0, 40),
      boxLines: [],
      choices: [],
      inBox: false,
    });
  }

  return normalizeProblems(
    items.slice(0, 100).map((it, idx) => ({
      number: it.number || String(idx + 1),
      points: it.points,
      question: it.questionLines.join("\n").trim(),
      boxContent: it.boxLines.join("\n").trim(),
      choices: it.choices,
      boxLayout: it.boxLines.length ? "box" : "none",
      tables: idx === 0 && dataTables.length ? dataTables.slice(0, 6) : [],
    }))
  );
}

/**
 * Extracts text from a PDF file locally using pdfjs-dist (up to 10 pages) for Copilot context.
 */
async function extractPdfText(file: File, maxPages = 10): Promise<string> {
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = "/typing/pdf.worker.min.mjs";
  const task = pdfjs.getDocument({
    wasmUrl: "/typing/wasm/",
    cMapUrl: "/typing/cmaps/",
    cMapPacked: true,
    standardFontDataUrl: "/typing/standard_fonts/",
    data: new Uint8Array(await file.arrayBuffer()),
  });
  try {
    const pdf = await task.promise;
    const chunks: string[] = [];
    const limit = Math.min(maxPages, pdf.numPages);
    for (let i = 1; i <= limit; i++) {
      const page = await pdf.getPage(i);
      const tc = await page.getTextContent();
      const pageText = tc.items
        .map(item => ("str" in item ? item.str : ""))
        .join(" ")
        .replace(/\s+/g, " ")
        .trim();
      if (pageText) chunks.push(`[${i}쪽] ${pageText}`);
      page.cleanup();
    }
    return chunks.join("\n\n").slice(0, 16000);
  } finally {
    await task.destroy();
  }
}

/**
 * Prepares any supported file (Excel, CSV, HWPX, DOCX, PDF, Image/HEIC, TXT) for Global Copilot.
 * Keeps payloads strictly compact to stay safely below Vercel's 4.5MB serverless limit.
 */
export async function prepareCopilotAttachment(file: File): Promise<CopilotAttachmentPayload> {
  if (file.size > 30 * 1024 * 1024) {
    throw new Error("파일 크기는 30MB 이하로 올려 주세요.");
  }

  if (isLegacyHwpFile(file)) {
    throw new Error(
      "구형 바이너리 .hwp 파일은 브라우저에서 직접 읽을 수 없습니다. 한글에서 [다른 이름으로 저장 → .hwpx 또는 .pdf]로 저장해 올려 주세요."
    );
  }

  if (isSpreadsheetFile(file)) {
    const parsed = await parseSpreadsheetFile(file, "신규 반");
    return {
      name: file.name,
      mimeType: file.type || "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      extractedText: parsed.rawTextForAi.slice(0, 16000),
      summary: `시트 ${parsed.detectedSheets.length}개 · 텍스트 추출 완료`,
    };
  }

  if (isHwpxFile(file)) {
    const parsed = await parseHwpxFile(file);
    return {
      name: file.name,
      mimeType: "application/hwp+zip",
      extractedText: parsed.fullText.slice(0, 16000),
      summary: `HWPX 문단 ${parsed.paragraphs.length}개 · 표 ${parsed.tables.length}개 추출`,
    };
  }

  if (isDocxFile(file)) {
    const parsed = await parseDocxFile(file);
    return {
      name: file.name,
      mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      extractedText: parsed.fullText.slice(0, 16000),
      summary: `DOCX 문단 ${parsed.paragraphs.length}개 · 표 ${parsed.tables.length}개 추출`,
    };
  }

  if (isTextLikeFile(file)) {
    const text = await decodeTextFile(file);
    return {
      name: file.name,
      mimeType: file.type || "text/plain",
      extractedText: text.slice(0, 16000),
      summary: `텍스트 ${text.length.toLocaleString()}자 로드`,
    };
  }

  if (isPdfFile(file)) {
    const { readSource } = await import("@/domains/typing/typing-upload");
    const [text, pages] = await Promise.all([
      extractPdfText(file, 10).catch(() => ""),
      readSource(file).catch(() => []),
    ]);
    return {
      name: file.name,
      mimeType: "image/jpeg",
      base64: pages[0]?.image,
      extractedText: text || undefined,
      summary: text ? `PDF 텍스트 + 1쪽 이미지 추출` : `PDF 1쪽 이미지 변환 완료`,
    };
  }

  if (isImageFile(file)) {
    const normalized = await convertHeicIfNeeded(file);
    const { imageData } = await import("@/domains/typing/typing-upload");
    const dataUrl = await imageData(normalized, 1600);
    return {
      name: normalized.name,
      mimeType: "image/jpeg",
      base64: dataUrl,
      summary: isHeicFile(file) ? "HEIC → JPEG 자동 변환 완료" : "이미지 준비 완료",
    };
  }

  throw new Error("지원하지 않는 파일 형식입니다. (엑셀, CSV, HWPX, DOCX, PDF, JPG/PNG/WebP/HEIC, TXT 지원)");
}
