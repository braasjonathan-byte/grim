/**
 * AI-tränaren: delade typer, strikta JSON-scheman och validering.
 * Rena funktioner (bara import av aiCoachFields.ts), så att både edge-funktionen (Deno) och appen (Vite/Vitest)
 * använder exakt samma regler. Håll filen fri från Deno- och webbläsar-API:er.
 */

import { splitExerciseFields } from "./aiCoachFields.ts";

export const WEEKDAYS = ["Mån", "Tis", "Ons", "Tors", "Fre", "Lör", "Sön"] as const;
export type Weekday = (typeof WEEKDAYS)[number];

export const GOAL_CATEGORIES = ["viktnedgang", "muskler", "maxstyrka", "kondition", "halsa", "idrott"] as const;
export type GoalCategory = (typeof GOAL_CATEGORIES)[number];

export const TRAINING_TYPES = ["styrka", "kondition", "bada"] as const;
export type TrainingType = (typeof TRAINING_TYPES)[number];

export const WEEK_TYPES = ["normal", "test", "avlastning"] as const;
export type WeekType = (typeof WEEK_TYPES)[number];

export const SESSION_KINDS = ["styrka", "kondition", "blandat"] as const;
export type SessionKind = (typeof SESSION_KINDS)[number];

export interface CoachProfile {
  goal_category: GoalCategory;
  goal_text: string;
  experience: string;
  training_type: TrainingType;
  weekdays: Weekday[];
  session_minutes: number;
  equipment: string;
  injuries: string;
  preferences: string;
  race_date: string | null;
  race_distance: string | null;
  sport: string | null;
}

export interface PlanExercise {
  name: string;
  sets: number;
  reps: string;
  load_kg: number | null;
  cardio: string | null;
  reason: string;
}

export interface PlanSession {
  slot: number;
  name: string;
  kind: SessionKind;
  duration_min: number;
  reason: string;
  exercises: PlanExercise[];
}

export interface PlanWeek {
  week: number;
  type: WeekType;
  focus: string;
  sessions: PlanSession[];
}

export interface AiPlan {
  title: string;
  summary: string;
  weeks: PlanWeek[];
}

export const LIMITS = {
  maxWeeks: 24,
  maxExercisesPerSession: 12,
  maxSets: 10,
  maxLoadKg: 400,
  /** Motiveringar får rymma förklaringar som flyttats från reps-/konditionsfälten. */
  maxReason: 600,
  maxChatTurns: 40,
  maxChatChars: 1500,
  maxHistoryChars: 6000,
  maxCatalogNames: 400,
  maxSummaryLines: 40,
  maxSummaryLineChars: 220,
} as const;

const WEEKDAY_ALIASES: Array<[RegExp, Weekday]> = [
  [/^(mån|man|måndag|mandag|monday|mon)\.?$/i, "Mån"],
  [/^(tis|tisdag|tuesday|tue)\.?$/i, "Tis"],
  [/^(ons|onsdag|wednesday|wed)\.?$/i, "Ons"],
  [/^(tors|tor|torsdag|thursday|thu)\.?$/i, "Tors"],
  [/^(fre|fredag|friday|fri)\.?$/i, "Fre"],
  [/^(lör|lor|lördag|lordag|saturday|sat)\.?$/i, "Lör"],
  [/^(sön|son|söndag|sondag|sunday|sun)\.?$/i, "Sön"],
];

/** "måndag", "Mån." → "Mån"; okänt → null. */
export function normalizeWeekday(v: unknown): Weekday | null {
  if (typeof v !== "string") return null;
  const t = v.trim();
  for (const [re, d] of WEEKDAY_ALIASES) if (re.test(t)) return d;
  return null;
}

const GOAL_ALIASES: Array<[RegExp, GoalCategory]> = [
  [/vikt|gå ner|gå ned|fett|smal/i, "viktnedgang"],
  [/muskel|muskler|hypertrofi|bygga/i, "muskler"],
  [/styrka|stark/i, "maxstyrka"],
  [/kondition|löp|lopp|km|cykel|uthållig/i, "kondition"],
  [/idrott|sport|fotboll|innebandy|hockey/i, "idrott"],
  [/hälsa|må bra|må bättre|allmän/i, "halsa"],
];

export interface ProfileRepair { profile: CoachProfile; assumed: string[] }

