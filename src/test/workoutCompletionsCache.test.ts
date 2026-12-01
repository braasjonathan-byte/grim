import { describe, it, expect, vi, beforeEach } from "vitest";

const m = vi.hoisted(() => ({ calls: 0, rows: [] as any[] }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: () => {
      const q: any = {
        select: () => q, eq: () => q, order: () => q,
        range: (from: number, to: number) => { m.calls++; return Promise.resolve({ data: m.rows.slice(from, to + 1), error: null }); },
      };
      return q;
    },
  },
}));

import { fetchOwnCompletions, invalidateOwnCompletions } from "@/lib/workoutCompletionsCache";

describe("gemensam cache för träningshistoriken", () => {
  beforeEach(() => { m.calls = 0; m.rows = [{ id: "a", done: true, logged_weights: { x: 1 } }]; invalidateOwnCompletions(); });

  it("samtidiga anrop delar en hämtning", async () => {
    const [a, b, c] = await Promise.all([fetchOwnCompletions("u"), fetchOwnCompletions("u"), fetchOwnCompletions("u")]);
    expect(m.calls).toBe(1);
    expect(a.data).toHaveLength(1);
    expect(b.data).toEqual(c.data);
  });

  it("varje vy får en egen kopia", async () => {
    const a = await fetchOwnCompletions("u");
    (a.data![0].logged_weights as any).x = 99;
    const b = await fetchOwnCompletions("u");
    expect((b.data![0].logged_weights as any).x).toBe(1);
  });

  it("skrivning (event) och fresh hämtar på nytt", async () => {
    await fetchOwnCompletions("u");
    window.dispatchEvent(new CustomEvent("grim:workouts-changed"));
    await fetchOwnCompletions("u");
    expect(m.calls).toBe(2);
    await fetchOwnCompletions("u", { fresh: true });
    expect(m.calls).toBe(3);
  });

  it("paginerar förbi 1000 rader", async () => {
    m.rows = Array.from({ length: 2500 }, (_, i) => ({ id: String(i), done: true }));
    const r = await fetchOwnCompletions("u");
    expect(r.data).toHaveLength(2500);
    expect(m.calls).toBe(3);
  });
});
