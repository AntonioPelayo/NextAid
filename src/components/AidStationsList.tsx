"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Pencil, Droplet } from "lucide-react";
import { formatDistance, formatDuration } from "@/lib/format";
import AidStationForm from "@/components/AidStationForm";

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

const BADGES: { key: keyof AidStation; label: string }[] = [
  { key: "hasDropBag", label: "Drop bag" },
  { key: "crewAccessible", label: "Crew accessible" },
];

function AidStationRow({
  workoutId,
  workoutDistanceM,
  aidStation,
  distanceToNextM,
  isLast,
}: {
  workoutId: string;
  workoutDistanceM: number;
  aidStation: AidStation;
  distanceToNextM: number;
  isLast: boolean;
}) {
  const router = useRouter();
  const [isEditing, setIsEditing] = useState(false);

  async function handleDelete() {
    if (!confirm(`Remove "${aidStation.name}"?`)) return;
    await fetch(`/api/aid-stations/${aidStation.id}`, { method: "DELETE" });
    router.refresh();
  }

  if (isEditing) {
    return (
      <li className="rounded-md border border-black/10 dark:border-white/10 p-3">
        <AidStationForm
          workoutId={workoutId}
          workoutDistanceM={workoutDistanceM}
          aidStation={aidStation}
          onDone={() => setIsEditing(false)}
        />
      </li>
    );
  }

  const activeBadges = BADGES.filter((b) => aidStation[b.key]);

  return (
    <li className="rounded-md border border-black/10 dark:border-white/10 px-3 py-2 text-sm">
      <div className="flex items-center justify-between gap-2">
        <span className="font-medium flex items-center gap-1.5">
          {aidStation.waterOnly && (
            <Droplet size={14} className="text-sky-500 shrink-0" fill="currentColor" />
          )}
          {aidStation.name}
        </span>
        <div className="flex items-center gap-2 shrink-0">
          <span className="text-black/50 dark:text-white/50">
            {formatDistance(aidStation.distanceOffsetM)}
          </span>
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

      <div className="mt-1 text-black/50 dark:text-white/50">
        {formatDistance(distanceToNextM)} to {isLast ? "finish" : "next aid"}
        {aidStation.cutoffTimeSec != null && ` · Cutoff ${formatDuration(aidStation.cutoffTimeSec)}`}
      </div>

      {activeBadges.length > 0 && (
        <div className="mt-1.5 flex flex-wrap gap-1.5">
          {activeBadges.map((b) => (
            <span
              key={b.key}
              className="rounded-full bg-black/5 dark:bg-white/10 px-2 py-0.5 text-xs text-black/60 dark:text-white/60"
            >
              {b.label}
            </span>
          ))}
        </div>
      )}

      {aidStation.notes && <p className="mt-1">{aidStation.notes}</p>}
    </li>
  );
}

export default function AidStationsList({
  workoutId,
  workoutDistanceM,
  aidStations,
}: {
  workoutId: string;
  workoutDistanceM: number;
  aidStations: AidStation[];
}) {
  if (aidStations.length === 0) {
    return (
      <p className="text-sm text-black/50 dark:text-white/50">
        No aid stations added yet.
      </p>
    );
  }

  const sorted = [...aidStations].sort((a, b) => a.distanceOffsetM - b.distanceOffsetM);

  return (
    <ul className="flex flex-col gap-2">
      {sorted.map((aidStation, i) => {
        const isLast = i === sorted.length - 1;
        const nextDistanceM = isLast ? workoutDistanceM : sorted[i + 1].distanceOffsetM;
        return (
          <AidStationRow
            key={aidStation.id}
            workoutId={workoutId}
            workoutDistanceM={workoutDistanceM}
            aidStation={aidStation}
            distanceToNextM={Math.max(0, nextDistanceM - aidStation.distanceOffsetM)}
            isLast={isLast}
          />
        );
      })}
    </ul>
  );
}
