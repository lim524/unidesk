"use client";

import React from "react";
import { Star } from "lucide-react";
import type {
  AcademyBlockConfig,
  ChartConfigSpec,
  ChartDataSource,
  DailyLearningRecord,
  DataQuerySpec,
  StudentRecord,
  TemplateSection,
  UniversalTemplate,
} from "@/core/types";
import {
  getReportVisibleCustomBlocks,
  isBlockShownInReport,
  normalizeBlockConfig,
} from "@/core/blocks/academy-blocks";
import {
  computeBooksProgressPct,
  getTextbookPct,
  resolveRecordTextbooks,
} from "@/core/utils/textbooks";

interface RendererProps {
  template: UniversalTemplate;
  student?: StudentRecord;
  classNameLabel?: string;
  record?: DailyLearningRecord;
  studentHistory?: DailyLearningRecord[];
  customValues: Record<string, string | number | boolean | string[]>;
  aiFeedback: string;
  dateRangeLabel?: string;
  academyName?: string;
  blockConfig?: AcademyBlockConfig;
}

function isLightColor(hex?: string): boolean {
  if (!hex || !hex.startsWith("#")) return false;
  const clean = hex.slice(1);
  const full =
    clean.length === 3
      ? clean
          .split("")
          .map(c => c + c)
          .join("")
      : clean.slice(0, 6);
  if (full.length !== 6) return false;
  const r = parseInt(full.slice(0, 2), 16);
  const g = parseInt(full.slice(2, 4), 16);
  const b = parseInt(full.slice(4, 6), 16);
  if ([r, g, b].some(Number.isNaN)) return false;
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255 > 0.62;
}

function interpolate(
  text: string,
  ctx: {
    studentName: string;
    className: string;
    periodLabel: string;
    academyName: string;
    badgeText: string;
    footerText: string;
    customValues: Record<string, string | number | boolean | string[]>;
  }
): string {
  const withCustom = text.replace(/\{\{custom\.([a-zA-Z0-9_]+)\}\}/g, (_, key: string) => {
    const val = ctx.customValues[key];
    if (val === undefined || val === null) return "";
    return Array.isArray(val) ? val.join(", ") : String(val);
  });

  return withCustom
    .replaceAll("{{student.name}}", ctx.studentName)
    .replaceAll("{{student.className}}", ctx.className)
    .replaceAll("{{period.label}}", ctx.periodLabel)
    .replaceAll("{{academy.name}}", ctx.academyName)
    .replaceAll("{{branding.academyName}}", ctx.academyName)
    .replaceAll("{{branding.badgeText}}", ctx.badgeText)
    .replaceAll("{{branding.footerText}}", ctx.footerText);
}

function polarToCartesian(cx: number, cy: number, radius: number, angleRad: number) {
  return {
    x: cx + radius * Math.cos(angleRad),
    y: cy + radius * Math.sin(angleRad),
  };
}

function buildDonutArcPath(
  cx: number,
  cy: number,
  outerR: number,
  innerR: number,
  startDeg: number,
  endDeg: number
): string {
  const safeEnd = endDeg - startDeg >= 359.9 ? startDeg + 359.85 : endDeg;
  const startRad = ((startDeg - 90) * Math.PI) / 180;
  const endRad = ((safeEnd - 90) * Math.PI) / 180;
  const p1 = polarToCartesian(cx, cy, outerR, startRad);
  const p2 = polarToCartesian(cx, cy, outerR, endRad);
  const p3 = polarToCartesian(cx, cy, innerR, endRad);
  const p4 = polarToCartesian(cx, cy, innerR, startRad);
  const largeArc = safeEnd - startDeg > 180 ? 1 : 0;
  return [
    `M ${p1.x.toFixed(2)} ${p1.y.toFixed(2)}`,
    `A ${outerR} ${outerR} 0 ${largeArc} 1 ${p2.x.toFixed(2)} ${p2.y.toFixed(2)}`,
    `L ${p3.x.toFixed(2)} ${p3.y.toFixed(2)}`,
    `A ${innerR} ${innerR} 0 ${largeArc} 0 ${p4.x.toFixed(2)} ${p4.y.toFixed(2)}`,
    "Z",
  ].join(" ");
}

interface ResolvedPoint {
  label: string;
  subLabel: string;
  value: number; // 0..100
  displayValue: string;
}

const SOURCE_LABELS: Record<ChartDataSource, string> = {
  exams: "시험 성적",
  attendance: "출결 성실도",
  homework: "과제 수행률",
  wrong_rate: "오답 정복률",
  progress: "교재 진도율",
};

function resolveChartSeries(
  history: DailyLearningRecord[],
  query: DataQuerySpec,
  unitSuffix?: string
): ResolvedPoint[] {
  const sorted = [...history].sort((a, b) => a.date.localeCompare(b.date));
  const limit = Math.max(2, Math.min(12, query.limit || 5));
  const kw = (query.filterKeyword || "").trim();

  if (query.source === "exams") {
    const allExams = sorted.flatMap(r =>
      r.exams
        .filter(ex => !kw || ex.name.includes(kw))
        .map(ex => {
          const pct = Math.min(100, Math.round((ex.score / Math.max(1, ex.maxScore)) * 100));
          return {
            label: ex.name.length > 9 ? `${ex.name.slice(0, 8)}…` : ex.name,
            subLabel: r.date.slice(5),
            value: pct,
            displayValue: `${ex.score}${unitSuffix || "점"}`,
          };
        })
    );
    return allExams.slice(-limit);
  }

  if (query.source === "attendance") {
    const rows = sorted
      .filter(r => Boolean(r.attendance))
      .slice(-limit)
      .map(r => {
        const val =
          r.attendance === "출석" ? 100 : r.attendance === "지각" || r.attendance === "조퇴" ? 70 : 15;
        return {
          label: r.date.slice(5),
          subLabel: r.attendance,
          value: val,
          displayValue: r.attendance,
        };
      });
    return rows;
  }

  if (query.source === "homework") {
    const rows = sorted
      .filter(r => Boolean(r.homework))
      .slice(-limit)
      .map(r => {
        const val = r.homework === "O" ? 100 : r.homework === "△" ? 55 : 10;
        return {
          label: r.date.slice(5),
          subLabel: `숙제 ${r.homework}`,
          value: val,
          displayValue: `${val}%`,
        };
      });
    return rows;
  }

  if (query.source === "wrong_rate") {
    const rows = sorted
      .filter(r => r.totalWrong > 0 || r.wrongCompleted)
      .slice(-limit)
      .map(r => {
        const pct = r.wrongCompleted
          ? 100
          : r.totalWrong > 0
            ? Math.round((r.correctedCount / r.totalWrong) * 100)
            : 100;
        return {
          label: r.date.slice(5),
          subLabel: `${r.correctedCount}/${r.totalWrong}`,
          value: pct,
          displayValue: `${pct}%`,
        };
      });
    return rows;
  }

  // progress (supports multiple textbooks per record)
  const rows = sorted
    .map(r => {
      const books = resolveRecordTextbooks(r).filter(b => b.completedPage > 0 && b.totalPages > 0);
      if (books.length === 0) return null;
      const pct = computeBooksProgressPct(books);
      return {
        label: r.date.slice(5),
        subLabel: books.length > 1 ? `${books.length}권 평균` : `p.${books[0].completedPage}`,
        value: pct,
        displayValue: `${pct}%`,
      };
    })
    .filter((x): x is NonNullable<typeof x> => Boolean(x))
    .slice(-limit);
  return rows;
}

