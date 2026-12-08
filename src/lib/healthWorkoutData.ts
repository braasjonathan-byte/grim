/**
 * Rena hjälpfunktioner för passdata från Health Connect (inga Capacitor- eller Supabase-beroenden,
 * så de kan testas direkt). Används av readHealthWorkouts i healthSync.ts.
 *
 * Bakgrund: ett Tacx-pass (inomhuscykling) importerades med bara tid och distans, och kalorierna blev
 * bara basalförbränning. Orsakerna och rättningarna finns i docs/health-connect.md ("Passimport").
 */
import type { RawHealthWorkout } from "@/lib/healthSync";

type Hr = { timestamp: string; bpm: number };

/** Pulssamplingar utanför passet (t.ex. dygnsposter från klockan) ska aldrig räknas in i snitt/max. */
export function clipHeartRate(samples: Hr[] | undefined, startIso: string, endIso: string): Hr[] {
  const start = new Date(startIso).getTime();
  const end = new Date(endIso).getTime();
  if (!samples?.length || !Number.isFinite(start) || !Number.isFinite(end)) return samples ?? [];
  const seen = new Set<number>();
  const out: Hr[] = [];
  for (const s of samples) {
    const t = new Date(s.timestamp).getTime();
    if (!Number.isFinite(t) || t < start || t > end || !Number.isFinite(s.bpm)) continue;
    if (seen.has(t)) continue; // samma tidpunkt från flera appar räknas en gång
    seen.add(t);
    out.push(s);
  }
  return out.sort((a, b) => a.timestamp.localeCompare(b.timestamp));
}

/**
 * Kalorier per pass. Total (ur riktiga poster) om källan skrivit den, annars aktiva kalorier.
 * Äldre APK:er skickar bara `calories` från ett TotalCaloriesBurned-aggregat. Health Connect härleder det
 * som aktiva kalorier PLUS en basalförbränningsuppskattning för varje lucka utan riktig totalpost, så
 * passkalorierna blev till stor del vilopuls – det värdet används som sista utväg.
 */
export function pickWorkoutCalories(w: Pick<RawHealthWorkout, "calories" | "activeCalories" | "totalCalories">): number | null {
  const v = [w.totalCalories, w.activeCalories, w.calories].find((n) => typeof n === "number" && Number.isFinite(n) && n > 0);
  return v ? Math.round(v) : null;
}

const SOURCE_NAMES: Array<[RegExp, string]> = [
  [/tacx/i, "Tacx"],
  [/com\.sec\.android\.app\.shealth|samsung/i, "Samsung Health"],
  [/garmin\.android\.apps\.connectmobile/i, "Garmin Connect"],
  [/google\.android\.apps\.fitness/i, "Google Fit"],
  [/fitbit/i, "Fitbit"],
  [/strava/i, "Strava"],
  [/zwift/i, "Zwift"],
  [/polar/i, "Polar Flow"],
  [/withings/i, "Withings"],
  [/suunto/i, "Suunto"],
  [/coros/i, "COROS"],
  [/wahoo/i, "Wahoo"],
  [/oura/i, "Oura"],
  [/whoop/i, "WHOOP"],
];

/** Läsbart källnamn: enhetsnamn om det finns, annars appen som skrev passet (paketnamn → namn). */
export function friendlySourceName(w: Pick<RawHealthWorkout, "sourceName" | "sourceBundleId">): string {
  const device = (w.sourceName || "").trim();
  const pkg = (w.sourceBundleId || "").trim();
  const app = SOURCE_NAMES.find(([re]) => re.test(pkg))?.[1];
  if (app && device && !device.toLowerCase().includes(app.toLowerCase())) return `${app} (${device})`;
  return app || device || "Hälsoappen";
}

/**
 * Samma aktivitet kan skrivas med olika typ av olika appar: cykling både som BIKING och BIKING_STATIONARY,
 * löpning både som RUNNING och RUNNING_TREADMILL – det är samma pass.
 */
export function workoutFamily(label: string): string {
  if (label === "Spinning" || label === "Cykling") return "cykel";
  if (label === "Löpning" || label === "Löpband") return "löpning";
  return label;
}

const startMs = (w: Pick<RawHealthWorkout, "startDate">) => new Date(w.startDate).getTime();
const endMs = (w: Pick<RawHealthWorkout, "endDate">) => new Date(w.endDate).getTime();

/** 0–1: hur stor del av det kortaste passet som överlappar. */
export function overlapShare(a: Pick<RawHealthWorkout, "startDate" | "endDate">, b: Pick<RawHealthWorkout, "startDate" | "endDate">): number {
  const overlap = Math.min(endMs(a), endMs(b)) - Math.max(startMs(a), startMs(b));
  const shortest = Math.min(endMs(a) - startMs(a), endMs(b) - startMs(b));
  if (!Number.isFinite(overlap) || !(shortest > 0)) return 0;
  return Math.max(0, overlap) / shortest;
}

const grimChannels = ["distance", "speed", "power", "cadence", "hrAfter"] as const;

