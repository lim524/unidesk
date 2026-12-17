import type {
  AcademyBlockConfig,
  AcademyBlockEntry,
  AcademyPresetId,
  BuiltInBlockId,
  CustomAcademyBlock,
  TemplateSection,
} from "../types";

export interface BuiltInBlockMeta {
  id: BuiltInBlockId;
  label: string;
  shortLabel: string;
  description: string;
  reportSectionLabel: string;
  category: "core" | "optional";
}

export const BUILT_IN_BLOCK_CATALOG: BuiltInBlockMeta[] = [
  {
    id: "attendance",
    label: "출결",
    shortLabel: "Att.",
    description: "출석 · 지각 · 결석 · 조퇴 상태 기록",
    reportSectionLabel: "상단 KPI (출결)",
    category: "core",
  },
  {
    id: "homework",
    label: "과제",
    shortLabel: "HW",
    description: "당일 숙제 이행 여부 (O / △ / X)",
    reportSectionLabel: "상단 KPI (과제)",
    category: "core",
  },
  {
    id: "wrong_clinic",
    label: "오답 클리닉",
    shortLabel: "Wrong",
    description: "오답 문항 수 · 해결 여부 · 취약 단원 추적",
    reportSectionLabel: "오답 클리닉 섹션",
    category: "optional",
  },
  {
    id: "exam",
    label: "테스트 · 성적",
    shortLabel: "Exam",
    description: "단원평가 · 주간 테스트 점수 및 추이 그래프",
    reportSectionLabel: "성적 KPI + 추이 그래프",
    category: "optional",
  },
  {
    id: "progress",
    label: "진도 · 교재",
    shortLabel: "Progress",
    description: "교재명 · 오늘 진도 범위 · 다음 과제",
    reportSectionLabel: "진도 · 다음 과제 표",
    category: "core",
  },
  {
    id: "attitude",
    label: "태도 · 집중도",
    shortLabel: "Attitude",
    description: "수업 참여도 및 집중도 (상 / 중 / 하)",
    reportSectionLabel: "추가 학습 체크 카드",
    category: "optional",
  },
  {
    id: "vocab",
    label: "단어 · 암기 통과",
    shortLabel: "Vocab",
    description: "단어 · 개념 암기 테스트 (통과 / 재시 / 미응시)",
    reportSectionLabel: "추가 학습 체크 카드",
    category: "optional",
  },
  {
    id: "comment",
    label: "선생님 코멘트",
    shortLabel: "Comment",
    description: "수업 특이사항 및 학부모 일일 총평",
    reportSectionLabel: "담당 선생님 일일 코멘트",
    category: "core",
  },
];

export const BUILT_IN_BLOCK_MAP: Record<BuiltInBlockId, BuiltInBlockMeta> = Object.fromEntries(
  BUILT_IN_BLOCK_CATALOG.map(item => [item.id, item])
) as Record<BuiltInBlockId, BuiltInBlockMeta>;

export interface AcademyPresetDefinition {
  id: Exclude<AcademyPresetId, "custom">;
  name: string;
  badge: string;
  description: string;
  enabledIds: BuiltInBlockId[];
}

export const ACADEMY_PRESETS: AcademyPresetDefinition[] = [
  {
    id: "math_intensive",
    name: "수학 · 과학 정밀관리형",
    badge: "MATH / SCIENCE",
    description: "출결 · 과제 · 오답 클리닉 · 테스트 · 진도 · 코멘트",
    enabledIds: ["attendance", "homework", "wrong_clinic", "exam", "progress", "comment"],
  },
  {
    id: "english_drill",
    name: "영어 · 암기 중심형",
    badge: "ENGLISH / DRILL",
    description: "출결 · 과제 · 단어 통과 · 테스트 · 진도 · 코멘트",
    enabledIds: ["attendance", "homework", "vocab", "exam", "progress", "comment"],
  },
  {
    id: "elementary_care",
    name: "초 · 중등 케어 중심형",
    badge: "CARE / HABIT",
    description: "출결 · 과제 · 태도 집중도 · 진도 · 코멘트",
    enabledIds: ["attendance", "homework", "attitude", "progress", "comment"],
  },
  {
    id: "minimal",
    name: "미니멀 출결 · 진도형",
    badge: "MINIMAL",
    description: "출결 · 진도 · 코멘트만 가볍게 관리",
    enabledIds: ["attendance", "progress", "comment"],
  },
];

