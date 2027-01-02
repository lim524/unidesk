"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowUp,
  ArrowUpRight,
  Code2,
  Copy,
  Grid2x2,
  Loader2,
  Plus,
  Printer,
  RotateCcw,
  Sparkles,
  Timer,
  Trash2,
  Users,
  Wrench,
  X,
} from "lucide-react";
import { useAuth } from "@/core/auth/AuthProvider";
import { authFetch } from "@/core/auth/auth-fetch";
import { useUnidesk } from "@/core/store/UnideskStoreProvider";
import { APP_IDEA_STARTERS, BUILTIN_PRESET_APPS } from "@/domains/tools/preset-apps";
import {
  CustomAppSandbox,
  type CustomAppSandboxHandle,
} from "@/components/tools/CustomAppSandbox";
import { ScrambleText } from "@/components/motion/MathiPrimitives";
import type { CustomAcademyApp } from "@/core/types";

const PRESET_STATES_STORAGE_KEY = "unidesk:v2.6:preset_tool_states";

const CATEGORY_LABELS: Record<CustomAcademyApp["category"], string> = {
  classroom: "교실 운영",
  schedule: "일정 · 보강",
  student: "학생 관리",
  utility: "기타 도구",
};

function renderAppIcon(app: CustomAcademyApp) {
  if (app.id === "preset-seating-chart") return <Grid2x2 size={16} />;
  if (app.id === "preset-roulette-teams") return <Users size={16} />;
  if (app.id === "preset-exam-timer") return <Timer size={16} />;
  if (app.category === "classroom") return <Grid2x2 size={16} />;
  if (app.category === "student") return <Users size={16} />;
  return <Wrench size={16} />;
}

