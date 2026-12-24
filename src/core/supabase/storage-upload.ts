"use client";

import { getSupabaseBrowserClient } from "./client";
import type { MathProblemItem, UnideskState } from "../types";

const ASSETS_BUCKET = "unidesk-assets";

function dataUrlToBlob(dataUrl: string): { blob: Blob; ext: string; mime: string } | null {
  const match = dataUrl.match(/^data:(image\/(?:png|jpeg|jpg|webp));base64,(.+)$/i);
  if (!match) return null;
  const rawMime = match[1].toLowerCase();
  const mime = rawMime === "image/jpg" ? "image/jpeg" : rawMime;
  const ext = mime === "image/png" ? "png" : mime === "image/webp" ? "webp" : "jpg";
  try {
    const bin = atob(match[2]);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) {
      bytes[i] = bin.charCodeAt(i);
    }
    return { blob: new Blob([bytes], { type: mime }), ext, mime };
  } catch {
    return null;
  }
}

/**
 * Uploads an inline base64 data URL image to Supabase Storage (`unidesk-assets`)
 * and returns its public HTTPS URL. Falls back silently to the original dataUrl
 * in local dev mode or if the storage bucket hasn't been created yet.
 */
export async function uploadFigureDataUrl(dataUrl: string, userId: string): Promise<string> {
  if (!dataUrl || !dataUrl.startsWith("data:image/") || !userId) return dataUrl;
  const supabase = getSupabaseBrowserClient();
  if (!supabase) return dataUrl;

  const decoded = dataUrlToBlob(dataUrl);
  if (!decoded) return dataUrl;

  // Keep bucket limit (5MB) safe
  if (decoded.blob.size > 4.8 * 1024 * 1024) return dataUrl;

  const filePath = `${userId}/figures/${crypto.randomUUID()}.${decoded.ext}`;
  const { error } = await supabase.storage.from(ASSETS_BUCKET).upload(filePath, decoded.blob, {
    contentType: decoded.mime,
    cacheControl: "31536000",
    upsert: false,
  });

  if (error) {
    return dataUrl;
  }

  const { data } = supabase.storage.from(ASSETS_BUCKET).getPublicUrl(filePath);
  return data?.publicUrl || dataUrl;
}

export async function offloadProblemFigures(
  items: MathProblemItem[],
  userId: string
): Promise<{ items: MathProblemItem[]; changed: boolean }> {
  if (!userId || items.length === 0) return { items, changed: false };
  let changed = false;
  const next = await Promise.all(
    items.map(async item => {
      if (!item.figureImageUrl || !item.figureImageUrl.startsWith("data:image/")) {
        return item;
      }
      const uploadedUrl = await uploadFigureDataUrl(item.figureImageUrl, userId);
      if (uploadedUrl !== item.figureImageUrl) {
        changed = true;
        return { ...item, figureImageUrl: uploadedUrl };
      }
      return item;
    })
  );
  return { items: next, changed };
}

function stripLargeDataUrl(url?: string): string | undefined {
  if (!url) return url;
  if (url.startsWith("data:image/") && url.length > 8_000) {
    return undefined;
  }
  return url;
}

/**
 * Fallback serializer when browser localStorage hits its ~5MB quota.
 * Strips large inline base64 images from the local cache copy while keeping
 * all structured student, record, problem text, and exam paper data intact.
 */
export function stripHeavyBase64ForLocalStorage(state: UnideskState): UnideskState {
  return {
    ...state,
    problems: state.problems.map(p => ({
      ...p,
      figureImageUrl: stripLargeDataUrl(p.figureImageUrl),
    })),
    savedExamPapers: (state.savedExamPapers || []).map(paper => ({
      ...paper,
      problems: paper.problems.map(p => ({
        ...p,
        figureImageUrl: stripLargeDataUrl(p.figureImageUrl),
      })),
    })),
    kakaoJobs: state.kakaoJobs.slice(0, 60).map(j => ({
      ...j,
      attachmentPreviewUrl: stripLargeDataUrl(j.attachmentPreviewUrl),
    })),
  };
}
