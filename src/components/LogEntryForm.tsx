"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";

type NutritionItem = {
  id: string;
  name: string;
  category: "FOOD" | "HYDRATION" | "CONTAINER";
  subtype: string;
  servingSize: number | null;
  servingUnit: string | null;
};

const CATEGORY_LABEL: Record<NutritionItem["category"], string> = {
  FOOD: "Food",
  HYDRATION: "Hydration",
  CONTAINER: "Container",
};

export default function LogEntryForm({
  workoutId,
  items,
}: {
  workoutId: string;
  items: NutritionItem[];
}) {
  const router = useRouter();
  const loggableItems = useMemo(
    () => items.filter((i) => i.category !== "CONTAINER"),
    [items]
  );
  const containers = useMemo(
    () => items.filter((i) => i.category === "CONTAINER"),
    [items]
  );

  const [itemId, setItemId] = useState(loggableItems[0]?.id ?? "");
  const [containerId, setContainerId] = useState("");
  const [quantity, setQuantity] = useState("1");
  const [hours, setHours] = useState("");
  const [minutes, setMinutes] = useState("");
  const [distance, setDistance] = useState("");
  const [rating, setRating] = useState(3);
  const [notes, setNotes] = useState("");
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

    const timeOffsetSec =
      hours || minutes
        ? parseInt(hours || "0", 10) * 3600 + parseInt(minutes || "0", 10) * 60
        : undefined;
    const distanceOffsetM = distance ? parseFloat(distance) * 1609.344 : undefined;

    try {
      const res = await fetch("/api/log-entries", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workoutId,
          itemId,
          containerId: containerId || undefined,
          quantity: quantity ? parseFloat(quantity) : 1,
          timeOffsetSec,
          distanceOffsetM,
          rating,
          notes: notes || undefined,
        }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error ? JSON.stringify(body.error) : "Failed to log entry");
      }
      setQuantity("1");
      setContainerId("");
      setHours("");
      setMinutes("");
      setDistance("");
      setNotes("");
      setRating(3);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to log entry");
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

      <div className="grid grid-cols-3 gap-3">
        <div>
          <label className={labelClass}>Hours in</label>
          <input
            type="number"
            min={0}
            value={hours}
            onChange={(e) => setHours(e.target.value)}
            className={inputClass}
          />
        </div>
        <div>
          <label className={labelClass}>Minutes in</label>
          <input
            type="number"
            min={0}
            value={minutes}
            onChange={(e) => setMinutes(e.target.value)}
            className={inputClass}
          />
        </div>
        <div>
          <label className={labelClass}>Distance in (mi)</label>
          <input
            type="number"
            min={0}
            step="0.1"
            value={distance}
            onChange={(e) => setDistance(e.target.value)}
            className={inputClass}
          />
        </div>
      </div>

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

      <button
        type="submit"
        disabled={submitting}
        className="self-start rounded-md bg-foreground text-background px-4 py-2 text-sm font-medium disabled:opacity-50"
      >
        {submitting ? "Logging…" : "Log entry"}
      </button>
    </form>
  );
}
