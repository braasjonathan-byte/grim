import { describe, expect, it, vi, beforeEach } from "vitest";
import { existsSync, readFileSync } from "node:fs";

const native = vi.hoisted(() => ({
  queryWorkouts: vi.fn(),
  isHealthAvailable: vi.fn(),
  checkHealthPermissions: vi.fn(),
  requestHealthPermissions: vi.fn(),
}));
vi.mock("@capacitor/core", () => ({
  Capacitor: { isNativePlatform: () => true, getPlatform: () => "android", isPluginAvailable: () => true },
  registerPlugin: () => native,
}));
vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));
import {
  PERMISSION_GROUPS, WORKOUT_DETAIL_PERMISSIONS, parseHealthAccess, readHealthWorkouts, requestMissingHealthPermissions,
  dedupeWorkouts, type HealthWorkout, type RawHealthWorkout,
} from "@/lib/healthSync";
import {
  clipHeartRate, friendlySourceName, mergeOverlappingRawWorkouts, pickWorkoutCalories, stepsRelevantFor, summarizeSeriesChannels, workoutFamily,
} from "@/lib/healthWorkoutData";
import { HC_META_KEY, healthMetaFromWorkout, parseHealthMeta } from "@/lib/healthWorkoutMeta";
import { missingHealthExtrasPatch } from "@/lib/healthWorkoutExtras";
import { healthSummaryRows } from "@/components/workout/ImportedHealthSummary";

const START = "2026-12-06T15:30:00.000Z";
const t0 = Date.parse(START);
const iso = (s: number) => new Date(t0 + s * 1000).toISOString();

/** Ett Tacx-pass som det ser ut från en APK med GRIM_WORKOUT_IMPORT_V2. */
const tacx = (over: Partial<RawHealthWorkout> = {}): RawHealthWorkout => ({
  id: "tacx-1", startDate: START, endDate: iso(3600), workoutType: "BIKING_STATIONARY", exerciseTypeCode: 9,
  sourceName: "", sourceBundleId: "com.garmin.android.apps.tacx", duration: 3600, calories: 520, activeCalories: 520,
  distance: 32500, title: "Tacx – Sweet Spot", notes: "FTP-test",
  heartRate: Array.from({ length: 600 }, (_, i) => ({ timestamp: iso(i * 6), bpm: 130 + (i % 20) })),
  grimSeries: {
    power: Array.from({ length: 3600 }, (_, i) => [t0 + i * 1000, 200 + (i % 30)] as [number, number]),
    cadence: Array.from({ length: 3600 }, (_, i) => [t0 + i * 1000, 85 + (i % 10)] as [number, number]),
    speed: Array.from({ length: 3600 }, (_, i) => [t0 + i * 1000, 9] as [number, number]),
    summary: { powerAvg: 214.6, powerMax: 229, cadenceAvg: 89.4, cadenceMax: 94, speedMsAvg: 9.03, speedMsMax: 9.4 },
  },
  ...over,
});

beforeEach(() => vi.clearAllMocks());

