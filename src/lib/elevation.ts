import type { RoutePoint } from "@/lib/routeGeo";

/**
 * Total climb along a GPX track, in meters.
 *
 * Summing every positive step of raw GPS/barometric elevation badly
 * overstates gain: a few meters of jitter at every point adds up to hundreds
 * of meters over a long run. Two passes keep that out:
 *
 * 1. **Smooth** with a moving average over a distance window (not a point
 *    count, since devices record at uneven intervals), centered on each point.
 * 2. **Hysteresis**: a climb only counts once the trend reverses by at least
 *    `thresholdM`, so small bumps inside the noise band are ignored, while
 *    long climbs are counted in full (valley to peak).
 *
 * Returns null when the track has no elevation.
 */
export function elevationGainM(
  points: RoutePoint[],
  distances: number[],
  { windowM = 100, thresholdM = 3 }: { windowM?: number; thresholdM?: number } = {}
): number | null {
  // Keep only points with elevation; their distances stay as recorded.
  const ele: number[] = [];
  const dist: number[] = [];
  for (let i = 0; i < points.length; i++) {
    const e = points[i].ele;
    if (e != null && Number.isFinite(e)) {
      ele.push(e);
      dist.push(distances[i] ?? 0);
    }
  }
  if (ele.length < 2) return null;

  const smoothed = movingAverageByDistance(ele, dist, windowM / 2);
  return hysteresisGain(smoothed, thresholdM);
}

/** Mean of all values within ±halfWindowM (by distance) of each point. */
function movingAverageByDistance(values: number[], dist: number[], halfWindowM: number): number[] {
  const prefix = [0];
  for (const v of values) prefix.push(prefix[prefix.length - 1] + v);

  const out: number[] = new Array(values.length);
  let lo = 0;
  let hi = 0;
  for (let i = 0; i < values.length; i++) {
    while (dist[i] - dist[lo] > halfWindowM) lo++;
    while (hi + 1 < values.length && dist[hi + 1] - dist[i] <= halfWindowM) hi++;
    out[i] = (prefix[hi + 1] - prefix[lo]) / (hi - lo + 1);
  }
  return out;
}

/** Sum of valley-to-peak rises, counting only swings of at least thresholdM. */
function hysteresisGain(values: number[], thresholdM: number): number {
  let gain = 0;
  let valley = values[0]; // where the current climb started
  let extreme = values[0]; // highest (climbing) or lowest (descending) point so far
  let direction: 1 | -1 | 0 = 0;

  for (const v of values) {
    if (direction === 1) {
      if (v > extreme) extreme = v;
      else if (extreme - v >= thresholdM) {
        gain += extreme - valley;
        direction = -1;
        extreme = v;
      }
    } else if (direction === -1) {
      if (v < extreme) extreme = v;
      else if (v - extreme >= thresholdM) {
        valley = extreme;
        direction = 1;
        extreme = v;
      }
    } else if (v - valley >= thresholdM) {
      direction = 1;
      extreme = v;
    } else if (valley - v >= thresholdM) {
      direction = -1;
      extreme = v;
    }
  }
  if (direction === 1) gain += extreme - valley;
  return gain;
}
