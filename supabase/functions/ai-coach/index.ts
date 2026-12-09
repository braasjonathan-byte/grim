// AI-tränaren (endast hedersmedlemmar): intervju i chattform, generering av träningsplan och
// coachkommentar till passammanfattningar. Behörighet och missbruksskydd kontrolleras här på servern.
import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import { createClient } from "npm:@supabase/supabase-js@2";
import { aiJson, AiError } from "../_shared/aiJson.ts";
import { keepaliveJsonResponse } from "../_shared/keepaliveJson.ts";
import {
  INTERVIEW_SCHEMA,
  LIMITS,
  type CoachProfile,
  PLAN_SCHEMA,
  SUMMARY_SCHEMA,
  WEEKDAYS,
  acceptCoachText,
  fallbackCoachText,
  hasCoachAccess,
  repairProfile,
  repairAiPlan,
  validateAiPlan,
  validateProfile,
  validateSummaryFacts,
} from "../_shared/aiCoachCore.ts";

const json = (b: unknown, status = 200) =>
  new Response(JSON.stringify(b), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

const MAX_BODY_BYTES = 256_000;

/** Per användare och åtgärd: max antal anrop per fönster. */
const RATE: Record<string, Array<{ max: number; windowMs: number }>> = {
  interview: [{ max: 80, windowMs: 3600_000 }, { max: 300, windowMs: 86400_000 }],
  generate: [{ max: 6, windowMs: 3600_000 }, { max: 20, windowMs: 86400_000 }],
  summary: [{ max: 30, windowMs: 3600_000 }, { max: 120, windowMs: 86400_000 }],
};

const COACH_TONE = `Du är "AI-tränaren" i den svenska träningsappen Grim: en peppande, positiv och kunnig coach.
Skriv alltid på svenska, kort och tydligt, med du-tilltal. Ge ALDRIG kost-, kalori-, mat- eller dryckesråd – bara träning.
Om användaren frågar om kost: säg vänligt att du bara hjälper till med träningen.`;

const INTERVIEW_INSTRUCTIONS = `${COACH_TONE}

Du intervjuar användaren för att kunna bygga bästa möjliga träningsplan mot målet hen beskriver.
Ställ EN eller högst TVÅ frågor åt gången och anpassa följdfrågorna efter svaren (t.ex. fråga om loppdatum och distans bara om målet är ett lopp, fråga om idrotten om målet är idrottsspecifikt).
Du måste ha fått veta allt detta innan du är klar:
1. Målet (vad, varför och gärna när) → goal_category (viktnedgang, muskler, maxstyrka, kondition, halsa, idrott) och goal_text.
2. Träningserfarenhet.
3. Vilken sorts träning användaren vill ha: styrka, kondition eller båda (fråga alltid, användaren väljer) → training_type.
4. Hur många dagar per vecka och VILKA veckodagar (Mån, Tis, Ons, Tors, Fre, Lör, Sön) → weekdays.
5. Hur långa pass (minuter) → session_minutes.
6. Tillgänglig utrustning (gym, hemma, hantlar, kroppsvikt, cykeltrainer …).
7. Skador, smärta eller begränsningar (skriv "inga" om inga).
8. Preferenser (favoritövningar, sådant hen ogillar, upplägg).
9. För lopp/tävling: datum (ÅÅÅÅ-MM-DD) och distans. För idrottsspecifikt: vilken idrott.
Använd gärna sammanfattningen av användarens historik för att ställa smartare frågor, men fråga ändå om sådant som saknas.
quick_replies: 0–6 korta svarsförslag som passar din fråga (t.ex. "Styrka", "Kondition", "Båda"). Tom lista om fritext passar bäst.
När du vet allt: sätt done=true, sammanfatta kort i reply vad du har förstått och att planen byggs när användaren trycker på knappen, och fyll i profile. Annars done=false och profile=null.`;

const PLAN_INSTRUCTIONS = `${COACH_TONE}

Bygg en personlig träningsplan som strikt JSON enligt schemat.
Regler:
- Välj planens längd utifrån målet (vanligtvis 4–16 veckor, max 16; mot ett lopp: fram till loppveckan om det ryms, annars max 16 veckor).
- Lägg in avlastningsveckor (type "avlastning", ca var 4:e vecka, lägre volym/intensitet) och testveckor (type "test", t.ex. maxtest, AMRAP eller tidstest) när planen är 4+ respektive 6+ veckor. Övriga veckor type "normal".
- Exakt så många pass per vecka som antalet valda veckodagar (sessions_per_week). slot 1..n i den ordning de ska göras under veckan. Passen ska rymmas inom passlängden.
- Följ vald träningstyp: styrka, kondition eller båda. Ta hänsyn till skador och begränsningar (undvik eller ersätt övningar som kan förvärra) och till utrustningen.
- Välj övningsnamn ur appens övningskatalog när det finns en passande övning (exakt stavning). Namn får inte innehålla "—", ";" eller radbrytningar.
- Styrka: sets (heltal), reps som text (t.ex. "8", "8–10", "5+", "30 s"), load_kg utifrån historiken (t.ex. 65–80 % av uppskattad 1RM, avrundat till 2,5 kg) eller null om underlag saknas. cardio = null.
- Kondition: övningsnamn som "Löpning", "Cykling", "Rodd", sets = 1, reps = "", load_kg = null och cardio med upplägget, t.ex. "30 min lugnt (zon 2)", "6×3 min hårt, 2 min vila" eller "8 km".
- Progressiv överbelastning över veckorna, utgångsläge från historiken.
- reason: en kort motivering (max 12 ord) för varje pass och varje övning, i peppande coachton. Skriv kompakt, utan upprepningar, så att planen blir klar snabbt.
- title: kort plannamn. summary: 2–3 meningar om upplägget, längden och varför.
- Kompakt: högst 5 övningar per pass (styrkedelen gärna 2–3 övningar) och motiveringar på högst 8 ord. Upprepa inte samma text, så att planen blir klar snabbt.
- Inga kostråd.`;

const SUMMARY_INSTRUCTIONS = `${COACH_TONE}

Du får siffror och jämförelser som appen redan har räknat ut för ett genomfört pass.
Skriv:
- comment: 1–2 meningar peppande coachkommentar om hur passet gick jämfört med tidigare (och mot planen om det finns).
- tip: ETT kort, konkret träningstips inför nästa pass (max 1 mening).
Du får BARA använda siffror som finns i underlaget – hitta aldrig på eller räkna fram nya tal. Det går bra att skriva utan siffror.
Inga kostråd.`;

// deno-lint-ignore no-explicit-any
async function hitLimit(admin: any, userId: string, action: string): Promise<boolean> {
  const rules = RATE[action] || [];
  for (const r of rules) {
    const since = new Date(Date.now() - r.windowMs).toISOString();
    const { count, error } = await admin
      .from("ai_coach_events")
      .select("id", { count: "exact", head: true })
      .eq("user_id", userId)
      .eq("action", action)
      .gte("created_at", since);
    if (error) {
      console.error("[ai-coach] rate count failed", error.message);
      return false;
    }
    if ((count ?? 0) >= r.max) return true;
  }
  const { error } = await admin.from("ai_coach_events").insert({ user_id: userId, action });
  if (error) console.error("[ai-coach] rate insert failed", error.message);
  return false;
}

const clip = (v: unknown, max: number): string => (typeof v === "string" ? v.slice(0, max) : "");

/**
 * AI-anrop med ett automatiskt nytt försök vid tillfälliga fel (tomt svar, trasig JSON, 5xx från AI-tjänsten).
 * Rate limit (429), slut på krediter (402), behörighetsfel och avbrutna anrop försöks inte igen.
 */
async function aiJsonRetry<T>(opts: Parameters<typeof aiJson>[0], attempts = 2): Promise<T> {
  let lastErr: unknown;
  for (let i = 0; i < attempts; i++) {
    try {
      return await aiJson<T>(opts);
    } catch (e) {
      lastErr = e;
      if (opts.signal?.aborted) throw e;
      if (e instanceof AiError && [429, 402, 401, 403].includes(e.status)) throw e;
      console.warn(`[ai-coach] AI-försök ${i + 1} misslyckades:`, e instanceof Error ? e.message : String(e));
    }
  }
  throw lastErr;
}

/** Historiken kapas vid en hel rad så att AI:n inte får en avklippt sista rad. */
function clipHistory(v: unknown): string {
  if (typeof v !== "string") return "";
  if (v.length <= LIMITS.maxHistoryChars) return v;
  const cutAt = v.lastIndexOf("\n", LIMITS.maxHistoryChars);
  return (cutAt > 0 ? v.slice(0, cutAt) : v.slice(0, LIMITS.maxHistoryChars)).trimEnd();
}

function profileText(p: CoachProfile): string {
  return [
    `Målkategori: ${p.goal_category}`,
    `Mål: ${p.goal_text}`,
    `Erfarenhet: ${p.experience}`,
    `Träningstyp: ${p.training_type}`,
    `Veckodagar (${p.weekdays.length} st, sessions_per_week): ${p.weekdays.join(", ")}`,
    `Passlängd: ${p.session_minutes} min`,
    `Utrustning: ${p.equipment}`,
    `Skador/begränsningar: ${p.injuries || "inga"}`,
    `Preferenser: ${p.preferences || "inga"}`,
    p.race_date ? `Loppdatum: ${p.race_date}` : "",
    p.race_distance ? `Distans: ${p.race_distance}` : "",
    p.sport ? `Idrott: ${p.sport}` : "",
  ].filter(Boolean).join("\n");
}

async function runInterview(body: Record<string, unknown>, history: string, today: string, signal: AbortSignal): Promise<Response> {
  try {
      const messages = (Array.isArray(body.messages) ? body.messages : [])
        .filter((m: any) => m && (m.role === "user" || m.role === "assistant") && typeof m.content === "string")
        .slice(-LIMITS.maxChatTurns)
        .map((m: any) => `${m.role === "user" ? "Användaren" : "AI-tränaren"}: ${m.content.slice(0, LIMITS.maxChatChars)}`);
      const input = [
        `Dagens datum: ${today}`,
        history ? `Sammanfattning av användarens historik i Grim:\n${history}` : "Ingen träningshistorik i Grim ännu.",
        messages.length ? `Samtalet hittills:\n${messages.join("\n")}` : "Samtalet har inte börjat. Hälsa kort och fråga vad målet är.",
      ].join("\n\n");
      const out = await aiJsonRetry<{ reply: string; quick_replies: string[]; done: boolean; profile: unknown }>({
        instructions: INTERVIEW_INSTRUCTIONS,
        input,
        schemaName: "coach_interview",
        schema: INTERVIEW_SCHEMA,
        signal,
      });
      const reply = clip(out?.reply, 1200).trim() || "Berätta gärna lite mer!";
      const quick = (Array.isArray(out?.quick_replies) ? out.quick_replies : [])
        .filter((q) => typeof q === "string" && q.trim()).slice(0, 6).map((q) => q.trim().slice(0, 40));
      const conversation = messages.join("\n");
      if (out?.done) {
        // Profilen lagas i stället för att underkännas, så att knappen "Bygg min plan" alltid kommer fram.
        const r = repairProfile(out.profile, conversation);
        return json({ reply, quick_replies: [], done: true, profile: r.profile, assumed: r.assumed });
      }
      // Delprofil även innan intervjun är klar: appen visar "Bygg min plan" efter några svar så att användaren kan gå vidare själv.
      const partial = repairProfile(out?.profile, conversation);
      return json({ reply, quick_replies: quick, done: false, profile: null, partial_profile: partial.profile, assumed: partial.assumed });
  } catch (e) {
    if (signal.aborted) throw e;
    if (e instanceof AiError) return json({ error: e.status === 429 || e.status === 402 ? e.message : "AI-tränaren svarar inte just nu. Försök igen om en stund." }, e.status === 429 ? 429 : 502);
    console.error("[ai-coach] interview error", e instanceof Error ? e.message : String(e));
    return json({ error: "AI-tränaren svarar inte just nu. Försök igen om en stund." }, 502);
  }
}

async function buildPlan(
  profile: CoachProfile,
  body: Record<string, unknown>,
  history: string,
  today: string,
  signal: AbortSignal,
): Promise<Response> {
  try {
      const catalog = (Array.isArray(body.catalog) ? body.catalog : [])
        .filter((n: unknown) => typeof n === "string" && n.length <= 60)
        .slice(0, LIMITS.maxCatalogNames) as string[];
      const baseInput = [
        `Dagens datum: ${today}`,
        profileText(profile),
        history ? `Historik i Grim (använd för startvikter och volym):\n${history}` : "Ingen träningshistorik i Grim – välj försiktiga startnivåer och låt load_kg vara null där underlag saknas.",
        catalog.length ? `Appens övningskatalog:\n${catalog.join(", ")}` : "",
        `Veckodagar i ordning: ${WEEKDAYS.filter((d) => profile.weekdays.includes(d)).join(", ")}`,
      ].filter(Boolean).join("\n\n");
      let lastError = "";
      for (let attempt = 0; attempt < 2; attempt++) {
        const input = lastError ? `${baseInput}\n\nFörra försöket underkändes: ${lastError}. Rätta detta.` : baseInput;
        const out = await aiJson<unknown>({ instructions: PLAN_INSTRUCTIONS, input, schemaName: "training_plan", schema: PLAN_SCHEMA, signal: signal });
        // Småfel rättas i koden (tal som text, saknade motiveringar, saknad avlastnings-/testvecka …) så att
        // ett nytt, långsamt AI-försök sällan behövs.
        const repaired = repairAiPlan(out, profile.weekdays.length);
        if (repaired.fixes.length) console.warn("[ai-coach] plan repaired:", repaired.fixes.join("; "));
        const v = validateAiPlan(repaired.plan, profile.weekdays.length);
        if (v.ok) return json({ plan: v.value });
        lastError = v.error;
        console.warn("[ai-coach] plan rejected:", v.error);
      }

    return json({ error: "AI-tränaren lyckades inte bygga en giltig plan den här gången. Försök igen om en stund." }, 502);
  } catch (e) {
    if (signal.aborted) throw e;
    if (e instanceof AiError) return json({ error: e.status === 429 || e.status === 402 ? e.message : "AI-tränaren svarar inte just nu. Försök igen om en stund." }, e.status === 429 ? 429 : 502);
    console.error("[ai-coach] generate error", e instanceof Error ? e.message : String(e));
    return json({ error: "Något gick fel. Försök igen om en stund." }, 500);
  }
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Fel metod" }, 405);
  try {
    const auth = req.headers.get("Authorization") || "";
    if (!auth) return json({ error: "Ej inloggad" }, 401);
    const userClient = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, {
      global: { headers: { Authorization: auth } },
      auth: { persistSession: false },
    });
    const { data: userData, error: userErr } = await userClient.auth.getUser();
    const user = userData?.user;
    if (userErr || !user) return json({ error: "Ej inloggad" }, 401);

    // Endast hedersmedlemmar (admin räknas som hedersmedlem) – samma källa som appens useAccessLevel.
    const { data: acc } = await userClient.rpc("get_my_access_status");
    if (!hasCoachAccess(acc)) {
      return json({ error: "AI-tränaren är en förmån för hedersmedlemmar.", code: "not_honorary" }, 403);
    }

    const raw = await req.text();
    if (raw.length > MAX_BODY_BYTES) return json({ error: "För mycket data i förfrågan." }, 413);
    let body: Record<string, unknown> = {};
    try { body = JSON.parse(raw || "{}"); } catch { return json({ error: "Ogiltig förfrågan." }, 400); }
    const action = String(body.action || "");
    if (!RATE[action]) return json({ error: "Okänd åtgärd." }, 400);

    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (serviceKey) {
      const admin = createClient(Deno.env.get("SUPABASE_URL")!, serviceKey, { auth: { persistSession: false } });
      if (await hitLimit(admin, user.id, action)) {
        return json({ error: "Du har använt AI-tränaren väldigt mycket den senaste tiden. Vänta en stund och försök igen.", code: "rate_limited" }, 429);
      }
    }

    const today = /^\d{4}-\d{2}-\d{2}$/.test(String(body.today || "")) ? String(body.today) : new Date().toISOString().slice(0, 10);
    const history = clipHistory(body.history);

    if (action === "interview") {
      // Intervjun svarar också som ström med blanksteg, så att ett långsamt AI-svar inte blir 504.
      return keepaliveJsonResponse((signal) => runInterview(body, history, today, signal), { headers: corsHeaders });
    }

    if (action === "generate") {
      // Saknad eller ofullständig profil lagas med standardvärden i stället för att stoppa planbygget.
      const conv = (Array.isArray(body.messages) ? body.messages : [])
        .filter((m: any) => m && (m.role === "user" || m.role === "assistant") && typeof m.content === "string")
        .slice(-LIMITS.maxChatTurns)
        .map((m: any) => `${m.role === "user" ? "Användaren" : "AI-tränaren"}: ${m.content.slice(0, LIMITS.maxChatChars)}`)
        .join("\n");
      const p = { value: repairProfile(body.profile, conv).profile };
      // Planbygget kan ta längre än 150 s; strömmen med blanksteg håller anropet vid liv.
      return keepaliveJsonResponse((signal) => buildPlan(p.value, body, history, today, signal), { headers: corsHeaders });
    }

    // action === "summary"
    const f = validateSummaryFacts(body.facts);
    if (!f.ok) return json({ error: "Ogiltig sammanfattning." }, 400);
    const facts = f.value;
    try {
      const input = [
        `Pass: ${facts.title || "Pass"} (${facts.kind})`,
        `Siffror:\n${facts.lines.join("\n") || "(inga jämförbara siffror)"}`,
        facts.highlights.length ? `Höjdpunkter:\n${facts.highlights.join("\n")}` : "",
        facts.plan_lines.length ? `Mot planen:\n${facts.plan_lines.join("\n")}` : "",
        facts.tip_hint ? `Appens förslag till nästa pass: ${facts.tip_hint}` : "",
      ].filter(Boolean).join("\n\n");
      const out = await aiJson<unknown>({ instructions: SUMMARY_INSTRUCTIONS, input, schemaName: "session_summary", schema: SUMMARY_SCHEMA, signal: req.signal });
      return json(acceptCoachText(out, facts));
    } catch (e) {
      console.warn("[ai-coach] summary fallback:", e instanceof Error ? e.message : String(e));
      return json({ ...fallbackCoachText(facts), source: "fallback" });
    }
  } catch (e) {
    if (e instanceof AiError) return json({ error: e.status === 429 || e.status === 402 ? e.message : "AI-tränaren svarar inte just nu. Försök igen om en stund." }, e.status === 429 ? 429 : 502);
    console.error("[ai-coach] error", e instanceof Error ? e.message : String(e));
    return json({ error: "Något gick fel. Försök igen om en stund." }, 500);
  }
});