export default function AcademyToolsPage() {
  const { syncPointsBalance } = useAuth();
  const {
    state,
    saveCustomAppDirect,
    updateCustomAppStateDirect,
    deleteCustomAppDirect,
    addMemoDirect,
    upsertDailyDirect,
    updateSettingsDirect,
  } = useUnidesk();

  const customApps = useMemo(() => state.customApps || [], [state.customApps]);

  // Persist preset tool states (e.g. saved seating history & custom seat layout) in localStorage
  const [presetStates, setPresetStates] = useState<Record<string, Record<string, unknown>>>({});
  const [presetHydrated, setPresetHydrated] = useState(false);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(PRESET_STATES_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Record<string, Record<string, unknown>>;
        if (parsed && typeof parsed === "object") {
          setPresetStates(parsed);
        }
      }
    } catch {
      // ignore corrupted cache
    }
    setPresetHydrated(true);
  }, []);

  useEffect(() => {
    if (!presetHydrated) return;
    try {
      localStorage.setItem(PRESET_STATES_STORAGE_KEY, JSON.stringify(presetStates));
    } catch {
      // ignore quota error
    }
  }, [presetStates, presetHydrated]);

  const [openAppId, setOpenAppId] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [createPrompt, setCreatePrompt] = useState("");
  const [editPrompt, setEditPrompt] = useState("");
  const [generating, setGenerating] = useState(false);
  const [statusMsg, setStatusMsg] = useState("");
  const [errorMsg, setErrorMsg] = useState("");
  const [runtimeError, setRuntimeError] = useState("");
  const [showCode, setShowCode] = useState(false);

  const sandboxRef = useRef<CustomAppSandboxHandle>(null);

  const allApps = useMemo(
    () => [...customApps, ...BUILTIN_PRESET_APPS],
    [customApps]
  );

  const activeApp = useMemo(
    () => (openAppId ? allApps.find(a => a.id === openAppId) ?? null : null),
    [allApps, openAppId]
  );

  const closeActiveApp = useCallback(() => {
    setOpenAppId(null);
    setShowCode(false);
    setRuntimeError("");
    setEditPrompt("");
  }, []);

  // Global ESC shortcut to exit fullscreen tool or close create panel
  useEffect(() => {
    function handleKeyDown(ev: KeyboardEvent) {
      if (ev.key !== "Escape") return;
      if (openAppId) {
        ev.preventDefault();
        closeActiveApp();
      } else if (createOpen) {
        ev.preventDefault();
        setCreateOpen(false);
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [openAppId, createOpen, closeActiveApp]);

  function launchApp(id: string) {
    setOpenAppId(id);
    setCreateOpen(false);
    setRuntimeError("");
    setErrorMsg("");
    setStatusMsg("");
    setShowCode(false);
  }

  function handleForkPreset(preset: CustomAcademyApp) {
    const now = new Date().toISOString();
    const forked: CustomAcademyApp = {
      ...preset,
      id: `app-${crypto.randomUUID().slice(0, 8)}`,
      title: `${preset.title} (내 버전)`,
      isPreset: false,
      appState: presetStates[preset.id] || {},
      promptHistory: [`예시 앱 '${preset.title}'에서 복제`],
      createdAt: now,
      updatedAt: now,
    };
    saveCustomAppDirect(forked);
    launchApp(forked.id);
    setStatusMsg("내 커스텀 기능으로 복제했습니다. 하단 AI 수정 바에서 자유롭게 커스텀해 보세요.");
  }

  async function handleGenerateNewApp(rawPrompt: string) {
    const clean = rawPrompt.trim();
    if (!clean || generating) return;

    setGenerating(true);
    setErrorMsg("");
    setStatusMsg("AI가 학원 명단·학습 기록과 연동되는 맞춤 기능을 제작하고 있습니다… (약 10~20초)");

    try {
      const res = await authFetch("/api/tools/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "create",
          prompt: clean,
          academyName: state.settings.academyName,
        }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        app?: {
          title: string;
          description: string;
          category: CustomAcademyApp["category"];
          htmlCode: string;
        };
        pointsBalance?: number;
        error?: string;
      };

      if (!res.ok || !json.app) {
        setErrorMsg(json.error || `생성에 실패했습니다 (HTTP ${res.status})`);
        setStatusMsg("");
        return;
      }

      if (typeof json.pointsBalance === "number") {
        syncPointsBalance(json.pointsBalance);
        updateSettingsDirect({ aiPointsBalance: json.pointsBalance });
      }

      const now = new Date().toISOString();
      const created: CustomAcademyApp = {
        id: `app-${crypto.randomUUID().slice(0, 8)}`,
        title: json.app.title,
        description: json.app.description,
        category: json.app.category,
        htmlCode: json.app.htmlCode,
        appState: {},
        promptHistory: [clean],
        isPreset: false,
        createdAt: now,
        updatedAt: now,
      };

      saveCustomAppDirect(created);
      setCreatePrompt("");
      launchApp(created.id);
      setStatusMsg(`'${created.title}' 기능이 생성되어 전체화면으로 실행되었습니다.`);
    } catch {
      setErrorMsg("네트워크 오류로 기능 생성에 실패했습니다.");
      setStatusMsg("");
    } finally {
      setGenerating(false);
    }
  }

  async function handleEditOrFixActiveApp(mode: "edit" | "fix", instruction?: string) {
    if (!activeApp) return;
    const clean = (instruction ?? editPrompt).trim();
    if (mode === "edit" && !clean) return;
    if (generating) return;

    setGenerating(true);
    setErrorMsg("");
    setStatusMsg(
      mode === "fix"
        ? "감지된 오류를 AI가 무료(0P)로 분석해 수정하고 있습니다…"
        : "AI가 현재 기능에 요청사항을 반영하고 있습니다…"
    );

    try {
      const res = await authFetch("/api/tools/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode,
          prompt: clean,
          currentTitle: activeApp.title,
          currentDescription: activeApp.description,
          currentHtml: activeApp.htmlCode,
          errorMessage: mode === "fix" ? runtimeError : undefined,
          academyName: state.settings.academyName,
        }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        app?: {
          title: string;
          description: string;
          category: CustomAcademyApp["category"];
          htmlCode: string;
        };
        pointsBalance?: number;
        error?: string;
      };

      if (!res.ok || !json.app) {
        setErrorMsg(json.error || `수정에 실패했습니다 (HTTP ${res.status})`);
        setStatusMsg("");
        return;
      }

      if (typeof json.pointsBalance === "number") {
        syncPointsBalance(json.pointsBalance);
        updateSettingsDirect({ aiPointsBalance: json.pointsBalance });
      }

      const now = new Date().toISOString();
      if (activeApp.isPreset) {
        const forked: CustomAcademyApp = {
          id: `app-${crypto.randomUUID().slice(0, 8)}`,
          title: json.app.title || `${activeApp.title} (커스텀)`,
          description: json.app.description || activeApp.description,
          category: json.app.category || activeApp.category,
          htmlCode: json.app.htmlCode,
          previousHtmlCode: activeApp.htmlCode,
          appState: presetStates[activeApp.id] || {},
          promptHistory: [`예시 '${activeApp.title}' 기반 수정: ${clean}`],
          isPreset: false,
          createdAt: now,
          updatedAt: now,
        };
        saveCustomAppDirect(forked);
        setOpenAppId(forked.id);
      } else {
        const updated: CustomAcademyApp = {
          ...activeApp,
          title: json.app.title || activeApp.title,
          description: json.app.description || activeApp.description,
          category: json.app.category || activeApp.category,
          previousHtmlCode: activeApp.htmlCode,
          htmlCode: json.app.htmlCode,
          promptHistory: [...(activeApp.promptHistory || []), clean || "오류 자동 수정"].slice(-15),
          updatedAt: now,
        };
        saveCustomAppDirect(updated);
      }

      setEditPrompt("");
      setRuntimeError("");
      setStatusMsg(
        mode === "fix"
          ? "오류를 자동 수정해 다시 실행했습니다."
          : "요청하신 수정 사항을 반영했습니다."
      );
    } catch {
      setErrorMsg("네트워크 오류로 수정에 실패했습니다.");
      setStatusMsg("");
    } finally {
      setGenerating(false);
    }
  }

  function handleUndoHtml() {
    if (!activeApp || activeApp.isPreset || !activeApp.previousHtmlCode) return;
    saveCustomAppDirect({
      ...activeApp,
      htmlCode: activeApp.previousHtmlCode,
      previousHtmlCode: undefined,
      updatedAt: new Date().toISOString(),
    });
    setRuntimeError("");
    setStatusMsg("직전 버전으로 되돌렸습니다.");
  }

  function handleDeleteApp(app: CustomAcademyApp) {
    if (app.isPreset) return;
    if (!confirm(`'${app.title}' 커스텀 기능을 삭제할까요?`)) return;
    deleteCustomAppDirect(app.id);
    if (openAppId === app.id) {
      closeActiveApp();
    }
  }

  const activeSavedState = activeApp
    ? activeApp.isPreset
      ? presetStates[activeApp.id]
      : activeApp.appState
    : undefined;

  return (
    <div className="space-y-8 pb-10">
      {/* ==================== PAGE HEADER ==================== */}
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#E8E8E8] pb-5">
        <div>
          <div className="flex items-center gap-2 font-mono-tabular text-[11px] text-[#757575]">
            <span className="inline-block h-1.5 w-1.5 bg-accent" />
            08 — <ScrambleText text="CUSTOM TOOLS & AI LAB" />
          </div>
          <h1 className="mt-2 text-2xl font-semibold tracking-[-0.03em] text-black">
            기타 기능 · AI 맞춤 도구
          </h1>
          <p className="mt-1 text-xs text-[#757575]">
            원하는 기능 카드를 클릭하면 전체화면으로 바로 실행됩니다. (실행 중{" "}
            <kbd className="border border-[#D4D4D4] bg-[#FAFAFA] px-1 py-0.5 font-mono-tabular text-[10px] text-black">
              ESC
            </kbd>{" "}
            키로 나가기)
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <span className="hidden font-mono-tabular text-[11px] text-[#757575] sm:inline">
            연동 중: {state.classes.length}개 반 · {state.students.length}명 · 기록 {state.dailyRecords.length}건
          </span>
          <button
            type="button"
            onClick={() => {
              setCreateOpen(v => !v);
              setErrorMsg("");
              setStatusMsg("");
            }}
            className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold transition-colors ${
              createOpen
                ? "border border-black bg-white text-black hover:bg-[#FAFAFA]"
                : "bg-black text-white hover:bg-accent-hover hover:text-accent-hover-fg"
            }`}
          >
            {createOpen ? (
              <>
                <X size={13} /> 만들기 닫기
              </>
            ) : (
              <>
                <Plus size={13} /> 새 기능 AI로 만들기 (10P)
              </>
            )}
          </button>
        </div>
      </div>

      {/* Status / Error banners on gallery view */}
      {!activeApp && statusMsg && (
        <div className="flex items-center gap-2 border-l-2 border-black bg-[#FAFAFA] px-4 py-2.5 text-xs text-black">
          {generating && <Loader2 size={13} className="shrink-0 animate-spin text-accent" />}
          <span>{statusMsg}</span>
        </div>
      )}
      {!activeApp && errorMsg && (
        <div className="border-l-2 border-[#DC2626] bg-[#FEF2F2] px-4 py-2.5 text-xs text-[#B91C1C]">
          {errorMsg}
        </div>
      )}

      {/* ==================== AI CREATE DRAWER ==================== */}
      {createOpen && (
        <section className="space-y-6 border border-black bg-white p-6">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="inline-flex items-center gap-1.5 font-mono-tabular text-[10px] font-semibold text-accent">
                <Sparkles size={11} /> AI CUSTOM TOOL GENERATOR · 생성 10P · 수정 5P · 오류 수정 0P
              </div>
              <h2 className="mt-1.5 text-lg font-semibold tracking-[-0.02em] text-black">
                우리 학원에 필요한 기능을 말로 설명해 주세요
              </h2>
              <p className="mt-1 text-xs leading-relaxed text-[#757575]">
                우리 학원의 반·학생 명단, 최근 출결·과제·성적 기록, 달력 메모까지 자동으로 연동되는 도구를 바로 만들어 전체화면으로 실행합니다.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setCreateOpen(false)}
              className="p-1 text-[#757575] hover:text-black"
              title="닫기 (ESC)"
            >
              <X size={15} />
            </button>
          </div>

          <form
            onSubmit={e => {
              e.preventDefault();
              void handleGenerateNewApp(createPrompt);
            }}
            className="space-y-3"
          >
            <textarea
              rows={3}
              value={createPrompt}
              onChange={e => setCreatePrompt(e.target.value)}
              disabled={generating}
              placeholder="예: 최근 결석한 학생들을 자동으로 불러와서 요일·시간대 보강 슬롯에 배치하고, 확정 버튼을 누르면 달력 메모(/memo)에 등록되는 보강 스케줄 보드를 만들어줘."
              className="w-full border border-[#CCCCCC] bg-[#FAFAFA] p-3.5 text-sm leading-relaxed text-black placeholder:text-[#A9A9A9] focus:border-black focus:bg-white focus:outline-none disabled:opacity-50"
            />
            <div className="flex flex-wrap items-center justify-between gap-3">
              <span className="font-mono-tabular text-[11px] text-[#757575]">
                새 기능 생성 10P · 생성 후 대화 수정 5P · 오류 자동 수정 무료(0P) · 실패 시 자동 환불
              </span>
              <button
                type="submit"
                disabled={generating || !createPrompt.trim()}
                className="inline-flex items-center gap-2 bg-black px-5 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-accent-hover hover:text-accent-hover-fg disabled:opacity-35"
              >
                {generating ? (
                  <>
                    <Loader2 size={13} className="animate-spin" /> AI 제작 중…
                  </>
                ) : (
                  <>
                    <Wrench size={13} /> AI로 기능 생성 (10P)
                  </>
                )}
              </button>
            </div>
          </form>

          <div className="space-y-2.5 border-t border-[#E8E8E8] pt-5">
            <div className="font-mono-tabular text-[10px] font-semibold text-[#757575]">
              추천 아이디어 (클릭 시 입력창에 자동 작성)
            </div>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {APP_IDEA_STARTERS.map(idea => (
                <button
                  key={idea.no}
                  type="button"
                  disabled={generating}
                  onClick={() => setCreatePrompt(idea.prompt)}
                  className="group flex flex-col justify-between border border-[#E8E8E8] bg-[#FAFAFA] p-4 text-left transition-colors hover:border-black hover:bg-white"
                >
                  <div>
                    <div className="flex items-center justify-between font-mono-tabular text-[10px] text-[#A9A9A9]">
                      <span>
                        {idea.no} / {idea.category}
                      </span>
                      <ArrowUpRight
                        size={12}
                        className="transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-black"
                      />
                    </div>
                    <div className="mt-1.5 text-xs font-semibold text-black">{idea.title}</div>
                    <p className="mt-1 line-clamp-2 text-[11px] leading-relaxed text-[#757575]">
                      {idea.prompt}
                    </p>
                  </div>
                </button>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* ==================== SECTION 01: MY CUSTOM TOOLS ==================== */}
      <section className="space-y-4">
        <div className="flex items-center justify-between border-b border-[#E8E8E8] pb-2.5">
          <div className="flex items-center gap-2">
            <span className="font-mono-tabular text-[10px] font-semibold text-[#A9A9A9]">01</span>
            <h2 className="text-sm font-semibold text-black">내 커스텀 기능</h2>
            <span className="font-mono-tabular text-[11px] text-[#757575]">({customApps.length})</span>
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {customApps.map(app => (
            <div
              key={app.id}
              onClick={() => launchApp(app.id)}
              role="button"
              tabIndex={0}
              onKeyDown={e => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  launchApp(app.id);
                }
              }}
              className="group flex cursor-pointer flex-col justify-between border border-[#E8E8E8] bg-white p-5 text-left transition-all hover:border-black hover:bg-[#FAFAFA]"
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex h-8 w-8 items-center justify-center border border-black bg-black text-white">
                    {renderAppIcon(app)}
                  </span>
                  <div className="flex items-center gap-1.5">
                    <span className="border border-[#E0E0E0] bg-white px-2 py-0.5 font-mono-tabular text-[10px] text-[#666666]">
                      {CATEGORY_LABELS[app.category]}
                    </span>
                    <button
                      type="button"
                      onClick={e => {
                        e.stopPropagation();
                        handleDeleteApp(app);
                      }}
                      className="p-1 text-[#A9A9A9] opacity-0 transition-opacity hover:text-[#DC2626] group-hover:opacity-100"
                      title="삭제"
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                </div>
                <h3 className="mt-4 text-base font-semibold tracking-[-0.02em] text-black">
                  {app.title}
                </h3>
                <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-[#757575]">
                  {app.description}
                </p>
              </div>

              <div className="mt-5 flex items-center justify-between border-t border-[#F0F0F0] pt-3 font-mono-tabular text-[11px]">
                <span className="text-[#999999]">{app.updatedAt.slice(0, 10)}</span>
                <span className="inline-flex items-center gap-1 font-semibold text-black group-hover:text-accent">
                  전체화면 실행 <ArrowUpRight size={13} />
                </span>
              </div>
            </div>
          ))}

          {/* Add New Tool Card */}
          <button
            type="button"
            onClick={() => {
              setCreateOpen(true);
              window.scrollTo({ top: 0, behavior: "smooth" });
            }}
            className="group flex min-h-[188px] flex-col items-center justify-center gap-2 border border-dashed border-[#CCCCCC] bg-[#FAFAFA] p-5 text-center transition-colors hover:border-black hover:bg-white"
          >
            <span className="inline-flex h-9 w-9 items-center justify-center border border-[#D4D4D4] bg-white text-black transition-colors group-hover:border-black group-hover:bg-black group-hover:text-white">
              <Plus size={16} />
            </span>
            <div className="mt-1 text-sm font-semibold text-black">새 기능 AI로 만들기</div>
            <p className="max-w-[220px] text-[11px] leading-relaxed text-[#757575]">
              원하는 학원 도구를 말로 설명하면 15초 만에 제작해 드립니다 (10P)
            </p>
          </button>
        </div>
      </section>

      {/* ==================== SECTION 02: BUILT-IN SHOWCASE TOOLS ==================== */}
      <section className="space-y-4">
        <div className="flex items-center justify-between border-b border-[#E8E8E8] pb-2.5">
          <div className="flex items-center gap-2">
            <span className="font-mono-tabular text-[10px] font-semibold text-[#A9A9A9]">02</span>
            <h2 className="text-sm font-semibold text-black">기본 제공 기능 (바로 실행 · 커스텀 가능)</h2>
            <span className="font-mono-tabular text-[11px] text-[#757575]">({BUILTIN_PRESET_APPS.length})</span>
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {BUILTIN_PRESET_APPS.map((preset, idx) => (
            <div
              key={preset.id}
              onClick={() => launchApp(preset.id)}
              role="button"
              tabIndex={0}
              onKeyDown={e => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  launchApp(preset.id);
                }
              }}
              className="group flex cursor-pointer flex-col justify-between border border-[#E8E8E8] bg-white p-5 text-left transition-all hover:border-black hover:bg-[#FAFAFA]"
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex h-8 w-8 items-center justify-center border border-[#E0E0E0] bg-[#FAFAFA] text-black transition-colors group-hover:border-black group-hover:bg-black group-hover:text-white">
                    {renderAppIcon(preset)}
                  </span>
                  <div className="flex items-center gap-1.5">
                    <span className="border border-black bg-white px-2 py-0.5 font-mono-tabular text-[9px] font-semibold text-black">
                      예시 {String(idx + 1).padStart(2, "0")}
                    </span>
                    <span className="font-mono-tabular text-[10px] text-[#8C8C8C]">
                      {CATEGORY_LABELS[preset.category]}
                    </span>
                  </div>
                </div>
                <h3 className="mt-4 text-base font-semibold tracking-[-0.02em] text-black">
                  {preset.title}
                </h3>
                <p className="mt-1.5 text-xs leading-relaxed text-[#757575]">
                  {preset.description}
                </p>
              </div>

              <div className="mt-5 flex items-center justify-between border-t border-[#F0F0F0] pt-3 font-mono-tabular text-[11px]">
                <button
                  type="button"
                  onClick={e => {
                    e.stopPropagation();
                    handleForkPreset(preset);
                  }}
                  className="inline-flex items-center gap-1 text-[#757575] hover:text-black"
                >
                  <Copy size={11} /> 내 버전으로 복제
                </button>
                <span className="inline-flex items-center gap-1 font-semibold text-black group-hover:text-accent">
                  전체화면 실행 <ArrowUpRight size={13} />
                </span>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* ==================== FULLSCREEN SANDBOX MODAL OVERLAY (PORTAL TO BODY) ==================== */}
      {activeApp &&
        typeof document !== "undefined" &&
        createPortal(
          <div className="fixed inset-0 z-[9999] flex h-[100dvh] w-full flex-col bg-white">
          {/* Fullscreen Top Toolbar */}
          <div className="flex items-center justify-between gap-2 border-b border-[#E8E8E8] bg-[#FAFAFA] px-3 py-2 sm:flex-wrap sm:gap-3 sm:px-6 sm:py-2.5">
            <div className="flex min-w-0 items-center gap-2 sm:gap-3">
              <button
                type="button"
                onClick={closeActiveApp}
                className="inline-flex min-h-[36px] shrink-0 items-center gap-1.5 border border-black bg-white px-2.5 py-1.5 font-mono-tabular text-[11px] font-semibold text-black transition-colors hover:bg-black hover:text-white sm:min-h-0 sm:px-3"
                title="목록으로 돌아가기 (ESC)"
              >
                <ArrowLeft size={13} /> 목록
                <kbd className="ml-0.5 hidden border border-current/25 px-1 text-[9px] opacity-75 sm:inline">ESC</kbd>
              </button>

              <div className="hidden h-4 w-px shrink-0 bg-[#DCDCDC] sm:block" />

              <div className="min-w-0">
                <div className="flex items-center gap-1.5 sm:gap-2">
                  <h2 className="truncate text-xs font-semibold text-black sm:text-sm">{activeApp.title}</h2>
                  {activeApp.isPreset ? (
                    <span className="hidden shrink-0 border border-black bg-white px-1.5 py-0.5 font-mono-tabular text-[9px] font-semibold text-black sm:inline">
                      예시
                    </span>
                  ) : (
                    <span className="hidden shrink-0 bg-black px-1.5 py-0.5 font-mono-tabular text-[9px] font-semibold text-white sm:inline">
                      MY TOOL
                    </span>
                  )}
                </div>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-1.5">
              {activeApp.isPreset && (
                <button
                  type="button"
                  onClick={() => handleForkPreset(activeApp)}
                  className="inline-flex min-h-[36px] items-center gap-1 border border-[#D4D4D4] bg-white px-2.5 py-1.5 font-mono-tabular text-[10px] font-medium text-black hover:border-black sm:min-h-0"
                  title="내 버전으로 복제"
                >
                  <Copy size={12} /> <span className="hidden sm:inline">내 버전으로 복제</span>
                </button>
              )}

              {!activeApp.isPreset && activeApp.previousHtmlCode && (
                <button
                  type="button"
                  onClick={handleUndoHtml}
                  className="inline-flex min-h-[36px] items-center gap-1 border border-[#D4D4D4] bg-white px-2.5 py-1.5 font-mono-tabular text-[10px] text-[#555555] hover:border-black hover:text-black sm:min-h-0"
                  title="되돌리기"
                >
                  <RotateCcw size={12} /> <span className="hidden sm:inline">되돌리기</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => sandboxRef.current?.print()}
                className="hidden items-center gap-1 border border-[#D4D4D4] bg-white px-2.5 py-1.5 font-mono-tabular text-[10px] text-[#555555] hover:border-black hover:text-black sm:inline-flex"
              >
                <Printer size={11} /> 인쇄
              </button>

              <button
                type="button"
                onClick={() => setShowCode(v => !v)}
                className={`hidden items-center gap-1 border px-2.5 py-1.5 font-mono-tabular text-[10px] sm:inline-flex ${
                  showCode
                    ? "border-black bg-black text-white"
                    : "border-[#D4D4D4] bg-white text-[#555555] hover:border-black hover:text-black"
                }`}
              >
                <Code2 size={11} /> 코드
              </button>

              {!activeApp.isPreset && (
                <button
                  type="button"
                  onClick={() => handleDeleteApp(activeApp)}
                  className="inline-flex min-h-[36px] min-w-[36px] items-center justify-center border border-[#D4D4D4] bg-white px-2 py-1.5 text-[#757575] hover:border-[#DC2626] hover:text-[#DC2626] sm:min-h-0 sm:min-w-0"
                  title="이 기능 삭제"
                >
                  <Trash2 size={13} />
                </button>
              )}

              <button
                type="button"
                onClick={closeActiveApp}
                className="inline-flex min-h-[36px] min-w-[36px] items-center justify-center border border-[#D4D4D4] bg-white px-2 py-1.5 text-[#555555] hover:border-black hover:text-black sm:min-h-0 sm:min-w-0"
                title="닫기 (ESC)"
              >
                <X size={14} />
              </button>
            </div>
          </div>

          {/* Inline Status / Error Banners inside Fullscreen */}
          {statusMsg && (
            <div className="flex items-center justify-between gap-2 border-b border-[#E8E8E8] bg-[#FAFAFA] px-5 py-2 text-xs text-black">
              <span className="inline-flex items-center gap-2">
                {generating && <Loader2 size={12} className="animate-spin text-accent" />}
                {statusMsg}
              </span>
              <button
                type="button"
                onClick={() => setStatusMsg("")}
                className="text-[#8C8C8C] hover:text-black"
              >
                <X size={12} />
              </button>
            </div>
          )}

          {errorMsg && (
            <div className="flex items-center justify-between gap-2 border-b border-[#FECACA] bg-[#FEF2F2] px-5 py-2 text-xs text-[#B91C1C]">
              <span>{errorMsg}</span>
              <button
                type="button"
                onClick={() => setErrorMsg("")}
                className="text-[#B91C1C] hover:text-black"
              >
                <X size={12} />
              </button>
            </div>
          )}

          {runtimeError && (
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#FECACA] bg-[#FEF2F2] px-5 py-2 text-xs text-[#991B1B]">
              <span className="inline-flex items-center gap-1.5">
                <AlertTriangle size={13} />
                실행 오류 감지: <code className="font-mono-tabular">{runtimeError}</code>
              </span>
              <button
                type="button"
                disabled={generating}
                onClick={() => void handleEditOrFixActiveApp("fix")}
                className="bg-[#DC2626] px-3 py-1 font-mono-tabular text-[10px] font-semibold text-white hover:bg-[#B91C1C] disabled:opacity-40"
              >
                AI 오류 자동 수정 (무료 0P)
              </button>
            </div>
          )}

          {/* Full-Viewport Live Sandbox */}
          <div className="min-h-0 flex-1 bg-white">
            {showCode ? (
              <pre className="h-full w-full overflow-auto bg-[#111111] p-5 font-mono-tabular text-[11px] leading-relaxed text-[#E5E5E5]">
                {activeApp.htmlCode}
              </pre>
            ) : presetHydrated ? (
              <CustomAppSandbox
                ref={sandboxRef}
                appId={activeApp.id}
                htmlCode={activeApp.htmlCode}
                academyName={state.settings.academyName}
                classes={state.classes}
                students={state.students}
                dailyRecords={state.dailyRecords}
                savedState={activeSavedState}
                onSaveState={nextState => {
                  if (activeApp.isPreset) {
                    setPresetStates(prev => ({ ...prev, [activeApp.id]: nextState }));
                  } else {
                    updateCustomAppStateDirect(activeApp.id, nextState);
                  }
                }}
                onAddMemo={memo => {
                  addMemoDirect({
                    title: memo.title,
                    content: memo.content || "",
                    dueDate: memo.dueDate,
                    category: memo.category || "todo",
                    done: false,
                    pinned: false,
                    authorName: activeApp.title,
                  });
                  setStatusMsg(`달력 메모(/memo · /desk)에 등록되었습니다: ${memo.title}`);
                }}
                onUpsertDaily={(studentId, patch) => {
                  upsertDailyDirect(studentId, patch);
                  const stu = state.students.find(s => s.id === studentId);
                  setStatusMsg(`${stu?.name || "학생"} 학습 기록(/students)에 반영되었습니다.`);
                }}
                onRuntimeError={msg => setRuntimeError(msg)}
                onRequestClose={closeActiveApp}
              />
            ) : (
              <div className="flex h-full items-center justify-center font-mono-tabular text-xs text-[#8C8C8C]">
                LOADING TOOL…
              </div>
            )}
          </div>

          {/* Bottom AI Iterative Refinement Bar */}
          <form
            onSubmit={e => {
              e.preventDefault();
              void handleEditOrFixActiveApp("edit");
            }}
            className="flex items-center gap-2 border-t border-[#E8E8E8] bg-[#FAFAFA] px-3 py-2 pb-[calc(0.5rem+env(safe-area-inset-bottom))] sm:gap-2.5 sm:px-5 sm:py-2.5"
          >
            <span className="inline-flex shrink-0 items-center gap-1 font-mono-tabular text-[10px] font-semibold text-accent">
              <Sparkles size={11} /> <span className="hidden sm:inline">AI 수정</span>
            </span>
            <input
              type="text"
              value={editPrompt}
              onChange={e => setEditPrompt(e.target.value)}
              disabled={generating}
              placeholder={
                activeApp.isPreset
                  ? "AI로 기능 수정 (예: 남녀 구분 추가)"
                  : "바꾸고 싶은 기능을 말해보세요…"
              }
              className="min-w-0 flex-1 border-b border-[#CCCCCC] bg-transparent py-1.5 text-[16px] text-black placeholder:text-[#999999] focus:border-black focus:outline-none disabled:opacity-40 sm:py-1 sm:text-xs"
            />
            <button
              type="submit"
              disabled={generating || !editPrompt.trim()}
              className="inline-flex min-h-[38px] shrink-0 items-center gap-1 bg-black px-3 py-1.5 font-mono-tabular text-[11px] font-semibold text-white transition-colors hover:bg-accent-hover hover:text-accent-hover-fg disabled:opacity-30 sm:min-h-0 sm:gap-1.5 sm:px-3.5 sm:text-[10px]"
            >
              {generating ? <Loader2 size={11} className="animate-spin" /> : <ArrowUp size={11} />}
              <span className="sm:hidden">적용</span>
              <span className="hidden sm:inline">수정 적용 (5P)</span>
            </button>
          </form>
        </div>,
          document.body
        )}
    </div>
  );
}
