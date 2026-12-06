const KEY = "grim_camera_explained_v1";

/**
 * Förklarar kort varför kameran behövs, första gången den faktiskt ska användas,
 * i stället för att systemet frågar vid första start utan sammanhang.
 * Returnerar false om användaren väljer att avbryta (då öppnas ingen kamera och
 * systemet frågar inte, så frågan «Tillåt kamera?» finns kvar till nästa gång).
 */
export async function explainCameraBeforeFirstUse(
  deps: { confirm?: (msg: string) => boolean; storage?: Pick<Storage, "getItem" | "setItem">; isGranted?: () => Promise<boolean> } = {},
): Promise<boolean> {
  const storage = deps.storage ?? localStorage;
  try { if (storage.getItem(KEY)) return true; } catch { /* ignore */ }
  try {
    const granted = deps.isGranted ? await deps.isGranted() : await cameraAlreadyGranted();
    if (granted) { try { storage.setItem(KEY, "1"); } catch { /* ignore */ } return true; }
  } catch { /* okänt: förklara ändå */ }
  const ok = (deps.confirm ?? ((m) => window.confirm(m)))(
    "Grim använder kameran för att du ska kunna fotografera mat, streckkoder och framstegsbilder. Bilderna sparas bara hos dig och dina vänner om du väljer att dela dem.\n\nTryck OK och tillåt kameran i nästa ruta.",
  );
  if (ok) { try { storage.setItem(KEY, "1"); } catch { /* ignore */ } }
  return ok;
}

async function cameraAlreadyGranted(): Promise<boolean> {
  const { Camera } = await import("@capacitor/camera");
  const p = await Camera.checkPermissions();
  return p.camera === "granted";
}
