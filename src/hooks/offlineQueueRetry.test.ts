import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ upsert: vi.fn(), toastError: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    auth: { getSession: async () => ({ data: { session: { user: { id: "u1" } } } }) },
    from: () => ({ upsert: mocks.upsert }),
  },
}));
vi.mock("sonner", () => ({ toast: { error: mocks.toastError, success: vi.fn() } }));

import { MAX_PERMANENT_REJECTIONS, flushQueue, getPendingRows, isPermanentWriteError, queueOfflineUpsert, dequeueOfflineUpsert } from "./useOfflineSync";

describe("isPermanentWriteError", () => {
  it("treats 4xx and constraint codes as permanent, network/5xx/429 as temporary", () => {
    expect(isPermanentWriteError({ code: "23514" }, 400)).toBe(true);
    expect(isPermanentWriteError({ code: "42501" }, 403)).toBe(true);
    expect(isPermanentWriteError({ code: "23505" })).toBe(true);
    expect(isPermanentWriteError({ message: "Failed to fetch" }, 0)).toBe(false);
    expect(isPermanentWriteError({ message: "boom" }, 503)).toBe(false);
    expect(isPermanentWriteError({ message: "slow down" }, 429)).toBe(false);
    expect(isPermanentWriteError(null)).toBe(false);
  });
});

describe("offline queue retries", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.clearAllMocks();
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(true);
  });

  const row = { id: "m1", user_id: "u1", log_date: "2026-12-06", item_name: "Ägg" };

  it("keeps a row after network errors, forever", async () => {
    mocks.upsert.mockResolvedValue({ error: { message: "Failed to fetch" }, status: 0 });
    queueOfflineUpsert("meal_logs", row, "id");
    for (let i = 0; i < MAX_PERMANENT_REJECTIONS + 2; i++) await flushQueue();
    expect(getPendingRows("meal_logs")).toHaveLength(1);
    expect(mocks.toastError).not.toHaveBeenCalled();
  });

  it("gives up after repeated permanent rejections and tells the user", async () => {
    mocks.upsert.mockResolvedValue({ error: { code: "23514", message: "violates check constraint" }, status: 400 });
    queueOfflineUpsert("meal_logs", row, "id");
    for (let i = 0; i < MAX_PERMANENT_REJECTIONS - 1; i++) {
      await flushQueue();
      expect(getPendingRows("meal_logs")).toHaveLength(1);
    }
    await flushQueue();
    expect(getPendingRows("meal_logs")).toHaveLength(0);
    expect(mocks.toastError).toHaveBeenCalledTimes(1);
    expect(String(mocks.toastError.mock.calls[0][0])).toMatch(/en måltid/);
  });

  it("does not resurrect a row that was removed while the flush was running", async () => {
    let release: (v: unknown) => void = () => {};
    mocks.upsert.mockImplementation(() => new Promise((resolve) => { release = resolve; }));
    queueOfflineUpsert("meal_logs", row, "id");
    const flushing = flushQueue();
    await vi.waitFor(() => expect(mocks.upsert).toHaveBeenCalled());
    dequeueOfflineUpsert("meal_logs", { id: "m1" });
    release({ error: { message: "Failed to fetch" }, status: 0 });
    await flushing;
    expect(getPendingRows("meal_logs")).toHaveLength(0);
  });
});
