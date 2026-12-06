import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { countCheckmarks, logDestructiveWrite } from "@/lib/completionGuard";
import { toast } from "sonner";

interface PendingUpsert {
  table: string;
  data: Record<string, unknown>;
  onConflict: string;
  timestamp: number;
  /** Antal försök som servern avvisat permanent (4xx/constraint). */
  rejections?: number;
}

/** Efter så här många permanenta avvisningar ger vi upp och berättar det för användaren. */
export const MAX_PERMANENT_REJECTIONS = 3;
/** Användarvänligt namn per tabell, för meddelandet när en rad ges upp. */
const TABLE_LABELS: Record<string, string> = {
  workout_completions: "ett träningspass",
  meal_logs: "en måltid",
  water_logs: "vattenloggen",
};
export const QUEUE_DROPPED_EVENT = "grim:offline-queue-dropped";

/**
 * Skiljer ett permanent fel (servern avvisar raden: 4xx, constraint, RLS) från
 * ett tillfälligt (inget nät, timeout, 5xx, 408/429). Bara permanenta fel räknas.
 */
export function isPermanentWriteError(error: { code?: unknown; message?: unknown } | null | undefined, status?: number): boolean {
  if (!error) return false;
  if (typeof status === "number" && status > 0) {
    if (status === 408 || status === 429) return false;
    if (status >= 400 && status < 500) return true;
    return false;
  }
  const code = String(error.code ?? "");
  // Postgres: 22xxx (data), 23xxx (constraint), 42501 (RLS/behörighet), PGRST-fel är 4xx.
  return /^(22|23)\d{3}$/.test(code) || code === "42501" || /^PGRST(1|2)\d{2}$/.test(code);
}

const queueItemKey = (i: PendingUpsert) => `${i.timestamp}|${i.table}|${JSON.stringify(i.data)}`;

const QUEUE_KEY = "grim_offline_queue";
/** Queued writes older than this are considered stale and are discarded. */
const MAX_AGE_MS = 24 * 60 * 60 * 1000;
/** Träningsloggar får vänta längre (flera dagar utan täckning) – replay skyddas av isSafeToReplay. */
const MAX_AGE_WORKOUT_MS = 7 * 24 * 60 * 60 * 1000;
/** Kost- och vattenloggar köas lika länge som träningen (flera dagar utan täckning). */
const LONG_LIVED = new Set(["workout_completions", "meal_logs", "water_logs"]);
const maxAgeFor = (table: string) => (LONG_LIVED.has(table) ? MAX_AGE_WORKOUT_MS : MAX_AGE_MS);