/**
 * Gör en profil av AI:ns svar även om den är ofullständig eller har andra stavningar, så att
 * "Bygg min plan" aldrig försvinner för att ett fält saknas. Saknade delar får försiktiga
 * standardvärden som listas i `assumed` (visas för användaren).
 */
export function repairProfile(raw: unknown, conversation = ""): ProfileRepair {
  const o: Record<string, unknown> = isObj(raw) ? raw : {};
  const assumed: string[] = [];
  const txt = (v: unknown, max: number): string => (typeof v === "string" ? v.trim().slice(0, max) : typeof v === "number" ? String(v) : "");

  let goal = txt(o.goal_category, 40).toLowerCase() as GoalCategory;
  if (!GOAL_CATEGORIES.includes(goal)) {
    const src = `${txt(o.goal_category, 200)} ${txt(o.goal_text, 400)} ${conversation}`;
    goal = GOAL_ALIASES.find(([re]) => re.test(src))?.[1] ?? "halsa";
    if (!txt(o.goal_category, 40)) assumed.push("mål");
  }
  let type = txt(o.training_type, 40).toLowerCase() as TrainingType;
  if (!TRAINING_TYPES.includes(type)) {
    const t = `${txt(o.training_type, 100)}`;
    type = /båda|bada|både|mix|hybrid/i.test(t) ? "bada" : /styrk/i.test(t) ? "styrka" : /kondition|löp|cardio/i.test(t) ? "kondition" : "bada";
    assumed.push("träningstyp");
  }
  const rawDays = Array.isArray(o.weekdays) ? o.weekdays : typeof o.weekdays === "string" ? o.weekdays.split(/[,\/]| och /) : [];
  let days = WEEKDAYS.filter((d) => rawDays.some((x) => normalizeWeekday(x) === d));
  if (!days.length) {
    // Leta veckodagar i samtalet (hela namn eller förkortningar som egna ord).
    const found = new Set<Weekday>();
    for (const m of conversation.matchAll(/(måndag|tisdag|onsdag|torsdag|fredag|lördag|söndag|mån|tis|ons|tors|fre|lör|sön)/gi)) {
      const d = normalizeWeekday(m[1]);
      if (d) found.add(d);
    }
    days = WEEKDAYS.filter((d) => found.has(d));
  }
  if (!days.length) { days = ["Mån", "Ons", "Fre"]; assumed.push("veckodagar (mån, ons, fre)"); }

  let minutes = Number(String(o.session_minutes ?? "").replace(",", ".").replace(/[^\d.]/g, ""));
  if (!Number.isFinite(minutes) || minutes < 10 || minutes > 240) { minutes = 60; assumed.push("passlängd (60 min)"); }

  const goalText = txt(o.goal_text, 400) || conversation.split("\n").find((l) => l.startsWith("Användaren:"))?.slice(11).trim().slice(0, 400) || "Bli bättre på min träning";
  const raceRaw = txt(o.race_date, 20);
  const race_date = /^\d{4}-\d{2}-\d{2}$/.test(raceRaw) ? raceRaw : null;

  return {
    profile: {
      goal_category: goal,
      goal_text: goalText,
      experience: txt(o.experience, 400),
      training_type: type,
      weekdays: days,
      session_minutes: Math.round(minutes),
      equipment: txt(o.equipment, 400),
      injuries: txt(o.injuries, 400),
      preferences: txt(o.preferences, 400),
      race_date,
      race_distance: txt(o.race_distance, 60) || null,
      sport: txt(o.sport, 60) || null,
    },
    assumed,
  };
}

/** Behörighet: hedersmedlem eller admin enligt get_my_access_status. Allt annat nekas. */
export function hasCoachAccess(row: unknown): boolean {
  const r = Array.isArray(row) ? row[0] : row;
  if (!r || typeof r !== "object") return false;
  const o = r as Record<string, unknown>;
  return o.is_honorary === true || o.role === "admin";
}

// ---------- Strikta JSON-scheman (OpenAI json_schema strict) ----------

const str = { type: "string" };
const nullableStr = { type: ["string", "null"] };

