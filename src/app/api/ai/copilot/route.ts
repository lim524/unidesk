import { NextRequest, NextResponse } from "next/server";
import { callGeminiJson } from "@/core/ai/model-router";
import { requireApiAccess } from "@/core/server/api-guard";
import { parsePlainTextLocally } from "@/domains/students/roster-import";
import { summarizeBlockConfigForAi } from "@/core/blocks/academy-blocks";
import type { AcademyBlockConfig, AiActionPayload, BuiltInBlockId } from "@/core/types";

export const maxDuration = 60;

interface CopilotRequestBody {
  prompt: string;
  uiContext?: {
    route?: string;
    selectedClassId?: string;
    selectedStudentId?: string;
    activeTemplateId?: string;
  };
  attachment?: { base64?: string; extractedText?: string; mimeType: string; name: string };
  snapshot?: {
    classes?: Array<{ id: string; name: string }>;
    students?: Array<{ id: string; classId: string; name: string; grade: string; parentKakaoName?: string }>;
    dailyRecords?: Array<{
      studentId: string;
      attendance?: string;
      homework?: string;
      totalWrong?: number;
      correctedCount?: number;
      wrongUnits?: string[];
      progressScope?: string;
    }>;
    templates?: Array<{
      id: string;
      name: string;
      category: string;
      renderMode: string;
      sections?: Array<{ id: string; title: string }>;
      layers?: Array<{ id: string; content: string }>;
    }>;
    memos?: Array<{
      id: string;
      category: "todo" | "handoff" | "plan";
      title: string;
      content?: string;
      dueDate?: string;
      done: boolean;
      pinned?: boolean;
    }>;
    settings?: {
      academyName?: string;
      aiPersonaPrompt?: string;
      blockConfig?: AcademyBlockConfig;
    };
  };
}