/** Slår ihop två råpass (t.ex. Tacx: fart/watt/kadens + klocka: puls/kalorier) utan att tappa data. */
export function mergeRawWorkout(base: RawHealthWorkout, other: RawHealthWorkout): RawHealthWorkout {
  const out: RawHealthWorkout = { ...base };
  // Passet täcker hela spannet: är den andra appens pass längre ska varken tiden eller pulsen klippas till basens.
  const s0 = startMs(base), s1 = startMs(other), e0 = endMs(base), e1 = endMs(other);
  if (Number.isFinite(s1) && (!Number.isFinite(s0) || s1 < s0)) out.startDate = other.startDate;
  if (Number.isFinite(e1) && (!Number.isFinite(e0) || e1 > e0)) out.endDate = other.endDate;
  const spanS = (new Date(out.endDate).getTime() - new Date(out.startDate).getTime()) / 1000;
  if (Number.isFinite(spanS) && spanS > 0) out.duration = spanS;
  const ref = (w: RawHealthWorkout) => ({ id: w.id, startDate: w.startDate, workoutType: w.workoutType });
  out.mergedFrom = [...(base.mergedFrom ?? [ref(base)]), ...(other.mergedFrom ?? [ref(other)])];
  // Kalorier får bara anses kontrollerade om alla ingående pass kontrollerades.
  out.caloriesChecked = base.caloriesChecked === true && other.caloriesChecked === true;
  const take = <K extends keyof RawHealthWorkout>(k: K) => {
    const cur = out[k];
    const empty = cur == null || (Array.isArray(cur) && cur.length === 0) || (typeof cur === "number" && !(cur > 0));
    if (empty && other[k] != null) out[k] = other[k];
  };
  for (const k of ["distance", "steps", "calories", "activeCalories", "totalCalories", "elevationGainedM", "title", "notes", "route", "segments", "laps"] as const) take(k);
  const own = base.heartRate?.length ?? 0;
  const theirs = other.heartRate?.length ?? 0;
  if (theirs > own) out.heartRate = other.heartRate;
  if (base.grimSeries || other.grimSeries) {
    const g: NonNullable<RawHealthWorkout["grimSeries"]> = { ...(base.grimSeries ?? {}) };
    for (const ch of grimChannels) {
      const mine = g[ch] as unknown[] | undefined;
      const alt = other.grimSeries?.[ch] as unknown[] | undefined;
      if ((!mine || mine.length === 0) && alt?.length) (g as Record<string, unknown>)[ch] = alt;
    }
    if (other.grimSeries?.summary) g.summary = { ...other.grimSeries.summary, ...(g.summary ?? {}) };
    out.grimSeries = g;
  }
  return out;
}

/**
 * Gruppera råpass som överlappar (samma aktivitetsfamilj, ≥ 50 % av det kortaste) och slå ihop dem.
 * Basen är det som började först (sedan lägst id) – oberoende av hur mycket data som hunnit synka,
 * så passets nyckel (och därmed importen) aldrig byter identitet när mer data kommer.
 */
export function mergeOverlappingRawWorkouts(
  list: RawHealthWorkout[],
  labelFor: (type: string) => string,
): RawHealthWorkout[] {
  const sorted = [...list].sort((a, b) => startMs(a) - startMs(b) || String(a.id ?? "").localeCompare(String(b.id ?? "")));
  const groups: RawHealthWorkout[] = [];
  for (const w of sorted) {
    const family = workoutFamily(labelFor(w.workoutType));
    const i = groups.findIndex((g) => workoutFamily(labelFor(g.workoutType)) === family && overlapShare(g, w) >= 0.5);
    if (i === -1) groups.push(w);
    else groups[i] = mergeRawWorkout(groups[i], w);
  }
  return groups;
}

/** m/s → km/h med en decimal. */
export const msToKmh = (v: number | undefined): number | null =>
  typeof v === "number" && Number.isFinite(v) && v > 0 ? Math.round(v * 3.6 * 10) / 10 : null;

const rounded = (v: number | undefined): number | null =>
  typeof v === "number" && Number.isFinite(v) && v > 0 ? Math.round(v) : null;

/** Sammanfattning av fart/watt/kadens (från native) i visningsformat. */
export function summarizeSeriesChannels(summary: NonNullable<RawHealthWorkout["grimSeries"]>["summary"]) {
  return {
    avgSpeedKmh: msToKmh(summary?.speedMsAvg),
    maxSpeedKmh: msToKmh(summary?.speedMsMax),
    avgPowerW: rounded(summary?.powerAvg),
    maxPowerW: rounded(summary?.powerMax),
    avgCadenceRpm: rounded(summary?.cadenceAvg),
    maxCadenceRpm: rounded(summary?.cadenceMax),
  };
}

/** Steg räknas för gång/löpning/vandring/trappor. För cykling är telefonens steg bara brus. */
const STEP_TYPES = /walk|run|hik|stair|tread/i;
export const stepsRelevantFor = (type: string): boolean => STEP_TYPES.test((type || "").replace(/_/g, " "));
