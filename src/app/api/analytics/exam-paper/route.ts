import { NextRequest, NextResponse } from "next/server";
import { callGeminiJson } from "@/core/ai/model-router";
import { requireApiAccess } from "@/core/server/api-guard";
import {
  createSampleExamAnalysis,
  sanitizeExamAnalysisReport,
} from "@/domains/analytics/analytics-engine";
import type { ExamAnalysisReport } from "@/core/types";

export const maxDuration = 60;

interface ExamPaperAnalyzeRequest {
  title?: string;
  schoolName?: string;
  grade?: string;
  semester?: string;
  subject?: string;
  notes?: string;
  extractedText?: string;
  imageBase64?: string;
  imageMimeType?: string;
  filename?: string;
}

function buildFallbackAnalysis(body: ExamPaperAnalyzeRequest): ExamAnalysisReport {
  const base = createSampleExamAnalysis();
  const inferredTitle =
    body.title?.trim() ||
    (body.filename ? body.filename.replace(/\.[^.]+$/, "") : "") ||
    `${body.schoolName || "우리 학교"} ${body.grade || "고1"} ${body.semester || "중간고사"} ${body.subject || "수학"}`;

  const text = `${body.notes || ""}\n${body.extractedText || ""}`.trim();
  const hasHighDiff = /어려|킬러|모의고사|변별력|심화|고난도/.test(text);
  const hasEasyDiff = /쉬움|평이|기본|교과서 위주/.test(text);

  const overallDifficulty = hasHighDiff ? 8.6 : hasEasyDiff ? 5.8 : 7.4;
  const grade1 = hasHighDiff ? 86 : hasEasyDiff ? 94 : 90;

  return sanitizeExamAnalysisReport(
    {
      ...base,
      id: `exam-anl-${Date.now()}`,
      title: inferredTitle,
      schoolName: body.schoolName?.trim() || base.schoolName,
      grade: body.grade?.trim() || base.grade,
      semester: body.semester?.trim() || base.semester,
      subject: body.subject?.trim() || base.subject,
      overallDifficulty,
      expectedCutoffs: {
        grade1,
        grade2: Math.max(50, grade1 - 9),
        grade3: Math.max(40, grade1 - 19),
      },
      headline: body.notes?.trim()
        ? `${inferredTitle} — ${body.notes.trim().slice(0, 110)}`
        : `${inferredTitle}의 단원별 배점 비중, 난이도 분포 및 6축 출제 DNA를 구조화했습니다.`,
      sourceFileName: body.filename || undefined,
    },
    {
      title: inferredTitle,
      schoolName: body.schoolName,
      grade: body.grade,
      subject: body.subject,
      sourceFileName: body.filename,
      modelUsed: "structured-fallback",
    }
  );
}

