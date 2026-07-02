import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { z } from "zod";

const createSchema = z.object({
  category: z.enum(["FOOD", "HYDRATION", "CONTAINER"]),
  subtype: z.string().min(1),
  name: z.string().min(1),
  brand: z.string().optional(),
  notes: z.string().optional(),
});

export async function GET() {
  const items = await prisma.nutritionItem.findMany({
    orderBy: [{ category: "asc" }, { name: "asc" }],
  });
  return NextResponse.json(items);
}

export async function POST(req: NextRequest) {
  const body = await req.json();
  const parsed = createSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  }

  const item = await prisma.nutritionItem.create({ data: parsed.data });
  return NextResponse.json(item, { status: 201 });
}
