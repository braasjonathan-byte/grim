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
    expect(authSrc).not.toContain("lift heavier than runners");
    expect(authSrc).toContain("lyft tyngre än löpare");
  });

  it("låter Main.storyboard äga fönstret så SceneDelegate inte skapar en andra rot", () => {
    const scene = readFileSync("ios/App/App/SceneDelegate.swift", "utf8");
    expect(infoPlist).toContain("UISceneStoryboardFile");
    expect(scene).not.toMatch(/window\?\.rootViewController\s*=\s*CAPBridgeViewController/);
    expect(scene).toContain("SceneDelegateProxy.shared.scene(scene, willConnectTo:");
  });

  it("använder production-push i Release och svenska behörighetstexter utan Face ID-lucka", () => {
    const debugEntitlements = readFileSync("ios/App/App/App.entitlements", "utf8");
    const releaseEntitlements = readFileSync("ios/App/App/App.Release.entitlements", "utf8");
    expect(debugEntitlements).toContain("<string>development</string>");
    expect(releaseEntitlements).toContain("<string>production</string>");
    expect(pbxproj).toContain("CODE_SIGN_ENTITLEMENTS = App/App.Release.entitlements");
    expect(infoPlist).toContain("NSFaceIDUsageDescription");
    expect(infoPlist).toContain("remote-notification");
    expect(infoPlist).toContain("puls, sömn, vikt");
    expect(privacyManifest).toContain("NSPrivacyCollectedDataTypeOtherUserContent");
    expect(privacyManifest).toContain("NSPrivacyCollectedDataTypeDeviceID");
  });

  it("har kontoradering som går att hitta i inställningarna (Guideline 5.1.1(v))", () => {
    const settings = readFileSync("src/components/SettingsPanel.tsx", "utf8");
    const profile = readFileSync("src/components/ProfileSection.tsx", "utf8");
    expect(settings).toContain("Radera konto");
    expect(settings).toContain('navigate("/delete-account")');
    expect(profile).toContain('navigate("/delete-account")');
  });
});
