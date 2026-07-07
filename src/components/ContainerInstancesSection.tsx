"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Pencil } from "lucide-react";
import {
  computeContainerState,
  computeSolidInventoryState,
  type ContainerEventInput,
} from "@/lib/containerMath";
import { formatOffset, formatVolume } from "@/lib/format";
import TimeDistanceFields, {
  clampToWorkoutBounds,
  toDistanceOffsetM,
  toTimeOffsetSec,
} from "@/components/TimeDistanceFields";
import type { PaceCurvePoint } from "@/lib/routeGeo";

type NutritionItemLite = {
  id: string;
  name: string;
  category: "FOOD" | "HYDRATION" | "CONTAINER";
  carryMode: "LIQUID" | "SOLID" | null;
  servingSize: number | null;
  servingUnit: string | null;
  calories: number | null;
  carbsG: number | null;
  proteinG: number | null;
  fatG: number | null;
  sodiumMg: number | null;
  caffeineMg: number | null;
};

type ContainerInstance = {
  id: string;
  container: NutritionItemLite;
  events: (ContainerEventInput & { notes: string | null })[];
};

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
        Define a container on the{" "}
        <a href="/nutrition" className="underline">
          nutrition page
        </a>{" "}
        first.
      </p>
    );
  }

  if (availableItems.length === 0) {
    return (
      <p className="text-sm text-black/50 dark:text-white/50">
        Every defined container is already added to this activity. Define another on the{" "}
        <a href="/nutrition" className="underline">
          nutrition page
        </a>{" "}
        if you&apos;re carrying a second one.
      </p>
    );
  }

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
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(typeof body.error === "string" ? body.error : "Failed to add container");
      }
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
        <div>
          <label className="text-xs font-medium text-black/60 dark:text-white/60">
            Container
          </label>
          <select
            value={selectedContainerId}
            onChange={(e) => setContainerId(e.target.value)}
            className="mt-1 block rounded-md border border-black/15 dark:border-white/20 bg-transparent px-2 py-1.5 text-sm"
          >
            {availableItems.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
                {c.servingSize != null ? ` (${c.servingSize} ${c.servingUnit ?? ""})` : ""}
              </option>
            ))}
          </select>
        </div>
        <button
          type="submit"
          disabled={submitting}
          className="rounded-md bg-foreground text-background px-3 py-1.5 text-sm font-medium disabled:opacity-50"
        >
          Add to activity
        </button>
      </div>
      {error && <p className="text-sm text-red-600">{error}</p>}
    </form>
  );
}

