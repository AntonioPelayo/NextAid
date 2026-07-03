import type { FuelingTotals } from "@/lib/fuelingMath";

const METRICS: {
  key: keyof FuelingTotals;
  label: string;
  unit: string;
  format: (v: number) => string;
}[] = [
  { key: "calories", label: "Calories", unit: "cal", format: (v) => Math.round(v).toString() },
  { key: "carbsG", label: "Carbs", unit: "g", format: (v) => v.toFixed(1) },
  { key: "waterMl", label: "Water", unit: "ml", format: (v) => Math.round(v).toString() },
  { key: "sodiumMg", label: "Sodium", unit: "mg", format: (v) => Math.round(v).toString() },
  { key: "caffeineMg", label: "Caffeine", unit: "mg", format: (v) => Math.round(v).toString() },
];

export default function FuelingSummary({
  totals,
  perHour,
  perMile,
}: {
  totals: FuelingTotals;
  perHour: FuelingTotals;
  perMile: FuelingTotals;
}) {
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
      {METRICS.map((metric) => (
        <div
          key={metric.key}
          className="rounded-lg border border-black/10 dark:border-white/10 p-3"
        >
          <p className="text-xs font-medium text-black/60 dark:text-white/60">{metric.label}</p>
          <p className="mt-1 text-2xl font-semibold tabular-nums">
            {metric.format(totals[metric.key])}
            <span className="ml-1 text-xs font-normal text-black/40 dark:text-white/40">
              {metric.unit}
            </span>
          </p>
          <p className="mt-1 text-xs text-black/50 dark:text-white/50 tabular-nums">
            {metric.format(perHour[metric.key])} {metric.unit}/hr ·{" "}
            {metric.format(perMile[metric.key])} {metric.unit}/mi
          </p>
        </div>
      ))}
    </div>
  );
}
