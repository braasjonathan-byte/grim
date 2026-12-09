/**
 * AI-tränaren: kompakt plan-mall. AI:n skriver bara en mall (faser med några passmallar, progressionsregler,
 * var avlastnings- och testveckor ligger och korta motiveringar). Koden expanderar sedan mallen
 * deterministiskt till hela veckor och pass och validerar resultatet med validateAiPlan.
 * Det gör att AI-svaret blir ~5–10 gånger kortare än en fullständig 16-veckorsplan, och därmed snabbt.
 * Rena funktioner utan Deno- eller webbläsar-API:er.
 */
import {
  LIMITS,
  SESSION_KINDS,
  repairAiPlan,
  validateAiPlan,
  type AiPlan,
  type PlanExercise,
  type PlanSession,
  type PlanWeek,
  type SessionKind,
  type Validation,
  type WeekType,
} from "./aiCoachCore.ts";
import { splitExerciseFields } from "./aiCoachFields.ts";

const str = { type: "string" };
const nullableStr = { type: ["string", "null"] };

export const TEMPLATE_LIMITS = {
  minWeeks: 1,
  maxWeeks: 16,
  maxPhases: 5,
  maxExercises: 6,
  maxProgressPct: 10,
  maxTotalProgressPct: 40,
} as const;

const EX_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["name", "sets", "reps", "load_kg", "cardio", "reason"],
  properties: {
    name: str,
    sets: { type: "integer" },
    reps: { type: "string", description: "Endast tal eller intervall, t.ex. 8, 8–10, 5+. Inga förklaringar." },
    load_kg: { type: ["number", "null"] },
    cardio: { type: ["string", "null"], description: "Endast mängd + intensitet, t.ex. 45 min lugnt, 30 min intervaller, 8 km. Inga förklaringar." },
    reason: { type: "string", description: "Kort motivering; här läggs eventuella instruktioner." },
  },
};

const SESSION_TEMPLATE_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["name", "kind", "duration_min", "reason", "exercises"],
  properties: {
    name: str,
    kind: { type: "string", enum: [...SESSION_KINDS] },
    duration_min: { type: "integer" },
    reason: str,
    exercises: { type: "array", items: EX_SCHEMA },
  },
};

export const TEMPLATE_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["title", "summary", "total_weeks", "deload_weeks", "test_weeks", "phases", "test_sessions"],
  properties: {
    title: str,
    summary: str,
    total_weeks: { type: "integer" },
    deload_weeks: { type: "array", items: { type: "integer" } },
    test_weeks: { type: "array", items: { type: "integer" } },
    phases: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["name", "start_week", "end_week", "focus", "weekly_progress_pct", "sessions"],
        properties: {
          name: str,
          start_week: { type: "integer" },
          end_week: { type: "integer" },
          focus: str,
          weekly_progress_pct: { type: "number" },
          sessions: { type: "array", items: SESSION_TEMPLATE_SCHEMA },
        },
      },
    },
    test_sessions: { type: "array", items: SESSION_TEMPLATE_SCHEMA },
  },
};

interface SessionTemplate {
  name: string;
  kind: SessionKind;
  duration_min: number;
  reason: string;
  exercises: PlanExercise[];
}
interface Phase { name: string; start_week: number; end_week: number; focus: string; weekly_progress_pct: number; sessions: SessionTemplate[] }
export interface PlanTemplate {
  title: string;
  summary: string;
  total_weeks: number;
  deload_weeks: number[];
  test_weeks: number[];
  phases: Phase[];
  test_sessions: SessionTemplate[];
}

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const toNum = (v: unknown): number | null => {
  if (typeof v === "number" && Number.isFinite(v)) return v;
  if (typeof v === "string") {
    const m = v.replace(",", ".").match(/-?\d+(\.\d+)?/);
    if (m) return parseFloat(m[0]);
  }
  return null;
};
const toInt = (v: unknown): number | null => { const n = toNum(v); return n === null ? null : Math.round(n); };
const cut = (v: unknown, max: number, fallback = ""): string => {
  const t = typeof v === "string" ? v.trim() : typeof v === "number" ? String(v) : "";
  if (!t) return fallback;
  return t.length > max ? t.slice(0, max - 1).trimEnd() + "…" : t;
};

