"use client";

import { useMemo, useState } from "react";
import type { FuelingPoint, FuelingTotals } from "@/lib/fuelingMath";

type CumulativePoint = FuelingPoint & { runningTotals: FuelingTotals };

type Props = {
  cumulative: CumulativePoint[];
  totals: FuelingTotals;
  workoutDurationSec: number;
  workoutDistanceM: number;
};

const METRICS: {
  key: keyof FuelingTotals;
  label: string;
  unit: string;
  format: (v: number) => string;
}[] = [
  { key: "calories", label: "Calories", unit: "cal", format: (v) => Math.round(v).toString() },
  { key: "carbsG", label: "Carbs", unit: "g", format: (v) => v.toFixed(1) },
  { key: "waterMl", label: "Water", unit: "ml", format: (v) => Math.round(v).toString() },
  { key: "sodiumMg", label: "Sodium", unit: "mg", format: (v) => Math.round(v).toString() },
  { key: "caffeineMg", label: "Caffeine", unit: "mg", format: (v) => Math.round(v).toString() },
];

const WIDTH = 800;
const HEIGHT = 140;
const PAD_LEFT = 44;
const PAD_RIGHT = 12;
const PAD_TOP = 12;
const PAD_BOTTOM = 24;
const PLOT_W = WIDTH - PAD_LEFT - PAD_RIGHT;
const PLOT_H = HEIGHT - PAD_TOP - PAD_BOTTOM;
const ACCENT = "#2563eb";

function metersToMiles(m: number): number {
  return m / 1609.344;
}

// Fueling events are discrete, so the running total is a step function, not an
// interpolated line: value at any point on the route is whatever it was as of
// the last event at or before that point.
function stepValueAt(points: { x: number; y: number }[], x: number): number {
  if (points.length === 0) return 0;
  if (x < points[0].x) return 0;
  let value = 0;
  for (const p of points) {
    if (p.x > x) break;
    value = p.y;
  }
  return value;
}

