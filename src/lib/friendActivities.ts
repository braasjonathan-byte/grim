const SEEN_KEY = "seenFriendActivities";

/** Läser senast sedda vänaktiviteter. Trasig localStorage får inte krascha Social. */
export function readSeenFriendActivities(): Record<string, string> {
  try {
    const raw = localStorage.getItem(SEEN_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    const out: Record<string, string> = {};
    for (const [key, value] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof value === "string") out[key] = value;
    }
    return out;
  } catch {
    return {};
  }
}

export function writeSeenFriendActivities(seen: Record<string, string>): void {
  try {
    localStorage.setItem(SEEN_KEY, JSON.stringify(seen));
  } catch {
    /* localStorage full eller blockerad */
  }
}
