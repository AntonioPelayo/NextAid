import { prisma } from "@/lib/prisma";
import type { Workout } from "@/generated/prisma/client";
import WorkoutUploader from "@/components/WorkoutUploader";
import WorkoutRow from "@/components/WorkoutRow";

type WorkoutListItem = Pick<
  Workout,
  "id" | "name" | "distanceM" | "durationSec" | "startedAt" | "uploadedAt"
>;

export const dynamic = "force-dynamic";

export default async function WorkoutsPage() {
  const workouts = await prisma.workout.findMany({
    where: { kind: "ACTIVITY" },
    orderBy: { uploadedAt: "desc" },
    select: {
      id: true,
      name: true,
      distanceM: true,
      durationSec: true,
      startedAt: true,
      uploadedAt: true,
    },
  });

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-semibold">Activities</h1>
        <p className="text-sm text-black/60 dark:text-white/60">
          Upload a .gpx file to see the route and log your nutrition.
        </p>
      </div>

      <WorkoutUploader />

      {workouts.length === 0 ? (
        <p className="text-sm text-black/50 dark:text-white/50">
          No workouts yet. Upload one above to get started.
        </p>
      ) : (
        <ul className="flex flex-col divide-y divide-black/10 dark:divide-white/10 border border-black/10 dark:border-white/10 rounded-lg overflow-hidden">
          {workouts.map((w: WorkoutListItem) => (
            <WorkoutRow key={w.id} workout={w} />
          ))}
        </ul>
      )}
    </div>
  );
}
