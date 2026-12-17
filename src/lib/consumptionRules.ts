import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { containerLabel } from "@/lib/format";
import {
  buildContainerLedger,
  computeContainerState,
  computeSolidInventoryState,
  type ContainerFillInput,
  type Shortfall,
  type SourcedConsumptionInput,
} from "@/lib/containerMath";

// Server-side rules shared by the log-entry and container-event APIs.
//
// A container's inventory is its fills minus the log entries sourced from it.
// On an ACTIVITY that inventory is a record of what was actually carried, so
// it can't go negative: a change that would overdraw it is refused (with the
// missing amount, so the UI can offer to add it to what was packed). On a
// PLAN, running short is something to plan around, so it's allowed and shown
// as a warning instead.

export type LogEntryShape = {
  workoutId: string;
  itemId: string | null;
  sourceInstanceId: string | null;
  quantity: number;
  volumeMl: number | null;
  timeOffsetSec: number | null;
  distanceOffsetM: number | null;
};

/**
 * Refills that have to exist for an entry to be possible ("it was empty, so I
 * must have refilled it"), saved together with the entry.
 */
export const refillsSchema = z
  .array(
    z.object({
      itemId: z.string().min(1),
      quantity: z.number().nonnegative(),
      volumeMl: z.number().positive(),
      timeOffsetSec: z.number().int().nonnegative().optional(),
      distanceOffsetM: z.number().nonnegative(),
    })
  )
  .max(50);
export type EntryRefill = z.infer<typeof refillsSchema>[number];

/** Missing packed servings that would make an activity entry valid. */
export type PackShortfall = {
  instanceId: string;
  containerName: string;
  itemId: string;
  itemName: string;
  missing: number;
};

export type RuleViolation = { error: string; shortfall?: PackShortfall };

async function loadInstance(instanceId: string) {
  return prisma.containerInstance.findUnique({
    where: { id: instanceId },
    include: {
      workout: { select: { kind: true } },
      container: true,
      events: { include: { item: true } },
      logEntries: { include: { item: true } },
    },
  });
}

type LoadedInstance = NonNullable<Awaited<ReturnType<typeof loadInstance>>>;

function shortfallsOf(
  carryMode: "LIQUID" | "SOLID" | null,
  fills: ContainerFillInput[],
  consumptions: SourcedConsumptionInput[]
): Shortfall[] {
  const ledger = buildContainerLedger(fills, consumptions);
  return carryMode === "LIQUID"
    ? computeContainerState(ledger).shortfalls
    : computeSolidInventoryState(ledger).shortfalls;
}

function describe(carryMode: "LIQUID" | "SOLID" | null, first: Shortfall): string {
  return carryMode === "LIQUID"
    ? `Not enough liquid in the container at that point: only ${Math.round(first.available)}ml left`
    : `Not enough ${first.name} packed in the container at that point: only ${first.available} left`;
}

/**
 * Validates a log entry about to be created (`existingId` null) or updated.
 * Returns null if it's valid.
 */
