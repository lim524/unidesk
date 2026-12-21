import { normalizeFigureBox, type FigureBox } from "./typing-model";
import { convertHeicIfNeeded, isHeicFile } from "@/domains/files/universal-file-parser";

export type SourcePage = { id: string; name: string; image: string; selected: boolean; status: "ready" | "done" | "error"; error?: string };
export async function imageData(file: File, maxWidth = 1600): Promise<string> {
  const safeFile = await convertHeicIfNeeded(file);
  const bitmap = await createImageBitmap(safeFile);
  try {
    const scale = Math.min(1, maxWidth / bitmap.width, 2200 / bitmap.height);
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale); canvas.height = Math.round(bitmap.height * scale);
    const ctx = canvas.getContext("2d")!; ctx.fillStyle = "white"; ctx.fillRect(0, 0, canvas.width, canvas.height); ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL("image/jpeg", 0.88);
  } finally { bitmap.close(); }
}
export async function readSource(file: File): Promise<SourcePage[]> {
  if (file.size > 30 * 1024 * 1024) throw new Error("파일은 30MB 이하로 올려 주세요.");
  const make = (image: string, name: string): SourcePage => ({ id: crypto.randomUUID(), name, image, selected: true, status: "ready" });
  if (isHeicFile(file) || ["image/png", "image/jpeg", "image/webp"].includes(file.type) || /\.(png|jpe?g|webp)$/i.test(file.name)) {
    return [make(await imageData(file), file.name)];
  }
  if (file.type !== "application/pdf" && !file.name.toLowerCase().endsWith(".pdf")) throw new Error("PDF, JPG, PNG, WebP, HEIC 파일을 선택해 주세요.");
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = "/typing/pdf.worker.min.mjs";
  const task = pdfjs.getDocument({ wasmUrl: "/typing/wasm/", cMapUrl: "/typing/cmaps/", cMapPacked: true, standardFontDataUrl: "/typing/standard_fonts/", data: new Uint8Array(await file.arrayBuffer()) });
  try {
    const pdf = await task.promise;
    if (pdf.numPages > 30) throw new Error("PDF는 30페이지 이하로 나누어 올려 주세요.");
    const pages: SourcePage[] = [];
    for (let i = 1; i <= pdf.numPages; i++) {
      const page = await pdf.getPage(i), size = page.getViewport({ scale: 1 });
      const viewport = page.getViewport({ scale: Math.min(3, 2000 / size.width, 2800 / size.height) });
      const canvas = document.createElement("canvas"); canvas.width = Math.round(viewport.width); canvas.height = Math.round(viewport.height);
      await page.render({ canvas, viewport, background: "white" }).promise;
      pages.push(make(canvas.toDataURL("image/jpeg", 0.88), `${file.name} · ${i}쪽`));
      page.cleanup();
    }
    return pages;
  } finally { await task.destroy(); }
}

export function paddedFigureBox(box: FigureBox): FigureBox {
  return [Math.max(0, box[0] - 2), Math.max(0, box[1] - 10), Math.min(1000, box[2] + 10), Math.min(1000, box[3] + 10)];
}

export async function cropFigure(image: string, box: FigureBox): Promise<string> {
  const bounds = normalizeFigureBox(box);
  if (!bounds) throw new Error("그림 영역의 위·아래·좌·우 범위를 확인해 주세요.");
  if (!/^data:image\/(jpeg|png|webp);base64,/.test(image)) throw new Error("올바른 원본 이미지가 필요합니다.");
  const bitmap = await createImageBitmap(await (await fetch(image)).blob());
  try {
    const [top,left,bottom,right] = bounds;
    const x = Math.floor(bitmap.width * left / 1000), y = Math.floor(bitmap.height * top / 1000);
    const width = Math.min(bitmap.width, Math.ceil(bitmap.width * right / 1000)) - x;
    const height = Math.min(bitmap.height, Math.ceil(bitmap.height * bottom / 1000)) - y;
    if (width < 4 || height < 4) throw new Error("그림 영역이 너무 작습니다. 범위를 넓혀 주세요.");
    const scale = Math.min(1, 1200 / width, 1600 / height);
    const canvas = document.createElement("canvas"); canvas.width = Math.max(1, Math.round(width * scale)); canvas.height = Math.max(1, Math.round(height * scale));
    const ctx = canvas.getContext("2d")!; ctx.fillStyle = "white"; ctx.fillRect(0,0,canvas.width,canvas.height);
    ctx.drawImage(bitmap,x,y,width,height,0,0,canvas.width,canvas.height);
    return canvas.toDataURL("image/png");
  } finally { bitmap.close(); }
}

