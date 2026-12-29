import { NextRequest, NextResponse } from "next/server";
import { callGeminiJson, hasGeminiApiKey } from "@/core/ai/model-router";
import { refundApiPoints, requireApiAccess } from "@/core/server/api-guard";
import type { CustomAcademyApp } from "@/core/types";

export const maxDuration = 60;

interface GenerateToolRequest {
  prompt?: string;
  mode?: "create" | "edit" | "fix";
  currentTitle?: string;
  currentDescription?: string;
  currentHtml?: string;
  errorMessage?: string;
  academyName?: string;
}

interface GeneratedToolResponse {
  title?: string;
  description?: string;
  category?: CustomAcademyApp["category"];
  htmlCode?: string;
}

function sanitizeGeneratedHtml(rawHtml: string): string {
  let html = String(rawHtml || "").trim();
  // Strip markdown fences if accidentally included
  html = html.replace(/^```(?:html)?\s*/i, "").replace(/\s*```$/i, "").trim();
  // Remove external network script/link tags (CSP blocks them anyway, keep markup clean)
  html = html.replace(/<script\b[^>]*\bsrc\s*=\s*["']https?:\/\/[^"']+["'][^>]*>\s*<\/script>/gi, "");
  html = html.replace(/<link\b[^>]*\bhref\s*=\s*["']https?:\/\/[^"']+["'][^>]*\/?>/gi, "");

  if (!/<html[\s>]/i.test(html)) {
    html = `<!DOCTYPE html><html lang="ko"><head><meta charset="UTF-8" /><meta name="viewport" content="width=device-width, initial-scale=1.0" /></head><body>${html}</body></html>`;
  }
  return html;
}

function normalizeCategory(raw?: string): CustomAcademyApp["category"] {
  if (raw === "classroom" || raw === "schedule" || raw === "student" || raw === "utility") {
    return raw;
  }
  return "utility";
}

function buildLocalFallbackApp(prompt: string, academyName?: string): {
  title: string;
  description: string;
  category: CustomAcademyApp["category"];
  htmlCode: string;
} {
  const safeTitle = prompt.trim().slice(0, 26) || "맞춤 학원 도구";
  const escapedPrompt = prompt
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

  const htmlCode = `<!DOCTYPE html>
<html lang="ko">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>${safeTitle}</title>
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body { font-family: -apple-system, BlinkMacSystemFont, "Pretendard", sans-serif; background: #fff; color: #111; padding: 24px; }
  .box { border: 1px solid #e8e8e8; background: #fafafa; padding: 18px; margin-bottom: 16px; }
  .mono { font-family: ui-monospace, monospace; font-size: 11px; color: #757575; }
  h2 { font-size: 18px; margin: 6px 0 10px; }
  .row { display: flex; gap: 8px; margin-top: 12px; }
  input { flex: 1; border: 1px solid #d4d4d4; padding: 8px 10px; font-size: 13px; }
  button { border: 1px solid #111; background: #111; color: #fff; padding: 8px 14px; font-size: 12px; font-weight: 600; cursor: pointer; }
  .item { display: flex; justify-content: space-between; align-items: center; border-bottom: 1px solid #eee; padding: 10px 0; font-size: 13px; }
</style>
</head>
<body>
  <div class="box">
    <div class="mono">${academyName || "UNIDESK"} · CUSTOM TOOL (LOCAL DEMO)</div>
    <h2>${safeTitle}</h2>
    <p style="font-size:12px;color:#555;">요청: ${escapedPrompt}</p>
    <p style="font-size:11px;color:#888;margin-top:6px;">GEMINI_API_KEY가 연결되면 요청하신 맞춤형 인터랙티브 앱 코드가 자동으로 생성됩니다.</p>
  </div>
  <div class="row">
    <input id="itemInput" placeholder="항목 추가…" />
    <button id="addBtn" type="button">추가</button>
  </div>
  <div id="list" style="margin-top:14px;"></div>
<script>
(function(){
  const sdk = window.UNIDESK || { students: [], savedState: {}, saveState: function(){} };
  let items = Array.isArray(sdk.savedState && sdk.savedState.items)
    ? sdk.savedState.items
    : (sdk.students || []).slice(0, 6).map(s => ({ text: s.name + " (" + (s.grade || "") + ")", done: false }));
  function render() {
    const el = document.getElementById("list");
    el.innerHTML = "";
    items.forEach((it, idx) => {
      const d = document.createElement("div");
      d.className = "item";
      d.innerHTML = '<label style="display:flex;gap:8px;align-items:center;cursor:pointer;"><input type="checkbox" ' + (it.done ? "checked" : "") + ' /> <span style="' + (it.done ? "text-decoration:line-through;color:#999;" : "") + '">' + it.text + '</span></label><button type="button" style="background:#fff;color:#757575;border-color:#ddd;padding:3px 8px;">삭제</button>';
      d.querySelector("input").onchange = () => { it.done = !it.done; sdk.saveState({ items }); render(); };
      d.querySelector("button").onclick = () => { items.splice(idx, 1); sdk.saveState({ items }); render(); };
      el.appendChild(d);
    });
  }
  document.getElementById("addBtn").onclick = () => {
    const inp = document.getElementById("itemInput");
    if (!inp.value.trim()) return;
    items.unshift({ text: inp.value.trim(), done: false });
    inp.value = "";
    sdk.saveState({ items });
    render();
  };
  render();
})();
</script>
</body>
</html>`;

  return {
    title: safeTitle,
    description: "로컬 데모 기본 도구 (GEMINI_API_KEY 설정 시 AI 맞춤형 생성)",
    category: "utility",
    htmlCode,
  };
}

