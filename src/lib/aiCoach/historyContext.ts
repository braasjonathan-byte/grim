/**
 * Kort textsammanfattning av användarens historik (pass, rekord/e1RM, Health Connect-kondition)
 * som AI-tränaren får som underlag för startvikter och volym. Bara uppmätta värden, inga tolkningar.
 */
import type { HistorySession } from "@/lib/workoutHistory";
import { e1rm } from "@/lib/progression";
import { LIMITS } from "../../../supabase/functions/_shared/aiCoachCore";
import { addDaysKey } from "./planRows";

const num = (v: unknown): number => {
  const n = parseFloat(String(v ?? "").replace(",", "."));
  return Number.isFinite(n) ? n : 0;
};
const r1 = (n: number) => String(Math.round(n * 10) / 10).replace(".", ",");

export interface CardioPoint {
  date: string;
  sport: string;
  distanceKm: number;
  minutes: number;
  avgHr: number | null;
  avgW: number | null;
}

/** Konditionsdata per pass (konditionsrader och Health Connect-metadata). */
export function cardioPoint(s: HistorySession): CardioPoint | null {
  if (!s.date) return null;
  const lw = (s.completion?.logged_weights && typeof s.completion.logged_weights === "object") ? s.completion.logged_weights as Record<string, unknown> : {};
  let best: { name: string; data: Record<string, unknown> } | null = null;
  for (const [k, v] of Object.entries(lw)) {
    if (!k.startsWith("__cond__")) continue;
    let data: unknown = v;
    try { data = typeof v === "string" ? JSON.parse(v) : v; } catch { continue; }
    if (!data || typeof data !== "object") continue;
    const d = data as Record<string, unknown>;
    if (!best || num(d.time) > num(best.data.time)) best = { name: k.slice(8), data: d };
  }
  let meta: Record<string, unknown> = {};
  try {
    const raw = lw["__hc_meta__"];
    const m = typeof raw === "string" ? JSON.parse(raw) : raw;
    if (m && typeof m === "object") meta = m as Record<string, unknown>;
  } catch { /* trasig metadata */ }
  const distanceKm = best ? num(best.data.dist) : Number(s.distanceKm) || 0;
  const minutes = best ? num(best.data.time) : 0;
  if (!(distanceKm > 0) && !(minutes > 0)) return null;
  const hr = best ? num(best.data.pulse) : 0;
  const avgW = num(meta.avgW) || (best ? num(best.data.watt) : 0);
  return {
    date: s.date,
    sport: best?.name || s.name,
    distanceKm,
    minutes,
    avgHr: hr > 0 ? Math.round(hr) : (Number(s.pulse) > 0 ? Math.round(Number(s.pulse)) : null),
    avgW: avgW > 0 ? Math.round(avgW) : null,
  };
}

export function buildHistoryContext(sessions: HistorySession[], todayKey: string): string {
  const since = addDaysKey(todayKey, -56);
  const recent = sessions.filter((s) => s.date && s.date >= since && s.date <= todayKey);
  const lines: string[] = [];
  lines.push(`Genomförda pass senaste 8 veckorna: ${recent.length} (${r1(recent.length / 8)} per vecka).`);

  type Ex = { count: number; best: number; bestSet: string; lastDate: string; lastTop: string };
  const ex = new Map<string, Ex>();
  for (const s of sessions) {
    if (!s.date) continue;
    for (const e of s.exercises) {
      let top: { kg: number; reps: number } | null = null;
      let bestE = 0;
      for (const set of e.sets) {
        if ((set as { warmup?: boolean }).warmup) continue;
        const kg = num(set.kg), reps = Math.round(num(set.reps));
        if (!(reps > 0)) continue;
        const est = kg > 0 ? e1rm(kg, reps) : 0;
        if (est > bestE) bestE = est;
        if (!top || kg > top.kg) top = { kg, reps };
      }
      if (!top) continue;
      const cur = ex.get(e.name) || { count: 0, best: 0, bestSet: "", lastDate: "", lastTop: "" };
      cur.count++;
      if (bestE > cur.best) { cur.best = bestE; cur.bestSet = `${r1(top.kg)} kg × ${top.reps}`; }
      if (s.date > cur.lastDate) { cur.lastDate = s.date; cur.lastTop = top.kg > 0 ? `${r1(top.kg)} kg × ${top.reps}` : `${top.reps} reps`; }
      ex.set(e.name, cur);
    }
  }
  const topEx = [...ex.entries()].sort((a, b) => b[1].count - a[1].count).slice(0, 15);
  if (topEx.length) {
    lines.push("Styrkeövningar (antal pass, uppskattad 1RM, senaste toppset och datum):");
    for (const [name, e] of topEx) {
      lines.push(`- ${name}: ${e.count} pass${e.best > 0 ? `, e1RM ${r1(e.best)} kg` : ""}, senast ${e.lastTop} (${e.lastDate})`);
    }
  }

  const cardio = sessions.map(cardioPoint).filter((c): c is CardioPoint => !!c).slice(0, 10);
  if (cardio.length) {
    lines.push("Senaste konditionspass (inkl. Health Connect):");
    for (const c of cardio) {
      const pace = c.distanceKm > 0 && c.minutes > 0 ? `, ${r1(c.minutes / c.distanceKm)} min/km` : "";
      lines.push(`- ${c.date} ${c.sport}: ${c.distanceKm > 0 ? `${r1(c.distanceKm)} km, ` : ""}${c.minutes > 0 ? `${Math.round(c.minutes)} min` : ""}${pace}${c.avgHr ? `, snittpuls ${c.avgHr}` : ""}${c.avgW ? `, ${c.avgW} W` : ""}`);
    }
  }
  let out = lines.join("\n");
  if (out.length > LIMITS.maxHistoryChars) out = out.slice(0, LIMITS.maxHistoryChars - 1) + "…";
  return out;
}
