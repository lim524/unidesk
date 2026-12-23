import { NextRequest, NextResponse } from "next/server";
import { requireApiAccess } from "@/core/server/api-guard";
import { OCR_MODEL } from "@/domains/typing/typing-model";
import { normalizeGrade, normalizePhone, parsePlainTextLocally } from "@/domains/students/roster-import";

export const maxDuration = 60;

interface ImportRequestBody {
  image?: string;
  mimeType?: string;
  text?: string;
  defaultClassName?: string;
  filename?: string;
}

interface ExtractedStudentRow {
  className?: string;
  name?: string;
  grade?: string;
  schoolName?: string;
  parentKakaoName?: string;
  parentPhone?: string;
  aiMemo?: string;
}

export async function POST(req: NextRequest) {
  const guard = await requireApiAccess(req, {
    action: "roster_import",
    points: 2,
    rateLimit: { max: 15, windowSeconds: 60 },
  });
  if (!guard.ok) return guard.response;

  let body: ImportRequestBody;
  try {
    body = (await req.json()) as ImportRequestBody;
  } catch {
    return NextResponse.json({ error: "올바른 JSON 요청이 필요합니다." }, { status: 400 });
  }

  const defaultClassName = (body.defaultClassName || "신규 반").trim().slice(0, 40);
  const hasImage = typeof body.image === "string" && body.image.length > 20;
  const hasText = typeof body.text === "string" && body.text.trim().length > 0;

  if (!hasImage && !hasText) {
    return NextResponse.json({ error: "분석할 이미지 또는 텍스트가 필요합니다." }, { status: 400 });
  }

  if (hasImage) {
    if (
      body.image!.length > 4_000_000 ||
      !/^[A-Za-z0-9+/]+={0,2}$/.test(body.image!) ||
      !["image/jpeg", "image/png", "image/webp"].includes(body.mimeType || "")
    ) {
      return NextResponse.json({ error: "올바른 이미지 형식(JPG/PNG/WebP)이 필요합니다." }, { status: 400 });
    }
  }

  const key = process.env.GEMINI_API_KEY?.trim();
  if (!key) {
    if (hasText) {
      const local = parsePlainTextLocally(body.text!, defaultClassName, body.filename || "텍스트");
      return NextResponse.json(
        {
          students: local,
          modelUsed: "local-parser",
          pointsBalance: guard.pointsBalance,
        },
        { headers: guard.rateLimitHeaders }
      );
    }
    return NextResponse.json(
      {
        error:
          "PDF·이미지에서 학생 명단을 자동 추출하려면 서버에 GEMINI_API_KEY가 필요합니다. (엑셀/CSV 파일은 API 키 없이도 바로 불러올 수 있습니다.)",
      },
      { status: 503, headers: guard.rateLimitHeaders }
    );
  }

  const parts: Array<Record<string, unknown>> = [
    {
      text: `당신은 대한민국 학원 원생 명단 추출기입니다.
주어진 이미지(PDF 페이지, 엑셀 캡처, 출석부, 시간표, 카톡 캡처 등) 또는 텍스트에서 반 이름(className)과 학생 목록(students)을 정확히 추출하세요.

규칙:
1) 이미지/문서에 적힌 반 이름(예: "고1 심화 A반", "중3 내신반")을 학생별로 정확히 연결하세요. 반 이름이 없으면 "${defaultClassName}"으로 채우세요.
2) 학생 이름은 실제 사람 이름만 추출하고 번호(1., 2.), 머리말, 합계, 선생님 이름은 제외하세요.
3) grade는 "초1"~"초6", "중1"~"중3", "고1"~"고3" 형식으로 정규화하세요. 모르면 반 이름에서 추론하거나 "고1"로 두세요.
4) schoolName(학교명), parentKakaoName(학부모명·카톡명), parentPhone(연락처), aiMemo(비고·특이사항)가 보이면 정확히 옮기고, 없으면 빈 문자열("")로 두세요.
5) 없는 정보를 지어내지 마세요.`,
    },
  ];

  if (hasImage) {
    parts.push({
      inlineData: {
        data: body.image,
        mimeType: body.mimeType || "image/jpeg",
      },
    });
  }
  if (hasText) {
    parts.push({
      text: `[추출 대상 원문 (${body.filename || "문서"})]\n${body.text!.slice(0, 18000)}`,
    });
  }

  try {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${OCR_MODEL}:generateContent`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-goog-api-key": key },
        signal: AbortSignal.timeout(45_000),
        body: JSON.stringify({
          contents: [{ parts }],
          generationConfig: {
            temperature: 0,
            maxOutputTokens: 8192,
            responseMimeType: "application/json",
            responseSchema: {
              type: "OBJECT",
              properties: {
                students: {
                  type: "ARRAY",
                  items: {
                    type: "OBJECT",
                    properties: {
                      className: { type: "STRING" },
                      name: { type: "STRING" },
                      grade: { type: "STRING" },
                      schoolName: { type: "STRING" },
                      parentKakaoName: { type: "STRING" },
                      parentPhone: { type: "STRING" },
                      aiMemo: { type: "STRING" },
                    },
                    required: ["className", "name"],
                  },
                },
              },
              required: ["students"],
            },
          },
        }),
      }
    );

    if (!res.ok) {
      if (hasText) {
        const local = parsePlainTextLocally(body.text!, defaultClassName, body.filename || "텍스트");
        return NextResponse.json(
          { students: local, modelUsed: "local-fallback", pointsBalance: guard.pointsBalance },
          { headers: guard.rateLimitHeaders }
        );
      }
      return NextResponse.json(
        { error: `명단 인식 서버 오류 (HTTP ${res.status}). 잠시 후 다시 시도해 주세요.` },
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
        { error: "명단 인식 결과가 비어 있습니다. 선명한 파일로 다시 시도해 주세요." },
        { status: 502, headers: guard.rateLimitHeaders }
      );
    }

    const parsed = JSON.parse(rawText) as { students?: ExtractedStudentRow[] };
    const normalized = (Array.isArray(parsed.students) ? parsed.students : [])
      .filter(row => typeof row?.name === "string" && row.name.trim().length >= 1)
      .slice(0, 300)
      .map(row => {
        const name = String(row.name || "").trim().slice(0, 30);
        const className = String(row.className || "").trim().slice(0, 40) || defaultClassName;
        return {
          id: crypto.randomUUID(),
          className,
          name,
          grade: normalizeGrade(String(row.grade || ""), className),
          schoolName: String(row.schoolName || "").trim().slice(0, 40),
          parentKakaoName: String(row.parentKakaoName || "").trim().slice(0, 40) || `${name} 어머님`,
          parentPhone: normalizePhone(String(row.parentPhone || "")),
          aiMemo: String(row.aiMemo || "").trim().slice(0, 200),
          sourceLabel: body.filename || "AI 파일 인식",
          selected: true,
        };
      });

    return NextResponse.json(
      {
        students: normalized,
        modelUsed: OCR_MODEL,
        pointsBalance: guard.pointsBalance,
      },
      { headers: guard.rateLimitHeaders }
    );
  } catch (e) {
    if (hasText) {
      const local = parsePlainTextLocally(body.text!, defaultClassName, body.filename || "텍스트");
      return NextResponse.json(
        { students: local, modelUsed: "local-fallback", pointsBalance: guard.pointsBalance },
        { headers: guard.rateLimitHeaders }
      );
    }
    return NextResponse.json(
      {
        error:
          e instanceof Error && /timeout|abort/i.test(e.name)
            ? "인식 시간이 초과되었습니다. 페이지를 나누어 다시 올려 주세요."
            : "명단 파일 분석 중 오류가 발생했습니다.",
      },
      { status: 502, headers: guard.rateLimitHeaders }
    );
  }
}
