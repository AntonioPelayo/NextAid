import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import type { LogEntry, NutritionItem } from "@/generated/prisma/client";
import { formatDistance, formatDuration, formatOffset } from "@/lib/format";
import LogEntryForm from "@/components/LogEntryForm";
import RouteMap from "@/components/RouteMapClient";

type LogEntryWithItem = LogEntry & {
  item: NutritionItem;
  container: NutritionItem | null;
};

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
        <h1 className="text-2xl font-semibold">{workout.name}</h1>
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
          {workout.logEntries.length === 0 ? (
            <p className="text-sm text-black/50 dark:text-white/50">
              Nothing logged yet.
            </p>
          ) : (
            <ul className="flex flex-col gap-2">
              {workout.logEntries.map((entry: LogEntryWithItem) => (
                <li
                  key={entry.id}
                  className="rounded-md border border-black/10 dark:border-white/10 px-3 py-2 text-sm"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-medium">
                      {entry.quantity !== 1 ? `${entry.quantity}× ` : ""}
                      {entry.item.name}
                      {entry.container ? ` (${entry.container.name})` : ""}
                    </span>
                    <span className="text-black/50 dark:text-white/50">
                      {entry.rating ? `${entry.rating}/5` : "—"}
                    </span>
                  </div>
                  <div className="text-black/50 dark:text-white/50">
                    {formatOffset(entry.timeOffsetSec, entry.distanceOffsetM)}
                    {entry.item.calories != null &&
                      ` · ${Math.round(entry.item.calories * entry.quantity)} cal`}
                  </div>
                  {entry.notes && <p className="mt-1">{entry.notes}</p>}
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
