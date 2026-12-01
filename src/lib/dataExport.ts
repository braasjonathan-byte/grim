import { supabase } from "@/integrations/supabase/client";
import { Capacitor } from "@capacitor/core";

/**
 * «Ladda ner all din data» (GDPR, dataportabilitet).
 * Hämtar allt användaren äger i databasen och sparar det som en JSON-fil.
 * Tekniska hemligheter exporteras aldrig: tillfälliga lösenord och push-tokens.
 */

type Spec = { table: string; column?: string; or?: (id: string) => string };

/** Tabeller med användarens egna rader (kolumnen som pekar på användaren). */
export const EXPORT_TABLES: Spec[] = [
  { table: "profiles" },
  { table: "user_emails" },
  { table: "user_roles" },
  // Träning
  { table: "workout_plans" },
  { table: "workout_completions" },
  { table: "archived_plans" },
  { table: "saved_workouts" },
  { table: "custom_exercises", column: "created_by" },
  { table: "pr_goals" },
  { table: "pr_stars" },
  { table: "pr_overrides" },
  { table: "workout_reminders" },
  { table: "daily_challenge_completions" },
  { table: "triathlon_plans" },
  { table: "triathlon_sessions" },
  { table: "triathlon_session_logs" },
  { table: "saved_routes" },
  { table: "weekly_reports" },
  { table: "user_achievements" },
  // Kost och vatten
  { table: "meal_logs" },
  { table: "water_logs" },
  { table: "nutrition_goals" },
  { table: "nutrition_preferences" },
  { table: "nutrition_complete_days" },
  { table: "meal_templates" },
  { table: "meal_feelings" },
  { table: "custom_foods" },
  { table: "recipes" },
  { table: "food_portion_memory" },
  { table: "food_usage_stats" },
  { table: "fasting_sessions" },
  // Kropp och hälsa
  { table: "body_weight_logs" },
  { table: "health_daily" },
  { table: "progress_photos" },
  { table: "progress_photo_shares", column: "owner_id" },
  // Socialt (det du själv skrivit/skapat)
  { table: "friendships", or: (id) => `user_id.eq.${id},friend_id.eq.${id}` },
  { table: "social_posts" },
  { table: "social_post_comments" },
  { table: "social_post_likes" },
  { table: "workout_likes" },
  { table: "workout_comments", column: "author_id" },
  { table: "chat_messages", column: "sender_id" },
  { table: "chat_groups", column: "created_by" },
  { table: "chat_group_members" },
  { table: "friend_challenges", column: "created_by" },
  { table: "friend_challenge_participants" },
  { table: "event_countdowns" },
  { table: "event_groups", column: "created_by" },
  { table: "event_group_members" },
  { table: "muted_users" },
  { table: "suggestions" },
  { table: "support_messages" },
  // Avatar
  { table: "avatar_config" },
  { table: "avatar_owned_items" },
  { table: "avatar_equipped_items" },
  // Notiser (logg, inga tokens)
  { table: "notification_log" },
];

/** Exporteras medvetet inte: hemligheter och enhetsnycklar. */
export const EXCLUDED_TABLES = ["password_reset_temp", "device_push_tokens", "push_subscriptions"] as const;

const PAGE = 1000;

async function fetchTable(spec: Spec, userId: string): Promise<{ rows: unknown[]; error?: string }> {
  const rows: unknown[] = [];
  for (let from = 0; ; from += PAGE) {
    // Tabellnamnen kommer från listan ovan; typerna är generiska här.
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let q: any = (supabase as any).from(spec.table).select("*");
    q = spec.or ? q.or(spec.or(userId)) : q.eq(spec.column ?? "user_id", userId);
    const { data, error } = await q.range(from, from + PAGE - 1);
    if (error) return { rows, error: error.message };
    const page = (data ?? []) as unknown[];
    rows.push(...page);
    if (page.length < PAGE) break;
  }
  return { rows };
}

export interface DataExport {
  format: "grim-data-export";
  version: 1;
  exported_at: string;
  user_id: string;
  tables: Record<string, unknown[]>;
  /** Tabeller som inte gick att läsa (t.ex. saknad behörighet) och varför. */
  unavailable: Record<string, string>;
  excluded: readonly string[];
  note: string;
}

export async function buildDataExport(userId: string, onProgress?: (done: number, total: number) => void): Promise<DataExport> {
  const tables: Record<string, unknown[]> = {};
  const unavailable: Record<string, string> = {};
  let done = 0;
  // Några åt gången så att servern inte får 60 frågor samtidigt.
  const queue = [...EXPORT_TABLES];
  const worker = async () => {
    for (let spec = queue.shift(); spec; spec = queue.shift()) {
      try {
        const r = await fetchTable(spec, userId);
        tables[spec.table] = r.rows;
        if (r.error) unavailable[spec.table] = r.error;
      } catch (e) {
        unavailable[spec.table] = e instanceof Error ? e.message : String(e);
      }
      onProgress?.(++done, EXPORT_TABLES.length);
    }
  };
  await Promise.all(Array.from({ length: 6 }, worker));
  return {
    format: "grim-data-export",
    version: 1,
    exported_at: new Date().toISOString(),
    user_id: userId,
    tables,
    unavailable,
    excluded: EXCLUDED_TABLES,
    note: "All data du har loggat i Grim. Bilder (progressbilder, avatar) ingår som sökvägar, inte som filer. Tillfälliga lösenord och push-tokens exporteras aldrig.",
  };
}

/** Spara exporten: dela-dialog på telefon (om den kan ta filer), annars nedladdning. */
export async function saveDataExport(data: DataExport): Promise<"shared" | "downloaded"> {
  const name = `grim-data-${data.exported_at.slice(0, 10)}.json`;
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
  const file = typeof File !== "undefined" ? new File([blob], name, { type: "application/json" }) : null;
  if (file && navigator.share && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ title: "Min Grim-data", files: [file] });
      return "shared";
    } catch (e) {
      // Användaren avbröt – fall tillbaka på nedladdning bara på webben.
      if (Capacitor.isNativePlatform()) throw e;
    }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
  return "downloaded";
}
