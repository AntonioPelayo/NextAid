import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { assertOwned } from "@/lib/ownership";
import { withUser, type IdContext } from "@/lib/session";
import { z } from "zod";
import { createRefills, logEntryInclude, packAtStart, refillsSchema, validateLogEntry } from "@/lib/consumptionRules";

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
  autoPack: z.boolean().optional(), // see POST /api/log-entries
  refills: refillsSchema.optional(), // see POST /api/log-entries
});

export const PATCH = withUser(async (req, userId, { params }: IdContext) => {
  const { id } = await params;
  const body = await req.json();
  const parsed = updateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  }

  const current = await prisma.logEntry.findUnique({ where: { id, workout: { userId } } });
  if (!current) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const { autoPack, refills = [], ...changes } = parsed.data;
  await assertOwned(userId, { itemIds: [changes.itemId, ...refills.map((r) => r.itemId)] });
  const merged = { ...current, ...changes };

  const violation = await validateLogEntry(
    {
      workoutId: current.workoutId,
      itemId: merged.itemId,
      sourceInstanceId: merged.sourceInstanceId,
      quantity: merged.quantity,
      volumeMl: merged.volumeMl,
      timeOffsetSec: merged.timeOffsetSec,
      distanceOffsetM: merged.distanceOffsetM,
    },
    id,
    refills
  );
  if (violation && !(autoPack && violation.shortfall)) {
    return NextResponse.json(violation, { status: violation.shortfall ? 409 : 400 });
  }

  const update = prisma.logEntry.update({ where: { id }, data: changes, include: logEntryInclude });
  if (violation?.shortfall) {
    const [, entry] = await prisma.$transaction([packAtStart(violation.shortfall), update]);
    return NextResponse.json(entry);
  }
  if (refills.length > 0) {
    const [entry] = await prisma.$transaction([
      update,
      ...createRefills(merged.sourceInstanceId!, refills, current.createdAt),
    ]);
    return NextResponse.json(entry);
  }
  return NextResponse.json(await update);
});

export const DELETE = withUser(async (_req, userId, { params }: IdContext) => {
  const { id } = await params;
  await prisma.logEntry.delete({ where: { id, workout: { userId } } });
  return NextResponse.json({ ok: true });
});
