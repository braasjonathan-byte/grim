/**
 * AI-tränarens datalager: anrop till edge-funktionen ai-coach, sparning av godkänd plan,
 * veckojustering vid appstart och sparade passammanfattningar.
 */
import { supabase } from "@/integrations/supabase/client";
import { replacePlanRows } from "@/lib/planRows";
import { loadWorkoutHistory, notifyWorkoutsChanged, type HistorySession } from "@/lib/workoutHistory";
import { checkedSetsFor } from "@/lib/checkedSets";
import { getRpes } from "@/lib/underPass";
import {
  fallbackCoachText,
  validateAiPlan,
  type AiPlan,
  type CoachProfile,
  type SummaryFacts,
} from "../../../supabase/functions/_shared/aiCoachCore";
import { aiPlanToRows, planStartDate, planWeekFor, rowDateKey, type AiPlanRow } from "./planRows";
import { adjustPlanForWeek, changedFutureRows, weekToAdjust, type LoggedSession } from "./weeklyAdjust";
import { exKey } from "./sessionSummary";

// Tabellerna finns inte i de genererade typerna ännu.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = supabase as any;

export interface ChatMessage { role: "user" | "assistant"; content: string }

export class CoachError extends Error {
  constructor(message: string, public code: string | null = null) { super(message); }
}

/** Anropar ai-coach och översätter fel till svenska meddelanden. */
export async function callCoach<T>(action: "interview" | "generate" | "summary", payload: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.functions.invoke("ai-coach", { body: { action, ...payload } });
  // Långa planbyggen svarar som en ström (blanksteg först) med HTTP 200; fel ligger då i kroppen med "status".
  const streamedError = !error && data && typeof data === "object" && typeof (data as { error?: unknown }).error === "string"
    && typeof (data as { status?: unknown }).status === "number";
  if (streamedError) {
    const b = data as { error: string; code?: string };
    throw new CoachError(b.error, b.code ? String(b.code) : null);
  }
  if (error) {
    let message = "AI-tränaren svarar inte just nu. Försök igen om en stund.";
    let code: string | null = null;
    try {
      const ctx = (error as { context?: Response }).context;
      const body = ctx && typeof ctx.json === "function" ? await ctx.json() : null;
      if (body?.error) message = String(body.error);
      if (body?.code) code = String(body.code);
    } catch { /* behåll standardtexten */ }
    if (typeof navigator !== "undefined" && navigator.onLine === false) message = "Ingen anslutning. Försök igen när du har nät.";
    throw new CoachError(message, code);
  }
  return data as T;
}

export interface ActiveAiPlan {
  id: string;
  profile: CoachProfile;
  plan: AiPlan;
  weekdays: string[];
  start_date: string;
  last_adjusted_week: number;
  created_at: string;
}

export async function loadActiveAiPlan(userId: string): Promise<ActiveAiPlan | null> {
  const { data, error } = await db
    .from("ai_training_plans")
    .select("id, profile, plan, weekdays, start_date, last_adjusted_week, created_at")
    .eq("user_id", userId)
    .eq("status", "active")
    .maybeSingle();
  if (error || !data) return null;
  const v = validateAiPlan(data.plan, 7);
  return v.ok ? { ...data, plan: v.value } : null;
}

/** Övningen i AI-planen för ett visst pass (vecka + dag), om dagen hör till den aktiva AI-planen. */
export function planSessionFor(active: ActiveAiPlan | null, week: number, day: string) {
  if (!active || week <= 0) return null;
  const row = aiPlanToRows(active.plan, active.weekdays, active.start_date).find((r) => r.week === week && r.day === day && r.slot);
  if (!row) return null;
  return active.plan.weeks.find((w) => w.week === week)?.sessions.find((s) => s.slot === row.slot) ?? null;
}

const noonIso = (key: string) => `${key}T12:00:00.000Z`;

/**
 * Sparar en godkänd plan: den tidigare AI-planen markeras som ersatt, den nya blir aktiv och
 * passen läggs i kalendern på de valda veckodagarna (nuvarande schema arkiveras som vid andra planbyten).
 */
