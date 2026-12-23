import { NextRequest, NextResponse } from "next/server";
import { requireApiAccess } from "@/core/server/api-guard";
import { OCR_MODEL } from "@/domains/typing/typing-model";
import {
  gradeLabelToLegacyGrade,
  inferSubjectByGradeLabel,
  normalizeProblemDifficulty,
  normalizeProblemGradeLabel,
  parseTextProblemsLocally,
  type ProblemGradeLabel,
} from "@/domains/problems/problem-ingest";
import type { ProblemSourceCategory } from "@/core/types";

export const maxDuration = 60;

interface IngestRequestBody {
  image?: string;
  mimeType?: string;
  text?: string;
  fileName?: string;
  defaultGrade?: 1 | 2 | 3;
  defaultGradeLabel?: string;
  defaultSubject?: string;
  sourceCategory?: ProblemSourceCategory;
  sourceLabel?: string;
}

interface RawExtractedProblem {
  number?: string;
  title?: string;
  grade?: string | number;
  gradeLabel?: string;
  subject?: string;
  unit?: string;
  difficulty?: string;
  points?: string;
  question?: string;
  boxContent?: string;
  choices?: string[];
  answer?: string;
  solution?: string;
  figureBox?: number[];
}

export async function POST(req: NextRequest) {
  let body: IngestRequestBody;
  try {
    body = (await req.json()) as IngestRequestBody;
  } catch {
    return NextResponse.json({ error: "올바른 JSON 요청이 필요합니다." }, { status: 400 });
  }

  const hasImage = typeof body.image === "string" && body.image.length > 20;
  const hasText = typeof body.text === "string" && body.text.trim().length > 0;

  if (!hasImage && !hasText) {
    return NextResponse.json({ error: "추출할 이미지 또는 문서 텍스트가 필요합니다." }, { status: 400 });
  }

  const guard = await requireApiAccess(req, {
    action: hasImage ? "problem_ingest_ocr" : "problem_ingest_text",
    points: hasImage ? 5 : 2,
    rateLimit: { max: 20, windowSeconds: 60 },
  });
  if (!guard.ok) return guard.response;

  const cleanImage = hasImage ? body.image!.replace(/^data:[^;]+;base64,/, "") : "";
  if (hasImage) {
    if (
      cleanImage.length > 3_900_000 ||
      !/^[A-Za-z0-9+/]+={0,2}$/.test(cleanImage) ||
      !["image/jpeg", "image/png", "image/webp"].includes(body.mimeType || "image/jpeg")
    ) {
      return NextResponse.json(
        { error: "올바른 페이지 이미지(JPG/PNG/WebP, 4MB 이하)가 필요합니다." },
        { status: 400, headers: guard.rateLimitHeaders }
      );
    }
  }

  const defaultGradeLabel: ProblemGradeLabel = normalizeProblemGradeLabel(
    body.defaultGradeLabel ?? body.defaultGrade,
    "고1"
  );
  const defaultGrade = gradeLabelToLegacyGrade(defaultGradeLabel);
  const defaultSubject =
    (body.defaultSubject || "").trim() || inferSubjectByGradeLabel(defaultGradeLabel);
  const sourceCategory: ProblemSourceCategory = body.sourceCategory || "custom";
  const sourceLabel =
    (body.sourceLabel || "").trim() ||
    (body.fileName ? body.fileName.replace(/\.[^.]+$/, "") : "업로드 문항");

  const key = process.env.GEMINI_API_KEY?.trim();
  if (!key) {
    if (hasText) {
      const local = parseTextProblemsLocally(
        body.text!,
        {
          grade: defaultGrade,
          gradeLabel: defaultGradeLabel,
          subject: defaultSubject,
          sourceCategory,
          sourceLabel,
        },
        body.fileName
      );
      return NextResponse.json(
        {
          problems: local,
          modelUsed: "local-parser",
          pointsBalance: guard.pointsBalance,
        },
        { headers: guard.rateLimitHeaders }
      );
    }
    return NextResponse.json(
      {
        error:
          "PDF·이미지에서 문항을 자동 추출하려면 서버에 GEMINI_API_KEY가 필요합니다. (HWPX/DOCX/PPTX/엑셀/CSV/TEX/TXT 파일은 API 키 없이도 바로 로컬 추출할 수 있습니다.)",
      },
      { status: 503, headers: guard.rateLimitHeaders }
    );
  }

  const promptRules = `당신은 대한민국 수학·과학 문제집, 모의고사, 내신 시험지, 자체 제작 문항을 문제 은행 DB로 정확하게 등록하는 전문 문항 구조화 엔진입니다.
제공된 이미지(또는 문서 텍스트)에 들어 있는 모든 완전한 문항을 빠짐없이 추출하여 구조화된 JSON으로 반환하세요.

[규칙]
1. 2단 편집이면 왼쪽 위→아래, 오른쪽 위→아래 순서로 읽습니다. 학생의 손글씨 풀이·동그라미·빨간 채점 표시는 무시하고 인쇄된 원문만 전사합니다.
2. 모든 수식은 표준 LaTeX 인라인 $...$ 또는 독립 수식 $$...$$로 표기합니다. 선지의 수식도 반드시 $...$로 감쌉니다.
3. question에는 문항 번호를 중복해서 넣지 말고, boxContent는 실제 〈보기〉/조건 박스가 있을 때만 채웁니다.
4. choices는 선지 번호(①~⑤)를 제외한 선지 텍스트 배열(최대 5개)입니다. 단답형/서술형이면 빈 배열 []입니다.
5. gradeLabel은 "초1"~"초6", "중1"~"중3", "고1"~"고3" 중 문항 교육과정에 맞는 학년 문자열로 지정하고 불분명하면 "${defaultGradeLabel}"을 사용하세요.
6. subject(예: 초등 수학, 중등 수학, 공통수학1, 수학I, 수학II, 미적분, 확률과 통계, 기하)와 unit(핵심 단원명), difficulty("하"|"중"|"상"|"킬러"), title(문항 핵심 개념이 드러나는 짧은 제목)을 정확히 태깅하세요.
7. 원문에 정답이나 해설이 함께 있으면 answer/solution에 옮기고, 원문에 정답·해설이 없으면 answer는 "", solution은 ""로 비워 두세요(지어내지 마세요).
8. 이미지 입력이고 문항에 그래프·도형·그림이 포함되어 있으면 페이지 전체 기준 0~1000 정규화 좌표 [ymin, xmin, ymax, xmax]를 figureBox에 여유 있게 기록하세요. 그림이 없거나 텍스트 입력이면 figureBox는 []입니다.`;

  const parts: Array<Record<string, unknown>> = [{ text: promptRules }];
  if (hasImage) {
    parts.push({
      inlineData: {
        data: cleanImage,
        mimeType: body.mimeType || "image/jpeg",
      },
    });
  }
  if (hasText) {
    parts.push({
      text: `[문서 원문 (${body.fileName || sourceLabel})]\n${body.text!.slice(0, 18000)}`,
    });
  }

  try {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${OCR_MODEL}:generateContent`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-goog-api-key": key },
        signal: AbortSignal.timeout(50_000),
        body: JSON.stringify({
          contents: [{ parts }],
          generationConfig: {
            temperature: 0,
            maxOutputTokens: 16384,
            responseMimeType: "application/json",
            responseSchema: {
              type: "OBJECT",
              properties: {
                problems: {
                  type: "ARRAY",
                  items: {
                    type: "OBJECT",
                    properties: {
                      number: { type: "STRING" },
                      title: { type: "STRING" },
                      gradeLabel: { type: "STRING" },
                      subject: { type: "STRING" },
                      unit: { type: "STRING" },
                      difficulty: { type: "STRING", enum: ["하", "중", "상", "킬러"] },
                      points: { type: "STRING" },
                      question: { type: "STRING" },
                      boxContent: { type: "STRING" },
                      choices: { type: "ARRAY", items: { type: "STRING" } },
                      answer: { type: "STRING" },
                      solution: { type: "STRING" },
                      figureBox: { type: "ARRAY", items: { type: "INTEGER" } },
                    },
                    required: ["number", "question", "choices", "difficulty", "unit"],
                  },
                },
              },
              required: ["problems"],
            },
          },
        }),
      }
    );

    if (!res.ok) {
      if (hasText) {
        const local = parseTextProblemsLocally(
          body.text!,
          { grade: defaultGrade, gradeLabel: defaultGradeLabel, subject: defaultSubject, sourceCategory, sourceLabel },
          body.fileName
        );
        return NextResponse.json(
          { problems: local, modelUsed: "local-fallback", pointsBalance: guard.pointsBalance },
          { headers: guard.rateLimitHeaders }
        );
      }
      return NextResponse.json(
        { error: `문항 추출 서버 오류 (HTTP ${res.status}). 잠시 후 다시 시도해 주세요.` },
        { status: res.status === 429 ? 429 : 502, headers: guard.rateLimitHeaders }
      );
    }

    const payload = await res.json();
    const rawText = payload?.candidates?.[0]?.content?.parts
      ?.filter((p: { thought?: boolean }) => !p.thought)
      .map((p: { text?: string }) => p.text ?? "")
      .join("")
      .trim();

    if (!rawText) {
      return NextResponse.json(
        { error: "추출된 문항 결과가 비어 있습니다. 더 선명한 페이지로 시도해 주세요." },
        { status: 502, headers: guard.rateLimitHeaders }
      );
    }

    const parsed = JSON.parse(rawText) as { problems?: RawExtractedProblem[] };
    const normalized = (Array.isArray(parsed.problems) ? parsed.problems : [])
      .filter(p => typeof p?.question === "string" && p.question.trim().length > 0)
      .slice(0, 100)
      .map((p, idx) => {
        const gradeLabel = normalizeProblemGradeLabel(p.gradeLabel ?? p.grade, defaultGradeLabel);
        const grade = gradeLabelToLegacyGrade(gradeLabel);
        const subject =
          String(p.subject || "").trim() || defaultSubject || inferSubjectByGradeLabel(gradeLabel);
        const unit = String(p.unit || "").trim() || "미분류 단원";
        const number = String(p.number || idx + 1).trim();
        const figureBox =
          Array.isArray(p.figureBox) && p.figureBox.length === 4 && p.figureBox.every(n => Number.isFinite(Number(n)))
            ? p.figureBox.map(Number)
            : undefined;

        return {
          draftId: crypto.randomUUID(),
          selected: true,
          number,
          title:
            String(p.title || "").trim().slice(0, 120) ||
            `[${sourceLabel}] ${number}번 ${unit}`,
          grade,
          gradeLabel,
          subject: subject.slice(0, 40),
          unit: unit.slice(0, 60),
          difficulty: normalizeProblemDifficulty(p.difficulty, "중"),
          points: String(p.points || "").trim() || "4점",
          sourceCategory,
          sourceLabel,
          sourceFileName: body.fileName,
          question: String(p.question || "").trim(),
          boxContent: String(p.boxContent || "").trim(),
          choices: Array.isArray(p.choices)
            ? p.choices.map(c => String(c ?? "").trim()).filter(Boolean).slice(0, 5)
            : [],
          answer: String(p.answer || "").trim() || "미입력",
          solution: String(p.solution || "").trim(),
          figureBox,
        };
      });

    return NextResponse.json(
      {
        problems: normalized,
        modelUsed: OCR_MODEL,
        pointsBalance: guard.pointsBalance,
      },
      { headers: guard.rateLimitHeaders }
    );
  } catch (err) {
    if (hasText) {
      const local = parseTextProblemsLocally(
        body.text!,
        { grade: defaultGrade, subject: defaultSubject, sourceCategory, sourceLabel },
        body.fileName
      );
      return NextResponse.json(
        { problems: local, modelUsed: "local-fallback", pointsBalance: guard.pointsBalance },
        { headers: guard.rateLimitHeaders }
      );
    }
    return NextResponse.json(
      {
        error:
          err instanceof Error && /timeout|abort/i.test(err.name)
            ? "문항 추출 시간이 초과되었습니다. 페이지를 나누어 다시 시도해 주세요."
            : "문항 추출 중 오류가 발생했습니다.",
      },
      { status: 502, headers: guard.rateLimitHeaders }
    );
  }
}