function getQueue(): PendingUpsert[] {
  try {
    const raw = localStorage.getItem(QUEUE_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

/** En köad rad tillhör en användare om dess user_id matchar. */
export function belongsTo(item: { data: Record<string, unknown> }, userId: string): boolean {
  return item.data?.user_id === userId;
}

const QUEUE_EVENT = "grim-offline-queue-changed";

/** Lokala ögonblicksbilder (useDataSnapshots) är det som först får ge plats åt offlinekön. */
const SNAPSHOT_KEY = "grim_data_snapshots";
let lastFullWarning = 0;

function writeQueue(json: string): boolean {
  try {
    localStorage.setItem(QUEUE_KEY, json);
    return true;
  } catch {
    // Lagringen är full: släpp äldre lokala ögonblicksbilder (bara en reservkopia
    // av data som redan finns i molnet) och försök igen.
    try {
      const raw = localStorage.getItem(SNAPSHOT_KEY);
      const snaps = raw ? JSON.parse(raw) : [];
      if (Array.isArray(snaps) && snaps.length > 1) localStorage.setItem(SNAPSHOT_KEY, JSON.stringify(snaps.slice(-1)));
      else localStorage.removeItem(SNAPSHOT_KEY);
    } catch {
      try { localStorage.removeItem(SNAPSHOT_KEY); } catch { /* ignore */ }
    }
    try {
      localStorage.setItem(QUEUE_KEY, json);
      return true;
    } catch {
      return false;
    }
  }
}

/** Returns false when the queue could not be stored (storage full); the user is told. */
function saveQueue(queue: PendingUpsert[]): boolean {
  const ok = writeQueue(JSON.stringify(queue));
  if (!ok) {
    console.warn("[Grim][offline-queue] localStorage full – could not persist queue");
    const now = Date.now();
    if (now - lastFullWarning > 30000) {
      lastFullWarning = now;
      try {
        toast.error("Telefonens lagring är full – det du loggade offline kunde inte sparas. Anslut till nätet och logga igen, eller frigör utrymme.", { duration: 8000 });
      } catch { /* non-browser */ }
    }
  }
  try {
    window.dispatchEvent(new CustomEvent(QUEUE_EVENT));
  } catch {
    // non-browser environment
  }
  return ok;
}

/** Pending (not yet synced) rows for a table — lets a reload show writes still in the queue. */
export function getPendingRows(table: string): Record<string, unknown>[] {
  try {
    const raw = localStorage.getItem(QUEUE_KEY);
    const q = raw ? JSON.parse(raw) : [];
    return Array.isArray(q) ? q.filter((e: any) => e?.table === table && e?.data).map((e: any) => e.data) : [];
  } catch { return []; }
}

export function getPendingUpsertCount(): number {
  return getQueue().length;
}

/**
 * Connection state plus how many saves are still waiting to reach the backend,
 * so the training view can tell the user their logging is safe.
 */
export function useOfflineStatus() {
  const [online, setOnline] = useState(() => (typeof navigator === "undefined" ? true : navigator.onLine));
  const [pending, setPending] = useState(() => getPendingUpsertCount());

  useEffect(() => {
    const sync = () => {
      setOnline(navigator.onLine);
      setPending(getPendingUpsertCount());
    };
    window.addEventListener("online", sync);
    window.addEventListener("offline", sync);
    window.addEventListener(QUEUE_EVENT, sync);
    const timer = setInterval(sync, 5000);
    return () => {
      window.removeEventListener("online", sync);
      window.removeEventListener("offline", sync);
      window.removeEventListener(QUEUE_EVENT, sync);
      clearInterval(timer);
    };
  }, []);

  return { online, pending };
}

export function queueOfflineUpsert(table: string, data: Record<string, unknown>, onConflict: string): boolean {
  const queue = getQueue();
  // Keep only the newest pending write per row so an older snapshot can never
  // replay on top of a newer one.
  const sameRow = (item: PendingUpsert) => {
    if (item.table !== table || item.data.user_id !== data.user_id) return false;
    if (table === "workout_completions") return item.data.week === data.week && item.data.day === data.day;
    if (table === "water_logs") return item.data.log_date === data.log_date;
    if (table === "meal_logs") return !!data.id && item.data.id === data.id;
    return false;
  };
  const filtered = queue.filter((i) => !sameRow(i));
  filtered.push({ table, data, onConflict, timestamp: Date.now() });
  return saveQueue(filtered);
}

export function dequeueOfflineUpsert(table: string, match: Partial<Record<string, unknown>>) {
  const queue = getQueue();
  const filtered = queue.filter(
    (item) => !(item.table === table && Object.entries(match).every(([k, v]) => item.data[k] === v))
  );
  saveQueue(filtered);
}

/**
 * Replaying a queued workout_completions row is only safe when the backend row
 * has not been changed by a newer save since the item was queued, and when the
 * replay does not remove logged data.
 */
async function isSafeToReplay(item: PendingUpsert): Promise<boolean> {
  if (item.table !== "workout_completions") return true;

  const { data: serverRow, error } = await supabase
    .from("workout_completions")
    .select("done, updated_at, logged_weights")
    .eq("user_id", item.data.user_id as string)
    .eq("week", item.data.week as number)
    .eq("day", item.data.day as string)
    .maybeSingle();

  if (error) return false; // can't verify -> don't risk it now, retry later
  if (!serverRow) return true; // nothing to overwrite

  const serverUpdated = serverRow.updated_at ? new Date(serverRow.updated_at).getTime() : 0;
  const serverCount = countCheckmarks(serverRow.logged_weights as any, !!serverRow.done);
  const queuedCount = countCheckmarks(item.data.logged_weights as any, !!item.data.done);

  // The backend already has a save that happened after this item was queued.
  if (serverUpdated > item.timestamp) {
    if (queuedCount < serverCount) {
      logDestructiveWrite(
        "offline-queue-replay",
        String(item.data.user_id),
        item.data.week as number,
        String(item.data.day),
        { previousCount: serverCount, nextCount: queuedCount },
        true
      );
      return false;
    }
  }

  // Never let a replay reduce the amount of logged data.
  if (queuedCount < serverCount) {
    logDestructiveWrite(
      "offline-queue-replay",
      String(item.data.user_id),
      item.data.week as number,
      String(item.data.day),
      { previousCount: serverCount, nextCount: queuedCount },
      true
    );
    return false;
  }

  return true;
}

/** Dispatched after queued workout_completions rows have been replayed, so open views can refetch instead of showing a pre-flush snapshot. */
export const OFFLINE_FLUSHED_EVENT = "grim:offline-queue-flushed";
/** Dispatched after queued meal/water rows reached the backend. */
export const NUTRITION_FLUSHED_EVENT = "grim:offline-nutrition-flushed";

let flushing = false;
export async function flushQueue() {
  if (flushing) return;
  if (typeof navigator !== "undefined" && navigator.onLine === false) return;
  const queue = getQueue();
  if (queue.length === 0) return;
  flushing = true;
  try { await flushQueueInner(queue); } finally { flushing = false; }
}

async function flushQueueInner(queue: PendingUpsert[]) {
  // Spela bara upp rader som tillhör den inloggade användaren; andra kontons
  // köade rader ligger kvar tills det kontot loggar in igen.
  const { data: sessionData } = await supabase.auth.getSession();
  const currentUserId = sessionData.session?.user?.id;
  if (!currentUserId) return;

  const now = Date.now();
  // Utfall per köad rad (nyckel → ersättare eller null = ta bort). Rader som inte
  // finns här (köade under flushen) lämnas orörda, och rader som togs bort under
  // flushen (t.ex. borttagen måltid) återuppstår aldrig.
  const outcomes = new Map<string, PendingUpsert | null>();
  let replayedWorkoutRows = 0;
  const replayedTables = new Set<string>();
  const droppedTables = new Set<string>();

  for (const item of queue) {
    const key = queueItemKey(item);
    if (!belongsTo(item, currentUserId)) continue;
    if (!item.timestamp || now - item.timestamp > maxAgeFor(item.table)) {
      // Too old to trust — dropping is safer than overwriting newer data.
      console.warn("[Grim][offline-queue] discarding stale queued write", item.table);
      outcomes.set(key, null);
      continue;
    }

    let safe = false;
    try {
      safe = await isSafeToReplay(item);
    } catch {
      continue;
    }
    if (!safe) { outcomes.set(key, null); continue; } // drop: backend already holds equal or better data

    try {
      const { error, status } = await supabase
        .from(item.table as any)
        .upsert(item.data as any, { onConflict: item.onConflict });
      if (!error) {
        replayedTables.add(item.table);
        if (item.table === "workout_completions") replayedWorkoutRows++;
        outcomes.set(key, null);
      } else if (isPermanentWriteError(error as any, status)) {
        const rejections = (item.rejections ?? 0) + 1;
        if (rejections >= MAX_PERMANENT_REJECTIONS) {
          console.warn("[Grim][offline-queue] giving up on rejected write", item.table, (error as any).code);
          droppedTables.add(item.table);
          outcomes.set(key, null);
        } else {
          outcomes.set(key, { ...item, rejections });
        }
      }
      // Tillfälligt fel: raden ligger kvar oförändrad och provas igen.
    } catch {
      // nätfel: prova igen senare
    }
  }

  const merged: PendingUpsert[] = [];
  for (const cur of getQueue()) {
    const key = queueItemKey(cur);
    if (!outcomes.has(key)) { merged.push(cur); continue; }
    const replacement = outcomes.get(key);
    if (replacement) merged.push(replacement);
  }
  saveQueue(merged);

  if (droppedTables.size > 0) {
    const what = [...droppedTables].map((t) => TABLE_LABELS[t] ?? "en post").join(", ");
    try {
      toast.error(`Servern tog inte emot ${what} som du sparade offline. Posten har tagits bort – logga den igen om den saknas.`, { duration: 10000 });
      window.dispatchEvent(new CustomEvent(QUEUE_DROPPED_EVENT, { detail: { tables: [...droppedTables] } }));
    } catch {
      // non-browser environment
    }
  }

  // Tell open views that queued rows reached the backend, so they refetch
  // instead of keeping a snapshot that was fetched before the replay landed.
  if (replayedWorkoutRows > 0) {
    try {
      window.dispatchEvent(new CustomEvent(OFFLINE_FLUSHED_EVENT));
    } catch {
      // non-browser environment
    }
  }
  if (replayedTables.has("meal_logs") || replayedTables.has("water_logs")) {
    try {
      window.dispatchEvent(new CustomEvent(NUTRITION_FLUSHED_EVENT));
    } catch {
      // non-browser environment
    }
  }
}

export function useOfflineSync() {
  useEffect(() => {
    // Flush on mount (app start)
    flushQueue();

    const handleOnline = () => {
      flushQueue();
    };
    const handleVisible = () => {
      if (document.visibilityState === "visible") flushQueue();
    };

    window.addEventListener("online", handleOnline);
    document.addEventListener("visibilitychange", handleVisible);
    // Retry regularly: the "online" event can fire before the connection
    // actually works, and a failed replay must not wait for the next reload.
    const timer = setInterval(flushQueue, 15000);
    return () => {
      window.removeEventListener("online", handleOnline);
      document.removeEventListener("visibilitychange", handleVisible);
      clearInterval(timer);
    };
  }, []);
}
