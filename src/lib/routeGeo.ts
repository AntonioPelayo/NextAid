export type RoutePoint = {
  lat: number;
  lon: number;
  ele?: number | null;
  time?: string | null;
};

function haversineMeters(a: RoutePoint, b: RoutePoint): number {
  const R = 6371000;
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLon = ((b.lon - a.lon) * Math.PI) / 180;
  const lat1 = (a.lat * Math.PI) / 180;
  const lat2 = (b.lat * Math.PI) / 180;
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

/** Cumulative distance in meters from the start, at each point index. */
export function buildCumulativeDistances(points: RoutePoint[]): number[] {
  const distances = new Array<number>(points.length);
  distances[0] = 0;
  for (let i = 1; i < points.length; i++) {
    distances[i] = distances[i - 1] + haversineMeters(points[i - 1], points[i]);
  }
  return distances;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function interpolate(
  a: RoutePoint,
  b: RoutePoint,
  t: number
): { lat: number; lon: number; ele: number | null } {
  return {
    lat: lerp(a.lat, b.lat, t),
    lon: lerp(a.lon, b.lon, t),
    ele: a.ele != null && b.ele != null ? lerp(a.ele, b.ele, t) : a.ele ?? b.ele ?? null,
  };
}

/** Finds the point at a given cumulative distance along the route, interpolating between points. */
export function pointAtDistance(
  points: RoutePoint[],
  distances: number[],
  targetDistanceM: number
): { lat: number; lon: number; ele: number | null } | null {
  if (points.length === 0) return null;
  const clamped = Math.max(0, Math.min(targetDistanceM, distances[distances.length - 1]));

  for (let i = 1; i < distances.length; i++) {
    if (clamped <= distances[i]) {
      const segStart = distances[i - 1];
      const segEnd = distances[i];
      const t = segEnd > segStart ? (clamped - segStart) / (segEnd - segStart) : 0;
      return interpolate(points[i - 1], points[i], t);
    }
  }
  const last = points[points.length - 1];
  return { lat: last.lat, lon: last.lon, ele: last.ele ?? null };
}

function elapsedSecondsAt(points: RoutePoint[], index: number): number | null {
  const startTime = points[0].time ? new Date(points[0].time).getTime() : null;
  if (startTime == null) return null;
  const p = points[index];
  return p.time ? (new Date(p.time).getTime() - startTime) / 1000 : null;
}

/** Finds the point at a given elapsed time (seconds since the first point), interpolating between points. */
export function pointAtTime(
  points: RoutePoint[],
  distances: number[],
  targetTimeSec: number
): { lat: number; lon: number; ele: number | null; distanceM: number } | null {
  if (points.length === 0) return null;
  const lastElapsed = elapsedSecondsAt(points, points.length - 1);
  if (lastElapsed == null) return null;
  const clamped = Math.max(0, Math.min(targetTimeSec, lastElapsed));

  for (let i = 1; i < points.length; i++) {
    const segStart = elapsedSecondsAt(points, i - 1);
    const segEnd = elapsedSecondsAt(points, i);
    if (segStart == null || segEnd == null) continue;
    if (clamped <= segEnd) {
      const t = segEnd > segStart ? (clamped - segStart) / (segEnd - segStart) : 0;
      const pos = interpolate(points[i - 1], points[i], t);
      const distanceM = lerp(distances[i - 1], distances[i], t);
      return { ...pos, distanceM };
    }
  }
  const last = points[points.length - 1];
  return {
    lat: last.lat,
    lon: last.lon,
    ele: last.ele ?? null,
    distanceM: distances[distances.length - 1],
  };
}

/**
 * Resolves a placement (lat/lon for the map, distanceM for the elevation
 * profile) for a logged event given its distance and/or time offset into the
 * activity. Prefers distance (both views ultimately key off it), falling
 * back to time-based interpolation when only a time offset is available.
 */
export function resolveEventPlacement(
  points: RoutePoint[],
  distances: number[],
  offsets: { distanceOffsetM?: number | null; timeOffsetSec?: number | null }
): { lat: number; lon: number; distanceM: number; ele: number | null } | null {
  if (offsets.distanceOffsetM != null) {
    const pos = pointAtDistance(points, distances, offsets.distanceOffsetM);
    if (!pos) return null;
    return { ...pos, distanceM: offsets.distanceOffsetM };
  }
  if (offsets.timeOffsetSec != null) {
    return pointAtTime(points, distances, offsets.timeOffsetSec);
  }
  return null;
}
