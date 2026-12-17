import { prisma } from "@/lib/prisma";

export class NotOwnedError extends Error {}

/**
 * Throws unless every record a request refers to belongs to the user. Anything
 * an API route is given an id for and doesn't look up by owner goes through here.
 */
export async function assertOwned(
  userId: string,
  refs: {
    workoutId?: string;
    instanceIds?: string[];
    /** Food, drinks and containers. Empty ones (a sip has no item) are skipped. */
    itemIds?: (string | null | undefined)[];
  }
): Promise<void> {
  const instanceIds = [...new Set(refs.instanceIds ?? [])];
  const itemIds = [...new Set((refs.itemIds ?? []).filter((id): id is string => id != null))];
  const [workouts, instances, items] = await Promise.all([
    refs.workoutId != null ? prisma.workout.count({ where: { id: refs.workoutId, userId } }) : 1,
    instanceIds.length > 0
      ? prisma.containerInstance.count({ where: { id: { in: instanceIds }, workout: { userId } } })
      : 0,
    itemIds.length > 0 ? prisma.nutritionItem.count({ where: { id: { in: itemIds }, userId } }) : 0,
  ]);
  if (workouts !== 1 || instances !== instanceIds.length || items !== itemIds.length) throw new NotOwnedError();
}
