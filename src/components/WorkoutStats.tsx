import StrengthSection from "@/components/StrengthSection";
import TrainingInsights from "@/components/TrainingInsights";
import { Button } from "@/components/ui/button";
import { formatTons, getWeightComparison } from "@/lib/weightComparisons";
import { sessionVolumeKg } from "@/lib/checkedSets";
import { WORKOUTS_CHANGED_EVENT } from "@/lib/workoutHistory";
import NutritionTrendCard from "./NutritionTrendCard";
import { useStatsSettings, STATS_SECTIONS, autoShowBodyWeight } from "@/lib/statsSettings";
import CalorieIntakeChart from "@/components/CalorieIntakeChart";
import { parseNum, isPlausibleSet } from "@/lib/inputValidation";
import { StatsSkeleton } from "@/components/LoadingSkeletons";
import { useState, useEffect, useMemo, useCallback } from "react";
import { supabase } from "@/integrations/supabase/client";
import { BarChart3, CheckCircle, Flame, Footprints, Weight, Star, Swords, ChevronLeft, ChevronRight, Sparkles, SlidersHorizontal, RefreshCw } from "lucide-react";
import PeriodRecapView from "@/components/PeriodRecapView";
import BodyWeightChart from "@/components/BodyWeightChart";
import ProgressPhotos from "@/components/ProgressPhotos";
import WeightProgressionChart from "@/components/WeightProgressionChart";
import PersonalRecords from "@/components/PersonalRecords";
import EmptyState from "@/components/EmptyState";
import TrainingCalendar from "@/components/TrainingCalendar";
import Leaderboard from "@/components/Leaderboard";
import UntrainedMuscles from "@/components/UntrainedMuscles";
import MuscleMap from "@/components/MuscleMap";
import AchievementsPanel from "@/components/AchievementsPanel";
import AchievementsView from "@/components/AchievementsView";
import MuscleBalanceWarning from "@/components/MuscleBalanceWarning";
import { getWorkoutDistanceKm, getWorkoutDistanceByCategory } from "@/lib/workoutDistance";
import { stripSetRepSuffix } from "@/lib/exerciseNormalization";
import { hasCompletionEvidence, isCompletedWorkout } from "@/lib/completionCounting";
import { useCardioVisibility, getCardioCategory, CARDIO_CATEGORIES, type CardioCategory } from "@/lib/cardioVisibility";

import { calculateAchievementMetrics, unlockEarnedAchievements } from "@/lib/achievements";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { ScrollArea } from "@/components/ui/scroll-area";


interface WorkoutStatsProps {
  userId: string;
}

interface CompletionRecord {
  week: number;
  day: string;
  done: boolean;
  skipped: boolean;
  updated_at: string;
  logged_distance_km: number | null;
  logged_tempo: string | null;
  logged_pulse: number | null;
  logged_weights: any;
  archived_plan_start_date?: string | null;
  plan_details?: string | null;
}

type View = "week" | "month" | "year";

const isAssistedBodyweightExercise = (name: string) => /assisterad|assisted/i.test(name) && /pull\s*-?\s*ups?|pullups?|chins?|dips/i.test(name);

