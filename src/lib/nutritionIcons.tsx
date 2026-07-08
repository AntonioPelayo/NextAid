import {
  Droplet,
  Package,
  Cookie,
  Candy,
  Box,
  Sandwich,
  UtensilsCrossed,
  Flag,
  type LucideIcon,
} from "lucide-react";

export type NutritionCategory = "FOOD" | "HYDRATION" | "AID_STATION";

// Icon and color choices here are placeholders — the plan is to let users
// pick their own icon/color per nutrition item from the nutrition page
// (see docs/todo.md). Shared by the route map and the elevation profile so
// the same event always renders identically in both places.
const FOOD_SUBTYPE_ICON: Record<string, LucideIcon> = {
  gel: Package,
  bar: Cookie,
  chew: Candy,
  block: Box,
  real_food: Sandwich,
};
const FOOD_COLOR = "#d97706";

const HYDRATION_SUBTYPE_COLOR: Record<string, string> = {
  water: "#0ea5e9",
  electrolyte: "#10b981",
  drink_mix: "#8b5cf6",
};
const HYDRATION_DEFAULT_COLOR = "#64748b";

const AID_STATION_COLOR = "#dc2626";

export function iconAndColorFor(
  category: NutritionCategory,
  subtype: string
): { Icon: LucideIcon; color: string } {
  if (category === "FOOD") {
    return { Icon: FOOD_SUBTYPE_ICON[subtype] ?? UtensilsCrossed, color: FOOD_COLOR };
  }
  if (category === "AID_STATION") {
    return { Icon: Flag, color: AID_STATION_COLOR };
  }
  return { Icon: Droplet, color: HYDRATION_SUBTYPE_COLOR[subtype] ?? HYDRATION_DEFAULT_COLOR };
}
