"use client";

import { useRouter } from "next/navigation";
import { Trash2 } from "lucide-react";

export default function DeleteWorkoutButton({ id, name }: { id: string; name: string }) {
  const router = useRouter();

  async function handleDelete() {
    if (!confirm(`Delete "${name}"? This cannot be undone.`)) return;
    await fetch(`/api/workouts/${id}`, { method: "DELETE" });
    router.refresh();
  }

  return (
    <button
      onClick={handleDelete}
      aria-label={`Delete ${name}`}
      title="Delete"
      className="rounded p-1 text-black/40 hover:bg-red-500/10 hover:text-red-600"
    >
      <Trash2 size={14} />
    </button>
  );
}
