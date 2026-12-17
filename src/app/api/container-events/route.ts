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

export async function POST(req: NextRequest) {
  const body = await req.json();
  const parsed = createSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  }

  // Adding inventory can't overdraw anything, so no ledger check is needed.
  const event = await prisma.containerEvent.create({
    data: parsed.data,
    include: { item: true },
  });
  return NextResponse.json(event, { status: 201 });
}