export function getDefaultBlockConfig(
  presetId: Exclude<AcademyPresetId, "custom"> = "math_intensive"
): AcademyBlockConfig {
  const preset = ACADEMY_PRESETS.find(p => p.id === presetId) ?? ACADEMY_PRESETS[0];
  const enabledSet = new Set<BuiltInBlockId>(preset.enabledIds);

  // Order enabled blocks first in preset order, followed by disabled blocks in catalog order
  const orderedIds: BuiltInBlockId[] = [
    ...preset.enabledIds,
    ...BUILT_IN_BLOCK_CATALOG.map(b => b.id).filter(id => !enabledSet.has(id)),
  ];

  const blocks: AcademyBlockEntry[] = orderedIds.map(id => ({
    id,
    enabled: enabledSet.has(id),
    showInReport: enabledSet.has(id),
  }));

  return {
    presetId: preset.id,
    blocks,
    customBlocks: [],
  };
}

export function normalizeBlockConfig(config?: Partial<AcademyBlockConfig> | null): AcademyBlockConfig {
  if (!config || !Array.isArray(config.blocks) || config.blocks.length === 0) {
    return getDefaultBlockConfig("math_intensive");
  }

  const seen = new Set<BuiltInBlockId>();
  const normalizedBlocks: AcademyBlockEntry[] = [];

  for (const entry of config.blocks) {
    if (!entry || !BUILT_IN_BLOCK_MAP[entry.id] || seen.has(entry.id)) continue;
    seen.add(entry.id);
    const enabled = Boolean(entry.enabled);
    normalizedBlocks.push({
      id: entry.id,
      enabled,
      showInReport: enabled ? entry.showInReport !== false : false,
    });
  }

  // Ensure any newly introduced built-in blocks are appended safely
  for (const meta of BUILT_IN_BLOCK_CATALOG) {
    if (!seen.has(meta.id)) {
      normalizedBlocks.push({
        id: meta.id,
        enabled: false,
        showInReport: false,
      });
    }
  }

  const customBlocks: CustomAcademyBlock[] = Array.isArray(config.customBlocks)
    ? config.customBlocks
        .filter(c => c && typeof c.id === "string" && typeof c.label === "string" && c.label.trim())
        .slice(0, 3)
        .map(c => ({
          id: c.id,
          label: c.label.trim(),
          type: c.type === "number" || c.type === "check" ? c.type : "text",
          unit: c.unit?.trim() || undefined,
          placeholder: c.placeholder?.trim() || undefined,
          enabled: c.enabled !== false,
          showInReport: c.enabled !== false && c.showInReport !== false,
        }))
    : [];

  return {
    presetId: config.presetId || "custom",
    blocks: normalizedBlocks,
    customBlocks,
  };
}

export function isBlockEnabled(
  config: AcademyBlockConfig | undefined,
  id: BuiltInBlockId
): boolean {
  const norm = normalizeBlockConfig(config);
  return Boolean(norm.blocks.find(b => b.id === id)?.enabled);
}

export function isBlockShownInReport(
  config: AcademyBlockConfig | undefined,
  id: BuiltInBlockId
): boolean {
  const norm = normalizeBlockConfig(config);
  const found = norm.blocks.find(b => b.id === id);
  return Boolean(found?.enabled && found.showInReport);
}

export function getEnabledBuiltInBlocks(config: AcademyBlockConfig | undefined): AcademyBlockEntry[] {
  return normalizeBlockConfig(config).blocks.filter(b => b.enabled);
}

export function getReportVisibleBuiltInBlocks(
  config: AcademyBlockConfig | undefined
): AcademyBlockEntry[] {
  return normalizeBlockConfig(config).blocks.filter(b => b.enabled && b.showInReport);
}

export function getEnabledCustomBlocks(config: AcademyBlockConfig | undefined): CustomAcademyBlock[] {
  return normalizeBlockConfig(config).customBlocks.filter(c => c.enabled);
}

