import { describe, expect, it } from "vitest";
import { searchSettings } from "@/lib/settingsSearch";
describe("Settings discovery", () => {
  it("finds pulse settings by synonym", () => { expect(searchSettings("pulszoner")[0].category).toBe("profile"); });
  it("finds themes without Swedish accents", () => { expect(searchSettings("farg")[0].category).toBe("appearance"); });
  it("hides membership search on iPhone so purchase keywords do not open an empty section", () => {
    expect(searchSettings("prenumeration").some((e) => e.label === "Medlemskap")).toBe(true);
    expect(searchSettings("prenumeration", { includeMembership: false }).some((e) => e.label === "Medlemskap")).toBe(false);
  });
});