import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { z } from "zod";
import { logEntryInclude, validateLogEntry } from "@/lib/consumptionRules";

// Partial update: omitted fields keep their current value, null clears.
const updateSchema = z.object({
  itemId: z.string().min(1).optional().nullable(),
  sourceInstanceId: z.string().min(1).optional().nullable(),
  quantity: z.number().positive().optional(),
  volumeMl: z.number().positive().optional().nullable(),
  timeOffsetSec: z.number().int().nonnegative().optional().nullable(),
  distanceOffsetM: z.number().nonnegative().optional().nullable(),
  rating: z.number().int().min(1).max(5).optional().nullable(),
  notes: z.string().optional().nullable(),
});

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const body = await req.json();
  const parsed = updateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  }

  const current = await prisma.logEntry.findUnique({ where: { id } });
  if (!current) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const merged = { ...current, ...parsed.data };

  const error = await validateLogEntry(
    {
      workoutId: current.workoutId,
      itemId: merged.itemId,
      sourceInstanceId: merged.sourceInstanceId,
      quantity: merged.quantity,
      volumeMl: merged.volumeMl,
      timeOffsetSec: merged.timeOffsetSec,
      distanceOffsetM: merged.distanceOffsetM,
    },
    id
  );
  if (error) return NextResponse.json({ error }, { status: 400 });

  const entry = await prisma.logEntry.update({
    where: { id },
    data: parsed.data,
    include: logEntryInclude,
  });
  return NextResponse.json(entry);
}

export async function DELETE(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  await prisma.logEntry.delete({ where: { id } });
  return NextResponse.json({ ok: true });
}
