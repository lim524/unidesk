"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { toPng } from "html-to-image";
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Download,
  ImagePlus,
  Loader2,
  Plus,
  Trash2,
} from "lucide-react";
import { useUnidesk } from "@/core/store/UnideskStoreProvider";
import { authFetch } from "@/core/auth/auth-fetch";
import { UniversalTemplateRenderer } from "@/domains/templates/UniversalTemplateRenderer";
import { downloadKakaoBridgeBundle } from "@/domains/kakao/download-bridge";
import {
  BUILT_IN_BLOCK_MAP,
  getReportVisibleBuiltInBlocks,
  isBlockShownInReport,
  normalizeBlockConfig,
} from "@/core/blocks/academy-blocks";
import { todayIso } from "@/core/data/seed-data";
import { ScrambleText } from "@/components/motion/MathiPrimitives";
import type {
  ChartDataSource,
  TemplateCategory,
  UniversalTemplate,
} from "@/core/types";

const ALL_STUDENTS_KEY = "__all__";

const CATEGORY_LABELS: Record<TemplateCategory, string> = {
  student_report: "학습 리포트",
  exam_analysis: "시험지 분석",
  seasonal_greeting: "명절·시즌 인사",
  notice_poster: "안내 포스터",
  exam_cover: "교재 표지",
  other: "기타",
};

const GRAPH_PRESETS: Array<{
  source: ChartDataSource;
  id: string;
  label: string;
  title: string;
  chartType: "line" | "bar" | "area";
  unitSuffix: string;
}> = [
  { source: "exams", id: "sec-score-trend", label: "성적 추이", title: "최근 5회 시험 성적 추이", chartType: "line", unitSuffix: "점" },
  { source: "homework", id: "sec-hw-trend", label: "과제 수행", title: "최근 5회 과제 수행률", chartType: "bar", unitSuffix: "%" },
  { source: "wrong_rate", id: "sec-wrong-trend", label: "오답 정복", title: "최근 5회 오답 정복률", chartType: "area", unitSuffix: "%" },
  { source: "attendance", id: "sec-att-trend", label: "출결 추이", title: "최근 5회 출결 성실도", chartType: "bar", unitSuffix: "%" },
  { source: "progress", id: "sec-prog-trend", label: "교재 진도", title: "최근 5회 교재 진도 성장", chartType: "line", unitSuffix: "%" },
];

