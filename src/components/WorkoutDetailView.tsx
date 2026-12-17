import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { containerLabel, formatDistance, formatDuration, formatVolume } from "@/lib/format";
import {
  buildCumulativeDistances,
  buildPaceCurve,
  resolveEventPlacement,
  timeAtDistance,
  type RoutePoint,
} from "@/lib/routeGeo";
import { computeFuelingSummary } from "@/lib/fuelingMath";
import { logEntryInclude } from "@/lib/consumptionRules";
import { containerContents, type PlanWarning } from "@/lib/nutritionView";
import type { NutritionMarker } from "@/components/RouteMap";
import NutritionSection from "@/components/NutritionSection";
import AidStationForm from "@/components/AidStationForm";
import AidStationsList from "@/components/AidStationsList";
import RouteMap from "@/components/RouteMapClient";
import ElevationProfile from "@/components/ElevationProfile";
import WorkoutNameEditor from "@/components/WorkoutNameEditor";
import FuelingSummary from "@/components/FuelingSummary";
import FuelingTimeline from "@/components/FuelingTimeline";
import PlanPicker from "@/components/PlanPicker";
import PlanDiff from "@/components/PlanDiff";
import { computePlanDiff, toDiffEntries } from "@/lib/planDiff";
import { WorkoutHoverProvider } from "@/components/WorkoutHoverContext";

