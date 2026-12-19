# iPhone-appen (App Store)

iPhone-projektet ligger i `ios/`. Det är inte byggt eller kört på en iPhone
ännu – första bygget görs med GitHub-flödet **Capacitor iOS Build check** eller
i Xcode på en Mac.

## Så skiljer sig iPhone från Android

- **Inbyggd webbkod.** Android laddar grim.lovable.app live. iPhone kör koden
  som följer med i appen (`scripts/patch-ios-config.cjs` tar bort `server.url`
  efter varje `npx cap sync ios`). Ändringar når iPhone först med en ny version
  i App Store.
- **Inget Stripe-köp.** `src/lib/purchases.ts` döljer köp, pris och
  betalningslänk i iPhone-appen. Befintliga Supporters behåller sin åtkomst.
- **Notiser** går via samma FCM-utskick som Android. `AppDelegate.swift` byter
  Apples enhetstoken mot en FCM-token.
- **Hälsodata** läser steg, aktiva kalorier och pass från Apple Hälsa. Export
  till hälsoappen, bakgrundssynk, widget, vilotimer på låsskärmen och delning
  in i appen finns bara på Android.
- Bara iPhone (ingen iPad), stående läge, iOS 15.5 eller senare.

## Privacy manifest

`ios/App/App/PrivacyInfo.xcprivacy` är tillagd för App Store-krav (Health & Fitness, e-post, foton, kraschdata; required-reason APIs för UserDefaults och FileTimestamp). Kontrollera att den inkluderas i Xcode-target vid bygge.

## Det här måste göras med Apple-kontot

1. Apple Developer Program (99 USD/år) och app-id `se.grim.app` med
   **HealthKit** och **Push Notifications** påslagna.
2. Firebase: lägg till en iOS-app med paket-id `se.grim.app`, ladda ner
   `GoogleService-Info.plist` och dra in den i Xcode under `App/App`
   (bocka i målet App). Utan filen startar inte kraschrapportering och notiser,
   och Firebase-delarna kan krascha appen vid start. Lägg inte filen i git.
3. Firebase › Project settings › Cloud Messaging: ladda upp en APNs-nyckel
   (.p8) från Apple-kontot.
4. Xcode: välj team under Signing & Capabilities, kontrollera att HealthKit och
   Push Notifications står med, sätt version/byggnummer. Byt `aps-environment` till `production` i App.entitlements för riktiga släpp.
5. `npm run ios:prepare`, sedan Product › Archive och ladda upp till
   App Store Connect / TestFlight.

## App Store Connect

- Texter: `store/app-store-listing.md`.
- Skärmbilder: 6,9" (1320 × 2868) och 6,5" (1284 × 2778). Verifiera aktuella krav i App Store Connect.
- Integritetsdeklaration: kontaktuppgifter (e-post), hälsa och kondition,
  användarinnehåll (bilder, meddelanden), identifierare, diagnostik (krascher).
  Ingen spårning, ingen reklam.
- Testkonto till granskarna (smeknamn + lösenord) och en kort notering om att
  hälsodata är frivilligt och hur man raderar kontot (Verktyg › Inställningar).
- Ålder: 13+ (chatt och användarinnehåll; rapportera/blockera finns).

## Att kontrollera på en riktig iPhone

Inloggning, säkra kanter runt bottennavigeringen, kamera/streckkod, röstlogg,
notiser, Apple Hälsa-behörighet och import av pass, pulsmätare via Bluetooth.
