import { checkedSetsFor } from "@/lib/checkedSets";
import { parseNum, isPlausibleSet } from "@/lib/inputValidation";
import { normalizeExerciseName } from "@/lib/exerciseNormalization";
import { bwModeFor, hasAssistedSets, isAssistedName, signedBwLoad } from "@/lib/prBadges";
import { todayLocalDateKey, toLocalDateKey } from "@/lib/dateUtils";
import { getPlanDayDateValue, toUtcDateKey } from "@/lib/workoutDayUtils";

export type RecordCompletion = {
  week: number;
  day: string;
  done?: boolean;
  updated_at?: string;
  logged_weights: Record<string, unknown> | null;
  /** Plan start for an archived plan, if this row comes from an archive. */
  archived_plan_start_date?: string | null;
};

export type ExerciseRecord = {
  exercise: string;
  /** Signed load for assisted exercises (negative = assistance). */
  weight: number;
  reps?: number;
  date: string;
  week: number;
  previousBest: number | null;
  signed?: boolean;
};

/**
 * Calendar day the workout belongs to (plan week + weekday, or standalone
 * ISO date), not when the row was last saved.
 */
export function recordDateKey(row: RecordCompletion, planStart: string | null): string {
  const rawDay = String(row.day ?? "");
  const iso = rawDay.match(/^(\d{4}-\d{2}-\d{2})/);
  if ((row.week ?? 0) === 0 && iso) return iso[1];

  // An archive without a saved start must not borrow the active plan's dates.
  const start = "archived_plan_start_date" in row ? row.archived_plan_start_date : planStart;
  if (start && (row.week ?? 0) > 0) {
    const scheduled = getPlanDayDateValue(start, row.week, rawDay);
    if (scheduled) {
      const key = toUtcDateKey(scheduled);
      const today = todayLocalDateKey();
      // A planned session cannot be in the future; fall back to when it was marked done.
      if (key > today && row.updated_at) return toLocalDateKey(new Date(row.updated_at));
      return key;
    }
  }
  return row.updated_at ? toLocalDateKey(new Date(row.updated_at)) : todayLocalDateKey();
}

function bestSet(lw: Record<string, unknown>, name: string): { load: number; reps: number; signed: boolean } | null {
  const sets = checkedSetsFor(lw as Record<string, any>, name, { withIndex: true });
  if (!sets.length) return null;
  const assisted = hasAssistedSets(lw, name) || isAssistedName(name) || sets.some((s) => (parseNum(s.kg) || 0) < 0);
  const loads = sets.map((s) => ({
    load: assisted
      ? signedBwLoad(parseNum(s.kg) || 0, bwModeFor(lw, name, s.index ?? 0), name)
      : parseNum(s.kg) || 0,
    reps: Math.round(parseNum(s.reps) || 0),
  })).filter((s) => Number.isFinite(s.load) && (assisted || s.load > 0));
  if (!loads.length) return null;
  const bestLoad = Math.max(...loads.map((s) => s.load));
  const reps = Math.max(0, ...loads.filter((s) => s.load === bestLoad).map((s) => s.reps));
  return { load: bestLoad, reps, signed: assisted };
}

/**
 * Best logged set per exercise, in workout-date order so previousBest is
 * the earlier record, not whatever was last edited.
 */
export function buildExerciseRecords(
  completions: RecordCompletion[],
  planStart: string | null,
  overrides: Map<string, number> = new Map(),
): ExerciseRecord[] {
  const ordered = [...completions].sort((a, b) => {
    const da = recordDateKey(a, planStart);
    const db = recordDateKey(b, planStart);
    return da.localeCompare(db) || String(a.updated_at || "").localeCompare(String(b.updated_at || ""));
  });

  const prMap = new Map<string, ExerciseRecord>();

  for (const c of ordered) {
    const lw = c.logged_weights;
    if (!lw || typeof lw !== "object") continue;
    const date = recordDateKey(c, planStart);

    for (const [ex, w] of Object.entries(lw)) {
      if (!ex.startsWith("__")) {
        if (typeof w !== "number" || w <= 0 || !isPlausibleSet(w, 0)) continue;
        const name = normalizeExerciseName(ex.replace(/( —)+$/, ""));
        const existing = prMap.get(name);
        if (!existing || w > existing.weight) {
          prMap.set(name, {
            exercise: name,
            weight: w,
            date,
            week: c.week,
            previousBest: existing?.weight ?? null,
          });
        }
        continue;
      }
      if (!ex.startsWith("__setdata__")) continue;
      const rawName = ex.replace("__setdata__", "");
      const exerciseName = normalizeExerciseName(rawName.replace(/( —)+$/, ""));
      const best = bestSet(lw, rawName);
      if (!best) continue;
      const existing = prMap.get(exerciseName);
      const better = !existing || best.load > existing.weight;
      if (better) {
        prMap.set(exerciseName, {
          exercise: exerciseName,
          weight: best.load,
          reps: best.reps || undefined,
          date,
          week: c.week,
          previousBest: existing?.weight ?? null,
          signed: best.signed || undefined,
        });
      }
    }
  }

  const result: ExerciseRecord[] = [];
  for (const rec of prMap.values()) {
    const override = overrides.get(rec.exercise);
    const finalWeight = override !== undefined && override > rec.weight ? override : rec.weight;
    result.push({ ...rec, weight: finalWeight, reps: finalWeight === rec.weight ? rec.reps : undefined });
  }
  for (const [exercise, weight] of overrides) {
    if (!prMap.has(exercise)) {
      result.push({ exercise, weight, date: todayLocalDateKey(), week: 0, previousBest: null });
    }
  }
  return result;
}

