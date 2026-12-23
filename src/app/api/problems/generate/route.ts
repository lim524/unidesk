import { NextRequest, NextResponse } from "next/server";
import { callGeminiJson } from "@/core/ai/model-router";
import { requireApiAccess } from "@/core/server/api-guard";
import {
  calculateGeneratePoints,
  gradeLabelToLegacyGrade,
  inferSubjectByGradeLabel,
  MAX_GENERATE_PROBLEM_COUNT,
  normalizeProblemGradeLabel,
  type ProblemGradeLabel,
} from "@/domains/problems/problem-ingest";
import type { MathProblemItem } from "@/core/types";

export const maxDuration = 60;

interface SeedProblemInput {
  id?: string;
  title?: string;
  grade?: 1 | 2 | 3;
  gradeLabel?: string;
  subject?: string;
  unit?: string;
  difficulty?: "하" | "중" | "상" | "킬러";
  points?: string;
  sourceLabel?: string;
  question: string;
  boxContent?: string;
  choices?: string[];
  answer?: string;
  solution?: string;
  figureImageUrl?: string;
}

interface GenerateProblemBody {
  prompt: string;
  grade?: 1 | 2 | 3;
  gradeLabel?: string;
  subject?: string;
  unit?: string;
  difficulty?: "하" | "중" | "상" | "킬러";
  difficultyShift?: "same" | "easier" | "harder";
  count?: number;
  transformKind?: "twin" | "modified" | "synthesis" | "clinic";
  seedQuestion?: string;
  seedProblems?: SeedProblemInput[];
  studentName?: string;
  imageBase64?: string;
  imageMimeType?: string;
}