export const PROFILE_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["goal_category", "goal_text", "experience", "training_type", "weekdays", "session_minutes", "equipment", "injuries", "preferences", "race_date", "race_distance", "sport"],
  properties: {
    goal_category: { type: "string", enum: [...GOAL_CATEGORIES] },
    goal_text: str,
    experience: str,
    training_type: { type: "string", enum: [...TRAINING_TYPES] },
    weekdays: { type: "array", items: { type: "string", enum: [...WEEKDAYS] } },
    session_minutes: { type: "number" },
    equipment: str,
    injuries: str,
    preferences: str,
    race_date: nullableStr,
    race_distance: nullableStr,
    sport: nullableStr,
  },
};

export const INTERVIEW_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["reply", "quick_replies", "done", "profile"],
  properties: {
    reply: str,
    quick_replies: { type: "array", items: str },
    done: { type: "boolean" },
    profile: { anyOf: [PROFILE_SCHEMA, { type: "null" }] },
  },
};

const EXERCISE_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["name", "sets", "reps", "load_kg", "cardio", "reason"],
  properties: {
    name: str,
    sets: { type: "integer" },
    reps: str,
    load_kg: { type: ["number", "null"] },
    cardio: nullableStr,
    reason: str,
  },
};

const SESSION_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["slot", "name", "kind", "duration_min", "reason", "exercises"],
  properties: {
    slot: { type: "integer" },
    name: str,
    kind: { type: "string", enum: [...SESSION_KINDS] },
    duration_min: { type: "integer" },
    reason: str,
    exercises: { type: "array", items: EXERCISE_SCHEMA },
  },
};

export const PLAN_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["title", "summary", "weeks"],
  properties: {
    title: str,
    summary: str,
    weeks: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["week", "type", "focus", "sessions"],
        properties: {
          week: { type: "integer" },
          type: { type: "string", enum: [...WEEK_TYPES] },
          focus: str,
          sessions: { type: "array", items: SESSION_SCHEMA },
        },
      },
    },
  },
};

export const SUMMARY_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["comment", "tip"],
  properties: { comment: str, tip: str },
};

// ---------- Validering ----------

export type Validation<T> = { ok: true; value: T } | { ok: false; error: string };

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const text = (v: unknown, max: number, allowEmpty = false): string | null => {
  if (typeof v !== "string") return null;
  const t = v.trim();
  if (!allowEmpty && !t) return null;
  return t.length > max ? null : t;
};
const isInt = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v);

export function validateProfile(raw: unknown): Validation<CoachProfile> {
  if (!isObj(raw)) return { ok: false, error: "profil saknas" };
  const goal = raw.goal_category;
  if (!GOAL_CATEGORIES.includes(goal as GoalCategory)) return { ok: false, error: "okänd målkategori" };
  const type = raw.training_type;
  if (!TRAINING_TYPES.includes(type as TrainingType)) return { ok: false, error: "okänd träningstyp" };
  const days = Array.isArray(raw.weekdays) ? raw.weekdays : [];
  const uniqueDays = WEEKDAYS.filter((d) => days.includes(d));
  if (!uniqueDays.length || uniqueDays.length !== days.length) return { ok: false, error: "ogiltiga veckodagar" };
  const minutes = Number(raw.session_minutes);
  if (!Number.isFinite(minutes) || minutes < 10 || minutes > 240) return { ok: false, error: "ogiltig passlängd" };
  const fields = ["goal_text", "experience", "equipment", "injuries", "preferences"] as const;
  const out: Record<string, unknown> = {};
  for (const f of fields) {
    const t = text(raw[f], 400, f !== "goal_text");
    if (t === null) return { ok: false, error: `ogiltigt fält ${f}` };
    out[f] = t;
  }
  const opt = (v: unknown, max: number): string | null | undefined => {
    if (v === null || v === undefined || v === "") return null;
    const t = text(v, max);
    return t === null ? undefined : t;
  };
  const raceDate = opt(raw.race_date, 20);
  if (raceDate === undefined || (raceDate !== null && !/^\d{4}-\d{2}-\d{2}$/.test(raceDate))) return { ok: false, error: "ogiltigt loppdatum" };
  const raceDistance = opt(raw.race_distance, 60);
  const sport = opt(raw.sport, 60);
  if (raceDistance === undefined || sport === undefined) return { ok: false, error: "ogiltigt fält" };
  return {
    ok: true,
    value: {
      goal_category: goal as GoalCategory,
      goal_text: out.goal_text as string,
      experience: out.experience as string,
      training_type: type as TrainingType,
      weekdays: uniqueDays,
      session_minutes: Math.round(minutes),
      equipment: out.equipment as string,
      injuries: out.injuries as string,
      preferences: out.preferences as string,
      race_date: raceDate,
      race_distance: raceDistance,
      sport,
    },
  };
}