export async function validateLogEntry(
  entry: LogEntryShape,
  existingId: string | null,
  refills: EntryRefill[] = []
): Promise<RuleViolation | null> {
  if (!entry.sourceInstanceId) {
    if (refills.length > 0) return { error: "Only a bottle or flask can be refilled" };
    if (!entry.itemId) return { error: "Pick an item" };
    if (entry.volumeMl != null) return { error: "Volume only applies when drinking from a container" };
    return null;
  }

  const instance = await loadInstance(entry.sourceInstanceId);
  if (!instance || instance.workoutId !== entry.workoutId) {
    return { error: "That container isn't part of this activity" };
  }

  const isLiquid = instance.container.carryMode === "LIQUID";
  if (isLiquid && (entry.itemId || !entry.volumeMl)) {
    return { error: "Drinking from a bottle or flask is logged as a volume (ml) of what's in it" };
  }
  if (!isLiquid && refills.length > 0) return { error: "Only a bottle or flask can be refilled" };
  if (!isLiquid && (!entry.itemId || entry.volumeMl != null)) {
    return { error: "Pick which item was taken from the container" };
  }

  const item = entry.itemId
    ? await prisma.nutritionItem.findUnique({ where: { id: entry.itemId } })
    : null;
  if (entry.itemId && !item) return { error: "Unknown item" };

  if (instance.workout.kind === "PLAN") return null;

  const others = instance.logEntries.filter((e) => e.id !== existingId);
  const candidate: SourcedConsumptionInput = {
    id: existingId ?? "pending",
    itemId: entry.itemId,
    item,
    quantity: isLiquid ? null : entry.quantity,
    volumeMl: entry.volumeMl,
    timeOffsetSec: entry.timeOffsetSec,
    distanceOffsetM: entry.distanceOffsetM,
    // An edited entry keeps its place among events at the same spot.
    createdAt: instance.logEntries.find((e) => e.id === existingId)?.createdAt ?? new Date(),
  };
  const added: ContainerFillInput[] = refills.map((r, i) => ({
    ...r,
    id: `refill-${i}`,
    item: null,
    timeOffsetSec: r.timeOffsetSec ?? null,
    createdAt: justBefore(candidate.createdAt),
  }));
  const shortfalls = shortfallsOf(instance.container.carryMode, [...instance.events, ...added], [
    ...others.map(asConsumption),
    candidate,
  ]);
  if (shortfalls.length === 0) return null;

  const violation: RuleViolation = { error: describe(instance.container.carryMode, shortfalls[0]) };
  if (!isLiquid && item) {
    // Shortfalls aren't consumed, so they don't reduce what's left for later
    // entries: packing their total at the start covers every one of them.
    const missing = shortfalls
      .filter((s) => s.itemId === item.id)
      .reduce((sum, s) => sum + (s.requested - s.available), 0);
    if (missing > 0) {
      violation.shortfall = {
        instanceId: instance.id,
        containerName: containerLabel(instance.container),
        itemId: item.id,
        itemName: item.name,
        missing,
      };
    }
  }
  return violation;
}

/**
 * Validates replacing (or, with `replacement` null, deleting) a FILL event:
 * on an activity, what was already consumed from the container must still fit.
 */
export async function validateFillChange(
  instanceId: string,
  fillId: string | null,
  replacement: ContainerFillInput | null
): Promise<string | null> {
  const instance = await loadInstance(instanceId);
  if (!instance) return "Container not found";
  if (instance.workout.kind === "PLAN") return null;

  const fills: ContainerFillInput[] = instance.events.filter((f) => f.id !== fillId);
  if (replacement) fills.push(replacement);
  const shortfalls = shortfallsOf(
    instance.container.carryMode,
    fills,
    instance.logEntries.map(asConsumption)
  );
  return shortfalls.length
    ? `${describe(instance.container.carryMode, shortfalls[0])}. Remove or move what was consumed from it first.`
    : null;
}

function justBefore(date: string | Date): Date {
  return new Date(new Date(date).getTime() - 1);
}

/** The FILLs to save with an entry created at `entryCreatedAt`. */
export function createRefills(instanceId: string, refills: EntryRefill[], entryCreatedAt: Date) {
  return refills.map((r) =>
    prisma.containerEvent.create({
      data: { ...r, instanceId, type: "FILL", createdAt: justBefore(entryCreatedAt) },
    })
  );
}

/** A FILL at the start of the route that packs the missing servings. */
export function packAtStart(shortfall: PackShortfall) {
  return prisma.containerEvent.create({
    data: {
      instanceId: shortfall.instanceId,
      type: "FILL",
      itemId: shortfall.itemId,
      quantity: shortfall.missing,
      timeOffsetSec: 0,
      distanceOffsetM: 0,
      notes: "added when logging",
    },
  });
}

function asConsumption(e: LoadedInstance["logEntries"][number]): SourcedConsumptionInput {
  return {
    id: e.id,
    itemId: e.itemId,
    item: e.item,
    quantity: e.itemId ? e.quantity : null,
    volumeMl: e.volumeMl,
    timeOffsetSec: e.timeOffsetSec,
    distanceOffsetM: e.distanceOffsetM,
    createdAt: e.createdAt,
  };
}

/** What the log-entry APIs return with each entry. */
export const logEntryInclude = {
  item: true,
  sourceInstance: { include: { container: true } },
} as const;
