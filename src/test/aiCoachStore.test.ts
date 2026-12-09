import { beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { makePlan } from "./aiCoachTestData";

type Call = { table: string; op: string; payload?: unknown; filters: Array<[string, string, unknown]> };
const db = vi.hoisted(() => ({
  calls: [] as Call[],
  responses: {} as Record<string, unknown>,
}));

vi.mock("@/integrations/supabase/client", () => {
  const builder = (table: string) => {
    const call: Call = { table, op: "select", filters: [] };
    db.calls.push(call);
    const result = () => {
      const r = db.responses[`${table}.${call.op}`];
      return typeof r === "function" ? r(call) : r ?? { data: null, error: null };
    };
    const q: any = {
      select: () => q,
      insert: (p: unknown) => { call.op = "insert"; call.payload = p; return q; },
      update: (p: unknown) => { call.op = "update"; call.payload = p; return q; },
      upsert: (p: unknown) => { call.op = "upsert"; call.payload = p; return q; },
      delete: () => { call.op = "delete"; return q; },
      eq: (c: string, v: unknown) => { call.filters.push(["eq", c, v]); return q; },
      is: (c: string, v: unknown) => { call.filters.push(["is", c, v]); return q; },
      in: (c: string, v: unknown) => { call.filters.push(["in", c, v]); return q; },
      gt: (c: string, v: unknown) => { call.filters.push(["gt", c, v]); return q; },
      order: () => q,
      limit: () => q,
      single: () => Promise.resolve(result()),
      maybeSingle: () => Promise.resolve(result()),
      then: (res: (v: unknown) => unknown, rej?: (e: unknown) => unknown) => Promise.resolve(result()).then(res, rej),
    };
    return q;
  };
  return { supabase: { from: builder, functions: { invoke: vi.fn() } } };
});

const replacePlanRows = vi.hoisted(() => vi.fn(async () => undefined));
vi.mock("@/lib/planRows", () => ({ replacePlanRows }));
const history = vi.hoisted(() => ({ sessions: [] as unknown[] }));
vi.mock("@/lib/workoutHistory", () => ({
  loadWorkoutHistory: async () => history.sessions,
  notifyWorkoutsChanged: () => undefined,
}));

import { runWeeklyAdjustmentIfDue, saveApprovedPlan } from "@/lib/aiCoach/store";

const profile = {
  goal_category: "maxstyrka" as const,
  goal_text: "Starkare",
  experience: "Van",
  training_type: "styrka" as const,
  weekdays: ["Mån", "Ons", "Fre"] as Array<"Mån" | "Ons" | "Fre">,
  session_minutes: 60,
  equipment: "Gym",
  injuries: "inga",
  preferences: "",
  race_date: null,
  race_distance: null,
  sport: null,
};

beforeEach(() => {
  db.calls = [];
  db.responses = {};
  replacePlanRows.mockClear();
  history.sessions = [];
});

describe("Ny AI-plan ersätter den gamla", () => {
  it("markerar den aktiva planen som ersatt, sparar den nya och lägger passen i kalendern", async () => {
    db.responses["ai_training_plans.insert"] = { data: { id: "new-plan" }, error: null };
    const out = await saveApprovedPlan("u1", profile, makePlan(4, 3), "2026-12-07");

    const aiCalls = db.calls.filter((c) => c.table === "ai_training_plans");
    expect(aiCalls[0]).toMatchObject({ op: "update", payload: { status: "replaced" } });
    expect(aiCalls[0].filters).toEqual([["eq", "user_id", "u1"], ["eq", "status", "active"]]);
    expect(aiCalls[1]).toMatchObject({ op: "insert", payload: { user_id: "u1", status: "active", start_date: "2026-12-07", weekdays: ["Mån", "Ons", "Fre"] } });

    expect(replacePlanRows).toHaveBeenCalledTimes(1);
    const rows = (replacePlanRows.mock.calls[0] as unknown as [string, Array<{ week: number; day: string; details: string; created_at: string }>])[1];
    expect(rows.filter((r) => r.week === 1 && r.details).map((r) => r.day)).toEqual(["Mån", "Ons", "Fre"]);
    expect(rows.every((r) => r.created_at === "2026-12-07T12:00:00.000Z")).toBe(true);
    expect(out).toMatchObject({ id: "new-plan", startDate: "2026-12-07" });

    const profileUpdate = db.calls.find((c) => c.table === "profiles" && c.op === "update");
    expect(profileUpdate?.payload).toMatchObject({ plan_start_date: "2026-12-07", plan_start_calibrated: true });
  });

  it("rör inte kalendern om den nya planen inte får sparas (t.ex. inte hedersmedlem)", async () => {
    db.responses["ai_training_plans.insert"] = { data: null, error: { message: "new row violates row-level security policy", code: "42501" } };
    await expect(saveApprovedPlan("u1", profile, makePlan(4, 3), "2026-12-07")).rejects.toMatchObject({ code: "42501" });
    expect(replacePlanRows).not.toHaveBeenCalled();
  });

  it("återställer den nya planen till ersatt om kalendern inte kunde sparas", async () => {
    db.responses["ai_training_plans.insert"] = { data: { id: "new-plan" }, error: null };
    replacePlanRows.mockRejectedValueOnce(new Error("nätverk"));
    await expect(saveApprovedPlan("u1", profile, makePlan(4, 3), "2026-12-07")).rejects.toThrow("nätverk");
    const rollback = db.calls.filter((c) => c.table === "ai_training_plans" && c.op === "update").pop();
    expect(rollback?.filters).toEqual([["eq", "id", "new-plan"]]);
  });
});

describe("Veckojustering vid appstart", () => {
  const active = (lastAdjusted = 0) => ({
    data: { id: "p1", profile, plan: makePlan(4, 3), weekdays: ["Mån", "Ons", "Fre"], start_date: "2026-12-07", last_adjusted_week: lastAdjusted, created_at: "x" },
    error: null,
  });
  const squatSession = (day: string) => ({
    id: `a-${day}`,
    source: { kind: "active", planIds: [] },
    week: 1,
    day,
    date: null,
    name: "Pass",
    details: "",
    completion: { logged_weights: { "__setdata__Knäböj": JSON.stringify([{ kg: "60", reps: "8" }, { kg: "60", reps: "8" }, { kg: "60", reps: "8" }]), "__sets__Knäböj": "111" } },
    exercises: [{ name: "Knäböj", sets: [{ kg: "60", reps: "8" }, { kg: "60", reps: "8" }, { kg: "60", reps: "8" }], info: null }],
    setCount: 3, volume: 1440, distanceKm: null, tempo: null, pulse: null,
  });

  it("justerar förra veckan en gång, skriver bara framtida oredigerade rader och sparar notisen", async () => {
    db.responses["ai_training_plans.select"] = active();
    db.responses["profiles.select"] = { data: { plan_start_date: "2026-12-07" }, error: null };
    history.sessions = [squatSession("Mån"), squatSession("Ons"), squatSession("Fre")];
    const changes = await runWeeklyAdjustmentIfDue("u1", "2026-12-15"); // tisdag vecka 2
    expect(changes?.[0]).toContain("Knäböj: alla set klara – vikten höjs från 60 till 62,5 kg");

    const claim = db.calls.find((c) => c.table === "ai_plan_adjustments" && c.op === "insert");
    expect(claim?.payload).toMatchObject({ plan_id: "p1", week: 1, seen_at: null });

    const rowUpdates = db.calls.filter((c) => c.table === "workout_plans" && c.op === "update");
    const days = rowUpdates.map((c) => `${c.filters.find((f) => f[1] === "week")![2]}-${c.filters.find((f) => f[1] === "day")![2]}`);
    expect(days[0]).toBe("2-Ons"); // måndag vecka 2 har redan passerat
    expect(days).not.toContain("2-Mån");
    expect(rowUpdates.every((c) => c.filters.some((f) => f[1] === "details" && String(f[2]).includes("@ 60 kg")))).toBe(true);

    const planUpdate = db.calls.filter((c) => c.table === "ai_training_plans" && c.op === "update").pop();
    expect(planUpdate?.payload).toMatchObject({ last_adjusted_week: 1 });
  });

  it("gör inget om veckan redan är justerad på en annan enhet", async () => {
    db.responses["ai_training_plans.select"] = active();
    db.responses["profiles.select"] = { data: { plan_start_date: "2026-12-07" }, error: null };
    db.responses["ai_plan_adjustments.insert"] = { data: null, error: { code: "23505", message: "duplicate key" } };
    history.sessions = [squatSession("Mån")];
    expect(await runWeeklyAdjustmentIfDue("u1", "2026-12-15")).toBeNull();
    expect(db.calls.some((c) => c.table === "workout_plans")).toBe(false);
  });

  it("gör inget om användaren bytt till ett annat schema eller om veckan redan justerats", async () => {
    db.responses["ai_training_plans.select"] = active();
    db.responses["profiles.select"] = { data: { plan_start_date: "2026-11-01" }, error: null };
    expect(await runWeeklyAdjustmentIfDue("u1", "2026-12-15")).toBeNull();
    db.responses["ai_training_plans.select"] = active(1);
    db.responses["profiles.select"] = { data: { plan_start_date: "2026-12-07" }, error: null };
    expect(await runWeeklyAdjustmentIfDue("u1", "2026-12-16")).toBeNull();
    expect(db.calls.some((c) => c.table === "ai_plan_adjustments")).toBe(false);
  });
});

describe("Behörighet på servern", () => {
  const fn = readFileSync("supabase/functions/ai-coach/index.ts", "utf8");
  const sql = readFileSync("supabase/migrations/20261209090000_ai_coach.sql", "utf8");

  it("edge-funktionen kontrollerar hedersmedlemskap innan något AI-anrop görs", () => {
    const serve = fn.indexOf("Deno.serve(");
    const handler = fn.slice(serve);
    const gate = handler.indexOf("hasCoachAccess(acc)");
    expect(serve).toBeGreaterThan(0);
    expect(gate).toBeGreaterThan(0);
    expect(handler.indexOf("get_my_access_status")).toBeLessThan(gate);
    // generate startar planbygget först efter grinden
    expect(handler.indexOf("keepaliveJsonResponse((signal) => buildPlan")).toBeGreaterThan(gate);
    // intervju och sammanfattning anropar AI:n först efter grinden
    for (const m of handler.matchAll(/await aiJson/g)) expect(m.index!).toBeGreaterThan(gate);
    // planbygget (buildPlan) nås bara via generate efter grinden
    expect(fn.slice(0, serve)).not.toContain("Deno.serve");
    expect(fn).toContain('code: "not_honorary" }, 403');
    expect(fn).toContain("MAX_BODY_BYTES");
    expect(fn).toContain("rate_limited");
  });

  it("tabellerna har RLS och kräver hedersmedlemskap för att skriva", () => {
    for (const t of ["ai_training_plans", "ai_plan_adjustments", "workout_summaries", "ai_coach_events"]) {
      expect(sql).toContain(`ALTER TABLE public.${t} ENABLE ROW LEVEL SECURITY`);
    }
    expect(sql.match(/WITH CHECK \(user_id = auth\.uid\(\) AND public\.is_honorary_member\(auth\.uid\(\)\)/g)?.length).toBeGreaterThanOrEqual(4);
    expect(sql).toContain("WHERE status = 'active'");
    expect(sql).toContain("UNIQUE (plan_id, week)");
  });
});
