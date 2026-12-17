"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Pencil } from "lucide-react";
import { formatDistance, formatOffset, formatVolume } from "@/lib/format";
import TimeDistanceFields, {
  clampToWorkoutBounds,
  toDistanceOffsetM,
  toTimeOffsetSec,
} from "@/components/TimeDistanceFields";
import {
  containerContents,
  routeDistance,
  type InstanceView,
  type NutritionItemLite,
  type PlanWarning,
  type RouteContext,
} from "@/lib/nutritionView";

// What's being carried: each container's packed/filled contents and what's
// left. Consumption itself is logged in the shared Nutrition form/timeline;
// a container's Eat/Drink button just opens that form with it as the source.

const inputClass =
  "mt-1 block w-full rounded-md border border-black/15 dark:border-white/20 bg-transparent px-2 py-1.5 text-sm";
const labelClass = "text-xs font-medium text-black/60 dark:text-white/60";
const buttonClass = "text-sm rounded-md border border-black/15 dark:border-white/20 px-3 py-1.5";

async function readError(res: Response, fallback: string): Promise<string> {
  const body = await res.json().catch(() => ({}));
  return typeof body.error === "string" ? body.error : body.error ? JSON.stringify(body.error) : fallback;
}

function AddContainerForm({
  workoutId,
  containerItems,
  usedContainerIds,
}: {
  workoutId: string;
  containerItems: NutritionItemLite[];
  usedContainerIds: Set<string>;
}) {
  const router = useRouter();
  const availableItems = containerItems.filter((c) => !usedContainerIds.has(c.id));
  const [containerId, setContainerId] = useState(availableItems[0]?.id ?? "");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (containerItems.length === 0) {
    return (
      <p className="text-sm text-black/50 dark:text-white/50">
        Define a container (bottle, flask, vest, belt) on the{" "}
        <a href="/nutrition" className="underline">
          nutrition page
        </a>{" "}
        to track what you carry.
      </p>
    );
  }
  if (availableItems.length === 0) return null;

  const selectedContainerId = availableItems.some((c) => c.id === containerId)
    ? containerId
    : availableItems[0]?.id ?? "";

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch("/api/container-instances", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ workoutId, containerId: selectedContainerId }),
      });
      if (!res.ok) throw new Error(await readError(res, "Failed to add container"));
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to add container");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-2">
      <div className="flex items-end gap-2">
        <select
          value={selectedContainerId}
          onChange={(e) => setContainerId(e.target.value)}
          className="block rounded-md border border-black/15 dark:border-white/20 bg-transparent px-2 py-1.5 text-sm"
        >
          {availableItems.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
        <button type="submit" disabled={submitting} className={`${buttonClass} disabled:opacity-50`}>
          + Carry a container
        </button>
      </div>
      {error && <p className="text-sm text-red-600">{error}</p>}
    </form>
  );
}

