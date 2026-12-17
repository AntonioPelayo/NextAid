"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Pencil } from "lucide-react";

export default function WorkoutNameEditor({
  workoutId,
  name,
}: {
  workoutId: string;
  name: string;
}) {
  const router = useRouter();
  const [isEditing, setIsEditing] = useState(false);
  const [value, setValue] = useState(name);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!value.trim()) return;
    setSubmitting(true);
    try {
      await fetch(`/api/workouts/${workoutId}`, {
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
      <form onSubmit={handleSubmit} className="flex items-center gap-2">
        <input
          autoFocus
          value={value}
          onChange={(e) => setValue(e.target.value)}
          className="text-3xl font-semibold tracking-tight bg-transparent border-b border-black/20 dark:border-white/30 focus:outline-none"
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
            setValue(name);
            setIsEditing(false);
          }}
          className="text-sm rounded-md border border-black/15 dark:border-white/20 px-3 py-1"
        >
          Cancel
        </button>
      </form>
    );
  }

  return (
    <div className="flex items-center gap-2">
      <h1 className="text-3xl font-semibold tracking-tight">{name}</h1>
      <button
        onClick={() => setIsEditing(true)}
        aria-label="Edit name"
        title="Edit name"
        className="text-black/50 dark:text-white/50 hover:text-foreground"
      >
        <Pencil size={16} />
      </button>
    </div>
  );
}
