import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

const mocks = vi.hoisted(() => ({
  insert: vi.fn(),
  upsert: vi.fn(),
  del: vi.fn(),
  update: vi.fn(),
  toastError: vi.fn(),
  toastSuccess: vi.fn(),
}));

vi.mock("sonner", () => ({ toast: { error: mocks.toastError, success: mocks.toastSuccess } }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: () => ({
      insert: mocks.insert,
      upsert: mocks.upsert,
      delete: () => ({ in: mocks.del }),
      update: () => ({ eq: mocks.update }),
    }),
    auth: { getSession: async () => ({ data: { session: null } }) },
  },
}));

import { insertMealLogs, deleteMealLogs, saveWater, pendingWater, withPendingMealLogs, isNetworkError, updateMealLog, renamePendingMealType } from "@/lib/offlineNutrition";
import { getPendingRows, queueOfflineUpsert } from "@/hooks/useOfflineSync";

const setOnline = (v: boolean) => Object.defineProperty(navigator, "onLine", { value: v, configurable: true });

describe("Kost och vatten offline", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.clearAllMocks();
    setOnline(true);
  });
  afterEach(() => setOnline(true));

  it("måltid offline köas med klient-id och visas i dagens lista", async () => {
    setOnline(false);
    const r = await insertMealLogs({ user_id: "u1", log_date: "2026-12-01", meal_type: "Lunch", item_name: "Ägg", kcal: 140 });
    expect(r.queued).toBe(true);
    expect(r.error).toBeNull();
    expect(r.data?.[0].id).toMatch(/^[0-9a-f-]{36}$/);
    expect(mocks.insert).not.toHaveBeenCalled();
    const pending = getPendingRows("meal_logs");
    expect(pending).toHaveLength(1);
    expect(withPendingMealLogs([], "u1", "2026-12-01")).toHaveLength(1);
    expect(withPendingMealLogs([], "u1", "2026-12-02")).toHaveLength(0);
  });

  it("nätverksfel online köas också, valideringsfel gör det inte", async () => {
    mocks.insert.mockResolvedValueOnce({ error: { message: "TypeError: Failed to fetch" } });
    const a = await insertMealLogs({ user_id: "u1", log_date: "2026-12-01", item_name: "A" });
    expect(a.queued).toBe(true);
    mocks.insert.mockResolvedValueOnce({ error: { message: "new row violates row-level security policy" } });
    const b = await insertMealLogs({ user_id: "u1", log_date: "2026-12-01", item_name: "B" });
    expect(b.queued).toBe(false);
    expect(b.error).not.toBeNull();
    expect(getPendingRows("meal_logs")).toHaveLength(1);
  });

  it("online sparas direkt med samma id", async () => {
    mocks.insert.mockResolvedValueOnce({ error: null });
    const r = await insertMealLogs([{ user_id: "u1", item_name: "A" }, { user_id: "u1", item_name: "B" }]);
    expect(r.queued).toBe(false);
    expect(r.data).toHaveLength(2);
    const sent = mocks.insert.mock.calls[0][0];
    expect(sent.map((x: any) => x.id)).toEqual(r.data!.map((x) => x.id));
  });

  it("ångra en köad måltid tar bort den ur kön utan nätanrop", async () => {
    setOnline(false);
    const r = await insertMealLogs({ user_id: "u1", log_date: "2026-12-01", item_name: "A" });
    await deleteMealLogs(r.data!.map((x) => x.id));
    expect(getPendingRows("meal_logs")).toHaveLength(0);
    expect(mocks.del).not.toHaveBeenCalled();
  });

  it("vatten offline: bara senaste värdet per dag ligger i kön", async () => {
    setOnline(false);
    await saveWater("u1", "2026-12-01", 250);
    await saveWater("u1", "2026-12-01", 750);
    expect(getPendingRows("water_logs")).toHaveLength(1);
    expect(pendingWater("u1", "2026-12-01")).toBe(750);
  });

  it("isNetworkError känner igen fetch-fel", () => {
    expect(isNetworkError({ message: "Failed to fetch" })).toBe(true);
    expect(isNetworkError({ message: "duplicate key" })).toBe(false);
  });

  it("full lagring: kön säger till användaren i stället för att krascha", () => {
    const spy = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new DOMException("full", "QuotaExceededError"); });
    let ok = true;
    expect(() => { ok = queueOfflineUpsert("workout_completions", { user_id: "u1", week: 1, day: "Mån" }, "user_id,week,day"); }).not.toThrow();
    expect(ok).toBe(false);
    expect(mocks.toastError).toHaveBeenCalled();
    spy.mockRestore();
  });
});

describe("Ändra måltidsposter offline", () => {
  beforeEach(() => { localStorage.clear(); vi.clearAllMocks(); setOnline(true); });
  afterEach(() => setOnline(true));
  const base = { id: "11111111-1111-4111-8111-111111111111", user_id: "u1", log_date: "2026-12-06", meal_type: "Lunch", item_name: "Ägg", amount: 100, unit: "g", kcal: 140 };

  it("uppdaterar en post som bara finns i kön i stället för att anropa servern", async () => {
    setOnline(false);
    await insertMealLogs({ ...base });
    const r = await updateMealLog({ ...base }, { amount: 200, kcal: 280 });
    expect(r.error).toBeNull();
    const pending = getPendingRows("meal_logs");
    expect(pending).toHaveLength(1);
    expect(pending[0]).toMatchObject({ id: base.id, amount: 200, kcal: 280 });
    expect(mocks.update).not.toHaveBeenCalled();
  });

  it("köar hela raden med ändringen vid nätfel och låter den köade versionen synas", async () => {
    mocks.update.mockResolvedValueOnce({ error: { message: "TypeError: Failed to fetch" } });
    const r = await updateMealLog({ ...base }, { meal_type: "Middag" });
    expect(r.queued).toBe(true);
    const shown = withPendingMealLogs([{ ...base }], "u1", "2026-12-06");
    expect(shown).toHaveLength(1);
    expect(shown[0]).toMatchObject({ meal_type: "Middag" });
  });

  it("uppdaterar direkt på servern när det går, och rapporterar riktiga fel", async () => {
    mocks.update.mockResolvedValueOnce({ error: null });
    expect((await updateMealLog({ ...base }, { amount: 150 })).queued).toBe(false);
    expect(getPendingRows("meal_logs")).toHaveLength(0);
    mocks.update.mockResolvedValueOnce({ error: { message: "new row violates row-level security policy" } });
    const bad = await updateMealLog({ ...base }, { amount: 150 });
    expect(bad.error).not.toBeNull();
    expect(getPendingRows("meal_logs")).toHaveLength(0);
  });

  it("byter namn på köade poster när en måltid döps om", async () => {
    setOnline(false);
    await insertMealLogs({ ...base });
    renamePendingMealType("u1", "Lunch", "Fika");
    expect(getPendingRows("meal_logs")[0]).toMatchObject({ meal_type: "Fika" });
  });
});
