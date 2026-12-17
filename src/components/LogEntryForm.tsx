"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import TimeDistanceFields, {
  clampToWorkoutBounds,
  toDistanceOffsetM,
  toTimeOffsetSec,
} from "@/components/TimeDistanceFields";
import type { PaceCurvePoint } from "@/lib/routeGeo";
import { formatVolume } from "@/lib/format";

type NutritionItem = {
  id: string;
  name: string;
  category: "FOOD" | "HYDRATION" | "CONTAINER";
  subtype: string;
  servingSize: number | null;
  servingUnit: string | null;
};

// What's currently in this workout's containers, offered first in the picker
// so logging pulls from packed inventory. Picking one sources the entry from
// that container (and deducts from it); picking from "All items" doesn't.
export type InventoryOption =
  | {
      kind: "SOLID";
      instanceId: string;
      containerName: string;
      itemId: string;
      itemName: string;
      remaining: number;
    }
  | { kind: "LIQUID"; instanceId: string; containerName: string; remainingMl: number };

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
};

const CATEGORY_LABEL: Record<NutritionItem["category"], string> = {
  FOOD: "Food",
  HYDRATION: "Hydration",
  CONTAINER: "Container",
};

export default function LogEntryForm({
  workoutId,
  workoutDurationSec,
  workoutDistanceM,
  paceCurve = null,
  items,
  inventory = [],
  entry,
  onDone,
  kind,
}: {
  workoutId: string;
  workoutDurationSec: number;
  workoutDistanceM: number;
  paceCurve?: PaceCurvePoint[] | null;
  items: NutritionItem[];
  inventory?: InventoryOption[];
  entry?: LogEntry;
  onDone?: () => void;
  kind: "ACTIVITY" | "PLAN";
}) {
  const router = useRouter();
  const isEditing = Boolean(entry);
  const isPlan = kind === "PLAN";
  const loggableItems = useMemo(
    () => items.filter((i) => i.category !== "CONTAINER"),
    [items]
  );

  const initialHours = entry?.timeOffsetSec != null ? Math.floor(entry.timeOffsetSec / 3600) : "";
  const initialMinutes =
    entry?.timeOffsetSec != null ? Math.floor((entry.timeOffsetSec % 3600) / 60) : "";
  const initialSeconds = entry?.timeOffsetSec != null ? Math.floor(entry.timeOffsetSec % 60) : "";
  const initialDistance =
    entry?.distanceOffsetM != null ? (entry.distanceOffsetM / 1609.344).toFixed(2) : "";

  const defaultChoice = inventory[0] ? choiceFor(inventory[0]) : loggableItems[0] ? `item:${loggableItems[0].id}` : "";
  const [choice, setChoice] = useState(entry ? choiceForEntry(entry) : defaultChoice);
  const [quantity, setQuantity] = useState(entry?.quantity?.toString() ?? "1");
  const [volumeMl, setVolumeMl] = useState(entry?.volumeMl?.toString() ?? "");
  const [hours, setHours] = useState(initialHours === "" ? "" : String(initialHours));
  const [minutes, setMinutes] = useState(initialMinutes === "" ? "" : String(initialMinutes));
  const [seconds, setSeconds] = useState(initialSeconds === "" ? "" : String(initialSeconds));
  const [distance, setDistance] = useState(initialDistance);
  const [rating, setRating] = useState(entry?.rating ?? 3);
  const [notes, setNotes] = useState(entry?.notes ?? "");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const selectedInventory = inventory.find((o) => choiceFor(o) === choice) ?? null;
  const sourceInstanceId = choice.startsWith("inv:") ? choice.split(":")[2] : null;
  const isLiquidSource = choice.startsWith("inv:liquid:");
  const itemId = choice.startsWith("item:")
    ? choice.slice("item:".length)
    : choice.startsWith("inv:solid:")
    ? choice.split(":")[3]
    : null;
  const selectedItem = loggableItems.find((i) => i.id === itemId);
  // When editing, the entry's own source may be used up (it's what used it
  // up), so keep its option in the list even if it isn't in inventory.
  const editingSourceMissing = Boolean(entry && sourceInstanceId && !selectedInventory);

  if (loggableItems.length === 0 && inventory.length === 0) {
    return (
      <p className="text-sm text-black/50 dark:text-white/50">
        Define nutrition items on the{" "}
        <a href="/nutrition" className="underline">
          nutrition page
        </a>{" "}
        before logging.
      </p>
    );
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);

    const clamped = clampToWorkoutBounds(
      { hours, minutes, seconds, distance },
      workoutDurationSec,
      workoutDistanceM
    );
    const timeOffsetSec = toTimeOffsetSec(clamped);
    const distanceOffsetM = toDistanceOffsetM(clamped.distance);

    try {
      const res = await fetch(
        isEditing ? `/api/log-entries/${entry!.id}` : "/api/log-entries",
        {
          method: isEditing ? "PATCH" : "POST",
          headers: { "Content-Type": "application/json" },
          // PATCH clears with null; POST omits what doesn't apply.
          body: JSON.stringify({
            workoutId: isEditing ? undefined : workoutId,
            itemId: itemId ?? (isEditing ? null : undefined),
            sourceInstanceId: sourceInstanceId ?? (isEditing ? null : undefined),
            quantity: quantity ? parseFloat(quantity) : 1,
            volumeMl: isLiquidSource
              ? parseFloat(volumeMl || "0")
              : isEditing
              ? null
              : undefined,
            timeOffsetSec,
            distanceOffsetM,
            rating: isPlan ? undefined : rating,
            notes: notes || undefined,
          }),
        }
      );
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(
          typeof body.error === "string"
            ? body.error
            : body.error
            ? JSON.stringify(body.error)
            : "Failed to save entry"
        );
      }

      if (isEditing) {
        onDone?.();
      } else {
        setQuantity("1");
        setVolumeMl("");
        setHours("");
        setMinutes("");
        setSeconds("");
        setDistance("");
        setNotes("");
        setRating(3);
      }
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save entry");
    } finally {
      setSubmitting(false);
    }
  }

  const inputClass =
    "mt-1 w-full rounded-md border border-black/15 dark:border-white/20 bg-transparent px-3 py-2 text-sm";
  const labelClass = "text-xs font-medium text-black/60 dark:text-white/60";

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-3">
      <div>
        <label className={labelClass}>Item</label>
        <select
          value={choice}
          onChange={(e) => setChoice(e.target.value)}
          className={inputClass}
        >
          {(inventory.length > 0 || editingSourceMissing) && (
            <optgroup label="In your containers">
              {inventory.map((o) => (
                <option key={choiceFor(o)} value={choiceFor(o)}>
                  {o.kind === "SOLID"
                    ? `${o.itemName} from ${o.containerName} (${o.remaining} left)`
                    : `Drink from ${o.containerName} (${formatVolume(o.remainingMl)} left)`}
                </option>
              ))}
              {editingSourceMissing && (
                <option value={choice}>
                  {isLiquidSource
                    ? "Drink from container"
                    : `${selectedItem?.name ?? "Item"} from container`}
                </option>
              )}
            </optgroup>
          )}
          <optgroup label={inventory.length > 0 ? "All items (not from a container)" : "Items"}>
            {loggableItems.map((item) => (
              <option key={item.id} value={`item:${item.id}`}>
                [{CATEGORY_LABEL[item.category]}] {item.name}
              </option>
            ))}
          </optgroup>
        </select>
      </div>

      <div className="grid grid-cols-2 gap-3">
        {isLiquidSource ? (
          <div>
            <label className={labelClass}>Volume drunk (ml)</label>
            <div className="flex gap-2 items-start">
              <input
                type="number"
                min={0}
                step="any"
                required
                value={volumeMl}
                onChange={(e) => setVolumeMl(e.target.value)}
                className={inputClass}
              />
              {selectedInventory?.kind === "LIQUID" && (
                <button
                  type="button"
                  onClick={() => setVolumeMl(String(Math.round(selectedInventory.remainingMl)))}
                  className="mt-1 shrink-0 text-xs rounded-md border border-black/15 dark:border-white/20 px-2 py-2"
                >
                  Max
                </button>
              )}
            </div>
          </div>
        ) : (
          <div>
            <label className={labelClass}>
              Quantity
              {selectedItem?.servingUnit
                ? ` (${selectedItem.servingUnit}s)`
                : selectedItem?.servingSize
                ? " (servings)"
                : ""}
            </label>
            <input
              type="number"
              min={0}
              step="any"
              value={quantity}
              onChange={(e) => setQuantity(e.target.value)}
              placeholder="e.g. 0.5"
              className={inputClass}
            />
            {selectedItem?.servingSize != null && (
              <p className="mt-1 text-xs text-black/40 dark:text-white/40">
                1 serving = {selectedItem.servingSize} {selectedItem.servingUnit ?? ""}
              </p>
            )}
            {selectedInventory?.kind === "SOLID" && (
              <p className="mt-1 text-xs text-black/40 dark:text-white/40">
                {selectedInventory.remaining} left in {selectedInventory.containerName}
              </p>
            )}
          </div>
        )}
      </div>

      <TimeDistanceFields
        workoutDurationSec={workoutDurationSec}
        workoutDistanceM={workoutDistanceM}
        paceCurve={paceCurve}
        hours={hours}
        minutes={minutes}
        seconds={seconds}
        distance={distance}
        onHoursChange={setHours}
        onMinutesChange={setMinutes}
        onSecondsChange={setSeconds}
        onDistanceChange={setDistance}
      />

      {!isPlan && (
        <div>
          <label className={labelClass}>How&apos;d it go? ({rating}/5)</label>
          <input
            type="range"
            min={1}
            max={5}
            value={rating}
            onChange={(e) => setRating(parseInt(e.target.value, 10))}
            className="mt-1 w-full"
          />
        </div>
      )}

      <div>
        <label className={labelClass}>Notes</label>
        <textarea
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          rows={2}
          className={inputClass}
        />
      </div>

      {error && <p className="text-sm text-red-600">{error}</p>}

      <div className="flex gap-2">
        <button
          type="submit"
          disabled={submitting}
          className="self-start rounded-md bg-foreground text-background px-4 py-2 text-sm font-medium disabled:opacity-50"
        >
          {submitting
            ? "Saving…"
            : isEditing
            ? "Save changes"
            : isPlan
            ? "Add to plan"
            : "Log entry"}
        </button>
        {isEditing && (
          <button
            type="button"
            onClick={onDone}
            className="self-start rounded-md border border-black/15 dark:border-white/20 px-4 py-2 text-sm font-medium"
          >
            Cancel
          </button>
        )}
      </div>
    </form>
  );
}

function choiceFor(option: InventoryOption): string {
  return option.kind === "SOLID"
    ? `inv:solid:${option.instanceId}:${option.itemId}`
    : `inv:liquid:${option.instanceId}`;
}

function choiceForEntry(entry: LogEntry): string {
  if (entry.sourceInstanceId && entry.itemId == null) return `inv:liquid:${entry.sourceInstanceId}`;
  if (entry.sourceInstanceId) return `inv:solid:${entry.sourceInstanceId}:${entry.itemId}`;
  return `item:${entry.itemId}`;
}