const motivationalQuotes: { text: string; author?: string }[] = [
{ text: "Framgång kommer till den som aldrig ger upp 💪" },
{ text: "En dag i taget – du blir starkare varje pass 🔥" },
{ text: "Det enda dåliga passet är det som inte blev av 🏋️" },
{ text: "Du tävlar bara mot dig själv – och du vinner 🥇" },
{ text: "Disciplin slår motivation varje dag 💯" },
{ text: "Svett idag, stolthet imorgon 🌟" },
{ text: "Små steg varje dag leder till stora resultat 📈" },
{ text: "Din kropp klarar mer än du tror 🚀" },
{ text: "Ge inte upp – du är närmare än du tror ⭐" },
{ text: "Varje rep räknas – fortsätt kämpa 🏆" },
{ text: "Styrka byggs inte på komfort utan på motstånd 💎" },
{ text: "Du skapar den bästa versionen av dig själv 🌱" },
{ text: "Det handlar inte om perfektion – det handlar om framsteg ✨" },
{ text: "Idag är en bra dag att bli bättre 🎯" },
{ text: "Konsistens är nyckeln till allt 🔑" },
{ text: "Res dig upp, visa upp, ge allt 🙌" },
{ text: "Smärtan du känner idag är styrkan du får imorgon 🦾" },
{ text: "Tro på processen – resultaten kommer 🌊" },
{ text: "Du ångrar aldrig ett genomfört pass 😤" },
{ text: "Champions tränar även när de inte känner för det 👑" },
{ text: "En timme träning är 4% av din dag – inga ursäkter 🕐" },
{ text: "Ditt framtida jag kommer tacka dig 🙏" },
{ text: "Starkare än igår, svagare än imorgon 📊" },
{ text: "Hårt arbete lönar sig alltid i längden 🏅" },
{ text: "Fokusera på framsteg, inte perfektion 🎖️" },
{ text: "Du har kommit för långt för att ge upp nu 🛤️" },
{ text: "Varje dag är en ny chans att bli bättre 🌅" },
{ text: "Gör det svåra tills det svåra blir lätt 💫" },
{ text: "Du är starkare än dina ursäkter 🧠" },
{ text: "Sista repet är det som räknas mest 🔥" },
{ text: "Träna som ett djur, återhämta som en proffs 🐺" },
// Kända idrottare
{ text: "Jag hatade varje minut av träningen, men jag sa till mig själv: ge inte upp. Lida nu och lev resten av livet som en mästare.", author: "Muhammad Ali" },
{ text: "Räkna inte dagarna – gör dagarna värda något.", author: "Muhammad Ali" },
{ text: "Mästare skapas inte på gym. De skapas av något djupt inuti – en önskan, en dröm, en vision.", author: "Muhammad Ali" },
{ text: "Viljan måste vara starkare än skickligheten.", author: "Muhammad Ali" },
{ text: "Det är inte att ramla som är fel – det är att ligga kvar.", author: "Muhammad Ali" },
{ text: "Om mitt sinne kan fatta det och mitt hjärta kan tro det – då kan jag uppnå det.", author: "Muhammad Ali" },
{ text: "Jag har misslyckats om och om igen i mitt liv. Det är därför jag lyckas.", author: "Michael Jordan" },
{ text: "Jag kan acceptera att misslyckas – alla misslyckas med något. Men jag kan inte acceptera att inte försöka.", author: "Michael Jordan" },
{ text: "Gränser, precis som rädslor, är ofta bara en illusion.", author: "Michael Jordan" },
{ text: "Hjärtat är det som skiljer de bra från de största.", author: "Michael Jordan" },
{ text: "Vissa vill att det ska hända, vissa önskar att det skulle hända – andra får det att hända.", author: "Michael Jordan" },
{ text: "Jag har alltid trott att om du lägger ner arbetet kommer resultaten.", author: "Michael Jordan" },
{ text: "\"Du missar 100 % av skotten du inte tar. – Wayne Gretzky\"", author: "Michael Scott" },
{ text: "En mästare definieras inte av sina segrar, utan av hur den reser sig efter fall.", author: "Serena Williams" },
{ text: "Mästare fortsätter spela tills de får det rätt.", author: "Billie Jean King" },
{ text: "Jag bygger en eld, och varje dag jag tränar lägger jag på mer bränsle.", author: "Mia Hamm" },
{ text: "Du kan inte sätta någon gräns för någonting. Ju mer du drömmer, desto längre når du.", author: "Michael Phelps" },
{ text: "Det kommer finnas hinder. Det kommer finnas tvivlare. Det kommer finnas misstag. Men med hårt arbete finns det inga gränser.", author: "Michael Phelps" },
{ text: "Att oroa sig leder ingenstans. Dyker du upp orolig över hur du ska prestera har du redan förlorat.", author: "Usain Bolt" },
{ text: "Skillnaden mellan det omöjliga och det möjliga ligger i beslutsamhet.", author: "Usain Bolt" },
{ text: "Framgång är ingen slump. Det är hårt arbete, uthållighet, lärande, uppoffring – och framför allt kärlek till det du gör.", author: "Pelé" },
{ text: "Allt är träning.", author: "Pelé" },
{ text: "Det tog mig 17 år och 114 dagar att bli en övernattsuccé.", author: "Lionel Messi" },
{ text: "Du måste kämpa för att nå din dröm. Du måste offra och arbeta hårt för den.", author: "Lionel Messi" },
{ text: "Talang utan hårt arbete är ingenting.", author: "Cristiano Ronaldo" },
{ text: "Om du inte tror att du är bäst kommer du aldrig uppnå allt du är kapabel till.", author: "Cristiano Ronaldo" },
{ text: "Jag kom som en kung och lämnade som en legend.", author: "Zlatan Ibrahimović" },
{ text: "Ett VM utan mig är inget att se.", author: "Zlatan Ibrahimović" },
{ text: "Jag kan inte låta bli att skratta åt hur perfekt jag är.", author: "Zlatan Ibrahimović" },
{ text: "Alla har en plan tills de får ett slag i ansiktet.", author: "Mike Tyson" },
{ text: "För att bli mästare måste du tro på dig själv när ingen annan gör det.", author: "Sugar Ray Robinson" },
{ text: "Det är svårt att slå en person som aldrig ger upp.", author: "Babe Ruth" },
{ text: "Varje strike tar mig närmare nästa homerun.", author: "Babe Ruth" },
{ text: "Tro mig – belöningen är inte lika stor utan kampen.", author: "Wilma Rudolph" },
{ text: "En pokal samlar damm. Minnen varar för evigt.", author: "Mary Lou Retton" },
{ text: "Om du underlåter att förbereda dig är du förberedd på att misslyckas.", author: "Mark Spitz" },
{ text: "Du kan inte vinna förrän du lärt dig att förlora.", author: "Kareem Abdul-Jabbar" },
{ text: "Det kan finnas folk med mer talang än du, men det finns ingen ursäkt för att någon ska arbeta hårdare än du.", author: "Derek Jeter" },
{ text: "Om du tränar hårt blir du inte bara hård – du blir svår att slå.", author: "Herschel Walker" },
{ text: "Dröm inte om att vinna – träna för det.", author: "Mo Farah" },
{ text: "Spring när du kan, gå om du måste, krypa om det behövs – men ge aldrig upp.", author: "Dean Karnazes" },
{ text: "Jag ångrar hellre riskerna som inte gick vägen än chanserna jag aldrig tog.", author: "Simone Biles" },
{ text: "Kom ihåg att det är de tuffa dagarna som gör dig starkare.", author: "Aly Raisman" },
{ text: "De hårda dagarna är de bästa – det är då mästare skapas.", author: "Gabby Douglas" },
{ text: "Jag stannar inte när jag är trött. Jag stannar när jag är klar.", author: "David Goggins" },
{ text: "Disciplin är frihet.", author: "Jocko Willink" },
{ text: "Den enda lätta dagen var igår.", author: "Navy SEALs motto" },
{ text: "Stora saker föds ur hårt arbete och uthållighet. Inga ursäkter.", author: "Kobe Bryant" },
{ text: "Stunden du ger upp är stunden du låter någon annan vinna.", author: "Kobe Bryant" },
{ text: "Allt negativt – press, utmaningar – är en möjlighet för mig att stiga.", author: "Kobe Bryant" },
{ text: "Vila i slutet, inte i mitten.", author: "Kobe Bryant" },
{ text: "Ser du mig i en fight med en björn – be för björnen.", author: "Kobe Bryant" },
{ text: "Det spelar ingen roll om du blir nerslagen – det spelar roll om du reser dig.", author: "Vince Lombardi" },
{ text: "Ju hårdare du arbetar, desto svårare är det att ge upp.", author: "Vince Lombardi" },
{ text: "Mannen på toppen av berget föll inte dit.", author: "Vince Lombardi" },
{ text: "Låt inte det du inte kan störa det du kan.", author: "John Wooden" },
{ text: "Gör varje dag till ditt mästerverk.", author: "John Wooden" },
{ text: "Det är de små detaljerna som är avgörande. Små saker får stora saker att hända.", author: "John Wooden" },
{ text: "Min största styrka är min uthållighet. Jag ger aldrig upp i en match.", author: "Björn Borg" },
{ text: "Smärtan är tillfällig. Att ge upp varar för evigt.", author: "Lance Armstrong" },
{ text: "Den enda som kan säga 'du kan inte vinna' är du själv – och du behöver inte lyssna.", author: "Jessica Ennis-Hill" },
{ text: "Du behöver inte vara bättre än alla andra – bara bättre än du trodde att du kunde vara.", author: "Ken Venturi" },
{ text: "Sätt dina mål högt – och stanna inte förrän du når dem.", author: "Bo Jackson" },
{ text: "Ju mer jag tränar, desto mer tur har jag.", author: "Gary Player" },
{ text: "Min devis var alltid att fortsätta svinga.", author: "Hank Aaron" },
{ text: "Hårt arbete slår talang när talangen inte arbetar hårt.", author: "Tim Notke" },
// Kända skådespelare och filmfigurer
{ text: "De sista tre eller fyra repsen är det som får muskeln att växa.", author: "Arnold Schwarzenegger" },
{ text: "Styrka kommer inte från att vinna. Dina kamper utvecklar din styrka.", author: "Arnold Schwarzenegger" },
{ text: "Du kan inte klättra på framgångens stege med händerna i fickorna.", author: "Arnold Schwarzenegger" },
{ text: "Det värsta jag kan vara är samma som alla andra.", author: "Arnold Schwarzenegger" },
{ text: "Jag fruktar inte mannen som tränat 10 000 sparkar en gång, utan mannen som tränat en spark 10 000 gånger.", author: "Bruce Lee" },
{ text: "Den framgångsrika krigaren är en genomsnittlig man med laserliknande fokus.", author: "Bruce Lee" },
{ text: "Om du ägnar för mycket tid åt att tänka på en sak kommer du aldrig att få den gjord.", author: "Bruce Lee" },
{ text: "Framgång handlar inte alltid om storhet. Det handlar om konsekvens.", author: "Dwayne Johnson" },
{ text: "Blod, svett och respekt. De två första ger du – den sista tjänar du.", author: "Dwayne Johnson" },
{ text: "Var den som jobbar hårdast i rummet.", author: "Dwayne Johnson" },
{ text: "När du står vid möjligheternas dörr – knacka inte. Sparka in den, le och presentera dig.", author: "Dwayne Johnson" },
{ text: "Om vi ställer oss på ett löpband tillsammans finns det två utfall: du kliver av först, eller jag dör.", author: "Will Smith" },
{ text: "Man bygger inte en mur på en gång. Man lägger varje tegelsten så perfekt man kan – varje dag. Snart har du en mur.", author: "Will Smith" },
{ text: "Drömmar utan mål är bara drömmar.", author: "Denzel Washington" },
{ text: "Fall framåt.", author: "Denzel Washington" },
{ text: "Bekvämlighet är ett större hot mot framsteg än motgång.", author: "Denzel Washington" },
{ text: "Det handlar inte om hur hårt du slår. Det handlar om hur många slag du kan ta och ändå fortsätta framåt.", author: "Rocky Balboa" },
{ text: "Varje mästare var en gång en utmanare som vägrade ge upp.", author: "Rocky Balboa" },
{ text: "Att gå en runda till när du inte tror att du kan – det är det som gör hela skillnaden i livet.", author: "Rocky Balboa" },
{ text: "Det är klart att det är svårt. Det är meningen att det ska vara svårt. Vore det enkelt skulle alla göra det. Det svåra är det som gör det stort.", author: "Jimmy Dugan (Tom Hanks)" },
{ text: "Gör det, eller gör det inte. Det finns inget försök.", author: "Yoda" },
{ text: "Den största läraren, misslyckandet är.", author: "Yoda" },
{ text: "Bara fortsätt simma.", author: "Dory (Hitta Nemo)" },
{ text: "Mot oändligheten – och vidare!", author: "Buzz Lightyear" },
{ text: "Berätta aldrig oddsen för mig.", author: "Han Solo" },
{ text: "Varför faller vi? För att lära oss att resa oss igen.", author: "Alfred (Batman Begins)" },
{ text: "Det är våra val som visar vilka vi verkligen är, långt mer än våra förmågor.", author: "Dumbledore" },
{ text: "Allt vi har att bestämma är vad vi ska göra med den tid vi fått.", author: "Gandalf" },
{ text: "Jag kan inte bära den åt dig – men jag kan bära dig!", author: "Sam Gamgee" },
{ text: "Klara ögon, fulla hjärtan – kan inte förlora.", author: "Coach Taylor (Friday Night Lights)" },
{ text: "Jag är redo att möta varje utmaning som är dum nog att möta mig.", author: "Dwight Schrute" },
{ text: "Alla våra drömmar kan slå in – om vi har modet att följa dem.", author: "Walt Disney" },
{ text: "Det är lite roligt att göra det omöjliga.", author: "Walt Disney" },
{ text: "Bara fortsätt leva.", author: "Matthew McConaughey" },
{ text: "Var som en anka. Lugn på ytan – men simfötterna arbetar för fullt under ytan.", author: "Michael Caine" },
{ text: "Du kan misslyckas med det du inte vill – så du lika gärna kan chansa på det du älskar.", author: "Jim Carrey" },
{ text: "Det säkraste sättet att garantera en förlust är att ge upp.", author: "Morgan Freeman" },
{ text: "Jag ville aldrig bli nästa Bruce Lee. Jag ville bara bli den förste Jackie Chan.", author: "Jackie Chan" },
{ text: "Kroppen är som dynamit. Du kan peta på den med en penna hela dagen utan att något händer – men slå till den en gång med en hammare: pang!", author: "Jason Statham" },
{ text: "Det spelar ingen roll om du vinner med en centimeter eller en kilometer. Att vinna är att vinna.", author: "Dominic Toretto" },
{ text: "Ingen av oss kommer härifrån levande – sluta behandla dig själv som en eftertanke.", author: "Anthony Hopkins" },
{ text: "Det du ger livet är det du får tillbaka.", author: "Clint Eastwood" }];


