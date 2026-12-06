import { isPlausibleSet, parseNum, formatDecimal } from "@/lib/inputValidation";
import { normalizeExerciseName } from "@/lib/exerciseNormalization";
import { checkedSetsFor } from "@/lib/checkedSets";

export type PrEntry = {
  best: number;
  secondBest: number;
  /**
   * True for bodyweight exercises logged with assistance (negative weight or
   * "sub" mode). Values are then a signed load relative to bodyweight:
   * −20 = 20 kg assistance, 0 = bodyweight, +10 = 10 kg extra. Higher is
   * always better, so less assistance counts as progress.
   */
  signed?: boolean;
};
export type PrIndex = Map<string, PrEntry>;
export type BwMode = "add" | "sub";

type AnyCompletion = { logged_weights?: unknown } | null | undefined;

const cleanExerciseKey = (name: string) => normalizeExerciseName(String(name).replace(/( —)+$/, "").trim());

/** Assisted pull-ups/dips etc. are always logged as assistance (same rule as WorkoutView). */
export const isAssistedName = (name: string) =>
  /assisterad|assisted/i.test(name) && /pull\s*-?\s*ups?|pullups?|chins?|dips/i.test(name);

/** Per-set add/sub mode for weighted bodyweight exercises, falling back to the exercise-level key. */
export function bwModeFor(lw: Record<string, unknown> | null | undefined, name: string, setIndex: number): BwMode | null {
  if (!lw) return null;
  const v = lw[`__bw_mode__${name}__${setIndex}`] ?? lw[`__bw_mode__${name}`];
  return v === "sub" || v === "add" ? v : null;
}

/** True when any set of the exercise in this session was logged as assistance. */
export function hasAssistedSets(lw: Record<string, unknown> | null | undefined, name: string): boolean {
  if (isAssistedName(name)) return true;
  if (!lw) return false;
  const prefix = `__bw_mode__${name}`;
  for (const [k, v] of Object.entries(lw)) {
    if (v === "sub" && (k === prefix || k.startsWith(`${prefix}__`))) return true;
  }
  return false;
}

/**
 * Signed load relative to bodyweight. Negative = assistance.
 * A negative kg is already signed; a positive kg in "sub" mode (or on an
 * assisted exercise) is assistance and becomes negative.
 */
export function signedBwLoad(kg: number, mode: BwMode | null | undefined, exerciseName = ""): number {
  if (!isFinite(kg)) return NaN;
  if (kg < 0) return kg;
  if (mode === "sub" || isAssistedName(exerciseName)) return kg === 0 ? 0 : -kg;
  return kg;
}


/** Visning av vikt eller assistans: "80 kg", "BW" eller "20 kg hjälp". */
export function formatLoadLabel(kg: number, reps?: number): string {
  const load = !Number.isFinite(kg) || kg === 0
    ? "BW"
    : kg < 0
      ? `${formatDecimal(-kg)} kg hjälp`
      : `${formatDecimal(kg)} kg`;
  return reps && reps > 0 ? `${load} × ${reps}` : load;
}

/**
 * Build an index of the best and second-best logged weight per exercise
 * across all of the user's workout completions.
 *
 * A set qualifies as a PR when its weight equals `best` and is strictly
 * greater than every other logged weight for that exercise.
 *
 * Assisted exercises (negative kg or "sub" mode) use the signed load, so
 * 10 kg assistance beats 20 kg assistance, and more assistance is never a PR.
 */
export function buildPrIndex(completions: AnyCompletion[]): PrIndex {
  type Raw = { kg: number; mode: BwMode | null; name: string; hasKg: boolean };
  const rawByExercise = new Map<string, Raw[]>();
  const signedExercises = new Set<string>();

  const push = (name: string, kgStr: unknown, mode: BwMode | null) => {
    const display = String(name).replace(/( —)+$/, "").trim();
    const norm = cleanExerciseKey(name);
    if (!norm) return;
    const hasKg = kgStr !== undefined && kgStr !== null && String(kgStr).trim() !== "";
    const kg = hasKg ? parseNum(kgStr as string) : 0;
    if (!isFinite(kg)) return;
    if (kg < 0 || mode === "sub" || isAssistedName(display)) signedExercises.add(norm);
    const arr = rawByExercise.get(norm);
    const row: Raw = { kg, mode, name: display, hasKg };
    if (arr) arr.push(row);
    else rawByExercise.set(norm, [row]);
  };

  for (const c of completions) {
    const lw = (c as any)?.logged_weights;
    if (!lw || typeof lw !== "object") continue;
    for (const [key, value] of Object.entries(lw as Record<string, unknown>)) {
      if (key.startsWith("__setdata__")) {
        const name = key.substring("__setdata__".length);
        for (const s of checkedSetsFor(lw as Record<string, any>, name, { withIndex: true })) {
          push(name, s.kg, bwModeFor(lw as Record<string, unknown>, name, s.index ?? 0));
        }
        continue;
      }
      if (key.startsWith("__")) continue;
      // Legacy format: exerciseName -> weight
      if (typeof value === "number" && isPlausibleSet(value, 0)) push(key, value, null);
    }
  }

  const index: PrIndex = new Map();
  for (const [norm, rows] of rawByExercise) {
    const signed = signedExercises.has(norm);
    const list: number[] = [];
    for (const r of rows) {
      if (signed) {
        // Bodyweight-only sets (empty kg) count as 0 = no assistance.
        list.push(signedBwLoad(r.kg, r.mode, r.name));
      } else if (r.hasKg && r.kg > 0) {
        list.push(r.kg);
      }
    }
    if (!list.length) continue;
    let best = -Infinity;
    let secondBest = -Infinity;
    for (const w of list) {
      if (w > best) {
        secondBest = best;
        best = w;
      } else if (w > secondBest && w < best) {
        secondBest = w;
      } else if (w === best) {
        secondBest = best;
      }
    }
    index.set(norm, signed
      ? { best, secondBest, signed: true }
      : { best: best === -Infinity ? 0 : best, secondBest: secondBest === -Infinity ? 0 : secondBest });
  }
  return index;
}

/**
 * True when this weight is a new all-time best for the exercise.
 * Pass the set's add/sub `mode` for weighted bodyweight exercises.
 */
export function isPrWeight(
  index: PrIndex,
  exerciseName: string,
  kg: number | string | undefined | null,
  mode?: BwMode | null,
): boolean {
  if (kg === undefined || kg === null || String(kg).trim() === "") return false;
  const raw = typeof kg === "number" ? kg : parseNum(kg);
  if (!isFinite(raw)) return false;
  const entry = index.get(cleanExerciseKey(exerciseName));
  if (!entry) return false;
  if (entry.signed) {
    const w = signedBwLoad(raw, mode ?? null, String(exerciseName));
    return w >= entry.best && w > entry.secondBest;
  }
  if (raw <= 0) return false;
  return raw >= entry.best && raw > entry.secondBest;
}

/** Bekräftelsetext när en set-vikt är mer än dubbelt användarens nuvarande rekord. */
export function prDoubleWarning(index: PrIndex, exerciseName: string, kg: number): string | null {
  const entry = index.get(cleanExerciseKey(exerciseName));
  if (!entry || entry.signed || !(entry.best > 0) || !(kg > entry.best * 2)) return null;
  const best = String(Math.round(entry.best * 100) / 100).replace(".", ",");
  return `Det här är mer än dubbelt ditt rekord (${best} kg). Stämmer det?`;
}
