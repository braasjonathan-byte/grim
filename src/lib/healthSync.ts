import { Capacitor, registerPlugin } from "@capacitor/core";
import { supabase } from "@/integrations/supabase/client";
import { downsampleHr } from "@/lib/hrCurve";
import { toRoutePoints, type RoutePoint } from "@/lib/importedRoute";
import { buildWorkoutSeries, seriesRichness, type WorkoutSeries } from "@/lib/workoutSeries";
import {
  clipHeartRate, friendlySourceName, mergeOverlappingRawWorkouts, pickWorkoutCalories,
  stepsRelevantFor, summarizeSeriesChannels, workoutFamily,
} from "@/lib/healthWorkoutData";

export type HealthDay = {
  day: string;
  steps: number;
  activeCalories: number;
  sleepMinutes: number;
  // GRIM_HC_EXTRAS: null = ingen data eller ingen behörighet.
  totalCalories?: number | null;
  distanceM?: number | null;
  weightKg?: number | null;
  avgHeartRate?: number | null;
  minHeartRate?: number | null;
  maxHeartRate?: number | null;
  restingHeartRate?: number | null;
};

/** Extravärdena i samma ordning som kolumnerna i health_daily. */
export const HEALTH_EXTRA_COLUMNS = {
  totalCalories: "total_calories",
  distanceM: "distance_m",
  weightKg: "weight_kg",
  avgHeartRate: "avg_heart_rate",
  minHeartRate: "min_heart_rate",
  maxHeartRate: "max_heart_rate",
  restingHeartRate: "resting_heart_rate",
} as const;

/** Behörigheter grupperade efter vad Grim faktiskt gör med datan. */
export const PERMISSION_GROUPS = {
  activity: ["READ_STEPS", "READ_ACTIVE_CALORIES", "READ_DISTANCE", "READ_TOTAL_CALORIES"],
  workouts: ["READ_WORKOUTS"],
  heartRate: ["READ_HEART_RATE", "READ_RESTING_HEART_RATE"],
  sleep: ["READ_SLEEP"],
  weight: ["READ_WEIGHT"],
  /**
   * Fart, effekt (watt), kadens och höjdmeter från importerade pass, t.ex. Tacx inomhuscykling.
   * Hälsobehörigheter i Health Connect – aldrig platsbehörighet.
   */
  workoutDetails: ["READ_SPEED", "READ_POWER", "READ_CYCLING_PEDALING_CADENCE", "READ_ELEVATION_GAINED"],
} as const;

/** Behörigheterna för passdetaljer (läggs till efter första lanseringen, frågas separat). */
export const WORKOUT_DETAIL_PERMISSIONS = PERMISSION_GROUPS.workoutDetails;

export type HealthFeature = keyof typeof PERMISSION_GROUPS;

export const FEATURE_LABELS: Record<HealthFeature, string> = {
  activity: "Steg, kalorier och distans",
  workouts: "Genomförda pass",
  heartRate: "Puls",
  sleep: "Sömn",
  weight: "Vikt",
  workoutDetails: "Fart, watt, kadens och höjdmeter i pass",
};

export type HealthAccess = Record<HealthFeature, boolean>;

const PERMISSIONS = Object.values(PERMISSION_GROUPS).flat() as string[];

/** Minsta uppsättning som krävs för att kortet ska kunna visa något alls. */
const CORE_PERMISSIONS = ["READ_STEPS", "READ_ACTIVE_CALORIES", "READ_DISTANCE"];


type PermissionMap = Record<string, boolean>;
type PermissionResponse = { permissions: PermissionMap[] | PermissionMap };

type HealthPluginLike = {
  isHealthAvailable: () => Promise<{ available: boolean; status?: string }>;
  checkHealthPermissions: (req: { permissions: string[] }) => Promise<PermissionResponse>;
  requestHealthPermissions: (req: { permissions: string[] }) => Promise<PermissionResponse>;
  openHealthConnectSettings: () => Promise<HealthSettingsResult | void>;
  grimHealthDiagnostics?: () => Promise<HealthDiagnostics>;
  grimSettingsDiagnostics?: () => Promise<HealthDiagnostics>;
  showHealthConnectInPlayStore: () => Promise<void>;
  queryAggregated: (req: {
    startDate: string;
    endDate: string;
    dataType: "steps" | "active-calories" | "sleep" | "mindfulness";
    bucket: string;
  }) => Promise<{ aggregatedData: { startDate: string; value: number }[] }>;
  queryRecords?: (req: { startDate: string; endDate: string; dataType: string }) => Promise<{ records: { startDate: string; value: number }[] }>;
  queryWorkouts: (req: {
    startDate: string;
    endDate: string;
    includeHeartRate: boolean;
    includeRoute: boolean;
    includeSteps: boolean;
    /** GRIM_WORKOUT_SERIES_V1: distans-, fart-, watt-, kadens- och efterpulsserier (nyare APK). */
    includeGrimSeries?: boolean;
  }) => Promise<{ workouts: RawHealthWorkout[] }>;
  // GRIM_HC_BACKGROUND: finns bara i APK:er byggda med scripts/patch-health-background.cjs.
  readDailySummary?: (req: { days: number }) => Promise<NativeDailySummary>;
  scheduleBackgroundSync?: (req: { intervalMinutes: number }) => Promise<{ scheduled: boolean }>;
  cancelBackgroundSync?: () => Promise<void>;
  getBackgroundSyncState?: () => Promise<BackgroundSyncState>;
  enqueuePendingWrites?: (req: { workouts: HealthWriteInput[] }) => Promise<{ pending: number }>;
  runBackgroundSyncNow?: () => Promise<Record<string, unknown>>;
  // GRIM_HC_WRITE: finns bara i APK:er byggda med scripts/patch-health-write.cjs.
  writeWorkout?: (req: HealthWriteInput) => Promise<{ recordIds: string[]; wroteCalories: boolean; wroteDistance: boolean }>;
  deleteWorkouts?: (req: { clientRecordIds: string[] }) => Promise<{ deleted: number }>;
};

/** Ett Grim-pass i den form native-lagret skriver till Health Connect. */
export type HealthWriteInput = {
  clientRecordId: string;
  version: number;
  startTime: string;
  endTime: string;
  exerciseType: string;
  title?: string;
  notes?: string;
  calories?: number | null;
  distanceMeters?: number | null;
};

export type NativeDailyRow = {
  day: string;
  steps?: number;
  activeCalories?: number;
  totalCalories?: number;
  distanceM?: number;
  sleepMinutes?: number;
  avgHr?: number;
  minHr?: number;
  maxHr?: number;
  restingHr?: number;
  weightKg?: number;
};
export type NativeDailySummary = { days: NativeDailyRow[]; granted?: string[]; readAt?: string };
export type BackgroundSyncState = {
  featureAvailable: boolean;
  permissionGranted: boolean;
  intervalMinutes: number;
  pendingWrites: number;
  sdkInt?: number;
  cache?: { summary?: NativeDailySummary; lastRun?: { ranAt?: string; result?: string; written?: number } };
};

/** Native dygnsrader → HealthDay. Saknade värden blir null (inte 0) för extravärdena. */
export function healthDaysFromSummary(summary: NativeDailySummary | undefined): HealthDay[] {
  const r = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? Math.round(v) : null);
  return (summary?.days ?? [])
    .filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d.day))
    .map((d) => ({
      day: d.day,
      steps: r(d.steps) ?? 0,
      activeCalories: r(d.activeCalories) ?? 0,
      sleepMinutes: r(d.sleepMinutes) ?? 0,
      totalCalories: r(d.totalCalories),
      distanceM: r(d.distanceM),
      weightKg: typeof d.weightKg === "number" && Number.isFinite(d.weightKg) ? Math.round(d.weightKg * 10) / 10 : null,
      avgHeartRate: r(d.avgHr),
      minHeartRate: r(d.minHr),
      maxHeartRate: r(d.maxHr),
      restingHeartRate: r(d.restingHr),
    }))
    .sort((a, b) => a.day.localeCompare(b.day));
}

/** Grims eget paket – pass som Grim själv skrivit får aldrig importeras tillbaka. */
export const GRIM_PACKAGE = "se.grim.app";

/**
 * Skrivbehörigheter frågas separat och frivilligt. De ingår inte i PERMISSIONS,
 * så läsflödet och "activity"-statusen påverkas inte om användaren nekar.
 */
export const WRITE_PERMISSIONS = ["WRITE_WORKOUTS", "WRITE_ACTIVE_CALORIES", "WRITE_DISTANCE"] as const;

export type HealthWriteAccess = { workouts: boolean; calories: boolean; distance: boolean };
export const EMPTY_WRITE_ACCESS: HealthWriteAccess = { workouts: false, calories: false, distance: false };

export function parseHealthWriteAccess(res: PermissionResponse | undefined): HealthWriteAccess {
  const granted = permissionMap(res);
  return {
    workouts: granted.WRITE_WORKOUTS === true,
    calories: granted.WRITE_ACTIVE_CALORIES === true,
    distance: granted.WRITE_DISTANCE === true,
  };
}


