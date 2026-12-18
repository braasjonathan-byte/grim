# Roadmap

## iPhone-appen för App Store 18 december 2026
- [x] iPhone-projekt tillagt (bara iPhone, stående, iOS 15.5+) med behörighetstexter, ikon, startbild, HealthKit- och notisbehörighet.
- [x] iPhone kör inbyggd webbkod; Stripe-köp, pris och betalningslänk dolda i iPhone-appen; hälsotexter säger Apple Hälsa.
- [x] Notiser förberedda via samma FCM-utskick; butikstexter i store/app-store-listing.md och steg i docs/ios-release.md.
- [ ] Första kompileringen: kör GitHub-flödet "Capacitor iOS Build check" (kräver macOS, inte tillgängligt här).
- [ ] Apple Developer-konto, signering, GoogleService-Info.plist och APNs-nyckel i Firebase; kräver ägarens konton.
- [ ] Test på riktig iPhone och skärmbilder till App Store.
- [ ] Beslut: Apple-köp för Supporter i iPhone-appen eller fortsatt dolt.
- [ ] Apple Hälsa-export, widget och vilotimer på låsskärmen för iPhone (finns bara på Android).

## Admin password reset 26 November 2026
- [x] Replace rejected shared password with a cryptographically random temporary password; preserve auth protection and change-required behavior.
- [x] 15 regression tests passed; reset function deployed; live authenticated validation/unknown-member checks passed. Signed-in mobile admin confirmation, cancellation, mocked success and password clearing verified; no real member credentials changed.
- [ ] Verify a real password reset and subsequent required password change; awaits an explicitly designated disposable member account (existing members were not modified for testing).

## Google Maps borttaget 25 november 2026
- [x] Ta bort de tre deployade funktionerna route-directions, generate-route och place-search från molnet och från repot; ingen frontend-anropade dem längre.
- [x] Koppla bort Google Maps-anslutningen från projektet, vilket tog bort dess tre hemligheter och de två env-variablerna; kartvyn använder fortfarande OpenStreetMap via Leaflet.
- [x] Rensa den gamla Google Maps-stilen i index.css och den överblivna konfigurationsposten; 623 tester godkända och bygget godkänt.

## Android flow sweep 24 November 2026
- [x] Read native plugin loaders and all Health Connect permission entry points; found the same proxy return in interval speech and a shorter nutrition permission deadline.
- [x] Correct interval speech initialization/speak/stop and nutrition permission waits; start the manual data-sync deadline only after permission choices finish.
- [x] Read remaining native services, Health Connect entry points, notification senders and Android patch integration; 88 tests and Android plugin verification pass, latest automatic app check is successful. No existing records, permissions or settings were modified.
- [ ] Physical Android permission screens, audible speech, lock-screen alerts and actual Crashlytics delivery remain unverified; requires an updated Android app and a device unavailable here.

## Android monitoring 24 November 2026
- [x] Correct the confirmed Health Connect launcher deadline: retain the saved callback up to the existing 125-second limit after direct dispatch; keep the 8-second limit before dispatch and proxy fallback.
- [x] Reproduce notification and Crashlytics failures using Android-like proxies, then correct promise handling; scheduling, cancellation, crash errors/context/user/logs and web no-ops pass regression tests.
- [x] 40 regression tests passed; permission patch upgrade and idempotence verified, automatic app check passed.
- [ ] Verify permissions after >8 seconds, lock-screen notifications and actual Crashlytics delivery on physical Android; requires an updated Android app and device unavailable here.

## Passdistans från Health Connect 19 november 2026
- [x] Läs separat passdistans från rätt källa utan att använda dygnets gångdistans; reproducerbar Android-patch och pluginverifiering godkända.
- [x] Komplettera saknad distans på redan importerade aktiva pass vid nästa hämtning genom passhistoriken utan dubbletter eller ändrad tid/puls/anteckning; uppdatera bara redan delade inlägg.
- [x] 52 regressionstester godkända och senaste automatiska bygge godkänt.
- [ ] Kontrollera faktisk distans för Tacx-passet den 17/11; kräver ny Android-version med ändringen och hämtning på telefonen. Telefonens Health Connect är inte tillgängligt här, och Android-kompilering har inte körts i denna miljö.

## Kvarliggande flikar 18 november 2026
- [x] Hem hämtar resultaten igen vid återkomst, träningsändring och offlinesynk utan ommontering; 12 befintliga tester godkända.
- [x] Bekräftad planstart konsumeras när Träning blir synlig och färdigladdad; inloggad kontroll visar exakt ett arkiveringsanrop efter tidigare besök. Arkiveringen blockerades i kontrollen för att skydda kontots pass. Automatisk kontroll sparad i e2e/tab_refresh.py.

