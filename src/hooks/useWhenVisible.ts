import { useEffect, useRef } from "react";

/**
 * Kör `fn` när `deps` ändras, men bara medan appen faktiskt syns. Är skärmen låst eller appen
 * i bakgrunden skjuts körningen upp till nästa gång den blir synlig.
 * Används för att markera chattmeddelanden som lästa först när du kan ha sett dem.
 */
export function useWhenVisible(fn: () => void, deps: ReadonlyArray<unknown>) {
  const fnRef = useRef(fn);
  fnRef.current = fn;
  useEffect(() => {
    const run = () => { if (document.visibilityState === "visible") fnRef.current(); };
    run();
    document.addEventListener("visibilitychange", run);
    return () => document.removeEventListener("visibilitychange", run);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
}
