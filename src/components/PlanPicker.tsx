"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

export default function PlanPicker({
  workoutId,
  currentPlanId,
  plans,
}: {
  workoutId: string;
  currentPlanId: string | null;
  currentPlanName: string | null;
  plans: { id: string; name: string }[];
}) {
  const router = useRouter();
  const [value, setValue] = useState(currentPlanId ?? "");
  const [submitting, setSubmitting] = useState(false);

  async function handleChange(e: React.ChangeEvent<HTMLSelectElement>) {
    const next = e.target.value;
    setValue(next);
    setSubmitting(true);
    try {
      await fetch(`/api/workouts/${workoutId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ basedOnPlanId: next || null }),
      });
      router.refresh();
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="flex items-center gap-2 text-sm">
      <label className="text-black/60 dark:text-white/60" htmlFor="based-on-plan">
        Based on plan
      </label>
      <select
        id="based-on-plan"
        value={value}
        onChange={handleChange}
        disabled={submitting}
        className="rounded-md border border-black/15 dark:border-white/20 bg-transparent px-2 py-1 text-sm disabled:opacity-50"
      >
        <option value="">None</option>
        {plans.map((plan) => (
          <option key={plan.id} value={plan.id}>
            {plan.name}
          </option>
        ))}
      </select>
    </div>
  );
}
