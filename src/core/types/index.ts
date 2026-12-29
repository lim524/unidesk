import type { AccentPresetId } from "../theme/accent-presets";

export type AttendanceStatus = "" | "출석" | "지각" | "결석" | "조퇴";
export type HomeworkStatus = "" | "O" | "△" | "X";
export type AttitudeStatus = "" | "상" | "중" | "하";
export type VocabStatus = "" | "통과" | "재시" | "미응시";

export type BuiltInBlockId =
  | "attendance"
  | "homework"
  | "wrong_clinic"
  | "exam"
  | "progress"
  | "attitude"
  | "vocab"
  | "comment";

export type AcademyPresetId =
  | "math_intensive"
  | "english_drill"
  | "elementary_care"
  | "minimal"
  | "custom";

export interface AcademyBlockEntry {
  id: BuiltInBlockId;
  enabled: boolean;
  showInReport: boolean;
}

export interface CustomAcademyBlock {
  id: string;
  label: string;
  type: "text" | "number" | "check";
  unit?: string;
  placeholder?: string;
  enabled: boolean;
  showInReport: boolean;
}

export interface AcademyBlockConfig {
  presetId: AcademyPresetId;
  blocks: AcademyBlockEntry[];
  customBlocks: CustomAcademyBlock[];
}

export interface AcademyClass {
  id: string;
  name: string;
  scheduleDays: number[]; // 1=월 .. 7=일
  notes: string;
  defaultTemplateId?: string;
}

export interface StudentRecord {
  id: string;
  classId: string;
  name: string;
  grade: string;
  schoolName: string;
  parentKakaoName: string;
  parentPhone: string;
  tags: string[];
  aiMemo: string;
}

export interface ExamScore {
  id: string;
  name: string;
  score: number;
  maxScore: number;
  scope?: string;
}

export interface TextbookProgress {
  id: string;
  title: string;
  role?: string;
  progressScope: string;
  nextHomework: string;
  completedPage: number;
  totalPages: number;
}

export interface DailyLearningRecord {
  id: string;
  studentId: string;
  date: string; // YYYY-MM-DD
  attendance: AttendanceStatus;
  homework: HomeworkStatus;
  totalWrong: number;
  correctedCount: number;
  wrongCompleted: boolean;
  wrongUnits: string[];
  exams: ExamScore[];
  bookTitle: string;
  progressScope: string;
  nextHomework: string;
  completedPage: number;
  totalPages: number;
  textbooks?: TextbookProgress[];
  memo: string;
  attitude?: AttitudeStatus;
  vocabStatus?: VocabStatus;
  customBlockValues?: Record<string, string | number | boolean>;
}

// ---------- Universal Template Engine (Reports, Exam Analysis, Notices, Greetings) ----------

export type TemplateCategory =
  | "student_report"
  | "exam_analysis"
  | "notice_poster"
  | "seasonal_greeting"
  | "exam_cover"
  | "other";

export type TemplateRenderMode = "blocks" | "layers";
export type TemplateFormat = "mobile_card" | "square_card" | "a4_portrait" | "a4_landscape";

export interface CustomFieldSpec {
  key: string;
  label: string;
  type: "text" | "textarea" | "number" | "rating5" | "select" | "tags" | "boolean" | "date";
  options?: string[];
  placeholder?: string;
  required?: boolean;
  defaultValue?: string | number | boolean | string[];
  aiAutoFillHint?: string;
}

export type BlockType =
  | "hero_header"
  | "callout_banner"
  | "kpi_strip"
  | "competency_radar"
  | "data_chart"
  | "score_chart"
  | "progress_tracker"
  | "wrong_clinic"
  | "academy_blocks_summary"
  | "exam_dna"
  | "custom_kv_grid"
  | "feedback_box"
  | "footer_notice";

export type ChartDataSource =
  | "exams"
  | "attendance"
  | "homework"
  | "wrong_rate"
  | "progress";

export interface DataQuerySpec {
  source: ChartDataSource;
  limit: number; // e.g., 5 -> 최근 5개
  filterKeyword?: string;
}

export interface ChartConfigSpec {
  chartType: "line" | "bar" | "area";
  showAverageLine?: boolean;
  showValueLabels?: boolean;
  unitSuffix?: string;
}

export interface TemplateSection {
  id: string;
  type: BlockType;
  title: string;
  subtitle?: string;
  content?: string;
  badgeText?: string;
  colSpan: 4 | 6 | 8 | 12;
  visible: boolean;
  customFieldKeys?: string[];
  dataQuery?: DataQuerySpec;
  chartConfig?: ChartConfigSpec;
  style?: {
    variant?: "card" | "flat" | "tinted" | "outlined";
    accentColor?: string;
    backgroundColor?: string;
  };
}

