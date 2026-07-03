import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { formatDistance, formatDuration } from "@/lib/format";
import LogEntryForm from "@/components/LogEntryForm";
import LogEntriesList from "@/components/LogEntriesList";
import ContainerInstancesSection from "@/components/ContainerInstancesSection";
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
        containerInstances: {
          include: {
            container: true,
            events: { include: { item: true } },
          },
          orderBy: { createdAt: "asc" },
        },
      },
    }),
    prisma.nutritionItem.findMany({ orderBy: [{ category: "asc" }, { name: "asc" }] }),
  ]);

  if (!workout) notFound();

  const points: { lat: number; lon: number }[] = JSON.parse(workout.points);
  const containerItems = items.filter((i) => i.category === "CONTAINER");
  const hydrationItems = items.filter((i) => i.category === "HYDRATION");
  const packableItems = items.filter((i) => i.category === "FOOD");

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
          <LogEntryForm
            workoutId={workout.id}
            workoutDurationSec={workout.durationSec}
            workoutDistanceM={workout.distanceM}
            items={items}
          />
        </div>

        <div>
          <h2 className="text-lg font-medium mb-3">Logged entries</h2>
          <LogEntriesList
            workoutId={workout.id}
            workoutDurationSec={workout.durationSec}
            workoutDistanceM={workout.distanceM}
            items={items}
            entries={workout.logEntries}
          />
        </div>
      </div>

      <div>
        <h2 className="text-lg font-medium mb-3">Containers</h2>
        <ContainerInstancesSection
          workoutId={workout.id}
          workoutDurationSec={workout.durationSec}
          workoutDistanceM={workout.distanceM}
          containerItems={containerItems}
          hydrationItems={hydrationItems}
          packableItems={packableItems}
          instances={workout.containerInstances}
        />
      </div>
    </div>
  );
}