/** Strikt kontroll av AI:ns plan. Returnerar första felet på svenska-ish så att AI:n kan rätta sig. */
const toInt = (v: unknown): number | null => {
  if (typeof v === "number" && Number.isFinite(v)) return Math.round(v);
  if (typeof v === "string") {
    const m = v.replace(",", ".").match(/-?\d+(\.\d+)?/);
    if (m) return Math.round(parseFloat(m[0]));
  }
  return null;
};
const toNum = (v: unknown): number | null => {
  if (typeof v === "number" && Number.isFinite(v)) return v;
  if (typeof v === "string") {
    const m = v.replace(",", ".").match(/-?\d+(\.\d+)?/);
    if (m) return parseFloat(m[0]);
  }
  return null;
};
const cut = (v: unknown, max: number, fallback = ""): string => {
  const t = typeof v === "string" ? v.trim() : typeof v === "number" ? String(v) : "";
  if (!t) return fallback;
  return t.length > max ? t.slice(0, max - 1).trimEnd() + "…" : t;
};

function normalizeWeekType(v: unknown): WeekType {
  const t = String(v ?? "").toLowerCase();
  if (/avlast|deload|recover|återhäm|lätt/.test(t)) return "avlastning";
  if (/test|tävling|race/.test(t)) return "test";
  return "normal";
}

function normalizeSessionKind(v: unknown, exercises: Array<Record<string, unknown>>): SessionKind {
  const t = String(v ?? "").toLowerCase();
  if (/bland|båda|hybrid|mix/.test(t)) return "blandat";
  if (/kondition|cardio|löp|cykel/.test(t)) return "kondition";
  if (/styrk|strength/.test(t)) return "styrka";
  const cardio = exercises.filter((e) => e && typeof e.cardio === "string" && e.cardio.trim()).length;
  if (cardio === 0) return "styrka";
  return cardio === exercises.length ? "kondition" : "blandat";
}

/**
 * Rättar AI:ns plan så att småfel (text i stället för tal, för långa texter, saknade motiveringar,
 * fel veckotyp, saknad avlastnings- eller testvecka, för många pass) inte gör att hela planbygget
 * misslyckas. Strukturella fel (inga veckor, inga pass) kan inte rättas.
 */