export default function FuelingTimeline({
  cumulative,
  totals,
  workoutDurationSec,
  workoutDistanceM,
}: Props) {
  const availableMetrics = METRICS.filter((m) => totals[m.key] > 0);
  const defaultKey = availableMetrics[0]?.key ?? "calories";
  const [metricKey, setMetricKey] = useState<keyof FuelingTotals>(defaultKey);
  const [hoverX, setHoverX] = useState<number | null>(null);

  const metric = METRICS.find((m) => m.key === metricKey) ?? METRICS[0];

  const stepPoints = useMemo(() => {
    return cumulative.map((p) => {
      const x =
        p.distanceOffsetM ??
        (p.timeOffsetSec != null && workoutDurationSec > 0
          ? (p.timeOffsetSec / workoutDurationSec) * workoutDistanceM
          : workoutDistanceM);
      return { x, y: p.runningTotals[metric.key] };
    });
  }, [cumulative, metric.key, workoutDistanceM, workoutDurationSec]);

  const maxY = Math.max(...stepPoints.map((p) => p.y), 1);

  const xScale = (x: number) =>
    PAD_LEFT + (workoutDistanceM > 0 ? (x / workoutDistanceM) * PLOT_W : 0);
  const yScale = (y: number) => PAD_TOP + PLOT_H - (y / maxY) * PLOT_H;

  const pathD = useMemo(() => {
    let d = `M ${xScale(0)} ${yScale(0)}`;
    let prevY = 0;
    for (const p of stepPoints) {
      d += ` L ${xScale(p.x)} ${yScale(prevY)} L ${xScale(p.x)} ${yScale(p.y)}`;
      prevY = p.y;
    }
    d += ` L ${xScale(workoutDistanceM)} ${yScale(prevY)}`;
    return d;
  }, [stepPoints, workoutDistanceM, maxY]);

  const areaD = `${pathD} L ${xScale(workoutDistanceM)} ${PAD_TOP + PLOT_H} L ${xScale(0)} ${PAD_TOP + PLOT_H} Z`;

  if (availableMetrics.length === 0) {
    return (
      <div className="flex items-center justify-center h-32 rounded-lg border border-black/10 dark:border-white/10 text-sm text-black/50 dark:text-white/50">
        No fueling logged yet
      </div>
    );
  }

  function handlePointerMove(e: React.PointerEvent<SVGSVGElement>) {
    const rect = e.currentTarget.getBoundingClientRect();
    const svgX = ((e.clientX - rect.left) / rect.width) * WIDTH;
    setHoverX(Math.max(PAD_LEFT, Math.min(svgX, WIDTH - PAD_RIGHT)));
  }

  const hoverDistanceM =
    hoverX != null ? ((hoverX - PAD_LEFT) / PLOT_W) * workoutDistanceM : null;
  const hoverValue = hoverDistanceM != null ? stepValueAt(stepPoints, hoverDistanceM) : null;

  return (
    <div className="rounded-lg border border-black/10 dark:border-white/10 p-3">
      <div className="mb-2 flex flex-wrap gap-1.5">
        {availableMetrics.map((m) => (
          <button
            key={m.key}
            onClick={() => setMetricKey(m.key)}
            className={`rounded-md px-2.5 py-1 text-xs font-medium ${
              metric.key === m.key
                ? "bg-foreground text-background"
                : "border border-black/15 dark:border-white/20 text-black/60 dark:text-white/60"
            }`}
          >
            {m.label}
          </button>
        ))}
      </div>

      <div className="relative">
        <svg
          viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
          className="w-full block"
          style={{ aspectRatio: `${WIDTH} / ${HEIGHT}` }}
          onPointerMove={handlePointerMove}
          onPointerLeave={() => setHoverX(null)}
        >
          <line
            x1={PAD_LEFT}
            x2={WIDTH - PAD_RIGHT}
            y1={yScale(maxY)}
            y2={yScale(maxY)}
            stroke="currentColor"
            strokeOpacity={0.1}
            strokeWidth={1}
          />
          <text
            x={PAD_LEFT - 6}
            y={yScale(maxY)}
            textAnchor="end"
            dominantBaseline="middle"
            className="fill-black/40 dark:fill-white/40"
            fontSize={10}
          >
            {metric.format(maxY)}
          </text>
          <text
            x={PAD_LEFT - 6}
            y={yScale(0)}
            textAnchor="end"
            dominantBaseline="middle"
            className="fill-black/40 dark:fill-white/40"
            fontSize={10}
          >
            0
          </text>

          <path d={areaD} fill={ACCENT} fillOpacity={0.1} />
          <path d={pathD} fill="none" stroke={ACCENT} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />

          <text x={PAD_LEFT} y={HEIGHT - 6} textAnchor="start" className="fill-black/40 dark:fill-white/40" fontSize={10}>
            0 mi
          </text>
          <text
            x={WIDTH - PAD_RIGHT}
            y={HEIGHT - 6}
            textAnchor="end"
            className="fill-black/40 dark:fill-white/40"
            fontSize={10}
          >
            {metersToMiles(workoutDistanceM).toFixed(1)} mi
          </text>

          {hoverX != null && (
            <line
              x1={hoverX}
              x2={hoverX}
              y1={PAD_TOP}
              y2={PAD_TOP + PLOT_H}
              stroke="currentColor"
              strokeOpacity={0.3}
              strokeWidth={1}
            />
          )}
          {hoverX != null && hoverValue != null && (
            <circle cx={hoverX} cy={yScale(hoverValue)} r={4} fill={ACCENT} stroke="white" strokeWidth={2} />
          )}
        </svg>

        {hoverX != null && hoverValue != null && hoverDistanceM != null && (
          <div
            className="absolute top-1 -translate-x-1/2 rounded-md border border-black/10 dark:border-white/10 bg-background px-2 py-1 text-xs shadow-sm pointer-events-none"
            style={{ left: `${(hoverX / WIDTH) * 100}%` }}
          >
            {metric.format(hoverValue)} {metric.unit} · {metersToMiles(hoverDistanceM).toFixed(2)}mi
          </div>
        )}
      </div>
    </div>
  );
}
