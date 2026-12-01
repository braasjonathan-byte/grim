import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";

/**
 * En gemensam cache för användarens egen träningshistorik (workout_completions).
 *
 * Hem, Statistik, Träning, veckosammanfattningen, förbränning, muskelkartan och
 * hälsoimporten läste tidigare hela tabellen var för sig vid start – samma
 * stora rader (med logged_weights) hämtades upp till tio gånger. Nu delar alla
 * på ett anrop: samtidiga anrop väntar på samma förfrågan, och resultatet
 * återanvänds en kort stund. Skrivningar ogiltigförklarar cachen (event nedan
 * och invalidateOwnCompletions()). Läsningen pagineras så att långa historiker
 * inte klipps vid PostgREST:s radgräns.
 */

export type CompletionRow = Database["public"]["Tables"]["workout_completions"]["Row"];
type Result = { data: CompletionRow[] | null; error: { message: string } | null };

/** Hur länge ett hämtat resultat återanvänds (dedupe av start-burst, inte långtidscache). */
const TTL_MS = 15_000;
const PAGE = 1000;

type Entry = { at: number; promise: Promise<Result>; generation: number };
const cache = new Map<string, Entry>();
let generation = 0;

/** Glöm cachad historik (alla användare). Anropas efter skrivningar. */
export function invalidateOwnCompletions(): void {
  generation++;
  cache.clear();
}

if (typeof window !== "undefined") {
  // Samma eventnamn som notifyWorkoutsChanged (workoutHistory) och offlinekön – literaler för att undvika importcykler.
  for (const ev of ["grim:workouts-changed", "grim:offline-queue-flushed"]) {
    try { window.addEventListener(ev, invalidateOwnCompletions); } catch { /* non-browser */ }
  }
}

async function fetchAll(userId: string): Promise<Result> {
  const rows: CompletionRow[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await supabase
      .from("workout_completions")
      .select("*")
      .eq("user_id", userId)
      .order("id")
      .range(from, from + PAGE - 1);
    if (error) return { data: null, error: { message: error.message } };
    const page = (data ?? []) as CompletionRow[];
    rows.push(...page);
    if (page.length < PAGE) break;
  }
  return { data: rows, error: null };
}

const clone = <T,>(v: T): T => {
  try { return typeof structuredClone === "function" ? structuredClone(v) : JSON.parse(JSON.stringify(v)); } catch { return JSON.parse(JSON.stringify(v)); }
};

/**
 * Alla användarens workout_completions (select *). Varje anropare får en egen
 * kopia, så att ingen vy kan ändra en annan vys data.
 * `fresh: true` hoppar över cachen (används före skrivbeslut, t.ex. arkivering
 * och hälsoimport) men fyller den åt andra.
 */
export async function fetchOwnCompletions(userId: string, opts?: { fresh?: boolean }): Promise<Result> {
  if (!userId) return { data: [], error: null };
  const now = Date.now();
  const hit = cache.get(userId);
  let entry: Entry;
  if (!opts?.fresh && hit && hit.generation === generation && now - hit.at < TTL_MS) {
    entry = hit;
  } else {
    const gen = generation;
    entry = {
      at: now,
      generation: gen,
      promise: fetchAll(userId).catch((e) => ({ data: null, error: { message: e instanceof Error ? e.message : String(e) } })),
    };
    cache.set(userId, entry);
    // Misslyckade hämtningar cachas inte.
    void entry.promise.then((r) => { if (r.error && cache.get(userId) === entry) cache.delete(userId); });
  }
  const r = await entry.promise;
  return r.data ? { data: clone(r.data), error: null } : r;
}
