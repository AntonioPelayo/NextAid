import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { withUser, type IdContext } from "@/lib/session";
import { z } from "zod";

const updateSchema = z
  .object({
    name: z.string().min(1).optional(),
    basedOnPlanId: z.string().min(1).nullable().optional(),
    // Plans only: race start, as an ISO date-time; null clears it.
    plannedStartAt: z.iso.datetime({ offset: true }).nullable().optional(),
  })
  .refine(
    (data) => data.name !== undefined || data.basedOnPlanId !== undefined || data.plannedStartAt !== undefined,
    { message: "No fields to update" }
  );

export const GET = withUser(async (_req, userId, { params }: IdContext) => {
  const { id } = await params;
  const workout = await prisma.workout.findUnique({
    where: { id, userId },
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
});

const IMPORTED_TAG = "(imported from plan)";

function withImportedTag(notes: string | null): string {
  return notes ? `${notes} ${IMPORTED_TAG}` : IMPORTED_TAG;
}

export const PATCH = withUser(async (req, userId, { params }: IdContext) => {
  const { id } = await params;
  const body = await req.json();
  const parsed = updateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  }

  if (parsed.data.basedOnPlanId) {
    const [plan, activity] = await Promise.all([
      prisma.workout.findUnique({
        where: { id: parsed.data.basedOnPlanId, userId },
        select: {
          kind: true,
          aidStations: true,
          containerInstances: { include: { events: true } },
        },
      }),
      prisma.workout.findUnique({
        where: { id, userId },
        select: {
          _count: { select: { aidStations: true, containerInstances: true } },
        },
      }),
    ]);
    if (!plan || plan.kind !== "PLAN") {
      return NextResponse.json(
        { error: "basedOnPlanId must reference a plan" },
        { status: 400 }
      );
    }
    if (!activity) return NextResponse.json({ error: "Not found" }, { status: 404 });

    // Linking imports the plan as a starting point, into empty sections
    // only: aid stations if the activity has none, and the plan's containers
    // with what was packed/filled in them if it has none. The user then edits
    // that inventory to what they actually carried. Planned consumption is
    // NOT copied: the plan's own log entries stay the "planned" baseline that
    // the diff compares the activity's real log entries against.
    const importAidStations = activity._count.aidStations === 0;
    const importContainers = activity._count.containerInstances === 0;

    await prisma.$transaction([
      prisma.workout.update({ where: { id, userId }, data: parsed.data }),
      ...(importAidStations && plan.aidStations.length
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
      ...(importContainers
        ? plan.containerInstances.map((instance) =>
            prisma.containerInstance.create({
              data: {
                workoutId: id,
                containerId: instance.containerId,
                events: {
                  create: instance.events.map((e) => ({
                    type: e.type,
                    itemId: e.itemId,
                    quantity: e.quantity,
                    volumeMl: e.volumeMl,
                    timeOffsetSec: e.timeOffsetSec,
                    distanceOffsetM: e.distanceOffsetM,
                    notes: withImportedTag(e.notes),
                  })),
                },
              },
            })
          )
        : []),
    ]);

    const workout = await prisma.workout.findUnique({
      where: { id, userId },
      select: { id: true, name: true, basedOnPlanId: true },
    });
    return NextResponse.json(workout);
  }

  const workout = await prisma.workout.update({
    where: { id, userId },
    data: parsed.data,
    select: { id: true, name: true, basedOnPlanId: true },
  });
  return NextResponse.json(workout);
});

export const DELETE = withUser(async (_req, userId, { params }: IdContext) => {
  const { id } = await params;
  await prisma.workout.delete({ where: { id, userId } });
  return NextResponse.json({ ok: true });
});
