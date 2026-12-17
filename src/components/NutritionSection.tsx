"use client";

import { useRef, useState, type ReactNode } from "react";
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

// One place for nutrition on a workout or plan. The timeline of what's
// consumed is the source of truth, so it sits right under the fueling stats
// and chart it drives, next to the form that adds to it. What's carried
// (containers) comes after; containers are optional, and entries without a
// source are just "no container".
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
  fueling,
  planDiff,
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
  /** Fueling summary + chart, rendered at the top of the section. */
  fueling: ReactNode;
  /** Planned-vs-actual comparison, if this activity is linked to a plan. */
  planDiff?: ReactNode;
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
    <>
      <div className="flex flex-col gap-4">
        <h2 className="text-lg font-medium">Fueling</h2>
        {fueling}

        <div className="grid gap-8 md:grid-cols-2">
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

          <div ref={formRef} className="self-start rounded-lg border border-black/10 dark:border-white/10 p-4">
            <h3 className="text-sm font-medium mb-3 text-black/70 dark:text-white/70">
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
        </div>
      </div>

      {planDiff}

      <div>
        <h2 className="text-lg font-medium mb-3">{isPlan ? "Carrying (planned)" : "Carrying"}</h2>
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
    </>
  );
}
