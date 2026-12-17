import type { PackShortfall } from "@/lib/consumptionRules";

/**
 * Creates (POST) or updates (PATCH) a log entry. On an activity, taking more
 * from a container than was packed comes back as a 409 with the shortfall;
 * the user is asked whether it was actually packed, and if so the missing
 * servings are added to the container's starting pack and the save retried.
 * Throws with a readable message on any other failure (or if declined).
 */
export async function saveLogEntry(
  method: "POST" | "PATCH",
  url: string,
  body: Record<string, unknown>
): Promise<void> {
  const send = (extra: Record<string, unknown> = {}) =>
    fetch(url, {
      method,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...body, ...extra }),
    });

  let res = await send();
  if (res.status === 409) {
    const { error, shortfall } = (await res.json()) as { error: string; shortfall: PackShortfall };
    const confirmed = window.confirm(
      `${shortfall.containerName} didn't have enough ${shortfall.itemName} packed.\n\n` +
        `Add ${shortfall.missing} more to what was packed at the start?`
    );
    if (!confirmed) throw new Error(error);
    res = await send({ autoPack: true });
  }
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(
      typeof data.error === "string"
        ? data.error
        : data.error
        ? JSON.stringify(data.error)
        : "Failed to save entry"
    );
  }
}
