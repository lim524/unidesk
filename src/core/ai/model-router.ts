/**
 * Gemini 4 + Nano Banana 3 Model Router
 * Routes tasks to reasoning / fast / vision / visual-generation models with graceful fallbacks.
 */

export type ModelTaskType =
  | "copilot_fast"
  | "vision_extract"
  | "report_writing"
  | "math_reasoning"
  | "math_verify"
  | "visual_generate";

export interface ModelCallResult<T = unknown> {
  ok: boolean;
  data?: T;
  rawText?: string;
  modelUsed: string;
  usedFallback?: boolean;
  error?: string;
}

export function getModelChain(task: ModelTaskType): string[] {
  const reasoningEnv = process.env.GEMINI_4_REASONING_MODEL?.trim();
  const fastEnv = process.env.GEMINI_4_FAST_MODEL?.trim();
  const visualEnv = process.env.NANOBANANA_3_MODEL?.trim();

  if (task === "visual_generate") {
    return [
      ...(visualEnv ? [visualEnv] : []),
      "gemini-3.1-flash-image-preview",
      "gemini-3-pro-image-preview",
      "gemini-2.5-flash-image",
      "gemini-2.5-flash-image-preview",
    ].filter((m, i, a) => Boolean(m) && a.indexOf(m) === i);
  }

  if (task === "math_reasoning" || task === "math_verify") {
    return [
      ...(reasoningEnv ? [reasoningEnv] : []),
      "gemini-4-neon",
      "gemini-4-carbon",
      "gemini-2.5-pro",
      "gemini-2.5-flash",
    ].filter((m, i, a) => Boolean(m) && a.indexOf(m) === i);
  }

  if (task === "copilot_fast") {
    return [
      ...(fastEnv ? [fastEnv] : []),
      "gemini-3.5-flash-lite",
      "gemini-3.1-flash-lite",
      "gemini-4-hydrogen",
      "gemini-2.5-flash",
    ].filter((m, i, a) => Boolean(m) && a.indexOf(m) === i);
  }

  return [
    ...(fastEnv ? [fastEnv] : []),
    "gemini-4-hydrogen",
    "gemini-3.5-flash-lite",
    "gemini-3.1-flash-lite",
    "gemini-2.5-flash",
  ].filter((m, i, a) => Boolean(m) && a.indexOf(m) === i);
}

export function hasGeminiApiKey(): boolean {
  return Boolean(process.env.GEMINI_API_KEY?.trim());
}

export async function callGeminiJson<T>(params: {
  task: Exclude<ModelTaskType, "visual_generate">;
  systemInstruction: string;
  userPrompt: string;
  imageBase64?: string;
  imageMimeType?: string;
  temperature?: number;
  maxOutputTokens?: number;
  timeoutMs?: number;
}): Promise<ModelCallResult<T>> {
  const key = process.env.GEMINI_API_KEY?.trim();
  const chain = getModelChain(params.task);

  if (!key) {
    return {
      ok: false,
      modelUsed: `${chain[0]} (demo-local)`,
      usedFallback: true,
      error: "GEMINI_API_KEY not configured",
    };
  }

  const parts: Array<Record<string, unknown>> = [
    { text: params.systemInstruction },
    { text: params.userPrompt },
  ];

  if (params.imageBase64 && params.imageBase64.length > 20) {
    const cleanBase64 = params.imageBase64.replace(/^data:[^;]+;base64,/, "");
    parts.push({
      inlineData: {
        data: cleanBase64,
        mimeType: params.imageMimeType || "image/png",
      },
    });
  }

  for (const model of chain) {
    try {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-goog-api-key": key,
          },
          signal: AbortSignal.timeout(params.timeoutMs ?? 24_000),
          body: JSON.stringify({
            contents: [{ parts }],
            generationConfig: {
              temperature: params.temperature ?? (params.task === "math_verify" ? 0.1 : 0.3),
              maxOutputTokens: params.maxOutputTokens ?? 8192,
              responseMimeType: "application/json",
            },
          }),
        }
      );

      if (!res.ok) continue;
      const payload = (await res.json()) as {
        candidates?: Array<{
          content?: { parts?: Array<{ thought?: boolean; text?: string }> };
        }>;
      };
      const rawText = payload?.candidates?.[0]?.content?.parts
        ?.filter(p => !p.thought)
        .map(p => p.text ?? "")
        .join("")
        .trim();

      if (!rawText) continue;

      const cleaned = rawText
        .replace(/^```(?:json)?\s*/i, "")
        .replace(/\s*```$/i, "")
        .trim();
      const start = cleaned.indexOf("{");
      const end = cleaned.lastIndexOf("}");
      const jsonStr = start !== -1 && end > start ? cleaned.slice(start, end + 1) : cleaned;
      const parsed = JSON.parse(jsonStr) as T;

      return {
        ok: true,
        data: parsed,
        rawText,
        modelUsed: model,
      };
    } catch {
      // Fall through to next model in chain
    }
  }

  return {
    ok: false,
    modelUsed: `${chain[0]} (fallback)`,
    usedFallback: true,
    error: "All candidate models unavailable",
  };
}

