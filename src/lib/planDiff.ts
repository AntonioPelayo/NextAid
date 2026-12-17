import { containerLabel } from "@/lib/format";

type DiffItem = {
  id: string;
  name: string;
  unit: "servings" | "ml"; // how `quantity` is measured
};

type DiffEntry = {
  id: string;
  itemId: string;
  item: DiffItem;
  quantity: number;
  timeOffsetSec: number | null;
  distanceOffsetM: number | null;
};

export type PlanDiffRow = {
  item: DiffItem;
  status: "matched" | "missed" | "extra";
  planned: DiffEntry | null;
  actual: DiffEntry | null;
  quantityDelta: number | null;
  distanceDeltaM: number | null;
};

function offsetKey(entry: DiffEntry): number {
  if (entry.distanceOffsetM != null) return entry.distanceOffsetM;
  if (entry.timeOffsetSec != null) return entry.timeOffsetSec;
  return Number.POSITIVE_INFINITY;
}

// Greedy nearest-neighbor match, per item, by distance offset (falling back
// to time offset when distance isn't set). Small lists per race, so O(n^2)
// is fine and keeps the matching logic easy to follow.
export function computePlanDiff(
  plannedEntries: DiffEntry[],
  actualEntries: DiffEntry[]
): PlanDiffRow[] {
  const itemIds = new Set<string>();
  for (const e of plannedEntries) itemIds.add(e.itemId);
  for (const e of actualEntries) itemIds.add(e.itemId);

  const rows: PlanDiffRow[] = [];

  for (const itemId of itemIds) {
    const planned = plannedEntries
      .filter((e) => e.itemId === itemId)
      .sort((a, b) => offsetKey(a) - offsetKey(b));
    const actual = actualEntries
      .filter((e) => e.itemId === itemId)
      .sort((a, b) => offsetKey(a) - offsetKey(b));
    const claimedActualIds = new Set<string>();

    for (const p of planned) {
      let best: DiffEntry | null = null;
      let bestDiff = Infinity;
      for (const a of actual) {
        if (claimedActualIds.has(a.id)) continue;
        const diff = Math.abs(offsetKey(a) - offsetKey(p));
        if (diff < bestDiff) {
          bestDiff = diff;
          best = a;
        }
      }
      if (best) claimedActualIds.add(best.id);

      rows.push({
        item: p.item,
        status: best ? "matched" : "missed",
        planned: p,
        actual: best,
        quantityDelta: best ? best.quantity - p.quantity : null,
        distanceDeltaM:
          best && best.distanceOffsetM != null && p.distanceOffsetM != null
            ? best.distanceOffsetM - p.distanceOffsetM
            : null,
      });
    }

    for (const a of actual) {
      if (claimedActualIds.has(a.id)) continue;
      rows.push({
        item: a.item,
        status: "extra",
        planned: null,
        actual: a,
        quantityDelta: null,
        distanceDeltaM: null,
      });
    }
  }

  return rows.sort((a, b) => {
    const aOffset = offsetKey(a.planned ?? a.actual!);
    const bOffset = offsetKey(b.planned ?? b.actual!);
    return aOffset - bOffset;
  });
}

type ConsumptionEntry = {
  id: string;
  itemId: string | null;
  item: { id: string; name: string } | null;
  sourceInstance: { container: { id: string; name: string; brand: string | null } } | null;
  quantity: number;
  volumeMl: number | null;
  timeOffsetSec: number | null;
  distanceOffsetM: number | null;
};

/**
 * Normalizes log entries (from a plan or an activity) into diffable entries.
 * Items match by item, whether or not they came from a container, so "a gel
 * from the belt" in the plan matches "a gel" logged without one. Sips match
 * by container *definition* (the plan and the activity each have their own
 * instance of the same flask), compared by volume.
 */
export function toDiffEntries(entries: ConsumptionEntry[]): DiffEntry[] {
  return entries.flatMap((e): DiffEntry[] => {
    const offsets = { timeOffsetSec: e.timeOffsetSec, distanceOffsetM: e.distanceOffsetM };
    if (e.item && e.itemId) {
      return [
        {
          id: e.id,
          itemId: e.itemId,
          item: { id: e.item.id, name: e.item.name, unit: "servings" },
          quantity: e.quantity,
          ...offsets,
        },
      ];
    }
    const container = e.sourceInstance?.container;
    if (!container) return []; // a sip whose container was removed: nothing to compare
    const key = `drink:${container.id}`;
    return [
      {
        id: e.id,
        itemId: key,
        item: { id: key, name: `Drink from ${containerLabel(container)}`, unit: "ml" },
        quantity: e.volumeMl ?? 0,
        ...offsets,
      },
    ];
  });
}