describe("pass som Tacx importeras med allt som finns i Health Connect", () => {
  it("tar med titel, anteckningar, watt, kadens, fart, kalorier och puls – och visar stationär cykling som Spinning", async () => {
    native.queryWorkouts.mockResolvedValue({ workouts: [tacx()] });
    const [w] = await readHealthWorkouts(30);
    expect(w.label).toBe("Spinning");
    expect(w.source).toBe("Tacx");
    expect(w.title).toBe("Tacx – Sweet Spot");
    expect(w.notes).toBe("FTP-test");
    expect(w.distanceKm).toBe(32.5);
    expect(w.calories).toBe(520);
    expect(w.avgPowerW).toBe(215);
    expect(w.maxPowerW).toBe(229);
    expect(w.avgCadenceRpm).toBe(89);
    expect(w.avgSpeedKmh).toBe(32.5);
    expect(w.maxSpeedKmh).toBe(33.8);
    expect(w.avgHeartRate).toBeGreaterThan(130);
    expect(w.series?.pw?.some((x) => x != null && x > 190)).toBe(true);
    expect(w.series?.cad?.some((x) => x != null && x > 80)).toBe(true);
    expect(w.series?.d?.at(-1)).toBeGreaterThan(30000); // distans räknas ur farten när posterna är för grova
  });

  it("räknar inte med telefonens steg för cykling, men behåller steg för löpning", async () => {
    native.queryWorkouts.mockResolvedValue({ workouts: [
      tacx({ id: "a", steps: 244 }),
      { id: "run", startDate: "2026-12-05T07:00:00Z", endDate: "2026-12-05T07:30:00Z", workoutType: "RUNNING", exerciseTypeCode: 56, sourceName: "Galaxy Watch", sourceBundleId: "com.sec.android.app.shealth", duration: 1800, calories: 300, steps: 4200 },
    ] });
    const list = await readHealthWorkouts(30);
    expect(list.find((x) => x.label === "Löpning")?.steps).toBe(4200);
    expect(list.find((x) => x.label === "Spinning")?.steps).toBe(244); // ny APK: steg som passets app själv skrev
    native.queryWorkouts.mockResolvedValue({ workouts: [{ ...tacx({ id: "old", steps: 244 }), exerciseTypeCode: undefined }] });
    const [old] = await readHealthWorkouts(30);
    expect(old.steps).toBeNull(); // äldre APK skickade telefonens steg även för cykling
  });

  it("slår ihop Tacx (watt/kadens) och klockans pass (puls/kalorier) utan att tappa något", async () => {
    const watch: RawHealthWorkout = {
      id: "watch-1", startDate: iso(30), endDate: iso(3590), workoutType: "BIKING", exerciseTypeCode: 8,
      sourceName: "Galaxy Watch", sourceBundleId: "com.sec.android.app.shealth", duration: 3560, calories: 610, totalCalories: 610,
      heartRate: Array.from({ length: 700 }, (_, i) => ({ timestamp: iso(30 + i * 5), bpm: 150 })),
    };
    native.queryWorkouts.mockResolvedValue({ workouts: [tacx({ heartRate: undefined, calories: 0, activeCalories: undefined }), watch] });
    const list = await readHealthWorkouts(30);
    expect(list).toHaveLength(1);
    const [w] = list;
    expect(w.avgPowerW).toBe(215); // från Tacx
    expect(w.avgHeartRate).toBe(150); // från klockan
    expect(w.calories).toBe(610); // från klockan
    expect(w.sourceBundleId).toBe("com.garmin.android.apps.tacx"); // basen = det som började först, inte det med mest data
  });

  it("klipper puls utanför passet och räknar inte samma tidpunkt två gånger", async () => {
    const hr = [
      { timestamp: iso(-3000), bpm: 60 }, // före passet (dygnspost)
      ...Array.from({ length: 300 }, (_, i) => ({ timestamp: iso(i * 10), bpm: 140 })),
      { timestamp: iso(0), bpm: 200 }, // dubblett på samma tidpunkt
      { timestamp: iso(5000), bpm: 50 }, // efter passet
    ];
    native.queryWorkouts.mockResolvedValue({ workouts: [tacx({ heartRate: hr, endDate: iso(3000) })] });
    const [w] = await readHealthWorkouts(30);
    expect(w.minHeartRate).toBe(140);
    expect(w.maxHeartRate).toBe(140);
    expect(w.avgHeartRate).toBe(140);
  });

  it("behandlar OTHER som Träningspass och visar aktiva kalorier när total saknas", async () => {
    native.queryWorkouts.mockResolvedValue({ workouts: [{ id: "o", startDate: START, endDate: iso(1800), workoutType: "OTHER", exerciseTypeCode: 0, sourceName: "", sourceBundleId: "x", duration: 1800, calories: 250, activeCalories: 250 }] });
    const [w] = await readHealthWorkouts(30);
    expect(w.label).toBe("Träningspass");
    expect(w.calories).toBe(250);
    expect(w.totalCalories).toBeNull();
    expect(w.activeCalories).toBe(250);
  });
});

