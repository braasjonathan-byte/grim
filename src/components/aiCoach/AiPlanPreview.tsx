import { useState } from "react";
import { ChevronDown, ChevronRight, FlaskConical, Feather } from "lucide-react";
import type { AiPlan } from "../../../supabase/functions/_shared/aiCoachCore";
import { aiPlanToRows, rowDateKey, type AiPlanRow } from "@/lib/aiCoach/planRows";
import { exerciseLine } from "@/lib/aiCoach/planRows";

interface Props {
  plan: AiPlan;
  weekdays: string[];
  startDate: string;
}

const fmtDate = (key: string) => {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d, 12)).toLocaleDateString("sv-SE", { day: "numeric", month: "short", timeZone: "UTC" });
};

/** Förhandsvisning av AI-planen med motivering för varje pass och övning. */
const AiPlanPreview = ({ plan, weekdays, startDate }: Props) => {
  const [open, setOpen] = useState<number | null>(1);
  const rows = aiPlanToRows(plan, weekdays, startDate);
  const rowFor = (week: number, slot: number): AiPlanRow | undefined => rows.find((r) => r.week === week && r.slot === slot);

  return (
    <div className="space-y-2">
      {plan.weeks.map((w) => {
        const isOpen = open === w.week;
        const placed = w.sessions.filter((s) => rowFor(w.week, s.slot)).length;
        return (
          <div key={w.week} className="rounded-xl border border-border bg-card">
            <button
              type="button"
              onClick={() => setOpen(isOpen ? null : w.week)}
              className="w-full flex items-center gap-2 p-3 text-left"
              aria-expanded={isOpen}
            >
              {isOpen ? <ChevronDown className="w-4 h-4 shrink-0" /> : <ChevronRight className="w-4 h-4 shrink-0" />}
              <div className="flex-1 min-w-0">
                <p className="text-sm font-bold flex items-center gap-1.5">
                  Vecka {w.week}
                  {w.type === "avlastning" && <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-secondary text-muted-foreground inline-flex items-center gap-1"><Feather className="w-3 h-3" />Avlastning</span>}
                  {w.type === "test" && <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-primary/15 text-primary inline-flex items-center gap-1"><FlaskConical className="w-3 h-3" />Testvecka</span>}
                </p>
                {w.focus && <p className="text-xs text-muted-foreground truncate">{w.focus}</p>}
              </div>
              <span className="text-xs text-muted-foreground shrink-0">{placed} pass</span>
            </button>
            {isOpen && (
              <div className="px-3 pb-3 space-y-3">
                {w.sessions.map((s) => {
                  const row = rowFor(w.week, s.slot);
                  return (
                    <div key={s.slot} className={`rounded-lg bg-secondary/40 p-3 ${row ? "" : "opacity-60"}`}>
                      <p className="text-xs text-muted-foreground">
                        {row ? `${row.day} ${fmtDate(rowDateKey(startDate, w.week, row.day))}` : "Ryms inte första veckan – hoppas över"} · {s.duration_min} min
                      </p>
                      <p className="text-sm font-bold">{s.name}</p>
                      <p className="text-xs text-primary mt-0.5">{s.reason}</p>
                      <ul className="mt-2 space-y-1.5">
                        {s.exercises.map((e, i) => (
                          <li key={i} className="text-sm leading-snug">
                            <span className="font-medium">{exerciseLine(e)}</span>
                            <span className="block text-xs text-muted-foreground">{e.reason}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
};

export default AiPlanPreview;
