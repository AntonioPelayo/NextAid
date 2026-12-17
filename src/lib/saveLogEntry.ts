import type { PackShortfall } from "@/lib/consumptionRules";

/** The readable message from a failed API response. */
export async function readApiError(res: Response, fallback: string): Promise<string> {
  const data = await res.json().catch(() => ({}));
  return typeof data.error === "string" ? data.error : data.error ? JSON.stringify(data.error) : fallback;
}

/**
 * Creates (POST) or updates (PATCH) a log entry and returns its id.
 *
 * On an activity, taking more from a container than was packed comes back as
 * a 409 with the shortfall. With `autoPack` (the user explicitly said it came
 * from that container), the missing servings are added to its starting pack,
 * and what was added is returned as `packed` so the UI can say so.
 * `fillEventIds` are container fills a new entry was saved with, for undo.
 * Throws with a readable message on any other failure.
 */
export async function saveLogEntry(
  method: "POST" | "PATCH",
  url: string,
  body: Record<string, unknown>,
  { autoPack = false }: { autoPack?: boolean } = {}
): Promise<{ id: string; packed: PackShortfall | null; fillEventIds: string[] }> {
  const send = (extra: Record<string, unknown> = {}) =>
    fetch(url, {
      method,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...body, ...extra }),
    });

  let packed: PackShortfall | null = null;
  let res = await send();
  if (res.status === 409 && autoPack) {
    packed = ((await res.json()) as { shortfall: PackShortfall }).shortfall;
    res = await send({ autoPack: true });
  }
  if (!res.ok) throw new Error(await readApiError(res, "Failed to save entry"));
  const { id, fillEventIds = [] } = (await res.json()) as { id: string; fillEventIds?: string[] };
  return { id, packed, fillEventIds };
}