export type RawHealthWorkout = {
  id?: string;
  startDate: string;
  endDate: string;
  workoutType: string;
  sourceName: string;
  sourceBundleId?: string;
  duration: number;
  distance?: number;
  /** Native diagnostik: vilka appar hade distans för passet (GrimWorkoutDistance). */
  distanceDiag?: string;
  steps?: number;
  /** Ett kalorivärde per pass: total ur riktiga poster, annars aktiva (äldre APK: aggregat). */
  calories: number;
  /** GRIM_WORKOUT_IMPORT_V2 (ny APK): aktiva och totala kalorier var för sig, ur riktiga poster. */
  activeCalories?: number;
  totalCalories?: number;
  /** Passets titel och anteckningar i Health Connect (t.ex. "Tacx – Spin Up"). */
  title?: string | null;
  notes?: string;
  /** HC-kod för aktivitetstypen (9 = BIKING_STATIONARY). */
  exerciseTypeCode?: number;
  /**
   * Ny APK: true när kalorierna faktiskt gick att läsa (behörighet finns och ingen läsning föll). Saknas den får appen
   * aldrig dra slutsatsen «inga kalorier» och ta bort redan sparade värden.
   */
  caloriesChecked?: boolean;
  /** Sätts när flera appars pass slagits ihop: vilka råpass som ingår (för stabil identitet). */
  mergedFrom?: Array<Pick<RawHealthWorkout, "id" | "startDate" | "workoutType">>;
  elevationGainedM?: number;
  /** [startMs, slutMs, segmenttyp, repetitioner] */
  segments?: [number, number, number, number][];
  /** [startMs, slutMs, meter | null] */
  laps?: [number, number, number | null][];
  heartRate?: { timestamp: string; bpm: number }[];
  /** ExerciseRoute – finns bara när Health Connect lämnar ut rutten (READ_EXERCISE_ROUTES). */
  route?: { timestamp?: string; lat: number; lng: number; alt?: number }[];
  /** GRIM_WORKOUT_SERIES_V1 från GrimWorkoutSeries.kt: [ms, värde] resp. [startMs, slutMs, meter]. */
  grimSeries?: {
    distance?: [number, number, number][];
    speed?: [number, number][];
    power?: [number, number][];
    cadence?: [number, number][];
    hrAfter?: [number, number][];
    /** Medel/max per kanal ur samplingarna inom passet. */
    summary?: {
      speedMsAvg?: number; speedMsMax?: number;
      powerAvg?: number; powerMax?: number;
      cadenceAvg?: number; cadenceMax?: number;
    };
  };
};

const pairs = (xs: unknown): { t: number; v: number }[] =>
  Array.isArray(xs) ? xs.filter((p) => Array.isArray(p) && p.length >= 2).map((p) => ({ t: Number(p[0]), v: Number(p[1]) })) : [];

/**
 * Hela passets tidsserie ur Health Connect: puls med tidsstämplar (alla APK:er)
 * samt distans, fart, watt, kadens och puls efter passet när APK:n har
 * GrimWorkoutSeries. Null om passet saknar både puls och distansserie.
 */
export function healthWorkoutSeries(w: RawHealthWorkout): WorkoutSeries | null {
  const start = new Date(w.startDate).getTime();
  const end = new Date(w.endDate).getTime();
  const hr = (w.heartRate ?? []).map((s) => ({ t: new Date(s.timestamp).getTime(), v: s.bpm }));
  const g = w.grimSeries ?? {};
  return buildWorkoutSeries({
    start,
    end,
    hr,
    hrAfter: pairs(g.hrAfter),
    distRecords: Array.isArray(g.distance)
      ? g.distance.filter((r) => Array.isArray(r) && r.length >= 3).map((r) => ({ s: Number(r[0]), e: Number(r[1]), m: Number(r[2]) }))
      : undefined,
    speed: pairs(g.speed),
    power: pairs(g.power),
    cadence: pairs(g.cadence),
    route: (w.route ?? []).map((p) => ({ t: p.timestamp ? new Date(p.timestamp).getTime() : NaN, lat: Number(p.lat), lng: Number(p.lng) })),
  });
}

const Health = registerPlugin<HealthPluginLike>("HealthPlugin");

/** Samma HealthPlugin-proxy som healthSync. Andra moduler får inte registrera pluginet igen. */
export function getHealthPlugin(): HealthPluginLike {
  return Health;
}

/** Varje automatiskt anrop mot hälsoappen får ta max så här lång tid. */
export const STEP_TIMEOUT_MS = 20000;

/**
 * Behörighetsdialogen styrs av användaren och måste få ta längre tid än ett
 * vanligt native-anrop, utan att någonsin kunna vänta för evigt.
 */
export const DIALOG_TIMEOUT_MS = 12000;

/**
 * När appen döljs har behörighetsrutan i Health Connect tagit över skärmen.
 * Då styr användaren tiden; gränsen förlängs till detta skyddsnät, strax efter
 * native-lagrets egna gränser (proxy 120 s, plugin 125 s).
 */
export const DIALOG_VISIBLE_TIMEOUT_MS = 130000;


/**
 * Health Connect kan lämna löften ohanterade. Timern är helt fristående från
 * native-anropet och måste därför alltid kunna avvisa även om bryggan kraschar.
 */
export function withTimeout<T>(
  promise: Promise<T>,
  ms: number,
  message: string,
  code: HealthErrorCode = "data-timeout",
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      healthLog("timeout", message);
      reject(new HealthError(code, message));
    }, ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      },
    );
  });
}

type VisibilityTarget = {
  hidden?: boolean;
  addEventListener: (type: string, listener: () => void) => void;
  removeEventListener: (type: string, listener: () => void) => void;
};

function visibilityTarget(): VisibilityTarget | null {
  return typeof document === "undefined" ? null : (document as unknown as VisibilityTarget);
}

/**
 * Hård, oberoende tidsgräns för behörighetsdialogen. En tidigare variant
 * pausade timern när appen tappade fokus; på vissa telefoner rapporterades
 * fönstret som dolt även när ingen användbar dialog visades och synken kunde då
 * hänga för evigt. Native-anropet får aldrig styra eller stoppa denna timer.
 */
export function withDialogTimeout<T>(
  promise: Promise<T>,
  message: string,
  timeoutMs = STEP_TIMEOUT_MS,
  /**
   * Valfritt: blir appen dold innan timeoutMs (rutan syns) förlängs gränsen till
   * totalt visibleTimeoutMs räknat från start. Gränsen är fortfarande hård och
   * kan aldrig bli oändlig.
   */
  visibleTimeoutMs?: number,
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const startedAt = Date.now();
    let limit = timeoutMs;
    const fire = () => {
      healthLog("permission dialog hard timeout", { timeoutMs: limit });
      cleanup();
      reject(new HealthError("dialog-timeout", message));
    };
    let timer = setTimeout(fire, timeoutMs);
    const target = visibleTimeoutMs && visibleTimeoutMs > timeoutMs ? visibilityTarget() : null;
    const onChange = () => {
      if (!target?.hidden || limit !== timeoutMs) return;
      limit = visibleTimeoutMs!;
      clearTimeout(timer);
      timer = setTimeout(fire, Math.max(0, limit - (Date.now() - startedAt)));
      healthLog("permission dialog visible – extending timeout", { timeoutMs: limit });
    };
    const cleanup = () => {
      clearTimeout(timer);
      target?.removeEventListener("visibilitychange", onChange);
    };
    target?.addEventListener("visibilitychange", onChange);
    promise.then(
      (value) => {
        cleanup();
        resolve(value);
      },
      (err) => {
        cleanup();
        reject(err);
      },
    );
  });
}

/** Loggas i Android Logcat (taggen "Capacitor/Console") så fel går att spåra på riktig enhet. */
const healthTrail: string[] = [];
const trailListeners = new Set<(t: string[]) => void>();
export function subscribeHealthTrail(fn: (t: string[]) => void) {
  trailListeners.add(fn);
  fn([...healthTrail]);
  return () => void trailListeners.delete(fn);
}

export function healthLog(step: string, detail?: unknown) {
  try {
    let d = "";
    try { d = detail === undefined ? "" : typeof detail === "string" ? detail : JSON.stringify(detail); } catch { d = String(detail); }
    healthTrail.unshift(`${new Date().toLocaleTimeString("sv-SE")} ${step}${d ? " " + d.slice(0, 300) : ""}`);
    healthTrail.length = Math.min(healthTrail.length, 60);
    trailListeners.forEach((fn) => fn([...healthTrail]));
  } catch { /* ignore */ }
  try {
    console.info(`[health] ${new Date().toISOString()} step=${step}`, detail === undefined ? "" : detail);
  } catch {
    /* ignore */
  }
}

/** Alla feltillstånd i hälsokedjan har en egen kod så gränssnittet kan svara rätt. */
export type HealthErrorCode =
  | "not-installed"
  | "update-required"
  | "launcher-setup"
  | "launch-failed"
  | "intent-unresolved"
  | "dialog-closed"
  | "sync-timeout"
  | "dialog-timeout"
  | "callback-invalid"
  | "denied"
  | "partial"
  | "data-timeout"
  | "save-failed"
  | "unknown";

export class HealthError extends Error {
  code: HealthErrorCode;
  constructor(code: HealthErrorCode, message: string) {
    super(message);
    this.name = "HealthError";
    this.code = code;
  }
}

