import { useEffect, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Droplet, Plus } from "lucide-react";
import { hapticLight } from "@/lib/haptics";
import { saveWater, pendingWater } from "@/lib/offlineNutrition";
import { NUTRITION_FLUSHED_EVENT } from "@/hooks/useOfflineSync";
import { toast } from "sonner";

interface Props { userId: string; dateKey: string; goalMl: number }

const STEP_ML = 250; // ett glas

/** Vattenglas i rad: tryck på nästa glas för att fylla, tryck på sista fyllda för att ta bort. */
export default function WaterTracker({ userId, dateKey, goalMl }: Props) {
  const [ml, setMl] = useState(0);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    let cancelled = false;
    const load = () => {
      // En köad (offline) ändring är nyare än serverns värde tills den synkats.
      const queued = pendingWater(userId, dateKey);
      if (queued !== null) setMl(queued);
      supabase.from("water_logs").select("amount_ml").eq("user_id", userId).eq("log_date", dateKey).maybeSingle()
        .then(({ data, error }) => {
          if (cancelled || error) return;
          const stillQueued = pendingWater(userId, dateKey);
          setMl(stillQueued ?? data?.amount_ml ?? 0);
        }, () => { /* offline: behåll köat/visat värde */ });
    };
    load();
    window.addEventListener(NUTRITION_FLUSHED_EVENT, load);
    return () => { cancelled = true; window.removeEventListener(NUTRITION_FLUSHED_EVENT, load); };
  }, [userId, dateKey]);

  function setAmount(next: number) {
    next = Math.max(0, next);
    setMl(next);
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => {
      void saveWater(userId, dateKey, next).then(({ error }) => {
        if (error) { console.error("water save failed", error); toast.error("Kunde inte spara vattnet – försök igen"); }
      });
    }, 800);
  }

  const goal = goalMl > 0 ? goalMl : 2000;
  const filled = Math.floor(ml / STEP_ML);
  const glasses = Math.max(Math.ceil(goal / STEP_ML), filled + 1);

  const pct = Math.min(100, Math.round((ml / goal) * 100));

  return (
    <div className="card-soft p-3 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div>
          <p className="text-sm font-bold flex items-center gap-1.5"><Droplet className="w-4 h-4 text-primary" /> Vatten</p>
          <p className="text-[11px] text-muted-foreground">Mål: {(goal / 1000).toLocaleString("sv-SE", { maximumFractionDigits: 2 })} l</p>
        </div>
        <p className="text-sm font-bold tabular-nums">{(ml / 1000).toLocaleString("sv-SE", { maximumFractionDigits: 2 })} l <span className="text-xs font-medium text-muted-foreground">· {pct} %</span></p>
      </div>
      {/* Fyllnadsindikator mot dagens mål. */}
      <div className="h-2.5 rounded-full bg-muted overflow-hidden" role="progressbar" aria-label="Vatten mot mål" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
        <div className="h-full rounded-full bg-primary transition-all" style={{ width: `${pct}%` }} />
      </div>
      <div className="grid grid-cols-8 gap-1.5">
        {Array.from({ length: glasses }).map((_, i) => {
          const isFilled = i < filled;
          const isNext = i === filled;
          return (
            <button
              key={i}
              onClick={() => { hapticLight(); setAmount(isFilled && i === filled - 1 ? (filled - 1) * STEP_ML : (i + 1) * STEP_ML); }}
              aria-label={isFilled ? `Glas ${i + 1} (tryck för att ta bort)` : `Fyll glas ${i + 1}`}
              className={`relative h-11 overflow-hidden rounded-b-xl rounded-t-md border flex items-center justify-center transition-all active:scale-90 ${
                isFilled ? "border-primary/60 bg-muted/40" : isNext ? "border-dashed border-primary/50 bg-transparent" : "border-border bg-transparent"
              }`}
            >
              {isFilled && <span className="absolute inset-x-0 bottom-0 h-[78%] bg-primary/70" aria-hidden="true" />}
              {isNext && <Plus className="relative w-3.5 h-3.5 text-primary" />}
              {isFilled && <Droplet className="relative w-3 h-3 text-primary-foreground" aria-hidden="true" />}
            </button>
          );
        })}
      </div>
    </div>
  );
}
