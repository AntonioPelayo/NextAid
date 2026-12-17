export function formatDistance(meters: number): string {
  const miles = meters / 1609.344;
  return `${miles.toFixed(2)} mi`;
}

export function formatDuration(totalSec: number): string {
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = Math.floor(totalSec % 60);
  if (h > 0) return `${h}h ${m}m`;
  if (m > 0) return `${m}m ${s}s`;
  return `${s}s`;
}

export function formatVolume(ml: number): string {
  return `${Math.round(ml)} ml`;
}

export function formatOffset(timeOffsetSec: number | null, distanceOffsetM: number | null): string {
  const parts: string[] = [];
  if (timeOffsetSec != null) parts.push(formatDuration(timeOffsetSec));
  if (distanceOffsetM != null) parts.push(formatDistance(distanceOffsetM));
  return parts.length > 0 ? parts.join(" / ") : "—";
}

/**
 * A container's display name with its brand ("Hydrapak 500ml Handheld
 * Skyflask"), since many names ("700ml", "LF 2L") are vague on their own.
 * Skips the brand when the name already starts with it.
 */
export function containerLabel(container: { name: string; brand?: string | null }): string {
  const brand = container.brand?.trim();
  if (!brand || container.name.toLowerCase().startsWith(brand.toLowerCase())) return container.name;
  return `${brand} ${container.name}`;
}