export function healthErrorCode(err: unknown): HealthErrorCode {
  return err instanceof HealthError ? err.code : "unknown";
}

/**
 * Kort felkod som användaren kan läsa upp vid support. Varje troligt fel i
 * hälsokedjan har en egen kod så att det går att skilja dem åt.
 */
export const HEALTH_ERROR_REFS: Record<HealthErrorCode, string> = {
  "not-installed": "HC-01",
  "update-required": "HC-02",
  "launcher-setup": "HC-03",
  "launch-failed": "HC-03b",
  "intent-unresolved": "HC-03c",
  "dialog-closed": "HC-04c",
  "sync-timeout": "HC-09",
  "dialog-timeout": "HC-04",
  "callback-invalid": "HC-04b",
  denied: "HC-05",
  partial: "HC-06",
  "data-timeout": "HC-07",
  "save-failed": "HC-08",
  unknown: "HC-99",
};

/** Kort förklaring per felkod, visas under felmeddelandet. */
export const HEALTH_ERROR_HINTS: Record<HealthErrorCode, string> = {
  "not-installed": "Health Connect-appen är inte installerad.",
  "update-required": "Health Connect behöver uppdateras.",
  "launcher-setup": "Android kunde inte förbereda behörighetsdialogen.",
  "launch-failed": "Android kunde inte öppna Health Connects behörighetsruta alls.",
  "intent-unresolved": "Android hittar ingen Health Connect-vy som kan visa behörighetsrutan.",
  "dialog-closed": "Health Connect stängdes utan att skicka något svar.",
  "sync-timeout": "Hela synken tog för lång tid (säkerhetsgräns).",
  "dialog-timeout": "Ingen bekräftelse på att rutan visades, och inget svar kom i tid.",
  "callback-invalid": "Rutan svarade, men svaret gick inte att tolka.",
  denied: "Behörigheten nekades.",
  partial: "Bara en del av behörigheterna gavs.",
  "data-timeout": "Behörighet finns, men datahämtningen svarade inte.",
  "save-failed": "Datan hämtades men kunde inte sparas i Grim.",
  unknown: "Okänt fel i hälsokopplingen.",
};

export function healthErrorRef(err: unknown): string {
  return HEALTH_ERROR_REFS[healthErrorCode(err)];
}

/** Meddelande + felkod, färdigt att visa i gränssnittet. */
export function formatHealthError(err: unknown, fallback = "Kunde inte hämta hälsodata") {
  const code = healthErrorCode(err);
  const ref = HEALTH_ERROR_REFS[code];
  const message = (err as { message?: string })?.message || fallback;
  return { code, ref, message, hint: HEALTH_ERROR_HINTS[code], label: `Felkod ${ref}` };
}

/** Hur appen ska bete sig när hälsoplattformen inte går att nå. */
export type HealthAvailability = "available" | "not-installed" | "update-required" | "not-supported";

export async function healthAvailability(): Promise<HealthAvailability> {
  const plugin = loadPlugin();
  if (!plugin) return "not-supported";
  try {
    const res = await withTimeout(
      plugin.isHealthAvailable(),
      STEP_TIMEOUT_MS,
      "Health Connect svarade inte.",
    );
    healthLog("availability", res);
    if (res?.available) return "available";
    if (res?.status === "update-required") return "update-required";
    if (res?.status === "not-installed") return "not-installed";
  } catch (err) {
    healthLog("availability check failed", err);
  }
  // På Android betyder "inte tillgänglig" i praktiken att Health Connect
  // saknas eller behöver uppdateras – då ska användaren till Play Store.
  return Capacitor.getPlatform() === "android" ? "not-installed" : "not-supported";
}


/**
 * VIKTIGT: synkron och får aldrig awaitas. registerPlugin() ger en Proxy som
 * svarar på ALLA egenskaper – även `then`. Returneras den från en async-funktion
 * (eller awaitas) behandlar JS den som ett löfte och anropar native "then", som
 * aldrig kallar tillbaka – då hänger varje Health Connect-anrop för evigt,
 * innan någon timeout ens har startat (rotorsaken till "Inte kopplad" /
 * evig synk / diagnostik som stannar efter "diagnostics start").
 */
function loadPlugin(): HealthPluginLike | null {
  if (!Capacitor.isNativePlatform()) return null;
  return Health;
}

export function isHealthSupported() {
  return Capacitor.isNativePlatform();
}

/** Namnet på telefonens hälsoapp i texter som användaren ser. */
export function healthAppName(platform: string = Capacitor.getPlatform()): string {
  return platform === "ios" ? "Apple Hälsa" : "Health Connect";
}

export async function isHealthAvailable(): Promise<boolean> {
  const plugin = loadPlugin();
  if (!plugin) return false;
  try {
    const res = await withTimeout(
      plugin.isHealthAvailable(),
      STEP_TIMEOUT_MS,
      "Health Connect svarade inte.",
    );
    healthLog("availability", res);
    return !!res?.available;
  } catch (err) {
    healthLog("availability check failed", err);
    return false;
  }
}

function permissionMap(res: PermissionResponse | undefined): PermissionMap {
  const raw = res?.permissions as unknown;
  if (!raw) return {};
  const list = Array.isArray(raw) ? raw : [raw as Record<string, boolean>];
  return Object.assign({}, ...list.filter(Boolean));
}

function allGranted(res: PermissionResponse | undefined, required: readonly string[]): boolean {
  const granted = permissionMap(res);
  return required.every((permission) => granted[permission] === true);
}

const EMPTY_ACCESS: HealthAccess = { activity: false, workouts: false, heartRate: false, sleep: false, weight: false, workoutDetails: false };
const ALL_ACCESS: HealthAccess = { activity: true, workouts: true, heartRate: true, sleep: true, weight: true, workoutDetails: true };

function accessFrom(res: PermissionResponse | undefined): HealthAccess {
  const granted = permissionMap(res);
  const has = (list: readonly string[]) => list.every((p) => granted[p] === true);
  // Aktivitet räcker med steg ELLER kalorier – distans används bara i pass.
  const someActivity = PERMISSION_GROUPS.activity.some((p) => granted[p] === true);
  return {
    activity: someActivity,
    workouts: has(PERMISSION_GROUPS.workouts),
    // Puls räcker med vanlig puls ELLER vilopuls (delvis beviljat är ok).
    heartRate: PERMISSION_GROUPS.heartRate.some((p) => granted[p] === true),
    sleep: has(PERMISSION_GROUPS.sleep),
    weight: has(PERMISSION_GROUPS.weight),
    // Alla fyra krävs för ett komplett pass, men en del ger redan mer data än inget (se readHealthWorkouts).
    workoutDetails: has(PERMISSION_GROUPS.workoutDetails),
  };
}

/** Exponerad för tester: tolkar plugin-svaret till status per datatyp. */
export function parseHealthAccess(res: PermissionResponse | undefined): HealthAccess {
  return accessFrom(res);
}

/** Vilka datatyper Grim faktiskt får läsa just nu. */
export async function checkHealthAccess(throwOnError = false): Promise<HealthAccess> {
  const plugin = loadPlugin();
  if (!plugin) return EMPTY_ACCESS;
  // iOS svarar inte tillförlitligt på check – där avgörs det vid läsning.
  if (Capacitor.getPlatform() === "ios") {
    return ALL_ACCESS;
  }
  try {
    const res = await withTimeout(
      plugin.checkHealthPermissions({ permissions: [...PERMISSIONS] }),
      STEP_TIMEOUT_MS,
      "Health Connect svarade inte när behörigheterna lästes.",
    );
    healthLog("check permissions response", res);
    return accessFrom(res);
  } catch (err) {
    healthLog("check permissions failed", err);
    if (throwOnError) throw classifyNativeHealthError(err);
    return EMPTY_ACCESS;
  }
}

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err ?? "");
}

export function classifyNativeHealthError(err: unknown): HealthError {
  if (err instanceof HealthError) return err;
  const message = errorMessage(err);
  if (message.includes("HC_NATIVE_03") || /register.*ActivityResult|launcher.*initial/i.test(message)) {
    return new HealthError("launcher-setup", "Behörighetsdialogen kunde inte förberedas av Android. Starta om appen och försök igen.");
  }
  if (message.includes("HC_NATIVE_05") || /ActivityNotFoundException|not resolve activity/i.test(message)) {
    return new HealthError(
      "launch-failed",
      "Android kunde inte öppna Health Connects behörighetsruta. Öppna Health Connect-appen en gång och försök igen.",
    );
  }
  if (message.includes("HC_NATIVE_07")) {
    return new HealthError("intent-unresolved", "Android hittar ingen Health Connect-vy för behörighetsrutan.");
  }
  if (message.includes("HC_NATIVE_08")) {
    return new HealthError("dialog-closed", "Health Connect stängdes utan att skicka något svar.");
  }
  if (message.includes("HC_NATIVE_06")) {
    return new HealthError(
      "callback-invalid",
      "Health Connect svarade, men svaret gick inte att tolka. Försök igen och godkänn i rutan som visas.",
    );
  }
  if (message.includes("HC_NATIVE_09")) {
    return new HealthError("unknown", "Health Connect gick inte att nå från Grim. Öppna Health Connect en gång och försök igen.");
  }
  if (message.includes("HC_WRITE_DENIED")) {
    return new HealthError("denied", "Grim får inte spara pass i Health Connect.");
  }
  if (message.includes("HC_NATIVE_04")) {
    return new HealthError("dialog-timeout", "Inget svar kom från Health Connect, och det går inte att bekräfta att rutan visades.");
  }
  return new HealthError("unknown", message || "Okänt fel i hälsokopplingen.");
}