## Eldreaktion och Test2 17 november 2026
- [x] Hämta namn och profilbilder även för personer som eldar utan egna inlägg i flödet.
- [x] Grims bildinlägg visar Test2 utan frågetecken även efter omladdning; 10 befintliga Social-tester godkända. Denna kontroll var endast läsning; tidigare tests ursprung kan inte bekräftas från tillgänglig historik.

## Tacx via Health Connect 17 november 2026
- [x] Upptäckt flyttad från Hem till inloggad app; återkomst och synlig efterkontroll använder passbehörighet, avvisningar är användarspecifika.
- [x] Bekräftad import från båda ingångarna erbjuder delning och respekterar Alltid; sparfel bevarar granskningen och HC-identiteter återanvänder befintliga inlägg.
- [x] Tacx-cykling sparas som genomfört cykelpass med verklig distans; befintlig statistikklassificering behöver ingen ändring.
- [x] 36 regressionstester godkända; inloggad import av 65 min/32,5 km verifierad genom passhistorik och synligt Social-inlägg, testdata borttagna.
- [ ] Kontrollera faktisk Tacx/Health Connect-upptäckt vid start och återkomst på fysisk Android; kräver telefon och uppdaterad app.

## Matskanning 17 november 2026
- [x] Separata komponenter, säker livsmedelsmatchning och justerbara gram/bortval; källor och uppskattningar visas per rad.
- [x] Kamera/galleri direkt från måltiden; bevara granskningen vid sparfel och spara valda rader i en batch med ångra.
- [x] 6 tester godkända och inloggat verkligt matfoto verifierat på mobil: 9 identifierade komponenter, 2 valda rader, 80,5 g, sparfel med bevarade val och korrekt resultat efter omladdning. Datorns kamera/gallerival verifierat. Befintlig åtkomstkontroll oförändrad och testposter borttagna.
- [ ] Kontrollera fysisk Android-kamera och galleri; kräver användarens telefon.

## Health Connect-export 16 november 2026
- [x] Rätta decimalminuter, loggad konditionstid/distans och omskrivning av tidigare felaktiga exporter; 61 Health Connect-tester godkända och bygget grönt.
- [ ] Bekräfta visningen i Samsung Health på fysisk Android-telefon efter uppdaterad app och synk; kräver användarens telefon.

## Hybridinsikter och asynkron sparring 16 november 2026
- [x] Hybridöversikt för fyra UTC-veckor och försiktig jämförelse av löpning efter benpass; ingen slutsats om orsak eller återhämtning.
- [x] Utmana ett uttryckligen delat vänpass, skapa eget pass med sparat facit och jämför avbockade resultat utan automatisk delning/notis.
- [x] 16 regeltester och 7 kärnflödeskontroller godkända; inloggad statistik på mobil/dator, skapande från vänflödet, setregistrering, avslutad jämförelse och omladdning verifierade. Testkopior borttagna. Inga samband visas när underlaget inte räcker.

## Rädda dagsmålet 16 november 2026
- [x] Beräkna upp till tre förslag från egen historik och verkliga svenska baslivsmedel, med återstående energi/protein och utan ändrade mål; en måltid begränsas till 600 kcal och återstående energimål.
- [x] Välj bort ingredienser och välj måltid; spara atomiskt med ångra och bevara förslaget vid fel.
- [x] 11 urvals-/portions-/näringstester och 7 befintliga kärnflödeskontroller godkända; inloggad mobil/dator, bortval, skickfel samt batchloggning/omladdning verifierade. Testposter borttagna.

## Hem och återkomst 16 november 2026
- [x] Visa nästa faktiskt planerade, ej avklarade pass på Hem, även efter dagens pass; ersätter den gamla dubbla nästa-pass-texten.
- [x] Visa en synlig sjudagarssammanfattning från gemensam passhistorik utan påhittade förbättringar.
- [x] 14 datum-/urvals-/jämförelsetester godkända; inloggad mobil/dator visar sparat testpass, nästa pass och fungerande navigation. Tillfällig testdata borttagen.

