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
      "nano-banana-3",
      "gemini-2.5-flash-image-preview",
      "imagen-3.0-generate-002",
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

  return [
    ...(fastEnv ? [fastEnv] : []),
    "gemini-4-hydrogen",
    "gemini-4-carbon",
    "gemini-2.5-flash",
    "gemini-2.0-flash",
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
