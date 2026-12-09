-- AI-tränaren (hedersmedlemmar): AI-planer, veckojusteringar, passammanfattningar och missbruksskydd.

-- Hedersmedlem eller admin, samma regel som get_my_access_status.
CREATE OR REPLACE FUNCTION public.is_honorary_member(_user_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT COALESCE((SELECT p.is_honorary FROM public.profiles p WHERE p.user_id = _user_id), false)
      OR public.has_role(_user_id, 'admin'::public.app_role);
$function$;
REVOKE ALL ON FUNCTION public.is_honorary_member(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_honorary_member(uuid) TO authenticated;

-- En AI-plan per rad. Bara en aktiv per användare; en ny plan ersätter den gamla (status 'replaced').
CREATE TABLE IF NOT EXISTS public.ai_training_plans (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'replaced')),
  profile jsonb NOT NULL,
  plan jsonb NOT NULL,
  weekdays text[] NOT NULL,
  start_date date NOT NULL,
  last_adjusted_week integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT ai_training_plans_size CHECK (octet_length(plan::text) < 400000 AND octet_length(profile::text) < 20000)
);
CREATE UNIQUE INDEX IF NOT EXISTS ai_training_plans_one_active ON public.ai_training_plans (user_id) WHERE status = 'active';
ALTER TABLE public.ai_training_plans ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Own AI plans readable" ON public.ai_training_plans;
CREATE POLICY "Own AI plans readable" ON public.ai_training_plans FOR SELECT TO authenticated USING (user_id = auth.uid());
DROP POLICY IF EXISTS "Honorary insert own AI plans" ON public.ai_training_plans;
CREATE POLICY "Honorary insert own AI plans" ON public.ai_training_plans FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid() AND public.is_honorary_member(auth.uid()));
DROP POLICY IF EXISTS "Honorary update own AI plans" ON public.ai_training_plans;
CREATE POLICY "Honorary update own AI plans" ON public.ai_training_plans FOR UPDATE TO authenticated
  USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid() AND public.is_honorary_member(auth.uid()));
DROP POLICY IF EXISTS "Delete own AI plans" ON public.ai_training_plans;
CREATE POLICY "Delete own AI plans" ON public.ai_training_plans FOR DELETE TO authenticated USING (user_id = auth.uid());
DROP TRIGGER IF EXISTS ai_training_plans_updated_at ON public.ai_training_plans;
CREATE TRIGGER ai_training_plans_updated_at BEFORE UPDATE ON public.ai_training_plans
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- Veckojusteringar. (plan_id, week) är unik så att två enheter aldrig justerar samma vecka två gånger.
CREATE TABLE IF NOT EXISTS public.ai_plan_adjustments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  plan_id uuid NOT NULL REFERENCES public.ai_training_plans(id) ON DELETE CASCADE,
  week integer NOT NULL CHECK (week > 0),
  changes jsonb NOT NULL DEFAULT '[]'::jsonb,
  seen_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT ai_plan_adjustments_unique UNIQUE (plan_id, week),
  CONSTRAINT ai_plan_adjustments_size CHECK (octet_length(changes::text) < 20000)
);
ALTER TABLE public.ai_plan_adjustments ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Own adjustments readable" ON public.ai_plan_adjustments;
CREATE POLICY "Own adjustments readable" ON public.ai_plan_adjustments FOR SELECT TO authenticated USING (user_id = auth.uid());
DROP POLICY IF EXISTS "Honorary insert own adjustments" ON public.ai_plan_adjustments;
CREATE POLICY "Honorary insert own adjustments" ON public.ai_plan_adjustments FOR INSERT TO authenticated
  WITH CHECK (
    user_id = auth.uid() AND public.is_honorary_member(auth.uid())
    AND EXISTS (SELECT 1 FROM public.ai_training_plans p WHERE p.id = plan_id AND p.user_id = auth.uid())
  );
DROP POLICY IF EXISTS "Update own adjustments" ON public.ai_plan_adjustments;
CREATE POLICY "Update own adjustments" ON public.ai_plan_adjustments FOR UPDATE TO authenticated
  USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());
DROP POLICY IF EXISTS "Delete own adjustments" ON public.ai_plan_adjustments;
CREATE POLICY "Delete own adjustments" ON public.ai_plan_adjustments FOR DELETE TO authenticated USING (user_id = auth.uid());

-- Sparade passammanfattningar (siffror beräknade i appen + coachens kommentar och tips).
CREATE TABLE IF NOT EXISTS public.workout_summaries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  session_key text NOT NULL CHECK (char_length(session_key) <= 120),
  week integer NOT NULL,
  day text NOT NULL,
  workout_date date,
  facts jsonb NOT NULL,
  comment text NOT NULL CHECK (char_length(comment) <= 600),
  tip text NOT NULL CHECK (char_length(tip) <= 400),
  source text NOT NULL DEFAULT 'ai' CHECK (source IN ('ai', 'fallback')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT workout_summaries_unique UNIQUE (user_id, session_key),
  CONSTRAINT workout_summaries_size CHECK (octet_length(facts::text) < 30000)
);
ALTER TABLE public.workout_summaries ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Own summaries readable" ON public.workout_summaries;
CREATE POLICY "Own summaries readable" ON public.workout_summaries FOR SELECT TO authenticated USING (user_id = auth.uid());
DROP POLICY IF EXISTS "Honorary insert own summaries" ON public.workout_summaries;
CREATE POLICY "Honorary insert own summaries" ON public.workout_summaries FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid() AND public.is_honorary_member(auth.uid()));
DROP POLICY IF EXISTS "Honorary update own summaries" ON public.workout_summaries;
CREATE POLICY "Honorary update own summaries" ON public.workout_summaries FOR UPDATE TO authenticated
  USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid() AND public.is_honorary_member(auth.uid()));
DROP POLICY IF EXISTS "Delete own summaries" ON public.workout_summaries;
CREATE POLICY "Delete own summaries" ON public.workout_summaries FOR DELETE TO authenticated USING (user_id = auth.uid());
DROP TRIGGER IF EXISTS workout_summaries_updated_at ON public.workout_summaries;
CREATE TRIGGER workout_summaries_updated_at BEFORE UPDATE ON public.workout_summaries
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- Anropslogg för ai-coach (missbruksskydd). Bara edge-funktionen (service role) läser och skriver.
CREATE TABLE IF NOT EXISTS public.ai_coach_events (
  id bigserial PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  action text NOT NULL CHECK (action IN ('interview', 'generate', 'summary')),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ai_coach_events_lookup ON public.ai_coach_events (user_id, action, created_at DESC);
ALTER TABLE public.ai_coach_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.ai_coach_events FROM anon, authenticated;
