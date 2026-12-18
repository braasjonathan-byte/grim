import { describe, expect, it } from "vitest";
import { canOfferPurchases } from "@/lib/purchases";

describe("canOfferPurchases", () => {
  it("döljer Stripe-köp i iPhone-appen", () => {
    expect(canOfferPurchases("ios")).toBe(false);
  });
  it("visar köp på webben och i Android-appen", () => {
    expect(canOfferPurchases("web")).toBe(true);
    expect(canOfferPurchases("android")).toBe(true);
  });
});