const DailyQuoteCard = () => {
  const dayOfYear = Math.floor(
    (Date.now() - new Date(new Date().getFullYear(), 0, 0).getTime()) / 86400000
  );
  // offset flyttar fram till nästa citat när användaren trycker på knappen
  const [offset, setOffset] = useState(0);
  const quote = motivationalQuotes[(dayOfYear + offset) % motivationalQuotes.length];
  return (
    <div className="relative rounded-2xl p-4 text-center flex flex-col items-center justify-center min-h-[120px] bg-card shadow-soft">
      <Flame className="w-6 h-6 text-primary mx-auto mb-2" />
      <p className="text-sm font-medium leading-relaxed">{quote.text}</p>
      {quote.author && <p className="mt-1.5 text-xs text-muted-foreground">– {quote.author}</p>}
      <button
        type="button"
        onClick={() => setOffset((o) => o + 1)}
        aria-label="Visa ett nytt citat"
        className="absolute bottom-2 right-2 rounded-full p-1.5 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
      >
        <RefreshCw className="w-3.5 h-3.5" />
      </button>
    </div>);

};

type SummaryPeriod = "week" | "month" | "year" | "all";
const summaryPeriodLabels: Record<SummaryPeriod, string> = {
  week: "Denna vecka",
  month: "Denna månaden",
  year: "Detta året",
  all: "Totalt",
};

const getMonday = (d: Date) => {
  const date = new Date(d);
  const day = date.getDay();
  const diff = date.getDate() - day + (day === 0 ? -6 : 1);
  date.setHours(0, 0, 0, 0);
  date.setDate(diff);
  return date;
};

const getStartOfMonth = (d: Date) => {
  const date = new Date(d.getFullYear(), d.getMonth(), 1);
  date.setHours(0, 0, 0, 0);
  return date;
};

const getStartOfYear = (d: Date) => {
  const date = new Date(d.getFullYear(), 0, 1);
  date.setHours(0, 0, 0, 0);
  return date;
};

const DAY_OFFSETS: Record<string, number> = {
  "Mån": 0, "Tis": 1, "Ons": 2, "Tor": 3, "Tors": 3, "Fre": 4, "Lör": 5, "Sön": 6,
  "Måndag": 0, "Tisdag": 1, "Onsdag": 2, "Torsdag": 3, "Fredag": 4, "Lördag": 5, "Söndag": 6,
};

const getBaseDay = (day: string) => day.replace(/_[a-z0-9]+$/i, "");

