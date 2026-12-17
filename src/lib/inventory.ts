import {
  buildContainerLedger,
  computeContainerState,
  computeSolidInventoryState,
  sortLedger,
  type ContainerLedgerEvent,
  type Shortfall,
} from "@/lib/containerMath";
import type { InstanceView, Moment } from "@/lib/nutritionView";

// "What was I carrying at mile X?" — used by the log form to list what's on
// hand at the picked spot and to match what was eaten to a container without
// asking. `exclude` is an entry being edited, so it doesn't count against
// itself.

type Exclude = { id: string; createdAt: string | Date } | undefined;

function ledgerOf(instance: InstanceView, exclude: Exclude): ContainerLedgerEvent[] {
  return buildContainerLedger(
    instance.events,
    instance.logEntries.filter((e) => e.id !== exclude?.id)
  );
}

function eventAt(
  instance: InstanceView,
  moment: Moment,
  exclude: Exclude,
  taken: { itemId: string; quantity: number } | { volumeMl: number }
): ContainerLedgerEvent {
  const isItem = "itemId" in taken;
  return {
    id: "candidate",
    type: isItem ? "EAT" : "DRINK",
    itemId: isItem ? taken.itemId : null,
    item: null,
    quantity: isItem ? taken.quantity : null,
    volumeMl: isItem ? null : taken.volumeMl,
    timeOffsetSec: moment.timeSec,
    distanceOffsetM: moment.distanceM,
    createdAt: exclude?.createdAt ?? new Date(),
  };
}

/** The container's history up to the moment, in route order. */
function historyBefore(instance: InstanceView, moment: Moment, exclude?: Exclude): ContainerLedgerEvent[] {
  const probe = eventAt(instance, moment, exclude, { volumeMl: 0 });
  const sorted = sortLedger([...ledgerOf(instance, exclude), probe]);
  return sorted.slice(0, sorted.indexOf(probe));
}

/** Servings of each item in a vest/belt at the moment. */
export function itemsLeftAt(instance: InstanceView, moment: Moment, exclude?: Exclude): Map<string, number> {
  const { perItem } = computeSolidInventoryState(historyBefore(instance, moment, exclude));
  return new Map(perItem.map((i) => [i.itemId, i.remaining]));
}

/** Fills this close together, with no drinking in between, are one refill. */
const SAME_STOP_M = 100;

/**
 * What's in a bottle at the moment, and its last refill before then. One
 * refill can be several fills, e.g. half electrolyte and half drink mix.
 */
export function bottleAt(
  instance: InstanceView,
  moment: Moment,
  exclude?: Exclude
): { leftMl: number; lastRefill: ContainerLedgerEvent[] } {
  const history = historyBefore(instance, moment, exclude);
  const lastRefill: ContainerLedgerEvent[] = [];
  for (const e of history.toReversed()) {
    if (e.type !== "FILL") {
      if (lastRefill.length > 0) break;
      continue;
    }
    const stop = lastRefill[0];
    if (stop && Math.abs((stop.distanceOffsetM ?? 0) - (e.distanceOffsetM ?? 0)) > SAME_STOP_M) break;
    lastRefill.unshift(e);
  }
  return { leftMl: computeContainerState(history).currentVolumeMl, lastRefill };
}

/**
 * The first point where the container would run short if this were taken from
 * it, or null if there's enough. Looks at the whole route, since taking
 * something now can leave too little for what's already logged later on.
 */
export function shortfallIfTaken(
  instance: InstanceView,
  moment: Moment,
  taken: { itemId: string; quantity: number } | { volumeMl: number },
  exclude?: Exclude
): Shortfall | null {
  const ledger = [...ledgerOf(instance, exclude), eventAt(instance, moment, exclude, taken)];
  const { shortfalls } =
    instance.container.carryMode === "LIQUID" ? computeContainerState(ledger) : computeSolidInventoryState(ledger);
  if ("itemId" in taken) return shortfalls.find((s) => s.itemId === taken.itemId) ?? null;
  return shortfalls[0] ?? null;
}

/** A bottle's size in ml, if it's defined. */
export function capacityMl(instance: InstanceView): number | null {
  const { servingSize, servingUnit } = instance.container;
  if (!servingSize) return null;
  return /^l(it(er|re)s?)?$/i.test(servingUnit?.trim() ?? "") ? servingSize * 1000 : servingSize;
}
