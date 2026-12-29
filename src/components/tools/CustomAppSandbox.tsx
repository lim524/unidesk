"use client";

import { useEffect, useImperativeHandle, useMemo, useRef, forwardRef } from "react";
import type { AcademyClass, DailyLearningRecord, StudentRecord } from "@/core/types";

export interface CustomAppSandboxHandle {
  print: () => void;
  reload: () => void;
}

export interface SandboxMemoInput {
  title: string;
  content?: string;
  dueDate?: string;
  category?: "todo" | "handoff" | "plan";
}

export interface SandboxDailyPatch {
  date?: string;
  attendance?: DailyLearningRecord["attendance"];
  homework?: DailyLearningRecord["homework"];
  attitude?: DailyLearningRecord["attitude"];
  vocabStatus?: DailyLearningRecord["vocabStatus"];
  memo?: string;
}

interface CustomAppSandboxProps {
  appId: string;
  htmlCode: string;
  academyName: string;
  classes: AcademyClass[];
  students: StudentRecord[];
  dailyRecords?: DailyLearningRecord[];
  savedState?: Record<string, unknown>;
  onSaveState?: (nextState: Record<string, unknown>) => void;
  onAddMemo?: (memo: SandboxMemoInput) => void;
  onUpsertDaily?: (studentId: string, patch: SandboxDailyPatch) => void;
  onRuntimeError?: (errorMessage: string) => void;
  onRequestClose?: () => void;
  className?: string;
}

function escapeScriptJson(value: unknown): string {
  return JSON.stringify(value)
    .replace(/</g, "\\u003c")
    .replace(/>/g, "\\u003e")
    .replace(/&/g, "\\u0026")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");
}

function buildSandboxedDocument(params: {
  appId: string;
  htmlCode: string;
  academyName: string;
  classes: Array<{ id: string; name: string; scheduleDays: number[] }>;
  students: Array<{ id: string; classId: string; name: string; grade: string; schoolName?: string }>;
  dailyRecords: Array<{
    studentId: string;
    date: string;
    attendance: string;
    homework: string;
    totalWrong: number;
    correctedCount: number;
    wrongCompleted: boolean;
    wrongUnits: string[];
    exams: Array<{ name: string; score: number; maxScore: number }>;
    bookTitle: string;
    progressScope: string;
  }>;
  savedState: Record<string, unknown>;
}): string {
  const payloadJson = escapeScriptJson({
    appId: params.appId,
    academyName: params.academyName,
    classes: params.classes,
    students: params.students,
    dailyRecords: params.dailyRecords,
    savedState: params.savedState,
  });

  const cspMeta = `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; media-src data: blob:;" />`;

  const bridgeScript = `<script>
(function() {
  var boot = ${payloadJson};
  var saveTimer = null;
  window.UNIDESK = {
    academyName: boot.academyName || "UNIDESK",
    classes: Array.isArray(boot.classes) ? boot.classes : [],
    students: Array.isArray(boot.students) ? boot.students : [],
    dailyRecords: Array.isArray(boot.dailyRecords) ? boot.dailyRecords : [],
    savedState: boot.savedState && typeof boot.savedState === "object" ? boot.savedState : {},
    saveState: function(nextState) {
      if (!nextState || typeof nextState !== "object") return;
      window.UNIDESK.savedState = nextState;
      clearTimeout(saveTimer);
      saveTimer = setTimeout(function() {
        try {
          window.parent.postMessage({
            __unideskTool: true,
            appId: boot.appId,
            type: "SAVE_STATE",
            state: nextState
          }, "*");
        } catch (e) {}
      }, 280);
    },
    addMemo: function(memo) {
      if (!memo || typeof memo.title !== "string" || !memo.title.trim()) return;
      try {
        window.parent.postMessage({
          __unideskTool: true,
          appId: boot.appId,
          type: "ADD_MEMO",
          memo: {
            title: String(memo.title).trim().slice(0, 80),
            content: memo.content ? String(memo.content).trim().slice(0, 500) : "",
            dueDate: memo.dueDate ? String(memo.dueDate).slice(0, 10) : undefined,
            category: memo.category === "handoff" || memo.category === "plan" ? memo.category : "todo"
          }
        }, "*");
      } catch (e) {}
    },
    upsertDaily: function(studentId, patch) {
      if (!studentId || !patch || typeof patch !== "object") return;
      try {
        window.parent.postMessage({
          __unideskTool: true,
          appId: boot.appId,
          type: "UPSERT_DAILY",
          studentId: String(studentId),
          patch: patch
        }, "*");
      } catch (e) {}
    }
  };

  window.addEventListener("message", function(ev) {
    if (ev && ev.data && ev.data.__unideskParent && ev.data.type === "PRINT") {
      try { window.print(); } catch (e) {}
    }
  });

  window.addEventListener("keydown", function(ev) {
    if (!ev) return;
    if (ev.key === "Escape") {
      try {
        window.parent.postMessage({
          __unideskTool: true,
          appId: boot.appId,
          type: "EXIT_FULLSCREEN"
        }, "*");
      } catch (e) {}
    }
  });

  window.addEventListener("error", function(ev) {
    try {
      window.parent.postMessage({
        __unideskTool: true,
        appId: boot.appId,
        type: "RUNTIME_ERROR",
        message: (ev && ev.message ? ev.message : "스크립트 실행 오류") + (ev && ev.lineno ? " (line " + ev.lineno + ")" : "")
      }, "*");
    } catch (e) {}
  });

  window.addEventListener("unhandledrejection", function(ev) {
    try {
      var reason = ev && ev.reason ? (ev.reason.message || String(ev.reason)) : "비동기 처리 오류";
      window.parent.postMessage({
        __unideskTool: true,
        appId: boot.appId,
        type: "RUNTIME_ERROR",
        message: reason
      }, "*");
    } catch (e) {}
  });
})();
</script>`;

  const injected = `${cspMeta}\n${bridgeScript}`;
  const raw = params.htmlCode || "";

  if (/<head[^>]*>/i.test(raw)) {
    return raw.replace(/<head([^>]*)>/i, `<head$1>\n${injected}\n`);
  }
  if (/<html[^>]*>/i.test(raw)) {
    return raw.replace(/<html([^>]*)>/i, `<html$1>\n<head>\n${injected}\n</head>\n`);
  }
  return `<!DOCTYPE html><html lang="ko"><head><meta charset="UTF-8" />${injected}</head><body>${raw}</body></html>`;
}

