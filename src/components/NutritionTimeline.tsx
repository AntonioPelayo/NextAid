"use client";

import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { Flag, Pencil, StickyNote, Trash2 } from "lucide-react";
import MomentPicker from "@/components/MomentPicker";
import NutritionEntryForm from "@/components/NutritionEntryForm";
import { useWorkoutHover } from "@/components/WorkoutHoverContext";
import { containerLabel, formatClock, formatTimeOfDay, formatVolume } from "@/lib/format";
import { refillVolume, sameMixAgain, sipNutrition } from "@/lib/inventory";
import { iconAndColorFor } from "@/lib/nutritionIcons";
import { readApiError, saveLogEntry } from "@/lib/saveLogEntry";
import { timelineEvents, timelineRows, type TimelineEvent, type TimelineStation } from "@/lib/timeline";
import {
  momentAt,
  type AidStationLite,
  type EntryView,
  type InstanceView,
  type NoteView,
  type NutritionItemLite,
  type RouteContext,
} from "@/lib/nutritionView";

// Everything that happened (or is planned), in route order from start to
// finish, with what happened at an aid station grouped under it. Clicking a
// row shows its spot on the map and elevation profile.

type Shared = {
  workoutId: string;
  kind: "ACTIVITY" | "PLAN";
  route: RouteContext;
  items: NutritionItemLite[];
  instances: InstanceView[];
  entries: EntryView[];
  notes: NoteView[];
  aidStations: AidStationLite[];
  shortEntryIds: Set<string>;
  readOnly: boolean;
  /** Carbs and sodium in each drink from a bottle, by entry id. */
  sips: Map<string, { carbsG: number; sodiumMg: number; calories: number }>;
};

const chip = "rounded-full bg-black/5 px-2 py-0.5";
const iconButton = "rounded p-1";

function nutrients({ carbsG, sodiumMg, calories }: { carbsG: number; sodiumMg: number; calories: number }): string[] {
  return [
    carbsG >= 0.5 && `${Math.round(carbsG)} g carbs`,
    sodiumMg >= 0.5 && `${Math.round(sodiumMg)} mg sodium`,
    calories >= 0.5 && `${Math.round(calories)} kcal`,
  ].filter((p): p is string => Boolean(p));
}

function entryNutrients(entry: EntryView, sips: Shared["sips"]) {
  if (!entry.item) return sips.get(entry.id) ?? { carbsG: 0, sodiumMg: 0, calories: 0 };
  return {
    carbsG: (entry.item.carbsG ?? 0) * entry.quantity,
    sodiumMg: (entry.item.sodiumMg ?? 0) * entry.quantity,
    calories: (entry.item.calories ?? 0) * entry.quantity,
  };
}

/** One line of the timeline: where and when, an icon, and what. */
function Row({
  distanceM,
  timeSec,
  route,
  icon,
  nested = false,
  tinted = false,
  actions,
  children,
}: {
  distanceM: number;
  timeSec: number | null;
  route: RouteContext;
  icon: ReactNode;
  /** Inside an aid station group. */
  nested?: boolean;
  /** Aid station headers. */
  tinted?: boolean;
  actions?: ReactNode;
  children: ReactNode;
}) {
  const { pinnedDistanceM, pinDistanceM, clearPinnedDistanceM } = useWorkoutHover();
  const hasPosition = Number.isFinite(distanceM);
  const selected = hasPosition && pinnedDistanceM != null && Math.abs(pinnedDistanceM - distanceM) < 1;
  const clock =
    timeSec == null
      ? null
      : route.startMs != null
      ? formatTimeOfDay(route.startMs + timeSec * 1000)
      : formatClock(timeSec);

  function toggle() {
    if (!hasPosition) return;
    if (selected) clearPinnedDistanceM();
    else pinDistanceM(distanceM);
  }

  return (
    <div
      onClick={(e) => {
        if (!(e.target as HTMLElement).closest("button, select, a, input")) toggle();
      }}
      className={`group flex items-start gap-3 py-2.5 pr-3 text-sm ${nested ? "pl-6" : "pl-3"} ${
        hasPosition ? "cursor-pointer" : ""
      } ${selected ? "bg-amber-500/10" : tinted ? "bg-teal-700/[0.06]" : hasPosition ? "hover:bg-black/[0.02]" : ""}`}
    >
      <button
        type="button"
        disabled={!hasPosition}
        onClick={toggle}
        aria-pressed={selected}
        title={timeSec != null ? `${formatClock(timeSec)} in. Show on the map` : "Show on the map"}
        className="w-16 shrink-0 text-right tabular-nums"
      >
        <span className="block font-medium">{hasPosition ? `${(distanceM / 1609.344).toFixed(1)} mi` : "—"}</span>
        {/* The server may be in another time zone than the browser. */}
        <span className="block text-xs text-black/50" suppressHydrationWarning>
          {clock}
        </span>
      </button>
      {icon}
      <div className="min-w-0 flex-1">{children}</div>
      {actions && (
        <div className="flex shrink-0 items-center gap-1 opacity-40 transition-opacity group-hover:opacity-100 focus-within:opacity-100">
          {actions}
        </div>
      )}
    </div>
  );
}

