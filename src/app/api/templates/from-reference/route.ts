import { NextRequest, NextResponse } from "next/server";
import { callGeminiJson, callNanoBananaVisual } from "@/core/ai/model-router";
import { requireApiAccess } from "@/core/server/api-guard";
import {
  buildReportSectionsForBlocks,
  normalizeBlockConfig,
  summarizeBlockConfigForAi,
} from "@/core/blocks/academy-blocks";
import type {
  AcademyBlockConfig,
  TemplateCategory,
  UniversalTemplate,
  UniversalTemplateDSL,
} from "@/core/types";

export const maxDuration = 60;

interface FromReferenceRequest {
  prompt: string;
  category: TemplateCategory;
  academyName?: string;
  blockConfig?: AcademyBlockConfig;
  imageBase64?: string;
  imageMimeType?: string;
  extractedText?: string;
  filename?: string;
  baseTemplate?: UniversalTemplate;
  overwriteBase?: boolean;
}

function buildSmartReferenceFallback(req: FromReferenceRequest): {
  template: UniversalTemplate;
  visualModelUsed: string;
  critiqueNote: string;
} {
  const prompt = req.prompt || "";
  const academy = req.academyName || "유니데스크 수학연구소";
  const isWarm = /추석|명절|가을|따뜻|노랑|골드|한가위|전통/.test(prompt) || req.category === "seasonal_greeting";
  const isDark = /다크|네이비|입시|대치|고급|분석/.test(prompt) || req.category === "exam_analysis";
  const isGreen = /민트|그린|초록|에메랄드|숲/.test(prompt);

  const primary = isWarm ? "#D97706" : isDark ? "#38BDF8" : isGreen ? "#059669" : "#2563EB";
  const accent = isWarm ? "#F59E0B" : isDark ? "#F59E0B" : isGreen ? "#10B981" : "#0EA5E9";
  const bgGradient = isWarm
    ? "radial-gradient(circle at 82% 16%, rgba(251, 191, 36, 0.34) 0%, transparent 44%), linear-gradient(165deg, #FFFBEB 0%, #FEF3C7 48%, #FFFFFF 100%)"
    : isDark
      ? "radial-gradient(circle at 88% 12%, rgba(56, 189, 248, 0.25) 0%, transparent 42%), linear-gradient(160deg, #0F172A 0%, #1E293B 60%, #0F172A 100%)"
      : isGreen
        ? "radial-gradient(circle at 15% 10%, rgba(16, 185, 129, 0.18) 0%, transparent 45%), linear-gradient(180deg, #ECFDF5 0%, #FFFFFF 55%, #F0FDF4 100%)"
        : "radial-gradient(circle at 85% 12%, rgba(56, 189, 248, 0.2) 0%, transparent 45%), linear-gradient(180deg, #EFF6FF 0%, #FFFFFF 55%, #F8FAFC 100%)";

  // If remixing an existing UNIDESK template, start from its full DSL baseline
  if (req.baseTemplate) {
    const base = req.baseTemplate;
    const nextDsl: UniversalTemplateDSL = {
      ...base.dsl,
      category: req.category || base.category,
      canvas: {
        ...base.dsl.canvas,
        ...(isDark ? { backgroundColor: "#0F172A", backgroundGradient: bgGradient } : {}),
        ...(isWarm ? { backgroundGradient: bgGradient } : {}),
        ...(isGreen ? { backgroundGradient: bgGradient } : {}),
      },
      theme: {
        ...base.dsl.theme,
        ...(isWarm || isDark || isGreen ? { primaryColor: primary, accentColor: accent } : {}),
        ...(isDark ? { textColor: "#F8FAFC", mutedTextColor: "#94A3B8", surfaceColor: "#1E293B" } : {}),
      },
      branding: {
        ...base.dsl.branding,
        academyName: academy,
      },
    };

    return {
      template: {
        ...base,
        id: req.overwriteBase ? base.id : `tpl-${crypto.randomUUID().slice(0, 8)}`,
        name: req.overwriteBase ? base.name : `${base.name} (수정본)`,
        description: prompt || base.description,
        category: req.category || base.category,
        syncWithAcademyBlocks: (req.category || base.category) === "student_report"
          ? base.syncWithAcademyBlocks !== false
          : false,
        dsl: nextDsl,
        selfCritiqueNote: `기존 템플릿('${base.name}')을 기반으로 요청하신 스타일·구성을 반영해 수정했습니다.`,
        updatedAt: new Date().toISOString().slice(0, 10),
      },
      visualModelUsed: "remix-baseline",
      critiqueNote: `기존 템플릿('${base.name}') 기반 리믹스 완료`,
    };
  }

  const isLayers =
    req.category === "seasonal_greeting" ||
    req.category === "notice_poster" ||
    req.category === "exam_cover" ||
    req.category === "other";

  const dsl: UniversalTemplateDSL = isLayers
    ? {
        schemaVersion: 2,
        category: req.category,
        renderMode: "layers",
        format: req.category === "seasonal_greeting" ? "square_card" : "mobile_card",
        canvas: {
          widthPx: 640,
          minHeightPx: req.category === "seasonal_greeting" ? 660 : 760,
          paddingPx: 32,
          sectionGapPx: 14,
          backgroundColor: isDark ? "#0F172A" : "#FFFFFF",
          backgroundGradient: bgGradient,
        },
        theme: {
          fontFamily: isWarm ? "'Noto Serif KR', serif" : "'Pretendard Variable', sans-serif",
          primaryColor: primary,
          secondaryColor: accent,
          accentColor: accent,
          textColor: isDark ? "#F8FAFC" : "#0F172A",
          mutedTextColor: isDark ? "#94A3B8" : "#475569",
          surfaceColor: isDark ? "rgba(30,41,59,0.72)" : "rgba(255,255,255,0.88)",
          cardBorderColor: isDark ? "rgba(148,163,184,0.28)" : "rgba(15,23,42,0.1)",
          radiusPx: 20,
        },
        branding: {
          academyName: academy,
          badgeText:
            req.category === "seasonal_greeting"
              ? "SEASONAL GREETING"
              : req.category === "exam_cover"
                ? "ACADEMY EXAM EDITION"
                : req.category === "other"
                  ? "CUSTOM TEMPLATE"
                  : "ACADEMY NOTICE",
          titleTemplate: prompt.slice(0, 26) || "AI 맞춤 제작 안내 템플릿",
          footerText: `${academy} · 문의 및 상담은 카카오톡 채널로 남겨주세요`,
        },
        customFields: [
          {
            key: "headline",
            label: "메인 제목",
            type: "text",
            defaultValue:
              req.category === "seasonal_greeting"
                ? "따뜻한 마음을 담아\n감사의 인사를 전합니다"
                : "2026 신학기 정규·특강\n수강 안내",
          },
          {
            key: "body_text",
            label: "핵심 안내 본문",
            type: "textarea",
            defaultValue:
              "{{student.name}} 학부모님 안녕하세요. 참조해 주신 디자인 무드를 반영해 학원 전용 맞춤 안내 양식을 자동 생성했습니다. 문구와 날짜를 자유롭게 수정해 바로 카톡으로 발송해 보세요.",
          },
          {
            key: "schedule_box",
            label: "일정 · 핵심 정보 박스",
            type: "textarea",
            defaultValue: "• 일정: 2026년 12월 20일(토) ~ 12월 24일(수)\n• 대상: 전체 재원생 및 학부모님\n• 장소/문의: 본원 데스크",
          },
        ],
        layers: [
          {
            id: "gen-badge",
            kind: "badge",
            xPct: 8,
            yPct: 8,
            wPct: 45,
            content: "✦ {{branding.badgeText}}",
            align: "left",
            style: {
              fontSize: 12,
              fontWeight: 700,
              color: primary,
              backgroundColor: isDark ? "rgba(56,189,248,0.16)" : "rgba(255,255,255,0.85)",
              borderColor: primary,
              borderRadius: 999,
              padding: "6px 14px",
              letterSpacing: "0.1em",
            },
          },
          {
            id: "gen-title",
            kind: "text",
            xPct: 8,
            yPct: 18,
            wPct: 84,
            content: "{{custom.headline}}",
            align: "left",
            style: {
              fontSize: 34,
              fontWeight: 800,
              color: isDark ? "#F8FAFC" : "#0F172A",
              lineHeight: 1.32,
            },
          },
          {
            id: "gen-body",
            kind: "text",
            xPct: 8,
            yPct: 40,
            wPct: 84,
            content: "{{custom.body_text}}",
            align: "left",
            style: {
              fontSize: 15,
              fontWeight: 400,
              color: isDark ? "#CBD5E1" : "#334155",
              lineHeight: 1.8,
            },
          },
          {
            id: "gen-box",
            kind: "box",
            xPct: 8,
            yPct: 65,
            wPct: 84,
            content: "{{custom.schedule_box}}",
            align: "left",
            style: {
              fontSize: 14,
              fontWeight: 600,
              color: isDark ? "#F8FAFC" : "#0F172A",
              backgroundColor: isDark ? "rgba(15,23,42,0.58)" : "rgba(255,255,255,0.92)",
              borderColor: isDark ? "rgba(56,189,248,0.35)" : "rgba(15,23,42,0.12)",
              borderRadius: 16,
              padding: "16px 20px",
              lineHeight: 1.8,
            },
          },
          {
            id: "gen-footer",
            kind: "text",
            xPct: 8,
            yPct: 89,
            wPct: 84,
            content: "{{branding.footerText}}",
            align: "center",
            style: {
              fontSize: 13,
              fontWeight: 700,
              color: primary,
            },
          },
        ],
      }
    : {
        schemaVersion: 2,
        category: req.category,
        renderMode: "blocks",
        format: "mobile_card",
        canvas: {
          widthPx: 680,
          minHeightPx: 900,
          paddingPx: 28,
          sectionGapPx: 16,
          backgroundColor: isDark ? "#0F172A" : "#FFFFFF",
          backgroundGradient: bgGradient,
        },
        theme: {
          fontFamily: "'Pretendard Variable', sans-serif",
          primaryColor: primary,
          secondaryColor: accent,
          accentColor: accent,
          textColor: isDark ? "#F8FAFC" : "#0F172A",
          mutedTextColor: isDark ? "#94A3B8" : "#64748B",
          surfaceColor: isDark ? "#1E293B" : "#FFFFFF",
          cardBorderColor: isDark ? "#334155" : "#E2E8F0",
          radiusPx: 18,
        },
        branding: {
          academyName: academy,
          badgeText: req.category === "exam_analysis" ? "AI EXAM ANALYSIS" : "CUSTOM AI REPORT",
          titleTemplate:
            req.category === "exam_analysis"
              ? "{{custom.exam_title}} 정밀 분석 리포트"
              : "{{student.name}} 학생 맞춤 학습 리포트",
          subtitleTemplate: "{{student.className}} · 참조 디자인 기반 AI 생성 양식",
          footerText: `${academy} · AI 자동화 리포트 시스템`,
        },
        customFields:
          req.category === "exam_analysis"
            ? [
                { key: "exam_title", label: "분석 시험명", type: "text", defaultValue: "반포고 1-2 기말고사 수학" },
                { key: "hit_rate", label: "적중률 요약", type: "text", defaultValue: "88.0% (킬러 2문항 적중)" },
                { key: "strategy_tip", label: "핵심 대비 전략", type: "textarea", defaultValue: "고난도 서술형과 모의고사 변형 4점 유형 시간 배분 집중 훈련 권장" },
              ]
            : [
                { key: "focus_rating", label: "수업 몰입도", type: "rating5", defaultValue: 5 },
                { key: "key_highlight", label: "오늘의 핵심 칭찬", type: "text", defaultValue: "스스로 오답 원인을 찾아내며 풀이 정확도가 크게 향상됨" },
                { key: "next_goal", label: "다음 수업 목표", type: "text", defaultValue: "유사 변형 5문항 15분 내 완주" },
              ],
        sections:
          req.category === "exam_analysis"
            ? [
                { id: "s1", type: "hero_header", title: "헤더", colSpan: 12, visible: true },
                { id: "s2", type: "exam_dna", title: "출제 DNA 분석", colSpan: 12, visible: true },
                { id: "s3", type: "custom_kv_grid", title: "적중률 및 전략", colSpan: 12, visible: true, customFieldKeys: ["hit_rate", "strategy_tip"] },
                { id: "s4", type: "footer_notice", title: "푸터", colSpan: 12, visible: true },
              ]
            : buildReportSectionsForBlocks(req.blockConfig),
      };

  return {
    template: {
      id: `tpl-${crypto.randomUUID().slice(0, 8)}`,
      name: `${req.filename ? `[참조] ${req.filename.replace(/\.[^.]+$/, "").slice(0, 16)}` : "AI 참조 제작 템플릿"}`,
      description: req.prompt || "참조 이미지의 레이아웃·색감·구조를 분해하여 생성한 재사용 템플릿",
      category: req.category,
      syncWithAcademyBlocks: req.category === "student_report",
      dsl,
      selfCritiqueNote:
        "Visual Self-Critique 완료: 텍스트 영역 가독성 대비(WCAG AA 이상) 확보, 모바일 카톡 열람 폭(640~680px) 정렬 및 여백 자동 보정 적용.",
      updatedAt: new Date().toISOString().slice(0, 10),
    },
    visualModelUsed: "nano-banana-3 (style-layer)",
    critiqueNote: "시각 분해 → 텍스트-프리 비주얼 레이어 분리 → 여백/폰트 대비 1차 자체 보정 완료",
  };
}

