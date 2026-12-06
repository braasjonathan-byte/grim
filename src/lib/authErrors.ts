import { isOfflineError } from "@/lib/friendlyError";

/**
 * Är felet från en inloggning/förnyelse ett riktigt avslag från servern (ogiltig eller
 * förbrukad token) och inte ett nät-, timeout- eller serverfel? Bara då ska en parkerad
 * biometrisk session kasseras.
 */
export function isAuthRejection(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const e = err as { name?: unknown; status?: unknown; message?: unknown; code?: unknown };
  if (e.name === "AuthRetryableFetchError") return false;
  if (isOfflineError(err)) return false;
  const status = Number(e.status ?? NaN);
  if (Number.isFinite(status) && status !== 0) {
    if (status === 408 || status === 429 || status >= 500) return false;
    return status >= 400 && status < 500;
  }
  const msg = String(e.message ?? "");
  const code = String(e.code ?? "");
  return /invalid (refresh )?token|refresh token|already used|session.*(expired|not found)|jwt/i.test(msg) || /refresh_token|session_not_found|bad_jwt/.test(code);
}
