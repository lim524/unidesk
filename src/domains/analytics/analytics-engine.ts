import dayjs from "dayjs";
import { computeBooksProgressPct, resolveRecordTextbooks } from "@/core/utils/textbooks";
import type {
  AcademyClass,
  DailyLearningRecord,
  ExamAnalysisReport,
  ExamDifficultyStat,
  ExamDnaAxis,
  ExamQuestionMapItem,
  ExamUnitStat,
  StudentRecord,
} from "@/core/types";

export type AnalyticsPeriod = "7d" | "30d" | "all";
export type TrendMetric = "score" | "homework" | "wrong_rate" | "attendance";

export interface TrendPoint {
  date: string;
  label: string;
  score: number | null;
  classAvgScore: number | null;
  homeworkRate: number | null;
  wrongConquestRate: number | null;
  attendanceRate: number | null;
  examCount: number;
  sampleSize: number;
}

export interface ScoreTierBucket {
  key: string;
  label: string;
  range: string;
  count: number;
  pct: number;
  color: string;
}

export interface WeakUnitRank {
  unit: string;
  occurrences: number;
  studentCount: number;
  sharePct: number;
  students: string[];
}

export interface ClassPerformanceRow {
  classId: string;
  className: string;
  studentCount: number;
  avgScore: number | null;
  attendanceRate: number | null;
  homeworkRate: number | null;
  wrongConquestRate: number | null;
}

export interface StudentAnalyticsRow {
  student: StudentRecord;
  className: string;
  avgScore: number | null;
  latestScore: number | null;
  scoreDelta: number | null;
  sparkline: number[];
  attendanceRate: number | null;
  homeworkRate: number | null;
  wrongConquestRate: number | null;
  progressRate: number | null;
  examCount: number;
  weakUnits: string[];
  status: "우수" | "상승세" | "안정" | "집중 케어" | "기록 대기";
}

export interface RadarMetricPair {
  label: string;
  target: number;
  benchmark: number;
}

export interface StudentDashboardSummary {
  totalStudents: number;
  activeRecords: number;
  totalExams: number;
  avgScore: number | null;
  scoreDelta: number | null;
  attendanceRate: number | null;
  attendanceSplit: { present: number; late: number; absent: number };
  homeworkRate: number | null;
  homeworkSplit: { done: number; partial: number; missing: number };
  wrongConquestRate: number | null;
  wrongCounts: { total: number; corrected: number };
  careNeededCount: number;
  trendSeries: TrendPoint[];
  scoreTiers: ScoreTierBucket[];
  radarAxes: RadarMetricPair[];
  weakUnits: WeakUnitRank[];
  classComparison: ClassPerformanceRow[];
  studentRows: StudentAnalyticsRow[];
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
}

function examPct(score: number, maxScore: number): number {
  return clamp(Math.round((score / Math.max(1, maxScore)) * 100), 0, 100);
}

function avgOf(values: number[]): number | null {
  if (values.length === 0) return null;
  return round1(values.reduce((s, v) => s + v, 0) / values.length);
}

function recordHwScore(hw: DailyLearningRecord["homework"]): number | null {
  if (hw === "O") return 100;
  if (hw === "△") return 55;
  if (hw === "X") return 0;
  return null;
}

function recordAttScore(att: DailyLearningRecord["attendance"]): number | null {
  if (att === "출석") return 100;
  if (att === "지각" || att === "조퇴") return 70;
  if (att === "결석") return 0;
  return null;
}

function recordWrongScore(r: DailyLearningRecord): number | null {
  if (r.totalWrong <= 0 && !r.wrongCompleted) return null;
  if (r.wrongCompleted) return 100;
  return clamp(Math.round((r.correctedCount / Math.max(1, r.totalWrong)) * 100), 0, 100);
}

function recordProgressScore(r: DailyLearningRecord): number | null {
  const books = resolveRecordTextbooks(r).filter(b => b.totalPages > 0 && b.completedPage > 0);
  if (books.length === 0) return null;
  return clamp(computeBooksProgressPct(books), 0, 100);
}

