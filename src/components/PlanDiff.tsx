import { formatDuration, formatMiles, formatTimeOfDay, formatVolume } from "@/lib/format";
import type { PlanDiffRow } from "@/lib/planDiff";

const STATUS_CLASS: Record<PlanDiffRow["status"], string> = {
  matched: "bg-emerald-500/15 text-emerald-700",
  late: "bg-amber-500/15 text-amber-800",
  early: "bg-sky-500/15 text-sky-800",
  missed: "bg-red-500/15 text-red-700",
  extra: "bg-black/5 text-black/70",
};

function statusLabel({ status, offBy }: PlanDiffRow): string {
  if (status === "matched") return "On plan";
  if (status === "missed") return "Missed";
  if (status === "extra") return "Not planned";
  const off = !offBy
    ? ""
    : "sec" in offBy
    ? formatDuration(Math.round(Math.abs(offBy.sec) / 60) * 60).replace(" 0s", "")
    : formatMiles(Math.abs(offBy.distanceM));
  return `${off} ${status}`;
}

type Side = NonNullable<PlanDiffRow["planned"]>;

function amount(unit: PlanDiffRow["item"]["unit"], quantity: number): string {
  return unit === "ml" ? formatVolume(quantity) : `${quantity}×`;
}

function signed(value: number, format: (v: number) => string): string {
  return `${value > 0 ? "+" : "−"}${format(Math.abs(value))}`;
}

const grams = (v: number) => `${Math.round(v)} g`;

export default function PlanDiff({
  rows,
  planName,
  startMs,
}: {
  rows: PlanDiffRow[];
  planName: string;
  /** When the run started, for showing when things actually happened. */
  startMs: number | null;
}) {
  if (rows.length === 0) {
    return (
      <p className="text-sm text-black/50">No planned nutrition on &quot;{planName}&quot; to compare against.</p>
    );
  }

  function side(entry: Side | null, unit: PlanDiffRow["item"]["unit"], withClock: boolean) {
    if (!entry) return "—";
    return (
      <>
        {amount(unit, entry.quantity)}
        {entry.distanceOffsetM != null && ` · ${formatMiles(entry.distanceOffsetM)}`}
        {withClock && startMs != null && entry.timeOffsetSec != null && (
          <span className="text-black/45"> · {formatTimeOfDay(startMs + entry.timeOffsetSec * 1000)}</span>
        )}
      </>
    );
  }

  const carbsDeltaG = rows.reduce((sum, r) => sum + r.carbsDeltaG, 0);

  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[36rem] border-collapse text-sm tabular-nums">
        <thead>
          <tr className="border-b border-black/10 text-left text-xs text-black/50">
            <th className="py-1.5 pr-3 font-medium">Item</th>
            <th className="py-1.5 pr-3 font-medium">Planned</th>
            <th className="py-1.5 pr-3 font-medium">Actual</th>
            <th className="py-1.5 pr-3 font-medium">Carbs vs. plan</th>
            <th className="py-1.5 font-medium">Status</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.planned?.id ?? row.actual!.id} className="border-b border-black/5">
              <td className="py-1.5 pr-3">{row.item.name}</td>
              <td className="py-1.5 pr-3 text-black/60">{side(row.planned, row.item.unit, false)}</td>
              <td className="py-1.5 pr-3 text-black/60">
                {side(row.actual, row.item.unit, true)}
                {row.quantityDelta != null && Math.abs(row.quantityDelta) > 0.01 && (
                  <span className="text-black/80"> ({signed(row.quantityDelta, (v) => amount(row.item.unit, v))})</span>
                )}
              </td>
              <td className="py-1.5 pr-3 text-black/60">
                {Math.abs(row.carbsDeltaG) >= 0.5 ? signed(row.carbsDeltaG, grams) : "—"}
              </td>
              <td className="py-1.5">
                <span className={`whitespace-nowrap rounded-full px-2 py-0.5 text-xs ${STATUS_CLASS[row.status]}`}>
                  {statusLabel(row)}
                </span>
              </td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr className="font-medium">
            <td className="pt-2 pr-3" colSpan={3}>
              Total
            </td>
            <td className="pt-2 pr-3" colSpan={2}>
              {Math.abs(carbsDeltaG) >= 0.5 ? `${signed(carbsDeltaG, grams)} carbs` : "Same carbs as planned"}
            </td>
          </tr>
        </tfoot>
      </table>
    </div>
  );
}
