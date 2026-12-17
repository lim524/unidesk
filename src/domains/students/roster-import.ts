import * as XLSX from "xlsx";

export interface ImportedStudentDraft {
  id: string;
  className: string;
  name: string;
  grade: string;
  schoolName: string;
  parentKakaoName: string;
  parentPhone: string;
  aiMemo: string;
  sourceLabel?: string;
  selected: boolean;
}

export interface SpreadsheetParseOutcome {
  students: ImportedStudentDraft[];
  rawTextForAi: string;
  detectedSheets: string[];
}

type FieldKey =
  | "className"
  | "name"
  | "grade"
  | "schoolName"
  | "parentKakaoName"
  | "parentPhone"
  | "aiMemo";

const HEADER_RULES: Array<{ field: FieldKey; patterns: RegExp[] }> = [
  {
    field: "className",
    patterns: [/^반$/, /반\s*이름/, /반명/, /수업\s*반/, /클래스/, /^class/i, /소속\s*반/, /그룹/],
  },
  {
    field: "name",
    patterns: [
      /^이름$/,
      /학생\s*이름/,
      /학생명/,
      /원생명/,
      /성명/,
      /^학생$/,
      /^name$/i,
      /student\s*name/i,
    ],
  },
  {
    field: "grade",
    patterns: [/^학년$/, /^grade$/i, /연령/, /과정/],
  },
  {
    field: "schoolName",
    patterns: [/학교/, /^school/i, /출신교/],
  },
  {
    field: "parentKakaoName",
    patterns: [/카톡/, /학부모\s*성함/, /학부모명/, /보호자/, /어머님/, /아버님/, /parent\s*name/i],
  },
  {
    field: "parentPhone",
    patterns: [/전화/, /연락처/, /휴대폰/, /핸드폰/, /번호/, /phone/i, /tel/i, /mobile/i],
  },
  {
    field: "aiMemo",
    patterns: [/메모/, /비고/, /특이사항/, /참고/, /memo/i, /note/i],
  },
];

function matchHeaderField(header: string): FieldKey | null {
  const clean = header.replace(/\s+/g, " ").trim();
  if (!clean) return null;
  for (const rule of HEADER_RULES) {
    if (rule.patterns.some(re => re.test(clean))) {
      return rule.field;
    }
  }
  return null;
}

export function normalizeGrade(raw: string, classHint = ""): string {
  const text = `${raw || ""}`.trim();
  const explicit = text.match(/(초|중|고)\s*([1-6])/);
  if (explicit) return `${explicit[1]}${explicit[2]}`;
  if (/^[1-3]$/.test(text)) return `고${text}`;
  const fromClass = classHint.match(/(초|중|고)\s*([1-6])/);
  if (fromClass) return `${fromClass[1]}${fromClass[2]}`;
  return text.slice(0, 10) || "고1";
}

export function normalizePhone(raw: string): string {
  const digits = String(raw || "").replace(/[^\d]/g, "");
  if (digits.length === 11 && digits.startsWith("010")) {
    return `${digits.slice(0, 3)}-${digits.slice(3, 7)}-${digits.slice(7)}`;
  }
  if (digits.length === 10 && digits.startsWith("10")) {
    return `010-${digits.slice(2, 6)}-${digits.slice(6)}`;
  }
  return String(raw || "").trim().slice(0, 24);
}

function isLikelyGenericSheetName(name: string): boolean {
  return /^(sheet\s*\d+|시트\s*\d+|page\s*\d+|명단|학생|전체)$/i.test(name.trim());
}

/**
 * Parses Excel (.xlsx, .xls, .ods) and CSV/TSV files directly in the browser.
 * Returns structured drafts when standard headers exist, plus a compact text
 * representation so the caller can optionally invoke AI extraction for messy sheets.
 */