export async function POST(req: NextRequest) {
  let body: GenerateToolRequest;
  try {
    body = (await req.json()) as GenerateToolRequest;
  } catch {
    return NextResponse.json(
      { error: "올바른 요청 형식이 필요합니다." },
      { status: 400 }
    );
  }

  const prompt = String(body.prompt || "").trim();
  const mode: "create" | "edit" | "fix" =
    body.mode === "fix"
      ? "fix"
      : body.mode === "edit" || (body.mode !== "create" && Boolean(body.currentHtml))
        ? "edit"
        : "create";

  const requiredPoints = mode === "create" ? 10 : mode === "edit" ? 5 : 0;
  const actionName =
    mode === "create"
      ? "custom_tool_create"
      : mode === "edit"
        ? "custom_tool_edit"
        : "custom_tool_fix";

  const guard = await requireApiAccess(req, {
    action: actionName,
    points: requiredPoints,
    requireAcademy: false,
    rateLimit: { max: 12, windowSeconds: 60 },
  });
  if (!guard.ok) return guard.response;

  if (!prompt && mode !== "fix") {
    return NextResponse.json(
      { error: "만들고 싶은 기능이나 수정할 내용을 입력해 주세요." },
      { status: 400, headers: guard.rateLimitHeaders }
    );
  }

  if (!hasGeminiApiKey()) {
    const fallback = buildLocalFallbackApp(prompt || body.currentTitle || "맞춤 도구", body.academyName);
    return NextResponse.json(
      {
        app: fallback,
        modelUsed: "local-demo-fallback",
        usedFallback: true,
        pointsBalance: guard.pointsBalance,
      },
      { headers: guard.rateLimitHeaders }
    );
  }

  const systemInstruction = `당신은 대한민국 학원 운영 플랫폼 UNIDESK의 시니어 프론트엔드 아키텍트입니다.
원장님이 원하는 학원 운영·교실·학습·행정 미니앱을 **외부 의존성 전혀 없는 단일 HTML5 문서(HTML + CSS + Vanilla JS)**로 제작하거나 수정하여 반드시 JSON 객체 하나만 반환하세요.

[반환 JSON 스키마]
{
  "title": "앱 제목 (한국어, 18자 이내)",
  "description": "핵심 기능 한 줄 요약 (한국어, 45자 이내)",
  "category": "classroom" | "schedule" | "student" | "utility",
  "htmlCode": "<!DOCTYPE html>...</html> 형태의 완전한 단일 HTML 문서 문자열"
}

[UNIDESK 런타임 SDK — 반드시 활용]
실행 환경(iframe)의 \`window.UNIDESK\` 객체가 스크립트 실행 전에 자동 주입됩니다:
- \`window.UNIDESK.academyName\`: string (학원 이름)
- \`window.UNIDESK.classes\`: Array<{ id: string, name: string, scheduleDays: number[] }> (학원 반 목록)
- \`window.UNIDESK.students\`: Array<{ id: string, classId: string, name: string, grade: string, schoolName?: string }> (재원생 목록)
- \`window.UNIDESK.dailyRecords\`: Array<{ studentId: string, date: string, attendance: string, homework: string, totalWrong: number, correctedCount: number, wrongCompleted: boolean, wrongUnits: string[], exams: Array<{ name: string, score: number, maxScore: number }>, bookTitle: string, progressScope: string }> (최근 출결·과제·오답·시험·진도 기록)
- \`window.UNIDESK.savedState\`: Record<string, any> (이 앱에 마지막으로 저장된 상태 객체)
- \`window.UNIDESK.saveState(nextStateObj)\`: 앱 내부 상태가 바뀔 때마다 호출하면 자동 저장됨
- \`window.UNIDESK.addMemo({ title, content?, dueDate?: "YYYY-MM-DD", category?: "todo" | "plan" | "handoff" })\`: 필요 시 UNIDESK 달력(/memo) 및 오늘의 데스크(/desk)에 일정을 바로 등록
- \`window.UNIDESK.upsertDaily(studentId, { date?, attendance?, homework?, attitude?, vocabStatus?, memo? })\`: 필요 시 학생 시트(/students)의 오늘 출결·과제·태도·단어 상태를 바로 반영

[필수 구현 규칙]
1. **외부 네트워크/CDN 완전 금지**: \`<script src="http...">\`, \`<link href="http...">\`, \`fetch()\`, 외부 폰트 URL을 절대 쓰지 마세요. 순수 HTML/CSS/Vanilla JS만 사용하세요.
2. **학원 데이터 자동 연동 + 빈 데이터 안전 처리**: 반/학생 관련 기능이라면 \`window.UNIDESK.classes\`와 \`window.UNIDESK.students\`를 드롭다운·목록에 자동 연동하세요. 만약 \`students.length === 0\`이면 예시 학생 8~10명 또는 직접 입력 기능을 기본 제공해서 빈 화면이 나오지 않게 하세요.
3. **상태 저장**: 사용자가 바꾼 데이터(체크, 배치, 카드, 설정 등)는 즉시 \`window.UNIDESK.saveState(...)\`로 저장하고 초기 로드 시 \`window.UNIDESK.savedState\`에서 복원하세요.
4. **UNIDESK 디자인 가이드**:
   - 깔끔한 화이트 배경(#ffffff), 서브 영역(#fafafa), 1px hairline 보더(#e8e8e8), 검정 주 버튼(#111111), 블루 포인트(#2563eb)
   - 숫자는 \`font-variant-numeric: tabular-nums; font-family: ui-monospace, monospace;\`
   - 반응형 레이아웃 + 인쇄가 유용한 도구라면 \`@media print { .no-print { display: none !important; } }\` 포함
5. **견고한 JS 코드**:
   - 모든 DOM 접근에 null 체크를 하고, \`innerHTML\`에 사용자 입력을 넣을 때는 XSS/이스케이프에 안전하게 \`textContent\` 또는 이스케이프 함수를 사용하세요.
   - 코드가 중간에 끊기지 않고 완결된 상태로 즉시 동작해야 합니다.`;

  const userPrompt =
    mode === "fix" && body.currentHtml
      ? `[오류 자동 수정 요청]
현재 앱 제목: ${body.currentTitle || "커스텀 앱"}
발생한 런타임 오류: ${body.errorMessage || "스크립트 오류"}
추가 메모: ${prompt || "오류를 해결하고 정상 동작하게 수정해 주세요."}

[현재 HTML 코드]
${body.currentHtml.slice(0, 28000)}

위 오류의 원인을 수정한 완전한 JSON({ title, description, category, htmlCode })을 반환하세요.`
      : mode === "edit" && body.currentHtml
        ? `[기존 앱 기능 수정 요청]
현재 앱 제목: ${body.currentTitle || "커스텀 앱"}
현재 설명: ${body.currentDescription || ""}
원장님 수정 요청: ${prompt}

[현재 HTML 코드]
${body.currentHtml.slice(0, 28000)}

기존 기능과 저장 상태 호환성은 최대한 유지하면서, 원장님 요청을 충실히 반영한 완전한 JSON({ title, description, category, htmlCode })을 반환하세요.`
        : `[새 학원 기능 생성 요청]
학원명: ${body.academyName || "UNIDESK 학원"}
원장님 요청: ${prompt}

바로 교실과 학원 실무에서 쓸 수 있도록 완성도 높고 직관적인 단일 HTML 앱을 만들어 JSON({ title, description, category, htmlCode })으로 반환하세요.`;

  const result = await callGeminiJson<GeneratedToolResponse>({
    task: "math_reasoning",
    systemInstruction,
    userPrompt,
    temperature: mode === "fix" ? 0.15 : 0.35,
    maxOutputTokens: 16384,
    timeoutMs: 55_000,
  });

  if (!result.ok || !result.data?.htmlCode || result.data.htmlCode.trim().length < 60) {
    const refundedBalance =
      requiredPoints > 0
        ? await refundApiPoints(
            req,
            guard,
            actionName,
            requiredPoints,
            "AI 미니앱 생성 실패 자동 환불"
          )
        : guard.pointsBalance;
    return NextResponse.json(
      {
        error:
          requiredPoints > 0
            ? "AI가 앱 코드를 완성하지 못했습니다. 요청을 조금 더 구체적으로 적어 다시 시도해 주세요. (포인트 자동 환불됨)"
            : "AI가 오류를 자동 수정하지 못했습니다. 잠시 후 다시 시도해 주세요.",
        pointsBalance: refundedBalance,
      },
      { status: 502, headers: guard.rateLimitHeaders }
    );
  }

  const sanitizedHtml = sanitizeGeneratedHtml(result.data.htmlCode);

  return NextResponse.json(
    {
      app: {
        title: String(result.data.title || body.currentTitle || prompt.slice(0, 22) || "맞춤 기능").trim().slice(0, 40),
        description: String(result.data.description || body.currentDescription || prompt.slice(0, 60)).trim().slice(0, 90),
        category: normalizeCategory(result.data.category),
        htmlCode: sanitizedHtml,
      },
      modelUsed: result.modelUsed,
      pointsBalance: guard.pointsBalance,
    },
    { headers: guard.rateLimitHeaders }
  );
}