export function getReportVisibleCustomBlocks(
  config: AcademyBlockConfig | undefined
): CustomAcademyBlock[] {
  return normalizeBlockConfig(config).customBlocks.filter(c => c.enabled && c.showInReport);
}

/**
 * Builds canonical student_report TemplateSections aligned to the academy's active report blocks.
 * Used when generating new student_report templates from reference images or AI Copilot.
 */
export function buildReportSectionsForBlocks(
  config: AcademyBlockConfig | undefined
): TemplateSection[] {
  const norm = normalizeBlockConfig(config);
  const show = (id: BuiltInBlockId) => isBlockShownInReport(norm, id);
  const sections: TemplateSection[] = [
    { id: "sec-hero", type: "hero_header", title: "헤더", colSpan: 12, visible: true },
  ];

  const hasAnyKpi =
    show("attendance") || show("homework") || show("exam") || show("wrong_clinic");
  if (hasAnyKpi) {
    sections.push({
      id: "sec-kpi",
      type: "kpi_strip",
      title: "오늘 수업 한눈에",
      colSpan: 12,
      visible: true,
    });
  }

  if (show("wrong_clinic")) {
    sections.push({
      id: "sec-wrong",
      type: "wrong_clinic",
      title: "오늘 과제 이행과 오답 클리닉 점검",
      colSpan: 12,
      visible: true,
    });
  }

  if (show("exam")) {
    sections.push({
      id: "sec-score-trend",
      type: "data_chart",
      title: "당일 및 최근 테스트 성취도",
      colSpan: 12,
      visible: true,
      dataQuery: { source: "exams", limit: 5 },
      chartConfig: {
        chartType: "area",
        showAverageLine: false,
        showValueLabels: true,
        unitSuffix: "점",
      },
    });
  }

  if (show("progress")) {
    sections.push({
      id: "sec-prog",
      type: "progress_tracker",
      title: "오늘 수업 진도 및 다음 과제",
      colSpan: 12,
      visible: true,
    });
  }

  const hasExtraBlocks =
    show("attitude") || show("vocab") || getReportVisibleCustomBlocks(norm).length > 0;
  if (hasExtraBlocks) {
    sections.push({
      id: "sec-academy-blocks",
      type: "academy_blocks_summary",
      title: "추가 학습 체크",
      colSpan: 12,
      visible: true,
    });
  }

  if (show("comment")) {
    sections.push({
      id: "sec-feedback",
      type: "feedback_box",
      title: "담당 선생님 일일 코멘트",
      colSpan: 12,
      visible: true,
    });
  }

  sections.push({
    id: "sec-footer",
    type: "footer_notice",
    title: "하단 안내",
    colSpan: 12,
    visible: true,
  });

  return sections;
}

/**
 * Produces a concise Korean summary of the academy's active blocks for AI Copilot & Template Architect prompts.
 */
export function summarizeBlockConfigForAi(config: AcademyBlockConfig | undefined): string {
  const norm = normalizeBlockConfig(config);
  const enabledBuiltIn = norm.blocks
    .filter(b => b.enabled)
    .map(b => {
      const meta = BUILT_IN_BLOCK_MAP[b.id];
      return `${meta.label}(${b.id}${b.showInReport ? "" : ", 내부전용/보고서비노출"})`;
    });
  const disabledBuiltIn = norm.blocks
    .filter(b => !b.enabled)
    .map(b => BUILT_IN_BLOCK_MAP[b.id].label);
  const enabledCustom = norm.customBlocks
    .filter(c => c.enabled)
    .map(c => `${c.label}[key=${c.id}, type=${c.type}${c.unit ? `, unit=${c.unit}` : ""}${c.showInReport ? "" : ", 내부전용"}]`);

  return [
    `활성 기본 블록: ${enabledBuiltIn.join(", ") || "없음"}`,
    disabledBuiltIn.length ? `비활성(미사용) 블록: ${disabledBuiltIn.join(", ")}` : "",
    enabledCustom.length ? `학원 커스텀 블록: ${enabledCustom.join(", ")}` : "",
  ]
    .filter(Boolean)
    .join(" | ");
}
