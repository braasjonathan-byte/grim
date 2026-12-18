import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'se.grim.app',
  appName: 'Grim',
  webDir: 'dist',
  // Load the published web app live so recipes, texts and fixes update on
  // every publish without a new AAB. The bundled dist is only a fallback.
  server: {
    url: 'https://grim.lovable.app',
    androidScheme: 'https',
    allowNavigation: ['grim.lovable.app'],
  },
  android: {
    includePlugins: [
      '@capacitor/haptics',
      '@capacitor/screen-orientation',
      '@capacitor/push-notifications',
      '@capacitor/local-notifications',
      '@capacitor/status-bar',
      '@capacitor/camera',
      '@capacitor-mlkit/barcode-scanning',
      'capacitor-native-settings',
      '@capacitor-community/bluetooth-le',
      '@capacitor-community/text-to-speech',
      '@capacitor-firebase/app',
      '@capacitor-firebase/crashlytics',
      'capacitor-health',
      'send-intent',
      '@capacitor/dialog',
    ],
  },
  ios: {
    // Lock to portrait on iOS
    contentInset: 'always',
    // iOS kör alltid den inbyggda webbkoden: scripts/patch-ios-config.cjs tar
    // bort server.url ur den genererade iOS-konfigurationen vid varje sync.
    // send-intent (Android-delning in i appen) lämnas utanför iOS-bygget.
    includePlugins: [
      '@capacitor/app',
      '@capacitor/haptics',
      '@capacitor/screen-orientation',
      '@capacitor/push-notifications',
      '@capacitor/local-notifications',
      '@capacitor/status-bar',
      '@capacitor/camera',
      '@capacitor/dialog',
      '@capacitor-mlkit/barcode-scanning',
      'capacitor-native-settings',
      '@capacitor-community/bluetooth-le',
      '@capacitor-community/keep-awake',
      '@capacitor-community/text-to-speech',
      '@capacitor-firebase/app',
      '@capacitor-firebase/crashlytics',
      'capacitor-health',
    ],
  },
  plugins: {
    CapacitorHttp: {
      enabled: true,
    },
    LocalNotifications: {
      smallIcon: 'ic_stat_grim',
      iconColor: '#6B8E5A',
    },
    ScreenOrientation: {
      lockOrientation: 'portrait',
    },
  },
};

export default config;
