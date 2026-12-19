/** Väntar på att en video ska söka till en tid. Timeout så formkollen inte hänger. */
export function waitForVideoSeek(
  video: HTMLVideoElement,
  time: number,
  timeoutMs = 3000,
): Promise<void> {
  return new Promise((resolve, reject) => {
    let settled = false;
    const finish = (error?: Error) => {
      if (settled) return;
      settled = true;
      video.removeEventListener("seeked", onSeeked);
      video.removeEventListener("error", onError);
      clearTimeout(timer);
      if (error) reject(error);
      else resolve();
    };
    const onSeeked = () => finish();
    const onError = () => finish(new Error("Kunde inte läsa filmen"));
    const timer = setTimeout(() => finish(new Error("Kunde inte läsa filmen")), timeoutMs);
    video.addEventListener("seeked", onSeeked);
    video.addEventListener("error", onError);
    try {
      video.currentTime = time;
    } catch {
      finish(new Error("Kunde inte läsa filmen"));
    }
  });
}
