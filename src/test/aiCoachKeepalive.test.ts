import { describe, expect, it, vi } from "vitest";
import { keepaliveJsonResponse } from "../../supabase/functions/_shared/keepaliveJson";

const jsonRes = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { "Content-Type": "application/json" } });
const delay = <T,>(ms: number, v: T) => new Promise<T>((r) => setTimeout(() => r(v), ms));

describe("AI-tränaren: strömmat svar håller långa planbyggen vid liv", () => {
  it("skickar blanksteg direkt och under arbetet, sedan giltig JSON", async () => {
    const res = keepaliveJsonResponse(async () => delay(260, jsonRes({ plan: { title: "x" } })), { intervalMs: 50 });
    const reader = res.body!.getReader();
    const first = await reader.read();
    expect(new TextDecoder().decode(first.value)).toBe(" ");
    let text = " ";
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      text += new TextDecoder().decode(value);
    }
    expect(text.length - text.trimStart().length).toBeGreaterThanOrEqual(3);
    expect(JSON.parse(text)).toEqual({ plan: { title: "x" } });
    expect(res.headers.get("Content-Type")).toBe("application/json");
  });

  it("lägger fel i kroppen med ursprunglig status", async () => {
    const res = keepaliveJsonResponse(async () => jsonRes({ error: "AI-tränaren svarar inte just nu." }, 502), { intervalMs: 1000 });
    const body = JSON.parse(await res.text());
    expect(body).toMatchObject({ error: "AI-tränaren svarar inte just nu.", status: 502 });
  });

  it("avbryter arbetet vid tidsgränsen och svarar med timeout-fel", async () => {
    let aborted = false;
    const res = keepaliveJsonResponse((signal) => new Promise((_, reject) => {
      signal.addEventListener("abort", () => { aborted = true; reject(new Error("aborted")); });
    }), { intervalMs: 20, deadlineMs: 80 });
    const body = JSON.parse(await res.text());
    expect(aborted).toBe(true);
    expect(body).toMatchObject({ code: "timeout", status: 504 });
  });
});

describe("AI-tränaren: klienten tolkar strömmade fel", () => {
  it("kastar CoachError när kroppen innehåller error och status", async () => {
    vi.resetModules();
    vi.doMock("@/integrations/supabase/client", () => ({
      supabase: { functions: { invoke: async () => ({ data: { error: "AI-tränaren tog för lång tid på sig. Försök igen.", status: 504, code: "timeout" }, error: null }) } },
    }));
    const { callCoach, CoachError } = await import("@/lib/aiCoach/store");
    await expect(callCoach("generate", {})).rejects.toBeInstanceOf(CoachError);
    await expect(callCoach("generate", {})).rejects.toMatchObject({ code: "timeout" });
  });

  it("släpper igenom ett vanligt plansvar", async () => {
    vi.resetModules();
    vi.doMock("@/integrations/supabase/client", () => ({
      supabase: { functions: { invoke: async () => ({ data: { plan: { title: "Plan" } }, error: null }) } },
    }));
    const { callCoach } = await import("@/lib/aiCoach/store");
    await expect(callCoach("generate", {})).resolves.toEqual({ plan: { title: "Plan" } });
  });
});
