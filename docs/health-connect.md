# Health Connect / Samsung Health i Grim

Samsung Health har ingen öppen konsument-API. På Android skriver Samsung Health sin
data till systemets Health Connect-lager, och Grim läser därifrån via
`capacitor-health`. Apple Health används på iOS via samma plugin.

## Kedjan

1. `isHealthSupported()` – körs appen nativt? Annars visas inget hälsokort.
2. `healthAvailability()` – `available` | `not-installed` | `not-supported`.
   På Android tolkas "inte tillgänglig" som att Health Connect saknas eller
   behöver uppdateras, och kortet visar en knapp till Play Store.
3. `requestHealthPermissions()` – begär alla behörigheter i en dialog, med
   reservbegäran för enbart grunddatan (steg, aktiva kalorier, distans) om
   enheten avvisar hela uppsättningen. Fel kastas som `HealthError` med kod.
   Dialoganropet har en hård 120-sekundersgräns som inte kan pausas av Androids
   fokus-/synlighetsstatus. Hela den manuella synken har dessutom ett fristående
   180-sekunders säkerhetsnät, så knappen kan aldrig lämnas i laddningsläge.
4. `readHealthDays(days)` – aggregerade dygnsvärden (steg, aktiva kalorier,
   sömn). Health Connect aggregerar själv över källor, så samma steg räknas
   inte dubbelt även om både telefon och klocka skriver dem.
5. `readHealthWorkouts(days)` – pass med tid, distans (m → km), kalorier och
   puls. `dedupeWorkouts` slår ihop pass av samma typ som överlappar minst 50 %
   i tid (Samsung Health + klocka), och behåller det med mest data.
6. `importHealthWorkouts` – skapar pass och klarmarkering i Grim med
   `week = 0` och dagnyckeln `YYYY-MM-DD_hc<key>`, vilket gör importen
   idempotent.

## Synkfönster

`syncWindowDays(lastSync)` räknar ut hur långt bakåt som ska hämtas utifrån
senaste lyckade synk: minst 2 dagar (dagens värden ändras hela tiden), högst 30.
Tidpunkten sparas i localStorage (`grim_health_last_sync`) först när sparandet
mot databasen lyckats, så ett nätverksfel aldrig skapar ett hål i datan.
Dygnsrader skrivs med `upsert` på `user_id,day` – upprepad synk kan inte dubblera.

## Dagnycklar och tidszon

Dygn grupperas i telefonens lokala tidszon. En UTC-nyckel skulle flytta svensk
data ett dygn bakåt (lokal midnatt = 22:00 UTC föregående dag).

## Felkoder och spårning

- `HC-01`: Health Connect är inte installerat.
- `HC-02`: Health Connect-providern behöver uppdateras.
- `HC-03`: Android kunde inte registrera eller starta behörighets-launchern.
- `HC-03b`: själva starten av behörighetsrutan misslyckades direkt (native `HC_NATIVE_05`), ingen ruta hann visas.
- `HC-04`: inget svar kom inom tidsgränsen och det går inte att bekräfta att rutan visades.
- `HC-04b`: rutan svarade (native `HC_NATIVE_06`) men svaret gick inte att tolka eller kunde inte kopplas till det väntande anropet.
- `HC-05`: användaren nekade grundbehörighet.
- `HC-06`: bara en del av datatyperna tilläts.
- `HC-07`: behörighet finns men datahämtningen timeoutade.
- `HC-08`: data hämtades men kunde inte sparas i Grim.
- `HC-99`: verkligt okategoriserat fel.

Varje steg loggas med tidsstämpel i webbappen (`[health] ... step=...`) och i
Android Logcat med taggen `CapHealth`: launcher-registrering, dialogstart,
dialogsvar, data-request, data-svar, databasstart och databassvar.

