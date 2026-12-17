import { prisma } from "@/lib/prisma";
import { elevationGainM } from "@/lib/elevation";
import { buildCumulativeDistances, pointAtDistance, type RoutePoint } from "@/lib/routeGeo";

const SAMPLES = 120;

export type WorkoutPreview = {
  /** [[lat, lon], ...] evenly spaced by distance, for a route outline. */
  route: [number, number][];
  /** Elevation in meters at the same spacing; empty when the track has none. */
  elevation: number[];
  elevationGainM: number | null;
};

/**
 * A small summary of a track for list views. Tracks run to tens of thousands
 * of points (1–2 MB of JSON), so lists read these stored columns instead of
 * parsing every track on each load.
 */
export function computePreview(points: RoutePoint[]): WorkoutPreview {
  if (points.length === 0) return { route: [], elevation: [], elevationGainM: null };
  const distances = buildCumulativeDistances(points);
  const total = distances[distances.length - 1] ?? 0;
  const hasEle = points.some((p) => p.ele != null);

  const route: [number, number][] = [];
  const elevation: number[] = [];
  const n = points.length < SAMPLES ? points.length : SAMPLES;
  for (let i = 0; i < n; i++) {
    const d = n === 1 ? 0 : (total * i) / (n - 1);
    const p = pointAtDistance(points, distances, d);
    if (!p) continue;
    route.push([round(p.lat, 5), round(p.lon, 5)]);
    if (hasEle) elevation.push(Math.round(p.ele ?? 0));
  }

  return { route, elevation, elevationGainM: elevationGainM(points, distances) };
}

/** The Workout columns that hold a preview. */
export function previewColumns(preview: WorkoutPreview) {
  return {
    previewRoute: JSON.stringify(preview.route),
    previewElevation: JSON.stringify(preview.elevation),
    elevationGainM: preview.elevationGainM,
  };
}

export function parsePreview(row: {
  previewRoute: string | null;
  previewElevation: string | null;
  elevationGainM: number | null;
}): WorkoutPreview {
  return {
    route: row.previewRoute ? JSON.parse(row.previewRoute) : [],
    elevation: row.previewElevation ? JSON.parse(row.previewElevation) : [],
    elevationGainM: row.elevationGainM,
  };
}

/**
 * Fills in previews for workouts uploaded before they existed. New uploads
 * get one at upload time, so after the first run this finds nothing.
 */
export async function backfillWorkoutPreviews(): Promise<void> {
  const missing = await prisma.workout.findMany({
    where: { previewRoute: null },
    select: { id: true, points: true },
  });
  for (const w of missing) {
    const preview = computePreview(JSON.parse(w.points));
    await prisma.workout.update({ where: { id: w.id }, data: previewColumns(preview) });
  }
}

function round(v: number, digits: number): number {
  const f = 10 ** digits;
  return Math.round(v * f) / f;
}
