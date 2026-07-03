import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { z } from "zod";

const createSchema = z.object({
  workoutId: z.string().min(1),
  containerId: z.string().min(1),
});

export async function POST(req: NextRequest) {
  const body = await req.json();
  const parsed = createSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  }

  const instance = await prisma.containerInstance.create({
    data: parsed.data,
    include: { container: true, events: { include: { item: true } } },
  });

  return NextResponse.json(instance, { status: 201 });
}
