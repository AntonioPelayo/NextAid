import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { z } from "zod";
import {
  computeContainerState,
  computeSolidInventoryState,
  InsufficientQuantityError,
  type ContainerEventInput,
} from "@/lib/containerMath";

const baseSchema = z.object({
  instanceId: z.string().min(1),
  timeOffsetSec: z.number().int().nonnegative().optional(),
  distanceOffsetM: z.number().nonnegative().optional(),
  notes: z.string().optional(),
});

const createSchema = z.discriminatedUnion("type", [
  baseSchema.extend({
    type: z.literal("FILL"),
    itemId: z.string().min(1),
    quantity: z.number().nonnegative(),
    volumeMl: z.number().positive().optional(), // LIQUID containers only
  }),
  baseSchema.extend({
    type: z.literal("DRINK"),
    volumeMl: z.number().positive(),
  }),
  baseSchema.extend({
    type: z.literal("EAT"),
    itemId: z.string().min(1),
    quantity: z.number().positive(),
  }),
]);

export async function POST(req: NextRequest) {
  const body = await req.json();
  const parsed = createSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  }
  const data = parsed.data;

  if (data.type === "DRINK" || data.type === "EAT") {
    const existingEvents = await prisma.containerEvent.findMany({
      where: { instanceId: data.instanceId },
      include: { item: true },
    });

    const hypotheticalEvent: ContainerEventInput = {
      id: "pending",
      type: data.type,
      itemId: data.type === "EAT" ? data.itemId : null,
      quantity: data.type === "EAT" ? data.quantity : null,
      volumeMl: data.type === "DRINK" ? data.volumeMl : null,
      timeOffsetSec: data.timeOffsetSec ?? null,
      distanceOffsetM: data.distanceOffsetM ?? null,
      createdAt: new Date(),
      item: data.type === "EAT" ? await prisma.nutritionItem.findUnique({ where: { id: data.itemId } }) : null,
    };

    const allEvents = [...existingEvents, hypotheticalEvent] as ContainerEventInput[];

    try {
      if (data.type === "DRINK") {
        computeContainerState(allEvents, { strict: true });
      } else {
        computeSolidInventoryState(allEvents, { strict: true });
      }
    } catch (err) {
      if (err instanceof InsufficientQuantityError) {
        return NextResponse.json(
          {
            error:
              data.type === "DRINK"
                ? `Not enough liquid in container: only ${Math.round(err.available)}ml left`
                : `Not enough packed: only ${err.available} left`,
          },
          { status: 400 }
        );
      }
      throw err;
    }
  }

  const event = await prisma.containerEvent.create({
    data,
    include: { item: true },
  });

  return NextResponse.json(event, { status: 201 });
}
