/**
 * AI-plan → rader i workout_plans. Ren logik: samma indata ger alltid samma rader, så att
 * förhandsvisning, sparning och veckojustering placerar passen på exakt samma dagar.
 *
 * Datum följer appens regel (getPlanDayDateValue): vecka 1 är kalenderveckan (mån–sön) som
 * innehåller plan_start_date, och vecka w ligger (w − 1) veckor senare.
 */
import { WEEKDAYS, type AiPlan, type PlanExercise, type PlanWeek, type Weekday } from "../../../supabase/functions/_shared/aiCoachCore";

export interface AiPlanRow {
  week: number;
  day: Weekday;
  /** Passets plats i AI-planens vecka (1..n), eller null för vilodagar. */
  slot: number | null;
  session_name: string;
  details: string;
  tempo: string;
}

const pad = (n: number) => String(n).padStart(2, "0");
export const dateKeyUtc = (d: Date) => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
export const parseKeyUtc = (key: string): Date => {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d));
};
/** Måndag = 0 … söndag = 6. */
export const weekdayIndex = (key: string) => (parseKeyUtc(key).getUTCDay() + 6) % 7;
export const addDaysKey = (key: string, days: number) => dateKeyUtc(new Date(parseKeyUtc(key).getTime() + days * 86400000));
export const mondayOf = (key: string) => addDaysKey(key, -weekdayIndex(key));

export const orderedWeekdays = (days: readonly string[]): Weekday[] => WEEKDAYS.filter((d) => days.includes(d));

/**
 * Startdatum för en ny plan. I dag om minst en vald veckodag finns kvar den här veckan,
 * annars nästa måndag – så att vecka 1 aldrig blir helt tom.
 */
export function planStartDate(todayKey: string, weekdays: readonly string[]): string {
  const today = weekdayIndex(todayKey);
  const remaining = orderedWeekdays(weekdays).filter((d) => WEEKDAYS.indexOf(d) >= today);
  return remaining.length ? todayKey : addDaysKey(mondayOf(todayKey), 7);
}

/** Planvecka (1-baserad) för ett datum, enligt samma regel som appens kalender. */
export function planWeekFor(startKey: string, dateKey: string): number {
  const diff = (parseKeyUtc(mondayOf(dateKey)).getTime() - parseKeyUtc(mondayOf(startKey)).getTime()) / 86400000;
  return Math.floor(diff / 7) + 1;
}

/** Datum (YYYY-MM-DD) för en planrad. */
export const rowDateKey = (startKey: string, week: number, day: Weekday) =>
  addDaysKey(mondayOf(startKey), (week - 1) * 7 + WEEKDAYS.indexOf(day));

const fmtKg = (kg: number) => String(Math.round(kg * 100) / 100);

/** En övningsrad i appens kanoniska format ("Bänkpress — 4×8 @ 60 kg", "Löpning — 30 min lugnt"). */
export function exerciseLine(e: PlanExercise): string {
  if (e.cardio) return `${e.name} — ${e.cardio}`;
  const reps = e.reps.trim();
  const base = reps ? `${e.name} — ${e.sets}×${reps}` : `${e.name} — ${e.sets} set`;
  return e.load_kg ? `${base} @ ${fmtKg(e.load_kg)} kg` : base;
}

const weekTempo = (w: PlanWeek): string =>
  w.type === "avlastning" ? "Avlastningsvecka – lättare" : w.type === "test" ? "Testvecka" : "";

/**
 * Lägger varje veckas pass på användarens valda veckodagar i ordning (pass 1 på första dagen …).
 * Vecka 1 börjar på startdatum: dagar före start skapas inte, och får inte alla pass plats
 * hoppas de sista passen i vecka 1 över. Övriga dagar blir vilodagar.
 */
export function aiPlanToRows(plan: AiPlan, weekdays: readonly string[], startKey: string): AiPlanRow[] {
  const days = orderedWeekdays(weekdays);
  const startIdx = weekdayIndex(startKey);
  const rows: AiPlanRow[] = [];
  for (const w of plan.weeks) {
    const available = w.week === 1 ? days.filter((d) => WEEKDAYS.indexOf(d) >= startIdx) : days;
    const sessions = [...w.sessions].sort((a, b) => a.slot - b.slot);
    const byDay = new Map<Weekday, (typeof sessions)[number]>();
    available.forEach((d, i) => { if (sessions[i]) byDay.set(d, sessions[i]); });
    for (let i = 0; i < 7; i++) {
      const day = WEEKDAYS[i];
      if (w.week === 1 && i < startIdx) continue;
      const s = byDay.get(day);
      if (s) {
        rows.push({ week: w.week, day, slot: s.slot, session_name: s.name, details: s.exercises.map(exerciseLine).join("\n"), tempo: weekTempo(w) });
      } else {
        rows.push({ week: w.week, day, slot: null, session_name: "Vila", details: "", tempo: "" });
      }
    }
  }
  return rows;
}
