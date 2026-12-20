/**
 * Enda källan till bottenavståndet (--grim-bottom-safe) i Android-appen.
 *
 * Bakgrund: Capacitors SystemBars skjuter in --safe-area-inset-bottom = systemfältets
 * höjd (X), och WebView kan dessutom rapportera en visuell viewport som är X lägre än
 * layout-viewporten. Förr lades båda på (nav-padding X + förankringslyft X) => remsa på
 * ca ett systemfält. Hårdkodad 0 gav tvärtom UI bakom knapparna (WebView:n är kant-till-kant).
 *
 * Här räknas avståndet ut EN gång: max(det visuella gapet, X, env) — aldrig summan.
 * X blir 0 bara när vi har tydligt bevis för att WebView:n redan ligger ovanför
 * systemfältet (env() = 0 OCH WebView:n är kortare än skärmen med minst topp + fält).
 * Vid osäkerhet används X, så att UI aldrig hamnar bakom systemknapparna.
 */

export interface BottomInsetSignals {
  /** Capacitors injicerade --safe-area-inset-bottom (px), 0 om saknas. */
  injectedBottom: number;
  /** Skiljer ett uttryckligt 0 från äldre skal som inte injicerar något värde. */
  injectedBottomPresent?: boolean;
  /** Capacitors injicerade --safe-area-inset-top (px). */
  injectedTop: number;
  /** WebView:ns egen env(safe-area-inset-bottom) (px); bara > 0 om fältet överlappar WebView:n. */
  envBottom: number;
  /** layout-höjd - (visualViewport.height + offsetTop); 0 om okänt. */
  visualGap: number;
  /** screen.height - innerHeight (CSS px). */
  screenMinusInner: number;
  /** Tangentbordsfokus: ignorera visuellt gap (tangentbordet hanteras separat). */
  textInputFocused: boolean;
}

const MAX_VISUAL_GAP_PX = 140;
const MIN_VISUAL_GAP_PX = 4;
const LEGACY_BOTTOM_CLEARANCE_PX = 48;

export function webViewAlreadyInset(s: BottomInsetSignals): boolean {
  if (s.injectedBottom <= 0) return false;
  if (s.envBottom > 0.5) return false;
  return s.screenMinusInner >= s.injectedTop + s.injectedBottom * 0.8;
}

export function resolveBottomClearance(s: BottomInsetSignals): number {
  const hasInjectedBottom = s.injectedBottomPresent ?? s.injectedBottom > 0;
  // Äldre skal kan sakna både injection och env trots överlappande systemknappar.
  // Behåll däremot ett uttryckligt 0 och bevisligen inskjutna WebViews.
  const fallback = !hasInjectedBottom && s.envBottom <= 0 ? LEGACY_BOTTOM_CLEARANCE_PX : 0;
  const inset = webViewAlreadyInset(s) ? 0 : Math.max(0, s.injectedBottom, s.envBottom, fallback);
  const gapValid =
    !s.textInputFocused &&
    Number.isFinite(s.visualGap) &&
    s.visualGap >= MIN_VISUAL_GAP_PX &&
    s.visualGap <= MAX_VISUAL_GAP_PX;
  const visual = gapValid ? s.visualGap : 0;
  return Math.round(Math.max(inset, visual));
}

const px = (value: string | null | undefined) => {
  const n = parseFloat(value ?? "");
  return Number.isFinite(n) ? n : 0;
};

export function startAndroidBottomInset(): void {
  if (typeof window === "undefined" || typeof document === "undefined") return;
  const root = document.documentElement;

  const probe = document.createElement("div");
  probe.setAttribute("aria-hidden", "true");
  probe.style.cssText =
    "position:fixed;left:0;bottom:0;width:0;height:0;visibility:hidden;pointer-events:none;padding-bottom:env(safe-area-inset-bottom,0px)";
  const attachProbe = () => {
    if (!probe.isConnected) document.body?.appendChild(probe);
  };

  const hasFocusedTextInput = () => {
    const a = document.activeElement;
    return (
      a instanceof HTMLInputElement ||
      a instanceof HTMLTextAreaElement ||
      (a instanceof HTMLElement && a.isContentEditable)
    );
  };

  const compute = () => {
    attachProbe();
    const vv = window.visualViewport;
    const layoutHeight = root.clientHeight || window.innerHeight;
    const injectedBottom = root.style.getPropertyValue("--safe-area-inset-bottom");
    const signals: BottomInsetSignals = {
      injectedBottom: px(injectedBottom),
      injectedBottomPresent: Number.isFinite(parseFloat(injectedBottom)),
      injectedTop: px(root.style.getPropertyValue("--safe-area-inset-top")),
      envBottom: probe.isConnected ? px(getComputedStyle(probe).paddingBottom) : 0,
      visualGap: vv ? layoutHeight - (vv.height + vv.offsetTop) : 0,
      screenMinusInner: (window.screen?.height ?? 0) - window.innerHeight,
      textInputFocused: hasFocusedTextInput(),
    };
    const value = `${resolveBottomClearance(signals)}px`;
    if (root.style.getPropertyValue("--grim-bottom-safe") !== value) {
      root.style.setProperty("--grim-bottom-safe", value);
    }
  };

  let frame = 0;
  const schedule = () => {
    if (frame) return;
    frame = window.requestAnimationFrame(() => {
      frame = 0;
      compute();
    });
  };

  compute();
  [300, 1000, 2500].forEach((ms) => window.setTimeout(compute, ms));

  const vv = window.visualViewport;
  vv?.addEventListener("resize", schedule);
  vv?.addEventListener("scroll", schedule);
  window.addEventListener("resize", schedule);
  window.addEventListener("orientationchange", () => window.setTimeout(compute, 150));
  window.addEventListener("pageshow", schedule);
  document.addEventListener("focusin", schedule);
  document.addEventListener("focusout", () => window.setTimeout(compute, 250));
  // Capacitor skriver om --safe-area-inset-* när insets ändras (tangentbord, rotation).
  new MutationObserver(schedule).observe(root, { attributes: true, attributeFilter: ["style"] });
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", schedule, { once: true });
}
