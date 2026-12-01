import { describe, it, expect, vi } from "vitest";

const m = vi.hoisted(() => ({ queried: [] as string[], filters: [] as string[] }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: (table: string) => {
      m.queried.push(table);
      const q: any = {
        select: () => q,
        eq: (col: string, v: string) => { m.filters.push(`${table}:${col}=${v}`); return q; },
        or: (expr: string) => { m.filters.push(`${table}:or(${expr})`); return q; },
        range: () => Promise.resolve(
          table === "user_roles" ? { data: null, error: { message: "permission denied" } }
            : { data: table === "meal_logs" ? [{ id: "m1", user_id: "u1" }] : [], error: null },
        ),
      };
      return q;
    },
  },
}));

import { buildDataExport, EXPORT_TABLES, EXCLUDED_TABLES } from "@/lib/dataExport";

describe("Ladda ner all din data", () => {
  it("läser alla egna tabeller, aldrig hemligheter", async () => {
    const data = await buildDataExport("u1");
    for (const t of ["workout_completions", "workout_plans", "meal_logs", "water_logs", "body_weight_logs", "nutrition_goals", "pr_goals", "profiles"]) {
      expect(m.queried).toContain(t);
    }
    for (const t of EXCLUDED_TABLES) expect(m.queried).not.toContain(t);
    expect(Object.keys(data.tables)).toHaveLength(EXPORT_TABLES.length);
    expect(data.tables.meal_logs).toEqual([{ id: "m1", user_id: "u1" }]);
    expect(data.unavailable.user_roles).toBe("permission denied");
    expect(m.filters).toContain("custom_exercises:created_by=u1");
    expect(m.filters).toContain("friendships:or(user_id.eq.u1,friend_id.eq.u1)");
    expect(data.format).toBe("grim-data-export");
  });
});
