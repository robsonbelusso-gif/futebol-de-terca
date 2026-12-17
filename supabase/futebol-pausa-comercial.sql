-- Suspende o aceite de novos grupos e novos avisos Pix sem alterar dados.
-- Cadastro por e-mail é desativado também na configuração da autenticação.
-- Para retomar, restaurar EXECUTE exclusivamente a authenticated, após revisão.
DO $pause$
BEGIN
  LOCK TABLE public.futebol_group_subscription, public.futebol_pix_reports IN SHARE ROW EXCLUSIVE MODE;
  IF EXISTS (SELECT FROM public.futebol_group_subscription WHERE NOT exempt OR paid_until IS NOT NULL)
     OR EXISTS (SELECT FROM public.futebol_pix_reports WHERE status IN ('pending', 'confirmed')) THEN
    RAISE EXCEPTION 'Há assinaturas ou pagamentos que exigem revisão antes da pausa';
  END IF;
  REVOKE EXECUTE ON FUNCTION public.futebol_start_trial(text), public.futebol_report_pix(uuid)
    FROM PUBLIC, authenticated;
END
$pause$;
