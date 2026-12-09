import { describe, expect, it } from "vitest";
import { buildSummaryFacts } from "@/lib/aiCoach/sessionSummary";
import { buildHistoryContext } from "@/lib/aiCoach/historyContext";
import { onlyKnownNumbers, fallbackCoachText } from "../../supabase/functions/_shared/aiCoachCore";
import { ex, hist, session } from "./aiCoachTestData";

const squat = (kg: number, reps = 5, sets = 3): Array<[number, number]> => Array.from({ length: sets }, () => [kg, reps] as [number, number]);

describe("Passammanfattning: siffror i koden", () => {
  const history = [
    hist({ id: "a", date: "2026-12-05", exercises: [{ name: "Knäböj", sets: squat(77.5) }, { name: "Bänkpress", sets: squat(60) }] }),
    hist({ id: "b", date: "2026-11-28", exercises: [{ name: "Knäböj", sets: squat(75) }] }),
    hist({ id: "c", date: "2026-10-01", exercises: [{ name: "Knäböj", sets: squat(70) }] }), // äldre än 4 veckor
  ];

  it("jämför styrka mot senaste passet och snittet de senaste 4 veckorna, och hittar PR", () => {
    const current = hist({ id: "now", date: "2026-12-09", exercises: [{ name: "Knäböj", sets: squat(80) }, { name: "Bänkpress", sets: squat(60, 6) }] });
    const f = buildSummaryFacts({ current, history });
    expect(f.kind).toBe("styrka");
    const sq = f.lines.find((l) => l.startsWith("Knäböj"))!;
    expect(sq).toContain("3 set, topp 80 kg × 5, volym 1200 kg");
    expect(sq).toContain("förra gången 77,5 kg × 5, 1163 kg");
    expect(sq).toContain("snitt 4 veckor topp 76,3 kg, 1144 kg (2 pass)");
    expect(f.highlights).toContain("Nytt PR i Knäböj: 80 kg");
    expect(f.highlights).toContain("Fler reps på 60 kg i Bänkpress än förra gången");
    expect(f.lines[0]).toMatch(/^Totalt: 6 set, volym 2280 kg · förra liknande passet 2063 kg \(2026-12-05\) · snitt 4 veckor 1594 kg \(2 pass\)$/);
  });

  it("räknar inte det aktuella passet som tidigare pass", () => {
    const current = hist({ id: "a", date: "2026-12-05", exercises: [{ name: "Knäböj", sets: squat(77.5) }] });
    const f = buildSummaryFacts({ current, history });
    expect(f.lines.find((l) => l.startsWith("Knäböj"))).toContain("förra gången 75 kg × 5");
  });

  it("jämför kondition: distans, tid, tempo, puls och watt", () => {
    const runs = [
      hist({ id: "r1", date: "2026-12-06", cardio: { name: "Löpning", time: 30, dist: 5, pulse: 150 } }),
      hist({ id: "r2", date: "2026-11-30", cardio: { name: "Löpning", time: 40, dist: 7, pulse: 148 } }),
      hist({ id: "b1", date: "2026-12-07", cardio: { name: "Cykling", time: 60, dist: 30, pulse: 140, watt: 180 } }),
    ];
    const run = buildSummaryFacts({ current: hist({ id: "now", date: "2026-12-09", cardio: { name: "Löpning", time: 40, dist: 8, pulse: 152 } }), history: runs });
    expect(run.kind).toBe("kondition");
    expect(run.lines[0]).toBe("Löpning: 8 km, 40 min, 5:00 min/km, snittpuls 152 · förra gången 5 km, 30 min, 6:00 min/km, snittpuls 150 (2026-12-06) · snitt 4 veckor 6 km, 35 min, 5:50 min/km, snittpuls 149 (2 pass)");
    expect(run.highlights).toEqual(expect.arrayContaining(["Längsta löppasset på 4 veckor: 8 km", "Snabbare än förra gången: 5:00 min/km mot 6:00 min/km"]));

    const bike = buildSummaryFacts({ current: hist({ id: "now2", date: "2026-12-09", cardio: { name: "Cykling", time: 60, dist: 32, pulse: 138, watt: 190 } }), history: runs });
    expect(bike.lines[0]).toContain("Cykling: 32 km, 60 min, 32 km/h, snittpuls 138, 190 W · förra gången 30 km, 60 min, 30 km/h, snittpuls 140, 180 W");
    expect(bike.highlights).toContain("Högre snittwatt: 190 W mot 180 W");
  });

  it("jämför med AI-planen och ger ett tips från koden", () => {
    const plan = session(1, [ex("Knäböj", 3, "5", 80), ex("Utfall", 3, "10", 20)], "Ben A");
    const current = hist({ id: "now", date: "2026-12-09", exercises: [{ name: "Knäböj", sets: squat(80) }] });
    const f = buildSummaryFacts({ current, history, planSession: plan });
    expect(f.plan_lines[0]).toBe("Du gjorde 1 av 2 planerade övningar i «Ben A»");
    expect(f.plan_lines).toContain("Knäböj: planerat 3×5 @ 80 kg → gjort 3 set, topp 80 kg × 5");
    expect(f.plan_lines).toContain("Utfall: planerat 3×10 @ 20 kg → inte loggat");
    // En planerad övning saknas → inget "alla set klara", utan ett försiktigt tips.
    expect(f.tip_hint).toBe("Nästa pass: sikta på en repetition till per set i Knäböj innan du höjer vikten.");
    const all = buildSummaryFacts({ current, history, planSession: session(1, [ex("Knäböj", 3, "5", 80)], "Ben A") });
    expect(all.tip_hint).toBe("Alla planerade set klara – nästa gång kan du prova 2,5 kg mer i Knäböj om det kändes kontrollerat.");
  });

  it("alla kodens siffror godkänns och reservtexten innehåller bara kända tal", () => {
    const current = hist({ id: "now", date: "2026-12-09", exercises: [{ name: "Knäböj", sets: squat(80) }] });
    const f = buildSummaryFacts({ current, history });
    const fb = fallbackCoachText(f);
    expect(onlyKnownNumbers(fb.comment, f)).toBe(true);
    expect(onlyKnownNumbers(fb.tip, f)).toBe(true);
    expect(onlyKnownNumbers("Du körde 81 kg", f)).toBe(false);
  });
});

describe("Historik som underlag för planen", () => {
  it("sammanfattar pass, e1RM och kondition inom storleksgränsen", () => {
    const sessions = [
      hist({ id: "1", date: "2026-12-05", exercises: [{ name: "Knäböj", sets: [[100, 5]] }] }),
      hist({ id: "2", date: "2026-12-01", cardio: { name: "Löpning", time: 30, dist: 6, pulse: 150 } }),
    ];
    const text = buildHistoryContext(sessions, "2026-12-09");
    expect(text).toContain("Genomförda pass senaste 8 veckorna: 2");
    expect(text).toMatch(/Knäböj: 1 pass, e1RM \d+(,\d)? kg, senast 100 kg × 5 \(2026-12-05\)/);
    expect(text).toContain("2026-12-01 Löpning: 6 km, 30 min, 5 min/km, snittpuls 150");
    expect(text.length).toBeLessThanOrEqual(6000);
  });
});
