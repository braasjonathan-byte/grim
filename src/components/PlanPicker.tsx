import { useState, useEffect } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Dumbbell, Sparkles, Wrench, ChevronRight, ArrowLeft, CalendarIcon, Trophy, Search, X, CalendarDays, Info, Waves } from "lucide-react";
import { planTemplates, templateMeta, liftLabels, planCategoryLabels, padWeeksTo7Days, reorderDaysToPreferred, ALL_DAYS, type TemplatePlan, type FitnessProfile, type PlanCategory } from "@/data/planTemplates";
import SchemaBuilder from "@/components/SchemaBuilder";
import TriathlonWizard from "@/components/TriathlonWizard";
import FitnessProfileForm from "@/components/FitnessProfileForm";
import { FieldError } from "@/components/ConfirmValueDialog";
import { parseDecimal, validateNumber } from "@/lib/inputValidation";
import { Calendar } from "@/components/ui/calendar";
import { format, addDays } from "date-fns";
import { sv } from "date-fns/locale";
import { toNoonUtcIso, toLocalDateKey } from "@/lib/dateUtils";
import { replacePlanRows } from "@/lib/planRows";
import { toast } from "sonner";
import { friendlyError } from "@/lib/friendlyError";
import { useAccessLevel } from "@/hooks/useAccessLevel";
import AiCoachPlanner from "@/components/aiCoach/AiCoachPlanner";
import { Bot, Lock } from "lucide-react";


interface PlanPickerProps {
  userId: string;
  onDone: () => void;
  onBack?: () => void;
}

type Step = "select" | "profile" | "flexible" | "1rm" | "preferred-days" | "start-date" | "confirm-archive" | "loading" | "builder" | "triathlon" | "ai-coach";


/** Conservative starting weights for users who don\'t know their 1RM yet: empty bar + light plates. */
const SAFE_START_RM: Record<string, string> = {
  "knäböj": "40",
  "bänk": "20",
  "marklyft": "50",
  "press": "15",
};

const defaultProfile: FitnessProfile = {
  max_distance_km: null,
  time_10km_min: null,
  experience_level: null,
  training_days_per_week: null,
};