export async function requestHealthPermissions(): Promise<HealthAccess> {
  const plugin = loadPlugin();
  if (!plugin) throw new HealthError("unknown", "Hälsodata är bara tillgängligt i Grim-appen på mobilen.");

  const availability = await healthAvailability();
  if (availability !== "available") {
    throw new HealthError(
      availability === "not-installed" ? "not-installed" : availability === "update-required" ? "update-required" : "unknown",
      availability === "not-installed"
        ? "Health Connect är inte installerat på telefonen. Installera det och försök igen."
        : availability === "update-required"
          ? "Health Connect behöver uppdateras innan Grim kan läsa hälsodata."
          : "Hälsoappen är inte tillgänglig på den här enheten.",
    );
  }

  healthLog("health connect available");
  // Förkontrollen får aldrig blockera dialogen. Svarar Health Connect inte i tid
  // fortsätter vi och låter användaren godkänna – bara ett trasigt native-upplägg
  // (launcher-setup) är ett verkligt hinder.
  let existing = EMPTY_ACCESS;
  try {
    existing = await checkHealthAccess(true);
  } catch (err) {
    const preError = classifyNativeHealthError(err);
    healthLog("pre-check failed – fortsätter till dialogen", { code: preError.code });
    if (preError.code === "launcher-setup") throw preError;
  }
  if (existing.activity) return existing;

  const req = { permissions: [...PERMISSIONS] };
  const coreReq = { permissions: [...CORE_PERMISSIONS] };
  let res: PermissionResponse | undefined;
  healthLog("requesting permissions", req.permissions);

  /**
   * Systemdialogen kan starta om appens aktivitet. Då tappar hälsomodulen
   * kopplingen till det pågående anropet och svaret kommer aldrig tillbaka.
   * Därför läser vi av det verkliga läget så fort appen är i förgrunden igen,
   * i stället för att lita enbart på svaret från modulen.
   */
  const settledOnResume = async (): Promise<HealthAccess | null> => {
    const target = visibilityTarget();
    if (!target) return null;
    await new Promise<void>((resolve) => {
      let sawHidden = false;
      const onChange = () => {
        if (target.hidden) {
          sawHidden = true;
        } else if (sawHidden) {
          target.removeEventListener("visibilitychange", onChange);
          resolve();
        }
      };
      target.addEventListener("visibilitychange", onChange);
    });
    healthLog("appen tillbaka efter dialogen – läser av behörigheterna");
    for (let i = 0; i < 6; i++) {
      await new Promise((r) => setTimeout(r, 500));
      const access = await checkHealthAccess();
      if (access.activity) return access;
    }
    return null;
  };

  const request = async (request: { permissions: string[] }) => {
    const resumed = settledOnResume();
    healthLog("permission dialog request started", { count: request.permissions.length });
    const result = await Promise.race([
      withDialogTimeout(
        plugin.requestHealthPermissions(request),
        "Health Connect svarade inte i tid, och vi kan inte bekräfta att godkännanderutan visades.",
        DIALOG_TIMEOUT_MS,
        DIALOG_VISIBLE_TIMEOUT_MS,
      ).then((r) => ({ kind: "plugin" as const, res: r })),
      resumed.then((access) => (access ? { kind: "access" as const, access } : new Promise<never>(() => {}))),
    ]);
    healthLog("permission dialog result received", { kind: result.kind });
    return result;
  };

  try {
    const first = await request(req);
    if (first.kind === "access") return first.access;
    res = first.res;
  } catch (err: any) {
    const firstError = classifyNativeHealthError(err);
    healthLog("permission request failed", { code: firstError.code, message: firstError.message });
    if (firstError.code === "launcher-setup" || firstError.code === "launch-failed" || firstError.code === "intent-unresolved") throw firstError;
    // Har användaren hunnit godkänna trots att svaret uteblev? Läs av läget.
    const afterFirst = await checkHealthAccess();
    if (afterFirst.activity) return afterFirst;
    // Vissa enheter avvisar hela begäran om en behörighet inte stöds –
    // försök då med enbart grunddatan.
    try {
      const second = await request(coreReq);
      if (second.kind === "access") return second.access;
      res = second.res;
    } catch (fallbackErr: any) {
      const fallbackError = classifyNativeHealthError(fallbackErr);
      healthLog("fallback permission request failed", { code: fallbackError.code, message: fallbackError.message });
      const afterFallback = await checkHealthAccess();
      if (afterFallback.activity) return afterFallback;
      // Inställningarna öppnas av openHealthPermissions() – en gång, med felkod.
      if (["launcher-setup", "launch-failed", "intent-unresolved", "dialog-closed"].includes(fallbackError.code)) throw fallbackError;
      if (firstError.code === "dialog-timeout" || fallbackError.code === "dialog-timeout") {
        throw new HealthError(
          "dialog-timeout",
          "Inget svar kom från Health Connect inom tidsgränsen, och vi kan inte bekräfta att godkännanderutan visades.",
        );
      }
      throw new HealthError("denied", "Grim fick inte behörighet att läsa steg eller aktiva kalorier.");
    }
  }


  healthLog("permission response", res);
  if (Capacitor.getPlatform() === "ios") {
    return ALL_ACCESS;
  }
  // Läs alltid av det verkliga läget: reservbegäran frågar bara om grunddatan,
  // så svaret där saknar pass, puls och sömn även när de redan är beviljade.
  let access = await checkHealthAccess();
  if (!access.activity) access = accessFrom(res);


  if (!access.activity) {
    // Health Connect visar ingen dialog om användaren nekat två gånger.
    // openHealthPermissions() öppnar då Grims sida i Health Connect (en gång).
    throw new HealthError(
      "denied",
      "Grim har inte behörighet ännu. Välj Grim i Health Connect och tillåt Steg, Aktiva kalorier och Distans – i Samsung Health måste synk till Health Connect också vara på.",
    );
  }
  if (!access.workouts || !access.heartRate || !access.sleep || !access.weight) {
    healthLog("partial access", access);
  }

  return access;
}

/**
 * Frågar bara efter de läsbehörigheter som ännu saknas (t.ex. fart/watt/kadens efter en uppdatering).
 * requestHealthPermissions() återvänder direkt när grunddatan redan är beviljad, så befintliga användare
 * skulle annars aldrig få frågan om nya behörigheter. Kastar HealthError om dialogen inte kunde visas.
 */
export async function requestMissingHealthPermissions(): Promise<HealthAccess> {
  const plugin = loadPlugin();
  if (!plugin) throw new HealthError("unknown", "Hälsodata är bara tillgängligt i Grim-appen på mobilen.");
  if (Capacitor.getPlatform() === "ios") return ALL_ACCESS;
  const before = await checkHealthAccess(true);
  const res = await withTimeout(
    plugin.checkHealthPermissions({ permissions: [...PERMISSIONS] }),
    STEP_TIMEOUT_MS,
    "Health Connect svarade inte när behörigheterna lästes.",
  ).catch((err) => { throw classifyNativeHealthError(err); });
  const granted = permissionMap(res);
  const missing = PERMISSIONS.filter((p) => granted[p] !== true);
  if (missing.length === 0) return before;
  healthLog("requesting missing permissions", missing);
  try {
    await withDialogTimeout(
      plugin.requestHealthPermissions({ permissions: missing }),
      "Health Connect svarade inte i tid, och vi kan inte bekräfta att godkännanderutan visades.",
      DIALOG_TIMEOUT_MS,
      DIALOG_VISIBLE_TIMEOUT_MS,
    );
  } catch (err) {
    throw classifyNativeHealthError(err);
  }
  return checkHealthAccess();
}

/** Har appen redan behörighet att läsa grunddatan? */
export async function hasHealthPermissions(): Promise<boolean> {
  return (await checkHealthAccess()).activity;
}


/** Svar från native V2 (GRIM_SETTINGS_V2); äldre APK:er svarar utan innehåll. */
export type HealthSettingsResult = { opened?: string; sdkInt?: number; tried?: string[] };

export async function openHealthSettings(): Promise<HealthSettingsResult> {
  const plugin = loadPlugin();
  if (!plugin) throw new HealthError("unknown", "Hälsodata är inte tillgängligt i den här appen.");
  healthLog("opening app health permissions");
  if (Capacitor.getPlatform() === "ios") {
    try {
      await withTimeout(
        (plugin as unknown as { openAppleHealthSettings: () => Promise<void> }).openAppleHealthSettings(),
        12000,
        "Apple Hälsa svarade inte.",
      );
      return { opened: "apple-health" };
    } catch (err) {
      const detail = err instanceof Error ? err.message : String(err);
      throw new HealthError("launcher-setup", `Kunde inte öppna Apple Hälsa. (${detail})`);
    }
  }
  try {
    // V2 provar upp till fem vägar med 1,5 s kontroll per väg – ge den tid.
    const res = await withTimeout(
      plugin.openHealthConnectSettings(),
      12000,
      "Android svarade inte när Grims Health Connect-behörigheter skulle öppnas.",
    );
    const result: HealthSettingsResult = res && typeof res === "object" ? res : {};
    healthLog("app health permissions opened", result);
    return result;
  } catch (err) {
    healthLog("app health permissions failed", err);
    const detail = err instanceof Error ? err.message : String(err);
    throw new HealthError("launcher-setup", `Kunde inte öppna Grims behörighetssida i Health Connect. (${detail})`);
  }
}