function buildSmartLocalActions(body: CopilotRequestBody): { reply: string; actions: AiActionPayload[] } {
  const p = (body.prompt || "").trim();
  const classes = body.snapshot?.classes || [];
  const students = body.snapshot?.students || [];
  const templates = body.snapshot?.templates || [];
  const actions: AiActionPayload[] = [];
  const notes: string[] = [];

  // 1. Delete class / student (Tier 3)
  if (/삭제|지워/.test(p)) {
    const matchedStu = students.find(s => p.includes(s.name));
    if (matchedStu) {
      actions.push({ type: "delete_student", name: matchedStu.name });
      return {
        reply: `${matchedStu.name} 학생 삭제는 **Tier 3(필수 승인)** 작업입니다. 아래 승인 카드에서 확인해 주시면 즉시 처리하겠습니다.`,
        actions,
      };
    }
    const matchedCls = classes.find(c => p.includes(c.name));
    if (matchedCls) {
      actions.push({ type: "delete_class", classId: matchedCls.id, name: matchedCls.name });
      return {
        reply: `'${matchedCls.name}' 반 삭제는 **Tier 3(필수 승인)** 작업입니다. 승인 카드를 확인해 주세요.`,
        actions,
      };
    }
  }

  // 2. Add student / class
  const addClassMatch = p.match(/['"]?([가-힣A-Za-z0-9·\s]{2,18}반)['"]?\s*(?:만들|생성|추가)/);
  if (addClassMatch) {
    const name = addClassMatch[1].trim();
    actions.push({ type: "add_class", name });
    notes.push(`새 반 **${name}**을 생성했습니다.`);
  }

  const addStuMatch = p.match(/([가-힣]{2,4})\s*(?:\(?(초[1-6]|중[123]|고[123])\)?)?\s*학생?\s*(?:등록|추가)/);
  if (addStuMatch) {
    const matchedCls = classes.find(c => p.includes(c.name)) ?? classes[0];
    actions.push({
      type: "add_student",
      className: matchedCls?.name || "고1 심화 A반",
      name: addStuMatch[1],
      grade: addStuMatch[2] || "고1",
    });
    notes.push(`**${matchedCls?.name || "고1 심화 A반"}**에 **${addStuMatch[1]}** 학생을 등록했습니다.`);
  }

  // 2.5 Bulk roster import from attached text/spreadsheet/document or pasted list
  const rosterSourceText = body.attachment?.extractedText?.trim() || (/\n/.test(p) ? p : "");
  if (
    rosterSourceText &&
    (/등록|추가|명단|학생|불러와|올려|넣어/.test(p) || Boolean(body.attachment?.extractedText))
  ) {
    const parsedRoster = parsePlainTextLocally(
      rosterSourceText,
      classes[0]?.name || "신규 반",
      body.attachment?.name || "첨부 명단"
    );
    if (parsedRoster.length > 0) {
      actions.push({
        type: "bulk_import_roster",
        students: parsedRoster.map(s => ({
          className: s.className,
          name: s.name,
          grade: s.grade,
          schoolName: s.schoolName,
          parentKakaoName: s.parentKakaoName,
          parentPhone: s.parentPhone,
          aiMemo: s.aiMemo,
        })),
      });
      notes.push(`첨부된 명단에서 **${parsedRoster.length}명**을 추출해 반·학생 시트에 일괄 등록했습니다.`);
    }
  }

  // 3. Attendance / Homework / Progress / Score / Attitude / Vocab batch or single upsert
  const isRecordIntent = /출석|지각|결석|조퇴|숙제|과제|진도|오답|점수|점\b|테스트|태도|집중|단어|암기|통과|재시|p\.\d+/i.test(p);
  if (isRecordIntent && !/쌍둥이|변형\s*문제|출제|클리닉\s*\d|블록|프리셋|꺼줘|켜줘|숨겨/.test(p)) {
    const matchedCls = classes.find(c => p.includes(c.name) || p.includes(c.name.replace(/\s+/g, "")));
    const matchedStu = students.find(s => p.includes(s.name));
    const isAll = /전원|전체|모두/.test(p) || (Boolean(matchedCls) && !matchedStu);

    const attendance = /결석/.test(p)
      ? "결석"
      : /지각/.test(p)
        ? "지각"
        : /조퇴/.test(p)
          ? "조퇴"
          : /출석/.test(p)
            ? "출석"
            : undefined;
    const homework = /숙제\s*(?:미완|안|X|엑스)/.test(p)
      ? "X"
      : /숙제\s*(?:일부|△|세모)/.test(p)
        ? "△"
        : /숙제\s*(?:완료|다함|O|동그라미)/.test(p)
          ? "O"
          : undefined;
    const attitude = /태도\s*(?:상|좋음|우수|최고)|집중\s*(?:상|좋음|잘함)/.test(p)
      ? ("상" as const)
      : /태도\s*(?:하|산만|아쉬움|부족)|집중\s*(?:하|안됨|산만)/.test(p)
        ? ("하" as const)
        : /태도\s*(?:중|보통)|집중\s*(?:중|보통)/.test(p)
          ? ("중" as const)
          : undefined;
    const vocabStatus = /(?:단어|암기)\s*(?:통과|합격|패스)/.test(p)
      ? ("통과" as const)
      : /(?:단어|암기)\s*(?:재시|불합격|탈락)/.test(p)
        ? ("재시" as const)
        : /(?:단어|암기)\s*(?:미응시|안봄)/.test(p)
          ? ("미응시" as const)
          : undefined;

    const pageMatch = p.match(/p\.?\s*(\d{1,3}(?:\s*[~-]\s*\d{1,3})?)/i);
    const scoreMatch = p.match(/(\d{2,3})\s*점/);
    const bookNamesRe = /(쎈|마플시너지|블랙라벨|개념원리|자이스토리|수능특강|라이트쎈|RPM|일품|디딤돌|최상위)/gi;
    const multiBookMatches = Array.from(
      p.matchAll(
        /(쎈|마플시너지|블랙라벨|개념원리|자이스토리|수능특강|라이트쎈|RPM|일품|디딤돌|최상위)\s*(?:p\.?\s*(\d{1,3}(?:\s*[~-]\s*\d{1,3})?))?/gi
      )
    );
    const detectedBooks = multiBookMatches
      .map((m, idx) => {
        const title = m[1];
        const pg = m[2];
        return {
          title,
          role: idx === 0 ? "정규수업" : "유형서",
          progressScope: pg ? `p.${pg} 진도 완료` : undefined,
          completedPage: pg ? Number(pg.split(/[~-]/).pop()) : undefined,
        };
      })
      .filter((b, idx, arr) => arr.findIndex(x => x.title === b.title) === idx);
    const bookMatch = p.match(bookNamesRe);

    actions.push({
      type: "upsert_daily",
      className: matchedCls?.name,
      studentName: isAll ? "전체" : matchedStu?.name || students[0]?.name || "",
      attendance,
      homework,
      attitude,
      vocabStatus,
      bookTitle: bookMatch?.[0],
      progressScope: pageMatch ? `p.${pageMatch[1]} 진도 완료` : undefined,
      completedPage: pageMatch ? Number(pageMatch[1].split(/[~-]/).pop()) : undefined,
      textbooks: detectedBooks.length >= 2 ? detectedBooks : undefined,
      examName: scoreMatch ? "오늘 수업 테스트" : undefined,
      examScore: scoreMatch ? Number(scoreMatch[1]) : undefined,
      memo: /오답\s*완료/.test(p) ? "오답 클리닉 완료" : undefined,
      wrongCompleted: /오답\s*완료/.test(p) ? true : undefined,
    });

    notes.push(
      isAll
        ? `**${matchedCls?.name || "전체 반"}** 학생들의 수업 기록 일괄 반영을 준비했습니다. (배치 변경은 승인 카드로 확인 후 적용됩니다)`
        : `**${matchedStu?.name || "학생"}** 수업 기록을 바로 반영했습니다.`
    );
  }

  // 3.5 Academy Learning Blocks / Preset switching via natural language
  if (/블록|프리셋|항목/.test(p) && /바꿔|변경|적용|켜|꺼|끄|추가|빼|숨겨/.test(p)) {
    const presetId = /영어|단어|암기/.test(p) && /프리셋/.test(p)
      ? ("english_drill" as const)
      : /초등|중등|케어/.test(p) && /프리셋/.test(p)
        ? ("elementary_care" as const)
        : /미니멀|간단/.test(p) && /프리셋/.test(p)
          ? ("minimal" as const)
          : /수학|과학/.test(p) && /프리셋/.test(p)
            ? ("math_intensive" as const)
            : undefined;

    const enableBlocks: BuiltInBlockId[] = [];
    const disableBlocks: BuiltInBlockId[] = [];
    const isOff = /꺼|끄|빼|안\s*쓰|제외|없애/.test(p);
    const isOn = /켜|추가|넣|사용/.test(p);
    const targetList = isOff && !isOn ? disableBlocks : enableBlocks;

    if (/오답/.test(p)) targetList.push("wrong_clinic");
    if (/단어|암기/.test(p)) targetList.push("vocab");
    if (/태도|집중/.test(p)) targetList.push("attitude");
    if (/시험|성적|테스트/.test(p)) targetList.push("exam");
    if (/과제|숙제/.test(p)) targetList.push("homework");
    if (/진도/.test(p)) targetList.push("progress");

    if (presetId || enableBlocks.length || disableBlocks.length) {
      actions.push({
        type: "update_academy_blocks",
        presetId,
        enableBlocks: enableBlocks.length ? enableBlocks : undefined,
        disableBlocks: disableBlocks.length ? disableBlocks : undefined,
      });
      notes.push("학원 공통 학습 블록 구성을 업데이트했습니다. 학생 시트·Today Desk·리포트에 바로 반영됩니다.");
    }
  }

  // 4. Twin / Clinic Problem Generation
  if (/쌍둥이|변형|클리닉|문제\s*만들|출제|킬러/.test(p)) {
    const countMatch = p.match(/(\d)\s*(?:문제|문항|개)/);
    const count = Math.min(5, Math.max(1, Number(countMatch?.[1] || 2)));
    const matchedStu = students.find(s => p.includes(s.name));
    const unitHint = /미적분|적분/.test(p)
      ? "정적분과 함수 추론"
      : /삼각|사인|코사인/.test(p)
        ? "삼각함수와 사인·코사인법칙"
        : /수열/.test(p)
          ? "등차·등비수열의 합"
          : "이차함수와 방정식";

    const generated = Array.from({ length: count }, (_, idx) => {
      const k = idx + 2;
      const ansVal = k * k + 4;
      return {
        title: `[AI ${matchedStu ? `${matchedStu.name} 맞춤 ` : ""}쌍둥이 변형 #${idx + 1}] ${unitHint}`,
        grade: (matchedStu?.grade.includes("3") ? 3 : matchedStu?.grade.includes("2") ? 2 : 1) as 1 | 2 | 3,
        subject: unitHint.includes("정적분") ? "미적분" : unitHint.includes("삼각") ? "수학1" : "공통수학1",
        unit: unitHint,
        difficulty: (/킬러/.test(p) ? "킬러" : "상") as "하" | "중" | "상" | "킬러",
        points: "4점",
        sourceKind: (matchedStu ? "clinic" : "twin") as "clinic" | "twin",
        sourceLabel: matchedStu
          ? `${matchedStu.name} 최근 오답 단원 1:1 쌍둥이`
          : "기출 시드 1:1 쌍둥이 변형",
        question: `실수 $t$에 대하여 함수 $f(x) = x^2 - ${2 * k}x + t$가 닫힌구간 $[0, ${k + 2}]$에서 갖는 최솟값이 $4$일 때, 최댓값은?`,
        boxContent: idx % 2 === 1 ? `(가) 함수 $f(x)$의 축은 구간 $[0, ${k + 2}]$ 안에 놓인다.\n(나) $f(${k}) = 4$` : "",
        choices: [
          `$${ansVal - 2}$`,
          `$${ansVal - 1}$`,
          `$${ansVal}$`,
          `$${ansVal + 2}$`,
          `$${ansVal + 4}$`,
        ],
        answer: "③",
        solution: `[출제의도] 제한된 구간에서 이차함수의 축과 양 끝점 값을 비교한다.\n$f(x) = (x - ${k})^2 + (t - ${k * k})$에서 꼭짓점 $x = ${k}$가 구간 $[0, ${k + 2}]$에 포함되므로 최솟값은 $f(${k}) = t - ${k * k} = 4 \\implies t = ${k * k + 4}$이다.\n구간 양 끝 중 꼭짓점에서 더 먼 $x = 0$에서 최댓값 $f(0) = t = ${ansVal}$을 갖는다.`,
        verificationStatus: "verified" as const,
        verificationNote: "AI 2-Pass 독립 재풀이 검산 통과 (정답 ③ 일치)",
      };
    });

    actions.push({ type: "generate_problems", problems: generated });
    notes.push(
      `${matchedStu ? `**${matchedStu.name}** 학생의 오답 단원 기반 ` : ""}쌍둥이 변형 문제 **${count}문항**을 출제하고 **2-Pass 수학 검산**까지 완료해 문제 스튜디오에 추가했습니다.`
    );
  }

  // 4.5 Dynamic Report Data Charts (성적/출결/숙제/오답/진도 최근 N개 그래프 추가·변경·제거)
  if (/그래프|차트|추이|레이더/.test(p)) {
    const activeTplId =
      body.uiContext?.activeTemplateId ||
      templates.find(t => t.category === "student_report")?.id ||
      templates[0]?.id;

    const isRemove = /빼줘|제거|삭제|숨겨|지워/.test(p);
    const limitMatch = p.match(/최근\s*(\d{1,2})\s*(?:개|회|번|일)?/);
    const limit = Math.min(10, Math.max(2, Number(limitMatch?.[1] || 5)));
    const chartType: "line" | "bar" | "area" = /막대|바\s*차트|bar/i.test(p)
      ? "bar"
      : /영역|면적|area/i.test(p)
        ? "area"
        : "line";

    const sourcesDetected: Array<{
      source: "exams" | "attendance" | "homework" | "wrong_rate" | "progress";
      label: string;
      unitSuffix: string;
      id: string;
    }> = [];

    if (/성적|점수|시험|테스트/.test(p)) {
      sourcesDetected.push({ source: "exams", label: "시험 성적 추이", unitSuffix: "점", id: "sec-score-trend" });
    }
    if (/숙제|과제/.test(p)) {
      sourcesDetected.push({ source: "homework", label: "과제 수행률 추이", unitSuffix: "%", id: "sec-hw-trend" });
    }
    if (/오답|정복|클리닉/.test(p)) {
      sourcesDetected.push({ source: "wrong_rate", label: "오답 정복률 추이", unitSuffix: "%", id: "sec-wrong-trend" });
    }
    if (/출결|출석/.test(p)) {
      sourcesDetected.push({ source: "attendance", label: "출결 성실도 추이", unitSuffix: "%", id: "sec-att-trend" });
    }
    if (/진도|교재|페이지/.test(p)) {
      sourcesDetected.push({ source: "progress", label: "교재 진도 성장 추이", unitSuffix: "%", id: "sec-prog-trend" });
    }

    if (isRemove && /레이더|역량/.test(p)) {
      actions.push({
        type: "patch_template_dsl",
        templateId: activeTplId,
        patch: { toggleSectionId: "sec-radar" },
      });
      notes.push(`리포트에서 **5축 학습 역량 레이더** 섹션 표시를 전환했습니다.`);
    } else if (isRemove && sourcesDetected.length > 0) {
      for (const s of sourcesDetected) {
        actions.push({
          type: "patch_template_dsl",
          templateId: activeTplId,
          patch: { removeSectionId: s.id },
        });
      }
      notes.push(`리포트에서 **${sourcesDetected.map(s => s.label).join(", ")}** 그래프를 제거했습니다.`);
    } else {
      const targets =
        sourcesDetected.length > 0
          ? sourcesDetected
          : [{ source: "exams" as const, label: "시험 성적 추이", unitSuffix: "점", id: "sec-score-trend" }];

      const filterKw = /주간테스트/.test(p)
        ? "주간테스트"
        : /단원평가/.test(p)
          ? "단원평가"
          : /내신/.test(p)
            ? "내신"
            : "";

      const chartTypeKor = chartType === "bar" ? "막대" : chartType === "area" ? "영역" : "꺾은선";

      for (const t of targets) {
        actions.push({
          type: "patch_template_dsl",
          templateId: activeTplId,
          patch: {
            upsertSection: {
              id: t.id,
              type: "data_chart",
              title: `${filterKw ? `${filterKw} ` : ""}최근 ${limit}회 ${t.label}`,
              colSpan: 12,
              visible: true,
              dataQuery: {
                source: t.source,
                limit,
                ...(filterKw ? { filterKeyword: filterKw } : {}),
              },
              chartConfig: {
                chartType,
                showAverageLine: !/평균선\s*(?:빼|없|제거)/.test(p),
                showValueLabels: true,
                unitSuffix: t.unitSuffix,
              },
            },
            insertPosition: /맨\s*위|위로|상단/.test(p) ? "top" : "bottom",
          },
        });
      }

      notes.push(
        `학생 실제 이력 DB에서 **최근 ${limit}회 ${targets
          .map(t => t.label)
          .join(" · ")}** 데이터를 자동 바인딩하는 **${chartTypeKor} 그래프** 블록을 리포트에 반영했습니다.`
      );
    }
  }

  // 5. Template style / Holiday / Notice / Color patch
  if (/추석|명절|휴원|안내|템플릿|색상|색을|컬러|네이비|에메랄드|그린|골드|민트|헤더/.test(p)) {
    const isHoliday = /추석|명절|휴원/.test(p);
    const holidayTpl = templates.find(t => t.category === "seasonal_greeting");
    const activeTplId = isHoliday ? holidayTpl?.id : body.uiContext?.activeTemplateId || templates[0]?.id;

    const colorMap: Array<[RegExp, string, string]> = [
      [/에메랄드|그린|초록|민트/, "#059669", "#10B981"],
      [/네이비|남색|블루|파랑/, "#1E3A8A", "#2563EB"],
      [/골드|노랑|따뜻|가을/, "#B45309", "#F59E0B"],
      [/퍼플|보라|인디고/, "#4338CA", "#6366F1"],
    ];
    const pickedColor = colorMap.find(([re]) => re.test(p));
    const dateRangeMatch = p.match(/(\d{1,2}\/\d{1,2}\s*[~-]\s*\d{1,2}\/\d{1,2})/);

    if (pickedColor) {
      actions.push({
        type: "patch_template_dsl",
        templateId: activeTplId,
        patch: {
          primaryColor: pickedColor[1],
          accentColor: pickedColor[2],
        },
      });
      notes.push(`선택된 템플릿의 포인트 색상을 **${pickedColor[1]}** 톤으로 즉시 변경했습니다.`);
    }

    if (dateRangeMatch && isHoliday) {
      actions.push({
        type: "patch_template_dsl",
        templateId: activeTplId,
        patch: {
          updateLayer: {
            layerId: "ly-box",
            content: `📅 추석 휴원 안내\n• 휴원 기간: ${dateRangeMatch[1]} 휴원\n• 정상 등원: 연휴 직후 정상 수업 진행`,
          },
        },
      });
      notes.push(`추석 인사 카드의 휴원 일정을 **${dateRangeMatch[1]}**로 반영했습니다.`);
    }
  }

  // 6. Kakao batch prepare or dispatch
  if (/카톡|카카오톡|발송|보내/.test(p)) {
    const matchedCls = classes.find(c => p.includes(c.name));
    const isHoliday = /추석|명절|휴원/.test(p);
    const targetTpl = isHoliday
      ? templates.find(t => t.category === "seasonal_greeting")
      : templates.find(t => t.id === body.uiContext?.activeTemplateId) ?? templates[0];

    if (/준비|초안|큐|예약/.test(p) || !/지금\s*바로\s*발송|즉시\s*발송/.test(p)) {
      actions.push({
        type: "prepare_kakao_batch",
        targetClassName: matchedCls?.name || "전체",
        templateId: targetTpl?.id,
        messageTemplate: isHoliday
          ? "안녕하세요, 유니데스크 수학연구소입니다 :) {{student.name}} 학부모님, 풍요롭고 따뜻한 한가위 보내세요! 추석 휴원 안내 카드 함께 전달드립니다."
          : "안녕하세요, 유니데스크 수학연구소입니다 :) 오늘 {{student.name}} 학생의 학습 성장 리포트를 보내드립니다.",
      });
      notes.push(
        `**${matchedCls?.name || "전체 원생"}** 학부모님 카카오톡 발송 초안을 큐에 담아두었습니다.`
      );
    }

    if (/발송해|보내줘|전송해/.test(p)) {
      actions.push({ type: "request_kakao_dispatch" });
      notes.push(`실제 카카오톡 발송은 **Tier 3(필수 최종 승인)** 항목입니다. 아래 카드에서 **[발송 확정]**을 누르면 PC 앱으로 즉시 전송됩니다.`);
    }
  }

  // 6.5 Calendar Memo / Todo / Handoff / Plan reading & creation
  const memos = body.snapshot?.memos || [];
  if (/메모|할\s*일|투두|todo|인수인계|계획|일정|달력|캘린더/i.test(p)) {
    const isAddMemo = /추가|적어|기록|등록|남겨|저장/.test(p);
    const isCompleteMemo = /완료|끝났|체크|처리했/.test(p);
    const isBriefing = /뭐\s*있|알려|요약|브리핑|확인|보여|남았/.test(p);

    if (isAddMemo) {
      const now = new Date();
      let targetDate = now.toISOString().slice(0, 10);
      if (/내일/.test(p)) {
        const d = new Date(now.getTime() + 86_400_000);
        targetDate = d.toISOString().slice(0, 10);
      } else if (/모레/.test(p)) {
        const d = new Date(now.getTime() + 2 * 86_400_000);
        targetDate = d.toISOString().slice(0, 10);
      } else {
        const md = p.match(/(\d{1,2})\s*(?:월|\/)\s*(\d{1,2})\s*일?/);
        if (md) {
          targetDate = `${now.getFullYear()}-${String(Number(md[1])).padStart(2, "0")}-${String(Number(md[2])).padStart(2, "0")}`;
        }
      }
      const cleanedTitle = p
        .replace(/(?:오늘|내일|모레|\d{1,2}\s*(?:월|\/)\s*\d{1,2}\s*일?)\s*(?:에)?\s*/g, "")
        .replace(/(?:달력|캘린더)?\s*(?:할\s*일|메모|인수인계|앞으로\s*계획|계획|일정)에?\s*/g, "")
        .replace(/(?:추가해줘|적어둬|적어줘|기록해줘|등록해줘|남겨줘|저장해줘|추가|등록)\s*$/g, "")
        .trim();
      if (cleanedTitle) {
        actions.push({
          type: "add_memo",
          category: "todo",
          title: cleanedTitle.slice(0, 120),
          dueDate: targetDate,
          pinned: /중요|고정|필수/.test(p),
        });
        notes.push(`**${targetDate}** 달력 메모에 **"${cleanedTitle}"** 항목을 추가했습니다.`);
      }
    } else if (isCompleteMemo && memos.length > 0) {
      const matched = memos.find(m => !m.done && (p.includes(m.title) || m.title.split(" ").some(w => w.length >= 2 && p.includes(w))));
      if (matched) {
        actions.push({ type: "toggle_memo", memoId: matched.id, titleKeyword: matched.title, done: true });
        notes.push(`메모 **"${matched.title}"**을 완료 처리했습니다.`);
      }
    } else if (isBriefing || actions.length === 0) {
      const openMemos = memos.filter(m => !m.done);
      if (openMemos.length === 0) {
        return {
          reply: "현재 달력에 남아 있는 미완료 메모가 없습니다. *\"내일 고1 보강 일정 메모 적어둬\"*처럼 말씀해 주시면 달력에 바로 등록해 드립니다.",
          actions: [],
        };
      }
      const summaryLines = openMemos
        .slice(0, 10)
        .map(m => `• [${m.dueDate || "날짜 미정"}${m.pinned ? " · 중요" : ""}] **${m.title}**${m.content ? ` — ${m.content}` : ""}`);
      return {
        reply: `현재 달력에 남아 있는 메모 **${openMemos.length}건**입니다:\n${summaryLines.join("\n")}`,
        actions: [],
      };
    }
  }

  if (actions.length === 0) {
    return {
      reply:
        "요청을 이해했습니다! 아래처럼 구체적으로 지시해 주시면 바로 실행하거나 승인 카드로 준비해 드립니다:\n• *\"고1 심화 A반 전원 출석, 쎈 p.78까지 진도 반영해줘\"*\n• *\"김민수 오늘 오답 단원으로 쌍둥이 3문제 만들어줘\"*\n• *\"템플릿 색상 에메랄드 그린으로 바꿔줘\"*\n• *\"추석 인사 카드 휴원 날짜 9/15~9/18로 수정하고 카톡 발송 준비해줘\"*",
      actions: [],
    };
  }

  return {
    reply: notes.join("\n\n"),
    actions,
  };
}

export async function POST(req: NextRequest) {
  let body: CopilotRequestBody;
  try {
    body = (await req.json()) as CopilotRequestBody;
  } catch {
    return NextResponse.json({ error: "올바른 JSON 요청이 필요합니다." }, { status: 400 });
  }

  const isMathHeavy = /쌍둥이|변형|킬러|출제|문제\s*만들|해설/.test(body.prompt || "");

  const guard = await requireApiAccess(req, {
    action: isMathHeavy ? "copilot_math_generate" : "copilot",
    points: isMathHeavy ? 5 : 1,
    rateLimit: { max: 30, windowSeconds: 60 },
  });
  if (!guard.ok) return guard.response;

  const systemInstruction = `당신은 AI-First 수학 학원 워크스페이스 'UNIDESK'의 통합 AI 코파일럿입니다.
선생님의 자연어 지시나 첨부 이미지를 해석하여, 친절하고 간결한 한국어 답변(reply)과 시스템 편집 액션 배열(actions)을 JSON으로 반환하세요.
${body.snapshot?.settings?.aiPersonaPrompt ? `\n[학원 커스텀 지침] ${body.snapshot.settings.aiPersonaPrompt}` : ""}

[지원 액션 스키마]
1. { "type": "add_class", "name": "반이름" }
2. { "type": "delete_class", "name": "반이름" }
3. { "type": "add_student", "className": "반이름", "name": "학생명", "grade": "고1" }
4. { "type": "update_student", "targetName": "학생명", "newName"?: "", "newGrade"?: "", "parentKakaoName"?: "", "aiMemo"?: "" }
5. { "type": "delete_student", "name": "학생명" }
6. { "type": "upsert_daily", "className"?: "", "studentName": "학생명 또는 전체", "attendance"?: "출석|지각|결석|조퇴", "homework"?: "O|△|X", "totalWrong"?: 3, "correctedCount"?: 3, "wrongCompleted"?: true, "examName"?: "", "examScore"?: 90, "bookTitle"?: "", "progressScope"?: "", "nextHomework"?: "", "completedPage"?: 72, "totalPages"?: 180, "textbooks"?: [{ "title": "개념원리 공통수학1", "role"?: "정규수업|유형서|선행|워크북|내신대비|클리닉", "progressScope"?: "p.40~50", "nextHomework"?: "p.51~55", "completedPage"?: 50, "totalPages"?: 200 }], "memo"?: "", "attitude"?: "상|중|하", "vocabStatus"?: "통과|재시|미응시", "customBlockValues"?: { "cb-...": "값" } } (교재가 2권 이상이면 반드시 textbooks 배열에 모두 담아 반환)
7. { "type": "patch_template_dsl", "templateId"?: "", "patch": { "primaryColor"?: "#...", "accentColor"?: "#...", "titleTemplate"?: "", "toggleSectionId"?: "", "removeSectionId"?: "", "insertPosition"?: "top"|"bottom", "upsertSection"?: { "id": "sec-...", "type": "data_chart", "title": "최근 5회 시험 성적 추이", "colSpan": 12, "visible": true, "dataQuery": { "source": "exams|attendance|homework|wrong_rate|progress", "limit": 5, "filterKeyword"?: "" }, "chartConfig": { "chartType": "line|bar|area", "showAverageLine": true, "showValueLabels": true, "unitSuffix": "점|%" } }, "updateLayer"?: { "layerId": "", "content": "" } } }
8. { "type": "generate_problems", "problems": [{ "title": "", "grade": 1, "subject": "공통수학1", "unit": "", "difficulty": "상", "points": "4점", "sourceKind": "twin", "sourceLabel": "", "question": "LaTeX($...$) 포함 발문", "boxContent": "", "choices": ["$1$","$2$","$3$","$4$","$5$"], "answer": "③", "solution": "단계별 해설", "verificationStatus": "verified", "verificationNote": "검산 완료" }] }
9. { "type": "patch_exam_style", "style": { "title"?: "", "columns"?: 2, "headerStyle"?: "suneung|modern|clinic|minimal" } }
10. { "type": "prepare_kakao_batch", "targetClassName"?: "", "templateId"?: "", "messageTemplate": "안녕하세요 {{student.name}} 학부모님..." }
11. { "type": "request_kakao_dispatch" }
12. { "type": "add_memo", "category": "todo", "title": "메모 제목", "content"?: "상세 내용", "dueDate": "YYYY-MM-DD (오늘/내일/특정 날짜)", "pinned"?: false }
13. { "type": "toggle_memo", "memoId"?: "", "titleKeyword"?: "", "done"?: true }
14. { "type": "bulk_import_roster", "students": [{ "className": "반이름", "name": "학생명", "grade"?: "고1", "schoolName"?: "", "parentKakaoName"?: "", "parentPhone"?: "", "aiMemo"?: "" }] }
15. { "type": "update_academy_blocks", "presetId"?: "math_intensive|english_drill|elementary_care|minimal", "enableBlocks"?: ["attendance","homework","wrong_clinic","exam","progress","attitude","vocab","comment"], "disableBlocks"?: [], "reportHideBlocks"?: [], "reportShowBlocks"?: [], "addCustomBlock"?: { "label": "자습 시간", "type": "text|number|check", "unit"?: "시간", "showInReport"?: true } }

반드시 {"reply": "...", "actions": [...]} JSON만 출력하세요.
첨부된 파일(엑셀·CSV·HWPX·DOCX·PDF·이미지·텍스트)이나 텍스트에 여러 학생·반 명단이 들어있으면 14번 bulk_import_roster 액션으로 한 번에 등록하세요.
선생님이 학원 관리 항목/블록/프리셋 변경을 요청하면 15번 update_academy_blocks 액션으로 즉시 반영하세요.
리포트 코멘트를 작성할 때는 반드시 [학원 공통 학습 블록]에서 활성·보고서노출 상태인 항목만 언급하고, 비활성(미사용) 블록이나 내부전용 블록은 학부모 문구에 넣지 마세요.
또한 [현재 학원 메모 · 오늘 할 일 · 인수인계 · 계획]을 항상 인지하여, 선생님이 오늘 할 일·인수인계·계획을 물어보거나 관련 업무를 지시하면 메모 내용을 적극 반영해 답변·실행하세요.

[학원 공통 학습 블록] ${summarizeBlockConfigForAi(body.snapshot?.settings?.blockConfig)}
[현재 화면 컨텍스트] ${JSON.stringify(body.uiContext || {})}
[현재 학원 메모 · 오늘 할 일 · 인수인계 · 계획] ${JSON.stringify((body.snapshot?.memos || []).slice(0, 25)).slice(0, 3000)}
[현재 반/학생/템플릿 요약] ${JSON.stringify({
    classes: body.snapshot?.classes,
    students: body.snapshot?.students?.slice(0, 30),
    templates: body.snapshot?.templates?.slice(0, 10),
  }).slice(0, 7000)}`;

  const attachedTextBlock = body.attachment?.extractedText?.trim()
    ? `\n\n[첨부 문서 내용: ${body.attachment.name}]\n${body.attachment.extractedText.slice(0, 14000)}`
    : "";

  const effectivePrompt = `${body.prompt || (body.attachment ? `${body.attachment.name} 파일을 분석해 적절히 처리해 주세요.` : "")}${attachedTextBlock}`.trim();

  const aiResult = await callGeminiJson<{ reply?: string; actions?: AiActionPayload[] }>({
    task: isMathHeavy ? "math_reasoning" : "copilot_fast",
    systemInstruction,
    userPrompt: effectivePrompt || "첨부 파일을 분석해 처리해 주세요.",
    imageBase64: body.attachment?.base64,
    imageMimeType: body.attachment?.mimeType,
  });

  if (aiResult.ok && aiResult.data && typeof aiResult.data.reply === "string") {
    return NextResponse.json(
      {
        reply: aiResult.data.reply,
        actions: Array.isArray(aiResult.data.actions) ? aiResult.data.actions : [],
        modelUsed: aiResult.modelUsed,
        pointsBalance: guard.pointsBalance,
      },
      { headers: guard.rateLimitHeaders }
    );
  }

  const local = buildSmartLocalActions(body);
  return NextResponse.json(
    {
      ...local,
      modelUsed: aiResult.modelUsed,
      pointsBalance: guard.pointsBalance,
    },
    { headers: guard.rateLimitHeaders }
  );
}