## Träningsprestanda och databas 16 november 2026
- [x] Isolera passvyns sparning och synkstatus utan ändrad registreringslogik; befintliga separata setrader och vilotimer behålls. Stabil kontext hindrar sparindikatorn från att rendera om hela passvyn.
- [x] Undersök startkontroll och passhistorik; två partiella historikindex används i verifierad frågeplan (31 → 6 bufferträffar). Startkontrollen har redan relevanta index och lämnades oförändrad; inga historiska data kapas. HTTP-mätningen varierar även för oförändrad startkontroll och bevisar inte förbättrad laddtid.
- [x] 46 relevanta tester och 7 inloggade måltids-/pass-/omladdnings-/offlinekontroller godkända, testdata återställda.

## Social 13 november 2026
- [x] 1. Samlad vänsida med profil, träning, meddelande och utmaning; vänförfrågningar före vänlistan.
- [x] 2. Skilj gruppchattar från eventgrupper och ge direkt väg till event.
- [x] 3. Renodla Meddelanden, senaste samtal först och separat Grim-information.
- [x] 4. Tydliga flödesfilter, vänflödet först och målgrupp på varje inlägg; offentligt läsbara inlägg märks Offentligt.
- [x] 5. Destinationsstyrd delning och genväg till befintlig integritet.
- [x] 6. Kompakt utmaningsingång med inbjudningar, pågående och avslutade.
- [x] 7. Bevara meddelanden vid fel, senaste historik och tydliga fel-/tomlägen; bekräftelse, sammanslagning och sessionutkast testade.
- [x] 8. Gemensamma knappar, tryckytor, personrader och sekundära val; Socials dialoger nedifrån på alla skärmar.
- [ ] Inloggad mobil-/datorverifiering av Social och tvåkontoflöde: blockerad av saknad tillgänglig session; användaren ombedd att logga in i förhandsvisningen. Endast inloggningssidan har kontrollerats i webbläsaren denna omgång.

## Tydligare vardag och första start 13 november 2026
- [x] 1. Välj Träning, Kost eller Båda vid första starten utan att ta bort andra funktioner; användarspecifikt val prioriterar Hem-genvägen.
- [x] 5. Statistik besvarar regelbundenhet, jämförbara resultat och vikt med period och underlag; faktisk historik verifierad på mobil och dator, 28/90-dagarsgränser testade.
- [x] 6. Social öppnar med vänner och frivilliga utmaningar; tydliga inbjudningar och lämna-val, inga automatiska inlägg. Vänvy och skapardialog verifierade; tvåkontoflödet för inbjudan/acceptans fortfarande inte manuellt verifierat.
- [x] 7. Första registreringen utan krav på kroppsdata, med tydlig första uppgift; välkomstfrågan visad med simulerad förstagångsstatus på befintligt inloggat konto, valet sparat och samma matsökning öppnad. Inte verifierat med ett nyskapat konto.

## Nästa förbättringar 13 november 2026
- [x] Ge fler hårt kritiska förbättringsförslag, utan att utöka implementationen.
- [x] Ge konkreta lösningsförslag för de kritiserade punkterna.
- [x] 1. Sök inställningar och öppna rätt val direkt; Maxpuls öppnar och fokuserar rätt fält på mobil och dator.
- [x] 2. Förklarande statistik med jämförbar styrkevolym, kondition på samma distans och faktisk viktförändring; verifierat mot registrerad historik.
- [x] 8. Frivilliga vänutmaningar för pass och träningsdagar; privat testutmaning skapad, ställning läst och testet borttaget. Inbjudan/acceptans mellan två konton inte manuellt verifierad.
- [x] 10. Kost, statistik och utmaningar skiljer fel från tom data; snabbpost bevaras i sessionen och vid misslyckad sparning, verifierat utan internet. Inte generell offlinelagring för alla formulär.

## Vardagsförbättringar 13 november 2026
- [x] 1. Lugnare Hem med tre snabbval och samlad vecköversikt.
- [x] 2. Kontrast i alla teman och tydligare primära/sekundära knappar; 66 kontrasttester godkända.
- [x] 3. Större träningsfält och separat föregående resultat; kg-fält 80×44 och ingen mobil överbredd verifierat i Tema 1–3.
- [x] 4. Färre skuggor och rutor, behåll Grims rundade identitet.
- [x] 5. Matregistrering direkt under datumet, behåll kostringarna; mat- och viktsnabbval verifierade inloggad.
- [x] 8. Integritetsöversikt med nuvarande synlighet och äldre inlägg; verifierad inloggad utan att ändra delningsval.

## Inställningar 9 november 2026
- [x] Flytta statistikvisningens inställningar till en egen Statistik-kategori.
- [x] Dölj valet Visa Spotify i träningsvyn helt.

