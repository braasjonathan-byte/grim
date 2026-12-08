/**
 * Importerar genomförda pass från Apple Health / Health Connect (t.ex. Samsung Health)
 * som riktiga, klarmarkerade pass i Grim.
 */
import { supabase } from "@/integrations/supabase/client";
import { fetchOwnCompletions } from "@/lib/workoutCompletionsCache";
import { buildWorkoutFromAiExercises } from "@/lib/aiWorkoutImport";
import { healthLog, withTimeout, type HealthWorkout } from "@/lib/healthSync";
import { HC_META_KEY, healthWorkoutMeta, isIndoorWorkoutType, parseHealthMeta } from "@/lib/healthWorkoutMeta";
import { overlapShare, workoutFamily } from "@/lib/healthWorkoutData";
import { getCardioCategory, type CardioCategory } from "@/lib/cardioVisibility";
import { DAYS, daysBetweenCalendarDates, getMonday, getPlanDayDateValue, parseDateKey, toLocalDateKey, toUtcDateKey } from "@/lib/workoutDayUtils";
import { notifyWorkoutsChanged, fillMissingHealthDistance, fillMissingHealthExtras, fillMissingHealthSeries, type HealthFillTarget } from "@/lib/workoutHistory";

export const HEALTH_WORKOUT_IMPORTED_EVENT = "grim:health-workout-imported";
export interface ImportedHealthSession { userId: string; week: number; day: string }

/** Ingen nätverksförfrågan får hänga och låsa knappen i laddningsläge. */
const DB_TIMEOUT_MS = 15000;

/** Lokalt datum (yyyy-MM-dd) då passet startade – inte UTC-datumet i ISO-strängen. */
export const healthWorkoutLocalDate = (w: Pick<HealthWorkout, "start">): string => {
  const d = new Date(w.start);
  return Number.isNaN(d.getTime()) ? w.start.slice(0, 10) : toLocalDateKey(d);
};

/** Kanonisk nyckel för fristående pass (vecka 0) – används även som id i UI:t. */
export const healthWorkoutDayKey = (w: HealthWorkout) =>
  `${healthWorkoutLocalDate(w)}_hc${w.key}`;

export type PlanContext = { planStartDate: string; maxWeek: number } | null;

/**
 * Var passet ska hamna. Följer användaren ett program (vecka > 0) visar
 * träningsfliken bara programmets veckor – då måste passet läggas som ett extra
 * pass på rätt programdag (samma format som "Lägg till pass" på en dag), annars
 * syns det aldrig i dagens träningskort.
 */
export function healthWorkoutTarget(
  w: HealthWorkout,
  plan: PlanContext,
): { week: number; day: string } {
  if (plan) {
    const start = parseDateKey(plan.planStartDate);
    const target = parseDateKey(healthWorkoutLocalDate(w));
    if (start && target) {
      const diff = daysBetweenCalendarDates(getMonday(start), target);
      const week = Math.floor(diff / 7) + 1;
      if (diff >= 0 && week >= 1 && week <= plan.maxWeek) {
        const dayName = DAYS[(target.getUTCDay() + 6) % 7];
        return { week, day: `${dayName}_hc${w.key}` };
      }
    }
  }
  return { week: 0, day: healthWorkoutDayKey(w) };
}

async function loadPlanContext(userId: string): Promise<PlanContext> {
  try {
    const [{ data: profile }, { data: weeks }] = await withTimeout(
      Promise.all([
        Promise.resolve(supabase.from("profiles").select("plan_start_date").eq("user_id", userId).maybeSingle()),
        Promise.resolve(
          supabase.from("workout_plans").select("week").eq("user_id", userId).gt("week", 0)
            .order("week", { ascending: false }).limit(1),
        ),
      ]),
      DB_TIMEOUT_MS,
      "Ingen kontakt med servern – försök igen.",
    );
    const planStartDate = (profile as any)?.plan_start_date as string | null | undefined;
    const maxWeek = Number((weeks as any)?.[0]?.week ?? 0);
    return planStartDate && maxWeek > 0 ? { planStartDate, maxWeek } : null;
  } catch (err: any) {
    healthLog("plan context failed", err?.message);
    return null;
  }
}

type ImportedRow = {
  suffix: string;
  week: number;
  day: string;
  label: string;
  completion: Record<string, any>;
};