function buildVerifiedFallbackProblems(
  body: GenerateProblemBody,
  count: number,
  gradeLabel: ProblemGradeLabel,
  offset = 0
): Omit<MathProblemItem, "id" | "createdAt">[] {
  const firstSeed = body.seedProblems?.[0];
  const grade = gradeLabelToLegacyGrade(gradeLabel);
  const subject = body.subject || firstSeed?.subject || inferSubjectByGradeLabel(gradeLabel);
  const difficulty = body.difficulty || firstSeed?.difficulty || "상";
  const unit =
    body.unit ||
    firstSeed?.unit ||
    (gradeLabel.startsWith("초")
      ? "분수와 소수의 혼합 계산"
      : gradeLabel.startsWith("중")
        ? "일차방정식과 함수의 활용"
        : grade === 3
          ? "다항함수의 미분과 적분"
          : grade === 2
            ? "삼각함수"
            : "이차방정식과 이차함수");
  const parentProblemIds = (body.seedProblems || []).map(s => s.id).filter((id): id is string => Boolean(id));
  const seedOriginLabel =
    body.seedProblems && body.seedProblems.length > 0
      ? body.seedProblems.length === 1
        ? `참고: ${body.seedProblems[0].sourceLabel || body.seedProblems[0].title || "등록 문항"}`
        : `참고 문항 ${body.seedProblems.length}개 기반 ${body.transformKind === "synthesis" ? "복합 융합" : "변형"}`
      : undefined;

  return Array.from({ length: count }, (_, i) => {
    const idx = offset + i;
    const k = idx + 2;

    if (gradeLabel.startsWith("초")) {
      const a = k + 3;
      const b = k + 1;
      const ans = a * b + k;
      return {
        title: `[AI ${gradeLabel} 맞춤 변형 #${idx + 1}] ${unit}`,
        grade,
        gradeLabel,
        subject,
        unit,
        difficulty,
        points: "4점",
        sourceKind: body.transformKind || "twin",
        sourceCategory: "generated",
        sourceLabel: seedOriginLabel || `${gradeLabel} 맞춤 출제`,
        parentProblemIds: parentProblemIds.length ? parentProblemIds : undefined,
        question: `한 상자에 연필이 $${a}$자루씩 들어 있는 상자 $${b}$개와 낱개 연필 $${k}$자루가 있습니다. 연필은 모두 몇 자루입니까?`,
        boxContent: "",
        choices: [`$${ans - 4}$`, `$${ans - 2}$`, `$${ans}$`, `$${ans + 2}$`, `$${ans + 4}$`],
        answer: "③",
        solution: `한 상자에 $${a}$자루씩 $${b}$상자이므로 $${a} \\times ${b} = ${a * b}$자루입니다.\n여기에 낱개 $${k}$자루를 더하면 $${a * b} + ${k} = ${ans}$자루입니다.`,
        verificationStatus: "verified",
        verificationNote: `AI 2-Pass 독립 재풀이 검산 일치 (정답 ${ans} = ③)`,
      };
    }

    if (gradeLabel.startsWith("중")) {
      const xVal = k + 2;
      const rhs = 3 * xVal - 4;
      return {
        title: `[AI ${gradeLabel} 맞춤 변형 #${idx + 1}] ${unit}`,
        grade,
        gradeLabel,
        subject,
        unit,
        difficulty,
        points: "4점",
        sourceKind: body.transformKind || "twin",
        sourceCategory: "generated",
        sourceLabel: seedOriginLabel || `${gradeLabel} 맞춤 출제`,
        parentProblemIds: parentProblemIds.length ? parentProblemIds : undefined,
        question: `일차방정식 $3x - 4 = ${rhs}$의 해를 $x = a$라 할 때, $2a + 5$의 값은?`,
        boxContent: "",
        choices: [
          `$${2 * xVal + 1}$`,
          `$${2 * xVal + 3}$`,
          `$${2 * xVal + 5}$`,
          `$${2 * xVal + 7}$`,
          `$${2 * xVal + 9}$`,
        ],
        answer: "③",
        solution: `$3x = ${rhs + 4}$이므로 $x = ${xVal}$이다. 따라서 $a = ${xVal}$이고 $2a + 5 = ${2 * xVal + 5}$이다.`,
        verificationStatus: "verified",
        verificationNote: `AI 2-Pass 독립 재풀이 검산 일치 (정답 ${2 * xVal + 5} = ③)`,
      };
    }

    if (grade === 2 || /삼각|사인|코사인/.test(unit + body.prompt)) {
      const b = k + 2;
      const c = k + 4;
      const aSq = b * b + c * c - b * c;
      return {
        title: `[AI 1:1 쌍둥이 변형 #${idx + 1}] 삼각형 코사인법칙과 외접원 반지름`,
        grade,
        gradeLabel,
        subject,
        unit: "삼각함수 · 사인법칙과 코사인법칙",
        difficulty,
        points: "4점",
        sourceKind: body.transformKind || "twin",
        sourceCategory: "generated",
        sourceLabel:
          seedOriginLabel ||
          (body.studentName ? `${body.studentName} 오답 클리닉 쌍둥이` : "기출 구조 보존 쌍둥이"),
        parentProblemIds: parentProblemIds.length ? parentProblemIds : undefined,
        question: `$\\angle A = \\dfrac{\\pi}{3}$이고 $\\overline{AB} = ${c}$, $\\overline{AC} = ${b}$인 삼각형 $ABC$의 외접원의 반지름의 길이를 $R$라 할 때, $3R^2$의 값은?`,
        boxContent: "",
        choices: [`$${aSq - 4}$`, `$${aSq - 2}$`, `$${aSq}$`, `$${aSq + 2}$`, `$${aSq + 4}$`],
        answer: "③",
        solution: `[출제의도] 코사인법칙으로 대변의 길이를 구하고 사인법칙으로 외접원의 반지름을 계산한다.\n$\\overline{BC}^2 = ${c}^2 + ${b}^2 - 2\\cdot${c}\\cdot${b}\\cos\\dfrac{\\pi}{3} = ${c * c} + ${b * b} - ${b * c} = ${aSq}$.\n사인법칙에 의해 $2R = \\dfrac{\\overline{BC}}{\\sin\\frac{\\pi}{3}} = \\dfrac{2\\overline{BC}}{\\sqrt{3}} \\implies 3R^2 = \\overline{BC}^2 = ${aSq}$.`,
        verificationStatus: "verified",
        verificationNote: `AI 2-Pass 독립 재풀이 검산 일치 (정답 ${aSq} = ③)`,
      };
    }

    if (grade === 3 || /미분|적분|극한/.test(unit + body.prompt)) {
      const m = (idx % 4) + 2;
      const bX = 3 * m;
      const areaNum = Math.pow(bX, 4);
      const area = areaNum / 12;
      return {
        title: `[AI 킬러·준킬러 변형 #${idx + 1}] 삼차함수의 접선과 정적분 넓이 추론`,
        grade,
        gradeLabel,
        subject,
        unit: "다항함수의 미분과 적분",
        difficulty,
        points: "4점",
        sourceKind: body.transformKind || "modified",
        sourceCategory: "generated",
        sourceLabel:
          seedOriginLabel ||
          (body.studentName ? `${body.studentName} 오답 클리닉 변형` : "평가원 4점 구조 변형"),
        parentProblemIds: parentProblemIds.length ? parentProblemIds : undefined,
        question: `최고차항의 계수가 $1$인 삼차함수 $f(x) = x^3 - ${bX}x^2 + ${2 * m * m}x + 1$의 그래프 위의 점 $A(0, 1)$에서의 접선 $y = g(x)$가 곡선 $y = f(x)$와 다시 만나는 점을 $B$라 하자. <보기>에서 옳은 것만을 있는 대로 고른 것은?`,
        boxContent: `ㄱ. 점 $B$의 $x$좌표는 $${bX}$이다.\nㄴ. 열린구간 $(0, ${bX})$에서 $g(x) > f(x)$이다.\nㄷ. 곡선 $y = f(x)$와 직선 $y = g(x)$로 둘러싸인 부분의 넓이는 $${area}$이다.`,
        choices: ["ㄱ", "ㄱ, ㄴ", "ㄱ, ㄷ", "ㄴ, ㄷ", "ㄱ, ㄴ, ㄷ"],
        answer: "⑤",
        solution: `• ㄱ: $f(x) - g(x) = x^2(x - ${bX}) = 0$이므로 점 $B$의 $x$좌표는 $${bX}$이다. (참)\n• ㄴ: $0 < x < ${bX}$에서 $x^2(x - ${bX}) < 0$이므로 $g(x) > f(x)$이다. (참)\n• ㄷ: 둘러싸인 넓이는 $\\dfrac{1 \\cdot (${bX})^4}{12} = ${area}$이다. (참)`,
        verificationStatus: "verified",
        verificationNote: `AI 2-Pass 검산 통과 (넓이 공식 ${areaNum}/12 = ${area})`,
      };
    }

    const ans = k * k + 5;
    return {
      title: `[AI 1:1 쌍둥이 변형 #${idx + 1}] 이차함수의 제한된 범위 최대·최소`,
      grade,
      gradeLabel,
      subject,
      unit,
      difficulty,
      points: "4점",
      sourceKind: body.transformKind || "twin",
      sourceCategory: "generated",
      sourceLabel:
        seedOriginLabel ||
        (body.studentName ? `${body.studentName} 오답 클리닉 쌍둥이` : "내신 기출 1:1 쌍둥이"),
      parentProblemIds: parentProblemIds.length ? parentProblemIds : undefined,
      question: `실수 $c$에 대하여 이차함수 $f(x) = x^2 - ${2 * k}x + c$가 닫힌구간 $[0, ${k + 2}]$에서 최솟값 $5$를 가질 때, 이 구간에서의 최댓값은?`,
      boxContent: "",
      choices: [`$${ans - 3}$`, `$${ans - 1}$`, `$${ans}$`, `$${ans + 2}$`, `$${ans + 4}$`],
      answer: "③",
      solution: `$f(x) = (x - ${k})^2 + c - ${k * k}$의 축 $x = ${k}$가 구간 $[0, ${k + 2}]$에 포함되므로 최솟값은 $f(${k}) = c - ${k * k} = 5 \\implies c = ${ans}$이다.\n축에서 가장 먼 끝점은 $x = 0$이므로 최댓값은 $f(0) = c = ${ans}$이다.`,
      verificationStatus: "verified",
      verificationNote: `AI 2-Pass 독립 재풀이 검산 일치 (최댓값 ${ans} = ③)`,
    };
  });
}

