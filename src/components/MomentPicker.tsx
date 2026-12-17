"use client";

import { useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { formatClock } from "@/lib/format";
import {
  momentAt,
  momentAtTime,
  type AidStationLite,
  type Moment,
  type RouteContext,
} from "@/lib/nutritionView";

const METERS_PER_MILE = 1609.344;
const STEP_M = METERS_PER_MILE / 10;

const inputClass = "mt-1 w-full rounded-md border border-black/15 bg-transparent px-3 py-2 text-sm tabular-nums";
const labelClass = "text-xs font-medium text-black/60";
const stepClass =
  "flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-black/15 hover:bg-black/5 disabled:opacity-40";

/** "2:47" is h:mm, "2:47:30" is h:mm:ss, and a bare "47" is minutes. */
function parseElapsed(text: string): number | null {
  const match = text.trim().match(/^(?:(\d+):)?(\d+)(?::(\d{1,2}))?$/);
  if (!match) return null;
  const [, hours, minutes, seconds] = match;
  return Number(hours ?? 0) * 3600 + Number(minutes) * 60 + Number(seconds ?? 0);
}

function formatElapsed(timeSec: number): string {
  const h = Math.floor(timeSec / 3600);
  const m = Math.floor((timeSec % 3600) / 60);
  const s = Math.floor(timeSec % 60);
  return `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

// Where on the route something happened: a mile, an elapsed time, or an aid
// station. Mile and time stay in sync through the route's real pace.
export default function MomentPicker({
  route,
  aidStations,
  moment,
  onChange,
}: {
  route: RouteContext;
  aidStations: AidStationLite[];
  moment: Moment | null;
  onChange: (moment: Moment) => void;
}) {
  // What's being typed, until it's committed on blur or Enter.
  const [draft, setDraft] = useState<{ field: "mile" | "time"; text: string } | null>(null);
  const hasTiming = route.workoutDurationSec > 0;

  const shown = {
    mile: moment ? (moment.distanceM / METERS_PER_MILE).toFixed(2) : "",
    time: moment?.timeSec != null ? formatElapsed(moment.timeSec) : "",
  };

  function commit() {
    if (!draft) return;
    setDraft(null);
    if (!draft.text.trim() || draft.text === shown[draft.field]) return;
    if (draft.field === "mile") {
      const miles = Number(draft.text);
      if (Number.isFinite(miles)) onChange(momentAt(route, miles * METERS_PER_MILE));
    } else {
      const timeSec = parseElapsed(draft.text);
      if (timeSec != null) onChange(momentAtTime(route, timeSec));
    }
  }

  function field(name: "mile" | "time", label: string, placeholder: string) {
    return (
      <label className="min-w-0 flex-1">
        <span className={labelClass}>{label}</span>
        <input
          type="text"
          inputMode={name === "mile" ? "decimal" : "text"}
          placeholder={placeholder}
          value={draft?.field === name ? draft.text : shown[name]}
          onFocus={(e) => e.currentTarget.select()}
          onChange={(e) => setDraft({ field: name, text: e.target.value })}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key !== "Enter") return;
            e.preventDefault(); // set the spot, don't submit the form
            commit();
          }}
          className={inputClass}
        />
      </label>
    );
  }

  const step = (deltaM: number) => moment && onChange(momentAt(route, moment.distanceM + deltaM));

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-end gap-2">
        <button
          type="button"
          aria-label="Back 0.1 mile"
          disabled={!moment || moment.distanceM <= 0}
          onClick={() => step(-STEP_M)}
          className={stepClass}
        >
          <ChevronLeft size={16} />
        </button>
        {field("mile", "Mile", "e.g. 5")}
        {hasTiming && field("time", "Elapsed (h:mm)", "e.g. 1:05")}
        <button
          type="button"
          aria-label="Forward 0.1 mile"
          disabled={!moment || moment.distanceM >= route.workoutDistanceM}
          onClick={() => step(STEP_M)}
          className={stepClass}
        >
          <ChevronRight size={16} />
        </button>
      </div>

      <div className="flex items-center justify-between gap-2 text-xs text-black/60">
        <span>
          {!moment
            ? "Click the map or elevation profile, or type a spot."
            : moment.timeSec != null && route.startMs != null
            ? new Date(route.startMs + moment.timeSec * 1000).toLocaleTimeString([], {
                hour: "numeric",
                minute: "2-digit",
              }) + ` (+${formatClock(moment.timeSec)})`
            : ""}
        </span>
        <select
          value=""
          aria-label="Jump to a place on the route"
          onChange={(e) => e.target.value && onChange(momentAt(route, Number(e.target.value)))}
          className="max-w-32 shrink-0 cursor-pointer rounded-md border border-black/15 bg-transparent px-2 py-1"
        >
          <option value="">Jump to…</option>
          <option value={0}>Start</option>
          {aidStations.map((a) => (
            <option key={a.id} value={a.distanceOffsetM}>
              {a.name} (mi {(a.distanceOffsetM / METERS_PER_MILE).toFixed(1)})
            </option>
          ))}
          <option value={route.workoutDistanceM}>Finish</option>
        </select>
      </div>
    </div>
  );
}
