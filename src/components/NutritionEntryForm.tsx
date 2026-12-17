"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import TimeDistanceFields, {
  clampToWorkoutBounds,
  toDistanceOffsetM,
  toTimeOffsetSec,
} from "@/components/TimeDistanceFields";
import { containerLabel, formatVolume } from "@/lib/format";
import { saveLogEntry } from "@/lib/saveLogEntry";
import {
  containerContents,
  type EntryView,
  type InstanceView,
  type NutritionItemLite,
  type RouteContext,
} from "@/lib/nutritionView";

// The one form for logging (or planning) something consumed. "Item" is what,
// "From" is where it came from: no container, or one of the containers being
// carried. Both orders work — pick an item and its container is suggested
// from what's packed, or start from a container's Eat/Drink button.

const CATEGORY_LABEL: Record<NutritionItemLite["category"], string> = {
  FOOD: "Food",
  HYDRATION: "Hydration",
  CONTAINER: "Container",
};

const inputClass =
  "mt-1 w-full rounded-md border border-black/15 dark:border-white/20 bg-transparent px-3 py-2 text-sm";
const labelClass = "text-xs font-medium text-black/60 dark:text-white/60";

function offsetFields(entry?: EntryView) {
  const t = entry?.timeOffsetSec;
  return {
    hours: t != null ? String(Math.floor(t / 3600)) : "",
    minutes: t != null ? String(Math.floor((t % 3600) / 60)) : "",
    seconds: t != null ? String(Math.floor(t % 60)) : "",
    distance: entry?.distanceOffsetM != null ? (entry.distanceOffsetM / 1609.344).toFixed(2) : "",
  };
}

