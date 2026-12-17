import type { NutritionCategory } from "@/lib/nutritionIcons";
import { AT_STATION_M } from "@/lib/timeline";

type Groupable = { id: string; distanceM: number; category: NutritionCategory };

/** Markers shown as one icon: an aid station and what happened there, or events at the same stop. */
export type MarkerGroup<T> = {
  id: string;
  /** The aid station, or the group's first event. Its icon and position stand for the group. */
  lead: T;
  /** Everything else in the group, in route order. */
  others: T[];
};

/** Events closer together than this would overlap on the map anyway. */
const SAME_SPOT_M = 100;

export function groupMarkers<T extends Groupable>(markers: T[]): MarkerGroup<T>[] {
  const sorted = [...markers].sort((a, b) => a.distanceM - b.distanceM);
  const groups: MarkerGroup<T>[] = sorted
    .filter((m) => m.category === "AID_STATION")
    .map((m) => ({ id: m.id, lead: m, others: [] }));
  const stations = [...groups];

  let open: MarkerGroup<T> | null = null;
  for (const marker of sorted) {
    if (marker.category === "AID_STATION") continue;
    const away = (g: MarkerGroup<T>) => Math.abs(g.lead.distanceM - marker.distanceM);
    const station = stations.filter((g) => away(g) <= AT_STATION_M).sort((a, b) => away(a) - away(b))[0];
    if (station) {
      station.others.push(marker);
    } else if (open && away(open) <= SAME_SPOT_M) {
      open.others.push(marker);
    } else {
      open = { id: marker.id, lead: marker, others: [] };
      groups.push(open);
    }
  }
  return groups.sort((a, b) => a.lead.distanceM - b.lead.distanceM);
}

const METERS_PER_MILE = 1609.344;

/** Evenly spaced whole miles to label along a route, at most about eight. */
export function mileLabels(totalM: number): { mile: number; distanceM: number }[] {
  const total = totalM / METERS_PER_MILE;
  const step = [1, 2, 5, 10, 20, 25, 50].find((s) => total / s <= 8) ?? 100;
  const labels = [];
  // Leave room for the finish marker.
  for (let mile = step; mile < total - step * 0.15; mile += step) {
    labels.push({ mile, distanceM: mile * METERS_PER_MILE });
  }
  return labels;
}