const PlanPicker = ({ userId, onDone, onBack }: PlanPickerProps) => {
  const [step, setStep] = useState<Step>("select");
  const access = useAccessLevel();
  const [selected, setSelected] = useState<number | null>(null);
  const [rms, setRms] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(false);
  const [fitnessProfile, setFitnessProfile] = useState<FitnessProfile>(defaultProfile);
  const [activeFilter, setActiveFilter] = useState<PlanCategory | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [startDate, setStartDate] = useState<Date>(new Date());
  const [pendingRmValues, setPendingRmValues] = useState<Record<string, number> | undefined>(undefined);
  const [pendingProfile, setPendingProfile] = useState<FitnessProfile | undefined>(undefined);
  const [eventName, setEventName] = useState("");
  const [eventDate, setEventDate] = useState<Date | undefined>(undefined);
  const [preferredDays, setPreferredDays] = useState<string[]>([]);
  const [flexSessions, setFlexSessions] = useState(3);
  const [flexWeeks, setFlexWeeks] = useState(8);
  const [skipEvent, setSkipEvent] = useState(false);
  const [hasActivePlan, setHasActivePlan] = useState(false);
  const [isNewUser, setIsNewUser] = useState(false);
  const [beginnerFilterOn, setBeginnerFilterOn] = useState(false);
  const [homeFilterOn, setHomeFilterOn] = useState(false);
  const [daysFilter, setDaysFilter] = useState<number | null>(null);
  const [pendingApply, setPendingApply] = useState<{ template: TemplatePlan; rmValues?: Record<string, number>; profile?: FitnessProfile } | null>(null);

  useEffect(() => {
    (async () => {
      const [{ count: activeCount }, { count: ndCount }, { data: profileRow }] = await Promise.all([
        supabase.from("workout_plans").select("id", { count: "exact", head: true }).eq("user_id", userId).gt("week", 0),
        supabase.from("archived_plans").select("id", { count: "exact", head: true }).eq("user_id", userId),
        supabase.from("profiles").select("experience_level").eq("user_id", userId).maybeSingle(),
      ]);
      setHasActivePlan((activeCount || 0) > 0);
      const experience = (profileRow as any)?.experience_level;
      setIsNewUser((activeCount || 0) === 0 && (ndCount || 0) === 0 && !experience);
    })();
  }, [userId]);


  const categories = Array.from(new Set(planTemplates.map(t => t.category)));
  const normalizedQuery = searchQuery.trim().toLowerCase();
  const filteredTemplates = planTemplates
    .filter(t => {
      if (beginnerFilterOn && !t.isBeginnerFriendly) return false;
      const meta = templateMeta(t);
      if (homeFilterOn && meta.equipment === "gym") return false;
      if (daysFilter != null && meta.daysPerWeek !== daysFilter) return false;
      if (activeFilter && t.category !== activeFilter) return false;
      if (normalizedQuery && !t.name.toLowerCase().includes(normalizedQuery)) return false;
      return true;
    })
    .sort((a, b) => {
      if (!isNewUser) return 0;
      return (b.isBeginnerFriendly ? 1 : 0) - (a.isBeginnerFriendly ? 1 : 0);
    });

  const selectedTemplate = selected !== null && selected >= 0 ? planTemplates[selected] : null;
  const needs1RM = selectedTemplate && selectedTemplate.requiredLifts.length > 0;

  // Determine if selected plan needs running profile data (only actual running plans)
  const needsRunningProfile = selectedTemplate && selectedTemplate.category !== "cykling" && (
    selectedTemplate.name.toLowerCase().includes("löp") ||
    selectedTemplate.name.toLowerCase().includes("löpning") ||
    selectedTemplate.description.toLowerCase().includes("löppass") ||
    selectedTemplate.description.toLowerCase().includes("löpnivå")
  );

  // Determine if selected plan needs cycling profile data (FTP / puls / snitthastighet)
  const needsCyclingProfile = selectedTemplate && selectedTemplate.category === "cykling" && !!selectedTemplate.generateFromProfile;

  // Determine if selected plan is strength-only (no running fields, no training days selector)
  const isStrengthOnly = selectedTemplate && (
    selectedTemplate.name.toLowerCase().includes("styrke") ||
    selectedTemplate.name.toLowerCase().includes("styrka")
  ) && !needsRunningProfile;

  // Determine if selected plan is bodyweight/home workout
  const isBodyweightOnly = selectedTemplate && selectedTemplate.category === "kroppsvikt";

  // Determine if selected plan needs any profile data (experience level etc.)
  const needsProfile = selectedTemplate && (
    selectedTemplate.generateFromProfile !== undefined
  );

  const handleSelect = (index: number) => {
    if (index === -1) {
      setStep("builder");
      return;
    }
    if (index === -2) {
      setStep("triathlon");
      return;
    }
    const template = planTemplates[index];
    if (!template) return;
    setSelected(index);
    setSkipEvent(false);

    const templateNeedsProfile = template.generateFromProfile !== undefined;
    const templateNeeds1RM = template.requiredLifts.length > 0;

    if (templateNeedsProfile) {
      setStep("profile");
    } else if (templateNeeds1RM) {
      const initial: Record<string, string> = {};
      for (const lift of template.requiredLifts) {
        initial[lift] = rms[lift] || "";
      }
      setRms(initial);
      setStep("1rm");
    } else {
      setPendingRmValues(undefined);
      setPendingProfile(undefined);
      setStep("preferred-days");
    }

  };

  const handleProfileDone = (profile: FitnessProfile) => {
    setFitnessProfile(profile);
    if (needs1RM) {
      const initial: Record<string, string> = {};
      for (const lift of selectedTemplate!.requiredLifts) {
        initial[lift] = rms[lift] || "";
      }
      setRms(initial);
      setPendingProfile(profile);
      setStep("1rm");
    } else {
      setPendingRmValues(undefined);
      setPendingProfile(profile);
      setStep(selectedTemplate?.isFlexible ? "flexible" : "preferred-days");
    }

  };

  const rmErrors: Record<string, string | null> = {};
  for (const l of selectedTemplate?.requiredLifts || []) {
    rmErrors[l] = (rms[l] || "").trim() ? validateNumber(rms[l], "oneRm").error : null;
  }
  const rmInvalid = Object.values(rmErrors).some(Boolean);
  const allRmsFilled = selectedTemplate
    ? selectedTemplate.requiredLifts.every((l) => (rms[l] || "").trim() !== "")
    : false;

  const applyTemplate = async (template: TemplatePlan, rmValues?: Record<string, number>, profileOverride?: FitnessProfile) => {
    setLoading(true);
    setStep("loading");

    const profile = profileOverride || fitnessProfile;

    let days = template.days;
    if (template.isFlexible && template.generateFlexible) {
      days = template.generateFlexible(profile, { sessionsPerWeek: flexSessions, weeks: flexWeeks });
    } else if (template.generateFromProfile) {
      days = template.generateFromProfile(profile);
    } else if (template.generateDays && rmValues) {
      days = template.generateDays(rmValues, profile);
    }

    if (!days) {
      setLoading(false);
      onDone();
      return;
    }

    // Week 1 starts on the chosen start date: days before it are never created,
    // so what the plan shows before a reload is exactly what is stored.
    const startIdx = (startDate.getDay() + 6) % 7; // Mon = 0
    const paddedDays = reorderDaysToPreferred(padWeeksTo7Days(days), preferredDays)
      .filter((d) => d.week !== 1 || ALL_DAYS.indexOf(String(d.day).replace(/_[a-z0-9]+$/i, "") as any) < 0 || ALL_DAYS.indexOf(String(d.day).replace(/_[a-z0-9]+$/i, "") as any) >= startIdx);

    const startCreatedAt = toNoonUtcIso(startDate);
    const rows = paddedDays.map((d) => ({
      user_id: userId,
      week: d.week,
      day: d.day,
      session_name: d.session_name,
      details: d.details,
      tempo: d.tempo,
      created_at: startCreatedAt,
    }));

    try {
      await replacePlanRows(userId, rows);
      // En mall ersätter också en aktiv AI-plan, så att veckojusteringen inte fortsätter på en gammal plan.
      await (supabase as any).from("ai_training_plans").update({ status: "replaced" }).eq("user_id", userId).eq("status", "active");
    } catch (e: any) {
      setLoading(false);
      toast.error("Kunde inte spara planen", { description: friendlyError(e, "Försök igen.") });
      return;
    }

    // Clear events that were auto-created for a previous plan (e.g. a competition
    // tied to a program the user is now switching away from), so they don't
    // linger as a stale countdown once the new plan starts.
    await supabase.from("event_countdowns").delete().eq("user_id", userId).eq("linked_plan", true);


    // Save plan_start_date and mark as calibrated
    const startDateStr = toLocalDateKey(startDate);
    await supabase.from("profiles").update({ plan_start_calibrated: true, plan_start_date: startDateStr } as any).eq("user_id", userId);

    // Auto-create event countdown for event-prep plans (skipped if the user opted out)
    if (template.isEventPrep && eventDate && eventName.trim()) {
      const evDateStr = toLocalDateKey(eventDate);
      await supabase.from("event_countdowns").insert({
        user_id: userId,
        event_name: eventName.trim(),
        event_date: evDateStr,
        event_type: template.defaultEventType || "annat",
        linked_plan: true,
      });
    }

    setLoading(false);
    onDone();
  };

  const handleApplyWith1RM = () => {
    const rmValues: Record<string, number> = {};
    for (const lift of selectedTemplate!.requiredLifts) {
      rmValues[lift] = parseDecimal(rms[lift] || "0");
    }
    setPendingRmValues(rmValues);
    setStep("preferred-days");

  };

  // 1RM is optional: start with conservative, safe weights (empty bar + light plates)
  // instead of forcing the user to know or guess a number they don't have.
  const handleSkipRm = () => {
    if (!selectedTemplate) return;
    const safeRms: Record<string, string> = {};
    const rmValues: Record<string, number> = {};
    for (const lift of selectedTemplate.requiredLifts) {
      const safe = SAFE_START_RM[lift] || "20";
      safeRms[lift] = safe;
      rmValues[lift] = parseDecimal(safe);
    }
    setRms(safeRms);
    setPendingRmValues(rmValues);
    setStep("preferred-days");
  };

  const handleStartDateConfirm = () => {
    if (hasActivePlan) {
      setPendingApply({ template: selectedTemplate!, rmValues: pendingRmValues, profile: pendingProfile });
      setStep("confirm-archive");
    } else {
      applyTemplate(selectedTemplate!, pendingRmValues, pendingProfile);
    }
  };

  if (step === "ai-coach") {
    return <AiCoachPlanner userId={userId} onDone={onDone} onBack={() => setStep("select")} />;
  }

  if (step === "builder") {
    return <SchemaBuilder userId={userId} onDone={onDone} onBack={() => setStep("select")} />;
  }

  if (step === "triathlon") {
    return (
      <div className="space-y-4 animate-fade-in">
        <TriathlonWizard
          userId={userId}
          onCreated={onDone}
          onCancel={() => setStep("select")}
        />
      </div>
    );
  }


  if (step === "profile") {
    return (
      <FitnessProfileForm
        userId={userId}
        onDone={handleProfileDone}
        runningOnly={!!needsRunningProfile}
        strengthOnly={!!isStrengthOnly}
        bodyweightOnly={!!isBodyweightOnly}
        cyclingOnly={!!needsCyclingProfile}
      />
    );
  }

  if (step === "flexible") {
    return (
      <div className="space-y-6 animate-fade-in">
        <button
          onClick={() => setStep("profile")}
          className="flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground transition-colors"
        >
          <ArrowLeft className="w-4 h-4" /> Tillbaka
        </button>

        <div className="text-center space-y-2">
          <CalendarDays className="w-10 h-10 text-primary mx-auto" />
          <h2 className="text-xl font-black tracking-tight">Bygg din löpplan</h2>
          <p className="text-sm text-muted-foreground">
            Välj hur ofta du vill springa och hur länge planen ska pågå. Tempo och distanser anpassas efter din nivå.
          </p>
        </div>

        <div className="space-y-2">
          <label className="text-xs text-muted-foreground block">Löppass per vecka</label>
          <div className="grid grid-cols-5 gap-2">
            {[2, 3, 4, 5, 6].map((n) => (
              <button
                key={n}
                onClick={() => setFlexSessions(n)}
                className={`py-3 rounded-lg text-sm font-bold transition-all ${
                  flexSessions === n
                    ? "bg-primary text-primary-foreground ring-2 ring-primary ring-offset-2 ring-offset-background"
                    : "bg-secondary text-muted-foreground hover:bg-muted"
                }`}
              >
                {n}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-2">
          <label className="text-xs text-muted-foreground block">Antal veckor</label>
          <div className="grid grid-cols-5 gap-2">
            {[4, 6, 8, 10, 12, 14, 16, 18, 20].map((n) => (
              <button
                key={n}
                onClick={() => setFlexWeeks(n)}
                className={`py-3 rounded-lg text-sm font-bold transition-all ${
                  flexWeeks === n
                    ? "bg-primary text-primary-foreground ring-2 ring-primary ring-offset-2 ring-offset-background"
                    : "bg-secondary text-muted-foreground hover:bg-muted"
                }`}
              >
                {n}
              </button>
            ))}
          </div>
        </div>

        <div className="bg-secondary/50 border border-border rounded-lg p-3 flex gap-2">
          <Info className="w-4 h-4 text-primary flex-shrink-0 mt-0.5" />
          <p className="text-xs text-muted-foreground">
            {flexSessions} pass/vecka i {flexWeeks} veckor. Planen innehåller lugna pass, långpass{flexSessions >= 3 ? ", intervaller" : ""}{flexSessions >= 4 ? " och tröskelpass" : ""} med automatiska deload-veckor.
          </p>
        </div>

        <button
          onClick={() => setStep("preferred-days")}
          className="w-full py-3 bg-primary text-primary-foreground font-bold rounded-lg hover:opacity-90 transition-opacity"
        >
          Fortsätt
        </button>
      </div>
    );
  }

  if (step === "preferred-days") {
    const dayLabels: Record<string, string> = {
      "Mån": "Måndag", "Tis": "Tisdag", "Ons": "Onsdag", "Tors": "Torsdag",
      "Fre": "Fredag", "Lör": "Lördag", "Sön": "Söndag",
    };
    const toggleDay = (d: string) => {
      setPreferredDays(prev => prev.includes(d) ? prev.filter(x => x !== d) : [...prev, d]);
    };
    // Estimate workouts per week from the template's first week
    let workoutsPerWeek = 0;
    if (selectedTemplate) {
      const profile = pendingProfile || fitnessProfile;
      let probeDays = selectedTemplate.days;
      try {
        if (selectedTemplate.isFlexible && selectedTemplate.generateFlexible) probeDays = selectedTemplate.generateFlexible(profile, { sessionsPerWeek: flexSessions, weeks: flexWeeks });
        else if (selectedTemplate.generateFromProfile) probeDays = selectedTemplate.generateFromProfile(profile);
        else if (selectedTemplate.generateDays && pendingRmValues) probeDays = selectedTemplate.generateDays(pendingRmValues, profile);
      } catch { /* ignore */ }
      if (probeDays) {
        const firstWeek = probeDays.filter(d => d.week === (probeDays[0]?.week ?? 1));
        workoutsPerWeek = firstWeek.filter(d => d.session_name && !d.session_name.toLowerCase().includes("vila")).length;
      }
    }
    const back = () => {
      if (selectedTemplate?.isFlexible) setStep("flexible");
      else if (needs1RM) setStep("1rm");
      else if (needsProfile) setStep("profile");
      else setStep("select");
    };
    // Once days are chosen, only those days get sessions (extra sessions beyond the
    // chosen day count are dropped), so the preview must reflect the actual outcome.
    const effectivePerWeek = preferredDays.length > 0 ? Math.min(workoutsPerWeek, preferredDays.length) : workoutsPerWeek;
    const enough = preferredDays.length === 0 || preferredDays.length >= workoutsPerWeek;
    return (
      <div className="space-y-6 animate-fade-in">
        <button
          onClick={back}
          className="flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground transition-colors"
        >
          <ArrowLeft className="w-4 h-4" /> Tillbaka
        </button>

        <div className="text-center space-y-2">
          <CalendarDays className="w-10 h-10 text-primary mx-auto" />
          <h2 className="text-xl font-black tracking-tight">När vill du helst träna?</h2>
          <p className="text-sm text-muted-foreground">
            Välj dina föredragna veckodagar. Passen fördelas på dessa dagar.
          </p>
          {effectivePerWeek > 0 && (
            <p className="text-xs text-muted-foreground">
              Planen innehåller cirka <span className="font-bold text-foreground">{effectivePerWeek} pass/vecka</span>
            </p>
          )}
        </div>

        <div className="grid grid-cols-2 gap-2">
          {ALL_DAYS.map((d) => {
            const active = preferredDays.includes(d);
            return (
              <button
                key={d}
                onClick={() => toggleDay(d)}
                className={`p-3 rounded-lg border text-sm font-semibold transition-all ${
                  active
                    ? "border-primary bg-primary/10 text-primary ring-2 ring-primary ring-offset-2 ring-offset-background"
                    : "border-border bg-card text-foreground hover:border-primary/50"
                }`}
              >
                {dayLabels[d]}
              </button>
            );
          })}
        </div>

        {!enough && (
          <div className="bg-destructive/10 border border-destructive/40 rounded-lg p-3 text-center">
            <p className="text-xs text-destructive">
              Du har valt {preferredDays.length} dag{preferredDays.length === 1 ? "" : "ar"} men planen är tänkt för {workoutsPerWeek} pass/vecka. De pass som inte får plats på dina valda dagar tas bort.
            </p>
          </div>
        )}

        <div className="bg-secondary/50 border border-border rounded-lg p-3 flex gap-2">
          <Info className="w-4 h-4 text-primary flex-shrink-0 mt-0.5" />
          <p className="text-xs text-muted-foreground">
            Hoppa över för standardfördelning. Du kan <span className="font-semibold text-foreground">alltid flytta enskilda pass senare inne i träningsvyn</span> genom att trycka på veckodagen ovanför ett pass.
          </p>
        </div>

        <div className="flex gap-2">
          <button
            onClick={() => { setPreferredDays([]); setStep("start-date"); }}
            className="flex-1 py-3 bg-secondary text-secondary-foreground font-bold rounded-lg hover:opacity-90 transition-opacity"
          >
            Hoppa över
          </button>
          <button
            onClick={() => setStep("start-date")}
            className="flex-1 py-3 bg-primary text-primary-foreground font-bold rounded-lg hover:opacity-90 transition-opacity"
          >
            Fortsätt
          </button>
        </div>
      </div>
    );
  }

  if (step === "start-date") {
    const isEvent = selectedTemplate?.isEventPrep && !skipEvent;


    // For event-prep plans, calculate start date from event date
    const computedStartDate = isEvent && eventDate
      ? addDays(eventDate, -(selectedTemplate!.weeks * 7))
      : startDate;

    const canConfirm = isEvent
      ? !!(eventDate && eventName.trim())
      : true;

    return (
      <div className="space-y-6 animate-fade-in">
        <button
          onClick={() => setStep("select")}
          className="flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground transition-colors"
        >
          <ArrowLeft className="w-4 h-4" /> Tillbaka
        </button>

        <div className="bg-card border border-border rounded-lg p-4 space-y-1">
          <p className="font-semibold text-sm">{selectedTemplate?.name}</p>
          <p className="text-xs text-muted-foreground">{selectedTemplate?.isFlexible ? flexWeeks : selectedTemplate?.weeks} veckor</p>
        </div>

        {isEvent ? (
          <>
            <div className="text-center space-y-2">
              <Trophy className="w-10 h-10 text-primary mx-auto" />
              <h2 className="text-xl font-black tracking-tight">När är ditt event?</h2>
              <p className="text-sm text-muted-foreground">
                Planen räknas bakåt så att du är i toppform på eventdagen. Nedräkning skapas automatiskt.
              </p>
            </div>

            <div className="flex justify-center">
              <button
                onClick={() => { setSkipEvent(true); setEventDate(undefined); setEventName(""); setStartDate(new Date()); }}
                className="text-xs font-semibold text-muted-foreground hover:text-foreground underline transition-colors"
              >
                Hoppa över tävling
              </button>
            </div>

            <div className="space-y-3">
              <div className="space-y-1">
                <label className="text-xs text-muted-foreground block">Eventnamn</label>
                <input
                  type="text"
                  value={eventName}
                  onChange={(e) => setEventName(e.target.value)}
                  placeholder="t.ex. Stockholm Halvmaraton"
                  className="w-full bg-secondary text-secondary-foreground text-sm p-3 rounded-lg border-none outline-none focus:ring-2 focus:ring-primary placeholder:text-muted-foreground"
                />
              </div>
            </div>

            <div className="space-y-1">
              <label className="text-xs text-muted-foreground block">Eventdatum</label>
              <div className="flex justify-center">
                <Calendar
                  mode="single"
                  selected={eventDate}
                  onSelect={(d) => {
                    if (d) {
                      setEventDate(d);
                      setStartDate(addDays(d, -(selectedTemplate!.weeks * 7)));
                    }
                  }}
                  locale={sv}
                  disabled={(d) => {
                    const today = new Date();
                    today.setHours(0, 0, 0, 0);
                    return d < today;
                  }}
                  className="p-3 pointer-events-auto bg-card border border-border rounded-lg"
                />
              </div>
            </div>

            {eventDate && eventName.trim() && (
              <>
                <div className="bg-secondary/50 border border-border rounded-lg p-3 space-y-1 text-center">
                  <p className="text-sm font-medium">
                    🎯 Event: <span className="text-primary">{format(eventDate, "EEEE d MMMM yyyy", { locale: sv })}</span>
                  </p>
                  <p className="text-sm font-medium">
                    📅 Rekommenderat startdatum: <span className="text-primary">{format(computedStartDate, "EEEE d MMMM yyyy", { locale: sv })}</span>
                  </p>
                </div>

                <div className="space-y-2">
                  <label className="text-xs text-muted-foreground block text-center">
                    Vill du starta ett annat datum? Välj nedan (programmet förkortas/förlängs)
                  </label>
                  <div className="flex justify-center">
                    <Calendar
                      mode="single"
                      selected={startDate}
                      onSelect={(d) => d && setStartDate(d)}
                      locale={sv}
                      disabled={(d) => d >= eventDate}
                      className="p-3 pointer-events-auto bg-card border border-border rounded-lg"
                    />
                  </div>
                  {startDate.getTime() !== computedStartDate.getTime() && (
                    <div className="bg-accent/30 border border-accent rounded-lg p-2 text-center">
                      <p className="text-xs text-muted-foreground">
                        {(() => {
                          const diffDays = Math.round((eventDate.getTime() - startDate.getTime()) / (1000 * 60 * 60 * 24));
                          const diffWeeks = Math.round(diffDays / 7);
                          const origWeeks = selectedTemplate!.weeks;
                          if (diffWeeks > origWeeks) {
                            return `Programmet förlängs till ~${diffWeeks} veckor (normalt ${origWeeks})`;
                          } else if (diffWeeks < origWeeks) {
                            return `Programmet förkortas till ~${diffWeeks} veckor (normalt ${origWeeks})`;
                          }
                          return "";
                        })()}
                      </p>
                    </div>
                  )}
                </div>

                <div className="bg-secondary/50 border border-border rounded-lg p-3 text-center">
                  <p className="text-sm font-medium">
                    📅 Valt startdatum: <span className="text-primary">{format(startDate, "EEEE d MMMM yyyy", { locale: sv })}</span>
                  </p>
                </div>
              </>
            )}
          </>
        ) : (
          <>
            <div className="text-center space-y-2">
              <CalendarIcon className="w-10 h-10 text-primary mx-auto" />
              <h2 className="text-xl font-black tracking-tight">Välj startdatum</h2>
              <p className="text-sm text-muted-foreground">
                Välj vilket datum schemat ska börja från. Du kan starta mitt i en vecka.
              </p>
            </div>

            <div className="flex justify-center">
              <Calendar
                mode="single"
                selected={startDate}
                onSelect={(d) => d && setStartDate(d)}
                locale={sv}
                className="p-3 pointer-events-auto bg-card border border-border rounded-lg"
              />
            </div>

            <div className="bg-secondary/50 border border-border rounded-lg p-3 text-center">
              <p className="text-sm font-medium">
                Startdatum: <span className="text-primary">{format(startDate, "EEEE d MMMM yyyy", { locale: sv })}</span>
              </p>
            </div>
          </>
        )}

        <button
          onClick={() => {
            handleStartDateConfirm();
          }}
          disabled={loading || !canConfirm}
          className="w-full py-3 bg-primary text-primary-foreground font-bold rounded-lg disabled:opacity-40 hover:opacity-90 transition-opacity"
        >
          {isEvent ? "Starta schemat mot eventet" : "Starta schemat"}
        </button>
      </div>
    );
  }

  if (step === "confirm-archive") {
    return (
      <div className="space-y-6 animate-fade-in text-center py-10">
        <Dumbbell className="w-10 h-10 text-primary mx-auto" />
        <h2 className="text-xl font-black tracking-tight">Byta till {pendingApply?.template.name}?</h2>
        <p className="text-sm text-muted-foreground max-w-sm mx-auto">
          Dina nuvarande pass arkiveras under din profil (historik bevaras) och ersätts med {pendingApply?.template.name}.
        </p>
        <div className="flex gap-2 max-w-sm mx-auto">
          <button
            onClick={() => { setStep("start-date"); setPendingApply(null); }}
            className="flex-1 py-3 bg-secondary text-secondary-foreground font-bold rounded-lg hover:opacity-90 transition-opacity"
          >
            Avbryt
          </button>
          <button
            onClick={() => { if (pendingApply) applyTemplate(pendingApply.template, pendingApply.rmValues, pendingApply.profile); }}
            className="flex-1 py-3 bg-primary text-primary-foreground font-bold rounded-lg hover:opacity-90 transition-opacity"
          >
            Arkivera & starta
          </button>
        </div>
      </div>
    );
  }

  if (step === "loading") {
    return (
      <div className="text-center py-16 space-y-4 animate-fade-in">
        <Dumbbell className="w-10 h-10 text-primary mx-auto animate-pulse" />
        <p className="font-semibold">Skapar ditt schema...</p>
        <p className="text-sm text-muted-foreground">Beräknar vikter och bygger alla veckor</p>
      </div>
    );
  }

  if (step === "1rm") {
    return (
      <div className="space-y-6 animate-fade-in">
        <button
          onClick={() => setStep("select")}
          className="flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground transition-colors"
        >
          <ArrowLeft className="w-4 h-4" /> Tillbaka
        </button>

        <div className="text-center space-y-2">
          <Dumbbell className="w-10 h-10 text-primary mx-auto" />
          <h2 className="text-xl font-black tracking-tight">Ange din 1RM</h2>
          <p className="text-sm text-muted-foreground">
            Programmet beräknar alla vikter baserat på dina maxlyft
          </p>
          <p className="text-xs text-muted-foreground">1RM = det tyngsta du kan lyfta en gång</p>
        </div>

        <div className="bg-card border border-border rounded-lg p-4 space-y-1">
          <p className="font-semibold text-sm">{selectedTemplate?.name}</p>
          <p className="text-xs text-muted-foreground">{selectedTemplate?.isFlexible ? flexWeeks : selectedTemplate?.weeks} veckor</p>
        </div>

        <div className="space-y-3">
          {selectedTemplate?.requiredLifts.map((lift) => (
            <div key={lift} className="space-y-1">
              <label className="text-xs text-muted-foreground block">
                {liftLabels[lift] || lift} — 1RM (kg)
              </label>
              <input
                type="text"
                inputMode="decimal"
                aria-invalid={!!rmErrors[lift] || undefined}
                value={rms[lift] || ""}
                onChange={(e) => setRms((prev) => ({ ...prev, [lift]: e.target.value }))}
                placeholder="t.ex. 100"
                className="w-full bg-secondary text-secondary-foreground text-lg p-3 rounded-lg border-none outline-none focus:ring-2 focus:ring-primary placeholder:text-muted-foreground"
              />
              <FieldError error={rmErrors[lift]} />
            </div>
          ))}
        </div>

        <div className="bg-secondary/50 border border-border rounded-lg p-3">
          <p className="text-xs text-muted-foreground">
            💡 <strong>Tips:</strong> Osäker på din 1RM? Använd 1RM-kalkylatorn (sista fliken) för att uppskatta den baserat på en vikt och antal reps du klarar.
          </p>
        </div>

        <button
          onClick={handleApplyWith1RM}
          disabled={!allRmsFilled || rmInvalid || loading}
          className="w-full py-3 bg-primary text-primary-foreground font-bold rounded-lg disabled:opacity-40 hover:opacity-90 transition-opacity"
        >
          Skapa schema med beräknade vikter
        </button>

        <button
          onClick={handleSkipRm}
          disabled={loading}
          className="w-full py-2 text-sm font-semibold text-muted-foreground hover:text-foreground transition-colors"
        >
          Jag vet inte – starta lätt
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-6 animate-fade-in">
      {onBack && (
        <button
          onClick={onBack}
          className="flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground transition-colors"
        >
          <ArrowLeft className="w-4 h-4" /> Tillbaka
        </button>
      )}
      <div className="text-center space-y-2">
        <Dumbbell className="w-10 h-10 text-primary mx-auto" />
        <h2 className="text-2xl font-black tracking-tight">Välj träningsplan</h2>
        <p className="text-sm text-muted-foreground">
          Antal pass/vecka är rekommenderat — du väljer själv hur många dagar du vill träna i nästa steg
        </p>
      </div>

      {/* Search */}
      <div className="relative">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground pointer-events-none" />
        <input
          type="text"
          value={searchQuery}
          onChange={(e) => { setSearchQuery(e.target.value); setSelected(null); }}
          placeholder="Sök plan..."
          className="w-full pl-9 pr-9 py-2 text-sm bg-secondary border border-border focus:border-primary outline-none"
        />
        {searchQuery && (
          <button
            onClick={() => setSearchQuery("")}
            className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-muted-foreground hover:text-foreground"
            aria-label="Rensa sökning"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      <div className="flex flex-wrap gap-2">
        <button
          onClick={() => { setActiveFilter(null); setSelected(null); }}
          className={`px-3 py-1.5 rounded-full text-xs font-medium transition-all ${
            activeFilter === null
              ? "bg-primary text-primary-foreground"
              : "bg-secondary text-muted-foreground hover:text-foreground"
          }`}
        >
          Alla
        </button>
        <button
          onClick={() => { setBeginnerFilterOn((v) => !v); setSelected(null); }}
          className={`px-3 py-1.5 rounded-full text-xs font-medium transition-all ${
            beginnerFilterOn
              ? "bg-primary text-primary-foreground"
              : "bg-secondary text-muted-foreground hover:text-foreground"
          }`}
        >
          🔰 Nybörjare
        </button>
        <button
          onClick={() => { setHomeFilterOn((v) => !v); setSelected(null); }}
          className={`px-3 py-1.5 rounded-full text-xs font-medium transition-all ${homeFilterOn ? "bg-primary text-primary-foreground" : "bg-secondary text-muted-foreground hover:text-foreground"}`}
        >
          🏠 Hemma
        </button>
        {[2, 3, 4, 5, 6].map((n) => (
          <button
            key={`d${n}`}
            onClick={() => { setDaysFilter((v) => (v === n ? null : n)); setSelected(null); }}
            className={`px-3 py-1.5 rounded-full text-xs font-medium transition-all ${daysFilter === n ? "bg-primary text-primary-foreground" : "bg-secondary text-muted-foreground hover:text-foreground"}`}
          >
            {n} d/v
          </button>
        ))}
        {categories.map((cat) => (
          <button
            key={cat}
            onClick={() => { setActiveFilter(cat); setSelected(null); }}
            className={`px-3 py-1.5 rounded-full text-xs font-medium transition-all ${
              activeFilter === cat
                ? "bg-primary text-primary-foreground"
                : "bg-secondary text-muted-foreground hover:text-foreground"
            }`}
          >
            {planCategoryLabels[cat]}
          </button>
        ))}
      </div>

      <div className="space-y-3">
        {filteredTemplates.length === 0 && (
          <div className="text-center text-xs text-muted-foreground py-6 border border-dashed border-border">
            Inga planer matchar "{searchQuery}"
          </div>
        )}
        {filteredTemplates.map((template) => {
          const realIdx = planTemplates.indexOf(template);
          return (
            <button
              key={realIdx}
              onClick={() => handleSelect(realIdx)}
              disabled={loading}
              className={`w-full text-left p-4 rounded-lg border transition-all ${
                selected === realIdx
                  ? "border-primary bg-primary/10 ring-2 ring-primary ring-offset-2 ring-offset-background"
                  : "border-border bg-card hover:border-primary/50"
              }`}
            >
              <div className="flex items-start gap-3">
                <div className="flex-1">
                  <h3 className="font-bold text-sm">{template.name}</h3>
                  {(() => {
                    const m = templateMeta(template);
                    const chips = [
                      m.daysPerWeek ? `${m.daysPerWeek} d/v` : null,
                      `${template.weeks} v`,
                      m.level !== "alla" ? m.level : null,
                      m.equipment === "hantlar" ? "hantlar" : m.equipment === "kroppsvikt" ? "kroppsvikt" : null,
                    ].filter(Boolean) as string[];
                    return (
                      <div className="flex flex-wrap gap-1 mt-1">
                        {chips.map((c) => <span key={c} className="text-[10px] px-1.5 py-0.5 rounded bg-secondary text-muted-foreground">{c}</span>)}
                      </div>
                    );
                  })()}
                  <p className="text-xs text-muted-foreground mt-1">
                    {template.description.replace(/(\d+)\s*pass\/vecka/g, "rek. $1 pass/vecka").replace(/(\d+–\d+)\s*pass\/vecka/g, "rek. $1 pass/vecka")}
                  </p>
                  {template.requiredLifts.length > 0 && (
                    <p className="text-xs text-primary mt-1.5 font-medium">
                      📊 Beräknar vikter från din 1RM
                    </p>
                  )}
                  {template.generateFromProfile && (
                    <p className="text-xs text-primary mt-1.5 font-medium">
                      ✨ Anpassas efter dina förutsättningar
                    </p>
                  )}
                  {template.isEventPrep && (
                    <p className="text-xs text-primary mt-1.5 font-medium">
                      🎯 Anpassas till ditt eventdatum
                    </p>
                  )}
                </div>
                <ChevronRight className="w-4 h-4 text-muted-foreground mt-1 flex-shrink-0" />
              </div>
            </button>
          );
        })}

        <button
          onClick={() => {
            if (access.isHonorary) setStep("ai-coach");
            else toast.info("AI-tränaren är för hedersmedlemmar", { description: "Bli hedersmedlem för att få en personlig AI-plan som justeras varje vecka." });
          }}
          disabled={loading || access.loading}
          aria-disabled={!access.isHonorary}
          className={`w-full text-left p-4 rounded-lg border transition-all ${access.isHonorary ? "border-primary/50 bg-primary/5 hover:border-primary" : "border-border bg-card opacity-80"}`}
        >
          <div className="flex items-start gap-3">
            <Bot className={`w-5 h-5 mt-0.5 flex-shrink-0 ${access.isHonorary ? "text-primary" : "text-muted-foreground"}`} />
            <div className="flex-1">
              <h3 className="font-bold text-sm flex items-center gap-1.5">
                🤖 AI-tränaren
                {!access.isHonorary && !access.loading && <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-1.5 py-0.5 rounded bg-secondary text-muted-foreground"><Lock className="w-3 h-3" />Hedersmedlem</span>}
              </h3>
              <p className="text-xs text-muted-foreground mt-1">
                {access.isHonorary
                  ? "Berätta om ditt mål i en chatt – AI:n ställer följdfrågorna, bygger en plan efter din historik och justerar den varje vecka."
                  : "Låst: en personlig AI-plan som justeras varje vecka är en förmån för hedersmedlemmar."}
              </p>
            </div>
            {access.isHonorary ? <ChevronRight className="w-4 h-4 text-muted-foreground mt-1 flex-shrink-0" /> : <Lock className="w-4 h-4 text-muted-foreground mt-1 flex-shrink-0" />}
          </div>
        </button>

        <button
          onClick={() => handleSelect(-2)}
          disabled={loading}
          className={`w-full text-left p-4 rounded-lg border transition-all ${
            selected === -2
              ? "border-primary bg-primary/10 ring-2 ring-primary ring-offset-2 ring-offset-background"
              : "border-border bg-card hover:border-primary/50"
          }`}
        >
          <div className="flex items-start gap-3">
            <Waves className={`w-5 h-5 mt-0.5 flex-shrink-0 ${selected === -2 ? "text-primary" : "text-muted-foreground"}`} />
            <div className="flex-1">
              <h3 className="font-bold text-sm">🏊 Triathlonplan</h3>
              <p className="text-xs text-muted-foreground mt-1">
                Anpassad plan för sim, cykel och löpning med erfarenhetsnivå, cykeltyp och styrkepass.
              </p>
            </div>
            <ChevronRight className="w-4 h-4 text-muted-foreground mt-1 flex-shrink-0" />
          </div>
        </button>

        <button
          onClick={() => handleSelect(-1)}
          disabled={loading}
          className={`w-full text-left p-4 rounded-lg border transition-all ${
            selected === -1
              ? "border-primary bg-primary/10 ring-2 ring-primary ring-offset-2 ring-offset-background"
              : "border-border bg-card hover:border-primary/50"
          }`}
        >
          <div className="flex items-start gap-3">
            <Wrench className={`w-5 h-5 mt-0.5 flex-shrink-0 ${selected === -1 ? "text-primary" : "text-muted-foreground"}`} />
            <div className="flex-1">
              <h3 className="font-bold text-sm">🛠️ Bygg eget schema</h3>
              <p className="text-xs text-muted-foreground mt-1">
                Starta tomt och lägg till dina egna pass, övningar och veckor.
              </p>
            </div>
            <ChevronRight className="w-4 h-4 text-muted-foreground mt-1 flex-shrink-0" />
          </div>
        </button>
      </div>

    </div>
  );
};

export default PlanPicker;
