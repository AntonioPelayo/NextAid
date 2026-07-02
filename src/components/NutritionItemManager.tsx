"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

type Category = "FOOD" | "HYDRATION" | "CONTAINER";

type NutritionItem = {
  id: string;
  category: Category;
  subtype: string;
  name: string;
  brand: string | null;
  notes: string | null;
};

const SUBTYPES: Record<Category, string[]> = {
  FOOD: ["gel", "bar", "chew", "block", "real_food", "other"],
  HYDRATION: ["drink_mix", "electrolyte", "water", "other"],
  CONTAINER: ["bottle", "flask", "bladder", "other"],
};

const CATEGORY_LABEL: Record<Category, string> = {
  FOOD: "Food",
  HYDRATION: "Hydration",
  CONTAINER: "Containers",
};

function AddItemForm({ category }: { category: Category }) {
  const router = useRouter();
  const [subtype, setSubtype] = useState(SUBTYPES[category][0]);
  const [name, setName] = useState("");
  const [brand, setBrand] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch("/api/nutrition-items", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          category,
          subtype,
          name,
          brand: brand || undefined,
        }),
      });
      if (!res.ok) throw new Error("Failed to add item");
      setName("");
      setBrand("");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to add item");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-wrap items-end gap-2">
      <div>
        <label className="text-xs font-medium text-black/60 dark:text-white/60">
          Type
        </label>
        <select
          value={subtype}
          onChange={(e) => setSubtype(e.target.value)}
          className="mt-1 block rounded-md border border-black/15 dark:border-white/20 bg-transparent px-2 py-1.5 text-sm"
        >
          {SUBTYPES[category].map((s) => (
            <option key={s} value={s}>
              {s.replace("_", " ")}
            </option>
          ))}
        </select>
      </div>
      <div>
        <label className="text-xs font-medium text-black/60 dark:text-white/60">
          Name
        </label>
        <input
          required
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="e.g. Vanilla Bean Gel"
          className="mt-1 block rounded-md border border-black/15 dark:border-white/20 bg-transparent px-2 py-1.5 text-sm"
        />
      </div>
      <div>
        <label className="text-xs font-medium text-black/60 dark:text-white/60">
          Brand
        </label>
        <input
          value={brand}
          onChange={(e) => setBrand(e.target.value)}
          placeholder="optional"
          className="mt-1 block rounded-md border border-black/15 dark:border-white/20 bg-transparent px-2 py-1.5 text-sm"
        />
      </div>
      <button
        type="submit"
        disabled={submitting}
        className="rounded-md bg-foreground text-background px-3 py-1.5 text-sm font-medium disabled:opacity-50"
      >
        Add
      </button>
      {error && <p className="text-sm text-red-600 w-full">{error}</p>}
    </form>
  );
}

function ItemList({ items }: { items: NutritionItem[] }) {
  const router = useRouter();

  async function handleDelete(id: string) {
    await fetch(`/api/nutrition-items/${id}`, { method: "DELETE" });
    router.refresh();
  }

  if (items.length === 0) {
    return (
      <p className="text-sm text-black/50 dark:text-white/50">
        Nothing defined yet.
      </p>
    );
  }

  return (
    <ul className="flex flex-col divide-y divide-black/10 dark:divide-white/10 border border-black/10 dark:border-white/10 rounded-lg overflow-hidden">
      {items.map((item) => (
        <li
          key={item.id}
          className="flex items-center justify-between px-3 py-2 text-sm"
        >
          <div>
            <span className="font-medium">{item.name}</span>
            {item.brand && (
              <span className="text-black/50 dark:text-white/50"> · {item.brand}</span>
            )}
            <span className="text-black/40 dark:text-white/40">
              {" "}
              · {item.subtype.replace("_", " ")}
            </span>
          </div>
          <button
            onClick={() => handleDelete(item.id)}
            className="text-xs text-red-600 hover:underline"
          >
            Remove
          </button>
        </li>
      ))}
    </ul>
  );
}

export default function NutritionItemManager({
  items,
}: {
  items: NutritionItem[];
}) {
  const categories: Category[] = ["FOOD", "HYDRATION", "CONTAINER"];

  return (
    <div className="flex flex-col gap-8">
      {categories.map((category) => (
        <section key={category} className="flex flex-col gap-3">
          <h2 className="text-lg font-medium">{CATEGORY_LABEL[category]}</h2>
          <AddItemForm category={category} />
          <ItemList items={items.filter((i) => i.category === category)} />
        </section>
      ))}
    </div>
  );
}
