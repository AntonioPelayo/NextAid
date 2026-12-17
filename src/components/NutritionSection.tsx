"use client";

import { useRef, useState, type ReactNode } from "react";
import CarryingStrip from "@/components/CarryingStrip";
import NutritionEntryForm from "@/components/NutritionEntryForm";
import NutritionTimeline from "@/components/NutritionTimeline";
import Card from "@/components/ui/Card";
import type {
  AidStationLite,
  EntryView,
  InstanceView,
  NutritionItemLite,
  PlanWarning,
  RouteContext,
} from "@/lib/nutritionView";

// The "Log & edit" layout of an activity (and the only layout of a plan).
// It's a client component because the containers' Eat/Drink buttons reopen
// the log form with that container as the source, so the form, the timeline
// and the carrying cards share state. The map/elevation and fueling cards are
// rendered on the server and passed in.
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
  aidStations,
  routeViews,
  fueling,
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
  aidStations: AidStationLite[];
  /** Map and elevation profile, in the left column beside the form. */
  routeViews: ReactNode;
  /** Per-hour fueling cards, full width under the map. */
  fueling: ReactNode;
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
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="flex min-w-0 flex-col gap-4 lg:col-span-2">{routeViews}</div>

        <div ref={formRef} className="self-start">
          <Card title={isPlan ? "Plan what happens where" : "Log what happened"}>
            <NutritionEntryForm
              key={formKey}
              workoutId={workoutId}
              kind={kind}
              route={route}
              items={items}
              instances={instances}
              entries={entries}
              aidStations={aidStations}
              presetSourceInstanceId={presetSource}
            />
          </Card>
        </div>
      </div>

      {fueling}

      <div className="grid gap-6 lg:grid-cols-3">
        <Card
          className="min-w-0 self-start lg:col-span-2"
          title={isPlan ? "Planned, in route order" : "Timeline"}
          meta={entries.length > 0 ? `· ${entries.length} ${entries.length === 1 ? "event" : "events"}` : undefined}
          bodyClassName=""
        >
          <NutritionTimeline
            workoutId={workoutId}
            kind={kind}
            route={route}
            items={items}
            instances={instances}
            entries={entries}
            aidStations={aidStations}
            shortEntryIds={new Set(warnings.map((w) => w.eventId))}
            emptyState={
              <p className="p-4 text-sm text-black/50">{isPlan ? "Nothing planned yet." : "Nothing logged yet."}</p>
            }
          />
        </Card>

        <Card className="min-w-0 self-start" title={isPlan ? "Carrying (planned)" : "Carrying"}>
          <CarryingStrip
            workoutId={workoutId}
            route={route}
            containerItems={containerItems}
            hydrationItems={hydrationItems}
            packableItems={packableItems}
            instances={instances}
            warnings={warnings}
            onConsumeFrom={consumeFrom}
            layout="stack"
          />
        </Card>
      </div>
    </>
  );
}
