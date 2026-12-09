# AI-tränaren (hedersmedlemmar)

## Flöde
1. Planmenyn (`PlanPicker`) visar "🤖 AI-tränaren". Icke-medlemmar ser kortet låst med förklaring.
2. `AiCoachPlanner`: chattintervju (`ai-coach` action `interview`) tills AI:n har mål, erfarenhet, träningstyp, veckodagar, passlängd, utrustning, skador, preferenser och (vid lopp) datum/distans. Historiken skickas som kort text (`buildHistoryContext`).
3. `generate`: AI:n skriver bara en kompakt MALL (faser, några passmallar, progression, var avlastnings- och testveckor ligger; `TEMPLATE_SCHEMA` i `_shared/aiCoachTemplate.ts`). Koden expanderar mallen deterministiskt till hela veckor (`expandTemplate`), servern validerar (`validateAiPlan`, ett nytt försök vid fel), appen kopplar övningar till katalogen och validerar igen. Mallen är ~5–10 gånger kortare än en full plan, så bygget går på ungefär en halv minut i stället för två.
4. Förhandsvisning med motivering per pass och övning → "Godkänn och spara" (`saveApprovedPlan`).

## Veckojustering
Körs vid appstart och när appen kommer i förgrunden (`AiCoachWeeklyNotice`, högst en gång i timmen), inte via pg_cron:
loggade pass läses bara via `workoutHistory.ts` (arkitekturregel) och den parsningen finns bara i appen.
Den senast avslutade veckan justeras en gång (unik `(plan_id, week)`), ändringarna gäller direkt och visas i en notis.

## Passammanfattning
Efter varje klarmarkerat pass (även importerade Health Connect-pass när de bockas av): siffror mot senaste liknande pass och snittet för 4 veckor, jämförelse mot AI-planen, coachkommentar och ett tips. Sparas i `workout_summaries` och visas i passdetaljen i historiken.

## Driftsättning
- Migrering: `supabase/migrations/20261209090000_ai_coach.sql`.
- Edge-funktion: `ai-coach` (använder `LOVABLE_API_KEY`, `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`).
