import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { formatDistance, formatDuration } from "@/lib/format";
import {
  buildCumulativeDistances,
  buildPaceCurve,
  resolveEventPlacement,
  timeAtDistance,
  type RoutePoint,
} from "@/lib/routeGeo";
import { computeFuelingSummary } from "@/lib/fuelingMath";
import {
  buildContainerLedger,
  computeContainerState,
  computeSolidInventoryState,
} from "@/lib/containerMath";
import { formatVolume } from "@/lib/format";
import { logEntryInclude } from "@/lib/consumptionRules";
import type { InventoryOption } from "@/components/LogEntryForm";
import type { NutritionMarker } from "@/components/RouteMap";
import LogEntryForm from "@/components/LogEntryForm";
import LogEntriesList from "@/components/LogEntriesList";
import ContainerInstancesSection from "@/components/ContainerInstancesSection";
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
    const source = entry.sourceInstance?.container.name;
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
        label: `Filled ${instance.container.name} with ${fill.quantity}× ${fill.item.name}`,
      });
      if (marker) nutritionMarkers.push(marker);
    }
  }

  // What's left in each container by the end, offered first when logging.
  const inventory = workout.containerInstances.flatMap((instance): InventoryOption[] => {
    const ledger = buildContainerLedger(instance.events, instance.logEntries);
    if (instance.container.carryMode === "LIQUID") {
      const remainingMl = computeContainerState(ledger).currentVolumeMl;
      return remainingMl > 0
        ? [{ kind: "LIQUID" as const, instanceId: instance.id, containerName: instance.container.name, remainingMl }]
        : [];
    }
    return computeSolidInventoryState(ledger)
      .perItem.filter((i) => i.remaining > 0)
      .map((i) => ({
        kind: "SOLID" as const,
        instanceId: instance.id,
        containerName: instance.container.name,
        itemId: i.itemId,
        itemName: i.name,
        remaining: i.remaining,
      }));
  });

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

        <div>
          <h2 className="text-lg font-medium mb-3">Fueling</h2>
          <div className="flex flex-col gap-3">
            <FuelingSummary totals={fueling.totals} perHour={fueling.perHour} perMile={fueling.perMile} />
            <FuelingTimeline
              continuous={fueling.continuous}
              discrete={fueling.discrete}
              totals={fueling.totals}
              workoutDurationSec={workout.durationSec}
              workoutDistanceM={workout.distanceM}
              paceCurve={paceCurve}
              markers={nutritionMarkers}
            />
          </div>
        </div>
      </WorkoutHoverProvider>

      {planDiffRows && (
        <div>
          <h2 className="text-lg font-medium mb-3">
            Planned vs actual ({workout.basedOnPlan!.name})
          </h2>
          <PlanDiff rows={planDiffRows} planName={workout.basedOnPlan!.name} />
        </div>
      )}

      <div className="grid gap-8 md:grid-cols-2">
        <div>
          <h2 className="text-lg font-medium mb-3">
            {isPlan ? "Add planned nutrition" : "Log nutrition"}
          </h2>
          <LogEntryForm
            workoutId={workout.id}
            workoutDurationSec={workout.durationSec}
            workoutDistanceM={workout.distanceM}
            paceCurve={paceCurve}
            items={items}
            inventory={inventory}
            kind={kind}
          />
        </div>

        <div>
          <h2 className="text-lg font-medium mb-3">
            {isPlan ? "Planned nutrition" : "Logged entries"}
          </h2>
          <LogEntriesList
            workoutId={workout.id}
            workoutDurationSec={workout.durationSec}
            workoutDistanceM={workout.distanceM}
            paceCurve={paceCurve}
            items={items}
            inventory={inventory}
            entries={workout.logEntries}
            kind={kind}
          />
        </div>
      </div>

      <div>
        <h2 className="text-lg font-medium mb-3">Containers</h2>
        <ContainerInstancesSection
          workoutId={workout.id}
          workoutDurationSec={workout.durationSec}
          workoutDistanceM={workout.distanceM}
          paceCurve={paceCurve}
          containerItems={containerItems}
          hydrationItems={hydrationItems}
          packableItems={packableItems}
          instances={workout.containerInstances}
        />
      </div>
    </div>
  );
}
