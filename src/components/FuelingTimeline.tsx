"use client";

import { useMemo, useState } from "react";
import type { FuelingStreamPoint, FuelingTotals } from "@/lib/fuelingMath";
import { formatDuration } from "@/lib/format";
import { distanceAtTime, timeAtDistance, type PaceCurvePoint } from "@/lib/routeGeo";
import { iconAndColorFor } from "@/lib/nutritionIcons";
import type { ProfileMarker } from "@/components/ElevationProfile";
import { useWorkoutHover } from "@/components/WorkoutHoverContext";

type Props = {
  continuous: FuelingStreamPoint[];
  discrete: FuelingStreamPoint[];
  totals: FuelingTotals;
  workoutDurationSec: number;
  workoutDistanceM: number;
  paceCurve: PaceCurvePoint[] | null;
  markers?: ProfileMarker[];
};

type XAxisMode = "distance" | "time";
type Pt = { x: number; y: number };
type IdPt = Pt & { id: string };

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

const DISTANCE_TICK_CANDIDATES_MI = [0.25, 0.5, 1, 2, 5, 10, 20, 25];
const TIME_TICK_CANDIDATES_SEC = [300, 600, 900, 1800, 3600, 5400, 7200, 10800];

function metersToMiles(m: number): number {
  return m / 1609.344;
}

function formatXValue(mode: XAxisMode, value: number): string {
  return mode === "distance" ? `${metersToMiles(value).toFixed(2)} mi` : formatDuration(value);
}

// Picks the "nicest" round step (from a fixed candidate list, e.g. 0.25/0.5/1
// mile) whose tick count lands closest to the target, rather than an
// arbitrary computed interval that wouldn't land on a clean number.
function niceStep(total: number, candidates: number[], targetTicks = 5): number {
  if (total <= 0) return candidates[0];
  let best = candidates[candidates.length - 1];
  let bestDiff = Infinity;
  for (const c of candidates) {
    const diff = Math.abs(total / c - targetTicks);
    if (diff < bestDiff) {
      bestDiff = diff;
      best = c;
    }
  }
  return best;
}

function xTicks(mode: XAxisMode, totalX: number): number[] {
  if (totalX <= 0) return [];
  const stepInUnits =
    mode === "distance"
      ? niceStep(metersToMiles(totalX), DISTANCE_TICK_CANDIDATES_MI)
      : niceStep(totalX, TIME_TICK_CANDIDATES_SEC);
  const step = mode === "distance" ? stepInUnits * 1609.344 : stepInUnits;

  const ticks: number[] = [];
  for (let x = step; x < totalX - step * 0.4; x += step) {
    ticks.push(x);
  }
  return ticks;
}

// Interpolates a stream's running total at x: linearly for continuous
// (gradual sipping) or as a step for discrete (instantaneous eating). Both
// stay at 0 before the first point and flat after the last.
function valueAt(points: Pt[], x: number, curve: "linear" | "step"): number {
  if (points.length === 0 || x <= 0) return 0;
  let prev = { x: 0, y: 0 };
  for (const p of points) {
    if (x <= p.x) {
      if (curve === "step") return prev.y;
      const t = p.x > prev.x ? (x - prev.x) / (p.x - prev.x) : 0;
      return prev.y + (p.y - prev.y) * t;
    }
    prev = p;
  }
  return prev.y;
}

