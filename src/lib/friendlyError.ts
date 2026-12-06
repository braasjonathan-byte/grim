/**
 * Översätter fel från databasen, nätet och edge-funktioner till begripliga
 * svenska meddelanden. Visa aldrig `error.message` rakt av: det är ofta engelska
 * tekniska texter som «TypeError: Failed to fetch» eller RLS-fel.
 */

export const GENERIC_ERROR = "Något gick fel. Försök igen.";

interface ErrorLike { message?: unknown; code?: unknown; status?: unknown; statusCode?: unknown }

const asLike = (err: unknown): ErrorLike => {
  if (err && typeof err === "object") return err as ErrorLike;
  if (typeof err === "string") return { message: err };
  return {};
};

/** Sant när felet betyder «ingen anslutning» (inte ett valideringsfel eller RLS-fel). */
export function isOfflineError(err: unknown): boolean {
  if (typeof navigator !== "undefined" && navigator.onLine === false) return true;
  const e = asLike(err);
  if (e.status === 0) return true;
  const msg = String(e.message ?? "");
  return /failed to fetch|network ?error|networkerror|load failed|fetch failed|timed? ?out|ERR_INTERNET|ERR_NETWORK|ERR_CONNECTION|econnreset|offline/i.test(msg);
}

const looksSwedish = (msg: string) => /[åäöÅÄÖ]/.test(msg) || /^(Kunde|Ogiltig|Du |Det |Fel |Ange |Välj |Inget |Ingen |Servern )/.test(msg);

export function friendlyError(err: unknown, fallback: string = GENERIC_ERROR): string {
  const e = asLike(err);
  const msg = typeof e.message === "string" ? e.message.trim() : "";
  const code = String(e.code ?? "");
  const status = Number(e.status ?? e.statusCode ?? NaN);

  if (isOfflineError(err)) return "Ingen anslutning. Försök igen när du har nät.";
  if (/jwt expired|invalid jwt|not authenticated|invalid refresh token|auth session missing/i.test(msg) || status === 401 || code === "PGRST301") {
    return "Din inloggning har gått ut. Logga in igen.";
  }
  if (code === "42501" || status === 403 || /row-level security|permission denied|not allowed|forbidden/i.test(msg)) {
    return "Du har inte behörighet att göra det.";
  }
  if (code === "23505" || /duplicate key|already exists/i.test(msg)) return "Det finns redan.";
  if (code === "23503" || /foreign key/i.test(msg)) return "Det du försökte koppla till finns inte längre.";
  if (/^(22|23)\d{3}$/.test(code) || /violates|invalid input|out of range|check constraint|null value/i.test(msg)) {
    return "Värdet är ogiltigt och kunde inte sparas.";
  }
  if (status === 429 || /rate limit|too many requests|for många/i.test(msg)) return "För många försök. Vänta en stund och försök igen.";
  if ((status >= 500 && status < 600) || /internal server error|service unavailable|bad gateway|gateway time|edge function returned/i.test(msg)) {
    return "Servern svarar inte just nu. Försök igen om en stund.";
  }
  if (msg && looksSwedish(msg)) return msg;
  return fallback;
}
