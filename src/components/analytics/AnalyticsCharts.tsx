"use client";

import { useEffect, useState } from "react";
import { AnimatePresence, animate, motion } from "framer-motion";
import type {
  ExamDifficultyStat,
  ExamQuestionMapItem,
} from "@/core/types";
import type {
  RadarMetricPair,
  ScoreTierBucket,
} from "@/domains/analytics/analytics-engine";

const MATHI_EASE: [number, number, number, number] = [0.19, 1, 0.22, 1];

// ---------- 0. Smooth Animated Tabular Counter ----------

export function AnimatedMetricValue({
  value,
  decimals = 1,
  fallback = "—",
  className = "",
}: {
  value: number | null;
  decimals?: number;
  fallback?: string;
  className?: string;
}) {
  const [display, setDisplay] = useState<string>(() =>
    value === null ? fallback : value.toFixed(decimals)
  );

  useEffect(() => {
    if (value === null) {
      setDisplay(fallback);
      return;
    }
    const controls = animate(0, value, {
      duration: 0.72,
      ease: MATHI_EASE,
      onUpdate: latest => {
        setDisplay(latest.toFixed(decimals));
      },
    });
    return () => controls.stop();
  }, [value, decimals, fallback]);

  return <span className={className}>{display}</span>;
}

// ---------- 1. Interactive Animated Trend Area / Line Chart ----------

export interface TrendChartDatum {
  label: string;
  date: string;
  value: number | null;
  benchmark?: number | null;
  meta?: string;
}

