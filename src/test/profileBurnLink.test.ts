import { describe, expect, it } from "vitest";
import { parseGender, profileGenderValue } from "@/lib/nutritionCalc";
import { estimateCalories, measuredWorkoutKcal } from "@/lib/workoutCalories";
import { estimateCompletionKcal } from "@/lib/workoutBurned";
import { searchSettings } from "@/lib/settingsSearch";

const cardio = { "__cond__Löpning": JSON.stringify({ time: "60", dist: "" }) };
// Promenad har låg MET-uppskattning (319 kcal), så pulsformeln avgör resultatet.
const walk = { "__cond__Promenad": JSON.stringify({ time: "60", dist: "" }) };
const hrKcal = (gender: string | null) => estimateCalories("Promenad 60 min", walk, 170, 80, gender, 30);

describe("gemensam könstolkning", () => {
  it("läser både Profilens och de äldre värdena", () => {
    for (const v of ["man", "male", "m", "Man", " MALE "]) expect(parseGender(v)).toBe("male");
    for (const v of ["kvinna", "female", "f", "k", "Kvinna"]) expect(parseGender(v)).toBe("female");
    for (const v of ["annat", "", null, undefined, 3]) expect(parseGender(v)).toBeNull();
  });
  it("sparar samma värden som rullgardinen i Profil", () => {
    expect(profileGenderValue("male")).toBe("man");
    expect(profileGenderValue("female")).toBe("kvinna");
  });
});

describe("puls-kcal efter kön", () => {
  it("använder herrformeln för man och male", () => {
    // (-55.0969 + 0.6309*170 + 0.1988*80 + 0.2017*30) / 4.184 * 60 min
    expect(hrKcal("man")).toBe(1063);
    expect(hrKcal("male")).toBe(1063);
  });
  it("använder damformeln för kvinna och female", () => {
    // (-20.4022 + 0.4472*170 - 0.1263*80 + 0.074*30) / 4.184 * 60 min
    expect(hrKcal("kvinna")).toBe(685);
    expect(hrKcal("female")).toBe(685);
  });
  it("behandlar inte okänt kön som dam utan tar medelvärdet", () => {
    for (const g of ["annat", "", null]) expect(hrKcal(g)).toBe(874);
  });
});

describe("uppmätta kalorier från hälsoappen", () => {
  it("går före MET-uppskattningen", () => {
    const lw = { ...cardio, __hc_meta__: JSON.stringify({ kcal: 512, activeKcal: 430 }) };
    expect(measuredWorkoutKcal(lw)).toBe(512);
    expect(estimateCalories("Löpning 60 min", lw, 170, 80, "man", 30)).toBe(512);
    expect(estimateCompletionKcal("Cykel 60 min 250 W", { logged_weights: lw }, 80, "man", 30)).toBe(512);
  });
  it("använder aktiva kalorier när totalen saknas", () => {
    expect(estimateCompletionKcal("Löpning 60 min", { logged_weights: { __hc_meta__: { activeKcal: 430 } } }, 80, null, null)).toBe(430);
  });
  it("låter en explicit loggad kalori vinna", () => {
    expect(measuredWorkoutKcal({ __strava_calories: 700, __hc_meta__: { kcal: 512 } })).toBe(700);
  });
  it("hittar inte på kcal när hälsovärdet saknas eller är noll", () => {
    expect(measuredWorkoutKcal({ __hc_meta__: JSON.stringify({ kcal: 0, source: "Garmin" }) })).toBeNull();
    expect(measuredWorkoutKcal(null)).toBeNull();
    // Samma uppskattning som förut: 9,8 MET * 3,5 * 80 kg / 200 * 60 min
    expect(estimateCompletionKcal("Löpning 60 min", { logged_weights: { ...cardio, __hc_meta__: JSON.stringify({ source: "Garmin" }) } }, 80, null, null)).toBe(823);
  });
});

describe("inställningssök", () => {
  it("landar på raden Kostmål", () => {
    expect(searchSettings("kostmål").find((e) => e.label === "Kostmål")?.anchor).toBe("Kostmål (kcal och makron)");
  });
});
