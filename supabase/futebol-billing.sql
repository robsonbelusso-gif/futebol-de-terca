BEGIN;
ALTER TABLE public.futebol_group_subscription
 ALTER COLUMN monthly_price_cents SET DEFAULT 1999,
 ADD COLUMN IF NOT EXISTS paid_until timestamptz,
 ADD COLUMN IF NOT EXISTS exempt boolean NOT NULL DEFAULT false;
ALTER TABLE public.futebol_group_subscription DROP CONSTRAINT IF EXISTS futebol_group_subscription_monthly_price_cents_check;
UPDATE public.futebol_group_subscription SET monthly_price_cents=1999;
ALTER TABLE public.futebol_group_subscription ADD CONSTRAINT futebol_group_subscription_monthly_price_cents_check CHECK(monthly_price_cents=1999);
INSERT INTO public.futebol_group_subscription(owner_id,group_name,trial_ends_at,exempt)
SELECT s.owner_id,'Meu grupo',u."createdAt"+interval '30 days',s.owner_id='eff15ad5-352e-4728-b93f-84d32edd29fa'
FROM public.futebol_state s JOIN neon_auth."user" u ON u.id::text=s.owner_id ON CONFLICT(owner_id) DO NOTHING;
UPDATE public.futebol_group_subscription SET exempt=true WHERE owner_id='eff15ad5-352e-4728-b93f-84d32edd29fa';
CREATE TABLE IF NOT EXISTS public.futebol_pix_reports(
 id uuid PRIMARY KEY,owner_id text NOT NULL REFERENCES public.futebol_group_subscription(owner_id),
 amount_cents integer NOT NULL DEFAULT 1999 CHECK(amount_cents=1999),
 reported_at timestamptz NOT NULL DEFAULT now(),
 status text NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','confirmed','rejected')),
 reviewed_at timestamptz,reviewed_by text,granted_until timestamptz);
CREATE UNIQUE INDEX IF NOT EXISTS futebol_one_pending_pix ON public.futebol_pix_reports(owner_id) WHERE status='pending';
CREATE TABLE IF NOT EXISTS public.futebol_admin_seen(admin_id text PRIMARY KEY,seen_until timestamptz NOT NULL);
ALTER TABLE public.futebol_pix_reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.futebol_admin_seen ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.futebol_pix_reports,public.futebol_admin_seen FROM PUBLIC,authenticated;
CREATE OR REPLACE FUNCTION public.futebol_is_admin()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog'
AS $function$ SELECT coalesce(auth.user_id()='eff15ad5-352e-4728-b93f-84d32edd29fa',false) $function$;

CREATE OR REPLACE FUNCTION public.futebol_check_trial_before_save()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog'
AS $function$
BEGIN
  IF NOT EXISTS(SELECT 1 FROM public.futebol_group_subscription s WHERE s.owner_id=OLD.owner_id
      AND (s.exempt OR greatest(s.trial_ends_at,s.paid_until)>now())) THEN
    RAISE EXCEPTION 'FUTEBOL_SUBSCRIPTION_EXPIRED' USING ERRCODE='P0001';
  END IF;
  RETURN NEW;
END $function$;

CREATE OR REPLACE FUNCTION public.futebol_subscription_status()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog'
AS $function$
DECLARE actor text:=auth.user_id(); sub public.futebol_group_subscription; report jsonb;
BEGIN
  IF actor IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;
  SELECT * INTO sub FROM public.futebol_group_subscription WHERE owner_id=actor;
  SELECT jsonb_build_object('id',id,'status',status,'reported_at',reported_at)
    INTO report FROM public.futebol_pix_reports WHERE owner_id=actor ORDER BY reported_at DESC LIMIT 1;
  RETURN jsonb_build_object('is_admin',public.futebol_is_admin(),'registered',sub.owner_id IS NOT NULL,
    'exempt',coalesce(sub.exempt,false) OR public.futebol_is_admin(),
    'trial_ends_at',sub.trial_ends_at,'paid_until',sub.paid_until,'monthly_price_cents',1999,
    'allowed',public.futebol_is_admin() OR coalesce(sub.exempt OR greatest(sub.trial_ends_at,sub.paid_until)>now(),false),
    'payment',report,'server_now',now());
END $function$;

