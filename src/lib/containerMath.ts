type ContainerEventItem = {
  id?: string;
  name?: string;
  calories: number | null;
  carbsG: number | null;
  proteinG: number | null;
  fatG: number | null;
  sodiumMg: number | null;
  caffeineMg: number | null;
};

/**
 * One step in a container's inventory history. FILL steps come from the
 * container's own ContainerEvents; DRINK/EAT steps come from LogEntries
 * sourced from the container (see buildContainerLedger). `id` is the id of
 * the underlying ContainerEvent or LogEntry.
 */
export type ContainerLedgerEvent = {
  id: string;
  type: "FILL" | "DRINK" | "EAT";
  itemId?: string | null;
  quantity: number | null;
  volumeMl: number | null;
  timeOffsetSec: number | null;
  distanceOffsetM: number | null;
  createdAt: string | Date;
  item: ContainerEventItem | null;
};

/** A container's FILL event (adds liquid, or packs items). */
export type ContainerFillInput = Omit<ContainerLedgerEvent, "type">;

/**
 * A LogEntry sourced from the container. From a LIQUID container it is a
 * volume of the mix (itemId null, volumeMl set); from a SOLID container it is
 * servings of a packed item (itemId set).
 */
export type SourcedConsumptionInput = Omit<ContainerLedgerEvent, "type">;

export function buildContainerLedger(
  fills: ContainerFillInput[],
  consumptions: SourcedConsumptionInput[]
): ContainerLedgerEvent[] {
  return [
    ...fills.map((f) => ({ ...f, type: "FILL" as const })),
    ...consumptions.map((c) => ({
      ...c,
      type: c.itemId != null || c.item != null ? ("EAT" as const) : ("DRINK" as const),
    })),
  ];
}

export type Concentration = {
  caloriesPerMl: number;
  carbsGPerMl: number;
  proteinGPerMl: number;
  fatGPerMl: number;
  sodiumMgPerMl: number;
  caffeineMgPerMl: number;
};

export type DrinkConsumption = {
  eventId: string;
  volumeMl: number;
  calories: number;
  carbsG: number;
  proteinG: number;
  fatG: number;
  sodiumMg: number;
  caffeineMg: number;
};

/**
 * A consumption that asked for more than the container held at that point.
 * In strict mode this throws instead; otherwise it's recorded here (used to
 * warn on plans, where running short is something to plan around).
 */
export type Shortfall = {
  eventId: string;
  itemId: string | null; // null for a sip of a LIQUID container's mix
  name: string;
  unit: "servings" | "ml";
  requested: number;
  available: number;
  timeOffsetSec: number | null;
  distanceOffsetM: number | null;
};

export type ContainerState = {
  currentVolumeMl: number;
  totalFilledMl: number;
  totalDrunkMl: number;
  drinkConsumption: DrinkConsumption[];
  shortfalls: Shortfall[];
  totals: Omit<DrinkConsumption, "eventId" | "volumeMl">;
};

export class InsufficientQuantityError extends Error {
  constructor(public available: number, public requested: number) {
    super(`Not enough available: requested ${requested}, only ${available} left`);
    this.name = "InsufficientQuantityError";
  }
}

/**
 * Orders a ledger along the route. Distance is preferred (plans have no
 * timestamps, and distance never goes backwards), then time. Either offset
 * being 0 means the start. Events with no position sort last. At the same
 * spot, events keep the order they were entered ("finished it, then refilled
 * it"), except at the start, where packing always comes before eating.
 */
export function sortLedger(events: ContainerLedgerEvent[]): ContainerLedgerEvent[] {
  const isStart = (e: ContainerLedgerEvent) =>
    e.distanceOffsetM === 0 || (e.distanceOffsetM == null && e.timeOffsetSec === 0);
  const distance = (e: ContainerLedgerEvent) => (isStart(e) ? 0 : e.distanceOffsetM);
  const time = (e: ContainerLedgerEvent) => (isStart(e) ? 0 : e.timeOffsetSec);
  const created = (e: ContainerLedgerEvent) => new Date(e.createdAt).getTime();

  const positioned = events.filter((e) => distance(e) != null || time(e) != null);
  const byDistance = positioned.every((e) => distance(e) != null);
  const byTime = !byDistance && positioned.every((e) => time(e) != null);
  const key = (e: ContainerLedgerEvent): number => {
    if (byDistance) return distance(e) ?? Infinity;
    if (byTime) return time(e) ?? Infinity;
    // Some events only have a distance and others only a time, with no route
    // here to convert between them.
    return time(e) ?? created(e) / 1000;
  };

  return [...events].sort((a, b) => {
    const ka = key(a);
    const kb = key(b);
    if (ka !== kb) return ka - kb;
    if (ka === 0 && a.type !== b.type) {
      if (a.type === "FILL") return -1;
      if (b.type === "FILL") return 1;
    }
    return created(a) - created(b);
  });
}

