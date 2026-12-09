import { useEffect, useState } from "react";
import { Bot, Lightbulb } from "lucide-react";
import { useAccessLevel } from "@/hooks/useAccessLevel";
import { loadWorkoutHistory, type HistorySession } from "@/lib/workoutHistory";
import { buildSummaryFacts } from "@/lib/aiCoach/sessionSummary";
import {
  loadActiveAiPlan,
  loadWorkoutSummary,
  planSessionFor,
  requestCoachText,
  saveWorkoutSummary,
  type SavedSummary,
} from "@/lib/aiCoach/store";
import { sessionKeyFor } from "../../../supabase/functions/_shared/aiCoachCore";

/** Visar en sparad eller nyss skapad sammanfattning: siffror först, sedan coachens kommentar och tips. */
export const CoachSummaryCard = ({ summary, loading }: { summary: SavedSummary | null; loading?: boolean }) => {
  if (loading && !summary) {
    return (
      <div className="rounded-2xl border border-primary/25 bg-primary/5 p-3.5 text-left">
        <p className="text-xs font-semibold uppercase tracking-wide text-primary flex items-center gap-1.5"><Bot className="w-3.5 h-3.5" /> Coachens sammanfattning</p>
        <p className="text-sm text-muted-foreground mt-1 animate-pulse">Jämför med dina tidigare pass…</p>
      </div>
    );
  }
  if (!summary) return null;
  const { facts } = summary;
  return (
    <div className="rounded-2xl border border-primary/25 bg-primary/5 p-3.5 text-left space-y-2">
      <p className="text-xs font-semibold uppercase tracking-wide text-primary flex items-center gap-1.5"><Bot className="w-3.5 h-3.5" /> Coachens sammanfattning</p>
      {facts.lines.length > 0 && (
        <ul className="space-y-1">
          {facts.lines.map((l, i) => <li key={i} className="text-xs leading-snug tabular-nums">{l}</li>)}
        </ul>
      )}
      {facts.plan_lines.length > 0 && (
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Mot planen</p>
          <ul className="space-y-0.5 mt-0.5">
            {facts.plan_lines.map((l, i) => <li key={i} className="text-xs leading-snug">{l}</li>)}
          </ul>
        </div>
      )}
      <p className="text-sm leading-snug">{summary.comment}</p>
      <p className="text-sm leading-snug flex items-start gap-1.5"><Lightbulb className="w-4 h-4 text-warning shrink-0 mt-0.5" /><span><span className="font-semibold">Tips: </span>{summary.tip}</span></p>
    </div>
  );
};

/**
 * Skapas direkt när ett pass klarmarkeras (endast hedersmedlemmar). Jämförelserna räknas i koden
 * mot senaste liknande pass och snittet de senaste 4 veckorna; AI:n formulerar bara kommentaren.
 * Sammanfattningen sparas på passet så att den kan visas igen i historiken.
 */
const CoachSessionSummary = ({ userId, session }: { userId: string; session: HistorySession | null }) => {
  const access = useAccessLevel();
  const [summary, setSummary] = useState<SavedSummary | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!session || !userId || access.loading || !access.isHonorary) return;
    let alive = true;
    setLoading(true);
    (async () => {
      try {
        const [history, active] = await Promise.all([loadWorkoutHistory(userId).catch(() => []), loadActiveAiPlan(userId).catch(() => null)]);
        const facts = buildSummaryFacts({ current: session, history, planSession: planSessionFor(active, session.week, session.day) });
        const key = sessionKeyFor(session.week, session.day, session.date);
        const local: SavedSummary = { session_key: key, facts, comment: "", tip: "", source: "fallback" };
        const text = await requestCoachText(facts);
        const full = { ...local, ...text };
        if (alive) setSummary(full);
        await saveWorkoutSummary(userId, session.week, session.day, session.date, full).catch(() => null);
      } catch {
        if (alive) setSummary(null);
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session?.id, userId, access.loading, access.isHonorary]);

  if (access.loading || !access.isHonorary || !session) return null;
  return <CoachSummaryCard summary={summary} loading={loading} />;
};

/** Sparad sammanfattning för ett pass i historiken. */
export const SavedCoachSummary = ({ userId, session }: { userId: string; session: HistorySession }) => {
  const access = useAccessLevel();
  const [summary, setSummary] = useState<SavedSummary | null>(null);
  useEffect(() => {
    if (!access.isHonorary) return;
    let alive = true;
    loadWorkoutSummary(userId, sessionKeyFor(session.week, session.day, session.date)).then((s) => alive && setSummary(s)).catch(() => null);
    return () => { alive = false; };
  }, [userId, session.week, session.day, session.date, access.isHonorary]);
  if (!access.isHonorary || !summary) return null;
  return <CoachSummaryCard summary={summary} />;
};

export default CoachSessionSummary;
