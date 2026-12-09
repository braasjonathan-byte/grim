import { useEffect, useRef, useState } from "react";
import { ArrowLeft, Bot, Lock, Send, Sparkles, Dumbbell, RotateCcw } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { useAccessLevel } from "@/hooks/useAccessLevel";
import { loadWorkoutHistory } from "@/lib/workoutHistory";
import { todayLocalDateKey } from "@/lib/dateUtils";
import { exerciseLibrary, exerciseTranslations } from "@/data/exerciseLibrary";
import { friendlyError } from "@/lib/friendlyError";
import { buildHistoryContext } from "@/lib/aiCoach/historyContext";
import { buildCatalogIndex, mapPlanToCatalog } from "@/lib/aiCoach/catalog";
import { planStartDate } from "@/lib/aiCoach/planRows";
import { callCoach, CoachError, loadActiveAiPlan, saveApprovedPlan, type ActiveAiPlan, type ChatMessage } from "@/lib/aiCoach/store";
import { repairProfile, validateAiPlan, type AiPlan, type CoachProfile } from "../../../supabase/functions/_shared/aiCoachCore";

/** Efter så många egna svar visas "Bygg min plan" även om AI:n inte har sagt att intervjun är klar. */
export const FORCE_BUILD_AFTER_ANSWERS = 2;
type InterviewOut = { reply: string; quick_replies: string[]; done: boolean; profile: CoachProfile | null; partial_profile?: CoachProfile | null; assumed?: string[] };
type Draft = { messages: ChatMessage[]; quick: string[]; profile: CoachProfile | null; partial?: CoachProfile | null; assumed?: string[] };
import AiPlanPreview from "./AiPlanPreview";

interface Props {
  userId: string;
  onDone: () => void;
  onBack: () => void;
}

type Step = "chat" | "generating" | "preview" | "saving" | "current";

const GOAL_LABEL: Record<CoachProfile["goal_category"], string> = {
  viktnedgang: "Gå ner i vikt",
  muskler: "Bygga muskler",
  maxstyrka: "Bli starkare",
  kondition: "Kondition och lopp",
  halsa: "Allmän hälsa",
  idrott: "Idrottsspecifikt",
};
const TYPE_LABEL: Record<CoachProfile["training_type"], string> = { styrka: "Styrka", kondition: "Kondition", bada: "Styrka och kondition" };

const draftKey = (userId: string) => `grim_ai_coach_draft_${userId}`;

export const AiCoachLockedNotice = () => (
  <div className="rounded-lg border border-border bg-card p-4 flex items-start gap-3">
    <Lock className="w-5 h-5 text-muted-foreground mt-0.5 shrink-0" />
    <div>
      <p className="font-bold text-sm">AI-tränaren är för hedersmedlemmar</p>
      <p className="text-xs text-muted-foreground mt-1">
        Som hedersmedlem får du en personlig plan som AI:n bygger efter dina mål, din historik och dina veckodagar – och som justeras varje vecka.
      </p>
    </div>
  </div>
);