/**
 * Hittar raden som redan är importerad för ett pass. Nyckeln kan ha bytts sedan importen (en annan app skrev samma
 * pass med tidigare start och blev ny «bas»), så passet känns igen på tre sätt, i den här ordningen:
 *  1. samma nyckel, 2. någon av passets ingående nycklar finns i radens sparade `members`,
 *  3. radens sparade tidsspann överlappar minst 50 % och aktiviteten är av samma slag.
 */
export function matchImportedRow(w: HealthWorkout, rows: ImportedRow[]): ImportedRow | null {
  const exact = rows.find((r) => r.suffix === w.key);
  if (exact) return exact;
  const mine = new Set([w.key, ...(w.memberKeys ?? [])]);
  const wStart = Date.parse(w.start);
  const wEnd = Date.parse(w.end);
  for (const r of rows) {
    if (mine.has(r.suffix)) return r;
    const meta = parseHealthMeta(r.completion?.logged_weights?.[HC_META_KEY]);
    if (!meta) continue;
    if (meta.members?.some((k) => mine.has(k))) return r;
    if (meta.startMs && meta.endMs && Number.isFinite(wStart) && Number.isFinite(wEnd) &&
      workoutFamily(r.label) === workoutFamily(w.label) &&
      overlapShare({ startDate: new Date(meta.startMs).toISOString(), endDate: new Date(meta.endMs).toISOString() },
        { startDate: w.start, endDate: w.end }) >= 0.5) return r;
  }
  return null;
}

/** Vilka pass som redan finns i Grim (för att slippa dubbletter). */
export async function findImportedHealthWorkouts(
  userId: string,
  workouts: HealthWorkout[],
  knownPlan?: PlanContext,
): Promise<Set<string>> {
  if (workouts.length === 0) return new Set();
  healthLog("looking up imported workouts", workouts.length);
  // Pass kan ligga i vecka 0 (fristående) eller i en programvecka – leta på suffixet.
  const [{ data, error }, { data: completions, error: completionError }] = await withTimeout(
    Promise.all([Promise.resolve(
      supabase
        .from("workout_plans")
        .select("id,week,day,session_name,details")
        .eq("user_id", userId),
    ), Promise.resolve(
      fetchOwnCompletions(userId, { fresh: true }),
    )]),
    DB_TIMEOUT_MS,
    "Ingen kontakt med servern – försök igen.",
  );
  if (error || completionError) throw error || completionError;
  const plans = data ?? [];
  // Ett importerat pass är INTE klarmarkerat förrän användaren själv gör det, så en rad räknas som importerad så
  // fort den finns (oavsett klarmarkering). En planrad ensam är ändå ingen lyckad import: sparandet kan ha fallit.
  const completionByKey = new Map((completions ?? []).map((c) => [`${c.week}-${c.day}`, c as Record<string, any>]));
  const doneKeys = new Set((completions ?? []).filter((c) => c.done).map((c) => `${c.week}-${c.day}`));
  const importedRows: ImportedRow[] = plans
    .filter((p) => p.day.includes("_hc") && hasRemainingExercise(p.details) && completionByKey.has(`${p.week}-${p.day}`))
    .map((p) => ({
      suffix: String(p.day).replace(/^.*_hc/, ""), week: p.week, day: p.day,
      label: String((p as any).session_name ?? ""), completion: completionByKey.get(`${p.week}-${p.day}`)!,
    }));
  // A later read may contain distance, pulse, calories or a fuller series than the initial provider sync
  // (a session can be imported before the app/watch has synced all samples to Health Connect).
  const matched = new Map<HealthWorkout, ImportedRow>();
  for (const w of workouts) {
    const row = matchImportedRow(w, importedRows);
    if (!row) continue;
    matched.set(w, row);
    const target: HealthFillTarget = { source: { kind: "active", planIds: [] }, week: row.week, day: row.day, completion: row.completion };
    if (w.series) {
      try { await fillMissingHealthSeries(userId, target, w.series); } catch (err: any) { healthLog("series fill failed", err?.message); }
    }
    try { await fillMissingHealthExtras(userId, target, w); } catch (err: any) { healthLog("extras fill failed", err?.message); }
    if (w.distanceKm && w.distanceKm > 0) await fillMissingHealthDistance(userId, target, w.distanceKm);
  }
  if (matched.size === 0) return new Set();
  const plan = knownPlan === undefined ? await loadPlanContext(userId) : knownPlan;
  // A failed replacement remains retryable after app restart / focus refresh too.
  return new Set([...matched.keys()].filter((w) =>
    unfinishedPlannedIds(plans, doneKeys, w, plan).length === 0).map(healthWorkoutDayKey));
}