/** Packs items into a SOLID container, or fills a LIQUID one with a drink mix. */
function FillForm({
  instance,
  items,
  route,
  fill,
  onDone,
}: {
  instance: InstanceView;
  items: NutritionItemLite[];
  route: RouteContext;
  fill?: InstanceView["events"][number];
  onDone: () => void;
}) {
  const router = useRouter();
  const isLiquid = instance.container.carryMode === "LIQUID";
  const isEditing = Boolean(fill);
  // New fills default to the start of the route: most packing happens before
  // setting off, and a fill with no position would sort after what's eaten.
  const startOr = (v: string) => (isEditing ? v : v || "0");
  const [itemId, setItemId] = useState(fill?.itemId ?? items[0]?.id ?? "");
  const [quantity, setQuantity] = useState(fill?.quantity?.toString() ?? "1");
  const [volumeMl, setVolumeMl] = useState(
    fill?.volumeMl?.toString() ?? (isLiquid && instance.container.servingSize ? String(instance.container.servingSize) : "")
  );
  const t = fill?.timeOffsetSec;
  const [hours, setHours] = useState(startOr(t != null ? String(Math.floor(t / 3600)) : ""));
  const [minutes, setMinutes] = useState(startOr(t != null ? String(Math.floor((t % 3600) / 60)) : ""));
  const [seconds, setSeconds] = useState(startOr(t != null ? String(Math.floor(t % 60)) : ""));
  const [distance, setDistance] = useState(
    fill?.distanceOffsetM != null ? (fill.distanceOffsetM / 1609.344).toFixed(2) : isEditing ? "" : "0.00"
  );
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!isEditing && items.length === 0) {
    return (
      <p className="text-sm text-black/50 dark:text-white/50">
        Define {isLiquid ? "a hydration item (drink mix, water)" : "a food item"} on the nutrition page first.
      </p>
    );
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    const clamped = clampToWorkoutBounds(
      { hours, minutes, seconds, distance },
      route.workoutDurationSec,
      route.workoutDistanceM
    );
    try {
      const res = await fetch(isEditing ? `/api/container-events/${fill!.id}` : "/api/container-events", {
        method: isEditing ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          instanceId: isEditing ? undefined : instance.id,
          itemId,
          quantity: parseFloat(quantity || "0"),
          volumeMl: isLiquid ? parseFloat(volumeMl || "0") : undefined,
          timeOffsetSec: toTimeOffsetSec(clamped),
          distanceOffsetM: toDistanceOffsetM(clamped.distance),
        }),
      });
      if (!res.ok) throw new Error(await readError(res, "Failed to save"));
      onDone();
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="flex flex-col gap-2 rounded-md border border-black/10 dark:border-white/10 p-3"
    >
      <div className="grid grid-cols-2 gap-2">
        <div>
          <label className={labelClass}>{isLiquid ? "Mixed with" : "Item packed"}</label>
          <select value={itemId} onChange={(e) => setItemId(e.target.value)} className={inputClass}>
            {items.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className={labelClass}>{isLiquid ? "Servings of mix" : "How many"}</label>
          <input
            type="number"
            min={0}
            step="any"
            value={quantity}
            onChange={(e) => setQuantity(e.target.value)}
            className={inputClass}
          />
        </div>
      </div>
      {isLiquid && (
        <div>
          <label className={labelClass}>Volume added (ml)</label>
          <input
            type="number"
            min={0}
            step="any"
            required
            value={volumeMl}
            onChange={(e) => setVolumeMl(e.target.value)}
            className={inputClass}
          />
        </div>
      )}
      <TimeDistanceFields
        workoutDurationSec={route.workoutDurationSec}
        workoutDistanceM={route.workoutDistanceM}
        paceCurve={route.paceCurve}
        hours={hours}
        minutes={minutes}
        seconds={seconds}
        distance={distance}
        onHoursChange={setHours}
        onMinutesChange={setMinutes}
        onSecondsChange={setSeconds}
        onDistanceChange={setDistance}
      />
      {error && <p className="text-sm text-red-600">{error}</p>}
      <div className="flex gap-2">
        <button
          type="submit"
          disabled={submitting}
          className="rounded-md bg-foreground text-background px-3 py-1.5 text-sm font-medium disabled:opacity-50"
        >
          {submitting ? "Saving…" : isEditing ? "Save changes" : isLiquid ? "Add fill" : "Add to pack"}
        </button>
        <button type="button" onClick={onDone} className={buttonClass}>
          Cancel
        </button>
      </div>
    </form>
  );
}

