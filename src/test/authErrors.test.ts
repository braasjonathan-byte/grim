import { describe, it, expect } from "vitest";
import { isAuthRejection } from "@/lib/authErrors";

describe("isAuthRejection", () => {
  it("riktiga avslag räknas", () => {
    expect(isAuthRejection({ name: "AuthApiError", status: 400, message: "Invalid Refresh Token: Already Used" })).toBe(true);
    expect(isAuthRejection({ status: 401, message: "x" })).toBe(true);
    expect(isAuthRejection({ message: "Invalid Refresh Token: Refresh Token Not Found" })).toBe(true);
  });
  it("nätfel, timeout och serverfel räknas inte", () => {
    expect(isAuthRejection({ name: "AuthRetryableFetchError", status: 0, message: "Failed to fetch" })).toBe(false);
    expect(isAuthRejection(new TypeError("Failed to fetch"))).toBe(false);
    expect(isAuthRejection({ status: 503, message: "unavailable" })).toBe(false);
    expect(isAuthRejection({ status: 429, message: "rate" })).toBe(false);
    expect(isAuthRejection({ status: 0, message: "" })).toBe(false);
    expect(isAuthRejection(null)).toBe(false);
  });
});