/** Ett import räknas bara om raden fortfarande har en övning kvar i träningskortet. */
export const hasRemainingExercise = (details: unknown): boolean =>
  String(details ?? "").split(/\n|;/).some((l) => l.trim().length > 0);

export function importedKeysFromRows(
  rows: { day: string; details?: string | null }[],
  workouts: HealthWorkout[],
): Set<string> {
  const suffixes = new Set(
    rows.filter((r) => hasRemainingExercise(r.details)).map((r) => String(r.day).replace(/^.*_hc/, "")),
  );
  return new Set(workouts.filter((w) => suffixes.has(w.key)).map(healthWorkoutDayKey));
}

export { HC_META_KEY, healthWorkoutMeta };

/** Rader som äldre importer felaktigt lade i details (renderades som styrkeövningar). */
const LEGACY_EXTRA_LINE = /^(Aktiva kalorier|Maxpuls|Steg|Källa):/i;
export const stripLegacyHealthLines = (details: string): string =>
  details.split("\n").filter((l) => !LEGACY_EXTRA_LINE.test(l.trim())).join("\n");

/** Städa redan importerade pass så att de ser ut som manuellt registrerade (idempotent). */
export async function cleanupHealthImportDetails(userId: string): Promise<number> {
  let fixed = 0;
  try {
    const { data } = await withTimeout(
      Promise.resolve(supabase.from("workout_plans").select("week,day,details").eq("user_id", userId).like("day", "%\\_hc%")),
      DB_TIMEOUT_MS,
      "Ingen kontakt med servern – försök igen.",
    );
    for (const r of (data ?? []) as any[]) {
      const details = String(r.details ?? "");
      const clean = stripLegacyHealthLines(details);
      if (clean === details) continue;
      const { error } = await supabase.from("workout_plans").update({ details: clean } as never)
        .eq("user_id", userId).eq("week", r.week).eq("day", r.day);
      if (!error) fixed += 1;
    }
  } catch (err: any) {
    healthLog("cleanup failed", err?.message);
  }
  if (fixed > 0) notifyWorkoutsChanged(userId);
  return fixed;
}

export type ImportResult = { imported: number; skipped: number; failed: number; successfulKeys: string[] };

/** Importerade aktiviteter vars planerade motsvarighet får ersättas. Allt annat (styrka, yoga, …) lämnas alltid ifred. */
const LABEL_CARDIO_CATEGORY: Record<string, CardioCategory> = {
  Löpning: "löpning", Löpband: "löpning", Cykling: "cykling", Spinning: "cykling", Simning: "simning",
  Rodd: "rodd", Promenad: "promenad", Vandring: "promenad", Crosstrainer: "trapp", Trappmaskin: "trapp",
};

/**
 * Är den planerade raden samma slags pass som det importerade? Bara då får importen ersätta den.
 * Försiktig regel: HELA planen måste vara konditionsrader av samma slag. Ett styrkepass, ett blandat pass eller något
 * som inte går att känna igen behålls – hellre en dubblett som användaren kan ta bort än ett pass som försvinner.
 */
export function plannedMatchesImported(
  p: { session_name?: string | null; details?: string | null },
  w: Pick<HealthWorkout, "label">,
): boolean {
  const wanted = LABEL_CARDIO_CATEGORY[w.label];
  if (!wanted) return false;
  const lines = String(p.details ?? "").split(/[;\n]/).map((l) => l.trim()).filter(Boolean);
  if (lines.length === 0) return getCardioCategory(p.session_name) === wanted;
  return lines.every((l) => getCardioCategory(l) === wanted);
}

function unfinishedPlannedIds(
  plans: { id: string; week: number; day: string; session_name?: string | null; details?: string | null }[],
  completed: Set<string>, w: HealthWorkout, plan: PlanContext,
): string[] {
  const dateKey = healthWorkoutLocalDate(w);
  return plans.filter((p) => {
    if (p.day.includes("_hc") || completed.has(`${p.week}-${p.day}`)) return false;
    if (!plannedMatchesImported(p, w)) return false;
    const date = p.week === 0 ? parseDateKey(p.day) : getPlanDayDateValue(plan?.planStartDate ?? null, p.week, p.day);
    return date && toUtcDateKey(date) === dateKey;
  }).map((p) => p.id);
}

/** Only remove unfinished, MATCHING-type, non-HC sessions on the actual local calendar date.
 * Called AFTER both HC writes succeed, including on retries of a completed import.
 */
