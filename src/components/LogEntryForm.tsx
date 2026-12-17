"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import TimeDistanceFields, {
  clampToWorkoutBounds,
  toDistanceOffsetM,
  toTimeOffsetSec,
} from "@/components/TimeDistanceFields";
import type { PaceCurvePoint } from "@/lib/routeGeo";

type NutritionItem = {
  id: string;
  name: string;
  category: "FOOD" | "HYDRATION" | "CONTAINER";
  subtype: string;
  servingSize: number | null;
  servingUnit: string | null;
};

type LogEntry = {
  id: string;
  itemId: string;
  containerId: string | null;
  quantity: number;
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
  entry,
  onDone,
  kind,
}: {
  workoutId: string;
  workoutDurationSec: number;
  workoutDistanceM: number;
  paceCurve?: PaceCurvePoint[] | null;
  items: NutritionItem[];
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
  const containers = useMemo(
    () => items.filter((i) => i.category === "CONTAINER"),
    [items]
  );

  const initialHours = entry?.timeOffsetSec != null ? Math.floor(entry.timeOffsetSec / 3600) : "";
  const initialMinutes =
    entry?.timeOffsetSec != null ? Math.floor((entry.timeOffsetSec % 3600) / 60) : "";
  const initialSeconds = entry?.timeOffsetSec != null ? Math.floor(entry.timeOffsetSec % 60) : "";
  const initialDistance =
    entry?.distanceOffsetM != null ? (entry.distanceOffsetM / 1609.344).toFixed(2) : "";

  const [itemId, setItemId] = useState(entry?.itemId ?? loggableItems[0]?.id ?? "");
  const [containerId, setContainerId] = useState(entry?.containerId ?? "");
  const [quantity, setQuantity] = useState(entry?.quantity?.toString() ?? "1");
  const [hours, setHours] = useState(initialHours === "" ? "" : String(initialHours));
  const [minutes, setMinutes] = useState(initialMinutes === "" ? "" : String(initialMinutes));
  const [seconds, setSeconds] = useState(initialSeconds === "" ? "" : String(initialSeconds));
  const [distance, setDistance] = useState(initialDistance);
  const [rating, setRating] = useState(entry?.rating ?? 3);
  const [notes, setNotes] = useState(entry?.notes ?? "");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const selectedItem = loggableItems.find((i) => i.id === itemId);

  if (loggableItems.length === 0) {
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
          body: JSON.stringify({
            workoutId: isEditing ? undefined : workoutId,
            itemId,
            containerId: containerId || undefined,
            quantity: quantity ? parseFloat(quantity) : 1,
            timeOffsetSec,
            distanceOffsetM,
            rating: isPlan ? undefined : rating,
            notes: notes || undefined,
          }),
        }
      );
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error ? JSON.stringify(body.error) : "Failed to save entry");
      }

      if (isEditing) {
        onDone?.();
      } else {
        setQuantity("1");
        setContainerId("");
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
          value={itemId}
          onChange={(e) => setItemId(e.target.value)}
          className={inputClass}
        >
          {loggableItems.map((item) => (
            <option key={item.id} value={item.id}>
              [{CATEGORY_LABEL[item.category]}] {item.name}
            </option>
          ))}
        </select>
      </div>

      <div className="grid grid-cols-2 gap-3">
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
        </div>

        {selectedItem?.category === "HYDRATION" && containers.length > 0 && (
          <div>
            <label className={labelClass}>Container</label>
            <select
              value={containerId}
              onChange={(e) => setContainerId(e.target.value)}
              className={inputClass}
            >
              <option value="">None</option>
              {containers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                  {c.servingSize != null ? ` (${c.servingSize} ${c.servingUnit ?? ""})` : ""}
                </option>
              ))}
            </select>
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
