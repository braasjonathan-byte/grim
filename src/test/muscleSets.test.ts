import { describe, it, expect } from "vitest";
import { countSetsByRegion, weekStartOf, regionsForExercise } from "@/lib/untrainedMuscles";

const comp = (sets: Record<string, number>, extra: Record<string, string> = {}) => ({
  done: true,
  logged_weights: {
    ...Object.fromEntries(Object.entries(sets).flatMap(([name, n]) => [
      [`__setdata__${name}`, JSON.stringify(Array.from({ length: n }, () => ({ kg: "50", reps: "8" })))],
      [`__sets__${name}`, "1".repeat(n)],
    ])),
    ...extra,
  },
});

describe("set per muskelgrupp och vecka", () => {
  it("bänkpress: bröst räknas fullt, sekundära muskler som ½ set", () => {
    const r = countSetsByRegion([comp({ "Bänkpress": 4 })]);
    expect(r.chest).toBe(4);
    const sec = regionsForExercise("Bänkpress").secondary;
    expect(sec.length).toBeGreaterThan(0);
    for (const s of sec) expect(r[s]).toBe(2);
  });

  it("summerar över flera pass och hoppar över ej klara pass", () => {
    const r = countSetsByRegion([comp({ "Bänkpress": 3 }), comp({ "Bänkpress": 2 }), { ...comp({ "Bänkpress": 5 }), done: false }]);
    expect(r.chest).toBe(5);
  });

  it("uppvärmningsset och ej avbockade set räknas inte", () => {
    const c = comp({ "Knäböj": 3 });
    (c.logged_weights as Record<string, string>)["__sets__Knäböj"] = "110";
    (c.logged_weights as Record<string, string>)["__settypes__Knäböj"] = "w";
    const r = countSetsByRegion([c]);
    expect(r.quads).toBe(1);
  });

  it("egen övning använder sin muskelgrupp", () => {
    const r = countSetsByRegion([comp({ "Min specialövning": 3 })], [{ name: "Min specialövning", muscle_group: "Bröst" }]);
    expect(r.chest).toBe(3);
  });

  it("veckan börjar på måndag", () => {
    const w = weekStartOf(new Date(2026, 11, 3)); // torsdag 3 dec 2026
    expect(w.getDay()).toBe(1);
    expect(w.getDate()).toBe(30);
  });
});