function LiquidEventForm({
  instanceId,
  hydrationItems,
  type,
  currentVolumeMl,
  workoutDurationSec,
  workoutDistanceM,
  paceCurve,
  event,
  onDone,
}: {
  instanceId: string;
  hydrationItems: NutritionItemLite[];
  type: "FILL" | "DRINK";
  currentVolumeMl: number;
  workoutDurationSec: number;
  workoutDistanceM: number;
  paceCurve: PaceCurvePoint[] | null;
  event?: ContainerEventInput & { notes: string | null };
  onDone: () => void;
}) {
  const router = useRouter();
  const isEditing = Boolean(event);
  const initialDistance =
    event?.distanceOffsetM != null ? (event.distanceOffsetM / 1609.344).toFixed(2) : "";
  const [itemId, setItemId] = useState(event?.itemId ?? hydrationItems[0]?.id ?? "");
  const [quantity, setQuantity] = useState(event?.quantity?.toString() ?? "1");
  const [volumeMl, setVolumeMl] = useState(event?.volumeMl?.toString() ?? "");
  const [hours, setHours] = useState(
    event?.timeOffsetSec != null ? String(Math.floor(event.timeOffsetSec / 3600)) : ""
  );
  const [minutes, setMinutes] = useState(
    event?.timeOffsetSec != null ? String(Math.floor((event.timeOffsetSec % 3600) / 60)) : ""
  );
  const [seconds, setSeconds] = useState(
    event?.timeOffsetSec != null ? String(Math.floor(event.timeOffsetSec % 60)) : ""
  );
  const [distance, setDistance] = useState(initialDistance);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const inputClass =
    "mt-1 block w-full rounded-md border border-black/15 dark:border-white/20 bg-transparent px-2 py-1.5 text-sm";
  const labelClass = "text-xs font-medium text-black/60 dark:text-white/60";

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);

    const clamped = clampToWorkoutBounds(
      { hours, minutes, seconds, distance },
      workoutDurationSec,
      workoutDistanceM
    );
    const timeOffsetSec = toTimeOffsetSec(clamped);
    const distanceOffsetM = toDistanceOffsetM(clamped.distance);

    try {
      const res = await fetch(
        isEditing ? `/api/container-events/${event!.id}` : "/api/container-events",
        {
          method: isEditing ? "PATCH" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(
            type === "FILL"
              ? {
                  instanceId: isEditing ? undefined : instanceId,
                  type: isEditing ? undefined : type,
                  itemId,
                  quantity: parseFloat(quantity || "0"),
                  volumeMl: parseFloat(volumeMl || "0"),
                  timeOffsetSec,
                  distanceOffsetM,
                }
              : {
                  instanceId: isEditing ? undefined : instanceId,
                  type: isEditing ? undefined : type,
                  volumeMl: parseFloat(volumeMl || "0"),
                  timeOffsetSec,
                  distanceOffsetM,
                }
          ),
        }
      );
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(typeof body.error === "string" ? body.error : body.error ? JSON.stringify(body.error) : "Failed to save event");
      }
      if (!isEditing) {
        setVolumeMl("");
        setHours("");
        setMinutes("");
        setSeconds("");
        setDistance("");
      }
      onDone();
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save event");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="flex flex-col gap-2 rounded-md border border-black/10 dark:border-white/10 p-3"
    >
      {type === "FILL" && (
        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className={labelClass}>Item added</label>
            <select
              value={itemId}
              onChange={(e) => setItemId(e.target.value)}
              className={inputClass}
            >
              {hydrationItems.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className={labelClass}>Quantity (servings)</label>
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
      )}

      <div>
        <label className={labelClass}>
          {type === "FILL" ? "Volume added (ml)" : "Volume drunk (ml)"}
        </label>
        <div className="flex gap-2 items-start">
          <input
            type="number"
            min={0}
            step="any"
            required
            value={volumeMl}
            onChange={(e) => setVolumeMl(e.target.value)}
            className={inputClass}
          />
          {type === "DRINK" && (
            <button
              type="button"
              onClick={() => setVolumeMl(String(Math.round(currentVolumeMl)))}
              className="mt-1 shrink-0 text-xs rounded-md border border-black/15 dark:border-white/20 px-2 py-1.5"
            >
              Max ({formatVolume(currentVolumeMl)})
            </button>
          )}
        </div>
      </div>

      <TimeDistanceFields
        workoutDurationSec={workoutDurationSec}
        workoutDistanceM={workoutDistanceM}
        paceCurve={paceCurve}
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
          className="self-start rounded-md bg-foreground text-background px-3 py-1.5 text-sm font-medium disabled:opacity-50"
        >
          {submitting
            ? "Saving…"
            : isEditing
            ? "Save changes"
            : type === "FILL"
            ? "Log fill"
            : "Log drink"}
        </button>
        <button
          type="button"
          onClick={onDone}
          className="self-start rounded-md border border-black/15 dark:border-white/20 px-3 py-1.5 text-sm font-medium"
        >
          Cancel
        </button>
      </div>
    </form>
  );
}

