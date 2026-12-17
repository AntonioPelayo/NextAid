import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/session";
import NutritionItemManager from "@/components/NutritionItemManager";

export const dynamic = "force-dynamic";

export default async function NutritionPage() {
  const user = await requireUser("/nutrition");
  const items = await prisma.nutritionItem.findMany({
    where: { userId: user.id },
    orderBy: [{ category: "asc" }, { name: "asc" }],
  });

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-semibold">Nutrition items</h1>
        <p className="text-sm text-black/60 dark:text-white/60">
          Define the gels, bars, hydration mixes, and containers you use so
          you can quickly log them against a workout.
        </p>
      </div>

      <NutritionItemManager items={items} />
    </div>
  );
}