/**
 * "Behörigheter"-knappen: öppnar alltid Grims sida i Health Connect
 * (MANAGE_HEALTH_PERMISSIONS för paketet, med native fallback-kedja).
 * Godkännanderutan (requestHealthPermissions) används inte härifrån – den
 * kan på Android 14 utan rationale-alias tyst utebli och låta knappen hänga.
 */
export async function openHealthPermissions(): Promise<{ mode: "settings"; result: HealthSettingsResult }> {
  return { mode: "settings", result: await openHealthSettings() };
}

export async function installHealthConnect(): Promise<void> {
  const plugin = loadPlugin();
  if (!plugin) return;
  try {
    await plugin.showHealthConnectInPlayStore();
  } catch {
    /* ignore */
  }
}

/**
 * Dagnyckel i telefonens egen tidszon. Health Connect grupperar dygn lokalt, så
 * en UTC-nyckel skulle flytta svensk data till fel datum (t.ex. midnatt 16:e
 * blir 22:00 den 15:e i UTC).
 */
/** Midnatt lokal tid för dagen `daysBack` kalenderdagar före `from` (tål sommartidsbyte). */
export function localDayStart(from: Date, daysBack: number): Date {
  return new Date(from.getFullYear(), from.getMonth(), from.getDate() - daysBack);
}

export function dayKey(date: Date) {
  const y = date.getFullYear();
  const m = `${date.getMonth() + 1}`.padStart(2, "0");
  const d = `${date.getDate()}`.padStart(2, "0");
  return `${y}-${m}-${d}`;
}


const LAST_SYNC_KEY = "grim_health_last_sync";

/** Minsta respektive största fönster vi hämtar per synk. */
export const MIN_SYNC_DAYS = 2;
export const MAX_SYNC_DAYS = 30;

export function getLastHealthSync(): string | null {
  try {
    return localStorage.getItem(LAST_SYNC_KEY);
  } catch {
    return null;
  }
}

export function setLastHealthSync(iso = new Date().toISOString()) {
  try {
    localStorage.setItem(LAST_SYNC_KEY, iso);
  } catch {
    /* ignore */
  }
}

/**
 * Hur många dagar bakåt som ska hämtas. Utgår från senaste lyckade synk så att
 * inga dagar hoppas över om appen inte varit öppen på ett tag – men aldrig
 * färre än MIN_SYNC_DAYS (dagens data ändras hela tiden) eller fler än
 * MAX_SYNC_DAYS.
 */
export function syncWindowDays(lastSyncIso: string | null, now = new Date()): number {
  if (!lastSyncIso) return 7;
  const then = new Date(lastSyncIso).getTime();
  if (!Number.isFinite(then)) return 7;
  const elapsedDays = Math.ceil((now.getTime() - then) / 86400000) + 1;
  return Math.min(MAX_SYNC_DAYS, Math.max(MIN_SYNC_DAYS, elapsedDays));
}

/** Hämtar steg, aktiva kalorier och sömn per dag för de senaste `days` dagarna. */
export async function readHealthDays(days = 7): Promise<HealthDay[]> {
  const plugin = loadPlugin();
  if (!plugin) throw new HealthError("unknown", "Hälsodata är bara tillgängligt i Grim-appen på mobilen.");

  const end = new Date();
  const start = localDayStart(end, days - 1);


  const request = {
    startDate: start.toISOString(),
    endDate: end.toISOString(),
    bucket: "day",
  };

  healthLog("data request started", { days });
  if (typeof plugin.readDailySummary === "function") {
    try {
      const summary = await withTimeout(
        plugin.readDailySummary({ days }),
        STEP_TIMEOUT_MS,
        "Health Connect svarade inte när dygnsdata hämtades.",
      );
      const rows = healthDaysFromSummary(summary);
      healthLog("daily summary received", { days: rows.length, granted: summary?.granted });
      if (rows.length > 0) return rows;
    } catch (err) {
      // Faller tillbaka på de äldre anropen nedan – felet loggas.
      healthLog("daily summary failed – using legacy queries", errorMessage(err));
    }
  }
  const empty = { aggregatedData: [] as { startDate: string; value: number }[] };
  const errors: unknown[] = [];
  const [steps, calories, sleep] = await Promise.all([
    // Steg och kalorier kan vara nekade var för sig – den ena får inte stoppa den andra.
    withTimeout(
      plugin.queryAggregated({ ...request, dataType: "steps" }),
      STEP_TIMEOUT_MS,
      "Health Connect svarade inte när steg hämtades.",
    ).catch((err) => {
      healthLog("steps query failed", err);
      errors.push(err);
      return empty;
    }),
    withTimeout(
      plugin.queryAggregated({ ...request, dataType: "active-calories" }),
      STEP_TIMEOUT_MS,
      "Health Connect svarade inte när aktiva kalorier hämtades.",
    ).catch((err) => {
      healthLog("calories query failed", err);
      errors.push(err);
      return empty;
    }),
    // Sömn är frivilligt – saknad behörighet eller ett opatchat plugin får inte
    // stoppa steg och kalorier, men felet ska synas i loggen.
    withTimeout(
      plugin.queryAggregated({ ...request, dataType: "sleep" }),
      STEP_TIMEOUT_MS,
      "Health Connect svarade inte när sömn hämtades.",
    ).catch((err) => {
      healthLog("sleep query failed", err);
      return { aggregatedData: [] };
    }),
  ]);

  // Båda misslyckades – då är det ett riktigt fel som ska nå användaren.
  if (errors.length === 2) throw errors[0];



  const map = new Map<string, HealthDay>();
  for (let i = 0; i < days; i += 1) {
    // Kalenderdagar, inte 24 h-steg: vid sommartid/vintertid är ett dygn 23 eller 25 h.
    const d = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i);
    const key = dayKey(d);
    map.set(key, { day: key, steps: 0, activeCalories: 0, sleepMinutes: 0 });
  }

  for (const sample of steps.aggregatedData ?? []) {
    const key = dayKey(new Date(sample.startDate));
    const entry = map.get(key);
    if (entry) entry.steps += Math.round(sample.value || 0);
  }
  for (const sample of calories.aggregatedData ?? []) {
    const key = dayKey(new Date(sample.startDate));
    const entry = map.get(key);
    if (entry) entry.activeCalories += Math.round(sample.value || 0);
  }
  for (const sample of sleep.aggregatedData ?? []) {
    const key = dayKey(new Date(sample.startDate));
    const entry = map.get(key);
    if (entry) entry.sleepMinutes += Math.round(sample.value || 0);
  }

  healthLog("data response received", { days: map.size });
  return Array.from(map.values()).sort((a, b) => a.day.localeCompare(b.day));
}

export async function saveHealthDays(userId: string, rows: HealthDay[]) {
  if (!rows.length) return;
  const basePayload = rows.map((row) => ({
    user_id: userId,
    day: row.day,
    steps: row.steps,
    active_calories: row.activeCalories,
    sleep_minutes: row.sleepMinutes,
    source: Capacitor.getPlatform() === "ios" ? "apple-health" : "health-connect",
    updated_at: new Date().toISOString(),
  }));
  const payload = rows.map((row, i) => ({ ...basePayload[i], ...extraColumns(row) }));
  healthLog("database save started", { rows: payload.length });
  try {
    let { error } = await withTimeout(
      Promise.resolve(supabase.from("health_daily").upsert(payload as never, { onConflict: "user_id,day" })),
      15000,
      "Datan hämtades men databasen svarade inte i tid.",
    );
    if (error && isMissingColumnError(error)) {
      // Migrationen med extrakolumnerna är inte körd än – spara grunddatan ändå.
      healthLog("extra columns missing – saving base columns only", error.message);
      ({ error } = await withTimeout(
        Promise.resolve(supabase.from("health_daily").upsert(basePayload, { onConflict: "user_id,day" })),
        15000,
        "Datan hämtades men databasen svarade inte i tid.",
      ));
    }
    if (error) throw error;
    healthLog("database save completed", { rows: payload.length });
  } catch (err) {
    healthLog("database save failed", errorMessage(err));
    throw new HealthError("save-failed", "Hälsodatan hämtades men kunde inte sparas i Grim.");
  }
}

/** Bara kolumner med värde skickas, så en saknad behörighet inte nollar gammal data. */
export function extraColumns(row: HealthDay): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [key, column] of Object.entries(HEALTH_EXTRA_COLUMNS)) {
    const v = row[key as keyof typeof HEALTH_EXTRA_COLUMNS];
    if (typeof v === "number" && Number.isFinite(v)) out[column] = v;
  }
  return out;
}

