import type { AiPlan, PlanExercise, PlanSession, PlanWeek } from "../../supabase/functions/_shared/aiCoachCore";
import type { HistorySession } from "@/lib/workoutHistory";

export const ex = (name: string, sets = 3, reps = "8", load_kg: number | null = 60, cardio: string | null = null): PlanExercise =>
  ({ name, sets, reps, load_kg, cardio, reason: "Bygger grundstyrka." });

export const session = (slot: number, exercises: PlanExercise[], name = `Pass ${slot}`): PlanSession =>
  ({ slot, name, kind: "styrka", duration_min: 60, reason: "Bra start på veckan.", exercises });

export const week = (n: number, sessions: PlanSession[], type: PlanWeek["type"] = "normal"): PlanWeek =>
  ({ week: n, type, focus: `Fokus ${n}`, sessions });

export function makePlan(weeks = 4, perWeek = 3): AiPlan {
  return {
    title: "Starkare på 4 veckor",
    summary: "Fyra veckor med progression och en avlastningsvecka.",
    weeks: Array.from({ length: weeks }, (_, i) =>
      week(i + 1, Array.from({ length: perWeek }, (_, s) => session(s + 1, [ex("Knäböj"), ex("Bänkpress", 3, "8", 50)])), i === weeks - 1 && weeks >= 4 ? "avlastning" : i === weeks - 2 && weeks >= 6 ? "test" : "normal"),
    ),
  };
}

export function hist(opts: {
  id: string;
  date: string;
  name?: string;
  week?: number;
  day?: string;
  exercises?: Array<{ name: string; sets: Array<[number, number]> }>;
  cardio?: { name: string; time: number; dist: number; pulse?: number; watt?: number };
}): HistorySession {
  const exercises = (opts.exercises ?? []).map((e) => ({ name: e.name, sets: e.sets.map(([kg, reps]) => ({ kg: String(kg), reps: String(reps) })), info: null }));
  const lw: Record<string, unknown> = {};
  if (opts.cardio) lw[`__cond__${opts.cardio.name}`] = JSON.stringify({ time: String(opts.cardio.time), dist: String(opts.cardio.dist), pulse: opts.cardio.pulse });
  if (opts.cardio?.watt) lw.__hc_meta__ = JSON.stringify({ avgW: opts.cardio.watt });
  let volume = 0, setCount = 0;
  for (const e of exercises) for (const s of e.sets) { setCount++; volume += Number(s.kg) * Number(s.reps); }
  return {
    id: opts.id,
    source: { kind: "active", planIds: [] },
    week: opts.week ?? 0,
    day: opts.day ?? opts.date,
    date: opts.date,
    name: opts.name ?? (opts.cardio ? opts.cardio.name : "Styrka"),
    details: "",
    completion: { done: true, logged_weights: lw },
    exercises,
    setCount,
    volume,
    distanceKm: opts.cardio ? opts.cardio.dist : null,
    tempo: null,
    pulse: opts.cardio?.pulse ?? null,
  };
}