export default function UniversalStudioPage() {
  const {
    state,
    cloudSync,
    setUiContext,
    saveTemplateDirect,
    dispatchAiAction,
    addKakaoJobsDirect,
    dispatchApprovedKakaoJobs,
    sendCopilotPrompt,
    setCopilotOpen,
  } = useUnidesk();

  const [activeTab, setActiveTab] = useState<"editor" | "reference" | "kakao">("editor");
  const [selectedTemplateId, setSelectedTemplateId] = useState<string>(state.templates[0]?.id || "");

  // Scalable Template Library Selector states
  const [libraryOpen, setLibraryOpen] = useState(false);
  const [libraryCategory, setLibraryCategory] = useState<"all" | TemplateCategory>("all");
  const [librarySearch, setLibrarySearch] = useState("");

  // Class & Student selection (supports "__all__" bulk input mode)
  const [kakaoTargetClass, setKakaoTargetClass] = useState<string>("all");
  const [selectedStudentId, setSelectedStudentId] = useState<string>(ALL_STUDENTS_KEY);
  const [bulkPreviewIndex, setBulkPreviewIndex] = useState<number>(0);

  // Per-student values & feedback maps (keyed by `${templateId}::${studentId}`)
  const [perStudentValues, setPerStudentValues] = useState<
    Record<string, Record<string, string | number | boolean | string[]>>
  >({});
  const [perStudentFeedback, setPerStudentFeedback] = useState<Record<string, string>>({});

  // Bulk draft mirror when "__all__" is active
  const [bulkDraftValues, setBulkDraftValues] = useState<
    Record<string, string | number | boolean | string[]>
  >({});
  const [bulkDraftFeedback, setBulkDraftFeedback] = useState<string>(
    state.documents[0]?.aiFeedback ||
      "오늘 수업에 성실히 참여하여 핵심 개념을 잘 이해했습니다. 남은 오답 문항은 쌍둥이 변형으로 완벽히 보완하겠습니다."
  );

  const [refCategory, setRefCategory] = useState<TemplateCategory>("seasonal_greeting");
  const [refPrompt, setRefPrompt] = useState("");
  const [refImage, setRefImage] = useState<{ base64: string; mimeType: string; name: string } | null>(null);
  const [buildingRef, setBuildingRef] = useState(false);
  const [refStatus, setRefStatus] = useState("");

  const [sendingKakao, setSendingKakao] = useState(false);
  const [downloadingBridge, setDownloadingBridge] = useState(false);
  const [kakaoBanner, setKakaoBanner] = useState("");

  const previewRef = useRef<HTMLDivElement>(null);
  const previewContainerRef = useRef<HTMLDivElement>(null);
  const [previewScale, setPreviewScale] = useState(0.75);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const activeTemplate: UniversalTemplate = useMemo(
    () => state.templates.find(t => t.id === selectedTemplateId) ?? state.templates[0],
    [state.templates, selectedTemplateId]
  );

  const filteredTemplates = useMemo(() => {
    return state.templates.filter(t => {
      if (libraryCategory !== "all" && t.category !== libraryCategory) return false;
      if (librarySearch.trim()) {
        const q = librarySearch.trim().toLowerCase();
        return (
          t.name.toLowerCase().includes(q) ||
          t.description.toLowerCase().includes(q) ||
          CATEGORY_LABELS[t.category].includes(q)
        );
      }
      return true;
    });
  }, [state.templates, libraryCategory, librarySearch]);

  const filteredStudents = useMemo(
    () =>
      kakaoTargetClass === "all"
        ? state.students
        : state.students.filter(s => s.classId === kakaoTargetClass),
    [state.students, kakaoTargetClass]
  );

  const isBulkMode = selectedStudentId === ALL_STUDENTS_KEY;

  // Student currently shown in the live preview canvas
  const previewStudent = useMemo(() => {
    if (isBulkMode) {
      if (filteredStudents.length === 0) return state.students[0];
      return filteredStudents[bulkPreviewIndex % filteredStudents.length] ?? filteredStudents[0];
    }
    return (
      filteredStudents.find(s => s.id === selectedStudentId) ??
      filteredStudents[0] ??
      state.students[0]
    );
  }, [isBulkMode, filteredStudents, bulkPreviewIndex, selectedStudentId, state.students]);

  const selectedClassName = useMemo(() => {
    if (kakaoTargetClass === "all") return `전체 원생 (${filteredStudents.length}명)`;
    const cls = state.classes.find(c => c.id === kakaoTargetClass);
    return `${cls?.name || "선택 반"} (${filteredStudents.length}명)`;
  }, [kakaoTargetClass, state.classes, filteredStudents.length]);

  const studentHistory = useMemo(() => {
    if (!previewStudent) return [];
    return state.dailyRecords
      .filter(r => r.studentId === previewStudent.id)
      .sort((a, b) => a.date.localeCompare(b.date));
  }, [state.dailyRecords, previewStudent]);

  const todayRecord = useMemo(() => {
    const today = todayIso();
    return (
      studentHistory.find(r => r.date === today) ||
      studentHistory[studentHistory.length - 1]
    );
  }, [studentHistory]);

  const classNameLabel = useMemo(
    () => state.classes.find(c => c.id === previewStudent?.classId)?.name || "고1 심화 A반",
    [state.classes, previewStudent]
  );

  // Template defaults helper
  const templateDefaults = useMemo(() => {
    const defaults: Record<string, string | number | boolean | string[]> = {};
    if (activeTemplate) {
      for (const f of activeTemplate.dsl.customFields) {
        if (f.defaultValue !== undefined) defaults[f.key] = f.defaultValue;
      }
    }
    return defaults;
  }, [activeTemplate]);

  useEffect(() => {
    if (!activeTemplate) return;
    setUiContext(prev => ({ ...prev, activeTemplateId: activeTemplate.id }));
    setBulkDraftValues(templateDefaults);
  }, [activeTemplate?.id, setUiContext, templateDefaults]);

  // Dynamically fit preview width cleanly inside pane
  useEffect(() => {
    const el = previewContainerRef.current;
    if (!el || !activeTemplate) return;
    const targetWidth = activeTemplate.dsl.canvas.widthPx || 640;
    const compute = () => {
      const available = el.clientWidth;
      if (available > 0) {
        setPreviewScale(Math.min(1, Math.max(0.45, (available - 8) / targetWidth)));
      }
    };
    compute();
    const ro = new ResizeObserver(compute);
    ro.observe(el);
    return () => ro.disconnect();
  }, [activeTemplate, activeTab]);

  // Active form values for either bulk mode or single student
  const currentKey = activeTemplate && previewStudent ? `${activeTemplate.id}::${previewStudent.id}` : "";
  const activeCustomValues = useMemo(() => {
    if (isBulkMode) {
      return { ...templateDefaults, ...bulkDraftValues };
    }
    return { ...templateDefaults, ...(perStudentValues[currentKey] || {}) };
  }, [isBulkMode, templateDefaults, bulkDraftValues, perStudentValues, currentKey]);

  const activeFeedback = useMemo(() => {
    if (isBulkMode) return bulkDraftFeedback;
    return perStudentFeedback[currentKey] ?? bulkDraftFeedback;
  }, [isBulkMode, bulkDraftFeedback, perStudentFeedback, currentKey]);

  function handleFieldChange(fieldKey: string, nextValue: string | number | boolean | string[]) {
    if (!activeTemplate) return;
    if (isBulkMode) {
      setBulkDraftValues(prev => ({ ...prev, [fieldKey]: nextValue }));
      setPerStudentValues(prev => {
        const next = { ...prev };
        for (const stu of filteredStudents) {
          const k = `${activeTemplate.id}::${stu.id}`;
          next[k] = { ...templateDefaults, ...(next[k] || {}), [fieldKey]: nextValue };
        }
        return next;
      });
    } else if (previewStudent) {
      const k = `${activeTemplate.id}::${previewStudent.id}`;
      setPerStudentValues(prev => ({
        ...prev,
        [k]: { ...templateDefaults, ...(prev[k] || {}), [fieldKey]: nextValue },
      }));
    }
  }

  function handleFeedbackChange(nextText: string) {
    if (!activeTemplate) return;
    if (isBulkMode) {
      setBulkDraftFeedback(nextText);
      setPerStudentFeedback(prev => {
        const next = { ...prev };
        for (const stu of filteredStudents) {
          next[`${activeTemplate.id}::${stu.id}`] = nextText;
        }
        return next;
      });
    } else if (previewStudent) {
      setPerStudentFeedback(prev => ({
        ...prev,
        [`${activeTemplate.id}::${previewStudent.id}`]: nextText,
      }));
    }
  }

  async function handleExportPng() {
    if (!previewRef.current) return;
    try {
      const dataUrl = await toPng(previewRef.current, { pixelRatio: 2, cacheBust: true });
      const a = document.createElement("a");
      a.href = dataUrl;
      a.download = `${activeTemplate.name}_${previewStudent?.name || "unidesk"}.png`;
      a.click();
    } catch {
      alert("이미지 저장 중 오류가 발생했습니다.");
    }
  }

  function handleRefFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        setRefImage({ base64: reader.result, mimeType: file.type || "image/png", name: file.name });
      }
    };
    reader.readAsDataURL(file);
    e.target.value = "";
  }

  async function handleGenerateFromReference(e: React.FormEvent) {
    e.preventDefault();
    setBuildingRef(true);
    setRefStatus("01/03 AI 참조 레이어 분해 중…");
    try {
      const res = await authFetch("/api/templates/from-reference", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prompt: refPrompt,
          category: refCategory,
          academyName: state.settings.academyName,
          blockConfig:
            refCategory === "student_report"
              ? normalizeBlockConfig(state.settings.blockConfig)
              : undefined,
          imageBase64: refImage?.base64,
          imageMimeType: refImage?.mimeType,
          filename: refImage?.name,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        template?: UniversalTemplate;
        modelsUsed?: string[];
        critiqueNote?: string;
        error?: string;
      };
      if (!res.ok) {
        setRefStatus(data.error || `템플릿 생성이 거부되었습니다 (HTTP ${res.status})`);
        return;
      }
      if (data.template) {
        saveTemplateDirect(data.template);
        setSelectedTemplateId(data.template.id);
        setRefStatus(`DONE — ${data.critiqueNote || "Visual Self-Critique 완료"}`);
        setActiveTab("editor");
      }
    } catch {
      setRefStatus("템플릿 생성 중 오류가 발생했습니다.");
    } finally {
      setBuildingRef(false);
    }
  }

  function handleQueueKakaoBatch() {
    const targets = filteredStudents;
    const batchId = `batch-${crypto.randomUUID().slice(0, 8)}`;
    addKakaoJobsDirect(
      targets.map(stu => {
        const k = `${activeTemplate.id}::${stu.id}`;
        const customNote = perStudentFeedback[k] ?? bulkDraftFeedback;
        return {
          batchId,
          studentId: stu.id,
          studentName: stu.name,
          recipientName: stu.parentKakaoName || `${stu.name} 어머님`,
          templateName: activeTemplate.name,
          messageText:
            activeTemplate.category === "seasonal_greeting"
              ? `안녕하세요, ${state.settings.academyName}입니다 :) ${stu.name} 학부모님, 따뜻한 명절 보내세요! 안내 카드 함께 보내드립니다.`
              : activeTemplate.category === "notice_poster"
                ? `안녕하세요, ${state.settings.academyName}입니다. ${stu.name} 학부모님께 학원 안내 포스터를 전달드립니다.`
                : `안녕하세요, ${state.settings.academyName}입니다 :) 오늘 ${stu.name} 학생의 ${activeTemplate.name} 전달드립니다. (${customNote.slice(0, 55)}…)`,
          status: "draft",
        };
      })
    );
    setKakaoBanner(`${targets.length}명 학부모님 발송 초안을 카톡 큐에 담았습니다.`);
    setActiveTab("kakao");
  }

  async function handleConfirmDispatch() {
    setSendingKakao(true);
    const res = await dispatchApprovedKakaoJobs();
    setSendingKakao(false);
    if (res.queued > 0) {
      setKakaoBanner(
        cloudSync.bridgeOnline
          ? `${res.queued}건을 Supabase 발송 큐에 등록했습니다. 연결된 PC 앱(${cloudSync.bridgeHostname || "Windows PC"})이 순차 발송하며 완료 시 실시간 반영됩니다.`
          : `${res.queued}건을 Supabase 발송 큐에 등록했습니다. Windows PC에서 UNIDESK 카톡 발송 앱을 실행하면 자동으로 전송됩니다.`
      );
    } else {
      setKakaoBanner(
        `${res.sent}건 발송 완료 (${
          res.mode === "local_push" ? "로컬 PC 브리지" : "발송 큐 처리"
        })`
      );
    }
  }

  async function handleDownloadBridgeApp() {
    setDownloadingBridge(true);
    const res = await downloadKakaoBridgeBundle({
      deviceToken: state.settings.kakaoDeviceToken,
      academyName: state.settings.academyName,
    });
    setDownloadingBridge(false);
    setKakaoBanner(
      res.ok
        ? "Windows 카톡 발송 앱(unidesk-kakao-bridge-win.zip) 다운로드 완료! 압축 해제 후 'UNIDESK_카톡발송기_실행.bat'를 실행하세요."
        : res.error || "다운로드 실패"
    );
  }

  const pendingJobs = state.kakaoJobs.filter(j => j.status === "draft" || j.status === "approved");
  const activeChartSections = (activeTemplate?.dsl.sections || []).filter(
    s => s.type === "data_chart" || s.type === "score_chart"
  );
  const blockConfig = useMemo(
    () => normalizeBlockConfig(state.settings.blockConfig),
    [state.settings.blockConfig]
  );
  const reportBlockLabels = useMemo(
    () =>
      getReportVisibleBuiltInBlocks(blockConfig)
        .map(b => BUILT_IN_BLOCK_MAP[b.id].label)
        .join("·"),
    [blockConfig]
  );
  const filteredGraphPresets = useMemo(() => {
    if (
      activeTemplate?.category !== "student_report" ||
      activeTemplate?.syncWithAcademyBlocks === false
    ) {
      return GRAPH_PRESETS;
    }
    const matched = GRAPH_PRESETS.filter(gp => {
      if (gp.source === "exams") return isBlockShownInReport(blockConfig, "exam");
      if (gp.source === "wrong_rate") return isBlockShownInReport(blockConfig, "wrong_clinic");
      if (gp.source === "homework") return isBlockShownInReport(blockConfig, "homework");
      if (gp.source === "attendance") return isBlockShownInReport(blockConfig, "attendance");
      if (gp.source === "progress") return isBlockShownInReport(blockConfig, "progress");
      return true;
    });
    return matched.length > 0 ? matched : GRAPH_PRESETS;
  }, [activeTemplate?.category, activeTemplate?.syncWithAcademyBlocks, blockConfig]);

  return (
    <div className="space-y-6">
      {/* Header + Inline Typographic Tabs */}
      <div className="flex flex-col justify-between gap-4 border-b border-[#E8E8E8] pb-5 lg:flex-row lg:items-end">
        <div>
          <div className="flex items-center gap-2 font-mono-tabular text-[11px] text-[#757575]">
            <span className="inline-block h-1.5 w-1.5 bg-accent" />
            03 — <ScrambleText text="UNIVERSAL TEMPLATE STUDIO" />
          </div>
          <h1 className="mt-2 text-2xl font-semibold tracking-[-0.03em] text-black">
            만능 AI 템플릿 · 리포트 · 카톡
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-5 text-xs">
          {[
            { id: "editor" as const, no: "01", label: "양식 · 프리뷰" },
            { id: "reference" as const, no: "02", label: "참조 AI 제작" },
            { id: "kakao" as const, no: "03", label: `카톡 큐 (${pendingJobs.length})` },
          ].map(t => (
            <button
              key={t.id}
              type="button"
              onClick={() => setActiveTab(t.id)}
              className={`inline-flex items-center gap-1.5 whitespace-nowrap pb-1 transition-colors ${
                activeTab === t.id
                  ? "border-b-2 border-accent font-semibold text-black"
                  : "text-[#8C8C8C] hover:text-black"
              }`}
            >
              <span className="font-mono-tabular text-[10px] text-[#A9A9A9]">{t.no}</span>
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {/* Scalable Template Library Selector (handles 4 to 50+ templates cleanly) */}
      <div className="border border-[#E8E8E8] bg-white">
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
          <div className="flex min-w-0 items-center gap-3">
            <span className="font-mono-tabular text-[10px] font-semibold text-accent">
              ACTIVE TEMPLATE
            </span>
            <span className="h-3 w-px bg-[#E8E8E8]" />
            <span className="truncate text-xs font-semibold text-black">{activeTemplate?.name}</span>
            <span className="hidden border border-[#E8E8E8] px-2 py-0.5 font-mono-tabular text-[10px] text-[#757575] sm:inline">
              {activeTemplate ? CATEGORY_LABELS[activeTemplate.category] : ""}
            </span>
          </div>

          <div className="flex items-center gap-3 text-xs">
            <button
              type="button"
              onClick={() => setLibraryOpen(v => !v)}
              className="inline-flex items-center gap-1.5 font-mono-tabular text-[11px] font-medium text-black transition-colors hover:text-accent"
            >
              LIBRARY ({state.templates.length})
              <ChevronDown
                size={13}
                className={`transition-transform ${libraryOpen ? "rotate-180 text-accent" : ""}`}
              />
            </button>
            <span className="h-3 w-px bg-[#E8E8E8]" />
            <button
              type="button"
              onClick={() => setActiveTab("reference")}
              className="inline-flex items-center gap-1 font-mono-tabular text-[11px] font-semibold text-accent hover:underline"
            >
              <Plus size={12} /> NEW AI TEMPLATE
            </button>
          </div>
        </div>

        <AnimatePresence>
          {libraryOpen && (
            <motion.div
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: "auto", opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={{ duration: 0.25 }}
              className="overflow-hidden border-t border-[#E8E8E8] bg-[#FAFAFA]"
            >
              <div className="space-y-3 p-4">
                {/* Inline category filter + search */}
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E8E8E8] pb-2.5 text-xs">
                  <div className="flex flex-wrap items-center gap-4">
                    <button
                      type="button"
                      onClick={() => setLibraryCategory("all")}
                      className={
                        libraryCategory === "all"
                          ? "font-semibold text-accent"
                          : "text-[#8C8C8C] hover:text-black"
                      }
                    >
                      All ({state.templates.length})
                    </button>
                    {(Object.keys(CATEGORY_LABELS) as TemplateCategory[]).map(cat => {
                      const cnt = state.templates.filter(t => t.category === cat).length;
                      if (cnt === 0) return null;
                      return (
                        <button
                          key={cat}
                          type="button"
                          onClick={() => setLibraryCategory(cat)}
                          className={
                            libraryCategory === cat
                              ? "font-semibold text-accent"
                              : "text-[#8C8C8C] hover:text-black"
                          }
                        >
                          {CATEGORY_LABELS[cat]} ({cnt})
                        </button>
                      );
                    })}
                  </div>
                  <input
                    type="text"
                    value={librarySearch}
                    onChange={e => setLibrarySearch(e.target.value)}
                    placeholder="템플릿 검색…"
                    className="w-44 border-b border-[#D1D1D1] bg-transparent py-0.5 text-xs focus:border-black focus:outline-none"
                  />
                </div>

                {/* Scrollable compact template list (scales to 50+ templates) */}
                <div className="grid max-h-[210px] gap-2 overflow-y-auto pr-1 sm:grid-cols-2 lg:grid-cols-3">
                  {filteredTemplates.map((tpl, i) => {
                    const active = tpl.id === activeTemplate?.id;
                    return (
                      <button
                        key={tpl.id}
                        type="button"
                        onClick={() => {
                          setSelectedTemplateId(tpl.id);
                          setLibraryOpen(false);
                          if (activeTab === "reference") setActiveTab("editor");
                        }}
                        className={`border p-3 text-left transition-colors ${
                          active
                            ? "border-accent bg-white"
                            : "border-[#E8E8E8] bg-white hover:border-black"
                        }`}
                      >
                        <div className="flex items-center justify-between font-mono-tabular text-[10px]">
                          <span className={active ? "font-semibold text-accent" : "text-[#A9A9A9]"}>
                            {String(i + 1).padStart(2, "0")}
                          </span>
                          <span className="text-[#757575]">{CATEGORY_LABELS[tpl.category]}</span>
                        </div>
                        <div className="mt-1 truncate text-xs font-semibold text-black">{tpl.name}</div>
                        <div className="mt-0.5 truncate text-[10.5px] text-[#757575]">{tpl.description}</div>
                      </button>
                    );
                  })}
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      <AnimatePresence mode="wait">
        {/* TAB 2: Reference Image -> AI Template Builder */}
        {activeTab === "reference" && (
          <motion.form
            key="ref"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            onSubmit={handleGenerateFromReference}
            className="grid gap-8 border border-[#E8E8E8] bg-white p-6 lg:grid-cols-12"
          >
            <div className="space-y-4 lg:col-span-5">
              <div className="font-mono-tabular text-[10px] text-accent">
                AI VISION + VISUAL LAYER + SELF-CRITIQUE
              </div>
              <h2 className="text-lg font-semibold tracking-[-0.02em] text-black">
                참조 디자인 업로드
              </h2>
              <p className="text-xs leading-relaxed text-[#757575]">
                미리캔버스·포스터·추석 카드·분석지 이미지를 올리면 배경/일러스트와 편집 가능한 텍스트·데이터 레이어를 자동 분리해 재사용 템플릿과 입력 폼을 생성합니다.
              </p>

              <input
                ref={fileInputRef}
                type="file"
                accept="image/*,.pdf"
                className="hidden"
                onChange={handleRefFileChange}
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="flex h-44 w-full flex-col items-center justify-center border border-dashed border-[#D1D1D1] bg-[#FAFAFA] p-4 text-center transition-colors hover:border-black"
              >
                {refImage ? (
                  <div className="space-y-2">
                    <img
                      src={refImage.base64}
                      alt="참조 미리보기"
                      className="mx-auto max-h-28 object-contain"
                    />
                    <span className="block font-mono-tabular text-[11px] text-accent">
                      {refImage.name}
                    </span>
                  </div>
                ) : (
                  <>
                    <ImagePlus size={22} className="text-[#757575]" />
                    <span className="mt-2 text-xs font-medium text-black">
                      참조 이미지 / PDF 업로드
                    </span>
                    <span className="mt-0.5 text-[11px] text-[#A9A9A9]">
                      텍스트 스타일 설명만으로도 제작 가능
                    </span>
                  </>
                )}
              </button>
            </div>

            <div className="space-y-5 lg:col-span-7">
              <div>
                <label className="font-mono-tabular text-[10px] text-[#A9A9A9]">01 / CATEGORY</label>
                <div className="mt-2 flex flex-wrap gap-4 border-b border-[#E8E8E8] pb-3 text-xs">
                  {(Object.keys(CATEGORY_LABELS) as TemplateCategory[]).map(cat => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setRefCategory(cat)}
                      className={`transition-colors ${
                        refCategory === cat
                          ? "font-semibold text-accent"
                          : "text-[#A0A0A0] hover:text-black"
                      }`}
                    >
                      {CATEGORY_LABELS[cat]}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="font-mono-tabular text-[10px] text-[#A9A9A9]">
                  02 / DESIGN BRIEF & FORM FIELDS
                </label>
                <textarea
                  rows={4}
                  value={refPrompt}
                  onChange={e => setRefPrompt(e.target.value)}
                  placeholder='예) "따뜻한 크림·골드 톤의 추석 인사 겸 휴원 안내 카드 만들어줘. 휴원 날짜, 정상 등원일, 학부모님 성함을 입력 양식으로 빼줘."'
                  className="mt-2 w-full border-b border-black bg-transparent py-2 text-xs leading-relaxed focus:outline-none"
                />
              </div>

              {refStatus && (
                <div className="border-l-2 border-accent bg-[#FAFAFA] px-3 py-2 font-mono-tabular text-[11px] text-black">
                  {refStatus}
                </div>
              )}

              <button
                type="submit"
                disabled={buildingRef}
                className="inline-flex w-full items-center justify-center gap-2 bg-black py-3 text-xs font-medium text-white transition-colors hover:bg-accent-hover hover:text-accent-hover-fg disabled:opacity-40"
              >
                {buildingRef && <Loader2 size={14} className="animate-spin" />}
                {buildingRef ? "AI 템플릿 제작 및 시각 검수 중…" : "참조 스타일로 AI 템플릿 & 입력 양식 제작 →"}
              </button>
            </div>
          </motion.form>
        )}

        {/* TAB 1: Asymmetric Sticky Form + Live Stage Preview */}
        {activeTab === "editor" && activeTemplate && (
          <motion.div
            key="editor"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            className="grid gap-8 lg:grid-cols-12"
          >
            {/* Left Dynamic Form Rail */}
            <div className="space-y-5 lg:col-span-5">
              <div className="space-y-5 border border-[#E8E8E8] bg-white p-5">
                <div className="flex items-center justify-between border-b border-[#E8E8E8] pb-3">
                  <span className="font-mono-tabular text-[11px] font-semibold text-black">
                    DYNAMIC FORM
                  </span>
                  <span className="font-mono-tabular text-[10px] text-accent">
                    {activeTemplate.dsl.customFields.length} FIELDS
                  </span>
                </div>

                {/* 1. CLASS TARGET (Top!) */}
                <div>
                  <label className="font-mono-tabular text-[10px] text-[#A9A9A9]">
                    CLASS TARGET
                  </label>
                  <select
                    value={kakaoTargetClass}
                    onChange={e => {
                      const nextClassId = e.target.value;
                      setKakaoTargetClass(nextClassId);
                      setBulkPreviewIndex(0);
                      setSelectedStudentId(ALL_STUDENTS_KEY);
                    }}
                    className="mt-1 w-full border-b border-black bg-transparent py-1.5 text-xs font-semibold text-black focus:border-accent focus:outline-none"
                  >
                    <option value="all">전체 원생 ({state.students.length}명)</option>
                    {state.classes.map(c => {
                      const count = state.students.filter(s => s.classId === c.id).length;
                      return (
                        <option key={c.id} value={c.id}>
                          {c.name} ({count}명)
                        </option>
                      );
                    })}
                  </select>
                </div>

                {/* 2. STUDENT DATA BINDING (Includes "전체 학생 (일괄 입력)"!) */}
                <div>
                  <label className="font-mono-tabular text-[10px] text-[#A9A9A9]">
                    STUDENT DATA BINDING
                  </label>
                  <select
                    value={selectedStudentId}
                    onChange={e => setSelectedStudentId(e.target.value)}
                    className="mt-1 w-full border-b border-[#D1D1D1] bg-transparent py-1.5 text-xs font-medium focus:border-black focus:outline-none"
                  >
                    <option value={ALL_STUDENTS_KEY}>
                      전체 학생 — 일괄 입력 ({filteredStudents.length}명 동시 반영)
                    </option>
                    {filteredStudents.map(s => (
                      <option key={s.id} value={s.id}>
                        {s.name} ({s.grade} · {s.schoolName || "재원생"})
                      </option>
                    ))}
                  </select>

                  {isBulkMode && (
                    <div className="mt-2 border-l-2 border-accent bg-[#FAFAFA] px-2.5 py-1.5 text-[11px] text-[#161715]">
                      <strong className="font-semibold text-accent">일괄 입력 모드:</strong> 아래 항목을 수정하면{" "}
                      <strong>{selectedClassName}</strong> 전원에게 동시에 적용됩니다. (개별 학생 선택 시 개인별 미세 수정 가능)
                    </div>
                  )}
                </div>

                {/* 3. Dynamic Custom Fields */}
                <div className="space-y-4">
                  {activeTemplate.dsl.customFields.map(field => {
                    const value = activeCustomValues[field.key] ?? field.defaultValue ?? "";
                    return (
                      <div key={field.key}>
                        <label className="text-[11px] font-medium text-[#757575]">{field.label}</label>
                        {field.type === "textarea" ? (
                          <textarea
                            rows={3}
                            value={String(value)}
                            onChange={e => handleFieldChange(field.key, e.target.value)}
                            className="mt-1 w-full border-b border-[#D1D1D1] bg-transparent py-1.5 text-xs leading-relaxed focus:border-black focus:outline-none"
                          />
                        ) : field.type === "rating5" ? (
                          <div className="mt-1.5 flex gap-1.5">
                            {[1, 2, 3, 4, 5].map(n => (
                              <button
                                key={n}
                                type="button"
                                onClick={() => handleFieldChange(field.key, n)}
                                className={`h-7 w-7 border font-mono-tabular text-xs transition-colors ${
                                  Number(value) >= n
                                    ? "border-accent bg-accent text-accent-fg"
                                    : "border-[#E8E8E8] text-[#A9A9A9]"
                                }`}
                              >
                                {n}
                              </button>
                            ))}
                          </div>
                        ) : (
                          <input
                            type="text"
                            value={String(value)}
                            onChange={e => handleFieldChange(field.key, e.target.value)}
                            className="mt-1 w-full border-b border-[#D1D1D1] bg-transparent py-1.5 text-xs focus:border-black focus:outline-none"
                          />
                        )}
                      </div>
                    );
                  })}

                  {activeTemplate.category === "student_report" && (
                    <div className="flex items-center justify-between border border-[#E8E8E8] bg-[#FAFAFA] px-3 py-2 text-[11px]">
                      <div className="min-w-0 pr-2">
                        <div className="font-semibold text-black">학원 공통 블록 자동 동기화</div>
                        <div className="truncate text-[10px] text-[#757575]">
                          {activeTemplate.syncWithAcademyBlocks !== false
                            ? `현재 노출: ${reportBlockLabels || "기본 구성"}`
                            : "고정됨 — 학원 설정이 바뀌어도 이 양식 유지"}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          saveTemplateDirect({
                            ...activeTemplate,
                            syncWithAcademyBlocks: activeTemplate.syncWithAcademyBlocks === false,
                          })
                        }
                        className={`shrink-0 border px-2.5 py-1 font-mono-tabular text-[10px] font-medium transition-colors ${
                          activeTemplate.syncWithAcademyBlocks !== false
                            ? "border-accent bg-accent text-accent-fg"
                            : "border-[#D1D1D1] bg-white text-[#757575] hover:border-black hover:text-black"
                        }`}
                      >
                        {activeTemplate.syncWithAcademyBlocks !== false ? "SYNC ON" : "LOCKED"}
                      </button>
                    </div>
                  )}

                  {activeTemplate.category === "student_report" && (
                    <div>
                      <div className="flex items-center justify-between">
                        <label className="text-[11px] font-medium text-[#757575]">
                          AI 맞춤 총평 {isBulkMode ? "(선택 반 일괄)" : `(${previewStudent?.name})`}
                        </label>
                        <button
                          type="button"
                          onClick={() => {
                            setCopilotOpen(true);
                            void sendCopilotPrompt(
                              `${
                                isBulkMode ? selectedClassName : previewStudent?.name
                              } 학생의 현재 학원 활성 항목(${reportBlockLabels || "출결·진도"})과 필수 키워드(${String(
                                activeCustomValues.must_include || ""
                              )})만 반영해 다정한 리포트 총평을 써줘`
                            );
                          }}
                          className="font-mono-tabular text-[10px] font-semibold text-accent hover:underline"
                        >
                          AI REWRITE +
                        </button>
                      </div>
                      <textarea
                        rows={3}
                        value={activeFeedback}
                        onChange={e => handleFeedbackChange(e.target.value)}
                        className="mt-1 w-full border-b border-[#D1D1D1] bg-transparent py-1.5 text-xs leading-relaxed focus:border-black focus:outline-none"
                      />
                    </div>
                  )}
                </div>

                {/* 4. Dynamic Multi-Source Graph Builder (for Student Reports) */}
                {activeTemplate.category === "student_report" && (
                  <div className="space-y-3 border-t border-[#E8E8E8] pt-4">
                    <div className="flex items-center justify-between">
                      <span className="font-mono-tabular text-[10px] text-[#A9A9A9]">
                        DYNAMIC DATA GRAPHS (최근 N회 자동 연동)
                      </span>
                      <span className="font-mono-tabular text-[10px] text-accent">
                        {activeChartSections.length} ACTIVE
                      </span>
                    </div>

                    {/* Quick 1-click add graph pills (aligned with academy blocks) */}
                    <div className="flex flex-wrap gap-1.5">
                      {filteredGraphPresets.map(gp => (
                        <button
                          key={gp.id}
                          type="button"
                          onClick={() =>
                            dispatchAiAction({
                              type: "patch_template_dsl",
                              templateId: activeTemplate.id,
                              patch: {
                                upsertSection: {
                                  id: gp.id,
                                  type: "data_chart",
                                  title: gp.title,
                                  colSpan: 12,
                                  visible: true,
                                  dataQuery: { source: gp.source, limit: 5 },
                                  chartConfig: {
                                    chartType: gp.chartType,
                                    showAverageLine: true,
                                    showValueLabels: true,
                                    unitSuffix: gp.unitSuffix,
                                  },
                                },
                              },
                            })
                          }
                          className="border border-[#E8E8E8] bg-[#FAFAFA] px-2 py-1 text-[11px] font-medium text-[#161715] transition-colors hover:border-accent hover:text-accent"
                        >
                          + {gp.label}
                        </button>
                      ))}
                    </div>

                    {/* Active dynamic chart quick controls */}
                    {activeChartSections.length > 0 && (
                      <div className="space-y-2">
                        {activeChartSections.map(sec => {
                          const src = sec.dataQuery?.source || "exams";
                          const lim = sec.dataQuery?.limit || 5;
                          const ctype = sec.chartConfig?.chartType || "line";
                          return (
                            <div
                              key={sec.id}
                              className="flex flex-wrap items-center justify-between gap-2 border border-[#E8E8E8] bg-[#FAFAFA] px-2.5 py-2 text-[11px]"
                            >
                              <span className="truncate font-medium text-black">{sec.title}</span>
                              <div className="flex items-center gap-1.5 font-mono-tabular text-[10px]">
                                <select
                                  value={lim}
                                  onChange={e =>
                                    dispatchAiAction({
                                      type: "patch_template_dsl",
                                      templateId: activeTemplate.id,
                                      patch: {
                                        upsertSection: {
                                          ...sec,
                                          title: sec.title.replace(/최근\s*\d+회/, `최근 ${e.target.value}회`),
                                          dataQuery: { source: src, limit: Number(e.target.value) },
                                        },
                                      },
                                    })
                                  }
                                  className="border border-[#D1D1D1] bg-white px-1 py-0.5"
                                >
                                  {[3, 4, 5, 6].map(n => (
                                    <option key={n} value={n}>
                                      최근{n}회
                                    </option>
                                  ))}
                                </select>
                                <select
                                  value={ctype}
                                  onChange={e =>
                                    dispatchAiAction({
                                      type: "patch_template_dsl",
                                      templateId: activeTemplate.id,
                                      patch: {
                                        upsertSection: {
                                          ...sec,
                                          chartConfig: {
                                            ...(sec.chartConfig || { showAverageLine: true, showValueLabels: true }),
                                            chartType: e.target.value as "line" | "bar" | "area",
                                          },
                                        },
                                      },
                                    })
                                  }
                                  className="border border-[#D1D1D1] bg-white px-1 py-0.5"
                                >
                                  <option value="line">꺾은선</option>
                                  <option value="bar">막대</option>
                                  <option value="area">영역</option>
                                </select>
                                <button
                                  type="button"
                                  onClick={() =>
                                    dispatchAiAction({
                                      type: "patch_template_dsl",
                                      templateId: activeTemplate.id,
                                      patch: { removeSectionId: sec.id },
                                    })
                                  }
                                  className="p-0.5 text-[#A9A9A9] hover:text-black"
                                  aria-label="그래프 제거"
                                >
                                  <Trash2 size={12} />
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}

                {/* Export & Kakao Queue */}
                <div className="space-y-2.5 border-t border-[#E8E8E8] pt-4">
                  <button
                    type="button"
                    onClick={handleQueueKakaoBatch}
                    disabled={filteredStudents.length === 0}
                    className="w-full border border-black bg-white py-2.5 text-xs font-medium text-black transition-colors hover:border-accent hover:bg-accent-hover hover:text-accent-hover-fg disabled:opacity-30"
                  >
                    {selectedClassName} 카톡 큐 담기
                  </button>
                  <button
                    type="button"
                    onClick={handleExportPng}
                    className="inline-flex w-full items-center justify-center gap-1.5 bg-black py-2.5 text-xs font-medium text-white transition-colors hover:bg-accent-hover hover:text-accent-hover-fg"
                  >
                    <Download size={13} /> PNG 저장 ({previewStudent?.name || "현재 시안"})
                  </button>
                </div>
              </div>

              {activeTemplate.selfCritiqueNote && (
                <div className="border-l-2 border-accent bg-[#FAFAFA] p-3.5 text-[11px] leading-relaxed text-[#757575]">
                  <strong className="font-mono-tabular text-black">SELF-CRITIQUE:</strong>{" "}
                  {activeTemplate.selfCritiqueNote}
                </div>
              )}
            </div>

            {/* Right Clean Gallery Stage Preview */}
            <div className="overflow-hidden border border-[#E8E8E8] bg-[#F8F8F8] p-4 lg:col-span-7">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2 font-mono-tabular text-[10px] text-[#757575]">
                <span>LIVE STAGE · {activeTemplate.dsl.canvas.widthPx}PX</span>

                {/* Bulk Mode Student Preview Stepper */}
                {isBulkMode && filteredStudents.length > 0 ? (
                  <div className="flex items-center gap-2 text-black">
                    <span className="text-accent">일괄 미리보기:</span>
                    <button
                      type="button"
                      onClick={() =>
                        setBulkPreviewIndex(i => (i - 1 + filteredStudents.length) % filteredStudents.length)
                      }
                      className="border border-[#D1D1D1] bg-white p-0.5 hover:border-black"
                      aria-label="이전 학생"
                    >
                      <ChevronLeft size={12} />
                    </button>
                    <span className="font-sans text-[11px] font-semibold">
                      {previewStudent?.name} ({(bulkPreviewIndex % filteredStudents.length) + 1}/
                      {filteredStudents.length})
                    </span>
                    <button
                      type="button"
                      onClick={() => setBulkPreviewIndex(i => (i + 1) % filteredStudents.length)}
                      className="border border-[#D1D1D1] bg-white p-0.5 hover:border-black"
                      aria-label="다음 학생"
                    >
                      <ChevronRight size={12} />
                    </button>
                  </div>
                ) : (
                  <span>{activeTemplate.dsl.renderMode.toUpperCase()} MODE</span>
                )}
              </div>

              <div ref={previewContainerRef} className="w-full overflow-hidden">
                <div
                  style={{
                    width: activeTemplate.dsl.canvas.widthPx * previewScale,
                    minHeight: activeTemplate.dsl.canvas.minHeightPx * previewScale + 40,
                    margin: "0 auto",
                  }}
                >
                  <div
                    style={{
                      transform: `scale(${previewScale})`,
                      transformOrigin: "top left",
                      width: activeTemplate.dsl.canvas.widthPx,
                    }}
                  >
                    <UniversalTemplateRenderer
                      ref={previewRef}
                      template={activeTemplate}
                      student={previewStudent}
                      classNameLabel={classNameLabel}
                      record={todayRecord}
                      studentHistory={studentHistory}
                      customValues={activeCustomValues}
                      aiFeedback={activeFeedback}
                      academyName={state.settings.academyName}
                      blockConfig={blockConfig}
                    />
                  </div>
                </div>
              </div>
            </div>
          </motion.div>
        )}

        {/* TAB 3: Kakao Auto-Send Queue */}
        {activeTab === "kakao" && (
          <motion.div
            key="kakao"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            className="space-y-5 border border-[#E8E8E8] bg-white p-6"
          >
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#E8E8E8] pb-4">
              <div>
                <div className="flex flex-wrap items-center gap-2 font-mono-tabular text-[10px]">
                  <span className="text-accent">TIER 03 · KAKAO DISPATCH QUEUE</span>
                  <span className="text-[#D1D1D1]">|</span>
                  <span className="inline-flex items-center gap-1.5 text-[#555555]">
                    <span
                      className={`inline-block h-1.5 w-1.5 ${
                        cloudSync.bridgeOnline ? "bg-[#16A34A]" : "bg-[#A9A9A9]"
                      }`}
                    />
                    {cloudSync.bridgeOnline
                      ? `PC 발송 앱 ONLINE (${cloudSync.bridgeHostname || "Windows"})`
                      : "PC 발송 앱 미연결"}
                  </span>
                </div>
                <h2 className="mt-1 text-base font-semibold text-black">카카오톡 자동 발송 큐</h2>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={downloadingBridge}
                  onClick={() => void handleDownloadBridgeApp()}
                  className="inline-flex items-center gap-1.5 border border-black bg-white px-3.5 py-2.5 font-mono-tabular text-[11px] font-medium text-black transition-colors hover:bg-black hover:text-white disabled:opacity-40"
                >
                  <Download size={12} />
                  {downloadingBridge ? "PACKAGING…" : "PC 발송 앱 다운로드"}
                </button>
                <button
                  type="button"
                  disabled={sendingKakao || pendingJobs.length === 0}
                  onClick={handleConfirmDispatch}
                  className="inline-flex items-center gap-2 bg-accent px-5 py-2.5 text-xs font-medium text-accent-fg transition-colors hover:bg-black hover:text-white disabled:opacity-30"
                >
                  {sendingKakao && <Loader2 size={13} className="animate-spin" />}
                  대기 {pendingJobs.length}건 최종 발송 확정
                </button>
              </div>
            </div>

            {kakaoBanner && (
              <div className="border-l-2 border-accent bg-[#FAFAFA] px-4 py-2.5 text-xs font-medium text-black">
                {kakaoBanner}
              </div>
            )}

            <div className="divide-y divide-[#E8E8E8]">
              {state.kakaoJobs.length === 0 && (
                <p className="py-10 text-center text-xs text-[#757575]">
                  발송 대기 중인 카카오톡 항목이 없습니다. 양식 · 프리뷰 탭에서 &apos;카톡 큐 담기&apos;를 눌러 초안을 추가하세요.
                </p>
              )}
              {state.kakaoJobs.map((job, idx) => (
                <div key={job.id} className="flex flex-col justify-between gap-2 py-4 sm:flex-row sm:items-center">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-3 text-xs">
                      <span className="font-mono-tabular text-[10px] text-[#A9A9A9]">
                        {String(idx + 1).padStart(2, "0")}
                      </span>
                      <span className="font-medium text-black">{job.recipientName}</span>
                      <span className="text-[11px] text-[#757575]">{job.templateName}</span>
                      <span
                        className={`font-mono-tabular text-[10px] font-semibold ${
                          job.status === "sent"
                            ? "text-[#16A34A]"
                            : job.status === "failed"
                              ? "text-[#B91C1C]"
                              : job.status === "sending" || job.status === "approved"
                                ? "text-accent"
                                : "text-[#757575]"
                        }`}
                      >
                        {job.status === "sent"
                          ? `● SENT (${job.sentAt || ""})`
                          : job.status === "sending"
                            ? "◐ SENDING (PC 발송 중…)"
                            : job.status === "approved"
                              ? "◎ QUEUED (PC 수거 대기)"
                              : job.status === "failed"
                                ? `✕ FAILED (${job.errorMessage || "오류"})`
                                : "○ DRAFT"}
                      </span>
                    </div>
                    <p className="mt-1.5 pl-6 text-xs leading-relaxed text-[#757575]">{job.messageText}</p>
                  </div>
                </div>
              ))}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
