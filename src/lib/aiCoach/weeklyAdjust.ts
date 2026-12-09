/**
 * Veckojustering av AI-planen utifrån det som faktiskt loggades förra veckan.
 * Ren, deterministisk logik (inga AI-anrop), så att samma vecka alltid ger samma ändringar.
 *
 * Regler:
 *  - Under hälften av passen gjorda → ett set mindre per övning (minst 2) i nästa vecka.
 *  - Alla planerade set klarade på planerad vikt (och RPE ≤ 8,5 om angivet) → vikten höjs ca 2,5 %
 *    (minst 2,5 kg, avrundat till 2,5 kg) i alla kommande veckor.
 *  - Under 60 % av seten inom 2 reps från målet på planerad vikt, eller RPE ≥ 9,5 → vikten sänks ca 5 %
 *    i alla kommande veckor.
 *  - Annars oförändrat.
 */
import type { AiPlan, PlanSession } from "../../../supabase/functions/_shared/aiCoachCore";
import { exKey, fmt } from "./sessionSummary";

export interface LoggedSet { kg: number; reps: number; rpe: number | null }
export interface LoggedSession {
  slot: number;
  done: boolean;
  /** Övningsnyckel (exKey) → loggade arbetsset. */
  exercises: Record<string, LoggedSet[]>;
}

export interface AdjustmentResult {
  plan: AiPlan;
  changes: string[];
}

const round25 = (kg: number) => Math.round(kg / 2.5) * 2.5;

export function adjustPlanForWeek(plan: AiPlan, completedWeek: number, logged: LoggedSession[]): AdjustmentResult {
  const week = plan.weeks.find((w) => w.week === completedWeek);
  const hasFuture = plan.weeks.some((w) => w.week > completedWeek);
  if (!week || !hasFuture) return { plan, changes: [] };
  const next: AiPlan = JSON.parse(JSON.stringify(plan));
  const changes: string[] = [];

  const scheduled = logged.length;
  const done = logged.filter((l) => l.done).length;

  // 1) Följsamhet: för få pass → lite mindre volym nästa vecka.
  if (scheduled > 0 && done / scheduled < 0.5) {
    const nw = next.weeks.find((w) => w.week === completedWeek + 1);
    let reduced = false;
    for (const s of nw?.sessions ?? []) for (const e of s.exercises) {
      if (!e.cardio && e.sets >= 3) { e.sets -= 1; reduced = true; }
    }
    changes.push(
      reduced
        ? `Förra veckan blev det ${done} av ${scheduled} pass. Vecka ${completedWeek + 1} får ett set mindre per övning så att det blir lättare att komma igång igen.`
        : `Förra veckan blev det ${done} av ${scheduled} pass. Planen ligger kvar – varje pass du hinner med räknas!`,
    );
  }

  // 2) Vikter: jämför loggade set mot planen för varje gjort pass.
  const factors = new Map<string, { factor: number; from: number; to: number; name: string; up: boolean }>();
  const sessionsBySlot = new Map<number, PlanSession>(week.sessions.map((s) => [s.slot, s]));
  for (const l of logged) {
    if (!l.done) continue;
    const ps = sessionsBySlot.get(l.slot);
    if (!ps) continue;
    for (const pe of ps.exercises) {
      if (pe.cardio || !pe.load_kg) continue;
      const key = exKey(pe.name);
      if (factors.has(key)) continue;
      const sets = (l.exercises[key] ?? []).filter((s) => s.reps > 0);
      if (!sets.length) continue;
      const target = parseInt(pe.reps, 10);
      const atLoad = sets.filter((s) => s.kg >= pe.load_kg! * 0.975);
      const hit = atLoad.filter((s) => !Number.isFinite(target) || s.reps >= target).length;
      // "Nära": högst 2 reps från målet på planerad vikt. Att tappa ett par reps i sista seten är normalt.
      const near = atLoad.filter((s) => !Number.isFinite(target) || s.reps >= target - 2).length;
      const rpes = sets.map((s) => s.rpe).filter((r): r is number => r !== null && r >= 5 && r <= 10);
      const avgRpe = rpes.length ? rpes.reduce((a, b) => a + b, 0) / rpes.length : null;
      const from = pe.load_kg;
      if (hit >= pe.sets && (avgRpe === null || avgRpe <= 8.5)) {
        const loggedTop = Math.max(...sets.map((s) => s.kg));
        let to = round25(Math.max(from * 1.025, from + 2.5));
        // Lyfte användaren tydligt tyngre med alla reps? Följ efter, men max 10 % åt gången.
        if (loggedTop > to) to = Math.min(round25(loggedTop), round25(from * 1.1));
        if (to > from) factors.set(key, { factor: to / from, from, to, name: pe.name, up: true });
      } else if (near < pe.sets * 0.6 || (avgRpe !== null && avgRpe >= 9.5)) {
        const to = Math.max(0, round25(from * 0.95));
        if (to < from && to > 0) factors.set(key, { factor: to / from, from, to, name: pe.name, up: false });
      }
    }
  }
  for (const [key, f] of factors) {
    for (const w of next.weeks) {
      if (w.week <= completedWeek) continue;
      for (const s of w.sessions) for (const e of s.exercises) {
        if (!e.cardio && e.load_kg && exKey(e.name) === key) e.load_kg = Math.max(2.5, round25(e.load_kg * f.factor));
      }
    }
    changes.push(
      f.up
        ? `${f.name}: alla set klara – vikten höjs från ${fmt(f.from)} till ${fmt(f.to)} kg framåt. Starkt!`
        : `${f.name}: tungt förra veckan – vikten sänks från ${fmt(f.from)} till ${fmt(f.to)} kg så att du får till alla reps.`,
    );
  }
  return { plan: changes.length ? next : plan, changes };
}

/** Rader i workout_plans som ska uppdateras: bara framtida dagar där innehållet faktiskt ändrats. */
export function changedFutureRows<T extends { week: number; day: string; details: string; session_name: string }>(
  oldRows: T[],
  newRows: T[],
  isFuture: (row: T) => boolean,
): Array<{ old: T; next: T }> {
  const byKey = new Map(oldRows.map((r) => [`${r.week}|${r.day}`, r]));
  const out: Array<{ old: T; next: T }> = [];
  for (const n of newRows) {
    const o = byKey.get(`${n.week}|${n.day}`);
    if (!o || !isFuture(n)) continue;
    if (o.details !== n.details || o.session_name !== n.session_name) out.push({ old: o, next: n });
  }
  return out;
}

/** Vilken vecka som ska justeras nu, eller null. Bara den senast avslutade veckan, en gång. */
export function weekToAdjust(currentWeek: number, lastAdjustedWeek: number, totalWeeks: number): number | null {
  const w = currentWeek - 1;
  if (w < 1 || w <= lastAdjustedWeek || w >= totalWeeks) return null;
  return w;
}
