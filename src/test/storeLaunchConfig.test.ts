import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("butikskonfiguration för Google Play och App Store", () => {
  it("har Android-projekt, Play-listning och AAB-släppkedja", () => {
    expect(existsSync("android/app/src/main/AndroidManifest.xml")).toBe(true);
    expect(existsSync("store/play-store-listing.md")).toBe(true);
    expect(existsSync(".github/workflows/release-aab.yml")).toBe(true);
    const manifest = readFileSync("android/app/src/main/AndroidManifest.xml", "utf8");
    expect(manifest).not.toMatch(/<uses-permission android:name="android.permission.ACCESS_(FINE|COARSE|BACKGROUND)_LOCATION"\s*\/>/);
    expect(manifest).toContain('android.permission.ACCESS_FINE_LOCATION" tools:node="remove"');
  });

  it("har iOS-projekt, App Store-listning och iOS-byggkontroll", () => {
    expect(existsSync("ios/App/App/Info.plist")).toBe(true);
    expect(existsSync("store/app-store-listing.md")).toBe(true);
    expect(existsSync(".github/workflows/ios-build.yml")).toBe(true);
    expect(existsSync("docs/ios-release.md")).toBe(true);
    const info = readFileSync("ios/App/App/Info.plist", "utf8");
    expect(info).not.toMatch(/NSLocation/i);
  });

  it("registrerar HealthPlugin bara en gång", () => {
    const health = readFileSync("src/lib/healthSync.ts", "utf8");
    const nutrition = readFileSync("src/lib/nutritionHealthWrite.ts", "utf8");
    expect(health).toContain('registerPlugin<HealthPluginLike>("HealthPlugin")');
    expect(nutrition).not.toContain("registerPlugin");
    expect(nutrition).toContain("getHealthPlugin()");
  });
});
