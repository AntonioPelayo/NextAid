import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { assertOwned } from "@/lib/ownership";
import { withUser } from "@/lib/session";
import { z } from "zod";
import { validateFillChange } from "@/lib/consumptionRules";

// Container events only add to inventory: fill a bottle/flask with a drink
// mix, or pack items into a vest/belt. Drinking and eating from a container
// are LogEntries with sourceInstanceId (see /api/log-entries).
const createSchema = z.object({
  instanceId: z.string().min(1),
  type: z.literal("FILL").default("FILL"),
  itemId: z.string().min(1),
  quantity: z.number().nonnegative(),
  volumeMl: z.number().positive().optional(), // LIQUID containers only
  timeOffsetSec: z.number().int().nonnegative().optional(),
  distanceOffsetM: z.number().nonnegative().optional(),
  notes: z.string().optional(),
});

// One refill can be several mixes at once, saved together or not at all.
const bodySchema = z.union([z.object({ fills: z.array(createSchema).min(1) }), createSchema]);

export const POST = withUser(async (req, userId) => {
  const body = await req.json();
  const parsed = bodySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  }

  const added = "fills" in parsed.data ? parsed.data.fills : [parsed.data];
  await assertOwned(userId, { instanceIds: added.map((f) => f.instanceId), itemIds: added.map((f) => f.itemId) });

  // Adding inventory can't overdraw anything, so no ledger check is needed.
  const create = (data: z.infer<typeof createSchema>) =>
    prisma.containerEvent.create({ data, include: { item: true } });
  if ("fills" in parsed.data) {
    const events = await prisma.$transaction(parsed.data.fills.map(create));
    return NextResponse.json(events, { status: 201 });
  }
  return NextResponse.json(await create(parsed.data), { status: 201 });
});

// Moves, changes or (with no fills) removes a whole refill at once, so its
// parts can't end up half changed.
const replaceSchema = z.object({
  instanceId: z.string().min(1),
  replaceIds: z.array(z.string().min(1)).min(1),
  fills: z.array(createSchema.omit({ instanceId: true, type: true })),
});

export const PUT = withUser(async (req, userId) => {
  const parsed = replaceSchema.safeParse(await req.json());
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  }
  const { instanceId, replaceIds, fills } = parsed.data;

  await assertOwned(userId, { instanceIds: [instanceId], itemIds: fills.map((f) => f.itemId) });

  const current = await prisma.containerEvent.findMany({ where: { id: { in: replaceIds }, instanceId } });
  if (current.length !== replaceIds.length) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const items = await prisma.nutritionItem.findMany({ where: { id: { in: fills.map((f) => f.itemId) } } });

  // Keep its place among events logged at the same spot.
  const createdAt = current[0].createdAt;
  const error = await validateFillChange(
    instanceId,
    replaceIds,
    fills.map((f, i) => ({
      id: `new-${i}`,
      itemId: f.itemId,
      item: items.find((item) => item.id === f.itemId) ?? null,
      quantity: f.quantity,
      volumeMl: f.volumeMl ?? null,
      timeOffsetSec: f.timeOffsetSec ?? null,
      distanceOffsetM: f.distanceOffsetM ?? null,
      createdAt,
    }))
  );
  if (error) return NextResponse.json({ error }, { status: 400 });

  const [, ...events] = await prisma.$transaction([
    prisma.containerEvent.deleteMany({ where: { id: { in: replaceIds }, instanceId } }),
    ...fills.map((f) => prisma.containerEvent.create({ data: { ...f, instanceId, type: "FILL", createdAt } })),
  ]);
  return NextResponse.json(events);
});
