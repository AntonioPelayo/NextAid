import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { withUser, type IdContext } from "@/lib/session";
import { z } from "zod";

const updateSchema = z.object({
  text: z.string().trim().min(1).max(2000).optional(),
  timeOffsetSec: z.number().int().nonnegative().nullable().optional(),
  distanceOffsetM: z.number().nonnegative().optional(),
});

export const PATCH = withUser(async (req, userId, { params }: IdContext) => {
  const { id } = await params;
  const parsed = updateSchema.safeParse(await req.json());
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  }
  const note = await prisma.workoutNote.update({ where: { id, workout: { userId } }, data: parsed.data });
  return NextResponse.json(note);
});

export const DELETE = withUser(async (_req, userId, { params }: IdContext) => {
  const { id } = await params;
  await prisma.workoutNote.delete({ where: { id, workout: { userId } } });
  return NextResponse.json({ ok: true });
});
