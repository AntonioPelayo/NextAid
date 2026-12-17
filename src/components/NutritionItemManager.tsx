"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Pencil } from "lucide-react";

type Category = "FOOD" | "HYDRATION" | "CONTAINER";
type CarryMode = "LIQUID" | "SOLID";

type NutritionItem = {
  id: string;
  category: Category;
  subtype: string;
  name: string;
  brand: string | null;
  carryMode: CarryMode | null;
  servingSize: number | null;
  servingUnit: string | null;
  calories: number | null;
  carbsG: number | null;
  proteinG: number | null;
  fatG: number | null;
  sodiumMg: number | null;
  caffeineMg: number | null;
  notes: string | null;
};

const SUBTYPES: Record<Category, string[]> = {
  FOOD: ["gel", "bar", "chew", "block", "real_food", "other"],
  HYDRATION: ["drink_mix", "electrolyte", "water", "other"],
  CONTAINER: ["bottle", "flask", "bladder", "vest", "belt", "other"],
};

const LIQUID_SUBTYPES = new Set(["bottle", "flask", "bladder"]);

function defaultCarryModeFor(subtype: string): CarryMode {
  return LIQUID_SUBTYPES.has(subtype) ? "LIQUID" : "SOLID";
}

const SERVING_UNIT_SUGGESTIONS: Record<Category, string[]> = {
  FOOD: ["bar", "gel", "packet", "chew", "piece"],
  HYDRATION: ["scoop", "packet", "ml", "oz", "g"],
  CONTAINER: ["ml", "oz", "L"],
};

const CATEGORY_LABEL: Record<Category, string> = {
  FOOD: "Food",
  HYDRATION: "Hydration",
  CONTAINER: "Containers",
};