CREATE OR REPLACE FUNCTION public.futebol_report_pix(request_id uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog'
AS $function$
DECLARE actor text:=auth.user_id(); sub public.futebol_group_subscription; existing uuid;
BEGIN
  IF actor IS NULL OR request_id IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;
  SELECT * INTO sub FROM public.futebol_group_subscription WHERE owner_id=actor FOR UPDATE;
  IF NOT FOUND OR sub.exempt OR public.futebol_is_admin() THEN RAISE EXCEPTION 'Subscription unavailable'; END IF;
  SELECT id INTO existing FROM public.futebol_pix_reports WHERE owner_id=actor AND (id=request_id OR status='pending') ORDER BY reported_at DESC LIMIT 1;
  IF existing IS NOT NULL THEN RETURN existing; END IF;
  INSERT INTO public.futebol_pix_reports(id,owner_id) VALUES(request_id,actor);
  RETURN request_id;
END $function$;

CREATE OR REPLACE FUNCTION public.futebol_admin_review_pix(payment_id uuid, approve boolean)
 RETURNS timestamp with time zone
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog'
AS $function$
DECLARE payment public.futebol_pix_reports; sub public.futebol_group_subscription; until_at timestamptz;
BEGIN
  IF NOT public.futebol_is_admin() THEN RAISE EXCEPTION 'Admin required' USING ERRCODE='42501'; END IF;
  IF approve IS NULL THEN RAISE EXCEPTION 'Decision required'; END IF;
  SELECT * INTO payment FROM public.futebol_pix_reports WHERE id=payment_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Payment not found'; END IF;
  IF payment.status<>'pending' THEN RETURN payment.granted_until; END IF;
  IF approve THEN
    SELECT * INTO sub FROM public.futebol_group_subscription WHERE owner_id=payment.owner_id FOR UPDATE;
    until_at:=greatest(now(),sub.trial_ends_at,sub.paid_until)+interval '1 month';
    UPDATE public.futebol_group_subscription SET paid_until=until_at WHERE owner_id=payment.owner_id;
  END IF;
  UPDATE public.futebol_pix_reports SET status=CASE WHEN approve THEN 'confirmed' ELSE 'rejected' END,
    reviewed_at=now(),reviewed_by=auth.user_id(),granted_until=until_at WHERE id=payment_id;
  RETURN until_at;
END $function$;

CREATE OR REPLACE FUNCTION public.futebol_admin_overview(page_offset integer DEFAULT 0)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog'
AS $function$
DECLARE seen_at timestamptz; users_list jsonb; alerts integer; total integer;
BEGIN
  IF NOT public.futebol_is_admin() THEN RAISE EXCEPTION 'Admin required' USING ERRCODE='42501'; END IF;
  SELECT seen_until INTO seen_at FROM public.futebol_admin_seen WHERE admin_id=auth.user_id();
  seen_at:=coalesce(seen_at,'-infinity'::timestamptz);
  SELECT (SELECT count(*) FROM neon_auth."user" WHERE "createdAt">seen_at AND id::text<>auth.user_id())+
    (SELECT count(*) FROM public.futebol_pix_reports WHERE status='pending') INTO alerts;
  SELECT count(*) INTO total FROM neon_auth."user";
  SELECT coalesce(jsonb_agg(row_data),'[]'::jsonb) INTO users_list FROM (
    SELECT jsonb_build_object('id',u.id,'email',u.email,'created_at',u."createdAt",
      'new_user',u."createdAt">seen_at AND u.id::text<>auth.user_id(),'verified',u."emailVerified",
      'group_name',s.group_name,'exempt',coalesce(s.exempt,false),'trial_ends_at',s.trial_ends_at,'paid_until',s.paid_until,
      'payment',(SELECT jsonb_build_object('id',p.id,'status',p.status,'reported_at',p.reported_at,'amount_cents',p.amount_cents)
        FROM public.futebol_pix_reports p WHERE p.owner_id=u.id::text ORDER BY p.reported_at DESC LIMIT 1)) AS row_data
    FROM neon_auth."user" u LEFT JOIN public.futebol_group_subscription s ON s.owner_id=u.id::text
    ORDER BY EXISTS(SELECT 1 FROM public.futebol_pix_reports p WHERE p.owner_id=u.id::text AND p.status='pending') DESC,
      u."createdAt" DESC,u.id LIMIT 100 OFFSET greatest(0,coalesce(page_offset,0))
  ) listed;
  RETURN jsonb_build_object('users',users_list,'total',total,'alerts',alerts,'server_now',now());
END $function$;

CREATE OR REPLACE FUNCTION public.futebol_admin_mark_seen(seen_at timestamp with time zone)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog'
AS $function$
BEGIN
  IF NOT public.futebol_is_admin() THEN RAISE EXCEPTION 'Admin required' USING ERRCODE='42501'; END IF;
  IF seen_at IS NULL THEN RAISE EXCEPTION 'Timestamp required'; END IF;
  INSERT INTO public.futebol_admin_seen(admin_id,seen_until) VALUES(auth.user_id(),least(seen_at,now()))
  ON CONFLICT(admin_id) DO UPDATE SET seen_until=greatest(public.futebol_admin_seen.seen_until,excluded.seen_until);
END $function$;

DO $$ BEGIN
 IF NOT EXISTS(SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='futebol_state' AND policyname='futebol_subscription_read') THEN
 CREATE POLICY futebol_subscription_read ON public.futebol_state AS RESTRICTIVE FOR SELECT TO authenticated USING ((public.futebol_subscription_status()->>'allowed')::boolean);
 END IF;
END $$;
DO $$ DECLARE fn regprocedure; BEGIN
 FOR fn IN SELECT p.oid::regprocedure FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public' AND p.proname IN ('futebol_is_admin','futebol_subscription_status','futebol_report_pix','futebol_admin_review_pix','futebol_admin_overview','futebol_admin_mark_seen') LOOP
 EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC',fn);
 EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated',fn);
 END LOOP;
END $$;
COMMIT;