export function repairAiPlan(raw: unknown, sessionsPerWeekMax: number): { plan: unknown; fixes: string[] } {
  const fixes: string[] = [];
  // Ibland ligger planen inuti ett omslag, t.ex. { plan: { ... } }.
  if (isObj(raw) && !Array.isArray(raw.weeks)) {
    const inner = [raw.plan, raw.training_plan, raw.data].find((v) => isObj(v) && Array.isArray((v as Record<string, unknown>).weeks));
    if (inner) {
      raw = inner;
      fixes.push("omslag borttaget");
    }
  }
  if (!isObj(raw) || !Array.isArray(raw.weeks)) return { plan: raw, fixes };
  const weeksIn = raw.weeks.filter(isObj).slice(0, LIMITS.maxWeeks) as Array<Record<string, unknown>>;
  const weeks = weeksIn.map((w, wi) => {
    const sessionsIn = (Array.isArray(w.sessions) ? w.sessions.filter(isObj) : []) as Array<Record<string, unknown>>;
    let sessions = sessionsIn;
    if (sessions.length > sessionsPerWeekMax) {
      fixes.push(`vecka ${wi + 1}: ${sessions.length - sessionsPerWeekMax} extra pass borttagna`);
      sessions = sessions.slice(0, sessionsPerWeekMax);
    }
    return {
      week: wi + 1,
      type: normalizeWeekType(w.type),
      focus: cut(w.focus, 200),
      sessions: sessions.map((s, si) => {
        const exIn = (Array.isArray(s.exercises) ? s.exercises : [])
          .map((e) => (typeof e === "string" && e.trim() ? { name: e } : e))
          .filter(isObj) as Array<Record<string, unknown>>;
        const exercises = exIn.slice(0, LIMITS.maxExercisesPerSession).map((e) => {
          const name = cut(e.name, 60, "Övning").replace(/\s*[—;]\s*/g, " – ").replace(/\n/g, " ");
          let sets = toInt(e.sets) ?? 1;
          sets = Math.min(LIMITS.maxSets, Math.max(1, sets));
          const ex = splitExerciseFields(e);
          let load = toNum(e.load_kg);
          if (load !== null && (load <= 0 || load > LIMITS.maxLoadKg)) load = null;
          return {
            name,
            sets,
            reps: !ex.cardio && !ex.reps ? "8–10" : ex.reps,
            load_kg: ex.cardio ? null : load,
            cardio: ex.cardio,
            reason: ex.reason,
          };
        });
        let duration = toInt(s.duration_min) ?? 60;
        duration = Math.min(300, Math.max(10, duration));
        return {
          slot: si + 1,
          name: cut(s.name, 60, `Pass ${si + 1}`),
          kind: normalizeSessionKind(s.kind, exIn),
          duration_min: duration,
          reason: cut(s.reason, LIMITS.maxReason, "Bygger vidare mot ditt mål."),
          exercises,
        };
      }).filter((s) => s.exercises.length > 0).map((s, i) => ({ ...s, slot: i + 1 })),
    };
  }).filter((w) => w.sessions.length > 0).map((w, i) => ({ ...w, week: i + 1 }));

  // Avlastning ungefär var 4:e vecka och en testvecka när planen är tillräckligt lång.
  if (weeks.length >= 4 && !weeks.some((w) => w.type === "avlastning")) {
    for (let i = 3; i < weeks.length - 1; i += 4) weeks[i].type = "avlastning";
    if (!weeks.some((w) => w.type === "avlastning")) weeks[weeks.length - 2].type = "avlastning";
    fixes.push("avlastningsvecka tillagd");
  }
  if (weeks.length >= 6 && !weeks.some((w) => w.type === "test")) {
    const idx = weeks.length - 2;
    if (weeks[idx].type === "normal") weeks[idx].type = "test";
    else {
      const alt = weeks.findIndex((w, i) => w.type === "normal" && i > 0 && i < weeks.length - 1);
      if (alt >= 0) weeks[alt].type = "test";
    }
    if (!weeks.some((w) => w.type === "test")) {
      // Alla veckor är avlastning: gör den näst sista till testvecka.
      weeks[idx].type = "test";
    }
    fixes.push("testvecka tillagd");
  }
  return {
    plan: {
      title: cut(raw.title, 80, "Din AI-plan"),
      summary: cut(raw.summary, 800, "En personlig plan byggd efter dina svar."),
      weeks,
    },
    fixes,
  };
}

