/**
 * Passammanfattning: alla siffror och jämförelser räknas här i koden (senaste liknande pass och
 * snittet de senaste 4 veckorna). AI:n får bara formulera en kommentar och ett tips utifrån dem.
 */
import type { HistorySession } from "@/lib/workoutHistory";
import { stripSetRepSuffix } from "@/lib/exerciseNormalization";
import { sportKind } from "@/lib/pulseAnalysis";
import type { PlanSession, SessionKind, SummaryFacts } from "../../../supabase/functions/_shared/aiCoachCore";
import { LIMITS } from "../../../supabase/functions/_shared/aiCoachCore";
import { cardioPoint, type CardioPoint } from "./historyContext";
import { addDaysKey } from "./planRows";

const num = (v: unknown): number => {
  const n = parseFloat(String(v ?? "").replace(",", "."));
  return Number.isFinite(n) ? n : 0;
};
/** Svensk decimal, högst en decimal ("62,5", "80"). */
export const fmt = (n: number) => String(Math.round(n * 10) / 10).replace(".", ",");
const pct = (now: number, prev: number) => Math.round(((now - prev) / prev) * 100);
export const exKey = (name: string) => stripSetRepSuffix(name.replace(/\s*—.*$/, "")).toLowerCase().replace(/\s+/g, " ").trim();
const clip = (s: string) => (s.length > LIMITS.maxSummaryLineChars ? s.slice(0, LIMITS.maxSummaryLineChars - 1) + "…" : s);

export interface ExStats { topKg: number; repsAtTop: number; totalReps: number; volume: number; sets: number }

export function exerciseStats(sets: Array<{ kg: string; reps: string; warmup?: boolean }>): ExStats | null {
  let topKg = 0, repsAtTop = 0, totalReps = 0, volume = 0, count = 0;
  for (const s of sets) {
    if (s.warmup) continue;
    const kg = num(s.kg), reps = Math.round(num(s.reps));
    if (!(reps > 0)) continue;
    count++;
    totalReps += reps;
    if (kg > 0) volume += kg * reps;
    if (kg > topKg || (kg === topKg && reps > repsAtTop)) { topKg = kg; repsAtTop = reps; }
  }
  return count ? { topKg, repsAtTop, totalReps, volume: Math.round(volume), sets: count } : null;
}

const statsFor = (s: HistorySession, key: string): ExStats | null => {
  const e = s.exercises.find((x) => exKey(x.name) === key);
  return e ? exerciseStats(e.sets) : null;
};

const topText = (s: ExStats) => (s.topKg > 0 ? `${fmt(s.topKg)} kg × ${s.repsAtTop}` : `${s.totalReps} reps`);

export type CardioKind = "run" | "bike" | string;
const cardioKind = (c: CardioPoint, sessionName: string): CardioKind =>
  sportKind(c.sport) ?? sportKind(sessionName) ?? c.sport.toLowerCase().trim();

const paceText = (c: { distanceKm: number; minutes: number }, kind: CardioKind): string | null => {
  if (!(c.distanceKm > 0) || !(c.minutes > 0)) return null;
  if (kind === "bike") return `${fmt(c.distanceKm / (c.minutes / 60))} km/h`;
  const p = c.minutes / c.distanceKm;
  let m = Math.floor(p), sec = Math.round((p - m) * 60);
  if (sec === 60) { m += 1; sec = 0; }
  return `${m}:${String(sec).padStart(2, "0")} min/km`;
};

const cardioText = (c: { distanceKm: number; minutes: number; avgHr: number | null; avgW: number | null }, kind: CardioKind): string => {
  const parts: string[] = [];
  if (c.distanceKm > 0) parts.push(`${fmt(c.distanceKm)} km`);
  if (c.minutes > 0) parts.push(`${Math.round(c.minutes)} min`);
  const pace = paceText(c, kind);
  if (pace) parts.push(pace);
  if (c.avgHr) parts.push(`snittpuls ${c.avgHr}`);
  if (c.avgW) parts.push(`${c.avgW} W`);
  return parts.join(", ");
};

const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);

export interface SummaryInput {
  current: HistorySession;
  /** Tidigare pass (det aktuella passet tas bort automatiskt om det finns med). */
  history: HistorySession[];
  /** Passet i AI-planen om det kom därifrån. */
  planSession?: PlanSession | null;
}