function cleanSession(raw: unknown): SessionTemplate | null {
  if (!isObj(raw)) return null;
  const exIn = (Array.isArray(raw.exercises) ? raw.exercises : [])
    .map((e) => (typeof e === "string" && e.trim() ? { name: e } : e))
    .filter(isObj) as Array<Record<string, unknown>>;
  const exercises: PlanExercise[] = exIn.slice(0, TEMPLATE_LIMITS.maxExercises).map((e) => {
    const ex = splitExerciseFields(e);
    let load = toNum(e.load_kg);
    if (load !== null && (load <= 0 || load > LIMITS.maxLoadKg)) load = null;
    return {
      name: cut(e.name, 60, "Övning").replace(/\s*[—;]\s*/g, " – ").replace(/\n/g, " "),
      sets: Math.min(LIMITS.maxSets, Math.max(1, toInt(e.sets) ?? 1)),
      reps: !ex.cardio && !ex.reps ? "8–10" : ex.reps,
      load_kg: ex.cardio ? null : load,
      cardio: ex.cardio,
      reason: ex.reason,
    };
  });
  if (!exercises.length) return null;
  const cardioCount = exercises.filter((e) => e.cardio).length;
  const t = String(raw.kind ?? "").toLowerCase();
  const kind: SessionKind = (SESSION_KINDS as readonly string[]).includes(t)
    ? (t as SessionKind)
    : cardioCount === 0 ? "styrka" : cardioCount === exercises.length ? "kondition" : "blandat";
  return {
    name: cut(raw.name, 60, "Pass"),
    kind,
    duration_min: Math.min(300, Math.max(10, toInt(raw.duration_min) ?? 60)),
    reason: cut(raw.reason, 600, "Bygger vidare mot ditt mål."),
    exercises,
  };
}

/** Passmallar ska vara exakt `n` stycken: extra tas bort, saknade fylls på genom att upprepa de första. */
function fitSessions(list: SessionTemplate[], n: number): SessionTemplate[] {
  if (!list.length) return [];
  const out = list.slice(0, n);
  for (let i = 0; out.length < n; i++) out.push(list[i % list.length]);
  return out;
}

const ints = (v: unknown, max: number): number[] =>
  [...new Set((Array.isArray(v) ? v : []).map(toInt).filter((n): n is number => n !== null && n >= 1 && n <= max))].sort((a, b) => a - b);

/**
 * Rättar och kontrollerar AI:ns mall. Småfel (text i stället för tal, fel antal pass, luckor mellan faser,
 * saknade avlastnings-/testveckor) lagas här; en mall utan faser eller övningar kan inte räddas.
 */