export function computeStudentAnalytics(params: {
  classes: AcademyClass[];
  students: StudentRecord[];
  dailyRecords: DailyLearningRecord[];
  period: AnalyticsPeriod;
  classId: string; // "all" or class id
  studentId: string; // "all" or student id
}): StudentDashboardSummary {
  const { classes, students, dailyRecords, period, classId, studentId } = params;
  const classNameMap = new Map(classes.map(c => [c.id, c.name]));

  // Determine period cutoff relative to the latest available date or today
  const sortedDates = dailyRecords.map(r => r.date).sort();
  const anchorDate = sortedDates.length > 0 ? sortedDates[sortedDates.length - 1] : dayjs().format("YYYY-MM-DD");
  const cutoffDate =
    period === "7d"
      ? dayjs(anchorDate).subtract(7, "day").format("YYYY-MM-DD")
      : period === "30d"
        ? dayjs(anchorDate).subtract(30, "day").format("YYYY-MM-DD")
        : "";

  const periodRecords = cutoffDate
    ? dailyRecords.filter(r => r.date >= cutoffDate)
    : dailyRecords;

  const scopedStudents =
    classId === "all" ? students : students.filter(s => s.classId === classId);
  const scopedStudentIds = new Set(scopedStudents.map(s => s.id));

  const targetStudents =
    studentId !== "all"
      ? scopedStudents.filter(s => s.id === studentId)
      : scopedStudents;
  const targetStudentIds = new Set(targetStudents.map(s => s.id));

  const targetRecords = periodRecords.filter(r => targetStudentIds.has(r.studentId));
  const benchmarkRecords = periodRecords.filter(r => scopedStudentIds.has(r.studentId));

  // Score metrics
  const targetExamScores: Array<{ date: string; pct: number }> = [];
  for (const r of targetRecords) {
    for (const ex of r.exams || []) {
      targetExamScores.push({ date: r.date, pct: examPct(ex.score, ex.maxScore) });
    }
  }
  targetExamScores.sort((a, b) => a.date.localeCompare(b.date));
  const avgScore = avgOf(targetExamScores.map(e => e.pct));

  let scoreDelta: number | null = null;
  if (targetExamScores.length >= 4) {
    const mid = Math.floor(targetExamScores.length / 2);
    const firstAvg = avgOf(targetExamScores.slice(0, mid).map(e => e.pct));
    const secondAvg = avgOf(targetExamScores.slice(mid).map(e => e.pct));
    if (firstAvg !== null && secondAvg !== null) {
      scoreDelta = round1(secondAvg - firstAvg);
    }
  } else if (targetExamScores.length >= 2) {
    scoreDelta = round1(
      targetExamScores[targetExamScores.length - 1].pct - targetExamScores[0].pct
    );
  }

  // Attendance
  const attSplit = { present: 0, late: 0, absent: 0 };
  const attScores: number[] = [];
  for (const r of targetRecords) {
    if (r.attendance === "출석") attSplit.present += 1;
    else if (r.attendance === "지각" || r.attendance === "조퇴") attSplit.late += 1;
    else if (r.attendance === "결석") attSplit.absent += 1;
    const sc = recordAttScore(r.attendance);
    if (sc !== null) attScores.push(sc);
  }
  const attendanceRate = avgOf(attScores);

  // Homework
  const hwSplit = { done: 0, partial: 0, missing: 0 };
  const hwScores: number[] = [];
  for (const r of targetRecords) {
    if (r.homework === "O") hwSplit.done += 1;
    else if (r.homework === "△") hwSplit.partial += 1;
    else if (r.homework === "X") hwSplit.missing += 1;
    const sc = recordHwScore(r.homework);
    if (sc !== null) hwScores.push(sc);
  }
  const homeworkRate = avgOf(hwScores);

  // Wrong clinic
  let totalWrong = 0;
  let correctedWrong = 0;
  const wrongScores: number[] = [];
  for (const r of targetRecords) {
    if (r.totalWrong > 0) {
      totalWrong += r.totalWrong;
      correctedWrong += r.wrongCompleted ? r.totalWrong : Math.min(r.totalWrong, r.correctedCount);
    }
    const sc = recordWrongScore(r);
    if (sc !== null) wrongScores.push(sc);
  }
  const wrongConquestRate =
    totalWrong > 0 ? round1((correctedWrong / totalWrong) * 100) : avgOf(wrongScores);

  // Trend series grouped by date
  const dateSet = Array.from(
    new Set([...targetRecords.map(r => r.date), ...benchmarkRecords.map(r => r.date)])
  ).sort();
  const visibleDates = dateSet.slice(-14);

  const trendSeries: TrendPoint[] = visibleDates.map(date => {
    const dayTarget = targetRecords.filter(r => r.date === date);
    const dayBench = benchmarkRecords.filter(r => r.date === date);

    const tExams = dayTarget.flatMap(r => (r.exams || []).map(ex => examPct(ex.score, ex.maxScore)));
    const bExams = dayBench.flatMap(r => (r.exams || []).map(ex => examPct(ex.score, ex.maxScore)));
    const tHw = dayTarget.map(r => recordHwScore(r.homework)).filter((v): v is number => v !== null);
    const tAtt = dayTarget.map(r => recordAttScore(r.attendance)).filter((v): v is number => v !== null);
    const tWrong = dayTarget.map(recordWrongScore).filter((v): v is number => v !== null);

    return {
      date,
      label: date.slice(5).replace("-", "/"),
      score: avgOf(tExams),
      classAvgScore: avgOf(bExams),
      homeworkRate: avgOf(tHw),
      wrongConquestRate: avgOf(tWrong),
      attendanceRate: avgOf(tAtt),
      examCount: tExams.length,
      sampleSize: dayTarget.length,
    };
  });

  // Score tier distribution
  const tierDefs = [
    { key: "t1", label: "1등급권", range: "90점 이상", min: 90, max: 100, color: "#111111" },
    { key: "t2", label: "2등급권", range: "80 ~ 89점", min: 80, max: 89.99, color: "#2563EB" },
    { key: "t3", label: "3등급권", range: "70 ~ 79점", min: 70, max: 79.99, color: "#0D9488" },
    { key: "t4", label: "보완 필요", range: "60 ~ 69점", min: 60, max: 69.99, color: "#D97706" },
    { key: "t5", label: "집중 케어", range: "60점 미만", min: 0, max: 59.99, color: "#DC2626" },
  ];
  const scoreTotal = targetExamScores.length;
  const scoreTiers: ScoreTierBucket[] = tierDefs.map(td => {
    const count = targetExamScores.filter(e => e.pct >= td.min && e.pct <= td.max).length;
    return {
      key: td.key,
      label: td.label,
      range: td.range,
      count,
      pct: scoreTotal > 0 ? round1((count / scoreTotal) * 100) : 0,
      color: td.color,
    };
  });

  // 5-Axis competency radar (Target vs All-Academy Benchmark)
  const computeRadarValues = (recs: DailyLearningRecord[]) => {
    const ex = recs.flatMap(r => (r.exams || []).map(e => examPct(e.score, e.maxScore)));
    const hw = recs.map(r => recordHwScore(r.homework)).filter((v): v is number => v !== null);
    const wr = recs.map(recordWrongScore).filter((v): v is number => v !== null);
    const at = recs.map(r => recordAttScore(r.attendance)).filter((v): v is number => v !== null);
    const pr = recs.map(recordProgressScore).filter((v): v is number => v !== null);
    return {
      exam: Math.round(avgOf(ex) ?? 0),
      homework: Math.round(avgOf(hw) ?? 0),
      wrong: Math.round(avgOf(wr) ?? 0),
      attendance: Math.round(avgOf(at) ?? 0),
      progress: Math.round(avgOf(pr) ?? 0),
    };
  };
  const targetRadar = computeRadarValues(targetRecords);
  const benchRadar = computeRadarValues(periodRecords);
  const radarAxes: RadarMetricPair[] = [
    { label: "시험 성취", target: targetRadar.exam, benchmark: benchRadar.exam },
    { label: "과제 이행", target: targetRadar.homework, benchmark: benchRadar.homework },
    { label: "오답 정복", target: targetRadar.wrong, benchmark: benchRadar.wrong },
    { label: "출결 성실", target: targetRadar.attendance, benchmark: benchRadar.attendance },
    { label: "진도 달성", target: targetRadar.progress, benchmark: benchRadar.progress },
  ];

  // Weak units ranking
  const studentNameMap = new Map(students.map(s => [s.id, s.name]));
  const unitCounter = new Map<string, { occurrences: number; studentSet: Set<string> }>();
  for (const r of targetRecords) {
    for (const rawUnit of r.wrongUnits || []) {
      const unit = rawUnit.trim();
      if (!unit) continue;
      const entry = unitCounter.get(unit) ?? { occurrences: 0, studentSet: new Set<string>() };
      entry.occurrences += 1;
      const sName = studentNameMap.get(r.studentId);
      if (sName) entry.studentSet.add(sName);
      unitCounter.set(unit, entry);
    }
  }
  const totalUnitMentions = Array.from(unitCounter.values()).reduce((s, v) => s + v.occurrences, 0);
  const weakUnits: WeakUnitRank[] = Array.from(unitCounter.entries())
    .map(([unit, info]) => ({
      unit,
      occurrences: info.occurrences,
      studentCount: info.studentSet.size,
      sharePct: totalUnitMentions > 0 ? round1((info.occurrences / totalUnitMentions) * 100) : 0,
      students: Array.from(info.studentSet),
    }))
    .sort((a, b) => b.occurrences - a.occurrences)
    .slice(0, 8);

  // Class comparison
  const classComparison: ClassPerformanceRow[] = classes.map(cls => {
    const clsStudents = students.filter(s => s.classId === cls.id);
    const ids = new Set(clsStudents.map(s => s.id));
    const recs = periodRecords.filter(r => ids.has(r.studentId));
    const ex = recs.flatMap(r => (r.exams || []).map(e => examPct(e.score, e.maxScore)));
    const att = recs.map(r => recordAttScore(r.attendance)).filter((v): v is number => v !== null);
    const hw = recs.map(r => recordHwScore(r.homework)).filter((v): v is number => v !== null);
    const wr = recs.map(recordWrongScore).filter((v): v is number => v !== null);

    return {
      classId: cls.id,
      className: cls.name,
      studentCount: clsStudents.length,
      avgScore: avgOf(ex),
      attendanceRate: avgOf(att),
      homeworkRate: avgOf(hw),
      wrongConquestRate: avgOf(wr),
    };
  });

  // Per-student rows
  const studentRows: StudentAnalyticsRow[] = scopedStudents.map(student => {
    const recs = periodRecords
      .filter(r => r.studentId === student.id)
      .sort((a, b) => a.date.localeCompare(b.date));
    const examList = recs.flatMap(r => (r.exams || []).map(e => examPct(e.score, e.maxScore)));
    const sAvg = avgOf(examList);
    const latest = examList.length > 0 ? examList[examList.length - 1] : null;
    const sDelta =
      examList.length >= 2 ? round1(examList[examList.length - 1] - examList[0]) : null;
    const att = avgOf(recs.map(r => recordAttScore(r.attendance)).filter((v): v is number => v !== null));
    const hw = avgOf(recs.map(r => recordHwScore(r.homework)).filter((v): v is number => v !== null));
    const wr = avgOf(recs.map(recordWrongScore).filter((v): v is number => v !== null));
    const pr = avgOf(recs.map(recordProgressScore).filter((v): v is number => v !== null));

    const unitFreq = new Map<string, number>();
    for (const r of recs) {
      for (const u of r.wrongUnits || []) {
        if (!u.trim()) continue;
        unitFreq.set(u.trim(), (unitFreq.get(u.trim()) ?? 0) + 1);
      }
    }
    const topUnits = Array.from(unitFreq.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 2)
      .map(([u]) => u);

    let status: StudentAnalyticsRow["status"] = "기록 대기";
    if (recs.length > 0) {
      if ((sAvg !== null && sAvg < 70) || (hw !== null && hw < 65) || (wr !== null && wr < 65)) {
        status = "집중 케어";
      } else if (sAvg !== null && sAvg >= 88 && (hw === null || hw >= 85)) {
        status = "우수";
      } else if (sDelta !== null && sDelta >= 6) {
        status = "상승세";
      } else {
        status = "안정";
      }
    }

    return {
      student,
      className: classNameMap.get(student.classId) || "미배정",
      avgScore: sAvg,
      latestScore: latest,
      scoreDelta: sDelta,
      sparkline: examList.slice(-6),
      attendanceRate: att,
      homeworkRate: hw,
      wrongConquestRate: wr,
      progressRate: pr,
      examCount: examList.length,
      weakUnits: topUnits,
      status,
    };
  });

  studentRows.sort((a, b) => (b.avgScore ?? -1) - (a.avgScore ?? -1));
  const careNeededCount = studentRows.filter(
    r => targetStudentIds.has(r.student.id) && r.status === "집중 케어"
  ).length;

  return {
    totalStudents: targetStudents.length,
    activeRecords: targetRecords.length,
    totalExams: targetExamScores.length,
    avgScore,
    scoreDelta,
    attendanceRate,
    attendanceSplit: attSplit,
    homeworkRate,
    homeworkSplit: hwSplit,
    wrongConquestRate,
    wrongCounts: { total: totalWrong, corrected: correctedWrong },
    careNeededCount,
    trendSeries,
    scoreTiers,
    radarAxes,
    weakUnits,
    classComparison,
    studentRows,
  };
}