export interface FreeformLayer {
  id: string;
  kind: "text" | "badge" | "box" | "logo" | "divider" | "stat_chip" | "calendar_strip";
  xPct: number;
  yPct: number;
  wPct: number;
  hPct?: number;
  content: string;
  align?: "left" | "center" | "right";
  style?: {
    fontSize?: number;
    fontWeight?: number;
    fontFamily?: string;
    color?: string;
    backgroundColor?: string;
    borderColor?: string;
    borderRadius?: number;
    padding?: string;
    letterSpacing?: string;
    lineHeight?: number;
    textShadow?: string;
    boxShadow?: string;
  };
}

export interface UniversalTemplateDSL {
  schemaVersion: 2;
  category: TemplateCategory;
  renderMode: TemplateRenderMode;
  format: TemplateFormat;
  canvas: {
    widthPx: number;
    minHeightPx: number;
    paddingPx: number;
    sectionGapPx: number;
    backgroundColor: string;
    backgroundGradient?: string;
    backgroundAssetUrl?: string;
    overlayTint?: string;
  };
  theme: {
    fontFamily: string;
    displayFontFamily?: string;
    primaryColor: string;
    secondaryColor: string;
    accentColor: string;
    tintColor?: string;
    badgeBgColor?: string;
    badgeTextColor?: string;
    textColor: string;
    mutedTextColor: string;
    surfaceColor: string;
    cardBorderColor: string;
    borderWidthPx?: number;
    radiusPx: number;
    headerStyle?: "clean" | "poster_grid" | "banner_bar";
    sectionHeaderStyle?: "line" | "bar" | "pill";
  };
  branding: {
    academyName: string;
    badgeText: string;
    titleTemplate: string;
    subtitleTemplate?: string;
    footerText?: string;
    headerBannerUrl?: string;
  };
  customFields: CustomFieldSpec[];
  sections?: TemplateSection[];
  layers?: FreeformLayer[];
}

export interface UniversalTemplate {
  id: string;
  name: string;
  description: string;
  category: TemplateCategory;
  /** When true on student_report templates, sections automatically follow the academy's enabled blocks. */
  syncWithAcademyBlocks?: boolean;
  sourceReferenceUrl?: string;
  dsl: UniversalTemplateDSL;
  selfCritiqueNote?: string;
  updatedAt: string;
}

export interface DocumentInstance {
  id: string;
  templateId: string;
  studentId?: string;
  title: string;
  dateRangeLabel: string;
  customValues: Record<string, string | number | boolean | string[]>;
  aiFeedback: string;
  status: "draft" | "ready" | "queued" | "sent";
  updatedAt: string;
}

// ---------- AI Problem & Twin Exam Studio ----------

export type ProblemSourceCategory =
  | "workbook"
  | "mock_exam"
  | "school_exam"
  | "custom"
  | "generated";

export interface MathProblemItem {
  id: string;
  title: string;
  grade: 1 | 2 | 3;
  /** Full Korean grade label: 초1~초6, 중1~중3, 고1~고3 */
  gradeLabel?: string;
  subject: string;
  unit: string;
  difficulty: "하" | "중" | "상" | "킬러";
  points: string;
  sourceKind: "twin" | "modified" | "synthesis" | "original" | "ocr" | "clinic";
  sourceCategory?: ProblemSourceCategory;
  sourceLabel: string;
  sourceFileName?: string;
  parentProblemIds?: string[];
  question: string;
  boxContent: string;
  choices: string[];
  answer: string;
  solution: string;
  figureSvg?: string;
  figureImageUrl?: string;
  verificationStatus: "pending" | "verified" | "warning" | "manual_checked";
  verificationNote?: string;
  createdAt: string;
}

export interface SavedExamPaper {
  id: string;
  title: string;
  gradeLabel: string;
  subject: string;
  transformKind: "twin" | "modified" | "synthesis" | "clinic";
  referenceSummary?: string;
  problems: MathProblemItem[];
  createdAt: string;
}

export interface ExamPaperStyle {
  title: string;
  subtitle: string;
  headerLeft: string;
  headerRight: string;
  footerText: string;
  columns: 1 | 2;
  headerStyle: "suneung" | "modern" | "clinic" | "minimal";
  accentColor: string;
  showAnswers: boolean;
  showSolutions: boolean;
  showSourceBadge: boolean;
  solutionSpacePx: number;
}