async function removeUnfinishedPlannedWorkouts(userId: string, w: HealthWorkout, plan: PlanContext) {
  const [{ data: plans, error }, { data: completions, error: completionError }] = await withTimeout(
    Promise.all([
      Promise.resolve(supabase.from("workout_plans").select("id,week,day").eq("user_id", userId)),
      fetchOwnCompletions(userId, { fresh: true }),
    ]), DB_TIMEOUT_MS, "Ingen kontakt med servern – försök igen.",
  );
  if (error || completionError) throw error || completionError;
  const completed = new Set((completions ?? []).filter((c) => c.done).map((c) => `${c.week}-${c.day}`));
  const ids = unfinishedPlannedIds(plans ?? [], completed, w, plan);
  if (!ids.length) return;
  const { error: deleteError } = await withTimeout(
    Promise.resolve(supabase.from("workout_plans").delete().eq("user_id", userId).in("id", ids)),
    DB_TIMEOUT_MS, "Ingen kontakt med servern – försök igen.",
  );
  if (deleteError) throw deleteError;
}

export async function importHealthWorkouts(
  userId: string,
  workouts: HealthWorkout[],
): Promise<ImportResult> {
  const plan = await loadPlanContext(userId);
  const existing = await findImportedHealthWorkouts(userId, workouts, plan);
  const seen = new Set<string>();
  let imported = 0;
  let skipped = 0;
  let failed = 0;
  const successfulKeys: string[] = [];

  for (const w of workouts) {
    const key = healthWorkoutDayKey(w);
    let { week, day } = healthWorkoutTarget(w, plan);
    // seen fångar även dubbletter inom samma anrop (t.ex. dubbelklick på importera).
    if (seen.has(key)) {
      skipped += 1;
      continue;
    }
    if (existing.has(key)) {
      try {
        await removeUnfinishedPlannedWorkouts(userId, w, plan);
        successfulKeys.push(key);
        seen.add(key);
        skipped += 1;
      } catch (err: any) {
        healthLog("replacement failed", err?.message);
        failed += 1;
      }
      continue;
    }

    const { details, loggedWeights } = buildWorkoutFromAiExercises([
      {
        type: "cardio",
        name: w.label,
        duration_min: w.minutes || null,
        distance_km: w.distanceKm,
        pulse: w.avgHeartRate,
        // Höjdmeter hör inte hemma i ett inomhuspass (ingen stigning på en trainer).
        elevation_gain_m: isIndoorWorkoutType(w.type) ? null : w.elevationGainedM,
      },
    ]);

    // Samma format som manuell registrering av t.ex. Promenad/Löpning: en enda
    // konditionsövning. Övriga värden sparas som dold metadata – aldrig som egna
    // rader i details (varje rad tolkas annars som en styrkeövning).
    // Rikare puls-vy: max/lägsta + nedsamplad kurva sparas med konditionsraden.
    const condKey = `__cond__${w.label}`;
    if (loggedWeights[condKey] && (w.maxHeartRate || w.hrCurve?.length || (w.route?.length ?? 0) > 1 || w.series)) {
      try {
        const c = JSON.parse(loggedWeights[condKey]);
        if (w.maxHeartRate) c.pulseMax = String(w.maxHeartRate);
        if (w.minHeartRate) c.pulseMin = String(w.minHeartRate);
        if (w.hrCurve && w.hrCurve.length > 1) c.hr = w.hrCurve;
        // Rutt från Health Connect (klocka/Samsung Health m.fl.) visas som karta.
        if (w.route && w.route.length > 1) {
          c.route = w.route;
          c.routeSource = "health_connect";
        }
        // Hela passets serie (puls, distans, watt, kadens, återhämtning) för pulsanalysen.
        if (w.series) c.series = w.series;
        loggedWeights[condKey] = JSON.stringify(c);
      } catch { /* behåll originalet */ }
    }
    const meta = healthWorkoutMeta(w);
    if (meta) loggedWeights[HC_META_KEY] = meta;
    // En import klarmarkeras aldrig åt användaren: byggaren märker konditionsraden som klar – det tas bort här.
    const withoutDoneMarks = () => {
      for (const k of Object.keys(loggedWeights)) if (k.startsWith("__cond_done__")) delete loggedWeights[k];
    };

    try {
      // Retry the existing HC identity even if plan context changed after a
      // partial write. Do not leave a second orphan in week 0 / another week.
      const { data: partialRows, error: lookupError } = await withTimeout(
        Promise.resolve(supabase.from("workout_plans").select("week,day").eq("user_id", userId).like("day", `%\\_hc${w.key}`)),
        DB_TIMEOUT_MS, "Ingen kontakt med servern – försök igen.",
      );
      if (lookupError) throw lookupError;
      const slot = partialRows?.find((p) => p.week === week && p.day === day) ?? partialRows?.[0];
      if (slot) { week = slot.week; day = slot.day; }
      // Halvskriven import som körs om: har användaren redan hunnit klarmarkera passet ska det förbli klarmarkerat.
      let alreadyDone = false;
      if (slot) {
        const { data: prev } = await withTimeout(
          Promise.resolve(supabase.from("workout_completions").select("done").eq("user_id", userId).eq("week", week).eq("day", day).maybeSingle()),
          DB_TIMEOUT_MS, "Ingen kontakt med servern – försök igen.",
        );
        alreadyDone = !!(prev as { done?: boolean } | null)?.done;
      }
      if (!alreadyDone) withoutDoneMarks();
      const { error: planError } = await withTimeout(
        Promise.resolve(
          supabase.from("workout_plans").upsert({
            user_id: userId,
            week,
            day,
            session_name: w.label,
            details,
            is_circuit: false,
          } as never, { onConflict: "user_id,week,day" }),
        ),
        DB_TIMEOUT_MS,
        "Ingen kontakt med servern – försök igen.",
      );
      if (planError) {
        healthLog("plan insert failed", planError.message);
        failed += 1;
        continue;
      }

      const { error: completionError } = await withTimeout(
        Promise.resolve(
          supabase.from("workout_completions").upsert(
            {
              user_id: userId,
              week,
              day,
              // Inte klarmarkerat: användaren bockar själv av passet i Träning.
              done: alreadyDone,
              skipped: false,
              logged_weights: loggedWeights as never,
              logged_distance_km: w.distanceKm,
              logged_pulse: w.avgHeartRate,
              updated_at: w.end,
            } as never,
            { onConflict: "user_id,week,day" },
          ),
        ),
        DB_TIMEOUT_MS,
        "Ingen kontakt med servern – försök igen.",
      );
      if (completionError) {
        healthLog("completion upsert failed", completionError.message);
        failed += 1;
        continue;
      }
      await removeUnfinishedPlannedWorkouts(userId, w, plan);
      imported += 1;
      successfulKeys.push(key);
      seen.add(key);
      // Ingen delning efter importen: passet är inte klarmarkerat. Delningsfrågan kommer när användaren klarmarkerar det.
    } catch (err: any) {
      healthLog("import failed", err?.message);
      failed += 1;
    }
  }

  if (successfulKeys.length > 0 || failed > 0) notifyWorkoutsChanged(userId);
  return { imported, skipped, failed, successfulKeys };
}