// ---------- Realistic Sample Preview Datasets (used when workspace has no student data yet) ----------

export function createSampleStudentDataset(): {
  classes: AcademyClass[];
  students: StudentRecord[];
  dailyRecords: DailyLearningRecord[];
} {
  const classes: AcademyClass[] = [
    { id: "sample-c1", name: "고1 심화 A반", scheduleDays: [1, 3, 5], notes: "내신 1등급 목표" },
    { id: "sample-c2", name: "고2 수1·수2 내신반", scheduleDays: [2, 4, 6], notes: "모의고사 연계" },
    { id: "sample-c3", name: "중3 고등선행반", scheduleDays: [1, 4], notes: "공통수학1 핵심" },
  ];

  const students: StudentRecord[] = [
    { id: "sample-s1", classId: "sample-c1", name: "김서연", grade: "고1", schoolName: "세화고", parentKakaoName: "김서연 어머님", parentPhone: "", tags: ["1등급권"], aiMemo: "" },
    { id: "sample-s2", classId: "sample-c1", name: "이도윤", grade: "고1", schoolName: "반포고", parentKakaoName: "이도윤 어머님", parentPhone: "", tags: ["상승세"], aiMemo: "" },
    { id: "sample-s3", classId: "sample-c1", name: "박지후", grade: "고1", schoolName: "세화고", parentKakaoName: "박지후 어머님", parentPhone: "", tags: ["오답주의"], aiMemo: "" },
    { id: "sample-s4", classId: "sample-c2", name: "최하은", grade: "고2", schoolName: "서울고", parentKakaoName: "최하은 어머님", parentPhone: "", tags: ["우수"], aiMemo: "" },
    { id: "sample-s5", classId: "sample-c2", name: "정우진", grade: "고2", schoolName: "상문고", parentKakaoName: "정우진 어머님", parentPhone: "", tags: ["과제체크"], aiMemo: "" },
    { id: "sample-s6", classId: "sample-c2", name: "윤채원", grade: "고2", schoolName: "서문여고", parentKakaoName: "윤채원 어머님", parentPhone: "", tags: ["성실"], aiMemo: "" },
    { id: "sample-s7", classId: "sample-c3", name: "한시우", grade: "중3", schoolName: "서운중", parentKakaoName: "한시우 어머님", parentPhone: "", tags: ["선행"], aiMemo: "" },
    { id: "sample-s8", classId: "sample-c3", name: "강민서", grade: "중3", schoolName: "원촌중", parentKakaoName: "강민서 어머님", parentPhone: "", tags: ["계산점검"], aiMemo: "" },
  ];

  const sessions = [21, 18, 14, 11, 7, 4, 1].map(d => dayjs().subtract(d, "day").format("YYYY-MM-DD"));

  const trajectories: Record<
    string,
    {
      scores: number[];
      hw: Array<"O" | "△" | "X">;
      att: Array<"출석" | "지각" | "결석">;
      wrong: number[];
      corrected: number[];
      units: string[];
      pages: number[];
    }
  > = {
    "sample-s1": {
      scores: [88, 91, 90, 94, 92, 96, 97],
      hw: ["O", "O", "O", "O", "O", "O", "O"],
      att: ["출석", "출석", "출석", "출석", "출석", "출석", "출석"],
      wrong: [3, 2, 2, 1, 2, 1, 1],
      corrected: [3, 2, 2, 1, 2, 1, 1],
      units: ["이차함수 최대·최소", "고차방정식"],
      pages: [72, 84, 96, 112, 128, 142, 158],
    },
    "sample-s2": {
      scores: [72, 75, 78, 81, 84, 86, 89],
      hw: ["△", "O", "O", "O", "O", "O", "O"],
      att: ["출석", "지각", "출석", "출석", "출석", "출석", "출석"],
      wrong: [6, 5, 4, 4, 3, 2, 2],
      corrected: [4, 4, 4, 4, 3, 2, 2],
      units: ["이차함수 최대·최소", "나머지정리", "복소수"],
      pages: [64, 76, 88, 102, 118, 134, 148],
    },
    "sample-s3": {
      scores: [68, 64, 62, 66, 61, 63, 65],
      hw: ["△", "X", "△", "△", "X", "△", "O"],
      att: ["출석", "지각", "출석", "결석", "출석", "지각", "출석"],
      wrong: [9, 10, 8, 9, 11, 8, 7],
      corrected: [4, 5, 5, 4, 5, 5, 5],
      units: ["이차함수 최대·최소", "근과 계수의 관계", "연립부등식"],
      pages: [52, 60, 68, 74, 82, 90, 98],
    },
    "sample-s4": {
      scores: [92, 90, 93, 95, 94, 96, 95],
      hw: ["O", "O", "O", "O", "O", "O", "O"],
      att: ["출석", "출석", "출석", "출석", "출석", "출석", "출석"],
      wrong: [2, 2, 1, 1, 2, 1, 1],
      corrected: [2, 2, 1, 1, 2, 1, 1],
      units: ["삼각함수 활용", "수열의 귀납적 정의"],
      pages: [88, 102, 116, 130, 144, 160, 174],
    },
    "sample-s5": {
      scores: [74, 71, 68, 69, 66, 67, 64],
      hw: ["O", "△", "△", "X", "△", "X", "△"],
      att: ["출석", "출석", "지각", "출석", "결석", "출석", "지각"],
      wrong: [7, 8, 9, 8, 10, 9, 8],
      corrected: [5, 5, 4, 4, 5, 4, 5],
      units: ["삼각함수 활용", "지수·로그 부등식", "등차·등비수열"],
      pages: [68, 76, 84, 92, 98, 106, 112],
    },
    "sample-s6": {
      scores: [81, 83, 82, 85, 84, 87, 86],
      hw: ["O", "O", "△", "O", "O", "O", "O"],
      att: ["출석", "출석", "출석", "출석", "출석", "출석", "출석"],
      wrong: [4, 4, 5, 3, 4, 3, 3],
      corrected: [4, 4, 4, 3, 4, 3, 3],
      units: ["삼각함수 활용", "지수·로그 부등식"],
      pages: [80, 92, 104, 118, 130, 144, 158],
    },
    "sample-s7": {
      scores: [79, 82, 85, 84, 88, 87, 91],
      hw: ["O", "O", "O", "O", "O", "O", "O"],
      att: ["출석", "출석", "출석", "출석", "출석", "출석", "출석"],
      wrong: [5, 4, 3, 4, 3, 3, 2],
      corrected: [5, 4, 3, 4, 3, 3, 2],
      units: ["나머지정리", "인수분해 활용"],
      pages: [70, 84, 98, 110, 126, 140, 156],
    },
    "sample-s8": {
      scores: [76, 74, 77, 75, 78, 80, 79],
      hw: ["O", "△", "O", "△", "O", "O", "O"],
      att: ["출석", "출석", "출석", "지각", "출석", "출석", "출석"],
      wrong: [6, 6, 5, 6, 5, 4, 4],
      corrected: [5, 5, 4, 5, 4, 4, 4],
      units: ["이차함수 최대·최소", "인수분해 활용", "복소수"],
      pages: [62, 74, 86, 98, 110, 122, 134],
    },
  };

  const dailyRecords: DailyLearningRecord[] = [];
  for (const st of students) {
    const tr = trajectories[st.id];
    sessions.forEach((date, idx) => {
      const unitA = tr.units[idx % tr.units.length];
      const unitB = tr.units[(idx + 1) % tr.units.length];
      dailyRecords.push({
        id: `sample-rec-${st.id}-${idx}`,
        studentId: st.id,
        date,
        attendance: tr.att[idx],
        homework: tr.hw[idx],
        totalWrong: tr.wrong[idx],
        correctedCount: tr.corrected[idx],
        wrongCompleted: tr.corrected[idx] >= tr.wrong[idx],
        wrongUnits: tr.wrong[idx] >= 6 ? [unitA, unitB] : [unitA],
        exams: [
          {
            id: `sample-ex-${st.id}-${idx}`,
            name: `${idx + 1}회차 주간평가`,
            score: tr.scores[idx],
            maxScore: 100,
          },
        ],
        bookTitle: st.grade === "고2" ? "마플시너지 수1" : "쎈 공통수학1",
        progressScope: `p.${tr.pages[idx]}`,
        nextHomework: "유형 오답 복습",
        completedPage: tr.pages[idx],
        totalPages: 200,
        memo: "",
      });
    });
  }

  return { classes, students, dailyRecords };
}

