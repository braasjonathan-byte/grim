import { describe, it, expect } from "vitest";
import { buildPrIndex, isPrWeight, signedBwLoad, hasAssistedSets } from "@/lib/prBadges";
import { suggestFromRpe } from "@/lib/progression";
import { summarizeCompletion } from "@/lib/workoutSummary";

const session = (name: string, kgs: string[], mode?: "sub" | "add") => ({
  logged_weights: {
    [`__setdata__${name}`]: JSON.stringify(kgs.map((kg) => ({ kg, reps: "8" }))),
    [`__sets__${name}`]: kgs.map(() => "1").join(""),
    ...(mode ? { [`__bw_mode__${name}`]: mode } : {}),
  },
});

describe("assisterade Pull-Ups/Dips", () => {
  it("signerad last: minusläge och negativ vikt blir assistans", () => {
    expect(signedBwLoad(20, "sub")).toBe(-20);
    expect(signedBwLoad(-20, null)).toBe(-20);
    expect(signedBwLoad(10, "add")).toBe(10);
    expect(signedBwLoad(15, null, "Assisterade Pull-Ups")).toBe(-15);
  });

  it("negativ vikt: mindre hjälp är PR, mer hjälp är det inte", () => {
    const idx = buildPrIndex([session("Pull-Ups", ["-30"]), session("Pull-Ups", ["-20"])]);
    expect(isPrWeight(idx, "Pull-Ups", "-20")).toBe(true);
    expect(isPrWeight(idx, "Pull-Ups", "-30")).toBe(false);
  });

  it("minusläge med positiv kg: 10 kg hjälp slår 20 kg hjälp", () => {
    const idx = buildPrIndex([session("Dips", ["20"], "sub"), session("Dips", ["10"], "sub")]);
    expect(isPrWeight(idx, "Dips", "10", "sub")).toBe(true);
    expect(isPrWeight(idx, "Dips", "20", "sub")).toBe(false);
  });

  it("mer hjälp än tidigare ger aldrig PR", () => {
    const idx = buildPrIndex([session("Dips", ["10"], "sub"), session("Dips", ["25"], "sub")]);
    expect(isPrWeight(idx, "Dips", "25", "sub")).toBe(false);
    expect(isPrWeight(idx, "Dips", "10", "sub")).toBe(true);
  });

  it("från assistans till extravikt räknas som framsteg", () => {
    const idx = buildPrIndex([session("Pull-Ups", ["-10"]), session("Pull-Ups", ["5"], "add")]);
    expect(isPrWeight(idx, "Pull-Ups", "5", "add")).toBe(true);
    expect(isPrWeight(idx, "Pull-Ups", "-10")).toBe(false);
  });

  it("vanliga övningar fungerar som förut", () => {
    const idx = buildPrIndex([session("Bänkpress", ["80"]), session("Bänkpress", ["90"])]);
    expect(isPrWeight(idx, "Bänkpress", "90")).toBe(true);
    expect(isPrWeight(idx, "Bänkpress", "80")).toBe(false);
    expect(isPrWeight(idx, "Bänkpress", "")).toBe(false);
  });

  it("RPE-förslag i minusläge minskar hjälpen vid lågt RPE", () => {
    const s = suggestFromRpe([{ kg: -20, reps: 8 }], [6], { assisted: true })!;
    expect(s.kg).toBe(-17.5);
    expect(s.label).toContain("hjälp");
  });

  it("RPE-förslag vid max-RPE ger mer hjälp, inte mindre", () => {
    const s = suggestFromRpe([{ kg: -20, reps: 8 }], [10], { assisted: true })!;
    expect(s.kg).toBeLessThan(-20);
  });

  it("RPE-förslag går till utan hjälp när hjälpen är liten", () => {
    expect(suggestFromRpe([{ kg: -2.5, reps: 8 }], [6], { assisted: true })!.kg).toBe(0);
  });

  it("passets PR och volym räknar inte assistans som lyft vikt", () => {
    const prev = session("Dips", ["20"], "sub");
    const cur = session("Dips", ["15"], "sub");
    const idx = buildPrIndex([prev, cur]);
    const sum = summarizeCompletion(cur.logged_weights, idx);
    expect(sum.prExercises).toContain("Dips");
    expect(sum.volumeKg).toBe(0);
    const worse = session("Dips", ["30"], "sub");
    const idx2 = buildPrIndex([prev, worse]);
    expect(summarizeCompletion(worse.logged_weights, idx2).prExercises).not.toContain("Dips");
  });

  it("hasAssistedSets hittar minusläge per set", () => {
    expect(hasAssistedSets({ "__bw_mode__Dips__1": "sub" }, "Dips")).toBe(true);
    expect(hasAssistedSets({ "__bw_mode__Dips": "add" }, "Dips")).toBe(false);
  });
});
