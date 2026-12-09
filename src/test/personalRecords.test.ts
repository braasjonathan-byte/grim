import { describe, expect, it } from "vitest";
import { buildExerciseRecords, recordDateKey } from "@/lib/personalRecords";
import { formatLoadLabel } from "@/lib/prBadges";

const setdata = (name: string, kgs: string[], mode?: "sub" | "add") => ({
  [`__setdata__${name}`]: JSON.stringify(kgs.map((kg) => ({ kg, reps: "8" }))),
  [`__sets__${name}`]: kgs.map(() => "1").join(""),
  ...(mode ? { [`__bw_mode__${name}`]: mode } : {}),
});

describe("recordDateKey", () => {
  it("fristående pass använder datumet i day, inte updated_at", () => {
    const key = recordDateKey(
      { week: 0, day: "2026-07-01_abc", updated_at: "2026-07-20T18:00:00Z", logged_weights: {} },
      null,
    );
    expect(key).toBe("2026-07-01");
  });

  it("planpass räknas på schemalagd dag från planstart", () => {
    // planStart lördag 2026-06-27 → vecka 1 måndag är 22 juni? 
    // getMonday of 2026-06-27 (Saturday) is 2026-06-22. Week 2 Thursday = 2026-07-02.
    const key = recordDateKey(
      { week: 2, day: "Tors", updated_at: "2026-08-01T12:00:00Z", logged_weights: {} },
      "2026-06-27",
    );
    expect(key).toBe("2026-07-02");
  });

  it("arkiverade pass använder sin egen planstart, inte den nuvarande", () => {
    expect(recordDateKey({
      week: 2, day: "Tors", archived_plan_start_date: "2026-06-27",
      updated_at: "2026-10-01T12:00:00Z", logged_weights: {},
    }, "2026-09-05")).toBe("2026-07-02");
  });

  it("arkiv utan planstart använder sparat datum, inte den nuvarande planen", () => {
    expect(recordDateKey({
      week: 2, day: "Tors", archived_plan_start_date: null,
      updated_at: "2026-07-02T12:00:00Z", logged_weights: {},
    }, "2026-09-05")).toBe("2026-07-02");
  });
});

describe("buildExerciseRecords assistans", () => {
  it("räknar mindre hjälp som bättre rekord", () => {
    const rows = [
      { week: 0, day: "2026-07-01", updated_at: "2026-07-01T10:00:00Z", logged_weights: setdata("Pull-Ups", ["-30"]) },
      { week: 0, day: "2026-07-08", updated_at: "2026-07-08T10:00:00Z", logged_weights: setdata("Pull-Ups", ["-20"]) },
    ];
    const recs = buildExerciseRecords(rows, null);
    expect(recs).toHaveLength(1);
    expect(recs[0].weight).toBe(-20);
    expect(recs[0].signed).toBe(true);
    expect(recs[0].date).toBe("2026-07-08");
    expect(recs[0].previousBest).toBe(-30);
  });

  it("hoppar inte över assistans (tidigare maxKg <= 0)", () => {
    const recs = buildExerciseRecords([
      { week: 0, day: "2026-07-01", logged_weights: setdata("Assisterade Dips", ["20"], "sub") },
    ], null);
    expect(recs[0].weight).toBe(-20);
    expect(recs[0].signed).toBe(true);
  });

  it("ett senare redigerat äldre pass tar inte över rekorddatumet", () => {
    const rows = [
      { week: 0, day: "2026-07-08", updated_at: "2026-07-08T10:00:00Z", logged_weights: setdata("Bänkpress", ["90"]) },
      { week: 0, day: "2026-07-01", updated_at: "2026-07-20T18:00:00Z", logged_weights: setdata("Bänkpress", ["80"]) },
    ];
    const recs = buildExerciseRecords(rows, null);
    expect(recs[0].weight).toBe(90);
    expect(recs[0].date).toBe("2026-07-08");
    expect(recs[0].previousBest).toBe(80);
  });

  it("ordnar arkiverade och aktiva planers rekord efter respektive passdatum", () => {
    const recs = buildExerciseRecords([
      { week: 2, day: "Tors", archived_plan_start_date: "2026-06-27", updated_at: "2026-10-01T12:00:00Z", logged_weights: setdata("Bänkpress", ["80"]) },
      { week: 1, day: "Mån", updated_at: "2026-08-31T12:00:00Z", logged_weights: setdata("Bänkpress", ["90"]) },
    ], "2026-09-05");
    expect(recs[0].weight).toBe(90);
    expect(recs[0].date).toBe("2026-08-31");
    expect(recs[0].previousBest).toBe(80);
  });
});

describe("formatLoadLabel", () => {
  it("visar hjälp, kroppsvikt och vanlig vikt", () => {
    expect(formatLoadLabel(-20, 8)).toBe("20 kg hjälp × 8");
    expect(formatLoadLabel(0, 10)).toBe("BW × 10");
    expect(formatLoadLabel(80, 5)).toBe("80 kg × 5");
    expect(formatLoadLabel(82.5)).toBe("82,5 kg");
  });
});