// ---------- Kakao Auto-Send Queue ----------

export interface KakaoJob {
  id: string;
  batchId: string;
  studentId?: string;
  studentName: string;
  recipientName: string;
  documentId?: string;
  templateName: string;
  messageText: string;
  attachmentPreviewUrl?: string;
  status: "draft" | "approved" | "sending" | "sent" | "failed" | "canceled";
  scheduledAt?: string;
  sentAt?: string;
  errorMessage?: string;
  createdAt: string;
}

// ---------- AI Copilot, Tool Calls & Permission / Undo System ----------

export type PermissionTier = 1 | 2 | 3;

export type MemoCategory = "todo" | "handoff" | "plan";

export interface WorkspaceMemo {
  id: string;
  category: MemoCategory;
  title: string;
  content: string;
  dueDate?: string;
  done: boolean;
  pinned: boolean;
  authorName?: string;
  createdAt: string;
  updatedAt: string;
}

// ---------- Exam Paper Analytics ----------

export interface ExamUnitStat {
  unit: string;
  questionCount: number;
  points: number;
  sharePct: number;
  avgDifficulty: "하" | "중" | "상" | "킬러";
}

export interface ExamDifficultyStat {
  level: "하" | "중" | "상" | "킬러";
  count: number;
  points: number;
  sharePct: number;
}

export interface ExamQuestionMapItem {
  number: string;
  type: "객관식" | "단답형" | "서술형";
  unit: string;
  difficulty: "하" | "중" | "상" | "킬러";
  points: number;
  concept: string;
  trapNote?: string;
}

export interface ExamDnaAxis {
  label: string;
  score: number; // 0..100
  baseline: number; // 0..100 typical school benchmark
}

export interface ExamAnalysisReport {
  id: string;
  title: string;
  schoolName: string;
  grade: string;
  semester: string;
  subject: string;
  examDate: string;
  sourceFileName?: string;
  totalQuestions: number;
  totalPoints: number;
  overallDifficulty: number; // 1.0 .. 10.0
  hitRatePct?: number;
  expectedCutoffs: {
    grade1: number;
    grade2: number;
    grade3: number;
  };
  prevYearDiffNote: string;
  headline: string;
  keyFindings: string[];
  strategyTips: string[];
  questionTypes: {
    objectiveCount: number;
    objectivePoints: number;
    shortAnswerCount: number;
    shortAnswerPoints: number;
    essayCount: number;
    essayPoints: number;
  };
  unitBreakdown: ExamUnitStat[];
  difficultyBreakdown: ExamDifficultyStat[];
  dnaAxes: ExamDnaAxis[];
  questionMap: ExamQuestionMapItem[];
  modelUsed?: string;
  createdAt: string;
}

