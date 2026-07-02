import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { formatDistance, formatDuration } from "@/lib/format";
import LogEntryForm from "@/components/LogEntryForm";
import LogEntriesList from "@/components/LogEntriesList";
import RouteMap from "@/components/RouteMapClient";
import WorkoutNameEditor from "@/components/WorkoutNameEditor";

export const dynamic = "force-dynamic";

export default async function WorkoutDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;

  const [workout, items] = await Promise.all([
    prisma.workout.findUnique({
      where: { id },
      include: {
        logEntries: {
          include: { item: true, container: true },
          orderBy: { createdAt: "desc" },
        },
      },
    }),
    prisma.nutritionItem.findMany({ orderBy: [{ category: "asc" }, { name: "asc" }] }),
  ]);

  if (!workout) notFound();

  const points: { lat: number; lon: number }[] = JSON.parse(workout.points);

  return (
    <div className="flex flex-col gap-6">
      <div>
        <WorkoutNameEditor workoutId={workout.id} name={workout.name} />
        <p className="text-sm text-black/60 dark:text-white/60">
          {formatDistance(workout.distanceM)} · {formatDuration(workout.durationSec)} ·{" "}
          {(workout.startedAt ?? workout.uploadedAt).toLocaleDateString()}
        </p>
      </div>

      <RouteMap points={points} />

      <div className="grid gap-8 md:grid-cols-2">
        <div>
          <h2 className="text-lg font-medium mb-3">Log nutrition</h2>
          <LogEntryForm workoutId={workout.id} items={items} />
        </div>

        <div>
          <h2 className="text-lg font-medium mb-3">Logged entries</h2>
          <LogEntriesList workoutId={workout.id} items={items} entries={workout.logEntries} />
        </div>
      </div>
    </div>
  );
}