export interface LocalCleanOptions {
  removeColorMarks?: boolean;
  /** 0 (gentle) to 100 (aggressive whitening), default 50 */
  strength?: number;
}

/**
 * Zero-cost local browser canvas cleanup for photographed/scanned exam figures:
 * - Optionally removes red/blue/green/yellow grading pen & highlighter marks by chroma filtering
 * - Normalizes gray/tinted paper backgrounds to pure white (#FFFFFF)
 * - Keeps black printed ink lines sharp and preserves intentional gray shading
 */
export async function cleanFigureCanvas(
  image: string,
  options: LocalCleanOptions = {}
): Promise<string> {
  if (!/^data:image\/(jpeg|png|webp);base64,/.test(image)) {
    throw new Error("올바른 그림 이미지가 필요합니다.");
  }
  const removeColorMarks = options.removeColorMarks ?? true;
  const strength = Math.max(0, Math.min(100, options.strength ?? 50));

  const bitmap = await createImageBitmap(await (await fetch(image)).blob());
  try {
    const canvas = document.createElement("canvas");
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("캔버스를 초기화하지 못했습니다.");
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(bitmap, 0, 0);

    const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const data = imgData.data;
    const hist = new Uint32Array(256);
    const totalPixels = canvas.width * canvas.height;
    const isColorMark = new Uint8Array(totalPixels);

    for (let p = 0, i = 0; i < data.length; p++, i += 4) {
      const r = data[i];
      const g = data[i + 1];
      const b = data[i + 2];
      const maxC = Math.max(r, g, b);
      const minC = Math.min(r, g, b);
      const chroma = maxC - minC;
      const sat = maxC > 0 ? chroma / maxC : 0;

      // Red/blue/green/highlighter pen marks have noticeably higher chroma than monochrome print ink
      if (removeColorMarks && chroma >= 34 && sat >= 0.22 && maxC >= 70) {
        isColorMark[p] = 1;
        hist[255]++;
      } else {
        const luma = Math.round(0.299 * r + 0.587 * g + 0.114 * b);
        hist[luma]++;
      }
    }

    const percentile = (ratio: number) => {
      const target = totalPixels * ratio;
      let acc = 0;
      for (let v = 0; v < 256; v++) {
        acc += hist[v];
        if (acc >= target) return v;
      }
      return 255;
    };

    const bgLuma = Math.max(150, Math.min(248, percentile(0.86)));
    const inkLuma = Math.max(0, Math.min(95, percentile(0.04)));
    // Higher strength pushes light gray/pencil marks closer to pure white
    const margin = 8 + Math.round((strength / 100) * 34);
    const whitePoint = Math.max(120, bgLuma - margin);
    const blackPoint = Math.min(whitePoint - 36, Math.max(18, inkLuma + 10 + Math.round((strength / 100) * 18)));
    const span = Math.max(1, whitePoint - blackPoint);
    const whiteCut = 0.92 - (strength / 100) * 0.14;

    for (let p = 0, i = 0; i < data.length; p++, i += 4) {
      if (isColorMark[p]) {
        data[i] = 255;
        data[i + 1] = 255;
        data[i + 2] = 255;
        data[i + 3] = 255;
        continue;
      }
      const luma = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
      let t = (luma - blackPoint) / span;
      if (t <= 0) t = 0;
      else if (t >= whiteCut) t = 1;
      else t = Math.pow(t / whiteCut, 0.92);
      const out = Math.round(t * 255);
      data[i] = out;
      data[i + 1] = out;
      data[i + 2] = out;
      data[i + 3] = 255;
    }

    ctx.putImageData(imgData, 0, 0);
    return canvas.toDataURL("image/png");
  } finally {
    bitmap.close();
  }
}

