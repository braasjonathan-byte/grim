import { describe, it, expect } from "vitest";
import { tabFromNotificationUrl } from "@/lib/workoutOngoing";

describe("notistryck → flik", () => {
  it("läser fliken ur extra.url", () => {
    expect(tabFromNotificationUrl("/?tab=workout")).toBe("workout");
    expect(tabFromNotificationUrl("/?tab=nutrition&x=1")).toBe("nutrition");
  });
  it("ignorerar saknade eller konstiga värden", () => {
    expect(tabFromNotificationUrl(undefined)).toBeNull();
    expect(tabFromNotificationUrl("/")).toBeNull();
    expect(tabFromNotificationUrl("/?tab=<script>")).toBeNull();
  });
});
