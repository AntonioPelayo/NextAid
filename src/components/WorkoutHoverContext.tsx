"use client";

import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";

type WorkoutHoverContextValue = {
  /** Live pointer position while actively hovering; null when not hovering. */
  hoveredDistanceM: number | null;
  setHoveredDistanceM: (distanceM: number | null) => void;
  /** Frozen via click; overrides hoveredDistanceM until toggled off. */
  pinnedDistanceM: number | null;
  /** hoveredDistanceM, or pinnedDistanceM if set — what components should render. */
  displayDistanceM: number | null;
  /** Pins at distanceM, or unpins if already pinned. */
  togglePinnedDistanceM: (distanceM: number) => void;
  clearPinnedDistanceM: () => void;
};

const WorkoutHoverContext = createContext<WorkoutHoverContextValue | null>(null);

// Shared across RouteMap, ElevationProfile, and FuelingTimeline so hovering
// any one of them highlights the same point (keyed on distance along the
// route) in the other two. A click freezes ("pins") that point so it survives
// the pointer leaving.
export function WorkoutHoverProvider({ children }: { children: ReactNode }) {
  const [hoveredDistanceM, setHoveredDistanceM] = useState<number | null>(null);
  const [pinnedDistanceM, setPinnedDistanceM] = useState<number | null>(null);

  const togglePinnedDistanceM = useCallback((distanceM: number) => {
    setPinnedDistanceM((prev) => (prev != null ? null : distanceM));
  }, []);

  const clearPinnedDistanceM = useCallback(() => setPinnedDistanceM(null), []);

  const displayDistanceM = pinnedDistanceM ?? hoveredDistanceM;

  const value = useMemo(
    () => ({
      hoveredDistanceM,
      setHoveredDistanceM,
      pinnedDistanceM,
      displayDistanceM,
      togglePinnedDistanceM,
      clearPinnedDistanceM,
    }),
    [hoveredDistanceM, pinnedDistanceM, displayDistanceM, togglePinnedDistanceM, clearPinnedDistanceM]
  );

  return <WorkoutHoverContext.Provider value={value}>{children}</WorkoutHoverContext.Provider>;
}

export function useWorkoutHover(): WorkoutHoverContextValue {
  const ctx = useContext(WorkoutHoverContext);
  if (!ctx) throw new Error("useWorkoutHover must be used within a WorkoutHoverProvider");
  return ctx;
}