export type AiActionPayload =
  | { type: "add_class"; name: string; scheduleDays?: number[] }
  | { type: "delete_class"; classId?: string; name: string }
  | {
      type: "add_student";
      className: string;
      name: string;
      grade: string;
      schoolName?: string;
      parentKakaoName?: string;
    }
  | {
      type: "update_student";
      targetName: string;
      newName?: string;
      newGrade?: string;
      parentKakaoName?: string;
      aiMemo?: string;
    }
  | { type: "delete_student"; name: string }
  | {
      type: "upsert_daily";
      date?: string;
      className?: string;
      studentName: string; // or "전체"
      attendance?: AttendanceStatus;
      homework?: HomeworkStatus;
      totalWrong?: number;
      correctedCount?: number;
      wrongCompleted?: boolean;
      wrongUnits?: string[];
      examName?: string;
      examScore?: number;
      examMaxScore?: number;
      bookTitle?: string;
      progressScope?: string;
      nextHomework?: string;
      completedPage?: number;
      totalPages?: number;
      textbooks?: Array<{
        id?: string;
        title: string;
        role?: string;
        progressScope?: string;
        nextHomework?: string;
        completedPage?: number;
        totalPages?: number;
      }>;
      memo?: string;
      attitude?: AttitudeStatus;
      vocabStatus?: VocabStatus;
      customBlockValues?: Record<string, string | number | boolean>;
    }
  | {
      type: "patch_template_dsl";
      templateId?: string;
      patch: {
        name?: string;
        badgeText?: string;
        titleTemplate?: string;
        subtitleTemplate?: string;
        footerText?: string;
        primaryColor?: string;
        accentColor?: string;
        backgroundColor?: string;
        backgroundGradient?: string;
        toggleSectionId?: string;
        removeSectionId?: string;
        upsertSection?: TemplateSection;
        insertPosition?: "top" | "bottom";
        moveSection?: { sectionId: string; direction: "up" | "down" };
        updateLayer?: { layerId: string; content?: string; color?: string; fontSize?: number };
        addCustomField?: CustomFieldSpec;
      };
    }
  | {
      type: "create_template";
      template: UniversalTemplate;
    }
  | {
      type: "update_document_fields";
      studentName?: string;
      customValues?: Record<string, string | number | boolean | string[]>;
      aiFeedback?: string;
    }
  | {
      type: "generate_problems";
      problems: Omit<MathProblemItem, "id" | "createdAt">[];
    }
  | {
      type: "edit_problem";
      problemIndex?: number;
      problemId?: string;
      patch: Partial<Pick<MathProblemItem, "title" | "question" | "boxContent" | "choices" | "answer" | "solution" | "difficulty" | "figureSvg">>;
    }
  | {
      type: "patch_exam_style";
      style: Partial<ExamPaperStyle>;
    }
  | {
      type: "prepare_kakao_batch";
      targetClassName?: string;
      targetStudentNames?: string[];
      templateId?: string;
      messageTemplate: string;
    }
  | {
      type: "request_kakao_dispatch";
      jobIds?: string[];
    }
  | {
      type: "add_memo";
      category: MemoCategory;
      title: string;
      content?: string;
      dueDate?: string;
      pinned?: boolean;
    }
  | {
      type: "toggle_memo";
      memoId?: string;
      titleKeyword?: string;
      done?: boolean;
    }
  | {
      type: "bulk_import_roster";
      students: Array<{
        className: string;
        name: string;
        grade?: string;
        schoolName?: string;
        parentKakaoName?: string;
        parentPhone?: string;
        aiMemo?: string;
      }>;
    }
  | {
      type: "update_academy_blocks";
      presetId?: Exclude<AcademyPresetId, "custom">;
      enableBlocks?: BuiltInBlockId[];
      disableBlocks?: BuiltInBlockId[];
      reportHideBlocks?: BuiltInBlockId[];
      reportShowBlocks?: BuiltInBlockId[];
      addCustomBlock?: {
        label: string;
        type?: "text" | "number" | "check";
        unit?: string;
        showInReport?: boolean;
      };
    };

export interface AiActionLogEntry {
  id: string;
  toolName: string;
  tier: PermissionTier;
  status: "pending_approval" | "applied" | "reverted" | "rejected";
  summary: string;
  action: AiActionPayload;
  createdAt: string;
}

export interface CopilotMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  modelUsed?: string;
  attachments?: Array<{ name: string; mimeType: string }>;
  actionLogs?: AiActionLogEntry[];
  createdAt: string;
}

export interface ChatThread {
  id: string;
  title: string;
  pinned: boolean;
  messageCount: number;
  lastMessageAt: string;
  createdAt: string;
  updatedAt: string;
}

export interface AcademySettings {
  academyName: string;
  directorName: string;
  contactPhone: string;
  accentColorId?: AccentPresetId;
  blockConfig?: AcademyBlockConfig;
  aiPersonaPrompt: string;
  autonomyMode: "conservative" | "standard" | "autonomous";
  alwaysApproveActions?: boolean;
  reasoningModel: string;
  fastModel: string;
  visualModel: string;
  kakaoBridgeMode: "queue_pull" | "local_push";
  kakaoBridgeConnected: boolean;
  kakaoDeviceToken: string;
  aiPointsBalance: number;
}

export interface CustomAcademyApp {
  id: string;
  title: string;
  description: string;
  category: "classroom" | "schedule" | "student" | "utility";
  htmlCode: string;
  appState?: Record<string, unknown>;
  promptHistory?: string[];
  previousHtmlCode?: string;
  isPreset?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface UnideskState {
  classes: AcademyClass[];
  students: StudentRecord[];
  dailyRecords: DailyLearningRecord[];
  templates: UniversalTemplate[];
  documents: DocumentInstance[];
  problems: MathProblemItem[];
  savedExamPapers?: SavedExamPaper[];
  examPaperStyle: ExamPaperStyle;
  kakaoJobs: KakaoJob[];
  memos: WorkspaceMemo[];
  examAnalyses?: ExamAnalysisReport[];
  customApps?: CustomAcademyApp[];
  actionLogs: AiActionLogEntry[];
  copilotMessages: CopilotMessage[];
  settings: AcademySettings;
}
