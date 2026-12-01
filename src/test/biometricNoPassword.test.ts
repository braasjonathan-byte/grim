import { describe, it, expect, vi, beforeEach } from "vitest";
import { readFileSync } from "fs";
import path from "path";

describe("biometrisk inloggning sparar aldrig lösenordet", () => {
  beforeEach(() => { localStorage.clear(); vi.resetModules(); });

  it("tar bort lösenord som äldre versioner sparat, direkt vid start", async () => {
    localStorage.setItem("grim_biometric_login_creds", btoa(JSON.stringify({ nickname: "a", password: "x" })));
    await import("@/lib/biometric");
    expect(localStorage.getItem("grim_biometric_login_creds")).toBeNull();
  });

  it("parkerar bara en refresh-token, aldrig ett lösenord", async () => {
    const b = await import("@/lib/biometric");
    b.parkBiometricSession("rt-123", "nick");
    expect(b.hasBiometricLogin()).toBe(true);
    const stored = JSON.parse(localStorage.getItem("grim_biometric_parked_session")!);
    expect(stored).toEqual({ refresh_token: "rt-123", nickname: "nick" });
    expect(JSON.stringify(localStorage)).not.toMatch(/password/i);
    b.disableBiometric();
    expect(b.hasBiometricLogin()).toBe(false);
  });

  it("inloggningsskärmen sparar inte lösenordet", () => {
    const src = readFileSync(path.resolve(__dirname, "../components/AuthScreen.tsx"), "utf8");
    expect(src).not.toMatch(/saveBiometricLogin/);
    const lib = readFileSync(path.resolve(__dirname, "../lib/biometric.ts"), "utf8");
    expect(lib).not.toMatch(/password\s*[,}]/);
  });
});
