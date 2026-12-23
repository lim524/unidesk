import type { DailyLearningRecord, TextbookProgress } from "../types";

export const TEXTBOOK_ROLES = ["정규수업", "유형서", "선행", "워크북", "내신대비", "클리닉"] as const;

export function getTextbookPct(book: Pick<TextbookProgress, "completedPage" | "totalPages">): number {
  if (!book.totalPages || book.totalPages <= 0) return 0;
  return Math.min(100, Math.max(0, Math.round((book.completedPage / book.totalPages) * 100)));
}

/**
 * Resolves a DailyLearningRecord's textbooks array, gracefully falling back to legacy single-book scalar fields.
 */
export function resolveRecordTextbooks(
  rec?: Partial<
    Pick<
      DailyLearningRecord,
      "textbooks" | "bookTitle" | "progressScope" | "nextHomework" | "completedPage" | "totalPages"
    >
  > | null
): TextbookProgress[] {
  if (!rec) return [];
  if (Array.isArray(rec.textbooks) && rec.textbooks.length > 0) {
    return rec.textbooks.map((b, idx) => ({
      id: b.id || `tb-${idx + 1}`,
      title: (b.title || "").trim() || "교재 미지정",
      role: (b.role || "").trim() || (idx === 0 ? "정규수업" : "유형서"),
      progressScope: b.progressScope || "",
      nextHomework: b.nextHomework || "",
      completedPage: Math.max(0, Number(b.completedPage) || 0),
      totalPages: Math.max(1, Number(b.totalPages) || 180),
    }));
  }

  const hasLegacy = Boolean(
    rec.bookTitle?.trim() ||
      rec.progressScope?.trim() ||
      rec.nextHomework?.trim() ||
      (rec.completedPage && rec.completedPage > 0)
  );
  if (!hasLegacy) return [];

  return [
    {
      id: "tb-1",
      title: rec.bookTitle?.trim() || "쎈 수학",
      role: "정규수업",
      progressScope: rec.progressScope || "",
      nextHomework: rec.nextHomework || "",
      completedPage: Math.max(0, Number(rec.completedPage) || 0),
      totalPages: Math.max(1, Number(rec.totalPages) || 180),
    },
  ];
}

export function computeBooksProgressPct(books: TextbookProgress[]): number {
  const valid = books.filter(b => b.totalPages > 0);
  if (valid.length === 0) return 0;
  const total = valid.reduce((sum, b) => sum + getTextbookPct(b), 0);
  return Math.round(total / valid.length);
}

/**
 * Merges incoming textbook updates (matched by normalized title) into an existing textbook list.
 */
export function mergeTextbookUpdates(
  existing: TextbookProgress[],
  incoming: Array<{
    id?: string;
    title: string;
    role?: string;
    progressScope?: string;
    nextHomework?: string;
    completedPage?: number;
    totalPages?: number;
  }>
): TextbookProgress[] {
  const next = existing.map(b => ({ ...b }));
  const norm = (s: string) => s.replace(/\s+/g, "").toLowerCase();

  for (const item of incoming) {
    const cleanTitle = (item.title || "").trim();
    if (!cleanTitle) continue;
    const targetNorm = norm(cleanTitle);
    const foundIdx = next.findIndex(
      b =>
        (item.id && b.id === item.id) ||
        norm(b.title) === targetNorm ||
        (targetNorm.length >= 2 && (norm(b.title).includes(targetNorm) || targetNorm.includes(norm(b.title))))
    );

    if (foundIdx >= 0) {
      const prev = next[foundIdx];
      next[foundIdx] = {
        ...prev,
        title: cleanTitle.length >= prev.title.length ? cleanTitle : prev.title,
        role: item.role ?? prev.role,
        progressScope: item.progressScope ?? prev.progressScope,
        nextHomework: item.nextHomework ?? prev.nextHomework,
        completedPage: item.completedPage ?? prev.completedPage,
        totalPages: item.totalPages && item.totalPages > 0 ? item.totalPages : prev.totalPages,
      };
    } else {
      next.push({
        id: item.id || `tb-${crypto.randomUUID().slice(0, 6)}`,
        title: cleanTitle,
        role: item.role || (next.length === 0 ? "정규수업" : "유형서"),
        progressScope: item.progressScope || "",
        nextHomework: item.nextHomework || "",
        completedPage: Math.max(0, Number(item.completedPage) || 0),
        totalPages: Math.max(1, Number(item.totalPages) || 180),
      });
    }
  }
  return next;
}
