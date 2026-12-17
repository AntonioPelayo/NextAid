import {
  buildContainerLedger,
  computeContainerState,
  computeSolidInventoryState,
  type ContainerFillInput,
  type Shortfall,
} from "@/lib/containerMath";
import { distanceAtTime, type PaceCurvePoint } from "@/lib/routeGeo";

// Shapes and pure helpers for the workout page's Nutrition section, shared by
// the server component that loads the data and the client components that
// render it.

export type NutritionItemLite = {
  id: string;
  name: string;
  category: "FOOD" | "HYDRATION" | "CONTAINER";
  subtype: string;
  brand: string | null;
  carryMode: "LIQUID" | "SOLID" | null;
  servingSize: number | null;
  servingUnit: string | null;
  calories: number | null;
  carbsG: number | null;
  proteinG: number | null;
  fatG: number | null;
  sodiumMg: number | null;
  caffeineMg: number | null;
};

type WithNotes<T> = T & { notes: string | null };

/** A container in this workout: what was packed/filled, and what was taken from it. */
export type InstanceView = {
  id: string;
  container: NutritionItemLite;
  events: WithNotes<ContainerFillInput>[]; // FILL events
  logEntries: WithNotes<ContainerFillInput>[]; // entries sourced from it
};

/** Something consumed: servings of an item (maybe from a container), or a sip of a flask's mix. */
export type EntryView = {
  id: string;
  itemId: string | null;
  sourceInstanceId: string | null;
  quantity: number;
  volumeMl: number | null;
  timeOffsetSec: number | null;
  distanceOffsetM: number | null;
  rating: number | null;
  notes: string | null;
  createdAt: string | Date;
  item: NutritionItemLite | null;
  sourceInstance: { container: { name: string; brand: string | null } } | null;
};

/** A plan running short: something planned from a container that won't be in it by then. */
export type PlanWarning = Shortfall & { instanceId: string; containerName: string };

export type RouteContext = {
  workoutDurationSec: number;
  workoutDistanceM: number;
  paceCurve: PaceCurvePoint[] | null;
};

export type ContainerContents =
  | {
      kind: "SOLID";
      perItem: { itemId: string; name: string; packed: number; eaten: number; remaining: number }[];
    }
  | { kind: "LIQUID"; remainingMl: number; filledMl: number; drunkMl: number };

/** What's in a container by the end of the route, plus any point where it ran short. */
export function containerContents(instance: InstanceView): {
  contents: ContainerContents;
  shortfalls: Shortfall[];
} {
  const ledger = buildContainerLedger(instance.events, instance.logEntries);
  if (instance.container.carryMode === "LIQUID") {
    const state = computeContainerState(ledger);
    return {
      contents: {
        kind: "LIQUID",
        remainingMl: state.currentVolumeMl,
        filledMl: state.totalFilledMl,
        drunkMl: state.totalDrunkMl,
      },
      shortfalls: state.shortfalls,
    };
  }
  const state = computeSolidInventoryState(ledger);
  return { contents: { kind: "SOLID", perItem: state.perItem }, shortfalls: state.shortfalls };
}

/** Distance along the route, for ordering; entries with no position sort last. */
export function routeDistance(
  offsets: { distanceOffsetM: number | null; timeOffsetSec: number | null },
  route: RouteContext
): number {
  if (offsets.distanceOffsetM != null) return offsets.distanceOffsetM;
  if (offsets.timeOffsetSec != null) {
    if (route.paceCurve) return distanceAtTime(route.paceCurve, offsets.timeOffsetSec);
    if (route.workoutDurationSec > 0) {
      return (offsets.timeOffsetSec / route.workoutDurationSec) * route.workoutDistanceM;
    }
  }
  return Number.POSITIVE_INFINITY;
}