function RoundIcon({ color, dashed = false, children }: { color: string; dashed?: boolean; children: ReactNode }) {
  return (
    <span
      className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full"
      style={dashed ? { border: `1.5px dashed ${color}`, color } : { backgroundColor: `${color}26`, color }}
    >
      {children}
    </span>
  );
}

function EditDelete({ onEdit, onDelete }: { onEdit: () => void; onDelete: () => void }) {
  return (
    <>
      <button
        type="button"
        onClick={onEdit}
        aria-label="Edit"
        title="Edit"
        className={`${iconButton} hover:bg-black/5`}
      >
        <Pencil size={14} />
      </button>
      <button
        type="button"
        onClick={onDelete}
        aria-label="Remove"
        title="Remove"
        className={`${iconButton} text-red-600 hover:bg-red-500/10`}
      >
        <Trash2 size={14} />
      </button>
    </>
  );
}

function EntryRow({
  event,
  nested,
  shared,
}: {
  event: Extract<TimelineEvent, { type: "entry" }>;
  nested: boolean;
  shared: Shared;
}) {
  const { workoutId, kind, route, items, instances, entries, aidStations, shortEntryIds, readOnly, sips } = shared;
  const { entry } = event;
  const router = useRouter();
  const [isEditing, setIsEditing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [packedNote, setPackedNote] = useState<string | null>(null);
  const packs = instances.filter((i) => i.container.carryMode !== "LIQUID");

  // Items logged first can be assigned to the vest or belt they came from later.
  async function changeSource(sourceInstanceId: string) {
    setError(null);
    setPackedNote(null);
    try {
      const { packed } = await saveLogEntry(
        "PATCH",
        `/api/log-entries/${entry.id}`,
        { sourceInstanceId: sourceInstanceId || null },
        { autoPack: true }
      );
      if (packed) setPackedNote(`Packed ${packed.missing} more in ${packed.containerName} at the start.`);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to change source");
    }
  }

  async function remove() {
    setError(null);
    const res = await fetch(`/api/log-entries/${entry.id}`, { method: "DELETE" });
    if (!res.ok) setError(await readApiError(res, "Failed to remove"));
    router.refresh();
  }

  if (isEditing) {
    return (
      <div className="p-3">
        <NutritionEntryForm
          workoutId={workoutId}
          kind={kind}
          route={route}
          items={items}
          instances={instances}
          entries={entries}
          aidStations={aidStations}
          entry={entry}
          onDone={() => setIsEditing(false)}
        />
      </div>
    );
  }

  const { Icon, color } = entry.item
    ? iconAndColorFor(entry.item.category === "FOOD" ? "FOOD" : "HYDRATION", entry.item.subtype)
    : iconAndColorFor("HYDRATION", "water");
  const isPlan = kind === "PLAN";
  const bottle = entry.sourceInstance ? containerLabel(entry.sourceInstance.container) : "a container";

  return (
    <Row
      distanceM={event.distanceM}
      timeSec={event.timeSec}
      route={route}
      nested={nested}
      icon={
        <RoundIcon color={color}>
          <Icon size={15} />
        </RoundIcon>
      }
      actions={!readOnly && <EditDelete onEdit={() => setIsEditing(true)} onDelete={remove} />}
    >
      <div>
        {entry.item ? (
          <span className="font-medium">
            {entry.quantity !== 1 ? `${entry.quantity}× ` : ""}
            {entry.item.name}
          </span>
        ) : (
          <>
            {event.finishedBottle ? (isPlan ? "Finish " : "Finished ") : isPlan ? "Drink from " : "Drank from "}
            <span className="font-medium">{bottle}</span>
            <span className="text-black/60"> · {formatVolume(entry.volumeMl ?? 0)}</span>
          </>
        )}
        {shortEntryIds.has(entry.id) && (
          <span
            className="ml-2 rounded-full bg-amber-500/15 px-2 py-0.5 text-xs text-amber-700"
            title="Not enough in the container by then"
          >
            short
          </span>
        )}
      </div>
      <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-black/60">
        {readOnly ? (
          entry.item && entry.sourceInstance ? (
            <span className={chip}>from {bottle}</span>
          ) : null
        ) : entry.item && (packs.length > 0 || entry.sourceInstanceId) ? (
          <select
            value={entry.sourceInstanceId ?? ""}
            onChange={(e) => changeSource(e.target.value)}
            aria-label="Where it came from"
            className={`${chip} cursor-pointer border-none appearance-none [field-sizing:content]`}
          >
            <option value="">no container</option>
            {packs.map((i) => (
              <option key={i.id} value={i.id}>
                {containerLabel(i.container)}
              </option>
            ))}
          </select>
        ) : null}
        <span>{nutrients(entryNutrients(entry, sips)).join(" · ")}</span>
        {!isPlan && entry.rating != null && <span className={chip}>{entry.rating}/5</span>}
      </div>
      {entry.notes && <p className="mt-1 text-xs text-black/60">{entry.notes}</p>}
      {packedNote && <p className="mt-1 text-xs text-black/60">{packedNote}</p>}
      {error && <p className="mt-1 text-xs text-red-600">{error}</p>}
    </Row>
  );
}

function RefillRow({
  event,
  nested,
  shared,
}: {
  event: Extract<TimelineEvent, { type: "refill" }>;
  nested: boolean;
  shared: Shared;
}) {
  const { route, aidStations, readOnly, kind } = shared;
  const { instance, fills } = event;
  const router = useRouter();
  const isBottle = instance.container.carryMode === "LIQUID";
  const totalMl = refillVolume(fills);
  const [isEditing, setIsEditing] = useState(false);
  const [moment, setMoment] = useState(() => ({ ...momentAt(route, event.distanceM), timeSec: event.timeSec }));
  const [ml, setMl] = useState(String(totalMl));
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  /** Replaces every part of the refill at once; no fills removes it. */
  async function replaceWith(newFills: object[]) {
    setSubmitting(true);
    setError(null);
    const res = await fetch("/api/container-events", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ instanceId: instance.id, replaceIds: fills.map((f) => f.id), fills: newFills }),
    });
    setSubmitting(false);
    if (!res.ok) {
      setError(await readApiError(res, "Failed to save"));
      return;
    }
    setIsEditing(false);
    router.refresh();
  }

  function save() {
    const portions = isBottle
      ? sameMixAgain(fills, parseFloat(ml))
      : fills.map((f) => ({ itemId: f.itemId!, quantity: f.quantity ?? 0 }));
    return replaceWith(
      portions.map((p, i) => ({
        ...p,
        timeOffsetSec: moment.timeSec ?? undefined,
        distanceOffsetM: moment.distanceM,
        notes: fills[i].notes ?? undefined,
      }))
    );
  }

  // A mix whose item was deleted can't be saved again from here.
  const editable = fills.every((f) => f.itemId) && (!isBottle || totalMl > 0);
  const contents = fills.map((f) => `${f.quantity ?? 0}× ${f.item?.name ?? "item"}`).join(" + ");

  if (isEditing) {
    return (
      <form
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
        className="flex flex-col gap-3 p-3"
      >
        <p className="text-sm font-medium">
          {isBottle ? "Refill of" : "Packed into"} {containerLabel(instance.container)}
        </p>
        <MomentPicker route={route} aidStations={aidStations} moment={moment} onChange={setMoment} />
        {isBottle && (
          <label className="text-xs font-medium text-black/60">
            Added (ml)
            <input
              type="number"
              min={0}
              step="any"
              value={ml}
              onChange={(e) => setMl(e.target.value)}
              className="mt-1 w-full rounded-md border border-black/15 bg-transparent px-3 py-2 text-sm"
            />
          </label>
        )}
        <p className="text-xs text-black/60">
          {contents}. To change what went in, use {isBottle ? "Fills" : "Packed"} under Carrying.
        </p>
        {error && <p className="text-sm text-red-600">{error}</p>}
        <div className="flex gap-2">
          <button
            type="submit"
            disabled={submitting || (isBottle && !(parseFloat(ml) > 0))}
            className="rounded-md bg-forest-700 px-4 py-2 text-sm font-medium text-white hover:bg-forest-800 disabled:opacity-50"
          >
            {submitting ? "Saving…" : "Save changes"}
          </button>
          <button
            type="button"
            onClick={() => setIsEditing(false)}
            className="rounded-md border border-black/15 px-4 py-2 text-sm font-medium hover:bg-black/5"
          >
            Cancel
          </button>
        </div>
      </form>
    );
  }

  const { Icon, color } = iconAndColorFor("HYDRATION", "water");
  const verb = isBottle ? (kind === "PLAN" ? "Refill" : "Refilled") : kind === "PLAN" ? "Pack" : "Packed";
  return (
    <Row
      distanceM={event.distanceM}
      timeSec={event.timeSec}
      route={route}
      nested={nested}
      icon={
        <RoundIcon color={color} dashed>
          <Icon size={15} />
        </RoundIcon>
      }
      actions={
        !readOnly && (
          <EditDelete
            onEdit={() => {
              if (!editable) return setError("Edit this one under Carrying.");
              setMoment({ ...momentAt(route, event.distanceM), timeSec: event.timeSec });
              setMl(String(totalMl));
              setError(null);
              setIsEditing(true);
            }}
            onDelete={() => replaceWith([])}
          />
        )
      }
    >
      <div>
        {verb} <span className="font-medium">{containerLabel(instance.container)}</span>
        {isBottle && <span className="text-black/60"> · +{formatVolume(totalMl)}</span>}
      </div>
      <p className="mt-1 text-xs text-black/60">{contents}</p>
      {error && <p className="mt-1 text-xs text-red-600">{error}</p>}
    </Row>
  );
}

