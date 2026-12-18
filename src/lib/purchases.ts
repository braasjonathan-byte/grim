import { Capacitor } from "@capacitor/core";

/**
 * Supporter-medlemskapet säljs via Stripe på webben och i Android-appen.
 * I iPhone-appen får köp av digitala funktioner bara ske via Apples eget
 * betalsystem, så där visas varken köpknapp, pris eller länk till betalning.
 * Befintliga medlemmar behåller sin åtkomst på alla enheter.
 */
export function canOfferPurchases(platform: string = Capacitor.getPlatform()): boolean {
  return platform !== "ios";
}
