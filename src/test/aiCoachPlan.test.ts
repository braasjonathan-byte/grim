import { describe, expect, it } from "vitest";
import { aiPlanToRows, exerciseLine, planStartDate, planWeekFor, rowDateKey } from "@/lib/aiCoach/planRows";
import { getPlanDayDateValue, toUtcDateKey } from "@/lib/workoutDayUtils";
import { normalizeExerciseLine } from "@/lib/exerciseNormalization";
import { parseExerciseWeight } from "@/lib/workoutSetData";
import { buildCatalogIndex, mapToCatalog } from "@/lib/aiCoach/catalog";
import { adjustPlanForWeek, changedFutureRows, weekToAdjust, type LoggedSession } from "@/lib/aiCoach/weeklyAdjust";
import { ex, makePlan } from "./aiCoachTestData";

// 2026-12-07 är en måndag.
const MON = "2026-12-07", WED = "2026-12-09", SAT = "2026-12-12";

describe("AI-plan → kalender", () => {
  it("lägger passen på valda veckodagar i ordning och fyller resten med vila", () => {
    const rows = aiPlanToRows(makePlan(4, 3), ["Fre", "Mån", "Ons"], MON);
    const w2 = rows.filter((r) => r.week === 2);
    expect(w2.map((r) => r.day)).toEqual(["Mån", "Tis", "Ons", "Tors", "Fre", "Lör", "Sön"]);
    expect(w2.filter((r) => r.slot).map((r) => [r.day, r.slot])).toEqual([["Mån", 1], ["Ons", 2], ["Fre", 3]]);
    expect(w2.find((r) => r.day === "Tis")).toMatchObject({ session_name: "Vila", details: "", slot: null });
    expect(rows.filter((r) => r.week === 4).every((r) => !r.slot || r.tempo === "Avlastningsvecka – lättare")).toBe(true);
  });

  it("startar i dag om en vald dag finns kvar, annars nästa måndag", () => {
    expect(planStartDate(WED, ["Mån", "Fre"])).toBe(WED);
    expect(planStartDate(SAT, ["Mån", "Ons"])).toBe("2026-12-14");
    expect(planStartDate(MON, ["Mån"])).toBe(MON);
  });

  it("vecka 1 börjar på startdagen: tidigare dagar skapas inte och pass som inte ryms hoppas över", () => {
    const rows = aiPlanToRows(makePlan(4, 3), ["Mån", "Ons", "Fre"], WED);
    const w1 = rows.filter((r) => r.week === 1);
    expect(w1[0].day).toBe("Ons");
    expect(w1.filter((r) => r.slot).map((r) => [r.day, r.slot])).toEqual([["Ons", 1], ["Fre", 2]]);
    expect(rows.filter((r) => r.week === 2 && r.slot)).toHaveLength(3);
  });

  it("datumen stämmer med appens kalender (getPlanDayDateValue)", () => {
    for (const r of aiPlanToRows(makePlan(4, 3), ["Tis", "Tors", "Lör"], WED)) {
      expect(rowDateKey(WED, r.week, r.day)).toBe(toUtcDateKey(getPlanDayDateValue(WED, r.week, r.day)!));
    }
    expect(planWeekFor(WED, "2026-12-13")).toBe(1);
    expect(planWeekFor(WED, "2026-12-14")).toBe(2);
    expect(planWeekFor(WED, "2026-12-28")).toBe(4);
  });

  it("övningsrader följer appens kanoniska format", () => {
    const line = exerciseLine(ex("Bänkpress", 4, "8", 62.5));
    expect(line).toBe("Bänkpress — 4×8 @ 62.5 kg");
    expect(normalizeExerciseLine(line)).toBe(line);
    expect(parseExerciseWeight(line)).toEqual({ name: "Bänkpress", weight: "4×8 @ 62.5 kg" });
    expect(exerciseLine(ex("Löpning", 1, "", null, "30 min lugnt"))).toBe("Löpning — 30 min lugnt");
    expect(exerciseLine(ex("Armhävningar", 3, "10–12", null))).toBe("Armhävningar — 3×10–12");
  });

  it("kopplar övningsnamn till katalogen", () => {
    const idx = buildCatalogIndex(["Knäböj", "Bänkpress", "Rumänsk Marklyft", "Rodd"], { "Bänkpress": "Bench Press", "Knäböj": "Squat" });
    expect(mapToCatalog("bench press", idx)).toBe("Bänkpress");
    expect(mapToCatalog("rumänsk marklyft", idx)).toBe("Rumänsk Marklyft");
    expect(mapToCatalog("Knäböj (skivstång)", idx)).toBe("Knäböj");
    expect(mapToCatalog("Roddmaskin intervaller", idx)).toBe("Roddmaskin intervaller");
  });
});

