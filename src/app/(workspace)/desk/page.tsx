"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import dayjs from "dayjs";
import "dayjs/locale/ko";
import { ArrowUpRight, Check, Pin } from "lucide-react";
import { useUnidesk } from "@/core/store/UnideskStoreProvider";
import { todayIso } from "@/core/data/seed-data";
import { isBlockEnabled, normalizeBlockConfig } from "@/core/blocks/academy-blocks";
import { ScrambleText } from "@/components/motion/MathiPrimitives";
import { MobileDeskView } from "@/components/mobile/MobileDeskView";
import { useIsMobile } from "@/core/hooks/useIsMobile";

dayjs.locale("ko");

export default function TodayDeskPage() {
  const isMobile = useIsMobile();
  if (isMobile) return <MobileDeskView />;
  return <DesktopTodayDeskPage />;
}

function DesktopTodayDeskPage() {
  const {
    state,
    hydrated,
    sendCopilotPrompt,
    copilotBusy,
    setCopilotOpen,
    pushCopilotGuideOnce,
    toggleMemoDirect,
  } = useUnidesk();
  const [quickCmd, setQuickCmd] = useState("");

  useEffect(() => {
    if (!hydrated) return;
    if (state.classes.length === 0 || state.students.length === 0) {
      setCopilotOpen(true);
      pushCopilotGuideOnce(
        "guide-empty-roster",
        "아직 등록된 **학생이나 반**이 없습니다! 하나하나 입력하지 마시고, 아래 **클립(📎) 버튼**이나 **이 채팅창에 파일을 바로 끌어다 놓으세요**.\n\n**한 번에 등록 가능한 파일:**\n• **엑셀(`.xlsx`/`.xls`) · CSV** — 반·학생·학교·연락처 자동 인식\n• **한글(`.hwpx`) · 워드(`.docx`)** — 문서 속 명단표 즉시 추출\n• **PDF · 출석부/카톡 사진(`.jpg`/`.png`/`.heic`)** — AI 자동 판독\n• **카톡·메모 붙여넣기** — 예: *\"고1 심화 A반: 홍길동(세화고), 김영희(반포고)\"*"
      );
    }
  }, [hydrated, state.classes.length, state.students.length, setCopilotOpen, pushCopilotGuideOnce]);
  const today = todayIso();
  const todayDow = dayjs().day() === 0 ? 7 : dayjs().day();

  const todayClasses = state.classes.filter(c => c.scheduleDays.includes(todayDow));
  const todayClassIds = new Set(todayClasses.map(c => c.id));
  const todayStudents = state.students.filter(s => todayClassIds.has(s.classId));

  const recordByStudent = new Map(
    state.dailyRecords.filter(r => r.date === today).map(r => [r.studentId, r])
  );

  const blockConfig = useMemo(
    () => normalizeBlockConfig(state.settings.blockConfig),
    [state.settings.blockConfig]
  );
  const attEnabled = isBlockEnabled(blockConfig, "attendance");
  const hwEnabled = isBlockEnabled(blockConfig, "homework");
  const wrongEnabled = isBlockEnabled(blockConfig, "wrong_clinic");
  const examEnabled = isBlockEnabled(blockConfig, "exam");
  const vocabEnabled = isBlockEnabled(blockConfig, "vocab");
  const attitudeEnabled = isBlockEnabled(blockConfig, "attitude");

  const missingRecords = todayStudents.filter(s => !recordByStudent.get(s.id)?.attendance);
  const unfinishedWrongStudents = state.students.filter(s => {
    const r = recordByStudent.get(s.id);
    return r && r.totalWrong > 0 && !r.wrongCompleted;
  });
  const incompleteHomeworkStudents = todayStudents.filter(s => {
    const hw = recordByStudent.get(s.id)?.homework;
    return hw === "△" || hw === "X";
  });
  const vocabRetestStudents = todayStudents.filter(s => {
    const v = recordByStudent.get(s.id)?.vocabStatus;
    return v === "재시" || v === "미응시";
  });
  const testedTodayStudents = todayStudents.filter(
    s => (recordByStudent.get(s.id)?.exams?.length || 0) > 0
  );
  const lowAttitudeStudents = todayStudents.filter(
    s => recordByStudent.get(s.id)?.attitude === "하"
  );
  const pendingKakao = state.kakaoJobs.filter(j => j.status === "draft" || j.status === "approved");

  // Dynamic 4-column KPI strip aligned with the academy's enabled blocks
  const deskKpis = useMemo(() => {
    const middleSlots: Array<{
      label: string;
      value: string;
      unit: string;
      sub: string;
      highlight?: boolean;
    }> = [];

    if (attEnabled) {
      middleSlots.push({
        label: "출결 · 기록 미입력",
        value: String(missingRecords.length).padStart(2, "0"),
        unit: "명",
        sub: missingRecords.length ? missingRecords.map(s => s.name).join(", ") : "전원 입력 완료",
        highlight: missingRecords.length > 0,
      });
    }
    if (wrongEnabled) {
      middleSlots.push({
        label: "오답 클리닉 필요",
        value: String(unfinishedWrongStudents.length).padStart(2, "0"),
        unit: "명",
        sub: unfinishedWrongStudents.slice(0, 3).map(s => s.name).join(", ") || "모두 오답 완료",
        highlight: unfinishedWrongStudents.length > 0,
      });
    }
    if (vocabEnabled) {
      middleSlots.push({
        label: "단어 · 암기 재시",
        value: String(vocabRetestStudents.length).padStart(2, "0"),
        unit: "명",
        sub: vocabRetestStudents.slice(0, 3).map(s => s.name).join(", ") || "전원 통과",
        highlight: vocabRetestStudents.length > 0,
      });
    }
    if (hwEnabled) {
      middleSlots.push({
        label: "과제 미이행",
        value: String(incompleteHomeworkStudents.length).padStart(2, "0"),
        unit: "명",
        sub: incompleteHomeworkStudents.slice(0, 3).map(s => s.name).join(", ") || "전원 과제 완료",
        highlight: incompleteHomeworkStudents.length > 0,
      });
    }
    if (attitudeEnabled) {
      middleSlots.push({
        label: "태도 · 집중 점검",
        value: String(lowAttitudeStudents.length).padStart(2, "0"),
        unit: "명",
        sub: lowAttitudeStudents.slice(0, 3).map(s => s.name).join(", ") || "수업 태도 양호",
        highlight: lowAttitudeStudents.length > 0,
      });
    }
    if (examEnabled) {
      middleSlots.push({
        label: "오늘 테스트 응시",
        value: String(testedTodayStudents.length).padStart(2, "0"),
        unit: "명",
        sub: testedTodayStudents.length ? "성적 자동 누적 중" : "오늘 시험 기록 없음",
      });
    }

    const pickedMiddle = middleSlots.slice(0, 2);
    while (pickedMiddle.length < 2) {
      pickedMiddle.push({
        label: "등록 재원생",
        value: String(state.students.length).padStart(2, "0"),
        unit: "명",
        sub: `전체 ${state.classes.length}개 반 운영 중`,
      });
    }

    const allFour = [
      {
        label: "오늘 수업 반",
        value: String(todayClasses.length).padStart(2, "0"),
        unit: "개 반",
        sub: `총 ${todayStudents.length}명 예정`,
      },
      ...pickedMiddle,
      {
        label: "카톡 발송 대기",
        value: String(pendingKakao.length).padStart(2, "0"),
        unit: "건",
        sub: "승인 후 PC 브리지 자동 전송",
      },
    ];

    return allFour.map((item, idx) => ({
      no: String(idx + 1).padStart(2, "0"),
      ...item,
    }));
  }, [
    attEnabled,
    wrongEnabled,
    vocabEnabled,
    hwEnabled,
    attitudeEnabled,
    examEnabled,
    missingRecords,
    unfinishedWrongStudents,
    vocabRetestStudents,
    incompleteHomeworkStudents,
    lowAttitudeStudents,
    testedTodayStudents,
    todayClasses.length,
    todayStudents.length,
    pendingKakao.length,
    state.students.length,
    state.classes.length,
  ]);

  // Live automatic briefing synthesized from today's classes, records, and calendar memos
  const briefing = useMemo(() => {
    const allMemos = state.memos || [];
    const getDate = (m: (typeof allMemos)[number]) =>
      m.dueDate && /^\d{4}-\d{2}-\d{2}$/.test(m.dueDate)
        ? m.dueDate
        : m.createdAt.slice(0, 10);

    const openMemos = allMemos.filter(m => !m.done);
    const overdueMemos = openMemos
      .filter(m => getDate(m) < today)
      .sort((a, b) => getDate(a).localeCompare(getDate(b)));
    const todayMemos = openMemos
      .filter(m => getDate(m) === today)
      .sort((a, b) => Number(b.pinned) - Number(a.pinned));
    const pinnedUpcoming = openMemos
      .filter(m => m.pinned && getDate(m) > today)
      .sort((a, b) => getDate(a).localeCompare(getDate(b)));
    const weekEnd = dayjs(today).add(7, "day").format("YYYY-MM-DD");
    const upcomingMemos = openMemos
      .filter(m => !m.pinned && getDate(m) > today && getDate(m) <= weekEnd)
      .sort((a, b) => getDate(a).localeCompare(getDate(b)));

    const priorityMemos = [
      ...overdueMemos.map(m => ({ memo: m, tag: "지연", date: getDate(m), urgent: true })),
      ...todayMemos.map(m => ({ memo: m, tag: "오늘", date: getDate(m), urgent: true })),
      ...pinnedUpcoming.map(m => ({ memo: m, tag: "고정", date: getDate(m), urgent: false })),
      ...upcomingMemos.map(m => {
        const diff = dayjs(getDate(m)).diff(dayjs(today), "day");
        return { memo: m, tag: `D-${diff}`, date: getDate(m), urgent: false };
      }),
    ];

    const summaryParts: string[] = [];
    if (state.classes.length === 0 || state.students.length === 0) {
      summaryParts.push("아직 등록된 반·학생이 없습니다. 우측 AI 코파일럿에 명단 파일(엑셀·한글·PDF·사진)을 올려 시작하세요.");
    } else {
      if (todayClasses.length > 0) {
        summaryParts.push(
          `오늘 예정 수업은 ${todayClasses.map(c => c.name).join(", ")} (총 ${todayStudents.length}명)입니다.`
        );
      } else {
        summaryParts.push("오늘 예정된 정규 수업은 없습니다.");
      }
      if (attEnabled && missingRecords.length > 0) {
        summaryParts.push(`출결·기록 미입력 ${missingRecords.length}명`);
      }
      if (wrongEnabled && unfinishedWrongStudents.length > 0) {
        summaryParts.push(`오답 클리닉 필요 ${unfinishedWrongStudents.length}명`);
      }
      if (vocabEnabled && vocabRetestStudents.length > 0) {
        summaryParts.push(`단어 재시·미응시 ${vocabRetestStudents.length}명`);
      }
      if (hwEnabled && incompleteHomeworkStudents.length > 0) {
        summaryParts.push(`과제 미이행 ${incompleteHomeworkStudents.length}명`);
      }
      if (pendingKakao.length > 0) {
        summaryParts.push(`카톡 발송 대기 ${pendingKakao.length}건`);
      }
    }

    return {
      headline: summaryParts.join(" · "),
      overdueCount: overdueMemos.length,
      todayCount: todayMemos.length,
      upcomingCount: pinnedUpcoming.length + upcomingMemos.length,
      priorityMemos: priorityMemos.slice(0, 6),
      totalOpenMemos: openMemos.length,
    };
  }, [
    state.memos,
    state.classes.length,
    state.students.length,
    today,
    todayClasses,
    todayStudents.length,
    attEnabled,
    wrongEnabled,
    vocabEnabled,
    hwEnabled,
    missingRecords.length,
    unfinishedWrongStudents.length,
    vocabRetestStudents.length,
    incompleteHomeworkStudents.length,
    pendingKakao.length,
  ]);

  async function handleQuickRun(e: React.FormEvent) {
    e.preventDefault();
    if (!quickCmd.trim() || copilotBusy) return;
    setCopilotOpen(true);
    const text = quickCmd;
    setQuickCmd("");
    await sendCopilotPrompt(text);
  }

  return (
    <div className="space-y-10">
      {/* Editorial Header + 1-Line Underline AI Command */}
      <section className="border-b border-[#E8E8E8] pb-8">
        <div className="flex flex-wrap items-center justify-between gap-2 font-mono-tabular text-[11px] text-[#757575]">
          <span className="inline-flex items-center gap-2">
            <span className="inline-block h-1.5 w-1.5 bg-accent" />
            01 — <ScrambleText text="TODAY DESK" />
          </span>
          <span>{dayjs().format("YYYY.MM.DD (ddd)")}</span>
        </div>

        <div className="mt-4 flex flex-col justify-between gap-6 lg:flex-row lg:items-end">
          <div>
            <h1 className="text-2xl font-semibold tracking-[-0.03em] text-black sm:text-[32px] sm:leading-[1.2]">
              {state.settings.directorName} 선생님,
              <br />
              오늘 수업을 AI가 정리해 두었습니다.
            </h1>
          </div>
          <div className="flex items-center gap-5 text-xs">
            <Link
              href="/students"
              className="inline-flex items-center gap-1 text-[#757575] transition-colors hover:text-black"
            >
              학생 시트 <ArrowUpRight size={13} />
            </Link>
            <Link
              href="/analytics"
              className="inline-flex items-center gap-1 text-[#757575] transition-colors hover:text-black"
            >
              데이터 분석 <ArrowUpRight size={13} />
            </Link>
            <Link
              href="/studio"
              className="inline-flex items-center gap-1 bg-black px-4 py-2 font-medium text-white transition-colors hover:bg-accent-hover hover:text-accent-hover-fg"
            >
              AI 템플릿 <ArrowUpRight size={13} />
            </Link>
          </div>
        </div>

        {/* Minimal Underline Command Input */}
        <form onSubmit={handleQuickRun} className="mt-7 flex items-center gap-3 border-b border-black pb-2.5">
          <span className="font-mono-tabular text-xs font-semibold text-accent">AI &gt;</span>
          <input
            type="text"
            value={quickCmd}
            onChange={e => setQuickCmd(e.target.value)}
            placeholder='한 줄로 바로 지시하세요 — 예: "고1 심화 A반 전원 출석, 쎈 p.78 진도 반영하고 카톡 준비해줘"'
            className="flex-1 bg-transparent text-sm text-black placeholder:text-[#A9A9A9] focus:outline-none"
          />
          <button
            type="submit"
            disabled={copilotBusy || !quickCmd.trim()}
            className="bg-black px-4 py-1.5 font-mono-tabular text-[11px] font-medium text-white transition-colors hover:bg-accent-hover hover:text-accent-hover-fg disabled:opacity-25"
          >
            EXECUTE
          </button>
        </form>
      </section>

      {/* Hairline 4-Column Tabular KPI Strip (Adapts dynamically to Academy Blocks) */}
      <section className="grid grid-cols-2 border-b border-[#E8E8E8] pb-8 lg:grid-cols-4">
        {deskKpis.map((kpi, i) => (
          <div
            key={kpi.no}
            className={`py-2 pr-6 ${i > 0 ? "lg:border-l lg:border-[#E8E8E8] lg:pl-6" : ""}`}
          >
            <div className="flex items-center justify-between font-mono-tabular text-[10px] text-[#A9A9A9]">
              <span>{kpi.no}</span>
              <span>{kpi.label}</span>
            </div>
            <div className="mt-3 flex items-baseline gap-1.5">
              <span
                className={`font-mono-tabular text-4xl font-semibold tracking-[-0.04em] ${
                  kpi.highlight ? "text-accent" : "text-black"
                }`}
              >
                {kpi.value}
              </span>
              <span className="text-xs text-[#757575]">{kpi.unit}</span>
            </div>
            <p className="mt-2 truncate text-[11px] text-[#757575]">{kpi.sub}</p>
          </div>
        ))}
      </section>

      {/* Seamless Editorial Today Briefing */}
      <section>
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E8E8E8] pb-3">
          <div className="flex items-center gap-2 font-mono-tabular text-[11px]">
            <span className="inline-block h-1.5 w-1.5 bg-accent" />
            <span className="font-semibold text-black">TODAY BRIEFING</span>
          </div>
          <div className="flex items-center gap-4 font-mono-tabular text-[11px]">
            <span className="text-[#A9A9A9]">
              오늘·지연{" "}
              <strong
                className={
                  briefing.todayCount + briefing.overdueCount > 0 ? "text-accent" : "text-[#555555]"
                }
              >
                {briefing.todayCount + briefing.overdueCount}
              </strong>
              {" / "}예정 <strong className="text-[#555555]">{briefing.upcomingCount}</strong>
            </span>
            <Link
              href="/memo"
              className="text-[#757575] transition-colors hover:text-black"
            >
              달력 보기 →
            </Link>
          </div>
        </div>

        <p className="py-5 text-sm leading-relaxed text-[#222222]">
          {briefing.headline}
        </p>

        {briefing.priorityMemos.length > 0 ? (
          <div className="mathi-index-list border-t border-[#E8E8E8]">
            {briefing.priorityMemos.map(({ memo, tag, date, urgent }) => (
              <div
                key={memo.id}
                className="mathi-index-row flex items-start justify-between gap-4 border-b border-[#E8E8E8] py-3.5"
              >
                <div className="flex min-w-0 flex-1 items-start gap-3">
                  <button
                    type="button"
                    onClick={() => toggleMemoDirect(memo.id)}
                    aria-label="완료 표시"
                    className="mt-0.5 inline-flex h-4 w-4 shrink-0 items-center justify-center border border-[#D1D1D1] text-transparent transition-colors hover:border-accent hover:text-accent"
                  >
                    <Check size={10} strokeWidth={2.5} />
                  </button>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span
                        className={`shrink-0 font-mono-tabular text-[10px] font-semibold ${
                          urgent ? "text-accent" : "text-[#757575]"
                        }`}
                      >
                        {tag}
                      </span>
                      {memo.pinned && <Pin size={10} className="shrink-0 text-accent" />}
                      <span className="truncate text-xs font-medium text-black">{memo.title}</span>
                    </div>
                    {memo.content && (
                      <p className="mt-1 line-clamp-1 text-[11px] text-[#757575]">
                        {memo.content}
                      </p>
                    )}
                  </div>
                </div>
                <span className="shrink-0 font-mono-tabular text-[11px] text-[#A9A9A9]">
                  {dayjs(date).format("MM.DD")}
                </span>
              </div>
            ))}
          </div>
        ) : (
          <div className="flex items-center justify-between border-t border-[#E8E8E8] py-4 text-xs text-[#757575]">
            <span>오늘과 다가오는 7일 이내에 남은 메모·인수인계 항목이 없습니다.</span>
            <Link
              href="/memo"
              className="shrink-0 font-mono-tabular text-[11px] text-[#757575] transition-colors hover:text-black"
            >
              일정 추가 →
            </Link>
          </div>
        )}
      </section>
    </div>
  );
}
