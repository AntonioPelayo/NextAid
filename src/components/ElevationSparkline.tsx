/**
 * A small elevation profile for list cards, with aid stations drawn as
 * vertical bands so their spacing against the climbs shows at a glance.
 */
export default function ElevationSparkline({
  elevation,
  aidStationFractions = [],
  className = "",
}: {
  /** Meters, evenly spaced by distance from start to finish. */
  elevation: number[];
  /** Each aid station's position along the route, 0 to 1. */
  aidStationFractions?: number[];
  className?: string;
}) {
  const W = 300;
  const H = 80;
  if (elevation.length < 2) {
    return (
      <div className={`flex items-center justify-center text-xs text-black/40 ${className}`} style={{ aspectRatio: `${W} / ${H}` }}>
        No elevation data
      </div>
    );
  }

  const min = Math.min(...elevation);
  const max = Math.max(...elevation);
  // Leave headroom so flat routes don't fill the box, and keep a floor under the line.
  const range = Math.max(max - min, 30);
  const top = 8;
  const bottom = H;
  const x = (i: number) => (i / (elevation.length - 1)) * W;
  const y = (e: number) => bottom - 6 - ((e - min) / range) * (bottom - 6 - top);
  const line = elevation.map((e, i) => `${i === 0 ? "M" : "L"}${x(i).toFixed(1)},${y(e).toFixed(1)}`).join("");

  return (
    <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className={`block w-full ${className}`} aria-hidden>
      <path d={`${line}L${W},${H}L0,${H}Z`} fill="var(--color-forest-100)" />
      <path d={line} fill="none" stroke="var(--color-forest-600)" strokeWidth={1.5} vectorEffect="non-scaling-stroke" />
      {aidStationFractions.map((f, i) => (
        <rect key={i} x={f * W - 1.25} y={0} width={2.5} height={H} fill="#2a9d8f" opacity={0.5} />
      ))}
    </svg>
  );
}