/** Universal Multi-Source Dynamic SVG Chart (Line / Area / Bar + Average Line) */
function DynamicSvgDataChart({
  points,
  config,
  accentColor,
}: {
  points: ResolvedPoint[];
  config: ChartConfigSpec;
  accentColor: string;
}) {
  if (points.length === 0) {
    return (
      <div className="flex h-36 items-center justify-center rounded-lg bg-[#F8FAFC] text-xs text-[#8B95A1]">
        표시할 최근 기록 데이터가 없습니다.
      </div>
    );
  }

  const width = 560;
  const height = 166;
  const padL = 34;
  const padR = 24;
  const padT = 24;
  const padB = 34;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  const avg = Math.round(points.reduce((sum, p) => sum + p.value, 0) / points.length);
  const yFor = (val: number) => padT + plotH - (Math.max(0, Math.min(100, val)) / 100) * plotH;

  const xFor = (idx: number) => {
    if (points.length === 1) return padL + plotW / 2;
    if (config.chartType === "bar") {
      const slot = plotW / points.length;
      return padL + slot * idx + slot / 2;
    }
    return padL + (plotW / (points.length - 1)) * idx;
  };

  const lineCoords = points.map((p, i) => `${xFor(i).toFixed(1)},${yFor(p.value).toFixed(1)}`).join(" ");
  const areaCoords = `${xFor(0).toFixed(1)},${(padT + plotH).toFixed(1)} ${lineCoords} ${xFor(
    points.length - 1
  ).toFixed(1)},${(padT + plotH).toFixed(1)}`;
  const avgY = yFor(avg);
  const gradId = `area-grad-${accentColor.replace("#", "")}`;

  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="h-[168px] w-full">
      <defs>
        <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={accentColor} stopOpacity="0.28" />
          <stop offset="100%" stopColor={accentColor} stopOpacity="0.02" />
        </linearGradient>
      </defs>

      {/* Horizontal gridlines */}
      {[0, 50, 100].map(tick => {
        const y = yFor(tick);
        return (
          <g key={tick}>
            <line x1={padL} y1={y} x2={width - padR} y2={y} stroke="#E5E8EB" strokeWidth="1" />
            <text x={padL - 8} y={y + 3} textAnchor="end" fontSize="9.5" fill="#8B95A1">
              {tick}
            </text>
          </g>
        );
      })}

      {/* Average reference line */}
      {config.showAverageLine && (
        <g>
          <line
            x1={padL}
            y1={avgY}
            x2={width - padR}
            y2={avgY}
            stroke="var(--accent)"
            strokeWidth="1.2"
            strokeDasharray="4 3"
          />
          <rect x={padL + 4} y={4} width="56" height="14" rx="3" fill="var(--accent)" />
          <text
            x={padL + 32}
            y={14}
            textAnchor="middle"
            fontSize="8.5"
            fontWeight="700"
            fill="var(--accent-fg)"
          >
            평균 {avg}
          </text>
        </g>
      )}

      {/* Bar chart */}
      {config.chartType === "bar" &&
        points.map((p, i) => {
          const barW = Math.min(44, (plotW / points.length) * 0.52);
          const x = xFor(i) - barW / 2;
          const y = yFor(p.value);
          const h = Math.max(4, padT + plotH - y);
          return (
            <g key={`${p.label}-${i}`}>
              <rect
                x={x}
                y={y}
                width={barW}
                height={h}
                rx="4"
                fill={i === points.length - 1 ? accentColor : `${accentColor}AA`}
              />
              {config.showValueLabels !== false && (
                <text
                  x={xFor(i)}
                  y={y - 6}
                  textAnchor="middle"
                  fontSize="10"
                  fontWeight="800"
                  fill="#191F28"
                >
                  {p.displayValue}
                </text>
              )}
            </g>
          );
        })}

      {/* Area / Line chart */}
      {config.chartType === "area" && <polygon points={areaCoords} fill={`url(#${gradId})`} />}
      {(config.chartType === "line" || config.chartType === "area") && (
        <>
          <polyline
            points={lineCoords}
            fill="none"
            stroke={accentColor}
            strokeWidth="2.4"
            strokeLinejoin="round"
            strokeLinecap="round"
          />
          {points.map((p, i) => (
            <g key={`${p.label}-${i}`}>
              <circle
                cx={xFor(i)}
                cy={yFor(p.value)}
                r={i === points.length - 1 ? 5 : 3.8}
                fill="#FFFFFF"
                stroke={accentColor}
                strokeWidth="2.4"
              />
              {config.showValueLabels !== false && (
                <text
                  x={xFor(i)}
                  y={yFor(p.value) - 9}
                  textAnchor="middle"
                  fontSize="10"
                  fontWeight="800"
                  fill="#191F28"
                >
                  {p.displayValue}
                </text>
              )}
            </g>
          ))}
        </>
      )}

      {/* X-axis labels */}
      {points.map((p, i) => (
        <g key={`x-${p.label}-${i}`}>
          <text
            x={xFor(i)}
            y={height - 16}
            textAnchor="middle"
            fontSize="9.5"
            fontWeight="700"
            fill="#334155"
          >
            {p.label}
          </text>
          <text x={xFor(i)} y={height - 4} textAnchor="middle" fontSize="8.5" fill="#8B95A1">
            {p.subLabel}
          </text>
        </g>
      ))}
    </svg>
  );
}

/** Authentic cosmath_report 5-Axis Competency Pentagon Radar SVG */
function PentagonRadarSvg({
  items,
  accentColor,
}: {
  items: Array<{ label: string; score: number }>;
  accentColor: string;
}) {
  const cx = 104;
  const cy = 94;
  const r = 64;
  const rings = [0.33, 0.66, 1];
  const polyFor = (ratioList: number[]) =>
    items
      .map((_, i) => {
        const angle = -Math.PI / 2 + (i * 2 * Math.PI) / items.length;
        const pt = polarToCartesian(cx, cy, r * ratioList[i], angle);
        return `${pt.x.toFixed(1)},${pt.y.toFixed(1)}`;
      })
      .join(" ");

  return (
    <svg viewBox="0 0 208 188" className="h-[172px] w-[198px] shrink-0">
      {rings.map((ring, idx) => (
        <polygon
          key={idx}
          points={polyFor(items.map(() => ring))}
          fill={idx === 2 ? "#FFFFFF" : "none"}
          stroke="#CBD5E1"
          strokeWidth={idx === 2 ? 1.2 : 0.8}
        />
      ))}
      {items.map((item, i) => {
        const angle = -Math.PI / 2 + (i * 2 * Math.PI) / items.length;
        const end = polarToCartesian(cx, cy, r, angle);
        const lbl = polarToCartesian(cx, cy, r + 18, angle);
        return (
          <g key={item.label}>
            <line x1={cx} y1={cy} x2={end.x} y2={end.y} stroke="#E2E8F0" strokeWidth={0.9} />
            <text
              x={lbl.x}
              y={lbl.y + 3}
              textAnchor="middle"
              fontSize="9.5"
              fontWeight="700"
              fill="#334155"
            >
              {item.label}
            </text>
          </g>
        );
      })}
      <polygon
        points={polyFor(items.map(it => Math.max(0.15, Math.min(1, it.score / 100))))}
        fill={accentColor}
        fillOpacity={0.22}
        stroke={accentColor}
        strokeWidth={2}
      />
      {items.map((it, i) => {
        const angle = -Math.PI / 2 + (i * 2 * Math.PI) / items.length;
        const pt = polarToCartesian(cx, cy, r * Math.max(0.15, Math.min(1, it.score / 100)), angle);
        return <circle key={it.label} cx={pt.x} cy={pt.y} r={3.2} fill={accentColor} />;
      })}
    </svg>
  );
}

/** Authentic cosmath_report 6-Axis Exam DNA Hexagon Radar SVG */
function ExamDnaRadarSvg({
  axes,
  accentColor,
}: {
  axes: Array<{ label: string; score: number }>;
  accentColor: string;
}) {
  const cx = 135;
  const cy = 112;
  const r = 74;
  const polyFor = (ratios: number[]) =>
    axes
      .map((_, i) => {
        const angle = -Math.PI / 2 + (i * 2 * Math.PI) / axes.length;
        const pt = polarToCartesian(cx, cy, r * ratios[i], angle);
        return `${pt.x.toFixed(1)},${pt.y.toFixed(1)}`;
      })
      .join(" ");

  return (
    <svg viewBox="0 0 270 226" className="mx-auto h-[206px] w-[250px]">
      {[0.33, 0.66, 1].map((ring, idx) => (
        <polygon
          key={idx}
          points={polyFor(axes.map(() => ring))}
          fill="none"
          stroke="#CBD5E1"
          strokeWidth={idx === 2 ? 1.2 : 0.8}
        />
      ))}
      {axes.map((a, i) => {
        const angle = -Math.PI / 2 + (i * 2 * Math.PI) / axes.length;
        const end = polarToCartesian(cx, cy, r, angle);
        const lbl = polarToCartesian(cx, cy, r + 20, angle);
        return (
          <g key={a.label}>
            <line x1={cx} y1={cy} x2={end.x} y2={end.y} stroke="#CBD5E1" strokeWidth={0.9} />
            <text
              x={lbl.x}
              y={lbl.y + 3}
              textAnchor="middle"
              fontSize="10"
              fontWeight="700"
              fill="#111827"
            >
              {a.label}
            </text>
          </g>
        );
      })}
      <polygon
        points={polyFor(axes.map(a => Math.max(0.12, Math.min(1, a.score / 100))))}
        fill={accentColor}
        fillOpacity={0.28}
        stroke="#111827"
        strokeWidth={1.8}
      />
      {axes.map((a, i) => {
        const angle = -Math.PI / 2 + (i * 2 * Math.PI) / axes.length;
        const pt = polarToCartesian(cx, cy, r * Math.max(0.12, Math.min(1, a.score / 100)), angle);
        return <circle key={a.label} cx={pt.x} cy={pt.y} r={3.5} fill="#111827" />;
      })}
    </svg>
  );
}

/** Folded Ribbon Badge from cosmath_report ExamAnalysisReport ("01", "02", "03", "04") */
function EditorialRibbonBadge({ num, color }: { num: string; color: string }) {
  return (
    <div
      style={{
        position: "absolute",
        top: -14,
        left: 14,
        display: "inline-flex",
        alignItems: "center",
        justifyContent: "center",
        minWidth: 44,
        height: 26,
        padding: "0 11px",
        backgroundColor: color,
        color: "#0B0F17",
        fontSize: 13,
        fontWeight: 900,
        letterSpacing: "-0.02em",
        transform: "skewX(-6deg)",
      }}
    >
      <span style={{ transform: "skewX(6deg)" }}>{num}</span>
    </div>
  );
}

