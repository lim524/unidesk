import dayjs from "dayjs";
import type { ChatThread, CopilotMessage } from "@/core/types";

export const MAX_CHAT_THREADS = 50;
export const MAX_MESSAGES_PER_THREAD = 100;
export const CHAT_HISTORY_STORAGE_KEY = "unidesk:v2.6:chat_history";
export const DEFAULT_THREAD_TITLE = "새 대화";

export interface LocalChatHistoryCache {
  activeThreadId: string;
  threads: ChatThread[];
  messagesByThread: Record<string, CopilotMessage[]>;
}

export interface ChatThreadDateGroup {
  key: string;
  label: string;
  threads: ChatThread[];
}

export function createWelcomeCopilotMessage(): CopilotMessage {
  return {
    id: `msg-welcome-${crypto.randomUUID().slice(0, 6)}`,
    role: "assistant",
    content:
      "안녕하세요, 선생님! **UNIDESK AI 코파일럿**입니다.\n어느 화면에 계시든 저에게 바로 지시하시면 학생 기록, AI 템플릿 제작, 시험지·데이터 분석, 쌍둥이 문제 출제, 카톡 발송 준비까지 직접 처리해 드립니다.\n\n예시:\n• *\"고1 심화 A반 전원 출석, 쎈 p.78까지 진도 반영해줘\"*\n• *\"학생 오답 단원으로 쌍둥이 3문제 만들어줘\"*\n• *\"이번 시험지 킬러 문항 대비 커리큘럼 정리해줘\"*",
    modelUsed: "gemini-4-hydrogen",
    createdAt: new Date().toISOString(),
  };
}

export function createFreshThread(title = DEFAULT_THREAD_TITLE): {
  thread: ChatThread;
  messages: CopilotMessage[];
} {
  const now = new Date().toISOString();
  const id = `thr-${crypto.randomUUID().slice(0, 10)}`;
  const welcome = createWelcomeCopilotMessage();
  return {
    thread: {
      id,
      title,
      pinned: false,
      messageCount: 1,
      lastMessageAt: now,
      createdAt: now,
      updatedAt: now,
    },
    messages: [welcome],
  };
}

/**
 * Extracts a concise, readable conversation title from the first user prompt.
 */
