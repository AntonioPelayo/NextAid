import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { z } from "zod";

const updateSchema = z.object({
  category: z.enum(["FOOD", "HYDRATION", "CONTAINER"]),
  subtype: z.string().min(1),
  name: z.string().min(1),
  brand: z.string().optional().nullable(),
  carryMode: z.enum(["LIQUID", "SOLID"]).optional().nullable(),
  servingSize: z.number().positive().optional().nullable(),
  servingUnit: z.string().optional().nullable(),
  calories: z.number().int().nonnegative().optional().nullable(),
  carbsG: z.number().nonnegative().optional().nullable(),
  proteinG: z.number().nonnegative().optional().nullable(),
  fatG: z.number().nonnegative().optional().nullable(),
  sodiumMg: z.number().nonnegative().optional().nullable(),
  caffeineMg: z.number().nonnegative().optional().nullable(),
  notes: z.string().optional().nullable(),
});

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

  const item = await prisma.nutritionItem.update({
    where: { id },
    data: parsed.data,
  });
  return NextResponse.json(item);
}

export async function DELETE(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  await prisma.nutritionItem.delete({ where: { id } });
  return NextResponse.json({ ok: true });
}