export const UniversalTemplateRenderer = React.forwardRef<HTMLDivElement, RendererProps>(
  function UniversalTemplateRenderer(
    {
      template,
      student,
      classNameLabel = "고1 심화 A반",
      record,
      studentHistory = [],
      customValues,
      aiFeedback,
      dateRangeLabel = "2026.12.15 수업 기준",
      academyName,
      blockConfig,
    },
    ref
  ) {
    const { dsl } = template;
    const { theme, canvas, branding } = dsl;

    const ctx = {
      studentName: student?.name || "학생 이름",
      className: classNameLabel,
      periodLabel: dateRangeLabel,
      academyName: academyName || branding.academyName,
      badgeText: branding.badgeText,
      footerText: branding.footerText || "",
      customValues,
    };

    const backgroundStyle: React.CSSProperties = {
      width: canvas.widthPx,
      minHeight: canvas.minHeightPx,
      backgroundColor: canvas.backgroundColor,
      backgroundImage: canvas.backgroundAssetUrl
        ? `url(${canvas.backgroundAssetUrl})`
        : canvas.backgroundGradient,
      backgroundSize: "cover",
      backgroundPosition: "center",
      fontFamily: theme.fontFamily,
      color: theme.textColor,
      padding: dsl.renderMode === "blocks" ? canvas.paddingPx : 0,
    };

    // ---------- MODE B: FREEFORM LAYERS (Chuseok Greeting, Notice Posters, Covers) ----------
    if (dsl.renderMode === "layers") {
      return (
        <div
          ref={ref}
          style={backgroundStyle}
          className="relative overflow-hidden shadow-lg ring-1 ring-black/10"
        >
          {dsl.category === "seasonal_greeting" && !canvas.backgroundAssetUrl && (
            <>
              <div
                className="pointer-events-none absolute -top-6 right-8 h-28 w-28 rounded-full opacity-85"
                style={{
                  background: "radial-gradient(circle at 35% 35%, #FEF9C3, #F59E0B 72%, transparent 100%)",
                  boxShadow: "0 0 60px rgba(253, 224, 71, 0.45)",
                }}
              />
              <div className="pointer-events-none absolute right-6 bottom-16 h-24 w-48 rounded-full bg-amber-300/10 blur-2xl" />
            </>
          )}

          {(dsl.layers || []).map(layer => {
            const text = interpolate(layer.content, ctx);

            if (layer.kind === "calendar_strip") {
              const weekdayLabels = ["일", "월", "화", "수", "목", "금", "토"];
              const rawDays = String(customValues.week_days || "29, 30, 31, 1, 2, 3, 4")
                .split(",")
                .map(s => s.trim())
                .filter(Boolean)
                .slice(0, 7);
              const days =
                rawDays.length === 7 ? rawDays : ["29", "30", "31", "1", "2", "3", "4"];
              const closedSet = new Set(
                String(customValues.closed_days || "29, 30, 31, 1, 2, 3")
                  .split(",")
                  .map(s => s.trim())
                  .filter(Boolean)
              );
              const noteText = interpolate(
                String(
                  customValues.calendar_note ||
                    "휴원 기간에는 정규 수업 대신 AI 오답 클리닉 과제가 배부됩니다."
                ),
                ctx
              );
              const resumeText = interpolate(
                String(
                  customValues.resume_notice ||
                    "1월 4일(토)부터 겨울방학 특강 및 정상 수업합니다"
                ),
                ctx
              );
              const pillColor = theme.secondaryColor || "#EF6A4C";
              const navyColor = theme.primaryColor || "#132C63";

              return (
                <div
                  key={layer.id}
                  style={{
                    position: "absolute",
                    left: `${layer.xPct}%`,
                    top: `${layer.yPct}%`,
                    width: `${layer.wPct}%`,
                    backgroundColor: layer.style?.backgroundColor || "rgba(255, 255, 255, 0.96)",
                    borderRadius: layer.style?.borderRadius ?? 26,
                    padding: layer.style?.padding || "22px 24px 20px",
                    boxShadow:
                      layer.style?.boxShadow || "0 12px 30px rgba(19, 44, 99, 0.08)",
                    border: layer.style?.borderColor
                      ? `1px solid ${layer.style.borderColor}`
                      : "1px solid rgba(255,255,255,0.9)",
                  }}
                >
                  {/* Weekday Headers */}
                  <div className="grid grid-cols-7 text-center">
                    {weekdayLabels.map(wd => (
                      <div
                        key={wd}
                        className="pb-2 text-[14px] font-extrabold"
                        style={{ color: navyColor }}
                      >
                        {wd}
                      </div>
                    ))}
                  </div>
                  <div className="mb-2.5 h-px w-full bg-[#DCE6F2]" />

                  {/* Dates Strip with Continuous Closed-Range Pill */}
                  <div className="grid grid-cols-7 text-center">
                    {days.map((d, i) => {
                      const isClosed = closedSet.has(d);
                      const prevClosed = i > 0 && closedSet.has(days[i - 1]);
                      const nextClosed = i < days.length - 1 && closedSet.has(days[i + 1]);
                      const radiusLeft = isClosed && !prevClosed ? 999 : 0;
                      const radiusRight = isClosed && !nextClosed ? 999 : 0;
                      return (
                        <div
                          key={`${d}-${i}`}
                          className="flex h-8 items-center justify-center font-mono-tabular text-[14px] font-bold"
                          style={{
                            backgroundColor: isClosed ? pillColor : "transparent",
                            color: isClosed ? "#FFFFFF" : navyColor,
                            borderTopLeftRadius: radiusLeft,
                            borderBottomLeftRadius: radiusLeft,
                            borderTopRightRadius: radiusRight,
                            borderBottomRightRadius: radiusRight,
                          }}
                        >
                          {d}
                        </div>
                      );
                    })}
                  </div>

                  {noteText && (
                    <div className="mt-4 text-center text-[12px] font-medium text-[#55637A]">
                      {noteText}
                    </div>
                  )}
                  {resumeText && (
                    <div
                      className="mt-1.5 text-center text-[17px] font-extrabold tracking-[-0.02em]"
                      style={{ color: navyColor }}
                    >
                      {resumeText}
                    </div>
                  )}
                </div>
              );
            }

            if (layer.kind === "badge" && layer.align === "center") {
              return (
                <div
                  key={layer.id}
                  style={{
                    position: "absolute",
                    left: `${layer.xPct}%`,
                    top: `${layer.yPct}%`,
                    width: `${layer.wPct}%`,
                    textAlign: "center",
                  }}
                >
                  <span
                    style={{
                      display: "inline-block",
                      fontSize: layer.style?.fontSize,
                      fontWeight: layer.style?.fontWeight,
                      fontFamily: layer.style?.fontFamily || theme.fontFamily,
                      color: layer.style?.color || theme.textColor,
                      backgroundColor: layer.style?.backgroundColor,
                      border: layer.style?.borderColor
                        ? `1px solid ${layer.style.borderColor}`
                        : undefined,
                      borderRadius: layer.style?.borderRadius,
                      padding: layer.style?.padding,
                      letterSpacing: layer.style?.letterSpacing,
                      lineHeight: layer.style?.lineHeight,
                      boxShadow: layer.style?.boxShadow,
                      whiteSpace: "pre-line",
                    }}
                  >
                    {text}
                  </span>
                </div>
              );
            }

            return (
              <div
                key={layer.id}
                style={{
                  position: "absolute",
                  left: `${layer.xPct}%`,
                  top: `${layer.yPct}%`,
                  width: `${layer.wPct}%`,
                  textAlign: layer.align || "left",
                  fontSize: layer.style?.fontSize,
                  fontWeight: layer.style?.fontWeight,
                  fontFamily: layer.style?.fontFamily || theme.fontFamily,
                  color: layer.style?.color || theme.textColor,
                  backgroundColor: layer.style?.backgroundColor,
                  border: layer.style?.borderColor ? `1px solid ${layer.style.borderColor}` : undefined,
                  borderRadius: layer.style?.borderRadius,
                  padding: layer.style?.padding,
                  letterSpacing: layer.style?.letterSpacing,
                  lineHeight: layer.style?.lineHeight,
                  textShadow: layer.style?.textShadow,
                  boxShadow: layer.style?.boxShadow,
                  whiteSpace: "pre-line",
                }}
              >
                {text}
              </div>
            );
          })}
        </div>
      );
    }

    // ---------- MODE A-1: COSMATH EDITORIAL BLUE EXAM ANALYSIS INFOGRAPHIC ----------
    if (dsl.category === "exam_analysis") {
      const accent = theme.primaryColor || "#4C9AFF";
      const headline = String(
        customValues.headline ||
          "모의고사 4점 조건 해석형 문항이 대거 출제되어 체감 난이도가 크게 상승했습니다."
      );
      const unitBars = [
        { unit: "이차방정식과 이차함수", pts: 34, count: 7 },
        { unit: "다항식 · 나머지정리", pts: 24, count: 6 },
        { unit: "복소수와 여러 방정식", pts: 22, count: 5 },
        { unit: "인수분해 · 고차방정식", pts: 20, count: 4 },
      ];
      const donutSlices = [
        { label: "학원 자체 기출 변형집", pct: 46, color: accent },
        { label: "시중 심화서 (블랙라벨)", pct: 26, color: "#111827" },
        { label: "교과서 · 프린트 연계", pct: 14.4, color: "#7EB6FF" },
        { label: "신유형 · 자체 출제", pct: 13.6, color: "#CBD5E1" },
      ];
      let cursor = 0;
      const donutArcs = donutSlices.map(s => {
        const start = cursor;
        const end = cursor + (s.pct / 100) * 360;
        cursor = end;
        return { ...s, start, end };
      });
      const dnaAxes = [
        { label: "계산량", score: 78 },
        { label: "사고·추론", score: 92 },
        { label: "도형·그래프", score: 72 },
        { label: "보기·조건", score: 86 },
        { label: "시간 압박", score: 89 },
        { label: "교재 연계", score: 86 },
      ];

      return (
        <div
          ref={ref}
          style={{
            ...backgroundStyle,
            backgroundColor: "#F5F3EC",
            border: "1px solid #DDD8CA",
            color: "#111827",
          }}
          className="relative overflow-hidden shadow-lg"
        >
          <div className="mb-7">
            <div className="flex items-center justify-between text-[10px] font-extrabold tracking-[0.12em] text-[#475569] uppercase">
              <span>{branding.badgeText}</span>
              <span>{ctx.academyName}</span>
            </div>
            <h2 className="mt-2 text-[26px] font-black tracking-[-0.03em] text-[#0B0F17]">
              {interpolate(branding.titleTemplate, ctx)}
            </h2>
            <div className="mt-1.5 flex items-center justify-between text-xs text-[#334155]">
              <span>{branding.subtitleTemplate}</span>
              <span className="font-mono-tabular font-bold">22문항 · 50분 · 100점 만점</span>
            </div>
            <div className="mt-2.5 h-[5px] w-full" style={{ backgroundColor: accent }} />
            <div
              className="mt-3 px-3.5 py-2.5 text-xs leading-relaxed font-bold text-[#0F172A]"
              style={{
                backgroundColor: "rgba(76, 154, 255, 0.14)",
                borderLeft: `4px solid ${accent}`,
              }}
            >
              {headline}
            </div>
          </div>

          <div className="space-y-6">
            <div className="relative mt-3 border-[1.5px] border-[#1F242D] bg-[#F5F3EC] px-5 pt-6 pb-4">
              <EditorialRibbonBadge num="01" color={accent} />
              <div className="mb-3 flex items-baseline justify-between">
                <h3 className="text-sm font-black text-[#0B0F17]">단원별 배점 비중 및 문항 분포</h3>
                <span className="text-[11px] font-semibold text-[#475569]">상위 핵심 4개 단원</span>
              </div>
              <div className="space-y-2.5">
                {unitBars.map(u => (
                  <div key={u.unit} className="grid grid-cols-12 items-center gap-2 text-xs">
                    <span className="col-span-4 truncate font-bold text-[#111827]">{u.unit}</span>
                    <div className="col-span-6 h-3.5 bg-[#E6E2D5]">
                      <div
                        className="h-full"
                        style={{ width: `${Math.min(100, (u.pts / 38) * 100)}%`, backgroundColor: accent }}
                      />
                    </div>
                    <span className="col-span-2 text-right font-mono-tabular font-extrabold text-[#0B0F17]">
                      {u.pts}점 ({u.count})
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-12 gap-4">
              <div className="relative col-span-6 mt-2 border-[1.5px] border-[#1F242D] bg-[#F5F3EC] px-4 pt-6 pb-4">
                <EditorialRibbonBadge num="02" color={accent} />
                <h3 className="text-xs font-black text-[#0B0F17]">학원 교재 연계 · 적중률</h3>
                <div className="mt-2 flex flex-col items-center">
                  <svg viewBox="0 0 180 180" className="h-[156px] w-[156px]">
                    {donutArcs.map(seg => (
                      <path
                        key={seg.label}
                        d={buildDonutArcPath(90, 90, 74, 46, seg.start, seg.end)}
                        fill={seg.color}
                      />
                    ))}
                    <text x="90" y="86" textAnchor="middle" fontSize="22" fontWeight="900" fill="#0B0F17">
                      86.4%
                    </text>
                    <text x="90" y="104" textAnchor="middle" fontSize="9.5" fontWeight="700" fill="#475569">
                      교재 연계 적중
                    </text>
                  </svg>
                  <div className="mt-2 w-full space-y-1 text-[10.5px]">
                    {donutSlices.map(s => (
                      <div key={s.label} className="flex items-center justify-between">
                        <span className="inline-flex items-center gap-1.5 font-semibold text-[#1F242D]">
                          <span className="inline-block h-2.5 w-2.5" style={{ backgroundColor: s.color }} />
                          {s.label}
                        </span>
                        <span className="font-mono-tabular font-extrabold">{s.pct}%</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              <div className="relative col-span-6 mt-2 border-[1.5px] border-[#1F242D] bg-[#F5F3EC] px-4 pt-6 pb-4">
                <EditorialRibbonBadge num="03" color={accent} />
                <h3 className="text-xs font-black text-[#0B0F17]">시험지 6축 출제 DNA</h3>
                <div className="mt-1">
                  <ExamDnaRadarSvg axes={dnaAxes} accentColor={accent} />
                </div>
              </div>
            </div>

            <div className="relative mt-2 border-[1.5px] border-[#1F242D] bg-[#F5F3EC] px-5 pt-6 pb-5">
              <EditorialRibbonBadge num="04" color={accent} />
              <h3 className="text-sm font-black text-[#0B0F17]">핵심 적중 요약 및 1등급 대비 전략</h3>
              <div className="mt-3 grid grid-cols-2 gap-3 text-xs">
                <div className="border border-[#1F242D]/20 bg-white/75 p-3">
                  <div className="text-[10px] font-bold text-[#475569]">학원 교재 적중률</div>
                  <div className="mt-1 font-extrabold text-[#0B0F17]">
                    {String(customValues.hit_rate || "86.4% (22문항 중 19문항 유사·변형)")}
                  </div>
                </div>
                <div className="border border-[#1F242D]/20 bg-white/75 p-3">
                  <div className="text-[10px] font-bold text-[#475569]">예상 1등급 컷</div>
                  <div className="mt-1 font-extrabold text-[#0B0F17]">
                    {String(customValues.cut_grade1 || "89점 (전년 대비 -4점)")}
                  </div>
                </div>
              </div>
              <p className="mt-3 border-l-4 border-[#111827] bg-white/75 p-3 text-xs leading-6 font-medium text-[#111827] whitespace-pre-line">
                {String(
                  customValues.strategy_tip ||
                    "조건 해석형 킬러 문항 대비를 위해 모의고사 4점 쌍둥이 변형 훈련이 필수입니다."
                )}
              </p>
            </div>
          </div>

          <div className="mt-6 flex items-center justify-between border-t border-[#1F242D]/20 pt-3 text-[10px] font-semibold text-[#475569]">
            <span>{ctx.academyName}</span>
            <span>{branding.footerText}</span>
          </div>
        </div>
      );
    }

    // ---------- MODE A-2: COSMATH DAILY REPORT (Image 2 Exact Layout + Dynamic Charts) ----------
    const accent = theme.primaryColor || "#2563EB";
    const fullHistory = studentHistory.length > 0 ? studentHistory : record ? [record] : [];
    const latestRec = record || fullHistory[fullHistory.length - 1];
    const reportDateStr = (latestRec?.date || "2026-12-15").replaceAll("-", ".");
    const resolvedBooks = resolveRecordTextbooks(latestRec);
    const displayBooks =
      resolvedBooks.length > 0
        ? resolvedBooks
        : [
            {
              id: "tb-sample-1",
              title: "쎈 공통수학1",
              role: "정규수업",
              progressScope: "p.64~72 (이차방정식과 이차함수)",
              nextHomework: "p.73~78 B단계 짝수번",
              completedPage: 72,
              totalPages: 180,
            },
          ];
    const progressPct = resolvedBooks.length > 0 ? computeBooksProgressPct(resolvedBooks) : 65;

    const allExams = fullHistory.flatMap(r => r.exams.map(e => ({ ...e, date: r.date })));
    const todayExam = latestRec?.exams?.[latestRec.exams.length - 1];
    const latestExam = allExams[allExams.length - 1];
    const hasAnyExams = allExams.length > 0;
    const latestScore = latestExam?.score ?? null;
    const avgExamScore = hasAnyExams
      ? Math.round(allExams.reduce((sum, e) => sum + e.score, 0) / allExams.length)
      : null;
    const maxExamScore = hasAnyExams ? Math.max(...allExams.map(e => e.score)) : null;

    const attStatus = (latestRec?.attendance || "").trim();
    const hasAttendance = Boolean(attStatus);
    const hwStatus = (latestRec?.homework || "").trim();
    const hasHomework = Boolean(hwStatus);
    const hwLabel =
      hwStatus === "O"
        ? "완료 (O)"
        : hwStatus === "△"
          ? "일부 완료 (△)"
          : hwStatus === "X"
            ? "미완료 (X)"
            : "";
    const hwColor =
      hwStatus === "O" ? "#16A34A" : hwStatus === "△" ? "#D97706" : hwStatus === "X" ? "#DC2626" : "#191F28";
    const hwPct = hwStatus === "O" ? 100 : hwStatus === "△" ? 50 : hwStatus === "X" ? 0 : 0;
    const totalWrong = latestRec?.totalWrong ?? 0;
    const correctedCount = latestRec?.correctedCount ?? 0;
    const wrongDone = Boolean(latestRec?.wrongCompleted);
    const hasWrong = Boolean(
      latestRec &&
        (wrongDone ||
          totalWrong > 0 ||
          correctedCount > 0 ||
          (latestRec.wrongUnits && latestRec.wrongUnits.length > 0))
    );
    const wrongPct = wrongDone
      ? 100
      : totalWrong > 0
        ? Math.round((correctedCount / totalWrong) * 100)
        : 0;
    const wrongStatusLabel = wrongDone ? "오답 완료" : `${correctedCount}/${totalWrong} 해결`;
    const hasProgressData =
      resolvedBooks.length > 0 &&
      resolvedBooks.some(b =>
        Boolean(b.progressScope.trim() || b.nextHomework.trim() || b.completedPage > 0)
      );

    const shouldSyncBlocks =
      template.category === "student_report" &&
      template.syncWithAcademyBlocks !== false &&
      Boolean(blockConfig);
    const normBlocks = normalizeBlockConfig(blockConfig);
    const showBlock = (id: Parameters<typeof isBlockShownInReport>[1]) =>
      !shouldSyncBlocks || isBlockShownInReport(normBlocks, id);
    const reportCustomBlocks = shouldSyncBlocks ? getReportVisibleCustomBlocks(normBlocks) : [];

    const competencyItems = [
      ...(showBlock("attendance") && hasAttendance
        ? [{ label: "출석 성실", score: attStatus === "출석" ? 100 : attStatus === "지각" ? 80 : 60 }]
        : []),
      ...(showBlock("homework") && hasHomework
        ? [{ label: "과제 수행", score: hwStatus === "O" ? 96 : hwStatus === "△" ? 72 : 50 }]
        : []),
      ...(showBlock("wrong_clinic") && hasWrong
        ? [{ label: "오답 정복", score: Math.max(45, wrongPct) }]
        : []),
      ...(showBlock("exam") && latestScore !== null
        ? [{ label: "평가 성취", score: latestScore }]
        : []),
      ...(showBlock("progress") && hasProgressData
        ? [{ label: "교재 진도", score: Math.max(55, progressPct) }]
        : []),
    ];

    const kpiCards: Array<{
      key: string;
      label: string;
      value: string;
      valueColor?: string;
      sub: string;
    }> = [];

    if (showBlock("attendance") && hasAttendance) {
      kpiCards.push({
        key: "attendance",
        label: "오늘 출결 상태",
        value: attStatus,
        valueColor:
          attStatus === "출석"
            ? "#16A34A"
            : attStatus === "지각"
              ? "#D97706"
              : attStatus === "결석"
                ? "#DC2626"
                : "#191F28",
        sub: attStatus === "출석" ? "정상 등원 및 수업 완료" : "수업 출결 확인 완료",
      });
    }
    if (showBlock("homework") && hasHomework) {
      kpiCards.push({
        key: "homework",
        label: "당일 과제 검사",
        value: hwLabel,
        valueColor: hwColor,
        sub: "당일 제출 과제 확인 완료",
      });
    }
    if (showBlock("exam")) {
      kpiCards.push({
        key: "exam",
        label: "당일 테스트 결과",
        value: todayExam ? `${todayExam.score}점` : "미응시",
        sub: todayExam
          ? `${todayExam.name} (${todayExam.maxScore}점 만점)`
          : "당일 시험 기록 없음",
      });
    }
    if (showBlock("wrong_clinic") && hasWrong) {
      kpiCards.push({
        key: "wrong_clinic",
        label: "당일 오답 클리닉",
        value: wrongStatusLabel,
        valueColor: wrongDone ? "#16A34A" : accent,
        sub: wrongDone ? "당일 오답 클리닉 완료 확인" : "남은 오답 쌍둥이 클리닉 연계",
      });
    }

    const showWrongHw = showBlock("homework") && hasHomework;
    const showWrongClinic = showBlock("wrong_clinic") && hasWrong;
    const hasWrongSectionData = showWrongHw || showWrongClinic;

    const academySummaryItems: Array<{ key: string; label: string; value: string; highlight?: boolean }> = [];
    if (
      shouldSyncBlocks &&
      showBlock("attitude") &&
      isBlockShownInReport(normBlocks, "attitude") &&
      latestRec?.attitude?.trim()
    ) {
      academySummaryItems.push({
        key: "attitude",
        label: "수업 태도 · 집중도",
        value: latestRec.attitude,
        highlight: latestRec.attitude === "상",
      });
    }
    if (
      shouldSyncBlocks &&
      showBlock("vocab") &&
      isBlockShownInReport(normBlocks, "vocab") &&
      latestRec?.vocabStatus?.trim()
    ) {
      academySummaryItems.push({
        key: "vocab",
        label: "단어 · 암기 테스트",
        value: latestRec.vocabStatus,
        highlight: latestRec.vocabStatus === "통과",
      });
    }
    for (const cb of reportCustomBlocks) {
      const rawVal = latestRec?.customBlockValues?.[cb.id];
      if (cb.type === "check") {
        if (rawVal === undefined) continue;
        academySummaryItems.push({
          key: cb.id,
          label: cb.label,
          value: rawVal ? "✓ 완료" : "미완료",
          highlight: Boolean(rawVal),
        });
      } else if (rawVal !== undefined && rawVal !== null && String(rawVal).trim() !== "") {
        academySummaryItems.push({
          key: cb.id,
          label: cb.label,
          value: `${rawVal}${cb.unit ? ` ${cb.unit}` : ""}`,
        });
      }
    }
    const hasExtraAcademyBlocks = academySummaryItems.length > 0;

    let sectionsToRender: TemplateSection[] = (dsl.sections || []).filter(s => {
      if (s.visible === false) return false;
      if (s.type === "kpi_strip" && kpiCards.length === 0) return false;
      if (s.type === "wrong_clinic") {
        if (shouldSyncBlocks && !showBlock("wrong_clinic")) return false;
        if (!hasWrongSectionData) return false;
      }
      if (s.type === "competency_radar" && competencyItems.length < 3) return false;
      if (s.type === "academy_blocks_summary" && !hasExtraAcademyBlocks) return false;
      if (s.type === "data_chart" || s.type === "score_chart") {
        const query: DataQuerySpec = s.dataQuery ?? { source: "exams", limit: 5 };
        if (shouldSyncBlocks) {
          if (query.source === "exams" && !showBlock("exam")) return false;
          if (query.source === "wrong_rate" && !showBlock("wrong_clinic")) return false;
          if (query.source === "homework" && !showBlock("homework")) return false;
          if (query.source === "attendance" && !showBlock("attendance")) return false;
          if (query.source === "progress" && !showBlock("progress")) return false;
        }
        const series = resolveChartSeries(fullHistory, query, s.chartConfig?.unitSuffix);
        if (series.length === 0) return false;
      }
      if (shouldSyncBlocks) {
        if (s.type === "progress_tracker" && !showBlock("progress")) return false;
        if (s.type === "feedback_box" && !showBlock("comment")) return false;
      }
      return true;
    });

    // Safety net: never leave a blocks-mode template completely blank
    if (sectionsToRender.length === 0) {
      sectionsToRender = [
        { id: "fallback-hero", type: "hero_header", title: "헤더", colSpan: 12, visible: true },
        ...(dsl.customFields.length > 0
          ? [{ id: "fallback-kv", type: "custom_kv_grid" as const, title: "핵심 내용", colSpan: 12 as const, visible: true }]
          : []),
        { id: "fallback-fb", type: "feedback_box", title: "종합 코멘트", colSpan: 12, visible: true },
      ];
    }

    // If synced & extra blocks (attitude / vocab / customBlocks) are enabled for reports,
    // automatically inject the summary section right before feedback_box/footer if not already present.
    if (
      hasExtraAcademyBlocks &&
      !sectionsToRender.some(s => s.type === "academy_blocks_summary")
    ) {
      const insertIdx = sectionsToRender.findIndex(
        s => s.type === "feedback_box" || s.type === "footer_notice"
      );
      const extraSec: TemplateSection = {
        id: "sec-academy-blocks-auto",
        type: "academy_blocks_summary",
        title: "추가 학습 체크",
        colSpan: 12,
        visible: true,
      };
      if (insertIdx >= 0) {
        sectionsToRender = [
          ...sectionsToRender.slice(0, insertIdx),
          extraSec,
          ...sectionsToRender.slice(insertIdx),
        ];
      } else {
        sectionsToRender = [...sectionsToRender, extraSec];
      }
    }

    // Dynamic visual tokens extracted from the template theme (honors poster/worksheet/clean designs!)
    const primary = theme.primaryColor || accent;
    const primaryFg = isLightColor(primary) ? "#111111" : "#FFFFFF";
    const borderColor = theme.cardBorderColor || "#E5E8EB";
    const borderWidth = Math.max(1, Math.min(3, theme.borderWidthPx ?? (theme.headerStyle === "poster_grid" ? 2 : 1)));
    const cardRadius = Math.max(0, Math.min(24, theme.radiusPx ?? 12));
    const surfaceBg = theme.surfaceColor || "#FFFFFF";
    const tintBg = theme.tintColor || (isLightColor(primary) ? "#EFF6FF" : "#F4F8FF");
    const badgeBg = theme.badgeBgColor || (theme.headerStyle === "poster_grid" ? "#111111" : "#F8FBFF");
    const badgeFg = theme.badgeTextColor || (theme.headerStyle === "poster_grid" ? "#FFFFFF" : accent);
    const headerStyle = theme.headerStyle || "clean";
    const sectionHeaderStyle =
      theme.sectionHeaderStyle || (headerStyle === "poster_grid" ? "bar" : "line");
    const isPoster = headerStyle === "poster_grid" || sectionHeaderStyle === "bar";
    const cardBoxStyle: React.CSSProperties = {
      backgroundColor: surfaceBg,
      border: `${borderWidth}px solid ${borderColor}`,
      borderRadius: cardRadius,
    };

    const SectionHeading = ({ title, right }: { title: string; right?: string }) => {
      if (sectionHeaderStyle === "bar") {
        return (
          <div
            className="flex items-center justify-between px-3.5 py-2"
            style={{
              backgroundColor: primary,
              color: primaryFg,
              border: `${borderWidth}px solid ${borderColor}`,
              borderBottomWidth: 0,
              borderTopLeftRadius: cardRadius,
              borderTopRightRadius: cardRadius,
            }}
          >
            <span className="text-[12.5px] font-extrabold tracking-[-0.01em]">{title}</span>
            {right && (
              <span className="text-[10px] font-bold opacity-80">{right}</span>
            )}
          </div>
        );
      }
      if (sectionHeaderStyle === "pill") {
        return (
          <div className="mb-2 flex items-center justify-between">
            <span
              className="inline-flex items-center px-3 py-1 text-[11.5px] font-extrabold"
              style={{
                backgroundColor: primary,
                color: primaryFg,
                borderRadius: Math.max(4, cardRadius),
              }}
            >
              {title}
            </span>
            {right && <span className="text-[10.5px] font-medium text-[#8B95A1]">{right}</span>}
          </div>
        );
      }
      return (
        <div className="mb-2 flex items-center justify-between">
          <div className="flex items-center gap-2 text-[13px] font-extrabold" style={{ color: theme.textColor || "#191F28" }}>
            <span className="inline-block h-[2.5px] w-3 rounded-full" style={{ backgroundColor: accent }} />
            <span>{title}</span>
          </div>
          {right && <span className="text-[10.5px] font-medium text-[#8B95A1]">{right}</span>}
        </div>
      );
    };

    const attachedCardStyle: React.CSSProperties =
      sectionHeaderStyle === "bar"
        ? {
            backgroundColor: surfaceBg,
            border: `${borderWidth}px solid ${borderColor}`,
            borderBottomLeftRadius: cardRadius,
            borderBottomRightRadius: cardRadius,
          }
        : cardBoxStyle;

    const ringRadius = 25;
    const ringCirc = 2 * Math.PI * ringRadius;

    // Compact height automatically when minimal blocks are active so reports never look empty
    const effectiveMinHeight =
      sectionsToRender.length <= 4
        ? Math.min(canvas.minHeightPx, 620)
        : canvas.minHeightPx;

    return (
      <div
        ref={ref}
        style={{
          ...backgroundStyle,
          minHeight: effectiveMinHeight,
          backgroundColor: canvas.backgroundColor || "#FFFFFF",
          border: `${borderWidth}px solid ${borderColor}`,
          color: theme.textColor || "#191F28",
        }}
        className="relative overflow-hidden shadow-lg"
      >
        <div className={isPoster ? "space-y-3.5" : "space-y-5"}>
          {sectionsToRender.map(sec => {
            if (sec.type === "hero_header") {
              const resolvedTitle = interpolate(
                branding.titleTemplate || `${ctx.academyName} · 일일 리포트`,
                ctx
              );
              const resolvedSub = branding.subtitleTemplate
                ? interpolate(branding.subtitleTemplate, ctx)
                : "";

              if (headerStyle === "poster_grid") {
                return (
                  <div key={sec.id} className="grid grid-cols-12 gap-2">
                    {/* Left decorative motif column */}
                    <div className="col-span-2 grid grid-rows-2 gap-2">
                      <div
                        className="flex items-center justify-center text-[18px] font-black"
                        style={{
                          backgroundColor: "#FAFAFA",
                          border: `${borderWidth}px solid ${borderColor}`,
                          borderRadius: cardRadius,
                          color: primary === "#111111" ? "#111111" : accent,
                        }}
                      >
                        ✦
                      </div>
                      <div
                        className="flex items-center justify-center font-mono-tabular text-[11px] font-extrabold"
                        style={{
                          backgroundColor: tintBg,
                          border: `${borderWidth}px solid ${borderColor}`,
                          borderRadius: cardRadius,
                          color: "#111111",
                        }}
                      >
                        {reportDateStr.slice(5)}
                      </div>
                    </div>

                    {/* Center bold title frame */}
                    <div
                      className="col-span-7 flex flex-col items-center justify-center px-4 py-4 text-center"
                      style={{
                        backgroundColor: surfaceBg,
                        border: `${borderWidth}px solid ${borderColor}`,
                        borderRadius: cardRadius,
                      }}
                    >
                      {branding.badgeText && (
                        <span
                          className="mb-1.5 inline-block px-2 py-0.5 font-mono-tabular text-[9.5px] font-extrabold tracking-[0.06em]"
                          style={{ backgroundColor: badgeBg, color: badgeFg }}
                        >
                          {branding.badgeText}
                        </span>
                      )}
                      <h1
                        className="text-[24px] font-black leading-[1.2] tracking-[-0.03em]"
                        style={{ color: theme.textColor || "#111111" }}
                      >
                        {resolvedTitle}
                      </h1>
                      {resolvedSub && (
                        <p className="mt-1 text-[11px] font-semibold" style={{ color: theme.mutedTextColor || "#555555" }}>
                          {resolvedSub}
                        </p>
                      )}
                    </div>

                    {/* Right info card column */}
                    <div className="col-span-3 grid grid-rows-2 gap-2">
                      <div
                        className="flex flex-col items-center justify-center px-2 py-2 text-center"
                        style={{
                          backgroundColor: isLightColor(primary) ? `${primary}55` : tintBg,
                          border: `${borderWidth}px solid ${borderColor}`,
                          borderRadius: cardRadius,
                        }}
                      >
                        <div className="text-[10px] font-bold text-[#333333]">{ctx.academyName}</div>
                        <div className="mt-0.5 text-[11px] font-extrabold text-[#111111]">
                          [{ctx.studentName}]
                        </div>
                      </div>
                      <div
                        className="flex flex-col items-center justify-center px-2 py-1.5 text-center"
                        style={{
                          backgroundColor: surfaceBg,
                          border: `${borderWidth}px solid ${borderColor}`,
                          borderRadius: cardRadius,
                        }}
                      >
                        <div className="text-[10px] font-bold text-[#555555]">{student?.grade || "재원생"}</div>
                        <div className="truncate text-[10px] font-semibold text-[#111111]">{ctx.className}</div>
                      </div>
                    </div>
                  </div>
                );
              }

              if (headerStyle === "banner_bar") {
                return (
                  <div
                    key={sec.id}
                    className="flex items-center justify-between px-5 py-4"
                    style={{
                      backgroundColor: primary,
                      color: primaryFg,
                      border: `${borderWidth}px solid ${borderColor}`,
                      borderRadius: cardRadius,
                    }}
                  >
                    <div>
                      <span
                        className="inline-block px-2 py-0.5 font-mono-tabular text-[9.5px] font-extrabold tracking-[0.06em]"
                        style={{ backgroundColor: badgeBg, color: badgeFg, borderRadius: Math.min(4, cardRadius) }}
                      >
                        {branding.badgeText || "REPORT"}
                      </span>
                      <div className="mt-1.5 text-[19px] font-extrabold leading-tight tracking-[-0.02em]">
                        {resolvedTitle}
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="text-[13px] font-extrabold">{ctx.studentName}</div>
                      <div className="text-[10.5px] opacity-85">
                        {student?.grade || "고1"} · {ctx.className}
                      </div>
                      <div className="mt-0.5 font-mono-tabular text-[9.5px] opacity-75">{reportDateStr}</div>
                    </div>
                  </div>
                );
              }

              return (
                <div
                  key={sec.id}
                  className="flex items-baseline justify-between border-b-[1.5px] border-[#191F28] pb-3.5"
                >
                  <div className="text-[14px] font-extrabold text-[#191F28]">
                    {ctx.studentName}{" "}
                    <span className="text-[11px] font-semibold text-[#6B7684]">
                      ({student?.grade || "고1"} · {ctx.className})
                    </span>
                  </div>
                  <div className="font-mono-tabular text-[10.5px] font-medium text-[#8B95A1]">
                    수업일: {reportDateStr}
                  </div>
                </div>
              );
            }

            if (sec.type === "callout_banner") {
              const firstKey = sec.customFieldKeys?.[0];
              const fieldSpec = firstKey ? dsl.customFields.find(f => f.key === firstKey) : undefined;
              const rawContent =
                (firstKey ? customValues[firstKey] : undefined) ??
                sec.content ??
                fieldSpec?.defaultValue ??
                branding.subtitleTemplate ??
                sec.title;
              const resolvedText = interpolate(String(rawContent || ""), ctx);
              return (
                <div
                  key={sec.id}
                  className="flex items-center gap-3 px-4 py-3"
                  style={{
                    backgroundColor: sec.style?.backgroundColor || tintBg,
                    border: `${borderWidth}px solid ${borderColor}`,
                    borderRadius: cardRadius,
                  }}
                >
                  <span
                    className="shrink-0 px-3 py-1 text-[11px] font-extrabold"
                    style={{
                      backgroundColor: badgeBg,
                      color: badgeFg,
                      borderRadius: Math.min(4, cardRadius),
                    }}
                  >
                    {sec.badgeText || sec.title}
                  </span>
                  <span
                    className="text-[13.5px] font-extrabold leading-snug"
                    style={{ color: theme.textColor || "#111111" }}
                  >
                    {resolvedText}
                  </span>
                </div>
              );
            }

            if (sec.type === "kpi_strip") {
              if (kpiCards.length === 0) return null;

              const gridClass =
                kpiCards.length === 1
                  ? "grid-cols-1"
                  : kpiCards.length === 3
                    ? "grid-cols-3"
                    : "grid-cols-2";

              return (
                <div key={sec.id}>
                  <SectionHeading title={sec.title || "오늘 수업 한눈에"} right={`${reportDateStr} 수업 요약`} />
                  <div
                    className={`grid ${gridClass} overflow-hidden`}
                    style={attachedCardStyle}
                  >
                    {kpiCards.map((card, idx) => (
                      <div
                        key={card.key}
                        className={`border-[#F2F4F6] p-4 ${
                          kpiCards.length === 3
                            ? idx < 2
                              ? "border-r"
                              : ""
                            : kpiCards.length >= 2
                              ? `${idx % 2 === 0 ? "border-r" : ""} ${idx < kpiCards.length - 2 ? "border-b" : ""}`
                              : ""
                        }`}
                      >
                        <div className="text-[10.5px] font-semibold text-[#8B95A1]">{card.label}</div>
                        <div
                          className="mt-1 text-[21px] font-extrabold leading-tight text-[#191F28]"
                          style={card.valueColor ? { color: card.valueColor } : undefined}
                        >
                          {card.value}
                        </div>
                        <div className="mt-1 text-[10px] text-[#8B95A1]">{card.sub}</div>
                      </div>
                    ))}
                  </div>
                </div>
              );
            }

            if (sec.type === "wrong_clinic") {
              if (!hasWrongSectionData) return null;
              const activeRingPct = showWrongHw ? hwPct : wrongPct;
              const activeRingDash = (activeRingPct / 100) * ringCirc;
              const defaultWrongTitle = "오늘 과제 이행과 오답 클리닉 점검";
              const sectionTitle =
                !sec.title || sec.title === defaultWrongTitle
                  ? showWrongHw && showWrongClinic
                    ? defaultWrongTitle
                    : showWrongHw
                      ? "오늘 과제 이행 점검"
                      : "오늘 오답 클리닉 점검"
                  : sec.title;

              return (
                <div key={sec.id}>
                  <SectionHeading title={sectionTitle} right={`${reportDateStr} 기준`} />
                  <div
                    className="grid grid-cols-12 items-center gap-4 p-4"
                    style={attachedCardStyle}
                  >
                    <div className="col-span-7 flex items-center gap-4">
                      <div className="relative flex h-[64px] w-[64px] shrink-0 items-center justify-center">
                        <svg viewBox="0 0 64 64" className="h-[64px] w-[64px] -rotate-90">
                          <circle cx="32" cy="32" r={ringRadius} fill="none" stroke="#E5E8EB" strokeWidth="6.5" />
                          <circle
                            cx="32"
                            cy="32"
                            r={ringRadius}
                            fill="none"
                            stroke={accent}
                            strokeWidth="6.5"
                            strokeLinecap="round"
                            strokeDasharray={`${activeRingDash} ${ringCirc}`}
                          />
                        </svg>
                        <span className="absolute font-mono-tabular text-[12px] font-extrabold text-[#191F28]">
                          {activeRingPct}%
                        </span>
                      </div>
                      <div>
                        <div className="text-[13px] font-extrabold text-[#191F28]">
                          {showWrongHw
                            ? `당일 과제 상태: ${hwLabel}`
                            : `당일 오답 클리닉: ${wrongStatusLabel}`}
                        </div>
                        <p className="mt-0.5 text-[10.5px] text-[#6B7684]">
                          {showWrongHw && showWrongClinic
                            ? `과제 성실 수행률 ${hwPct}% · ${
                                wrongDone ? "당일 오답 클리닉 완료 확인" : `오답 ${correctedCount}/${totalWrong} 해결 중`
                              }`
                            : showWrongHw
                              ? `과제 성실 수행률 ${hwPct}%`
                              : wrongDone
                                ? "당일 오답 클리닉 완료 확인"
                                : `오답 정복률 ${wrongPct}% · 남은 오답 클리닉 연계`}
                        </p>
                      </div>
                    </div>

                    <div className="col-span-5 space-y-2 text-[11px]">
                      {showWrongHw && (
                        <div className="flex items-center justify-between rounded-[8px] border border-[#E5E8EB] bg-[#F9FAFB] px-3 py-2">
                          <span className="font-semibold text-[#4E5968]">당일 숙제 제출</span>
                          <span className="font-extrabold" style={{ color: hwColor }}>
                            {hwLabel}
                          </span>
                        </div>
                      )}
                      {showWrongClinic && (
                        <div className="flex items-center justify-between rounded-[8px] border border-[#E5E8EB] bg-[#F9FAFB] px-3 py-2">
                          <span className="font-semibold text-[#4E5968]">당일 오답 클리닉</span>
                          <span className="font-extrabold" style={{ color: wrongDone ? "#16A34A" : accent }}>
                            {wrongDone ? "✓ 오답 완료" : `${correctedCount}/${totalWrong} 해결`}
                          </span>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              );
            }

            if (sec.type === "competency_radar") {
              return (
                <div key={sec.id}>
                  <SectionHeading title={sec.title} right="출결·과제·오답·평가·진도 종합" />
                  <div className="grid grid-cols-[204px_1fr] items-center gap-3 rounded-[12px] border border-[#E5E8EB] bg-[#F8FAFC] p-3">
                    <PentagonRadarSvg items={competencyItems} accentColor={accent} />
                    <div className="space-y-2.5 pr-1">
                      {competencyItems.map(item => {
                        const isStrong = item.score >= 90;
                        const isWeak = item.score < 75;
                        return (
                          <div
                            key={item.label}
                            className="grid grid-cols-[96px_1fr_36px] items-center gap-2 text-[11px]"
                          >
                            <div className="flex items-center gap-1.5 font-bold text-[#1E293B]">
                              <span>{item.label}</span>
                              {isStrong && (
                                <span className="rounded bg-emerald-100 px-1 py-0.5 text-[8.5px] font-extrabold text-emerald-700">
                                  강점
                                </span>
                              )}
                              {isWeak && (
                                <span className="rounded bg-amber-100 px-1 py-0.5 text-[8.5px] font-extrabold text-amber-700">
                                  보완
                                </span>
                              )}
                            </div>
                            <div className="h-2 overflow-hidden rounded-full bg-[#E2E8F0]">
                              <div
                                className="h-full rounded-full"
                                style={{
                                  width: `${item.score}%`,
                                  backgroundColor: isStrong ? "#16A34A" : isWeak ? "#F59E0B" : accent,
                                }}
                              />
                            </div>
                            <span className="text-right font-mono-tabular font-extrabold text-[#191F28]">
                              {item.score}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>
              );
            }

            if (sec.type === "data_chart" || sec.type === "score_chart") {
              const query: DataQuerySpec = sec.dataQuery ?? { source: "exams", limit: 5 };
              const cfg: ChartConfigSpec = sec.chartConfig ?? {
                chartType: "area",
                showAverageLine: false,
                showValueLabels: true,
                unitSuffix: query.source === "exams" ? "점" : "%",
              };
              const points = resolveChartSeries(fullHistory, query, cfg.unitSuffix);
              if (points.length === 0) return null;
              const avgVal = Math.round(points.reduce((sum, p) => sum + p.value, 0) / points.length);
              const isExamChart = query.source === "exams";

              return (
                <div key={sec.id}>
                  <SectionHeading
                    title={sec.title}
                    right={
                      isExamChart
                        ? `최근 응시 ${points.length}회 (평균 ${avgVal}점)`
                        : `${SOURCE_LABELS[query.source]} · 최근 ${query.limit}회`
                    }
                  />
                  <div className="p-4" style={attachedCardStyle}>
                    <div className="mb-3 flex items-center justify-between">
                      <span
                        className="inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-[10.5px] font-bold"
                        style={{ backgroundColor: "#EFF6FF", color: accent }}
                      >
                        📈 {SOURCE_LABELS[query.source]} ({points.length}회 · 평균 {avgVal}
                        {cfg.unitSuffix || (isExamChart ? "점" : "%")})
                      </span>
                      <span className="text-[10px] font-semibold text-[#8B95A1]">
                        {cfg.chartType === "bar" ? "막대" : cfg.chartType === "area" ? "영역" : "꺾은선"} 그래프
                      </span>
                    </div>

                    {isExamChart ? (
                      <div className="grid grid-cols-12 items-center gap-4">
                        <div className="col-span-7">
                          <DynamicSvgDataChart points={points} config={cfg} accentColor={accent} />
                        </div>
                        <div className="col-span-5 space-y-2 text-[11px]">
                          <div className="flex items-center justify-between rounded-[8px] border border-[#E5E8EB] bg-[#F9FAFB] px-3 py-2">
                            <span className="font-semibold text-[#4E5968]">최근 응시 · 최고</span>
                            <span className="font-extrabold text-[#191F28]">
                              {allExams.length}회 (최고 {maxExamScore ?? avgVal}점)
                            </span>
                          </div>
                          <div className="flex items-center justify-between rounded-[8px] border border-[#E5E8EB] bg-[#F9FAFB] px-3 py-2">
                            <span className="font-semibold text-[#4E5968]">최근 평균 성취도</span>
                            <span className="font-extrabold" style={{ color: accent }}>
                              {avgExamScore ?? avgVal}점
                            </span>
                          </div>
                          <div className="flex items-center justify-between rounded-[8px] border border-[#E5E8EB] bg-[#F9FAFB] px-3 py-2">
                            <span className="font-semibold text-[#4E5968]">
                              최근 응시 ({latestExam?.date?.slice(5).replace("-", "/") || "오늘"})
                            </span>
                            <span className="font-extrabold text-[#191F28]">{latestScore ?? avgVal}점</span>
                          </div>
                        </div>
                      </div>
                    ) : (
                      <DynamicSvgDataChart points={points} config={cfg} accentColor={accent} />
                    )}
                  </div>
                </div>
              );
            }

            if (sec.type === "progress_tracker") {
              return (
                <div key={sec.id}>
                  <SectionHeading
                    title={sec.title || "오늘 수업 진도 및 다음 과제"}
                    right={`총 ${displayBooks.length}권 진행 중`}
                  />
                  <div className="overflow-hidden" style={attachedCardStyle}>
                    <table className="w-full border-collapse text-left text-[11px]">
                      <thead>
                        <tr className="border-b border-[#E5E8EB] bg-[#F9FAFB] text-[10px] font-bold text-[#6B7684]">
                          <th className="px-3.5 py-2.5">교재 · 과정</th>
                          <th className="px-2.5 py-2.5 text-center">구분</th>
                          <th className="px-3 py-2.5">오늘 수업 진도 범위</th>
                          <th className="px-3.5 py-2.5">부여된 다음 과제</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#F2F4F6]">
                        {displayBooks.map(tb => {
                          const tbPct = getTextbookPct(tb);
                          return (
                            <tr key={tb.id} className="align-top">
                              <td className="px-3.5 py-3">
                                <div className="font-extrabold text-[#191F28]">{tb.title}</div>
                                <div className="mt-0.5 text-[10px] text-[#8B95A1]">
                                  {student?.grade || "고1"} {tb.role || "정규수업"}
                                </div>
                              </td>
                              <td className="px-2.5 py-3 text-center">
                                <span
                                  className="inline-block rounded-full px-2.5 py-0.5 text-[10px] font-bold"
                                  style={{ backgroundColor: "#EFF6FF", color: accent }}
                                >
                                  {tb.role || "정규수업"}
                                </span>
                              </td>
                              <td className="px-3 py-3">
                                <div className="flex items-start justify-between gap-2">
                                  <span className="font-semibold leading-relaxed text-[#191F28]">
                                    {tb.progressScope || "진도 범위 미입력"}
                                  </span>
                                  <span
                                    className="shrink-0 rounded px-1.5 py-0.5 font-mono-tabular text-[9.5px] font-extrabold"
                                    style={{ backgroundColor: "#EFF6FF", color: accent }}
                                  >
                                    {tbPct}%
                                  </span>
                                </div>
                              </td>
                              <td className="px-3.5 py-3 font-semibold leading-relaxed text-[#191F28]">
                                {tb.nextHomework || "—"}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>

                    {/* Cumulative textbook progress bars inside card */}
                    <div className="border-t border-[#F2F4F6] bg-[#FCFDFF] px-3.5 py-3">
                      <div className="flex items-center justify-between text-[10.5px]">
                        <span className="flex items-center gap-1.5 font-bold text-[#191F28]">
                          <span className="inline-block h-[2px] w-2.5" style={{ backgroundColor: accent }} />
                          교재별 누적 완성도
                        </span>
                        <span className="text-[10px] text-[#8B95A1]">
                          진행 교재 {displayBooks.length}권 · 페이지 기준
                        </span>
                      </div>
                      <div className="mt-2 space-y-2">
                        {displayBooks.map(tb => {
                          const tbPct = getTextbookPct(tb);
                          return (
                            <div key={tb.id} className="flex items-center gap-3 text-[11px]">
                              <span className="w-32 shrink-0 truncate font-bold text-[#333D4B]">
                                {tb.title}
                              </span>
                              <div className="h-2 flex-1 overflow-hidden rounded-full bg-[#E5E8EB]">
                                <div
                                  className="h-full rounded-full"
                                  style={{ width: `${tbPct}%`, backgroundColor: accent }}
                                />
                              </div>
                              <span className="w-24 shrink-0 text-right font-mono-tabular text-[10.5px] font-semibold text-[#6B7684]">
                                {tb.completedPage}/{tb.totalPages}p · {tbPct}%
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                </div>
              );
            }

            if (sec.type === "academy_blocks_summary") {
              if (academySummaryItems.length === 0) return null;

              return (
                <div key={sec.id}>
                  <SectionHeading title={sec.title || "추가 학습 체크"} right="학원 맞춤 항목" />
                  <div
                    className={`grid gap-2.5 ${
                      academySummaryItems.length === 1
                        ? "grid-cols-1"
                        : academySummaryItems.length === 3
                          ? "grid-cols-3"
                          : "grid-cols-2"
                    }`}
                  >
                    {academySummaryItems.map(item => (
                      <div
                        key={item.key}
                        className="rounded-[10px] border border-[#E5E8EB] bg-[#F9FAFB] px-3.5 py-2.5"
                      >
                        <div className="text-[10px] font-bold text-[#8B95A1]">{item.label}</div>
                        <div
                          className="mt-1 text-[14px] font-extrabold text-[#191F28]"
                          style={item.highlight ? { color: accent } : undefined}
                        >
                          {item.value}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              );
            }

            if (sec.type === "custom_kv_grid") {
              const fields = dsl.customFields.filter(
                f => !sec.customFieldKeys || sec.customFieldKeys.includes(f.key)
              );
              if (fields.length === 0 && !sec.content) return null;
              return (
                <div key={sec.id}>
                  {sec.title && <SectionHeading title={sec.title} right={sec.subtitle} />}
                  <div
                    className="grid grid-cols-2 gap-3 p-3.5 text-xs"
                    style={attachedCardStyle}
                  >
                    {sec.content && fields.length === 0 && (
                      <div className="col-span-2 whitespace-pre-line text-[12px] leading-relaxed text-[#191F28]">
                        {interpolate(sec.content, ctx)}
                      </div>
                    )}
                    {fields.map(field => {
                      const val = customValues[field.key] ?? field.defaultValue ?? "";
                      return (
                        <div
                          key={field.key}
                          className={`px-3.5 py-2.5 ${
                            field.type === "textarea" || fields.length === 1 ? "col-span-2" : ""
                          }`}
                          style={{
                            backgroundColor: isPoster ? "#FAFAFA" : "#F9FAFB",
                            border: `1px solid ${isPoster ? borderColor : "#E5E8EB"}`,
                            borderRadius: Math.min(10, cardRadius),
                          }}
                        >
                          <div className="flex items-center gap-1.5">
                            {isPoster && (
                              <span
                                className="inline-block px-1.5 py-0.5 text-[9.5px] font-extrabold"
                                style={{ backgroundColor: primary, color: primaryFg }}
                              >
                                {field.label}
                              </span>
                            )}
                            {!isPoster && (
                              <span className="text-[10px] font-bold text-[#8B95A1]">{field.label}</span>
                            )}
                          </div>
                          {field.type === "rating5" ? (
                            <div className="mt-1.5 flex items-center gap-1">
                              {[1, 2, 3, 4, 5].map(n => (
                                <Star
                                  key={n}
                                  size={14}
                                  className={
                                    n <= Number(val) ? "fill-amber-400 text-amber-400" : "text-slate-300"
                                  }
                                />
                              ))}
                            </div>
                          ) : (
                            <div className="mt-1.5 whitespace-pre-line font-semibold leading-relaxed text-[#191F28]">
                              {interpolate(String(val), ctx)}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            }

            if (sec.type === "feedback_box") {
              return (
                <div key={sec.id}>
                  <SectionHeading title={sec.title || "담당 선생님 일일 코멘트"} right="일일 지도 코멘트" />
                  <div
                    className="p-4"
                    style={
                      isPoster
                        ? {
                            ...attachedCardStyle,
                            backgroundColor: tintBg,
                          }
                        : {
                            borderRadius: cardRadius,
                            border: `1px solid ${borderColor}`,
                            backgroundColor: tintBg,
                            borderLeftWidth: 3.5,
                            borderLeftColor: accent,
                          }
                    }
                  >
                    <div
                      className="text-[11px] font-extrabold"
                      style={{ color: isPoster ? "#111111" : accent }}
                    >
                      {reportDateStr} · 일일 학습 종합 기록
                    </div>
                    <p className="mt-2 text-[11.5px] leading-[1.85] text-[#191F28] whitespace-pre-line">
                      {aiFeedback}
                    </p>
                    {showBlock("progress") && (
                      <div
                        className="mt-3.5 flex items-center gap-2 border-t border-dashed pt-3 text-[11px]"
                        style={{ borderColor: isPoster ? borderColor : "#BFDBFE" }}
                      >
                        <span
                          className="shrink-0 px-2 py-0.5 text-[10px] font-extrabold"
                          style={{
                            backgroundColor: isPoster ? badgeBg : accent,
                            color: isPoster ? badgeFg : "#FFFFFF",
                            borderRadius: Math.min(6, cardRadius),
                          }}
                        >
                          다음 수업 과제
                        </span>
                        <span className="truncate font-bold text-[#191F28]">
                          {displayBooks
                            .filter(tb => tb.nextHomework.trim())
                            .map(tb => `[${tb.title}] ${tb.nextHomework}`)
                            .join(" · ") ||
                            `[${displayBooks[0]?.title || "쎈 공통수학1"}] ${String(customValues.next_goal || "오답 정리 및 B단계 풀이")}`}
                        </span>
                      </div>
                    )}
                  </div>
                </div>
              );
            }

            if (sec.type === "footer_notice") {
              return (
                <div
                  key={sec.id}
                  className="flex items-center justify-between pt-3 text-[10px]"
                  style={{
                    borderTop: `${borderWidth}px solid ${borderColor}`,
                    color: theme.mutedTextColor || "#8B95A1",
                  }}
                >
                  <strong className="text-[12px]" style={{ color: isPoster ? "#111111" : accent }}>
                    {ctx.academyName}
                  </strong>
                  <span>{branding.footerText}</span>
                </div>
              );
            }

            // Fallback renderer for any custom/unrecognized AI section type so nothing ever blanks out
            return (
              <div key={sec.id}>
                {sec.title && <SectionHeading title={sec.title} right={sec.subtitle} />}
                <div className="p-4 text-xs leading-relaxed text-[#191F28]" style={attachedCardStyle}>
                  {interpolate(sec.content || sec.subtitle || "항목 내용을 입력해 주세요.", ctx)}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    );
  }
);
