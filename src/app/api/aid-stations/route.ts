import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { z } from "zod";

const createSchema = z.object({
  workoutId: z.string().min(1),
  distanceOffsetM: z.number().nonnegative(),
  name: z.string().min(1),
  waterOnly: z.boolean().default(false),
  hasDropBag: z.boolean().default(false),
  crewAccessible: z.boolean().default(false),
  cutoffTimeSec: z.number().int().nonnegative().optional(),
  notes: z.string().optional(),
});

export async function POST(req: NextRequest) {
  const body = await req.json();
  const parsed = createSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  }

  const aidStation = await prisma.aidStation.create({ data: parsed.data });

  return NextResponse.json(aidStation, { status: 201 });
}
