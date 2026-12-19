import { readFileSync, existsSync } from "node:fs";
import { describe, expect, it } from "vitest";
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { stripLiveServer } = require("../../scripts/patch-ios-config.cjs");

describe("iOS-konfiguration", () => {
  it("tar bort live-laddningen men behåller övriga inställningar", () => {
    const out = stripLiveServer({
      appId: "se.grim.app",
      server: { url: "https://grim.lovable.app", androidScheme: "https", allowNavigation: ["grim.lovable.app"] },
      plugins: { CapacitorHttp: { enabled: true } },
    });
    expect(out.server).toEqual({ androidScheme: "https" });
    expect(out.appId).toBe("se.grim.app");
    expect(out.plugins).toEqual({ CapacitorHttp: { enabled: true } });
  });
  it("tar bort hela server-blocket när inget annat finns kvar", () => {
    expect(stripLiveServer({ server: { url: "https://grim.lovable.app" } }).server).toBeUndefined();
  });
});

describe("App Store-krav för iOS-projektet", () => {
  const infoPlist = readFileSync("ios/App/App/Info.plist", "utf8");
  const pbxproj = readFileSync("ios/App/App.xcodeproj/project.pbxproj", "utf8");
  const privacyManifest = readFileSync("ios/App/App/PrivacyInfo.xcprivacy", "utf8");
  const appDelegate = readFileSync("ios/App/App/AppDelegate.swift", "utf8");

  it("har aldrig platsbehörighet i Info.plist", () => {
    expect(infoPlist).not.toMatch(/NSLocation/i);
  });

  it("har PrivacyInfo.xcprivacy med required-reason API:er inkopplad i Xcode-projektet", () => {
    expect(privacyManifest).toContain("NSPrivacyTracking");
    expect(privacyManifest).toContain("NSPrivacyAccessedAPICategoryUserDefaults");
    expect(privacyManifest).toContain("CA92.1");
    expect(pbxproj).toContain("PrivacyInfo.xcprivacy in Resources");
  });

  it("har GoogleService-Info.plist på plats och inkopplad i Xcode-projektet samt kraschsäker AppDelegate", () => {
    expect(existsSync("ios/App/App/GoogleService-Info.plist")).toBe(true);
    expect(pbxproj).toContain("GoogleService-Info.plist in Resources");
    expect(appDelegate).toContain('Bundle.main.path(forResource: "GoogleService-Info", ofType: "plist")');
  });

  it("läcker inte Supporter-dialog eller låsta Supporter-teman på iOS (Guideline 3.1.1)", () => {
    const indexSrc = readFileSync("src/pages/Index.tsx", "utf8");
    const themePickerSrc = readFileSync("src/components/ThemePicker.tsx", "utf8");
    expect(indexSrc).toMatch(/useDialogTurn\("grim-info",[^\n]*canOfferPurchases\(\)\)/);
    expect(themePickerSrc).toMatch(/\{\(isHonorary \|\| canOfferPurchases\(\)\) && \(/);
  });

  it("visar integritetspolicy och trivselregler på inloggnings-/registreringsskärmen (Guideline 1.2 & 5.1.1)", () => {
    const authSrc = readFileSync("src/components/AuthScreen.tsx", "utf8");
    expect(authSrc).toContain('href="/privacy"');
    expect(authSrc).toContain("trivselregler");
  });
});
