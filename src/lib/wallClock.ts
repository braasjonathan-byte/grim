/**
 * Timers som räknar efter klockan. En `setInterval` pausas eller stryps när skärmen
 * låses eller appen hamnar i bakgrunden, så att bara minska ett tal per tick ger fel tid.
 * `take()` returnerar hur många hela sekunder som gått sedan förra anropet (minst 1,
 * eftersom det anropas från en sekundstick) och bär med sig resten så att inget glider.
 */
export function createTicker(now: () => number = Date.now) {
  let last = now();
  return {
    take(): number {
      const t = now();
      const n = Math.max(1, Math.floor((t - last + 150) / 1000));
      last += n * 1000;
      // Gå aldrig före klockan om något hängt sig länge.
      if (t - last > 5000) last = t;
      return n;
    },
  };
}
