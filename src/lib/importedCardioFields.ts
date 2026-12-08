/**
 * Fält i en konditionsrad (`__cond__<namn>` i logged_weights) som kommer från Health Connect och som
 * användaren aldrig redigerar i formuläret: pulskurva, max-/lägstapuls, hela passets serie
 * (puls, distans, watt, kadens, fart) och rutten. Formuläret bygger om raden från sina egna fält, så utan
 * den här hjälpfunktionen försvinner allt detta så fort ett importerat pass redigeras (t.ex. distansen).
 */
export const IMPORTED_CARDIO_KEYS = ["hr", "pulseMax", "pulseMin", "series", "route", "routeSource"] as const;

const parseRecord = (raw: unknown): Record<string, any> | null => {
  if (typeof raw === "string") {
    try {
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : null;
    } catch {
      return null;
    }
  }
  return raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, any>) : null;
};

/**
 * Returnerar `edited` med de importerade fälten från `previous` (sparad rad, JSON-sträng eller objekt)
 * tillagda. Fält som `edited` själv har satt (t.ex. en ny rutt) vinner alltid.
 */
export function withImportedCardioFields<T extends Record<string, any>>(edited: T, previous: unknown): T {
  const prev = parseRecord(previous);
  if (!prev) return edited;
  const out: Record<string, any> = { ...edited };
  for (const key of IMPORTED_CARDIO_KEYS) {
    if (out[key] !== undefined && out[key] !== null && out[key] !== "") continue;
    const v = prev[key];
    if (v === undefined || v === null || v === "") continue;
    if (Array.isArray(v) && v.length === 0) continue;
    out[key] = v;
  }
  return out as T;
}
