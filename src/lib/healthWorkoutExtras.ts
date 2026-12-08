import type { HealthWorkout } from "@/lib/healthSync";
import { HC_META_KEY, healthMetaFromWorkout, isIndoorWorkoutType, mergeMemberKeys, parseHealthMeta } from "@/lib/healthWorkoutMeta";

type Completion = { logged_distance_km?: unknown; logged_pulse?: unknown; logged_weights?: unknown };
export type HealthExtrasPatch = {
  logged_weights: Record<string, unknown>;
  logged_pulse?: number;
  logged_distance_km?: number;
};

const positive = (v: unknown): number | null => {
  const n = typeof v === "number" ? v : parseFloat(String(v ?? "").replace(",", "."));
  return Number.isFinite(n) && n > 0 ? n : null;
};
const blank = (v: unknown) => v == null || String(v).trim() === "";

/**
 * Kompletterar ett redan importerat pass med det som saknades när det importerades – ett pass kan
 * importeras innan klockan/appen hunnit synka puls, kalorier och distans till Health Connect.
 *
 *  - HC-metadata (kalorier, steg, watt, kadens, höjdmeter, källa …) skrivs om från Health Connect.
 *    Den är aldrig användarredigerad. Gamla kalorivärden från äldre APK:er var bara basalförbränning;
 *    läser en ny APK inga kalorieposter alls tas värdet bort.
 *  - Konditionsraden får saknade fält (puls, maxpuls, lägsta puls, distans, höjdmeter) – befintliga
 *    värden skrivs aldrig över, för användaren kan ha redigerat dem.
 *  - logged_pulse och logged_distance_km fylls om de saknas (cykelpass importerade tidigare hade
 *    distans i kortet men inte i den kolumn som statistiken räknar på).
 * Null när inget behöver ändras.
 */
export function missingHealthExtrasPatch(completion: Completion, w: HealthWorkout): HealthExtrasPatch | null {
  if (!completion.logged_weights || typeof completion.logged_weights !== "object") return null;
  const weights = { ...completion.logged_weights } as Record<string, unknown>;
  const condKeys = Object.keys(weights).filter((k) => k.startsWith("__cond__"));
  // En hälsoimport har exakt en konditionsrad; gissa inte efter manuella ändringar.
  if (condKeys.length !== 1) return null;
  let changed = false;
  const patch: HealthExtrasPatch = { logged_weights: weights };

  const oldMeta = parseHealthMeta(weights[HC_META_KEY]) ?? {};
  const fresh = healthMetaFromWorkout(w);
  const newMeta = { ...oldMeta, ...fresh };
  // Identiteten växer: nycklar från fler appar läggs till, de gamla tas aldrig bort.
  const members = mergeMemberKeys(oldMeta.members, fresh.members);
  if (members.length) newMeta.members = members;
  // Ett inomhuspass har ingen stigning – rensa även värden som sparades innan regeln gällde.
  if (isIndoorWorkoutType(w.type)) delete newMeta.elev;
  // Sparade kalorier tas bara bort när appen BEKRÄFTAR att kalorierna lästes (behörighet finns, ingen läsning föll).
  // Annars kan ett läsfel eller en indragen behörighet radera riktiga värden.
  if (w.nativeV2 && w.caloriesChecked === true) {
    if (!w.calories) delete newMeta.kcal;
    if (!w.activeCalories || w.activeCalories === w.calories) delete newMeta.activeKcal;
  }
  if (Object.keys(newMeta).length && JSON.stringify(newMeta) !== JSON.stringify(oldMeta)) {
    weights[HC_META_KEY] = JSON.stringify(newMeta);
    changed = true;
  }

  const key = condKeys[0];
  let cond: Record<string, unknown>;
  try {
    const parsed = JSON.parse(String(weights[key]));
    if (!parsed || typeof parsed !== "object") return changed ? patch : null;
    cond = { ...parsed };
  } catch {
    return changed ? patch : null;
  }
  let condChanged = false;
  const fill = (field: string, value: unknown) => {
    if (value == null || value === "" || !blank(cond[field])) return;
    cond[field] = String(value);
    changed = true;
    condChanged = true;
  };
  const isSwim = w.label === "Simning";
  fill("pulse", w.avgHeartRate);
  fill("pulseMax", w.maxHeartRate);
  fill("pulseMin", w.minHeartRate);
  if (!isSwim) fill("dist", w.distanceKm);
  if (!isIndoorWorkoutType(w.type)) fill("elev", w.elevationGainedM);
  if (condChanged) weights[key] = JSON.stringify(cond);

  if (!(Number(completion.logged_pulse) > 0) && w.avgHeartRate) {
    patch.logged_pulse = w.avgHeartRate;
    changed = true;
  }
  if (!(Number(completion.logged_distance_km) > 0) && !isSwim) {
    const km = positive(cond.dist) ?? w.distanceKm;
    if (km && km > 0) {
      patch.logged_distance_km = km;
      changed = true;
    }
  }
  return changed ? patch : null;
}
