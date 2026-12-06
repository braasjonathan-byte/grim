import { describe, expect, it } from "vitest";
import { addDaysToDateKey, toLocalDateKey, todayLocalDateKey } from "./dateUtils";

describe("toLocalDateKey (Europe/Stockholm)", () => {
  it("sommartid: efter kl 22 UTC är det nästa dag i Sverige", () => {
    expect(toLocalDateKey(new Date("2026-07-15T21:30:00Z"))).toBe("2026-07-15");
    expect(toLocalDateKey(new Date("2026-07-15T22:30:00Z"))).toBe("2026-07-16");
  });

  it("vintertid: efter kl 23 UTC är det nästa dag i Sverige", () => {
    expect(toLocalDateKey(new Date("2026-12-06T22:30:00Z"))).toBe("2026-12-06");
    expect(toLocalDateKey(new Date("2026-12-06T23:30:00Z"))).toBe("2026-12-07");
  });

  it("UTC-midnatt på ett datum är samma kalenderdag i Sverige", () => {
    expect(toLocalDateKey(new Date("2026-12-06T00:00:00Z"))).toBe("2026-12-06");
  });

  it("todayLocalDateKey stämmer med klockan just nu", () => {
    expect(todayLocalDateKey()).toBe(toLocalDateKey(new Date()));
    expect(todayLocalDateKey()).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
});

describe("addDaysToDateKey", () => {
  it("räknar kalenderdagar, även över månads- och årsskifte", () => {
    expect(addDaysToDateKey("2026-07-15", 1)).toBe("2026-07-16");
    expect(addDaysToDateKey("2026-07-15", -1)).toBe("2026-07-14");
    expect(addDaysToDateKey("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDaysToDateKey("2026-03-29", 1)).toBe("2026-03-30");
  });
});