export async function saveApprovedPlan(userId: string, profile: CoachProfile, plan: AiPlan, todayKey: string): Promise<{ id: string; startDate: string; rows: AiPlanRow[] }> {
  const startDate = planStartDate(todayKey, profile.weekdays);
  const rows = aiPlanToRows(plan, profile.weekdays, startDate);

  const { error: replaceErr } = await db
    .from("ai_training_plans")
    .update({ status: "replaced" })
    .eq("user_id", userId)
    .eq("status", "active");
  if (replaceErr) throw replaceErr;

  const { data: inserted, error: insertErr } = await db
    .from("ai_training_plans")
    .insert({ user_id: userId, status: "active", profile, plan, weekdays: profile.weekdays, start_date: startDate, last_adjusted_week: 0 })
    .select("id")
    .single();
  if (insertErr || !inserted) throw insertErr ?? new Error("Kunde inte spara planen");

  try {
    await replacePlanRows(userId, rows.map((r) => ({
      user_id: userId,
      week: r.week,
      day: r.day,
      session_name: r.session_name,
      details: r.details,
      tempo: r.tempo,
      created_at: noonIso(startDate),
    })));
  } catch (e) {
    await db.from("ai_training_plans").update({ status: "replaced" }).eq("id", inserted.id);
    throw e;
  }

  await supabase.from("event_countdowns").delete().eq("user_id", userId).eq("linked_plan", true);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  await supabase.from("profiles").update({ plan_start_calibrated: true, plan_start_date: startDate } as any).eq("user_id", userId);
  if (profile.race_date && profile.race_date >= todayKey) {
    await supabase.from("event_countdowns").insert({
      user_id: userId,
      event_name: (profile.race_distance ? `Lopp: ${profile.race_distance}` : "Mitt lopp").slice(0, 80),
      event_date: profile.race_date,
      event_type: "annat",
      linked_plan: true,
    });
  }
  notifyWorkoutsChanged(userId);
  return { id: inserted.id, startDate, rows };
}

/** Loggade pass för en planvecka, per pass-plats i AI-planen. */
export function loggedSessionsForWeek(active: ActiveAiPlan, week: number, sessions: HistorySession[]): LoggedSession[] {
  const rows = aiPlanToRows(active.plan, active.weekdays, active.start_date).filter((r) => r.week === week && r.slot);
  return rows.map((r) => {
    const s = sessions.find((x) => x.source.kind === "active" && x.week === week && x.day === r.day);
    const exercises: LoggedSession["exercises"] = {};
    if (s) {
      const lw = (s.completion?.logged_weights && typeof s.completion.logged_weights === "object") ? s.completion.logged_weights : {};
      for (const e of s.exercises) {
        const rpes = getRpes(lw, e.name);
        const sets = checkedSetsFor(lw, e.name, { withIndex: true }).map((set) => {
          const rpe = parseFloat(String(rpes[set.index ?? -1] ?? "").replace(",", "."));
          return { kg: parseFloat(String(set.kg).replace(",", ".")) || 0, reps: parseInt(set.reps, 10) || 0, rpe: Number.isFinite(rpe) ? rpe : null };
        });
        const fallback = e.sets.filter((x) => !(x as { warmup?: boolean }).warmup).map((x) => ({ kg: parseFloat(String(x.kg).replace(",", ".")) || 0, reps: parseInt(x.reps, 10) || 0, rpe: null }));
        exercises[exKey(e.name)] = sets.length ? sets : fallback;
      }
    }
    return { slot: r.slot as number, done: !!s, exercises };
  });
}

/**
 * Veckojustering, körs när appen öppnas (och när den kommer tillbaka i förgrunden).
 * Justerar den senast avslutade veckan en gång; (plan_id, week) är unik i databasen så att två
 * enheter aldrig justerar samma vecka. Ändringar skrivs bara till framtida dagar som användaren
 * inte själv har ändrat.
 */