export function createSampleExamAnalysis(): ExamAnalysisReport {
  return {
    id: "sample-exam-sehwa-2026-mid",
    title: "세화고 1학년 1학기 중간고사 수학",
    schoolName: "세화고",
    grade: "고1",
    semester: "1학기 중간고사",
    subject: "공통수학1",
    examDate: "2026-04-28",
    sourceFileName: "2026_세화고_고1_1학기중간_수학.pdf (샘플)",
    totalQuestions: 22,
    totalPoints: 100,
    overallDifficulty: 8.4,
    hitRatePct: 86.4,
    expectedCutoffs: {
      grade1: 88,
      grade2: 79,
      grade3: 69,
    },
    prevYearDiffNote: "전년 대비 1등급 컷 -4점 하락 · 모의고사 4점 변형 5문항 집중 배치",
    headline:
      "객관식 후반부(15~17번)와 서술형 2번에서 조건 해석·케이스 분류형 문항이 집중 출제되어 시간 압박이 매우 높았던 변별력 상(上) 시험입니다.",
    keyFindings: [
      "이차함수와 이차방정식 단원이 전체 배점의 34%(34점)를 차지하며 킬러 2문항이 모두 이 단원에서 출제되었습니다.",
      "교과서 기본 문항(하·중)은 12문항으로 빠른 처리(20분 이내)가 필수이며, 후반부 5문항에 최소 25분을 확보해야 1등급 진입이 가능합니다.",
      "서술형 2번(8점)은 제한된 범위 내 매개변수 t의 구간 분할 논리 전개 여부가 부분점수 핵심 기준입니다.",
    ],
    strategyTips: [
      "객관식 1~12번 계산 속도 훈련: 18분 내 100% 정확도 확보",
      "모의고사 기출 변형(이차함수 축 이동 · 나머지정리 차수 추론) 쌍둥이 문항 집중 클리닉",
      "서술형 케이스 분할 답안 작성 템플릿 주 2회 실전 첨삭",
    ],
    questionTypes: {
      objectiveCount: 17,
      objectivePoints: 76,
      shortAnswerCount: 2,
      shortAnswerPoints: 8,
      essayCount: 3,
      essayPoints: 16,
    },
    unitBreakdown: [
      { unit: "다항식의 연산", questionCount: 4, points: 16, sharePct: 16, avgDifficulty: "하" },
      { unit: "항등식과 나머지정리", questionCount: 5, points: 23, sharePct: 23, avgDifficulty: "상" },
      { unit: "복소수와 이차방정식", questionCount: 5, points: 22, sharePct: 22, avgDifficulty: "중" },
      { unit: "이차방정식과 이차함수", questionCount: 6, points: 31, sharePct: 31, avgDifficulty: "킬러" },
      { unit: "여러 가지 방정식", questionCount: 2, points: 8, sharePct: 8, avgDifficulty: "중" },
    ],
    difficultyBreakdown: [
      { level: "하", count: 5, points: 19, sharePct: 19 },
      { level: "중", count: 8, points: 34, sharePct: 34 },
      { level: "상", count: 6, points: 30, sharePct: 30 },
      { level: "킬러", count: 3, points: 17, sharePct: 17 },
    ],
    dnaAxes: [
      { label: "개념 이해", score: 78, baseline: 72 },
      { label: "계산량", score: 86, baseline: 68 },
      { label: "조건 해석", score: 94, baseline: 65 },
      { label: "그래프·시각화", score: 82, baseline: 64 },
      { label: "모의고사 변형", score: 91, baseline: 60 },
      { label: "시간 압박", score: 89, baseline: 66 },
    ],
    questionMap: [
      { number: "1", type: "객관식", unit: "다항식의 연산", difficulty: "하", points: 3.5, concept: "다항식 덧셈·곱셈" },
      { number: "2", type: "객관식", unit: "다항식의 연산", difficulty: "하", points: 3.5, concept: "곱셈공식 변형" },
      { number: "3", type: "객관식", unit: "항등식과 나머지정리", difficulty: "하", points: 4.0, concept: "수치대입법" },
      { number: "4", type: "객관식", unit: "복소수와 이차방정식", difficulty: "하", points: 4.0, concept: "복소수 상등" },
      { number: "5", type: "객관식", unit: "다항식의 연산", difficulty: "중", points: 4.0, concept: "조립제법 연쇄 적용" },
      { number: "6", type: "객관식", unit: "복소수와 이차방정식", difficulty: "중", points: 4.0, concept: "판별식과 중근 조건" },
      { number: "7", type: "객관식", unit: "이차방정식과 이차함수", difficulty: "중", points: 4.2, concept: "직선과 포물선의 위치관계" },
      { number: "8", type: "객관식", unit: "항등식과 나머지정리", difficulty: "중", points: 4.3, concept: "삼차식으로 나눈 나머지" },
      { number: "9", type: "객관식", unit: "복소수와 이차방정식", difficulty: "중", points: 4.5, concept: "켤레근과 계수 결정" },
      { number: "10", type: "객관식", unit: "여러 가지 방정식", difficulty: "중", points: 4.0, concept: "삼차방정식 근의 성질" },
      { number: "11", type: "객관식", unit: "이차방정식과 이차함수", difficulty: "중", points: 4.5, concept: "제한 범위 최댓값" },
      { number: "12", type: "객관식", unit: "다항식의 연산", difficulty: "상", points: 5.0, concept: "인수분해 활용 정수 조건", trapNote: "음수 약수 누락 주의" },
      { number: "13", type: "객관식", unit: "복소수와 이차방정식", difficulty: "상", points: 4.8, concept: "복소수 주기성 합", trapNote: "주기 8 판별 필요" },
      { number: "14", type: "객관식", unit: "항등식과 나머지정리", difficulty: "상", points: 5.0, concept: "다항식 차수 결정 추론", trapNote: "최고차항 계수 부호 분기" },
      { number: "15", type: "객관식", unit: "이차방정식과 이차함수", difficulty: "상", points: 5.2, concept: "두 이차함수 교점과 최솟값", trapNote: "경계값 포함 여부 체크" },
      { number: "16", type: "객관식", unit: "항등식과 나머지정리", difficulty: "킬러", points: 5.7, concept: "인수정리 + 대칭식 변형", trapNote: "2024 고1 6월 학평 21번 변형" },
      { number: "17", type: "객관식", unit: "이차방정식과 이차함수", difficulty: "킬러", points: 5.8, concept: "움직이는 구간 [t, t+2] 최솟값 함수 g(t)", trapNote: "구간 3분할 및 미분불가 지점 해석" },
      { number: "단1", type: "단답형", unit: "여러 가지 방정식", difficulty: "하", points: 4.0, concept: "오메가(ω) 거듭제곱" },
      { number: "단2", type: "단답형", unit: "항등식과 나머지정리", difficulty: "중", points: 4.0, concept: "나머지정리 수치 응용" },
      { number: "서1", type: "서술형", unit: "복소수와 이차방정식", difficulty: "상", points: 5.0, concept: "근과 계수의 관계 + 정수근", trapNote: "판별식 D≥0 조건 명시 필수" },
      { number: "서2", type: "서술형", unit: "이차방정식과 이차함수", difficulty: "킬러", points: 5.5, concept: "축 위치에 따른 최대·최소 케이스 분류", trapNote: "t<1, 1≤t≤3, t>3 구간별 증명 배점" },
      { number: "서3", type: "서술형", unit: "이차방정식과 이차함수", difficulty: "상", points: 5.5, concept: "이차함수 접선과 도형 넓이 최대" },
    ],
    modelUsed: "sample-preview",
    createdAt: new Date().toISOString(),
  };
}

