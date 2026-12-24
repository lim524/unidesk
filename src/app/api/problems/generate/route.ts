import { NextRequest, NextResponse } from "next/server";
import { callGeminiJson, hasGeminiApiKey } from "@/core/ai/model-router";
import { refundApiPoints, requireApiAccess } from "@/core/server/api-guard";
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

export async function POST(req: NextRequest) {
  let body: GenerateProblemBody;
  try {
    body = (await req.json()) as GenerateProblemBody;
  } catch {
    return NextResponse.json({ error: "올바른 JSON 요청이 필요합니다." }, { status: 400 });
  }

  if (!hasGeminiApiKey()) {
    return NextResponse.json(
      {
        error:
          "서버에 GEMINI_API_KEY가 설정되어 있지 않아 AI 문항을 생성할 수 없습니다. 환경변수를 확인해 주세요. (포인트는 차감되지 않았습니다.)",
        code: "GEMINI_NOT_CONFIGURED",
      },
      { status: 503 }
    );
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

  // Split into chunks of up to 5 problems so large exam papers never truncate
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
          ok: false as const,
          problems: [] as Omit<MathProblemItem, "id" | "createdAt">[],
          error: pass1.error || "AI 모델 응답을 받지 못했습니다.",
          modelUsed: pass1.modelUsed,
          verifyModelUsed: undefined as string | undefined,
        };
      }

      const rawProblems = pass1.data.problems
        .filter(p => typeof p?.question === "string" && p.question.trim().length > 0)
        .slice(0, batchCount);

      if (rawProblems.length === 0) {
        return {
          ok: false as const,
          problems: [] as Omit<MathProblemItem, "id" | "createdAt">[],
          error: "유효한 문항 발문이 생성되지 않았습니다.",
          modelUsed: pass1.modelUsed,
          verifyModelUsed: undefined as string | undefined,
        };
      }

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
          verificationStatus: (v ? (v.verified ? "verified" : "warning") : "pending") as
            | "verified"
            | "warning"
            | "pending",
          verificationNote: v
            ? `AI 2-Pass 검산: ${v.note}`
            : "2차 자동 검산 미완료 — 선생님 검토 권장",
        };
      });

      return {
        ok: true as const,
        problems: verified,
        error: undefined as string | undefined,
        modelUsed: pass1.modelUsed,
        verifyModelUsed: verifyRes.modelUsed,
      };
    })
  );

  const allProblems = batchResults.flatMap(b => b.problems).slice(0, count);

  // Never silently return hardcoded demo problems — fail honestly and refund points automatically!
  if (allProblems.length === 0) {
    const refundedBalance = await refundApiPoints(
      req,
      guard,
      "problem_generate",
      requiredPoints,
      "문항 생성 실패 자동 환불"
    );
    const firstErr = batchResults.find(b => b.error)?.error || "AI 모델 응답 시간이 초과되었습니다.";
    return NextResponse.json(
      {
        error: `AI 문항 생성에 실패했습니다 (${firstErr}). 차감된 ${requiredPoints}P는 자동 환불되었습니다. 잠시 후 다시 시도해 주세요.`,
        code: "GENERATION_FAILED",
        refundedPoints: requiredPoints,
        pointsBalance: refundedBalance,
      },
      { status: 502, headers: guard.rateLimitHeaders }
    );
  }

  // Partial success: refund points for any ungenerated problems
  const actualCharged = calculateGeneratePoints(allProblems.length);
  const refundDiff = Math.max(0, requiredPoints - actualCharged);
  const finalBalance =
    refundDiff > 0
      ? await refundApiPoints(
          req,
          guard,
          "problem_generate",
          refundDiff,
          `부분 생성 차액 환불 (${count - allProblems.length}문항)`
        )
      : guard.pointsBalance;

  return NextResponse.json(
    {
      problems: allProblems,
      pointsCharged: actualCharged,
      refundedPoints: refundDiff,
      modelUsed: batchResults.find(b => b.ok)?.modelUsed,
      verifyModelUsed: batchResults.find(b => b.ok)?.verifyModelUsed,
      pointsBalance: finalBalance,
    },
    { headers: guard.rateLimitHeaders }
  );
}