const getWorkoutCalendarDate = (planWeek: number, dayName: string, planStartDate: Date): Date => {
  // Anchor to Monday of the plan start week so day names map to actual weekdays
  const monday = getMonday(planStartDate);
  const dayOffset = DAY_OFFSETS[getBaseDay(dayName)] ?? 0;
  const date = new Date(monday);
  date.setDate(date.getDate() + (planWeek - 1) * 7 + dayOffset);
  date.setHours(0, 0, 0, 0);
  return date;
};

const getCurrentPlanWeek = (planStartDate: Date): number => {
  const now = new Date();
  now.setHours(0, 0, 0, 0);
  const start = new Date(planStartDate);
  start.setHours(0, 0, 0, 0);
  const daysSinceStart = Math.floor((now.getTime() - start.getTime()) / 86400000);
  return Math.floor(daysSinceStart / 7) + 1;
};

const isStandaloneSession = (c: { week: number; day: string }) => c.week === 0;

const getStandaloneDate = (day: string): Date | null => {
  const match = day.match(/^(\d{4}-\d{2}-\d{2})/);
  if (!match) return null;
  const d = new Date(match[1] + "T00:00:00");
  return isNaN(d.getTime()) ? null : d;
};

const getUpdatedAtDate = (updatedAt: string | null | undefined): Date | null => {
  if (!updatedAt) return null;
  const date = new Date(updatedAt);
  if (isNaN(date.getTime())) return null;
  date.setHours(0, 0, 0, 0);
  return date;
};

export const getCompletionStatsDate = (
  completion: Pick<CompletionRecord, "week" | "day" | "done" | "skipped" | "updated_at" | "archived_plan_start_date">,
  planStartDate: Date | null
): Date | null => {
  if (isStandaloneSession(completion)) {
    return getStandaloneDate(completion.day) ?? getUpdatedAtDate(completion.updated_at);
  }

  if (completion.done || completion.skipped) {
    // Use the session's scheduled calendar day (plan week + weekday), not the
    // completion timestamp. Users often back-mark older sessions; using
    // updated_at would pile them all onto today and inflate "this week"/"this month".
    // This also keeps stats in sync with the training calendar, which is plan-based.
    const archivedStart = completion.archived_plan_start_date
      ? getStandaloneDate(completion.archived_plan_start_date)
      : null;
    const resolvedPlanStart = archivedStart ?? planStartDate;
    const loggedDate = getUpdatedAtDate(completion.updated_at);
    if (resolvedPlanStart && completion.week > 0) {
      const scheduled = getWorkoutCalendarDate(completion.week, completion.day, resolvedPlanStart);
      // A session can never be trained in the future: if the plan schedules it
      // ahead of today (e.g. plan starts next Monday), fall back to when it was
      // actually marked done so it shows up in the current period.
      const today = new Date();
      today.setHours(0, 0, 0, 0);
      if (scheduled && scheduled.getTime() > today.getTime() && loggedDate) {
        return loggedDate;
      }
      return scheduled;
    }
    return loggedDate;
  }



  if (planStartDate) {
    return getWorkoutCalendarDate(completion.week, completion.day, planStartDate);
  }

  return getUpdatedAtDate(completion.updated_at);
};

