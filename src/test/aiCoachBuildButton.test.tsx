import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { repairProfile, normalizeWeekday } from "../../supabase/functions/_shared/aiCoachCore";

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

const answer = async (text: string) => {
  fireEvent.change(screen.getByLabelText("Ditt svar till AI-tränaren"), { target: { value: text } });
  fireEvent.click(screen.getByLabelText("Skicka"));
};

beforeEach(() => {
  invoke.mockReset();
  sessionStorage.clear();
});

describe("Profilen lagas i stället för att stoppa knappen", () => {
  it("normaliserar veckodagar", () => {
    expect(normalizeWeekday("måndag")).toBe("Mån");
    expect(normalizeWeekday("Tors.")).toBe("Tors");
    expect(normalizeWeekday("lördag")).toBe("Lör");
    expect(normalizeWeekday("xyz")).toBeNull();
  });

  it("fyller i saknade fält och hittar dagar i samtalet", () => {
    const r = repairProfile({ goal_text: "Springa 10 km", weekdays: ["måndag", "Onsdag", "fre", "fre"], session_minutes: "45 min" }, "");
    expect(r.profile.weekdays).toEqual(["Mån", "Ons", "Fre"]);
    expect(r.profile.session_minutes).toBe(45);
    expect(r.profile.goal_category).toBe("kondition");
    expect(r.profile.training_type).toBe("bada");
    const r2 = repairProfile(null, "AI-tränaren: Vilka dagar?\nAnvändaren: tisdag och torsdag passar");
    expect(r2.profile.weekdays).toEqual(["Tis", "Tors"]);
    expect(r2.profile.goal_text).toBe("tisdag och torsdag passar");
    const r3 = repairProfile({}, "");
    expect(r3.profile.weekdays).toEqual(["Mån", "Ons", "Fre"]);
    expect(r3.assumed).toContain("veckodagar (mån, ons, fre)");
  });
});

describe("Knappen Bygg min plan", () => {
  it("visas efter två egna svar även om AI:n inte säger att intervjun är klar", async () => {
    invoke.mockImplementation(async (_n: string, { body }: any) => {
      if (body.action === "interview") return { data: { reply: "Berätta mer!", quick_replies: [], done: false, profile: null }, error: null };
      return { data: {}, error: null };
    });
    render(<AiCoachPlanner userId="u1" onDone={() => undefined} onBack={() => undefined} />);
    await screen.findByText("Berätta mer!");
    expect(screen.queryByRole("button", { name: /Bygg min plan/ })).not.toBeInTheDocument();
    await answer("Jag vill springa 10 km");
    await waitFor(() => expect(screen.getAllByText("Berätta mer!").length).toBe(2));
    expect(screen.queryByRole("button", { name: /Bygg min plan/ })).not.toBeInTheDocument();
    await answer("3 dagar i veckan");
    await waitFor(() => expect(screen.getAllByText("Berätta mer!").length).toBe(3));
    expect(screen.getByRole("button", { name: /Bygg min plan/ })).toBeInTheDocument();
  });

  it("försvinner inte om användaren skriver mer efter att intervjun blev klar", async () => {
    let n = 0;
    invoke.mockImplementation(async (_n: string, { body }: any) => {
      if (body.action !== "interview") return { data: {}, error: null };
      n++;
      if (n === 2) {
        return { data: { reply: "Klart! Tryck på knappen.", quick_replies: [], done: true, profile: { goal_category: "kondition", goal_text: "10 km", experience: "van", training_type: "kondition", weekdays: ["Mån", "Ons", "Fre"], session_minutes: 60, equipment: "", injuries: "inga", preferences: "", race_date: null, race_distance: null, sport: null } }, error: null };
      }
      return { data: { reply: "Ok!", quick_replies: [], done: false, profile: null }, error: null };
    });
    render(<AiCoachPlanner userId="u1" onDone={() => undefined} onBack={() => undefined} />);
    await screen.findByText("Ok!");
    await answer("10 km under 50 min");
    await screen.findByText("Klart! Tryck på knappen.");
    expect(screen.getByRole("button", { name: /Bygg min plan/ })).toBeInTheDocument();
    await answer("Lägg gärna till lite styrka");
    await waitFor(() => expect(screen.getAllByText("Ok!").length).toBe(2));
    expect(screen.getByRole("button", { name: /Bygg min plan/ })).toBeInTheDocument();
  });
});
