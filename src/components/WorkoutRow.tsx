"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Pencil } from "lucide-react";
import { formatDistance, formatDuration } from "@/lib/format";

type WorkoutListItem = {
  id: string;
  name: string;
  distanceM: number;
  durationSec: number;
  startedAt: Date | null;
  uploadedAt: Date;
};

export default function WorkoutRow({
  workout,
  basePath = "/workouts",
}: {
  workout: WorkoutListItem;
  basePath?: string;
}) {
  const router = useRouter();
  const [isEditing, setIsEditing] = useState(false);
  const [value, setValue] = useState(workout.name);
  const [submitting, setSubmitting] = useState(false);

  async function handleDelete() {
    if (!confirm(`Delete "${workout.name}"? This cannot be undone.`)) return;
    await fetch(`/api/workouts/${workout.id}`, { method: "DELETE" });
    router.refresh();
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!value.trim()) return;
    setSubmitting(true);
    try {
      await fetch(`/api/workouts/${workout.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: value.trim() }),
      });
      setIsEditing(false);
      router.refresh();
    } finally {
      setSubmitting(false);
    }
  }

  if (isEditing) {
    return (
      <li className="px-4 py-3">
        <form onSubmit={handleSubmit} className="flex items-center gap-2">
          <input
            autoFocus
            value={value}
            onChange={(e) => setValue(e.target.value)}
            className="flex-1 bg-transparent border-b border-black/20 dark:border-white/30 focus:outline-none"
          />
          <button
            type="submit"
            disabled={submitting}
            className="text-sm rounded-md bg-forest-700 text-white hover:bg-forest-800 px-3 py-1 disabled:opacity-50"
          >
            Save
          </button>
          <button
            type="button"
            onClick={() => {
              setValue(workout.name);
              setIsEditing(false);
            }}
            className="text-sm rounded-md border border-black/15 dark:border-white/20 px-3 py-1"
          >
            Cancel
          </button>
        </form>
      </li>
    );
  }

  return (
    <li className="flex items-center justify-between px-4 py-3 hover:bg-black/5 dark:hover:bg-white/5">
      <Link
        href={`${basePath}/${workout.id}`}
        className="flex flex-1 items-center justify-between gap-4"
      >
        <div>
          <p className="font-medium">{workout.name}</p>
          <p className="text-xs text-black/50 dark:text-white/50">
            {(workout.startedAt ?? workout.uploadedAt).toLocaleDateString()}
          </p>
        </div>
        <div className="text-sm text-black/70 dark:text-white/70 text-right">
          <p>{formatDistance(workout.distanceM)}</p>
          <p>{formatDuration(workout.durationSec)}</p>
        </div>
      </Link>
      <button
        onClick={() => setIsEditing(true)}
        aria-label="Edit name"
        title="Edit name"
        className="ml-4 shrink-0 text-black/50 dark:text-white/50 hover:text-foreground"
      >
        <Pencil size={14} />
      </button>
      <button
        onClick={handleDelete}
        className="ml-2 shrink-0 text-xs text-red-600 hover:underline"
      >
        Remove
      </button>
    </li>
  );
}
