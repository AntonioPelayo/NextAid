import type { FuelingTotals } from "@/lib/fuelingMath";
import { cardClass } from "@/components/ui/Card";

type Metric = {
  key: keyof FuelingTotals;
  label: string;
  unit: string;
  /** Accent for the headline number, matching the timeline's food/drink colours. */
  color?: string;
  format: (v: number) => string;
  formatTotal?: (v: number) => string;
};

const round = (v: number) => Math.round(v).toLocaleString("en-US");
/** Per-mile amounts are small; keep a decimal below 10. */
const perMileFormat = (v: number) => (v > 0 && v < 0.1 ? "<0.1" : v > 0 && v < 10 ? v.toFixed(1) : round(v));

const METRICS: Metric[] = [
  { key: "carbsG", label: "Carbs", unit: "g", color: "#b4560f", format: round },
  {
    key: "waterMl",
    label: "Water",
    unit: "ml",
    color: "#1f4f8f",
    format: round,
    formatTotal: (v) => (v >= 1000 ? `${(v / 1000).toFixed(2)} L` : `${round(v)} ml`),
  },
  { key: "sodiumMg", label: "Sodium", unit: "mg", format: round },
  { key: "calories", label: "Energy", unit: "kcal", format: round },
  { key: "caffeineMg", label: "Caffeine", unit: "mg", format: round },
];

// Per-hour rates are the headline (that's what fueling targets are written
// in); totals and per-mile sit underneath. Without a duration (plans have no
// GPS timestamps) per-hour is meaningless, so totals lead instead. With a
// linked plan, each card shows how the run compares: the plan's total spread
// over the time the run actually took.
export default function FuelingSummary({
  totals,
  perHour,
  perMile,
  hasDuration = true,
  planned = null,
}: {
  totals: FuelingTotals;
  perHour: FuelingTotals;
  perMile: FuelingTotals;
  hasDuration?: boolean;
  /** The linked plan, as totals and at this run's duration. */
  planned?: { totals: FuelingTotals; perHour: FuelingTotals } | null;
}) {
  // Caffeine is often zero; only give it a card when there's some.
  const metrics = METRICS.filter((m) => m.key !== "caffeineMg" || totals.caffeineMg > 0 || (planned?.totals.caffeineMg ?? 0) > 0);

  return (
    <div className={`grid grid-cols-2 gap-3 ${metrics.length === 5 ? "lg:grid-cols-5" : "lg:grid-cols-4"}`}>
      {metrics.map((metric) => (
        <div key={metric.key} className={`${cardClass} px-4 py-3`}>
          <p className="text-sm text-black/60">
            {metric.label}
            {hasDuration ? " / hr" : " total"}
          </p>
          <p className="mt-0.5 text-3xl font-semibold tabular-nums tracking-tight" style={{ color: metric.color }}>
            {metric.format(hasDuration ? perHour[metric.key] : totals[metric.key])}
            <span className="ml-1 text-xl font-semibold">{metric.unit}</span>
            {planned && planned.totals[metric.key] > 0 && (
              <span className="ml-2 text-sm font-normal tracking-normal text-black/55">
                plan {metric.format((hasDuration ? planned.perHour : planned.totals)[metric.key])}
              </span>
            )}
          </p>
          {planned && <PlanBar share={totals[metric.key] / planned.totals[metric.key]} color={metric.color} />}
          <p className="mt-0.5 text-xs text-black/55 tabular-nums">
            {hasDuration &&
              `${
                metric.formatTotal
                  ? metric.formatTotal(totals[metric.key])
                  : `${metric.format(totals[metric.key])} ${metric.unit}`
              } total · `}
            {perMileFormat(perMile[metric.key])} {metric.unit}/mi
          </p>
        </div>
      ))}
    </div>
  );
}

/** How much of the planned amount was taken in. `share` is NaN or infinite when none was planned. */
function PlanBar({ share, color = "#4b5563" }: { share: number; color?: string }) {
  if (!Number.isFinite(share)) return <p className="my-1 text-xs text-black/45">Not in the plan</p>;
  const percent = Math.round(share * 100);
  return (
    <div className="my-1.5 flex items-center gap-2">
      <div className="h-1.5 flex-1 overflow-hidden rounded-full" style={{ backgroundColor: `${color}26` }}>
        <div className="h-full rounded-full" style={{ width: `${Math.min(percent, 100)}%`, backgroundColor: color }} />
      </div>
      <span className="text-xs tabular-nums text-black/55">{percent}%</span>
    </div>
  );
}