/**
 * Calls Nano Banana 3 (or compatible Gemini image generation endpoint) to produce text-free
 * background textures, header banners, or seasonal illustrations matching a reference style.
 */
export async function callNanoBananaVisual(params: {
  prompt: string;
  referenceImageBase64?: string;
  referenceMimeType?: string;
}): Promise<{ ok: boolean; imageDataUrl?: string; modelUsed: string }> {
  const key = process.env.GEMINI_API_KEY?.trim();
  const chain = getModelChain("visual_generate");
  if (!key) {
    return { ok: false, modelUsed: `${chain[0]} (local-visual)` };
  }

  const parts: Array<Record<string, unknown>> = [
    {
      text: `Generate a clean, high-craft background/illustration visual asset with NO text, NO letters, NO numbers. Style brief: ${params.prompt}`,
    },
  ];
  if (params.referenceImageBase64 && params.referenceImageBase64.length > 20) {
    parts.push({
      inlineData: {
        data: params.referenceImageBase64.replace(/^data:[^;]+;base64,/, ""),
        mimeType: params.referenceMimeType || "image/png",
      },
    });
  }

  for (const model of chain) {
    try {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-goog-api-key": key,
          },
          signal: AbortSignal.timeout(24_000),
          body: JSON.stringify({
            contents: [{ parts }],
            generationConfig: {
              responseModalities: ["IMAGE", "TEXT"],
            },
          }),
        }
      );
      if (!res.ok) continue;
      const data = (await res.json()) as {
        candidates?: Array<{
          content?: {
            parts?: Array<{
              inlineData?: { data?: string; mimeType?: string };
            }>;
          };
        }>;
      };
      const imgPart = data?.candidates?.[0]?.content?.parts?.find(p => p.inlineData?.data);
      if (imgPart?.inlineData?.data) {
        const mime = imgPart.inlineData.mimeType || "image/png";
        return {
          ok: true,
          imageDataUrl: `data:${mime};base64,${imgPart.inlineData.data}`,
          modelUsed: model,
        };
      }
    } catch {
      // Try next visual model
    }
  }

  return { ok: false, modelUsed: `${chain[0]} (local-visual)` };
}

export type FigureRestoreMode = "clean" | "redraw";

/**
 * Restores or cleanly redraws a cropped exam diagram/figure using Nano Banana (Gemini native image models).
 * Unlike `callNanoBananaVisual`, this preserves printed math labels, coordinates, and symbols while
 * removing handwriting, shadows, paper creases, and scan noise.
 */
