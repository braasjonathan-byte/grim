#!/usr/bin/env node
/**
 * GRIM_WORKOUT_IMPORT_V2: komplett import av Health Connect-pass (t.ex. Tacx inomhuscykling).
 * Körs efter patch-health-nutrition-write.cjs. Idempotent (markörer). Kräver ny AAB.
 *  1. Nya läsbehörigheter: fart, effekt, kadens, höjdmeter (enum + mapping + pluginets manifest)
 *  2. GrimWorkoutImport.kt kopieras in (titel, anteckningar, segment, varv, kalorier ur riktiga poster,
 *     steg, höjdmeter, puls begränsad till passet) och queryWorkouts anropar den
 *  3. Pass läses med paginering (pageToken) och i Instant i stället för lokal tid
 */
const fs = require("fs");
const path = require("path");
const PLUGIN_DIR = path.join(__dirname, "..", "node_modules", "capacitor-health", "android", "src", "main");
const KT_DIR = path.join(PLUGIN_DIR, "java/com/fit_up/health/capacitor");
const PLUGIN_KT = path.join(KT_DIR, "HealthPlugin.kt");
const MANIFEST = path.join(PLUGIN_DIR, "AndroidManifest.xml");
const TAG = "[patch-health-workout-import]";

/** Samma lista som HEALTH_PERMS i patch-android-manifest.cjs och WORKOUT_DETAIL_PERMISSIONS i healthSync.ts. */
const READ_PERMS = {
  READ_SPEED: "android.permission.health.READ_SPEED",
  READ_POWER: "android.permission.health.READ_POWER",
  READ_CYCLING_PEDALING_CADENCE: "android.permission.health.READ_CYCLING_PEDALING_CADENCE",
  READ_ELEVATION_GAINED: "android.permission.health.READ_ELEVATION_GAINED",
};

function fail(m) { console.error(`${TAG} ${m} – bygget får inte fortsätta opatchat.`); process.exit(1); }
const writeIfChanged = (f, t) => { if (!fs.existsSync(f) || fs.readFileSync(f, "utf8") !== t) fs.writeFileSync(f, t, "utf8"); };
if (!fs.existsSync(PLUGIN_KT) || !fs.existsSync(MANIFEST)) fail("pluginet saknas");

// 1a. Pluginets manifest.
let manifest = fs.readFileSync(MANIFEST, "utf8");
for (const p of Object.values(READ_PERMS)) {
  if (!manifest.includes(`android:name="${p}"`)) manifest = manifest.replace("<application>", `<uses-permission android:name="${p}"/>\n    <application>`);
}
writeIfChanged(MANIFEST, manifest);

let kt = fs.readFileSync(PLUGIN_KT, "utf8");

// 1b. Enum + mapping.
if (!kt.includes("GRIM_HC_WORKOUT_IMPORT_ENUM")) {
  const a = "    WRITE_NUTRITION, WRITE_HYDRATION;";
  if (!kt.includes(a)) fail("hittade inte NUTRITION-enumen");
  kt = kt.replace(a, "    WRITE_NUTRITION, WRITE_HYDRATION,\n    // GRIM_HC_WORKOUT_IMPORT_ENUM\n    READ_SPEED, READ_POWER, READ_CYCLING_PEDALING_CADENCE, READ_ELEVATION_GAINED;");
}
if (!kt.includes("GRIM_HC_WORKOUT_IMPORT_MAPPING")) {
  const a = '        Pair(CapHealthPermission.WRITE_HYDRATION, "android.permission.health.WRITE_HYDRATION")';
  if (!kt.includes(a)) fail("hittade inte NUTRITION-mappingen");
  const pairs = Object.entries(READ_PERMS).map(([k, v]) => `        Pair(CapHealthPermission.${k}, "${v}")`).join(",\n");
  kt = kt.replace(a, `${a},\n        // GRIM_HC_WORKOUT_IMPORT_MAPPING\n${pairs}`);
}

