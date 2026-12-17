import { containerLabel } from "@/lib/format";
import { timeAtDistance, type PaceCurvePoint } from "@/lib/routeGeo";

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
  carbsG: number;
  timeOffsetSec: number | null;
  distanceOffsetM: number | null;
};

export type PlanDiffRow = {
  item: DiffItem;
  status: "matched" | "late" | "early" | "missed" | "extra";
  planned: DiffEntry | null;
  actual: DiffEntry | null;
  /** How far off the planned spot it happened; positive is late. Null when that's unknown. */
  offBy: { sec: number } | { distanceM: number } | null;
  quantityDelta: number | null;
  /** Carbs compared with the plan: the whole amount when missed or extra. */
  carbsDeltaG: number;
};

/** Closer than this to the planned spot counts as on plan. */
const ON_TIME_SEC = 5 * 60;
const ON_TIME_M = 805; // half a mile, for runs without timing

function offsetKey(entry: DiffEntry): number {
  if (entry.distanceOffsetM != null) return entry.distanceOffsetM;
  if (entry.timeOffsetSec != null) return entry.timeOffsetSec;
  return Number.POSITIVE_INFINITY;
}

/**
 * Late or early relative to the planned mile. With timing it's how long after
 * (or before) passing that mile it happened, at the pace actually run.
 */
function offByOf(planned: DiffEntry, actual: DiffEntry, paceCurve: PaceCurvePoint[] | null): PlanDiffRow["offBy"] {
  if (planned.distanceOffsetM == null || actual.distanceOffsetM == null) return null;
  if (!paceCurve) return { distanceM: actual.distanceOffsetM - planned.distanceOffsetM };
  const actualSec = actual.timeOffsetSec ?? timeAtDistance(paceCurve, actual.distanceOffsetM);
  return { sec: actualSec - timeAtDistance(paceCurve, planned.distanceOffsetM) };
}

function matchStatus(offBy: PlanDiffRow["offBy"]): "matched" | "late" | "early" {
  if (!offBy) return "matched";
  const [off, tolerance] = "sec" in offBy ? [offBy.sec, ON_TIME_SEC] : [offBy.distanceM, ON_TIME_M];
  return off > tolerance ? "late" : off < -tolerance ? "early" : "matched";
}

/**
 * Pairs planned entries with what actually happened, per item, closest pairs
 * first. Entries without a spot are paired last, with whatever is left.
 */
export function computePlanDiff(
  plannedEntries: DiffEntry[],
  actualEntries: DiffEntry[],
  paceCurve: PaceCurvePoint[] | null = null
): PlanDiffRow[] {
  const pairs = plannedEntries
    .flatMap((planned) =>
      actualEntries
        .filter((actual) => actual.itemId === planned.itemId)
        .map((actual) => {
          const apart = Math.abs(offsetKey(actual) - offsetKey(planned));
          return { planned, actual, apart: Number.isFinite(apart) ? apart : Number.MAX_VALUE };
        })
    )
    .sort((a, b) => a.apart - b.apart);

  const actualFor = new Map<string, DiffEntry>(); // by planned entry id
  const claimed = new Set<string>();
  for (const { planned, actual } of pairs) {
    if (actualFor.has(planned.id) || claimed.has(actual.id)) continue;
    actualFor.set(planned.id, actual);
    claimed.add(actual.id);
  }

  const rows: PlanDiffRow[] = [
    ...plannedEntries.map((planned): PlanDiffRow => {
      const actual = actualFor.get(planned.id) ?? null;
      const offBy = actual ? offByOf(planned, actual, paceCurve) : null;
      return {
        item: planned.item,
        status: actual ? matchStatus(offBy) : "missed",
        planned,
        actual,
        offBy,
        quantityDelta: actual ? actual.quantity - planned.quantity : null,
        carbsDeltaG: (actual?.carbsG ?? 0) - planned.carbsG,
      };
    }),
    ...actualEntries
      .filter((actual) => !claimed.has(actual.id))
      .map(
        (actual): PlanDiffRow => ({
          item: actual.item,
          status: "extra",
          planned: null,
          actual,
          offBy: null,
          quantityDelta: null,
          carbsDeltaG: actual.carbsG,
        })
      ),
  ];

  return rows.sort((a, b) => {
    const aOffset = offsetKey(a.planned ?? a.actual!);
    const bOffset = offsetKey(b.planned ?? b.actual!);
    return aOffset === bOffset ? 0 : aOffset - bOffset;
  });
}

type ConsumptionEntry = {
  id: string;
  itemId: string | null;
  item: { id: string; name: string; carbsG: number | null } | null;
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
 * instance of the same flask), compared by volume. `sips` is what each drink
 * contained (see sipNutrition).
 */
export function toDiffEntries(
  entries: ConsumptionEntry[],
  sips: Map<string, { carbsG: number }>
): DiffEntry[] {
  return entries.flatMap((e): DiffEntry[] => {
    const offsets = { timeOffsetSec: e.timeOffsetSec, distanceOffsetM: e.distanceOffsetM };
    if (e.item && e.itemId) {
      return [
        {
          id: e.id,
          itemId: e.itemId,
          item: { id: e.item.id, name: e.item.name, unit: "servings" },
          quantity: e.quantity,
          carbsG: (e.item.carbsG ?? 0) * e.quantity,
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
        carbsG: sips.get(e.id)?.carbsG ?? 0,
        ...offsets,
      },
    ];
  });
}
