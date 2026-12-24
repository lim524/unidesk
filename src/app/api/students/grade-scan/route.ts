import { NextRequest, NextResponse } from "next/server";
import { callGeminiJson, hasGeminiApiKey } from "@/core/ai/model-router";
import { refundApiPoints, requireApiAccess } from "@/core/server/api-guard";

export const runtime = "nodejs";
export const maxDuration = 45;

const GRADE_SCAN_POINTS = 3;

interface ExtractedWrongProblem {
  number?: string;
  unit?: string;
  difficulty?: "기본" | "중" | "상" | "킬러";
  title?: string;
  question: string;
  boxContent?: string;
  choices?: string[];
  answer?: string;
  solution?: string;
}

interface GradeScanAiPayload {
  bookTitle?: string;
  pageHint?: string;
  totalChecked?: number;
  wrongCount?: number;
  wrongUnits?: string[];
  summaryComment?: string;
  wrongProblems?: ExtractedWrongProblem[];
}

export async function POST(req: NextRequest) {
  let body: {
    imageBase64?: string;
    mimeType?: string;
    studentName?: string;
    bookTitle?: string;
    grade?: string;
  } = {};

  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "잘못된 요청 형식입니다." }, { status: 400 });
  }

  const imageBase64 = String(body.imageBase64 || "").trim();
  const mimeType = String(body.mimeType || "image/jpeg").trim();
  if (!imageBase64 || imageBase64.length < 100) {
    return NextResponse.json({ error: "채점된 교재 또는 시험지 사진을 첨부해 주세요." }, { status: 400 });
  }

  if (!hasGeminiApiKey()) {
    return NextResponse.json(
      {
        error: "서버에 GEMINI_API_KEY가 설정되어 있지 않아 채점 사진 분석을 실행할 수 없습니다.",
        code: "AI_NOT_CONFIGURED",
      },
      { status: 503 }
    );
  }

  const guard = await requireApiAccess(req, {
    action: "workbook_grade_scan",
    points: GRADE_SCAN_POINTS,
    rateLimit: { max: 12, windowSeconds: 60 },
  });
  if (!guard.ok) return guard.response;

  const studentName = String(body.studentName || "").trim();
  const bookTitleHint = String(body.bookTitle || "").trim();
  const gradeHint = String(body.grade || "고1").trim();

  const systemInstruction = `당신은 대한민국 초·중·고 수학 학원 전문 채점 판독 AI입니다.
학생이 풀고 채점한 시중 문제집(쎈, 마플시너지, RPM, 개념원리 등)이나 시험지 사진을 보고,
빨간펜·파란펜·연필 등으로 **틀렸다고 표시된 문항(X, 빗금 /, 별표 ★, 체크표시, 세모 △, 오답 동그라미 등)**만 정확히 골라내세요.

규칙:
1. 맞은 문제(O 표시)는 wrongProblems에 넣지 마세요.
2. 틀린 문항이 명확하지 않으면 페이지에서 가장 눈에 띄는 미해결/표시 문항을 추출하되, 억지로 지어내지 마세요.
3. 모든 수학 수식은 LaTeX 인라인 $...$ 형식으로 정확히 타이핑하세요 (예: $f(x)=x^2-2x+3$, $\\frac{1}{2}$).
4. 각 틀린 문항의 한국 교육과정 단원명(unit, 예: "이차함수의 최대·최소", "삼각함수의 활용", "분수의 덧셈과 뺄셈")을 정확히 분류하고, wrongUnits 배열에 중복 없이 정리하세요.
5. 반드시 JSON 객체만 반환하세요:
{
  "bookTitle": "추정 교재명 또는 힌트",
  "pageHint": "페이지 번호(보이면 예: p.74, 안 보이면 빈 문자열)",
  "totalChecked": 6,
  "wrongCount": 2,
  "wrongUnits": ["단원명1", "단원명2"],
  "summaryComment": "학부모/선생님용 1줄 취약점 요약",
  "wrongProblems": [
    {
      "number": "0421",
      "unit": "이차함수의 최대·최소",
      "difficulty": "중",
      "title": "이차함수의 제한된 범위 최솟값",
      "question": "문제 본문 (LaTeX 포함)",
      "boxContent": "<보기> 내용이 있으면 작성, 없으면 빈 문자열",
      "choices": ["선지1", "선지2", "선지3", "선지4", "선지5"],
      "answer": "정답(알 수 있으면 기입, 아니면 빈 문자열)",
      "solution": "간단한 핵심 풀이(선택)"
    }
  ]
}`;

  const userPrompt = [
    studentName ? `학생: ${studentName}` : "",
    `학년: ${gradeHint}`,
    bookTitleHint ? `교재명 힌트: ${bookTitleHint}` : "",
    "위 채점 사진에서 틀린 문항과 취약 단원을 JSON으로 추출해 주세요.",
  ]
    .filter(Boolean)
    .join("\n");

  const aiRes = await callGeminiJson<GradeScanAiPayload>({
    task: "vision_extract",
    systemInstruction,
    userPrompt,
    imageBase64,
    imageMimeType: mimeType,
    temperature: 0.15,
    maxOutputTokens: 6144,
    timeoutMs: 35_000,
  });

  if (!aiRes.ok || !aiRes.data) {
    const refundedBalance = await refundApiPoints(
      req,
      guard,
      "workbook_grade_scan",
      GRADE_SCAN_POINTS,
      "채점 사진 오답 추출 실패 자동 환불"
    );
    return NextResponse.json(
      {
        error: "채점 사진을 판독하지 못했습니다. 조명이 밝고 글자가 선명한 사진으로 다시 시도해 주세요. 차감된 포인트는 자동 환불되었습니다.",
        refundedPoints: GRADE_SCAN_POINTS,
        pointsBalance: refundedBalance ?? guard.pointsBalance,
      },
      { status: 502, headers: guard.rateLimitHeaders }
    );
  }

  const raw = aiRes.data;
  const wrongProblems = Array.isArray(raw.wrongProblems)
    ? raw.wrongProblems
        .filter(p => p && typeof p.question === "string" && p.question.trim().length > 0)
        .map((p, idx) => ({
          number: String(p.number || `${idx + 1}`).trim(),
          unit: String(p.unit || "취약 단원").trim(),
          difficulty: (["기본", "중", "상", "킬러"].includes(String(p.difficulty))
            ? p.difficulty
            : "중") as "기본" | "중" | "상" | "킬러",
          title: String(p.title || `${p.unit || "오답"} ${p.number || idx + 1}번`).trim(),
          question: p.question.trim(),
          boxContent: typeof p.boxContent === "string" ? p.boxContent.trim() : "",
          choices: Array.isArray(p.choices)
            ? p.choices.map(c => String(c || "").trim()).filter(Boolean).slice(0, 5)
            : [],
          answer: typeof p.answer === "string" ? p.answer.trim() : "",
          solution: typeof p.solution === "string" ? p.solution.trim() : "",
        }))
    : [];

  const wrongUnits = Array.from(
    new Set(
      [
        ...(Array.isArray(raw.wrongUnits) ? raw.wrongUnits : []),
        ...wrongProblems.map(p => p.unit),
      ]
        .map(u => String(u || "").trim())
        .filter(Boolean)
    )
  );

  const wrongCount = Math.max(
    wrongProblems.length,
    Number.isFinite(Number(raw.wrongCount)) ? Number(raw.wrongCount) : 0
  );
  const totalChecked = Math.max(
    wrongCount,
    Number.isFinite(Number(raw.totalChecked)) ? Number(raw.totalChecked) : wrongCount
  );

  return NextResponse.json(
    {
      ok: true,
      bookTitle: String(raw.bookTitle || bookTitleHint || "시중 교재").trim(),
      pageHint: String(raw.pageHint || "").trim(),
      totalChecked,
      wrongCount,
      wrongUnits,
      summaryComment: String(raw.summaryComment || "").trim(),
      wrongProblems,
      modelUsed: aiRes.modelUsed,
      pointsCharged: GRADE_SCAN_POINTS,
      pointsBalance: guard.pointsBalance,
    },
    { headers: guard.rateLimitHeaders }
  );
}
