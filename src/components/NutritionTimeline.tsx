"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Pencil } from "lucide-react";
import { formatOffset, formatVolume } from "@/lib/format";
import { saveLogEntry } from "@/lib/saveLogEntry";
import NutritionEntryForm from "@/components/NutritionEntryForm";
import {
  routeDistance,
  type EntryView,
  type InstanceView,
  type NutritionItemLite,
  type RouteContext,
} from "@/lib/nutritionView";

// Everything consumed (or planned), in route order. Each item row's "from"
// can be changed in place, so items logged first can be assigned to the
// vest/belt they came from later.

function describe(entry: EntryView): string {
  if (!entry.item) {
    return `Drank ${formatVolume(entry.volumeMl ?? 0)} from ${entry.sourceInstance?.container.name ?? "a container"}`;
  }
  return `${entry.quantity !== 1 ? `${entry.quantity}× ` : ""}${entry.item.name}`;
}

function TimelineRow({
  workoutId,
  kind,
  route,
  items,
  instances,
  entry,
  isShort,
}: {
  workoutId: string;
  kind: "ACTIVITY" | "PLAN";
  route: RouteContext;
  items: NutritionItemLite[];
  instances: InstanceView[];
  entry: EntryView;
  isShort: boolean;
}) {
  const router = useRouter();
  const [isEditing, setIsEditing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const solidInstances = instances.filter((i) => i.container.carryMode !== "LIQUID");

  async function changeSource(sourceInstanceId: string) {
    setError(null);
    try {
      await saveLogEntry("PATCH", `/api/log-entries/${entry.id}`, {
        sourceInstanceId: sourceInstanceId || null,
      });
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to change source");
    }
  }

  async function handleDelete() {
    await fetch(`/api/log-entries/${entry.id}`, { method: "DELETE" });
    router.refresh();
  }

  if (isEditing) {
    return (
      <li className="rounded-md border border-black/10 dark:border-white/10 p-3">
        <NutritionEntryForm
          workoutId={workoutId}
          kind={kind}
          route={route}
          items={items}
          instances={instances}
          entry={entry}
          onDone={() => setIsEditing(false)}
        />
      </li>
    );
  }

  const calories = entry.item?.calories != null ? Math.round(entry.item.calories * entry.quantity) : null;

  return (
    <li className="rounded-md border border-black/10 dark:border-white/10 px-3 py-2 text-sm">
      <div className="flex items-center justify-between gap-2">
        <span className="font-medium">
          {describe(entry)}
          {isShort && (
            <span className="ml-2 text-xs font-normal text-amber-600" title="Not enough in the container by then">
              ⚠ short
            </span>
          )}
        </span>
        <div className="flex items-center gap-2 shrink-0">
          {kind === "ACTIVITY" && (
            <span className="text-black/50 dark:text-white/50">{entry.rating ? `${entry.rating}/5` : "—"}</span>
          )}
          <button
            onClick={() => setIsEditing(true)}
            aria-label="Edit"
            title="Edit"
            className="text-black/50 dark:text-white/50 hover:text-foreground"
          >
            <Pencil size={14} />
          </button>
          <button onClick={handleDelete} className="text-xs text-red-600 hover:underline">
            Remove
          </button>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-x-2 text-black/50 dark:text-white/50">
        <span>{formatOffset(entry.timeOffsetSec, entry.distanceOffsetM)}</span>
        {calories != null && <span>· {calories} cal</span>}
        {entry.item && (solidInstances.length > 0 || entry.sourceInstanceId) && (
          <label className="flex items-center gap-1">
            · from
            <select
              value={entry.sourceInstanceId ?? ""}
              onChange={(e) => changeSource(e.target.value)}
              className="rounded border border-black/15 dark:border-white/20 bg-transparent px-1 py-0.5 text-xs"
            >
              <option value="">no container</option>
              {solidInstances.map((i) => (
                <option key={i.id} value={i.id}>
                  {i.container.name}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
      {entry.notes && <p className="mt-1">{entry.notes}</p>}
      {error && <p className="mt-1 text-red-600">{error}</p>}
    </li>
  );
}

export default function NutritionTimeline({
  workoutId,
  kind,
  route,
  items,
  instances,
  entries,
  shortEntryIds,
}: {
  workoutId: string;
  kind: "ACTIVITY" | "PLAN";
  route: RouteContext;
  items: NutritionItemLite[];
  instances: InstanceView[];
  entries: EntryView[];
  shortEntryIds: Set<string>;
}) {
  if (entries.length === 0) {
    return (
      <p className="text-sm text-black/50 dark:text-white/50">
        {kind === "PLAN" ? "Nothing planned yet." : "Nothing logged yet."}
      </p>
    );
  }

  const sorted = [...entries].sort((a, b) => routeDistance(a, route) - routeDistance(b, route));

  return (
    <ul className="flex flex-col gap-2">
      {sorted.map((entry) => (
        <TimelineRow
          key={entry.id}
          workoutId={workoutId}
          kind={kind}
          route={route}
          items={items}
          instances={instances}
          entry={entry}
          isShort={shortEntryIds.has(entry.id)}
        />
      ))}
    </ul>
  );
}