function NoteRow({
  event,
  nested,
  shared,
}: {
  event: Extract<TimelineEvent, { type: "note" }>;
  nested: boolean;
  shared: Shared;
}) {
  const { route, aidStations, readOnly } = shared;
  const { note } = event;
  const router = useRouter();
  const [isEditing, setIsEditing] = useState(false);
  const [moment, setMoment] = useState(() => ({ ...momentAt(route, event.distanceM), timeSec: event.timeSec }));
  const [text, setText] = useState(note.text);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function send(method: "PATCH" | "DELETE", body?: object) {
    setSubmitting(true);
    setError(null);
    const res = await fetch(`/api/workout-notes/${note.id}`, {
      method,
      headers: { "Content-Type": "application/json" },
      body: body && JSON.stringify(body),
    });
    setSubmitting(false);
    if (!res.ok) {
      setError(await readApiError(res, method === "DELETE" ? "Failed to remove" : "Failed to save"));
      return;
    }
    setIsEditing(false);
    router.refresh();
  }

  if (isEditing) {
    return (
      <form
        onSubmit={(e) => {
          e.preventDefault();
          send("PATCH", { text, timeOffsetSec: moment.timeSec, distanceOffsetM: moment.distanceM });
        }}
        className="flex flex-col gap-3 p-3"
      >
        <MomentPicker route={route} aidStations={aidStations} moment={moment} onChange={setMoment} />
        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          rows={3}
          maxLength={2000}
          aria-label="Note"
          className="w-full rounded-md border border-black/15 bg-transparent px-3 py-2 text-sm"
        />
        {error && <p className="text-sm text-red-600">{error}</p>}
        <div className="flex gap-2">
          <button
            type="submit"
            disabled={submitting || !text.trim()}
            className="rounded-md bg-forest-700 px-4 py-2 text-sm font-medium text-white hover:bg-forest-800 disabled:opacity-50"
          >
            {submitting ? "Saving…" : "Save changes"}
          </button>
          <button
            type="button"
            onClick={() => setIsEditing(false)}
            className="rounded-md border border-black/15 px-4 py-2 text-sm font-medium hover:bg-black/5"
          >
            Cancel
          </button>
        </div>
      </form>
    );
  }

  return (
    <Row
      distanceM={event.distanceM}
      timeSec={event.timeSec}
      route={route}
      nested={nested}
      icon={
        <RoundIcon color="#57534e">
          <StickyNote size={15} />
        </RoundIcon>
      }
      actions={
        !readOnly && (
          <EditDelete
            onEdit={() => {
              setMoment({ ...momentAt(route, event.distanceM), timeSec: event.timeSec });
              setText(note.text);
              setError(null);
              setIsEditing(true);
            }}
            onDelete={() => send("DELETE")}
          />
        )
      }
    >
      <p className="whitespace-pre-wrap break-words">{note.text}</p>
      {error && <p className="mt-1 text-xs text-red-600">{error}</p>}
    </Row>
  );
}