export async function parseSpreadsheetFile(
  file: File,
  defaultClassName: string
): Promise<SpreadsheetParseOutcome> {
  const isTextCsv = /\.(csv|tsv)$/i.test(file.name) || file.type === "text/csv";
  let workbook: XLSX.WorkBook;

  if (isTextCsv) {
    // Decode UTF-8 (with fallback to EUC-KR for legacy Korean Excel CSV exports)
    const buffer = await file.arrayBuffer();
    let decoded = new TextDecoder("utf-8").decode(buffer);
    if (decoded.includes("\uFFFD")) {
      try {
        decoded = new TextDecoder("euc-kr").decode(buffer);
      } catch {
        // keep UTF-8 result
      }
    }
    workbook = XLSX.read(decoded, { type: "string" });
  } else {
    const buffer = await file.arrayBuffer();
    workbook = XLSX.read(buffer, { type: "array" });
  }

  const students: ImportedStudentDraft[] = [];
  const rawChunks: string[] = [];

  for (const sheetName of workbook.SheetNames.slice(0, 12)) {
    const sheet = workbook.Sheets[sheetName];
    if (!sheet) continue;
    const rows = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, defval: "" });
    const nonEmptyRows = rows
      .map(r => (Array.isArray(r) ? r.map(cell => String(cell ?? "").trim()) : []))
      .filter(r => r.some(cell => cell.length > 0));

    if (!nonEmptyRows.length) continue;

    rawChunks.push(
      `[시트: ${sheetName}]\n` +
        nonEmptyRows
          .slice(0, 120)
          .map(r => r.join(" | "))
          .join("\n")
    );

    // Search first 10 rows for a recognizable header row
    let headerRowIdx = -1;
    let colMap: Partial<Record<FieldKey, number>> = {};

    for (let i = 0; i < Math.min(10, nonEmptyRows.length); i++) {
      const candidate: Partial<Record<FieldKey, number>> = {};
      let matches = 0;
      nonEmptyRows[i].forEach((cell, colIdx) => {
        const field = matchHeaderField(cell);
        if (field && candidate[field] === undefined) {
          candidate[field] = colIdx;
          matches++;
        }
      });
      if (candidate.name !== undefined && matches >= 1) {
        headerRowIdx = i;
        colMap = candidate;
        break;
      }
    }

    // Fallback: if 2-column sheet without headers like [반이름, 학생이름] or [학생이름, 학년]
    if (headerRowIdx === -1) continue;

    const sheetClassFallback = !isLikelyGenericSheetName(sheetName)
      ? sheetName.trim()
      : defaultClassName;

    let currentClass = sheetClassFallback;

    for (let r = headerRowIdx + 1; r < nonEmptyRows.length; r++) {
      const row = nonEmptyRows[r];
      const rawName = (colMap.name !== undefined ? row[colMap.name] : "")?.trim() || "";
      const rawClass = (colMap.className !== undefined ? row[colMap.className] : "")?.trim() || "";
      if (rawClass) currentClass = rawClass;
      if (!rawName || /^(이름|학생명|성명|합계|총원|계)$/.test(rawName)) continue;

      const resolvedClass = rawClass || currentClass || defaultClassName;
      const grade = normalizeGrade(colMap.grade !== undefined ? row[colMap.grade] : "", resolvedClass);
      const schoolName = (colMap.schoolName !== undefined ? row[colMap.schoolName] : "")?.trim() || "";
      const parentKakaoName =
        (colMap.parentKakaoName !== undefined ? row[colMap.parentKakaoName] : "")?.trim() ||
        `${rawName} 어머님`;
      const parentPhone = normalizePhone(colMap.parentPhone !== undefined ? row[colMap.parentPhone] : "");
      const aiMemo = (colMap.aiMemo !== undefined ? row[colMap.aiMemo] : "")?.trim() || "";

      students.push({
        id: crypto.randomUUID(),
        className: resolvedClass,
        name: rawName.slice(0, 30),
        grade,
        schoolName: schoolName.slice(0, 40),
        parentKakaoName: parentKakaoName.slice(0, 40),
        parentPhone,
        aiMemo: aiMemo.slice(0, 200),
        sourceLabel: `${file.name} (${sheetName})`,
        selected: true,
      });
    }
  }

  return {
    students,
    rawTextForAi: rawChunks.join("\n\n").slice(0, 18000),
    detectedSheets: workbook.SheetNames,
  };
}

/**
 * Lightweight local parser for clean plain text rosters (e.g. "고1 심화 A반: 홍길동, 김철수" or CSV lines).
 */