function ItemForm({
  category,
  item,
  onDone,
}: {
  category: Category;
  item?: NutritionItem;
  onDone?: () => void;
}) {
  const router = useRouter();
  const [subtype, setSubtype] = useState(item?.subtype ?? SUBTYPES[category][0]);
  const [carryMode, setCarryMode] = useState<CarryMode>(
    item?.carryMode ?? defaultCarryModeFor(item?.subtype ?? SUBTYPES[category][0])
  );
  const [brand, setBrand] = useState(item?.brand ?? "");
  const [name, setName] = useState(item?.name ?? "");
  const [servingSize, setServingSize] = useState(item?.servingSize?.toString() ?? "");
  const [servingUnit, setServingUnit] = useState(item?.servingUnit ?? "");
  const [calories, setCalories] = useState(item?.calories?.toString() ?? "");
  const [carbsG, setCarbsG] = useState(item?.carbsG?.toString() ?? "");
  const [proteinG, setProteinG] = useState(item?.proteinG?.toString() ?? "");
  const [fatG, setFatG] = useState(item?.fatG?.toString() ?? "");
  const [sodiumMg, setSodiumMg] = useState(item?.sodiumMg?.toString() ?? "");
  const [caffeineMg, setCaffeineMg] = useState(item?.caffeineMg?.toString() ?? "");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isEditing = Boolean(item);
  const showNutritionFacts = category !== "CONTAINER";

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch(
        isEditing ? `/api/nutrition-items/${item!.id}` : "/api/nutrition-items",
        {
          method: isEditing ? "PATCH" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            category,
            subtype,
            name,
            brand: brand || undefined,
            carryMode: category === "CONTAINER" ? carryMode : undefined,
            servingSize: servingSize ? parseFloat(servingSize) : undefined,
            servingUnit: servingUnit || undefined,
            calories: calories ? parseInt(calories, 10) : undefined,
            carbsG: carbsG ? parseFloat(carbsG) : undefined,
            proteinG: proteinG ? parseFloat(proteinG) : undefined,
            fatG: fatG ? parseFloat(fatG) : undefined,
            sodiumMg: sodiumMg ? parseFloat(sodiumMg) : undefined,
            caffeineMg: caffeineMg ? parseFloat(caffeineMg) : undefined,
          }),
        }
      );
      if (!res.ok) throw new Error(isEditing ? "Failed to save item" : "Failed to add item");

      if (isEditing) {
        onDone?.();
      } else {
        setBrand("");
        setName("");
        setServingSize("");
        setServingUnit("");
        setCalories("");
        setCarbsG("");
        setProteinG("");
        setFatG("");
        setSodiumMg("");
        setCaffeineMg("");
      }
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong");
    } finally {
      setSubmitting(false);
    }
  }

  const inputClass =
    "mt-1 block w-full rounded-md border border-black/15 dark:border-white/20 bg-transparent px-2 py-1.5 text-sm";
  const labelClass = "text-xs font-medium text-black/60 dark:text-white/60";
  const datalistId = `serving-units-${category}-${item?.id ?? "new"}`;

  return (
    <form
      onSubmit={handleSubmit}
      className="flex flex-col gap-3 rounded-lg border border-black/10 dark:border-white/10 p-4"
    >
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
        <div>
          <label className={labelClass}>Type</label>
          <select
            value={subtype}
            onChange={(e) => setSubtype(e.target.value)}
            className={inputClass}
          >
            {SUBTYPES[category].map((s) => (
              <option key={s} value={s}>
                {s.replace("_", " ")}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className={labelClass}>Brand</label>
          <input
            value={brand}
            onChange={(e) => setBrand(e.target.value)}
            placeholder="optional"
            className={inputClass}
          />
        </div>
        <div>
          <label className={labelClass}>Name</label>
          <input
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. Vanilla Bean Gel"
            className={inputClass}
          />
        </div>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div>
          <label className={labelClass}>Serving size</label>
          <input
            type="number"
            min={0}
            step="any"
            value={servingSize}
            onChange={(e) => setServingSize(e.target.value)}
            placeholder="e.g. 1"
            className={inputClass}
          />
        </div>
        <div>
          <label className={labelClass}>Serving unit</label>
          <input
            list={datalistId}
            value={servingUnit}
            onChange={(e) => setServingUnit(e.target.value)}
            placeholder="e.g. scoop"
            className={inputClass}
          />
          <datalist id={datalistId}>
            {SERVING_UNIT_SUGGESTIONS[category].map((u) => (
              <option key={u} value={u} />
            ))}
          </datalist>
        </div>
      </div>

      {showNutritionFacts && (
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
          <div>
            <label className={labelClass}>Calories</label>
            <input
              type="number"
              min={0}
              value={calories}
              onChange={(e) => setCalories(e.target.value)}
              placeholder="optional"
              className={inputClass}
            />
          </div>
          <div>
            <label className={labelClass}>Carbs (g)</label>
            <input
              type="number"
              min={0}
              step="any"
              value={carbsG}
              onChange={(e) => setCarbsG(e.target.value)}
              placeholder="optional"
              className={inputClass}
            />
          </div>
          <div>
            <label className={labelClass}>Protein (g)</label>
            <input
              type="number"
              min={0}
              step="any"
              value={proteinG}
              onChange={(e) => setProteinG(e.target.value)}
              placeholder="optional"
              className={inputClass}
            />
          </div>
          <div>
            <label className={labelClass}>Fat (g)</label>
            <input
              type="number"
              min={0}
              step="any"
              value={fatG}
              onChange={(e) => setFatG(e.target.value)}
              placeholder="optional"
              className={inputClass}
            />
          </div>
          <div>
            <label className={labelClass}>Sodium (mg)</label>
            <input
              type="number"
              min={0}
              step="any"
              value={sodiumMg}
              onChange={(e) => setSodiumMg(e.target.value)}
              placeholder="optional"
              className={inputClass}
            />
          </div>
          <div>
            <label className={labelClass}>Caffeine (mg)</label>
            <input
              type="number"
              min={0}
              step="any"
              value={caffeineMg}
              onChange={(e) => setCaffeineMg(e.target.value)}
              placeholder="optional"
              className={inputClass}
            />
          </div>
        </div>
      )}

      {error && <p className="text-sm text-red-600">{error}</p>}

      <div className="flex gap-2">
        <button
          type="submit"
          disabled={submitting}
          className="self-start rounded-md bg-forest-700 text-white hover:bg-forest-800 px-4 py-2 text-sm font-medium disabled:opacity-50"
        >
          {submitting ? "Saving…" : isEditing ? "Save changes" : "Add item"}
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

function ItemRow({ item }: { item: NutritionItem }) {
  const router = useRouter();
  const [isEditing, setIsEditing] = useState(false);

  async function handleDelete() {
    await fetch(`/api/nutrition-items/${item.id}`, { method: "DELETE" });
    router.refresh();
  }

  if (isEditing) {
    return (
      <li className="p-3">
        <ItemForm category={item.category} item={item} onDone={() => setIsEditing(false)} />
      </li>
    );
  }

  const macros = [
    item.calories != null ? `${item.calories} cal` : null,
    item.carbsG != null ? `${item.carbsG}g carbs` : null,
    item.proteinG != null ? `${item.proteinG}g protein` : null,
    item.fatG != null ? `${item.fatG}g fat` : null,
    item.sodiumMg != null ? `${item.sodiumMg}mg sodium` : null,
    item.caffeineMg != null ? `${item.caffeineMg}mg caffeine` : null,
  ].filter(Boolean);

  return (
    <li className="flex items-center justify-between px-3 py-2 text-sm">
      <div>
        <span className="font-medium">
          {item.brand ? `${item.brand} ` : ""}
          {item.name}
        </span>
        <span className="text-black/40 dark:text-white/40">
          {" "}
          · {item.subtype.replace("_", " ")}
        </span>
        {item.servingSize != null && (
          <span className="text-black/40 dark:text-white/40">
            {" "}
            · {item.servingSize} {item.servingUnit ?? ""} / serving
          </span>
        )}
        {macros.length > 0 && (
          <div className="text-black/50 dark:text-white/50 text-xs mt-0.5">
            {macros.join(" · ")}
          </div>
        )}
      </div>
      <div className="flex items-center gap-3 shrink-0 ml-3">
        <button
          onClick={() => setIsEditing(true)}
          aria-label="Edit"
          title="Edit"
          className="text-black/50 dark:text-white/50 hover:text-foreground"
        >
          <Pencil size={14} />
        </button>
        <button
          onClick={handleDelete}
          className="text-xs text-red-600 hover:underline"
        >
          Remove
        </button>
      </div>
    </li>
  );
}

function ItemList({ items }: { items: NutritionItem[] }) {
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
        <ItemRow key={item.id} item={item} />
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
  const [active, setActive] = useState<Category>("FOOD");

  return (
    <div className="flex flex-col gap-4">
      <div className="flex gap-1 border-b border-black/10 dark:border-white/10">
        {categories.map((category) => (
          <button
            key={category}
            onClick={() => setActive(category)}
            className={`px-4 py-2 text-sm font-medium border-b-2 -mb-px ${
              active === category
                ? "border-foreground"
                : "border-transparent text-black/50 dark:text-white/50 hover:text-foreground"
            }`}
          >
            {CATEGORY_LABEL[category]}
          </button>
        ))}
      </div>

      <div className="flex flex-col gap-3">
        <ItemForm key={active} category={active} />
        <ItemList items={items.filter((i) => i.category === active)} />
      </div>
    </div>
  );
}