export function isMissingColumnError(error: { code?: string; message?: string } | null | undefined): boolean {
  if (!error) return false;
  return error.code === "PGRST204" || error.code === "42703" || /column .* (does not exist|could not find)|could not find the '.*' column/i.test(error.message ?? "");
}

export async function loadStoredHealthDays(userId: string, days = 7): Promise<HealthDay[]> {
  const start = localDayStart(new Date(), days - 1);
  const select = (cols: string) =>
    withTimeout(
      Promise.resolve(
        supabase
          .from("health_daily")
          .select(cols)
          .eq("user_id", userId)
          .gte("day", dayKey(start))
          .order("day", { ascending: true }),
      ),
      15000,
      "Kunde inte hämta sparad hälsodata – ingen kontakt med servern.",
    );
  const base = "day, steps, active_calories, sleep_minutes";
  let { data, error } = await select(`${base}, ${Object.values(HEALTH_EXTRA_COLUMNS).join(", ")}`);
  if (error && isMissingColumnError(error)) ({ data, error } = await select(base));
  if (error) throw new HealthError("save-failed", "Kunde inte hämta sparad hälsodata från Grim.");
  return ((data ?? []) as unknown as Record<string, number | string | null>[]).map((row) => ({
    day: row.day as string,
    steps: (row.steps as number) ?? 0,
    activeCalories: (row.active_calories as number) ?? 0,
    sleepMinutes: (row.sleep_minutes as number) ?? 0,
    ...Object.fromEntries(
      Object.entries(HEALTH_EXTRA_COLUMNS).map(([key, column]) => [key, row[column] == null ? null : Number(row[column])]),
    ),

  }));
}

/** Enkel återhämtningsvink: jämför dagens aktivitet med snittet. */
export function activityTrend(rows: HealthDay[]) {
  if (rows.length < 2) return null;
  const today = rows[rows.length - 1];
  const rest = rows.slice(0, -1);
  const avg = rest.reduce((sum, r) => sum + r.steps, 0) / rest.length;
  if (!avg) return null;
  const ratio = today.steps / avg;
  if (ratio >= 1.25) return "Mer rörelse än vanligt idag – tänk på återhämtningen.";
  if (ratio <= 0.6) return "Lugnare dag än vanligt – bra läge för ett tyngre pass.";
  return "Aktiviteten ligger i nivå med din vanliga vecka.";
}

/** Visar sömn som t.ex. "7 h 20 min". */
export function formatSleep(minutes: number): string {
  const total = Math.max(0, Math.round(minutes));
  const hours = Math.floor(total / 60);
  const rest = total % 60;
  if (!hours) return `${rest} min`;
  return rest ? `${hours} h ${rest} min` : `${hours} h`;
}


/* ---------------- Genomförda pass från Health Connect / Apple Health ---------------- */

export type HealthWorkout = {
  key: string;
  start: string;
  end: string;
  type: string;
  label: string;
  source: string;
  minutes: number;
  distanceKm: number | null;
  calories: number | null;
  steps: number | null;
  avgHeartRate: number | null;
  maxHeartRate: number | null;
  minHeartRate?: number | null;
  /** Nedsamplad pulsserie (bpm) för pulskurva. */
  hrCurve?: number[] | null;
  /** Hela passets tidsserie för pulsanalysen. */
  series?: WorkoutSeries | null;
  /** Paketnamn för appen som skrev passet till Health Connect. */
  sourceBundleId?: string;
  /** Nedsamplad rutt [lat, lng] om Health Connect lämnade ut den (visas som karta). */
  route?: RoutePoint[] | null;
  /** Passets titel/anteckningar från appen som skrev det (t.ex. Tacx). */
  title?: string | null;
  notes?: string | null;
  activeCalories?: number | null;
  totalCalories?: number | null;
  elevationGainedM?: number | null;
  avgSpeedKmh?: number | null;
  maxSpeedKmh?: number | null;
  avgPowerW?: number | null;
  maxPowerW?: number | null;
  avgCadenceRpm?: number | null;
  maxCadenceRpm?: number | null;
  lapCount?: number | null;
  segmentCount?: number | null;
  /** True när passet lästs av en APK med GRIM_WORKOUT_IMPORT_V2 (kalorier ur riktiga poster). */
  nativeV2?: boolean;
  /** True när APK:n bekräftar att kalorierna lästes utan fel (annars tas inga sparade kalorier bort). */
  caloriesChecked?: boolean;
  /** Nycklar för alla råpass som ingår (även när en annan app senare blir bas), så samma pass inte importeras två gånger. */
  memberKeys?: string[];
};

const WORKOUT_LABELS: Array<[RegExp, string]> = [
  [/^other/i, "Träningspass"],
  [/tread/i, "Löpband"],
  [/run|jog/i, "Löpning"],
  [/hike|vandr/i, "Vandring"],
  [/walk/i, "Promenad"],
  [/spinning|indoor.?bik|stationary/i, "Spinning"],
  [/bik|cycl|ride/i, "Cykling"],
  [/swim/i, "Simning"],
  [/row/i, "Rodd"],
  [/elliptic|cross.?train/i, "Crosstrainer"],
  [/stair/i, "Trappmaskin"],
  [/strength|weight|resistance/i, "Styrketräning"],
  [/yoga/i, "Yoga"],
  [/hiit|interval/i, "Intervallpass"],
  [/ski/i, "Skidåkning"],
  [/paddl|kayak/i, "Paddling"],
  [/golf/i, "Golf"],
  [/football|soccer/i, "Fotboll"],
  [/tennis|padel/i, "Racketsport"],
  [/box/i, "Boxning"],
  [/pilates/i, "Pilates"],
  [/danc/i, "Dans"],
  [/climb/i, "Klättring"],
  [/boot.?camp|exercise.?class|calisthenics|gymnastics/i, "Gruppträning"],
];

function labelForWorkoutType(type: string): string {
  const clean = (type || "").replace(/_/g, " ").trim();
  for (const [re, label] of WORKOUT_LABELS) if (re.test(clean)) return label;
  if (!clean) return "Träningspass";
  return clean.charAt(0).toUpperCase() + clean.slice(1).toLowerCase();
}

/**
 * Stabil nyckel per pass. Nyckeln bygger på passets identitet i hälsoappen och
 * är lång nog att två olika pass inte kan krocka.
 */
export function workoutKey(w: Pick<RawHealthWorkout, "id" | "startDate" | "workoutType">): string {
  const base = w.id || `${w.startDate}|${w.workoutType}`;
  // FNV-1a i två strömmar ger 64 bitar – tillräckligt för att undvika krockar.
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < base.length; i += 1) {
    const c = base.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 16777619) >>> 0;
    h2 = Math.imul(h2 + c, 2246822519) >>> 0;
  }
  return `${h1.toString(36)}${h2.toString(36)}`;
}

/**
 * Samsung Health och en klocka kan skriva samma pass till Health Connect. Pass
 * av samma typ som överlappar i tid räknas som ett – det med mest data vinner.
 */
const FILLABLE: Array<keyof HealthWorkout> = [
  "distanceKm", "calories", "activeCalories", "totalCalories", "steps", "avgHeartRate", "maxHeartRate", "minHeartRate",
  "hrCurve", "route", "title", "notes", "elevationGainedM", "avgSpeedKmh", "maxSpeedKmh", "avgPowerW", "maxPowerW",
  "avgCadenceRpm", "maxCadenceRpm", "lapCount", "segmentCount",
];

function fillMissingFrom(winner: HealthWorkout, loser: HealthWorkout): HealthWorkout {
  const out: HealthWorkout = { ...winner };
  const blank = (v: unknown) => v == null || (Array.isArray(v) && v.length === 0) || (typeof v === "number" && !(v > 0));
  for (const k of FILLABLE) {
    if (blank(out[k]) && !blank(loser[k])) (out as Record<string, unknown>)[k] = loser[k];
  }
  // Serien: den med flest datakanaler vinner (kanaler från olika appar kan inte blandas i samma tidsraster).
  if (seriesRichness(loser.series ?? null) > seriesRichness(out.series ?? null)) out.series = loser.series;
  return out;
}

export function dedupeWorkouts(list: HealthWorkout[]): HealthWorkout[] {
  const score = (w: HealthWorkout) =>
    (w.distanceKm ? 4 : 0) + (w.avgHeartRate ? 3 : 0) + (w.calories ? 2 : 0) + (w.steps ? 1 : 0) + w.minutes / 1000;
  const kept: HealthWorkout[] = [];
  for (const w of [...list].sort((a, b) => a.start.localeCompare(b.start))) {
    const aStart = new Date(w.start).getTime();
    const aEnd = new Date(w.end).getTime();
    const index = kept.findIndex((k) => {
      if (workoutFamily(k.label) !== workoutFamily(w.label)) return false;
      const bStart = new Date(k.start).getTime();
      const bEnd = new Date(k.end).getTime();
      const overlap = Math.min(aEnd, bEnd) - Math.max(aStart, bStart);
      const shortest = Math.min(aEnd - aStart, bEnd - bStart);
      if (!Number.isFinite(overlap) || shortest <= 0) return false;
      return overlap / shortest >= 0.5;
    });
    if (index === -1) {
      kept.push(w);
    } else {
      const prev = kept[index];
      const winner = score(w) > score(prev) ? w : prev;
      const loser = winner === w ? prev : w;
      // Inget får tappas: det som vinnaren saknar (rutt, puls, kalorier, watt …) tas från dubbletten.
      kept[index] = fillMissingFrom(winner, loser);
    }
  }
  return kept;
}