export function TrendAreaChart({
  data,
  unit = "점",
  primaryLabel = "선택 대상",
  benchmarkLabel = "반 평균",
  showBenchmark = false,
  accentHex = "#111111",
  seriesKey = "default",
}: {
  data: TrendChartDatum[];
  unit?: string;
  primaryLabel?: string;
  benchmarkLabel?: string;
  showBenchmark?: boolean;
  accentHex?: string;
  seriesKey?: string;
}) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const validPoints = data
    .map((d, i) => ({ ...d, idx: i }))
    .filter((d): d is TrendChartDatum & { idx: number; value: number } => d.value !== null);

  if (validPoints.length === 0) {
    return (
      <div className="flex h-64 items-center justify-center border border-dashed border-[#E8E8E8] bg-[#FAFAFA] px-4 text-center text-xs text-[#8C8C8C]">
        선택한 조건에 표시할 시계열 데이터가 없습니다.
      </div>
    );
  }

  const width = 680;
  const height = 272;
  const padL = 42;
  const padR = 32;
  const padT = 32;
  const padB = 36;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  const xFor = (idx: number) =>
    data.length <= 1 ? padL + plotW / 2 : padL + (idx / (data.length - 1)) * plotW;
  const yFor = (val: number) =>
    padT + plotH - (Math.max(0, Math.min(100, val)) / 100) * plotH;

  const primaryPath = validPoints
    .map((p, i) => `${i === 0 ? "M" : "L"} ${xFor(p.idx).toFixed(1)} ${yFor(p.value).toFixed(1)}`)
    .join(" ");

  const areaPath =
    validPoints.length >= 2
      ? `${primaryPath} L ${xFor(validPoints[validPoints.length - 1].idx).toFixed(1)} ${(padT + plotH).toFixed(1)} L ${xFor(validPoints[0].idx).toFixed(1)} ${(padT + plotH).toFixed(1)} Z`
      : "";

  const benchPoints = showBenchmark
    ? data
        .map((d, i) => ({ ...d, idx: i }))
        .filter(
          (d): d is TrendChartDatum & { idx: number; benchmark: number } =>
            d.benchmark !== null && d.benchmark !== undefined
        )
    : [];

  const benchPath =
    benchPoints.length >= 2
      ? benchPoints
          .map(
            (p, i) =>
              `${i === 0 ? "M" : "L"} ${xFor(p.idx).toFixed(1)} ${yFor(p.benchmark).toFixed(1)}`
          )
          .join(" ")
      : "";

  const activePoint =
    hoverIdx !== null ? data[hoverIdx] : validPoints[validPoints.length - 1];
  const activeIdx =
    hoverIdx !== null ? hoverIdx : validPoints[validPoints.length - 1].idx;

  return (
    <div className="min-w-0 space-y-4">
      {/* Live Hover / Latest Readout Strip */}
      <div className="flex min-h-[28px] flex-wrap items-center justify-between gap-3 text-[11px]">
        <div className="flex flex-wrap items-center gap-4">
          <span className="inline-flex items-center gap-2 font-medium text-black">
            <span className="inline-block h-2 w-2 shrink-0" style={{ backgroundColor: accentHex }} />
            <span className="max-w-[180px] truncate">{primaryLabel}</span>
          </span>
          {showBenchmark && benchPoints.length >= 2 && (
            <span className="inline-flex items-center gap-2 text-[#757575]">
              <span className="inline-block h-0.5 w-3.5 shrink-0 border-t border-dashed border-[#8C8C8C]" />
              <span className="max-w-[160px] truncate">{benchmarkLabel}</span>
            </span>
          )}
        </div>

        {activePoint && activePoint.value !== null && (
          <motion.div
            key={`${activePoint.date}-${activePoint.value}`}
            initial={{ opacity: 0.4, y: 2 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.2, ease: MATHI_EASE }}
            className="inline-flex flex-wrap items-center gap-2.5 border-b border-black pb-0.5 font-mono-tabular text-[11px] text-[#757575]"
          >
            <span>{activePoint.date}</span>
            <span className="font-semibold text-black">
              {activePoint.value}
              {unit}
            </span>
            {showBenchmark &&
              activePoint.benchmark !== null &&
              activePoint.benchmark !== undefined && (
                <span>
                  평균 {activePoint.benchmark}
                  {unit}
                </span>
              )}
            {activePoint.meta && <span className="hidden sm:inline">· {activePoint.meta}</span>}
          </motion.div>
        )}
      </div>

      <div className="w-full overflow-hidden">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="block h-auto w-full select-none"
          onMouseLeave={() => setHoverIdx(null)}
        >
          <defs>
            <linearGradient id={`unidesk-trend-fill-${seriesKey}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={accentHex} stopOpacity="0.14" />
              <stop offset="100%" stopColor={accentHex} stopOpacity="0.0" />
            </linearGradient>
          </defs>

          {/* Horizontal Hairline Grid */}
          {[0, 25, 50, 75, 100].map(tick => {
            const y = yFor(tick);
            return (
              <g key={tick}>
                <line
                  x1={padL}
                  y1={y}
                  x2={width - padR}
                  y2={y}
                  stroke={tick === 0 ? "#D4D4D4" : "#F1F1F1"}
                  strokeWidth="1"
                />
                <text
                  x={padL - 10}
                  y={y + 3.5}
                  textAnchor="end"
                  className="fill-[#A9A9A9] font-mono-tabular text-[10px]"
                >
                  {tick}
                </text>
              </g>
            );
          })}

          {/* Hover Vertical Crosshair */}
          {hoverIdx !== null && (
            <line
              x1={xFor(activeIdx)}
              y1={padT}
              x2={xFor(activeIdx)}
              y2={padT + plotH}
              stroke="#C9C9C9"
              strokeDasharray="3 3"
              strokeWidth="1"
            />
          )}

          {/* Area Fill Fade-In */}
          {areaPath && (
            <motion.path
              key={`area-${seriesKey}-${primaryPath.slice(0, 24)}`}
              d={areaPath}
              fill={`url(#unidesk-trend-fill-${seriesKey})`}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ duration: 0.7, delay: 0.15, ease: MATHI_EASE }}
            />
          )}

          {/* Benchmark Dashed Line */}
          {benchPath && (
            <motion.path
              key={`bench-${seriesKey}`}
              d={benchPath}
              fill="none"
              stroke="#9CA3AF"
              strokeWidth="1.4"
              strokeDasharray="4 4"
              initial={{ opacity: 0 }}
              animate={{ opacity: 0.9 }}
              transition={{ duration: 0.55, ease: MATHI_EASE }}
            />
          )}

          {/* Primary Animated Stroke */}
          <motion.path
            key={`line-${seriesKey}-${primaryPath.slice(0, 24)}`}
            d={primaryPath}
            fill="none"
            stroke={accentHex}
            strokeWidth="2.1"
            strokeLinejoin="round"
            strokeLinecap="round"
            initial={{ pathLength: 0, opacity: 0.4 }}
            animate={{ pathLength: 1, opacity: 1 }}
            transition={{ duration: 0.85, ease: MATHI_EASE }}
          />

          {/* Points + X Labels + Hit Areas */}
          {data.map((d, idx) => {
            const cx = xFor(idx);
            const isHovered = hoverIdx === idx;
            const step = data.length > 9 ? 2 : 1;
            const showLabel = idx % step === 0 || idx === data.length - 1;
            return (
              <g key={d.date}>
                {showLabel && (
                  <text
                    x={cx}
                    y={height - 10}
                    textAnchor="middle"
                    className={`font-mono-tabular text-[10px] transition-colors ${
                      isHovered ? "fill-black font-semibold" : "fill-[#8C8C8C]"
                    }`}
                  >
                    {d.label}
                  </text>
                )}

                {d.value !== null && (
                  <>
                    <motion.circle
                      key={`dot-${seriesKey}-${d.date}-${d.value}`}
                      cx={cx}
                      cy={yFor(d.value)}
                      r={isHovered ? 5.2 : 3.2}
                      fill={isHovered ? accentHex : "#FFFFFF"}
                      stroke={accentHex}
                      strokeWidth={isHovered ? 2 : 2}
                      initial={{ scale: 0, opacity: 0 }}
                      animate={{ scale: 1, opacity: 1 }}
                      transition={{
                        duration: 0.35,
                        delay: Math.min(0.6, 0.15 + idx * 0.05),
                        ease: MATHI_EASE,
                      }}
                    />
                    {(isHovered || data.length <= 8) && (
                      <text
                        x={cx}
                        y={Math.max(15, yFor(d.value) - 11)}
                        textAnchor="middle"
                        className={`font-mono-tabular text-[10px] ${
                          isHovered ? "fill-black font-semibold" : "fill-[#6B7280]"
                        }`}
                      >
                        {Math.round(d.value)}
                      </text>
                    )}
                  </>
                )}

                <rect
                  x={Math.max(padL, cx - Math.max(12, plotW / Math.max(1, data.length) / 2))}
                  y={padT}
                  width={Math.max(24, plotW / Math.max(1, data.length))}
                  height={plotH + 10}
                  fill="transparent"
                  className="cursor-pointer"
                  onMouseEnter={() => setHoverIdx(idx)}
                />
              </g>
            );
          })}
        </svg>
      </div>
    </div>
  );
}

