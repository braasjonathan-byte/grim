import { supabase } from "@/integrations/supabase/client";
import { queueOfflineUpsert, dequeueOfflineUpsert, getPendingRows } from "@/hooks/useOfflineSync";
import { toast } from "sonner";

/**
 * Offlinestöd för Kost och vatten – samma kö som träningsloggen (useOfflineSync).
 * Måltider får klientgenererade id:n så att en köad rad kan spelas upp som
 * upsert på id utan att dubbleras. Vatten är en rad per dag (upsert på user_id,log_date).
 */

type Row = Record<string, unknown>;
type Result = { data: { id: string }[] | null; error: { message: string } | null; queued: boolean };

const newId = (): string => {
  try {
    if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") return crypto.randomUUID();
  } catch { /* fall through */ }
  // RFC4122 v4 fallback
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    return (c === "x" ? r : (r & 0x3) | 0x8).toString(16);
  });
};

/** True when the error means "no connection" (not a validation/RLS error). */
export function isNetworkError(error: unknown): boolean {
  if (typeof navigator !== "undefined" && navigator.onLine === false) return true;
  if (!error) return false;
  const e = error as { message?: unknown; code?: unknown; status?: unknown };
  const msg = String(e.message ?? error);
  if (e.status === 0) return true;
  return /failed to fetch|network ?error|networkerror|load failed|fetch failed|timed? ?out|ERR_INTERNET|ERR_NETWORK/i.test(msg);
}

const isOffline = () => typeof navigator !== "undefined" && navigator.onLine === false;

let lastOfflineNotice = 0;
function notifyQueued() {
  const now = Date.now();
  if (now - lastOfflineNotice < 5000) return;
  lastOfflineNotice = now;
  try { toast.success("Sparat offline – synkas automatiskt när du har nät igen"); } catch { /* non-browser */ }
}

function queueRows(table: string, rows: Row[], onConflict: string): boolean {
  let ok = true;
  for (const r of rows) ok = queueOfflineUpsert(table, r, onConflict) && ok;
  return ok;
}

/**
 * Insert one or more meal_logs rows. Works offline: on no connection the rows
 * are queued and replayed later. Returns the (client-generated) ids.
 */
export async function insertMealLogs(rows: Row | Row[]): Promise<Result> {
  const list = (Array.isArray(rows) ? rows : [rows]).map((r) => ({
    ...r,
    id: typeof r.id === "string" && r.id ? r.id : newId(),
    created_at: typeof r.created_at === "string" && r.created_at ? r.created_at : new Date().toISOString(),
  }));
  const ids = list.map((r) => ({ id: r.id as string }));
  const queue = (): Result => {
    if (!queueRows("meal_logs", list, "id")) return { data: null, error: { message: "Lagringen är full" }, queued: false };
    notifyQueued();
    return { data: ids, error: null, queued: true };
  };
  if (isOffline()) return queue();
  try {
    const { error } = await supabase.from("meal_logs").insert(list as never);
    if (!error) return { data: ids, error: null, queued: false };
    if (isNetworkError(error)) return queue();
    return { data: null, error: { message: error.message }, queued: false };
  } catch (e) {
    if (isNetworkError(e)) return queue();
    return { data: null, error: { message: e instanceof Error ? e.message : String(e) }, queued: false };
  }
}

/** Delete meal_logs rows by id, including rows still waiting in the offline queue. */
export async function deleteMealLogs(ids: string[]): Promise<{ error: { message: string } | null }> {
  if (!ids.length) return { error: null };
  const pending = new Set(getPendingRows("meal_logs").map((r) => r.id as string));
  for (const id of ids) if (pending.has(id)) dequeueOfflineUpsert("meal_logs", { id });
  const remote = ids.filter((id) => !pending.has(id));
  if (!remote.length) return { error: null };
  const { error } = await supabase.from("meal_logs").delete().in("id", remote);
  return { error: error ? { message: error.message } : null };
}

