import { act, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import NutritionInsights from "@/components/NutritionInsights";

vi.mock("@/integrations/supabase/client", () => {
  const query: any = Object.assign(Promise.resolve({ data: [], error: null }), {});
  for (const m of ["select", "eq", "gte", "lte", "order", "limit"]) query[m] = () => query;
  query.maybeSingle = () => Promise.resolve({ data: null, error: null });
  return { supabase: { from: () => query, auth: { getUser: () => Promise.resolve({ data: { user: null } }) } } };
});

const targets = { kcal: 2000, protein_g: 100, fat_g: 70, carbs_g: 250, fiber_g: null };
const view = (props: { active: boolean; weightIntent: number }) =>
  <NutritionInsights userId="u1" dateKey="2026-12-20" targets={targets as any} {...props} />;

beforeEach(() => { sessionStorage.clear(); });

it("öppnar viktfältet från genvägen även när översikten redan visar Vecka", async () => {
  const { rerender } = render(view({ active: false, weightIntent: 0 }));
  expect(document.getElementById("nutrition-weight-input")).toBeNull();

  // Hem → "Logga vikt": nyckeln sätts, Kost blir aktiv och skickar en avsikt.
  sessionStorage.setItem("grim_nutrition_insights_tab", "weight");
  await act(async () => { rerender(view({ active: true, weightIntent: 1 })); });

  await waitFor(() => expect(document.getElementById("nutrition-weight-entry")).not.toBeNull());
  await waitFor(() => expect(document.activeElement).toBe(screen.getByLabelText("Vikt i kg för dagen")));
});

it("byter inte flik när Kost visas utan genväg", async () => {
  const { rerender } = render(view({ active: false, weightIntent: 0 }));
  await act(async () => { rerender(view({ active: true, weightIntent: 0 })); });
  expect(document.getElementById("nutrition-weight-input")).toBeNull();
});