function stationSummary(station: TimelineStation, sips: Shared["sips"]): string {
  let refillMl = 0;
  let carbsG = 0;
  for (const event of station.events) {
    if (event.type === "refill") refillMl += refillVolume(event.fills);
    else if (event.type === "entry") carbsG += entryNutrients(event.entry, sips).carbsG;
  }
  return [
    station.stopSec != null && `${Math.round(station.stopSec / 60)} min stop`,
    refillMl > 0 && `refill +${formatVolume(refillMl)}`,
    carbsG >= 0.5 && `${Math.round(carbsG)} g carbs`,
  ]
    .filter(Boolean)
    .join(" · ");
}

export default function NutritionTimeline({
  emptyState,
  aidStations = [],
  readOnly = false,
  ...rest
}: Omit<Shared, "sips" | "aidStations" | "readOnly"> & {
  aidStations?: AidStationLite[];
  /** Review mode: no editing, deleting or re-sourcing. */
  readOnly?: boolean;
  /** Shown when nothing is logged or planned yet. */
  emptyState: ReactNode;
}) {
  const { kind, route, instances, entries, notes } = rest;
  const events = timelineEvents(entries, instances, notes, route);
  // A plan's aid stations are worth seeing before anything is planned at them.
  if (events.length === 0 && (kind === "ACTIVITY" || aidStations.length === 0)) return <>{emptyState}</>;

  const sips = sipNutrition(instances);
  const shared: Shared = { ...rest, aidStations, readOnly, sips };

  const renderEvent = (event: TimelineEvent, nested = false) =>
    event.type === "entry" ? (
      <EntryRow event={event} nested={nested} shared={shared} />
    ) : event.type === "refill" ? (
      <RefillRow event={event} nested={nested} shared={shared} />
    ) : (
      <NoteRow event={event} nested={nested} shared={shared} />
    );

  const end = (label: string, distanceM: number, timeSec: number | null) => (
    <li>
      <Row
        distanceM={distanceM}
        timeSec={timeSec}
        route={route}
        icon={
          <span className="flex h-7 w-7 shrink-0 items-center justify-center">
            <span className="h-2.5 w-2.5 rounded-full bg-forest-700" />
          </span>
        }
      >
        <span className="font-medium text-black/60">{label}</span>
      </Row>
    </li>
  );

  const rows = timelineRows(events, aidStations, route);
  const placed = rows.filter((r) => Number.isFinite(r.distanceM));
  const unplaced = events.filter((e) => !Number.isFinite(e.distanceM));
  const hasTiming = route.workoutDurationSec > 0;

  return (
    <ul className="divide-y divide-black/5">
      {/* A plan has no pace yet, but may have a start time. */}
      {end("Start", 0, hasTiming || route.startMs != null ? 0 : null)}
      {placed.map((row) =>
        row.type === "station" ? (
          <li key={row.id}>
            <Row
              distanceM={row.distanceM}
              timeSec={row.timeSec}
              route={route}
              tinted
              icon={
                <RoundIcon color="#0f766e">
                  <Flag size={15} />
                </RoundIcon>
              }
            >
              <p className="font-medium text-teal-900">{row.name}</p>
              <p className="text-xs text-black/60">{stationSummary(row, sips)}</p>
            </Row>
            {row.events.length > 0 && (
              <ul className="divide-y divide-black/5 border-t border-black/5">
                {row.events.map((event) => (
                  <li key={event.id}>{renderEvent(event, true)}</li>
                ))}
              </ul>
            )}
          </li>
        ) : (
          <li key={row.id}>{renderEvent(row)}</li>
        )
      )}
      {end("Finish", route.workoutDistanceM, hasTiming ? route.workoutDurationSec : null)}
      {unplaced.map((event) => (
        <li key={event.id}>{renderEvent(event)}</li>
      ))}
    </ul>
  );
}