Pluginets `ActivityResultLauncher` registreras synkront i `Plugin.load()`, som
Capacitor kör från `BridgeActivity.onCreate`. Den verkliga avvikelsen i
originalpluginet var att den redan registrerade launchern startades från
`Dispatchers.IO`; Grims reproducerbara patch flyttar starten till UI-tråden och
avvisar direkt med `HC_NATIVE_03` om setupen ändå misslyckas.
Native-watchdoggen avvisar bryggan innan det sparade anropet släpps; om ordningen
vänds kan Capacitor tappa felet och lämna JavaScript-löftet permanent väntande.

Behörighetsrutan startas alltid via Googles dokumenterade väg först:
`PermissionController.createRequestPermissionResultContract()` + den launcher som
registrerades i `load()` med `registerForActivityResult`. Först om den kastar ett
fel används Capacitors `startActivityForResult` med `@ActivityCallback` som reserv,
och då tvättas intenten från `FLAG_ACTIVITY_NEW_TASK` (en ny task levererar aldrig
tillbaka något resultat). Callbacken loggar rått svar (`dialog-result-raw`:
resultCode, om data finns, extras-nycklar), och watchdoggen väljer kod utifrån vad
som faktiskt hänt: `HC_NATIVE_06` om callbacken kom men var oanvändbar,
`HC_NATIVE_05` om intenten aldrig kunde bekräftas, annars `HC_NATIVE_04`.

Knappen **Behörigheter** provar flera intents i ordning: appspecifika
`MANAGE_HEALTH_PERMISSIONS` (systemet och Health Connect-appen), den allmänna
Health Connect-sidan, och till sist själva Health Connect-appen. Misslyckas alla
svarar native med `HC_NATIVE_SETTINGS`.

## Livscykel

Statusen läses om varje gång appen kommer i förgrunden, så en åtkomst som
återkallats i Health Connect syns direkt i kortet.

## Android-krav (kontrolleras av `scripts/verify-android-plugins.cjs`)

- `minSdkVersion 26`.
- `android.permission.health.*` för steg, aktiva och totala kalorier, distans,
  pass (`READ_EXERCISE`), puls och sömn.
- `<queries>` för `com.google.android.apps.healthdata` och
  `androidx.health.ACTION_SHOW_PERMISSIONS_RATIONALE`.
