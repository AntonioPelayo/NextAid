import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { z } from "zod";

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
  await prisma.containerEvent.delete({ where: { id } });
  return NextResponse.json({ ok: true });
}
