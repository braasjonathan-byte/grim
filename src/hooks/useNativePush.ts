import { useEffect, useRef } from "react";
import { Capacitor } from "@capacitor/core";
import { supabase } from "@/integrations/supabase/client";
import { hasValidSessionFor } from "@/lib/sessionGuard";

// Disabled by default: Capacitor PushNotifications.register/requestPermissions can
// terminate the Android process natively on some devices/configurations, before
// JavaScript catch handlers run. Enable explicitly only after the APK is stable.
const NATIVE_PUSH_ENABLED = import.meta.env.VITE_ENABLE_NATIVE_PUSH === "true";

/**
 * Registers native push notifications (FCM/APNs) when running inside
 * a Capacitor native shell. Stores the device token in device_push_tokens.
 * This hook is a no-op on the web (PWA uses Web Push instead).
 */
export function useNativePush(userId: string | null) {
  const registeredRef = useRef(false);

  useEffect(() => {
    registeredRef.current = false;
    if (!userId) return;
    if (!Capacitor.isNativePlatform()) return;
    if (!NATIVE_PUSH_ENABLED) {
      void import("@/lib/crashlytics")
        .then(({ logCrashlyticsMessage }) => logCrashlyticsMessage("Native push auto-registration skipped"))
        .catch(() => undefined);
      return;
    }
    if (!Capacitor.isPluginAvailable("PushNotifications")) return;

    let cleanupNativeListeners: (() => void) | undefined;
    let cancelled = false;

    const setup = async () => {
      try {
        const { PushNotifications } = await import("@capacitor/push-notifications");
        if (cancelled) return;

        // Request permission
        const permResult = await PushNotifications.requestPermissions();
        if (permResult.receive !== "granted") {
          console.log("Native push permission denied");
          return;
        }

        // Create a high-importance Android channel so notifications make sound
        // and show as heads-up. Must exist before the first notification arrives.
        if (Capacitor.getPlatform() === "android") {
          try {
            await PushNotifications.createChannel({
              id: "grim_default",
              name: "Grim Notiser",
              description: "Standardkanal för Grim push-notiser",
              importance: 5, // 5 = MAX (heads-up + sound)
              visibility: 1,
              sound: "default",
              vibration: true,
              lights: true,
            });
          } catch (chErr) {
            console.error("Failed to create notification channel:", chErr);
          }
        }

        // Listen for registration success
        PushNotifications.addListener("registration", async (token) => {
          console.log("Native push token:", token.value);
          const platform = Capacitor.getPlatform(); // 'android' | 'ios'

          // Utan giltig session blockerar databasen skrivningen – försök igen senare.
          if (!(await hasValidSessionFor(userId))) {
            console.warn("Hoppar över push-registrering: ingen giltig session.");
            return;
          }

          // Upsert token
          await supabase
            .from("device_push_tokens")
            .delete()
            .eq("user_id", userId)
            .eq("token", token.value);

          const { error } = await supabase.from("device_push_tokens").insert({
            user_id: userId,
            token: token.value,
            platform,
          });
          if (error) {
            console.error("Kunde inte spara push-token:", error.message);
            return;
          }

          registeredRef.current = true;
        });

        // Listen for registration errors
        PushNotifications.addListener("registrationError", (err) => {
          console.error("Native push registration error:", err);
        });

        // Handle notification received while app is open
        PushNotifications.addListener("pushNotificationReceived", (notification) => {
          console.log("Push received in foreground:", notification);
        });

        // Handle notification tap
        PushNotifications.addListener("pushNotificationActionPerformed", (action) => {
          const url = action.notification.data?.url;
          if (url) {
            window.location.href = url;
          }
        });

        // Register with FCM/APNs — wrap in try/catch since this throws
        // hard if google-services.json / Firebase isn't configured.
        try {
          await PushNotifications.register();
        } catch (regErr) {
          console.error("PushNotifications.register() failed:", regErr);
        }

        cleanupNativeListeners = () => {
          PushNotifications.removeAllListeners();
        };
      } catch (err) {
        console.error("Native push setup error:", err);
      }
    };

    setup();

    return () => {
      cancelled = true;
      cleanupNativeListeners?.();
    };
  }, [userId]);
}
