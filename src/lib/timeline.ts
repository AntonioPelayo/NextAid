import { buildContainerLedger, sortLedger } from "@/lib/containerMath";
import { SAME_STOP_M } from "@/lib/inventory";
import {
  momentAt,
  routeDistance,
  type AidStationLite,
  type EntryView,
  type InstanceView,
  type NoteView,
  type RouteContext,
} from "@/lib/nutritionView";
import { longestStop } from "@/lib/routeGeo";

// Turns what was logged into the rows of the timeline: drinks and food,
// mid-route refills, notes, and the aid stations they happened at.

export type FillView = InstanceView["events"][number];

type Positioned = {
  /** Infinity when it was logged without a spot. */
  distanceM: number;
  timeSec: number | null;
  createdAt: number;
};

export type TimelineEvent = Positioned &
  (
    | { type: "entry"; id: string; entry: EntryView; finishedBottle: boolean }
    | { type: "refill"; id: string; instance: InstanceView; fills: FillView[] }
    | { type: "note"; id: string; note: NoteView }
  );

export type TimelineStation = {
  type: "station";
  id: string;
  name: string;
  distanceM: number;
  timeSec: number | null;
  /** How long the GPS track stayed put here, if it did. */
  stopSec: number | null;
  events: TimelineEvent[];
};

export type TimelineRow = TimelineEvent | TimelineStation;

/** Events this close to an aid station (0.1 mi) happened at it. */
export const AT_STATION_M = 161;

/** Drinks that left the bottle empty. */
function finishingDrinks(instance: InstanceView): Set<string> {
  const finished = new Set<string>();
  let leftMl = 0;
  for (const e of sortLedger(buildContainerLedger(instance.events, instance.logEntries))) {
    if (e.type === "FILL") leftMl += e.volumeMl ?? 0;
    else {
      leftMl = Math.max(0, leftMl - (e.volumeMl ?? 0));
      if (leftMl < 0.5) finished.add(e.id);
    }
  }
  return finished;
}

/**
 * What was added to a container mid-route. Fills at one stop are one refill
 * (half electrolyte, half drink mix); packing at the start isn't an event.
 */
function refillsOf(instance: InstanceView, route: RouteContext): FillView[][] {
  const groups: FillView[][] = [];
  const drinksAt = instance.logEntries.map((e) => routeDistance(e, route));
  const fills = instance.events
    .map((fill) => ({ fill, at: routeDistance(fill, route) }))
    .filter(({ at }) => at > 0 && Number.isFinite(at))
    .sort((a, b) => a.at - b.at);
  let previousAt = -Infinity;
  for (const { fill, at } of fills) {
    const sameStop = at - previousAt <= SAME_STOP_M && !drinksAt.some((d) => d > previousAt && d < at);
    if (sameStop) groups[groups.length - 1].push(fill);
    else groups.push([fill]);
    previousAt = at;
  }
  return groups;
}

function positionOf(
  offsets: { distanceOffsetM: number | null; timeOffsetSec: number | null; createdAt: string | Date },
  route: RouteContext
): Positioned {
  const distanceM = routeDistance(offsets, route);
  const known = route.workoutDurationSec > 0 ? offsets.timeOffsetSec : null;
  return {
    distanceM,
    timeSec: known ?? (Number.isFinite(distanceM) ? momentAt(route, distanceM).timeSec : null),
    createdAt: new Date(offsets.createdAt).getTime(),
  };
}

export function timelineEvents(
  entries: EntryView[],
  instances: InstanceView[],
  notes: NoteView[],
  route: RouteContext
): TimelineEvent[] {
  const finished = new Set(
    instances.filter((i) => i.container.carryMode === "LIQUID").flatMap((i) => [...finishingDrinks(i)])
  );
  const events: TimelineEvent[] = [
    ...entries.map((entry) => ({
      type: "entry" as const,
      id: entry.id,
      entry,
      finishedBottle: finished.has(entry.id),
      ...positionOf(entry, route),
    })),
    ...instances.flatMap((instance) =>
      refillsOf(instance, route).map((fills) => ({
        type: "refill" as const,
        id: fills[0].id,
        instance,
        fills,
        ...positionOf(fills[0], route),
      }))
    ),
    ...notes.map((note) => ({ type: "note" as const, id: note.id, note, ...positionOf(note, route) })),
  ];
  return events.sort((a, b) =>
    a.distanceM === b.distanceM ? a.createdAt - b.createdAt : a.distanceM - b.distanceM
  );
}

/** Rows in route order, with events at an aid station grouped under it. */
export function timelineRows(
  events: TimelineEvent[],
  aidStations: AidStationLite[],
  route: RouteContext
): TimelineRow[] {
  const stations: TimelineStation[] = aidStations.map((a) => ({
    type: "station",
    id: a.id,
    name: a.name,
    distanceM: a.distanceOffsetM,
    timeSec: momentAt(route, a.distanceOffsetM).timeSec,
    stopSec:
      (route.paceCurve &&
        longestStop(route.paceCurve, a.distanceOffsetM - AT_STATION_M, a.distanceOffsetM + AT_STATION_M)
          ?.durationSec) ??
      null,
    events: [],
  }));

  const loose: TimelineEvent[] = [];
  for (const event of events) {
    let nearest: TimelineStation | null = null;
    for (const s of stations) {
      const away = Math.abs(s.distanceM - event.distanceM);
      if (away <= AT_STATION_M && (!nearest || away < Math.abs(nearest.distanceM - event.distanceM))) nearest = s;
    }
    if (nearest) nearest.events.push(event);
    else loose.push(event);
  }
  return [...stations, ...loose].sort((a, b) =>
    a.distanceM === b.distanceM ? 0 : a.distanceM - b.distanceM
  );
}
