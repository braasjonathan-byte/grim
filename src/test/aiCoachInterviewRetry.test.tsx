import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { readFileSync } from "node:fs";

vi.mock("@/hooks/useAccessLevel", () => ({ useAccessLevel: () => ({ role: "member", isAdmin: false, isHonorary: true, loading: false }) }));

const invoke = vi.hoisted(() => vi.fn());
vi.mock("@/integrations/supabase/client", () => {
  const q: any = {
    select: () => q, eq: () => q, gt: () => q, order: () => q, limit: () => q, is: () => q,
    maybeSingle: () => Promise.resolve({ data: null, error: null }),
    then: (r: (v: unknown) => unknown) => Promise.resolve({ data: [], count: 0, error: null }).then(r),
  };
  return { supabase: { from: () => q, functions: { invoke } } };
});
vi.mock("@/lib/workoutHistory", () => ({ loadWorkoutHistory: async () => [], notifyWorkoutsChanged: () => undefined }));

import AiCoachPlanner from "@/components/aiCoach/AiCoachPlanner";

const doneProfile = { goal_category: "viktnedgang", goal_text: "Gå ner i vikt – Vätternrundan", experience: "6 mån", training_type: "bada", weekdays: ["Mån", "Ons", "Tors", "Lör"], session_minutes: 60, equipment: "cykel", injuries: "knä", preferences: "", race_date: null, race_distance: null, sport: null };

beforeEach(() => {
  invoke.mockReset();
  sessionStorage.clear();
});

describe("Intervjun: Försök igen utan att samtalet försvinner", () => {
  it("visar Försök igen även när sista meddelandet är från AI:n, och skickar om samma samtal", async () => {
    let interviewCalls = 0;
    invoke.mockImplementation(async (_n: string, { body }: any) => {
      if (body.action !== "interview") return { data: {}, error: null };
      interviewCalls++;
      if (interviewCalls === 1) return { data: { reply: "Hej! Vad är ditt mål?", quick_replies: [], done: true, profile: doneProfile }, error: null };
      // Strömmat fel (HTTP 200 med fel i kroppen), t.ex. AI-tjänsten svarade inte.
      if (interviewCalls === 2) return { data: { error: "AI-tränaren svarar inte just nu. Försök igen om en stund.", status: 502 }, error: null };
      return { data: { reply: "Tack, jag tar med det!", quick_replies: [], done: true, profile: doneProfile }, error: null };
    });
    render(<AiCoachPlanner userId="u1" onDone={() => undefined} onBack={() => undefined} />);
    await screen.findByText("Hej! Vad är ditt mål?");
    fireEvent.change(screen.getByLabelText("Ditt svar till AI-tränaren"), { target: { value: "Jag kör crawlkurs på tisdagar" } });
    fireEvent.click(screen.getByLabelText("Skicka"));
    await screen.findByText("AI-tränaren svarar inte just nu. Försök igen om en stund.");
    // Användarens meddelande finns kvar.
    expect(screen.getByText("Jag kör crawlkurs på tisdagar")).toBeInTheDocument();
    const retry = screen.getByRole("button", { name: "Försök igen" });
    fireEvent.click(retry);
    await screen.findByText("Tack, jag tar med det!");
    const lastBody = invoke.mock.calls.at(-1)![1].body;
    expect(lastBody.action).toBe("interview");
    expect(lastBody.messages.at(-1)).toEqual({ role: "user", content: "Jag kör crawlkurs på tisdagar" });
    // Ingen dubblett av användarens meddelande.
    expect(screen.getAllByText("Jag kör crawlkurs på tisdagar")).toHaveLength(1);
  });
});

describe("Servern: intervjun hålls vid liv och AI-anropet försöks igen", () => {
  const fn = readFileSync("supabase/functions/ai-coach/index.ts", "utf8");
  it("intervjun svarar som ström med blanksteg", () => {
    expect(fn).toContain("keepaliveJsonResponse((signal) => runInterview(");
  });
  it("intervjun gör ett automatiskt nytt AI-försök vid tillfälliga fel", () => {
    const start = fn.indexOf("async function runInterview(");
    const end = fn.indexOf("async function buildPlan(");
    expect(fn.slice(start, end)).toContain("aiJsonRetry<");
  });
});