const AiCoachPlanner = ({ userId, onDone, onBack }: Props) => {
  const access = useAccessLevel();
  const [step, setStep] = useState<Step>("chat");
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [quick, setQuick] = useState<string[]>([]);
  const [profile, setProfile] = useState<CoachProfile | null>(null);
  const [partial, setPartial] = useState<CoachProfile | null>(null);
  const [assumed, setAssumed] = useState<string[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** Vilket anrop som misslyckades, så att "Försök igen" kan skicka om samma sak utan att samtalet försvinner. */
  const [failedAction, setFailedAction] = useState<"interview" | "generate" | null>(null);
  const [plan, setPlan] = useState<AiPlan | null>(null);
  const [active, setActive] = useState<ActiveAiPlan | null>(null);
  const historyRef = useRef<Promise<string> | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const buildRef = useRef<HTMLDivElement | null>(null);
  const started = useRef(false);
  const today = todayLocalDateKey();

  const history = () => {
    if (!historyRef.current) {
      historyRef.current = loadWorkoutHistory(userId).then((s) => buildHistoryContext(s, today)).catch(() => "");
    }
    return historyRef.current;
  };

  useEffect(() => {
    loadActiveAiPlan(userId).then(setActive).catch(() => setActive(null));
  }, [userId]);

  // Utkast sparas för sessionen så att samtalet finns kvar om man råkar lämna vyn.
  useEffect(() => {
    if (!messages.length) return;
    try { sessionStorage.setItem(draftKey(userId), JSON.stringify({ messages, quick, profile, partial, assumed } satisfies Draft)); } catch { /* fullt */ }
  }, [messages, quick, profile, partial, assumed, userId]);

  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages, busy]);

  const ask = async (next: ChatMessage[]) => {
    setBusy(true);
    setError(null);
    setFailedAction(null);
    try {
      const out = await callCoach<InterviewOut>("interview", {
        messages: next,
        history: await history(),
        today,
      });
      setMessages([...next, { role: "assistant", content: out.reply }]);
      setQuick(out.done ? [] : out.quick_replies || []);
      // En redan klar profil behålls om AI:n fortsätter ställa frågor (t.ex. om användaren skriver något mer).
      if (out.done && out.profile) setProfile(out.profile);
      if (out.partial_profile) setPartial(out.partial_profile);
      setAssumed(Array.isArray(out.assumed) ? out.assumed : []);
    } catch (e) {
      setError(e instanceof CoachError ? e.message : friendlyError(e, "AI-tränaren svarar inte just nu. Försök igen."));
      setFailedAction("interview");
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    if (started.current || access.loading || !access.isHonorary) return;
    started.current = true;
    try {
      const raw = sessionStorage.getItem(draftKey(userId));
      const d = raw ? (JSON.parse(raw) as Draft) : null;
      if (d?.messages?.length) {
        setMessages(d.messages);
        setQuick(d.quick || []);
        setProfile(d.profile || null);
        setPartial(d.partial || null);
        setAssumed(d.assumed || []);
        return;
      }
    } catch { /* trasigt utkast */ }
    void ask([]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [access.loading, access.isHonorary]);

  const send = (text: string) => {
    const t = text.trim().slice(0, 1500);
    if (!t || busy) return;
    setInput("");
    const next: ChatMessage[] = [...messages, { role: "user", content: t }];
    setMessages(next);
    void ask(next);
  };

  const restart = () => {
    try { sessionStorage.removeItem(draftKey(userId)); } catch { /* ignore */ }
    setMessages([]);
    setQuick([]);
    setProfile(null);
    setPartial(null);
    setAssumed([]);
    setPlan(null);
    setStep("chat");
    void ask([]);
  };

  const userAnswers = messages.filter((m) => m.role === "user").length;
  const conversation = messages.map((m) => `${m.role === "user" ? "Användaren" : "AI-tränaren"}: ${m.content}`).join("\n");
  /** Profilen som planen byggs på: AI:ns färdiga profil, annars delprofilen, lagad med standardvärden. */
  const buildProfile = (): CoachProfile => repairProfile(profile ?? partial, conversation).profile;
  const canBuild = !!profile || userAnswers >= FORCE_BUILD_AFTER_ANSWERS;

  // När knappen "Bygg min plan" dyker upp rullas sidan dit, så att den inte hamnar utanför skärmen.
  useEffect(() => {
    if (canBuild && step === "chat") buildRef.current?.scrollIntoView?.({ block: "center", behavior: "smooth" });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canBuild, profile]);

  const generate = async () => {
    if (!canBuild || busy) return;
    const chosen = buildProfile();
    setProfile(chosen);
    setStep("generating");
    setError(null);
    setFailedAction(null);
    try {
      const catalog = exerciseLibrary.map((e) => e.name);
      const out = await callCoach<{ plan: AiPlan }>("generate", { profile: chosen, messages, history: await history(), catalog, today });
      const mapped = mapPlanToCatalog(out.plan, buildCatalogIndex(catalog, exerciseTranslations));
      const v = validateAiPlan(mapped, chosen.weekdays.length);
      if (!v.ok) throw new CoachError("AI-tränaren gav en plan som inte gick att använda. Försök igen.");
      setPlan(v.value);
      setStep("preview");
    } catch (e) {
      setError(e instanceof CoachError ? e.message : friendlyError(e, "Kunde inte bygga planen. Försök igen."));
      setFailedAction("generate");
      setStep("chat");
    }
  };

  const approve = async () => {
    if (!plan || !profile) return;
    setStep("saving");
    try {
      await saveApprovedPlan(userId, profile, plan, today);
      try { sessionStorage.removeItem(draftKey(userId)); } catch { /* ignore */ }
      toast.success("Din AI-plan är sparad!", { description: "Passen ligger nu i kalendern på dina valda dagar." });
      onDone();
    } catch (e) {
      toast.error("Kunde inte spara planen", { description: friendlyError(e, "Försök igen.") });
      setStep("preview");
    }
  };

  const header = (
    <button onClick={onBack} className="flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground transition-colors">
      <ArrowLeft className="w-4 h-4" /> Tillbaka
    </button>
  );

  if (access.loading) return <div className="py-16 text-center text-sm text-muted-foreground">Laddar…</div>;
  if (!access.isHonorary) return <div className="space-y-4 animate-fade-in">{header}<AiCoachLockedNotice /></div>;

  if (step === "generating" || step === "saving") {
    return (
      <div className="text-center py-16 space-y-4 animate-fade-in">
        <Bot className="w-10 h-10 text-primary mx-auto animate-pulse" />
        <p className="font-semibold">{step === "generating" ? "AI-tränaren bygger din plan…" : "Sparar planen…"}</p>
        <p className="text-sm text-muted-foreground">{step === "generating" ? "Det kan ta upp till en minut." : "Lägger in passen i kalendern"}</p>
      </div>
    );
  }

  if (step === "current" && active) {
    return (
      <div className="space-y-4 animate-fade-in">
        <button onClick={() => setStep("chat")} className="flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="w-4 h-4" /> Tillbaka</button>
        <div>
          <h2 className="text-xl font-black tracking-tight">{active.plan.title}</h2>
          <p className="text-sm text-muted-foreground mt-1">{active.plan.summary}</p>
        </div>
        <AiPlanPreview plan={active.plan} weekdays={active.weekdays} startDate={active.start_date} />
      </div>
    );
  }

  if (step === "preview" && plan && profile) {
    const start = planStartDate(today, profile.weekdays);
    return (
      <div className="space-y-4 animate-fade-in">
        <button onClick={() => setStep("chat")} className="flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="w-4 h-4" /> Tillbaka till chatten</button>
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-primary flex items-center gap-1"><Sparkles className="w-3.5 h-3.5" /> Förhandsvisning</p>
          <h2 className="text-xl font-black tracking-tight mt-1">{plan.title}</h2>
          <p className="text-sm text-muted-foreground mt-1">{plan.summary}</p>
          <p className="text-xs text-muted-foreground mt-2">
            {plan.weeks.length} veckor · {profile.weekdays.join(", ")} · start {start}
          </p>
        </div>
        <AiPlanPreview plan={plan} weekdays={profile.weekdays} startDate={start} />
        <p className="text-xs text-muted-foreground">
          När du godkänner ersätts ditt nuvarande schema{active ? " och din tidigare AI-plan" : ""} (genomförda pass finns kvar i historiken). Planen justeras automatiskt varje vecka efter det du loggar.
        </p>
        <div className="flex gap-2">
          <Button variant="secondary" className="flex-1" onClick={generate}><RotateCcw className="w-4 h-4 mr-1" /> Gör om</Button>
          <Button className="flex-1" onClick={approve}>Godkänn och spara</Button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-3 animate-fade-in">
      <div className="flex items-center justify-between">
        {header}
        <button onClick={restart} className="text-xs text-muted-foreground hover:text-foreground flex items-center gap-1"><RotateCcw className="w-3.5 h-3.5" /> Börja om</button>
      </div>
      <div>
        <h2 className="text-xl font-black tracking-tight flex items-center gap-2"><Bot className="w-5 h-5 text-primary" /> AI-tränaren</h2>
        <p className="text-sm text-muted-foreground">Svara på frågorna så bygger jag en plan mot ditt mål.</p>
      </div>
      {active && (
        <button onClick={() => setStep("current")} className="w-full text-left rounded-lg border border-primary/40 bg-primary/5 p-3 text-sm">
          <span className="font-semibold flex items-center gap-1.5"><Dumbbell className="w-4 h-4" /> Visa din nuvarande AI-plan</span>
          <span className="block text-xs text-muted-foreground mt-0.5">{active.plan.title} – en ny plan ersätter den.</span>
        </button>
      )}

      <div ref={scrollRef} className="max-h-[50dvh] overflow-y-auto space-y-2 rounded-xl border border-border bg-card/50 p-3" aria-live="polite">
        {messages.map((m, i) => (
          <div key={i} className={`flex ${m.role === "user" ? "justify-end" : "justify-start"}`}>
            <div className={`max-w-[85%] rounded-2xl px-3 py-2 text-sm whitespace-pre-line ${m.role === "user" ? "bg-primary text-primary-foreground" : "bg-secondary text-secondary-foreground"}`}>
              {m.content}
            </div>
          </div>
        ))}
        {busy && <div className="text-xs text-muted-foreground animate-pulse">AI-tränaren skriver…</div>}
        {!messages.length && !busy && !error && <div className="text-xs text-muted-foreground">Startar samtalet…</div>}
      </div>

      {error && (
        <div className="rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm">
          <p>{error}</p>
          <button
            className="mt-1 text-xs font-semibold underline"
            disabled={busy}
            onClick={() => (failedAction === "generate" ? void generate() : void ask(messages))}
          >
            Försök igen
          </button>
        </div>
      )}

      {canBuild ? (
        <div className="rounded-xl border border-primary/40 bg-primary/5 p-3 space-y-2" data-testid="ai-coach-build" ref={buildRef}>
          {profile ? (
            <>
              <p className="text-sm font-bold">Så här har jag uppfattat dig</p>
              <ul className="text-xs text-muted-foreground space-y-0.5">
                <li>Mål: {GOAL_LABEL[profile.goal_category]} – {profile.goal_text}</li>
                <li>Träning: {TYPE_LABEL[profile.training_type]} · {profile.session_minutes} min/pass</li>
                <li>Dagar: {profile.weekdays.join(", ")}</li>
                <li>Utrustning: {profile.equipment || "–"}</li>
                <li>Skador/begränsningar: {profile.injuries || "inga"}</li>
                {profile.race_date && <li>Lopp: {profile.race_distance || ""} {profile.race_date}</li>}
              </ul>
            </>
          ) : (
            <p className="text-sm">Vill du bygga planen redan nu? Jag använder det du har berättat och fyller i resten med rimliga standardval. Du ser planen innan något sparas.</p>
          )}
          {assumed.length > 0 && profile && (
            <p className="text-[11px] text-muted-foreground">Standardval används för: {assumed.join(", ")}.</p>
          )}
          <Button className="w-full" onClick={generate} disabled={busy}><Sparkles className="w-4 h-4 mr-1" /> Bygg min plan</Button>
          <p className="text-[11px] text-muted-foreground text-center">Vill du ändra eller lägga till något? Skriv det nedan.</p>
        </div>
      ) : null}
      {!profile && quick.length > 0 && !busy ? (
        <div className="flex flex-wrap gap-1.5">
          {quick.map((q) => (
            <button key={q} onClick={() => send(q)} className="text-xs px-3 py-1.5 rounded-full border border-border bg-card hover:border-primary/50">{q}</button>
          ))}
        </div>
      ) : null}

      <form
        className="flex items-end gap-2"
        onSubmit={(e) => { e.preventDefault(); send(input); }}
      >
        <Textarea
          value={input}
          onChange={(e) => setInput(e.target.value.slice(0, 1500))}
          onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(input); } }}
          placeholder="Skriv ditt svar…"
          rows={2}
          className="flex-1 resize-none"
          disabled={busy}
          aria-label="Ditt svar till AI-tränaren"
        />
        <Button type="submit" size="icon" disabled={busy || !input.trim()} aria-label="Skicka"><Send className="w-4 h-4" /></Button>
      </form>
      <p className="text-[11px] text-muted-foreground">AI-tränaren ger bara träningsråd, inga kostråd. Lyssna alltid på kroppen.</p>
    </div>
  );
};

export default AiCoachPlanner;
