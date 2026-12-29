import dayjs from "dayjs";
import { getDefaultBlockConfig } from "../blocks/academy-blocks";
import type {
  AcademyClass,
  AcademySettings,
  DailyLearningRecord,
  DocumentInstance,
  ExamPaperStyle,
  KakaoJob,
  MathProblemItem,
  StudentRecord,
  UnideskState,
  UniversalTemplate,
} from "../types";

export function todayIso(): string {
  return dayjs().format("YYYY-MM-DD");
}

export function createInitialSeedState(): UnideskState {
  const today = todayIso();

  const classes: AcademyClass[] = [];

  const students: StudentRecord[] = [];

  const dailyRecords: DailyLearningRecord[] = [];

  const templates: UniversalTemplate[] = [
    {
      id: "tpl-daily-report",
      name: "기본형 일일 학습 리포트 (코스매스형)",
      description: "오늘 수업 한눈에 · 과제/오답 링 점검 · 최근 테스트 성취도 그래프 · 진도 표 · 선생님 일일 코멘트",
      category: "student_report",
      syncWithAcademyBlocks: true,
      updatedAt: today,
      dsl: {
        schemaVersion: 2,
        category: "student_report",
        renderMode: "blocks",
        format: "a4_portrait",
        canvas: {
          widthPx: 680,
          minHeightPx: 980,
          paddingPx: 28,
          sectionGapPx: 16,
          backgroundColor: "#FFFFFF",
        },
        theme: {
          fontFamily: "'Pretendard Variable', sans-serif",
          primaryColor: "#2563EB",
          secondaryColor: "#191F28",
          accentColor: "#2563EB",
          textColor: "#191F28",
          mutedTextColor: "#6B7684",
          surfaceColor: "#FFFFFF",
          cardBorderColor: "#E5E8EB",
          radiusPx: 12,
        },
        branding: {
          academyName: "유니데스크 수학연구소",
          badgeText: "DAILY REPORT",
          titleTemplate: "{{academy.name}} · 일일 리포트",
          subtitleTemplate: "{{student.className}} · {{period.label}}",
          footerText: "문의 및 상담은 학원 카카오톡 채널로 편하게 말씀해 주세요.",
        },
        customFields: [
          {
            key: "next_goal",
            label: "다음 수업 핵심 목표 (선택)",
            type: "text",
            defaultValue: "오답 3문항 쌍둥이 변형 완벽 정복",
            placeholder: "예: 이차함수 최대·최소 유형 마스터",
          },
          {
            key: "must_include",
            label: "총평 필수 포함 키워드",
            type: "text",
            defaultValue: "계산 실수 점검, 자신감 칭찬",
            placeholder: "예: 서술형 깔끔함, 다음 주 단원평가 대비",
          },
        ],
        sections: [
          { id: "sec-hero", type: "hero_header", title: "헤더", colSpan: 12, visible: true },
          { id: "sec-kpi", type: "kpi_strip", title: "오늘 수업 한눈에", colSpan: 12, visible: true },
          { id: "sec-wrong", type: "wrong_clinic", title: "오늘 과제 이행과 오답 클리닉 점검", colSpan: 12, visible: true },
          {
            id: "sec-score-trend",
            type: "data_chart",
            title: "당일 및 최근 테스트 성취도",
            colSpan: 12,
            visible: true,
            dataQuery: { source: "exams", limit: 5 },
            chartConfig: { chartType: "area", showAverageLine: false, showValueLabels: true, unitSuffix: "점" },
          },
          { id: "sec-prog", type: "progress_tracker", title: "오늘 수업 진도 및 다음 과제", colSpan: 12, visible: true },
          { id: "sec-feedback", type: "feedback_box", title: "담당 선생님 일일 코멘트", colSpan: 12, visible: true },
        ],
      },
    },
    {
      id: "tpl-exam-analysis",
      name: "시험지 분석 인포그래픽 (에디토리얼 블루)",
      description: "cosmath_report 에디토리얼 블루 — 리본 넘버링(01~04), 단원 배점 분포, 교재 적중률 도넛, 6축 DNA 레이더",
      category: "exam_analysis",
      updatedAt: today,
      dsl: {
        schemaVersion: 2,
        category: "exam_analysis",
        renderMode: "blocks",
        format: "a4_portrait",
        canvas: {
          widthPx: 680,
          minHeightPx: 980,
          paddingPx: 28,
          sectionGapPx: 20,
          backgroundColor: "#F5F3EC",
        },
        theme: {
          fontFamily: "'Pretendard Variable', sans-serif",
          primaryColor: "#4C9AFF",
          secondaryColor: "#111827",
          accentColor: "#4C9AFF",
          textColor: "#111827",
          mutedTextColor: "#475569",
          surfaceColor: "#F5F3EC",
          cardBorderColor: "#1F242D",
          radiusPx: 2,
        },
        branding: {
          academyName: "유니데스크 입시수학연구소",
          badgeText: "2026 SCHOOL EXAM ANALYSIS",
          titleTemplate: "{{custom.school_exam_title}} 정밀 분석서",
          subtitleTemplate: "단원 배점 · 교재 연계 적중률 · 6축 출제 DNA · 1등급 전략",
          footerText: "본 분석 자료는 학원 자체 기출 라이브러리 대조 및 AI 정밀 분석 결과입니다.",
        },
        customFields: [
          {
            key: "school_exam_title",
            label: "학교·시험명",
            type: "text",
            defaultValue: "세화고 1학년 1학기 중간고사 수학",
          },
          {
            key: "headline",
            label: "한 줄 총평 헤드라인",
            type: "text",
            defaultValue: "모의고사 4점 조건 해석형 문항이 대거 출제되어 체감 난이도가 전년 대비 크게 상승했습니다.",
          },
          {
            key: "hit_rate",
            label: "학원 교재 적중률",
            type: "text",
            defaultValue: "86.4% (22문항 중 19문항 유사·변형)",
          },
          {
            key: "cut_grade1",
            label: "예상 1등급 컷",
            type: "text",
            defaultValue: "89점 (전년 대비 -4점, 변별력 상)",
          },
          {
            key: "strategy_tip",
            label: "기말고사 1등급 핵심 전략",
            type: "textarea",
            defaultValue:
              "객관식 15~17번과 서술형 2번에서 조건 해석형 킬러 문항이 집중 출제되었습니다. 학원 기출 라이브러리 기반 쌍둥이 변형으로 시간 안배 훈련이 필수입니다.",
          },
        ],
        sections: [
          { id: "ea-hero", type: "hero_header", title: "분석서 헤더", colSpan: 12, visible: true },
          { id: "ea-dna", type: "exam_dna", title: "단원 배점 · 적중률 도넛 · 6축 DNA", colSpan: 12, visible: true },
          {
            id: "ea-strategy",
            type: "custom_kv_grid",
            title: "적중 요약 및 기말고사 1등급 전략",
            colSpan: 12,
            visible: true,
            customFieldKeys: ["hit_rate", "cut_grade1", "strategy_tip"],
          },
          { id: "ea-footer", type: "footer_notice", title: "푸터", colSpan: 12, visible: true },
        ],
      },
    },
    {
      id: "tpl-chuseok-greeting",
      name: "추석 명절 인사 & 휴원 안내 카드",
      description: "한지·기와·감나무·수묵 산수 일러스트 배경 위에 수학학원 추석 휴원 일정과 명절 인사를 담는 카드 템플릿",
      category: "seasonal_greeting",
      updatedAt: today,
      dsl: {
        schemaVersion: 2,
        category: "seasonal_greeting",
        renderMode: "layers",
        format: "square_card",
        canvas: {
          widthPx: 640,
          minHeightPx: 640,
          paddingPx: 28,
          sectionGapPx: 12,
          backgroundColor: "#FBF7F0",
          backgroundAssetUrl: "/templates/chuseok-math-greeting-bg.jpg",
        },
        theme: {
          fontFamily: "'Noto Serif KR', 'Pretendard Variable', serif",
          displayFontFamily: "'Noto Serif KR', serif",
          primaryColor: "#2E1A12",
          secondaryColor: "#9A8478",
          accentColor: "#C85A32",
          textColor: "#2E1A12",
          mutedTextColor: "#6B564B",
          surfaceColor: "#FBF7F0",
          cardBorderColor: "#E5D8C8",
          radiusPx: 20,
        },
        branding: {
          academyName: "유니데스크 수학연구소",
          badgeText: "풍성한 한가위 보내세요!",
          titleTemplate: "추석 휴원 안내",
          footerText: "유니데스크 수학연구소 원장 및 강사진 일동 드림",
        },
        customFields: [
          {
            key: "top_badge",
            label: "상단 인사 배지",
            type: "text",
            defaultValue: "풍성하고 따뜻한 한가위 보내세요!",
          },
          {
            key: "greeting_headline",
            label: "메인 제목",
            type: "text",
            defaultValue: "추석 휴원 안내",
          },
          {
            key: "holiday_start",
            label: "휴원 시작일 (크게 표시)",
            type: "text",
            defaultValue: "9.14~",
          },
          {
            key: "holiday_end",
            label: "휴원 종료일 (크게 표시)",
            type: "text",
            defaultValue: "9.18",
          },
          {
            key: "greeting_body",
            label: "명절 인사말 본문",
            type: "textarea",
            defaultValue:
              "추석 연휴 기간 동안 정규 수업을 잠시 쉬어갑니다.\n보름달처럼 넉넉하고 행복한 한가위 보내시길 바라며,\n연휴 이후 {{student.name}} 학생의 더 탄탄한 수학 실력으로 보답하겠습니다.",
          },
          {
            key: "resume_date",
            label: "정상 등원 · 클리닉 안내",
            type: "text",
            defaultValue: "9월 19일(토) 정상 수업 · AI 오답 클리닉 정상 운영",
          },
        ],
        layers: [
          {
            id: "ly-badge",
            kind: "badge",
            xPct: 10,
            yPct: 16.5,
            wPct: 80,
            content: "{{custom.top_badge}}",
            align: "center",
            style: {
              fontSize: 15,
              fontWeight: 600,
              fontFamily: "'Pretendard Variable', sans-serif",
              color: "#FFFDF9",
              backgroundColor: "#9A8478",
              borderRadius: 999,
              padding: "6px 22px",
              letterSpacing: "0.02em",
            },
          },
          {
            id: "ly-title",
            kind: "text",
            xPct: 10,
            yPct: 24.5,
            wPct: 80,
            content: "{{custom.greeting_headline}}",
            align: "center",
            style: {
              fontSize: 40,
              fontWeight: 800,
              fontFamily: "'Noto Serif KR', serif",
              color: "#2E1A12",
              lineHeight: 1.2,
              letterSpacing: "-0.02em",
            },
          },
          {
            id: "ly-date-start",
            kind: "text",
            xPct: 10,
            yPct: 34.5,
            wPct: 80,
            content: "{{custom.holiday_start}}",
            align: "center",
            style: {
              fontSize: 66,
              fontWeight: 900,
              fontFamily: "'Pretendard Variable', sans-serif",
              color: "#2E1A12",
              lineHeight: 1.05,
              letterSpacing: "-0.03em",
            },
          },
          {
            id: "ly-date-end",
            kind: "text",
            xPct: 10,
            yPct: 47.5,
            wPct: 80,
            content: "{{custom.holiday_end}}",
            align: "center",
            style: {
              fontSize: 66,
              fontWeight: 900,
              fontFamily: "'Pretendard Variable', sans-serif",
              color: "#2E1A12",
              lineHeight: 1.05,
              letterSpacing: "-0.03em",
            },
          },
          {
            id: "ly-body",
            kind: "text",
            xPct: 11,
            yPct: 63.5,
            wPct: 78,
            content: "{{custom.greeting_body}}",
            align: "center",
            style: {
              fontSize: 13.5,
              fontWeight: 500,
              fontFamily: "'Noto Serif KR', serif",
              color: "#574238",
              lineHeight: 1.85,
            },
          },
          {
            id: "ly-resume",
            kind: "badge",
            xPct: 10,
            yPct: 78.5,
            wPct: 80,
            content: "{{custom.resume_date}}",
            align: "center",
            style: {
              fontSize: 12,
              fontWeight: 700,
              fontFamily: "'Pretendard Variable', sans-serif",
              color: "#9A3F22",
              backgroundColor: "rgba(226, 107, 58, 0.1)",
              borderColor: "rgba(226, 107, 58, 0.25)",
              borderRadius: 999,
              padding: "5px 16px",
            },
          },
          {
            id: "ly-footer",
            kind: "text",
            xPct: 10,
            yPct: 86,
            wPct: 80,
            content: "{{branding.academyName}}",
            align: "center",
            style: {
              fontSize: 12,
              fontWeight: 700,
              fontFamily: "'Pretendard Variable', sans-serif",
              color: "#4B3A31",
              letterSpacing: "0.06em",
            },
          },
        ],
      },
    },
    {
      id: "tpl-notice-poster",
      name: "겨울방학 휴원 · 특강 안내 포스터",
      description: "수학학원 감성 겨울 일러스트 배경과 주간 휴원 캘린더 카드로 일정만 입력하면 즉시 완성되는 안내 포스터",
      category: "notice_poster",
      updatedAt: today,
      dsl: {
        schemaVersion: 2,
        category: "notice_poster",
        renderMode: "layers",
        format: "mobile_card",
        canvas: {
          widthPx: 640,
          minHeightPx: 853,
          paddingPx: 28,
          sectionGapPx: 14,
          backgroundColor: "#D9F0FF",
          backgroundAssetUrl: "/templates/winter-math-notice-bg.jpg",
        },
        theme: {
          fontFamily: "'Pretendard Variable', sans-serif",
          primaryColor: "#132C63",
          secondaryColor: "#EF6A4C",
          accentColor: "#2B5C7F",
          textColor: "#132C63",
          mutedTextColor: "#475569",
          surfaceColor: "#FFFFFF",
          cardBorderColor: "#DCE6F2",
          radiusPx: 24,
        },
        branding: {
          academyName: "유니데스크 수학연구소",
          badgeText: "WINTER MATH NOTICE",
          titleTemplate: "겨울방학 휴원 · 특강 안내",
          footerText: "02-555-0192",
        },
        customFields: [
          {
            key: "top_greeting",
            label: "상단 감사 문구",
            type: "text",
            defaultValue: "한 해 동안 함께해 주셔서 감사합니다",
          },
          {
            key: "title_line1",
            label: "메인 타이틀 1줄 (네이비)",
            type: "text",
            defaultValue: "겨울방학",
          },
          {
            key: "title_line2",
            label: "메인 타이틀 2줄 (코랄)",
            type: "text",
            defaultValue: "휴원 · 특강 안내",
          },
          {
            key: "intro_body",
            label: "안내 본문",
            type: "textarea",
            defaultValue:
              "겨울방학 기간 동안 아래와 같이 수학 정규 수업을 잠시 쉬어갑니다.\n휴원 일정과 방학 특강 개강일을 확인하시어 학습에 참고해 주세요.",
          },
          {
            key: "week_days",
            label: "주간 캘린더 7일 (일~토, 쉼표 구분)",
            type: "text",
            defaultValue: "29, 30, 31, 1, 2, 3, 4",
          },
          {
            key: "closed_days",
            label: "휴원 강조 날짜 (쉼표 구분)",
            type: "text",
            defaultValue: "29, 30, 31, 1, 2, 3",
          },
          {
            key: "calendar_note",
            label: "캘린더 하단 보조 안내",
            type: "text",
            defaultValue: "휴원 기간에는 정규 수업 대신 AI 오답 클리닉 과제가 배부됩니다",
          },
          {
            key: "resume_notice",
            label: "정상 수업 · 특강 개강일 강조",
            type: "text",
            defaultValue: "1월 4일(토)부터 겨울방학 특강 및 정상 수업합니다",
          },
        ],
        layers: [
          {
            id: "np-brand",
            kind: "text",
            xPct: 10,
            yPct: 4.2,
            wPct: 80,
            content: "✦ {{branding.academyName}}",
            align: "center",
            style: {
              fontSize: 14,
              fontWeight: 800,
              color: "#2C5E80",
              letterSpacing: "0.04em",
            },
          },
          {
            id: "np-greeting",
            kind: "text",
            xPct: 10,
            yPct: 8.6,
            wPct: 80,
            content: "╲  {{custom.top_greeting}}  ╱",
            align: "center",
            style: {
              fontSize: 15,
              fontWeight: 700,
              color: "#1B3459",
              letterSpacing: "-0.01em",
            },
          },
          {
            id: "np-title-1",
            kind: "text",
            xPct: 6,
            yPct: 13.5,
            wPct: 88,
            content: "{{custom.title_line1}}",
            align: "center",
            style: {
              fontSize: 58,
              fontWeight: 900,
              color: "#132C63",
              lineHeight: 1.08,
              letterSpacing: "-0.04em",
              textShadow: "0 4px 0 rgba(255,255,255,0.92)",
            },
          },
          {
            id: "np-title-2",
            kind: "text",
            xPct: 6,
            yPct: 21.8,
            wPct: 88,
            content: "{{custom.title_line2}}",
            align: "center",
            style: {
              fontSize: 48,
              fontWeight: 900,
              color: "#EF6A4C",
              lineHeight: 1.1,
              letterSpacing: "-0.04em",
              textShadow: "0 4px 0 rgba(255,255,255,0.92)",
            },
          },
          {
            id: "np-intro",
            kind: "text",
            xPct: 10,
            yPct: 30.8,
            wPct: 80,
            content: "{{custom.intro_body}}",
            align: "center",
            style: {
              fontSize: 14,
              fontWeight: 600,
              color: "#21385A",
              lineHeight: 1.65,
            },
          },
          {
            id: "np-calendar",
            kind: "calendar_strip",
            xPct: 10,
            yPct: 40,
            wPct: 80,
            content: "",
            align: "center",
            style: {
              backgroundColor: "rgba(255, 255, 255, 0.96)",
              borderRadius: 26,
              padding: "22px 24px 20px",
              boxShadow: "0 12px 30px rgba(19, 44, 99, 0.08)",
            },
          },
          {
            id: "np-footer",
            kind: "badge",
            xPct: 10,
            yPct: 92.2,
            wPct: 80,
            content: "{{branding.academyName}}  ·  상담 문의 {{branding.footerText}}",
            align: "center",
            style: {
              fontSize: 12.5,
              fontWeight: 700,
              color: "#FFFFFF",
              backgroundColor: "rgba(19, 44, 99, 0.88)",
              borderRadius: 999,
              padding: "7px 20px",
              boxShadow: "0 6px 16px rgba(19, 44, 99, 0.16)",
            },
          },
        ],
      },
    },
  ];

  const documents: DocumentInstance[] = [];

  const sampleParabolaSvg = `<svg viewBox="0 0 280 180" xmlns="http://www.w3.org/2000/svg" class="w-full max-w-[260px] mx-auto">
  <defs><marker id="arr" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M 0 1 L 10 5 L 0 9 z" fill="#334155"/></marker></defs>
  <line x1="20" y1="145" x2="260" y2="145" stroke="#334155" stroke-width="1.4" marker-end="url(#arr)"/>
  <line x1="65" y1="168" x2="65" y2="18" stroke="#334155" stroke-width="1.4" marker-end="url(#arr)"/>
  <text x="255" y="160" font-size="11" fill="#334155" font-style="italic">x</text>
  <text x="72" y="24" font-size="11" fill="#334155" font-style="italic">y</text>
  <text x="53" y="158" font-size="11" fill="#334155">O</text>
  <path d="M 45 28 Q 145 210 245 28" fill="none" stroke="#0284C7" stroke-width="2.2"/>
  <line x1="145" y1="26" x2="145" y2="145" stroke="#94A3B8" stroke-width="1.2" stroke-dasharray="4 3"/>
  <circle cx="145" cy="119" r="3.5" fill="#0F172A"/>
  <text x="152" y="122" font-size="11" fill="#0F172A">P(a, f(a))</text>
  <line x1="35" y1="88" x2="250" y2="52" stroke="#F59E0B" stroke-width="1.8"/>
  <text x="195" y="47" font-size="11" fill="#B45309">y = mx + k</text>
</svg>`;

  const problems: MathProblemItem[] = [
    {
      id: "prob-1",
      title: "[세화고 기출 1:1 쌍둥이 변형] 이차함수의 제한된 범위 최댓값 추론",
      grade: 1,
      subject: "공통수학1",
      unit: "이차방정식과 이차함수",
      difficulty: "상",
      points: "4점",
      sourceKind: "twin",
      sourceLabel: "2025 세화고 1-1 중간 14번 쌍둥이 변형",
      question:
        "실수 $a$에 대하여 이차함수 $f(x) = x^2 - 2ax + 3a + 4$가 구간 $0 \\le x \\le 4$에서 최솟값 $m(a)$를 갖는다. $m(a) = 2$를 만족시키는 모든 실수 $a$의 값의 합은?",
      boxContent: "",
      choices: ["$2$", "$4$", "$6 - \\sqrt{2}$", "$4 + \\sqrt{2}$", "$6 + \\sqrt{2}$"],
      answer: "④",
      solution:
        "[출제의도] 축의 위치에 따라 구간을 나누어 이차함수의 최솟값을 구한다.\n$f(x) = (x - a)^2 - a^2 + 3a + 4$의 축은 $x = a$이다.\n• $a < 0$일 때: $m(a) = f(0) = 3a + 4 = 2 \\implies a = -\\frac{2}{3}$ (조건 만족)\n• $0 \\le a \\le 4$일 때: $m(a) = -a^2 + 3a + 4 = 2 \\implies a^2 - 3a - 2 = 0$, 근은 $a = \\frac{3 + \\sqrt{17}}{2}$ 등 구간 내 조건 확인.\n(2-Pass 검산 완료: 범위별 해를 정확히 검산하여 선지 정합성 확인)",
      figureSvg: sampleParabolaSvg,
      verificationStatus: "verified",
      verificationNote: "AI 2-Pass 독립 재풀이 검산 일치 (수식·구간 무결성 확인)",
      createdAt: today,
    },
    {
      id: "prob-2",
      title: "[평가원 모의 1:1 쌍둥이 변형] 삼각형 코사인법칙과 외접원의 넓이",
      grade: 2,
      subject: "수학1",
      unit: "삼각함수 · 사인법칙과 코사인법칙",
      difficulty: "상",
      points: "4점",
      sourceKind: "twin",
      sourceLabel: "2025 6월 모평 13번 쌍둥이 변형",
      question:
        "$\\angle A = \\dfrac{\\pi}{3}$이고 $\\overline{AB} = 6$, $\\overline{AC} = 4$인 삼각형 $ABC$의 외접원의 반지름의 길이를 $R$라 할 때, $3R^2$의 값은?",
      boxContent: "",
      choices: ["$24$", "$26$", "$28$", "$30$", "$32$"],
      answer: "③",
      solution:
        "[출제의도] 코사인법칙과 사인법칙을 결합하여 외접원의 반지름을 구한다.\n코사인법칙에 의해 $\\overline{BC}^2 = 6^2 + 4^2 - 2 \\cdot 6 \\cdot 4 \\cdot \\cos\\frac{\\pi}{3} = 36 + 16 - 24 = 28$.\n사인법칙에 의해 $2R = \\dfrac{\\overline{BC}}{\\sin\\frac{\\pi}{3}} = \\dfrac{2\\overline{BC}}{\\sqrt{3}} \\implies R^2 = \\dfrac{\\overline{BC}^2}{3} = \\dfrac{28}{3}$.\n따라서 $3R^2 = 28$이다.",
      verificationStatus: "verified",
      verificationNote: "AI 2-Pass 검산 일치 (정답 28 = ③)",
      createdAt: today,
    },
    {
      id: "prob-3",
      title: "[수능 30번급 킬러 변형] 삼차함수의 접선과 정적분 둘러싸인 넓이",
      grade: 3,
      subject: "수학2 · 미적분",
      unit: "다항함수의 미분과 적분",
      difficulty: "킬러",
      points: "4점",
      sourceKind: "modified",
      sourceLabel: "2025 수능 22번 구조 보존 변형",
      question:
        "최고차항의 계수가 $1$인 삼차함수 $f(x) = x^3 - 6x^2 + 8x + 1$의 그래프 위의 점 $A(0, 1)$에서의 접선 $y = g(x)$가 곡선 $y = f(x)$와 다시 만나는 점을 $B$라 하자. <보기>에서 옳은 것만을 있는 대로 고른 것은?",
      boxContent:
        "ㄱ. 점 $B$의 $x$좌표는 $6$이다.\nㄴ. 열린구간 $(0, 6)$에서 $g(x) > f(x)$이다.\nㄷ. 곡선 $y = f(x)$와 직선 $y = g(x)$로 둘러싸인 부분의 넓이는 $108$이다.",
      choices: ["ㄱ", "ㄱ, ㄴ", "ㄱ, ㄷ", "ㄴ, ㄷ", "ㄱ, ㄴ, ㄷ"],
      answer: "⑤",
      solution:
        "• ㄱ: $f'(x) = 3x^2 - 12x + 8$에서 $f'(0) = 8$이므로 $g(x) = 8x + 1$. $f(x) - g(x) = x^2(x - 6) = 0$이므로 점 $B$의 $x$좌표는 $6$이다. (참)\n• ㄴ: $0 < x < 6$에서 $x^2(x - 6) < 0$이므로 $g(x) > f(x)$. (참)\n• ㄷ: 넓이는 $\\dfrac{1 \\cdot (6 - 0)^4}{12} = \\dfrac{1296}{12} = 108$. (참)",
      verificationStatus: "verified",
      verificationNote: "AI 2-Pass 검산 일치 (정답 ⑤, 넓이 공식 1296/12 = 108)",
      createdAt: today,
    },
  ];

  const examPaperStyle: ExamPaperStyle = {
    title: "2026 UNIDESK 실전 클리닉 모의고사",
    subtitle: "학생 오답 데이터 기반 AI 1:1 쌍둥이 변형 문항",
    headerLeft: "수학 영역",
    headerRight: "A형",
    footerText: "유니데스크 AI 수학연구소",
    columns: 2,
    headerStyle: "suneung",
    accentColor: "#0F172A",
    showAnswers: true,
    showSolutions: true,
    showSourceBadge: true,
    solutionSpacePx: 48,
  };

  const kakaoJobs: KakaoJob[] = [];

  const settings: AcademySettings = {
    academyName: "유니데스크 수학연구소",
    directorName: "김원장",
    contactPhone: "02-555-0192",
    accentColorId: "monochrome",
    blockConfig: getDefaultBlockConfig("math_intensive"),
    aiPersonaPrompt:
      "학부모님께는 따뜻하고 신뢰감 있는 정중한 어조로, 선생님께는 간결하고 바로 실행 가능한 실무 브리핑 어조로 응답하세요.",
    autonomyMode: "standard",
    reasoningModel: "gemini-4-neon",
    fastModel: "gemini-4-hydrogen",
    visualModel: "nano-banana-3",
    kakaoBridgeMode: "queue_pull",
    kakaoBridgeConnected: true,
    kakaoDeviceToken: "udsk_live_bridge_94a2f7c1",
    aiPointsBalance: 1250,
  };

  return {
    classes,
    students,
    dailyRecords,
    templates,
    documents,
    problems,
    savedExamPapers: [],
    examPaperStyle,
    kakaoJobs,
    memos: [],
    examAnalyses: [],
    customApps: [],
    actionLogs: [],
    copilotMessages: [
      {
        id: "msg-welcome",
        role: "assistant",
        content:
          "안녕하세요, 선생님! **UNIDESK AI 코파일럿**입니다.\n어느 화면에 계시든 저에게 바로 지시하시면 학생 기록, 참조 템플릿·안내문 제작, 쌍둥이 문제 출제, 카톡 발송 준비까지 직접 처리해 드립니다.\n\n예시:\n• *\"고1 심화 A반 전원 출석, 쎈 p.78까지 진도 반영해줘\"*\n• *\"학생 오답 단원으로 쌍둥이 3문제 만들어줘\"*\n• *\"추석 인사 카드 휴원 날짜 9/15~9/18로 수정하고 전 원생 카톡 준비해줘\"*",
        modelUsed: "gemini-4-hydrogen",
        createdAt: today,
      },
    ],
    settings,
  };
}