function ContainerCard({
  instance,
  hydrationItems,
  packableItems,
  route,
  warnings,
  onConsumeFrom,
}: {
  instance: InstanceView;
  hydrationItems: NutritionItemLite[];
  packableItems: NutritionItemLite[];
  route: RouteContext;
  warnings: PlanWarning[];
  onConsumeFrom: (instanceId: string) => void;
}) {
  const router = useRouter();
  const [adding, setAdding] = useState(false);
  const [editingFillId, setEditingFillId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const isLiquid = instance.container.carryMode === "LIQUID";
  const { contents } = containerContents(instance);
  const fillItems = isLiquid ? hydrationItems : packableItems;
  const fills = [...instance.events].sort((a, b) => routeDistance(a, route) - routeDistance(b, route));

  async function request(url: string, init: RequestInit) {
    setError(null);
    const res = await fetch(url, init);
    if (!res.ok) {
      setError(await readError(res, "Failed"));
      return;
    }
    router.refresh();
  }

  const packMissingAtStart = (w: PlanWarning) =>
    request("/api/container-events", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        instanceId: instance.id,
        itemId: w.itemId,
        quantity: w.requested - w.available,
        timeOffsetSec: 0,
        distanceOffsetM: 0,
      }),
    });

  return (
    <div className="flex flex-col gap-2 rounded-lg border border-black/10 dark:border-white/10 p-3">
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="font-medium">{instance.container.name}</p>
          <p className="text-xs text-black/50 dark:text-white/50">
            {contents.kind === "LIQUID"
              ? `${formatVolume(contents.remainingMl)}${
                  instance.container.servingSize != null ? ` / ${formatVolume(instance.container.servingSize)}` : ""
                } left · ${formatVolume(contents.drunkMl)} drunk`
              : contents.perItem.length === 0
              ? "Nothing packed yet"
              : contents.perItem
                  .map((i) => `${i.name} ${i.remaining}/${i.packed} left`)
                  .join(" · ")}
          </p>
        </div>
        <button
          onClick={() =>
            request(`/api/container-instances/${instance.id}`, { method: "DELETE" })
          }
          className="text-xs text-red-600 hover:underline shrink-0"
        >
          Remove
        </button>
      </div>

      {warnings.map((w) => (
        <div
          key={w.eventId}
          className="flex flex-wrap items-center gap-2 rounded-md bg-amber-500/10 px-2 py-1.5 text-xs text-amber-700 dark:text-amber-400"
        >
          <span>
            ⚠ Runs short {w.distanceOffsetM != null ? `at ${formatDistance(w.distanceOffsetM)}` : ""}:{" "}
            {w.unit === "ml"
              ? `${formatVolume(w.requested)} planned, ${formatVolume(w.available)} left`
              : `${w.requested} ${w.name} planned, ${w.available} left`}
          </span>
          {w.unit === "servings" && w.itemId ? (
            <button onClick={() => packMissingAtStart(w)} className="underline">
              Pack {w.requested - w.available} more at the start
            </button>
          ) : (
            <span>Plan a refill before then.</span>
          )}
        </div>
      ))}

      <div className="flex flex-wrap gap-2">
        <button onClick={() => setAdding(!adding)} className={buttonClass}>
          {isLiquid ? "+ Fill" : "+ Pack"}
        </button>
        <button onClick={() => onConsumeFrom(instance.id)} className={buttonClass}>
          {isLiquid ? "Drink from it" : "Eat from it"}
        </button>
      </div>

      {adding && (
        <FillForm instance={instance} items={fillItems} route={route} onDone={() => setAdding(false)} />
      )}

      {error && <p className="text-sm text-red-600">{error}</p>}

      {fills.length > 0 && (
        <ul className="flex flex-col gap-1 text-sm">
          {fills.map((fill) =>
            editingFillId === fill.id ? (
              <li key={fill.id}>
                <FillForm
                  instance={instance}
                  items={fillItems}
                  route={route}
                  fill={fill}
                  onDone={() => setEditingFillId(null)}
                />
              </li>
            ) : (
              <li key={fill.id} className="flex items-center justify-between text-black/70 dark:text-white/70">
                <span>
                  {isLiquid
                    ? `Filled ${formatVolume(fill.volumeMl ?? 0)}${fill.item ? ` with ${fill.quantity}× ${fill.item.name}` : ""}`
                    : `Packed ${fill.quantity}× ${fill.item?.name ?? "item"}`}
                  {" · "}
                  {formatOffset(fill.timeOffsetSec, fill.distanceOffsetM)}
                </span>
                <span className="flex items-center gap-2 shrink-0 ml-2">
                  <button
                    onClick={() => setEditingFillId(fill.id)}
                    aria-label="Edit"
                    title="Edit"
                    className="text-black/50 dark:text-white/50 hover:text-foreground"
                  >
                    <Pencil size={14} />
                  </button>
                  <button
                    onClick={() => request(`/api/container-events/${fill.id}`, { method: "DELETE" })}
                    className="text-xs text-red-600 hover:underline"
                  >
                    Remove
                  </button>
                </span>
              </li>
            )
          )}
        </ul>
      )}
    </div>
  );
}

export default function CarryingStrip({
  workoutId,
  route,
  containerItems,
  hydrationItems,
  packableItems,
  instances,
  warnings,
  onConsumeFrom,
}: {
  workoutId: string;
  route: RouteContext;
  containerItems: NutritionItemLite[];
  hydrationItems: NutritionItemLite[];
  packableItems: NutritionItemLite[];
  instances: InstanceView[];
  warnings: PlanWarning[];
  onConsumeFrom: (instanceId: string) => void;
}) {
  return (
    <div className="flex flex-col gap-3">
      {instances.length > 0 && (
        <div className="grid gap-3 md:grid-cols-2">
          {instances.map((instance) => (
            <ContainerCard
              key={instance.id}
              instance={instance}
              hydrationItems={hydrationItems}
              packableItems={packableItems}
              route={route}
              warnings={warnings.filter((w) => w.instanceId === instance.id)}
              onConsumeFrom={onConsumeFrom}
            />
          ))}
        </div>
      )}
      <AddContainerForm
        workoutId={workoutId}
        containerItems={containerItems}
        usedContainerIds={new Set(instances.map((i) => i.container.id))}
      />
    </div>
  );
}