export async function callNanoBananaFigureRestore(params: {
  imageBase64: string;
  mimeType: string;
  mode?: FigureRestoreMode;
  instruction?: string;
  problemContext?: string;
}): Promise<{ ok: boolean; imageDataUrl?: string; modelUsed: string; error?: string }> {
  const key = process.env.GEMINI_API_KEY?.trim();
  const chain = getModelChain("visual_generate");
  if (!key) {
    return {
      ok: false,
      modelUsed: `${chain[0]} (no-key)`,
      error: "GEMINI_API_KEY 환경변수가 설정되어 있지 않습니다.",
    };
  }

  const mode: FigureRestoreMode = params.mode === "redraw" ? "redraw" : "clean";
  const cleanBase64 = params.imageBase64.replace(/^data:[^;]+;base64,/, "");
  const contextNote = params.problemContext?.trim()
    ? `\nReference problem text (use ONLY to disambiguate blurry printed labels inside the diagram; do NOT add problem sentences into the image): ${params.problemContext.trim().slice(0, 800)}`
    : "";
  const extraNote = params.instruction?.trim()
    ? `\nAdditional user request: ${params.instruction.trim().slice(0, 300)}`
    : "";

  const baseRules =
    mode === "redraw"
      ? `Redraw this Korean math/science exam figure from scratch as a crisp, publication-grade black-and-white vector-style exam diagram.`
      : `Restore and clean this cropped Korean math/science exam figure into a crisp, publication-grade black-and-white print diagram while keeping exact original geometry and proportions.`;

  const prompt = `${baseRules}
Strict requirements:
1. Pure flat white (#FFFFFF) background with zero paper texture, shadows, creases, camera tilt, or bleed-through.
2. Crisp, uniform black (#000000) lines, curves, axes, arrows, dashed lines, right-angle marks, and light neutral gray shading only where the original diagram is shaded.
3. COMPLETELY REMOVE all handwritten pencil/pen notes, student calculations, circled answers, checkmarks, red/blue grading marks, and smudges.
4. FAITHFULLY PRESERVE every printed mathematical label, letter (A, B, C, O, P, x, y, etc.), number, angle, coordinate, and curve/line intersection exactly as printed in the original figure. Use clean textbook serif/italic math typography.
5. Output ONLY the clean diagram itself with tight, balanced white margins. Do NOT add question numbers, captions, borders, or extra text not present in the original figure.${contextNote}${extraNote}`;

  const parts: Array<Record<string, unknown>> = [
    { text: prompt },
    {
      inlineData: {
        data: cleanBase64,
        mimeType: params.mimeType || "image/png",
      },
    },
  ];

  let lastError = "이미지 생성 모델 호출에 실패했습니다.";
  for (const model of chain) {
    try {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-goog-api-key": key,
          },
          signal: AbortSignal.timeout(45_000),
          body: JSON.stringify({
            contents: [{ parts }],
            generationConfig: {
              responseModalities: ["IMAGE", "TEXT"],
              temperature: mode === "clean" ? 0.15 : 0.3,
            },
          }),
        }
      );

      if (!res.ok) {
        const upstream = (await res.json().catch(() => null)) as {
          error?: { message?: string; status?: string };
        } | null;
        const msg = upstream?.error?.message || `HTTP ${res.status}`;
        lastError = `${model}: ${msg}`;
        if (res.status === 401 || res.status === 403) {
          return {
            ok: false,
            modelUsed: model,
            error: "Gemini API 키 인증 또는 이미지 생성 모델 권한을 확인해 주세요.",
          };
        }
        continue;
      }

      const data = (await res.json()) as {
        candidates?: Array<{
          content?: {
            parts?: Array<{
              inlineData?: { data?: string; mimeType?: string };
            }>;
          };
        }>;
      };
      const imgPart = data?.candidates?.[0]?.content?.parts?.find(p => p.inlineData?.data);
      if (imgPart?.inlineData?.data) {
        const mime = imgPart.inlineData.mimeType || "image/png";
        return {
          ok: true,
          imageDataUrl: `data:${mime};base64,${imgPart.inlineData.data}`,
          modelUsed: model,
        };
      }
      lastError = `${model}: 이미지 응답이 비어 있습니다.`;
    } catch (err) {
      lastError = err instanceof Error ? `${model}: ${err.message}` : `${model}: 요청 시간 초과`;
    }
  }

  return {
    ok: false,
    modelUsed: chain[0] || "gemini-3.1-flash-image-preview",
    error: lastError,
  };
}

/**
 * Ultra-low-cost (~2-5 KRW) math/science figure vectorization using standard Gemini vision models.
 * Outputs a clean black-and-white publication-grade inline SVG that the client rasterizes into
 * high-DPI PNG for seamless preview, PDF print, Word (.docx), and Hangul (.hwpx) export.
 */