describe("hjälpfunktioner för passdata", () => {
  it("clipHeartRate håller sig inom passet och sorterar", () => {
    const out = clipHeartRate([
      { timestamp: "2026-12-06T10:10:00Z", bpm: 90 }, { timestamp: "2026-12-06T10:00:00Z", bpm: 80 },
      { timestamp: "2026-12-06T09:59:59Z", bpm: 70 }, { timestamp: "2026-12-06T10:30:01Z", bpm: 60 },
    ], "2026-12-06T10:00:00Z", "2026-12-06T10:30:00Z");
    expect(out.map((s) => s.bpm)).toEqual([80, 90]);
  });

  it("pickWorkoutCalories: total först, sedan aktiva, sedan äldre aggregat", () => {
    expect(pickWorkoutCalories({ calories: 183, activeCalories: 400, totalCalories: 520 })).toBe(520);
    expect(pickWorkoutCalories({ calories: 183, activeCalories: 400 })).toBe(400);
    expect(pickWorkoutCalories({ calories: 183 })).toBe(183);
    expect(pickWorkoutCalories({ calories: 0 })).toBeNull();
  });

  it("friendlySourceName känner igen Tacx och lägger till enhetsnamn", () => {
    expect(friendlySourceName({ sourceName: "", sourceBundleId: "com.garmin.android.apps.tacx" })).toBe("Tacx");
    expect(friendlySourceName({ sourceName: "Galaxy Watch6", sourceBundleId: "com.sec.android.app.shealth" })).toBe("Samsung Health (Galaxy Watch6)");
    expect(friendlySourceName({ sourceName: "", sourceBundleId: "" })).toBe("Hälsoappen");
  });

  it("stepsRelevantFor och summarizeSeriesChannels", () => {
    expect(stepsRelevantFor("RUNNING_TREADMILL")).toBe(true);
    expect(stepsRelevantFor("BIKING_STATIONARY")).toBe(false);
    expect(summarizeSeriesChannels(undefined)).toMatchObject({ avgPowerW: null, avgCadenceRpm: null, avgSpeedKmh: null });
    expect(summarizeSeriesChannels({ powerAvg: 149.6, cadenceAvg: 90.2, speedMsAvg: 10 })).toMatchObject({ avgPowerW: 150, avgCadenceRpm: 90, avgSpeedKmh: 36 });
  });

  it("mergeOverlappingRawWorkouts behåller separata pass och väljer bas på start, inte datamängd", () => {
    const label = (t: string) => (/BIK/.test(t) ? "Cykling" : t);
    const a = tacx({ id: "b-id", heartRate: undefined, workoutType: "BIKING" });
    const lateRich = tacx({ id: "a-id", startDate: iso(60), workoutType: "BIKING_STATIONARY" });
    const other = tacx({ id: "next-day", startDate: "2026-12-07T15:30:00.000Z", endDate: "2026-12-07T16:30:00.000Z" });
    const merged = mergeOverlappingRawWorkouts([lateRich, other, a], label);
    expect(merged).toHaveLength(2);
    expect(merged[0].id).toBe("b-id");
    expect(merged[0].heartRate?.length).toBe(600); // fylldes från det andra passet
  });

  it("dedupeWorkouts tappar inga fält på det pass som förlorar", () => {
    const base = { key: "k", start: START, end: iso(3600), type: "BIKING", label: "Cykling", source: "x", minutes: 60 };
    const rich: HealthWorkout = { ...base, key: "1", distanceKm: 30, calories: 500, steps: null, avgHeartRate: 140, maxHeartRate: 170 };
    const poor: HealthWorkout = { ...base, key: "2", distanceKm: null, calories: null, steps: null, avgHeartRate: null, maxHeartRate: null, avgPowerW: 210, route: [[59, 18], [59.1, 18.1]] };
    const [kept] = dedupeWorkouts([rich, poor]);
    expect(kept.key).toBe("1");
    expect(kept.avgPowerW).toBe(210);
    expect(kept.route).toHaveLength(2);
  });
});

