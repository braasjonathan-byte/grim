# iPhone-appen (Xcode, TestFlight & App Store)

iPhone-projektet ligger i `ios/` med:
- Inbyggd webbkod (`scripts/patch-ios-config.cjs` tar bort `server.url` vid varje `npx cap sync ios`).
- `ios/App/App/GoogleService-Info.plist` (Firebase iOS-app `se.grim.app` i projekt `grim-73ea5`, redan inkopplad i Xcode-projektet).
- `ios/App/App/PrivacyInfo.xcprivacy` (Apples integritetsmanifest för Capacitor & Firebase).
- Inga Stripe-köp, priser eller betalningslänkar i iPhone-appen (`src/lib/purchases.ts`).

## Så skiljer sig iPhone från Android

- **Inbyggd webbkod.** Android laddar `grim.lovable.app` live. iPhone kör koden som byggs in i appen. Ändringar når iPhone först med en ny version i TestFlight / App Store.
- **Inget Stripe-köp.** `src/lib/purchases.ts` döljer köpknappar, priser, Supporter-dialoger och låsta Supporter-teman för användare utan medlemskap i iPhone-appen. Befintliga Supporters behåller sin åtkomst.
- **Notiser** går via samma FCM-utskick som Android (`AppDelegate.swift` byter Apples APNs-token mot en FCM-token).
- **Hälsodata** läser steg, aktiva kalorier, puls, sömn, vikt och pass från Apple Hälsa (skrivning/bakgrundssynk/widget finns bara på Android).
- Bara iPhone (ingen iPad), stående läge, iOS 15.5 eller senare.

---

## Del A: Testa på din egen Mac + iPhone direkt (även utan betalt Apple Developer-konto)

Du kan bygga och köra Grim på din iPhone redan i dag via Xcode på din Mac:

### Förutsättningar på Mac
1. **Xcode** (från Mac App Store) + Command Line Tools (`xcode-select --install`).
2. **Node.js 22** och **CocoaPods** (`brew install cocoapods` eller `sudo gem install cocoapods`).
3. **iPhone** med Utvecklarläge påslaget (*Inställningar › Integritet och säkerhet › Utvecklarläge*).

### Steg för steg
```bash
git clone https://github.com/braasjonathan-byte/grim.git
cd grim
npm ci --legacy-peer-deps
npm run ios:prepare
open ios/App/App.xcworkspace
```
*(Öppna alltid `.xcworkspace`, aldrig `.xcodeproj`.)*

1. I Xcode: klicka på **App** längst upp till vänster → **Signing & Capabilities**.
2. Bocka i **Automatically manage signing** och välj ditt **Team**.
   - **Med gratis Apple-ID (Personal Team):** byt tillfälligt Bundle Identifier till t.ex. `se.grim.app.dev` och ta bort *Push Notifications* och *HealthKit* under Signing & Capabilities (Apple kräver betalt Developer-konto för de två behörigheterna). Övriga funktioner (inloggning, pass, kost, kamera/streckkod, röst, Bluetooth-puls, säker bottennavigering) går att testa direkt!
   - **Med betalt Apple Developer-konto:** behåll `se.grim.app` samt både *HealthKit* och *Push Notifications*.
3. Anslut din iPhone med USB-kabel, välj den som mål överst i Xcode och tryck **▶ (Run)**.
4. Första gången: gå till *Inställningar › Allmänt › VPN och enhetshantering* på iPhone och godkänn ditt utvecklarcertifikat.

### Checklista på riktig iPhone
- Inloggning och kontoregistrering (inkl. länk till integritetspolicy & trivselregler)
- Säkra kanter runt topp- och bottennavigeringen (Dynamic Island / notch + hemindikator)
- Kamera, streckkodsskanner, måltidsfoto och röstlogg
- Pulsmätare via Bluetooth
- Rapportera/blockera i Social och kontoradering under *Verktyg › Inställningar › Konto › Radera konto*
- *(Med betalt Apple Developer-konto)*: Push-notiser och Apple Hälsa-import

---

## Del B: Automatiskt TestFlight-släpp via GitHub Actions (när Apple Developer-kontot är klart)

### 1. Engångsinställning hos Apple & Firebase
1. **Apple Developer Program** (99 USD/år): registrera App ID `se.grim.app` med **HealthKit** och **Push Notifications** påslagna.
2. **Firebase › Project settings › Cloud Messaging**: ladda upp en **APNs-nyckel (.p8)** från Apple Developer så push-notiser levereras till iPhone.
3. **App Store Connect**: skapa appen *Grim* med bundle ID `se.grim.app`.
4. Skapa en **Apple Distribution**-certifikatfil (`.p12`), en **App Store Provisioning Profile** (`.mobileprovision`) för `se.grim.app`, samt en **App Store Connect API Key** (`.p8`, roll *App Manager*).

### 2. Lägg in GitHub Secrets i repot (*Settings › Secrets and variables › Actions*)

| Secret-namn | Innehåll |
| --- | --- |
| `APPLE_TEAM_ID` | Ditt 10-teckens Apple Team ID |
| `IOS_DIST_CERT_BASE64` | `base64 -i dist-cert.p12 \| pbcopy` |
| `IOS_DIST_CERT_PASSWORD` | Lösenordet till `.p12`-filen |
| `IOS_KEYCHAIN_PASSWORD` | Valfritt slumpmässigt lösenord för tillfällig CI-nyckelring |
| `IOS_PROVISIONING_PROFILE_BASE64` | `base64 -i Grim_App_Store.mobileprovision \| pbcopy` |
| `IOS_PROVISIONING_PROFILE_NAME` | Profilens exakta namn i Apple Developer (t.ex. `Grim App Store`) |
| `APP_STORE_CONNECT_API_KEY_ID` | Key ID för din `.p8`-nyckel |
| `APP_STORE_CONNECT_API_ISSUER_ID` | Issuer ID (UUID) från App Store Connect |
| `APP_STORE_CONNECT_API_KEY_BASE64` | `base64 -i AuthKey_XXXX.p8 \| pbcopy` |
| `IOS_GOOGLE_SERVICE_INFO_PLIST_BASE64` | *(Valfri)* Base64 av `GoogleService-Info.plist` om du vill åsidosätta filen i repot |

### 3. Aktivera arbetsflödet
Kopiera `docs/release-ios.yml.template` till `.github/workflows/release-ios.yml` och pusha (kräver rättighet att ändra GitHub Actions-workflows). Kör sedan **Actions › Release iOS to TestFlight › Run workflow**.

---

## Del C: App Store Connect-underlag

- **Texter, integritetsdeklaration & App Review Notes:** `store/app-store-listing.md`.
- **Skärmbilder:** 6,9" (`1320 × 2868`) och 6,5" (`1284 × 2778`).
- **Åldersgräns:** 13+ (chatt och användarinnehåll; rapportera och blockera finns i appen).
