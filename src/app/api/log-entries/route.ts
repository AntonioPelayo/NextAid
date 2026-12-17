import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { z } from "zod";
import { logEntryInclude, packAtStart, validateLogEntry } from "@/lib/consumptionRules";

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
});

export async function POST(req: NextRequest) {
  const body = await req.json();
  const parsed = createSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  }
  const { autoPack, ...data } = parsed.data;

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
    null
  );
  if (violation && !(autoPack && violation.shortfall)) {
    return NextResponse.json(violation, { status: violation.shortfall ? 409 : 400 });
  }

  const create = prisma.logEntry.create({ data, include: logEntryInclude });
  if (violation?.shortfall) {
    const [pack, entry] = await prisma.$transaction([packAtStart(violation.shortfall), create]);
    return NextResponse.json({ ...entry, packedEventId: pack.id }, { status: 201 }); // so it can be undone
  }
  return NextResponse.json(await create, { status: 201 });
}
