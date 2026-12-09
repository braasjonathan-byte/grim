import { describe, expect, it } from "vitest";
import { repairAiPlan, validateAiPlan } from "../../supabase/functions/_shared/aiCoachCore";

const ex = (o: Record<string, unknown> = {}) => ({ name: "Knäböj", sets: 3, reps: "8", load_kg: 60, cardio: null, reason: "Grundstyrka.", ...o });
const sess = (o: Record<string, unknown> = {}) => ({ slot: 1, name: "Ben", kind: "styrka", duration_min: 60, reason: "Bra start.", exercises: [ex()], ...o });
const wk = (n: number, o: Record<string, unknown> = {}) => ({ week: n, type: "normal", focus: "Bygg", sessions: [sess()], ...o });

describe("AI-plan: småfel rättas i koden", () => {
  it("rättar tal som text, för långa texter, saknade motiveringar och fel numrering", () => {
    const raw = {
      title: "T".repeat(120),
      summary: "",
      weeks: [
        { week: 0, type: "Uppbyggnad", focus: "x", sessions: [sess({ slot: 3, duration_min: "60 min", reason: "", exercises: [ex({ sets: "4", load_kg: "62,5 kg", reason: "", name: "Knäböj — tung" })] })] },
        wk(7),
      ],
    };
    const { plan } = repairAiPlan(raw, 3);
    const v = validateAiPlan(plan, 3);
    expect(v.ok).toBe(true);
    if (!v.ok) return;
    expect(v.value.title.length).toBeLessThanOrEqual(80);
    expect(v.value.weeks.map((w) => w.week)).toEqual([1, 2]);
    const s = v.value.weeks[0].sessions[0];
    expect(s.slot).toBe(1);
    expect(s.duration_min).toBe(60);
    expect(s.reason).toBeTruthy();
    expect(s.exercises[0]).toMatchObject({ sets: 4, load_kg: 62.5 });
    expect(s.exercises[0].reason).toBeTruthy();
    expect(s.exercises[0].name).not.toMatch(/—/);
  });

  it("lägger till avlastningsvecka och testvecka när de saknas", () => {
    const raw = { title: "Plan", summary: "S", weeks: Array.from({ length: 8 }, (_, i) => wk(i + 1)) };
    const { plan, fixes } = repairAiPlan(raw, 3);
    const v = validateAiPlan(plan, 3);
    expect(v.ok).toBe(true);
    if (!v.ok) return;
    const types = v.value.weeks.map((w) => w.type);
    expect(types).toContain("avlastning");
    expect(types).toContain("test");
    expect(fixes).toEqual(expect.arrayContaining(["avlastningsvecka tillagd", "testvecka tillagd"]));
  });

  it("känner igen engelska veckotyper och tar bort extra pass", () => {
    const raw = { title: "Plan", summary: "S", weeks: [wk(1, { type: "Deload" }), wk(2, { type: "Test week", sessions: [sess(), sess(), sess(), sess()] }), wk(3), wk(4)] };
    const { plan } = repairAiPlan(raw, 3);
    const v = validateAiPlan(plan, 3);
    expect(v.ok).toBe(true);
    if (!v.ok) return;
    expect(v.value.weeks[0].type).toBe("avlastning");
    expect(v.value.weeks[1].type).toBe("test");
    expect(v.value.weeks[1].sessions).toHaveLength(3);
  });

  it("låter en redan giltig plan vara oförändrad", () => {
    const raw = { title: "Plan", summary: "S", weeks: [wk(1), wk(2), wk(3), wk(4, { type: "avlastning" })] };
    const { plan } = repairAiPlan(raw, 3);
    expect(plan).toEqual(raw);
  });
});

describe("AI-plan: fler småfel", () => {
  it("numrerar om slot när ett tomt pass tas bort", () => {
    const raw = { title: "P", summary: "S", weeks: [wk(1, { sessions: [sess({ exercises: [] }), sess(), sess()] }), wk(2), wk(3)] };
    const { plan } = repairAiPlan(raw, 3);
    const v = validateAiPlan(plan, 3);
    expect(v.ok).toBe(true);
    if (!v.ok) return;
    expect(v.value.weeks[0].sessions.map((s) => s.slot)).toEqual([1, 2]);
  });

  it("packar upp en plan som ligger i ett omslag", () => {
    const raw = { plan: { title: "P", summary: "S", weeks: [wk(1), wk(2)] } };
    const v = validateAiPlan(repairAiPlan(raw, 3).plan, 3);
    expect(v.ok).toBe(true);
  });

  it("lägger till testvecka även om alla veckor är avlastning", () => {
    const raw = { title: "P", summary: "S", weeks: Array.from({ length: 7 }, (_, i) => wk(i + 1, { type: "avlastning" })) };
    const v = validateAiPlan(repairAiPlan(raw, 3).plan, 3);
    expect(v.ok).toBe(true);
    if (!v.ok) return;
    expect(v.value.weeks.some((w) => w.type === "test")).toBe(true);
  });

  it("gör övningar som bara är text till övningsobjekt", () => {
    const raw = { title: "P", summary: "S", weeks: [wk(1, { sessions: [sess({ exercises: ["Löpning"] })] })] };
    const v = validateAiPlan(repairAiPlan(raw, 3).plan, 3);
    expect(v.ok).toBe(true);
  });
});
