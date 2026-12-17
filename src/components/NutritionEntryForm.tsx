"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Info, Minus, PackageCheck, Plus, Search } from "lucide-react";
import MomentPicker from "@/components/MomentPicker";
import { useWorkoutHover } from "@/components/WorkoutHoverContext";
import { containerLabel, formatMiles, formatVolume } from "@/lib/format";
import {
  bottleAt,
  capacityMl,
  itemsLeftAt,
  refillVolume,
  sameMixAgain,
  shortfallIfTaken,
  suggestRefills,
} from "@/lib/inventory";
import { readApiError, saveLogEntry } from "@/lib/saveLogEntry";
import {
  momentAt,
  momentAtTime,
  type AidStationLite,
  type EntryView,
  type InstanceView,
  type Moment,
  type NutritionItemLite,
  type RouteContext,
} from "@/lib/nutritionView";

// The one form for logging (or planning) what happened at a spot on the
// route: "at mile X I ate Y / finished bottle Z / refilled it", or just a note. The moment
// comes first; containers are bookkeeping, matched quietly from what was
// being carried there and only shown as a note that can be changed.

type Action = "ATE" | "DRANK" | "REFILLED" | "NOTED";

const inputClass = "mt-1 w-full rounded-md border border-black/15 bg-transparent px-3 py-2 text-sm";
const labelClass = "text-xs font-medium text-black/60";
const secondaryButton = "rounded-md border border-black/15 px-4 py-2 text-sm font-medium hover:bg-black/5";
const MAX_RESULTS = 6;

const round = (n: number, digits = 2) => Number(n.toFixed(digits));

function nutrientSummary(item: NutritionItemLite, quantity: number): string {
  const parts: string[] = [];
  if (item.carbsG != null) parts.push(`${round(item.carbsG * quantity, 0)} g carbs`);
  if (item.sodiumMg != null) parts.push(`${round(item.sodiumMg * quantity, 0)} mg sodium`);
  if (item.calories != null) parts.push(`${round(item.calories * quantity, 0)} kcal`);
  if (item.caffeineMg) parts.push(`${round(item.caffeineMg * quantity, 0)} mg caffeine`);
  return parts.join(" · ");
}

function Choice({
  selected,
  onClick,
  children,
  meta,
}: {
  selected: boolean;
  onClick: () => void;
  children: React.ReactNode;
  meta?: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onClick}
      className={`flex w-full min-w-0 items-center justify-between gap-3 rounded-md border px-3 py-2 text-left text-sm ${
        selected ? "border-forest-700 bg-forest-50 font-medium" : "border-black/15 hover:bg-black/5"
      }`}
    >
      <span className="min-w-0">{children}</span>
      {meta && <span className="shrink-0 text-xs font-normal text-black/60">{meta}</span>}
    </button>
  );
}