export function validateAiPlan(raw: unknown, sessionsPerWeekMax: number): Validation<AiPlan> {
  if (!isObj(raw)) return { ok: false, error: "planen är inte ett objekt" };
  const title = text(raw.title, 80);
  const summary = text(raw.summary, 800);
  if (title === null || summary === null) return { ok: false, error: "titel eller sammanfattning saknas" };
  const weeks = raw.weeks;
  if (!Array.isArray(weeks) || weeks.length < 1 || weeks.length > LIMITS.maxWeeks) return { ok: false, error: `planen måste ha 1–${LIMITS.maxWeeks} veckor` };
  const outWeeks: PlanWeek[] = [];
  for (let wi = 0; wi < weeks.length; wi++) {
    const w = weeks[wi];
    if (!isObj(w)) return { ok: false, error: `vecka ${wi + 1} saknas` };
    if (w.week !== wi + 1) return { ok: false, error: `veckorna måste numreras 1..${weeks.length} i ordning` };
    if (!WEEK_TYPES.includes(w.type as WeekType)) return { ok: false, error: `vecka ${wi + 1}: okänd veckotyp` };
    const focus = text(w.focus, 200, true);
    if (focus === null) return { ok: false, error: `vecka ${wi + 1}: fokus för långt` };
    const sessions = w.sessions;
    if (!Array.isArray(sessions) || sessions.length < 1 || sessions.length > sessionsPerWeekMax) {
      return { ok: false, error: `vecka ${wi + 1}: 1–${sessionsPerWeekMax} pass krävs` };
    }
    const outSessions: PlanSession[] = [];
    for (let si = 0; si < sessions.length; si++) {
      const s = sessions[si];
      const where = `vecka ${wi + 1} pass ${si + 1}`;
      if (!isObj(s)) return { ok: false, error: `${where} saknas` };
      if (s.slot !== si + 1) return { ok: false, error: `${where}: slot måste vara ${si + 1}` };
      const name = text(s.name, 60);
      const reason = text(s.reason, LIMITS.maxReason);
      if (name === null || reason === null) return { ok: false, error: `${where}: namn eller motivering saknas` };
      if (!SESSION_KINDS.includes(s.kind as SessionKind)) return { ok: false, error: `${where}: okänd passtyp` };
      if (!isInt(s.duration_min) || s.duration_min < 10 || s.duration_min > 300) return { ok: false, error: `${where}: ogiltig passlängd` };
      const exercises = s.exercises;
      if (!Array.isArray(exercises) || exercises.length < 1 || exercises.length > LIMITS.maxExercisesPerSession) {
        return { ok: false, error: `${where}: 1–${LIMITS.maxExercisesPerSession} övningar krävs` };
      }
      const outEx: PlanExercise[] = [];
      for (let ei = 0; ei < exercises.length; ei++) {
        const e = exercises[ei];
        const ew = `${where} övning ${ei + 1}`;
        if (!isObj(e)) return { ok: false, error: `${ew} saknas` };
        const en = text(e.name, 60);
        const er = text(e.reason, LIMITS.maxReason);
        const reps = text(e.reps, 30, true);
        if (en === null || er === null || reps === null) return { ok: false, error: `${ew}: namn, reps eller motivering ogiltig` };
        if (/[—;\n]/.test(en)) return { ok: false, error: `${ew}: namnet får inte innehålla — ; eller radbrytning` };
        if (!isInt(e.sets) || e.sets < 1 || e.sets > LIMITS.maxSets) return { ok: false, error: `${ew}: set måste vara 1–${LIMITS.maxSets}` };
        let load: number | null = null;
        if (e.load_kg !== null && e.load_kg !== undefined) {
          if (typeof e.load_kg !== "number" || !Number.isFinite(e.load_kg) || e.load_kg < 0 || e.load_kg > LIMITS.maxLoadKg) return { ok: false, error: `${ew}: ogiltig vikt` };
          load = e.load_kg > 0 ? Math.round(e.load_kg * 4) / 4 : null;
        }
        let cardio: string | null = null;
        if (e.cardio !== null && e.cardio !== undefined && e.cardio !== "") {
          cardio = text(e.cardio, 60);
          if (cardio === null || /[;\n]/.test(cardio)) return { ok: false, error: `${ew}: ogiltig konditionsbeskrivning` };
        }
        if (!cardio && !reps) return { ok: false, error: `${ew}: reps eller konditionsupplägg krävs` };
        outEx.push({ name: en, sets: e.sets, reps, load_kg: load, cardio, reason: er });
      }
      outSessions.push({ slot: si + 1, name, kind: s.kind as SessionKind, duration_min: s.duration_min, reason, exercises: outEx });
    }
    outWeeks.push({ week: wi + 1, type: w.type as WeekType, focus, sessions: outSessions });
  }
  if (outWeeks.length >= 4 && !outWeeks.some((w) => w.type === "avlastning")) return { ok: false, error: "planer på 4+ veckor måste ha minst en avlastningsvecka" };
  if (outWeeks.length >= 6 && !outWeeks.some((w) => w.type === "test")) return { ok: false, error: "planer på 6+ veckor måste ha minst en testvecka" };
  return { ok: true, value: { title, summary, weeks: outWeeks } };
}

// ---------- Passammanfattning: AI:n får bara formulera, aldrig hitta på siffror ----------

export interface SummaryFacts {
  kind: SessionKind;
  title: string;
  /** Siffror beräknade i koden, en rad per jämförelse. Visas först. */
  lines: string[];
  /** Kodberäknade höjdpunkter (PR, ökningar). */
  highlights: string[];
  /** Jämförelse mot AI-planen, om passet kom från den. */
  plan_lines: string[];
  /** Kodberäknat förslag till nästa pass (används om AI:n inte svarar). */
  tip_hint: string | null;
}