/** Pending (not yet synced) meal rows for a user and day, so they show while offline. */
export function pendingMealLogs(userId: string, dateKey: string): Row[] {
  return getPendingRows("meal_logs").filter((r) => r.user_id === userId && r.log_date === dateKey);
}

/**
 * Merge server rows with still-queued rows. Ett köat skrivande är nyare än serverns
 * rad med samma id (t.ex. en redigering gjord offline), så den köade versionen vinner.
 */
export function withPendingMealLogs<T extends { id: string }>(serverRows: T[], userId: string, dateKey: string): T[] {
  const pending = pendingMealLogs(userId, dateKey) as unknown as T[];
  if (!pending.length) return serverRows;
  const pendingById = new Map(pending.map((r) => [r.id, r]));
  const merged = serverRows.map((r) => (pendingById.has(r.id) ? { ...r, ...pendingById.get(r.id)! } : r));
  const serverIds = new Set(serverRows.map((r) => r.id));
  return [...merged, ...pending.filter((r) => !serverIds.has(r.id))];
}

/**
 * Ändra en måltidspost (mängd, måltid …). Fungerar även för poster som ännu bara ligger i
 * offlinekön och när nätet saknas: då köas hela raden med ändringen och spelas upp senare.
 * `row` är hela raden som visas i appen.
 */
export async function updateMealLog(row: Row & { id: string }, patch: Row): Promise<{ queued: boolean; error: { message: string } | null }> {
  const merged = { ...row, ...patch };
  const queue = () => {
    if (!queueOfflineUpsert("meal_logs", merged, "id")) return { queued: false, error: { message: "Lagringen är full" } };
    notifyQueued();
    return { queued: true, error: null };
  };
  // Posten finns bara i kön: uppdatera den där (en update mot servern skulle träffa 0 rader utan fel).
  if (getPendingRows("meal_logs").some((r) => r.id === row.id)) return queue();
  if (isOffline()) return queue();
  try {
    const { error } = await supabase.from("meal_logs").update(patch as never).eq("id", row.id);
    if (!error) return { queued: false, error: null };
    if (isNetworkError(error)) return queue();
    return { queued: false, error: { message: error.message } };
  } catch (e) {
    if (isNetworkError(e)) return queue();
    return { queued: false, error: { message: e instanceof Error ? e.message : String(e) } };
  }
}

/** Byt måltidsnamn på poster som väntar i offlinekön (när en måltid döps om). */
export function renamePendingMealType(userId: string, from: string, to: string): void {
  for (const r of getPendingRows("meal_logs")) {
    if (r.user_id === userId && r.meal_type === from) queueOfflineUpsert("meal_logs", { ...r, meal_type: to }, "id");
  }
}

/** Save the day's water amount; queued when offline. */
export async function saveWater(userId: string, dateKey: string, amountMl: number): Promise<{ queued: boolean; error: { message: string } | null }> {
  const row = { user_id: userId, log_date: dateKey, amount_ml: amountMl, updated_at: new Date().toISOString() };
  const queue = () => {
    if (!queueOfflineUpsert("water_logs", row, "user_id,log_date")) return { queued: false, error: { message: "Lagringen är full" } };
    notifyQueued();
    return { queued: true, error: null };
  };
  if (isOffline()) return queue();
  try {
    const { error } = await supabase.from("water_logs").upsert(row, { onConflict: "user_id,log_date" });
    if (!error) {
      dequeueOfflineUpsert("water_logs", { user_id: userId, log_date: dateKey });
      return { queued: false, error: null };
    }
    if (isNetworkError(error)) return queue();
    return { queued: false, error: { message: error.message } };
  } catch (e) {
    if (isNetworkError(e)) return queue();
    return { queued: false, error: { message: e instanceof Error ? e.message : String(e) } };
  }
}

/** Pending water amount for a day (newest queued write), or null. */
export function pendingWater(userId: string, dateKey: string): number | null {
  const rows = getPendingRows("water_logs").filter((r) => r.user_id === userId && r.log_date === dateKey);
  const last = rows[rows.length - 1];
  return last && typeof last.amount_ml === "number" ? last.amount_ml : null;
}
