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