export function validateSummaryFacts(raw: unknown): Validation<SummaryFacts> {
  if (!isObj(raw)) return { ok: false, error: "fakta saknas" };
  if (!SESSION_KINDS.includes(raw.kind as SessionKind)) return { ok: false, error: "okänd passtyp" };
  const title = text(raw.title, 100, true);
  if (title === null) return { ok: false, error: "ogiltig titel" };
  const list = (v: unknown, max: number): string[] | null => {
    if (!Array.isArray(v) || v.length > max) return null;
    const out: string[] = [];
    for (const x of v) {
      const t = text(x, LIMITS.maxSummaryLineChars);
      if (t === null) return null;
      out.push(t);
    }
    return out;
  };
  const lines = list(raw.lines, LIMITS.maxSummaryLines);
  const highlights = list(raw.highlights, 10);
  const planLines = list(raw.plan_lines, 15);
  if (!lines || !highlights || !planLines) return { ok: false, error: "för mycket eller ogiltig text" };
  let tip: string | null = null;
  if (raw.tip_hint !== null && raw.tip_hint !== undefined) {
    tip = text(raw.tip_hint, LIMITS.maxSummaryLineChars);
    if (tip === null) return { ok: false, error: "ogiltigt tips" };
  }
  return { ok: true, value: { kind: raw.kind as SessionKind, title, lines, highlights, plan_lines: planLines, tip_hint: tip } };
}

/** Alla tal i en text, normaliserade ("62,5" → 62.5, "1 250" → 1250). */
export function extractNumbers(s: string): number[] {
  const out: number[] = [];
  const re = /\d+(?:[ \u00a0]\d{3})*(?:[.,]\d+)?/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(s))) {
    const n = parseFloat(m[0].replace(/[ \u00a0]/g, "").replace(",", "."));
    if (Number.isFinite(n)) out.push(n);
  }
  return out;
}

/** Små tal som en coach får använda fritt ("ett set till", "2,5 kg"). */
const FREE_NUMBERS = [1, 2, 2.5, 3, 5];

export function onlyKnownNumbers(candidate: string, facts: SummaryFacts): boolean {
  const known = new Set<number>(FREE_NUMBERS);
  for (const l of [...facts.lines, ...facts.highlights, ...facts.plan_lines, facts.tip_hint ?? "", facts.title]) {
    for (const n of extractNumbers(l)) known.add(n);
  }
  return extractNumbers(candidate).every((n) => known.has(n));
}

// Ordgränser skrivs ut eftersom \b inte fungerar med å, ä och ö.
const DIET_RE = /(^|[^a-zåäöéü])(kost[a-zåäöéü]*|kalori[a-zåäöéü]*|kcal|protein[a-zåäöéü]*|kolhydrat[a-zåäöéü]*|diet[a-zåäöéü]*|äta|ät|äter|måltid[a-zåäöéü]*|maten|mat|fasta|näring[a-zåäöéü]*|vätska|dricka|drick)(?=$|[^a-zåäöéü])/i;
export const mentionsDiet = (s: string): boolean => DIET_RE.test(s);

export function fallbackCoachText(facts: SummaryFacts): { comment: string; tip: string } {
  const comment = facts.highlights.length
    ? `Grymt jobbat! ${facts.highlights[0]}. Fortsätt så här!`
    : "Bra jobbat – ännu ett pass på kontot. Varje pass bygger vidare, fortsätt så!";
  const tip = facts.tip_hint || "Sikta på att göra lite mer än i dag nästa pass – en extra repetition eller lite längre tid räcker.";
  return { comment, tip };
}

/**
 * Tar AI:ns formulering bara om den håller sig till kodens siffror, inte ger kostråd och är kort.
 * Annars används kodens egen text. Ingen siffra kan alltså bli påhittad.
 */
export function acceptCoachText(ai: unknown, facts: SummaryFacts): { comment: string; tip: string; source: "ai" | "fallback" } {
  const fb = fallbackCoachText(facts);
  if (!isObj(ai)) return { ...fb, source: "fallback" };
  const ok = (v: unknown, max: number): string | null => {
    const t = text(v, max);
    if (t === null || mentionsDiet(t) || !onlyKnownNumbers(t, facts)) return null;
    return t;
  };
  const comment = ok(ai.comment, 400);
  const tip = ok(ai.tip, 240);
  if (!comment && !tip) return { ...fb, source: "fallback" };
  return { comment: comment ?? fb.comment, tip: tip ?? fb.tip, source: "ai" };
}

/** Nyckel som identifierar ett genomfört pass (vecka, dag och datum) för sparade sammanfattningar. */
export const sessionKeyFor = (week: number, day: string, date: string | null): string => `${week}|${day}|${date ?? ""}`;
