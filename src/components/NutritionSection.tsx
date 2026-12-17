"use client";

import { useRef, useState } from "react";
import CarryingStrip from "@/components/CarryingStrip";
import NutritionEntryForm from "@/components/NutritionEntryForm";
import NutritionTimeline from "@/components/NutritionTimeline";
import type {
  EntryView,
  InstanceView,
  NutritionItemLite,
  PlanWarning,
  RouteContext,
} from "@/lib/nutritionView";

// One place for nutrition on a workout or plan: what's carried (containers),
// one form to add what's consumed, and one timeline of it. Containers are
// optional — entries without a source are just "no container".
export default function NutritionSection({
  workoutId,
  kind,
  route,
  items,
  containerItems,
  hydrationItems,
  packableItems,
  instances,
  entries,
  warnings,
}: {
  workoutId: string;
  kind: "ACTIVITY" | "PLAN";
  route: RouteContext;
  items: NutritionItemLite[];
  containerItems: NutritionItemLite[];
  hydrationItems: NutritionItemLite[];
  packableItems: NutritionItemLite[];
  instances: InstanceView[];
  entries: EntryView[];
  warnings: PlanWarning[];
}) {
  const isPlan = kind === "PLAN";
  // Bumped to remount the form with a new preset source (container Eat/Drink).
  const [formKey, setFormKey] = useState(0);
  const [presetSource, setPresetSource] = useState<string | null>(null);
  const formRef = useRef<HTMLDivElement>(null);

  function consumeFrom(instanceId: string) {
    setPresetSource(instanceId);
    setFormKey((k) => k + 1);
    formRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
  }

  return (
    <div className="flex flex-col gap-4">
      <h2 className="text-lg font-medium">Nutrition</h2>

      <div>
        <h3 className="text-sm font-medium mb-2 text-black/70 dark:text-white/70">
          {isPlan ? "Carrying (planned)" : "Carrying"}
        </h3>
        <CarryingStrip
          workoutId={workoutId}
          route={route}
          containerItems={containerItems}
          hydrationItems={hydrationItems}
          packableItems={packableItems}
          instances={instances}
          warnings={warnings}
          onConsumeFrom={consumeFrom}
        />
      </div>

      <div className="grid gap-8 md:grid-cols-2">
        <div ref={formRef}>
          <h3 className="text-sm font-medium mb-2 text-black/70 dark:text-white/70">
            {isPlan ? "Plan to eat or drink" : "Log what you ate or drank"}
          </h3>
          <NutritionEntryForm
            key={formKey}
            workoutId={workoutId}
            kind={kind}
            route={route}
            items={items}
            instances={instances}
            presetSourceInstanceId={presetSource}
          />
        </div>

        <div>
          <h3 className="text-sm font-medium mb-2 text-black/70 dark:text-white/70">
            {isPlan ? "Planned, in route order" : "Timeline"}
          </h3>
          <NutritionTimeline
            workoutId={workoutId}
            kind={kind}
            route={route}
            items={items}
            instances={instances}
            entries={entries}
            shortEntryIds={new Set(warnings.map((w) => w.eventId))}
          />
        </div>
      </div>
    </div>
  );
}
