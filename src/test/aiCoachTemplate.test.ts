import { describe, expect, it } from "vitest";
import { validateAiPlan } from "../../supabase/functions/_shared/aiCoachCore";
import { TEMPLATE_SCHEMA, buildPlanFromTemplate, expandTemplate, normalizeTemplate, scaleCardio } from "../../supabase/functions/_shared/aiCoachTemplate";

const strength = (o: Record<string, unknown> = {}) => ({
  name: "Underkropp", kind: "styrka", duration_min: 60, reason: "Bygger bas.",
  exercises: [
    { name: "Knäböj", sets: 4, reps: "8", load_kg: 60, cardio: null, reason: "Ben." },
    { name: "Marklyft", sets: 3, reps: "6", load_kg: 80, cardio: null, reason: "Rygg." },
  ],
  ...o,
});
const cardio = (o: Record<string, unknown> = {}) => ({
  name: "Distans", kind: "kondition", duration_min: 60, reason: "Uthållighet.",
  exercises: [{ name: "Cykling", sets: 1, reps: "", load_kg: null, cardio: "60 min lugnt", reason: "Bas." }],
  ...o,
});
const base = (o: Record<string, unknown> = {}) => ({
  title: "Mot loppet", summary: "En plan.", total_weeks: 12, deload_weeks: [4, 8, 12], test_weeks: [10],
  phases: [
    { name: "Bas", start_week: 1, end_week: 6, focus: "Bygg bas", weekly_progress_pct: 5, sessions: [strength(), cardio(), cardio({ name: "Långpass", duration_min: 90 })] },
    { name: "Bygg", start_week: 7, end_week: 12, focus: "Bygg fart", weekly_progress_pct: 3, sessions: [strength(), cardio(), cardio({ name: "Långpass" })] },
  ],
  test_sessions: [strength({ name: "Styrketest" }), cardio({ name: "Test" }), cardio({ name: "Lätt" })],
  ...o,
});

