import { render, waitFor } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import PersonalRecords from "@/components/PersonalRecords";
import type { ExerciseRecord } from "@/lib/personalRecords";

const observed = vi.hoisted(() => ({ records: [] as ExerciseRecord[] }));

vi.mock("@/lib/personalRecords", async (importOriginal) => {
  const original = await importOriginal<typeof import("@/lib/personalRecords")>();
  return {
    ...original,
    buildExerciseRecords: (...args: Parameters<typeof original.buildExerciseRecords>) => {
      observed.records = original.buildExerciseRecords(...args);
      return observed.records;
    },
  };
});

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: (table: string) => ({
      select: (columns: string) => {
        const rows: Record<string, Record<string, unknown>[]> = {
          profiles: [{ gender: null, plan_start_date: "2026-09-05" }],
          workout_completions: [{ week: 1, day: "Mån", done: true, updated_at: "2026-08-31T12:00:00Z", logged_weights: { "Bänkpress": 90 } }],
          archived_plans: [{
            plan_start_date: "2026-06-27", archived_at: "2026-10-01T12:00:00Z",
            completion_data: [{ week: 2, day: "Tors", done: true, updated_at: "2026-10-01T12:00:00Z", logged_weights: { "Bänkpress": 80 } }],
          }],
        };
        // Model the real API: unselected columns are not returned.
        const data = (rows[table] || []).map((row) => Object.fromEntries(
          columns.split(",").map((key) => key.trim()).map((key) => [key, row[key]]),
        ));
        const query = Object.assign(Promise.resolve({ data, error: null }), {
          eq: () => query,
          order: () => query,
          single: () => Promise.resolve({ data: data[0] || null, error: null }),
        });
        return query;
      },
    }),
  },
}));

it("laddar arkivets planstart så personbästat jämförs med det verkliga äldre rekordet", async () => {
  render(<PersonalRecords userId="archive-date-test" />);
  await waitFor(() => {
    expect(observed.records).toHaveLength(1);
    expect(observed.records[0].date).toBe("2026-08-31");
    expect(observed.records[0].weight).toBe(90);
    expect(observed.records[0].previousBest).toBe(80);
  });
});