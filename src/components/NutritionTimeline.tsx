"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Pencil, Trash2 } from "lucide-react";
import { containerLabel, formatDuration, formatVolume } from "@/lib/format";
import { iconAndColorFor } from "@/lib/nutritionIcons";
import { timeAtDistance } from "@/lib/routeGeo";
import { saveLogEntry } from "@/lib/saveLogEntry";
import NutritionEntryForm from "@/components/NutritionEntryForm";
import {
  routeDistance,
  type AidStationLite,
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
    return `Drank ${formatVolume(entry.volumeMl ?? 0)} from ${entry.sourceInstance ? containerLabel(entry.sourceInstance.container) : "a container"}`;
  }
  return `${entry.quantity !== 1 ? `${entry.quantity}× ` : ""}${entry.item.name}`;
}

function TimelineRow({
  workoutId,
  kind,
  route,
  items,
  instances,
  entries,
  aidStations,
  entry,
  isShort,
  readOnly,
}: {
  workoutId: string;
  kind: "ACTIVITY" | "PLAN";
  route: RouteContext;
  items: NutritionItemLite[];
  instances: InstanceView[];
  entries: EntryView[];
  aidStations: AidStationLite[];
  entry: EntryView;
  isShort: boolean;
  readOnly: boolean;
}) {
  const router = useRouter();
  const [isEditing, setIsEditing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [packedNote, setPackedNote] = useState<string | null>(null);
  const solidInstances = instances.filter((i) => i.container.carryMode !== "LIQUID");

  async function changeSource(sourceInstanceId: string) {
    setError(null);
    setPackedNote(null);
    try {
      const { packed } = await saveLogEntry(
        "PATCH",
        `/api/log-entries/${entry.id}`,
        { sourceInstanceId: sourceInstanceId || null },
        { autoPack: true }
      );
      if (packed) setPackedNote(`Packed ${packed.missing} more in ${packed.containerName} at the start.`);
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
      <li className="p-3">
        <NutritionEntryForm
          workoutId={workoutId}
          kind={kind}
          route={route}
          items={items}
          instances={instances}
          entries={entries}
          aidStations={aidStations}
          entry={entry}
          onDone={() => setIsEditing(false)}
        />
      </li>
    );
  }

  const calories = entry.item?.calories != null ? Math.round(entry.item.calories * entry.quantity) : null;
  const distanceM = routeDistance(entry, route);
  const hasPosition = Number.isFinite(distanceM);
  const timeSec =
    entry.timeOffsetSec ??
    (hasPosition && route.paceCurve ? timeAtDistance(route.paceCurve, distanceM) : null);
  const { Icon, color } = entry.item
    ? iconAndColorFor(entry.item.category === "FOOD" ? "FOOD" : "HYDRATION", entry.item.subtype)
    : iconAndColorFor("HYDRATION", "other");
  const chip = "rounded-full bg-black/5 dark:bg-white/10 px-2 py-0.5";

  return (
    <li className="group flex items-start gap-3 px-3 py-2.5 text-sm">
      <div className="w-14 shrink-0 text-right tabular-nums">
        <div className="font-medium">{hasPosition ? `${(distanceM / 1609.344).toFixed(1)} mi` : "—"}</div>
        <div className="text-xs text-black/50 dark:text-white/50">
          {timeSec != null ? formatDuration(timeSec) : ""}
        </div>
      </div>

      <span
        className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full"
        style={{ backgroundColor: `${color}26`, color }}
      >
        <Icon size={15} />
      </span>

      <div className="min-w-0 flex-1">
        <div className="font-medium">
          {describe(entry)}
          {isShort && (
            <span
              className="ml-2 rounded-full bg-amber-500/15 px-2 py-0.5 text-xs font-normal text-amber-600 dark:text-amber-400"
              title="Not enough in the container by then"
            >
              short
            </span>
          )}
        </div>
        <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-black/60 dark:text-white/60">
          {readOnly ? (
            entry.item && entry.sourceInstance ? (
              <span className={chip}>from {containerLabel(entry.sourceInstance.container)}</span>
            ) : null
          ) : entry.item && (solidInstances.length > 0 || entry.sourceInstanceId) ? (
            <select
              value={entry.sourceInstanceId ?? ""}
              onChange={(e) => changeSource(e.target.value)}
              aria-label="Where it came from"
              className={`${chip} cursor-pointer border-none appearance-none [field-sizing:content]`}
            >
              <option value="">no container</option>
              {solidInstances.map((i) => (
                <option key={i.id} value={i.id}>
                  {containerLabel(i.container)}
                </option>
              ))}
            </select>
          ) : null}
          {calories != null && <span className={chip}>{calories} cal</span>}
          {kind === "ACTIVITY" && entry.rating != null && <span className={chip}>{entry.rating}/5</span>}
        </div>
        {entry.notes && <p className="mt-1 text-xs text-black/60 dark:text-white/60">{entry.notes}</p>}
        {packedNote && <p className="mt-1 text-xs text-black/60">{packedNote}</p>}
        {error && <p className="mt-1 text-xs text-red-600">{error}</p>}
      </div>

      {!readOnly && (
      <div className="flex shrink-0 items-center gap-1 opacity-40 transition-opacity group-hover:opacity-100 focus-within:opacity-100">
        <button
          onClick={() => setIsEditing(true)}
          aria-label="Edit"
          title="Edit"
          className="rounded p-1 hover:bg-black/5 dark:hover:bg-white/10"
        >
          <Pencil size={14} />
        </button>
        <button
          onClick={handleDelete}
          aria-label="Remove"
          title="Remove"
          className="rounded p-1 text-red-600 hover:bg-red-500/10"
        >
          <Trash2 size={14} />
        </button>
      </div>
      )}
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
  aidStations = [],
  shortEntryIds,
  readOnly = false,
  emptyState,
}: {
  workoutId: string;
  kind: "ACTIVITY" | "PLAN";
  route: RouteContext;
  items: NutritionItemLite[];
  instances: InstanceView[];
  entries: EntryView[];
  /** For the edit form's shortcuts; not needed when read-only. */
  aidStations?: AidStationLite[];
  shortEntryIds: Set<string>;
  /** Review mode: no editing, deleting or re-sourcing. */
  readOnly?: boolean;
  /** Replaces the default "Nothing logged yet." */
  emptyState?: React.ReactNode;
}) {
  if (entries.length === 0) {
    if (emptyState) return <>{emptyState}</>;
    return (
      <p className="text-sm text-black/50 dark:text-white/50">
        {kind === "PLAN" ? "Nothing planned yet." : "Nothing logged yet."}
      </p>
    );
  }

  const sorted = [...entries].sort((a, b) => routeDistance(a, route) - routeDistance(b, route));

  return (
    <ul className="divide-y divide-black/5">
      {sorted.map((entry) => (
        <TimelineRow
          key={entry.id}
          workoutId={workoutId}
          kind={kind}
          route={route}
          items={items}
          instances={instances}
          entries={entries}
          aidStations={aidStations}
          entry={entry}
          isShort={shortEntryIds.has(entry.id)}
          readOnly={readOnly}
        />
      ))}
    </ul>
  );
}
