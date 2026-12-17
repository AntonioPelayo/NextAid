import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/session";
import { formatElevation, formatMiles } from "@/lib/format";
import { containerContents } from "@/lib/nutritionView";
import { backfillWorkoutPreviews, parsePreview } from "@/lib/workoutPreview";
import { cardClass } from "@/components/ui/Card";
import ElevationSparkline from "@/components/ElevationSparkline";
import WorkoutUploader from "@/components/WorkoutUploader";
import DeleteWorkoutButton from "@/components/DeleteWorkoutButton";

export const dynamic = "force-dynamic";

const dateFormat = new Intl.DateTimeFormat("en-US", {
  weekday: "short",
  month: "short",
  day: "numeric",
  year: "numeric",
});
const DAY_MS = 24 * 60 * 60 * 1000;

function startOfToday(): Date {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d;
}

function countdown(raceDay: Date, today: Date): string {
  const race = new Date(raceDay);
  race.setHours(0, 0, 0, 0);
  const days = Math.round((race.getTime() - today.getTime()) / DAY_MS);
  if (days === 0) return "Race day";
  if (days === 1) return "Tomorrow";
  return `in ${days} days`;
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

function loadPlans(userId: string) {
  return prisma.workout.findMany({
    where: { kind: "PLAN", userId },
    orderBy: { uploadedAt: "desc" },
    select: {
      id: true,
      name: true,
      distanceM: true,
      plannedStartAt: true,
      previewRoute: true,
      previewElevation: true,
      elevationGainM: true,
      aidStations: { select: { distanceOffsetM: true } },
      _count: { select: { logEntries: true, derivedWorkouts: true } },
      // For shortfall warnings (a container runs out before what's planned from it).
      containerInstances: {
        include: {
          container: true,
          events: { include: { item: true } },
          logEntries: { include: { item: true } },
        },
      },
    },
  });
}
type PlanRow = Awaited<ReturnType<typeof loadPlans>>[number];

function PlanCard({ plan, today, isUpcoming }: { plan: PlanRow; today: Date; isUpcoming: boolean }) {
  const preview = parsePreview(plan);
  const shortfalls = plan.containerInstances.reduce(
    (n, instance) => n + containerContents(instance).shortfalls.length,
    0
  );
  const started = plan._count.logEntries > 0 || plan.containerInstances.length > 0;
  const aidFractions =
    plan.distanceM > 0
      ? plan.aidStations
          .filter((a) => a.distanceOffsetM != null)
          .map((a) => Math.min(1, Math.max(0, a.distanceOffsetM! / plan.distanceM)))
      : [];

  return (
    <div className={`${cardClass} group relative flex flex-col gap-3 p-5 transition-shadow hover:shadow-md`}>
      <div className="flex items-start justify-between gap-3">
        <h2 className="text-lg font-semibold leading-snug">
          {/* The title link covers the whole card; the delete button sits above it. */}
          <Link href={`/plans/${plan.id}`} className="after:absolute after:inset-0 after:rounded-xl">
            {plan.name}
          </Link>
        </h2>
        {isUpcoming && (
          <span className="shrink-0 rounded-full bg-forest-100 px-2.5 py-0.5 text-sm text-forest-800">
            {countdown(plan.plannedStartAt!, today)}
          </span>
        )}
      </div>

      <ElevationSparkline elevation={preview.elevation} aidStationFractions={aidFractions} className="h-20" />

      <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm tabular-nums">
        {plan.plannedStartAt && <span>{dateFormat.format(plan.plannedStartAt)}</span>}
        <span>{formatMiles(plan.distanceM)}</span>
        {preview.elevationGainM != null && <span>{formatElevation(preview.elevationGainM)}</span>}
        <span className="font-semibold text-[#1f7a6f]">{plan.aidStations.length} aid</span>
        {plan._count.derivedWorkouts > 0 && (
          <span className="text-black/60">
            {plan._count.derivedWorkouts} {plan._count.derivedWorkouts === 1 ? "activity" : "activities"}
          </span>
        )}
      </div>

      <div className="flex items-center justify-between gap-3 text-sm">
        {shortfalls > 0 ? (
          <span className="text-red-700">{plural(shortfalls, "shortfall")} to fix</span>
        ) : started ? (
          <span className="text-black/60">{plural(plan._count.logEntries, "planned event")}</span>
        ) : (
          <span className="text-black/60">Fueling not started</span>
        )}
        <div className="relative z-10 opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100">
          <DeleteWorkoutButton id={plan.id} name={plan.name} />
        </div>
      </div>
    </div>
  );
}

export default async function PlansPage() {
  const user = await requireUser("/plans");
  await backfillWorkoutPreviews();
  const plans = await loadPlans(user.id);

  const today = startOfToday();
  const upcoming = plans
    .filter((p) => p.plannedStartAt && p.plannedStartAt >= today)
    .sort((a, b) => a.plannedStartAt!.getTime() - b.plannedStartAt!.getTime());
  const others = plans.filter((p) => !upcoming.includes(p));

  return (
    <div className="flex flex-col gap-8">
      <h1 className="text-3xl font-semibold tracking-tight">Plans</h1>

      {upcoming.length > 0 && (
        <section className="flex flex-col gap-3">
          <h2 className="font-semibold text-black/60">Upcoming</h2>
          <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
            {upcoming.map((plan) => (
              <PlanCard key={plan.id} plan={plan} today={today} isUpcoming />
            ))}
          </div>
        </section>
      )}

      <section className="flex flex-col gap-3">
        {upcoming.length > 0 && <h2 className="font-semibold text-black/60">No date / past</h2>}
        <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
          {others.map((plan) => (
            <PlanCard key={plan.id} plan={plan} today={today} isUpcoming={false} />
          ))}
          <WorkoutUploader
            kind="PLAN"
            title="Plan your next race"
            hint="Drop the course .gpx here or click to browse, then add aid stations and a race date."
            className="flex min-h-48 flex-1 flex-col items-center justify-center"
          />
        </div>
      </section>
    </div>
  );
}
