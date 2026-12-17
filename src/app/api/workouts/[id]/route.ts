import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { z } from "zod";

const updateSchema = z
  .object({
    name: z.string().min(1).optional(),
    basedOnPlanId: z.string().min(1).nullable().optional(),
  })
  .refine((data) => data.name !== undefined || data.basedOnPlanId !== undefined, {
    message: "No fields to update",
  });

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const workout = await prisma.workout.findUnique({
    where: { id },
    include: {
      logEntries: {
        include: { item: true },
        orderBy: { createdAt: "desc" },
      },
    },
  });

  if (!workout) {
    return NextResponse.json({ error: "Workout not found" }, { status: 404 });
  }

  return NextResponse.json({
    ...workout,
    points: JSON.parse(workout.points),
  });
}

const IMPORTED_TAG = "(imported from plan)";

function withImportedTag(notes: string | null): string {
  return notes ? `${notes} ${IMPORTED_TAG}` : IMPORTED_TAG;
}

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

  if (parsed.data.basedOnPlanId) {
    const plan = await prisma.workout.findUnique({
      where: { id: parsed.data.basedOnPlanId },
      select: {
        kind: true,
        aidStations: true,
        logEntries: true,
      },
    });
    if (!plan || plan.kind !== "PLAN") {
      return NextResponse.json(
        { error: "basedOnPlanId must reference a plan" },
        { status: 400 }
      );
    }

    // Cloning is additive and one-shot per link action: it never touches
    // the workout's existing aid stations/log entries, and the plan's own
    // rows stay untouched too, so the plan remains a stable "planned"
    // baseline to diff the (editable) clones against later.
    await prisma.$transaction([
      prisma.workout.update({ where: { id }, data: parsed.data }),
      ...(plan.aidStations.length
        ? [
            prisma.aidStation.createMany({
              data: plan.aidStations.map((a) => ({
                workoutId: id,
                distanceOffsetM: a.distanceOffsetM,
                name: a.name,
                waterOnly: a.waterOnly,
                hasDropBag: a.hasDropBag,
                crewAccessible: a.crewAccessible,
                cutoffTimeSec: a.cutoffTimeSec,
                notes: withImportedTag(a.notes),
              })),
            }),
          ]
        : []),
      ...(plan.logEntries.length
        ? [
            prisma.logEntry.createMany({
              data: plan.logEntries.map((l) => ({
                workoutId: id,
                itemId: l.itemId,
                containerId: l.containerId,
                quantity: l.quantity,
                timeOffsetSec: l.timeOffsetSec,
                distanceOffsetM: l.distanceOffsetM,
                notes: withImportedTag(l.notes),
              })),
            }),
          ]
        : []),
    ]);

    const workout = await prisma.workout.findUnique({
      where: { id },
      select: { id: true, name: true, basedOnPlanId: true },
    });
    return NextResponse.json(workout);
  }

  const workout = await prisma.workout.update({
    where: { id },
    data: parsed.data,
    select: { id: true, name: true, basedOnPlanId: true },
  });
  return NextResponse.json(workout);
}

export async function DELETE(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  await prisma.workout.delete({ where: { id } });
  return NextResponse.json({ ok: true });
}