export const CustomAppSandbox = forwardRef<CustomAppSandboxHandle, CustomAppSandboxProps>(
  function CustomAppSandbox(
    {
      appId,
      htmlCode,
      academyName,
      classes,
      students,
      dailyRecords = [],
      savedState,
      onSaveState,
      onAddMemo,
      onUpsertDaily,
      onRuntimeError,
      onRequestClose,
      className = "",
    },
    ref
  ) {
    const iframeRef = useRef<HTMLIFrameElement>(null);
    const initialStateRef = useRef<Record<string, unknown>>(savedState || {});
    const prevAppKeyRef = useRef<string>(`${appId}::${htmlCode.length}`);

    // Only reset initialStateRef when switching apps or when HTML code changes (prevents reload loop on saveState)
    const appRenderKey = `${appId}::${htmlCode.length}::${htmlCode.slice(0, 48)}`;
    if (prevAppKeyRef.current !== appRenderKey) {
      prevAppKeyRef.current = appRenderKey;
      initialStateRef.current = savedState || {};
    }

    const safeClasses = useMemo(
      () =>
        classes.map(c => ({
          id: c.id,
          name: c.name,
          scheduleDays: c.scheduleDays || [],
        })),
      [classes]
    );

    // Strip PII (phone numbers, parent info, private notes) before injecting into sandboxed app
    const safeStudents = useMemo(
      () =>
        students.map(s => ({
          id: s.id,
          classId: s.classId,
          name: s.name,
          grade: s.grade,
          schoolName: s.schoolName || "",
        })),
      [students]
    );

    const safeDailyRecords = useMemo(
      () =>
        dailyRecords.slice(0, 160).map(r => ({
          studentId: r.studentId,
          date: r.date,
          attendance: r.attendance || "",
          homework: r.homework || "",
          totalWrong: Number(r.totalWrong) || 0,
          correctedCount: Number(r.correctedCount) || 0,
          wrongCompleted: Boolean(r.wrongCompleted),
          wrongUnits: Array.isArray(r.wrongUnits) ? r.wrongUnits.slice(0, 6) : [],
          exams: Array.isArray(r.exams)
            ? r.exams.slice(0, 6).map(e => ({
                name: e.name,
                score: Number(e.score) || 0,
                maxScore: Number(e.maxScore) || 100,
              }))
            : [],
          bookTitle: r.bookTitle || "",
          progressScope: r.progressScope || "",
        })),
      [dailyRecords]
    );

    const srcDoc = useMemo(
      () =>
        buildSandboxedDocument({
          appId,
          htmlCode,
          academyName,
          classes: safeClasses,
          students: safeStudents,
          dailyRecords: safeDailyRecords,
          savedState: initialStateRef.current,
        }),
      // eslint-disable-next-line react-hooks/exhaustive-deps
      [appRenderKey, academyName, safeClasses, safeStudents, safeDailyRecords]
    );

    const onSaveRef = useRef(onSaveState);
    onSaveRef.current = onSaveState;
    const onAddMemoRef = useRef(onAddMemo);
    onAddMemoRef.current = onAddMemo;
    const onUpsertDailyRef = useRef(onUpsertDaily);
    onUpsertDailyRef.current = onUpsertDaily;
    const onErrorRef = useRef(onRuntimeError);
    onErrorRef.current = onRuntimeError;
    const onCloseRef = useRef(onRequestClose);
    onCloseRef.current = onRequestClose;
    const validStudentIdsRef = useRef<Set<string>>(new Set());
    validStudentIdsRef.current = new Set(students.map(s => s.id));

    useEffect(() => {
      function handleMessage(ev: MessageEvent) {
        if (!iframeRef.current || ev.source !== iframeRef.current.contentWindow) return;
        const data = ev.data as {
          __unideskTool?: boolean;
          appId?: string;
          type?: string;
          state?: Record<string, unknown>;
          memo?: SandboxMemoInput;
          studentId?: string;
          patch?: SandboxDailyPatch;
          message?: string;
        } | null;
        if (!data || !data.__unideskTool || data.appId !== appId) return;

        if (data.type === "SAVE_STATE" && data.state && typeof data.state === "object") {
          initialStateRef.current = data.state;
          onSaveRef.current?.(data.state);
        } else if (data.type === "ADD_MEMO" && data.memo?.title?.trim()) {
          onAddMemoRef.current?.(data.memo);
        } else if (
          data.type === "UPSERT_DAILY" &&
          data.studentId &&
          validStudentIdsRef.current.has(data.studentId) &&
          data.patch &&
          typeof data.patch === "object"
        ) {
          const p = data.patch;
          const cleanPatch: SandboxDailyPatch = {};
          if (typeof p.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(p.date)) cleanPatch.date = p.date;
          if (p.attendance === "출석" || p.attendance === "지각" || p.attendance === "결석" || p.attendance === "조퇴") {
            cleanPatch.attendance = p.attendance;
          }
          if (p.homework === "O" || p.homework === "△" || p.homework === "X") {
            cleanPatch.homework = p.homework;
          }
          if (p.attitude === "상" || p.attitude === "중" || p.attitude === "하") {
            cleanPatch.attitude = p.attitude;
          }
          if (p.vocabStatus === "통과" || p.vocabStatus === "재시" || p.vocabStatus === "미응시") {
            cleanPatch.vocabStatus = p.vocabStatus;
          }
          if (typeof p.memo === "string") {
            cleanPatch.memo = p.memo.slice(0, 200);
          }
          if (Object.keys(cleanPatch).length > 0) {
            onUpsertDailyRef.current?.(data.studentId, cleanPatch);
          }
        } else if (data.type === "EXIT_FULLSCREEN") {
          onCloseRef.current?.();
        } else if (data.type === "RUNTIME_ERROR" && data.message) {
          onErrorRef.current?.(data.message);
        }
      }

      window.addEventListener("message", handleMessage);
      return () => window.removeEventListener("message", handleMessage);
    }, [appId]);

    useImperativeHandle(ref, () => ({
      print: () => {
        iframeRef.current?.contentWindow?.postMessage(
          { __unideskParent: true, type: "PRINT" },
          "*"
        );
      },
      reload: () => {
        if (iframeRef.current) {
          iframeRef.current.srcdoc = srcDoc;
        }
      },
    }));

    return (
      <iframe
        ref={iframeRef}
        title={`unidesk-tool-${appId}`}
        srcDoc={srcDoc}
        sandbox="allow-scripts allow-modals allow-downloads"
        className={`h-full w-full border-0 bg-white ${className}`}
      />
    );
  }
);