export default function NutritionEntryForm({
  workoutId,
  kind,
  route,
  items,
  instances,
  entry,
  presetSourceInstanceId,
  onDone,
}: {
  workoutId: string;
  kind: "ACTIVITY" | "PLAN";
  route: RouteContext;
  items: NutritionItemLite[];
  instances: InstanceView[];
  entry?: EntryView;
  presetSourceInstanceId?: string | null;
  onDone?: () => void;
}) {
  const router = useRouter();
  const isEditing = Boolean(entry);
  const isPlan = kind === "PLAN";
  const loggableItems = useMemo(() => items.filter((i) => i.category !== "CONTAINER"), [items]);
  const liquidInstances = instances.filter((i) => i.container.carryMode === "LIQUID");
  const solidInstances = instances.filter((i) => i.container.carryMode !== "LIQUID");

  // remaining[instanceId][itemId] for SOLID containers; remainingMl[instanceId] for LIQUID ones.
  const { remaining, remainingMl } = useMemo(() => {
    const remaining: Record<string, Record<string, number>> = {};
    const remainingMl: Record<string, number> = {};
    for (const instance of instances) {
      const { contents } = containerContents(instance);
      if (contents.kind === "LIQUID") remainingMl[instance.id] = contents.remainingMl;
      else remaining[instance.id] = Object.fromEntries(contents.perItem.map((i) => [i.itemId, i.remaining]));
    }
    return { remaining, remainingMl };
  }, [instances]);

  const packedItemIds = new Set(
    Object.values(remaining).flatMap((byItem) => Object.keys(byItem).filter((id) => byItem[id] > 0))
  );

  /** The SOLID container with the most of this item left, if any has some. */
  function suggestedSource(itemId: string): string {
    let best = "";
    let bestLeft = 0;
    for (const instance of solidInstances) {
      const left = remaining[instance.id]?.[itemId] ?? 0;
      if (left > bestLeft) {
        best = instance.id;
        bestLeft = left;
      }
    }
    return best;
  }

  function initialChoice(): { choice: string; from: string } {
    if (entry) {
      if (entry.itemId == null && entry.sourceInstanceId) return { choice: `sip:${entry.sourceInstanceId}`, from: "" };
      return { choice: `item:${entry.itemId}`, from: entry.sourceInstanceId ?? "" };
    }
    const preset = instances.find((i) => i.id === presetSourceInstanceId);
    if (preset?.container.carryMode === "LIQUID") return { choice: `sip:${preset.id}`, from: "" };
    if (preset) {
      const packedHere = Object.entries(remaining[preset.id] ?? {}).find(([, left]) => left > 0)?.[0];
      const itemId = packedHere ?? loggableItems[0]?.id ?? "";
      return { choice: `item:${itemId}`, from: preset.id };
    }
    const firstPacked = loggableItems.find((i) => packedItemIds.has(i.id)) ?? loggableItems[0];
    return firstPacked ? { choice: `item:${firstPacked.id}`, from: suggestedSource(firstPacked.id) } : { choice: "", from: "" };
  }

  const [initial] = useState(initialChoice);
  const [choice, setChoice] = useState(initial.choice);
  const [from, setFrom] = useState(initial.from);
  const [fromTouched, setFromTouched] = useState(isEditing || Boolean(presetSourceInstanceId));
  const [quantity, setQuantity] = useState(entry?.quantity?.toString() ?? "1");
  const [volumeMl, setVolumeMl] = useState(entry?.volumeMl?.toString() ?? "");
  const [offsets, setOffsets] = useState(() => offsetFields(entry));
  const [rating, setRating] = useState(entry?.rating ?? 3);
  const [notes, setNotes] = useState(entry?.notes ?? "");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isSip = choice.startsWith("sip:");
  const sipInstanceId = isSip ? choice.slice("sip:".length) : null;
  const itemId = choice.startsWith("item:") ? choice.slice("item:".length) : null;
  const selectedItem = loggableItems.find((i) => i.id === itemId);
  const sourceInstanceId = isSip ? sipInstanceId : from || null;

  if (loggableItems.length === 0 && liquidInstances.length === 0) {
    return (
      <p className="text-sm text-black/50 dark:text-white/50">
        Define nutrition items on the{" "}
        <a href="/nutrition" className="underline">
          nutrition page
        </a>{" "}
        first.
      </p>
    );
  }

  function handleChoiceChange(value: string) {
    setChoice(value);
    if (value.startsWith("item:") && !fromTouched) setFrom(suggestedSource(value.slice("item:".length)));
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    const clamped = clampToWorkoutBounds(offsets, route.workoutDurationSec, route.workoutDistanceM);
    // PATCH clears fields with null; POST simply omits what doesn't apply.
    const none = isEditing ? null : undefined;
    try {
      await saveLogEntry(isEditing ? "PATCH" : "POST", isEditing ? `/api/log-entries/${entry!.id}` : "/api/log-entries", {
        workoutId: isEditing ? undefined : workoutId,
        itemId: itemId ?? none,
        sourceInstanceId: sourceInstanceId ?? none,
        quantity: quantity ? parseFloat(quantity) : 1,
        volumeMl: isSip ? parseFloat(volumeMl || "0") : none,
        timeOffsetSec: toTimeOffsetSec(clamped),
        distanceOffsetM: toDistanceOffsetM(clamped.distance),
        rating: isPlan ? undefined : rating,
        notes: notes || undefined,
      });
      if (isEditing) {
        onDone?.();
      } else {
        setQuantity("1");
        setVolumeMl("");
        setOffsets(offsetFields());
        setNotes("");
        setRating(3);
        onDone?.();
      }
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save entry");
    } finally {
      setSubmitting(false);
    }
  }

  const packedItems = loggableItems.filter((i) => packedItemIds.has(i.id));
  const otherItems = loggableItems.filter((i) => !packedItemIds.has(i.id));
  const leftIn = (instanceId: string, id: string | null) => (id ? remaining[instanceId]?.[id] ?? 0 : 0);
  const solidSourceLeft = from && itemId ? leftIn(from, itemId) : null;
  const fromContainer = instances.find((i) => i.id === from)?.container;
  const fromLabel = fromContainer ? containerLabel(fromContainer) : "";

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-3">
      <div className="grid grid-cols-2 gap-3">
        <div className={isSip ? "col-span-2" : ""}>
          <label className={labelClass}>Item</label>
          <select value={choice} onChange={(e) => handleChoiceChange(e.target.value)} className={inputClass}>
            {liquidInstances.length > 0 && (
              <optgroup label="Drink from a bottle or flask">
                {liquidInstances.map((i) => (
                  <option key={i.id} value={`sip:${i.id}`}>
                    {containerLabel(i.container)} ({formatVolume(remainingMl[i.id] ?? 0)} left)
                  </option>
                ))}
              </optgroup>
            )}
            {packedItems.length > 0 && (
              <optgroup label="Packed">
                {packedItems.map((item) => (
                  <option key={item.id} value={`item:${item.id}`}>
                    {item.name}
                  </option>
                ))}
              </optgroup>
            )}
            <optgroup label={packedItems.length > 0 || liquidInstances.length > 0 ? "Other items" : "Items"}>
              {otherItems.map((item) => (
                <option key={item.id} value={`item:${item.id}`}>
                  [{CATEGORY_LABEL[item.category]}] {item.name}
                </option>
              ))}
            </optgroup>
          </select>
        </div>

        {!isSip && (
          <div>
            <label className={labelClass}>From</label>
            <select
              value={from}
              onChange={(e) => {
                setFrom(e.target.value);
                setFromTouched(true);
              }}
              className={inputClass}
            >
              <option value="">No container</option>
              {solidInstances.map((i) => (
                <option key={i.id} value={i.id}>
                  {containerLabel(i.container)}
                  {itemId ? ` (${leftIn(i.id, itemId)} left)` : ""}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      <div className="grid grid-cols-2 gap-3">
        {isSip ? (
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
              {sipInstanceId && (remainingMl[sipInstanceId] ?? 0) > 0 && (
                <button
                  type="button"
                  onClick={() => setVolumeMl(String(Math.round(remainingMl[sipInstanceId])))}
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
              {selectedItem?.servingUnit ? ` (${selectedItem.servingUnit}s)` : selectedItem?.servingSize ? " (servings)" : ""}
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
            {solidSourceLeft != null && parseFloat(quantity || "0") > solidSourceLeft && (
              <p className="mt-1 text-xs text-amber-600">
                Only {solidSourceLeft} left in {fromLabel}
                {isPlan ? " — the plan will show it running short." : "."}
              </p>
            )}
          </div>
        )}
      </div>

      <TimeDistanceFields
        workoutDurationSec={route.workoutDurationSec}
        workoutDistanceM={route.workoutDistanceM}
        paceCurve={route.paceCurve}
        hours={offsets.hours}
        minutes={offsets.minutes}
        seconds={offsets.seconds}
        distance={offsets.distance}
        onHoursChange={(hours) => setOffsets((o) => ({ ...o, hours }))}
        onMinutesChange={(minutes) => setOffsets((o) => ({ ...o, minutes }))}
        onSecondsChange={(seconds) => setOffsets((o) => ({ ...o, seconds }))}
        onDistanceChange={(distance) => setOffsets((o) => ({ ...o, distance }))}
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
        <textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} className={inputClass} />
      </div>

      {error && <p className="text-sm text-red-600">{error}</p>}

      <div className="flex gap-2">
        <button
          type="submit"
          disabled={submitting}
          className="self-start rounded-md bg-forest-700 text-white hover:bg-forest-800 px-4 py-2 text-sm font-medium disabled:opacity-50"
        >
          {submitting ? "Saving…" : isEditing ? "Save changes" : isPlan ? "Add to plan" : "Log it"}
        </button>
        {onDone && (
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