function concentrationOf(fill: ContainerLedgerEvent): Concentration {
  const servings = fill.quantity ?? 0;
  const item = fill.item;
  const fillVolumeMl = fill.volumeMl ?? 0;
  const scale = fillVolumeMl > 0 ? servings / fillVolumeMl : 0;

  return {
    caloriesPerMl: (item?.calories ?? 0) * scale,
    carbsGPerMl: (item?.carbsG ?? 0) * scale,
    proteinGPerMl: (item?.proteinG ?? 0) * scale,
    fatGPerMl: (item?.fatG ?? 0) * scale,
    sodiumMgPerMl: (item?.sodiumMg ?? 0) * scale,
    caffeineMgPerMl: (item?.caffeineMg ?? 0) * scale,
  };
}

const ZERO_CONCENTRATION: Concentration = {
  caloriesPerMl: 0,
  carbsGPerMl: 0,
  proteinGPerMl: 0,
  fatGPerMl: 0,
  sodiumMgPerMl: 0,
  caffeineMgPerMl: 0,
};

function blend(
  base: Concentration,
  baseVolumeMl: number,
  added: Concentration,
  addedVolumeMl: number
): Concentration {
  const totalVolumeMl = baseVolumeMl + addedVolumeMl;
  if (totalVolumeMl <= 0) return ZERO_CONCENTRATION;

  const mix = <K extends keyof Concentration>(key: K): number =>
    (base[key] * baseVolumeMl + added[key] * addedVolumeMl) / totalVolumeMl;

  return {
    caloriesPerMl: mix("caloriesPerMl"),
    carbsGPerMl: mix("carbsGPerMl"),
    proteinGPerMl: mix("proteinGPerMl"),
    fatGPerMl: mix("fatGPerMl"),
    sodiumMgPerMl: mix("sodiumMgPerMl"),
    caffeineMgPerMl: mix("caffeineMgPerMl"),
  };
}

/**
 * Derives running volume and consumed macros for a LIQUID container instance
 * from its ordered ledger (fills + sourced drinks). Concentration is a volume-
 * weighted blend across fills, so topping off a partially-full container with
 * plain water correctly dilutes (rather than discards) whatever's left in it.
 */
export function computeContainerState(
  events: ContainerLedgerEvent[],
  options?: { strict?: boolean }
): ContainerState {
  const sorted = sortLedger(events.filter((e) => e.type === "FILL" || e.type === "DRINK"));

  let currentVolumeMl = 0;
  let totalFilledMl = 0;
  let totalDrunkMl = 0;
  let currentConcentration: Concentration = ZERO_CONCENTRATION;
  const drinkConsumption: DrinkConsumption[] = [];
  const shortfalls: Shortfall[] = [];

  const totals = {
    calories: 0,
    carbsG: 0,
    proteinG: 0,
    fatG: 0,
    sodiumMg: 0,
    caffeineMg: 0,
  };

  for (const event of sorted) {
    const eventVolumeMl = event.volumeMl ?? 0;
    if (event.type === "FILL") {
      currentConcentration = blend(
        currentConcentration,
        currentVolumeMl,
        concentrationOf(event),
        eventVolumeMl
      );
      currentVolumeMl += eventVolumeMl;
      totalFilledMl += eventVolumeMl;
    } else {
      if (eventVolumeMl > currentVolumeMl + 1e-9) {
        if (options?.strict) {
          throw new InsufficientQuantityError(Math.max(currentVolumeMl, 0), eventVolumeMl);
        }
        shortfalls.push({
          eventId: event.id,
          itemId: null,
          name: "drink",
          unit: "ml",
          requested: eventVolumeMl,
          available: Math.max(currentVolumeMl, 0),
          timeOffsetSec: event.timeOffsetSec,
          distanceOffsetM: event.distanceOffsetM,
        });
      }
      const drinkVolume = Math.min(eventVolumeMl, Math.max(currentVolumeMl, 0));
      currentVolumeMl -= drinkVolume;
      totalDrunkMl += drinkVolume;

      const c = currentConcentration;
      const consumption: DrinkConsumption = {
        eventId: event.id,
        volumeMl: drinkVolume,
        calories: c.caloriesPerMl * drinkVolume,
        carbsG: c.carbsGPerMl * drinkVolume,
        proteinG: c.proteinGPerMl * drinkVolume,
        fatG: c.fatGPerMl * drinkVolume,
        sodiumMg: c.sodiumMgPerMl * drinkVolume,
        caffeineMg: c.caffeineMgPerMl * drinkVolume,
      };
      drinkConsumption.push(consumption);

      totals.calories += consumption.calories;
      totals.carbsG += consumption.carbsG;
      totals.proteinG += consumption.proteinG;
      totals.fatG += consumption.fatG;
      totals.sodiumMg += consumption.sodiumMg;
      totals.caffeineMg += consumption.caffeineMg;
    }
  }

  return { currentVolumeMl, totalFilledMl, totalDrunkMl, drinkConsumption, shortfalls, totals };
}

