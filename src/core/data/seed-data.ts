import dayjs from "dayjs";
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

function dayOfWeek1to7(): number {
  const d = dayjs().day();
  return d === 0 ? 7 : d;
}

export function createInitialSeedState(): UnideskState {
  const today = todayIso();
  const todayDow = dayOfWeek1to7();

  const classes: AcademyClass[] = [
    {
      id: "cls-1",
      name: "고1 심화 A반",
      scheduleDays: Array.from(new Set([1, 3, 5, todayDow])),
      notes: "공통수학1 심화 + 주간 테스트 매주 금요일",
      defaultTemplateId: "tpl-daily-report",
    },
    {
      id: "cls-2",
      name: "고2 수1·수2 내신반",
      scheduleDays: Array.from(new Set([2, 4, 6, todayDow])),
      notes: "중간고사 대비 기출 변형 집중",
      defaultTemplateId: "tpl-daily-report",
    },
    {
      id: "cls-3",
      name: "고3 수능 미적분반",
      scheduleDays: [1, 3, 5],
      notes: "평가원 4점 준킬러·킬러 집중 트레이닝",
      defaultTemplateId: "tpl-exam-analysis",
    },
  ];

  const students: StudentRecord[] = [];

  const dailyRecords: DailyLearningRecord[] = [];

  const templates: UniversalTemplate[] = [
    {
      id: "tpl-daily-report",
      name: "기본형 일일 학습 리포트 (코스매스형)",
      description: "오늘 수업 한눈에 · 과제/오답 링 점검 · 최근 테스트 성취도 그래프 · 진도 표 · 선생님 일일 코멘트",
      category: "student_report",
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
      description: "보름달 일러스트 무드 배경 위에 학부모님 성함·휴원 일정·인사말을 자유롭게 편집하는 카드 템플릿",
      category: "seasonal_greeting",
      updatedAt: today,
      dsl: {
        schemaVersion: 2,
        category: "seasonal_greeting",
        renderMode: "layers",
        format: "square_card",
        canvas: {
          widthPx: 640,
          minHeightPx: 680,
          paddingPx: 32,
          sectionGapPx: 12,
          backgroundColor: "#1B2142",
          backgroundGradient:
            "radial-gradient(circle at 78% 18%, rgba(253, 224, 71, 0.42) 0%, rgba(251, 191, 36, 0.14) 22%, transparent 45%), linear-gradient(165deg, #161C3A 0%, #232C5C 55%, #1E1B4B 100%)",
        },
        theme: {
          fontFamily: "'Noto Serif KR', serif",
          displayFontFamily: "'Noto Serif KR', serif",
          primaryColor: "#FDE68A",
          secondaryColor: "#FBBF24",
          accentColor: "#FEF08A",
          textColor: "#FFFBEB",
          mutedTextColor: "#CBD5E1",
          surfaceColor: "rgba(255, 255, 255, 0.08)",
          cardBorderColor: "rgba(253, 230, 138, 0.3)",
          radiusPx: 20,
        },
        branding: {
          academyName: "유니데스크 수학연구소",
          badgeText: "HAPPY CHUSEOK",
          titleTemplate: "풍요롭고 따뜻한 한가위 보내세요",
          footerText: "유니데스크 수학연구소 원장 및 강사진 일동 드림",
        },
        customFields: [
          {
            key: "greeting_headline",
            label: "메인 인사 제목",
            type: "text",
            defaultValue: "보름달처럼 넉넉하고\n따뜻한 한가위 보내세요",
          },
          {
            key: "greeting_body",
            label: "명절 인사말 본문",
            type: "textarea",
            defaultValue:
              "언제나 학원을 믿고 아이들을 맡겨주시는 {{student.name}} 학부모님께 깊이 감사드립니다. 가족들과 웃음 가득한 연휴 보내시고, 연휴 이후 더 탄탄한 수업으로 보답하겠습니다.",
          },
          {
            key: "holiday_dates",
            label: "추석 휴원 기간",
            type: "text",
            defaultValue: "9월 14일(월) ~ 9월 18일(금) 휴원",
          },
          {
            key: "resume_date",
            label: "정상 등원일",
            type: "text",
            defaultValue: "9월 19일(토) 정상 수업 진행",
          },
        ],
        layers: [
          {
            id: "ly-badge",
            kind: "badge",
            xPct: 8,
            yPct: 8,
            wPct: 40,
            content: "✦ {{branding.badgeText}}",
            align: "left",
            style: {
              fontSize: 12,
              fontWeight: 700,
              color: "#FEF08A",
              backgroundColor: "rgba(254, 240, 138, 0.14)",
              borderColor: "rgba(254, 240, 138, 0.35)",
              borderRadius: 999,
              padding: "6px 14px",
              letterSpacing: "0.14em",
            },
          },
          {
            id: "ly-title",
            kind: "text",
            xPct: 8,
            yPct: 19,
            wPct: 84,
            content: "{{custom.greeting_headline}}",
            align: "left",
            style: {
              fontSize: 34,
              fontWeight: 700,
              fontFamily: "'Noto Serif KR', serif",
              color: "#FFFBEB",
              lineHeight: 1.38,
            },
          },
          {
            id: "ly-body",
            kind: "text",
            xPct: 8,
            yPct: 41,
            wPct: 84,
            content: "{{custom.greeting_body}}",
            align: "left",
            style: {
              fontSize: 15,
              fontWeight: 400,
              color: "#E2E8F0",
              lineHeight: 1.8,
            },
          },
          {
            id: "ly-box",
            kind: "box",
            xPct: 8,
            yPct: 67,
            wPct: 84,
            content: "📅 추석 휴원 안내\n• 휴원 기간: {{custom.holiday_dates}}\n• 정상 등원: {{custom.resume_date}}",
            align: "left",
            style: {
              fontSize: 14,
              fontWeight: 600,
              color: "#FEF3C7",
              backgroundColor: "rgba(15, 23, 42, 0.45)",
              borderColor: "rgba(253, 230, 138, 0.32)",
              borderRadius: 16,
              padding: "16px 20px",
              lineHeight: 1.75,
            },
          },
          {
            id: "ly-footer",
            kind: "text",
            xPct: 8,
            yPct: 89,
            wPct: 84,
            content: "{{branding.footerText}}",
            align: "center",
            style: {
              fontSize: 13,
              fontWeight: 600,
              color: "#FDE68A",
              letterSpacing: "0.04em",
            },
          },
        ],
      },
    },
    {
      id: "tpl-notice-poster",
      name: "겨울방학 특강 · 설명회 안내 포스터",
      description: "개강 일정·대상·혜택을 폼에 입력하면 즉시 완성되는 카톡/인스타용 안내 포스터",
      category: "notice_poster",
      updatedAt: today,
      dsl: {
        schemaVersion: 2,
        category: "notice_poster",
        renderMode: "layers",
        format: "mobile_card",
        canvas: {
          widthPx: 640,
          minHeightPx: 760,
          paddingPx: 32,
          sectionGapPx: 14,
          backgroundColor: "#FFFFFF",
          backgroundGradient:
            "radial-gradient(circle at 90% 8%, rgba(56, 189, 248, 0.22) 0%, transparent 40%), linear-gradient(180deg, #F0F9FF 0%, #FFFFFF 45%, #EEF2FF 100%)",
        },
        theme: {
          fontFamily: "'Pretendard Variable', sans-serif",
          primaryColor: "#0284C7",
          secondaryColor: "#4F46E5",
          accentColor: "#0EA5E9",
          textColor: "#0F172A",
          mutedTextColor: "#475569",
          surfaceColor: "#FFFFFF",
          cardBorderColor: "#CBD5E1",
          radiusPx: 20,
        },
        branding: {
          academyName: "유니데스크 수학연구소",
          badgeText: "WINTER INTENSIVE 2027",
          titleTemplate: "겨울방학 수학 완성 특강",
          footerText: "선착순 반별 8명 정원 · 상담 문의 02-555-0192",
        },
        customFields: [
          {
            key: "poster_title",
            label: "포스터 메인 타이틀",
            type: "text",
            defaultValue: "겨울방학 4주,\n1등급 격차를 만드는 수학 특강",
          },
          {
            key: "target_desc",
            label: "모집 대상",
            type: "text",
            defaultValue: "예비 고1 · 고2 · 고3 (레벨테스트 후 소수정예 배정)",
          },
          {
            key: "schedule_desc",
            label: "개강 및 일정",
            type: "text",
            defaultValue: "1월 4일(월) 대개강 · 주 3회 정규 + 매일 AI 오답 클리닉",
          },
          {
            key: "highlights",
            label: "특강 핵심 혜택",
            type: "textarea",
            defaultValue:
              "1. 학생별 오답 데이터 기반 1:1 쌍둥이 변형 문제 매일 배부\n2. 매 수업 직후 학부모님 카카오톡 맞춤 성장 리포트 발송\n3. 2027 개정 교육과정 내신 기출 DNA 완전 분석 교재 제공",
          },
        ],
        layers: [
          {
            id: "np-badge",
            kind: "badge",
            xPct: 7,
            yPct: 7,
            wPct: 48,
            content: "{{branding.badgeText}}",
            align: "left",
            style: {
              fontSize: 12,
              fontWeight: 800,
              color: "#0369A1",
              backgroundColor: "#E0F2FE",
              borderColor: "#BAE6FD",
              borderRadius: 999,
              padding: "6px 14px",
              letterSpacing: "0.08em",
            },
          },
          {
            id: "np-title",
            kind: "text",
            xPct: 7,
            yPct: 16,
            wPct: 86,
            content: "{{custom.poster_title}}",
            align: "left",
            style: {
              fontSize: 34,
              fontWeight: 800,
              color: "#0F172A",
              lineHeight: 1.3,
              letterSpacing: "-0.02em",
            },
          },
          {
            id: "np-meta",
            kind: "box",
            xPct: 7,
            yPct: 37,
            wPct: 86,
            content: "🎯 대상: {{custom.target_desc}}\n🗓️ 일정: {{custom.schedule_desc}}",
            align: "left",
            style: {
              fontSize: 14,
              fontWeight: 600,
              color: "#1E293B",
              backgroundColor: "#FFFFFF",
              borderColor: "#BAE6FD",
              borderRadius: 16,
              padding: "16px 20px",
              lineHeight: 1.8,
            },
          },
          {
            id: "np-highlights",
            kind: "box",
            xPct: 7,
            yPct: 57,
            wPct: 86,
            content: "✨ 특강 핵심 커리큘럼\n{{custom.highlights}}",
            align: "left",
            style: {
              fontSize: 14,
              fontWeight: 500,
              color: "#0F172A",
              backgroundColor: "#F8FAFC",
              borderColor: "#E2E8F0",
              borderRadius: 16,
              padding: "18px 20px",
              lineHeight: 1.85,
            },
          },
          {
            id: "np-footer",
            kind: "badge",
            xPct: 7,
            yPct: 87,
            wPct: 86,
            content: "{{branding.academyName}} · {{branding.footerText}}",
            align: "center",
            style: {
              fontSize: 13,
              fontWeight: 700,
              color: "#FFFFFF",
              backgroundColor: "#0F172A",
              borderRadius: 14,
              padding: "13px 16px",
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
      verificationNote: "Gemini 4 2-Pass 독립 재풀이 검산 일치 (수식·구간 무결성 확인)",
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
      verificationNote: "Gemini 4 2-Pass 검산 일치 (정답 28 = ③)",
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
      verificationNote: "Gemini 4 2-Pass 검산 일치 (정답 ⑤, 넓이 공식 1296/12 = 108)",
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
    examPaperStyle,
    kakaoJobs,
    memos: [],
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
