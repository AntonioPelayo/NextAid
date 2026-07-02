import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { z } from "zod";

const createSchema = z.object({
  workoutId: z.string().min(1),
  itemId: z.string().min(1),
  containerId: z.string().min(1).optional(),
  quantity: z.number().positive().default(1),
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

  const entry = await prisma.logEntry.create({
    data: parsed.data,
    include: { item: true, container: true },
  });

  return NextResponse.json(entry, { status: 201 });
}
