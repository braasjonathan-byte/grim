/**
 * Kopplar AI:ns övningsnamn till appens övningskatalog, så att GIF:ar, instruktioner, PR och
 * historik hittar rätt övning. Okända namn behålls som de är.
 */
import type { AiPlan } from "../../../supabase/functions/_shared/aiCoachCore";

const norm = (s: string) =>
  s.toLowerCase().replace(/[-_/().,]/g, " ").replace(/\s+/g, " ").trim();

export interface CatalogIndex {
  names: string[];
  /** Normaliserat namn (svenska eller engelska) → katalognamn. */
  lookup: Map<string, string>;
}

export function buildCatalogIndex(names: string[], translations: Record<string, string> = {}): CatalogIndex {
  const lookup = new Map<string, string>();
  const unique: string[] = [];
  for (const n of names) {
    const key = norm(n);
    if (!key || lookup.has(key)) continue;
    lookup.set(key, n);
    unique.push(n);
  }
  for (const [sv, en] of Object.entries(translations)) {
    const target = lookup.get(norm(sv));
    if (target && !lookup.has(norm(en))) lookup.set(norm(en), target);
  }
  return { names: unique, lookup };
}

/** Exakt (skiftlägesokänsligt, engelska → svenska) träff först; annars närmaste katalognamn som helt ingår i namnet. */
export function mapToCatalog(name: string, index: CatalogIndex): string {
  const key = norm(name);
  const exact = index.lookup.get(key);
  if (exact) return exact;
  // "Knäböj (skivstång)" → "Knäböj": förtydliganden inom parentes räknas inte.
  const bare = index.lookup.get(norm(name.replace(/\([^)]*\)/g, " ")));
  if (bare) return bare;
  let best: string | null = null;
  let bestLen = 0;
  for (const [k, target] of index.lookup) {
    if (k.length < 5) continue;
    const contained = ` ${key} `.includes(` ${k} `);
    if (contained && k.length > bestLen) {
      best = target;
      bestLen = k.length;
    }
  }
  // Bara om katalognamnet täcker större delen av namnet (undvik "Rodd" för "Roddmaskin intervaller").
  return best && bestLen >= key.length * 0.6 ? best : name.trim();
}

export function mapPlanToCatalog(plan: AiPlan, index: CatalogIndex): AiPlan {
  return {
    ...plan,
    weeks: plan.weeks.map((w) => ({
      ...w,
      sessions: w.sessions.map((s) => ({
        ...s,
        exercises: s.exercises.map((e) => ({ ...e, name: mapToCatalog(e.name, index) })),
      })),
    })),
  };
}
