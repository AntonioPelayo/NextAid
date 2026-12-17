"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

const inputClass =
  "mt-1 w-full rounded-md border border-black/15 dark:border-white/20 bg-transparent px-3 py-2 text-sm";
const labelClass = "text-xs font-medium text-black/60 dark:text-white/60";
const checkboxLabelClass = "flex items-center gap-2 text-sm";

type AidStation = {
  id: string;
  distanceOffsetM: number;
  name: string;
  waterOnly: boolean;
  hasDropBag: boolean;
  crewAccessible: boolean;
  cutoffTimeSec: number | null;
  notes: string | null;
};

export default function AidStationForm({
  workoutId,
  workoutDistanceM,
  aidStation,
  onDone,
}: {
  workoutId: string;
  workoutDistanceM: number;
  aidStation?: AidStation;
  onDone?: () => void;
}) {
  const router = useRouter();
  const isEditing = Boolean(aidStation);

  const [distance, setDistance] = useState(
    aidStation ? (aidStation.distanceOffsetM / 1609.344).toFixed(2) : ""
  );
  const [name, setName] = useState(aidStation?.name ?? "");
  const [waterOnly, setWaterOnly] = useState(aidStation?.waterOnly ?? false);
  const [hasDropBag, setHasDropBag] = useState(aidStation?.hasDropBag ?? false);
  const [crewAccessible, setCrewAccessible] = useState(aidStation?.crewAccessible ?? false);
  const [cutoffHours, setCutoffHours] = useState(
    aidStation?.cutoffTimeSec != null ? String(Math.floor(aidStation.cutoffTimeSec / 3600)) : ""
  );
  const [cutoffMinutes, setCutoffMinutes] = useState(
    aidStation?.cutoffTimeSec != null
      ? String(Math.floor((aidStation.cutoffTimeSec % 3600) / 60))
      : ""
  );
  const [notes, setNotes] = useState(aidStation?.notes ?? "");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);

    const maxMiles = workoutDistanceM / 1609.344;
    const distanceMiles = Math.max(0, Math.min(parseFloat(distance) || 0, maxMiles));
    const distanceOffsetM = distanceMiles * 1609.344;
    const cutoffTimeSec =
      cutoffHours || cutoffMinutes
        ? parseInt(cutoffHours || "0", 10) * 3600 + parseInt(cutoffMinutes || "0", 10) * 60
        : undefined;

    try {
      const res = await fetch(
        isEditing ? `/api/aid-stations/${aidStation!.id}` : "/api/aid-stations",
        {
          method: isEditing ? "PATCH" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            workoutId: isEditing ? undefined : workoutId,
            distanceOffsetM,
            name,
            waterOnly,
            hasDropBag,
            crewAccessible,
            cutoffTimeSec: isEditing && cutoffTimeSec === undefined ? null : cutoffTimeSec,
            notes: isEditing && !notes ? null : notes || undefined,
          }),
        }
      );
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error ? JSON.stringify(body.error) : "Failed to save aid station");
      }

      if (isEditing) {
        onDone?.();
      } else {
        setDistance("");
        setName("");
        setWaterOnly(false);
        setHasDropBag(false);
        setCrewAccessible(false);
        setCutoffHours("");
        setCutoffMinutes("");
        setNotes("");
      }
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save aid station");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-3">
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className={labelClass}>Distance (mi)</label>
          <input
            type="text"
            inputMode="decimal"
            pattern="[0-9]*\.?[0-9]*"
            value={distance}
            onChange={(e) => {
              const v = e.target.value;
              if (/^[0-9]*\.?[0-9]*$/.test(v)) setDistance(v);
            }}
            required
            className={inputClass}
          />
        </div>
        <div>
          <label className={labelClass}>Name</label>
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. Aid Station 1, Water drop, Bag drop"
            required
            className={inputClass}
          />
        </div>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
        <label className={checkboxLabelClass}>
          <input
            type="checkbox"
            checked={waterOnly}
            onChange={(e) => setWaterOnly(e.target.checked)}
          />
          Water only
        </label>
        <label className={checkboxLabelClass}>
          <input
            type="checkbox"
            checked={hasDropBag}
            onChange={(e) => setHasDropBag(e.target.checked)}
          />
          Drop bag
        </label>
        <label className={checkboxLabelClass}>
          <input
            type="checkbox"
            checked={crewAccessible}
            onChange={(e) => setCrewAccessible(e.target.checked)}
          />
          Crew accessible
        </label>
      </div>

      <div>
        <label className={labelClass}>Cutoff time (elapsed hh:mm)</label>
        <div className="mt-1 grid grid-cols-2 gap-3">
          <input
            type="number"
            min={0}
            placeholder="Hours"
            value={cutoffHours}
            onChange={(e) => setCutoffHours(e.target.value)}
            className={inputClass}
          />
          <input
            type="number"
            min={0}
            max={59}
            placeholder="Minutes"
            value={cutoffMinutes}
            onChange={(e) => setCutoffMinutes(e.target.value)}
            className={inputClass}
          />
        </div>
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

      <div className="flex gap-2">
        <button
          type="submit"
          disabled={submitting}
          className="self-start rounded-md bg-forest-700 text-white hover:bg-forest-800 px-4 py-2 text-sm font-medium disabled:opacity-50"
        >
          {submitting ? "Saving…" : isEditing ? "Save changes" : "Add aid station"}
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