describe("HC-metadata och komplettering av redan importerade pass", () => {
  const workout = (over: Partial<HealthWorkout> = {}): HealthWorkout => ({
    key: "k", start: START, end: iso(3600), type: "BIKING_STATIONARY", label: "Spinning", source: "Tacx", minutes: 60,
    distanceKm: 32.5, calories: 520, activeCalories: 520, totalCalories: null, steps: null, avgHeartRate: 143, maxHeartRate: 184, minHeartRate: 90,
    avgPowerW: 215, maxPowerW: 229, avgCadenceRpm: 89, maxCadenceRpm: 94, avgSpeedKmh: 32.5, maxSpeedKmh: 33.8, nativeV2: true, ...over,
  });

  it("metadata är liten, parsas säkert och dubblerar inte kalorier", () => {
    const m = healthMetaFromWorkout(workout());
    expect(m).toMatchObject({ kcal: 520, avgW: 215, maxW: 229, avgRpm: 89, source: "Tacx", maxPulse: 184 });
    expect(m.activeKcal).toBeUndefined();
    expect(parseHealthMeta('{"kcal":"x","source":" Tacx ","avgW":-3}')).toEqual({ source: "Tacx" });
    expect(parseHealthMeta("trasigt")).toBeNull();
  });

  // Förhållandet för dagens 135-minuterspass före rättningen: bara tid, distans och tempo, kalorier = vilopuls.
  const before = () => ({
    logged_distance_km: null, logged_pulse: null,
    logged_weights: {
      [HC_META_KEY]: JSON.stringify({ kcal: 183, source: "Hälsoappen" }),
      "__cond__Spinning": JSON.stringify({ time: "134.93", dist: "70.16", tempo: "31.2" }),
      "__cond_done__Spinning": "1",
    },
  });

  it("kompletterar puls, watt/kadens-metadata och logged_distance_km utan att röra redigerade värden", () => {
    const patch = missingHealthExtrasPatch(before(), workout({ distanceKm: 70.2, calories: null, activeCalories: null, caloriesChecked: true }))!;
    expect(patch).not.toBeNull();
    expect(patch.logged_distance_km).toBe(70.16); // fanns bara i kortet, inte i kolumnen som statistiken läser
    expect(patch.logged_pulse).toBe(143);
    const cond = JSON.parse(String(patch.logged_weights["__cond__Spinning"]));
    expect(cond).toMatchObject({ time: "134.93", dist: "70.16", tempo: "31.2", pulse: "143", pulseMax: "184", pulseMin: "90" });
    expect(cond.elev).toBeUndefined(); // ingen stigning på en trainer
    const meta = JSON.parse(String(patch.logged_weights[HC_META_KEY]));
    expect(meta.kcal).toBeUndefined(); // basalvärdet 183 tas bort när nya APK:n inte hittar några kaloriposter
    expect(meta).toMatchObject({ avgW: 215, avgRpm: 89, source: "Tacx" });
  });

  it("ersätter gammalt kalorivärde när riktiga poster finns, och är idempotent", () => {
    const first = missingHealthExtrasPatch(before(), workout())!;
    expect(JSON.parse(String(first.logged_weights[HC_META_KEY])).kcal).toBe(520);
    const again = missingHealthExtrasPatch({ ...before(), ...first }, workout());
    expect(again).toBeNull();
  });

  it("rör aldrig befintliga cardiovärden och hoppar över pass med flera konditionsrader", () => {
    const edited = before();
    edited.logged_weights["__cond__Spinning"] = JSON.stringify({ time: "60", dist: "25", tempo: "25", pulse: "120" });
    const patch = missingHealthExtrasPatch(edited, workout())!;
    expect(JSON.parse(String(patch.logged_weights["__cond__Spinning"]))).toMatchObject({ dist: "25", pulse: "120" });
    const two = { ...before(), logged_weights: { ...before().logged_weights, "__cond__Löpning": "{}" } };
    expect(missingHealthExtrasPatch(two, workout())).toBeNull();
  });

  it("passdetaljen visar kalorier, watt, kadens och källa", () => {
    const rows = healthSummaryRows(healthMetaFromWorkout(workout()));
    const text = rows.map((r) => `${r.label}: ${r.value}`).join("\n");
    expect(text).toContain("Kalorier: 520 kcal");
    expect(text).toContain("Effekt (snitt / max): 215 / 229 W");
    expect(text).toContain("Kadens (snitt / max): 89 / 94 rpm");
    expect(text).toContain("Källa: Tacx");
    expect(healthSummaryRows(null)).toEqual([]);
  });
});

