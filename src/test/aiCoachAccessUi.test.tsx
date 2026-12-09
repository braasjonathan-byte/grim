import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";

const access = vi.hoisted(() => ({ value: { role: "member", isAdmin: false, isHonorary: false, loading: false } }));
vi.mock("@/hooks/useAccessLevel", () => ({ useAccessLevel: () => access.value }));

const invoke = vi.hoisted(() => vi.fn(async () => ({ data: { reply: "Hej! Vad är ditt mål?", quick_replies: ["Bli starkare"], done: false, profile: null }, error: null })));
vi.mock("@/integrations/supabase/client", () => {
  const q: any = {
    select: () => q, eq: () => q, gt: () => q, order: () => q, limit: () => q, is: () => q,
    maybeSingle: () => Promise.resolve({ data: null, error: null }),
    then: (r: (v: unknown) => unknown) => Promise.resolve({ data: [], count: 0, error: null }).then(r),
  };
  return { supabase: { from: () => q, functions: { invoke } } };
});
vi.mock("@/lib/workoutHistory", () => ({ loadWorkoutHistory: async () => [], notifyWorkoutsChanged: () => undefined }));
const toastInfo = vi.hoisted(() => vi.fn());
vi.mock("sonner", () => ({ toast: { info: toastInfo, success: vi.fn(), error: vi.fn() } }));

import PlanPicker from "@/components/PlanPicker";
import AiCoachPlanner from "@/components/aiCoach/AiCoachPlanner";

beforeEach(() => {
  invoke.mockClear();
  toastInfo.mockClear();
  sessionStorage.clear();
});

describe("AI-tränaren i planmenyn", () => {
  it("visas låst med förklaring för den som inte är hedersmedlem", () => {
    access.value = { role: "member", isAdmin: false, isHonorary: false, loading: false };
    render(<PlanPicker userId="u1" onDone={() => undefined} />);
    expect(screen.getByText("🤖 AI-tränaren")).toBeInTheDocument();
    expect(screen.getByText(/Låst: en personlig AI-plan som justeras varje vecka är en förmån för hedersmedlemmar/)).toBeInTheDocument();
    fireEvent.click(screen.getByText("🤖 AI-tränaren"));
    expect(toastInfo).toHaveBeenCalledWith("AI-tränaren är för hedersmedlemmar", expect.anything());
    expect(screen.queryByText("Svara på frågorna så bygger jag en plan mot ditt mål.")).not.toBeInTheDocument();
  });

  it("öppnar chatten för hedersmedlemmar", async () => {
    access.value = { role: "member", isAdmin: false, isHonorary: true, loading: false };
    render(<PlanPicker userId="u1" onDone={() => undefined} />);
    fireEvent.click(screen.getByText("🤖 AI-tränaren"));
    expect(await screen.findByText("Hej! Vad är ditt mål?")).toBeInTheDocument();
    expect(screen.getByText("Bli starkare")).toBeInTheDocument();
    expect(invoke).toHaveBeenCalledWith("ai-coach", expect.objectContaining({ body: expect.objectContaining({ action: "interview" }) }));
  });

  it("verktyget själv anropar aldrig AI:n för icke-medlemmar", () => {
    access.value = { role: "member", isAdmin: false, isHonorary: false, loading: false };
    render(<AiCoachPlanner userId="u1" onDone={() => undefined} onBack={() => undefined} />);
    expect(screen.getByText("AI-tränaren är för hedersmedlemmar")).toBeInTheDocument();
    expect(invoke).not.toHaveBeenCalled();
  });
});
