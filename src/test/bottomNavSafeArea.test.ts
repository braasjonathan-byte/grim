import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const css = readFileSync("src/index.css", "utf8");
const index = readFileSync("src/pages/Index.tsx", "utf8");

describe("bottennavigeringens säkra yta", () => {
  it("litar på Capacitors inject:ade --safe-area-inset-bottom och lägger golvet bara som reserv", () => {
    // Ett golv ovanpå en redan inskjuten WebView lyfte navigeringen 24–48 px från skärmkanten.
    expect(css).toMatch(/html\.native-capacitor \{[^}]*--grim-bottom-safe: var\(--safe-area-inset-bottom, max\(env\(safe-area-inset-bottom\), 24px\)\)/);
    expect(css).toMatch(/html\.native-android \{[^}]*--grim-bottom-safe: var\(--safe-area-inset-bottom, max\(env\(safe-area-inset-bottom\), 48px\)\)/);
    expect(css).not.toMatch(/--grim-bottom-safe: max\(/);
  });

  it("innehållets bottenutfyllnad följer samma värde som navigeringsfältet", () => {
    expect(index).toMatch(/const bottomSafeInset = "var\(--grim-bottom-safe,/);
    expect(index).toMatch(/paddingBottom: "var\(--grim-bottom-safe, env\(safe-area-inset-bottom, 0px\)\)"/);
  });
});
