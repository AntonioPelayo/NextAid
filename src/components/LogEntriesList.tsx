"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Pencil } from "lucide-react";
import { formatOffset } from "@/lib/format";
import LogEntryForm, { type InventoryOption } from "@/components/LogEntryForm";
import { formatVolume } from "@/lib/format";
import type { PaceCurvePoint } from "@/lib/routeGeo";

type Category = "FOOD" | "HYDRATION" | "CONTAINER";

type NutritionItem = {
  id: string;
  name: string;
  category: Category;
  subtype: string;
  servingSize: number | null;
  servingUnit: string | null;
  calories: number | null;
};

type LogEntry = {
  id: string;
  itemId: string | null;
  sourceInstanceId: string | null;
  quantity: number;
  volumeMl: number | null;
  timeOffsetSec: number | null;
  distanceOffsetM: number | null;
  rating: number | null;
  notes: string | null;
  item: NutritionItem | null; // null: a sip of a LIQUID source container's mix
  sourceInstance: { container: { name: string } } | null;
};

function describeEntry(entry: LogEntry): string {
  const source = entry.sourceInstance?.container.name;
  if (!entry.item) return `Drank ${formatVolume(entry.volumeMl ?? 0)} from ${source ?? "a container"}`;
  const qty = entry.quantity !== 1 ? `${entry.quantity}× ` : "";
  return `${qty}${entry.item.name}${source ? ` from ${source}` : ""}`;
}

function LogEntryRow({
  workoutId,
  workoutDurationSec,
  workoutDistanceM,
  paceCurve,
  items,
  inventory,
  entry,
  kind,
}: {
  workoutId: string;
  workoutDurationSec: number;
  workoutDistanceM: number;
  paceCurve: PaceCurvePoint[] | null;
  items: NutritionItem[];
  inventory: InventoryOption[];
  entry: LogEntry;
  kind: "ACTIVITY" | "PLAN";
}) {
  const router = useRouter();
  const [isEditing, setIsEditing] = useState(false);

  async function handleDelete() {
    await fetch(`/api/log-entries/${entry.id}`, { method: "DELETE" });
    router.refresh();
  }

  if (isEditing) {
    return (
      <li className="rounded-md border border-black/10 dark:border-white/10 p-3">
        <LogEntryForm
          workoutId={workoutId}
          workoutDurationSec={workoutDurationSec}
          workoutDistanceM={workoutDistanceM}
          paceCurve={paceCurve}
          items={items}
          inventory={inventory}
          entry={entry}
          onDone={() => setIsEditing(false)}
          kind={kind}
        />
      </li>
    );
  }

  return (
    <li className="rounded-md border border-black/10 dark:border-white/10 px-3 py-2 text-sm">
      <div className="flex items-center justify-between gap-2">
        <span className="font-medium">{describeEntry(entry)}</span>
        <div className="flex items-center gap-2 shrink-0">
          {kind === "ACTIVITY" && (
            <span className="text-black/50 dark:text-white/50">
              {entry.rating ? `${entry.rating}/5` : "—"}
            </span>
          )}
          <button
            onClick={() => setIsEditing(true)}
            aria-label="Edit"
            title="Edit"
            className="text-black/50 dark:text-white/50 hover:text-foreground"
          >
            <Pencil size={14} />
          </button>
          <button
            onClick={handleDelete}
            className="text-xs text-red-600 hover:underline"
          >
            Remove
          </button>
        </div>
      </div>
      <div className="text-black/50 dark:text-white/50">
        {formatOffset(entry.timeOffsetSec, entry.distanceOffsetM)}
        {entry.item?.calories != null &&
          ` · ${Math.round(entry.item.calories * entry.quantity)} cal`}
      </div>
      {entry.notes && <p className="mt-1">{entry.notes}</p>}
    </li>
  );
}

export default function LogEntriesList({
  workoutId,
  workoutDurationSec,
  workoutDistanceM,
  paceCurve = null,
  items,
  inventory = [],
  entries,
  kind,
}: {
  workoutId: string;
  workoutDurationSec: number;
  workoutDistanceM: number;
  paceCurve?: PaceCurvePoint[] | null;
  items: NutritionItem[];
  inventory?: InventoryOption[];
  entries: LogEntry[];
  kind: "ACTIVITY" | "PLAN";
}) {
  if (entries.length === 0) {
    return (
      <p className="text-sm text-black/50 dark:text-white/50">
        {kind === "PLAN" ? "No planned nutrition yet." : "Nothing logged yet."}
      </p>
    );
  }

  return (
    <ul className="flex flex-col gap-2">
      {entries.map((entry) => (
        <LogEntryRow
          key={entry.id}
          workoutId={workoutId}
          workoutDurationSec={workoutDurationSec}
          workoutDistanceM={workoutDistanceM}
          paceCurve={paceCurve}
          items={items}
          inventory={inventory}
          entry={entry}
          kind={kind}
        />
      ))}
    </ul>
  );
}
