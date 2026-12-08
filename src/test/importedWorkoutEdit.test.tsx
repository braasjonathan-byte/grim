import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/components/PulseAnalysis", () => ({ default: () => null }));
vi.mock("@/components/workout/SavedSplits", () => ({ default: () => null }));
vi.mock("@/components/IntervalRunner", () => ({ default: () => null }));
vi.mock("@capacitor/core", () => ({
  Capacitor: { isNativePlatform: () => false, getPlatform: () => "web", isPluginAvailable: () => false },
  registerPlugin: () => ({}),
}));
vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));

import { ConditioningEditCard } from "@/components/workout/ConditioningEditCard";
import { buildWorkoutFromAiExercises } from "@/lib/aiWorkoutImport";
import { HC_META_KEY, healthWorkoutMeta, parseHealthMeta } from "@/lib/healthWorkoutMeta";
import { withImportedCardioFields } from "@/lib/importedCardioFields";
import type { HealthWorkout } from "@/lib/healthSync";

const hrCurve = Array.from({ length: 40 }, (_, i) => 120 + (i % 25));
const series = { hr: [[0, 120], [60, 150]], power: [[0, 200], [60, 230]], cadence: [[0, 88]], dist: [[0, 0], [60, 0.5]] };
const route: [number, number][] = [[59.3, 18.0], [59.31, 18.01]];

/** Ett importerat Tacx-pass, sparat exakt som healthWorkoutImport.ts gör det. */
function importedLoggedWeights() {
  const { loggedWeights } = buildWorkoutFromAiExercises([
    { type: "cardio", name: "Spinning", duration_min: 60, distance_km: 32.5, pulse: 142, elevation_gain_m: null },
  ] as never);
  const condKey = "__cond__Spinning";
  const cond = JSON.parse(loggedWeights[condKey]);
  Object.assign(cond, { pulseMax: "171", pulseMin: "96", hr: hrCurve, series, route, routeSource: "health_connect" });
  loggedWeights[condKey] = JSON.stringify(cond);
  const meta = healthWorkoutMeta({
    calories: 520, maxHeartRate: 171, source: "Tacx", avgPowerW: 215, maxPowerW: 229, avgCadenceRpm: 89, maxCadenceRpm: 94,
    avgSpeedKmh: 32.5, maxSpeedKmh: 33.8, title: "Tacx – Sweet Spot",
  } as HealthWorkout);
  loggedWeights[HC_META_KEY] = meta as string;
  return { loggedWeights, condKey };
}

describe("redigering av ett importerat Health Connect-pass", () => {
  it("kortet behåller puls (kurva, max, lägsta), serie och rutt när distansen ändras", async () => {
    const { loggedWeights, condKey } = importedLoggedWeights();
    const savedData = JSON.parse(loggedWeights[condKey]);
    const onSave = vi.fn().mockResolvedValue(undefined);
    const { container } = render(
      <ConditioningEditCard
        name="Spinning" lineIndex={0} planId="p1" planCondTime="" planCondDist="" planCondTempo=""
        savedData={savedData} hasSavedData exerciseLinesCount={1}
        onShowInfo={() => undefined} onDelete={() => undefined} onSave={onSave}
      />,
    );
    // Sammanfattningen → redigeringsläge (pennan), ändra distansen och spara.
    fireEvent.click(container.querySelector("svg.lucide-pencil")!.closest("button")!);
    const dist = screen.getAllByDisplayValue("32.5")[0]; // distansfältet kommer före tempofältet
    fireEvent.change(dist, { target: { value: "35" } });
    fireEvent.click(screen.getByRole("button", { name: /Spara/ }));
    await vi.waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));

    const saved = onSave.mock.calls[0][0];
    expect(saved.dist).toBe("35");
    expect(saved.hr).toEqual(hrCurve);
    expect(saved.pulseMax).toBe("171");
    expect(saved.pulseMin).toBe("96");
    expect(saved.pulse).toBe("142");
    expect(saved.series).toEqual(series);
    expect(saved.route).toEqual(route);
    expect(saved.routeSource).toBe("health_connect");
  });

  it("hela sparvägen: raden i logged_weights behåller pulsen och HC-metadata (watt, kadens, fart, kalorier)", () => {
    const { loggedWeights, condKey } = importedLoggedWeights();
    // Det formuläret skickar efter att bara distansen ändrats (inga importerade fält).
    const formOutput = { time: "60", dist: "35", pulse: "142" };
    // Samma sammanslagning som WorkoutView gör mot den senast sparade raden.
    const next = { ...loggedWeights, [condKey]: JSON.stringify(withImportedCardioFields(formOutput, loggedWeights[condKey])) };
    const cond = JSON.parse(next[condKey]);
    expect(cond.dist).toBe("35");
    expect(cond.hr).toEqual(hrCurve);
    expect(cond.pulseMax).toBe("171");
    expect(cond.series).toEqual(series);
    const meta = parseHealthMeta(next[HC_META_KEY]);
    expect(meta).toMatchObject({ kcal: 520, avgW: 215, maxW: 229, avgRpm: 89, avgKmh: 32.5, maxPulse: 171, source: "Tacx" });
  });

  it("nya värden från formuläret vinner över gamla importerade, och trasig/saknad rad ändrar inget", () => {
    expect(withImportedCardioFields({ route: [[1, 2]] }, { route }).route).toEqual([[1, 2]]);
    expect(withImportedCardioFields({ dist: "5" }, "inte json")).toEqual({ dist: "5" });
    expect(withImportedCardioFields({ dist: "5" }, undefined)).toEqual({ dist: "5" });
    expect(withImportedCardioFields({ dist: "5" }, JSON.stringify({ hr: [] }))).toEqual({ dist: "5" });
  });
});