/** Läser genomförda pass från hälsoappen (inkl. Samsung Health via Health Connect). */
export async function readHealthWorkouts(days = 30, opts: { includeRoute?: boolean } = {}): Promise<HealthWorkout[]> {
  const includeRoute = opts.includeRoute ?? true;
  const plugin = loadPlugin();
  if (!plugin) throw new HealthError("unknown", "Hälsodata är bara tillgängligt i Grim-appen på mobilen.");

  const end = new Date();
  const start = new Date(end.getTime() - days * 86400000);
  healthLog("reading workouts", { days });
  const res = await withTimeout(
    plugin.queryWorkouts({
      startDate: start.toISOString(),
      endDate: end.toISOString(),
      includeHeartRate: true,
      // Rutten lämnas bara ut om användaren gett Grim åtkomst till träningsrutter
      // i Health Connect; annars (ConsentRequired/NoData) saknas den bara.
      includeRoute,
      includeSteps: true,
      includeGrimSeries: true,
    }),
    STEP_TIMEOUT_MS,
    "Hälsoappen svarade inte i tid. Försök igen.",
  ).catch((err) => {
    throw err instanceof HealthError ? err : new HealthError("data-timeout", err?.message || "Hälsoappen svarade inte i tid. Försök igen.");
  });
  healthLog("workouts read", res?.workouts?.length ?? 0);
  // Pass utan distans: logga varför (vilka källor som hade DistanceRecord) så det går att felsöka.
  for (const w of res?.workouts ?? []) {
    if (!(w.distance && w.distance > 0) && w.distanceDiag) {
      healthLog("workout without distance", { type: w.workoutType, source: w.sourceBundleId, diag: w.distanceDiag });
    }
  }

  // Samma pass kan skrivas av flera appar (Tacx: fart/watt/kadens, klockan: puls/kalorier). Slå ihop
  // råpassen först så att inget tappas, och bygg sedan serien en gång av allt.
  const raws = mergeOverlappingRawWorkouts(res?.workouts ?? [], labelForWorkoutType);
  const mapped = raws
    .map((w) => {
      // Pulssamplingar utanför passet (dygnsposter) får inte påverka snitt/min/max.
      const heartRate = clipHeartRate(w.heartRate, w.startDate, w.endDate);
      const bpms = heartRate.map((s) => s.bpm).filter((n) => Number.isFinite(n) && n > 0);
      // Tidsstämplarna är alltid tillförlitliga – duration (sekunder) används bara som reserv.
      const spanMinutes =
        (new Date(w.endDate).getTime() - new Date(w.startDate).getTime()) / 60000;
      const minutes = Number.isFinite(spanMinutes) && spanMinutes > 0
        ? spanMinutes
        : (w.duration || 0) / 60;
      const ch = summarizeSeriesChannels(w.grimSeries?.summary);
      // Ny APK skickar bara steg som hör till passet; äldre APK:er skickade telefonens steg även för cykling.
      const steps = w.exerciseTypeCode === undefined && !stepsRelevantFor(w.workoutType) ? null : (w.steps ? Math.round(w.steps) : null);
      return {
        key: workoutKey(w),
        start: w.startDate,
        end: w.endDate,
        type: w.workoutType,
        label: labelForWorkoutType(w.workoutType),
        source: friendlySourceName(w),
        sourceBundleId: w.sourceBundleId,
        minutes: Math.max(0, Math.round(minutes * 100) / 100),
        distanceKm: w.distance ? Math.round((w.distance / 1000) * 100) / 100 : null,
        calories: pickWorkoutCalories(w),
        activeCalories: w.activeCalories && w.activeCalories > 0 ? Math.round(w.activeCalories) : null,
        totalCalories: w.totalCalories && w.totalCalories > 0 ? Math.round(w.totalCalories) : null,
        steps,
        avgHeartRate: bpms.length ? Math.round(bpms.reduce((a, b) => a + b, 0) / bpms.length) : null,
        maxHeartRate: bpms.length ? Math.max(...bpms) : null,
        minHeartRate: bpms.length ? Math.min(...bpms) : null,
        hrCurve: bpms.length > 1 ? downsampleHr(heartRate) : null,
        route: includeRoute ? toRoutePoints(w.route) : null,
        series: healthWorkoutSeries({ ...w, heartRate }),
        title: w.title?.trim() || null,
        notes: w.notes?.trim() || null,
        elevationGainedM: w.elevationGainedM && w.elevationGainedM > 0 ? Math.round(w.elevationGainedM) : null,
        ...ch,
        lapCount: w.laps?.length || null,
        segmentCount: w.segments?.length || null,
        nativeV2: w.exerciseTypeCode !== undefined,
        caloriesChecked: w.caloriesChecked === true,
        memberKeys: [...new Set([workoutKey(w), ...(w.mergedFrom ?? []).map(workoutKey)])],
      } satisfies HealthWorkout;
    });
  // GRIM_HC_WRITE: pass som Grim själv skrivit ska inte importeras tillbaka (loop).
  const foreign = mapped.filter((w) => w.sourceBundleId !== GRIM_PACKAGE);
  if (foreign.length !== mapped.length) healthLog("own grim workouts skipped", mapped.length - foreign.length);
  const deduped = dedupeWorkouts(foreign).sort((a, b) => b.start.localeCompare(a.start));
  if (deduped.length !== mapped.length) {
    healthLog("duplicate workouts merged", mapped.length - deduped.length);
  }
  return deduped;
}


/** Native statusrapport från Health Connect (endast Android). */
export type HealthDiagnostics = Record<string, unknown>;

export async function runHealthDiagnostics(): Promise<HealthDiagnostics> {
  healthLog("diagnostics start", { pluginAvailable: Capacitor.isPluginAvailable("HealthPlugin"), platform: Capacitor.getPlatform() });
  const plugin = loadPlugin();
  if (!plugin) throw new HealthError("unknown", "Hälsomodulen kunde inte laddas i appen.");
  if (typeof plugin.grimHealthDiagnostics !== "function") throw new HealthError("unknown", "Appens Android-del saknar diagnostik – installerad APK är troligen gammal.");
  const res = await withTimeout(plugin.grimHealthDiagnostics(), 8000, "Android-delen svarade inte på diagnostik inom 8 s (bryggan hänger eller gammal APK).");
  let settings: HealthDiagnostics | undefined;
  if (typeof plugin.grimSettingsDiagnostics === "function") {
    try {
      settings = await withTimeout(plugin.grimSettingsDiagnostics(), 8000, "Inställningsdiagnostiken svarade inte.");
    } catch (err) {
      settings = { error: err instanceof Error ? err.message : String(err) };
    }
  }
  const merged = settings ? { ...res, settings } : res;
  healthLog("diagnostics", merged);
  return merged;
}

/** Testuppsättningar: A = bara steg, B = steg + distans, C = allt. */
export const HEALTH_TEST_SETS = {
  A: ["READ_STEPS"],
  B: ["READ_STEPS", "READ_DISTANCE"],
  C: PERMISSIONS,
} as const;

/**
 * Minimal behörighetsbegäran direkt mot native-lagret, utan förkontroller,
 * reservförsök eller datahämtning. Används för att isolera var flödet bryts.
 */
export async function testHealthPermissionRequest(set: keyof typeof HEALTH_TEST_SETS) {
  healthLog("native test request", { set, permissions: [...HEALTH_TEST_SETS[set]] });
  const plugin = loadPlugin();
  if (!plugin) throw new HealthError("unknown", "Hälsodata är bara tillgängligt i Grim-appen på mobilen.");
  const permissions = [...HEALTH_TEST_SETS[set]];
  healthLog("native check dispatched", { permissions });
  const res = await withTimeout(
    plugin.checkHealthPermissions({ permissions }),
    8000,
    "Behörighetskontrollen svarade inte inom 8 s.",
  );
  healthLog("native test result", res);
  return permissionMap(res);
}


/* ---------------- Skrivning av Grim-pass till Health Connect ---------------- */

/** Har APK:n skrivstöd alls (byggd efter patch-health-write)? */
export async function isHealthWriteSupported(): Promise<boolean> {
  const plugin = loadPlugin();
  return !!plugin && Capacitor.getPlatform() === "android" && typeof plugin.writeWorkout === "function";
}

export async function checkHealthWriteAccess(): Promise<HealthWriteAccess> {
  const plugin = loadPlugin();
  if (!plugin || Capacitor.getPlatform() !== "android") return EMPTY_WRITE_ACCESS;
  try {
    const res = await withTimeout(
      plugin.checkHealthPermissions({ permissions: [...WRITE_PERMISSIONS] }),
      STEP_TIMEOUT_MS,
      "Health Connect svarade inte när skrivbehörigheterna lästes.",
    );
    return parseHealthWriteAccess(res);
  } catch (err) {
    healthLog("write permission check failed", errorMessage(err));
    return EMPTY_WRITE_ACCESS;
  }
}

/**
 * Separat, frivillig fråga om att få skriva Grim-pass till Health Connect.
 * Nekar användaren påverkas inte läsningen.
 */
