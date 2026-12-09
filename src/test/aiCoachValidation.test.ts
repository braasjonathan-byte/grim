import { describe, expect, it } from "vitest";
import {
  INTERVIEW_SCHEMA,
  PLAN_SCHEMA,
  SUMMARY_SCHEMA,
  acceptCoachText,
  extractNumbers,
  hasCoachAccess,
  mentionsDiet,
  validateAiPlan,
  validateProfile,
  validateSummaryFacts,
  type SummaryFacts,
} from "../../supabase/functions/_shared/aiCoachCore";
import { ex, makePlan, session, week } from "./aiCoachTestData";

const profile = {
  goal_category: "maxstyrka",
  goal_text: "Knäböj 100 kg",
  experience: "2 år på gym",
  training_type: "styrka",
  weekdays: ["Mån", "Ons", "Fre"],
  session_minutes: 60,
  equipment: "Gym",
  injuries: "inga",
  preferences: "",
  race_date: null,
  race_distance: null,
  sport: null,
};

/** Strikt schema: varje objekt förbjuder extra fält och kräver alla sina fält. */
function assertStrict(schema: unknown, path = "root"): void {
  if (!schema || typeof schema !== "object") return;
  const s = schema as Record<string, any>;
  if (s.type === "object") {
    expect(s.additionalProperties, `${path} additionalProperties`).toBe(false);
    expect([...s.required].sort(), `${path} required`).toEqual(Object.keys(s.properties).sort());
    for (const [k, v] of Object.entries(s.properties)) assertStrict(v, `${path}.${k}`);
  }
  if (s.items) assertStrict(s.items, `${path}[]`);
  if (Array.isArray(s.anyOf)) s.anyOf.forEach((x: unknown, i: number) => assertStrict(x, `${path}|${i}`));
}

describe("AI-tränaren: behörighet", () => {
  it("släpper bara in hedersmedlemmar och admin", () => {
    expect(hasCoachAccess({ is_honorary: true, role: "member" })).toBe(true);
    expect(hasCoachAccess([{ is_honorary: false, role: "admin" }])).toBe(true);
    expect(hasCoachAccess({ is_honorary: false, role: "member" })).toBe(false);
    expect(hasCoachAccess({ is_honorary: "true", role: "member" })).toBe(false);
    expect(hasCoachAccess(null)).toBe(false);
    expect(hasCoachAccess([])).toBe(false);
  });
});