export default function FuelingTimeline({
  continuous,
  discrete,
  totals,
  workoutDurationSec,
  workoutDistanceM,
  paceCurve,
  markers = [],
}: Props) {
  const availableMetrics = METRICS.filter((m) => totals[m.key] > 0);
  const defaultKey = availableMetrics[0]?.key ?? "calories";
  const [metricKey, setMetricKey] = useState<keyof FuelingTotals>(defaultKey);
  const [xAxisMode, setXAxisMode] = useState<XAxisMode>("distance");
  const { displayDistanceM, setHoveredDistanceM, pinnedDistanceM, togglePinnedDistanceM } = useWorkoutHover();
  const [hoveredMarkerId, setHoveredMarkerId] = useState<string | null>(null);

  const metric = METRICS.find((m) => m.key === metricKey) ?? METRICS[0];
  const totalX = xAxisMode === "distance" ? workoutDistanceM : workoutDurationSec;

  const markersById = useMemo(() => new Map(markers.map((m) => [m.id, m])), [markers]);

  // Both offsets are already resolved server-side (from the route's real
  // pace curve, not an average-pace ratio), so each point's x is just
  // whichever offset matches the current axis.
  const continuousPoints: IdPt[] = useMemo(() => {
    return continuous
      .map((p) => ({
        id: p.id,
        x: xAxisMode === "distance" ? p.distanceOffsetM : p.timeOffsetSec,
        y: p.runningTotals[metric.key],
      }))
      .sort((a, b) => a.x - b.x);
  }, [continuous, metric.key, xAxisMode]);

  const discretePoints: IdPt[] = useMemo(() => {
    return discrete
      .map((p) => ({
        id: p.id,
        x: xAxisMode === "distance" ? p.distanceOffsetM : p.timeOffsetSec,
        y: p.runningTotals[metric.key],
      }))
      .sort((a, b) => a.x - b.x);
  }, [discrete, metric.key, xAxisMode]);

  const maxY = Math.max(totals[metric.key], 1);

  const xScale = (x: number) => PAD_LEFT + (totalX > 0 ? (x / totalX) * PLOT_W : 0);
  const yScale = (y: number) => PAD_TOP + PLOT_H - (y / maxY) * PLOT_H;

  // Builds one combined line by visiting every x where either stream has a
  // point. At each vertex, the continuous contribution is the properly
  // interpolated value at that exact x (via valueAt) — not just whatever the
  // last-visited continuous point happened to be — so a ramp between two far-
  // apart continuous points (e.g. a fill at the start and a single drink at
  // the very end) still shows as a straight diagonal the whole way, with any
  // discrete (food) jumps cutting across it as vertical steps. Also records
  // each event's plotted (x, y-after) position for clickable markers.
  const { pathD, eventPositions } = useMemo(() => {
    const xs = Array.from(
      new Set([...continuousPoints.map((p) => p.x), ...discretePoints.map((p) => p.x)])
    ).sort((a, b) => a - b);

    let d = `M ${xScale(0)} ${yScale(0)}`;
    let discY = 0;
    const eventPositions: { id: string; x: number; y: number }[] = [];
    for (const x of xs) {
      const contY = valueAt(continuousPoints, x, "linear");
      const contHere = continuousPoints.filter((p) => p.x === x);
      const jumpsHere = discretePoints.filter((p) => p.x === x);
      if (jumpsHere.length > 0) {
        d += ` L ${xScale(x)} ${yScale(discY + contY)}`;
        discY = jumpsHere[jumpsHere.length - 1].y;
        d += ` L ${xScale(x)} ${yScale(discY + contY)}`;
      } else {
        d += ` L ${xScale(x)} ${yScale(discY + contY)}`;
      }
      for (const p of contHere) eventPositions.push({ id: p.id, x, y: discY + contY });
      for (const p of jumpsHere) eventPositions.push({ id: p.id, x, y: discY + contY });
    }
    d += ` L ${xScale(totalX)} ${yScale(discY + valueAt(continuousPoints, totalX, "linear"))}`;
    return { pathD: d, eventPositions };
  }, [continuousPoints, discretePoints, totalX, maxY]);

  const areaD = `${pathD} L ${xScale(totalX)} ${PAD_TOP + PLOT_H} L ${xScale(0)} ${PAD_TOP + PLOT_H} Z`;

  const ticks = useMemo(() => xTicks(xAxisMode, totalX), [xAxisMode, totalX]);

  if (availableMetrics.length === 0) {
    return (
      <div className="flex items-center justify-center h-32 rounded-lg border border-black/10 dark:border-white/10 text-sm text-black/50 dark:text-white/50">
        No fueling logged yet
      </div>
    );
  }

  function axisXAtSvgX(clientX: number, rect: DOMRect): number {
    const svgX = ((clientX - rect.left) / rect.width) * WIDTH;
    const clampedX = Math.max(PAD_LEFT, Math.min(svgX, WIDTH - PAD_RIGHT));
    return ((clampedX - PAD_LEFT) / PLOT_W) * totalX;
  }

  function handlePointerMove(e: React.PointerEvent<SVGSVGElement>) {
    const axisX = axisXAtSvgX(e.clientX, e.currentTarget.getBoundingClientRect());
    setHoveredDistanceM(describeX(axisX).distanceM);
  }

  function handleClick(e: React.MouseEvent<SVGSVGElement>) {
    const axisX = axisXAtSvgX(e.clientX, e.currentTarget.getBoundingClientRect());
    togglePinnedDistanceM(describeX(axisX).distanceM);
  }

  // Cross-converts an x position (in whichever unit is on the current axis)
  // to both distance and time via the route's real pace curve, falling back
  // to an average-pace ratio only when the route has no GPS timestamps.
  function describeX(x: number): { distanceM: number; timeSec: number } {
    const fraction = totalX > 0 ? x / totalX : 0;
    const distanceM =
      xAxisMode === "distance"
        ? x
        : paceCurve
        ? distanceAtTime(paceCurve, x)
        : fraction * workoutDistanceM;
    const timeSec =
      xAxisMode === "time"
        ? x
        : paceCurve
        ? timeAtDistance(paceCurve, x)
        : fraction * workoutDurationSec;
    return { distanceM, timeSec };
  }

  // Reverse of describeX: converts a shared hover distance back into an x
  // position in whichever unit is on the current axis, so hover state set by
  // the map or elevation profile (always distance-keyed) can be plotted here.
  function axisXForDistance(distanceM: number): number {
    if (xAxisMode === "distance") return distanceM;
    if (paceCurve) return timeAtDistance(paceCurve, distanceM);
    return workoutDistanceM > 0 ? (distanceM / workoutDistanceM) * workoutDurationSec : 0;
  }

  const hoverPos = displayDistanceM != null ? axisXForDistance(displayDistanceM) : null;
  const hoverX = hoverPos != null ? xScale(hoverPos) : null;
  const hoverValue =
    hoverPos != null
      ? valueAt(discretePoints, hoverPos, "step") + valueAt(continuousPoints, hoverPos, "linear")
      : null;
  const hoverDesc = hoverPos != null ? describeX(hoverPos) : null;

  return (
    <div className="rounded-lg border border-black/10 dark:border-white/10 p-3">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-1.5">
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
        <div className="flex gap-1.5">
          {(["distance", "time"] as const).map((mode) => (
            <button
              key={mode}
              onClick={() => setXAxisMode(mode)}
              className={`rounded-md px-2.5 py-1 text-xs font-medium ${
                xAxisMode === mode
                  ? "bg-foreground text-background"
                  : "border border-black/15 dark:border-white/20 text-black/60 dark:text-white/60"
              }`}
            >
              {mode === "distance" ? "Distance" : "Time"}
            </button>
          ))}
        </div>
      </div>

      <div className="relative">
        <svg
          viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
          className="w-full block cursor-pointer"
          style={{ aspectRatio: `${WIDTH} / ${HEIGHT}` }}
          onPointerMove={handlePointerMove}
          onPointerLeave={() => setHoveredDistanceM(null)}
          onClick={handleClick}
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
          <path
            d={pathD}
            fill="none"
            stroke={ACCENT}
            strokeWidth={2}
            strokeLinejoin="round"
            strokeLinecap="round"
          />

          {ticks.map((tick) => (
            <g key={tick}>
              <line
                x1={xScale(tick)}
                x2={xScale(tick)}
                y1={PAD_TOP}
                y2={PAD_TOP + PLOT_H}
                stroke="currentColor"
                strokeOpacity={0.08}
                strokeWidth={1}
              />
              <text
                x={xScale(tick)}
                y={HEIGHT - 6}
                textAnchor="middle"
                className="fill-black/40 dark:fill-white/40"
                fontSize={10}
              >
                {formatXValue(xAxisMode, tick)}
              </text>
            </g>
          ))}

          <text x={PAD_LEFT} y={HEIGHT - 6} textAnchor="start" className="fill-black/40 dark:fill-white/40" fontSize={10}>
            {xAxisMode === "distance" ? "0 mi" : "0:00"}
          </text>
          <text
            x={WIDTH - PAD_RIGHT}
            y={HEIGHT - 6}
            textAnchor="end"
            className="fill-black/40 dark:fill-white/40"
            fontSize={10}
          >
            {formatXValue(xAxisMode, totalX)}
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

        {hoverX != null && hoverValue != null && hoverDesc != null && (
          <div
            className="absolute top-1 -translate-x-1/2 rounded-md border border-black/10 dark:border-white/10 bg-background px-2 py-1 text-xs shadow-sm pointer-events-none whitespace-nowrap"
            style={{ left: `${(hoverX / WIDTH) * 100}%` }}
          >
            {metric.format(hoverValue)} {metric.unit} · {metersToMiles(hoverDesc.distanceM).toFixed(2)} mi ·{" "}
            {formatDuration(hoverDesc.timeSec)}
          </div>
        )}

        {pinnedDistanceM != null && (
          <button
            type="button"
            onClick={() => togglePinnedDistanceM(pinnedDistanceM)}
            className="absolute top-1 right-1 z-10 rounded-md border border-black/10 dark:border-white/10 bg-background px-1.5 py-0.5 text-[10px] text-black/50 dark:text-white/50 hover:text-black/80 dark:hover:text-white/80"
          >
            Unpin ×
          </button>
        )}

        {eventPositions.map((p) => {
          const marker = markersById.get(p.id);
          if (!marker) return null;
          const { Icon, color } = iconAndColorFor(marker.category, marker.subtype);
          const leftPct = (xScale(p.x) / WIDTH) * 100;
          const topPct = (yScale(p.y) / HEIGHT) * 100;
          const desc = hoveredMarkerId === p.id ? describeX(p.x) : null;
          return (
            <div
              key={p.id}
              className="absolute -translate-x-1/2 -translate-y-1/2"
              style={{ left: `${leftPct}%`, top: `${topPct}%` }}
            >
              <button
                type="button"
                title={marker.label}
                onMouseEnter={() => setHoveredMarkerId(p.id)}
                onMouseLeave={() => setHoveredMarkerId(null)}
                onFocus={() => setHoveredMarkerId(p.id)}
                onBlur={() => setHoveredMarkerId(null)}
                className="block rounded-full border-2 border-white dark:border-neutral-900 shadow-sm flex items-center justify-center cursor-pointer"
                style={{ width: 20, height: 20, background: color }}
              >
                <Icon color="white" size={8} strokeWidth={2.5} />
              </button>

              {desc != null && (
                <div className="absolute bottom-full left-1/2 -translate-x-1/2 mb-1.5 rounded-md border border-black/10 dark:border-white/10 bg-background px-2 py-1 text-xs shadow-sm whitespace-nowrap pointer-events-none z-10">
                  <div>{marker.label}</div>
                  <div className="text-black/50 dark:text-white/50">
                    {metric.format(p.y)} {metric.unit} · {metersToMiles(desc.distanceM).toFixed(2)} mi ·{" "}
                    {formatDuration(desc.timeSec)}
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
