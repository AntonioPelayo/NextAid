"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

type NutritionItem = {
  id: string;
  name: string;
  category: "FOOD" | "HYDRATION" | "CONTAINER";
  subtype: string;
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
  const [itemId, setItemId] = useState(items[0]?.id ?? "");
  const [hours, setHours] = useState("");
  const [minutes, setMinutes] = useState("");
  const [distance, setDistance] = useState("");
  const [rating, setRating] = useState(3);
  const [notes, setNotes] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (items.length === 0) {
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
        ? (parseInt(hours || "0", 10) * 3600) + (parseInt(minutes || "0", 10) * 60)
        : undefined;
    const distanceOffsetM = distance ? parseFloat(distance) * 1609.344 : undefined;

    try {
      const res = await fetch("/api/log-entries", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workoutId,
          itemId,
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

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-3">
      <div>
        <label className="text-xs font-medium text-black/60 dark:text-white/60">
          Item
        </label>
        <select
          value={itemId}
          onChange={(e) => setItemId(e.target.value)}
          className="mt-1 w-full rounded-md border border-black/15 dark:border-white/20 bg-transparent px-3 py-2 text-sm"
        >
          {items.map((item) => (
            <option key={item.id} value={item.id}>
              [{CATEGORY_LABEL[item.category]}] {item.name}
            </option>
          ))}
        </select>
      </div>

      <div className="grid grid-cols-3 gap-3">
        <div>
          <label className="text-xs font-medium text-black/60 dark:text-white/60">
            Hours in
          </label>
          <input
            type="number"
            min={0}
            value={hours}
            onChange={(e) => setHours(e.target.value)}
            className="mt-1 w-full rounded-md border border-black/15 dark:border-white/20 bg-transparent px-3 py-2 text-sm"
          />
        </div>
        <div>
          <label className="text-xs font-medium text-black/60 dark:text-white/60">
            Minutes in
          </label>
          <input
            type="number"
            min={0}
            value={minutes}
            onChange={(e) => setMinutes(e.target.value)}
            className="mt-1 w-full rounded-md border border-black/15 dark:border-white/20 bg-transparent px-3 py-2 text-sm"
          />
        </div>
        <div>
          <label className="text-xs font-medium text-black/60 dark:text-white/60">
            Distance in (mi)
          </label>
          <input
            type="number"
            min={0}
            step="0.1"
            value={distance}
            onChange={(e) => setDistance(e.target.value)}
            className="mt-1 w-full rounded-md border border-black/15 dark:border-white/20 bg-transparent px-3 py-2 text-sm"
          />
        </div>
      </div>

      <div>
        <label className="text-xs font-medium text-black/60 dark:text-white/60">
          How'd it go? ({rating}/5)
        </label>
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
        <label className="text-xs font-medium text-black/60 dark:text-white/60">
          Notes
        </label>
        <textarea
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          rows={2}
          className="mt-1 w-full rounded-md border border-black/15 dark:border-white/20 bg-transparent px-3 py-2 text-sm"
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
