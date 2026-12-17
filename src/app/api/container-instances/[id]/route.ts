import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

// Removing a container from an activity keeps food eaten from it (those log
// entries just become unsourced, via onDelete: SetNull), but deletes sips from
// it: a sip is only a volume of the container's mix, so it means nothing once
// the container and its fills are gone.
export async function DELETE(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  await prisma.$transaction([
    prisma.logEntry.deleteMany({ where: { sourceInstanceId: id, itemId: null } }),
    prisma.containerInstance.delete({ where: { id } }),
  ]);
  return NextResponse.json({ ok: true });
}