## Health Connect till Social 9 november 2026
- [x] Lägg till explicit publicering till Social från delningsrutan för genomförda Health Connect-pass; manuell publicering visar alltid granskningsdialogen.
- [x] Testa att det importerade passets nyckel och sammanfattning publiceras korrekt; 13 tester godkända, inlägg verifierat i Social med tid/distans/puls och testinlägget borttaget.

## Maxpuls och kontrast 9 november 2026
- [x] Gör texten i samtliga hjälpmedelsrutor läsbar i Tema 1–3; Tema 2 verifierad till 9,21:1 och profilfältens kontrast korrigerad.
- [x] Lägg till maxpuls ovanför FTP i Inställningar med gemensam validering och lagring; 80–230 bpm skyddas även i databasen och sparning över omladdning är verifierad.
- [x] Använd sparad maxpuls för pulszoner i nya och redan genomförda pass; 20 tester godkända och gammalt pass i vecka 11 verifierat med ändrad maxpuls.

## Teman november 2026
- [x] Lägg till Tema 1–3 med användarens godkända kulörer.
- [x] Verifiera läsbar text i kostens Mallar-knapp i Tema 1–3, även vid pekning; kontrast minst 5,55:1 och bygget godkänt.

## Testrapport 17 okt 2026 (punkt 1–4)
- [x] 1. Offlinesynk: omspelning körs nu var 15:e sekund, vid "online" och när appen blir synlig; vyn laddar om när kön spelats upp (grim:offline-queue-flushed) och cachen sparar server+köade rader så inget försvinner vid omladdning.
- [x] 2. Livsmedels-RLS verifierad: alla inloggade läser, bara skaparen ändrar/raderar (avsiktligt).
- [x] 3. Validering: negativa/orimliga konditionsvärden nekas (tid, distans, puls 30–220), set-fält nekar ogiltiga värden med felmeddelande i stället för tyst 0, DB-trigger speglar gränserna (distans 0–300 km, puls 30–220), 6 tester godkända.
- [x] 4. Utmärkelser räknas om vid passändring/borttagning och låses om för alla prestationsmått (tonnage, reps, distans, pass, streak, utmaningar) – inte bara volym.

- [x] Enhetsval för ingredienser i receptvyn, med oförändrade näringsvärden; 30 tester godkända och 140 g havregryn → 4 dl → 140 g verifierat inloggad.

- [x] Rätta skillnaden mellan streckkod och textsökning: gemensam produktdata, spara skannade produkter i livsmedelsbanken; sökning verifierad inloggad och sparandet täckt av tester. Extern märkessökning kan tillfälligt fallera och visar då fel i stället för noll träffar.

- [x] Gemensam inmatningsvalidering: decimalkomma, gränser, felmeddelanden, bekräftelser, databasskydd och uteslutning av orimliga gamla värden.
- [x] Lägg till 100 passanpassade peppformuleringar och verifiera att jämförelserna gäller rätt övning och träningsform (13 tester godkända).

- [x] Ta bort kategorierna "Träningsinnehåll" och "Community" från Verktyg-fliken.
- [x] Flytta "Radera konto"-knappen in i Inställningar längst ner.
- [x] Flytta passknapparna längst ned i träningskortet och gör passnamnet tryckbart för namnbyte.
- [x] Flytta snabbvalen Mål/Recept/Mallar/Igår i Kost upp till att ligga direkt under veckodagen.

## Health Connect / Samsung Health (godkänd plan)
- [x] Android-resurs `privacy_policy_url` för Health Connects samtyckesvy.
- [x] Sömnstöd i hälsopluginet, patchat reproducerbart i alla byggen.
- [x] Granulär behörighetsstatus per datatyp (aktivitet, pass, puls, sömn) med åtgärdsknapp.
- [x] Datahämtning och lagring inklusive sömn (kolumnen `sleep_minutes`).
- [x] Uppdaterad integritetspolicytext om hälsodata.
- [x] Verifiering: tester, Android-pluginverifiering, typkontroll.
- [x] Fixa native launcher-livscykel, appspecifik Behörigheter-vy och HC-01–HC-08-diagnostik.
- [x] Eliminera evig hälsosynk: hård JS-timeout, rätt produktionsväg och verifierad native-patch i varje Android-bygge.
- [x] Isolera Health Connect-dialogens launcher/callback i en egen Android-aktivitet och återställ patchen automatiskt efter npm-installation.
- [x] Deklarera proxy-aktiviteten även när pluginmanifestet saknar application-nod och låt native-felet hinna före UI-timeouten.
- [x] Uppgradera Health Connect-klienten från 1.2.0-alpha01 till 1.2.0-alpha06 för Android 16 och verifiera versionen i varje bygge.

