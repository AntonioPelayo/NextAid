"use client";

import { createContext, useContext, useMemo, useState, type ReactNode } from "react";

type WorkoutHoverContextValue = {
  hoveredDistanceM: number | null;
  setHoveredDistanceM: (distanceM: number | null) => void;
};

const WorkoutHoverContext = createContext<WorkoutHoverContextValue | null>(null);

// Shared across RouteMap, ElevationProfile, and FuelingTimeline so hovering
// any one of them highlights the same point (keyed on distance along the
// route) in the other two.
export function WorkoutHoverProvider({ children }: { children: ReactNode }) {
  const [hoveredDistanceM, setHoveredDistanceM] = useState<number | null>(null);
  const value = useMemo(() => ({ hoveredDistanceM, setHoveredDistanceM }), [hoveredDistanceM]);
  return <WorkoutHoverContext.Provider value={value}>{children}</WorkoutHoverContext.Provider>;
}

export function useWorkoutHover(): WorkoutHoverContextValue {
  const ctx = useContext(WorkoutHoverContext);
  if (!ctx) throw new Error("useWorkoutHover must be used within a WorkoutHoverProvider");
  return ctx;
}
