"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

/** "2027-06-12T06:00" in local time, the format a datetime-local input uses. */
function toLocalInput(date: Date | null): string {
  if (!date) return "";
  const d = new Date(date);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

// The race's start, on a plan. It puts the plan under "Upcoming" with a
// countdown on the plans list; later it gives planned clock times.
export default function PlanStartEditor({ workoutId, plannedStartAt }: { workoutId: string; plannedStartAt: Date | null }) {
  const router = useRouter();
  const [value, setValue] = useState(() => toLocalInput(plannedStartAt));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save(next: string) {
    if (next === toLocalInput(plannedStartAt)) return;
    setSaving(true);
    setError(null);
    try {
      const res = await fetch(`/api/workouts/${workoutId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ plannedStartAt: next ? new Date(next).toISOString() : null }),
      });
      if (!res.ok) throw new Error("Couldn't save the race start");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't save the race start");
    } finally {
      setSaving(false);
    }
  }

  return (
    <span className="inline-flex items-center gap-2">
      <label htmlFor="plan-start" className="text-black/60">
        Race start
      </label>
      <input
        id="plan-start"
        type="datetime-local"
        value={value}
        disabled={saving}
        onChange={(e) => setValue(e.target.value)}
        onBlur={(e) => save(e.target.value)}
        className="rounded-md border border-black/15 bg-white px-2 py-1 text-sm disabled:opacity-50"
      />
      {error && <span className="text-red-600">{error}</span>}
    </span>
  );
}
