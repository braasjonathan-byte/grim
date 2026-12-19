import { beforeEach, describe, expect, it } from "vitest";
import { getSnapshotById, getSnapshotSummaries } from "@/hooks/useDataSnapshots";

describe("användaravgränsade data snapshots", () => {
  beforeEach(() => {
    localStorage.clear();
    localStorage.setItem("grim_data_snapshots", JSON.stringify([
      { id: "user-a:2026-12-19", userId: "user-a", timestamp: "2026-12-19T08:00:00Z", label: "fredag", data: {} },
      { id: "user-b:2026-12-19", userId: "user-b", timestamp: "2026-12-19T09:00:00Z", label: "fredag", data: {} },
    ]));
  });

  it("visar bara den inloggade användarens ögonblicksbilder", () => {
    expect(getSnapshotSummaries("user-a").map((s) => s.id)).toEqual(["user-a:2026-12-19"]);
    expect(getSnapshotById("user-b:2026-12-19", "user-a")).toBeUndefined();
    expect(getSnapshotById("user-a:2026-12-19", "user-a")?.userId).toBe("user-a");
  });
});
