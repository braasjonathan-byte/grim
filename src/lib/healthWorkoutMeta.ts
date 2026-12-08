/**
 * Dold HC-metadata som sparas med varje importerat pass (`__hc_meta__` i logged_weights) och visas i
 * passdetaljen. Rena funktioner utan beroenden, så att import, reparation och UI delar samma format.
 */
import type { HealthWorkout } from "@/lib/healthSync";

export const HC_META_KEY = "__hc_meta__";

export type HealthMeta = {
  kcal?: number;
  activeKcal?: number;
  maxPulse?: number;
  steps?: number;
  source?: string;
  title?: string;
  notes?: string;
  elev?: number;
  avgW?: number;
  maxW?: number;
  avgRpm?: number;
  maxRpm?: number;
  avgKmh?: number;
  maxKmh?: number;
  laps?: number;
  segments?: number;
  /** Inomhuspass (trainer/spinning): ingen stigning att visa. */
  indoor?: boolean;
  /** Passets spann i Health Connect (epoch ms) – används för att känna igen samma pass om dess nyckel byts. */
  startMs?: number;
  endMs?: number;
  /** Nycklar för alla Health Connect-pass som ingår (kan växa när fler appar skriver samma pass). */
  members?: string[];
};

/** Inomhuspass (stationär cykel/spinning/«indoor») har ingen höjdmeter. Samma regel överallt. */
export const isIndoorWorkoutType = (type: string | null | undefined): boolean => /station|indoor|spinning/i.test(type ?? "");

const MAX_MEMBERS = 8;
export const mergeMemberKeys = (...lists: Array<readonly string[] | undefined>): string[] =>
  [...new Set(lists.flatMap((l) => l ?? []).filter((k) => typeof k === "string" && k.length > 0 && k.length <= 40))].slice(0, MAX_MEMBERS);

const num = (v: number | null | undefined): number | undefined => (typeof v === "number" && Number.isFinite(v) && v > 0 ? v : undefined);

export function healthMetaFromWorkout(w: HealthWorkout): HealthMeta {
  const m: HealthMeta = {};
  const set = <K extends keyof HealthMeta>(k: K, v: HealthMeta[K] | undefined) => { if (v !== undefined) m[k] = v; };
  set("kcal", num(w.calories));
  // Aktiva kalorier visas bara när de skiljer sig från totalen (annars är det samma siffra två gånger).
  set("activeKcal", num(w.activeCalories) !== num(w.calories) ? num(w.activeCalories) : undefined);
  set("maxPulse", num(w.maxHeartRate));
  set("steps", num(w.steps));
  set("source", w.source || undefined);
  set("title", w.title?.trim() || undefined);
  set("notes", w.notes?.trim() || undefined);
  const indoor = isIndoorWorkoutType(w.type);
  // Höjdmeter hör inte hemma i ett inomhuspass (ingen stigning på en trainer).
  set("elev", indoor ? undefined : num(w.elevationGainedM));
  if (indoor) m.indoor = true;
  const sMs = Date.parse(w.start), eMs = Date.parse(w.end);
  set("startMs", Number.isFinite(sMs) ? sMs : undefined);
  set("endMs", Number.isFinite(eMs) ? eMs : undefined);
  const members = mergeMemberKeys([w.key], w.memberKeys);
  if (members.length) m.members = members;
  set("avgW", num(w.avgPowerW));
  set("maxW", num(w.maxPowerW));
  set("avgRpm", num(w.avgCadenceRpm));
  set("maxRpm", num(w.maxCadenceRpm));
  set("avgKmh", num(w.avgSpeedKmh));
  set("maxKmh", num(w.maxSpeedKmh));
  set("laps", num(w.lapCount));
  set("segments", num(w.segmentCount));
  return m;
}

export function healthWorkoutMeta(w: HealthWorkout): string | null {
  const m = healthMetaFromWorkout(w);
  return Object.keys(m).length ? JSON.stringify(m) : null;
}

/** Läser sparad metadata; tål trasiga värden. */
export function parseHealthMeta(raw: unknown): HealthMeta | null {
  const obj = typeof raw === "string" ? (() => { try { return JSON.parse(raw); } catch { return null; } })() : raw;
  if (!obj || typeof obj !== "object") return null;
  const o = obj as Record<string, unknown>;
  const out: HealthMeta = {};
  for (const k of ["kcal", "activeKcal", "maxPulse", "steps", "elev", "avgW", "maxW", "avgRpm", "maxRpm", "avgKmh", "maxKmh", "laps", "segments", "startMs", "endMs"] as const) {
    const v = Number(o[k]);
    if (Number.isFinite(v) && v > 0) out[k] = v;
  }
  for (const k of ["source", "title", "notes"] as const) {
    if (typeof o[k] === "string" && (o[k] as string).trim()) out[k] = (o[k] as string).trim().slice(0, 500);
  }
  if (o.indoor === true) out.indoor = true;
  if (Array.isArray(o.members)) {
    const members = mergeMemberKeys(o.members.filter((k): k is string => typeof k === "string"));
    if (members.length) out.members = members;
  }
  return Object.keys(out).length ? out : null;
}