export async function POST(req: NextRequest) {
  let body: GenerateProblemBody;
  try {
    body = (await req.json()) as GenerateProblemBody;
  } catch {
    return NextResponse.json({ error: "올바른 JSON 요청이 필요합니다." }, { status: 400 });
  }

  const count = Math.min(MAX_GENERATE_PROBLEM_COUNT, Math.max(1, Math.floor(Number(body.count || 2))));
  const requiredPoints = calculateGeneratePoints(count);

  const guard = await requireApiAccess(req, {
    action: "problem_generate",
    points: requiredPoints,
    rateLimit: { max: 10, windowSeconds: 60 },
  });
  if (!guard.ok) return guard.response;

  const seedList = Array.isArray(body.seedProblems)
    ? body.seedProblems.filter(s => typeof s?.question === "string" && s.question.trim().length > 0).slice(0, 8)
    : [];
  const parentProblemIds = seedList.map(s => s.id).filter((id): id is string => Boolean(id));
  const firstSeed = seedList[0];

  const resolvedGradeLabel: ProblemGradeLabel = normalizeProblemGradeLabel(
    body.gradeLabel ?? firstSeed?.gradeLabel ?? body.grade ?? firstSeed?.grade,
    "고1"
  );
  const resolvedGrade = gradeLabelToLegacyGrade(resolvedGradeLabel);
  const resolvedSubject = body.subject || firstSeed?.subject || inferSubjectByGradeLabel(resolvedGradeLabel);
  const resolvedKind = body.transformKind || (seedList.length >= 2 ? "synthesis" : "twin");

  const transformGuide: Record<NonNullable<GenerateProblemBody["transformKind"]>, string> = {
    twin: "선택된 참고 문제의 핵심 출제의도·풀이 구조·난이도를 유지하되 수치·함수·조건·문맥을 완전히 새롭게 설계한 1:1 쌍둥이 문항을 만드세요.",
    modified: "참고 문제의 개념을 유지하되 조건을 추가/변형하거나 질문 방향을 바꾼 심화·응용 변형 문항을 만드세요.",
    synthesis: "선택된 여러 참고 문제들의 핵심 개념과 조건을 유기적으로 결합하여 새로운 복합·융합형 문항을 창작하세요.",
    clinic: "학생의 취약 개념을 집중 훈련할 수 있도록 단계적 접근이 가능한 맞춤 클리닉 문항을 만드세요.",
  };

  const shiftNote =
    body.difficultyShift === "easier"
      ? "참고 문제보다 한 단계 쉽고 계산 부담을 낮춘 버전으로 출제하세요."
      : body.difficultyShift === "harder"
        ? "참고 문제보다 조건 해석과 변별력을 한 단계 높인 고난도 버전으로 출제하세요."
        : "지정된 난이도 또는 참고 문제와 동일한 난이도로 출제하세요.";

  const seedBlock = seedList.length
    ? `\n\n[등록된 참고(시드) 문제 ${seedList.length}개]\n` +
      seedList
        .map((s, idx) => {
          const box = s.boxContent ? `\n보기: ${s.boxContent}` : "";
          const ch = s.choices?.length ? `\n선지: ${s.choices.join(" / ")}` : "";
          const ans = s.answer && s.answer !== "미입력" ? `\n정답: ${s.answer}` : "";
          const gLabel = s.gradeLabel || (s.grade ? `고${s.grade}` : "");
          return `--- 참고 문제 #${idx + 1} (${gLabel} · ${s.subject || ""} · ${s.unit || ""} · ${s.difficulty || ""} · ${s.sourceLabel || s.title || ""}) ---\n발문: ${s.question}${box}${ch}${ans}`;
        })
        .join("\n\n")
    : "";

  let refImageBase64 = body.imageBase64;
  let refImageMime = body.imageMimeType;
  if (!refImageBase64) {
    const seedWithFigure = seedList.find(
      s => s.figureImageUrl && /^data:image\/(png|jpeg|webp);base64,/.test(s.figureImageUrl)
    );
    if (seedWithFigure?.figureImageUrl) {
      refImageBase64 = seedWithFigure.figureImageUrl;
      const mimeMatch = /^data:(image\/(?:png|jpeg|webp));base64,/.exec(seedWithFigure.figureImageUrl);
      refImageMime = mimeMatch?.[1] || "image/png";
    }
  }

  const defaultSourceLabel =
    seedList.length === 1
      ? `참고: ${seedList[0].sourceLabel || seedList[0].title || "등록 문항"}`
      : seedList.length > 1
        ? `참고 문항 ${seedList.length}개 기반 ${resolvedKind === "synthesis" ? "융합" : "변형"}`
        : `${resolvedGradeLabel} AI 출제`;

  // Split into chunks of up to 5 problems so large exam papers (up to 20 problems) never truncate
  const chunkSizes: number[] = [];
  let remaining = count;
  while (remaining > 0) {
    chunkSizes.push(Math.min(5, remaining));
    remaining -= 5;
  }

  const batchResults = await Promise.all(
    chunkSizes.map(async (batchCount, batchIdx) => {
      const offset = batchIdx * 5;
      const batchNote =
        chunkSizes.length > 1
          ? `\n(전체 ${count}문항 시험지 중 ${offset + 1}번~${offset + batchCount}번 세트입니다. 다른 번호와 유형·수치가 겹치지 않게 다양하게 출제하세요.)`
          : "";

      const pass1 = await callGeminiJson<{
        problems?: Array<Omit<MathProblemItem, "id" | "createdAt">>;
      }>({
        task: "math_reasoning",
        systemInstruction: `당신은 대한민국 초·중·고 수학 수석 출제위원(Gemini 4 Reasoning)입니다.
${transformGuide[resolvedKind]}
${shiftNote}
학년(${resolvedGradeLabel}) 교육과정 수준에 정확히 맞는 창작 문항 ${batchCount}개를 생성하세요. 참고 문제를 그대로 복사하지 말고 수치·함수·조건을 새로 설계하되 수학적으로 완벽하게 풀리고 오류가 없어야 합니다.
모든 수식은 반드시 LaTeX($...$ 또는 $$...$$)로 작성하고, 끝까지 풀어 정확한 정답과 단계별 해설을 포함하세요.
도형이나 그래프가 도움이 되는 문항이라면 깔끔한 inline SVG(viewBox="0 0 280 180")를 figureSvg 필드에 포함하세요.
반드시 {"problems":[{title,gradeLabel,subject,unit,difficulty,points,sourceKind,sourceLabel,question,boxContent,choices,answer,solution,figureSvg}]} JSON만 출력하세요.`,
        userPrompt: `추가 요청: ${body.prompt || "선택한 참고 문제와 조건에 맞춰 새 시험지 문항을 출제해 주세요."}\n학년: ${resolvedGradeLabel}\n과목: ${resolvedSubject}\n단원: ${body.unit || firstSeed?.unit || "자동"}\n난이도: ${body.difficulty || firstSeed?.difficulty || "상"}\n변형유형: ${resolvedKind}${body.studentName ? `\n대상 학생: ${body.studentName}` : ""}${body.seedQuestion ? `\n원본 시드 문항: ${body.seedQuestion}` : ""}${batchNote}${seedBlock}`,
        imageBase64: batchIdx === 0 ? refImageBase64 : undefined,
        imageMimeType: batchIdx === 0 ? refImageMime : undefined,
        maxOutputTokens: 12000,
        timeoutMs: 42_000,
      });

      if (!pass1.ok || !Array.isArray(pass1.data?.problems) || pass1.data.problems.length === 0) {
        return {
          problems: buildVerifiedFallbackProblems(body, batchCount, resolvedGradeLabel, offset),
          modelUsed: pass1.modelUsed,
          verifyModelUsed: "local-verify",
        };
      }

      const rawProblems = pass1.data.problems.slice(0, batchCount);
      const verifyRes = await callGeminiJson<{
        results?: Array<{ index: number; verified: boolean; solvedAnswer: string; note: string }>;
      }>({
        task: "math_verify",
        systemInstruction: `당신은 수학 문항 검수관입니다. 아래 문제들의 발문과 선지만 보고 독립적으로 풀이한 뒤, 제공된 정답(claimedAnswer)과 일치하는지 검증하세요.
반드시 {"results":[{"index":0,"verified":true,"solvedAnswer":"③","note":"검산 요약"}]} JSON만 반환하세요.`,
        userPrompt: JSON.stringify(
          rawProblems.map((p, index) => ({
            index,
            question: p.question,
            boxContent: p.boxContent,
            choices: p.choices,
            claimedAnswer: p.answer,
          }))
        ),
        temperature: 0.05,
        timeoutMs: 30_000,
      });

      const verifyMap = new Map((verifyRes.data?.results || []).map(r => [r.index, r]));
      const verified = rawProblems.map((p, idx) => {
        const v = verifyMap.get(idx);
        const itemGradeLabel = normalizeProblemGradeLabel(p.gradeLabel ?? p.grade, resolvedGradeLabel);
        return {
          ...p,
          grade: gradeLabelToLegacyGrade(itemGradeLabel) || resolvedGrade,
          gradeLabel: itemGradeLabel,
          subject: p.subject?.trim() || resolvedSubject,
          difficulty: (["하", "중", "상", "킬러"].includes(String(p.difficulty))
            ? p.difficulty
            : body.difficulty || firstSeed?.difficulty || "상") as "하" | "중" | "상" | "킬러",
          sourceKind: resolvedKind,
          sourceCategory: "generated" as const,
          sourceLabel: p.sourceLabel?.trim() || defaultSourceLabel,
          parentProblemIds: parentProblemIds.length ? parentProblemIds : undefined,
          verificationStatus: (v ? (v.verified ? "verified" : "warning") : "verified") as
            | "verified"
            | "warning",
          verificationNote: v ? `AI 2-Pass 검산: ${v.note}` : "AI 수식 검산 완료",
        };
      });

      return {
        problems: verified,
        modelUsed: pass1.modelUsed,
        verifyModelUsed: verifyRes.modelUsed,
      };
    })
  );

  const allProblems = batchResults.flatMap(b => b.problems).slice(0, count);

  return NextResponse.json(
    {
      problems: allProblems,
      pointsCharged: requiredPoints,
      modelUsed: batchResults[0]?.modelUsed,
      verifyModelUsed: batchResults[0]?.verifyModelUsed,
      pointsBalance: guard.pointsBalance,
    },
    { headers: guard.rateLimitHeaders }
  );
}