// ---------- 2. Interactive Animated Donut Distribution Chart ----------

function polarToCartesian(cx: number, cy: number, radius: number, angleDeg: number) {
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  return {
    x: cx + radius * Math.cos(rad),
    y: cy + radius * Math.sin(rad),
  };
}

function buildDonutArc(
  cx: number,
  cy: number,
  outerR: number,
  innerR: number,
  startDeg: number,
  endDeg: number
): string {
  const safeEnd = endDeg - startDeg >= 359.8 ? startDeg + 359.75 : endDeg;
  const p1 = polarToCartesian(cx, cy, outerR, startDeg);
  const p2 = polarToCartesian(cx, cy, outerR, safeEnd);
  const p3 = polarToCartesian(cx, cy, innerR, safeEnd);
  const p4 = polarToCartesian(cx, cy, innerR, startDeg);
  const largeArc = safeEnd - startDeg > 180 ? 1 : 0;
  return [
    `M ${p1.x.toFixed(2)} ${p1.y.toFixed(2)}`,
    `A ${outerR} ${outerR} 0 ${largeArc} 1 ${p2.x.toFixed(2)} ${p2.y.toFixed(2)}`,
    `L ${p3.x.toFixed(2)} ${p3.y.toFixed(2)}`,
    `A ${innerR} ${innerR} 0 ${largeArc} 0 ${p4.x.toFixed(2)} ${p4.y.toFixed(2)}`,
    "Z",
  ].join(" ");
}

