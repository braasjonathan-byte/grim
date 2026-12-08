import { useCallback, useEffect, useState } from "react";
import { Activity, Loader2 } from "lucide-react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { toast } from "sonner";
import {
  checkHealthAccess,
  isHealthSupported,
  readHealthWorkouts,
  recordHealthSyncError,
  type HealthWorkout,
} from "@/lib/healthSync";
import { findImportedHealthWorkouts, healthWorkoutDayKey, importHealthWorkouts } from "@/lib/healthWorkoutImport";
import { Capacitor } from "@capacitor/core";
import { friendlyError } from "@/lib/friendlyError";

const DISMISS_KEY = "grim_health_prompt_dismissed";

const loadDismissed = (userId: string): Set<string> => {
  try {
    const raw = localStorage.getItem(`${DISMISS_KEY}:${userId}`);
    return new Set(raw ? (JSON.parse(raw) as string[]) : []);
  } catch {
    return new Set();
  }
};

const saveDismissed = (userId: string, keys: Set<string>) => {
  try {
    localStorage.setItem(`${DISMISS_KEY}:${userId}`, JSON.stringify([...keys].slice(-200)));
  } catch {
    /* ignore */
  }
};

/** Korta promenader (< 3 km) frågas inte om – de kan läggas till manuellt från hämtade pass. */
export const isShortWalk = (w: HealthWorkout) =>
  (/walk/i.test(w.type || "") || /promenad/i.test(w.label || "")) && (w.distanceKm ?? 0) < 3;

const DEMO_WORKOUT: HealthWorkout = {
  key: "samsung-health-preview",
  start: new Date(Date.now() - 42 * 60 * 1000).toISOString(),
  end: new Date().toISOString(),
  type: "running",
  label: "Löpning",
  source: "Samsung Health",
  minutes: 42,
  distanceKm: 7.12,
  calories: 486,
  steps: 8_421,
  avgHeartRate: 151,
  maxHeartRate: 174,
};

