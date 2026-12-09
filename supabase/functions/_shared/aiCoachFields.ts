const MAX_REASON = 600;
/**
const MAX_REASON = 600;
 *  - reps: bara tal/intervall (ev. "+" eller sekunder), t.ex. "8", "8–10", "5+", "30 s".
 *  - cardio: bara mängd + intensitet, t.ex. "45 min lugnt", "30 min intervaller", "8 km".
 * Förklaringar som AI:n lagt i de fälten flyttas till motiveringen i stället för att klippas med "…".
 * Tidsbaserade uppvärmningar ("6 minuter lugna rörelser") i reps-fältet blir kondition "6 min lugnt".
 * Ren logik utan Deno- eller webbläsar-API:er.
 */

const clean = (s: string) => s.replace(/\s+/g, " ").trim();
const stripLead = (s: string) => s.replace(/^[\s,.:;–—-]+/, "").replace(/[\s,.:;]+$/, "").trim();

/** Delar en text vid första kommatecken, kolon, semikolon, punkt eller tankstreck (som skiljetecken). */
function splitAtSeparator(s: string): { head: string; rest: string } {
  const m = s.match(/^(.*?)(\s*[,;:]\s*|\.\s+|\s+[–—]\s+)([\s\S]*)$/);
  if (!m) return { head: s.trim(), rest: "" };
  return { head: m[1].trim(), rest: m[3].trim() };
}

const REPS_TOKEN = /^(\d+(?:\s*[–—-]\s*\d+)?\+?)(?:\s*(s|sek|sekunder|sec))?$/i;

export interface RepsSplit { reps: string; overflow: string; timeCardio: string | null }

export function splitReps(raw: string): RepsSplit {
  const s = clean(raw);
  if (!s) return { reps: "", overflow: "", timeCardio: null };
  // Tidsbaserat i reps: "6 minuter lugna rörelser" → kondition.
  const time = s.match(/^(\d+(?:[.,]\d+)?)\s*(min|minuter|minut)\b(.*)$/i);
  if (time) {
    const rest = stripLead(time[3]);
    const amount = `${time[1]} min`;
    const intensity = /lugn|lätt|mjuk/i.test(rest) ? " lugnt" : "";
    return { reps: "", overflow: rest, timeCardio: `${amount}${intensity}` };
  }
  const { head, rest } = splitAtSeparator(s);
  const tok = head.match(REPS_TOKEN);
  if (tok) {
    const num = tok[1].replace(/\s*[–—-]\s*/, "–");
    return { reps: tok[2] ? `${num} s` : num, overflow: rest, timeCardio: null };
  }
  // "5 med fyra repetitioner i reserv" → "5" + förklaring.
  const lead = head.match(/^(\d+(?:\s*[–—-]\s*\d+)?\+?)\s+(\S[\s\S]*)$/);
  if (lead) {
    const num = lead[1].replace(/\s*[–—-]\s*/, "–");
    return { reps: num, overflow: [lead[2], rest].filter(Boolean).join(", "), timeCardio: null };
  }
  if (/^(amrap|max|så många som möjligt)$/i.test(head)) return { reps: "AMRAP", overflow: rest, timeCardio: null };
  // Ingen siffra alls: behåll kort text, flytta resten.
  if (head.length <= 12) return { reps: head, overflow: rest, timeCardio: null };
  return { reps: "", overflow: s, timeCardio: null };
}

function intensityOf(rest: string): string {
  const t = rest.toLowerCase();
  if (/intervall|\d\s*[×x]\s*\d/.test(t)) return "intervaller";
  if (/test/.test(t) && !/lugnt/.test(t)) return "";
  if (/hårt|hård|max|hög intens/.test(t)) return "hårt";
  if (/måttlig|medel/.test(t)) return "måttligt";
  if (/zon\s*\d/.test(t)) return t.match(/zon\s*\d/)![0].replace(/\s+/, " ");
  if (/mycket lugn|mycket lätt/.test(t)) return "mycket lugnt";
  if (/lugn|lätt|prattempo|återhäm/.test(t)) return "lugnt";
  return "";
}

export interface CardioSplit { cardio: string; overflow: string }

export function splitCardio(raw: string): CardioSplit {
  const s = clean(raw.replace(/[;\n]/g, ", "));
  if (!s) return { cardio: "", overflow: "" };
  const m = s.match(/^(\d+(?:[.,]\d+)?)\s*(min|minuter|km|h|timmar|timme)\b([\s\S]*)$/i);
  if (!m) {
    // T.ex. "Intervaller 4×3 min": behåll om kort, annars flytta allt.
    return s.length <= 25 ? { cardio: s, overflow: "" } : { cardio: "", overflow: s };
  }
  const unit = /^(min|minuter)$/i.test(m[2]) ? "min" : /^(h|timmar|timme)$/i.test(m[2]) ? "h" : "km";
  const rest = stripLead(m[3]);
  const intensity = intensityOf(rest);
  const cardio = `${m[1]} ${unit}${intensity ? ` ${intensity}` : ""}`;
  // Är resten bara intensitetsordet? Då finns ingen förklaring att flytta.
  const restWords = rest.toLowerCase().replace(/[().,]/g, "").trim();
  // Ta bort det inledande intensitetsordet ur resten; det som blir kvar är förklaringen.
  const leftover = rest.replace(/^(mycket\s+)?(lugnt|lugn|lätt|prattempo|måttlig\w*|hårt|hård|intervaller)(\s+(i\s+)?prattempo)?\b/i, "");
  const overflow = !rest || restWords === intensity ? "" : stripLead(leftover);
  return { cardio, overflow };
}

/** Lägger till en förklaring i motiveringen utan dubbletter och utan att klippa med "…". */
export function appendNote(reason: string, extra: string, max = 600): string {
  const e = stripLead(extra);
  const r = clean(reason);
  if (!e) return r;
  if (r.toLowerCase().includes(e.toLowerCase())) return r;
  const note = e.charAt(0).toUpperCase() + e.slice(1);
  const joined = r ? `${r.replace(/[.\s]+$/, "")}. ${note}` : note;
  if (joined.length <= max) return joined;
  // För långt: korta vid ett ordslut, utan "…".
  const cutAt = joined.lastIndexOf(" ", max);
  return joined.slice(0, cutAt > 0 ? cutAt : max).replace(/[\s,.:;–-]+$/, "");
}

/** Korta, strukturerade reps-/konditionsfält; förklaringar flyttas till motiveringen (aldrig klippta med "…"). */
export function splitExerciseFields(e: Record<string, unknown>): { reps: string; cardio: string | null; reason: string } {
  const repsRaw = typeof e.reps === "string" ? e.reps : typeof e.reps === "number" ? String(e.reps) : "";
  const cardioRaw = typeof e.cardio === "string" ? e.cardio : "";
  let reason = typeof e.reason === "string" ? e.reason.trim() : typeof e.reason === "number" ? String(e.reason) : "";
  let cardio: string | null = null;
  let reps = "";
  if (cardioRaw.trim()) {
    const c = splitCardio(cardioRaw);
    cardio = c.cardio || null;
    reason = appendNote(reason, c.overflow, MAX_REASON);
  }
  if (repsRaw.trim()) {
    const r = splitReps(repsRaw);
    if (r.timeCardio && !cardio) cardio = r.timeCardio;
    else if (r.timeCardio) reason = appendNote(reason, repsRaw, MAX_REASON);
    reps = r.reps;
    reason = appendNote(reason, r.overflow, MAX_REASON);
  }
  if (!reason) reason = "Vald för att passa ditt mål och din nivå.";
  return { reps, cardio, reason };
}
