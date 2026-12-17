import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { withUser, type IdContext } from "@/lib/session";
import { z } from "zod";

const updateSchema = z.object({
  distanceOffsetM: z.number().nonnegative().optional(),
  name: z.string().min(1).optional(),
  waterOnly: z.boolean().optional(),
  hasDropBag: z.boolean().optional(),
  crewAccessible: z.boolean().optional(),
  cutoffTimeSec: z.number().int().nonnegative().nullable().optional(),
  notes: z.string().nullable().optional(),
});

export const PATCH = withUser(async (req, userId, { params }: IdContext) => {
  const { id } = await params;
  const body = await req.json();
  const parsed = updateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  }

  const aidStation = await prisma.aidStation.update({
    where: { id, workout: { userId } },
    data: parsed.data,
  });
  return NextResponse.json(aidStation);
});

export const DELETE = withUser(async (_req, userId, { params }: IdContext) => {
  const { id } = await params;
  await prisma.aidStation.delete({ where: { id, workout: { userId } } });
  return NextResponse.json({ ok: true });
});
