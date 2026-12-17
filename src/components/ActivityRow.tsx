"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Check, Pencil } from "lucide-react";
import RouteOutline from "@/components/RouteOutline";
import DeleteWorkoutButton from "@/components/DeleteWorkoutButton";

export type ActivityRowData = {
  id: string;
  name: string;
  route: [number, number][];
  date: string;
  distance: string;
  time: string;
  gain: string;
  /** Actual intake per hour: carbs ("54 g/hr"), or water for drink-only runs; null when nothing is logged. */
  fueling: { kind: "carbs" | "water" | "logged"; label: string } | null;
  plan: { id: string; name: string } | null;
};

const cell = "px-3 py-2.5";

export default function ActivityRow({ activity }: { activity: ActivityRowData }) {
  const router = useRouter();
  const [isEditing, setIsEditing] = useState(false);
  const [value, setValue] = useState(activity.name);
  const [submitting, setSubmitting] = useState(false);
  const href = `/workouts/${activity.id}`;

  async function handleRename(e: React.FormEvent) {
    e.preventDefault();
    if (!value.trim()) return;
    setSubmitting(true);
    try {
      await fetch(`/api/workouts/${activity.id}`, {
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

  return (
    <tr className="group border-t border-black/5 hover:bg-forest-50/60">
      <td className={`${cell} pl-4`}>
        {isEditing ? (
          <form onSubmit={handleRename} className="flex items-center gap-2">
            <RouteOutline route={activity.route} size={44} className="shrink-0" />
            <input
              autoFocus
              value={value}
              onChange={(e) => setValue(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Escape") {
                  setValue(activity.name);
                  setIsEditing(false);
                }
              }}
              className="min-w-0 flex-1 border-b border-black/20 bg-transparent font-semibold focus:outline-none"
            />
            <button
              type="submit"
              disabled={submitting}
              className="rounded-md bg-forest-700 px-2.5 py-1 text-xs text-white hover:bg-forest-800 disabled:opacity-50"
            >
              Save
            </button>
          </form>
        ) : (
          <Link href={href} className="flex items-center gap-3">
            <RouteOutline route={activity.route} size={44} className="shrink-0" />
            <span className="font-semibold group-hover:underline">{activity.name}</span>
          </Link>
        )}
      </td>
      <td className={`${cell} whitespace-nowrap text-black/60`}>{activity.date}</td>
      <td className={`${cell} whitespace-nowrap text-right tabular-nums`}>{activity.distance}</td>
      <td className={`${cell} whitespace-nowrap text-right tabular-nums`}>{activity.time}</td>
      <td className={`${cell} whitespace-nowrap text-right tabular-nums`}>{activity.gain}</td>
      <td className={cell}>
        {activity.fueling ? (
          <span
            className={`whitespace-nowrap rounded-full px-2.5 py-0.5 text-sm font-semibold tabular-nums ${
              activity.fueling.kind === "water"
                ? "bg-blue-100 text-[#1f4f8f]"
                : activity.fueling.kind === "carbs"
                ? "bg-orange-100 text-[#b4560f]"
                : "bg-black/5 text-black/60"
            }`}
          >
            {activity.fueling.label}
          </span>
        ) : (
          <span className="whitespace-nowrap rounded-full border border-dashed border-black/30 px-2.5 py-0.5 text-sm text-black/60">
            Not logged
          </span>
        )}
      </td>
      <td className={cell}>
        {activity.plan ? (
          <Link
            href={`/plans/${activity.plan.id}`}
            className="inline-flex max-w-56 items-center gap-1 truncate rounded-full bg-forest-100 px-2.5 py-0.5 text-sm text-forest-800 hover:bg-forest-200"
          >
            <Check size={14} className="shrink-0" aria-hidden />
            <span className="truncate">{activity.plan.name}</span>
          </Link>
        ) : (
          <span className="text-sm text-black/50">No plan</span>
        )}
      </td>
      <td className={`${cell} pr-3`}>
        <div className="flex justify-end gap-0.5 opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100">
          <button
            onClick={() => setIsEditing(true)}
            aria-label={`Rename ${activity.name}`}
            title="Rename"
            className="rounded p-1 text-black/40 hover:bg-black/5 hover:text-black"
          >
            <Pencil size={14} />
          </button>
          <DeleteWorkoutButton id={activity.id} name={activity.name} />
        </div>
      </td>
    </tr>
  );
}