export type SolidInventoryItem = {
  itemId: string;
  name: string;
  packed: number;
  eaten: number;
  remaining: number;
};

export type SolidConsumption = {
  eventId: string;
  itemId: string;
  name: string;
  quantity: number;
  calories: number;
  carbsG: number;
  proteinG: number;
  fatG: number;
  sodiumMg: number;
  caffeineMg: number;
};

export type SolidInventoryState = {
  perItem: SolidInventoryItem[];
  eatConsumption: SolidConsumption[];
  shortfalls: Shortfall[];
  totals: Omit<SolidConsumption, "eventId" | "itemId" | "name" | "quantity">;
};

/**
 * Derives packed/eaten/remaining counts and consumed macros for a SOLID
 * container instance (e.g. a vest or belt) from its ordered ledger (packs + sourced eats).
 * Each packed unit is a whole item, so no blending is needed — macros come
 * directly from the eaten item's own per-serving values.
 */
export function computeSolidInventoryState(
  events: ContainerLedgerEvent[],
  options?: { strict?: boolean }
): SolidInventoryState {
  const sorted = sortLedger(events.filter((e) => e.type === "FILL" || e.type === "EAT"));

  const perItemMap = new Map<string, SolidInventoryItem>();
  const eatConsumption: SolidConsumption[] = [];
  const shortfalls: Shortfall[] = [];
  const totals = {
    calories: 0,
    carbsG: 0,
    proteinG: 0,
    fatG: 0,
    sodiumMg: 0,
    caffeineMg: 0,
  };

  for (const event of sorted) {
    const itemId = event.itemId ?? event.item?.id;
    if (!itemId) continue;
    const quantity = event.quantity ?? 0;

    const entry = perItemMap.get(itemId) ?? {
      itemId,
      name: event.item?.name ?? "Unknown item",
      packed: 0,
      eaten: 0,
      remaining: 0,
    };

    if (event.type === "FILL") {
      entry.packed += quantity;
    } else {
      const remainingBefore = entry.packed - entry.eaten;
      if (quantity > remainingBefore + 1e-9) {
        if (options?.strict) {
          throw new InsufficientQuantityError(Math.max(remainingBefore, 0), quantity);
        }
        shortfalls.push({
          eventId: event.id,
          itemId,
          name: entry.name,
          unit: "servings",
          requested: quantity,
          available: Math.max(remainingBefore, 0),
          timeOffsetSec: event.timeOffsetSec,
          distanceOffsetM: event.distanceOffsetM,
        });
      }
      const eatenQuantity = Math.min(quantity, Math.max(remainingBefore, 0));
      entry.eaten += eatenQuantity;

      const item = event.item;
      const consumption: SolidConsumption = {
        eventId: event.id,
        itemId,
        name: entry.name,
        quantity: eatenQuantity,
        calories: (item?.calories ?? 0) * eatenQuantity,
        carbsG: (item?.carbsG ?? 0) * eatenQuantity,
        proteinG: (item?.proteinG ?? 0) * eatenQuantity,
        fatG: (item?.fatG ?? 0) * eatenQuantity,
        sodiumMg: (item?.sodiumMg ?? 0) * eatenQuantity,
        caffeineMg: (item?.caffeineMg ?? 0) * eatenQuantity,
      };
      eatConsumption.push(consumption);

      totals.calories += consumption.calories;
      totals.carbsG += consumption.carbsG;
      totals.proteinG += consumption.proteinG;
      totals.fatG += consumption.fatG;
      totals.sodiumMg += consumption.sodiumMg;
      totals.caffeineMg += consumption.caffeineMg;
    }

    entry.remaining = entry.packed - entry.eaten;
    perItemMap.set(itemId, entry);
  }

  return { perItem: Array.from(perItemMap.values()), eatConsumption, shortfalls, totals };
}
