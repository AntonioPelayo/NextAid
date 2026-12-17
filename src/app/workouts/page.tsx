import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/session";
import { logEntryInclude } from "@/lib/consumptionRules";
import { computeFuelingSummary } from "@/lib/fuelingMath";
import { formatClock, formatElevation, formatMiles } from "@/lib/format";
import { backfillWorkoutPreviews, parsePreview } from "@/lib/workoutPreview";
import WorkoutUploader from "@/components/WorkoutUploader";
import ActivityRow, { type ActivityRowData } from "@/components/ActivityRow";

export const dynamic = "force-dynamic";

type Filter = "all" | "plan" | "unlogged";
const FILTERS: { key: Filter; label: string }[] = [
  { key: "all", label: "All" },
  { key: "plan", label: "With plan" },
  { key: "unlogged", label: "Not logged" },
];

const dateFormat = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric" });

export default async function WorkoutsPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const user = await requireUser("/workouts");
  const { filter: filterParam } = await searchParams;
  const filter: Filter = filterParam === "plan" || filterParam === "unlogged" ? filterParam : "all";

  await backfillWorkoutPreviews();
  const workouts = await prisma.workout.findMany({
    where: { kind: "ACTIVITY", userId: user.id },
    orderBy: [{ startedAt: "desc" }, { uploadedAt: "desc" }],
    select: {
      id: true,
      name: true,
      distanceM: true,
      durationSec: true,
      startedAt: true,
      uploadedAt: true,
      previewRoute: true,
      previewElevation: true,
      elevationGainM: true,
      basedOnPlan: { select: { id: true, name: true } },
      // What's needed for the carbs/hr badge: everything consumed, plus the
      // containers whose mix gives sips their nutrition.
      logEntries: { include: logEntryInclude },
      containerInstances: {
        include: {
          container: true,
          events: { include: { item: true } },
          logEntries: { include: { item: true } },
        },
      },
    },
  });

  const rows = workouts.map((w) => {
    const logged = w.logEntries.length > 0;
    const fueling = logged
      ? computeFuelingSummary(w.logEntries, w.containerInstances, w.durationSec, w.distanceM, null)
      : null;
    const preview = parsePreview(w);
    const row: ActivityRowData = {
      id: w.id,
      name: w.name,
      route: preview.route,
      date: dateFormat.format(w.startedAt ?? w.uploadedAt),
      distance: formatMiles(w.distanceM),
      time: w.durationSec > 0 ? formatClock(w.durationSec) : "—",
      gain: preview.elevationGainM != null ? formatElevation(preview.elevationGainM) : "—",
      fueling: !logged
        ? null
        : !fueling || w.durationSec <= 0
        ? { kind: "logged", label: "Logged" }
        : fueling.perHour.carbsG >= 0.5 || fueling.perHour.waterMl < 0.5
        ? { kind: "carbs", label: `${Math.round(fueling.perHour.carbsG)} g/hr` }
        : // Water-only runs would read "0 g/hr", as if nothing was taken in.
          { kind: "water", label: `${Math.round(fueling.perHour.waterMl)} ml/hr` },
      plan: w.basedOnPlan,
    };
    return { row, logged, hasPlan: w.basedOnPlan != null };
  });

  const counts: Record<Filter, number> = {
    all: rows.length,
    plan: rows.filter((r) => r.hasPlan).length,
    unlogged: rows.filter((r) => !r.logged).length,
  };
  const visible = rows.filter((r) =>
    filter === "plan" ? r.hasPlan : filter === "unlogged" ? !r.logged : true
  );

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
        <h1 className="text-3xl font-semibold tracking-tight">Activities</h1>
        <nav aria-label="Filter activities" className="flex flex-wrap gap-2">
          {FILTERS.map((f) => {
            const active = f.key === filter;
            return (
              <Link
                key={f.key}
                href={f.key === "all" ? "/workouts" : `/workouts?filter=${f.key}`}
                aria-current={active ? "page" : undefined}
                className={`rounded-full border px-3.5 py-1 text-sm transition-colors ${
                  active
                    ? "border-forest-900 bg-forest-900 text-white"
                    : "border-black/15 bg-white text-black/70 hover:border-black/30"
                }`}
              >
                {f.label} · {counts[f.key]}
              </Link>
            );
          })}
        </nav>
      </div>

      <WorkoutUploader />

      {visible.length === 0 ? (
        <p className="text-sm text-black/50">
          {rows.length === 0 ? "No activities yet. Upload a .gpx above to get started." : "No activities match this filter."}
        </p>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-black/10 bg-white">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-black/[0.02] text-left text-xs font-medium text-black/55">
                <th className="px-3 py-2.5 pl-4 font-medium">Run</th>
                <th className="px-3 py-2.5 font-medium">Date</th>
                <th className="px-3 py-2.5 text-right font-medium">Distance</th>
                <th className="px-3 py-2.5 text-right font-medium">Time</th>
                <th className="px-3 py-2.5 text-right font-medium">Gain</th>
                <th className="px-3 py-2.5 font-medium">Fueling</th>
                <th className="px-3 py-2.5 font-medium">Plan</th>
                <th className="px-3 py-2.5">
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {visible.map(({ row }) => (
                <ActivityRow key={row.id} activity={row} />
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="text-xs text-black/50">
        Fueling = carbs per hour actually taken in (water per hour when only drinks were logged).
      </p>
    </div>
  );
}
