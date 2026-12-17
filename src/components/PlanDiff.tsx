import { formatOffset, formatVolume } from "@/lib/format";
import type { PlanDiffRow } from "@/lib/planDiff";

const STATUS_LABEL: Record<PlanDiffRow["status"], string> = {
  matched: "Matched",
  missed: "Missed",
  extra: "Extra (not planned)",
};

const STATUS_CLASS: Record<PlanDiffRow["status"], string> = {
  matched: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400",
  missed: "bg-red-500/15 text-red-700 dark:text-red-400",
  extra: "bg-amber-500/15 text-amber-700 dark:text-amber-400",
};

function amount(unit: PlanDiffRow["item"]["unit"], quantity: number): string {
  return unit === "ml" ? formatVolume(quantity) : `${quantity}×`;
}

export default function PlanDiff({ rows, planName }: { rows: PlanDiffRow[]; planName: string }) {
  if (rows.length === 0) {
    return (
      <p className="text-sm text-black/50 dark:text-white/50">
        No planned nutrition on &quot;{planName}&quot; to compare against.
      </p>
    );
  }

  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm border-collapse">
        <thead>
          <tr className="text-left text-xs text-black/50 dark:text-white/50 border-b border-black/10 dark:border-white/10">
            <th className="py-1.5 pr-3 font-medium">Item</th>
            <th className="py-1.5 pr-3 font-medium">Planned</th>
            <th className="py-1.5 pr-3 font-medium">Actual</th>
            <th className="py-1.5 pr-3 font-medium">Qty Δ</th>
            <th className="py-1.5 font-medium">Status</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row, i) => (
            <tr
              key={i}
              className="border-b border-black/5 dark:border-white/5 last:border-0"
            >
              <td className="py-1.5 pr-3">{row.item.name}</td>
              <td className="py-1.5 pr-3 text-black/60 dark:text-white/60">
                {row.planned
                  ? `${amount(row.item.unit, row.planned.quantity)} · ${formatOffset(
                      row.planned.timeOffsetSec,
                      row.planned.distanceOffsetM
                    )}`
                  : "—"}
              </td>
              <td className="py-1.5 pr-3 text-black/60 dark:text-white/60">
                {row.actual
                  ? `${amount(row.item.unit, row.actual.quantity)} · ${formatOffset(
                      row.actual.timeOffsetSec,
                      row.actual.distanceOffsetM
                    )}`
                  : "—"}
              </td>
              <td className="py-1.5 pr-3 text-black/60 dark:text-white/60">
                {row.quantityDelta != null
                  ? `${row.quantityDelta > 0 ? "+" : row.quantityDelta < 0 ? "−" : ""}${
                      row.item.unit === "ml"
                        ? formatVolume(Math.abs(row.quantityDelta))
                        : Math.abs(row.quantityDelta)
                    }`
                  : "—"}
              </td>
              <td className="py-1.5">
                <span className={`rounded-full px-2 py-0.5 text-xs ${STATUS_CLASS[row.status]}`}>
                  {STATUS_LABEL[row.status]}
                </span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
