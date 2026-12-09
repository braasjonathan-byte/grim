import { useEffect, useRef, useState } from "react";
import { Bot } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { todayLocalDateKey } from "@/lib/dateUtils";
import { loadUnseenAdjustments, markAdjustmentsSeen, runWeeklyAdjustmentIfDue, type AdjustmentNotice } from "@/lib/aiCoach/store";

/**
 * Veckojusteringen av AI-planen körs när appen öppnas och när den kommer tillbaka i förgrunden
 * (högst en gång i timmen). Ändringarna gäller direkt och visas här som en notis.
 */
const AiCoachWeeklyNotice = ({ userId, isHonorary }: { userId: string; isHonorary: boolean }) => {
  const [notices, setNotices] = useState<AdjustmentNotice[]>([]);
  const lastRun = useRef(0);

  useEffect(() => {
    if (!isHonorary || !userId) return;
    let alive = true;
    const run = async () => {
      if (Date.now() - lastRun.current < 3600_000) return;
      lastRun.current = Date.now();
      try {
        await runWeeklyAdjustmentIfDue(userId, todayLocalDateKey());
        const unseen = await loadUnseenAdjustments(userId);
        if (alive) setNotices(unseen);
      } catch { /* tyst: försöker igen nästa gång appen öppnas */ }
    };
    const onVisible = () => { if (document.visibilityState === "visible") void run(); };
    const timer = setTimeout(run, 4000); // låt appens start bli klar först
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      alive = false;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [userId, isHonorary]);

  if (!notices.length) return null;
  const close = () => {
    void markAdjustmentsSeen(notices.map((n) => n.id));
    setNotices([]);
  };

  return (
    <Dialog open onOpenChange={(o) => !o && close()}>
      <DialogContent className="max-w-md max-h-[80dvh] overflow-y-auto mobile-sheet-safe">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2"><Bot className="w-5 h-5 text-primary" /> AI-tränaren har justerat din plan</DialogTitle>
          <DialogDescription>Utifrån det du loggade förra veckan. Ändringarna gäller redan.</DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          {notices.map((n) => (
            <div key={n.id}>
              <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Efter vecka {n.week}</p>
              <ul className="mt-1 space-y-1.5">
                {n.changes.map((c, i) => <li key={i} className="text-sm leading-snug">• {c}</li>)}
              </ul>
            </div>
          ))}
        </div>
        <Button className="w-full" onClick={close}>Toppen, kör!</Button>
      </DialogContent>
    </Dialog>
  );
};

export default AiCoachWeeklyNotice;
