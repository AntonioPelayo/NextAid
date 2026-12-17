import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { assertOwned } from "@/lib/ownership";
import { withUser } from "@/lib/session";
import { z } from "zod";

const createSchema = z.object({
  workoutId: z.string().min(1),
  text: z.string().trim().min(1).max(2000),
  timeOffsetSec: z.number().int().nonnegative().optional(),
  distanceOffsetM: z.number().nonnegative(),
});

export const POST = withUser(async (req, userId) => {
  const parsed = createSchema.safeParse(await req.json());
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  }
  await assertOwned(userId, { workoutId: parsed.data.workoutId });
  const note = await prisma.workoutNote.create({ data: parsed.data });
  return NextResponse.json(note, { status: 201 });
});
