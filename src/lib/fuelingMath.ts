import { computeContainerState, computeSolidInventoryState, type ContainerEventInput } from "@/lib/containerMath";
import { distanceAtTime, timeAtDistance, type PaceCurvePoint } from "@/lib/routeGeo";

export type FuelingTotals = {
  calories: number;
  carbsG: number;
  sodiumMg: number;
  caffeineMg: number;
  waterMl: number;
};

// Both offsets are always resolved (never null) by computeFuelingSummary,
// using the route's real pace curve rather than an average-pace guess.
export type FuelingPoint = {
  id: string;
  timeOffsetSec: number;
  distanceOffsetM: number;
} & FuelingTotals;

type RawFuelingPoint = {
  id: string;
  timeOffsetSec: number | null;
  distanceOffsetM: number | null;
} & FuelingTotals;

export type FuelingSummaryResult = {
  points: FuelingPoint[]; // sorted by resolved distance offset, running totals not yet applied
  cumulative: (FuelingPoint & { runningTotals: FuelingTotals })[];
  totals: FuelingTotals;
  perHour: FuelingTotals;
  perMile: FuelingTotals;
};

type LogEntryItem = {
  category: "FOOD" | "HYDRATION" | "CONTAINER";
  servingSize: number | null;
  servingUnit: string | null;
  calories: number | null;
  carbsG: number | null;
  proteinG: number | null;
  fatG: number | null;
  sodiumMg: number | null;
  caffeineMg: number | null;
};

export type FuelingLogEntry = {
  id: string;
  item: LogEntryItem;
  quantity: number;
  timeOffsetSec: number | null;
  distanceOffsetM: number | null;
  createdAt: string | Date;
};

export type FuelingContainerInstance = {
  container: { carryMode: "LIQUID" | "SOLID" | null };
  events: (ContainerEventInput & { notes?: string | null })[];
};

const ZERO_TOTALS: FuelingTotals = { calories: 0, carbsG: 0, sodiumMg: 0, caffeineMg: 0, waterMl: 0 };

function waterMlFromDirectEntry(entry: FuelingLogEntry): number {
  if (entry.item.category !== "HYDRATION") return 0;
  if (entry.item.servingUnit?.toLowerCase() !== "ml" || entry.item.servingSize == null) return 0;
  return entry.item.servingSize * entry.quantity;
}

function addInto(target: FuelingTotals, source: FuelingTotals): void {
  target.calories += source.calories;
  target.carbsG += source.carbsG;
  target.sodiumMg += source.sodiumMg;
  target.caffeineMg += source.caffeineMg;
  target.waterMl += source.waterMl;
}

export function computeFuelingSummary(
  logEntries: FuelingLogEntry[],
  containerInstances: FuelingContainerInstance[],
  workoutDurationSec: number,
  workoutDistanceM: number,
  paceCurve: PaceCurvePoint[] | null
): FuelingSummaryResult {
  const points: RawFuelingPoint[] = [];

  for (const entry of logEntries) {
    if (entry.item.category === "CONTAINER") continue;
    const item = entry.item;
    points.push({
      id: `log-${entry.id}`,
      timeOffsetSec: entry.timeOffsetSec,
      distanceOffsetM: entry.distanceOffsetM,
      calories: (item.calories ?? 0) * entry.quantity,
      carbsG: (item.carbsG ?? 0) * entry.quantity,
      sodiumMg: (item.sodiumMg ?? 0) * entry.quantity,
      caffeineMg: (item.caffeineMg ?? 0) * entry.quantity,
      waterMl: waterMlFromDirectEntry(entry),
    });
  }

  for (const instance of containerInstances) {
    const eventsById = new Map(instance.events.map((e) => [e.id, e]));

    if (instance.container.carryMode === "LIQUID") {
      const state = computeContainerState(instance.events);
      for (const drink of state.drinkConsumption) {
        const event = eventsById.get(drink.eventId);
        points.push({
          id: `event-${drink.eventId}`,
          timeOffsetSec: event?.timeOffsetSec ?? null,
          distanceOffsetM: event?.distanceOffsetM ?? null,
          calories: drink.calories,
          carbsG: drink.carbsG,
          sodiumMg: drink.sodiumMg,
          caffeineMg: drink.caffeineMg,
          waterMl: drink.volumeMl,
        });
      }
    } else if (instance.container.carryMode === "SOLID") {
      const state = computeSolidInventoryState(instance.events);
      for (const eat of state.eatConsumption) {
        const event = eventsById.get(eat.eventId);
        points.push({
          id: `event-${eat.eventId}`,
          timeOffsetSec: event?.timeOffsetSec ?? null,
          distanceOffsetM: event?.distanceOffsetM ?? null,
          calories: eat.calories,
          carbsG: eat.carbsG,
          sodiumMg: eat.sodiumMg,
          caffeineMg: eat.caffeineMg,
          waterMl: 0,
        });
      }
    }
  }

  // Resolve whichever offset is missing from the route's real pace curve
  // (GPS elapsed-time-vs-distance), not an average-pace ratio, so a point
  // logged only by time lands at the distance actually reached at that point
  // in the activity — and vice versa — even where pace varied (hills, aid
  // stations, fatigue). Average pace is only a fallback for routes with no
  // GPS timestamps to build a curve from.
  function resolveOffsets(point: RawFuelingPoint): FuelingPoint {
    let distanceOffsetM = point.distanceOffsetM;
    let timeOffsetSec = point.timeOffsetSec;

    if (distanceOffsetM == null && timeOffsetSec != null) {
      distanceOffsetM = paceCurve
        ? distanceAtTime(paceCurve, timeOffsetSec)
        : workoutDurationSec > 0
        ? (timeOffsetSec / workoutDurationSec) * workoutDistanceM
        : 0;
    }
    if (timeOffsetSec == null && distanceOffsetM != null) {
      timeOffsetSec = paceCurve
        ? timeAtDistance(paceCurve, distanceOffsetM)
        : workoutDistanceM > 0
        ? (distanceOffsetM / workoutDistanceM) * workoutDurationSec
        : 0;
    }

    return { ...point, distanceOffsetM: distanceOffsetM ?? 0, timeOffsetSec: timeOffsetSec ?? 0 };
  }

  const resolvedPoints = points.map(resolveOffsets);
  resolvedPoints.sort((a, b) => a.distanceOffsetM - b.distanceOffsetM);

  const totals: FuelingTotals = { ...ZERO_TOTALS };
  const cumulative: (FuelingPoint & { runningTotals: FuelingTotals })[] = [];
  for (const point of resolvedPoints) {
    addInto(totals, point);
    cumulative.push({ ...point, runningTotals: { ...totals } });
  }

  const hours = workoutDurationSec / 3600;
  const miles = workoutDistanceM / 1609.344;

  const perHour: FuelingTotals =
    hours > 0
      ? {
          calories: totals.calories / hours,
          carbsG: totals.carbsG / hours,
          sodiumMg: totals.sodiumMg / hours,
          caffeineMg: totals.caffeineMg / hours,
          waterMl: totals.waterMl / hours,
        }
      : { ...ZERO_TOTALS };

  const perMile: FuelingTotals =
    miles > 0
      ? {
          calories: totals.calories / miles,
          carbsG: totals.carbsG / miles,
          sodiumMg: totals.sodiumMg / miles,
          caffeineMg: totals.caffeineMg / miles,
          waterMl: totals.waterMl / miles,
        }
      : { ...ZERO_TOTALS };

  return { points: resolvedPoints, cumulative, totals, perHour, perMile };
}