export async function requestHealthWriteAccess(): Promise<HealthWriteAccess> {
  const plugin = loadPlugin();
  if (!plugin || Capacitor.getPlatform() !== "android") throw new HealthError("unknown", "Skrivning till Health Connect finns bara i Android-appen.");
  if (typeof plugin.writeWorkout !== "function") {
    throw new HealthError("unknown", "Den installerade appen saknar skrivstöd – uppdatera Grim.");
  }
  healthLog("requesting write permissions", [...WRITE_PERMISSIONS]);
  try {
    const res = await withDialogTimeout(
      plugin.requestHealthPermissions({ permissions: [...WRITE_PERMISSIONS] }),
      "Health Connect svarade inte i tid på frågan om att spara pass.",
      DIALOG_TIMEOUT_MS,
      DIALOG_VISIBLE_TIMEOUT_MS,
    );
    healthLog("write permission response", res);
  } catch (err) {
    healthLog("write permission request failed", errorMessage(err));
  }
  // Läs alltid av verkligt läge – svaret kan saknas om aktiviteten återskapats.
  const access = await checkHealthWriteAccess();
  if (!access.workouts) {
    throw new HealthError("denied", "Grim fick inte spara pass i Health Connect. Du kan ändra det under Health Connect → Appbehörigheter → Grim.");
  }
  return access;
}

export async function writeWorkoutToHealth(input: HealthWriteInput) {
  const plugin = loadPlugin();
  if (!plugin?.writeWorkout) throw new HealthError("unknown", "Skrivstöd saknas i appen.");
  return withTimeout(plugin.writeWorkout(input), 30000, "Health Connect svarade inte när passet skulle sparas.");
}

export async function deleteWorkoutsFromHealth(clientRecordIds: string[]) {
  const plugin = loadPlugin();
  if (!plugin?.deleteWorkouts) throw new HealthError("unknown", "Skrivstöd saknas i appen.");
  if (clientRecordIds.length === 0) return { deleted: 0 };
  return withTimeout(plugin.deleteWorkouts({ clientRecordIds }), 30000, "Health Connect svarade inte när pass skulle tas bort.");
}

/* ---------------- Senaste synkfel (visas i kortet i stället för att sväljas) ---------------- */

const LAST_ERROR_KEY = "grim_health_last_error";

export function recordHealthSyncError(context: string, err: unknown) {
  const { ref, message } = formatHealthError(err);
  healthLog(`${context} failed`, { ref, message });
  try {
    localStorage.setItem(LAST_ERROR_KEY, JSON.stringify({ at: new Date().toISOString(), context, ref, message }));
  } catch {
    /* ignore */
  }
}

export function clearHealthSyncError() {
  try {
    localStorage.removeItem(LAST_ERROR_KEY);
  } catch {
    /* ignore */
  }
}

export function getLastHealthSyncError(): { at: string; context: string; ref: string; message: string } | null {
  try {
    const raw = localStorage.getItem(LAST_ERROR_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}


/* ---------------- Bakgrundssynk (GRIM_HC_BACKGROUND) ---------------- */

export const BACKGROUND_PERMISSIONS = ["READ_BACKGROUND"] as const;
export const BACKGROUND_INTERVAL_MINUTES = 120;
const BG_ENABLED_KEY = "grim_health_bg_enabled";

export function isBackgroundSyncEnabled(): boolean {
  try {
    return localStorage.getItem(BG_ENABLED_KEY) === "1";
  } catch {
    return false;
  }
}

export async function getBackgroundSyncState(): Promise<BackgroundSyncState | null> {
  const plugin = loadPlugin();
  if (!plugin?.getBackgroundSyncState || Capacitor.getPlatform() !== "android") return null;
  try {
    return await withTimeout(plugin.getBackgroundSyncState(), 10000, "Kunde inte läsa bakgrundssynkens status.");
  } catch (err) {
    healthLog("background state failed", errorMessage(err));
    return null;
  }
}

/**
 * Slår på bakgrundssynk. Behörigheten för bakgrundsläsning är frivillig: nekas
 * den, eller stöds den inte av telefonens Health Connect, schemaläggs jobbet
 * ändå för att skriva väntande pass, och läsningen sker när appen öppnas.
 */
export async function enableBackgroundSync(): Promise<BackgroundSyncState | null> {
  const plugin = loadPlugin();
  if (!plugin?.scheduleBackgroundSync || Capacitor.getPlatform() !== "android") {
    throw new HealthError("unknown", "Bakgrundssynk kräver en nyare version av Grim-appen på Android.");
  }
  let state = await getBackgroundSyncState();
  if (state?.featureAvailable && !state.permissionGranted) {
    try {
      await withDialogTimeout(
        plugin.requestHealthPermissions({ permissions: [...BACKGROUND_PERMISSIONS] }),
        "Health Connect svarade inte i tid på frågan om bakgrundsläsning.",
        DIALOG_TIMEOUT_MS,
        DIALOG_VISIBLE_TIMEOUT_MS,
      );
    } catch (err) {
      healthLog("background permission request failed", errorMessage(err));
    }
  }
  await withTimeout(plugin.scheduleBackgroundSync({ intervalMinutes: BACKGROUND_INTERVAL_MINUTES }), 10000, "Kunde inte schemalägga bakgrundssynken.");
  try {
    localStorage.setItem(BG_ENABLED_KEY, "1");
  } catch {
    /* ignore */
  }
  state = await getBackgroundSyncState();
  healthLog("background sync enabled", state);
  return state;
}

export async function disableBackgroundSync(): Promise<void> {
  const plugin = loadPlugin();
  try {
    localStorage.setItem(BG_ENABLED_KEY, "0");
  } catch {
    /* ignore */
  }
  if (plugin?.cancelBackgroundSync) await withTimeout(plugin.cancelBackgroundSync(), 10000, "Kunde inte stänga av bakgrundssynken.");
}

/** Lämnar pass till bakgrundsjobbet (t.ex. när Health Connect inte svarade). */
export async function enqueuePendingHealthWrites(workouts: HealthWriteInput[]): Promise<boolean> {
  const plugin = loadPlugin();
  if (!plugin?.enqueuePendingWrites || workouts.length === 0) return false;
  try {
    await withTimeout(plugin.enqueuePendingWrites({ workouts }), 10000, "Kunde inte köa pass för bakgrundssynk.");
    return true;
  } catch (err) {
    healthLog("enqueue pending writes failed", errorMessage(err));
    return false;
  }
}

/**
 * Data som bakgrundsjobbet läste medan appen var stängd sparas i Grim direkt vid
 * start – även om Health Connect svarar långsamt just då.
 */
export async function importBackgroundCache(userId: string): Promise<number> {
  const state = await getBackgroundSyncState();
  const rows = healthDaysFromSummary(state?.cache?.summary);
  if (rows.length === 0) return 0;
  await saveHealthDays(userId, rows);
  healthLog("background cache imported", { rows: rows.length, readAt: state?.cache?.summary?.readAt });
  return rows.length;
}


// ---------------------------------------------------------------------------
// Kroppssammansättning (valfri, separat behörighet – påverkar inte läsflödet).
export const BODY_COMP_PERMISSIONS = ["READ_BODY_FAT", "READ_LEAN_BODY_MASS"] as const;
export type BodyComposition = { bodyFatPct: number | null; leanKg: number | null; at: string | null; granted: boolean };

export async function readBodyComposition(request = false): Promise<BodyComposition> {
  const empty: BodyComposition = { bodyFatPct: null, leanKg: null, at: null, granted: false };
  const plugin = loadPlugin();
  if (!plugin || typeof plugin.queryRecords !== "function") return empty;
  const perms = [...BODY_COMP_PERMISSIONS] as string[];
  let granted = permissionMap(await withTimeout(plugin.checkHealthPermissions({ permissions: perms }), STEP_TIMEOUT_MS, "timeout").catch(() => undefined));
  if (request && !granted.READ_BODY_FAT && !granted.READ_LEAN_BODY_MASS) {
    granted = permissionMap(await withDialogTimeout(plugin.requestHealthPermissions({ permissions: perms }), "Hälsoappen svarade inte.", DIALOG_VISIBLE_TIMEOUT_MS).catch(() => undefined));
  }
  if (!granted.READ_BODY_FAT && !granted.READ_LEAN_BODY_MASS) return empty;
  const end = new Date();
  const start = new Date(end.getTime() - 90 * 864e5);
  const latest = async (dataType: string, ok: boolean) => {
    if (!ok) return null;
    const res = await withTimeout(plugin.queryRecords!({ startDate: start.toISOString(), endDate: end.toISOString(), dataType }), STEP_TIMEOUT_MS, "timeout").catch(() => null);
    const recs = res?.records ?? [];
    return recs.length ? recs[recs.length - 1] : null;
  };
  const [bf, lean] = await Promise.all([latest("body-fat", !!granted.READ_BODY_FAT), latest("lean-body-mass", !!granted.READ_LEAN_BODY_MASS)]);
  return {
    bodyFatPct: bf ? Math.round(bf.value * 10) / 10 : null,
    leanKg: lean ? Math.round(lean.value * 10) / 10 : null,
    at: bf?.startDate ?? lean?.startDate ?? null,
    granted: true,
  };
}
