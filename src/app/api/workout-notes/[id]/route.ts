import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { z } from "zod";

const updateSchema = z.object({
  text: z.string().trim().min(1).max(2000).optional(),
  timeOffsetSec: z.number().int().nonnegative().nullable().optional(),
  distanceOffsetM: z.number().nonnegative().optional(),
});

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const parsed = updateSchema.safeParse(await req.json());
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  }
  const note = await prisma.workoutNote.update({ where: { id }, data: parsed.data });
  return NextResponse.json(note);
}

export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  await prisma.workoutNote.delete({ where: { id } });
  return NextResponse.json({ ok: true });
}