- Rationale-aktiviteten `se.grim.app.HealthPrivacyActivity` med kategorierna
  `DEFAULT` och `HEALTH_PERMISSIONS`, som öppnar `privacy_policy_url`
  (https://grim.lovable.app/privacy) i telefonens webbläsare.
- `scripts/patch-capacitor-health.cjs` lägger till sömnstöd i pluginet.
- Samma reproducerbara patch ersätter pluginets gamla
  `androidx.health.connect:connect-client:1.2.0-alpha01` med `1.2.0-alpha06`.
  Google rättade säkringen av Health Connect-intents och signaturvalideringen i
  alpha05 samt uppdaterade Health Connects release-/utvecklarcertifikat i
  alpha06. Detta är särskilt viktigt för den inbyggda Health Connect-modulen på
  Android 14+ och den testade Android 16-enheten.
- Projektet bygger redan med `compileSdkVersion 36` och `targetSdkVersion 36`,
  vilket motsvarar Android 16. Ingen SDK-höjning behövdes.
- Alla Android-flöden patchar före `cap sync`, verifierar den installerade
  Kotlin-källan och rensar bara pluginets kompilerade utdata för att förhindra
  att en gammal native-klass återanvänds från cache.

## Inte byggt: bakgrundssynk

Att läsa data när appen är stängd kräver behörigheten
`android.permission.health.READ_HEALTH_DATA_IN_BACKGROUND`, en bakgrundsjobb-
implementation (t.ex. WorkManager via ett eget plugin) och ett särskilt
godkännande av datatypanvändningen i Play Console. Inget av detta är påbörjat.
Idag synkas data när användaren öppnar appen eller trycker på Synka.

## Paketsynlighet (Android 11+)

`AndroidManifest.xml` innehåller blocket `HC_QUERIES_V2` i `<queries>`: paketen
`com.google.android.apps.healthdata`, `com.google.android.healthconnect.controller`,
`com.android.healthconnect.controller` samt intent-actions för behörighetsbegäran
(`androidx.health.ACTION_REQUEST_PERMISSIONS`,
`android.health.connect.action.REQUEST_HEALTH_PERMISSIONS`), inställningar och rationale.
Saknas detta kan `resolveActivity` ge null och tillgänglighetskontrollen ge falskt negativt.

Native-patchen markerar dessutom `resolveActivity == null` som icke-fatalt
(`GRIM_RESOLVE_NONFATAL`): det loggas som `dialog-intent-unresolved` men dialogen startas ändå.
`scripts/verify-android-plugins.cjs` stoppar bygget om något av detta saknas.

## Lokalt Android Studio-bygge (från 2026-10-27)

`npx cap sync android` kör nu automatiskt `scripts/cap-sync-after.cjs`
(npm-hook `capacitor:sync:after`): Firebase, Health Connect-manifestet
(rationale-aktivitet + Android 14 `VIEW_PERMISSION_USAGE`-alias + `<queries>`),
system-insets och `verify-android-plugins`. Tidigare gjordes detta bara i CI,
så lokala AAB:er kunde sakna aliaset – då känner Health Connect inte igen Grim,
behörighetsrutan stängs direkt och Grims inställningssida studsar.
Kör: `npm i && npm run android:prepare`, sedan Clean + Build i Android Studio.

## Passimport (GRIM_WORKOUT_IMPORT_V2)

Hur ett Health Connect-pass (t.ex. Tacx inomhuscykling) blir ett Grim-pass, och vad som tidigare tappades.

**Native (`GrimWorkoutImport.kt`, `GrimWorkoutSeries.kt`, `GrimWorkoutDistance.kt`, patch: `scripts/patch-health-workout-import.cjs`)**

- Pass läses med `pageToken` och med `Instant` (inte `LocalDateTime`).
- Titel, anteckningar, segment, varv, aktivitetskod, enhetsnamn, höjdmeter (`ElevationGainedRecord`).
- Kalorier ur riktiga `ActiveCaloriesBurnedRecord`/`TotalCaloriesBurnedRecord`, proportionerade efter överlapp med passet; ett pass som inte har några kaloriposter får inga kalorier. Aggregatet `TOTAL_CALORIES_BURNED` används inte: Health Connect härleder det som aktiva kalorier plus basalförbränning för luckor.
- Puls begränsas till passets tidsintervall (dygnsposter från klockan läckte annars in i snitt/max), dubbletter på samma tidpunkt räknas en gång och rätt källa väljs (passets egen app om den har minst hälften så många samplingar som den bästa, annars den bästa).
- Fart, effekt och kadens (watt/rpm) läses per källa, begränsas till passet och sammanfattas (`grimSeries.summary`).
- Steg räknas bara från passets egen app, utom för gång/löpning/vandring/trappor (telefonens steg under en cykeltur är brus).
- Distans: om ingen rå post överlappar frågas Health Connect efter ett aggregat över passet.

**Behörigheter**: `READ_SPEED`, `READ_POWER`, `READ_CYCLING_PEDALING_CADENCE`, `READ_ELEVATION_GAINED` (hälsobehörigheter, aldrig plats). Finns i manifestet, i `PERMISSION_GROUPS.workoutDetails` (Behörigheter-skärmen) och frågas med `requestMissingHealthPermissions()`: `requestHealthPermissions()` återvänder direkt när grunddatan redan är beviljad, så befintliga användare fick annars aldrig frågan. Play Console → Health Connect-deklarationen måste lista datatyperna Speed, Power, Cycling pedaling cadence och Elevation gained.

**JS (`healthWorkoutData.ts`, `healthSync.ts`)**: råpass från olika appar som överlappar (≥ 50 %, cykel = cykel/spinning) slås ihop i stället för att det ena kastas (Tacx: fart/watt/kadens, klocka: puls/kalorier). Basen väljs på starttid och id, inte på datamängd, så passets nyckel aldrig byter identitet när mer data synkas. Äldre APK:er kan inte ge ny data, men puls klipps ändå och steg för cykling tas bort.

**Sparande och komplettering**: `__hc_meta__` har nu kalorier, aktiva kalorier, watt, kadens, fart, höjdmeter, titel, anteckningar m.m. och visas i passdetaljen. Ett pass kan importeras innan appen/klockan hunnit synka allt, så `missingHealthExtrasPatch` kompletterar redan importerade rader vid nästa läsning (puls, kalorier, distans, `logged_distance_km`/`logged_pulse`), med `updated_at`-skydd och utan att skriva över redigerade värden.

**Redigering av importerade pass**: konditionsraden (`__cond__<namn>`) innehåller förutom formulärfälten (tid, distans, tempo, puls, höjdmeter) även importerad data som formuläret inte visar: `hr` (pulskurva), `pulseMax`, `pulseMin`, `series` (puls/distans/watt/kadens/fart) och `route`/`routeSource`. Formuläret bygger om raden från sina egna fält, så `withImportedCardioFields` (`src/lib/importedCardioFields.ts`) lägger tillbaka dessa från den sparade raden vid varje sparning (både i `ConditioningEditCard` och i `WorkoutView` mot den senast sparade raden). Fält som formuläret själv har satt vinner. `__hc_meta__` (watt, kadens, fart, kalorier, källa) är en egen nyckel i `logged_weights` och berörs inte av redigeringen. Regressionstest: `src/test/importedWorkoutEdit.test.tsx`.

**Import och klarmarkering (2026-12-08)**

- Ett importerat pass är **inte klarmarkerat**: raden sparas med `done = false` och utan `__cond_done__`. Användaren bockar själv av passet i Träning. Därför räknas det varken i statistik eller streak (`isCompletedWorkout`) förrän det är klarmarkerat, och delningsfrågan (`HealthWorkoutSharing`) kommer först då (den utlöses inte längre av importen). «Importerat» styrs av att raden finns, oavsett klarmarkering; en halvskriven import som körs om nollställer aldrig ett pass som redan klarmarkerats.
- Kompletteringen av redan importerade pass (puls, kalorier, distans, serie) läser raderna direkt ur `workout_completions` och fungerar därför även innan passet klarmarkerats.
- **Tidsspann**: när flera appar skrivit samma pass täcker det ihopslagna passet hela spannet (tidigaste start, senaste slut), så pulsen efter basens slut inte klipps. Nyckeln påverkas inte.
- **Identitet**: `__hc_meta__` sparar `startMs`, `endMs` och `members` (nycklar för alla ingående pass). Nyckeln kan byta när en annan app senare blir bas; passet känns då igen på nyckel, på `members` eller på ≥ 50 % överlapp med samma aktivitetsslag, och importeras inte en andra gång. Äldre rader får fälten vid nästa komplettering.
- **Ersättning av planerade pass**: importen tar bara bort ett planerat, ej klarmarkerat pass samma dag om HELA planen är konditionsrader av samma slag som det importerade (`plannedMatchesImported`). Styrka, blandade pass och okända pass behålls alltid; importerad styrka/yoga m.m. tar aldrig bort något.
- **Kalorier**: sparade kalorier raderas bara när APK:n skickar `caloriesChecked = true` (behörighet finns och ingen läsning föll). Den flaggan kommer med nästa AAB; äldre APK:er raderar inget.
- **Stigning** visas aldrig för inomhuspass (`indoor` i metadatan, med reservregel på radens namn för äldre pass).
- **Löpning/löpband** räknas som samma aktivitet vid ihopslagning (`workoutFamily`).

