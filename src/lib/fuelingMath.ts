import { computeContainerState, computeSolidInventoryState, type ContainerEventInput } from "@/lib/containerMath";

export type FuelingTotals = {
  calories: number;
  carbsG: number;
  sodiumMg: number;
  caffeineMg: number;
  waterMl: number;
};

export type FuelingPoint = {
  id: string;
  timeOffsetSec: number | null;
  distanceOffsetM: number | null;
} & FuelingTotals;

export type FuelingSummaryResult = {
  points: FuelingPoint[]; // sorted by distance offset (falls back to time), running totals not yet applied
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
  workoutDistanceM: number
): FuelingSummaryResult {
  const points: FuelingPoint[] = [];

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

  // Normalize to a 0..1 fraction of the workout before comparing — mixing raw
  // meters and raw seconds would sort a "500m in" point before a "30min in"
  // point regardless of which actually happened first.
  function fractionOf(point: FuelingPoint): number {
    if (point.distanceOffsetM != null && workoutDistanceM > 0) {
      return point.distanceOffsetM / workoutDistanceM;
    }
    if (point.timeOffsetSec != null && workoutDurationSec > 0) {
      return point.timeOffsetSec / workoutDurationSec;
    }
    return 0;
  }

  points.sort((a, b) => fractionOf(a) - fractionOf(b));

  const totals: FuelingTotals = { ...ZERO_TOTALS };
  const cumulative: (FuelingPoint & { runningTotals: FuelingTotals })[] = [];
  for (const point of points) {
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

  return { points, cumulative, totals, perHour, perMile };
}
