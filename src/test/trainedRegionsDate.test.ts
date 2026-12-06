import { describe, it, expect, vi } from "vitest";

const mocks = vi.hoisted(() => ({ completions: [] as unknown[] }));
vi.mock("@/lib/workoutCompletionsCache", () => ({
  fetchOwnCompletions: vi.fn(async () => ({ data: mocks.completions, error: null })),
}));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { from: () => ({ select: () => ({ eq: async () => ({ data: [], error: null }), then: undefined }) }) },
}));
import { loadTrainedRegions } from "@/lib/untrainedMuscles";
import { toLocalDateKey } from "@/lib/dateUtils";

const daysAgo = (n: number) => { const d = new Date(); d.setDate(d.getDate() - n); return d; };

describe("loadTrainedRegions räknar på passets datum", () => {
  it("ett gammalt pass som redigerats idag räknas inte som tränat de senaste 7 dagarna", async () => {
    mocks.completions = [{
      done: true, week: 0, day: `${toLocalDateKey(daysAgo(20))}`, updated_at: new Date().toISOString(),
      logged_weights: { Bänkpress: "100" },
    }];
    expect((await loadTrainedRegions("u1")).size).toBe(0);
  });
  it("ett pass från i förrgår räknas", async () => {
    mocks.completions = [{
      done: true, week: 0, day: `${toLocalDateKey(daysAgo(2))}`, updated_at: daysAgo(0).toISOString(),
      logged_weights: { Bänkpress: "100" },
    }];
    expect((await loadTrainedRegions("u1")).has("chest")).toBe(true);
  });
});
