import { Helmet } from "react-helmet-async";

const Privacy = () => {
  return (
    <div className="min-h-screen bg-background text-foreground">
      <Helmet>
        <title>Integritetspolicy – Grim</title>
        <meta name="description" content="Integritetspolicy för Grim – hur appen samlar in, lagrar och hanterar dina personuppgifter." />
        <link rel="canonical" href="https://grim.lovable.app/privacy" />
      </Helmet>

      <main className="max-w-3xl mx-auto px-5 py-8 space-y-6">
        <button
          type="button"
          onClick={() => {
            if (window.history.length > 1) window.history.back();
            else window.location.href = "/";
          }}
          className="text-xs text-muted-foreground hover:text-foreground underline"
        >
          ← Tillbaka
        </button>
        <header className="space-y-2">
          <h1 className="text-3xl font-bold">Integritetspolicy</h1>
          <p className="text-sm text-muted-foreground">Senast uppdaterad: 1 december 2026</p>
        </header>

        <section className="space-y-2">
          <h2 className="text-xl font-bold">1. Personuppgiftsansvarig</h2>
          <p className="text-sm leading-relaxed">
            Grim ("vi", "appen") är personuppgiftsansvarig för behandlingen av dina personuppgifter
            i denna app. Kontakt: grimtraning@gmail.com
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="text-xl font-bold">2. Vilka uppgifter vi samlar in</h2>
          <ul className="list-disc pl-5 space-y-1 text-sm leading-relaxed">
            <li><strong>Kontouppgifter:</strong> e-postadress, namn, lösenord (krypterat).</li>
            <li><strong>Profil:</strong> ålder, kön, längd, vikt, träningsmål (frivilligt).</li>
            <li><strong>Trännings- och kostdata:</strong> pass, övningar, måltider, mått, foton du laddar upp.</li>
            <li><strong>Hälso- och sensordata:</strong> puls och rörelse vid pass. Grim läser aldrig din position; en karta över passets rutt sparas bara om du importerar ett pass som redan har en rutt (Health Connect eller en GPX/TCX/FIT-fil).</li>
            <li><strong>Enhetsdata:</strong> enhetstyp, OS-version, push-token, kraschloggar.</li>
            <li><strong>Användning:</strong> anonymiserad statistik om hur appen används.</li>
          </ul>
        </section>

        <section className="space-y-2">
          <h2 className="text-xl font-bold">3. Varför vi behandlar uppgifterna</h2>
          <ul className="list-disc pl-5 space-y-1 text-sm leading-relaxed">
            <li>För att leverera appens funktioner (träningsloggning, statistik, planer).</li>
            <li>För att synkronisera dina data mellan enheter.</li>
            <li>För att skicka aviseringar du har valt att ta emot.</li>
            <li>För att förbättra appen och åtgärda fel.</li>
            <li>För att uppfylla rättsliga skyldigheter.</li>
          </ul>
        </section>

        <section className="space-y-2">
          <h2 className="text-xl font-bold">4. Rättslig grund</h2>
          <p className="text-sm leading-relaxed">
            Behandlingen sker enligt avtal (för att leverera tjänsten), samtycke (känsliga
            uppgifter som hälsa) och berättigat intresse (förbättring och säkerhet).
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="text-xl font-bold">4b. Health Connect och Apple Health</h2>
          <p className="text-sm leading-relaxed">
            Om du själv väljer att koppla Grim till Health Connect (Android, t.ex. Samsung Health)
            eller Apple Health läser vi följande efter ditt uttryckliga samtycke:
          </p>
          <ul className="list-disc pl-5 space-y-1 text-sm leading-relaxed">
            <li><strong>Steg</strong> – för dagsöversikt, veckostatistik och steg under gång-, löp- och vandringspass.</li>
            <li><strong>Aktiva och totala förbrända kalorier</strong> – för dagsöversikt, kostbalans och veckostatistik.</li>
            <li><strong>Distans</strong> – för dagsöversikt och de pass du importerar.</li>
            <li><strong>Träningspass</strong> – typ, start- och sluttid, titel, anteckningar, segment och varv, så att du kan registrera dem i din träningslogg.</li>
            <li><strong>Fart, effekt (watt), kadens och höjdmeter</strong> – som en del av de pass du importerar, t.ex. inomhuscykling med en trainer-app som Tacx. Visas som grafer och sammanfattning i passet.</li>
            <li><strong>Träningsrutter</strong> – om du har gett Grim åtkomst till rutter i Health Connect visas passets karta i din träningslogg.</li>
            <li><strong>Puls och vilopuls</strong> – dygnsvärden (snitt, lägsta, högsta) och som en del av de pass du importerar.</li>
            <li><strong>Vikt</strong> – för att visa din senaste vägning.</li>
            <li><strong>Sömn</strong> – som underlag för återhämtning.</li>
          </ul>
          <p className="text-sm leading-relaxed">
            Data läses när du öppnar appen, trycker på synka eller importerar ett pass. Om du slår på
            bakgrundssynk läser Grim även data i bakgrunden ungefär varannan timme (kräver separat
            samtycke i Health Connect).
          </p>
          <p className="text-sm leading-relaxed">
            Om du själv slår på det skriver Grim följande till Health Connect – inget annat:
          </p>
          <ul className="list-disc pl-5 space-y-1 text-sm leading-relaxed">
            <li><strong>Träningspass</strong> – passtyp, start- och sluttid, förbrända aktiva kalorier och distans.</li>
            <li><strong>Kost</strong> – per måltid och dag: kalorier, protein, fett, kolhydrater, fiber och socker.</li>
            <li><strong>Vatten</strong> – hur mycket du har druckit per dag.</li>
          </ul>
          <p className="text-sm leading-relaxed">
            Hälsodata sparas på ditt konto och delas aldrig med annonsörer eller säljs. Den används
            inte för reklam och skickas inte till AI-tjänsterna nedan. Du kan när som helst återkalla
            åtkomsten i Health Connect eller Apple Health, och radera det som sparats genom att radera
            ditt Grim-konto.
          </p>
        </section>


        <section className="space-y-2">
          <h2 className="text-xl font-bold">5. Lagring och säkerhet</h2>
          <p className="text-sm leading-relaxed">
            Dina uppgifter lagras krypterat hos våra molnleverantörer (Supabase/EU). Åtkomst skyddas
            med Row Level Security – endast du kan läsa dina data. Vi lagrar uppgifterna så länge
            ditt konto är aktivt eller så länge det krävs enligt lag.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="text-xl font-bold">6. Delning med tredje part</h2>
          <p className="text-sm leading-relaxed">
            Vi säljer aldrig dina uppgifter. Vi delar endast data med underbiträden som behövs för
            att driva tjänsten:
          </p>
          <ul className="list-disc pl-5 space-y-1 text-sm leading-relaxed">
            <li><strong>Supabase</strong> (via Lovable Cloud) – databas, inloggning, fillagring och serverfunktioner. Här lagras dina uppgifter (EU).</li>
            <li><strong>Lovable</strong> – driftar webbappen (grim.lovable.app) och tar emot vanliga tekniska anslutningsuppgifter som IP-adress när appen laddas.</li>
            <li><strong>Lovable AI-gateway med modeller från Google (Gemini) och OpenAI</strong> – bara när du själv använder en AI-funktion: matfoto, röst- eller textbeskrivning av mat, formcheck-video, skärmbild av pass, AI-tränaren och uppläsning av intervaller. Då skickas just det underlaget (bild, ljud, video eller text) för att ta fram svaret. Det används inte för reklam.</li>
            <li><strong>Google Firebase</strong> – push-aviseringar (Firebase Cloud Messaging, med en enhetstoken) och kraschrapporter (Crashlytics: enhetsmodell, appversion, felinformation och ditt användar-id).</li>
            <li><strong>Webbläsarens push-tjänst</strong> (t.ex. Google, Mozilla eller Apple) – levererar aviseringar om du slår på dem i webbappen.</li>
            <li><strong>Google (Gmail)</strong> – skickar mejl för lösenordsåterställning till din återställningsadress.</li>
            <li><strong>Stripe</strong> – betalningar för medlemskap/prenumeration.</li>
            <li><strong>Open Food Facts</strong> – näringsdata vid streckkodsskanning och matsökning (bara streckkod eller sökord skickas, ingen personlig data).</li>
            <li><strong>ExerciseDB</strong> – övningsbilder och övningssök (bara övningsnamn skickas).</li>
            <li><strong>OpenStreetMap och CARTO</strong> – kartbilder när en importerad rutt visas (din IP-adress och kartans område).</li>
            <li><strong>Google Fonts och Wikimedia Commons</strong> – typsnitt och vissa bilder hämtas därifrån (din IP-adress).</li>
          </ul>
        </section>

        <section className="space-y-2">
          <h2 className="text-xl font-bold">7. Dina rättigheter (GDPR)</h2>
          <ul className="list-disc pl-5 space-y-1 text-sm leading-relaxed">
            <li>Få tillgång till dina uppgifter.</li>
            <li>Rätta felaktiga uppgifter.</li>
            <li>Radera ditt konto och alla data ("rätten att bli glömd").</li>
            <li>Begränsa eller invända mot viss behandling.</li>
            <li>Dataportabilitet – få ut dina data i maskinläsbart format: tryck på <strong>Ladda ner all din data</strong> under Profil → Inställningar → Konto så får du en JSON-fil med allt du har loggat (pass och set, kost, vatten, vikt, mål, profil m.m.).</li>
            <li>Lämna klagomål till Integritetsskyddsmyndigheten (IMY).</li>
          </ul>
          <p className="text-sm leading-relaxed">
            Du kan radera ditt konto direkt i appen under Profil → Inställningar, eller kontakta
            grimtraning@gmail.com.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="text-xl font-bold">8. Barn</h2>
          <p className="text-sm leading-relaxed">
            Appen är inte avsedd för barn under 13 år. Vi samlar inte medvetet in uppgifter från barn.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="text-xl font-bold">8b. Trivselregler och användarinnehåll</h2>
          <p className="text-sm leading-relaxed">
            I Grims sociala flöde, kommentarer och chatt gäller nolltolerans mot trakasserier,
            hat, hot, spam och olämpligt eller olagligt innehåll. Du kan när som helst rapportera
            inlägg eller användare samt blockera andra användare direkt i appen. Rapporterat
            innehåll granskas och tas bort, och konton som bryter mot reglerna kan stängas av.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="text-xl font-bold">9. Ändringar</h2>
          <p className="text-sm leading-relaxed">
            Vi kan uppdatera denna policy. Väsentliga ändringar meddelas i appen.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="text-xl font-bold">10. Kontakt</h2>
          <p className="text-sm leading-relaxed">
            Frågor om personuppgifter: <a className="underline" href="mailto:grimtraning@gmail.com">grimtraning@gmail.com</a>
          </p>
        </section>
      </main>
    </div>
  );
};

export default Privacy;