export default async function WorkoutDetailView({
  id,
  kind,
}: {
  id: string;
  kind: "ACTIVITY" | "PLAN";
}) {
  const isPlan = kind === "PLAN";

  const [workout, items, plans] = await Promise.all([
    prisma.workout.findUnique({
      where: { id },
      include: {
        logEntries: {
          include: logEntryInclude,
          orderBy: { createdAt: "desc" },
        },
        containerInstances: {
          include: {
            container: true,
            events: { include: { item: true } }, // FILL events: what was packed/filled
            logEntries: { include: { item: true } }, // what was consumed from it
          },
          orderBy: { createdAt: "asc" },
        },
        aidStations: {
          orderBy: { distanceOffsetM: "asc" },
        },
        basedOnPlan: {
          select: {
            id: true,
            name: true,
            logEntries: { include: logEntryInclude },
          },
        },
      },
    }),
    prisma.nutritionItem.findMany({ orderBy: [{ category: "asc" }, { name: "asc" }] }),
    isPlan
      ? Promise.resolve([])
      : prisma.workout.findMany({
          where: { kind: "PLAN" },
          select: { id: true, name: true },
          orderBy: { name: "asc" },
        }),
  ]);

  if (!workout || workout.kind !== kind) notFound();

  const routePoints: RoutePoint[] = JSON.parse(workout.points);
  const points = routePoints.map((p) => ({ lat: p.lat, lon: p.lon }));
  const containerItems = items.filter((i) => i.category === "CONTAINER");
  const hydrationItems = items.filter((i) => i.category === "HYDRATION");
  const packableItems = items.filter((i) => i.category === "FOOD");

  const distances = buildCumulativeDistances(routePoints);
  const paceCurve = buildPaceCurve(routePoints, distances);
  const routeStartMs = routePoints[0]?.time
    ? new Date(routePoints[0].time).getTime()
    : workout.startedAt
    ? workout.startedAt.getTime()
    : null;
  const nutritionMarkers: NutritionMarker[] = [];

  function markerAt(
    id: string,
    offsets: { distanceOffsetM: number | null; timeOffsetSec: number | null },
    rest: Pick<NutritionMarker, "category" | "subtype" | "label">
  ): NutritionMarker | null {
    const placement = resolveEventPlacement(routePoints, distances, offsets);
    if (!placement) return null;
    const timeOffsetSec = paceCurve ? timeAtDistance(paceCurve, placement.distanceM) : null;
    return {
      id,
      lat: placement.lat,
      lon: placement.lon,
      distanceM: placement.distanceM,
      timeOffsetSec,
      clockTimeMs: timeOffsetSec != null && routeStartMs != null ? routeStartMs + timeOffsetSec * 1000 : null,
      ...rest,
    };
  }

  // Everything consumed, whether or not it came from a container.
  for (const entry of workout.logEntries) {
    const source = entry.sourceInstance ? containerLabel(entry.sourceInstance.container) : undefined;
    const marker = entry.item
      ? markerAt(`log-${entry.id}`, entry, {
          category: entry.item.category === "FOOD" ? "FOOD" : "HYDRATION",
          subtype: entry.item.subtype,
          label: `${entry.quantity !== 1 ? `${entry.quantity}× ` : ""}${entry.item.name}${source ? ` from ${source}` : ""}`,
        })
      : markerAt(`log-${entry.id}`, entry, {
          category: "HYDRATION",
          subtype: "other",
          label: `Drank ${formatVolume(entry.volumeMl ?? 0)} from ${source ?? "a container"}`,
        });
    if (marker) nutritionMarkers.push(marker);
  }

  // Refilling a bottle mid-route (e.g. at an aid station) is worth seeing on the map.
  for (const instance of workout.containerInstances) {
    if (instance.container.carryMode !== "LIQUID") continue;
    for (const fill of instance.events) {
      if (!fill.item) continue;
      const marker = markerAt(`fill-${fill.id}`, fill, {
        category: "HYDRATION",
        subtype: fill.item.subtype,
        label: `Filled ${containerLabel(instance.container)} with ${fill.quantity}× ${fill.item.name}`,
      });
      if (marker) nutritionMarkers.push(marker);
    }
  }

  // Points where a container runs short of what's planned from it. On plans
  // this is a warning to plan around; activities can't get here (the API
  // refuses overdrawing what was actually carried).
  const warnings: PlanWarning[] = workout.containerInstances.flatMap((instance) =>
    containerContents(instance).shortfalls.map((shortfall) => ({
      ...shortfall,
      name: shortfall.unit === "ml" ? containerLabel(instance.container) : shortfall.name,
      instanceId: instance.id,
      containerName: containerLabel(instance.container),
    }))
  );

  for (const aidStation of workout.aidStations) {
    const placement = resolveEventPlacement(routePoints, distances, {
      distanceOffsetM: aidStation.distanceOffsetM,
    });
    if (!placement) continue;
    const timeOffsetSec = paceCurve ? timeAtDistance(paceCurve, placement.distanceM) : null;
    nutritionMarkers.push({
      id: `aid-${aidStation.id}`,
      lat: placement.lat,
      lon: placement.lon,
      distanceM: placement.distanceM,
      timeOffsetSec,
      clockTimeMs: timeOffsetSec != null && routeStartMs != null ? routeStartMs + timeOffsetSec * 1000 : null,
      category: "AID_STATION",
      subtype: "aid_station",
      label: aidStation.name,
    });
  }

  const hasElevation = routePoints.some((p) => p.ele != null);
  const elevationSeries = hasElevation
    ? routePoints.map((p, i) => ({ distanceM: distances[i], ele: p.ele ?? 0 }))
    : [];

  const fueling = computeFuelingSummary(
    workout.logEntries,
    workout.containerInstances,
    workout.durationSec,
    workout.distanceM,
    paceCurve
  );

  const planDiffRows = workout.basedOnPlan
    ? computePlanDiff(toDiffEntries(workout.basedOnPlan.logEntries), toDiffEntries(workout.logEntries))
    : null;

  const aidStationsSection = (
    <div className="grid gap-8 md:grid-cols-2">
      <div>
        <h2 className="text-lg font-medium mb-3">Add aid station</h2>
        <AidStationForm workoutId={workout.id} workoutDistanceM={workout.distanceM} />
      </div>

      <div>
        <h2 className="text-lg font-medium mb-3">Aid stations</h2>
        <AidStationsList
          workoutId={workout.id}
          workoutDistanceM={workout.distanceM}
          aidStations={workout.aidStations}
        />
      </div>
    </div>
  );

  return (
    <div className="flex flex-col gap-6">
      <div>
        <WorkoutNameEditor workoutId={workout.id} name={workout.name} />
        <p className="text-sm text-black/60 dark:text-white/60">
          {formatDistance(workout.distanceM)} · {formatDuration(workout.durationSec)} ·{" "}
          {(workout.startedAt ?? workout.uploadedAt).toLocaleDateString()}
        </p>
        {!isPlan && (
          <div className="mt-2">
            <PlanPicker
              workoutId={workout.id}
              currentPlanId={workout.basedOnPlan?.id ?? null}
              currentPlanName={workout.basedOnPlan?.name ?? null}
              plans={plans}
            />
          </div>
        )}
      </div>

      <WorkoutHoverProvider>
        <RouteMap points={points} markers={nutritionMarkers} distances={distances} />

        <ElevationProfile series={elevationSeries} markers={nutritionMarkers} paceCurve={paceCurve} />

        {isPlan ? (
          aidStationsSection
        ) : (
          // Aid stations are mostly a planning tool; on an activity they're
          // tucked away (e.g. ones imported from a linked plan).
          <details className="group">
            <summary className="cursor-pointer text-lg font-medium select-none">
              Aid stations ({workout.aidStations.length})
            </summary>
            <div className="mt-3">{aidStationsSection}</div>
          </details>
        )}

        <NutritionSection
          workoutId={workout.id}
          kind={kind}
          route={{
            workoutDurationSec: workout.durationSec,
            workoutDistanceM: workout.distanceM,
            paceCurve,
          }}
          items={items}
          containerItems={containerItems}
          hydrationItems={hydrationItems}
          packableItems={packableItems}
          instances={workout.containerInstances}
          entries={workout.logEntries}
          warnings={warnings}
          // NutritionSection places these next to its own elements, and elements
          // passed from a server component into a client one aren't treated as
          // static JSX there, so React needs keys on them (and their children).
          fueling={
            <div key="fueling" className="flex flex-col gap-3">
              <FuelingSummary
                key="summary"
                totals={fueling.totals}
                perHour={fueling.perHour}
                perMile={fueling.perMile}
              />
              <FuelingTimeline
                key="chart"
                continuous={fueling.continuous}
                discrete={fueling.discrete}
                totals={fueling.totals}
                workoutDurationSec={workout.durationSec}
                workoutDistanceM={workout.distanceM}
                paceCurve={paceCurve}
                markers={nutritionMarkers}
              />
            </div>
          }
          planDiff={
            planDiffRows && (
              <div key="plan-diff">
                <h2 key="title" className="text-lg font-medium mb-3">
                  Planned vs actual ({workout.basedOnPlan!.name})
                </h2>
                <PlanDiff key="table" rows={planDiffRows} planName={workout.basedOnPlan!.name} />
              </div>
            )
          }
        />
      </WorkoutHoverProvider>
    </div>
  );
}