## Passloggning (okt 2026)
- [x] Vilotimer på som standard vid avbockning, Hoppa över/+30 s
- [x] Passlängd från första avbockade set
- [x] Set/volym/ton från samma avbockade set
- [x] Synkbanner flyttar inte layout
- [x] Knapp "Nytt enskilt pass" med aktiv plan
- [x] Varning vid tom vikt
- [x] Avslutade pass publiceras korrekt igen

## Kondition & statistik (okt 2026)
- [x] Intervallpass sparar total tid (arbete+vila), varje intervall och vila
- [x] Validera konditionsinmatning (tomt pass, orimlig fart/tempo)
- [x] Planens löppass: förifyllt tempo räknas inte som resultat; kräver loggning; fråga innan arkivering vid planstart
- [x] Sökning "Löpning" ger träffar
- [x] Hem "Veckan x/y" och Statistik räknar samma
- [ ] Topplista med fler mått än antal pass

## Kost-testrapport 2026-10-13 (50 fynd)
- [x] K1 träning höjer dagsmål/kolhydrater, löppass räknas via distans
- [x] K2/H4 Mål och kostvy väntar på data innan värden visas/sparas
- [x] K3 Mål skriver bara vikt när den faktiskt ändrats (utgår från senaste vägning)
- [x] H1 dubbelklick-skydd: Lägg till, Igår, Mallar
- [x] H3 sökning: mjolk, kycklingfilé, engelska ord, energigel/whey
- [x] H5 kön ej angivet → medelvärde; H6 (delvis) förklaringar i Mål
- [ ] H2 omtest långa namn, H6 ordlista/intro, H7 restaurangsökning, H8 datumförskjutning löppass
- [x] H2 egna livsmedel: namngräns 120 tecken, dubbelklicksskydd
- [x] M1 kcal/makro-kontroll i Snabbpost och Eget livsmedel
- [x] M6 recept: radera, portioner 1–50; M7 radera egna livsmedel; M8 ångra vid borttag i Redigera, bekräfta mallradering
- [x] L2 standardmakron = 2000 kcal; L4 förhandsvisning vid ogiltig mängd; L5 versaler/kamerafel/förkortningar; L7 streckkodsvalidering; L8 varning framtida dag; L17 förklaring Igår
- [x] M4 prognos räknar ologgade dagar med snittet, L1 avrundning, L9 fiber "rek.", L12 namngräns, L16 fliken stannar, M17 recepttext
- [x] M2 cykelkcal från watt, M3 watt-enhet på Hem och i delning, M19 måltidsnamn på knappen
- [x] H6 ordlista: kcal, makros P/F/K och TDEE förklaras i Hjälp & tips
- [x] M9 "Söker…" visas i stället för "Inga träffar" medan sökningen pågår
- [x] M10 gamla märkesprodukter rensas direkt vid ny sökning
- [x] M13 målet räknas automatiskt om när vikt/profil ändras i Mål (verifierat i koden)
- [x] M15 viktprognos kräver minst 5 vägningar över 7 dagar, annars förklaring
- [x] L6 svensk sortering (Å/Ä/Ö sist) i livsmedelslistan
- [x] L12 egna måltider får 15 % av dagsmålet i stället för 0 kcal
- [x] L13 viktgrafens högeraxel döljs utan vägningar; "kg på N dagar" visar faktiskt spann
- [x] L15 varning vid stängning av Mål med osparade ändringar
- [x] L18 Förbränt ⓘ har tryckbar förklaring (fanns redan)
- [x] L19 sportdryck/gel/sportbar räknas inte in i matkvaliteten
- [x] L20 topplistan visar bara "Du syns inte" när du faktiskt är dold
- [x] Mål: protein/fett/kolhydrater som reglage som bara sparar när de summerar till kalorierna, med knapp som återställer till ursprungliga värden (verifierad i appen)
- [ ] Kvar: H2 omtest långa namn, H6 nybörjarintro, H7 restaurangsökning, H8 datum löppass (behöver återskapas), M5 tomma grafer, M11 sökordning/portioner, M12 mikrovärden, M14 målhistorik, M16 bakåtknapp/omladdning, M18 fiber vid byte, L3 gränser, L10 enheter, L11 Esc/tillgänglighet, L14 vatten över 8 glas
- [x] Vikt sparas alltid som vägning: profil, mål och kost loggar till body_weight_logs via src/lib/bodyWeight.ts och graferna laddar om direkt (grim:weight-changed)