describe("behörigheter för passdetaljer", () => {
  it("grupperas som workoutDetails och ger egen status", () => {
    expect([...WORKOUT_DETAIL_PERMISSIONS]).toEqual(["READ_SPEED", "READ_POWER", "READ_CYCLING_PEDALING_CADENCE", "READ_ELEVATION_GAINED"]);
    expect(PERMISSION_GROUPS.workoutDetails).toBe(WORKOUT_DETAIL_PERMISSIONS);
    const all = Object.fromEntries(Object.values(PERMISSION_GROUPS).flat().map((p) => [p, true]));
    expect(parseHealthAccess({ permissions: all }).workoutDetails).toBe(true);
    expect(parseHealthAccess({ permissions: { ...all, READ_POWER: false } }).workoutDetails).toBe(false);
  });

  it("requestMissingHealthPermissions frågar bara efter det som saknas (även när grunddatan redan är beviljad)", async () => {
    const granted = Object.fromEntries(Object.values(PERMISSION_GROUPS).flat().map((p) => [p, true]));
    native.checkHealthPermissions
      .mockResolvedValueOnce({ permissions: { ...granted, READ_SPEED: false, READ_POWER: false, READ_CYCLING_PEDALING_CADENCE: false, READ_ELEVATION_GAINED: false } })
      .mockResolvedValueOnce({ permissions: { ...granted, READ_SPEED: false, READ_POWER: false, READ_CYCLING_PEDALING_CADENCE: false, READ_ELEVATION_GAINED: false } })
      .mockResolvedValue({ permissions: granted });
    native.requestHealthPermissions.mockResolvedValue({ permissions: granted });
    const access = await requestMissingHealthPermissions();
    expect(native.requestHealthPermissions).toHaveBeenCalledTimes(1);
    expect(native.requestHealthPermissions.mock.calls[0][0].permissions.sort()).toEqual([...WORKOUT_DETAIL_PERMISSIONS].sort());
    expect(access.workoutDetails).toBe(true);
  });

  it("frågar inte alls när allt redan är tillåtet", async () => {
    const granted = Object.fromEntries(Object.values(PERMISSION_GROUPS).flat().map((p) => [p, true]));
    native.checkHealthPermissions.mockResolvedValue({ permissions: granted });
    await requestMissingHealthPermissions();
    expect(native.requestHealthPermissions).not.toHaveBeenCalled();
  });
});

