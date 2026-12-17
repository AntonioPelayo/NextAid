"use client";

import { useMemo, useState } from "react";
import { iconAndColorFor, type NutritionCategory } from "@/lib/nutritionIcons";
import { timeAtDistance, type PaceCurvePoint } from "@/lib/routeGeo";
import { formatDuration } from "@/lib/format";
import { groupMarkers } from "@/lib/markers";
import { useWorkoutHover } from "@/components/WorkoutHoverContext";

export type ElevationPoint = { distanceM: number; ele: number };

export type ProfileMarker = {
  id: string;
  distanceM: number;
  category: NutritionCategory;
  subtype: string;
  label: string;
};

type Props = {
  series: ElevationPoint[];
  markers?: ProfileMarker[];
  paceCurve?: PaceCurvePoint[] | null;
};

const WIDTH = 800;
const HEIGHT = 160;
const PAD_LEFT = 40;
const PAD_RIGHT = 12;
const PAD_TOP = 12;
const PAD_BOTTOM = 24;
const PLOT_W = WIDTH - PAD_LEFT - PAD_RIGHT;
const PLOT_H = HEIGHT - PAD_TOP - PAD_BOTTOM;
const ACCENT = "#2f5d3c";

function metersToFeet(m: number): number {
  return m * 3.28084;
}

function metersToMiles(m: number): number {
  return m / 1609.344;
}

function niceTicks(min: number, max: number, count: number): number[] {
  if (max <= min) return [min];
  const step = (max - min) / (count - 1);
  return Array.from({ length: count }, (_, i) => min + step * i);
}

function elevationAt(series: ElevationPoint[], distanceM: number): number {
  if (series.length === 0) return 0;
  if (distanceM <= series[0].distanceM) return series[0].ele;
  for (let i = 1; i < series.length; i++) {
    if (distanceM <= series[i].distanceM) {
      const a = series[i - 1];
      const b = series[i];
      const t = b.distanceM > a.distanceM ? (distanceM - a.distanceM) / (b.distanceM - a.distanceM) : 0;
      return a.ele + (b.ele - a.ele) * t;
    }
  }
  return series[series.length - 1].ele;
}

