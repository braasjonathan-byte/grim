import { describe, expect, it } from "vitest";
import { appendNote, splitCardio, splitExerciseFields, splitReps } from "../../supabase/functions/_shared/aiCoachFields";
import { validateAiPlan } from "../../supabase/functions/_shared/aiCoachCore";
import { buildPlanFromTemplate } from "../../supabase/functions/_shared/aiCoachTemplate";

describe("reps-fältet blir kort och strukturerat", () => {
  it.each([
    ["8", "8", ""],
    ["8–10", "8–10", ""],
    ["8-10", "8–10", ""],
    ["5+", "5+", ""],
    ["30 s", "30 s", ""],
    ["5 med fyra repetitioner i reserv", "5", "med fyra repetitioner i reserv"],
    ["10, endast smärtfritt och utan djupa knäböj", "10", "endast smärtfritt och utan djupa knäböj"],
    ["8 lätt", "8", "lätt"],
  ])("%s → %s", (input, reps, overflow) => {
    const r = splitReps(input);
    expect(r.reps).toBe(reps);
    expect(r.overflow).toBe(overflow);
    expect(r.timeCardio).toBeNull();
  });

  it("tidsbaserad uppvärmning i reps blir kondition", () => {
    const r = splitReps("6 minuter lugna rörelser");
    expect(r.reps).toBe("");
    expect(r.timeCardio).toBe("6 min lugnt");
    expect(r.overflow).toBe("lugna rörelser");
  });
});

describe("konditionsfältet blir mängd + intensitet", () => {
  it.each([
    ["45 min lugnt", "45 min lugnt", ""],
    ["90 min lugnt i prattempo, inklusive lätt start och avslutning", "90 min lugnt", "inklusive lätt start och avslutning"],
    ["45 min totalt: 10 min uppvärmning, 4 × 3 min vid ansträngning 6", "45 min intervaller", "totalt: 10 min uppvärmning, 4 × 3 min vid ansträngning 6"],
    ["8 km lugnt", "8 km lugnt", ""],
    ["40 min mycket lätt i prattempo", "40 min mycket lugnt", ""],
  ])("%s → %s", (input, cardio, overflow) => {
    const r = splitCardio(input);
    expect(r.cardio).toBe(cardio);
    expect(r.overflow).toBe(overflow);
  });
});

describe("förklaringar flyttas till motiveringen utan att klippas", () => {
  it("lägger till utan dubbletter", () => {
    expect(appendNote("Du stärker benen.", "endast smärtfritt")).toBe("Du stärker benen. Endast smärtfritt");
    expect(appendNote("Endast smärtfritt.", "endast smärtfritt")).toBe("Endast smärtfritt.");
  });

  it("kortar vid ordslut utan … om det blir för långt", () => {
    const out = appendNote("A".repeat(10), "ord ".repeat(300), 100);
    expect(out.length).toBeLessThanOrEqual(100);
    expect(out).not.toContain("…");
  });

  it("flyttar förklaring från reps och cardio", () => {
    const a = splitExerciseFields({ reps: "10, endast smärtfritt och utan djupa knäböj", cardio: null, reason: "Du stärker benen." });
    expect(a.reps).toBe("10");
    expect(a.reason).toBe("Du stärker benen. Endast smärtfritt och utan djupa knäböj");
    const b = splitExerciseFields({ reps: "", cardio: "90 min lugnt i prattempo, inklusive lätt start och avslutning", reason: "Uthållighet." });
    expect(b.cardio).toBe("90 min lugnt");
    expect(b.reason.toLowerCase()).toContain("inklusive lätt start och avslutning");
    expect(b.reason).not.toContain("…");
  });

  it("tidsbaserad uppvärmning hamnar i konditionsfältet", () => {
    const r = splitExerciseFields({ reps: "6 minuter lugna rörelser", cardio: null, reason: "Förbereder kroppen." });
    expect(r.reps).toBe("");
    expect(r.cardio).toBe("6 min lugnt");
    expect(r.reason).toContain("Lugna rörelser");
  });
});

describe("hela mallvägen ger strukturerade fält och giltig plan", () => {
  const sess = (ex: unknown[]) => ({ name: "Pass", kind: "blandat", duration_min: 60, reason: "Bra.", exercises: ex });
  const tpl = {
    title: "P", summary: "S", total_weeks: 8, deload_weeks: [4, 8], test_weeks: [7],
    phases: [{
      name: "Bas", start_week: 1, end_week: 8, focus: "Bygg", weekly_progress_pct: 3,
      sessions: [
        sess([
          { name: "Dynamisk Uppvärmning", sets: 1, reps: "6 minuter lugna rörelser", load_kg: null, cardio: null, reason: "Förbereder." },
          { name: "Benpress", sets: 2, reps: "10, endast smärtfritt och utan djupa knäböj", load_kg: 60, cardio: null, reason: "Ben." },
        ]),
        sess([{ name: "Cykling", sets: 1, reps: "", load_kg: null, cardio: "90 min lugnt i prattempo, inklusive lätt start och avslutning", reason: "Uthållighet." }]),
        sess([{ name: "Knäböj", sets: 3, reps: "5 med fyra repetitioner i reserv", load_kg: 80, cardio: null, reason: "Styrka." }]),
      ],
    }],
    test_sessions: [],
  };

  it("inga … i reps eller cardio, förklaringarna finns i motiveringen", () => {
    const r = buildPlanFromTemplate(tpl, 3);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(validateAiPlan(r.value, 3).ok).toBe(true);
    let moved = 0;
    for (const w of r.value.weeks) for (const s of w.sessions) for (const e of s.exercises) {
      expect(e.reps).not.toContain("…");
      expect(e.cardio ?? "").not.toContain("…");
      if (!e.cardio) expect(e.reps).toMatch(/^(\d+(–\d+)?\+?( s)?|AMRAP|)$/);
      else expect(e.cardio).toMatch(/^\d+(?:[.,]\d+)? (min|km|h)( [\p{L} ]+)?$/u);
      if (/smärtfritt|repetitioner i reserv|inklusive|Lugna rörelser/i.test(e.reason)) moved++;
    }
    expect(moved).toBeGreaterThan(0);
    const first = r.value.weeks[0].sessions[0].exercises[0];
    expect(first.cardio).toBe("6 min lugnt");
  });
});
