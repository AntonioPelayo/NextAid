import { buildContainerLedger, computeContainerState, type ContainerFillInput } from "@/lib/containerMath";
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
export type FuelingStreamPoint = {
  id: string;
  timeOffsetSec: number;
  distanceOffsetM: number;
  runningTotals: FuelingTotals; // cumulative within this stream only
};

type RawFuelingPoint = {
  id: string;
  timeOffsetSec: number | null;
  distanceOffsetM: number | null;
} & FuelingTotals;

export type FuelingSummaryResult = {
  totals: FuelingTotals;
  perHour: FuelingTotals;
  perMile: FuelingTotals;
  // Liquid intake (hydration entries, sips from containers) — sipping is
  // gradual, so this is meant to be rendered as a smooth ramp between
  // fill/drink points rather than instant jumps.
  continuous: FuelingStreamPoint[];
  // Food intake (food entries, sourced or not) — eating happens at a moment
  // in time, so this is meant to be rendered as instant steps.
  discrete: FuelingStreamPoint[];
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

// The single consumption record. `item` is null only for a sip from a LIQUID
// source container, whose nutrition comes from that container's mix.
export type FuelingLogEntry = {
  id: string;
  itemId: string | null;
  item: LogEntryItem | null;
  sourceInstanceId: string | null;
  quantity: number;
  volumeMl: number | null;
  timeOffsetSec: number | null;
  distanceOffsetM: number | null;
  createdAt: string | Date;
};

export type FuelingContainerInstance = {
  id: string;
  container: { carryMode: "LIQUID" | "SOLID" | null };
  events: ContainerFillInput[]; // FILL events only
};

const ZERO_TOTALS: FuelingTotals = { calories: 0, carbsG: 0, sodiumMg: 0, caffeineMg: 0, waterMl: 0 };

function waterMlFromItemEntry(item: LogEntryItem, quantity: number): number {
  if (item.category !== "HYDRATION") return 0;
  if (item.servingUnit?.toLowerCase() !== "ml" || item.servingSize == null) return 0;
  return item.servingSize * quantity;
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
  const continuousRaw: RawFuelingPoint[] = [];
  const discreteRaw: RawFuelingPoint[] = [];

  // Sips from a LIQUID container get their nutrition from the mix in it at
  // that moment (fills blended by volume), so compute each liquid
  // container's ledger once and look sips up by log entry id.
  const sipNutrition = new Map<string, ReturnType<typeof computeContainerState>["drinkConsumption"][number]>();
  for (const instance of containerInstances) {
    if (instance.container.carryMode !== "LIQUID") continue;

    // FILL events don't themselves consume anything, but they anchor where
    // gradual sipping can start from. Without them, a smooth ramp would
    // wrongly assume drinking began at the workout start (or whatever
    // unrelated event happened to precede it) instead of when the bottle
    // was actually filled.
    for (const fill of instance.events) {
      continuousRaw.push({
        id: `fill-${fill.id}`,
        timeOffsetSec: fill.timeOffsetSec,
        distanceOffsetM: fill.distanceOffsetM,
        ...ZERO_TOTALS,
      });
    }

    const sips = logEntries.filter((e) => e.sourceInstanceId === instance.id && e.item == null);
    const state = computeContainerState(buildContainerLedger(instance.events, sips));
    for (const sip of state.drinkConsumption) sipNutrition.set(sip.eventId, sip);
  }

  for (const entry of logEntries) {
    const base = {
      id: `log-${entry.id}`,
      timeOffsetSec: entry.timeOffsetSec,
      distanceOffsetM: entry.distanceOffsetM,
    };

    if (entry.item == null) {
      const sip = sipNutrition.get(entry.id);
      if (!sip) continue; // source container gone or not LIQUID: nothing to attribute
      continuousRaw.push({
        ...base,
        calories: sip.calories,
        carbsG: sip.carbsG,
        sodiumMg: sip.sodiumMg,
        caffeineMg: sip.caffeineMg,
        waterMl: sip.volumeMl,
      });
      continue;
    }

    const item = entry.item;
    if (item.category === "CONTAINER") continue;
    const point: RawFuelingPoint = {
      ...base,
      calories: (item.calories ?? 0) * entry.quantity,
      carbsG: (item.carbsG ?? 0) * entry.quantity,
      sodiumMg: (item.sodiumMg ?? 0) * entry.quantity,
      caffeineMg: (item.caffeineMg ?? 0) * entry.quantity,
      waterMl: waterMlFromItemEntry(item, entry.quantity),
    };
    (item.category === "HYDRATION" ? continuousRaw : discreteRaw).push(point);
  }

  // Resolve whichever offset is missing from the route's real pace curve
  // (GPS elapsed-time-vs-distance), not an average-pace ratio, so a point
  // logged only by time lands at the distance actually reached at that point
  // in the activity — and vice versa — even where pace varied (hills, aid
  // stations, fatigue). Average pace is only a fallback for routes with no
  // GPS timestamps to build a curve from.
  function resolveOffsets(
    point: RawFuelingPoint
  ): { id: string; timeOffsetSec: number; distanceOffsetM: number } & FuelingTotals {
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

  function buildStream(raw: RawFuelingPoint[]): FuelingStreamPoint[] {
    const resolved = raw.map(resolveOffsets);
    resolved.sort((a, b) => a.distanceOffsetM - b.distanceOffsetM);

    const totals: FuelingTotals = { ...ZERO_TOTALS };
    const out: FuelingStreamPoint[] = [];
    for (const point of resolved) {
      addInto(totals, point);
      out.push({
        id: point.id,
        timeOffsetSec: point.timeOffsetSec,
        distanceOffsetM: point.distanceOffsetM,
        runningTotals: { ...totals },
      });
    }
    return out;
  }

  const continuous = buildStream(continuousRaw);
  const discrete = buildStream(discreteRaw);

  const totals: FuelingTotals = { ...ZERO_TOTALS };
  if (continuous.length > 0) addInto(totals, continuous[continuous.length - 1].runningTotals);
  if (discrete.length > 0) addInto(totals, discrete[discrete.length - 1].runningTotals);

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

  return { totals, perHour, perMile, continuous, discrete };
}
