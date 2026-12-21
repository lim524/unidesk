import { NextRequest, NextResponse } from "next/server";
import {
  callNanoBananaFigureRestore,
  callVisionSvgRedraw,
  type FigureRestoreMode,
} from "@/core/ai/model-router";
import { requireApiAccess } from "@/core/server/api-guard";

export const maxDuration = 60;

const DATA_URL_RE = /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/]+={0,2})$/;

export async function POST(req: NextRequest) {
  const queryMode = req.nextUrl.searchParams.get("mode");
  const isSvgRoute = queryMode === "svg";

  const guard = await requireApiAccess(req, {
    action: isSvgRoute ? "typing_figure_svg" : "typing_figure_enhance",
    points: isSvgRoute ? 1 : 5,
    rateLimit: { max: 20, windowSeconds: 60 },
  });
  if (!guard.ok) return guard.response;

  try {
    if (Number(req.headers.get("content-length")) > 4_500_000) {
      return NextResponse.json(
        { error: "그림 파일이 너무 큽니다. 4MB 이하 이미지로 시도해 주세요." },
        { status: 413, headers: guard.rateLimitHeaders }
      );
    }

    const body = (await req.json().catch(() => null)) as {
      image?: unknown;
      mode?: unknown;
      instruction?: unknown;
      problemContext?: unknown;
    } | null;

    if (!body || typeof body.image !== "string") {
      return NextResponse.json(
        { error: "보정할 그림 이미지가 필요합니다." },
        { status: 400, headers: guard.rateLimitHeaders }
      );
    }

    const match = DATA_URL_RE.exec(body.image.trim());
    if (!match) {
      return NextResponse.json(
        { error: "PNG, JPG, WebP 형식의 그림만 보정할 수 있습니다." },
        { status: 400, headers: guard.rateLimitHeaders }
      );
    }

    const [, mimeType, base64Data] = match;
    if (base64Data.length > 3_800_000) {
      return NextResponse.json(
        { error: "그림 크기가 너무 큽니다. 영역을 조금 더 좁혀 잘라 주세요." },
        { status: 413, headers: guard.rateLimitHeaders }
      );
    }

    if (!process.env.GEMINI_API_KEY?.trim()) {
      return NextResponse.json(
        {
          error:
            "GEMINI_API_KEY 환경변수가 설정되어 있지 않습니다. .env.local에 GEMINI_API_KEY를 등록한 뒤 서버를 재시작해 주세요.",
        },
        { status: 503, headers: guard.rateLimitHeaders }
      );
    }

    const instruction = typeof body.instruction === "string" ? body.instruction.trim().slice(0, 300) : "";
    const problemContext = typeof body.problemContext === "string" ? body.problemContext.trim().slice(0, 800) : "";

    // Mode 2: Ultra-low-cost SVG vector redraw (1P)
    if (isSvgRoute || body.mode === "svg") {
      const svgResult = await callVisionSvgRedraw({
        imageBase64: base64Data,
        mimeType,
        instruction,
        problemContext,
      });

      if (!svgResult.ok || !svgResult.svg) {
        return NextResponse.json(
          {
            error: svgResult.error || "AI 벡터(SVG) 재작도에 실패했습니다. 잠시 후 다시 시도해 주세요.",
            modelUsed: svgResult.modelUsed,
            pointsBalance: guard.pointsBalance,
          },
          { status: 502, headers: guard.rateLimitHeaders }
        );
      }

      return NextResponse.json(
        {
          svg: svgResult.svg,
          modelUsed: svgResult.modelUsed,
          pointsBalance: guard.pointsBalance,
        },
        { headers: guard.rateLimitHeaders }
      );
    }

    // Mode 3: Nano Banana high-craft raster restore / redraw (5P)
    const mode: FigureRestoreMode = body.mode === "redraw" ? "redraw" : "clean";
    const result = await callNanoBananaFigureRestore({
      imageBase64: base64Data,
      mimeType,
      mode,
      instruction,
      problemContext,
    });

    if (!result.ok || !result.imageDataUrl) {
      return NextResponse.json(
        {
          error: result.error || "나노바나나 AI 보정에 실패했습니다. 잠시 후 다시 시도해 주세요.",
          modelUsed: result.modelUsed,
          pointsBalance: guard.pointsBalance,
        },
        { status: 502, headers: guard.rateLimitHeaders }
      );
    }

    return NextResponse.json(
      {
        image: result.imageDataUrl,
        modelUsed: result.modelUsed,
        pointsBalance: guard.pointsBalance,
      },
      { headers: guard.rateLimitHeaders }
    );
  } catch (err) {
    console.error("[typing-enhance-figure]", err);
    return NextResponse.json(
      { error: "그림 보정 요청을 처리하지 못했습니다." },
      { status: 500, headers: guard.rateLimitHeaders }
    );
  }
}
