import { describe, expect, it, vi } from "vitest";
import { waitForVideoSeek } from "@/lib/videoSeek";

describe("waitForVideoSeek", () => {
  it("löser när seeked kommer", async () => {
    const video = document.createElement("video");
    const pending = waitForVideoSeek(video, 1.5, 1000);
    video.dispatchEvent(new Event("seeked"));
    await expect(pending).resolves.toBeUndefined();
  });

  it("avvisar om seeked aldrig kommer", async () => {
    vi.useFakeTimers();
    const video = document.createElement("video");
    const pending = waitForVideoSeek(video, 1.5, 50);
    const assertion = expect(pending).rejects.toThrow("Kunde inte läsa filmen");
    await vi.advanceTimersByTimeAsync(60);
    await assertion;
    vi.useRealTimers();
  });
});
