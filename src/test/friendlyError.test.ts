import { describe, expect, it, vi } from "vitest";
import { friendlyError, GENERIC_ERROR } from "@/lib/friendlyError";

describe("friendlyError", () => {
  it("översätter nätfel", () => {
    expect(friendlyError(new TypeError("Failed to fetch"))).toBe("Ingen anslutning. Försök igen när du har nät.");
    expect(friendlyError({ message: "NetworkError when attempting to fetch resource." })).toMatch(/Ingen anslutning/);
  });
  it("översätter inloggning, behörighet och databasfel", () => {
    expect(friendlyError({ message: "JWT expired" })).toMatch(/Logga in igen/);
    expect(friendlyError({ message: 'new row violates row-level security policy for table "meal_logs"', code: "42501" })).toMatch(/behörighet/);
    expect(friendlyError({ code: "23505", message: "duplicate key value violates unique constraint" })).toBe("Det finns redan.");
    expect(friendlyError({ code: "23514", message: "new row violates check constraint" })).toMatch(/ogiltigt/);
    expect(friendlyError({ message: "x", status: 429 })).toMatch(/För många/);
    expect(friendlyError({ message: "x", status: 503 })).toMatch(/Servern svarar inte/);
  });
  it("släpper igenom redan svenska meddelanden och byter annars ut engelskan", () => {
    expect(friendlyError({ message: "Namnet är för långt" })).toBe("Namnet är för långt");
    expect(friendlyError({ message: "Something exploded in lambda" })).toBe(GENERIC_ERROR);
    expect(friendlyError({ message: "Something exploded" }, "Kunde inte spara")).toBe("Kunde inte spara");
    expect(friendlyError(undefined)).toBe(GENERIC_ERROR);
  });
  it("tolkar offline via navigator.onLine", () => {
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    expect(friendlyError({ message: "whatever" })).toMatch(/Ingen anslutning/);
    vi.restoreAllMocks();
  });
});
