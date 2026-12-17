import { prisma } from "@/lib/prisma";
import {
  buildContainerLedger,
  computeContainerState,
  computeSolidInventoryState,
  InsufficientQuantityError,
  type ContainerFillInput,
  type SourcedConsumptionInput,
} from "@/lib/containerMath";

// Server-side rules shared by the log-entry and container-event APIs, so that
// a container's inventory (fills minus sourced log entries) can never go
// negative, whichever side of it is being changed.

export type LogEntryShape = {
  workoutId: string;
  itemId: string | null;
  sourceInstanceId: string | null;
  quantity: number;
  volumeMl: number | null;
  timeOffsetSec: number | null;
  distanceOffsetM: number | null;
};

async function loadInstance(instanceId: string) {
  return prisma.containerInstance.findUnique({
    where: { id: instanceId },
    include: {
      container: true,
      events: { include: { item: true } },
      logEntries: { include: { item: true } },
    },
  });
}

type LoadedInstance = NonNullable<Awaited<ReturnType<typeof loadInstance>>>;

/** Returns an error message if the ledger overdraws the container, else null. */
function inventoryError(
  carryMode: "LIQUID" | "SOLID" | null,
  fills: ContainerFillInput[],
  consumptions: SourcedConsumptionInput[]
): string | null {
  const ledger = buildContainerLedger(fills, consumptions);
  try {
    if (carryMode === "LIQUID") computeContainerState(ledger, { strict: true });
    else computeSolidInventoryState(ledger, { strict: true });
    return null;
  } catch (err) {
    if (err instanceof InsufficientQuantityError) {
      return carryMode === "LIQUID"
        ? `Not enough liquid in the container at that point: only ${Math.round(err.available)}ml left`
        : `Not enough packed in the container at that point: only ${err.available} left`;
    }
    throw err;
  }
}

/**
 * Validates a log entry about to be created (`existingId` null) or updated.
 * Returns an error message, or null if it is valid.
 */
export async function validateLogEntry(
  entry: LogEntryShape,
  existingId: string | null
): Promise<string | null> {
  if (!entry.sourceInstanceId) {
    if (!entry.itemId) return "Pick an item";
    if (entry.volumeMl != null) return "Volume only applies when drinking from a container";
    return null;
  }

  const instance = await loadInstance(entry.sourceInstanceId);
  if (!instance || instance.workoutId !== entry.workoutId) {
    return "That container isn't part of this activity";
  }

  const isLiquid = instance.container.carryMode === "LIQUID";
  if (isLiquid && (entry.itemId || !entry.volumeMl)) {
    return "Drinking from a bottle or flask is logged as a volume (ml) of what's in it";
  }
  if (!isLiquid && (!entry.itemId || entry.volumeMl != null)) {
    return "Pick which packed item was eaten";
  }

  const item = entry.itemId
    ? await prisma.nutritionItem.findUnique({ where: { id: entry.itemId } })
    : null;
  if (entry.itemId && !item) return "Unknown item";

  const others = instance.logEntries.filter((e) => e.id !== existingId);
  const candidate: SourcedConsumptionInput = {
    id: existingId ?? "pending",
    itemId: entry.itemId,
    item,
    quantity: isLiquid ? null : entry.quantity,
    volumeMl: entry.volumeMl,
    timeOffsetSec: entry.timeOffsetSec,
    distanceOffsetM: entry.distanceOffsetM,
    createdAt: new Date(),
  };
  return inventoryError(instance.container.carryMode, instance.events, [...others.map(asConsumption), candidate]);
}

/**
 * Validates replacing (or, with `replacement` null, deleting) a FILL event:
 * the container's already-logged consumption must still fit.
 */
export async function validateFillChange(
  instanceId: string,
  fillId: string | null,
  replacement: ContainerFillInput | null
): Promise<string | null> {
  const instance = await loadInstance(instanceId);
  if (!instance) return "Container not found";
  const fills: ContainerFillInput[] = instance.events.filter((f) => f.id !== fillId);
  if (replacement) fills.push(replacement);
  const error = inventoryError(
    instance.container.carryMode,
    fills,
    instance.logEntries.map(asConsumption)
  );
  return error && `${error}. Remove or move what was consumed from it first.`;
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