export function normalizeTemplate(raw: unknown, sessionsPerWeek: number): { value: PlanTemplate | null; error: string | null; fixes: string[] } {
  const fixes: string[] = [];
  let r = raw;
  if (isObj(r) && !Array.isArray(r.phases)) {
    const inner = [r.template, r.plan, r.data].find((v) => isObj(v) && Array.isArray((v as Record<string, unknown>).phases));
    if (inner) { r = inner; fixes.push("omslag borttaget"); }
  }
  if (!isObj(r) || !Array.isArray(r.phases)) return { value: null, error: "mallen saknar faser", fixes };
  const phasesIn = r.phases.filter(isObj).slice(0, TEMPLATE_LIMITS.maxPhases) as Array<Record<string, unknown>>;
  if (!phasesIn.length) return { value: null, error: "mallen har inga faser", fixes };

  let total = toInt(r.total_weeks);
  if (total === null || total < TEMPLATE_LIMITS.minWeeks) total = Math.max(...phasesIn.map((p) => toInt(p.end_week) ?? 0), 0) || 8;
  total = Math.min(TEMPLATE_LIMITS.maxWeeks, Math.max(TEMPLATE_LIMITS.minWeeks, total));

  // Faser: sorteras, glapp och överlapp tas bort så att varje vecka tillhör exakt en fas.
  const raws = phasesIn
    .map((p, i) => ({ p, i, start: toInt(p.start_week) ?? i + 1 }))
    .sort((a, b) => a.start - b.start || a.i - b.i);
  const phases: Phase[] = [];
  for (const { p } of raws) {
    const sess = (Array.isArray(p.sessions) ? p.sessions : []).map(cleanSession).filter((s): s is SessionTemplate => !!s);
    if (!sess.length) { fixes.push("fas utan pass hoppades över"); continue; }
    let pct = toNum(p.weekly_progress_pct) ?? 0;
    pct = Math.min(TEMPLATE_LIMITS.maxProgressPct, Math.max(0, pct));
    phases.push({
      name: cut(p.name, 40, `Fas ${phases.length + 1}`),
      start_week: 0,
      end_week: 0,
      focus: cut(p.focus, 160, "Bygger form"),
      weekly_progress_pct: pct,
      sessions: fitSessions(sess, sessionsPerWeek),
    });
    (phases[phases.length - 1] as Phase & { _end: number })._end = toInt(p.end_week) ?? total;
  }
  if (!phases.length) return { value: null, error: "mallen har inga användbara pass", fixes };
  let next = 1;
  phases.forEach((ph, i) => {
    const wanted = (ph as Phase & { _end: number })._end;
    const last = i === phases.length - 1;
    ph.start_week = next;
    ph.end_week = last ? total : Math.min(total - (phases.length - 1 - i), Math.max(next, wanted));
    next = ph.end_week + 1;
    delete (ph as Partial<Phase & { _end: number }>)._end;
  });
  // Faser som hamnade utanför planen tas bort.
  const kept = phases.filter((ph) => ph.start_week <= total);
  kept[kept.length - 1].end_week = total;

  let deload = ints(r.deload_weeks, total);
  let test = ints(r.test_weeks, total).filter((w) => !deload.includes(w));
  if (total >= 4 && !deload.length) {
    deload = [];
    for (let w = 4; w < total; w += 4) deload.push(w);
    if (!deload.length) deload = [total - 1];
    deload = deload.filter((w) => !test.includes(w));
    if (!deload.length) deload = [Math.max(1, total - 2)];
    fixes.push("avlastningsvecka tillagd");
  }
  if (total >= 6 && !test.length) {
    let w = total - 1;
    while (w > 1 && deload.includes(w)) w--;
    test = [w];
    fixes.push("testvecka tillagd");
  }
  // En vecka är antingen avlastning eller test.
  deload = deload.filter((w) => !test.includes(w));

  let testSessions = (Array.isArray(r.test_sessions) ? r.test_sessions : []).map(cleanSession).filter((s): s is SessionTemplate => !!s);
  if (!testSessions.length) testSessions = kept[kept.length - 1].sessions;
  testSessions = fitSessions(testSessions, sessionsPerWeek);

  return {
    value: {
      title: cut(r.title, 80, "Din AI-plan"),
      summary: cut(r.summary, 800, "En personlig plan byggd efter dina svar."),
      total_weeks: total,
      deload_weeks: deload,
      test_weeks: test,
      phases: kept,
      test_sessions: testSessions,
    },
    error: null,
    fixes,
  };
}

const roundKg = (kg: number) => Math.round(kg * 4) / 4;
const round25 = (kg: number) => Math.round(kg / 2.5) * 2.5;

/** Skalar den första mängden (min eller km) i en konditionsbeskrivning, t.ex. "45 min lugnt" → "50 min lugnt". */
export function scaleCardio(text: string, factor: number): string {
  if (Math.abs(factor - 1) < 0.005) return text;
  const m = text.match(/^(\d+(?:[.,]\d+)?)(\s*)(min|km|h|timmar?)\b/i);
  if (!m) return text;
  const val = parseFloat(m[1].replace(",", ".")) * factor;
  const unit = m[3].toLowerCase();
  const rounded = unit.startsWith("km") ? Math.round(val * 2) / 2 : Math.max(1, Math.round(val / 5) * 5 || 5);
  const s = String(rounded).replace(".", ",");
  const out = `${s}${m[2]}${m[3]}${text.slice(m[0].length)}`;
  return out.length > 60 ? text : out;
}

