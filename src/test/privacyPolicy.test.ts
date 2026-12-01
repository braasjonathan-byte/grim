import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import path from "path";

const policy = readFileSync(path.resolve(__dirname, "../pages/Privacy.tsx"), "utf8");
const manifest = readFileSync(path.resolve(__dirname, "../../android/app/src/main/AndroidManifest.xml"), "utf8");

describe("integritetspolicyn stämmer med appen", () => {
  it("påstår inte längre att bara pass skrivs till Health Connect", () => {
    expect(policy).not.toMatch(/inget annat skrivs\./);
    expect(policy).toMatch(/<strong>Kost<\/strong>/);
    expect(policy).toMatch(/<strong>Vatten<\/strong>/);
  });

  it("varje Health Connect-skrivbehörighet i manifestet finns i policyn", () => {
    if (manifest.includes("health.WRITE_NUTRITION")) expect(policy).toContain("Kost");
    if (manifest.includes("health.WRITE_HYDRATION")) expect(policy).toContain("Vatten");
    if (manifest.includes("health.WRITE_EXERCISE")) expect(policy).toContain("Träningspass");
  });

  it("listar tjänsterna som koden använder och nämner dataexporten", () => {
    for (const s of ["Supabase", "Lovable", "Gemini", "OpenAI", "Firebase", "Crashlytics", "Gmail", "Stripe", "Open Food Facts", "ExerciseDB", "OpenStreetMap", "CARTO"]) {
      expect(policy).toContain(s);
    }
    expect(policy).toContain("Ladda ner all din data");
  });
});