export function buildSummaryFacts({ current, history, planSession }: SummaryInput): SummaryFacts {
  const curDate = current.date || "9999-12-31";
  const since = addDaysKey(curDate, -28);
  const sameAsCurrent = (s: HistorySession) =>
    s.id === current.id || (s.week === current.week && s.day === current.day && s.date === current.date);
  const earlier = history
    .filter((s) => !sameAsCurrent(s) && (s.date ?? "") <= curDate)
    .sort((a, b) => (b.date || "").localeCompare(a.date || ""));
  const last4w = earlier.filter((s) => (s.date ?? "") >= since);

  const lines: string[] = [];
  const highlights: string[] = [];
  let tipHint: string | null = null;

  // ---------- Styrka ----------
  const curEx = current.exercises
    .map((e) => ({ name: e.name.replace(/\s*—.*$/, "").trim(), key: exKey(e.name), stats: exerciseStats(e.sets) }))
    .filter((e): e is { name: string; key: string; stats: ExStats } => !!e.stats);
  const hasStrength = curEx.length > 0;
  if (hasStrength) {
    const totalVol = curEx.reduce((a, e) => a + e.stats.volume, 0);
    const totalSets = curEx.reduce((a, e) => a + e.stats.sets, 0);
    const keys = new Set(curEx.map((e) => e.key));
    const similar = earlier.find((s) => {
      const k = s.exercises.filter((x) => keys.has(exKey(x.name)) && exerciseStats(x.sets)).length;
      return k > 0 && k >= Math.ceil(keys.size / 2);
    });
    const vol4 = last4w.filter((s) => s.volume > 0).map((s) => s.volume);
    let total = `Totalt: ${totalSets} set, volym ${Math.round(totalVol)} kg`;
    if (similar && similar.volume > 0) total += ` · förra liknande passet ${Math.round(similar.volume)} kg (${similar.date})`;
    if (vol4.length) total += ` · snitt 4 veckor ${Math.round(avg(vol4))} kg (${vol4.length} pass)`;
    lines.push(total);
    if (similar && similar.volume > 0 && totalVol > similar.volume * 1.05) highlights.push(`Total volym upp ${pct(totalVol, similar.volume)} % mot förra liknande passet`);

    for (const e of curEx.slice(0, 6)) {
      const prevSession = earlier.find((s) => statsFor(s, e.key));
      const prev = prevSession ? statsFor(prevSession, e.key) : null;
      const in4 = last4w.map((s) => statsFor(s, e.key)).filter((x): x is ExStats => !!x);
      const allTop = Math.max(0, ...earlier.map((s) => statsFor(s, e.key)?.topKg ?? 0));
      let line = `${e.name}: ${e.stats.sets} set, topp ${topText(e.stats)}${e.stats.volume ? `, volym ${e.stats.volume} kg` : ""}`;
      if (prev) line += ` · förra gången ${topText(prev)}${prev.volume ? `, ${prev.volume} kg` : ""}`;
      if (in4.length) {
        const t = avg(in4.map((x) => x.topKg));
        line += ` · snitt 4 veckor ${t > 0 ? `topp ${fmt(t)} kg, ` : ""}${Math.round(avg(in4.map((x) => x.volume)))} kg (${in4.length} pass)`;
      }
      if (!prev) line += " · första gången i historiken";
      lines.push(clip(line));
      if (e.stats.topKg > 0 && allTop > 0 && e.stats.topKg > allTop) highlights.push(`Nytt PR i ${e.name}: ${fmt(e.stats.topKg)} kg`);
      else if (prev && prev.topKg > 0 && e.stats.topKg === prev.topKg && e.stats.repsAtTop > prev.repsAtTop) highlights.push(`Fler reps på ${fmt(e.stats.topKg)} kg i ${e.name} än förra gången`);
      else if (prev && prev.volume > 0 && e.stats.volume > prev.volume * 1.05) highlights.push(`${pct(e.stats.volume, prev.volume)} % mer volym i ${e.name}`);
    }
  }

  // ---------- Kondition ----------
  const cp = cardioPoint(current);
  const hasCardio = !!cp;
  if (cp) {
    const kind = cardioKind(cp, current.name);
    const same = earlier
      .map((s) => ({ s, c: cardioPoint(s) }))
      .filter((x): x is { s: HistorySession; c: CardioPoint } => !!x.c && cardioKind(x.c, x.s.name) === kind);
    const prev = same[0]?.c ?? null;
    const in4 = same.filter((x) => x.c.date >= since).map((x) => x.c);
    const label = kind === "run" ? "Löpning" : kind === "bike" ? "Cykling" : cp.sport;
    let line = `${label}: ${cardioText(cp, kind)}`;
    if (prev) line += ` · förra gången ${cardioText(prev, kind)} (${prev.date})`;
    if (in4.length) {
      const hrs = in4.map((c) => c.avgHr).filter((x): x is number => !!x);
      const ws = in4.map((c) => c.avgW).filter((x): x is number => !!x);
      const mean = {
        distanceKm: avg(in4.map((c) => c.distanceKm)),
        minutes: avg(in4.map((c) => c.minutes)),
        avgHr: hrs.length ? Math.round(avg(hrs)) : null,
        avgW: ws.length ? Math.round(avg(ws)) : null,
      };
      line += ` · snitt 4 veckor ${cardioText(mean, kind)} (${in4.length} pass)`;
      if (cp.distanceKm > 0 && cp.distanceKm > Math.max(...in4.map((c) => c.distanceKm))) highlights.push(`Längsta ${kind === "run" ? "löppasset" : kind === "bike" ? "cykelpasset" : `${label.toLowerCase()}-passet`} på 4 veckor: ${fmt(cp.distanceKm)} km`);
    }
    if (!prev) line += " · första passet av den här sorten i historiken";
    lines.push(clip(line));
    if (prev && cp.distanceKm > 0 && prev.distanceKm > 0 && cp.minutes > 0 && prev.minutes > 0) {
      const nowPace = cp.minutes / cp.distanceKm, prevPace = prev.minutes / prev.distanceKm;
      if (nowPace < prevPace * 0.98) highlights.push(`Snabbare än förra gången: ${paceText(cp, kind)} mot ${paceText(prev, kind)}`);
      else if (cp.avgHr && prev.avgHr && cp.avgHr < prev.avgHr && nowPace <= prevPace * 1.01) highlights.push(`Lägre puls i samma tempo: ${cp.avgHr} mot ${prev.avgHr}`);
    }
    if (cp.avgW && prev?.avgW && cp.avgW > prev.avgW) highlights.push(`Högre snittwatt: ${cp.avgW} W mot ${prev.avgW} W`);
  }

  // ---------- Mot AI-planen ----------
  const planLines: string[] = [];
  let allPlannedHit = false;
  let firstLoaded: string | null = null;
  if (planSession) {
    let doneCount = 0, hitCount = 0, loadedCount = 0;
    for (const pe of planSession.exercises) {
      const key = exKey(pe.name);
      if (pe.cardio) {
        if (cp) { doneCount++; planLines.push(clip(`${pe.name}: planerat ${pe.cardio} → gjort ${cardioText(cp, cardioKind(cp, current.name))}`)); }
        else planLines.push(`${pe.name}: planerat ${pe.cardio} → inte loggat`);
        continue;
      }
      const done = curEx.find((e) => e.key === key);
      const planText = `${pe.sets}×${pe.reps}${pe.load_kg ? ` @ ${fmt(pe.load_kg)} kg` : ""}`;
      if (!done) { planLines.push(`${pe.name}: planerat ${planText} → inte loggat`); continue; }
      doneCount++;
      planLines.push(clip(`${pe.name}: planerat ${planText} → gjort ${done.stats.sets} set, topp ${topText(done.stats)}`));
      const target = parseInt(pe.reps, 10);
      if (pe.load_kg) {
        loadedCount++;
        firstLoaded = firstLoaded ?? pe.name;
        const sets = current.exercises.find((x) => exKey(x.name) === key)?.sets ?? [];
        const hit = sets.filter((s) => !(s as { warmup?: boolean }).warmup && num(s.kg) >= pe.load_kg! * 0.975 && (!Number.isFinite(target) || Math.round(num(s.reps)) >= target)).length;
        if (hit >= pe.sets) hitCount++;
      }
    }
    planLines.unshift(`Du gjorde ${doneCount} av ${planSession.exercises.length} planerade övningar i «${planSession.name}»`);
    allPlannedHit = loadedCount > 0 && hitCount === loadedCount && doneCount === planSession.exercises.length;
  }

  if (allPlannedHit && firstLoaded) tipHint = `Alla planerade set klara – nästa gång kan du prova 2,5 kg mer i ${firstLoaded} om det kändes kontrollerat.`;
  else if (hasStrength) {
    const best = curEx[0];
    tipHint = `Nästa pass: sikta på en repetition till per set i ${best.name} innan du höjer vikten.`;
  } else if (hasCardio) {
    tipHint = "Nästa pass: håll de lugna passen riktigt lugna så orkar du mer när det ska gå fort.";
  }

  const kind: SessionKind = hasStrength && hasCardio ? "blandat" : hasCardio ? "kondition" : "styrka";
  return {
    kind,
    title: (current.name || "Pass").slice(0, 100),
    lines: lines.slice(0, LIMITS.maxSummaryLines),
    highlights: highlights.slice(0, 5),
    plan_lines: planLines.slice(0, 15),
    tip_hint: tipHint,
  };
}
