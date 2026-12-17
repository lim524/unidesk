import katex from "katex";

export interface MathSegment {
  math: boolean;
  display: boolean;
  value: string;
}

export function splitMath(text: string): MathSegment[] {
  const parts: MathSegment[] = [];
  const re = /\$\$([\s\S]+?)\$\$|(?<!\\)\$([^$\n]+?)(?<!\\)\$/g;
  let end = 0;
  for (const match of text.matchAll(re)) {
    const idx = match.index ?? 0;
    if (idx > end) {
      parts.push({ math: false, display: false, value: text.slice(end, idx) });
    }
    parts.push({
      math: true,
      display: match[1] !== undefined,
      value: match[1] ?? match[2] ?? "",
    });
    end = idx + match[0].length;
  }
  if (end < text.length) {
    parts.push({ math: false, display: false, value: text.slice(end) });
  }
  return parts;
}

export function renderMathHtml(text: string): string {
  const escape = (s: string) =>
    s
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/\n/g, "<br/>");

  return splitMath(text)
    .map(seg => {
      if (!seg.math) return escape(seg.value);
      try {
        return katex.renderToString(seg.value, {
          displayMode: seg.display,
          throwOnError: false,
          strict: false,
        });
      } catch {
        return escape(seg.value);
      }
    })
    .join("");
}

export const CHOICE_LABELS = ["①", "②", "③", "④", "⑤"];
