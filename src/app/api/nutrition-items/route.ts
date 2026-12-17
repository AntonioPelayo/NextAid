import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { withUser } from "@/lib/session";
import { z } from "zod";

const createSchema = z.object({
  category: z.enum(["FOOD", "HYDRATION", "CONTAINER"]),
  subtype: z.string().min(1),
  name: z.string().min(1),
  brand: z.string().optional(),
  carryMode: z.enum(["LIQUID", "SOLID"]).optional(),
  servingSize: z.number().positive().optional(),
  servingUnit: z.string().optional(),
  calories: z.number().int().nonnegative().optional(),
  carbsG: z.number().nonnegative().optional(),
  proteinG: z.number().nonnegative().optional(),
  fatG: z.number().nonnegative().optional(),
  sodiumMg: z.number().nonnegative().optional(),
  caffeineMg: z.number().nonnegative().optional(),
  notes: z.string().optional(),
});

export const GET = withUser(async (_req, userId) => {
  const items = await prisma.nutritionItem.findMany({
    where: { userId },
    orderBy: [{ category: "asc" }, { name: "asc" }],
  });
  return NextResponse.json(items);
});

export const POST = withUser(async (req, userId) => {
  const body = await req.json();
  const parsed = createSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  }

  const item = await prisma.nutritionItem.create({ data: { ...parsed.data, userId } });
  return NextResponse.json(item, { status: 201 });
});