const done = (slot: number, sets: Record<string, Array<[number, number, number?]>>): LoggedSession => ({
  slot,
  done: true,
  exercises: Object.fromEntries(Object.entries(sets).map(([k, v]) => [k, v.map(([kg, reps, rpe]) => ({ kg, reps, rpe: rpe ?? null }))])),
});
const missed = (slot: number): LoggedSession => ({ slot, done: false, exercises: {} });

describe("Veckojustering", () => {
  it("höjer vikten framåt när alla set klarades", () => {
    const plan = makePlan(4, 2);
    const r = adjustPlanForWeek(plan, 1, [done(1, { "knäböj": [[60, 8], [60, 8], [60, 8]] }), missed(2)]);
    expect(r.changes.join(" ")).toContain("Knäböj: alla set klara – vikten höjs från 60 till 62,5 kg");
    expect(r.plan.weeks[1].sessions[0].exercises[0].load_kg).toBe(62.5);
    expect(r.plan.weeks[0].sessions[0].exercises[0].load_kg).toBe(60); // passerad vecka orörd
    expect(r.plan.weeks[1].sessions[0].exercises[1].load_kg).toBe(50); // bänk ej loggad → oförändrad
    expect(plan.weeks[1].sessions[0].exercises[0].load_kg).toBe(60); // originalet muteras inte
  });

  it("höjer inte vid hög RPE och sänker vid missade reps", () => {
    const plan = makePlan(4, 1);
    const hard = adjustPlanForWeek(plan, 1, [done(1, { "knäböj": [[60, 8, 9], [60, 8, 9], [60, 8, 9]], "bänkpress": [[50, 4], [50, 3], [45, 5]] })]);
    expect(hard.plan.weeks[1].sessions[0].exercises[0].load_kg).toBe(60);
    expect(hard.plan.weeks[1].sessions[0].exercises[1].load_kg).toBe(47.5);
    expect(hard.changes.join(" ")).toContain("Bänkpress: tungt förra veckan");
  });

  it("minskar volymen nästa vecka när under hälften av passen blev gjorda", () => {
    const plan = makePlan(4, 3);
    const r = adjustPlanForWeek(plan, 2, [missed(1), missed(2), done(3, {})]);
    expect(r.changes[0]).toContain("1 av 3 pass");
    expect(r.plan.weeks[2].sessions[0].exercises[0].sets).toBe(2);
    expect(r.plan.weeks[3].sessions[0].exercises[0].sets).toBe(3);
  });

  it("gör inget när allt gick enligt plan utan att vara klart för höjning", () => {
    const plan = makePlan(4, 1);
    const r = adjustPlanForWeek(plan, 1, [done(1, { "knäböj": [[60, 8], [60, 7], [60, 6]] })]);
    expect(r.changes).toEqual([]);
    expect(r.plan).toBe(plan);
  });

  it("justerar bara senast avslutade veckan, en gång, och inte sista veckan", () => {
    expect(weekToAdjust(1, 0, 8)).toBeNull();
    expect(weekToAdjust(2, 0, 8)).toBe(1);
    expect(weekToAdjust(2, 1, 8)).toBeNull();
    expect(weekToAdjust(5, 1, 8)).toBe(4);
    expect(weekToAdjust(9, 0, 8)).toBeNull();
  });

  it("skriver bara framtida rader som faktiskt ändrats", () => {
    const plan = makePlan(4, 2);
    const next = adjustPlanForWeek(plan, 1, [done(1, { "knäböj": [[60, 8], [60, 8], [60, 8]] }), done(2, { "knäböj": [[60, 8], [60, 8], [60, 8]] })]).plan;
    const oldRows = aiPlanToRows(plan, ["Mån", "Tors"], MON);
    const newRows = aiPlanToRows(next, ["Mån", "Tors"], MON);
    const changed = changedFutureRows(oldRows, newRows, (r) => rowDateKey(MON, r.week, r.day) >= "2026-12-15");
    expect(changed.map((c) => `${c.next.week}-${c.next.day}`)).toEqual(["2-Tors", "3-Mån", "3-Tors", "4-Mån", "4-Tors"]);
    expect(changed[0].next.details).toContain("Knäböj — 3×8 @ 62.5 kg");
  });
});