function SolidEventForm({
  instanceId,
  packableItems,
  packedItems,
  type,
  workoutDurationSec,
  workoutDistanceM,
  paceCurve,
  event,
  onDone,
}: {
  instanceId: string;
  packableItems: NutritionItemLite[];
  packedItems: { itemId: string; name: string; remaining: number }[];
  type: "FILL" | "EAT";
  workoutDurationSec: number;
  workoutDistanceM: number;
  paceCurve: PaceCurvePoint[] | null;
  event?: ContainerEventInput & { notes: string | null };
  onDone: () => void;
}) {
  const router = useRouter();
  const isEditing = Boolean(event);
  const options = type === "FILL" ? packableItems : packedItems;
  const defaultItemId = type === "FILL" ? packableItems[0]?.id : packedItems[0]?.itemId;
  const initialDistance =
    event?.distanceOffsetM != null ? (event.distanceOffsetM / 1609.344).toFixed(2) : "";
  const [itemId, setItemId] = useState(event?.itemId ?? defaultItemId ?? "");
  const [quantity, setQuantity] = useState(event?.quantity?.toString() ?? "1");
  const [hours, setHours] = useState(
    event?.timeOffsetSec != null ? String(Math.floor(event.timeOffsetSec / 3600)) : ""
  );
  const [minutes, setMinutes] = useState(
    event?.timeOffsetSec != null ? String(Math.floor((event.timeOffsetSec % 3600) / 60)) : ""
  );
  const [seconds, setSeconds] = useState(
    event?.timeOffsetSec != null ? String(Math.floor(event.timeOffsetSec % 60)) : ""
  );
  const [distance, setDistance] = useState(initialDistance);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const inputClass =
    "mt-1 block w-full rounded-md border border-black/15 dark:border-white/20 bg-transparent px-2 py-1.5 text-sm";
  const labelClass = "text-xs font-medium text-black/60 dark:text-white/60";

  if (!isEditing && options.length === 0) {
    return (
      <p className="text-sm text-black/50 dark:text-white/50">
        {type === "FILL"
          ? "Define a food or hydration item on the nutrition page first."
          : "Nothing packed yet."}
      </p>
    );
  }

  const selectedRemaining =
    type === "EAT" ? packedItems.find((i) => i.itemId === itemId)?.remaining ?? 0 : null;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);

    const clamped = clampToWorkoutBounds(
      { hours, minutes, seconds, distance },
      workoutDurationSec,
      workoutDistanceM
    );
    const timeOffsetSec = toTimeOffsetSec(clamped);
    const distanceOffsetM = toDistanceOffsetM(clamped.distance);

    try {
      const res = await fetch(
        isEditing ? `/api/container-events/${event!.id}` : "/api/container-events",
        {
          method: isEditing ? "PATCH" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            instanceId: isEditing ? undefined : instanceId,
            type: isEditing ? undefined : type,
            itemId: isEditing ? undefined : itemId,
            quantity: parseFloat(quantity || "0"),
            timeOffsetSec,
            distanceOffsetM,
          }),
        }
      );
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(typeof body.error === "string" ? body.error : body.error ? JSON.stringify(body.error) : "Failed to save event");
      }
      if (!isEditing) {
        setQuantity("1");
        setHours("");
        setMinutes("");
        setSeconds("");
        setDistance("");
      }
      onDone();
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save event");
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
          <label className={labelClass}>{type === "FILL" ? "Item packed" : "Item eaten"}</label>
          {isEditing ? (
            <p className={`${inputClass} border-none px-0`}>{event?.item?.name ?? "item"}</p>
          ) : (
            <select
              value={itemId}
              onChange={(e) => setItemId(e.target.value)}
              className={inputClass}
            >
              {type === "FILL"
                ? packableItems.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.name}
                    </option>
                  ))
                : packedItems.map((item) => (
                    <option key={item.itemId} value={item.itemId}>
                      {item.name} ({item.remaining} left)
                    </option>
                  ))}
            </select>
          )}
        </div>
        <div>
          <label className={labelClass}>Quantity</label>
          <div className="flex gap-2 items-start">
            <input
              type="number"
              min={0}
              step="any"
              value={quantity}
              onChange={(e) => setQuantity(e.target.value)}
              className={inputClass}
            />
            {type === "EAT" && selectedRemaining != null && (
              <button
                type="button"
                onClick={() => setQuantity(String(selectedRemaining))}
                className="mt-1 shrink-0 text-xs rounded-md border border-black/15 dark:border-white/20 px-2 py-1.5"
              >
                Max ({selectedRemaining})
              </button>
            )}
          </div>
        </div>
      </div>

      <TimeDistanceFields
        workoutDurationSec={workoutDurationSec}
        workoutDistanceM={workoutDistanceM}
        paceCurve={paceCurve}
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
          className="self-start rounded-md bg-foreground text-background px-3 py-1.5 text-sm font-medium disabled:opacity-50"
        >
          {submitting
            ? "Saving…"
            : isEditing
            ? "Save changes"
            : type === "FILL"
            ? "Log pack"
            : "Log eat"}
        </button>
        <button
          type="button"
          onClick={onDone}
          className="self-start rounded-md border border-black/15 dark:border-white/20 px-3 py-1.5 text-sm font-medium"
        >
          Cancel
        </button>
      </div>
    </form>
  );
}