export function sanitizeExamAnalysisReport(
  raw: Partial<ExamAnalysisReport>,
  fallbackMeta: { title?: string; schoolName?: string; grade?: string; subject?: string; sourceFileName?: string; modelUsed?: string }
): ExamAnalysisReport {
  const sample = createSampleExamAnalysis();

  const unitBreakdown: ExamUnitStat[] =
    Array.isArray(raw.unitBreakdown) && raw.unitBreakdown.length > 0
      ? raw.unitBreakdown.map(u => ({
          unit: String(u.unit || "기타 단원"),
          questionCount: Math.max(1, Number(u.questionCount) || 1),
          points: Math.max(0, round1(Number(u.points) || 0)),
          sharePct: clamp(round1(Number(u.sharePct) || 0), 0, 100),
          avgDifficulty:
            u.avgDifficulty === "하" || u.avgDifficulty === "중" || u.avgDifficulty === "상" || u.avgDifficulty === "킬러"
              ? u.avgDifficulty
              : "중",
        }))
      : sample.unitBreakdown;

  const difficultyBreakdown: ExamDifficultyStat[] =
    Array.isArray(raw.difficultyBreakdown) && raw.difficultyBreakdown.length > 0
      ? (["하", "중", "상", "킬러"] as const).map(level => {
          const found = raw.difficultyBreakdown?.find(d => d.level === level);
          return {
            level,
            count: Math.max(0, Number(found?.count) || 0),
            points: Math.max(0, round1(Number(found?.points) || 0)),
            sharePct: clamp(round1(Number(found?.sharePct) || 0), 0, 100),
          };
        })
      : sample.difficultyBreakdown;

  const dnaAxes: ExamDnaAxis[] =
    Array.isArray(raw.dnaAxes) && raw.dnaAxes.length >= 4
      ? raw.dnaAxes.slice(0, 6).map(a => ({
          label: String(a.label || "항목"),
          score: clamp(Math.round(Number(a.score) || 65), 10, 100),
          baseline: clamp(Math.round(Number(a.baseline) || 65), 10, 100),
        }))
      : sample.dnaAxes;

  const questionMap: ExamQuestionMapItem[] =
    Array.isArray(raw.questionMap) && raw.questionMap.length > 0
      ? raw.questionMap.map((q, idx) => ({
          number: String(q.number || idx + 1),
          type:
            q.type === "객관식" || q.type === "단답형" || q.type === "서술형" ? q.type : "객관식",
          unit: String(q.unit || "핵심 단원"),
          difficulty:
            q.difficulty === "하" || q.difficulty === "중" || q.difficulty === "상" || q.difficulty === "킬러"
              ? q.difficulty
              : "중",
          points: Math.max(1, round1(Number(q.points) || 4)),
          concept: String(q.concept || "핵심 개념 적용"),
          trapNote: q.trapNote ? String(q.trapNote) : undefined,
        }))
      : sample.questionMap;

  const totalQuestions = Math.max(
    1,
    Number(raw.totalQuestions) || questionMap.length || sample.totalQuestions
  );
  const totalPoints = Math.max(1, round1(Number(raw.totalPoints) || 100));

  return {
    id: raw.id || `exam-anl-${Date.now()}`,
    title: String(raw.title || fallbackMeta.title || "시험지 정밀 분석 리포트"),
    schoolName: String(raw.schoolName || fallbackMeta.schoolName || "미지정 학교"),
    grade: String(raw.grade || fallbackMeta.grade || "고1"),
    semester: String(raw.semester || "정기 고사"),
    subject: String(raw.subject || fallbackMeta.subject || "수학"),
    examDate: String(raw.examDate || dayjs().format("YYYY-MM-DD")),
    sourceFileName: fallbackMeta.sourceFileName || raw.sourceFileName,
    totalQuestions,
    totalPoints,
    overallDifficulty: clamp(round1(Number(raw.overallDifficulty) || 7.2), 1, 10),
    hitRatePct:
      raw.hitRatePct !== undefined && raw.hitRatePct !== null
        ? clamp(round1(Number(raw.hitRatePct)), 0, 100)
        : undefined,
    expectedCutoffs: {
      grade1: clamp(Math.round(Number(raw.expectedCutoffs?.grade1) || 88), 30, 100),
      grade2: clamp(Math.round(Number(raw.expectedCutoffs?.grade2) || 79), 20, 99),
      grade3: clamp(Math.round(Number(raw.expectedCutoffs?.grade3) || 68), 10, 95),
    },
    prevYearDiffNote: String(raw.prevYearDiffNote || "전년 대비 유사·변별력 강화 추세"),
    headline: String(raw.headline || sample.headline),
    keyFindings:
      Array.isArray(raw.keyFindings) && raw.keyFindings.length > 0
        ? raw.keyFindings.map(String).slice(0, 5)
        : sample.keyFindings,
    strategyTips:
      Array.isArray(raw.strategyTips) && raw.strategyTips.length > 0
        ? raw.strategyTips.map(String).slice(0, 5)
        : sample.strategyTips,
    questionTypes: {
      objectiveCount: Math.max(0, Number(raw.questionTypes?.objectiveCount ?? sample.questionTypes.objectiveCount)),
      objectivePoints: Math.max(0, round1(Number(raw.questionTypes?.objectivePoints ?? sample.questionTypes.objectivePoints))),
      shortAnswerCount: Math.max(0, Number(raw.questionTypes?.shortAnswerCount ?? sample.questionTypes.shortAnswerCount)),
      shortAnswerPoints: Math.max(0, round1(Number(raw.questionTypes?.shortAnswerPoints ?? sample.questionTypes.shortAnswerPoints))),
      essayCount: Math.max(0, Number(raw.questionTypes?.essayCount ?? sample.questionTypes.essayCount)),
      essayPoints: Math.max(0, round1(Number(raw.questionTypes?.essayPoints ?? sample.questionTypes.essayPoints))),
    },
    unitBreakdown,
    difficultyBreakdown,
    dnaAxes,
    questionMap,
    modelUsed: fallbackMeta.modelUsed || raw.modelUsed,
    createdAt: raw.createdAt || new Date().toISOString(),
  };
}
