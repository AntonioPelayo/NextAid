import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { assertOwned } from "@/lib/ownership";
import { withUser } from "@/lib/session";
import { Prisma } from "@/generated/prisma/client";
import { z } from "zod";

const createSchema = z.object({
  workoutId: z.string().min(1),
  containerId: z.string().min(1),
});

export const POST = withUser(async (req, userId) => {
  const body = await req.json();
  const parsed = createSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  }

  await assertOwned(userId, { workoutId: parsed.data.workoutId, itemIds: [parsed.data.containerId] });

  try {
    const instance = await prisma.containerInstance.create({
      data: parsed.data,
      include: { container: true, events: { include: { item: true } }, logEntries: { include: { item: true } } },
    });
    return NextResponse.json(instance, { status: 201 });
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
      return NextResponse.json(
        { error: "This container is already added to this activity." },
        { status: 409 }
      );
    }
    throw err;
  }
});