describe("native import (GrimWorkoutImport.kt) och patch", () => {
  const kt = readFileSync("scripts/android/GrimWorkoutImport.kt", "utf8");
  const patch = readFileSync("scripts/patch-health-workout-import.cjs", "utf8");

  it("läser sidor med pageToken, begränsar puls till passet och använder inte kalori-aggregatet", () => {
    expect(kt).toContain("pageToken = token");
    expect(kt).toContain("while (token != null && out.size < MAX_SESSIONS)");
    expect(kt).toContain("if (t < startMs || t > endMs) continue");
    expect(kt).not.toContain("ENERGY_TOTAL");
    expect(kt).not.toContain("aggregate(");
    for (const rec of ["ActiveCaloriesBurnedRecord", "TotalCaloriesBurnedRecord", "ElevationGainedRecord", "StepsRecord", "HeartRateRecord"]) expect(kt).toContain(rec);
    // Dygnsposter från andra appar får inte hitta på passvärden, och ursprung summeras aldrig.
    expect(kt).toContain("OTHER_EXTRA_MS");
    expect(kt).toContain("maxByOrNull");
    expect(kt).toContain("segments");
    expect(kt).toContain("laps");
  });

  it("serieläsaren klipper fart/watt/kadens till passet och sammanfattar dem", () => {
    const series = readFileSync("scripts/android/GrimWorkoutSeries.kt", "utf8");
    expect(series).toContain("t in startMs..endMs");
    expect(series).toContain('"summary"');
    expect(series).toContain("GrimOriginPick");
  });

  it("patchskriptet lägger till enum, mapping, manifest och anropen, och verifieras i CI", () => {
    for (const p of ["READ_SPEED", "READ_POWER", "READ_CYCLING_PEDALING_CADENCE", "READ_ELEVATION_GAINED"]) {
      expect(patch).toContain(`android.permission.health.${p}`);
    }
    expect(patch).toContain("TimeRangeFilter.between(Instant.parse(startDate), Instant.parse(endDate))");
    expect(patch).toContain("GrimWorkoutImport.readSessions");
    expect(patch).toContain("GrimWorkoutImport.read(");
    expect(readFileSync("package.json", "utf8")).toContain("node scripts/patch-health-workout-import.cjs");
    const verify = readFileSync("scripts/verify-android-plugins.cjs", "utf8");
    expect(verify).toContain("GRIM_WORKOUT_IMPORT_V2");
    expect(verify).toContain("READ_ELEVATION_GAINED");
  });

  it("det patchade pluginet (efter npm install) har allt på plats", () => {
    const plugin = "node_modules/capacitor-health/android/src/main/java/com/fit_up/health/capacitor/HealthPlugin.kt";
    if (!existsSync(plugin)) return; // lokal körning utan installerat plugin
    const src = readFileSync(plugin, "utf8");
    for (const marker of ["GRIM_HC_WORKOUT_IMPORT_ENUM", "GRIM_HC_WORKOUT_IMPORT_MAPPING", "GrimWorkoutImport.readSessions", "GrimWorkoutImport.read(", "READ_CYCLING_PEDALING_CADENCE"]) {
      expect(src).toContain(marker);
    }
    const body = src.slice(src.indexOf("fun queryWorkouts(call: PluginCall)"));
    const ends = ["\n    @PluginMethod", "private suspend fun addWorkoutMetric"].map((m) => body.indexOf(m, 10)).filter((i) => i > 0);
    const fn = ends.length ? body.slice(0, Math.min(...ends)) : body;
    expect(fn.length).toBeGreaterThan(500);
    expect(src.match(/addWorkoutMetric\(/g)?.length).toBe(1); // bara definitionen: kaloriaggregat per pass anropas inte längre
    expect(fn).not.toContain("toLocalDateTime()");
    expect(fn).not.toContain("aggregate(");
  });
});

describe("integritetspolicyn nämner allt som läses från Health Connect", () => {
  it("varje läsbehörighet i manifestet har en motsvarighet i policyn", () => {
    const policy = readFileSync("src/pages/Privacy.tsx", "utf8");
    const manifest = readFileSync("android/app/src/main/AndroidManifest.xml", "utf8");
    const wanted: Record<string, string> = {
      READ_STEPS: "Steg", READ_ACTIVE_CALORIES_BURNED: "Aktiva och totala", READ_TOTAL_CALORIES_BURNED: "Aktiva och totala",
      READ_DISTANCE: "Distans", READ_EXERCISE: "Träningspass", READ_EXERCISE_ROUTES: "Träningsrutter", READ_HEART_RATE: "Puls",
      READ_RESTING_HEART_RATE: "vilopuls", READ_WEIGHT: "Vikt", READ_SLEEP: "Sömn", READ_SPEED: "Fart, effekt (watt), kadens och höjdmeter",
      READ_POWER: "Fart, effekt (watt), kadens och höjdmeter", READ_CYCLING_PEDALING_CADENCE: "Fart, effekt (watt), kadens och höjdmeter",
      READ_ELEVATION_GAINED: "Fart, effekt (watt), kadens och höjdmeter",
    };
    for (const m of manifest.matchAll(/android\.permission\.health\.(READ_[A-Z_]+)/g)) {
      if (m[1] === "READ_HEALTH_DATA_IN_BACKGROUND") continue;
      expect(wanted[m[1]], `okänd läsbehörighet ${m[1]} – lägg den i policyn och i listan`).toBeDefined();
      expect(policy, m[1]).toContain(wanted[m[1]]);
    }
    expect(policy).toContain("titel, anteckningar, segment och varv");
  });
});

describe("Ihopslagna pass: tidsspann, identitet, löpband och inomhusstigning", () => {
  /** Klockans pass är längre än Tacx-passet (startar 10 s senare, slutar 10 min efter). */
  const longerWatch = (): RawHealthWorkout => ({
    id: "watch-long", startDate: iso(10), endDate: iso(4200), workoutType: "BIKING", exerciseTypeCode: 8,
    sourceName: "Galaxy Watch", sourceBundleId: "com.sec.android.app.shealth", duration: 4190, calories: 700, totalCalories: 700,
    heartRate: [
      ...Array.from({ length: 600 }, (_, i) => ({ timestamp: iso(10 + i * 6), bpm: 140 })),
      ...Array.from({ length: 100 }, (_, i) => ({ timestamp: iso(3610 + i * 5), bpm: 190 })), // efter Tacx-passets slut
    ],
  });

  it("ett längre pass från en annan app ger hela tiden och hela pulsen – inget klipps till basens slut", async () => {
    native.queryWorkouts.mockResolvedValue({ workouts: [tacx({ heartRate: undefined }), longerWatch()] });
    const [w] = await readHealthWorkouts(30);
    expect(w.start).toBe(START);
    expect(w.end).toBe(iso(4200));
    expect(w.minutes).toBe(70);
    expect(w.maxHeartRate).toBe(190); // pulsen efter Tacx-passets slut klipptes bort förut
    expect(w.series?.hr.filter((x) => x != null && x >= 185).length).toBeGreaterThan(0);
    const merged = mergeOverlappingRawWorkouts([tacx(), longerWatch()], (t) => (/BIK/.test(t) ? "Cykling" : t));
    expect(merged).toHaveLength(1);
    expect(merged[0].endDate).toBe(iso(4200));
    expect(merged[0].startDate).toBe(START);
  });

  it("tidsspannet ändrar inte passets nyckel", async () => {
    native.queryWorkouts.mockResolvedValue({ workouts: [tacx()] });
    const [alone] = await readHealthWorkouts(30);
    native.queryWorkouts.mockResolvedValue({ workouts: [tacx({ heartRate: undefined }), longerWatch()] });
    const [merged] = await readHealthWorkouts(30);
    expect(merged.key).toBe(alone.key);
  });

  it("ihopslagna pass bär med sig alla ingående nycklar så att samma pass känns igen om basen byts", async () => {
    native.queryWorkouts.mockResolvedValue({ workouts: [tacx({ heartRate: undefined }), longerWatch()] });
    const [w] = await readHealthWorkouts(30);
    native.queryWorkouts.mockResolvedValue({ workouts: [longerWatch()] });
    const [watchOnly] = await readHealthWorkouts(30);
    expect(w.memberKeys).toEqual(expect.arrayContaining([w.key, watchOnly.key]));
    expect(healthMetaFromWorkout(w).members).toEqual(expect.arrayContaining([w.key, watchOnly.key]));
    expect(healthMetaFromWorkout(w).startMs).toBe(Date.parse(START));
    expect(parseHealthMeta(JSON.stringify(healthMetaFromWorkout(w)))?.members).toEqual(healthMetaFromWorkout(w).members);
  });

  it("sparade kalorier tas bara bort när appen bekräftar att kalorierna lästes", () => {
    const base = (): HealthWorkout => ({
      key: "k", start: START, end: iso(3600), type: "BIKING_STATIONARY", label: "Spinning", source: "Tacx", minutes: 60,
      distanceKm: 32.5, calories: null, activeCalories: null, totalCalories: null, steps: null, avgHeartRate: 143, maxHeartRate: 184, nativeV2: true,
    });
    const completion = () => ({
      logged_distance_km: 32.5, logged_pulse: 143,
      logged_weights: {
        [HC_META_KEY]: JSON.stringify({ kcal: 520, activeKcal: 480, source: "Tacx" }),
        "__cond__Spinning": JSON.stringify({ time: "60", dist: "32.5", pulse: "143" }),
      },
    });
    const kept = missingHealthExtrasPatch(completion(), { ...base(), caloriesChecked: false });
    const keptMeta = kept ? JSON.parse(String(kept.logged_weights[HC_META_KEY])) : { kcal: 520, activeKcal: 480 };
    expect(keptMeta.kcal).toBe(520); // läsfel eller indragen behörighet: ingenting raderas
    expect(keptMeta.activeKcal).toBe(480);
    const unknown = missingHealthExtrasPatch(completion(), base()); // äldre APK utan flaggan
    expect(unknown ? JSON.parse(String(unknown.logged_weights[HC_META_KEY])).kcal : 520).toBe(520);
    const confirmed = missingHealthExtrasPatch(completion(), { ...base(), caloriesChecked: true })!;
    expect(JSON.parse(String(confirmed.logged_weights[HC_META_KEY])).kcal).toBeUndefined(); // bekräftat: inga poster finns
  });

  it("ihopslagna pass är bara «kontrollerade» om alla ingående pass var det, och APK:n skickar flaggan", () => {
    const merged = mergeOverlappingRawWorkouts([tacx({ caloriesChecked: true }), longerWatch()], () => "Cykling");
    expect(merged[0].caloriesChecked).toBe(false);
    const both = mergeOverlappingRawWorkouts([tacx({ caloriesChecked: true }), { ...longerWatch(), caloriesChecked: true }], () => "Cykling");
    expect(both[0].caloriesChecked).toBe(true);
    const kt = readFileSync("scripts/android/GrimWorkoutImport.kt", "utf8");
    expect(kt).toContain('result.put("caloriesChecked"');
    expect(kt).toMatch(/caloriesFailed = true[\s\S]*activeCaloriesError/);
    expect(kt).toMatch(/caloriesFailed = true[\s\S]*totalCaloriesError/);
  });

  it("inomhuspass visar ingen stigning – varken nya, äldre sparade eller uppfräschade", () => {
    const indoor: HealthWorkout = {
      key: "k", start: START, end: iso(3600), type: "BIKING_STATIONARY", label: "Spinning", source: "Tacx", minutes: 60,
      distanceKm: 30, calories: 500, steps: null, avgHeartRate: 140, maxHeartRate: 170, elevationGainedM: 85, nativeV2: true, caloriesChecked: true,
    } as HealthWorkout;
    const meta = healthMetaFromWorkout(indoor);
    expect(meta.elev).toBeUndefined();
    expect(meta.indoor).toBe(true);
    expect(healthSummaryRows({ elev: 85, indoor: true, kcal: 500 }).map((r) => r.label)).not.toContain("Stigning");
    expect(healthSummaryRows({ elev: 85, kcal: 500 }).map((r) => r.label)).toContain("Stigning"); // utomhus visas den
    // äldre sparad rad med stigning i metadatan rensas vid nästa komplettering
    const old = { logged_weights: { [HC_META_KEY]: JSON.stringify({ elev: 85, kcal: 500 }), "__cond__Spinning": JSON.stringify({ time: "60", dist: "30" }) } };
    const patch = missingHealthExtrasPatch(old, indoor)!;
    expect(JSON.parse(String(patch.logged_weights[HC_META_KEY])).elev).toBeUndefined();
  });

  it("löpning och löpband från olika appar blir ETT pass", async () => {
    const run = (over: Partial<RawHealthWorkout>): RawHealthWorkout => ({
      id: "r1", startDate: START, endDate: iso(1800), workoutType: "RUNNING", exerciseTypeCode: 56,
      sourceName: "Galaxy Watch", sourceBundleId: "com.sec.android.app.shealth", duration: 1800, calories: 300, ...over,
    });
    native.queryWorkouts.mockResolvedValue({ workouts: [
      run({}), run({ id: "r2", startDate: iso(20), endDate: iso(1790), workoutType: "RUNNING_TREADMILL", exerciseTypeCode: 57, sourceBundleId: "com.example.treadmill", distance: 5000 }),
    ] });
    const list = await readHealthWorkouts(30);
    expect(list).toHaveLength(1);
    expect(list[0].distanceKm).toBe(5); // löpbandets distans togs med
    expect(workoutFamily("Löpband")).toBe(workoutFamily("Löpning"));
    expect(workoutFamily("Löpning")).not.toBe(workoutFamily("Promenad"));
    const mk = (label: string, key: string): HealthWorkout => ({ key, start: START, end: iso(1800), type: "x", label, source: "s", minutes: 30, distanceKm: 5, calories: null, steps: null, avgHeartRate: null, maxHeartRate: null });
    expect(dedupeWorkouts([mk("Löpning", "a"), mk("Löpband", "b")])).toHaveLength(1);
    expect(dedupeWorkouts([mk("Löpning", "a"), mk("Promenad", "b")])).toHaveLength(2);
  });
});
