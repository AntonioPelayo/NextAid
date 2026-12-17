import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { assertOwned } from "@/lib/ownership";
import { withUser, type IdContext } from "@/lib/session";

// Removing a container from an activity keeps food eaten from it (those log
// entries just become unsourced, via onDelete: SetNull), but deletes sips from
// it: a sip is only a volume of the container's mix, so it means nothing once
// the container and its fills are gone.
export const DELETE = withUser(async (_req, userId, { params }: IdContext) => {
  const { id } = await params;
  await assertOwned(userId, { instanceIds: [id] });
  await prisma.$transaction([
    prisma.logEntry.deleteMany({ where: { sourceInstanceId: id, itemId: null } }),
    prisma.containerInstance.delete({ where: { id } }),
  ]);
  return NextResponse.json({ ok: true });
});