export function generateThreadTitle(rawPrompt: string, attachmentName?: string): string {
  // Strip bracketed analytics/page context headers like `[현재 보고 있는 ...]\n`
  const stripped = rawPrompt
    .replace(/^\[[^\]]+\]\s*/g, "")
    .replace(/["'“”‘’`]/g, "")
    .replace(/\s+/g, " ")
    .trim();

  const candidate = stripped || (attachmentName ? `${attachmentName} 분석` : DEFAULT_THREAD_TITLE);
  if (candidate.length <= 26) return candidate;
  return `${candidate.slice(0, 25).trimEnd()}…`;
}

/**
 * Sorts threads: pinned first, then most recently active descending.
 */
export function sortChatThreads(threads: ChatThread[]): ChatThread[] {
  return [...threads].sort((a, b) => {
    if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
    return b.lastMessageAt.localeCompare(a.lastMessageAt);
  });
}

/**
 * Enforces MAX_CHAT_THREADS (default 50). Pinned threads and activeThreadId are protected first;
 * oldest unpinned threads are pruned FIFO.
 */
export function enforceThreadQuota(
  threads: ChatThread[],
  messagesByThread: Record<string, CopilotMessage[]>,
  activeThreadId: string,
  maxThreads = MAX_CHAT_THREADS
): {
  threads: ChatThread[];
  messagesByThread: Record<string, CopilotMessage[]>;
  prunedIds: string[];
} {
  const sorted = sortChatThreads(threads);
  if (sorted.length <= maxThreads) {
    return { threads: sorted, messagesByThread, prunedIds: [] };
  }

  const excess = sorted.length - maxThreads;
  // Candidates to prune: unpinned, oldest first (prefer keeping activeThreadId unless forced)
  const unpinnedOldest = [...sorted]
    .filter(t => !t.pinned)
    .sort((a, b) => {
      if (a.id === activeThreadId) return 1;
      if (b.id === activeThreadId) return -1;
      return a.lastMessageAt.localeCompare(b.lastMessageAt);
    });

  const victims = new Set(unpinnedOldest.slice(0, excess).map(t => t.id));
  if (victims.size === 0) {
    return { threads: sorted, messagesByThread, prunedIds: [] };
  }

  const nextThreads = sorted.filter(t => !victims.has(t.id));
  const nextMessages: Record<string, CopilotMessage[]> = {};
  for (const [tid, msgs] of Object.entries(messagesByThread)) {
    if (!victims.has(tid)) {
      nextMessages[tid] = msgs;
    }
  }

  return {
    threads: nextThreads,
    messagesByThread: nextMessages,
    prunedIds: Array.from(victims),
  };
}

/**
 * Enforces MAX_MESSAGES_PER_THREAD (default 100) while keeping the latest messages.
 */
export function trimThreadMessages(
  messages: CopilotMessage[],
  maxMessages = MAX_MESSAGES_PER_THREAD
): CopilotMessage[] {
  if (messages.length <= maxMessages) return messages;
  return messages.slice(-maxMessages);
}

/**
 * Groups threads in ChatGPT-style KST date buckets:
 * 고정됨 -> 오늘 -> 어제 -> 지난 7일 -> 지난 30일 -> YYYY년 M월
 */
export function groupThreadsByDate(
  threads: ChatThread[],
  searchQuery = ""
): ChatThreadDateGroup[] {
  const q = searchQuery.trim().toLowerCase();
  const filtered = q
    ? threads.filter(t => t.title.toLowerCase().includes(q))
    : threads;

  const sorted = sortChatThreads(filtered);
  const pinned = sorted.filter(t => t.pinned);
  const regular = sorted.filter(t => !t.pinned);

  const groups: ChatThreadDateGroup[] = [];
  if (pinned.length > 0) {
    groups.push({ key: "pinned", label: "고정됨", threads: pinned });
  }

  const now = dayjs();
  const todayStart = now.startOf("day");
  const yesterdayStart = todayStart.subtract(1, "day");
  const weekStart = todayStart.subtract(7, "day");
  const monthStart = todayStart.subtract(30, "day");

  const todayList: ChatThread[] = [];
  const yesterdayList: ChatThread[] = [];
  const weekList: ChatThread[] = [];
  const monthList: ChatThread[] = [];
  const olderMonths = new Map<string, { label: string; threads: ChatThread[] }>();

  for (const t of regular) {
    const dt = dayjs(t.lastMessageAt || t.createdAt);
    if (!dt.isValid() || dt.isSame(todayStart, "day") || dt.isAfter(todayStart)) {
      todayList.push(t);
    } else if (dt.isSame(yesterdayStart, "day")) {
      yesterdayList.push(t);
    } else if (dt.isAfter(weekStart) || dt.isSame(weekStart, "day")) {
      weekList.push(t);
    } else if (dt.isAfter(monthStart) || dt.isSame(monthStart, "day")) {
      monthList.push(t);
    } else {
      const mKey = dt.format("YYYY-MM");
      const mLabel = dt.format("YYYY년 M월");
      const bucket = olderMonths.get(mKey) ?? { label: mLabel, threads: [] };
      bucket.threads.push(t);
      olderMonths.set(mKey, bucket);
    }
  }

  if (todayList.length > 0) groups.push({ key: "today", label: "오늘", threads: todayList });
  if (yesterdayList.length > 0) groups.push({ key: "yesterday", label: "어제", threads: yesterdayList });
  if (weekList.length > 0) groups.push({ key: "week", label: "지난 7일", threads: weekList });
  if (monthList.length > 0) groups.push({ key: "month", label: "지난 30일", threads: monthList });

  const sortedMonthKeys = Array.from(olderMonths.keys()).sort((a, b) => b.localeCompare(a));
  for (const mKey of sortedMonthKeys) {
    const bucket = olderMonths.get(mKey)!;
    groups.push({ key: `m-${mKey}`, label: bucket.label, threads: bucket.threads });
  }

  return groups;
}

export function formatThreadTimestamp(iso: string): string {
  const dt = dayjs(iso);
  if (!dt.isValid()) return "";
  const now = dayjs();
  if (dt.isSame(now, "day")) {
    return dt.format("HH:mm");
  }
  if (dt.isSame(now.subtract(1, "day"), "day")) {
    return "어제";
  }
  if (dt.year() === now.year()) {
    return dt.format("MM.DD");
  }
  return dt.format("YY.MM.DD");
}