function LiquidContainerCard({
  instance,
  hydrationItems,
  workoutDurationSec,
  workoutDistanceM,
  paceCurve,
}: {
  instance: ContainerInstance;
  hydrationItems: NutritionItemLite[];
  workoutDurationSec: number;
  workoutDistanceM: number;
  paceCurve: PaceCurvePoint[] | null;
}) {
  const router = useRouter();
  const [addingType, setAddingType] = useState<"FILL" | "DRINK" | null>(null);
  const [editingEventId, setEditingEventId] = useState<string | null>(null);

  const state = computeContainerState(instance.events);
  const capacityMl = instance.container.servingSize ?? null;

  async function handleDeleteEvent(id: string) {
    await fetch(`/api/container-events/${id}`, { method: "DELETE" });
    router.refresh();
  }

  const sortedEvents = [...instance.events].sort((a, b) => {
    const ak = a.timeOffsetSec ?? new Date(a.createdAt).getTime() / 1000;
    const bk = b.timeOffsetSec ?? new Date(b.createdAt).getTime() / 1000;
    return bk - ak;
  });

  return (
    <>
      <p className="text-xs text-black/50 dark:text-white/50">
        {formatVolume(state.currentVolumeMl)}
        {capacityMl != null ? ` / ${formatVolume(capacityMl)}` : ""} currently in bottle
      </p>

      {state.totals.calories > 0 && (
        <p className="text-xs text-black/50 dark:text-white/50">
          Consumed so far: {Math.round(state.totals.calories)} cal ·{" "}
          {state.totals.carbsG.toFixed(1)}g carbs · {Math.round(state.totals.sodiumMg)}mg sodium
        </p>
      )}

      <div className="flex gap-2">
        <button
          onClick={() => setAddingType(addingType === "FILL" ? null : "FILL")}
          className="text-sm rounded-md border border-black/15 dark:border-white/20 px-3 py-1.5"
        >
          + Fill
        </button>
        <button
          onClick={() => setAddingType(addingType === "DRINK" ? null : "DRINK")}
          className="text-sm rounded-md border border-black/15 dark:border-white/20 px-3 py-1.5"
        >
          + Drink
        </button>
      </div>

      {addingType && (
        <LiquidEventForm
          instanceId={instance.id}
          hydrationItems={hydrationItems}
          type={addingType}
          currentVolumeMl={state.currentVolumeMl}
          workoutDurationSec={workoutDurationSec}
          workoutDistanceM={workoutDistanceM}
          paceCurve={paceCurve}
          onDone={() => setAddingType(null)}
        />
      )}

      {sortedEvents.length > 0 && (
        <ul className="flex flex-col gap-1 text-sm">
          {sortedEvents.map((event) =>
            editingEventId === event.id ? (
              <li key={event.id}>
                <LiquidEventForm
                  instanceId={instance.id}
                  hydrationItems={hydrationItems}
                  type={event.type === "FILL" ? "FILL" : "DRINK"}
                  currentVolumeMl={state.currentVolumeMl}
                  workoutDurationSec={workoutDurationSec}
                  workoutDistanceM={workoutDistanceM}
                  paceCurve={paceCurve}
                  event={event}
                  onDone={() => setEditingEventId(null)}
                />
              </li>
            ) : (
              <li
                key={event.id}
                className="flex items-center justify-between text-black/70 dark:text-white/70"
              >
                <span>
                  {event.type === "FILL" ? "Filled" : "Drank"} {formatVolume(event.volumeMl ?? 0)}
                  {event.type === "FILL" && event.item ? ` with ${event.quantity}× ${event.item.name}` : ""}
                  {" · "}
                  {formatOffset(event.timeOffsetSec, event.distanceOffsetM)}
                </span>
                <span className="flex items-center gap-2 shrink-0 ml-2">
                  <button
                    onClick={() => setEditingEventId(event.id)}
                    aria-label="Edit"
                    title="Edit"
                    className="text-black/50 dark:text-white/50 hover:text-foreground"
                  >
                    <Pencil size={14} />
                  </button>
                  <button
                    onClick={() => handleDeleteEvent(event.id)}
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
    </>
  );
}

function SolidContainerCard({
  instance,
  packableItems,
  workoutDurationSec,
  workoutDistanceM,
  paceCurve,
}: {
  instance: ContainerInstance;
  packableItems: NutritionItemLite[];
  workoutDurationSec: number;
  workoutDistanceM: number;
  paceCurve: PaceCurvePoint[] | null;
}) {
  const router = useRouter();
  const [addingType, setAddingType] = useState<"FILL" | "EAT" | null>(null);
  const [editingEventId, setEditingEventId] = useState<string | null>(null);

  const state = computeSolidInventoryState(instance.events);

  async function handleDeleteEvent(id: string) {
    await fetch(`/api/container-events/${id}`, { method: "DELETE" });
    router.refresh();
  }

  const sortedEvents = [...instance.events].sort((a, b) => {
    const ak = a.timeOffsetSec ?? new Date(a.createdAt).getTime() / 1000;
    const bk = b.timeOffsetSec ?? new Date(b.createdAt).getTime() / 1000;
    return bk - ak;
  });

  const packedItems = state.perItem.filter((i) => i.remaining > 0);

  return (
    <>
      {state.perItem.length > 0 ? (
        <ul className="text-xs text-black/50 dark:text-white/50">
          {state.perItem.map((i) => (
            <li key={i.itemId}>
              {i.name}: {i.remaining} left ({i.eaten} eaten of {i.packed} packed)
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-xs text-black/50 dark:text-white/50">Nothing packed yet.</p>
      )}

      {state.totals.calories > 0 && (
        <p className="text-xs text-black/50 dark:text-white/50">
          Eaten so far: {Math.round(state.totals.calories)} cal ·{" "}
          {state.totals.carbsG.toFixed(1)}g carbs
        </p>
      )}

      <div className="flex gap-2">
        <button
          onClick={() => setAddingType(addingType === "FILL" ? null : "FILL")}
          className="text-sm rounded-md border border-black/15 dark:border-white/20 px-3 py-1.5"
        >
          + Pack
        </button>
        <button
          onClick={() => setAddingType(addingType === "EAT" ? null : "EAT")}
          className="text-sm rounded-md border border-black/15 dark:border-white/20 px-3 py-1.5"
        >
          + Eat
        </button>
      </div>

      {addingType && (
        <SolidEventForm
          instanceId={instance.id}
          packableItems={packableItems}
          packedItems={packedItems}
          type={addingType}
          workoutDurationSec={workoutDurationSec}
          workoutDistanceM={workoutDistanceM}
          paceCurve={paceCurve}
          onDone={() => setAddingType(null)}
        />
      )}

      {sortedEvents.length > 0 && (
        <ul className="flex flex-col gap-1 text-sm">
          {sortedEvents.map((event) =>
            editingEventId === event.id ? (
              <li key={event.id}>
                <SolidEventForm
                  instanceId={instance.id}
                  packableItems={packableItems}
                  packedItems={packedItems}
                  type={event.type === "FILL" ? "FILL" : "EAT"}
                  workoutDurationSec={workoutDurationSec}
                  workoutDistanceM={workoutDistanceM}
                  paceCurve={paceCurve}
                  event={event}
                  onDone={() => setEditingEventId(null)}
                />
              </li>
            ) : (
              <li
                key={event.id}
                className="flex items-center justify-between text-black/70 dark:text-white/70"
              >
                <span>
                  {event.type === "FILL" ? "Packed" : "Ate"} {event.quantity}×{" "}
                  {event.item?.name ?? "item"}
                  {" · "}
                  {formatOffset(event.timeOffsetSec, event.distanceOffsetM)}
                </span>
                <span className="flex items-center gap-2 shrink-0 ml-2">
                  <button
                    onClick={() => setEditingEventId(event.id)}
                    aria-label="Edit"
                    title="Edit"
                    className="text-black/50 dark:text-white/50 hover:text-foreground"
                  >
                    <Pencil size={14} />
                  </button>
                  <button
                    onClick={() => handleDeleteEvent(event.id)}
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
    </>
  );
}

function ContainerInstanceCard({
  instance,
  hydrationItems,
  packableItems,
  workoutDurationSec,
  workoutDistanceM,
  paceCurve,
}: {
  instance: ContainerInstance;
  hydrationItems: NutritionItemLite[];
  packableItems: NutritionItemLite[];
  workoutDurationSec: number;
  workoutDistanceM: number;
  paceCurve: PaceCurvePoint[] | null;
}) {
  const router = useRouter();

  async function handleDeleteInstance() {
    await fetch(`/api/container-instances/${instance.id}`, { method: "DELETE" });
    router.refresh();
  }

  return (
    <div className="flex flex-col gap-3 rounded-lg border border-black/10 dark:border-white/10 p-4">
      <div className="flex items-center justify-between">
        <p className="font-medium">{instance.container.name}</p>
        <button
          onClick={handleDeleteInstance}
          className="text-xs text-red-600 hover:underline"
        >
          Remove
        </button>
      </div>

      {instance.container.carryMode === "SOLID" ? (
        <SolidContainerCard
          instance={instance}
          packableItems={packableItems}
          workoutDurationSec={workoutDurationSec}
          workoutDistanceM={workoutDistanceM}
          paceCurve={paceCurve}
        />
      ) : (
        <LiquidContainerCard
          instance={instance}
          hydrationItems={hydrationItems}
          workoutDurationSec={workoutDurationSec}
          workoutDistanceM={workoutDistanceM}
          paceCurve={paceCurve}
        />
      )}
    </div>
  );
}

export default function ContainerInstancesSection({
  workoutId,
  workoutDurationSec,
  workoutDistanceM,
  paceCurve = null,
  containerItems,
  hydrationItems,
  packableItems,
  instances,
}: {
  workoutId: string;
  workoutDurationSec: number;
  workoutDistanceM: number;
  paceCurve?: PaceCurvePoint[] | null;
  containerItems: NutritionItemLite[];
  hydrationItems: NutritionItemLite[];
  packableItems: NutritionItemLite[];
  instances: ContainerInstance[];
}) {
  const usedContainerIds = new Set(instances.map((i) => i.container.id));

  return (
    <div className="flex flex-col gap-4">
      <AddContainerForm
        workoutId={workoutId}
        containerItems={containerItems}
        usedContainerIds={usedContainerIds}
      />

      {instances.length === 0 ? (
        <p className="text-sm text-black/50 dark:text-white/50">
          No containers tracked for this activity yet.
        </p>
      ) : (
        <div className="flex flex-col gap-4">
          {instances.map((instance) => (
            <ContainerInstanceCard
              key={instance.id}
              instance={instance}
              hydrationItems={hydrationItems}
              packableItems={packableItems}
              workoutDurationSec={workoutDurationSec}
              workoutDistanceM={workoutDistanceM}
              paceCurve={paceCurve}
            />
          ))}
        </div>
      )}
    </div>
  );
}
