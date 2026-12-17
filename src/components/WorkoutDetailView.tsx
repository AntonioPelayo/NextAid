import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/session";
import { Link2 } from "lucide-react";
import Link from "next/link";
import { containerLabel, formatVolume } from "@/lib/format";
import { elevationGainM } from "@/lib/elevation";
import {
  buildCumulativeDistances,
  buildPaceCurve,
  resolveEventPlacement,
  timeAtDistance,
  type RoutePoint,
} from "@/lib/routeGeo";
import { computeFuelingSummary } from "@/lib/fuelingMath";
import { logEntryInclude } from "@/lib/consumptionRules";
import { sipNutrition } from "@/lib/inventory";
import { containerContents, routeDistance, type PlanWarning } from "@/lib/nutritionView";
import { timelineEvents } from "@/lib/timeline";
import type { NutritionMarker } from "@/components/RouteMap";
import NutritionSection from "@/components/NutritionSection";
import AidStationForm from "@/components/AidStationForm";
import AidStationsList from "@/components/AidStationsList";
import RouteMap from "@/components/RouteMapClient";
import ElevationProfile from "@/components/ElevationProfile";
import FuelingSummary from "@/components/FuelingSummary";
import FuelingTimeline from "@/components/FuelingTimeline";
import PlanDiff from "@/components/PlanDiff";
import { computePlanDiff, toDiffEntries } from "@/lib/planDiff";
import { WorkoutHoverProvider } from "@/components/WorkoutHoverContext";
import NutritionTimeline from "@/components/NutritionTimeline";
import CarryingStrip from "@/components/CarryingStrip";
import WorkoutHeader from "@/components/WorkoutHeader";
import Card, { cardClass } from "@/components/ui/Card";
import { modeHref, type ActivityMode } from "@/components/ModeToggle";

