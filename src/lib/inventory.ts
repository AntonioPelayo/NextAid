import {
  buildContainerLedger,
  computeContainerState,
  computeSolidInventoryState,
  sortLedger,
  type ContainerFillInput,
  type ContainerLedgerEvent,
  type DrinkConsumption,
  type Shortfall,
} from "@/lib/containerMath";
import {
  momentAt,
  routeDistance,
  type AidStationLite,
  type InstanceView,
  type Moment,
  type RouteContext,
} from "@/lib/nutritionView";
import { longestStop } from "@/lib/routeGeo";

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
export const SAME_STOP_M = 100;

/** The last refill in a bottle's history: one or more fills, e.g. half electrolyte and half drink mix. */
function lastRefillIn(history: ContainerLedgerEvent[]): ContainerLedgerEvent[] {
  const refill: ContainerLedgerEvent[] = [];
  for (const e of history.toReversed()) {
    if (e.type !== "FILL") {
      if (refill.length > 0) break;
      continue;
    }
    const stop = refill[0];
    if (stop && Math.abs((stop.distanceOffsetM ?? 0) - (e.distanceOffsetM ?? 0)) > SAME_STOP_M) break;
    refill.unshift(e);
  }
  return refill.filter((f) => f.itemId && f.volumeMl);
}

/** What's in a bottle at the moment, and its last refill before then. */
export function bottleAt(
  instance: InstanceView,
  moment: Moment,
  exclude?: Exclude
): { leftMl: number; lastRefill: ContainerLedgerEvent[] } {
  const history = historyBefore(instance, moment, exclude);
  return { leftMl: computeContainerState(history).currentVolumeMl, lastRefill: lastRefillIn(history) };
}

export type MixPortion = { itemId: string; quantity: number; volumeMl: number };

export function refillVolume(refill: ContainerFillInput[]): number {
  return refill.reduce((sum, f) => sum + (f.volumeMl ?? 0), 0);
}

/** The same mix as an earlier refill, scaled to a volume. The portions add up to it exactly. */
export function sameMixAgain(refill: ContainerFillInput[], volumeMl: number): MixPortion[] {
  const scale = volumeMl / refillVolume(refill);
  let restMl = volumeMl;
  return refill.map((f, i) => {
    const portionMl = i === refill.length - 1 ? restMl : Math.round(f.volumeMl! * scale * 100) / 100;
    restMl -= portionMl;
    return {
      itemId: f.itemId!,
      quantity: Math.round((f.quantity ?? 0) * scale * 100) / 100,
      volumeMl: portionMl,
    };
  });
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

export type RefillSpot = { distanceM: number; label: string };
export type SuggestedRefill = { moment: Moment; spot: RefillSpot; portions: MixPortion[] };

const MAX_REFILLS = 10;
const miles = (m: number) => `mi ${(m / 1609.344).toFixed(1)}`;

/** Where a refill between two points most likely happened, best guess first. */
function refillSpots(fromM: number, toM: number, route: RouteContext, aidStations: AidStationLite[]): RefillSpot[] {
  const spots: RefillSpot[] = aidStations
    .filter((a) => a.distanceOffsetM >= fromM - 1 && a.distanceOffsetM <= toM + 1)
    .map((a) => ({ distanceM: a.distanceOffsetM, label: `at ${a.name} (${miles(a.distanceOffsetM)})` }));
  const stop = route.paceCurve && longestStop(route.paceCurve, fromM, toM);
  if (stop) {
    const minutes = Math.round(stop.durationSec / 60);
    spots.push({ distanceM: stop.distanceM, label: `where you stopped for ${minutes} min (${miles(stop.distanceM)})` });
  }
  spots.push({ distanceM: fromM, label: `right after the last drink (${miles(fromM)})` });
  spots.push({ distanceM: toM, label: `just before the next drink (${miles(toM)})` });
  return spots.filter((s, i) => spots.findIndex((o) => Math.abs(o.distanceM - s.distanceM) < 1) === i);
}

/**
 * The refills that must have happened for this drink to be possible: logging
 * "finished it" at mile 5 when there's a drink at mile 8, or drinking from a
 * bottle that was already empty. Each one tops the bottle up with the same
 * mix as last time. Null when nothing is missing, or when refilling can't
 * explain it (never filled, or more than the bottle holds).
 */
export function suggestRefills(
  instance: InstanceView,
  moment: Moment,
  volumeMl: number,
  {
    route,
    aidStations,
    exclude,
    preferredM,
  }: { route: RouteContext; aidStations: AidStationLite[]; exclude?: Exclude; preferredM?: number | null }
): { refills: SuggestedRefill[]; spots: RefillSpot[] } | null {
  const before = ledgerOf(instance, exclude);
  // A plan that already runs short has its own warnings; don't mix those in.
  if (computeContainerState(before).shortfalls.length > 0) return null;

  const drink = eventAt(instance, moment, exclude, { volumeMl });
  let ledger = [...before, drink];
  const refills: SuggestedRefill[] = [];
  let firstSpots: RefillSpot[] = [];

  for (let n = 0; n <= MAX_REFILLS; n++) {
    const short = computeContainerState(ledger).shortfalls[0];
    if (!short) return refills.length > 0 ? { refills, spots: firstSpots } : null;

    const sorted = sortLedger(ledger);
    const index = sorted.findIndex((e) => e.id === short.eventId);
    const history = sorted.slice(0, index);
    const lastRefill = lastRefillIn(history);
    if (lastRefill.length === 0) return null;

    const roomMl = (capacityMl(instance) ?? refillVolume(lastRefill)) - computeContainerState(history).currentVolumeMl;
    if (roomMl < 1) return null;

    const fromM = routeDistance(history[index - 1], route);
    const toM = routeDistance(sorted[index], route);
    if (!Number.isFinite(fromM) || !Number.isFinite(toM)) return null;
    const spots = refillSpots(fromM, toM, route, aidStations);
    if (n === 0) firstSpots = spots;
    const spot = (n === 0 && spots.find((s) => s.distanceM === preferredM)) || spots[0];

    // Strictly between the two drinks, so the order never depends on ties.
    const distanceM = toM - fromM > 2 ? Math.min(Math.max(spot.distanceM, fromM + 1), toM - 1) : (fromM + toM) / 2;
    const at = momentAt(route, distanceM);
    const portions = sameMixAgain(lastRefill, roomMl);
    refills.push({ moment: at, spot, portions });
    ledger = [
      ...ledger,
      ...portions.map((p, i) => ({
        ...p,
        id: `refill-${n}-${i}`,
        type: "FILL" as const,
        item: null,
        timeOffsetSec: at.timeSec,
        distanceOffsetM: at.distanceM,
        createdAt: new Date(new Date(drink.createdAt).getTime() - 1),
      })),
    ];
  }
  return null;
}

/** What each drink from a bottle contained, by log entry id. */
export function sipNutrition(
  instances: Pick<InstanceView, "container" | "events" | "logEntries">[]
): Map<string, DrinkConsumption> {
  return new Map(
    instances
      .filter((i) => i.container.carryMode === "LIQUID")
      .flatMap((i) => computeContainerState(buildContainerLedger(i.events, i.logEntries)).drinkConsumption)
      .map((d) => [d.eventId, d])
  );
}
