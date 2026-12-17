import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { withUser, type IdContext } from "@/lib/session";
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

export const PATCH = withUser(async (req, userId, { params }: IdContext) => {
  const { id } = await params;
  const body = await req.json();
  const parsed = updateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  }

  const item = await prisma.nutritionItem.update({
    where: { id, userId },
    data: parsed.data,
  });
  return NextResponse.json(item);
});

export const DELETE = withUser(async (_req, userId, { params }: IdContext) => {
  const { id } = await params;
  await prisma.nutritionItem.delete({ where: { id, userId } });
  return NextResponse.json({ ok: true });
});