export async function callVisionSvgRedraw(params: {
  imageBase64: string;
  mimeType: string;
  instruction?: string;
  problemContext?: string;
}): Promise<{ ok: boolean; svg?: string; modelUsed: string; error?: string }> {
  const key = process.env.GEMINI_API_KEY?.trim();
  const fastEnv = process.env.GEMINI_4_FAST_MODEL?.trim();
  const chain = [
    "gemini-3.1-flash-lite",
    "gemini-3.5-flash-lite",
    ...(fastEnv ? [fastEnv] : []),
    "gemini-2.5-flash",
  ].filter((m, i, a) => Boolean(m) && a.indexOf(m) === i);

  if (!key) {
    return {
      ok: false,
      modelUsed: `${chain[0]} (no-key)`,
      error: "GEMINI_API_KEY 환경변수가 설정되어 있지 않습니다.",
    };
  }

  const cleanBase64 = params.imageBase64.replace(/^data:[^;]+;base64,/, "");
  const contextNote = params.problemContext?.trim()
    ? `\nReference problem text (use ONLY to disambiguate blurry printed symbols; do NOT write problem sentences into the SVG): ${params.problemContext.trim().slice(0, 800)}`
    : "";
  const extraNote = params.instruction?.trim()
    ? `\nAdditional user request: ${params.instruction.trim().slice(0, 300)}`
    : "";

  const prompt = `Redraw this cropped Korean math/science exam figure as a clean, publication-grade black-and-white SVG diagram.
Strict rules:
1. Return ONLY JSON: {"svg":"<svg xmlns=\\"http://www.w3.org/2000/svg\\" viewBox=\\"0 0 W H\\" width=\\"W\\" height=\\"H\\">...</svg>"}.
2. Match the original diagram's aspect ratio (e.g., W around 360~480, H proportional) with generous white margin so NO label, arrow, or curve clips at the edges.
3. First element inside <svg> MUST be <rect width="100%" height="100%" fill="#ffffff"/>.
4. Draw crisp #000000 lines/curves/shapes (stroke-width 1.5~2), use <defs><marker> for axis arrows, stroke-dasharray for dashed auxiliary lines, and light gray (#e5e7eb or diagonal hatch pattern) ONLY where the original figure is shaded.
5. COMPLETELY IGNORE and OMIT all student handwriting, pencil scribbles, red/blue grading marks, circles, checkmarks, shadows, and paper artifacts.
6. FAITHFULLY PRESERVE every printed vertex label (A, B, C, O, P, Q, H, x, y, etc.), number, fraction, angle mark, right-angle square, and tick mark in the exact relative position. Use font-family="'Times New Roman', Georgia, serif" (font-style="italic" for single-letter math variables, normal for numbers and Korean).
7. Do NOT use external fonts, <image>, <foreignObject>, or scripts. Pure standalone SVG primitives and <text> only.${contextNote}${extraNote}`;

  const parts: Array<Record<string, unknown>> = [
    { text: prompt },
    {
      inlineData: {
        data: cleanBase64,
        mimeType: params.mimeType || "image/png",
      },
    },
  ];

  let lastError = "AI 벡터(SVG) 재작도에 실패했습니다.";
  for (const model of chain) {
    try {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-goog-api-key": key,
          },
          signal: AbortSignal.timeout(35_000),
          body: JSON.stringify({
            contents: [{ parts }],
            generationConfig: {
              temperature: 0.1,
              maxOutputTokens: 8192,
              responseMimeType: "application/json",
            },
          }),
        }
      );

      if (!res.ok) {
        const upstream = (await res.json().catch(() => null)) as { error?: { message?: string } } | null;
        lastError = `${model}: ${upstream?.error?.message || `HTTP ${res.status}`}`;
        if (res.status === 401 || res.status === 403) {
          return {
            ok: false,
            modelUsed: model,
            error: "Gemini API 키 인증 또는 모델 권한을 확인해 주세요.",
          };
        }
        continue;
      }

      const payload = (await res.json()) as {
        candidates?: Array<{
          content?: { parts?: Array<{ thought?: boolean; text?: string }> };
        }>;
      };
      const rawText = payload?.candidates?.[0]?.content?.parts
        ?.filter(p => !p.thought)
        .map(p => p.text ?? "")
        .join("")
        .trim();

      if (!rawText) {
        lastError = `${model}: 응답이 비어 있습니다.`;
        continue;
      }

      const cleaned = rawText
        .replace(/^```(?:json)?\s*/i, "")
        .replace(/\s*```$/i, "")
        .trim();
      let svgCandidate = "";
      try {
        const start = cleaned.indexOf("{");
        const end = cleaned.lastIndexOf("}");
        const parsed = JSON.parse(start !== -1 && end > start ? cleaned.slice(start, end + 1) : cleaned) as {
          svg?: unknown;
        };
        if (typeof parsed.svg === "string") svgCandidate = parsed.svg;
      } catch {
        // Fallback if model returned raw <svg>
        const m = cleaned.match(/<svg[\s\S]*<\/svg>/i);
        if (m) svgCandidate = m[0];
      }

      const svgMatch = svgCandidate.match(/<svg[\s\S]*<\/svg>/i);
      if (svgMatch) {
        const safeSvg = svgMatch[0]
          .replace(/<script[\s\S]*?<\/script>/gi, "")
          .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, "")
          .replace(/javascript:/gi, "");
        return {
          ok: true,
          svg: safeSvg,
          modelUsed: model,
        };
      }
      lastError = `${model}: 유효한 SVG 태그를 반환하지 않았습니다.`;
    } catch (err) {
      lastError = err instanceof Error ? `${model}: ${err.message}` : `${model}: 요청 시간 초과`;
    }
  }

  return {
    ok: false,
    modelUsed: chain[0] || "gemini-2.5-flash",
    error: lastError,
  };
}