function scaleExercise(e: PlanExercise, loadFactor: number, setFactor: number, volumeFactor: number): PlanExercise {
  let load = e.load_kg;
  if (load !== null && loadFactor !== 1) {
    const scaled = load * loadFactor;
    load = scaled >= 20 ? round25(scaled) : roundKg(scaled);
    if (!(load > 0)) load = null;
  }
  const sets = e.cardio ? e.sets : Math.max(1, Math.round(e.sets * setFactor));
  const cardio = e.cardio ? scaleCardio(e.cardio, volumeFactor) : null;
  return { ...e, sets, load_kg: load, cardio };
}

function instantiate(tpl: SessionTemplate, slot: number, loadFactor: number, setFactor: number, volumeFactor: number, durationFactor: number): PlanSession {
  return {
    slot,
    name: tpl.name,
    kind: tpl.kind,
    duration_min: Math.min(300, Math.max(10, Math.round((tpl.duration_min * durationFactor) / 5) * 5)),
    reason: tpl.reason,
    exercises: tpl.exercises.map((e) => scaleExercise(e, loadFactor, setFactor, volumeFactor)),
  };
}

/** Expanderar mallen till en fullständig plan: progression per vecka, lättare avlastningsveckor och testveckor. */
export function expandTemplate(t: PlanTemplate): AiPlan {
  const weeks: PlanWeek[] = [];
  let sinceStart = 0;
  let lastPhase = -1;
  for (let w = 1; w <= t.total_weeks; w++) {
    const pi = Math.max(0, t.phases.findIndex((p) => w >= p.start_week && w <= p.end_week));
    const ph = t.phases[pi];
    if (pi !== lastPhase) { sinceStart = 0; lastPhase = pi; }
    const type: WeekType = t.test_weeks.includes(w) ? "test" : t.deload_weeks.includes(w) ? "avlastning" : "normal";
    const growth = Math.min(TEMPLATE_LIMITS.maxTotalProgressPct / 100, (ph.weekly_progress_pct / 100) * sinceStart);
    let sessions: PlanSession[];
    let focus: string;
    if (type === "test") {
      sessions = t.test_sessions.map((s, i) => instantiate(s, i + 1, 1 + growth, 1, 1 + growth, 1));
      focus = `Testvecka: ta reda på hur långt du har kommit (${ph.name.toLowerCase()})`;
    } else if (type === "avlastning") {
      sessions = ph.sessions.map((s, i) => instantiate(s, i + 1, (1 + growth) * 0.9, 0.6, 0.7, 0.8));
      focus = `Avlastning: lättare vecka så att kroppen hinner återhämta sig (${ph.name.toLowerCase()})`;
    } else {
      sessions = ph.sessions.map((s, i) => instantiate(s, i + 1, 1 + growth, 1, 1 + growth, 1));
      focus = ph.focus;
      sinceStart++;
    }
    weeks.push({ week: w, type, focus: cut(focus, 200), sessions });
  }
  return { title: t.title, summary: t.summary, weeks };
}

/** Hela vägen: AI:ns mall → rättad mall → expanderad plan → strikt validering. */
export function buildPlanFromTemplate(raw: unknown, sessionsPerWeek: number): Validation<AiPlan> & { fixes: string[] } {
  const n = normalizeTemplate(raw, sessionsPerWeek);
  if (!n.value) return { ok: false, error: n.error ?? "ogiltig mall", fixes: n.fixes };
  const expanded = expandTemplate(n.value);
  const repaired = repairAiPlan(expanded, sessionsPerWeek);
  const v = validateAiPlan(repaired.plan, sessionsPerWeek);
  return { ...v, fixes: [...n.fixes, ...repaired.fixes] };
}