// 2. GrimWorkoutImport.kt + queryWorkouts.
writeIfChanged(path.join(KT_DIR, "GrimWorkoutImport.kt"), fs.readFileSync(path.join(__dirname, "android", "GrimWorkoutImport.kt"), "utf8"));
// Serie- och distansläsarna kopieras av patch-capacitor-health.cjs; uppdaterade versioner ska alltid vinna.
writeIfChanged(path.join(KT_DIR, "GrimWorkoutSeries.kt"), fs.readFileSync(path.join(__dirname, "android", "GrimWorkoutSeries.kt"), "utf8"));
writeIfChanged(path.join(KT_DIR, "GrimWorkoutDistance.kt"), fs.readFileSync(path.join(__dirname, "android", "GrimWorkoutDistance.kt"), "utf8"));

if (!kt.includes("GRIM_WORKOUT_IMPORT_V2")) {
  const replaceOnce = (from, to, what) => {
    if (!kt.includes(from)) fail(`hittade inte ${what} i queryWorkouts`);
    kt = kt.replace(from, () => to);
  };
  // 3. Instant-intervall (lokal tid gjorde att pass nära fönstrets kant föll bort) + paginering.
  replaceOnce(
    "        val startDateTime = Instant.parse(startDate).atZone(ZoneId.systemDefault()).toLocalDateTime()\n        val endDateTime = Instant.parse(endDate).atZone(ZoneId.systemDefault()).toLocalDateTime()\n\n        val timeRange = TimeRangeFilter.between(startDateTime, endDateTime)",
    "        // GRIM_WORKOUT_IMPORT_V2: Instant, inte LocalDateTime.\n        val timeRange = TimeRangeFilter.between(Instant.parse(startDate), Instant.parse(endDate))",
    "intervallet",
  );
  replaceOnce(
    "                val response = healthConnectClient.readRecords(request)\n\n                val workoutsArray = JSArray()\n",
    "                // GRIM_WORKOUT_IMPORT_V2: alla sidor (pageToken), inte bara den första.\n                val sessions = GrimWorkoutImport.readSessions(healthConnectClient, timeRange)\n                val grantedForImport = try {\n                    healthConnectClient.permissionController.getGrantedPermissions()\n                } catch (e: Exception) {\n                    emptySet<String>()\n                }\n\n                val workoutsArray = JSArray()\n",
    "sessionsläsningen",
  );
  replaceOnce("                for (workout in response.records) {", "                for (workout in sessions) {", "sessionsloopen");
  // Steg + kalorier ersätts av GrimWorkoutImport (riktiga poster, aldrig BMR-aggregatet).
  const stepsAndCalories = /                    if \(includeSteps\) \{\n                        addWorkoutMetric\(workout, workoutObject, getMetricAndMapper\("steps"\)\)\n                    \}\n\n                    val readTotalCaloriesResult = addWorkoutMetric\(workout, workoutObject, getMetricAndMapper\("total-calories"\)\)\n                    if\(!readTotalCaloriesResult\) \{\n                        addWorkoutMetric\(workout, workoutObject, getMetricAndMapper\("active-calories"\)\)\n                    \}\n/;
  if (!stepsAndCalories.test(kt)) fail("hittade inte steg-/kalorieblocket");
  kt = kt.replace(stepsAndCalories, () => `                    // GRIM_WORKOUT_IMPORT_V2: titel, anteckningar, segment, varv, kalorier, steg, höjdmeter och puls.
                    try {
                        val extra = GrimWorkoutImport.read(healthConnectClient, workout, grantedForImport, includeHeartRate, includeSteps)
                        for (k in extra.keys()) workoutObject.put(k, extra.get(k))
                    } catch (e: Exception) {
                        Log.e(tag, "Workout import details failed", e)
                    }
`);
  // Pulsen läses nu i GrimWorkoutImport (begränsad till passet).
  const heartRate = /                    if \(includeHeartRate && hasPermission\(CapHealthPermission\.READ_HEART_RATE\)\) \{\n[\s\S]*?workoutObject\.put\("heartRate", heartRates\)\n                    \}\n/;
  if (!heartRate.test(kt)) fail("hittade inte pulsblocket");
  kt = kt.replace(heartRate, () => "                    // Puls: se GrimWorkoutImport (endast samplingar inom passet).\n");
}
writeIfChanged(PLUGIN_KT, kt);
console.log(`${TAG} fullständig passimport installerad.`);