/**
 * Pass som importerades innan programdags-mappningen fanns ligger i vecka 0 och
 * syns inte i programvyn. Flytta dem till rätt programdag (engångsfix, idempotent).
 */
export async function relocateHealthImports(userId: string, workouts: HealthWorkout[]): Promise<number> {
  if (workouts.length === 0) return 0;
  const plan = await loadPlanContext(userId);
  if (!plan) return 0;
  let moved = 0;
  try {
    const { data } = await withTimeout(
      Promise.resolve(
        supabase.from("workout_plans").select("day").eq("user_id", userId).eq("week", 0).like("day", "%\\_hc%"),
      ),
      DB_TIMEOUT_MS,
      "Ingen kontakt med servern – försök igen.",
    );
    const oldDays = new Map((data ?? []).map((r: any) => [String(r.day).replace(/^.*_hc/, ""), String(r.day)]));
    for (const w of workouts) {
      const oldDay = oldDays.get(w.key);
      if (!oldDay) continue;
      const target = healthWorkoutTarget(w, plan);
      if (target.week === 0) continue;
      const { error } = await supabase.from("workout_plans").update({ week: target.week, day: target.day } as never)
        .eq("user_id", userId).eq("week", 0).eq("day", oldDay);
      if (error) { healthLog("relocate failed", error.message); continue; }
      await supabase.from("workout_completions").update({ week: target.week, day: target.day } as never)
        .eq("user_id", userId).eq("week", 0).eq("day", oldDay);
      moved += 1;
    }
  } catch (err: any) {
    healthLog("relocate failed", err?.message);
  }
  if (moved > 0) notifyWorkoutsChanged(userId);
  return moved;
}