describe("Kompakt plan-mall expanderas till en giltig plan", () => {
  it("ger en schemagiltig plan med rätt veckotyper, motiveringar och progression", () => {
    const r = buildPlanFromTemplate(base(), 3);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(validateAiPlan(r.value, 3).ok).toBe(true);
    const w = r.value.weeks;
    expect(w).toHaveLength(12);
    expect(w.map((x) => x.type)).toEqual(["normal", "normal", "normal", "avlastning", "normal", "normal", "normal", "avlastning", "normal", "test", "normal", "avlastning"]);
    for (const wk of w) for (const s of wk.sessions) {
      expect(s.reason).toBeTruthy();
      for (const e of s.exercises) expect(e.reason).toBeTruthy();
    }
    // Progression: veckan efter är tyngre, avlastning lättare.
    const kg = (i: number) => w[i].sessions[0].exercises[0].load_kg!;
    expect(kg(1)).toBeGreaterThan(kg(0));
    expect(kg(2)).toBeGreaterThan(kg(1));
    expect(kg(3)).toBeLessThan(kg(2));
    expect(w[3].sessions[0].exercises[0].sets).toBeLessThan(w[2].sessions[0].exercises[0].sets);
    // Avlastning kortar konditionspasset, och passmallen från fasen används.
    expect(w[3].sessions[1].exercises[0].cardio).toMatch(/^\d+ min/);
    expect(parseInt(w[3].sessions[1].exercises[0].cardio!)).toBeLessThan(parseInt(w[2].sessions[1].exercises[0].cardio!));
    // Testveckan använder testpassen.
    expect(w[9].sessions[0].name).toBe("Styrketest");
    expect(w[9].focus).toMatch(/^Testvecka/);
    expect(w[3].focus).toMatch(/^Avlastning/);
    // Pass numreras 1..n
    expect(w[0].sessions.map((s) => s.slot)).toEqual([1, 2, 3]);
  });

  it("är mycket kortare än den expanderade planen", () => {
    const t = JSON.stringify(base());
    const r = buildPlanFromTemplate(base(), 3);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(JSON.stringify(r.value).length).toBeGreaterThan(t.length * 3);
  });

  it("mallens schema är strikt (alla fält obligatoriska, inga extra)", () => {
    const check = (s: any) => {
      if (s && typeof s === "object" && s.type === "object") {
        expect(s.additionalProperties).toBe(false);
        expect([...(s.required ?? [])].sort()).toEqual(Object.keys(s.properties).sort());
        Object.values(s.properties).forEach(check);
      }
      if (s?.type === "array") check(s.items);
    };
    check(TEMPLATE_SCHEMA);
  });

  it("lägger till avlastning och testvecka när AI:n glömmer dem", () => {
    const r = buildPlanFromTemplate(base({ deload_weeks: [], test_weeks: [] }), 3);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const types = r.value.weeks.map((w) => w.type);
    expect(types).toContain("avlastning");
    expect(types).toContain("test");
    expect(r.fixes).toEqual(expect.arrayContaining(["avlastningsvecka tillagd", "testvecka tillagd"]));
  });

  it("lagar glapp mellan faser, fel antal pass och tal som text", () => {
    const t = base({
      total_weeks: "8 veckor",
      deload_weeks: ["4"],
      test_weeks: [7],
      phases: [
        { name: "A", start_week: 1, end_week: 2, focus: "x", weekly_progress_pct: "4 %", sessions: [strength({ duration_min: "45 min" })] },
        { name: "B", start_week: 5, end_week: 8, focus: "y", weekly_progress_pct: 50, sessions: [strength(), cardio(), cardio(), cardio()] },
      ],
    });
    const r = buildPlanFromTemplate(t, 3);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.weeks).toHaveLength(8);
    expect(r.value.weeks.every((w) => w.sessions.length === 3)).toBe(true);
    // Progression kapas vid +40 %
    const maxKg = Math.max(...r.value.weeks.flatMap((w) => w.sessions.flatMap((s) => s.exercises.map((e) => e.load_kg ?? 0))));
    expect(maxKg).toBeLessThanOrEqual(80 * 1.4 + 2.5);
  });

  it("packar upp omslag, hoppar över tomma faser och avvisar mall utan faser", () => {
    expect(buildPlanFromTemplate({ template: base() }, 3).ok).toBe(true);
    const withEmpty = base({ phases: [{ name: "Tom", start_week: 1, end_week: 3, focus: "", weekly_progress_pct: 0, sessions: [] }, ...(base().phases as unknown[])] });
    expect(buildPlanFromTemplate(withEmpty, 3).ok).toBe(true);
    const bad = buildPlanFromTemplate({ title: "x", phases: [] }, 3);
    expect(bad.ok).toBe(false);
    expect(buildPlanFromTemplate("skräp", 3).ok).toBe(false);
  });

  it("kort plan utan krav på avlastning/test blir giltig", () => {
    const r = buildPlanFromTemplate(base({ total_weeks: 3, deload_weeks: [], test_weeks: [], phases: [(base().phases as any[])[0]] }), 3);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.value.weeks.map((w) => w.type)).toEqual(["normal", "normal", "normal"]);
  });

  it("skalar bara första mängden i konditionstexten", () => {
    expect(scaleCardio("60 min lugnt", 0.7)).toBe("40 min lugnt");
    expect(scaleCardio("10 km lugnt", 1.1)).toBe("11 km lugnt");
    expect(scaleCardio("4×4 min hårt", 0.7)).toBe("4×4 min hårt");
    expect(scaleCardio("60 min lugnt", 1)).toBe("60 min lugnt");
  });

  it("expandTemplate ger samma vecka-för-vecka-plan varje gång (deterministiskt)", () => {
    const n = normalizeTemplate(base(), 3).value!;
    expect(JSON.stringify(expandTemplate(n))).toBe(JSON.stringify(expandTemplate(n)));
  });
});
