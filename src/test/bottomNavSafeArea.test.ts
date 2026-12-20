import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { resolveBottomClearance, webViewAlreadyInset, type BottomInsetSignals } from "@/lib/androidBottomInset";

const css = readFileSync("src/index.css", "utf8");
const index = readFileSync("src/pages/Index.tsx", "utf8");

describe("bottennavigeringens säkra yta", () => {
  it("litar på Capacitors inject:ade --safe-area-inset-bottom och lägger golvet bara som reserv", () => {
    expect(css).toMatch(/html\.native-capacitor \{[^}]*--grim-bottom-safe: var\(--safe-area-inset-bottom, max\(env\(safe-area-inset-bottom\), 24px\)\)/);
    expect(css).not.toMatch(/--grim-bottom-safe: max\(/);
  });

  it("Android sätter aldrig hårdkodad 0 (gav UI bakom systemknapparna)", () => {
    expect(css).not.toMatch(/html\.native-android \{[^}]*--grim-bottom-safe: 0px/);
    const main = readFileSync("src/main.tsx", "utf8");
    expect(main).toMatch(/native-android"\);\s*startAndroidBottomInset\(\)/);
  });

  it("innehållets bottenutfyllnad följer samma värde som navigeringsfältet", () => {
    expect(index).toMatch(/const bottomSafeInset = "var\(--grim-bottom-safe,/);
    expect(index).toMatch(/paddingBottom: "var\(--grim-bottom-safe, env\(safe-area-inset-bottom, 0px\)\)"/);
  });

  it("iPhone använder env utan Androids 24 px-golv och markerar native-ios", () => {
    expect(css).toMatch(/html\.native-ios \{[^}]*--grim-bottom-safe: var\(--safe-area-inset-bottom, env\(safe-area-inset-bottom, 0px\)\)/);
    expect(css).toMatch(/html\.native-ios \{[^}]*--grim-header-safe-top: env\(safe-area-inset-top, 0px\)/);
    const main = readFileSync("src/main.tsx", "utf8");
    expect(main).toMatch(/native-ios/);
    const social = readFileSync("src/components/SocialView.tsx", "utf8");
    expect(social).toContain("var(--grim-bottom-safe, env(safe-area-inset-bottom, 0px))");
  });
});

describe("bottennavigeringens förankring mot visuell viewport", () => {
  it("lyfter inte navigeringen i Android-appen", () => {
    const src = readFileSync("src/lib/navViewportAnchor.ts", "utf8");
    expect(src).toMatch(/hasFocusedTextInput\(\) \|\| isNativeAndroid\(\)/);
  });
});

describe("Android: bottenavståndet räknas en gång", () => {
  const base: BottomInsetSignals = {
    injectedBottom: 48,
    injectedBottomPresent: true,
    injectedTop: 32,
    envBottom: 48,
    visualGap: 0,
    screenMinusInner: 0,
    textInputFocused: false,
  };

  it("kant-till-kant WebView: exakt systemfältets höjd", () => {
    expect(resolveBottomClearance(base)).toBe(48);
  });

  it("visuell viewport redan X lägre: ingen dubbelräkning (X, inte 2X)", () => {
    expect(resolveBottomClearance({ ...base, visualGap: 48 })).toBe(48);
    expect(resolveBottomClearance({ ...base, envBottom: 0, visualGap: 47 })).toBe(48);
  });

  it("äldre WebView utan env(): fortfarande injicerat värde, aldrig 0 bakom knapparna", () => {
    expect(resolveBottomClearance({ ...base, envBottom: 0 })).toBe(48);
    // bara toppen inskjuten ger inte bevis för att botten är det
    expect(resolveBottomClearance({ ...base, envBottom: 0, screenMinusInner: 32 })).toBe(48);
  });

  it("WebView:n bevisligen inskjuten (env 0 och kortare än skärmen med topp+fält): 0", () => {
    const inset = { ...base, envBottom: 0, screenMinusInner: 80 };
    expect(webViewAlreadyInset(inset)).toBe(true);
    expect(resolveBottomClearance(inset)).toBe(0);
  });

  it("tangentbord: inget extra avstånd, och fokus ignorerar visuellt gap", () => {
    expect(resolveBottomClearance({ ...base, injectedBottom: 0, envBottom: 0 })).toBe(0);
    expect(resolveBottomClearance({ ...base, injectedBottom: 0, envBottom: 0, visualGap: 100, textInputFocused: true })).toBe(0);
  });

  it("gestnavigering (litet fält) följer samma regel", () => {
    expect(resolveBottomClearance({ ...base, injectedBottom: 24, envBottom: 24, visualGap: 24 })).toBe(24);
  });

  it("äldre skal utan injection använder env som avstånd, inte bara som överlappningssignal", () => {
    expect(resolveBottomClearance({ ...base, injectedBottom: 0, injectedBottomPresent: false, envBottom: 48 })).toBe(48);
    expect(resolveBottomClearance({ ...base, injectedBottom: 0, injectedBottomPresent: false, envBottom: 24 })).toBe(24);
  });

  it("saknade insets får 48 px reserv utan att lägga ihop det visuella gapet", () => {
    const legacy = { ...base, injectedBottom: 0, injectedBottomPresent: false, envBottom: 0 };
    expect(resolveBottomClearance(legacy)).toBe(48);
    expect(resolveBottomClearance({ ...legacy, visualGap: 48 })).toBe(48);
    expect(resolveBottomClearance({ ...legacy, visualGap: 60 })).toBe(60);
    expect(resolveBottomClearance({ ...legacy, visualGap: 300, textInputFocused: true })).toBe(48);
  });
});
