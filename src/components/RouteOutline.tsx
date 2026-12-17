/**
 * A route's shape as a small line drawing, for list views. No map tiles:
 * just the track, scaled to fit and kept to its true proportions.
 */
export default function RouteOutline({
  route,
  size = 48,
  className = "",
}: {
  route: [number, number][];
  size?: number;
  className?: string;
}) {
  const box = `rounded-md bg-forest-50 ${className}`;
  if (route.length < 2) return <div className={box} style={{ width: size, height: size }} aria-hidden />;

  // Equirectangular projection: shrink longitude by cos(latitude) so shapes
  // aren't stretched sideways away from the equator.
  const meanLat = route.reduce((sum, [lat]) => sum + lat, 0) / route.length;
  const kx = Math.cos((meanLat * Math.PI) / 180);
  const xs = route.map(([, lon]) => lon * kx);
  const ys = route.map(([lat]) => -lat);
  const minX = Math.min(...xs);
  const minY = Math.min(...ys);
  const span = Math.max(Math.max(...xs) - minX, Math.max(...ys) - minY) || 1;

  const pad = 6;
  const inner = 100 - pad * 2;
  // Center the shorter side.
  const offX = pad + (inner - ((Math.max(...xs) - minX) / span) * inner) / 2;
  const offY = pad + (inner - ((Math.max(...ys) - minY) / span) * inner) / 2;
  const pts = xs.map((x, i) => [offX + ((x - minX) / span) * inner, offY + ((ys[i] - minY) / span) * inner]);
  const d = pts.map(([x, y], i) => `${i === 0 ? "M" : "L"}${x.toFixed(1)},${y.toFixed(1)}`).join("");

  return (
    <svg viewBox="0 0 100 100" width={size} height={size} className={box} aria-hidden>
      <path
        d={d}
        fill="none"
        stroke="var(--color-forest-700)"
        strokeWidth={1.75}
        strokeLinejoin="round"
        strokeLinecap="round"
        vectorEffect="non-scaling-stroke"
      />
      <circle cx={pts[0][0]} cy={pts[0][1]} r={5} fill="var(--color-forest-900)" />
    </svg>
  );
}
