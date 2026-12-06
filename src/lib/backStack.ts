import { useEffect, useRef } from "react";

/**
 * Bakåtknappen (Android) och webbläsarens bakåt ska först stänga det öppna lagret
 * (dialog, panel, underskärm) och inte byta flik eller stänga appen.
 *
 * Varje öppet lager lägger en historikpost. Bakåt tar bort posten och stänger översta lagret.
 * Stängs lagret på annat sätt (kryss, spara) tas posten bort igen, så historiken inte växer.
 */
type Layer = { id: number; close: () => void; popped: boolean };

const layers: Layer[] = [];
let nextId = 1;
/** Antal popstate-händelser som vi själva orsakat (history.back()) och som ska ignoreras. */
let ignorePops = 0;

export function registerBackLayer(close: () => void): () => void {
  const layer: Layer = { id: nextId++, close, popped: false };
  layers.push(layer);
  try {
    window.history.pushState({ ...(window.history.state ?? {}), backLayer: layer.id }, "", "");
  } catch { /* historik ej tillgänglig */ }
  return () => {
    const i = layers.indexOf(layer);
    if (i >= 0) layers.splice(i, 1);
    // Stängdes lagret utan bakåt-tryck: ta bort vår post om den ligger överst.
    if (!layer.popped && window.history.state?.backLayer === layer.id) {
      ignorePops++;
      window.history.back();
    }
  };
}

/** Anropas från popstate-hanteraren. Returnerar true när händelsen är hanterad här. */
export function handleBackPop(): boolean {
  if (ignorePops > 0) { ignorePops--; return true; }
  const top = layers[layers.length - 1];
  if (!top) return false;
  top.popped = true;
  top.close();
  // Vägrade lagret stängas (t.ex. obligatorisk dialog): lägg tillbaka posten så nästa bakåt inte lämnar sidan.
  setTimeout(() => {
    if (layers.includes(top)) {
      top.popped = false;
      try { window.history.pushState({ ...(window.history.state ?? {}), backLayer: top.id }, "", ""); } catch { /* */ }
    }
  }, 0);
  return true;
}

/** Hook för ett lager vars öppet-läge styrs av komponenten. */
export function useBackLayer(open: boolean, close: () => void) {
  const closeRef = useRef(close);
  closeRef.current = close;
  useEffect(() => {
    if (!open) return;
    return registerBackLayer(() => closeRef.current());
  }, [open]);
}

/** Lager för Radix-innehåll (Dialog/Sheet/AlertDialog): stänger via Escape som Radix redan hanterar. */
export function closeTopmostRadixLayer() {
  document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
}

/** Registrerar ett Radix-lager medan komponenten är monterad. */
export function useRadixBackLayer() {
  useEffect(() => registerBackLayer(closeTopmostRadixLayer), []);
}

/** Endast för tester. */
export function __resetBackStack() { layers.length = 0; ignorePops = 0; }
