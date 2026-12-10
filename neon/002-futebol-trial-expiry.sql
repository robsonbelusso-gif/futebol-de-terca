BEGIN;

CREATE FUNCTION public.futebol_check_trial_before_save()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog
AS $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM public.futebol_group_subscription
    WHERE owner_id = OLD.owner_id AND trial_ends_at <= now()
  ) THEN
    RAISE EXCEPTION 'FUTEBOL_TRIAL_EXPIRED' USING ERRCODE = 'P0001';
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.futebol_check_trial_before_save() FROM PUBLIC;
CREATE TRIGGER futebol_trial_before_save
  BEFORE UPDATE OF payload ON public.futebol_state
  FOR EACH ROW EXECUTE FUNCTION public.futebol_check_trial_before_save();

COMMIT;
