import { useAppSettings } from "@/lib/appSettings";
import { useSessionDraft } from "@/hooks/useSessionDraft";
import { validateNumber, parseDecimal, formatDecimal, isPlausibleMealLog, IMPLAUSIBLE_LABEL, UNUSUAL_FOOD_GRAMS, UNUSUAL_QUICK_KCAL, macroKcalMismatch, type NumberRule } from "@/lib/inputValidation";
import ConfirmValueDialog, { FieldError } from "@/components/ConfirmValueDialog";
const QUICK_MACRO: NumberRule = { min: 0, max: 1000, unit: "g", optional: true };
import { hapticLight } from "@/lib/haptics";
import { loadWorkoutBurned } from "@/lib/workoutBurned";
import { loadStoredHealthDays } from "@/lib/healthSync";
import { firstClick, exclusive } from "@/lib/clickGuard";
import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { insertMealLogs, deleteMealLogs, withPendingMealLogs, updateMealLog, renamePendingMealType, isNetworkError } from "@/lib/offlineNutrition";
import { NUTRITION_FLUSHED_EVENT, OFFLINE_FLUSHED_EVENT } from "@/hooks/useOfflineSync";
import { WORKOUTS_CHANGED_EVENT } from "@/lib/workoutHistory";
import { PROFILE_UPDATED_EVENT } from "@/lib/profileBasics";
import { WEIGHT_CHANGED_EVENT } from "@/lib/bodyWeight";
import { ChevronLeft, ChevronRight, Plus, Target, Trash2, Pencil, GripVertical, ChefHat, Bookmark, MoreHorizontal, CopyPlus, Zap, BookmarkPlus, ArrowRightLeft, Copy, Sparkles, Flame, TrendingUp, Camera } from "lucide-react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";

