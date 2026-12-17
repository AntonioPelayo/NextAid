import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { assertOwned } from "@/lib/ownership";
import { withUser } from "@/lib/session";
import { z } from "zod";
import { createRefills, logEntryInclude, packAtStart, refillsSchema, validateLogEntry } from "@/lib/consumptionRules";

// A log entry is either servings of an item (optionally taken from a SOLID
// container in this workout), or a volume sipped from a LIQUID container.
// validateLogEntry enforces which combination applies and the inventory.
const createSchema = z.object({
  workoutId: z.string().min(1),
  itemId: z.string().min(1).optional(),
  sourceInstanceId: z.string().min(1).optional(),
  quantity: z.number().positive().default(1),
  volumeMl: z.number().positive().optional(),
  timeOffsetSec: z.number().int().nonnegative().optional(),
  distanceOffsetM: z.number().nonnegative().optional(),
  rating: z.number().int().min(1).max(5).optional(),
  notes: z.string().optional(),
  // Activity only: if the source container didn't have enough packed, add the
  // missing servings to what was packed at the start (after the user agreed).
  autoPack: z.boolean().optional(),
  // Refills of the source bottle that this drink implies, saved with it.
  refills: refillsSchema.optional(),
});

export const POST = withUser(async (req, userId) => {
  const body = await req.json();
  const parsed = createSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  }
  const { autoPack, refills = [], ...data } = parsed.data;

  // The container is checked by validateLogEntry: it has to be in this workout.
  await assertOwned(userId, {
    workoutId: data.workoutId,
    itemIds: [data.itemId, ...refills.map((r) => r.itemId)],
  });

  const violation = await validateLogEntry(
    {
      workoutId: data.workoutId,
      itemId: data.itemId ?? null,
      sourceInstanceId: data.sourceInstanceId ?? null,
      quantity: data.quantity,
      volumeMl: data.volumeMl ?? null,
      timeOffsetSec: data.timeOffsetSec ?? null,
      distanceOffsetM: data.distanceOffsetM ?? null,
    },
    null,
    refills
  );
  if (violation && !(autoPack && violation.shortfall)) {
    return NextResponse.json(violation, { status: violation.shortfall ? 409 : 400 });
  }

  const createdAt = new Date();
  const create = prisma.logEntry.create({ data: { ...data, createdAt }, include: logEntryInclude });
  // The ids of anything saved along with the entry are returned so it can be undone.
  if (violation?.shortfall) {
    const [pack, entry] = await prisma.$transaction([packAtStart(violation.shortfall), create]);
    return NextResponse.json({ ...entry, fillEventIds: [pack.id] }, { status: 201 });
  }
  if (refills.length > 0) {
    const [entry, ...fills] = await prisma.$transaction([
      create,
      ...createRefills(data.sourceInstanceId!, refills, createdAt),
    ]);
    return NextResponse.json({ ...entry, fillEventIds: fills.map((f) => f.id) }, { status: 201 });
  }
  return NextResponse.json(await create, { status: 201 });
});