const WorkoutStats = ({ userId }: WorkoutStatsProps) => {
  const { state: cardioVis } = useCardioVisibility();
  const { isVisible: show, toggle: toggleSection } = useStatsSettings();
  const [showSectionPicker, setShowSectionPicker] = useState(false);
  useEffect(() => {
    supabase.from("body_weight_logs").select("log_date", { count: "exact", head: true }).eq("user_id", userId)
      .then(({ count }) => autoShowBodyWeight(count ?? 0));
  }, [userId]);
  const [userWeightKg, setUserWeightKg] = useState<number | null>(null);
  const [showRecap, setShowRecap] = useState(false);

  const [completions, setCompletions] = useState<CompletionRecord[]>([]);
  const [view, setView] = useState<View>("week");
  const [summaryPeriod, setSummaryPeriod] = useState<SummaryPeriod>("week");
  const [periodOffset, setPeriodOffset] = useState(0);
  const [planStartCalendarWeek, setPlanStartCalendarWeek] = useState<{week: number;year: number;} | null>(null);
  const [planStartDate, setPlanStartDate] = useState<Date | null>(null);
  // Muskelkartan räknar set per vecka med samma datumregel som statistiken och kalendern.
  const muscleMapDateOf = useCallback(
    (row: { week: number; day: string; done: boolean; skipped: boolean; updated_at: string }) => getCompletionStatsDate(row, planStartDate),
    [planStartDate],
  );
  const [plansWithExercises, setPlansWithExercises] = useState<Set<string>>(new Set());
  const [planDetailsMap, setPlanDetailsMap] = useState<Map<string, string>>(new Map());
  const [plansPerDay, setPlansPerDay] = useState<Map<string, number>>(new Map());
  const [scheduledPerWeek, setScheduledPerWeek] = useState<Map<number, number>>(new Map());
  const [challengeCount, setChallengeCount] = useState(0);
  const [challengeCounts, setChallengeCounts] = useState<Record<SummaryPeriod, number>>({ week: 0, month: 0, year: 0, all: 0 });
  const [allChallenges, setAllChallenges] = useState<{ challenge_text: string; completed_at: string; challenge_date: string }[]>([]);
  const [showChallengeList, setShowChallengeList] = useState(false);
  const [achievementIds, setAchievementIds] = useState<string[]>([]);
  const [achievementUnlockedAt, setAchievementUnlockedAt] = useState<Record<string, string>>({});
  const [showAchievements, setShowAchievements] = useState(false);
  const [statsLoading, setStatsLoading] = useState(true);
  const [statsError, setStatsError] = useState(false);
  const [retry, setRetry] = useState(0);
  const getISOWeek = (d: Date) => {
    const date = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
    date.setUTCDate(date.getUTCDate() + 4 - (date.getUTCDay() || 7));
    const yearStart = new Date(Date.UTC(date.getUTCFullYear(), 0, 1));
    return {
      week: Math.ceil(((date.getTime() - yearStart.getTime()) / 86400000 + 1) / 7),
      year: date.getUTCFullYear()
    };
  };

  useEffect(() => {
    let cancelled = false;
    setStatsLoading(true); setStatsError(false);
    Promise.all([
      supabase.from("profiles").select("weight_kg, plan_start_date").eq("user_id", userId).maybeSingle(),
      supabase.from("workout_completions")
        .select("week, day, done, skipped, updated_at, logged_distance_km, logged_tempo, logged_pulse, logged_weights")
        .eq("user_id", userId),
      supabase.from("workout_plans")
        .select("week, day, details, tempo, created_at")
        .eq("user_id", userId),
      supabase.from("daily_challenge_completions")
        .select("completed_at, challenge_text, challenge_date")
        .eq("user_id", userId).order("completed_at", { ascending: false }),
      supabase.from("archived_plans")
        .select("plan_start_date, completion_data, plan_data")
        .eq("user_id", userId),
      supabase.from("user_achievements" as any)
        .select("achievement_id, unlocked_at")
        .eq("user_id", userId)
        .order("unlocked_at", { ascending: false }),
    ]).then(async (responses) => {
      if (cancelled) return;
      if (responses.some(response => response.error)) throw new Error("Stats unavailable");
      const [{ data: profileData }, { data: compData }, { data: planData }, { data: challengeData }, { data: archiveData }, { data: achievementData }] = responses;
      let profileStartDate: Date | null = null;
      if (profileData) {
        if ((profileData as any).weight_kg) setUserWeightKg(parseNum((profileData as any).weight_kg));
        if ((profileData as any).plan_start_date) {
          const psd = new Date((profileData as any).plan_start_date + "T00:00:00");
          if (!isNaN(psd.getTime())) profileStartDate = psd;
        }
      }

      const activePlanKeys = new Set((planData || []).map((p) => `${p.week}-${p.day}`));
      const activeCompletions = ((compData || []) as CompletionRecord[]).filter((c) => c.week === 0 || activePlanKeys.has(`${c.week}-${c.day}`));
      const activePlanDetails = new Map((planData || []).map((p) => [`${p.week}-${p.day}`, JSON.stringify({ details: p.details || "", tempo: p.tempo ?? "" })]));
      const achievementActiveCompletions = ((compData || []) as CompletionRecord[]).map((c) => ({
        ...c,
        plan_details: c.plan_details ?? activePlanDetails.get(`${c.week}-${c.day}`) ?? null,
      }));
      const archivedCompletions: CompletionRecord[] = [];
      for (const archive of (archiveData || []) as any[]) {
        const archiveStart = archive.plan_start_date || null;
        const planRows = Array.isArray(archive.plan_data) ? archive.plan_data : [];
        const rows = Array.isArray(archive.completion_data) ? archive.completion_data : [];
        for (const c of rows) {
          const archivedPlanRow = planRows.find((p: any) => Number(p?.week) === Number(c.week) && String(p?.day) === String(c.day));
          archivedCompletions.push({
            week: Number(c.week) || 0,
            day: String(c.day || ""),
            done: Boolean(c.done),
            skipped: Boolean(c.skipped),
            updated_at: c.updated_at || archive.archived_at || new Date(0).toISOString(),
            logged_distance_km: c.logged_distance_km ?? null,
            logged_tempo: c.logged_tempo ?? null,
            logged_pulse: c.logged_pulse ?? null,
            logged_weights: c.logged_weights ?? null,
            archived_plan_start_date: archiveStart,
            plan_details: archivedPlanRow?.details ? JSON.stringify({ details: archivedPlanRow.details, tempo: archivedPlanRow.tempo ?? "" }) : null,
          });
        }
      }

      setCompletions([...activeCompletions, ...archivedCompletions]);

      let userPlanStartDate: Date | null = profileStartDate;
      let usedProfileDate = !!profileStartDate;
      if (!userPlanStartDate && planData && planData.length > 0) {
        const earliest = planData.reduce((min, p) =>
          p.created_at < min.created_at ? p : min
        );
        userPlanStartDate = getMonday(new Date(earliest.created_at));
      }

      const now = new Date();
      const monthStart = getStartOfMonth(now);
      const yearStart = getStartOfYear(now);
      const cCounts = { week: 0, month: 0, year: 0, all: 0 };
      if (challengeData) {
        const currentMonday = getMonday(now);
        const endOfWeek = new Date(currentMonday);
        endOfWeek.setDate(endOfWeek.getDate() + 7);
        cCounts.all = challengeData.length;
        for (const c of challengeData) {
          const d = new Date(c.completed_at);
          if (d >= yearStart) cCounts.year++;
          if (d >= monthStart) cCounts.month++;
          if (d >= currentMonday && d < endOfWeek) cCounts.week++;
        }
      }
      setChallengeCounts(cCounts);
      setChallengeCount(cCounts.all);
      if (challengeData) setAllChallenges(challengeData as any);

      const storedAchievementIds = ((achievementData || []) as any[]).map((row) => row.achievement_id);
      const historicalAchievementMetrics = calculateAchievementMetrics([...achievementActiveCompletions, ...archivedCompletions], cCounts.all);
      const newlyUnlocked = await unlockEarnedAchievements(userId, historicalAchievementMetrics);
      if (cancelled) return;
      const stamps: Record<string, string> = {};
      for (const row of ((achievementData || []) as any[])) {
        if (row?.achievement_id && row?.unlocked_at) stamps[row.achievement_id] = row.unlocked_at;
      }
      const nowIso = new Date().toISOString();
      for (const achievement of newlyUnlocked) stamps[achievement.id] = stamps[achievement.id] ?? nowIso;
      setAchievementUnlockedAt(stamps);
      setAchievementIds([...new Set([...newlyUnlocked.map((achievement) => achievement.id), ...storedAchievementIds])]);

      const detailsMap = new Map<string, string>();
      const exerciseKeys = new Set<string>();
      const perWeek = new Map<number, number>();
      const perDay = new Map<string, number>();

      if (planData) {
        const withExercises = planData.filter((p) => p.details && p.details.trim() !== "");
        const countedWeekDays = new Set<string>();
        for (const p of withExercises) {
          const key = `${p.week}-${p.day}`;
          exerciseKeys.add(key);
          if (!detailsMap.has(key)) {
            detailsMap.set(key, JSON.stringify({ details: p.details, tempo: p.tempo ?? "" }));
          }
          // Completion is tracked per DAY, so scheduled totals must count days
          // (not plan rows) to stay comparable with the done-count.
          if (!countedWeekDays.has(key)) {
            countedWeekDays.add(key);
            perWeek.set(p.week, (perWeek.get(p.week) || 0) + 1);
          }
          perDay.set(key, (perDay.get(key) || 0) + 1);
        }
      }


      setPlansWithExercises(exerciseKeys);
      setPlanDetailsMap(detailsMap);
      setPlansPerDay(perDay);
      setScheduledPerWeek(perWeek);

      if (userPlanStartDate) {
        setPlanStartDate(userPlanStartDate);
        const isoStart = getISOWeek(userPlanStartDate);
        let weekOffset = 0;
        if (!usedProfileDate && planData && planData.length > 0) {
          const planWeekOfEarliest = planData.reduce((min, p) =>
            p.created_at < min.created_at ? p : min
          ).week as number;
          weekOffset = planWeekOfEarliest - 1;
        }
        setPlanStartCalendarWeek({
          week: isoStart.week - weekOffset,
          year: isoStart.year
        });
      }
    }).catch(() => { if (!cancelled) setStatsError(true); }).finally(() => { if (!cancelled) setStatsLoading(false); });
    return () => { cancelled = true; };
  }, [userId, retry]);

  const hasLoggedData = (c: CompletionRecord) => hasCompletionEvidence(c);
  // A session is only "done" when the user actively marked it AND logged something.
  const isDone = (c: CompletionRecord) => isCompletedWorkout(c);
  const hasExercise = (c: CompletionRecord) => hasLoggedData(c) || Boolean(c.plan_details) || plansWithExercises.has(`${c.week}-${c.day}`);
  // Note: completion is tracked per DAY, so both the done-count and the
  // scheduled total count training days — never individual plan rows.



  const stats = useMemo(() => {
    type Bucket = {label: string;done: number;doneWithExercise: number;skipped: number;total: number;totalWithExercise: number;distanceKm: number;sortKey: string;};
    const buckets = new Map<string, Bucket>();

    for (const c of completions) {
      const calendarDate = getCompletionStatsDate(c, planStartDate) ?? new Date(c.updated_at);
      let key: string;
      let label: string;
      let sortKey: string;

      if (view === "week") {
        // Group by the ACTUAL ISO calendar week of the completion date
        const iso = getISOWeek(calendarDate);
        key = `iso-${iso.year}-W${String(iso.week).padStart(2, "0")}`;
        label = `V${iso.week} ${iso.year}`;
        sortKey = `${iso.year}-${String(iso.week).padStart(2, "0")}`;
      } else if (view === "month") {
        const m = calendarDate.getMonth();
        const yr = calendarDate.getFullYear();
        key = `${yr}-${String(m + 1).padStart(2, "0")}`;
        const monthNames = ["Jan", "Feb", "Mar", "Apr", "Maj", "Jun", "Jul", "Aug", "Sep", "Okt", "Nov", "Dec"];
        label = `${monthNames[m]} ${yr}`;
        sortKey = key;
      } else {
        const yr = calendarDate.getFullYear();
        key = `${yr}`;
        label = `${yr}`;
        sortKey = key;
      }

      if (!buckets.has(key)) {
        buckets.set(key, { label, done: 0, doneWithExercise: 0, skipped: 0, total: 0, totalWithExercise: 0, distanceKm: 0, sortKey });
      }
      const b = buckets.get(key)!;
      b.total++;
      // One training DAY = one scheduled pass, matching the done-count below.
      if (hasExercise(c)) b.totalWithExercise += 1;
      if (isDone(c)) {
        b.done += 1;
        b.doneWithExercise += 1;

      }
      if (c.skipped) b.skipped++;
      if (isDone(c)) {
        const planText = c.plan_details ?? planDetailsMap.get(`${c.week}-${c.day}`);
        const breakdown = getWorkoutDistanceByCategory({
          loggedDistanceKm: c.logged_distance_km,
          loggedWeights: c.logged_weights,
          planDetails: planText,
        });
        let visibleKm = 0;
        for (const [cat, km] of Object.entries(breakdown)) {
          if (cardioVis[cat as keyof typeof cardioVis] === false) continue;
          visibleKm += km || 0;
        }
        if (visibleKm > 0) b.distanceKm += visibleKm;
      }
    }


    // For week view, ensure all weeks with scheduled exercises have a bucket (keyed by ISO calendar week)
    if (view === "week" && planStartDate) {
      const planMonday = getMonday(planStartDate);
      for (const [planWeek, count] of scheduledPerWeek) {
        const weekDate = new Date(planMonday);
        weekDate.setDate(weekDate.getDate() + (planWeek - 1) * 7);
        const iso = getISOWeek(weekDate);
        const key = `iso-${iso.year}-W${String(iso.week).padStart(2, "0")}`;
        if (!buckets.has(key)) {
          const label = `V${iso.week} ${iso.year}`;
          const sortKey = `${iso.year}-${String(iso.week).padStart(2, "0")}`;
          buckets.set(key, { label, done: 0, doneWithExercise: 0, skipped: 0, total: 0, totalWithExercise: count, distanceKm: 0, sortKey });
        } else {
          const b = buckets.get(key)!;
          if (count > b.totalWithExercise) b.totalWithExercise = count;
        }
      }
    }

    let result = Array.from(buckets.values()).sort((a, b) => b.sortKey.localeCompare(a.sortKey));
    if (view === "week") {
      // Split into started (has any done/skipped) and fully pending
      const started = result.filter((b) => b.doneWithExercise > 0 || b.skipped > 0);
      const fullyCompleted = started.filter((b) => b.doneWithExercise + b.skipped >= b.totalWithExercise && b.totalWithExercise > 0);
      const inProgress = started.filter((b) => !(b.doneWithExercise + b.skipped >= b.totalWithExercise && b.totalWithExercise > 0));
      // Show in-progress weeks + up to 3 most recent completed, max 4 total
      result = [...inProgress, ...fullyCompleted.slice(0, 3)].slice(0, 4);
      result.sort((a, b) => b.sortKey.localeCompare(a.sortKey));
    }
    return result;
  }, [completions, view, planStartCalendarWeek, scheduledPerWeek, planDetailsMap, planStartDate, plansWithExercises, plansPerDay, cardioVis]);

  const periodRange = useMemo(() => {
    if (summaryPeriod === "all") return null;
    const now = new Date();
    if (summaryPeriod === "week") {
      const start = getMonday(now);
      start.setDate(start.getDate() + periodOffset * 7);
      const end = new Date(start);
      end.setDate(end.getDate() + 7);
      return { start, end };
    }
    if (summaryPeriod === "month") {
      const start = new Date(now.getFullYear(), now.getMonth() + periodOffset, 1);
      const end = new Date(now.getFullYear(), now.getMonth() + periodOffset + 1, 1);
      return { start, end };
    }
    const start = new Date(now.getFullYear() + periodOffset, 0, 1);
    const end = new Date(now.getFullYear() + periodOffset + 1, 0, 1);
    return { start, end };
  }, [summaryPeriod, periodOffset]);

  const periodLabel = useMemo(() => {
    if (!periodRange) return "Totalt";
    const { start, end } = periodRange;
    if (summaryPeriod === "week") {
      const last = new Date(end);
      last.setDate(last.getDate() - 1);
      return `${start.getDate()}/${start.getMonth() + 1} – ${last.getDate()}/${last.getMonth() + 1} ${last.getFullYear()}`;
    }
    if (summaryPeriod === "month") {
      return start.toLocaleDateString("sv-SE", { month: "long", year: "numeric" });
    }
    return String(start.getFullYear());
  }, [periodRange, summaryPeriod]);

  const filteredCompletions = useMemo(() => {
    if (!periodRange) return completions;
    return completions.filter((c) => {
      const d = getCompletionStatsDate(c, planStartDate);
      if (!d) return false;
      return d >= periodRange.start && d < periodRange.end;
    });
  }, [completions, periodRange, planStartDate]);

  const periodChallengeCount = useMemo(() => {
    if (!periodRange) return challengeCounts.all;
    return allChallenges.filter((c) => {
      const d = new Date(c.completed_at);
      return d >= periodRange.start && d < periodRange.end;
    }).length;
  }, [allChallenges, periodRange, challengeCounts.all]);


  const totalDone = filteredCompletions.reduce(
    (sum, c) => (isDone(c) ? sum + 1 : sum),
    0,
  );
  const totalSkipped = filteredCompletions.filter((c) => c.skipped).length;
  const totalDistanceKm = useMemo(() => {
    let total = 0;
    for (const c of filteredCompletions) {
      if (!isDone(c)) continue;
      const planText = c.plan_details ?? planDetailsMap.get(`${c.week}-${c.day}`);
      const breakdown = getWorkoutDistanceByCategory({
        loggedDistanceKm: c.logged_distance_km,
        loggedWeights: c.logged_weights,
        planDetails: planText,
      });
      for (const [cat, km] of Object.entries(breakdown)) {
        if (cardioVis[cat as keyof typeof cardioVis] === false) continue;
        total += km || 0;
      }
    }
    return Math.round(total * 100) / 100;
  }, [filteredCompletions, planDetailsMap, plansWithExercises, cardioVis]);

  const perCategoryStats = useMemo(() => {
    const map = new Map<CardioCategory, { km: number; passes: number }>();
    for (const c of filteredCompletions) {
      if (!isDone(c)) continue;
      const planText = c.plan_details ?? planDetailsMap.get(`${c.week}-${c.day}`);
      const breakdown = getWorkoutDistanceByCategory({
        loggedDistanceKm: c.logged_distance_km,
        loggedWeights: c.logged_weights,
        planDetails: planText,
      });
      const cats = Object.keys(breakdown) as CardioCategory[];
      if (cats.length === 0) {
        // No distance recorded — still count the pass against its primary category if any
        const cat = getCardioCategory(planText);
        if (!cat || cardioVis[cat] === false) continue;
        const prev = map.get(cat) ?? { km: 0, passes: 0 };
        map.set(cat, { km: prev.km, passes: prev.passes + 1 });
        continue;
      }
      for (const cat of cats) {
        if (cardioVis[cat] === false) continue;
        const km = breakdown[cat] || 0;
        const prev = map.get(cat) ?? { km: 0, passes: 0 };
        map.set(cat, { km: prev.km + km, passes: prev.passes + 1 });
      }
    }
    return CARDIO_CATEGORIES
      .filter(c => cardioVis[c.key] !== false)
      .map(c => ({ meta: c, ...(map.get(c.key) ?? { km: 0, passes: 0 }) }));
  }, [filteredCompletions, planDetailsMap, cardioVis]);




  const totalLiftedTons = useMemo(() => {
    // Same source as "Tidigare pass": only checked-off sets of completed workouts.
    let total = 0;
    for (const row of filteredCompletions) {
      if (!isCompletedWorkout(row)) continue;
      total += sessionVolumeKg(row.logged_weights);
    }
    return Math.round(total / 1000 * 10) / 10;
  }, [filteredCompletions, userWeightKg, plansWithExercises]);


  const cyclePeriod = () => {
    const order: SummaryPeriod[] = ["all", "week", "month", "year"];
    const idx = order.indexOf(summaryPeriod);
    setSummaryPeriod(order[(idx + 1) % order.length]);
  };

  if (showRecap) {
    return <PeriodRecapView userId={userId} onClose={() => setShowRecap(false)} />;
  }

  return (
    <div className="space-y-4 animate-fade-in">
      <div className="flex items-center gap-2">
        <BarChart3 className="w-5 h-5 text-primary" />
        <h2 className="text-xl font-black tracking-tight">Statistik</h2>
        <button
          onClick={() => setShowSectionPicker((v) => !v)}
          aria-expanded={showSectionPicker}
          className={`ml-auto flex items-center gap-1 rounded-full px-3 py-1.5 text-xs font-semibold ${showSectionPicker ? "bg-primary text-primary-foreground" : "bg-secondary"}`}
        >
          <SlidersHorizontal className="w-3.5 h-3.5" /> Visa/dölj
        </button>
        <button
          onClick={() => setShowRecap(true)}
          className="flex items-center gap-1 rounded-full bg-secondary px-3 py-1.5 text-xs font-semibold"
        >
          <Sparkles className="w-3.5 h-3.5 text-primary" /> Krönika
        </button>
      </div>


      {showSectionPicker && (
        <div className="rounded-2xl bg-card shadow-soft p-3 space-y-2">
          <p className="text-sm font-semibold">Visa i Statistik</p>
          <div className="flex flex-wrap gap-1.5">
            {STATS_SECTIONS.map((sec) => {
              const on = show(sec.key);
              return (
                <button key={sec.key} type="button" onClick={() => toggleSection(sec.key)} aria-pressed={on}
                  className={`px-3 py-1.5 rounded-full text-xs font-semibold border ${on ? "bg-primary text-primary-foreground border-primary" : "bg-muted/60 text-muted-foreground border-border/40"}`}>
                  {sec.label}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {statsError && <div role="alert" className="space-y-2"><p className="text-sm text-muted-foreground">Statistiken kunde inte hämtas. Det betyder inte att dina pass saknas.</p><Button variant="outline" size="sm" onClick={() => setRetry(n => n + 1)}>Försök igen</Button></div>}
      {show("nutrition") && <NutritionTrendCard userId={userId} />}
      {show("calorieIntake") && <CalorieIntakeChart userId={userId} />}

      {statsLoading && completions.length === 0 ? <StatsSkeleton /> : statsError ? null : <>


      {show("summary") && <>
      {/* Period toggle */}
      <div className="relative flex items-center gap-1 rounded-full bg-muted/60 p-1">
        {(["week", "month", "year", "all"] as SummaryPeriod[]).map((p) =>
        <button
          key={p}
          onClick={() => { setSummaryPeriod(p); setPeriodOffset(0); }}
          className={`flex-1 py-1.5 text-xs font-semibold rounded-full transition-all ${
          summaryPeriod === p ? "bg-primary text-primary-foreground shadow-soft" : "text-muted-foreground hover:text-foreground"}`
          }>
            {summaryPeriodLabels[p]}
          </button>
        )}
      </div>


      {summaryPeriod !== "all" &&
      <div className="flex items-center justify-between gap-2">
        <button
          onClick={() => setPeriodOffset((o) => o - 1)}
          aria-label="Föregående period"
          className="w-8 h-8 rounded-full flex items-center justify-center bg-secondary text-secondary-foreground hover:bg-muted transition-colors">
          <ChevronLeft className="w-4 h-4" />
        </button>
        <p className="text-sm font-bold capitalize">{periodLabel}</p>
        <button
          onClick={() => setPeriodOffset((o) => Math.min(0, o + 1))}
          disabled={periodOffset >= 0}
          aria-label="Nästa period"
          className="w-8 h-8 rounded-full flex items-center justify-center bg-secondary text-secondary-foreground hover:bg-muted transition-colors disabled:opacity-30">
          <ChevronRight className="w-4 h-4" />
        </button>
      </div>
      }

      {/* Summary cards */}
      <div className="grid grid-cols-2 gap-2">
        <div className="rounded-2xl p-3 text-center bg-card shadow-soft">
          <CheckCircle className="w-5 h-5 text-success mx-auto mb-1" />
          <p className="text-2xl font-black">{totalDone}</p>
          <p className="text-[10px] text-muted-foreground">Genomförda</p>
        </div>
        <div className="rounded-2xl p-3 text-center bg-card shadow-soft">
          <Weight className="w-5 h-5 text-primary mx-auto mb-1" />
          <p className="text-2xl font-black">{formatTons(totalLiftedTons)} <span className="text-xs font-normal text-muted-foreground">ton</span></p>
          <p className="text-[10px] text-muted-foreground">Lyft totalt</p>
          {getWeightComparison(totalLiftedTons) &&
          <p className="text-[9px] text-muted-foreground mt-0.5">≈ {getWeightComparison(totalLiftedTons)}</p>
          }
        </div>
        <button
          onClick={() => setShowChallengeList(true)}
          className="rounded-2xl p-3 text-center transition-colors cursor-pointer bg-card shadow-soft"
        >
          <Swords className="w-5 h-5 text-warning mx-auto mb-1" />
          <p className="text-2xl font-black">{periodChallengeCount}</p>
          <p className="text-[10px] text-muted-foreground">Utmaningar klarade</p>
        </button>
        {perCategoryStats.map(({ meta, km, passes }) => (
          <div key={meta.key} className="rounded-2xl p-3 text-center bg-card shadow-soft">
            <div className="text-2xl leading-none mb-1">{meta.icon}</div>
            <p className="text-2xl font-black">
              {Math.round(km * 10) / 10} <span className="text-xs font-normal text-muted-foreground">km</span>
            </p>
            <p className="text-[10px] text-muted-foreground">{meta.label} · {passes} pass</p>
          </div>
        ))}
      </div>



      </>}
      {show("muscleBalance") && <MuscleBalanceWarning userId={userId} />}
      {show("quote") && <DailyQuoteCard />}
      {show("achievements") && <AchievementsPanel
        unlockedIds={achievementIds}
        unlockedAt={achievementUnlockedAt}
        onOpen={() => setShowAchievements(true)}
      />}
      {showAchievements && (
        <AchievementsView
          unlockedIds={achievementIds}
          unlockedAt={achievementUnlockedAt}
          onClose={() => setShowAchievements(false)}
        />
      )}

      {show("periodList") && <>
      {/* View toggle */}
      <div className="relative flex items-center gap-1 rounded-full bg-muted/60 p-1">
        {([["week", "Vecka"], ["month", "Månad"], ["year", "År"]] as const).map(([v, label]) =>
        <button
          key={v}
          onClick={() => setView(v)}
          className={`flex-1 py-1.5 text-xs font-semibold rounded-full transition-all ${
          view === v ? "bg-primary text-primary-foreground shadow-soft" : "text-muted-foreground hover:text-foreground"}`
          }>

            {label}
          </button>
        )}
      </div>


      {/* Stats list */}
      {stats.length === 0 ?
      <EmptyState icon={BarChart3} title="Ingen statistik ännu" description="Genomför ditt första pass så dyker din data upp här!" emoji="📊" /> :

      <div className="space-y-2">
          {stats.map((b) => {
          const scheduled = b.totalWithExercise;
          const pctDone = scheduled > 0 ? Math.round(b.doneWithExercise / scheduled * 100) : 0;
          const pctSkipped = scheduled > 0 ? Math.round(b.skipped / scheduled * 100) : 0;
          return (
            <div key={b.label} className="rounded-2xl p-3 bg-card shadow-soft">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-sm font-semibold">{b.label}</span>
                  <div className="flex items-center gap-2">
                    {b.distanceKm > 0 &&
                  <span className="text-xs text-warning font-mono flex items-center gap-0.5">
                        <Footprints className="w-3 h-3" />
                        {Math.round(b.distanceKm * 10) / 10} km
                      </span>
                  }
                    <span className="text-xs text-muted-foreground">
                      {b.doneWithExercise} ✓ · {b.skipped} ✗
                    </span>
                  </div>
                </div>
                <div className="w-full bg-muted/60 rounded-full h-2.5 overflow-hidden flex gap-0.5 p-0">
                  <div
                  className="h-full bg-success rounded-full transition-all duration-300"
                  style={{ width: `${pctDone}%` }} />

                  <div
                  className="h-full bg-destructive rounded-full transition-all duration-300"
                  style={{ width: `${pctSkipped}%` }} />

                </div>

              </div>);

        })}
        </div>
      }
      </>}
      {show("muscleMap") && <MuscleMap userId={userId} dateOf={muscleMapDateOf} />}
      {show("untrained") && <UntrainedMuscles userId={userId} />}

      {/* Leaderboard */}
      {show("leaderboard") && <Leaderboard userId={userId} />}

      {/* Personal records */}
      {show("strength") && <>
      <StrengthSection
        userId={userId}
        completions={completions
          .filter((c) => c.done)
          .map((c) => ({ logged_weights: c.logged_weights, date: getCompletionStatsDate(c, planStartDate) || new Date(c.updated_at) }))}
      />
      <PersonalRecords userId={userId} />
      </>}

      {/* Training calendar */}
      {show("calendar") && <TrainingCalendar userId={userId} />}

      {/* Body weight chart */}
      {show("bodyWeight") && <BodyWeightChart userId={userId} />}
      {show("progressPhotos") && <ProgressPhotos userId={userId} />}

      {/* Weight progression chart */}
      {show("weightProgression") && <WeightProgressionChart userId={userId} />}

      {/* Challenge list dialog */}
      <Dialog open={showChallengeList} onOpenChange={setShowChallengeList}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Swords className="w-5 h-5 text-warning" />
              Klarade utmaningar
            </DialogTitle>
          </DialogHeader>
          <ScrollArea className="max-h-[60vh]">
            {allChallenges.length === 0 ? (
              <p className="text-sm text-muted-foreground text-center py-6">Inga utmaningar avklarade ännu</p>
            ) : (
              <div className="space-y-2 pr-3">
                {allChallenges.map((c, i) => (
                  <div key={i} className="bg-secondary/50 rounded-lg p-3 flex items-start gap-3">
                    <CheckCircle className="w-4 h-4 text-success mt-0.5 flex-shrink-0" />
                    <div className="min-w-0">
                      <p className="text-sm font-medium">{c.challenge_text}</p>
                      <p className="text-[10px] text-muted-foreground">
                        {new Date(c.completed_at).toLocaleDateString("sv-SE", { day: "numeric", month: "short", year: "numeric" })}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </ScrollArea>
        </DialogContent>
      </Dialog>
      </>}

      <TrainingInsights userId={userId} />
    </div>);

};

/** Remounts on any workout edit/delete so every figure is recomputed from the remaining data. */
const WorkoutStatsWithRefresh = (props: WorkoutStatsProps) => {
  const [k, setK] = useState(0);
  useEffect(() => {
    const bump = () => setK((x) => x + 1);
    window.addEventListener(WORKOUTS_CHANGED_EVENT, bump);
    return () => window.removeEventListener(WORKOUTS_CHANGED_EVENT, bump);
  }, []);
  return <WorkoutStats key={k} {...props} />;
};

export default WorkoutStatsWithRefresh;