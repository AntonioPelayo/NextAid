import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { formatClock, formatElevation, formatMiles } from "@/lib/format";
import WorkoutNameEditor from "@/components/WorkoutNameEditor";
import PlanPicker from "@/components/PlanPicker";
import ModeToggle, { type ActivityMode } from "@/components/ModeToggle";
import PlanStartEditor from "@/components/PlanStartEditor";

const dateFormat = new Intl.DateTimeFormat("en-US", {
  weekday: "short",
  month: "short",
  day: "numeric",
  year: "numeric",
});
const timeFormat = new Intl.DateTimeFormat("en-US", { hour: "numeric", minute: "2-digit" });

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-sm text-black/60">{label}</dt>
      <dd className="text-2xl font-semibold tabular-nums tracking-tight sm:text-3xl">{value}</dd>
    </div>
  );
}

export default function WorkoutHeader({
  workout,
  kind,
  mode,
  elevationGainM,
  plans,
}: {
  workout: {
    id: string;
    name: string;
    distanceM: number;
    durationSec: number;
    startedAt: Date | null;
    plannedStartAt: Date | null;
    basedOnPlan: { id: string; name: string } | null;
  };
  kind: "ACTIVITY" | "PLAN";
  /** Plans have no Review mode yet; they're always editable. */
  mode: ActivityMode;
  elevationGainM: number | null;
  plans: { id: string; name: string }[];
}) {
  const isPlan = kind === "PLAN";
  const editing = isPlan || mode === "edit";
  const plan = workout.basedOnPlan;

  return (
    <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-4">
      <div className="flex flex-wrap items-end gap-x-12 gap-y-4">
        <div>
          {editing ? (
            <WorkoutNameEditor workoutId={workout.id} name={workout.name} />
          ) : (
            <h1 className="text-3xl font-semibold tracking-tight">{workout.name}</h1>
          )}
          <div className="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-sm text-black/60">
            {isPlan ? (
              <PlanStartEditor workoutId={workout.id} plannedStartAt={workout.plannedStartAt} />
            ) : workout.startedAt ? (
              <span>
                {dateFormat.format(workout.startedAt)} · Started {timeFormat.format(workout.startedAt)}
              </span>
            ) : null}
            {!isPlan &&
              (editing ? (
                <>
                  {workout.startedAt && <span aria-hidden>·</span>}
                  <PlanPicker
                    workoutId={workout.id}
                    currentPlanId={plan?.id ?? null}
                    currentPlanName={plan?.name ?? null}
                    plans={plans}
                  />
                </>
              ) : plan ? (
                <>
                  {workout.startedAt && <span aria-hidden>·</span>}
                  <Link
                    href={`/plans/${plan.id}`}
                    className="inline-flex items-center gap-1 rounded-full bg-forest-100 px-2.5 py-0.5 font-medium text-forest-800 hover:bg-forest-200"
                  >
                    Plan: {plan.name}
                    <ArrowRight size={14} aria-hidden />
                  </Link>
                </>
              ) : null)}
          </div>
        </div>

        <dl className="flex flex-wrap gap-x-10 gap-y-2">
          <Stat label="Distance" value={formatMiles(workout.distanceM)} />
          {workout.durationSec > 0 && <Stat label="Time" value={formatClock(workout.durationSec)} />}
          {elevationGainM != null && <Stat label="Elevation gain" value={formatElevation(elevationGainM)} />}
        </dl>
      </div>

      {!isPlan && <ModeToggle basePath={`/workouts/${workout.id}`} mode={mode} />}
    </div>
  );
}