describe("AI-tränaren: strikta JSON-scheman", () => {
  it("alla scheman är strikta", () => {
    assertStrict(PLAN_SCHEMA);
    assertStrict(INTERVIEW_SCHEMA);
    assertStrict(SUMMARY_SCHEMA);
  });

  it("godkänner en korrekt plan och avrundar vikter", () => {
    const plan = makePlan(4, 3);
    plan.weeks[0].sessions[0].exercises[0].load_kg = 61.13;
    const v = validateAiPlan(plan, 3);
    expect(v.ok).toBe(true);
    if (v.ok) expect(v.value.weeks[0].sessions[0].exercises[0].load_kg).toBe(61.25);
  });

  it("underkänner fler pass än valda veckodagar", () => {
    expect(validateAiPlan(makePlan(4, 4), 3)).toMatchObject({ ok: false });
  });

  it("kräver avlastningsvecka från 4 veckor och testvecka från 6 veckor", () => {
    const noDeload = makePlan(4, 2);
    noDeload.weeks[3].type = "normal";
    expect(validateAiPlan(noDeload, 2)).toMatchObject({ ok: false, error: expect.stringContaining("avlastning") });
    const six = makePlan(6, 2);
    six.weeks.forEach((w) => { if (w.type === "test") w.type = "normal"; });
    expect(validateAiPlan(six, 2)).toMatchObject({ ok: false, error: expect.stringContaining("testvecka") });
    expect(validateAiPlan(makePlan(6, 2), 2).ok).toBe(true);
  });

  it("underkänner fel numrering, extra-tecken i namn, orimliga set och vikter", () => {
    const badNumber = makePlan(2, 1);
    badNumber.weeks[1].week = 5;
    expect(validateAiPlan(badNumber, 1).ok).toBe(false);
    expect(validateAiPlan({ title: "x", summary: "y", weeks: [week(1, [session(1, [ex("Knäböj — 3×5")])])] }, 1).ok).toBe(false);
    expect(validateAiPlan({ title: "x", summary: "y", weeks: [week(1, [session(1, [ex("Knäböj", 25)])])] }, 1).ok).toBe(false);
    expect(validateAiPlan({ title: "x", summary: "y", weeks: [week(1, [session(1, [ex("Knäböj", 3, "5", 900)])])] }, 1).ok).toBe(false);
    expect(validateAiPlan({ title: "x", summary: "y", weeks: [week(1, [session(1, [{ ...ex("Knäböj"), reason: "" }])])] }, 1).ok).toBe(false);
    expect(validateAiPlan("inte en plan", 3).ok).toBe(false);
  });

  it("godkänner konditionsövningar utan reps men med upplägg", () => {
    const plan = { title: "Löp", summary: "Lugnt", weeks: [week(1, [session(1, [ex("Löpning", 1, "", null, "30 min lugnt (zon 2)")])])] };
    expect(validateAiPlan(plan, 1).ok).toBe(true);
  });

  it("validerar intervjuprofilen", () => {
    expect(validateProfile(profile).ok).toBe(true);
    expect(validateProfile({ ...profile, weekdays: ["Mån", "Mån"] }).ok).toBe(false);
    expect(validateProfile({ ...profile, weekdays: ["Måndag"] }).ok).toBe(false);
    expect(validateProfile({ ...profile, session_minutes: 5 }).ok).toBe(false);
    expect(validateProfile({ ...profile, goal_category: "kost" }).ok).toBe(false);
    expect(validateProfile({ ...profile, race_date: "nästa vår" }).ok).toBe(false);
    const v = validateProfile({ ...profile, weekdays: ["Fre", "Mån"] });
    expect(v.ok && v.value.weekdays).toEqual(["Mån", "Fre"]);
  });
});

describe("Passammanfattning: AI:n får inte hitta på siffror", () => {
  const facts: SummaryFacts = {
    kind: "styrka",
    title: "Ben",
    lines: ["Knäböj: 4 set, topp 80 kg × 5, volym 1600 kg · förra gången 77,5 kg × 5, 1550 kg"],
    highlights: ["Nytt PR i Knäböj: 80 kg"],
    plan_lines: [],
    tip_hint: "Nästa pass: sikta på en repetition till per set i Knäböj innan du höjer vikten.",
  };

  it("läser svenska tal", () => {
    expect(extractNumbers("77,5 kg och 1 550 kg, 5:07")).toEqual([77.5, 1550, 5, 7]);
  });

  it("tar AI-text som bara använder kodens siffror", () => {
    const out = acceptCoachText({ comment: "Grymt! 80 kg i knäböj är nytt PR.", tip: "Lägg på 2,5 kg nästa gång." }, facts);
    expect(out).toEqual({ comment: "Grymt! 80 kg i knäböj är nytt PR.", tip: "Lägg på 2,5 kg nästa gång.", source: "ai" });
  });

  it("byter ut påhittade siffror och kostråd mot kodens text", () => {
    const out = acceptCoachText({ comment: "Du lyfte 95 kg!", tip: "Ät mer protein efter passet." }, facts);
    expect(out.source).toBe("fallback");
    expect(out.comment).toContain("Nytt PR i Knäböj: 80 kg");
    expect(out.tip).toBe(facts.tip_hint);
  });

  it("känner igen kostråd även med å, ä och ö", () => {
    expect(mentionsDiet("Tänk på kostrådet")).toBe(true);
    expect(mentionsDiet("ät något")).toBe(true);
    expect(mentionsDiet("Bättre återhämtning")).toBe(false);
    expect(mentionsDiet("Bra matchat tempo")).toBe(false);
  });

  it("begränsar fakta som skickas till servern", () => {
    expect(validateSummaryFacts(facts).ok).toBe(true);
    expect(validateSummaryFacts({ ...facts, lines: Array(41).fill("x") }).ok).toBe(false);
    expect(validateSummaryFacts({ ...facts, lines: ["x".repeat(500)] }).ok).toBe(false);
    expect(validateSummaryFacts({ ...facts, kind: "kost" }).ok).toBe(false);
  });
});