export default async function WorkoutDetailView({
  id,
  kind,
  mode = "review",
}: {
  id: string;
  kind: "ACTIVITY" | "PLAN";
  /** Activities only: Review (read-only) or Log & edit. Plans are always editable. */
  mode?: ActivityMode;
}) {
  const isPlan = kind === "PLAN";
  const user = await requireUser(`/${isPlan ? "plans" : "workouts"}/${id}`);

  const [workout, items, plans] = await Promise.all([
    prisma.workout.findUnique({
      where: { id, userId: user.id },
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
        notes: true,
        aidStations: {
          orderBy: { distanceOffsetM: "asc" },
        },
        basedOnPlan: {
          select: {
            id: true,
            name: true,
            logEntries: { include: logEntryInclude },
            containerInstances: {
              include: {
                container: true,
                events: { include: { item: true } },
                logEntries: { include: { item: true } },
              },
            },
          },
        },
      },
    }),
    prisma.nutritionItem.findMany({ where: { userId: user.id }, orderBy: [{ category: "asc" }, { name: "asc" }] }),
    isPlan
      ? Promise.resolve([])
      : prisma.workout.findMany({
          where: { kind: "PLAN", userId: user.id },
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
  const route = {
    workoutDurationSec: workout.durationSec,
    workoutDistanceM: workout.distanceM,
    paceCurve,
    startMs: isPlan ? workout.plannedStartAt?.getTime() ?? null : routeStartMs,
  };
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
          subtype: "water",
          label: `Drank ${formatVolume(entry.volumeMl ?? 0)} from ${source ?? "a container"}`,
        });
    if (marker) nutritionMarkers.push(marker);
  }

  // Refilling a bottle mid-route (e.g. at an aid station) is worth seeing on the map.
  for (const instance of workout.containerInstances) {
    if (instance.container.carryMode !== "LIQUID") continue;
    for (const fill of instance.events) {
      if (!fill.item || !(routeDistance(fill, route) > 0)) continue; // filled before setting off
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

  const plan = workout.basedOnPlan;
  const planDiffRows = plan
    ? computePlanDiff(
        toDiffEntries(plan.logEntries, sipNutrition(plan.containerInstances)),
        toDiffEntries(workout.logEntries, sipNutrition(workout.containerInstances)),
        paceCurve
      )
    : null;
  // The plan's totals over this run's duration: "60 g/hr" at the pace actually run.
  const planned =
    plan && plan.logEntries.length > 0
      ? computeFuelingSummary(
          plan.logEntries,
          plan.containerInstances,
          workout.durationSec,
          workout.distanceM,
          paceCurve
        )
      : null;

  const aidStations = workout.aidStations.map(({ id, name, distanceOffsetM }) => ({ id, name, distanceOffsetM }));
  const eventCount = timelineEvents(workout.logEntries, workout.containerInstances, workout.notes, route).length;
  const editing = isPlan || mode === "edit";
  const editHref = modeHref(`/workouts/${workout.id}`, "edit");

  const routeViews = (
    <>
      <RouteMap points={points} markers={nutritionMarkers} distances={distances} heightClass="h-[460px]" />
      <ElevationProfile series={elevationSeries} markers={nutritionMarkers} paceCurve={paceCurve} />
    </>
  );

  const fuelingCards = (
    <FuelingSummary
      totals={fueling.totals}
      perHour={fueling.perHour}
      perMile={fueling.perMile}
      hasDuration={workout.durationSec > 0}
      planned={planned}
    />
  );

  const aidStationsSection = (
    <div className="grid gap-8 md:grid-cols-2">
      <div>
        <h3 className="mb-3 text-sm font-medium text-black/70">Add aid station</h3>
        <AidStationForm workoutId={workout.id} workoutDistanceM={workout.distanceM} />
      </div>

      <div>
        <h3 className="mb-3 text-sm font-medium text-black/70">Aid stations</h3>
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
      <WorkoutHeader
        workout={workout}
        kind={kind}
        mode={mode}
        elevationGainM={elevationGainM(routePoints, distances)}
        plans={plans}
      />

      <WorkoutHoverProvider clickMovesPin={editing}>
        {editing ? (
          <>
            <NutritionSection
              workoutId={workout.id}
              kind={kind}
              route={route}
              items={items}
              containerItems={containerItems}
              hydrationItems={hydrationItems}
              packableItems={packableItems}
              instances={workout.containerInstances}
              entries={workout.logEntries}
              notes={workout.notes}
              warnings={warnings}
              aidStations={aidStations}
              // Elements passed from a server component into a client one
              // aren't treated as static JSX there, so React needs keys.
              routeViews={<div key="route" className="contents">{routeViews}</div>}
              fueling={<div key="fueling">{fuelingCards}</div>}
            />

            {isPlan ? (
              <Card title="Aid stations">{aidStationsSection}</Card>
            ) : (
              // Aid stations are mostly a planning tool; on an activity they're
              // tucked away (e.g. ones imported from a linked plan).
              <details className={`group ${cardClass} px-4 py-3`}>
                <summary className="cursor-pointer select-none font-semibold">
                  Aid stations ({workout.aidStations.length})
                </summary>
                <div className="mt-4">{aidStationsSection}</div>
              </details>
            )}
          </>
        ) : (
          <>
            {!workout.basedOnPlan && (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-dashed border-black/20 px-5 py-4">
                <p className="flex items-center gap-3 text-sm text-black/70">
                  <Link2 size={18} className="shrink-0 text-forest-700" aria-hidden />
                  <span>
                    <span className="font-semibold text-black">No plan linked.</span> Showing what you actually
                    took in. Link a plan to compare planned vs actual.
                  </span>
                </p>
                <Link
                  href={editHref}
                  scroll={false}
                  className="rounded-md bg-forest-700 px-4 py-2 text-sm font-medium text-white hover:bg-forest-800"
                >
                  Link a plan
                </Link>
              </div>
            )}

            <div className="grid gap-6 lg:grid-cols-3">
              <div className="flex min-w-0 flex-col gap-4 lg:col-span-2">{routeViews}</div>

              {/* Same height as the map column on wide screens; the list scrolls. */}
              <div className="relative min-h-80">
                <Card
                  className="flex flex-col lg:absolute lg:inset-0"
                  title="Timeline"
                  meta={
                    eventCount > 0 ? `· ${eventCount} ${eventCount === 1 ? "event" : "events"}` : undefined
                  }
                  bodyClassName="min-h-0 flex-1 overflow-y-auto"
                >
                  <NutritionTimeline
                    workoutId={workout.id}
                    kind={kind}
                    route={route}
                    items={items}
                    instances={workout.containerInstances}
                    entries={workout.logEntries}
                    notes={workout.notes}
                    aidStations={aidStations}
                    shortEntryIds={new Set(warnings.map((w) => w.eventId))}
                    readOnly
                    emptyState={
                      <div className="flex flex-col items-center gap-3 px-6 py-12 text-center">
                        <p className="font-semibold">Nothing logged for this run yet</p>
                        <p className="text-sm text-black/60">
                          Pick a spot on the map or profile, then say what happened. Rough is fine; most
                          people log from memory.
                        </p>
                        <Link
                          href={editHref}
                          scroll={false}
                          className="rounded-md bg-forest-700 px-4 py-2 text-sm font-medium text-white hover:bg-forest-800"
                        >
                          Start logging
                        </Link>
                      </div>
                    }
                  />
                </Card>
              </div>
            </div>

            {fuelingCards}

            {planDiffRows && (
              <Card title="Planned vs. actual" meta={`· ${workout.basedOnPlan!.name}`}>
                <PlanDiff rows={planDiffRows} planName={workout.basedOnPlan!.name} startMs={routeStartMs} />
              </Card>
            )}

            <FuelingTimeline
              continuous={fueling.continuous}
              discrete={fueling.discrete}
              totals={fueling.totals}
              workoutDurationSec={workout.durationSec}
              workoutDistanceM={workout.distanceM}
              paceCurve={paceCurve}
              markers={nutritionMarkers}
            />

            <Card title="Carrying">
              <CarryingStrip
                workoutId={workout.id}
                route={route}
                containerItems={containerItems}
                hydrationItems={hydrationItems}
                packableItems={packableItems}
                instances={workout.containerInstances}
                warnings={warnings}
                readOnly
              />
            </Card>
          </>
        )}
      </WorkoutHoverProvider>
    </div>
  );
}
