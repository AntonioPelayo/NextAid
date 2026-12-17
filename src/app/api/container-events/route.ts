import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { z } from "zod";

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

export async function POST(req: NextRequest) {
  const body = await req.json();
  const parsed = bodySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  }

  // Adding inventory can't overdraw anything, so no ledger check is needed.
  const create = (data: z.infer<typeof createSchema>) =>
    prisma.containerEvent.create({ data, include: { item: true } });
  if ("fills" in parsed.data) {
    const events = await prisma.$transaction(parsed.data.fills.map(create));
    return NextResponse.json(events, { status: 201 });
  }
  return NextResponse.json(await create(parsed.data), { status: 201 });
}
