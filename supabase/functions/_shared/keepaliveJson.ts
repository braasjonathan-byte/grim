/**
 * Skickar svaret som en ström som börjar direkt med ett blanksteg och sedan skickar ett blanksteg
 * med jämna mellanrum tills arbetet är klart. Supabase avbryter annars anrop som inte har börjat
 * svara inom 150 s (504 IDLE_TIMEOUT), vilket hände när AI-tränaren byggde en lång plan.
 * Blanksteg före JSON påverkar inte tolkningen (JSON.parse och supabase-js tål inledande blanksteg).
 * När strömmen har börjat går HTTP-statusen inte att ändra, så fel skickas som
 * 200 + {"error": "...", "status": <ursprunglig status>}. Klienten behandlar det som ett fel.
 */
export interface KeepaliveOptions {
  intervalMs?: number;
  /** Total tid innan arbetet avbryts och ett fel skickas. */
  deadlineMs?: number;
  headers?: Record<string, string>;
  timeoutBody?: Record<string, unknown>;
}

export const KEEPALIVE_DEADLINE_MS = 330_000;

export function keepaliveJsonResponse(work: (signal: AbortSignal) => Promise<Response>, opts: KeepaliveOptions = {}): Response {
  const intervalMs = opts.intervalMs ?? 15_000;
  const deadlineMs = opts.deadlineMs ?? KEEPALIVE_DEADLINE_MS;
  const enc = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      let closed = false;
      const send = (s: string | Uint8Array) => {
        if (closed) return;
        try { controller.enqueue(typeof s === "string" ? enc.encode(s) : s); } catch { closed = true; }
      };
      send(" ");
      const beat = setInterval(() => send(" "), intervalMs);
      const abort = new AbortController();
      const deadline = setTimeout(() => abort.abort(), deadlineMs);
      const finish = () => {
        clearInterval(beat);
        clearTimeout(deadline);
        if (!closed) {
          closed = true;
          try { controller.close(); } catch { /* redan stängd */ }
        }
      };
      const timeoutBody = opts.timeoutBody ?? { error: "AI-tränaren tog för lång tid på sig. Försök igen.", status: 504, code: "timeout" };
      work(abort.signal).then(async (res) => {
        const text = await res.text();
        if (res.ok) {
          send(text);
        } else {
          let body: Record<string, unknown> = {};
          try { const p = JSON.parse(text); if (p && typeof p === "object") body = p; } catch { /* text */ }
          send(JSON.stringify({ error: "Något gick fel. Försök igen om en stund.", ...body, status: res.status }));
        }
        finish();
      }).catch((e) => {
        if (abort.signal.aborted) send(JSON.stringify(timeoutBody));
        else {
          console.error("[keepalive] work failed", e instanceof Error ? e.message : String(e));
          send(JSON.stringify({ error: "Något gick fel. Försök igen om en stund.", status: 500 }));
        }
        finish();
      });
    },
  });
  return new Response(stream, { status: 200, headers: { ...(opts.headers ?? {}), "Content-Type": "application/json" } });
}