export async function runWeeklyAdjustmentIfDue(userId: string, todayKey: string): Promise<string[] | null> {
  const active = await loadActiveAiPlan(userId);
  if (!active) return null;
  const { data: profile } = await supabase.from("profiles").select("plan_start_date").eq("user_id", userId).maybeSingle();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  if ((profile as any)?.plan_start_date !== active.start_date) return null; // användaren har bytt till ett annat schema
  const currentWeek = planWeekFor(active.start_date, todayKey);
  const week = weekToAdjust(currentWeek, active.last_adjusted_week, active.plan.weeks.length);
  if (week === null) return null;

  const history = await loadWorkoutHistory(userId);
  const logged = loggedSessionsForWeek(active, week, history);
  const result = adjustPlanForWeek(active.plan, week, logged);

  const { error: claimErr } = await db.from("ai_plan_adjustments").insert({
    user_id: userId,
    plan_id: active.id,
    week,
    changes: result.changes,
    seen_at: result.changes.length ? null : new Date().toISOString(),
  });
  if (claimErr) return null; // redan justerad (annan enhet) eller ingen behörighet

  if (result.changes.length) {
    const oldRows = aiPlanToRows(active.plan, active.weekdays, active.start_date);
    const newRows = aiPlanToRows(result.plan, active.weekdays, active.start_date);
    const changed = changedFutureRows(oldRows, newRows, (r) => r.week > week && rowDateKey(active.start_date, r.week, r.day) >= todayKey);
    for (const { old, next } of changed) {
      // Villkorat på gammalt innehåll: rader som användaren själv har redigerat lämnas orörda.
      await supabase
        .from("workout_plans")
        .update({ details: next.details, session_name: next.session_name })
        .eq("user_id", userId)
        .eq("week", next.week)
        .eq("day", next.day)
        .eq("details", old.details);
    }
  }
  await db.from("ai_training_plans").update({ plan: result.plan, last_adjusted_week: week }).eq("id", active.id);
  if (result.changes.length) notifyWorkoutsChanged(userId);
  return result.changes;
}

export interface AdjustmentNotice { id: string; week: number; changes: string[]; created_at: string }

export async function loadUnseenAdjustments(userId: string): Promise<AdjustmentNotice[]> {
  const { data, error } = await db
    .from("ai_plan_adjustments")
    .select("id, week, changes, created_at")
    .eq("user_id", userId)
    .is("seen_at", null)
    .order("created_at", { ascending: true })
    .limit(5);
  if (error || !data) return [];
  return (data as AdjustmentNotice[]).filter((a) => Array.isArray(a.changes) && a.changes.length);
}

export async function markAdjustmentsSeen(ids: string[]): Promise<void> {
  if (!ids.length) return;
  await db.from("ai_plan_adjustments").update({ seen_at: new Date().toISOString() }).in("id", ids);
}

// ---------- Passammanfattningar ----------

export interface SavedSummary {
  session_key: string;
  facts: SummaryFacts;
  comment: string;
  tip: string;
  source: "ai" | "fallback";
  created_at?: string;
}

/** Coachkommentar från AI:n; faller tillbaka på kodens egen text om AI:n inte svarar. */
export async function requestCoachText(facts: SummaryFacts): Promise<{ comment: string; tip: string; source: "ai" | "fallback" }> {
  try {
    const out = await callCoach<{ comment?: string; tip?: string; source?: string }>("summary", { facts });
    if (out?.comment && out?.tip) return { comment: out.comment, tip: out.tip, source: out.source === "fallback" ? "fallback" : "ai" };
  } catch (e) {
    if (e instanceof CoachError && e.code === "not_honorary") throw e;
  }
  return { ...fallbackCoachText(facts), source: "fallback" };
}

export async function saveWorkoutSummary(userId: string, week: number, day: string, date: string | null, summary: SavedSummary): Promise<void> {
  await db.from("workout_summaries").upsert({
    user_id: userId,
    session_key: summary.session_key,
    week,
    day,
    workout_date: date,
    facts: summary.facts,
    comment: summary.comment,
    tip: summary.tip,
    source: summary.source,
  }, { onConflict: "user_id,session_key" });
}

export async function loadWorkoutSummary(userId: string, sessionKey: string): Promise<SavedSummary | null> {
  const { data, error } = await db
    .from("workout_summaries")
    .select("session_key, facts, comment, tip, source, created_at")
    .eq("user_id", userId)
    .eq("session_key", sessionKey)
    .maybeSingle();
  return error || !data ? null : (data as SavedSummary);
}
