"use client";

import { useRef } from "react";
import { distanceAtTime, timeAtDistance, type PaceCurvePoint } from "@/lib/routeGeo";

const inputClass =
  "mt-1 w-full rounded-md border border-black/15 dark:border-white/20 bg-transparent px-3 py-2 text-sm";
const labelClass = "text-xs font-medium text-black/60 dark:text-white/60";

export type TimeDistanceValues = {
  hours: string;
  minutes: string;
  seconds: string;
  distance: string;
};

export function endOfRouteValues(durationSec: number, distanceM: number): TimeDistanceValues {
  return {
    hours: String(Math.floor(durationSec / 3600)),
    minutes: String(Math.floor((durationSec % 3600) / 60)),
    seconds: String(Math.floor(durationSec % 60)),
    distance: (distanceM / 1609.344).toFixed(2),
  };
}

export function toTimeOffsetSec(values: Pick<TimeDistanceValues, "hours" | "minutes" | "seconds">): number | undefined {
  if (!values.hours && !values.minutes && !values.seconds) return undefined;
  return (
    parseInt(values.hours || "0", 10) * 3600 +
    parseInt(values.minutes || "0", 10) * 60 +
    parseInt(values.seconds || "0", 10)
  );
}

export function toDistanceOffsetM(distance: string): number | undefined {
  return distance ? parseFloat(distance) * 1609.344 : undefined;
}

/**
 * Clamps hours/minutes/seconds/distance-in to the workout's actual
 * duration/distance, so a log entry can't be recorded as happening after
 * the activity ended.
 */
export function clampToWorkoutBounds(
  values: TimeDistanceValues,
  durationSec: number,
  distanceM: number
): TimeDistanceValues {
  const totalSec = toTimeOffsetSec(values) ?? 0;
  const distMeters = values.distance ? parseFloat(values.distance) * 1609.344 : 0;

  const clamped = { ...values };
  if (totalSec > durationSec) {
    const end = endOfRouteValues(durationSec, distanceM);
    clamped.hours = end.hours;
    clamped.minutes = end.minutes;
    clamped.seconds = end.seconds;
  }
  if (distMeters > distanceM) {
    clamped.distance = (distanceM / 1609.344).toFixed(2);
  }
  return clamped;
}

export default function TimeDistanceFields({
  workoutDurationSec,
  workoutDistanceM,
  paceCurve = null,
  hours,
  minutes,
  seconds,
  distance,
  onHoursChange,
  onMinutesChange,
  onSecondsChange,
  onDistanceChange,
}: {
  workoutDurationSec: number;
  workoutDistanceM: number;
  paceCurve?: PaceCurvePoint[] | null;
  hours: string;
  minutes: string;
  seconds: string;
  distance: string;
  onHoursChange: (v: string) => void;
  onMinutesChange: (v: string) => void;
  onSecondsChange: (v: string) => void;
  onDistanceChange: (v: string) => void;
}) {
  // Snapshots taken on focus so blur can tell whether the user actually
  // changed a field, vs. just tabbing through it unchanged.
  const timeSnapshot = useRef<string | null>(null);
  const distanceSnapshot = useRef<string | null>(null);

  function clamp() {
    const clamped = clampToWorkoutBounds(
      { hours, minutes, seconds, distance },
      workoutDurationSec,
      workoutDistanceM
    );
    if (clamped.hours !== hours) onHoursChange(clamped.hours);
    if (clamped.minutes !== minutes) onMinutesChange(clamped.minutes);
    if (clamped.seconds !== seconds) onSecondsChange(clamped.seconds);
    if (clamped.distance !== distance) onDistanceChange(clamped.distance);
  }

  function handleTimeFocus() {
    timeSnapshot.current = `${hours}:${minutes}:${seconds}`;
  }

  function handleDistanceFocus() {
    distanceSnapshot.current = distance;
  }

  // Derives distance from time using the route's real pace curve (GPS
  // elapsed-time-vs-distance) when available, so a point logged by time lands
  // at the distance actually reached at that point — accounting for splits,
  // hills, and aid-station stops — rather than an average-pace guess. Falls
  // back to the average-pace ratio only when the route has no GPS timestamps.
  // Runs either to fill distance in the first time (it's empty), or to keep
  // it in sync when the user goes back and edits a time field that already
  // had a distance set.
  function handleTimeBlur() {
    clamp();
    const changed = timeSnapshot.current !== `${hours}:${minutes}:${seconds}`;
    if ((distance && !changed) || workoutDurationSec <= 0 || workoutDistanceM <= 0) return;
    const timeSec = toTimeOffsetSec({ hours, minutes, seconds });
    if (timeSec == null) return;
    const derivedDistanceM = paceCurve
      ? distanceAtTime(paceCurve, timeSec)
      : (timeSec / workoutDurationSec) * workoutDistanceM;
    onDistanceChange((derivedDistanceM / 1609.344).toFixed(2));
  }

  function handleDistanceBlur() {
    clamp();
    const changed = distanceSnapshot.current !== distance;
    const timeSet = hours || minutes || seconds;
    if ((timeSet && !changed) || !distance) return;
    if (workoutDurationSec <= 0 || workoutDistanceM <= 0) return;
    const distanceM = parseFloat(distance) * 1609.344;
    const derivedSec = paceCurve
      ? timeAtDistance(paceCurve, distanceM)
      : (distanceM / workoutDistanceM) * workoutDurationSec;
    onHoursChange(String(Math.floor(derivedSec / 3600)));
    onMinutesChange(String(Math.floor((derivedSec % 3600) / 60)));
    onSecondsChange(String(Math.floor(derivedSec % 60)));
  }

  function jumpToEnd() {
    const end = endOfRouteValues(workoutDurationSec, workoutDistanceM);
    onHoursChange(end.hours);
    onMinutesChange(end.minutes);
    onSecondsChange(end.seconds);
    onDistanceChange(end.distance);
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div>
          <label className={labelClass}>Hours in</label>
          <input
            type="number"
            min={0}
            value={hours}
            onChange={(e) => onHoursChange(e.target.value)}
            onFocus={handleTimeFocus}
            onBlur={handleTimeBlur}
            className={inputClass}
          />
        </div>
        <div>
          <label className={labelClass}>Minutes in</label>
          <input
            type="number"
            min={0}
            max={59}
            value={minutes}
            onChange={(e) => onMinutesChange(e.target.value)}
            onFocus={handleTimeFocus}
            onBlur={handleTimeBlur}
            className={inputClass}
          />
        </div>
        <div>
          <label className={labelClass}>Seconds in</label>
          <input
            type="number"
            min={0}
            max={59}
            value={seconds}
            onChange={(e) => onSecondsChange(e.target.value)}
            onFocus={handleTimeFocus}
            onBlur={handleTimeBlur}
            className={inputClass}
          />
        </div>
        <div>
          <label className={labelClass}>Distance in (mi)</label>
          <input
            type="text"
            inputMode="decimal"
            pattern="[0-9]*\.?[0-9]*"
            value={distance}
            onChange={(e) => {
              const v = e.target.value;
              if (/^[0-9]*\.?[0-9]*$/.test(v)) onDistanceChange(v);
            }}
            onFocus={handleDistanceFocus}
            onBlur={handleDistanceBlur}
            className={inputClass}
          />
        </div>
      </div>
      <button
        type="button"
        onClick={jumpToEnd}
        className="self-start text-xs text-black/60 dark:text-white/60 underline"
      >
        Jump to end of route
      </button>
    </div>
  );
}
