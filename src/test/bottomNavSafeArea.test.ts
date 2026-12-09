import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const css = readFileSync("src/index.css", "utf8");
const index = readFileSync("src/pages/Index.tsx", "utf8");

describe("bottennavigeringens säkra yta", () => {
  it("Android-skalet håller WebView:n innanför systemfälten (annars skulle 0 px lägga UI bakom knapparna)", () => {
    const layout = readFileSync("android/app/src/main/res/layout/activity_main.xml", "utf8");
    expect(layout.match(/android:fitsSystemWindows="true"/g)?.length).toBeGreaterThanOrEqual(2);
  });

  it("litar på Capacitors inject:ade --safe-area-inset-bottom och lägger golvet bara som reserv", () => {
    // Ett golv ovanpå en redan inskjuten WebView lyfte navigeringen 24–48 px från skärmkanten.
    expect(css).toMatch(/html\.native-capacitor \{[^}]*--grim-bottom-safe: var\(--safe-area-inset-bottom, max\(env\(safe-area-inset-bottom\), 24px\)\)/);
    // Android-skalet lägger redan WebView:n ovanför systemfältet, så CSS ska inte lägga till något.
    expect(css).toMatch(/html\.native-android \{[^}]*--grim-bottom-safe: 0px;/);
    expect(css).not.toMatch(/--grim-bottom-safe: max\(/);
  });

  it("innehållets bottenutfyllnad följer samma värde som navigeringsfältet", () => {
    expect(index).toMatch(/const bottomSafeInset = "var\(--grim-bottom-safe,/);
    expect(index).toMatch(/paddingBottom: "var\(--grim-bottom-safe, env\(safe-area-inset-bottom, 0px\)\)"/);
  });
});

describe("bottennavigeringens förankring mot visuell viewport", () => {
  it("lyfter inte navigeringen i Android-appen", () => {
    const src = readFileSync("src/lib/navViewportAnchor.ts", "utf8");
    expect(src).toMatch(/hasFocusedTextInput\(\) \|\| isNativeAndroid\(\)/);
  });
});
