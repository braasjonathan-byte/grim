import { describe, it, expect, vi } from "vitest";
import { explainCameraBeforeFirstUse } from "@/lib/cameraPermissionExplainer";

const store = () => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) }; };

describe("explainCameraBeforeFirstUse", () => {
  it("förklarar första gången och bara en gång", async () => {
    const storage = store(); const confirm = vi.fn((_m: string) => true);
    expect(await explainCameraBeforeFirstUse({ storage, confirm, isGranted: async () => false })).toBe(true);
    expect(await explainCameraBeforeFirstUse({ storage, confirm, isGranted: async () => false })).toBe(true);
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(confirm.mock.calls[0][0]).toMatch(/kameran/);
  });
  it("avbryter utan att öppna kameran och frågar igen nästa gång", async () => {
    const storage = store(); const confirm = vi.fn((_m: string) => false);
    expect(await explainCameraBeforeFirstUse({ storage, confirm, isGranted: async () => false })).toBe(false);
    await explainCameraBeforeFirstUse({ storage, confirm, isGranted: async () => false });
    expect(confirm).toHaveBeenCalledTimes(2);
  });
  it("hoppar över förklaringen när kameran redan är tillåten", async () => {
    const confirm = vi.fn((_m: string) => true);
    expect(await explainCameraBeforeFirstUse({ storage: store(), confirm, isGranted: async () => true })).toBe(true);
    expect(confirm).not.toHaveBeenCalled();
  });
});
