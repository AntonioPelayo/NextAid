import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { z } from "zod";
import { logEntryInclude, validateLogEntry } from "@/lib/consumptionRules";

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
});

export async function POST(req: NextRequest) {
  const body = await req.json();
  const parsed = createSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  }
  const data = parsed.data;

  const error = await validateLogEntry(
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
  if (error) return NextResponse.json({ error }, { status: 400 });

  const entry = await prisma.logEntry.create({ data, include: logEntryInclude });
  return NextResponse.json(entry, { status: 201 });
}
