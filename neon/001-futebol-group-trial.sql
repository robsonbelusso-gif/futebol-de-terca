BEGIN;

CREATE TABLE public.futebol_group_subscription (
  owner_id text PRIMARY KEY REFERENCES public.futebol_state(owner_id),
  group_name text NOT NULL CHECK (char_length(group_name) BETWEEN 1 AND 80),
  trial_ends_at timestamptz NOT NULL,
  monthly_price_cents integer NOT NULL DEFAULT 999 CHECK (monthly_price_cents = 999)
);

ALTER TABLE public.futebol_group_subscription ENABLE ROW LEVEL SECURITY;
CREATE POLICY futebol_subscription_owner
  ON public.futebol_group_subscription FOR SELECT TO authenticated
  USING (owner_id = auth.user_id());
REVOKE ALL ON public.futebol_group_subscription FROM PUBLIC, anonymous, authenticated;
GRANT SELECT ON public.futebol_group_subscription TO authenticated;

CREATE FUNCTION public.futebol_start_trial(group_name text)
RETURNS timestamptz LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  actor text := auth.user_id();
  expires_at timestamptz := now() + interval '720 hours';
  months jsonb := to_jsonb(array_fill(NULL::numeric, ARRAY[12]));
  empty_year jsonb;
BEGIN
  IF actor IS NULL OR group_name IS NULL
     OR char_length(btrim(group_name)) NOT BETWEEN 1 AND 80 THEN
    RAISE EXCEPTION 'Invalid group registration';
  END IF;

  empty_year := jsonb_build_object(
    'p', '[]'::jsonb, 'g', '[]'::jsonb, 'fine', '[]'::jsonb,
    's', '{}'::jsonb, 'cashAdjustment', 0, 'cashV2', true,
    'cash139Correction', true, 'calendarSeeded', true,
    'closingDraft2026', jsonb_build_object('amount', 0),
    'f', jsonb_build_object('Horário (Campo)', months, 'Extra', months,
      'Churrasco', months, 'Lenha/Assador', months)
  );

  INSERT INTO public.futebol_state(owner_id, revision, payload)
    VALUES (actor, 1, jsonb_build_object('2026', empty_year, '2027', empty_year,
      '_appConfig', jsonb_build_object('calculationBaseline',
        jsonb_build_object('2026', empty_year, '2027', empty_year))))
    ON CONFLICT (owner_id) DO NOTHING;

  IF FOUND THEN
    INSERT INTO public.futebol_group_subscription(owner_id, group_name, trial_ends_at)
      VALUES (actor, btrim(group_name), expires_at);
  END IF;

  RETURN (SELECT trial_ends_at FROM public.futebol_group_subscription WHERE owner_id=actor);
END;
$$;

REVOKE ALL ON FUNCTION public.futebol_start_trial(text) FROM PUBLIC, anonymous;
GRANT EXECUTE ON FUNCTION public.futebol_start_trial(text) TO authenticated;

COMMIT;