export function parsePlainTextLocally(
  text: string,
  defaultClassName: string,
  sourceLabel = "텍스트 입력"
): ImportedStudentDraft[] {
  const lines = text
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .map(l => l.trim())
    .filter(Boolean);

  const out: ImportedStudentDraft[] = [];
  let currentClass = defaultClassName;

  for (const line of lines) {
    // Pattern 1: "고1 심화 A반: 홍길동, 이영희, 박철수"
    const colonMatch = line.match(/^([^:,|]{2,30}반)\s*[:：]\s*(.+)$/);
    if (colonMatch) {
      currentClass = colonMatch[1].trim();
      const names = colonMatch[2]
        .split(/[,，/·]/)
        .map(s => s.trim())
        .filter(Boolean);
      for (const token of names) {
        const paren = token.match(/^([가-힣A-Za-z]{2,12})\s*(?:\(([^)]+)\))?$/);
        if (!paren) continue;
        const name = paren[1].trim();
        const extra = paren[2]?.trim() || "";
        const schoolMatch = extra.match(/([가-힣A-Za-z]+(?:초|중|고))/);
        out.push({
          id: crypto.randomUUID(),
          className: currentClass,
          name,
          grade: normalizeGrade(extra, currentClass),
          schoolName: schoolMatch?.[1] || "",
          parentKakaoName: `${name} 어머님`,
          parentPhone: normalizePhone(extra),
          aiMemo: "",
          sourceLabel,
          selected: true,
        });
      }
      continue;
    }

    // Pattern 2: Standalone class header line like "[고1 심화 A반]" or "고2 내신반"
    const classOnly = line.match(/^\[?([가-힣A-Za-z0-9·\s]{2,26}반)\]?$/);
    if (classOnly) {
      currentClass = classOnly[1].trim();
      continue;
    }

    // Pattern 3: Tab or comma separated row: "반이름, 학생명, 학년, 학교, 연락처"
    const cols = line.split(/[\t,|]/).map(s => s.trim());
    if (cols.length >= 2) {
      const firstIsClass = /반$/.test(cols[0]);
      const cls = firstIsClass ? cols[0] : currentClass;
      const name = firstIsClass ? cols[1] : cols[0];
      if (name && /^[가-힣]{2,5}$/.test(name) && !/^(이름|학생명|성명)$/.test(name)) {
        const rest = cols.slice(firstIsClass ? 2 : 1).join(" ");
        const phoneMatch = rest.match(/01[016789][-\s]?\d{3,4}[-\s]?\d{4}/);
        const schoolMatch = rest.match(/([가-힣A-Za-z]+(?:초|중|고))/);
        out.push({
          id: crypto.randomUUID(),
          className: cls || defaultClassName,
          name,
          grade: normalizeGrade(rest, cls),
          schoolName: schoolMatch?.[1] || "",
          parentKakaoName: `${name} 어머님`,
          parentPhone: phoneMatch ? normalizePhone(phoneMatch[0]) : "",
          aiMemo: "",
          sourceLabel,
          selected: true,
        });
      }
    }
  }

  return out;
}

export function downloadSampleRosterXlsx() {
  const rows = [
    ["반 이름", "학생 이름", "학년", "학교", "학부모 카톡명", "학부모 연락처", "메모"],
    ["고1 심화 A반", "홍길동", "고1", "세화고", "홍길동 어머님", "010-1234-5678", "이차함수 오답 점검"],
    ["고1 심화 A반", "김영희", "고1", "반포고", "김영희 어머님", "010-2345-6789", "서술형 우수"],
    ["고2 수1·수2 내신반", "이철수", "고2", "휘문고", "이철수 어머님", "010-3456-7890", "삼각함수 보강 필요"],
  ];
  const sheet = XLSX.utils.aoa_to_sheet(rows);
  sheet["!cols"] = [
    { wch: 20 },
    { wch: 12 },
    { wch: 8 },
    { wch: 12 },
    { wch: 16 },
    { wch: 16 },
    { wch: 24 },
  ];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, sheet, "학생명단");
  XLSX.writeFile(wb, "UNIDESK_학생명단_샘플.xlsx");
}