export default function NutritionEntryForm({
  workoutId,
  kind,
  route,
  items,
  instances,
  entries,
  aidStations,
  entry,
  presetSourceInstanceId,
  onDone,
}: {
  workoutId: string;
  kind: "ACTIVITY" | "PLAN";
  route: RouteContext;
  items: NutritionItemLite[];
  instances: InstanceView[];
  /** Everything already logged here, so items used before are offered first. */
  entries: EntryView[];
  aidStations: AidStationLite[];
  /** Set to edit an existing entry instead of adding one. */
  entry?: EntryView;
  presetSourceInstanceId?: string | null;
  onDone?: () => void;
}) {
  const router = useRouter();
  const { pinnedDistanceM, pinDistanceM } = useWorkoutHover();
  const isPlan = kind === "PLAN";
  const isEditing = entry != null;
  const bottles = instances.filter((i) => i.container.carryMode === "LIQUID");
  const packs = instances.filter((i) => i.container.carryMode !== "LIQUID");
  const preset = instances.find((i) => i.id === presetSourceInstanceId);
  const presetIsBottle = preset?.container.carryMode === "LIQUID";

  // Adding: the moment is the pin shared with the map and elevation profile.
  // Editing: it starts at the entry's own position and is independent of it.
  const [picked, setPicked] = useState<Moment | null>(() => {
    if (!entry) return null;
    if (entry.distanceOffsetM != null) {
      return { distanceM: entry.distanceOffsetM, timeSec: entry.timeOffsetSec };
    }
    if (entry.timeOffsetSec != null && route.workoutDurationSec > 0) return momentAtTime(route, entry.timeOffsetSec);
    return null;
  });
  const moment: Moment | null =
    isEditing || pinnedDistanceM == null
      ? isEditing
        ? picked
        : null
      : picked?.distanceM === pinnedDistanceM
      ? picked
      : momentAt(route, pinnedDistanceM);

  function changeMoment(next: Moment) {
    setPicked(next);
    if (!isEditing) pinDistanceM(next.distanceM);
  }

  const [action, setAction] = useState<Action>(() =>
    entry ? (entry.item?.category === "FOOD" ? "ATE" : "DRANK") : presetIsBottle ? "DRANK" : "ATE"
  );
  const [itemId, setItemId] = useState<string | null>(entry?.itemId ?? null);
  const [bottleId, setBottleId] = useState<string | null>(
    entry ? (entry.itemId == null ? entry.sourceInstanceId : null) : presetIsBottle ? preset.id : null
  );
  const [query, setQuery] = useState("");
  const [quantity, setQuantity] = useState(String(entry?.quantity ?? 1));
  const [volumeMl, setVolumeMl] = useState(entry?.volumeMl != null ? String(entry.volumeMl) : "");
  // Which pack it came from: undefined matches it automatically, null is none.
  const defaultSource = preset && !presetIsBottle ? preset.id : undefined;
  const [chosenSource, setChosenSource] = useState<string | null | undefined>(
    entry ? entry.sourceInstanceId : defaultSource
  );
  const [choosingSource, setChoosingSource] = useState(false);
  // Refill details: null follows the suggestion (same mix as last time).
  const [mixId, setMixId] = useState<string | null>(null);
  const [mixServings, setMixServings] = useState("1");
  const [fillMl, setFillMl] = useState<string | null>(null);
  // A refill implied by a drink: whether to save it, and where it happened.
  const [addRefill, setAddRefill] = useState(true);
  const [refillSpotM, setRefillSpotM] = useState<number | null>(null);
  const [rating, setRating] = useState<number | null>(entry?.rating ?? null);
  const [notes, setNotes] = useState(entry?.notes ?? "");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<{ text: string; undoUrls: string[] } | null>(null);

  // Before a spot is picked, show what's left at the finish.
  const at = moment ?? momentAt(route, route.workoutDistanceM);

  // ---- What's on hand at this spot ----
  const leftByPack = new Map(packs.map((p) => [p.id, itemsLeftAt(p, at, entry)]));
  const leftOf = (id: string) => packs.reduce((sum, p) => sum + (leftByPack.get(p.id)?.get(id) ?? 0), 0);
  const choosable = items.filter((i) => i.category === (action === "ATE" ? "FOOD" : "HYDRATION"));
  const carried = choosable.filter((i) => leftOf(i.id) > 0);
  const item = choosable.find((i) => i.id === itemId) ?? null;
  const bottle = bottles.find((b) => b.id === bottleId) ?? null;

  const usedIds = new Set(entries.map((e) => e.itemId));
  const search = query.trim().toLowerCase();
  const others = choosable
    .filter((i) => !carried.includes(i) && i.id !== item?.id)
    .filter((i) => !search || `${i.brand ?? ""} ${i.name}`.toLowerCase().includes(search))
    .sort((a, b) => Number(usedIds.has(b.id)) - Number(usedIds.has(a.id)));
  const results = search || !item ? others.slice(0, MAX_RESULTS) : [];

  // ---- Match an item to the pack it came from ----
  const amount = parseFloat(quantity);
  const validAmount = Number.isFinite(amount) && amount > 0;
  const enoughIn = (pack: InstanceView) =>
    item != null && shortfallIfTaken(pack, at, { itemId: item.id, quantity: validAmount ? amount : 1 }, entry) == null;
  const autoSource = item
    ? packs.filter(enoughIn).sort((a, b) => leftByPack.get(b.id)!.get(item.id)! - leftByPack.get(a.id)!.get(item.id)!)[0]
    : undefined;
  const source =
    chosenSource === undefined ? autoSource : packs.find((p) => p.id === chosenSource) ?? undefined;
  const sourceLeft = source && item ? leftByPack.get(source.id)?.get(item.id) ?? 0 : 0;
  const sourceShort = source != null && !enoughIn(source);
  // Where to offer adding an unpacked item: a pack that already held it, else the first one.
  const packToAddTo = packs.find((p) => item && leftByPack.get(p.id)?.has(item.id)) ?? packs[0];

  // ---- Bottles ----
  const bottleState = bottle ? bottleAt(bottle, at, entry) : null;
  const sipMl = parseFloat(volumeMl);
  const validSip = Number.isFinite(sipMl) && sipMl > 0;
  const sipShortfall = bottle && validSip ? shortfallIfTaken(bottle, at, { volumeMl: sipMl }, entry) : null;
  const suggestion =
    bottle && moment && sipShortfall
      ? suggestRefills(bottle, moment, sipMl, { route, aidStations, exclude: entry, preferredM: refillSpotM })
      : null;
  const impliedRefills = suggestion && addRefill ? suggestion.refills : [];

  // ---- Refill: the same mix as last time, topped up to the same level ----
  const mixes = items.filter((i) => i.category === "HYDRATION");
  const lastRefill = bottleState?.lastRefill ?? [];
  const sameMix = mixId == null && lastRefill.length > 0;
  const fullMl = (bottle && capacityMl(bottle)) ?? (refillVolume(lastRefill) || null);
  const roomMl = fullMl != null ? Math.round(fullMl - (bottleState?.leftMl ?? 0)) : 0;
  const refillMlText = fillMl ?? (roomMl > 0 ? String(roomMl) : "");
  const refillMl = parseFloat(refillMlText);
  const fills = sameMix
    ? sameMixAgain(lastRefill, refillMl)
    : [{ itemId: mixId ?? mixes[0]?.id ?? "", quantity: parseFloat(mixServings), volumeMl: refillMl }];
  const validFill = fills.every((f) => f.itemId !== "" && f.volumeMl > 0 && f.quantity >= 0);
  const mixName = (id: string) => items.find((i) => i.id === id)?.name ?? "mix";

  function switchTo(next: Action) {
    setAction(next);
    setItemId(null);
    setQuery("");
    setError(null);
    setSaved(null);
    if ((next === "DRANK" || next === "REFILLED") && bottle == null && bottles.length === 1) setBottleId(bottles[0].id);
  }

  function pickItem(id: string) {
    setItemId(id);
    setBottleId(null);
    setQuery("");
    setChosenSource(defaultSource);
    setChoosingSource(false);
    setSaved(null);
  }

  function pickBottle(id: string) {
    setBottleId(id);
    setItemId(null);
    setMixId(null);
    setMixServings("1");
    setFillMl(null);
    setAddRefill(true);
    setRefillSpotM(null);
    setSaved(null);
  }

  async function save(work: () => Promise<{ text: string; undoUrls: string[] }>) {
    setSubmitting(true);
    setError(null);
    setSaved(null);
    try {
      const result = await work();
      router.refresh();
      if (isEditing) {
        onDone?.();
        return;
      }
      // Keep the spot: several things often happen at one aid station.
      setSaved(result);
      setItemId(null);
      setBottleId(null);
      setQuantity("1");
      setVolumeMl("");
      setChosenSource(defaultSource);
      setChoosingSource(false);
      setMixId(null);
      setMixServings("1");
      setFillMl(null);
      setAddRefill(true);
      setRefillSpotM(null);
      setRating(null);
      setNotes("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save");
    } finally {
      setSubmitting(false);
    }
  }

  const where = moment ? ` at mi ${(moment.distanceM / 1609.344).toFixed(1)}` : "";
  // With no moment (editing an entry that has no distance), its position is left as it was.
  const position = moment
    ? { timeOffsetSec: moment.timeSec ?? undefined, distanceOffsetM: moment.distanceM }
    : {};

  function saveConsumption(what: { item: NutritionItemLite } | { bottle: InstanceView; ml: number }) {
    return save(async () => {
      const none = isEditing ? null : undefined; // PATCH clears with null; POST omits
      const isItem = "item" in what;
      const { id, packed, fillEventIds } = await saveLogEntry(
        isEditing ? "PATCH" : "POST",
        isEditing ? `/api/log-entries/${entry.id}` : "/api/log-entries",
        {
          workoutId: isEditing ? undefined : workoutId,
          itemId: isItem ? what.item.id : none,
          sourceInstanceId: isItem ? source?.id ?? none : what.bottle.id,
          quantity: isItem ? amount : 1,
          volumeMl: isItem ? none : what.ml,
          ...position,
          refills:
            isItem || impliedRefills.length === 0
              ? undefined
              : impliedRefills.flatMap((r) =>
                  r.portions.map((p) => ({
                    ...p,
                    timeOffsetSec: r.moment.timeSec ?? undefined,
                    distanceOffsetM: r.moment.distanceM,
                  }))
                ),
          rating: rating ?? none,
          notes: notes.trim() || none,
        },
        { autoPack: chosenSource != null }
      );
      const text = isItem
        ? `${amount} × ${what.item.name}${where}${
            packed ? `, and packed ${packed.missing} more in ${packed.containerName} at the start` : ""
          }`
        : `${formatVolume(what.ml)} from ${containerLabel(what.bottle.container)}${where}${
            impliedRefills.length > 0
              ? `, refilled ${impliedRefills.map((r) => r.spot.label).join(" and ")}`
              : ""
          }`;
      return {
        text,
        undoUrls: [`/api/log-entries/${id}`, ...fillEventIds.map((f) => `/api/container-events/${f}`)],
      };
    });
  }

  function saveRefill(target: InstanceView) {
    return save(async () => {
      const res = await fetch("/api/container-events", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fills: fills.map((f) => ({
            instanceId: target.id,
            ...f,
            ...position,
            notes: notes.trim() || undefined,
          })),
        }),
      });
      if (!res.ok) throw new Error(await readApiError(res, "Failed to save the refill"));
      const created = (await res.json()) as { id: string }[];
      return {
        text: `refilled ${containerLabel(target.container)}${where}`,
        undoUrls: created.map(({ id }) => `/api/container-events/${id}`),
      };
    });
  }

  function saveNote(at: Moment) {
    return save(async () => {
      const res = await fetch("/api/workout-notes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workoutId,
          text: notes.trim(),
          timeOffsetSec: at.timeSec ?? undefined,
          distanceOffsetM: at.distanceM,
        }),
      });
      if (!res.ok) throw new Error(await readApiError(res, "Failed to save the note"));
      const { id } = (await res.json()) as { id: string };
      return { text: `note${where}`, undoUrls: [`/api/workout-notes/${id}`] };
    });
  }

  async function undo(urls: string[]) {
    setError(null);
    for (const url of urls) {
      const res = await fetch(url, { method: "DELETE" });
      if (!res.ok) {
        setError(await readApiError(res, "Couldn't undo"));
        router.refresh();
        return;
      }
    }
    setSaved(null);
    router.refresh();
  }

  // Entries saved without a position can still be edited without adding one.
  const momentOk = moment != null || (isEditing && entry.distanceOffsetM == null);
  const ready =
    momentOk &&
    (action === "NOTED"
      ? notes.trim() !== ""
      : action === "REFILLED"
      ? bottle != null && validFill
      : item
      ? validAmount
      : action === "DRANK" && bottle != null && validSip && (isPlan || sipShortfall == null || impliedRefills.length > 0));

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!ready || submitting) return;
    if (action === "NOTED") saveNote(moment!);
    else if (action === "REFILLED") saveRefill(bottle!);
    else if (item) saveConsumption({ item });
    else saveConsumption({ bottle: bottle!, ml: sipMl });
  }

  const verb = isPlan
    ? { ATE: "Eat", DRANK: "Drink", REFILLED: "Refill", NOTED: "Note" }
    : { ATE: "Ate", DRANK: "Drank", REFILLED: "Refilled", NOTED: "Note" };
  const submitLabel = submitting
    ? "Saving…"
    : isEditing
    ? "Save changes"
    : !moment
    ? "Pick a spot first"
    : action === "NOTED"
    ? "Save note"
    : action === "REFILLED"
    ? `Save · ${verb.REFILLED} ${bottle ? containerLabel(bottle.container) : "…"}`
    : item
    ? `Save · ${verb[action]} ${validAmount ? amount : "…"} ${item.name}`
    : bottle
    ? `Save · ${verb.DRANK} ${validSip ? formatVolume(sipMl) : "…"}${impliedRefills.length > 0 ? " + refill" : ""}`
    : "Save";

  const actions: Action[] = isEditing ? ["ATE", "DRANK"] : ["ATE", "DRANK", "REFILLED", "NOTED"];
  const isFurtherOn = (shortDistanceM: number | null) =>
    moment != null && shortDistanceM != null && shortDistanceM > moment.distanceM + 1;

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-4">
      <MomentPicker route={route} aidStations={aidStations} moment={moment} onChange={changeMoment} />
      {isEditing && pinnedDistanceM != null && Math.abs(pinnedDistanceM - (moment?.distanceM ?? -1)) > 1 && (
        <button
          type="button"
          onClick={() => changeMoment(momentAt(route, pinnedDistanceM))}
          className="-mt-2 self-start text-xs text-forest-700 underline"
        >
          Move to the pinned spot ({formatMiles(pinnedDistanceM)})
        </button>
      )}

      <div className={`grid gap-2 ${isEditing ? "grid-cols-2" : "grid-cols-4"}`} role="group" aria-label="What happened">
        {actions.map((a) => (
          <button
            key={a}
            type="button"
            aria-pressed={action === a}
            onClick={() => switchTo(a)}
            className={`rounded-md border py-2 text-sm ${
              action === a
                ? a === "ATE"
                  ? "border-amber-600 bg-amber-500/10 font-medium text-amber-800"
                  : a === "NOTED"
                  ? "border-stone-600 bg-stone-500/10 font-medium text-stone-800"
                  : "border-sky-700 bg-sky-500/10 font-medium text-sky-800"
                : "border-black/15 hover:bg-black/5"
            }`}
          >
            {verb[a]}
          </button>
        ))}
      </div>

      {action === "NOTED" && (
        <textarea
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          rows={3}
          maxLength={2000}
          aria-label="Note"
          placeholder={isPlan ? "Change socks, grab the headlamp…" : "Stomach turned, changed socks…"}
          className="w-full rounded-md border border-black/15 bg-transparent px-3 py-2 text-sm"
        />
      )}

      {(action === "DRANK" || action === "REFILLED") && (
        <div className="flex flex-col gap-2">
          {bottles.length === 0 && action === "REFILLED" && (
            <p className="text-sm text-black/60">
              No bottles on this {isPlan ? "plan" : "run"} yet. Add one under Carrying.
            </p>
          )}
          {bottles.map((b) => {
            const { leftMl, lastRefill: refillBefore } = bottleAt(b, at, entry);
            const isEmpty = leftMl < 0.5;
            // Finishing an empty bottle means it was refilled, so it held a full one.
            const finishMl = isEmpty ? capacityMl(b) ?? refillVolume(refillBefore) : leftMl;
            const canFinish = finishMl > 0 && (!isEmpty || refillBefore.length > 0);
            return (
              <div key={b.id} className="flex items-stretch gap-2">
                <div className="min-w-0 flex-1">
                  <Choice
                    selected={bottleId === b.id}
                    onClick={() => pickBottle(b.id)}
                    meta={moment ? (isEmpty ? "empty" : `~${formatVolume(leftMl)} left`) : undefined}
                  >
                    {containerLabel(b.container)}
                  </Choice>
                </div>
                {action === "DRANK" && !isEditing && moment && canFinish && (
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => {
                      // If that only works with a refill, show it for a look before saving.
                      if (shortfallIfTaken(b, at, { volumeMl: finishMl })) {
                        pickBottle(b.id);
                        setVolumeMl(String(Math.floor(finishMl * 100) / 100));
                      } else {
                        saveConsumption({ bottle: b, ml: finishMl });
                      }
                    }}
                    title={`${isPlan ? "Drink" : "Drank"} everything left in it`}
                    className="shrink-0 rounded-md border border-sky-700/40 px-3 text-sm text-sky-800 hover:bg-sky-500/10 disabled:opacity-50"
                  >
                    {isPlan ? "Finish it" : "Finished it"}
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}

      {action === "DRANK" && bottle && (
        <div>
          <label className={labelClass}>
            About how much? (ml)
            <input
              type="number"
              min={0}
              step="any"
              value={volumeMl}
              onChange={(e) => setVolumeMl(e.target.value)}
              className={inputClass}
            />
          </label>
          {sipShortfall && suggestion && (
            <div className="mt-2 flex flex-col gap-2 rounded-md border border-sky-700/30 bg-sky-500/5 px-3 py-2 text-xs">
              <p className="text-black/70">
                {isFurtherOn(sipShortfall.distanceOffsetM)
                  ? `You ${isPlan ? "plan to drink" : "also drank"} from it at mi ${(
                      sipShortfall.distanceOffsetM! / 1609.344
                    ).toFixed(1)}, so it ${isPlan ? "needs a refill" : "must have been refilled"}.`
                  : `${
                      sipShortfall.available < 0.5
                        ? `It ${isPlan ? "will be" : "was"} empty here`
                        : `Only ${formatVolume(sipShortfall.available)} ${isPlan ? "will be" : "was"} left here`
                    }, so it ${isPlan ? "needs a refill" : "must have been refilled"}.`}
              </p>
              <label className="flex items-center gap-2 font-medium">
                <input type="checkbox" checked={addRefill} onChange={(e) => setAddRefill(e.target.checked)} />
                {isPlan ? "Plan a refill" : "Add the refill"}
              </label>
              {addRefill && (
                <>
                  <select
                    aria-label="Where it was refilled"
                    value={suggestion.refills[0].spot.distanceM}
                    onChange={(e) => setRefillSpotM(Number(e.target.value))}
                    className="w-full rounded-md border border-black/15 bg-white px-2 py-1.5"
                  >
                    {suggestion.spots.map((s) => (
                      <option key={s.distanceM} value={s.distanceM}>
                        {s.label.charAt(0).toUpperCase() + s.label.slice(1)}
                      </option>
                    ))}
                  </select>
                  {suggestion.refills.slice(1).map((r) => (
                    <p key={r.moment.distanceM} className="text-black/70">
                      And again {r.spot.label}.
                    </p>
                  ))}
                  <p className="text-black/60">
                    {formatVolume(suggestion.refills[0].portions.reduce((sum, p) => sum + p.volumeMl, 0))}, same mix as
                    last time: {suggestion.refills[0].portions.map((p) => `${p.quantity} × ${mixName(p.itemId)}`).join(" + ")}
                  </p>
                </>
              )}
              {!addRefill && (
                <p className="text-amber-700">
                  {isPlan ? "The plan will show it running short." : "Without a refill, lower the amount to save this."}
                </p>
              )}
            </div>
          )}
          {sipShortfall && !suggestion && (
            <p className="mt-2 text-xs text-amber-700">
              {isFurtherOn(sipShortfall.distanceOffsetM)
                ? `That leaves too little for the drink ${isPlan ? "planned" : "logged"} at mi ${(
                    sipShortfall.distanceOffsetM! / 1609.344
                  ).toFixed(1)}.`
                : sipShortfall.available < 0.5
                ? `It ${isPlan ? "will be" : "was"} empty here.`
                : `Only ${formatVolume(sipShortfall.available)} ${isPlan ? "will be" : "was"} in it here.`}{" "}
              {isPlan ? (
                "The plan will show it running short."
              ) : isEditing ? (
                "Log the missing fill first."
              ) : (
                <button type="button" onClick={() => switchTo("REFILLED")} className="underline">
                  Log a fill
                </button>
              )}
            </p>
          )}
        </div>
      )}

      {action === "REFILLED" && bottle && (
        <div className="grid grid-cols-2 gap-3">
          <label className={`${labelClass} col-span-2`}>
            With
            <select
              value={mixId ?? (sameMix ? "" : mixes[0]?.id)}
              onChange={(e) => setMixId(e.target.value || null)}
              className={inputClass}
            >
              {lastRefill.length > 0 && (
                <option value="">Same as last time ({lastRefill.map((f) => mixName(f.itemId!)).join(" + ")})</option>
              )}
              {mixes.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </select>
          </label>
          <label className={labelClass}>
            Added (ml)
            <input
              type="number"
              min={0}
              step="any"
              value={refillMlText}
              onChange={(e) => setFillMl(e.target.value)}
              className={inputClass}
            />
          </label>
          {sameMix ? (
            <p className="self-end pb-2 text-xs text-black/60">
              {validFill && fills.map((f) => `${f.quantity} × ${mixName(f.itemId)}`).join(" + ")}
            </p>
          ) : (
            <label className={labelClass}>
              Servings of mix
              <input
                type="number"
                min={0}
                step="any"
                value={mixServings}
                onChange={(e) => setMixServings(e.target.value)}
                className={inputClass}
              />
            </label>
          )}
        </div>
      )}

      {(action === "ATE" || action === "DRANK") && (
        <div className="flex flex-col gap-2">
          {action === "ATE" && carried.length > 0 && (
            <p className={labelClass}>{isPlan ? "You'll be carrying" : "You were carrying"}</p>
          )}
          {carried.map((i) => (
            <Choice
              key={i.id}
              selected={itemId === i.id}
              onClick={() => pickItem(i.id)}
              meta={`${round(leftOf(i.id))} left`}
            >
              {i.name}
            </Choice>
          ))}
          {item && !carried.includes(item) && (
            <Choice selected onClick={() => pickItem(item.id)}>
              {item.name}
            </Choice>
          )}

          {choosable.length === 0 ? (
            <p className="text-sm text-black/60">
              No {action === "ATE" ? "food" : "drinks"} defined yet. Add some on the{" "}
              <a href="/nutrition" className="underline">
                nutrition page
              </a>
              .
            </p>
          ) : (
            (others.length > 0 || search) && (
              <div className="relative">
                <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-black/40" aria-hidden />
                <input
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key !== "Enter") return;
                    e.preventDefault();
                    if (search && results[0]) pickItem(results[0].id);
                  }}
                  aria-label="Search items"
                  placeholder={
                    action === "DRANK"
                      ? "Something else (cup at an aid station…)"
                      : carried.length > 0
                      ? "Something else (aid table food…)"
                      : "Search food"
                  }
                  className="w-full rounded-md border border-black/15 bg-transparent py-2 pl-9 pr-3 text-sm"
                />
              </div>
            )
          )}
          {/* With nothing typed, list items only when there's nothing carried to pick from. */}
          {(search || (carried.length === 0 && bottle == null && (action === "ATE" || bottles.length === 0))) &&
            results.map((i) => (
              <Choice key={i.id} selected={false} onClick={() => pickItem(i.id)} meta={i.brand}>
                {i.name}
              </Choice>
            ))}
          {search && results.length === 0 && (
            <p className="text-xs text-black/60">
              No match. Add it on the{" "}
              <a href="/nutrition" className="underline">
                nutrition page
              </a>
              .
            </p>
          )}
        </div>
      )}

      {item && (action === "ATE" || action === "DRANK") && (
        <div className="flex flex-col gap-3">
          <div className="flex items-center justify-between gap-3 rounded-md bg-black/[0.03] px-3 py-2">
            <span className="text-sm">
              How many?
              {item.servingUnit && <span className="text-xs text-black/60"> ({item.servingUnit})</span>}
            </span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                aria-label="One less"
                disabled={!validAmount || amount <= 1}
                onClick={() => setQuantity(String(round(amount - 1)))}
                className="flex h-8 w-8 items-center justify-center rounded-md border border-black/15 bg-white disabled:opacity-40"
              >
                <Minus size={14} />
              </button>
              <input
                type="text"
                inputMode="decimal"
                aria-label="Quantity"
                value={quantity}
                onChange={(e) => /^[0-9]*\.?[0-9]*$/.test(e.target.value) && setQuantity(e.target.value)}
                className="w-12 bg-transparent text-center text-sm font-semibold tabular-nums"
              />
              <button
                type="button"
                aria-label="One more"
                onClick={() => setQuantity(String(round((validAmount ? amount : 0) + 1)))}
                className="flex h-8 w-8 items-center justify-center rounded-md border border-black/15 bg-white"
              >
                <Plus size={14} />
              </button>
            </div>
          </div>
          {validAmount && nutrientSummary(item, amount) && (
            <p className="-mt-1 text-xs text-black/60">{nutrientSummary(item, amount)}</p>
          )}

          {moment && packs.length > 0 && (
            <div className="flex items-start gap-2 text-xs text-black/60">
              {source && !sourceShort ? (
                <PackageCheck size={14} className="mt-0.5 shrink-0 text-forest-700" aria-hidden />
              ) : (
                <Info size={14} className="mt-0.5 shrink-0" aria-hidden />
              )}
              <div className="min-w-0 flex-1">
                {choosingSource ? (
                  <select
                    autoFocus
                    aria-label="Where it came from"
                    value={source?.id ?? ""}
                    onChange={(e) => {
                      setChosenSource(e.target.value || null);
                      setChoosingSource(false);
                    }}
                    onBlur={() => setChoosingSource(false)}
                    className="w-full rounded-md border border-black/15 bg-transparent px-2 py-1"
                  >
                    <option value="">Not from a container</option>
                    {packs.map((p) => (
                      <option key={p.id} value={p.id}>
                        {containerLabel(p.container)} ({round(leftByPack.get(p.id)?.get(item.id) ?? 0)} left)
                      </option>
                    ))}
                  </select>
                ) : (
                  <>
                    {!source ? (
                      <>
                        <span className="font-medium text-black/80">
                          {leftOf(item.id) > 0 ? "Not taken from your inventory." : "Unplanned item."}
                        </span>{" "}
                        {leftOf(item.id) > 0
                          ? chosenSource === undefined
                            ? `What you packed is already ${isPlan ? "planned" : "logged"} elsewhere on the route.`
                            : "It still counts toward your totals."
                          : "Not in what you packed; it still counts toward your totals."}{" "}
                        {chosenSource === undefined && packToAddTo && (
                          <button
                            type="button"
                            onClick={() => setChosenSource(packToAddTo.id)}
                            className="text-forest-700 underline"
                          >
                            It was in {containerLabel(packToAddTo.container)}
                          </button>
                        )}
                      </>
                    ) : sourceShort ? (
                      isPlan ? (
                        `From ${containerLabel(source.container)}, which will show as running short.`
                      ) : (
                        `From ${containerLabel(source.container)}. What's missing will be added to its starting pack.`
                      )
                    ) : (
                      `From ${containerLabel(source.container)}, ${round(sourceLeft - (validAmount ? amount : 0))} left after this.`
                    )}{" "}
                    {(source || chosenSource !== undefined) && (
                      <button type="button" onClick={() => setChoosingSource(true)} className="underline">
                        Change
                      </button>
                    )}
                  </>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {action !== "NOTED" && <details className="text-sm" open={isEditing || undefined}>
        <summary className="cursor-pointer select-none text-xs text-black/60">
          {isPlan || action === "REFILLED" ? "Add a note" : "Add a rating or note"}
        </summary>
        <div className="mt-2 flex flex-col gap-3">
          {!isPlan && action !== "REFILLED" && (
            <div>
              <span className={labelClass}>How&apos;d it go down? (1 bad, 5 great)</span>
              <div className="mt-1 flex gap-1.5">
                {[1, 2, 3, 4, 5].map((n) => (
                  <button
                    key={n}
                    type="button"
                    aria-pressed={rating === n}
                    onClick={() => setRating(rating === n ? null : n)}
                    className={`h-8 w-8 rounded-md border text-sm ${
                      rating === n ? "border-forest-700 bg-forest-50 font-medium" : "border-black/15 hover:bg-black/5"
                    }`}
                  >
                    {n}
                  </button>
                ))}
              </div>
            </div>
          )}
          <textarea
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            rows={2}
            aria-label="Notes"
            placeholder="Notes"
            className={inputClass}
          />
        </div>
      </details>}

      {error && <p className="text-sm text-red-600">{error}</p>}

      <div className="flex gap-2">
        <button
          type="submit"
          disabled={!ready || submitting}
          className="min-w-0 flex-1 rounded-md bg-forest-700 px-4 py-2 text-sm font-medium text-white hover:bg-forest-800 disabled:opacity-50"
        >
          {submitLabel}
        </button>
        {onDone && (
          <button type="button" onClick={onDone} className={secondaryButton}>
            Cancel
          </button>
        )}
      </div>

      <div role="status" className="empty:hidden">
        {saved && (
          <p className="text-xs text-black/60">
            Saved: {saved.text}.{" "}
            <button type="button" onClick={() => undo(saved.undoUrls)} className="underline">
              Undo
            </button>
          </p>
        )}
      </div>
    </form>
  );
}
