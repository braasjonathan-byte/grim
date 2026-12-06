import { Capacitor } from "@capacitor/core";

const STORAGE_KEY = "grim_initial_permissions_requested_v1";

/**
 * Kör en gång per enhet vid första start (spåras i localStorage). Native frågar den ingenting
 * längre: kamera/foton frågas när de behövs, push i sitt eget flöde. På webben frågas notiser.
 *
 * Works for both Capacitor native (APK/iOS) and PWA/web. Each request
 * is wrapped in try/catch so a single failure never blocks the others.
 */
export async function requestInitialPermissions(): Promise<void> {
  try {
    if (localStorage.getItem(STORAGE_KEY)) return;
  } catch {
    /* localStorage unavailable — still attempt once */
  }

  const isNative = Capacitor.isNativePlatform();

  if (isNative) {
    // Kamera och foton frågas först när de behövs (se pickImage och cameraPermissionExplainer),
    // med en kort förklaring. Att fråga vid första start utan sammanhang gör att många svarar nej.

    // Ingen platsbehörighet: Grim spelar inte in pass med GPS (Health Connect
    // ersätter det).

    // Do not request push permission during startup/login. On Android, some
    // Capacitor PushNotifications permission paths can crash natively before JS
    // can catch the failure. Native push is requested only from explicit flows.
  } else {
    // Web / PWA — only notifications are pre-prompted.
    // Camera/photo access is requested by the browser on first use.
    try {
      if ("Notification" in window && Notification.permission === "default") {
        await Notification.requestPermission();
      }
    } catch (err) {
      console.warn("Notification permission request failed:", err);
    }
  }

  try {
    localStorage.setItem(STORAGE_KEY, "1");
  } catch {
    /* ignore */
  }
}
