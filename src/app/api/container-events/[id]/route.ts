import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { z } from "zod";
import { validateFillChange } from "@/lib/consumptionRules";

const updateSchema = z.object({
  itemId: z.string().min(1).optional().nullable(),
  quantity: z.number().nonnegative().optional().nullable(),
  volumeMl: z.number().nonnegative().optional().nullable(),
  timeOffsetSec: z.number().int().nonnegative().optional().nullable(),
  distanceOffsetM: z.number().nonnegative().optional().nullable(),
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

  const current = await prisma.containerEvent.findUnique({ where: { id } });
  if (!current) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const merged = { ...current, ...parsed.data };
  const item = merged.itemId
    ? await prisma.nutritionItem.findUnique({ where: { id: merged.itemId } })
    : null;

  // Shrinking or moving a fill must still cover what was already consumed.
  const error = await validateFillChange(current.instanceId, [id], [{ ...merged, item }]);
  if (error) return NextResponse.json({ error }, { status: 400 });

  const event = await prisma.containerEvent.update({
    where: { id },
    data: parsed.data,
    include: { item: true },
  });
  return NextResponse.json(event);
}

export async function DELETE(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const current = await prisma.containerEvent.findUnique({ where: { id } });
  if (!current) return NextResponse.json({ ok: true });

  const error = await validateFillChange(current.instanceId, [id], []);
  if (error) return NextResponse.json({ error }, { status: 400 });

  await prisma.containerEvent.delete({ where: { id } });
  return NextResponse.json({ ok: true });
}