/**
 * Ensures any data URL (e.g. image/webp from an AI API) is converted to PNG so HWPX/DOCX exporters
 * always receive a strictly supported PNG/JPEG image.
 */
export async function ensurePngDataUrl(dataUrl: string): Promise<string> {
  if (/^data:image\/(png|jpeg);base64,/.test(dataUrl)) return dataUrl;
  const bitmap = await createImageBitmap(await (await fetch(dataUrl)).blob());
  try {
    const canvas = document.createElement("canvas");
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("PNG 변환 캔버스를 초기화하지 못했습니다.");
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(bitmap, 0, 0);
    return canvas.toDataURL("image/png");
  } finally {
    bitmap.close();
  }
}

/**
 * Converts an AI-generated SVG diagram string into a crisp high-resolution (3x, print-grade) PNG
 * data URL so it renders identically in browser preview, PDF print, Word (.docx), and Hangul (.hwpx).
 */
export async function svgToHighResPng(svgMarkup: string, scale = 3): Promise<string> {
  const sanitized = svgMarkup
    .trim()
    .replace(/<script[\s\S]*?<\/script>/gi, "")
    .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, "")
    .replace(/javascript:/gi, "")
    .replace(/<image\b[^>]*>/gi, "");

  const match = sanitized.match(/<svg[\s\S]*<\/svg>/i);
  if (!match) throw new Error("유효한 SVG 도형 코드를 생성하지 못했습니다.");
  let svg = match[0];

  if (!/xmlns=/.test(svg)) {
    svg = svg.replace(/^<svg/i, '<svg xmlns="http://www.w3.org/2000/svg"');
  }

  let width = 420;
  let height = 300;
  const vb = svg.match(/viewBox\s*=\s*["']\s*[-\d.]+\s+[-\d.]+\s+([\d.]+)\s+([\d.]+)\s*["']/i);
  if (vb) {
    const vw = Number(vb[1]);
    const vh = Number(vb[2]);
    if (Number.isFinite(vw) && vw > 10 && Number.isFinite(vh) && vh > 10) {
      width = vw;
      height = vh;
    }
  } else {
    const wMatch = svg.match(/\bwidth\s*=\s*["']([\d.]+)/i);
    const hMatch = svg.match(/\bheight\s*=\s*["']([\d.]+)/i);
    if (wMatch && hMatch) {
      const vw = Number(wMatch[1]);
      const vh = Number(hMatch[1]);
      if (Number.isFinite(vw) && vw > 10 && Number.isFinite(vh) && vh > 10) {
        width = vw;
        height = vh;
      }
    }
  }

  // Ensure explicit pixel dimensions so Image draws crisply at target resolution
  const maxDim = 1500;
  const targetScale = Math.min(scale, maxDim / width, maxDim / height);
  const outW = Math.max(60, Math.round(width * targetScale));
  const outH = Math.max(60, Math.round(height * targetScale));

  const sizedSvg = svg.replace(/^<svg\b([^>]*)>/i, (_, attrs: string) => {
    const cleanedAttrs = attrs
      .replace(/\bwidth\s*=\s*["'][^"']*["']/gi, "")
      .replace(/\bheight\s*=\s*["'][^"']*["']/gi, "");
    return `<svg${cleanedAttrs} width="${outW}" height="${outH}">`;
  });

  const blob = new Blob([sizedSvg], { type: "image/svg+xml;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const node = new Image();
      node.onload = () => resolve(node);
      node.onerror = () => reject(new Error("생성된 SVG 도형을 이미지로 변환하지 못했습니다."));
      node.src = url;
    });
    const canvas = document.createElement("canvas");
    canvas.width = outW;
    canvas.height = outH;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("SVG 변환 캔버스를 초기화하지 못했습니다.");
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, outW, outH);
    ctx.drawImage(img, 0, 0, outW, outH);
    return canvas.toDataURL("image/png");
  } finally {
    URL.revokeObjectURL(url);
  }
}