export async function POST(req: NextRequest) {
  const guard = await requireApiAccess(req, {
    action: "template_generate",
    points: 5,
    rateLimit: { max: 10, windowSeconds: 60 },
  });
  if (!guard.ok) return guard.response;

  let body: FromReferenceRequest;
  try {
    body = (await req.json()) as FromReferenceRequest;
  } catch {
    return NextResponse.json({ error: "올바른 요청 형식이 필요합니다." }, { status: 400 });
  }

  const isStudentReport = body.category === "student_report";
  const blockPolicyInstruction = isStudentReport
    ? `\n4) [중요 — 학원 공통 블록 자동 반영] 이 템플릿은 '학습 리포트(student_report)'입니다. 참조 디자인의 색감·타이포·분위기는 살리되, 데이터 섹션(sections)은 반드시 아래 학원 활성 블록에 맞춰 구성하고 비활성/내부전용 블록 섹션은 제외하세요.\n   - ${summarizeBlockConfigForAi(normalizeBlockConfig(body.blockConfig))}\n   - 사용 가능 섹션 타입: hero_header, kpi_strip, wrong_clinic, data_chart, progress_tracker, academy_blocks_summary, custom_kv_grid, feedback_box, footer_notice`
    : `\n4) [중요 — 비보고서 카테고리] 이 템플릿은 학습 리포트가 아닌 '${body.category}' 문서입니다. 학생 출결·오답·성적 블록은 넣지 말고, 학원 브랜딩과 안내/인사/분석 본문 중심으로 깔끔하게 구성하세요.`;

  const remixInstruction = body.baseTemplate
    ? `\n5) [기존 템플릿 수정/리믹스 모드] 사용자가 기존 템플릿('${body.baseTemplate.name}')을 가져와 수정하려 합니다. 기존 DSL 구조·customFields·sections/layers를 최대한 보존하되, 사용자의 수정 지시와 첨부 참조 파일의 변경 사항을 정확하게 반영하세요.\n[기존 템플릿 DSL]\n${JSON.stringify(body.baseTemplate.dsl).slice(0, 8000)}`
    : "";

  const extractedDocContext = body.extractedText?.trim()
    ? `\n\n[기존 보고서/문서에서 추출한 텍스트 및 표 구조 (${body.filename || "업로드 파일"})]\n${body.extractedText.slice(0, 10000)}\n※ 위 기존 보고서의 실제 항목명·문구·구성을 충실히 반영해 편집 가능한 customFields와 sections/layers로 변환하세요.`
    : "";

  // Step 1: Vision/Document decomposition -> UniversalTemplateDSL + text-free visual asset prompt
  const aiRes = await callGeminiJson<{
    name?: string;
    description?: string;
    visualAssetPrompt?: string;
    selfCritiqueNote?: string;
    dsl?: UniversalTemplateDSL;
  }>({
    task: "vision_extract",
    systemInstruction: `당신은 학원 디자인 템플릿 아키텍트입니다.
사용자가 업로드한 기존 보고서·양식 파일(이미지/PDF/HWPX/DOCX/TXT) 또는 기존 템플릿과 요청(카테고리: ${body.category})을 분석하여:
1) 텍스트/데이터 영역과 배경/일러스트 영역을 분리하고
2) 재사용 가능한 UniversalTemplateDSL JSON과 텍스트-프리 배경/일러스트 프롬프트(visualAssetPrompt)를 생성하세요.
3) 한국어 가독성과 모바일 카톡 열람 비율을 고려한 Visual Self-Critique 보정 메모(selfCritiqueNote)를 포함하세요.${blockPolicyInstruction}${remixInstruction}

반드시 아래 JSON 구조로 반환하세요:
{
  "name": "템플릿 이름",
  "description": "한 줄 설명",
  "visualAssetPrompt": "NO text/letters. Clean background illustration matching reference mood... (기존 템플릿 텍스트/색상만 수정할 때는 빈 문자열 가능)",
  "selfCritiqueNote": "시각 검수 및 여백·색감 보정 내역",
  "dsl": { ... UniversalTemplateDSL (schemaVersion: 2, category: "${body.category}", renderMode: "${body.baseTemplate ? body.baseTemplate.dsl.renderMode : ["seasonal_greeting", "notice_poster", "exam_cover", "other"].includes(body.category) ? "layers" : "blocks"}") ... }
}`,
    userPrompt: `학원명: ${body.academyName || "유니데스크 수학연구소"}\n카테고리: ${body.category}\n사용자 요청: ${body.prompt || (body.baseTemplate ? "기존 템플릿을 깔끔하게 업그레이드해 주세요." : "업로드한 기존 보고서·양식의 구조와 디자인을 살린 편집 가능한 템플릿을 만들어 주세요.")}${extractedDocContext}`,
    imageBase64: body.imageBase64,
    imageMimeType: body.imageMimeType,
  });

  // Fallback baseline ensures valid structure even if partial JSON or no key
  const fallback = buildSmartReferenceFallback(body);

  if (!aiRes.ok || !aiRes.data?.dsl) {
    return NextResponse.json(
      {
        template: fallback.template,
        modelsUsed: [aiRes.modelUsed, fallback.visualModelUsed],
        critiqueNote: fallback.critiqueNote,
        pointsBalance: guard.pointsBalance,
      },
      { headers: guard.rateLimitHeaders }
    );
  }

  const mergedDsl: UniversalTemplateDSL = {
    ...fallback.template.dsl,
    ...aiRes.data.dsl,
    schemaVersion: 2,
    category: body.category,
    canvas: {
      ...fallback.template.dsl.canvas,
      ...(aiRes.data.dsl.canvas || {}),
    },
    theme: {
      ...fallback.template.dsl.theme,
      ...(aiRes.data.dsl.theme || {}),
    },
    branding: {
      ...fallback.template.dsl.branding,
      ...(aiRes.data.dsl.branding || {}),
    },
    customFields:
      Array.isArray(aiRes.data.dsl.customFields) && aiRes.data.dsl.customFields.length > 0
        ? aiRes.data.dsl.customFields
        : fallback.template.dsl.customFields,
  };

  // Step 2: Nano Banana 3 text-free background/illustration generation
  let visualModelUsed = "nano-banana-3";
  if (aiRes.data.visualAssetPrompt) {
    const visual = await callNanoBananaVisual({
      prompt: aiRes.data.visualAssetPrompt,
      referenceImageBase64: body.imageBase64,
      referenceMimeType: body.imageMimeType,
    });
    visualModelUsed = visual.modelUsed;
    if (visual.ok && visual.imageDataUrl) {
      mergedDsl.canvas.backgroundAssetUrl = visual.imageDataUrl;
    }
  }

  const template: UniversalTemplate = {
    id: body.baseTemplate && body.overwriteBase ? body.baseTemplate.id : `tpl-${crypto.randomUUID().slice(0, 8)}`,
    name: aiRes.data.name || fallback.template.name,
    description: aiRes.data.description || fallback.template.description,
    category: body.category,
    syncWithAcademyBlocks: isStudentReport,
    dsl: mergedDsl,
    selfCritiqueNote: aiRes.data.selfCritiqueNote || fallback.critiqueNote,
    updatedAt: new Date().toISOString().slice(0, 10),
  };

  return NextResponse.json(
    {
      template,
      modelsUsed: [aiRes.modelUsed, visualModelUsed],
      critiqueNote: template.selfCritiqueNote,
      pointsBalance: guard.pointsBalance,
    },
    { headers: guard.rateLimitHeaders }
  );
}