import NutritionHero from "./NutritionHero";
import { Button } from "@/components/ui/button";
import { syncWidgetNutrition, syncWidgetWeek } from "@/lib/nutritionWidget";
import FoodPickerDialog, { PickedItem } from "./FoodPickerDialog";
import AIFoodScanDialog from "./AIFoodScanDialog";
import AdaptiveTdeeCard, { ADAPTIVE_CHANGED_EVENT, NUTRITION_GOALS_SAVED_EVENT, notifyGoalsSaved, readAdaptiveEnabled, setAdaptiveEnabledEverywhere, writeAdaptiveEnabled } from "./AdaptiveTdeeCard";
import { Switch } from "@/components/ui/switch";
import MealSuggestions, { slotForNow } from "./MealSuggestions";
import DayGoalSuggestions from "./DayGoalSuggestions";
import RecipeEditor from "./RecipeEditor";
import NutritionGoalsDialog from "./NutritionGoalsDialog";
import MealNameDialog from "./MealNameDialog";
import CuratedRecipesDialog from "./CuratedRecipesDialog";
import MealTemplatesDialog from "./MealTemplatesDialog";
import WaterTracker from "./WaterTracker";
import { lazyRetry } from "@/lib/lazyRetry";
// Diagrambiblioteket laddas först när insikterna visas.
const NutritionInsights = lazyRetry(() => import("./NutritionInsights"));
import DayFoodDialog from "./DayFoodDialog";
import CopyFromPastDialog from "./CopyFromPastDialog";
import FastingWidget from "./FastingWidget";
import { foodQualityScore, MICROS, pickMicros, scaleMicros, type Micros } from "@/lib/micronutrients";
import { toLocalDateKey } from "@/lib/dateUtils";
import { useToast } from "@/hooks/use-toast";
import { showUndoToast } from "@/lib/undoToast";
import { DndContext, closestCenter, KeyboardSensor, PointerSensor, TouchSensor, useSensor, useSensors, DragEndEvent } from "@dnd-kit/core";
import { SortableContext, arrayMove, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { friendlyError } from "@/lib/friendlyError";

interface Props { userId: string; isHonorary?: boolean; /** Kost-fliken visas just nu (vyn hålls monterad i bakgrunden). */ active?: boolean }

const DEFAULT_SLOTS = ["frukost", "lunch", "middag", "mellanmål"];

interface MealLog {
  id: string;
  meal_type: string;
  item_name: string;
  amount: number;
  unit: string;
  kcal: number;
  protein_g: number;
  fat_g: number;
  carbs_g: number;
  fiber_g?: number;
}

const MEAL_SHARE: Record<string, number> = { frukost: 0.25, lunch: 0.35, middag: 0.3, "mellanmål": 0.1 };

const FOOD_EMOJI: [RegExp, string][] = [
  [/ägg/i, "🥚"], [/banan/i, "🍌"], [/äpple/i, "🍎"], [/apelsin|juice/i, "🍊"], [/bär|blåbär|jordgubb|hallon/i, "🫐"],
  [/kaffe|latte|cappuccino/i, "☕"], [/te\b/i, "🍵"], [/mjölk|fil|yoghurt|kvarg/i, "🥛"], [/havre|gröt|müsli|flingor/i, "🥣"],
  [/bröd|macka|knäck|toast/i, "🍞"], [/ost/i, "🧀"], [/kyckling|fågel/i, "🍗"], [/lax|fisk|tonfisk|torsk|räk/i, "🐟"],
  [/nöt|biff|fläsk|kött|färs|korv|bacon/i, "🥩"], [/pasta|spagetti|nudl/i, "🍝"], [/ris/i, "🍚"], [/potatis/i, "🥔"],
  [/sallad|grönsak|tomat|gurka|broccoli/i, "🥗"], [/pizza/i, "🍕"], [/burgare|hamburg/i, "🍔"], [/choklad|godis|kaka|bulle/i, "🍫"],
  [/avokado/i, "🥑"], [/vatten/i, "💧"], [/öl|vin/i, "🍷"], [/snabbpost|⚡/i, "⚡"],
];
const foodEmoji = (name: string) => FOOD_EMOJI.find(([re]) => re.test(name))?.[1] ?? "🍽️";

// Ikoner i måltidsraden ska aldrig upprepas: vid kollision plockas en
// oanvänd generisk ikon i stället (t.ex. två livsmedel utan träff -> 🍽️ + 🥄).
const GENERIC_ICONS = ["🍽️", "🥄", "🍴", "🫙", "🍳", "🧂", "🥡"];
const uniqueMealIcons = (logs: MealLog[]) => {
  const used = new Set<string>();
  return logs.map((l) => {
    let e = foodEmoji(l.item_name);
    if (used.has(e)) e = GENERIC_ICONS.find((g) => !used.has(g)) ?? e;
    used.add(e);
    return e;
  });
};

const FEELINGS = [
  { key: "light", emoji: "🙂", label: "Lätt" },
  { key: "good", emoji: "😋", label: "Lagom" },
  { key: "full", emoji: "😮‍💨", label: "Mätt" },
];

const DEFAULT_TARGETS: { kcal: number; protein_g: number; fat_g: number; carbs_g: number; fiber_g: number | null } = { kcal: 2000, protein_g: 100, fat_g: 70, carbs_g: 250, fiber_g: null };

interface SortableMealProps {
  meal: string;
  isCustom: boolean;
  logs: MealLog[];
  mealKcal: number;
  onAdd: () => void;
  onScan?: () => void;
  onRename: () => void;
  onDelete: () => void;
  onRemoveLog: (id: string) => void;
  onEditLog: (l: MealLog) => void;
  onCopyYesterday?: () => void;
  /** Antal livsmedel i samma måltid igår; visar en direktknapp när måltiden är tom. */
  yesterdayCount?: number;
  onSameAsYesterday?: () => void;
  onQuickLog: () => void;
  onSaveTemplate?: () => void;
  budget?: number;
  feeling?: string;
  onFeeling: (k: string | null) => void;
}

function SortableMeal({ meal, isCustom, logs, mealKcal, onAdd, onScan, onRename, onDelete, onRemoveLog, onEditLog, onCopyYesterday, onQuickLog, onSaveTemplate, budget, feeling, onFeeling, yesterdayCount, onSameAsYesterday }: SortableMealProps) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: meal, disabled: !isCustom });
  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.5 : 1,
    zIndex: isDragging ? 50 : "auto" as const,
  };
  return (
    <div ref={setNodeRef} style={style} className="card-soft overflow-hidden">
      <div className="flex items-center justify-between bg-muted/30 px-2.5 py-2.5 gap-2">
        {isCustom && (
          <button {...attributes} {...listeners} className="p-1 -ml-1 cursor-grab active:cursor-grabbing touch-none text-muted-foreground" aria-label="Dra för att flytta">
            <GripVertical className="w-4 h-4" />
          </button>
        )}
        <div className="min-w-0 flex-1">
          <p className="text-sm font-bold first-letter:uppercase truncate">{meal}</p>
          <p className={`text-[10px] tabular-nums ${budget && mealKcal > budget * 1.1 ? "text-destructive font-semibold" : "text-muted-foreground"}`}>
            {Math.round(mealKcal)}{budget ? ` / ${Math.round(budget)}` : ""} kcal
            {logs.length > 0 && <span className="text-muted-foreground font-normal"> · {Math.round(logs.filter((l) => isPlausibleMealLog(l)).reduce((s, l) => s + Number(l.protein_g || 0), 0))}P {Math.round(logs.filter((l) => isPlausibleMealLog(l)).reduce((s, l) => s + Number(l.carbs_g || 0), 0))}K {Math.round(logs.filter((l) => isPlausibleMealLog(l)).reduce((s, l) => s + Number(l.fat_g || 0), 0))}F</span>}
          </p>
        </div>
        <div className="flex items-center gap-1.5">
          {onScan && <Button variant="outline" size="icon" className="w-11 h-11 icon-round shrink-0" onClick={onScan} aria-label={`Skanna mat till ${meal}`} title={`Skanna mat till ${meal}`}><Camera className="w-4 h-4" /></Button>}
          <Button variant="secondary" size="icon" onClick={onAdd} className="w-11 h-11 icon-round shrink-0" aria-label={`Lägg till i ${meal}`} title={`Lägg till i ${meal}`}>
            <Plus className="w-4 h-4" />
          </Button>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button className="w-8 h-8 icon-round text-muted-foreground hover:bg-muted/60 transition-colors" aria-label="Fler val">
                <MoreHorizontal className="w-4 h-4" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="rounded-xl">
              {onCopyYesterday && (
                <DropdownMenuItem onClick={onCopyYesterday}>
                  <CopyPlus className="w-3.5 h-3.5 mr-2" /> Kopiera från senaste veckan
                </DropdownMenuItem>
              )}
              <DropdownMenuItem onClick={onQuickLog}>
                <Zap className="w-3.5 h-3.5 mr-2" /> Snabbpost (bara kcal)
              </DropdownMenuItem>
              {onSaveTemplate && (
                <DropdownMenuItem onClick={onSaveTemplate}>
                  <BookmarkPlus className="w-3.5 h-3.5 mr-2" /> Spara som måltidsmall
                </DropdownMenuItem>
              )}
              <DropdownMenuSeparator />
              <DropdownMenuLabel className="text-[11px] text-muted-foreground font-normal">Hur kändes måltiden?</DropdownMenuLabel>
              {FEELINGS.map((f) => (
                <DropdownMenuItem key={f.key} onClick={() => onFeeling(feeling === f.key ? null : f.key)} aria-label={`Måltiden kändes: ${f.label}`}>
                  <span className="mr-2">{f.emoji}</span> {f.label}{feeling === f.key ? " ✓" : ""}
                </DropdownMenuItem>
              ))}
              {isCustom && (
                <>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem onClick={onRename}>
                    <Pencil className="w-3.5 h-3.5 mr-2" /> Byt namn
                  </DropdownMenuItem>
                  <DropdownMenuItem onClick={onDelete} className="text-destructive focus:text-destructive">
                    <Trash2 className="w-3.5 h-3.5 mr-2" /> Ta bort
                  </DropdownMenuItem>
                </>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>
      {logs.length === 0 && !!yesterdayCount && onSameAsYesterday && (
        <div className="px-3 py-2">
          <Button variant="outline" onClick={onSameAsYesterday} className="w-full h-11 text-sm" aria-label={`Samma ${meal} som igår`}>
            <Copy className="w-4 h-4" /> Samma som igår ({yesterdayCount} livsmedel)
          </Button>
        </div>
      )}
      {logs.length > 0 && (
        <div className="px-3 pt-2 flex items-center justify-between gap-2">
          <div className="flex -space-x-1.5 overflow-hidden pt-0.5">
            {uniqueMealIcons(logs.slice(0, 5)).map((emoji, i) => (
              <span key={logs[i].id} className="w-7 h-7 rounded-full bg-muted border-2 border-card flex items-center justify-center text-sm" title={logs[i].item_name}>{emoji}</span>
            ))}
            {logs.length > 5 && <span className="w-7 h-7 rounded-full bg-muted border-2 border-card flex items-center justify-center text-[10px] font-bold">+{logs.length - 5}</span>}
          </div>
        </div>
      )}
      {logs.length > 0 && (
        <ul className="divide-y divide-border/40">
          {logs.map((l) => (
            <li key={l.id} className="flex items-center justify-between px-3 py-2">
              <div className="min-w-0">
                <p className="text-sm truncate">{l.item_name}</p>
                <p className="text-[10px] text-muted-foreground tabular-nums">
                  {!isPlausibleMealLog(l) && <span className="text-destructive font-semibold">{IMPLAUSIBLE_LABEL} · </span>}{formatDecimal(l.amount)} {l.unit} · {Math.round(Number(l.kcal))} kcal · {Number(l.protein_g).toFixed(0)}P {Number(l.carbs_g).toFixed(0)}K {Number(l.fat_g).toFixed(0)}F
                </p>
              </div>
              <button onClick={() => onEditLog(l)} className="w-8 h-8 icon-round text-muted-foreground hover:bg-muted/60 transition-colors" aria-label="Redigera"><Pencil className="w-4 h-4" /></button>
            </li>
          ))}
        </ul>
      )}
    </div>

  );
}

const slotsStorageKey = (uid: string) => `grim_meal_slots_v1:${uid}`;
function readLocalSlots(uid: string): string[] | null {
  try {
    const v = JSON.parse(localStorage.getItem(slotsStorageKey(uid)) || "null");
    return Array.isArray(v) && v.length && v.every((x) => typeof x === "string") ? v : null;
  } catch { return null; }
}
function writeLocalSlots(uid: string, slots: string[]) {
  try { localStorage.setItem(slotsStorageKey(uid), JSON.stringify(slots)); } catch { /* full */ }
}
const sameSlots = (a: string[], b: string[]) => a.length === b.length && a.every((x, i) => x === b[i]);

export default function NutritionView({ userId, isHonorary: isHonoraryProp = false, active = true }: Props) {
  const appSettings = useAppSettings();
  const isHonorary = isHonoraryProp || appSettings.ai_food_for_all;
  const [date, setDate] = useState(() => new Date());
  const [logs, setLogs] = useState<MealLog[]>([]);
  const [targets, setTargets] = useState(DEFAULT_TARGETS);
  const [microTargets, setMicroTargets] = useState<Micros>({});
  const [slots, setSlots] = useState<string[]>(DEFAULT_SLOTS);
  const [picker, setPicker] = useState<string | null>(null);
  const [scanMeal, setScanMeal] = useState<{ meal: string; date: string } | null>(null);
  const [recipeOpen, setRecipeOpen] = useState(false);
  const [editingRecipeId, setEditingRecipeId] = useState<string | null>(null);
  const [templateRecipe, setTemplateRecipe] = useState<import("@/data/curatedRecipes").CuratedRecipe | null>(null);
  const [curatedOpen, setCuratedOpen] = useState(false);
  const [curatedTargetMeal, setCuratedTargetMeal] = useState<string | null>(null);
  const [pendingRecipe, setPendingRecipe] = useState<PickedItem | null>(null);
  const [adaptiveOn, setAdaptiveOn] = useState<boolean>(readAdaptiveEnabled);
  const [goalsOpen, setGoalsOpen] = useState(false);
  const [toolsOpen, setToolsOpen] = useState(false);
  const [addNameOpen, setAddNameOpen] = useState(false);
  const [renameIdx, setRenameIdx] = useState<number | null>(null);
  const [editingLog, setEditingLog] = useState<MealLog | null>(null);
  const [editAmount, setEditAmount] = useState<string>("");
  const [templatesOpen, setTemplatesOpen] = useState(false);
  const [dayAiOpen, setDayAiOpen] = useState(false);
  const [waterGoal, setWaterGoal] = useState(2000);
  const [burned, setBurned] = useState(0);
  // Samma källa som Hem: health_daily.activeCalories från hälsoappen.
  const [activeKcal, setActiveKcal] = useState<number | null>(null);
  const [weightIntent, setWeightIntent] = useState(0);
  const [loaded, setLoaded] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [quickSaving, setQuickSaving] = useState(false);
  const [hasGoals, setHasGoals] = useState(true);
  const [feelings, setFeelings] = useState<Record<string, string>>({});
  const [yesterdayLogs, setYesterdayLogs] = useState<any[]>([]);
  const [quickMeal, setQuickMeal] = useState<string | null>(null);
  const [quick, setQuick] = useSessionDraft(`grim:quick-food:${userId}`, { name: "", kcal: "", protein: "", fat: "", carbs: "" });

  const quickErrs = {
    kcal: validateNumber(quick.kcal, "quickKcal").error,
    protein: validateNumber(quick.protein, QUICK_MACRO).error,
    fat: validateNumber(quick.fat, QUICK_MACRO).error,
    carbs: validateNumber(quick.carbs, QUICK_MACRO).error,
    macros: quick.kcal.trim() ? macroKcalMismatch(parseDecimal(quick.kcal), validateNumber(quick.protein, QUICK_MACRO).value ?? 0, validateNumber(quick.fat, QUICK_MACRO).value ?? 0, validateNumber(quick.carbs, QUICK_MACRO).value ?? 0) : null,
  };
  const quickHasErrors = Object.values(quickErrs).some(Boolean);
  const [valueConfirm, setValueConfirm] = useState<{ msg: string; run: () => void } | null>(null);
  const [pastOpen, setPastOpen] = useState(false);
  function requestQuickSave() {
    if (quickHasErrors) return;
    if (parseDecimal(quick.kcal) > UNUSUAL_QUICK_KCAL) { setValueConfirm({ msg: "Det är ovanligt mycket. Stämmer det?", run: () => void saveQuickLog() }); return; }
    void saveQuickLog();
  }

  async function saveQuickLog() {
    if (!quickMeal || quickSaving) return;
    if (quickHasErrors) return;
    setQuickSaving(true);
    const num = (v: string) => validateNumber(v, QUICK_MACRO).value ?? 0;
    const kcal = parseDecimal(quick.kcal);
    const { error } = await insertMealLogs({
      user_id: userId, log_date: dateKey, meal_type: quickMeal,
      item_name: quick.name.trim() || "Snabbpost", amount: 1, unit: "portion",
      kcal, protein_g: num(quick.protein), fat_g: num(quick.fat), carbs_g: num(quick.carbs), fiber_g: 0,
    });
    setQuickSaving(false);
    if (error) { toast({ title: "Kunde inte spara", description: "Din snabbpost finns kvar. Försök igen när anslutningen fungerar.", variant: "destructive" }); return; }
    setQuickMeal(null);
    setQuick({ name: "", kcal: "", protein: "", fat: "", carbs: "" });
    load();
  }

  async function saveMealAsTemplate(meal: string) {
    const rows = logs.filter((l) => l.meal_type === meal);
    if (!rows.length) return;
    const name = window.prompt("Namn på mallen", `Min ${meal}`);
    if (!name?.trim()) return;
    const items = rows.map((i: any) => ({
      item_name: i.item_name, amount: Number(i.amount) || 0, unit: i.unit,
      kcal: Number(i.kcal) || 0, protein_g: Number(i.protein_g) || 0, fat_g: Number(i.fat_g) || 0, carbs_g: Number(i.carbs_g) || 0,
      food_id: i.food_id ?? null, custom_food_id: i.custom_food_id ?? null, recipe_id: i.recipe_id ?? null,
    }));
    const { error } = await supabase.from("meal_templates" as any).insert({ user_id: userId, name: name.trim(), items } as any);
    if (error) toast({ title: "Kunde inte spara mall", description: friendlyError(error), variant: "destructive" });
    else toast({ title: `Sparade mall: ${name.trim()}`, description: "Hittas under Mallar" });
  }

  async function moveLog(meal: string) {
    if (!editingLog || meal === editingLog.meal_type) return;
    const prev = editingLog.meal_type, row = editingLog;
    const { error } = await updateMealLog(row as any, { meal_type: meal });
    if (error) { toast({ title: "Fel", description: friendlyError(error), variant: "destructive" }); return; }
    setEditingLog(null);
    load();
    showUndoToast(`Flyttad till ${meal}`, async () => { await updateMealLog({ ...row, meal_type: meal } as any, { meal_type: prev }); load(); });
  }

  async function copyLogTo(dayOffset: number) {
    if (!editingLog) return;
    // Använd raden som visas (den kan ligga i offlinekön och finns då inte på servern).
    const row: any = logs.find((l) => l.id === editingLog.id) ?? editingLog;
    const d = dayOffset === 0 ? new Date() : new Date(date);
    if (dayOffset !== 0) d.setDate(d.getDate() + dayOffset);
    const { id, created_at, ...rest } = row;
    const { error } = await insertMealLogs({ ...rest, log_date: toLocalDateKey(d) });
    if (error) { toast({ title: "Fel", description: friendlyError(error), variant: "destructive" }); return; }
    toast({ title: dayOffset === 0 ? "Kopierad till idag" : "Kopierad till nästa dag" });
    setEditingLog(null);
    load();
  }

  useEffect(() => {
    if (editingLog) setEditAmount(formatDecimal(editingLog.amount));
  }, [editingLog]);

  const editAmountError = editingLog
    ? validateNumber(editAmount, editingLog.unit === "g" ? "foodGrams" : { min: 0.1, max: 1000, unit: editingLog.unit }).error
    : null;
  function requestEditSave() {
    if (!editingLog || editAmountError) return;
    if (editingLog.unit === "g" && parseDecimal(editAmount) > UNUSUAL_FOOD_GRAMS) { setValueConfirm({ msg: "Det är ovanligt mycket. Stämmer det?", run: () => void saveEditLog() }); return; }
    void saveEditLog();
  }

  async function saveEditLog() {
    if (!editingLog) return;
    if (editAmountError) return;
    const newAmt = parseDecimal(editAmount);
    const oldAmt = Number(editingLog.amount) || 1;
    const f = newAmt / oldAmt;
    const { error } = await updateMealLog(editingLog as any, {
      amount: newAmt,
      kcal: Number(editingLog.kcal) * f,
      protein_g: Number(editingLog.protein_g) * f,
      fat_g: Number(editingLog.fat_g) * f,
      carbs_g: Number(editingLog.carbs_g) * f,
      fiber_g: Number(editingLog.fiber_g || 0) * f,
      ...scaleMicros(pickMicros(editingLog), f),
      sugar_g: (editingLog as any).sugar_g != null ? Number((editingLog as any).sugar_g) * f : null,
    } as any);
    if (error) { toast({ title: "Fel", description: friendlyError(error), variant: "destructive" }); return; }
    setEditingLog(null);
    load();
  }

  async function deleteEditLog() {
    if (!editingLog) return;
    const id = editingLog.id;
    setEditingLog(null);
    await removeLog(id);
  }
  const { toast } = useToast();

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 200, tolerance: 8 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const dateKey = toLocalDateKey(date);

  // Bara det senaste svaret får påverka vyn (snabbt dagbyte får inte visa fel dags måltider).
  const loadSeq = useRef(0);
  // Finns det en rad i nutrition_goals? Måltidsplatser skapar inte en sådan rad på egen hand.
  const goalsRowExists = useRef(false);

  async function load() {
    const seq = ++loadSeq.current;
    setLoadError(false);
    const y = new Date(date); y.setDate(y.getDate() - 1);
    try {
    const [logsR, goalsR, yR] = await Promise.all([
      supabase.from("meal_logs").select("*").eq("user_id", userId).eq("log_date", dateKey).order("created_at"),
      supabase.from("nutrition_goals").select("*").eq("user_id", userId).maybeSingle(),
      supabase.from("meal_logs").select("*").eq("user_id", userId).eq("log_date", toLocalDateKey(y)).order("created_at"),
    ]);
    if (seq !== loadSeq.current) return;
    if (logsR.error || goalsR.error || yR.error) {
      // Utan nät: visa åtminstone det som loggats offline och väntar i kön.
      if (typeof navigator !== "undefined" && navigator.onLine === false) {
        setLogs((prev) => withPendingMealLogs(prev as MealLog[], userId, dateKey));
        setLoaded(true);
        return;
      }
      setLoadError(true); return;
    }
    setLogs(withPendingMealLogs((logsR.data as MealLog[]) || [], userId, dateKey));
    setYesterdayLogs(yR.data || []);
    goalsRowExists.current = !!goalsR.data;
    {
      const local = readLocalSlots(userId);
      const cloud = ((goalsR.data as any)?.meal_slots as string[] | null) ?? null;
      const cloudIsDefault = !cloud || !cloud.length || sameSlots(cloud, DEFAULT_SLOTS);
      if (goalsR.data && local && !sameSlots(local, DEFAULT_SLOTS) && cloudIsDefault) {
        // Egna måltider sparade lokalt innan målraden fanns: för över dem till molnet.
        setSlots(local);
        void supabase.from("nutrition_goals").update({ meal_slots: local } as any).eq("user_id", userId);
      } else if (cloud && cloud.length) {
        setSlots(cloud);
        writeLocalSlots(userId, cloud);
      } else if (local && local.length) {
        setSlots(local);
      }
    }
    if (goalsR.data) {
      setTargets({ kcal: goalsR.data.daily_kcal, protein_g: goalsR.data.protein_g, fat_g: goalsR.data.fat_g, carbs_g: goalsR.data.carbs_g, fiber_g: goalsR.data.fiber_g ?? null });
      setMicroTargets(pickMicros(goalsR.data));
      setWaterGoal(goalsR.data.water_goal_ml ?? 2000);
      // Molnet styr adaptiv-växeln (följer med mellan enheter); localStorage är offline-fallback.
      const cloudAdaptive = (goalsR.data as any).adaptive_tdee_enabled;
      if (typeof cloudAdaptive === "boolean") { writeAdaptiveEnabled(cloudAdaptive); setAdaptiveOn(cloudAdaptive); }
    }
    setHasGoals(!!goalsR.data);
    setLoaded(true);
    } catch { setLoadError(true); }
  }

  useEffect(() => { setLoaded(false); setLogs([]); load(); /* eslint-disable-next-line */ }, [userId, dateKey]);
  // Inställningar → Kost ändrar samma växel/mål – håll Kost i synk.
  useEffect(() => {
    const onAdaptive = () => setAdaptiveOn(readAdaptiveEnabled());
    const onGoals = () => { load(); };
    window.addEventListener(ADAPTIVE_CHANGED_EVENT, onAdaptive);
    window.addEventListener(NUTRITION_GOALS_SAVED_EVENT, onGoals);
    window.addEventListener(NUTRITION_FLUSHED_EVENT, onGoals);
    return () => { window.removeEventListener(ADAPTIVE_CHANGED_EVENT, onAdaptive); window.removeEventListener(NUTRITION_GOALS_SAVED_EVENT, onGoals); window.removeEventListener(NUTRITION_FLUSHED_EVENT, onGoals); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId, dateKey]);

  // Bara det senaste svaret för visat datum får sätta siffrorna.
  const burnSeq = useRef(0);
  const activeKcalSeq = useRef(0);
  function reloadBurned() {
    const seq = ++burnSeq.current;
    const failed = () => { if (seq === burnSeq.current) setBurned(0); };
    loadWorkoutBurned(userId, dateKey).then((v) => { if (seq === burnSeq.current) setBurned(v); }).catch(failed);
  }
  function reloadActiveKcal() {
    const seq = ++activeKcalSeq.current;
    loadStoredHealthDays(userId, 31)
      .then((rows) => {
        if (seq !== activeKcalSeq.current) return;
        const row = rows.find((r) => r.day === dateKey);
        setActiveKcal(row && row.activeCalories > 0 ? row.activeCalories : null);
      })
      .catch(() => { if (seq === activeKcalSeq.current) setActiveKcal(null); });
  }

  const feelKey = `grim-meal-feel:${userId}:${dateKey}`;
  useEffect(() => {
    let cancelled = false;
    let local: Record<string, string> = {};
    try { local = JSON.parse(localStorage.getItem(feelKey) || "{}"); } catch { /* ignore */ }
    setFeelings(local);
    (supabase as any).from("meal_feelings").select("meal_type, feeling").eq("user_id", userId).eq("log_date", dateKey)
      .then(async ({ data, error }: any) => {
        if (cancelled || error) return;
        const remote: Record<string, string> = {};
        for (const r of data || []) remote[r.meal_type] = r.feeling;
        // Migrate old locally stored feelings once
        const toMigrate = Object.entries(local).filter(([m]) => !remote[m]);
        if (toMigrate.length) {
          await (supabase as any).from("meal_feelings").upsert(
            toMigrate.map(([meal_type, feeling]) => ({ user_id: userId, log_date: dateKey, meal_type, feeling })),
            { onConflict: "user_id,log_date,meal_type" },
          );
          for (const [m, f] of toMigrate) remote[m] = f;
        }
        try { localStorage.removeItem(feelKey); } catch { /* ignore */ }
        if (!cancelled) setFeelings(remote);
      });
    reloadBurned();
    reloadActiveKcal();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [feelKey, userId, dateKey]);

  // Kost hålls monterad: Förbränt ska följa klarmarkerade pass, offlinekön och ny vikt/kön/ålder i profilen.
  useEffect(() => {
    const onChange = () => reloadBurned();
    const events = [WORKOUTS_CHANGED_EVENT, OFFLINE_FLUSHED_EVENT, PROFILE_UPDATED_EVENT, WEIGHT_CHANGED_EVENT];
    for (const ev of events) window.addEventListener(ev, onChange);
    return () => { for (const ev of events) window.removeEventListener(ev, onChange); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId, dateKey]);
  // När fliken visas igen: hämta Förbränt och Aktiva kcal för visat datum (första visningen sköts av effekten ovan).
  const wasActive = useRef(active);
  useEffect(() => {
    const was = wasActive.current;
    wasActive.current = active;
    if (active && !was) { reloadBurned(); reloadActiveKcal(); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active]);

  function setFeeling(meal: string, k: string | null) {
    hapticLight();
    setFeelings((prev) => {
      const next = { ...prev };
      if (k) next[meal] = k; else delete next[meal];
      return next;
    });
    const t = (supabase as any).from("meal_feelings");
    const p = k
      ? t.upsert({ user_id: userId, log_date: dateKey, meal_type: meal, feeling: k, updated_at: new Date().toISOString() }, { onConflict: "user_id,log_date,meal_type" })
      : t.delete().eq("user_id", userId).eq("log_date", dateKey).eq("meal_type", meal);
    p.then(({ error }: any) => { if (error) toast({ title: "Kunde inte spara känslan", variant: "destructive" }); });
  }

  const allSlots = useMemo(() => {
    const extras = Array.from(new Set(logs.map((l) => l.meal_type))).filter((m) => !slots.includes(m));
    return [...slots, ...extras];
  }, [slots, logs]);

  // Kostposter utanför gränserna räknas inte i totalerna (visas märkta i listan).
  const plausibleLogs = useMemo(() => logs.filter((l) => isPlausibleMealLog(l)), [logs]);
  const totals = useMemo(() => ({
    kcal: plausibleLogs.reduce((s, l) => s + Number(l.kcal), 0),
    protein: plausibleLogs.reduce((s, l) => s + Number(l.protein_g), 0),
    fat: plausibleLogs.reduce((s, l) => s + Number(l.fat_g), 0),
    carbs: plausibleLogs.reduce((s, l) => s + Number(l.carbs_g), 0),
    fiber: plausibleLogs.reduce((s, l) => s + Number(l.fiber_g || 0), 0),
  }), [plausibleLogs]);

  // Hemskärmswidget: skriv dagens totaler när de ändras (bara för idag).
  useEffect(() => {
    if (!loaded || dateKey !== toLocalDateKey(new Date())) return;
    syncWidgetNutrition({
      date: dateKey, kcal: totals.kcal, burned: burned || 0, targetKcal: targets.kcal,
      protein: totals.protein, fat: totals.fat, carbs: totals.carbs,
      targetProtein: targets.protein_g, targetFat: targets.fat_g, targetCarbs: targets.carbs_g,
    });
    void syncWidgetWeek(userId);
  }, [loaded, dateKey, totals, burned, targets, userId]);

  const microTotals = useMemo(() => {
    const out: Micros = {};
    for (const m of MICROS) {
      const vals = logs.map((l: any) => l[m.key]).filter((v) => v != null);
      if (vals.length) out[m.key] = vals.reduce((a: number, v: any) => a + Number(v), 0);
    }
    return out;
  }, [logs]);

  /** Copy yesterday's logged items (optionally only one meal) to the shown day. */
  async function copyFromYesterday(meal?: string, skipConfirm = false) {
    await exclusive(`copy:${dateKey}:${meal ?? "*"}`, () => copyFromYesterdayInner(meal, skipConfirm));
  }
  async function copyFromYesterdayInner(meal?: string, skipConfirm = false) {
    const rows = yesterdayLogs.filter((r) => !meal || r.meal_type === meal);
    if (rows.length === 0) { toast({ title: meal ? `Inget loggat i ${meal} igår` : "Inget loggat igår" }); return; }
    const label = meal ? `${meal} (${rows.length} livsmedel)` : `alla ${rows.length} livsmedel`;
    // Direktknappen hoppar över bekräftelsen – ångra-notisen räcker.
    if (!skipConfirm && !window.confirm(`Kopiera ${label} från igår?`)) return;
    const insert = rows.map(({ id, created_at, ...r }: any) => ({ ...r, log_date: dateKey }));
    const { data, error } = await insertMealLogs(insert);
    if (error) { toast({ title: "Kunde inte kopiera", description: friendlyError(error), variant: "destructive" }); return; }
    load();
    const ids = (data || []).map((d) => d.id);
    showUndoToast(`Kopierade ${rows.length} livsmedel från igår`, async () => {
      if (ids.length) await deleteMealLogs(ids);
      load();
    });
  }

  async function persistSlots(next: string[]) {
    setSlots(next);
    writeLocalSlots(userId, next);
    // Utan målrad sparas måltiderna bara lokalt: en upsert skulle skapa en rad med
    // standardmål och dölja att målen är standardvärden.
    if (!goalsRowExists.current) return;
    const { error } = await supabase.from("nutrition_goals").update({ meal_slots: next } as any).eq("user_id", userId);
    if (error && !isNetworkError(error)) toast({ title: "Kunde inte spara måltider", description: friendlyError(error), variant: "destructive" });
  }

  function handleAddMeal(name: string) {
    if (allSlots.includes(name)) { toast({ title: "Måltiden finns redan" }); return; }
    persistSlots([...slots, name]);
  }

  async function handleRename(idx: number, name: string) {
    const current = slots[idx];
    if (name === current) return;
    // Posterna byter namn först; misslyckas det behåller vi det gamla namnet så att inget blir föräldralöst.
    if (typeof navigator !== "undefined" && navigator.onLine === false) {
      toast({ title: "Kräver nätanslutning", description: "Anslut till nätet för att byta namn på en måltid.", variant: "destructive" });
      return;
    }
    const { error } = await supabase.from("meal_logs").update({ meal_type: name }).eq("user_id", userId).eq("meal_type", current);
    if (error) {
      toast({ title: "Kunde inte byta namn", description: friendlyError(error), variant: "destructive" });
      return;
    }
    renamePendingMealType(userId, current, name);
    const next = [...slots];
    next[idx] = name;
    await persistSlots(next);
    load();
  }

  async function deleteSlot(idx: number) {
    const name = slots[idx];
    const dayRows = logs.filter((l) => l.meal_type === name);
    const hasLogs = dayRows.length > 0;
    if (hasLogs && !window.confirm(`Ta bort "${name}"? Alla livsmedel du loggat under denna måltid ${isToday ? "idag" : "den här dagen"} tas också bort. Andra dagar påverkas inte.`)) return;
    if (!hasLogs && !window.confirm(`Ta bort "${name}"?`)) return;
    const prevSlots = slots;
    // Bara den visade dagens poster tas bort (inte samma måltid på andra dagar), inklusive poster i offlinekön.
    const removedRows: any[] = dayRows.map((r) => ({ ...r }));
    persistSlots(slots.filter((_, i) => i !== idx));
    if (hasLogs) {
      const { error } = await deleteMealLogs(removedRows.map((r) => r.id));
      if (error) { toast({ title: "Kunde inte ta bort posterna", description: friendlyError(error), variant: "destructive" }); }
      load();
    }
    showUndoToast(`Måltiden "${name}" borttagen`, async () => {
      persistSlots(prevSlots);
      if (removedRows.length > 0) {
        await insertMealLogs(removedRows);
        load();
      }
    });
  }

  function onDragEnd(e: DragEndEvent) {
    const { active, over } = e;
    if (!over || active.id === over.id) return;
    const oldIdx = slots.indexOf(String(active.id));
    const newIdx = slots.indexOf(String(over.id));
    if (oldIdx < 0 || newIdx < 0) return;
    persistSlots(arrayMove(slots, oldIdx, newIdx));
  }

  async function addLog(meal: string, item: PickedItem, keepOpen = false) {
    if (!firstClick(`add:${dateKey}:${meal}:${item.name}:${item.amount}:${item.unit}`)) return;
    const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    const isUuid = typeof item.id === "string" && UUID_RE.test(item.id);
    const { error } = await insertMealLogs({
      user_id: userId, log_date: dateKey, meal_type: meal, item_name: item.name,
      amount: item.amount, unit: item.unit,
      kcal: item.kcal, protein_g: item.protein_g, fat_g: item.fat_g, carbs_g: item.carbs_g,
      fiber_g: item.fiber_g || 0,
      ...(item.micros || {}),
      nova_group: item.nova_group ?? null,
      sugar_g: item.sugar_g ?? null,
      food_id: item.source === "food" && isUuid ? item.id : null,
      custom_food_id: item.source === "custom_food" && isUuid ? item.id : null,
      recipe_id: item.source === "recipe" && isUuid ? item.id : null,
    });
    if (error) toast({ title: "Fel", description: friendlyError(error), variant: "destructive" });
    else if (keepOpen) { load(); }
    else { setPicker(null); setCuratedTargetMeal(null); setCuratedOpen(false); load(); }
  }

  async function removeLog(id: string) {
    const local: any = logs.find((l) => l.id === id);
    const { data: rows } = local ? { data: [local] } : await supabase.from("meal_logs").select("*").eq("id", id);
    const row: any = rows?.[0];
    const { error } = await deleteMealLogs([id]);
    if (error) { toast({ title: "Kunde inte ta bort", description: "Kontrollera anslutningen och försök igen.", variant: "destructive" }); return; }
    setLogs((prev) => prev.filter((l) => l.id !== id));
    load();
    if (row) {
      showUndoToast(`"${row.item_name}" borttagen`, async () => {
        await insertMealLogs(row);
        load();
      });
    }
  }

  function shiftDay(n: number) {
    const d = new Date(date); d.setDate(d.getDate() + n); setDate(d);
  }

  const isToday = dateKey === toLocalDateKey(new Date());
  // Genvägar från Hem: läses varje gång Kost visas, inte bara första gången vyn laddas.
  useEffect(() => {
    if (!loaded || !active) return;
    const action = sessionStorage.getItem("grim_nutrition_action");
    if (!action) return;
    sessionStorage.removeItem("grim_nutrition_action");
    if (action === "food") {
      const slot = slotForNow();
      setPicker(allSlots.find((meal) => meal.toLowerCase() === slot) || allSlots[0] || slot);
    } else if (action === "weight") {
      // Översikten byter till Vikt och fokuserar fältet när det finns i sidan.
      try { sessionStorage.setItem("grim_nutrition_insights_tab", "weight"); } catch { /* ignore */ }
      setWeightIntent((n) => n + 1);
    }
  }, [loaded, allSlots, active]);
  const dateLabel = date.toLocaleDateString("sv-SE", { weekday: "long", day: "numeric", month: "long" });

  return (
    <div className="space-y-4">
      {loadError && <div role="alert" className="space-y-2"><p className="text-sm text-muted-foreground">Dagens kost kunde inte hämtas. Det betyder inte att dina måltider är tomma.</p><Button variant="outline" size="sm" onClick={() => void load()}>Försök igen</Button></div>}
      <div className="flex items-center justify-between">
        <button onClick={() => shiftDay(-1)} className="w-9 h-9 icon-round hover:bg-muted/60 transition-colors"><ChevronLeft className="w-5 h-5" /></button>
        <div className="min-w-0 flex-1 text-center px-1">
          <p className="font-serif font-bold text-lg first-letter:uppercase">{dateLabel}</p>
          {!isToday && <button onClick={() => setDate(new Date())} className="text-[10px] text-primary font-bold">Gå till idag</button>}
          {dateKey > toLocalDateKey(new Date()) && <p className="text-[10px] text-destructive font-semibold">Framtida dag – det du loggar här räknas inte förrän dagen kommit</p>}
        </div>
        <button onClick={() => shiftDay(1)} className="w-9 h-9 shrink-0 icon-round hover:bg-muted/60 transition-colors"><ChevronRight className="w-5 h-5" /></button>
        <Sheet open={toolsOpen} onOpenChange={setToolsOpen}>
          <SheetTrigger asChild>
            <Button data-tour="nutrition-add-meal" variant="ghost" size="icon" className="shrink-0 rounded-full" aria-label="Kostmeny" title="Kostmeny">
              <MoreHorizontal className="w-5 h-5" />
            </Button>
          </SheetTrigger>
          <SheetContent side="bottom" aria-describedby={undefined} className="mx-auto max-w-lg rounded-t-2xl max-h-[85dvh] overflow-y-auto pb-[calc(1rem+var(--grim-bottom-safe,env(safe-area-inset-bottom,0px)))] motion-reduce:animate-none motion-reduce:transition-none">
            <div className="mx-auto mb-4 h-1 w-10 rounded-full bg-muted" aria-hidden="true" />
            <SheetHeader><SheetTitle className="font-sans">Kostmeny</SheetTitle></SheetHeader>
            <div className="mt-5 space-y-4">
              <section className="space-y-1">
                <h3 className="px-3 text-xs font-semibold text-muted-foreground">Mål & inställningar</h3>
                <Button variant="ghost" data-tour="nutrition-goals" className="w-full justify-start min-h-12 gap-3" onClick={() => { setToolsOpen(false); setGoalsOpen(true); }}><Target className="w-4 h-4" /> Näringsmål</Button>
                <div className="flex items-center gap-3 px-3 min-h-12">
                  <TrendingUp className="w-4 h-4 shrink-0" /><label htmlFor="nutrition-adaptive-toggle" className="flex-1 text-sm font-medium">Adaptiv förbrukning</label>
                  <Switch id="nutrition-adaptive-toggle" checked={adaptiveOn} onCheckedChange={(v) => { setAdaptiveOn(v); setAdaptiveEnabledEverywhere(userId, v, hasGoals); }} />
                </div>
              </section>
              <section className="space-y-1 border-t border-border pt-4">
                <h3 className="px-3 text-xs font-semibold text-muted-foreground">Verktyg & snabbval</h3>
                <Button variant="ghost" className="w-full justify-start min-h-12 gap-3 whitespace-normal text-left" onClick={() => { setToolsOpen(false); hapticLight(); setPastOpen(true); }}><CopyPlus className="w-4 h-4 shrink-0" /> Kopiera från senaste veckan</Button>
                <Button variant="ghost" className="w-full justify-start min-h-12 gap-3" onClick={() => { setToolsOpen(false); setAddNameOpen(true); }}><Plus className="w-4 h-4" /> Lägg till måltid</Button>
                {isHonorary && <Button variant="ghost" className="w-full justify-start min-h-12 gap-3" onClick={() => { setToolsOpen(false); setDayAiOpen(true); }}><Sparkles className="w-4 h-4" /> Beskriv dagen med AI</Button>}
              </section>
              <section className="space-y-1 border-t border-border pt-4">
                <h3 className="px-3 text-xs font-semibold text-muted-foreground">Bibliotek</h3>
                <Button variant="ghost" data-tour="nutrition-recipes" className="w-full justify-start min-h-12 gap-3" onClick={() => { setToolsOpen(false); setCuratedTargetMeal(null); setCuratedOpen(true); }}><ChefHat className="w-4 h-4" /> Recept</Button>
                <Button variant="ghost" className="w-full justify-start min-h-12 gap-3" onClick={() => { setToolsOpen(false); setTemplatesOpen(true); }}><Bookmark className="w-4 h-4" /> Måltidsmallar</Button>
              </section>
            </div>
          </SheetContent>
        </Sheet>
      </div>
      <CopyFromPastDialog open={pastOpen} onOpenChange={setPastOpen} userId={userId} dateKey={dateKey} onCopied={load} />


      <div className="card-soft p-4 space-y-4">
        <div data-tour="nutrition-rings">
          {!loaded ? <div className={`h-64 rounded-2xl bg-muted/40 ${loadError ? "" : "animate-pulse"}`} aria-label={loadError ? "Kostdata kunde inte hämtas" : "Laddar kostdata"} /> : <NutritionHero kcal={totals.kcal} burned={burned} protein={totals.protein} fat={totals.fat} carbs={totals.carbs} fiber={totals.fiber} targets={targets} micros={microTotals} quality={foodQualityScore(logs)} microTargets={microTargets} />}
          {loaded && activeKcal != null && (
            <div className="mt-2 flex items-center justify-between rounded-xl border border-border bg-card px-3 py-2" aria-label="Aktiva kalorier">
              <span className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground"><Flame className="h-4 w-4" />Aktiva kcal</span>
              <span className="text-sm font-bold">{activeKcal.toLocaleString("sv-SE")} <span className="text-[11px] font-normal text-muted-foreground">från hälsoappen</span></span>
            </div>
          )}
          {loaded && !hasGoals && <p className="text-[11px] text-muted-foreground text-center mt-2">Standardmål 2000 kcal, inte ett personligt beräknat behov. Du kan registrera måltider direkt utan kroppsdata. Personliga mål är valfria under <b>Kostmeny → Näringsmål</b>.</p>}
        </div>

        {loaded && <AdaptiveTdeeCard userId={userId} currentKcal={targets.kcal} hasGoals={hasGoals} onApplied={load} enabled={adaptiveOn} />}

        <FastingWidget userId={userId} />

        {loaded && (
        <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
          <SortableContext items={slots} strategy={verticalListSortingStrategy}>
            <div className="space-y-3">
              {allSlots.map((meal, idx) => {
                const isCustom = idx < slots.length;
                const ml = logs.filter((l) => l.meal_type === meal);
                const mealKcal = ml.filter((l) => isPlausibleMealLog(l)).reduce((s, l) => s + Number(l.kcal), 0);
                return (
                  <SortableMeal
                    key={meal}
                    meal={meal}
                    isCustom={isCustom}
                    logs={ml}
                    mealKcal={mealKcal}
                    onAdd={() => { hapticLight(); setPicker(meal); }}
                    onScan={isHonorary ? () => setScanMeal({ meal, date: dateKey }) : undefined}
                    onRename={() => setRenameIdx(idx)}
                    onDelete={() => deleteSlot(idx)}
                    onRemoveLog={removeLog}
                    onEditLog={(l) => setEditingLog(l)}
                    onQuickLog={() => { hapticLight(); setQuickMeal(meal); }}
                    onSaveTemplate={ml.length > 0 ? () => saveMealAsTemplate(meal) : undefined}
                    budget={(MEAL_SHARE[meal.toLowerCase()] ?? 0.15) * targets.kcal}
                    feeling={feelings[meal]}
                    onFeeling={(k) => setFeeling(meal, k)}
                    onCopyYesterday={() => { hapticLight(); setPastOpen(true); }}
                    yesterdayCount={yesterdayLogs.filter((r) => r.meal_type === meal).length}
                    onSameAsYesterday={() => { hapticLight(); copyFromYesterday(meal, true); }}
                  />
                );
              })}
            </div>
          </SortableContext>
        </DndContext>
        )}


      </div>

      {/* Upprepade måltider: ett tryck från egen historik (MFP/Lifesum-stil), under dagens måltider. */}
      {loaded && !loadError && <DayGoalSuggestions key={dateKey} userId={userId} dateKey={dateKey} slots={allSlots} hasGoals={hasGoals} onSaved={() => void load()} remaining={{ kcal: targets.kcal - totals.kcal, protein_g: targets.protein_g - totals.protein, fat_g: Math.max(0, targets.fat_g - totals.fat), carbs_g: Math.max(0, targets.carbs_g - totals.carbs) }} shortcuts={<>
        <Button variant="outline" className="min-h-12 h-auto rounded-lg px-3 justify-start gap-2 whitespace-normal text-left text-xs" onClick={() => { setCuratedTargetMeal(null); setCuratedOpen(true); }}><ChefHat className="h-4 w-4 shrink-0" /> Recept</Button>
        <Button variant="outline" className="min-h-12 h-auto rounded-lg px-3 justify-start gap-2 whitespace-normal text-left text-xs" onClick={() => setTemplatesOpen(true)}><Bookmark className="h-4 w-4 shrink-0" /> Måltidsmallar</Button>
        <Button variant="outline" className="min-h-12 h-auto rounded-lg px-3 justify-start gap-2 whitespace-normal text-left text-xs" onClick={() => setAddNameOpen(true)}><Plus className="h-4 w-4 shrink-0" /> Lägg till måltid</Button>
      </>} />}
      {loaded && (() => {
        const want = slotForNow();
        const quickSlot = allSlots.find((m) => m.toLowerCase() === want) || allSlots[0] || want;
        return (
          <div className="space-y-3 py-3 border-t border-border" data-tour="nutrition-quick-repeat">
            <MealSuggestions
              key={`${dateKey}:${quickSlot}:${logs.length}`}
              userId={userId}
              meal={quickSlot}
              onPick={(item) => { hapticLight(); void addLog(quickSlot, item, true); }}
              onPickMany={async (items) => {
                hapticLight();
                for (const it of items) await addLog(quickSlot, it, true);
                toast({ title: `Loggade ${items.length} livsmedel i ${quickSlot}` });
              }}
            />
            <div className="flex gap-1.5">
              <Button variant="outline" onClick={() => setTemplatesOpen(true)} className="flex-1 px-2 text-xs"><Bookmark className="w-3 h-3" /> Mallar</Button>
              <Button variant="outline" onClick={() => { hapticLight(); setPastOpen(true); }} className="flex-1 px-2 text-xs"><CopyPlus className="w-3 h-3" /> Senaste veckan</Button>
              <Button onClick={() => { hapticLight(); setPicker(quickSlot); }} className="flex-1 px-2 text-xs"><Plus className="w-3 h-3" /> {logs.length === 0 ? `Logga ${quickSlot}` : "Sök"}</Button>
            </div>
          </div>
        );
      })()}

      {isHonorary && (
        <DayFoodDialog
          open={dayAiOpen}
          onOpenChange={setDayAiOpen}
          slots={allSlots}
          dateKey={dateKey}
          onConfirm={async (rows) => {
            const insert = rows.map(({ meal, offset, item }) => {
              const d = new Date(dateKey + "T00:00:00"); d.setDate(d.getDate() + offset);
              return {
                user_id: userId, log_date: toLocalDateKey(d), meal_type: meal, item_name: item.name.trim() || "Livsmedel",
                amount: item.amount, unit: item.unit || "g",
                kcal: item.kcal, protein_g: item.protein_g, fat_g: item.fat_g, carbs_g: item.carbs_g, fiber_g: item.fiber_g || 0,
                food_id: item.food_id, custom_food_id: item.custom_food_id, recipe_id: item.recipe_id,
                nova_group: item.nova_group ?? null, ...(item.micros || {}),
              };
            });
            const { data, error } = await insertMealLogs(insert as any);
            if (error) { toast({ title: "Kunde inte spara", description: friendlyError(error), variant: "destructive" }); return; }
            // Lär appen användarens portioner och vanligaste livsmedel.
            for (const r of rows) {
              if (r.item.unit === "g" && r.item.amount > 0 && r.item.amount <= 5000 && Math.abs(r.item.amount - r.aiAmount) >= 1) {
                const name_lower = r.item.name.trim().toLowerCase().slice(0, 120);
                void (supabase as any).from("food_portion_memory").upsert({ user_id: userId, name_lower, grams: r.item.amount }, { onConflict: "user_id,name_lower" });
              }
              const src = r.item.food_id ? "food" : r.item.custom_food_id ? "custom_food" : r.item.recipe_id ? "recipe" : null;
              const id = r.item.food_id || r.item.custom_food_id || r.item.recipe_id;
              if (src && id) void supabase.rpc("bump_food_usage", { p_source: src, p_food_id: id });
            }
            setDayAiOpen(false);
            load();
            const ids = (data || []).map((d) => d.id);
            showUndoToast(`Loggade ${ids.length} livsmedel`, async () => {
              if (ids.length) await deleteMealLogs(ids);
              load();
            });
          }}
        />
      )}

      <WaterTracker userId={userId} dateKey={dateKey} goalMl={waterGoal} />

      <Suspense fallback={null}><NutritionInsights userId={userId} dateKey={dateKey} targets={targets} refreshKey={logs.length + Math.round(totals.kcal)} active={active} weightIntent={weightIntent} /></Suspense>

      <AIFoodScanDialog
        open={!!scanMeal}
        meal={scanMeal?.meal}
        onOpenChange={value => { if (!value) setScanMeal(null); }}
        onPickMany={async (items, sources) => {
          if (!scanMeal) throw new Error("Välj måltid igen.");
          const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
          if (!items.length || items.some(item => !isPlausibleMealLog(item))) throw new Error("Kontrollera mängderna före loggning.");
          const { data, error } = await insertMealLogs(items.map((item, index) => ({
            user_id: userId, log_date: scanMeal.date, meal_type: scanMeal.meal, item_name: item.name,
            amount: item.amount, unit: item.unit, kcal: item.kcal, protein_g: item.protein_g,
            fat_g: item.fat_g, carbs_g: item.carbs_g, fiber_g: item.fiber_g ?? 0,
            food_id: item.source === "food" && uuid.test(item.id) ? item.id : null,
            custom_food_id: item.source === "custom_food" && uuid.test(item.id) ? item.id : null,
            nutrition_source: sources[index] === "label" ? "ai" : sources[index],
          })));
          if (error || !data?.length) throw new Error("Måltiden kunde inte sparas. Dina val finns kvar; försök igen.");
          const ids = data.map(row => row.id);
          void load();
          showUndoToast(`Loggade ${items.length} livsmedel i ${scanMeal.meal}`, async () => {
            const removed = await deleteMealLogs(ids);
            if (removed.error) throw removed.error;
            void load();
          });
        }}
      />
      <FoodPickerDialog
        open={!!picker}
        onOpenChange={(v) => !v && setPicker(null)}
        userId={userId}
        meal={picker}
        onPick={(item, opts) => picker && addLog(picker, item, !!opts?.keepOpen)}
        onEditRecipe={(id) => { setPicker(null); setEditingRecipeId(id); setRecipeOpen(true); }}
      />
      <RecipeEditor
        open={recipeOpen}
        onOpenChange={(v) => { setRecipeOpen(v); if (!v) { setEditingRecipeId(null); setTemplateRecipe(null); } }}
        userId={userId}
        onSaved={load}
        initialRecipeId={editingRecipeId}
        templateRecipe={templateRecipe}
      />
      <CuratedRecipesDialog
        open={curatedOpen}
        onOpenChange={(v) => { setCuratedOpen(v); if (!v) setCuratedTargetMeal(null); }}
        isHonorary={isHonorary}
        userId={userId}
        onCreateOwn={() => setRecipeOpen(true)}
        onEdit={(t) => {
          if ("ownId" in t) { setTemplateRecipe(null); setEditingRecipeId(t.ownId); }
          else { setEditingRecipeId(null); setTemplateRecipe(t.template); }
          setRecipeOpen(true);
        }}
        onPick={(item) => {
          if (curatedTargetMeal) {
            addLog(curatedTargetMeal, item);
          } else {
            setPendingRecipe(item);
            setCuratedOpen(false);
          }
        }}
      />

      {pendingRecipe && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 px-4" onClick={() => setPendingRecipe(null)}>
          <div className="card-soft w-full sm:max-w-sm p-4 space-y-3" onClick={(e) => e.stopPropagation()}>
            <div>
              <p className="font-bold text-lg">Lägg till i måltid</p>
              <p className="text-xs text-muted-foreground truncate">{pendingRecipe.name}</p>
            </div>
            <div className="space-y-2 max-h-[60vh] overflow-y-auto">
              {allSlots.map((meal) => (
                <button
                  key={meal}
                  onClick={() => { const it = pendingRecipe; setPendingRecipe(null); addLog(meal, it); }}
                  className="w-full text-left px-4 py-3 rounded-2xl bg-secondary text-sm font-semibold first-letter:uppercase hover:bg-muted transition-colors"
                >
                  {meal}
                </button>
              ))}
            </div>
            <button onClick={() => setPendingRecipe(null)} className="w-full py-2 text-xs text-muted-foreground">Avbryt</button>
          </div>
        </div>
      )}

      <NutritionGoalsDialog open={goalsOpen} onOpenChange={setGoalsOpen} userId={userId} onSaved={() => { void load(); notifyGoalsSaved(); }} />
      <MealTemplatesDialog
        open={templatesOpen}
        onClose={() => setTemplatesOpen(false)}
        userId={userId}
        currentMealSlots={allSlots}
        currentDayItemsBySlot={Object.fromEntries(allSlots.map((s) => [s, logs.filter((l) => l.meal_type === s)]))}
        onApplied={load}
        dateKey={dateKey}
      />
      <MealNameDialog
        open={addNameOpen}
        onOpenChange={setAddNameOpen}
        title="Ny måltid"
        existing={allSlots}
        onSave={handleAddMeal}
      />
      <MealNameDialog
        open={renameIdx !== null}
        onOpenChange={(v) => !v && setRenameIdx(null)}
        title="Byt namn på måltid"
        initial={renameIdx !== null ? slots[renameIdx] : ""}
        existing={allSlots}
        onSave={(name) => { if (renameIdx !== null) handleRename(renameIdx, name); setRenameIdx(null); }}
      />

      {editingLog && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 px-4" onClick={() => setEditingLog(null)}>
          <div className="card-soft w-full sm:max-w-sm p-4 space-y-4" onClick={(e) => e.stopPropagation()}>
            <div>
              <p className="font-bold text-lg">Redigera livsmedel</p>
              <p className="text-xs text-muted-foreground truncate">{editingLog.item_name}</p>
            </div>
            <div className="space-y-1">
              <label className="text-xs font-bold">Mängd ({editingLog.unit})</label>
              <input
                type="text"
                inputMode="decimal"
                onFocus={(e) => e.currentTarget.select()}
                onKeyDown={(e) => { if (e.key === "Enter") requestEditSave(); }}
                value={editAmount}
                onChange={(e) => setEditAmount(e.target.value)}
                className="w-full input-soft"
                aria-invalid={!!editAmountError || undefined}
                autoFocus
              />
              <FieldError error={editAmountError} />
              {(() => {
                const n = parseFloat(editAmount.replace(",", "."));
                const oldAmt = Number(editingLog.amount) || 1;
                const f = isFinite(n) && n > 0 ? n / oldAmt : 0;
                if (!f || editAmountError) return null;
                return (
                  <p className="text-[10px] text-muted-foreground tabular-nums pt-1">
                    {Math.round(Number(editingLog.kcal) * f)} kcal · Protein {(Number(editingLog.protein_g) * f).toFixed(0)} g · Fett {(Number(editingLog.fat_g) * f).toFixed(0)} g · Kolhydrater {(Number(editingLog.carbs_g) * f).toFixed(0)} g
                  </p>
                );
              })()}
            </div>
            <div className="space-y-1.5">
              <p className="text-xs font-bold flex items-center gap-1"><ArrowRightLeft className="w-3 h-3" /> Flytta till</p>
              <div className="flex flex-wrap gap-1.5">
                {allSlots.filter((m) => m !== editingLog.meal_type).map((m) => (
                  <button key={m} onClick={() => moveLog(m)} className="px-3 py-1.5 rounded-full bg-secondary text-xs font-semibold first-letter:uppercase hover:bg-muted">{m}</button>
                ))}
              </div>
              <p className="text-xs font-bold flex items-center gap-1 pt-1"><Copy className="w-3 h-3" /> Kopiera till</p>
              <div className="flex flex-wrap gap-1.5">
                {!isToday && <button onClick={() => copyLogTo(0)} className="px-3 py-1.5 rounded-full bg-secondary text-xs font-semibold hover:bg-muted">Idag</button>}
                <button onClick={() => copyLogTo(1)} className="px-3 py-1.5 rounded-full bg-secondary text-xs font-semibold hover:bg-muted">Nästa dag</button>
              </div>
            </div>
            <div className="flex gap-2">
              <button onClick={deleteEditLog} className="flex-1 py-2 rounded-full bg-destructive/10 text-destructive text-xs font-bold flex items-center justify-center gap-1">
                <Trash2 className="w-3.5 h-3.5" /> Ta bort
              </button>
              <button onClick={requestEditSave} disabled={!!editAmountError} className="flex-1 pill-btn-primary py-2 text-xs disabled:opacity-50">
                Spara
              </button>
            </div>
            <button onClick={() => setEditingLog(null)} className="w-full py-1 text-xs text-muted-foreground">Avbryt</button>
          </div>
        </div>
      )}
      {quickMeal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 px-4" onClick={() => setQuickMeal(null)}>
          <div className="card-soft w-full sm:max-w-sm p-4 space-y-3" onClick={(e) => e.stopPropagation()}>
            <div>
              <p className="font-bold text-lg flex items-center gap-1.5"><Zap className="w-4 h-4 text-primary" /> Snabbpost</p>
              <p className="text-xs text-muted-foreground first-letter:uppercase">{quickMeal} · Ange bara kalorier om du inte vet mer</p>
            </div>
            <input className="w-full input-soft" placeholder="Anteckning (t.ex. Lunch på stan)" value={quick.name} onChange={(e) => setQuick({ ...quick, name: e.target.value })} />
            <input className="w-full input-soft text-lg font-bold" inputMode="decimal" placeholder="Kalorier (kcal)" autoFocus value={quick.kcal}
              onChange={(e) => setQuick({ ...quick, kcal: e.target.value })} onKeyDown={(e) => { if (e.key === "Enter") requestQuickSave(); }} />
            <FieldError error={quick.kcal.trim() ? quickErrs.kcal : null} />
            <div className="grid grid-cols-3 gap-2">
              {([["protein", "Protein g"], ["fat", "Fett g"], ["carbs", "Kolh. g"]] as const).map(([k, l]) => (
                <div key={k} className="min-w-0"><input className="input-soft w-full text-sm" inputMode="decimal" placeholder={l} value={quick[k]} onChange={(e) => setQuick({ ...quick, [k]: e.target.value })} /><FieldError error={quickErrs[k]} /></div>
              ))}
            </div>
            <FieldError error={quickErrs.macros} />
            <div className="flex flex-wrap gap-1.5">
              {["100", "250", "400", "600", "800"].map((k) => (
                <button key={k} onClick={() => setQuick({ ...quick, kcal: k })} className={`px-2.5 py-1 text-[11px] font-bold rounded-full ${quick.kcal === k ? "bg-primary text-primary-foreground" : "bg-secondary"}`}>{k} kcal</button>
              ))}
            </div>
            <div className="flex gap-2">
              <button onClick={() => setQuickMeal(null)} className="flex-1 pill-btn-ghost py-2 text-xs">Avbryt</button>
              <Button onClick={requestQuickSave} disabled={quickHasErrors || quickSaving} className="flex-1">{quickSaving ? "Sparar…" : "Spara"}</Button>
            </div>
          </div>
        </div>
      )}
      <ConfirmValueDialog message={valueConfirm?.msg ?? null} onConfirm={() => { const r = valueConfirm?.run; setValueConfirm(null); r?.(); }} onCancel={() => setValueConfirm(null)} />
    </div>
  );
}