/** Frågar vid appstart om nya pass från hälsoappen ska registreras i Grim. */
const HealthWorkoutPrompt = ({ userId, preview = false }: { userId: string; preview?: boolean }) => {
  const [pending, setPending] = useState<HealthWorkout[]>([]);
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (preview) {
      setPending([DEMO_WORKOUT]);
      setOpen(true);
      return;
    }
    if (!userId || !isHealthSupported()) return;
    let cancelled = false;
    let reading = false;
    const scan = async () => {
      if (cancelled || reading || document.hidden) return;
      reading = true;
      try {
        if (!(await checkHealthAccess(true)).workouts) return;
        const list = await readHealthWorkouts(7);
        if (cancelled || list.length === 0) return;
        const imported = await findImportedHealthWorkouts(userId, list);
        const dismissed = loadDismissed(userId);
        // Svarade användaren «Nej tack» på passet medan en annan app var bas, ska det inte komma tillbaka under ny nyckel.
        const wasDismissed = (w: HealthWorkout) => dismissed.has(healthWorkoutDayKey(w)) ||
          (w.memberKeys ?? []).some((k) => [...dismissed].some((d) => d.endsWith(`_hc${k}`)));
        const fresh = list.filter(
          (w) => !isShortWalk(w) && !imported.has(healthWorkoutDayKey(w)) && !wasDismissed(w),
        );
        if (cancelled) return;
        setPending(fresh);
        setOpen(fresh.length > 0);
      } catch (err) {
        // Hälsodata är frivilligt – ingen dialog, men felet ska synas i Health Connect-kortet.
        recordHealthSyncError("workout prompt read", err);
      } finally {
        reading = false;
      }
    };
    void scan();
    const refresh = () => { void scan(); };
    const onVisible = () => { if (!document.hidden) refresh(); };
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", onVisible);
    // Health Connect writers can finish just after Grim resumes.
    const interval = window.setInterval(refresh, 60_000);
    let removeNative: (() => void) | undefined;
    if (Capacitor.isNativePlatform()) {
      void import("@capacitor/app").then(async ({ App }) => {
        const handle = await App.addListener("appStateChange", ({ isActive }) => { if (isActive) refresh(); });
        removeNative = () => { void handle.remove(); };
        if (cancelled) removeNative();
      }).catch((err) => recordHealthSyncError("workout prompt resume", err));
    }
    return () => {
      cancelled = true;
      window.clearInterval(interval);
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", onVisible);
      removeNative?.();
    };
  }, [userId, preview]);

  const dismiss = useCallback(() => {
    if (preview) {
      setOpen(false);
      return;
    }
    const dismissed = loadDismissed(userId);
    pending.forEach((w) => dismissed.add(healthWorkoutDayKey(w)));
    saveDismissed(userId, dismissed);
    setOpen(false);
  }, [pending, preview, userId]);

  const confirm = useCallback(async () => {
    if (preview) {
      toast.success("Passet importerat – klarmarkera det i Träning när du vill");
      setOpen(false);
      return;
    }
    setSaving(true);
    try {
      const res = await importHealthWorkouts(userId, pending);
      const succeeded = new Set(res.successfulKeys);
      if (succeeded.size > 0) {
        toast.success(succeeded.size === 1 ? "Passet importerat – klarmarkera det i Träning när du vill" : `${succeeded.size} pass importerade – klarmarkera dem i Träning när du vill`);
        const dismissed = loadDismissed(userId);
        succeeded.forEach((key) => dismissed.add(key));
        saveDismissed(userId, dismissed);
      }
      const remaining = pending.filter((w) => !succeeded.has(healthWorkoutDayKey(w)));
      setPending(remaining);
      if (remaining.length > 0) {
        toast.error(`${remaining.length} pass kunde inte registreras – försök igen.`);
      } else {
        setOpen(false);
      }
    } catch (err: any) {
      toast.error(friendlyError(err, "Kunde inte registrera passet"));
    } finally {
      setSaving(false);
    }
  }, [userId, pending, preview]);

  if (pending.length === 0) return null;
  const sourceName = pending[0]?.source || "hälsoappen";

  return (
    <AlertDialog open={open} onOpenChange={(v) => (v ? setOpen(true) : dismiss())}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle className="flex items-center gap-2">
            <Activity className="h-5 w-5" />
            {pending.length === 1 ? "Nytt pass hittat" : `${pending.length} nya pass hittade`}
          </AlertDialogTitle>
          <AlertDialogDescription asChild>
            <div className="space-y-2">
              <p>{sourceName} har synkat ett nytt pass. Vill du lägga in det i Grim? Det läggs som ej klarmarkerat tills du bockar av det.</p>
              <ul className="space-y-1 text-sm">
                {pending.slice(0, 5).map((w) => {
                  const info = [
                    w.minutes ? `${Math.round(w.minutes)} min` : null,
                    w.distanceKm ? `${w.distanceKm} km` : null,
                    w.calories ? `${w.calories} kcal` : null,
                    w.avgHeartRate ? `${w.avgHeartRate} bpm i snitt` : null,
                  ].filter(Boolean);
                  return (
                    <li key={healthWorkoutDayKey(w)}>
                      <span className="font-medium text-foreground">{w.label}</span>{" "}
                      {new Date(w.start).toLocaleDateString("sv-SE", { day: "numeric", month: "short" })}
                       {info.length > 0 && ` · ${info.join(" · ")}`}
                       <span className="mt-1 block text-xs text-muted-foreground">Källa: {w.source}</span>
                    </li>
                  );
                })}
                {pending.length > 5 && <li>+ {pending.length - 5} till</li>}
              </ul>
            </div>
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={saving}>Nej tack</AlertDialogCancel>
          <AlertDialogAction
            onClick={(e) => {
              e.preventDefault();
              void confirm();
            }}
            disabled={saving}
          >
            {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            Registrera
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
};

export default HealthWorkoutPrompt;