export async function POST(req: NextRequest) {
  const guard = await requireApiAccess(req, {
    action: "analytics_exam_paper",
    points: 5,
    rateLimit: { max: 12, windowSeconds: 60 },
  });
  if (!guard.ok) return guard.response;

  let body: ExamPaperAnalyzeRequest;
  try {
    body = (await req.json()) as ExamPaperAnalyzeRequest;
  } catch {
    return NextResponse.json(
      { error: "요청 형식이 올바르지 않습니다." },
      { status: 400, headers: guard.rateLimitHeaders }
    );
  }

  const hasContent = Boolean(
    body.imageBase64 || body.extractedText?.trim() || body.notes?.trim() || body.title?.trim()
  );
  if (!hasContent) {
    return NextResponse.json(
      { error: "시험지 파일(PDF/사진/문서)이나 시험명·내용을 입력해 주세요." },
      { status: 400, headers: guard.rateLimitHeaders }
    );
  }

  const systemInstruction = `당신은 대한민국 상위권 입시 학원의 수석 시험지 분석 전문가입니다.
제공된 시험지(이미지 또는 추출 텍스트, 선생님 메모)를 정밀 분석하여 반드시 순수 JSON 객체 하나만 반환하세요.

반환 JSON 스키마:
{
  "title": "시험 전체 제목 (예: 세화고 1학년 1학기 중간고사 수학)",
  "schoolName": "학교명",
  "grade": "학년 (예: 고1, 중3)",
  "semester": "시험 구분 (예: 1학기 중간고사)",
  "subject": "과목명 (예: 공통수학1, 수학I, 영어)",
  "totalQuestions": 22,
  "totalPoints": 100,
  "overallDifficulty": 7.8,
  "hitRatePct": 85.0,
  "expectedCutoffs": { "grade1": 89, "grade2": 80, "grade3": 70 },
  "prevYearDiffNote": "전년/일반 시험 대비 난이도 및 변별력 변화 한 줄 요약",
  "headline": "학부모·강사가 한눈에 이해하는 핵심 총평 1~2문장",
  "keyFindings": ["핵심 분석 포인트 1", "핵심 분석 포인트 2", "핵심 분석 포인트 3"],
  "strategyTips": ["다음 시험/기말고사 1등급 공략 전략 1", "전략 2", "전략 3"],
  "questionTypes": {
    "objectiveCount": 17,
    "objectivePoints": 76,
    "shortAnswerCount": 2,
    "shortAnswerPoints": 8,
    "essayCount": 3,
    "essayPoints": 16
  },
  "unitBreakdown": [
    { "unit": "단원명", "questionCount": 5, "points": 24, "sharePct": 24, "avgDifficulty": "상" }
  ],
  "difficultyBreakdown": [
    { "level": "하", "count": 5, "points": 20, "sharePct": 20 },
    { "level": "중", "count": 9, "points": 38, "sharePct": 38 },
    { "level": "상", "count": 5, "points": 26, "sharePct": 26 },
    { "level": "킬러", "count": 3, "points": 16, "sharePct": 16 }
  ],
  "dnaAxes": [
    { "label": "개념 이해", "score": 78, "baseline": 70 },
    { "label": "계산량", "score": 84, "baseline": 68 },
    { "label": "조건 해석", "score": 90, "baseline": 65 },
    { "label": "자료·그래프", "score": 80, "baseline": 64 },
    { "label": "응용·변형", "score": 88, "baseline": 62 },
    { "label": "시간 압박", "score": 85, "baseline": 66 }
  ],
  "questionMap": [
    { "number": "1", "type": "객관식", "unit": "단원명", "difficulty": "하", "points": 3.5, "concept": "핵심 개념", "trapNote": "선택적 함정 포인트" }
  ]
}

규칙:
- difficulty / avgDifficulty 는 반드시 "하" | "중" | "상" | "킬러" 중 하나만 사용하세요.
- questionMap.type 은 반드시 "객관식" | "단답형" | "서술형" 중 하나만 사용하세요.
- unitBreakdown의 sharePct 합계와 difficultyBreakdown의 sharePct 합계는 각각 100이 되도록 맞추세요.
- dnaAxes는 반드시 6개 축(0~100 점수)으로 구성하세요.
- 시험지에 문항이 보이면 문항 번호별로 정확히 questionMap을 채우고, 일부만 보이면 파악된 문항과 전체 구조를 합리적으로 반영하세요.`;

  const userPrompt = [
    `시험명: ${body.title || "(파일에서 자동 추출)"}`,
    `학교/학년/시험: ${body.schoolName || "미지정"} / ${body.grade || "미지정"} / ${body.semester || "미지정"} / ${body.subject || "수학"}`,
    body.filename ? `첨부 파일명: ${body.filename}` : "",
    body.notes?.trim() ? `선생님 추가 메모:\n${body.notes.trim()}` : "",
    body.extractedText?.trim()
      ? `추출된 시험지 텍스트:\n${body.extractedText.trim().slice(0, 12000)}`
      : "",
  ]
    .filter(Boolean)
    .join("\n\n");

  const aiRes = await callGeminiJson<Partial<ExamAnalysisReport>>({
    task: body.imageBase64 ? "vision_extract" : "math_reasoning",
    systemInstruction,
    userPrompt,
    imageBase64: body.imageBase64,
    imageMimeType: body.imageMimeType,
    temperature: 0.25,
    maxOutputTokens: 8192,
    timeoutMs: 35_000,
  });

  if (!aiRes.ok || !aiRes.data) {
    const fallback = buildFallbackAnalysis(body);
    return NextResponse.json(
      {
        report: fallback,
        modelUsed: aiRes.modelUsed,
        usedFallback: true,
        pointsBalance: guard.pointsBalance,
      },
      { headers: guard.rateLimitHeaders }
    );
  }

  const sanitized = sanitizeExamAnalysisReport(aiRes.data, {
    title: body.title,
    schoolName: body.schoolName,
    grade: body.grade,
    subject: body.subject,
    sourceFileName: body.filename,
    modelUsed: aiRes.modelUsed,
  });

  return NextResponse.json(
    {
      report: sanitized,
      modelUsed: aiRes.modelUsed,
      usedFallback: false,
      pointsBalance: guard.pointsBalance,
    },
    { headers: guard.rateLimitHeaders }
  );
}