export function DonutDistributionChart({
  buckets,
  totalLabel = "총 응시",
}: {
  buckets: ScoreTierBucket[];
  totalLabel?: string;
}) {
  const [hoveredKey, setHoveredKey] = useState<string | null>(null);
  const total = buckets.reduce((s, b) => s + b.count, 0);

  if (total === 0) {
    return (
      <div className="flex h-60 items-center justify-center border border-dashed border-[#E8E8E8] bg-[#FAFAFA] px-4 text-center text-xs text-[#8C8C8C]">
        시험 성적 분포 데이터가 아직 없습니다.
      </div>
    );
  }

  let cursor = 0;
  const slices = buckets
    .filter(b => b.count > 0)
    .map(b => {
      const angle = (b.count / total) * 360;
      const startDeg = cursor;
      const endDeg = cursor + angle;
      cursor = endDeg;
      return { ...b, startDeg, endDeg };
    });

  const activeSlice = buckets.find(b => b.key === hoveredKey) || null;

  return (
    <div className="flex min-w-0 flex-col items-center gap-6">
      <div className="relative h-40 w-40 shrink-0">
        <svg viewBox="0 0 160 160" className="block h-full w-full">
          {slices.map((s, idx) => {
            const isHovered = hoveredKey === s.key;
            return (
              <motion.path
                key={s.key}
                d={buildDonutArc(80, 80, isHovered ? 74 : 69, 49, s.startDeg, s.endDeg)}
                fill={s.color}
                stroke="#FFFFFF"
                strokeWidth="2.5"
                className="cursor-pointer"
                initial={{ opacity: 0, scale: 0.92 }}
                animate={{
                  opacity: hoveredKey && !isHovered ? 0.28 : 1,
                  scale: 1,
                }}
                transition={{
                  duration: 0.45,
                  delay: idx * 0.06,
                  ease: MATHI_EASE,
                }}
                style={{ transformOrigin: "80px 80px" }}
                onMouseEnter={() => setHoveredKey(s.key)}
                onMouseLeave={() => setHoveredKey(null)}
              />
            );
          })}
          <text
            x="80"
            y="74"
            textAnchor="middle"
            className="fill-[#8C8C8C] text-[10px]"
          >
            {activeSlice ? activeSlice.label : totalLabel}
          </text>
          <text
            x="80"
            y="95"
            textAnchor="middle"
            className="fill-black font-mono-tabular text-[19px] font-semibold"
          >
            {activeSlice ? `${activeSlice.pct}%` : `${total}건`}
          </text>
        </svg>
      </div>

      {/* Mathi Hover-Dimming Legend List */}
      <div className="mathi-index-list w-full min-w-0 divide-y divide-[#F2F2F2] border-t border-[#F2F2F2]">
        {buckets.map((b, idx) => (
          <div
            key={b.key}
            onMouseEnter={() => setHoveredKey(b.key)}
            onMouseLeave={() => setHoveredKey(null)}
            className="mathi-index-row min-w-0 cursor-pointer py-2"
          >
            <div className="flex items-center justify-between gap-2 text-[11px]">
              <span className="flex min-w-0 items-center gap-2 text-[#161715]">
                <span
                  className="inline-block h-2 w-2 shrink-0"
                  style={{ backgroundColor: b.color }}
                />
                <span className="truncate font-medium">{b.label}</span>
                <span className="shrink-0 text-[10px] text-[#999999]">{b.range}</span>
              </span>
              <span className="shrink-0 whitespace-nowrap font-mono-tabular text-[#161715]">
                <strong>{b.count}</strong>
                <span className="ml-1 text-[#8C8C8C]">({b.pct}%)</span>
              </span>
            </div>
            <div className="mt-1.5 h-1 w-full overflow-hidden bg-[#F2F2F2]">
              <motion.div
                className="h-full"
                style={{ backgroundColor: b.color }}
                initial={{ width: 0 }}
                animate={{ width: `${Math.min(100, b.pct)}%` }}
                transition={{ duration: 0.7, delay: 0.1 + idx * 0.05, ease: MATHI_EASE }}
              />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

// ---------- 3. Dual-Polygon Animated Radar Chart (Safe Margins) ----------

export function RadarPolygonChart({
  axes,
  targetLabel = "선택 대상",
  benchmarkLabel = "기준 평균",
  accentHex = "#2563EB",
}: {
  axes: RadarMetricPair[];
  targetLabel?: string;
  benchmarkLabel?: string;
  accentHex?: string;
}) {
  if (axes.length < 3) return null;

  const width = 380;
  const height = 290;
  const cx = width / 2;
  const cy = height / 2 + 2;
  const maxR = 84;
  const count = axes.length;

  const pointAt = (index: number, pct: number, radiusOverride?: number) => {
    const angle = (index / count) * Math.PI * 2 - Math.PI / 2;
    const r = radiusOverride ?? (Math.max(0, Math.min(100, pct)) / 100) * maxR;
    return {
      x: cx + r * Math.cos(angle),
      y: cy + r * Math.sin(angle),
    };
  };

  const toPolygon = (values: number[]) =>
    values
      .map((v, i) => {
        const pt = pointAt(i, v);
        return `${pt.x.toFixed(1)},${pt.y.toFixed(1)}`;
      })
      .join(" ");

  const targetPoly = toPolygon(axes.map(a => a.target));
  const benchPoly = toPolygon(axes.map(a => a.benchmark));
  const polyKey = axes.map(a => a.target).join("-");

  return (
    <div className="min-w-0 space-y-3">
      <div className="flex flex-wrap items-center gap-5 text-[11px]">
        <span className="inline-flex items-center gap-2 font-medium text-black">
          <span className="inline-block h-2 w-2 shrink-0" style={{ backgroundColor: accentHex }} />
          <span className="max-w-[160px] truncate">{targetLabel}</span>
        </span>
        <span className="inline-flex items-center gap-2 text-[#757575]">
          <span className="inline-block h-0.5 w-3.5 shrink-0 border-t border-dashed border-[#8C8C8C]" />
          <span className="max-w-[150px] truncate">{benchmarkLabel}</span>
        </span>
      </div>

      <div className="w-full overflow-hidden">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="mx-auto block h-auto w-full max-w-[380px] select-none"
        >
          {/* Concentric Polygons */}
          {[25, 50, 75, 100].map(level => (
            <polygon
              key={level}
              points={toPolygon(axes.map(() => level))}
              fill="none"
              stroke={level === 100 ? "#D8D8D8" : "#F0F0F0"}
              strokeWidth="1"
            />
          ))}

          {/* Spokes */}
          {axes.map((axis, i) => {
            const outer = pointAt(i, 100);
            return (
              <line
                key={axis.label}
                x1={cx}
                y1={cy}
                x2={outer.x}
                y2={outer.y}
                stroke="#F0F0F0"
                strokeWidth="1"
              />
            );
          })}

          {[50, 100].map(lv => (
            <text
              key={lv}
              x={cx + 4}
              y={cy - (lv / 100) * maxR + 9}
              className="fill-[#C5C5C5] font-mono-tabular text-[8.5px]"
            >
              {lv}
            </text>
          ))}

          {/* Benchmark Polygon */}
          <polygon
            points={benchPoly}
            fill="#9CA3AF"
            fillOpacity="0.08"
            stroke="#9CA3AF"
            strokeWidth="1.3"
            strokeDasharray="4 3"
          />

          {/* Target Animated Polygon */}
          <motion.polygon
            key={polyKey}
            points={targetPoly}
            fill={accentHex}
            fillOpacity="0.14"
            stroke={accentHex}
            strokeWidth="2.1"
            initial={{ scale: 0.78, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            transition={{ duration: 0.7, ease: MATHI_EASE }}
            style={{ transformOrigin: `${cx}px ${cy}px` }}
          />

          {/* Dots + Safely Positioned Labels */}
          {axes.map((axis, i) => {
            const dot = pointAt(i, axis.target);
            const angle = (i / count) * Math.PI * 2 - Math.PI / 2;
            const cos = Math.cos(angle);
            const sin = Math.sin(angle);
            const labelPt = pointAt(i, 100, maxR + 21);
            const anchor = Math.abs(cos) < 0.2 ? "middle" : cos > 0 ? "start" : "end";
            const yOffset = sin < -0.7 ? -6 : sin > 0.7 ? 12 : 2;
            return (
              <g key={axis.label}>
                <motion.circle
                  key={`${axis.label}-${axis.target}`}
                  cx={dot.x}
                  cy={dot.y}
                  r="3.3"
                  fill="#FFFFFF"
                  stroke={accentHex}
                  strokeWidth="2"
                  initial={{ scale: 0 }}
                  animate={{ scale: 1 }}
                  transition={{ duration: 0.4, delay: 0.15 + i * 0.05, ease: MATHI_EASE }}
                />
                <text
                  x={labelPt.x}
                  y={labelPt.y + yOffset - 4}
                  textAnchor={anchor}
                  className="fill-[#161715] text-[10.5px] font-medium"
                >
                  {axis.label}
                </text>
                <text
                  x={labelPt.x}
                  y={labelPt.y + yOffset + 9}
                  textAnchor={anchor}
                  className="fill-[#757575] font-mono-tabular text-[10px]"
                >
                  {axis.target}점
                </text>
              </g>
            );
          })}
        </svg>
      </div>
    </div>
  );
}

// ---------- 4. Inline Sparkline for Student Table ----------

export function MiniSparkline({
  values,
  color = "#111111",
}: {
  values: number[];
  color?: string;
}) {
  if (values.length < 2) {
    return <span className="font-mono-tabular text-[10px] text-[#A9A9A9]">—</span>;
  }

  const w = 72;
  const h = 22;
  const pad = 3;
  const min = Math.min(...values, 40);
  const max = Math.max(...values, 100);
  const span = Math.max(10, max - min);

  const pts = values.map((v, i) => {
    const x = pad + (i / (values.length - 1)) * (w - pad * 2);
    const y = h - pad - ((v - min) / span) * (h - pad * 2);
    return { x, y };
  });

  const d = pts.map((p, i) => `${i === 0 ? "M" : "L"} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(" ");
  const last = pts[pts.length - 1];

  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} className="inline-block align-middle">
      <path d={d} fill="none" stroke={color} strokeWidth="1.6" strokeLinejoin="round" />
      <circle cx={last.x} cy={last.y} r="2.2" fill={color} />
    </svg>
  );
}

// ---------- 5. Exam Difficulty Breakdown Strip & Cards ----------

const DIFF_META: Record<
  ExamDifficultyStat["level"],
  { label: string; color: string; text: string }
> = {
  하: { label: "기본 (하)", color: "#94A3B8", text: "text-[#475569]" },
  중: { label: "표준 (중)", color: "#2563EB", text: "text-[#1D4ED8]" },
  상: { label: "심화 (상)", color: "#D97706", text: "text-[#B45309]" },
  킬러: { label: "최상 (킬러)", color: "#DC2626", text: "text-[#B91C1C]" },
};

export function DifficultyBreakdownChart({
  items,
}: {
  items: ExamDifficultyStat[];
}) {
  const totalShare = items.reduce((s, i) => s + i.sharePct, 0) || 100;

  return (
    <div className="min-w-0 space-y-6">
      {/* Animated Stacked Proportion Bar */}
      <div>
        <div className="flex h-7 w-full overflow-hidden border border-[#E8E8E8]">
          {items.map((item, idx) => {
            const widthPct = (item.sharePct / totalShare) * 100;
            if (widthPct <= 0) return null;
            return (
              <motion.div
                key={item.level}
                initial={{ width: 0 }}
                animate={{ width: `${widthPct}%` }}
                transition={{ duration: 0.75, delay: idx * 0.08, ease: MATHI_EASE }}
                style={{ backgroundColor: DIFF_META[item.level].color }}
                className="flex items-center justify-center overflow-hidden font-mono-tabular text-[10px] font-semibold text-white"
                title={`${DIFF_META[item.level].label}: ${item.count}문항 (${item.points}점 / ${item.sharePct}%)`}
              >
                {widthPct >= 13 ? `${item.sharePct}%` : ""}
              </motion.div>
            );
          })}
        </div>
        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#757575]">
          <span>배점 비중 기준 (100%)</span>
          <span className="whitespace-nowrap font-mono-tabular">
            상·킬러 비중{" "}
            <strong className="text-black">
              {Math.round(
                items
                  .filter(i => i.level === "상" || i.level === "킬러")
                  .reduce((s, i) => s + i.sharePct, 0)
              )}
              %
            </strong>
          </span>
        </div>
      </div>

      {/* 4-Tier Hairline Grid */}
      <div className="grid grid-cols-2 gap-px border border-[#E8E8E8] bg-[#E8E8E8]">
        {items.map(item => {
          const meta = DIFF_META[item.level];
          return (
            <div key={item.level} className="min-w-0 bg-white p-4">
              <div className="flex items-center justify-between gap-1.5">
                <span className={`inline-flex min-w-0 items-center gap-1.5 truncate text-[11px] font-semibold ${meta.text}`}>
                  <span
                    className="inline-block h-2 w-2 shrink-0"
                    style={{ backgroundColor: meta.color }}
                  />
                  <span className="truncate">{meta.label}</span>
                </span>
                <span className="shrink-0 font-mono-tabular text-[11px] text-[#8C8C8C]">
                  {item.sharePct}%
                </span>
              </div>
              <div className="mt-3 flex items-baseline justify-between gap-2 font-mono-tabular">
                <span className="whitespace-nowrap text-xl font-semibold tracking-[-0.03em] text-black">
                  {item.count}문항
                </span>
                <span className="whitespace-nowrap text-[11px] text-[#757575]">
                  {item.points}점
                </span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ---------- 6. Interactive Animated Question-by-Question Heatmap Matrix ----------

const TILE_STYLE: Record<ExamQuestionMapItem["difficulty"], string> = {
  하: "border-[#E2E8F0] bg-[#F8FAFC] text-[#475569] hover:border-[#64748B]",
  중: "border-[#BFDBFE] bg-[#EFF6FF] text-[#1D4ED8] hover:border-[#2563EB]",
  상: "border-[#FDE68A] bg-[#FFFBEB] text-[#B45309] hover:border-[#D97706]",
  킬러: "border-[#FECACA] bg-[#FEF2F2] text-[#B91C1C] hover:border-[#DC2626]",
};

export function QuestionMatrixHeatmap({
  questions,
}: {
  questions: ExamQuestionMapItem[];
}) {
  const defaultIdx = Math.max(
    0,
    questions.findIndex(q => q.difficulty === "킬러")
  );
  const [selectedIdx, setSelectedIdx] = useState<number>(defaultIdx);
  const selected = questions[selectedIdx] ?? questions[0];

  if (questions.length === 0) {
    return (
      <div className="flex h-44 items-center justify-center border border-dashed border-[#E8E8E8] bg-[#FAFAFA] text-xs text-[#8C8C8C]">
        문항별 분석 데이터가 없습니다.
      </div>
    );
  }

  return (
    <div className="min-w-0 space-y-5">
      {/* Legend */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#757575]">
        <span className="break-keep">문항을 클릭하면 단원 · 핵심 개념 · 함정 포인트를 확인할 수 있습니다.</span>
        <div className="flex shrink-0 items-center gap-3.5">
          {(["하", "중", "상", "킬러"] as const).map(lv => (
            <span key={lv} className="inline-flex items-center gap-1.5 whitespace-nowrap">
              <span
                className="inline-block h-2 w-2"
                style={{ backgroundColor: DIFF_META[lv].color }}
              />
              {lv}
            </span>
          ))}
        </div>
      </div>

      {/* Staggered Tile Grid */}
      <div className="grid grid-cols-4 gap-2 sm:grid-cols-6 xl:grid-cols-8">
        {questions.map((q, idx) => {
          const isSelected = idx === selectedIdx;
          return (
            <motion.button
              key={`${q.number}-${idx}`}
              type="button"
              onClick={() => setSelectedIdx(idx)}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              whileHover={{ y: -2 }}
              whileTap={{ scale: 0.97 }}
              transition={{
                duration: 0.3,
                delay: Math.min(0.45, idx * 0.018),
                ease: MATHI_EASE,
              }}
              className={`flex min-w-0 flex-col items-center justify-center overflow-hidden border px-1 py-2.5 text-center transition-colors ${
                TILE_STYLE[q.difficulty]
              } ${isSelected ? "ring-2 ring-black ring-offset-1" : ""}`}
            >
              <span className="w-full truncate font-mono-tabular text-[11px] font-bold">
                {q.number}
              </span>
              <span className="mt-0.5 whitespace-nowrap font-mono-tabular text-[9px] opacity-80">
                {q.points}점
              </span>
            </motion.button>
          );
        })}
      </div>

      {/* Animated Question Detail Panel */}
      <AnimatePresence mode="wait">
        {selected && (
          <motion.div
            key={`${selected.number}-${selectedIdx}`}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.24, ease: MATHI_EASE }}
            className="min-w-0 border-t-2 border-black bg-[#FAFAFA] p-5"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex min-w-0 flex-wrap items-center gap-2">
                <span className="shrink-0 bg-black px-2 py-0.5 font-mono-tabular text-[10px] font-semibold text-white">
                  문항 {selected.number}
                </span>
                <span className="shrink-0 border border-[#E8E8E8] bg-white px-2 py-0.5 text-[10px] text-[#555555]">
                  {selected.type}
                </span>
                <span
                  className="shrink-0 px-2 py-0.5 text-[10px] font-semibold text-white"
                  style={{ backgroundColor: DIFF_META[selected.difficulty].color }}
                >
                  난이도 {selected.difficulty}
                </span>
                <span className="truncate text-xs font-semibold text-black">{selected.unit}</span>
              </div>
              <span className="shrink-0 whitespace-nowrap font-mono-tabular text-xs font-semibold text-black">
                배점 {selected.points}점
              </span>
            </div>

            <p className="mt-3 break-keep text-xs leading-relaxed text-[#161715]">
              <strong className="text-[#757575]">핵심 개념:</strong> {selected.concept}
            </p>
            {selected.trapNote && (
              <p className="mt-1.5 break-keep text-xs font-medium leading-relaxed text-[#B91C1C]">
                ▲ 변별 · 함정 포인트: {selected.trapNote}
              </p>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