export default function ElevationProfile({ series, markers = [], paceCurve = null }: Props) {
  const { displayDistanceM, setHoveredDistanceM, pinnedDistanceM, togglePinnedDistanceM, clearPinnedDistanceM } =
    useWorkoutHover();
  const [hoveredMarkerId, setHoveredMarkerId] = useState<string | null>(null);

  const groups = useMemo(() => groupMarkers(markers), [markers]);

  const totalDistanceM = series.length > 0 ? series[series.length - 1].distanceM : 0;
  const elevations = series.map((p) => p.ele);
  const minEle = elevations.length > 0 ? Math.min(...elevations) : 0;
  const maxEle = elevations.length > 0 ? Math.max(...elevations) : 0;
  const eleRange = Math.max(maxEle - minEle, 1);
  const eleMinPadded = minEle - eleRange * 0.1;
  const eleMaxPadded = maxEle + eleRange * 0.1;

  const xScale = (distanceM: number) =>
    PAD_LEFT + (totalDistanceM > 0 ? (distanceM / totalDistanceM) * PLOT_W : 0);
  const yScale = (ele: number) =>
    PAD_TOP + PLOT_H - ((ele - eleMinPadded) / (eleMaxPadded - eleMinPadded)) * PLOT_H;

  const linePath = useMemo(() => {
    return series.map((p, i) => `${i === 0 ? "M" : "L"} ${xScale(p.distanceM)} ${yScale(p.ele)}`).join(" ");
  }, [series, totalDistanceM, eleMinPadded, eleMaxPadded]);

  const areaPath = useMemo(() => {
    if (series.length === 0) return "";
    const baseline = PAD_TOP + PLOT_H;
    return `${linePath} L ${xScale(series[series.length - 1].distanceM)} ${baseline} L ${xScale(series[0].distanceM)} ${baseline} Z`;
  }, [linePath, series]);

  const eleTicks = niceTicks(minEle, maxEle, 3);

  if (series.length === 0) {
    return (
      <div className="flex items-center justify-center h-40 rounded-xl border border-black/10 bg-white text-sm text-black/50">
        No elevation data
      </div>
    );
  }

  function distanceAtSvgX(clientX: number, rect: DOMRect): number {
    const svgX = ((clientX - rect.left) / rect.width) * WIDTH;
    const clampedX = Math.max(PAD_LEFT, Math.min(svgX, WIDTH - PAD_RIGHT));
    return ((clampedX - PAD_LEFT) / PLOT_W) * totalDistanceM;
  }

  function handlePointerMove(e: React.PointerEvent<SVGSVGElement>) {
    setHoveredDistanceM(distanceAtSvgX(e.clientX, e.currentTarget.getBoundingClientRect()));
  }

  function handleClick(e: React.MouseEvent<SVGSVGElement>) {
    togglePinnedDistanceM(distanceAtSvgX(e.clientX, e.currentTarget.getBoundingClientRect()));
  }

  const hoverDistanceM =
    displayDistanceM != null ? Math.max(0, Math.min(displayDistanceM, totalDistanceM)) : null;
  const hoverX = hoverDistanceM != null ? xScale(hoverDistanceM) : null;
  const hoverEle = hoverDistanceM != null ? elevationAt(series, hoverDistanceM) : null;
  const hoverTimeSec =
    hoverDistanceM != null && paceCurve ? timeAtDistance(paceCurve, hoverDistanceM) : null;

  return (
    <div className="rounded-xl border border-black/10 bg-white p-4">
      <div className="mb-1 flex h-5 items-center justify-between text-xs text-black/50">
        <p>Elevation · hover to scrub, click to pin</p>
        {pinnedDistanceM != null && (
          <button
            type="button"
            onClick={clearPinnedDistanceM}
            className="rounded-md border border-black/10 px-1.5 py-0.5 text-[10px] hover:text-black/80"
          >
            Unpin ×
          </button>
        )}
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
          {eleTicks.map((tick) => (
            <g key={tick}>
              <line
                x1={PAD_LEFT}
                x2={WIDTH - PAD_RIGHT}
                y1={yScale(tick)}
                y2={yScale(tick)}
                stroke="currentColor"
                strokeOpacity={0.1}
                strokeWidth={1}
              />
              <text
                x={PAD_LEFT - 6}
                y={yScale(tick)}
                textAnchor="end"
                dominantBaseline="middle"
                className="fill-black/40 dark:fill-white/40"
                fontSize={10}
              >
                {Math.round(metersToFeet(tick))}ft
              </text>
            </g>
          ))}

          <path d={areaPath} fill={ACCENT} fillOpacity={0.1} />
          <path d={linePath} fill="none" stroke={ACCENT} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />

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
            {metersToMiles(totalDistanceM).toFixed(1)} mi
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
          {hoverX != null && hoverEle != null && (
            <circle cx={hoverX} cy={yScale(hoverEle)} r={4} fill={ACCENT} stroke="white" strokeWidth={2} />
          )}
        </svg>

        {hoverX != null && hoverEle != null && hoverDistanceM != null && (
          <div
            className="absolute top-1 whitespace-nowrap rounded-md border border-black/10 dark:border-white/10 bg-background px-2 py-1 text-xs shadow-sm pointer-events-none"
            // Slides from left- to right-aligned so it never spills past either edge.
            style={{
              left: `${(hoverX / WIDTH) * 100}%`,
              transform: `translateX(-${(hoverX / WIDTH) * 100}%)`,
            }}
          >
            {Math.round(metersToFeet(hoverEle))}ft · {metersToMiles(hoverDistanceM).toFixed(2)}mi
            {hoverTimeSec != null ? ` · ${formatDuration(hoverTimeSec)}` : ""}
          </div>
        )}

        {groups.map(({ id, lead: m, others }) => {
          const { Icon, color } = iconAndColorFor(m.category, m.subtype);
          const ele = elevationAt(series, m.distanceM);
          const leftPct = (xScale(m.distanceM) / WIDTH) * 100;
          const topPct = (yScale(ele) / HEIGHT) * 100;
          return (
            <div
              key={id}
              className="absolute -translate-x-1/2 -translate-y-1/2"
              style={{ left: `${leftPct}%`, top: `${topPct}%` }}
            >
              <button
                type="button"
                aria-label={[m, ...others].map((e) => e.label).join(", ")}
                onMouseEnter={() => setHoveredMarkerId(m.id)}
                onMouseLeave={() => setHoveredMarkerId(null)}
                onFocus={() => setHoveredMarkerId(m.id)}
                onBlur={() => setHoveredMarkerId(null)}
                className="block rounded-full border-2 border-white dark:border-neutral-900 shadow-sm flex items-center justify-center cursor-pointer"
                style={{ width: 20, height: 20, background: color }}
              >
                <Icon color="white" size={9} strokeWidth={2.5} />
              </button>

              {hoveredMarkerId === m.id &&
                (() => {
                  const timeSec = paceCurve ? timeAtDistance(paceCurve, m.distanceM) : null;
                  return (
                    <div className="absolute bottom-full left-1/2 -translate-x-1/2 mb-1.5 rounded-md border border-black/10 dark:border-white/10 bg-background px-2 py-1 text-xs shadow-sm whitespace-nowrap pointer-events-none z-10">
                      {[m, ...others].map((e) => (
                        <div key={e.id}>{e.label}</div>
                      ))}
                      <div className="text-black/50 dark:text-white/50">
                        {metersToMiles(m.distanceM).toFixed(2)}mi
                        {timeSec != null ? ` · ${formatDuration(timeSec)}` : ""}
                      </div>
                    </div>
                  );
                })()}
            </div>
          );
        })}
      </div>
    </div>
  );
}
