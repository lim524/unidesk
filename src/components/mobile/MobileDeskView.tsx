"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import dayjs from "dayjs";
import "dayjs/locale/ko";
import {
  ArrowRight,
  ArrowUpRight,
  Check,
  FileSpreadsheet,
  Grid2x2,
  Pin,
  Sparkles,
  Users,
} from "lucide-react";
import { useUnidesk } from "@/core/store/UnideskStoreProvider";
import { todayIso } from "@/core/data/seed-data";
import { isBlockEnabled, normalizeBlockConfig } from "@/core/blocks/academy-blocks";

dayjs.locale("ko");

export function MobileDeskView() {
  const {
    state,
    sendCopilotPrompt,
    copilotBusy,
    setCopilotOpen,
    toggleMemoDirect,
  } = useUnidesk();
  const [quickCmd, setQuickCmd] = useState("");

  const today = todayIso();
  const todayDow = dayjs().day() === 0 ? 7 : dayjs().day();

  const todayClasses = useMemo(
    () => state.classes.filter(c => c.scheduleDays.includes(todayDow)),
    [state.classes, todayDow]
  );
  const todayClassIds = useMemo(() => new Set(todayClasses.map(c => c.id)), [todayClasses]);
  const todayStudents = useMemo(
    () => state.students.filter(s => todayClassIds.has(s.classId)),
    [state.students, todayClassIds]
  );

  const recordByStudent = useMemo(
    () => new Map(state.dailyRecords.filter(r => r.date === today).map(r => [r.studentId, r])),
    [state.dailyRecords, today]
  );

  const blockConfig = useMemo(
    () => normalizeBlockConfig(state.settings.blockConfig),
    [state.settings.blockConfig]
  );
  const attEnabled = isBlockEnabled(blockConfig, "attendance");
  const wrongEnabled = isBlockEnabled(blockConfig, "wrong_clinic");
  const hwEnabled = isBlockEnabled(blockConfig, "homework");

  const missingRecords = todayStudents.filter(s => !recordByStudent.get(s.id)?.attendance);
  const unfinishedWrongStudents = state.students.filter(s => {
    const r = recordByStudent.get(s.id);
    return r && r.totalWrong > 0 && !r.wrongCompleted;
  });
  const incompleteHomeworkStudents = todayStudents.filter(s => {
    const hw = recordByStudent.get(s.id)?.homework;
    return hw === "△" || hw === "X";
  });
  const pendingKakao = state.kakaoJobs.filter(j => j.status === "draft" || j.status === "approved");

  const priorityMemos = useMemo(() => {
    const allMemos = state.memos || [];
    const getDate = (m: (typeof allMemos)[number]) =>
      m.dueDate && /^\d{4}-\d{2}-\d{2}$/.test(m.dueDate)
        ? m.dueDate
        : m.createdAt.slice(0, 10);

    const openMemos = allMemos.filter(m => !m.done);
    const overdue = openMemos
      .filter(m => getDate(m) < today)
      .sort((a, b) => getDate(a).localeCompare(getDate(b)));
    const dueToday = openMemos
      .filter(m => getDate(m) === today)
      .sort((a, b) => Number(b.pinned) - Number(a.pinned));
    const pinnedUpcoming = openMemos
      .filter(m => m.pinned && getDate(m) > today)
      .sort((a, b) => getDate(a).localeCompare(getDate(b)));
    const weekEnd = dayjs(today).add(7, "day").format("YYYY-MM-DD");
    const upcoming = openMemos
      .filter(m => !m.pinned && getDate(m) > today && getDate(m) <= weekEnd)
      .sort((a, b) => getDate(a).localeCompare(getDate(b)));

    return [
      ...overdue.map(m => ({ memo: m, tag: "지연", date: getDate(m), urgent: true })),
      ...dueToday.map(m => ({ memo: m, tag: "오늘", date: getDate(m), urgent: true })),
      ...pinnedUpcoming.map(m => ({ memo: m, tag: "고정", date: getDate(m), urgent: false })),
      ...upcoming.map(m => {
        const diff = dayjs(getDate(m)).diff(dayjs(today), "day");
        return { memo: m, tag: `D-${diff}`, date: getDate(m), urgent: false };
      }),
    ].slice(0, 6);
  }, [state.memos, today]);

  async function handleQuickRun(e: React.FormEvent) {
    e.preventDefault();
    if (!quickCmd.trim() || copilotBusy) return;
    setCopilotOpen(true);
    const text = quickCmd;
    setQuickCmd("");
    await sendCopilotPrompt(text);
  }

  return (
    <div className="space-y-5 pb-4">
      {/* Greeting Header */}
      <section className="border-b border-[#E8E8E8] pb-4">
        <div className="flex items-center justify-between font-mono-tabular text-[10px] text-[#757575]">
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-1.5 w-1.5 bg-accent" />
            TODAY DESK
          </span>
          <span>{dayjs().format("YYYY.MM.DD (ddd)")}</span>
        </div>
        <h1 className="mt-2 text-xl font-bold tracking-[-0.03em] text-black">
          {state.settings.directorName} 선생님,
          <br />
          오늘 수업 현황입니다.
        </h1>

        {/* 1-Line Quick AI Bar */}
        <form
          onSubmit={handleQuickRun}
          className="mt-4 flex items-center gap-2 border border-black bg-white px-3 py-1.5"
        >
          <Sparkles size={15} className="shrink-0 text-accent" />
          <input
            type="text"
            value={quickCmd}
            onChange={e => setQuickCmd(e.target.value)}
            placeholder="AI에게 한 줄 지시 (예: A반 전원 출석)"
            className="min-h-[36px] min-w-0 flex-1 bg-transparent text-[16px] text-black placeholder:text-xs placeholder:text-[#A9A9A9] focus:outline-none"
          />
          <button
            type="submit"
            disabled={copilotBusy || !quickCmd.trim()}
            className="min-h-[34px] shrink-0 bg-black px-3 font-mono-tabular text-[11px] font-semibold text-white disabled:opacity-25"
          >
            실행
          </button>
        </form>
      </section>

      {/* Primary Action CTA: Jump straight into One-Tap Student Check */}
      <section className="space-y-2">
        <Link
          href="/students"
          className="flex min-h-[54px] items-center justify-between bg-black px-4 py-3.5 text-white active:opacity-90"
        >
          <div className="flex items-center gap-3">
            <Users size={18} />
            <div>
              <div className="text-sm font-bold">오늘 학생 원탭 체크</div>
              <div className="text-[11px] text-white/75">
                {attEnabled && missingRecords.length > 0
                  ? `출결 미입력 ${missingRecords.length}명 대기 중`
                  : `전체 ${state.students.length}명 출결·과제·오답·점수`}
              </div>
            </div>
          </div>
          <ArrowRight size={18} />
        </Link>

        <div className="grid grid-cols-2 gap-2">
          <Link
            href="/tools"
            className="flex min-h-[46px] items-center justify-between border border-[#E0E0E0] bg-white px-3.5 py-2.5 text-xs font-semibold text-black active:bg-[#F5F5F5]"
          >
            <span className="inline-flex items-center gap-2">
              <Grid2x2 size={15} /> 자리배치 · 툴즈
            </span>
            <ArrowUpRight size={13} className="text-[#8C8C8C]" />
          </Link>
          <Link
            href="/studio"
            className="flex min-h-[46px] items-center justify-between border border-[#E0E0E0] bg-white px-3.5 py-2.5 text-xs font-semibold text-black active:bg-[#F5F5F5]"
          >
            <span className="inline-flex items-center gap-2">
              <FileSpreadsheet size={15} /> 리포트 · 카톡
            </span>
            {pendingKakao.length > 0 ? (
              <span className="font-mono-tabular text-[11px] font-bold text-accent">
                {pendingKakao.length}
              </span>
            ) : (
              <ArrowUpRight size={13} className="text-[#8C8C8C]" />
            )}
          </Link>
        </div>
      </section>

      {/* 2x2 Compact KPI Cards */}
      <section className="grid grid-cols-2 gap-2">
        <Link
          href="/students"
          className="border border-[#E8E8E8] bg-[#FAFAFA] p-3.5 active:bg-[#F2F2F2]"
        >
          <div className="font-mono-tabular text-[10px] text-[#8C8C8C]">오늘 수업 반</div>
          <div className="mt-1.5 flex items-baseline gap-1">
            <span className="font-mono-tabular text-2xl font-bold text-black">
              {String(todayClasses.length).padStart(2, "0")}
            </span>
            <span className="text-[11px] text-[#757575]">개 반 · {todayStudents.length}명</span>
          </div>
        </Link>

        <Link
          href="/students"
          className="border border-[#E8E8E8] bg-[#FAFAFA] p-3.5 active:bg-[#F2F2F2]"
        >
          <div className="font-mono-tabular text-[10px] text-[#8C8C8C]">출결 미입력</div>
          <div className="mt-1.5 flex items-baseline gap-1">
            <span
              className={`font-mono-tabular text-2xl font-bold ${
                missingRecords.length > 0 ? "text-accent" : "text-black"
              }`}
            >
              {String(missingRecords.length).padStart(2, "0")}
            </span>
            <span className="text-[11px] text-[#757575]">명</span>
          </div>
        </Link>

        <Link
          href="/students"
          className="border border-[#E8E8E8] bg-[#FAFAFA] p-3.5 active:bg-[#F2F2F2]"
        >
          <div className="font-mono-tabular text-[10px] text-[#8C8C8C]">
            {wrongEnabled ? "오답 클리닉 필요" : hwEnabled ? "과제 미이행" : "등록 재원생"}
          </div>
          <div className="mt-1.5 flex items-baseline gap-1">
            <span
              className={`font-mono-tabular text-2xl font-bold ${
                (wrongEnabled
                  ? unfinishedWrongStudents.length
                  : hwEnabled
                    ? incompleteHomeworkStudents.length
                    : 0) > 0
                  ? "text-accent"
                  : "text-black"
              }`}
            >
              {String(
                wrongEnabled
                  ? unfinishedWrongStudents.length
                  : hwEnabled
                    ? incompleteHomeworkStudents.length
                    : state.students.length
              ).padStart(2, "0")}
            </span>
            <span className="text-[11px] text-[#757575]">명</span>
          </div>
        </Link>

        <Link
          href="/studio"
          className="border border-[#E8E8E8] bg-[#FAFAFA] p-3.5 active:bg-[#F2F2F2]"
        >
          <div className="font-mono-tabular text-[10px] text-[#8C8C8C]">카톡 발송 대기</div>
          <div className="mt-1.5 flex items-baseline gap-1">
            <span
              className={`font-mono-tabular text-2xl font-bold ${
                pendingKakao.length > 0 ? "text-accent" : "text-black"
              }`}
            >
              {String(pendingKakao.length).padStart(2, "0")}
            </span>
            <span className="text-[11px] text-[#757575]">건</span>
          </div>
        </Link>
      </section>

      {/* Today's Scheduled Classes */}
      {todayClasses.length > 0 && (
        <section className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="font-mono-tabular text-[10px] font-semibold text-[#757575]">
              오늘 예정 수업 ({todayClasses.length})
            </span>
            <Link href="/students" className="text-[11px] text-[#757575]">
              전체 보기 →
            </Link>
          </div>
          <div className="divide-y divide-[#EFEFEF] border border-[#E8E8E8] bg-white">
            {todayClasses.map(cls => {
              const members = state.students.filter(s => s.classId === cls.id);
              const unchecked = members.filter(s => !recordByStudent.get(s.id)?.attendance).length;
              return (
                <Link
                  key={cls.id}
                  href="/students"
                  className="flex min-h-[52px] items-center justify-between gap-3 px-3.5 py-2.5 active:bg-[#FAFAFA]"
                >
                  <div className="min-w-0">
                    <div className="truncate text-sm font-semibold text-black">{cls.name}</div>
                    <div className="mt-0.5 text-[11px] text-[#757575]">
                      총 {members.length}명
                      {attEnabled && unchecked > 0 ? ` · 미입력 ${unchecked}명` : " · 체크 완료"}
                    </div>
                  </div>
                  <span className="shrink-0 border border-black px-2.5 py-1 text-[11px] font-semibold text-black">
                    체크 →
                  </span>
                </Link>
              );
            })}
          </div>
        </section>
      )}

      {/* Priority Memos & To-Dos */}
      <section className="space-y-2">
        <div className="flex items-center justify-between">
          <span className="font-mono-tabular text-[10px] font-semibold text-[#757575]">
            오늘 · 다가오는 메모
          </span>
          <Link href="/memo" className="text-[11px] text-[#757575]">
            달력 보기 →
          </Link>
        </div>

        {priorityMemos.length > 0 ? (
          <div className="divide-y divide-[#EFEFEF] border border-[#E8E8E8] bg-white">
            {priorityMemos.map(({ memo, tag, date, urgent }) => (
              <div
                key={memo.id}
                className="flex min-h-[52px] items-center justify-between gap-3 px-3.5 py-2.5"
              >
                <div className="flex min-w-0 flex-1 items-center gap-3">
                  <button
                    type="button"
                    onClick={() => toggleMemoDirect(memo.id)}
                    aria-label="완료 표시"
                    className="inline-flex h-6 w-6 shrink-0 items-center justify-center border border-[#CCCCCC] text-transparent active:border-black active:bg-black active:text-white"
                  >
                    <Check size={13} strokeWidth={2.5} />
                  </button>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <span
                        className={`shrink-0 font-mono-tabular text-[10px] font-bold ${
                          urgent ? "text-accent" : "text-[#757575]"
                        }`}
                      >
                        {tag}
                      </span>
                      {memo.pinned && <Pin size={10} className="shrink-0 text-accent" />}
                      <span className="truncate text-xs font-semibold text-black">
                        {memo.title}
                      </span>
                    </div>
                    {memo.content && (
                      <p className="mt-0.5 truncate text-[11px] text-[#757575]">{memo.content}</p>
                    )}
                  </div>
                </div>
                <span className="shrink-0 font-mono-tabular text-[10px] text-[#A9A9A9]">
                  {dayjs(date).format("MM.DD")}
                </span>
              </div>
            ))}
          </div>
        ) : (
          <div className="flex items-center justify-between border border-[#E8E8E8] bg-[#FAFAFA] px-3.5 py-4 text-xs text-[#757575]">
            <span>남은 할 일·인수인계 메모가 없습니다.</span>
            <Link href="/memo" className="shrink-0 font-semibold text-black">
              추가 →
            </Link>
          </div>
        )}
      </section>
    </div>
  );
}
