import { beforeEach, describe, expect, it } from "vitest";
import { readSeenFriendActivities, writeSeenFriendActivities } from "@/lib/friendActivities";

describe("readSeenFriendActivities", () => {
  beforeEach(() => localStorage.clear());

  it("returnerar tom karta när localStorage är trasig", () => {
    localStorage.setItem("seenFriendActivities", "{inte json");
    expect(readSeenFriendActivities()).toEqual({});
  });

  it("ignorerar icke-strängvärden", () => {
    localStorage.setItem("seenFriendActivities", JSON.stringify({ Anna: "2026-01-01", Bob: 3 }));
    expect(readSeenFriendActivities()).toEqual({ Anna: "2026-01-01" });
  });

  it("skriver och läser tillbaka", () => {
    writeSeenFriendActivities({ Anna: "2026-01-02" });
    expect(readSeenFriendActivities()).toEqual({ Anna: "2026-01-02" });
  });
});
