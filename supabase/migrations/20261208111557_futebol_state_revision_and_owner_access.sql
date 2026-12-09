create schema if not exists futebol_private;
revoke all on schema futebol_private from public, anon, authenticated;
grant usage on schema futebol_private to authenticated;

create table public.futebol_state (
  owner_id uuid primary key references auth.users(id) on delete cascade,
  revision integer not null default 0 check (revision >= 0),
  payload jsonb,
  updated_at timestamptz not null default now(),
  check ((revision = 0) = (payload is null)),
  check (payload is null or jsonb_typeof(payload) = 'object')
);

alter table public.futebol_state enable row level security;
revoke all on public.futebol_state from public, anon, authenticated;
grant select on public.futebol_state to authenticated;
create policy futebol_read_own on public.futebol_state
  for select to authenticated using ((select auth.uid()) = owner_id);

create function futebol_private.save_state(expected_revision integer, snapshot jsonb)
returns integer
language plpgsql security definer set search_path = ''
as $$
declare next_revision integer;
begin
  if auth.uid() is null or not exists (
    select 1 from public.futebol_state where owner_id = auth.uid()
  ) then
    raise exception 'Acesso ao Futebol de Terça não autorizado' using errcode = '42501';
  end if;
  if expected_revision is null or expected_revision < 0
     or jsonb_typeof(snapshot) is distinct from 'object'
     or jsonb_typeof(snapshot -> '2026') is distinct from 'object'
     or jsonb_typeof(snapshot -> '2027') is distinct from 'object'
     or octet_length(snapshot::text) > 2000000 then
    raise exception 'Backup inválido ou grande demais' using errcode = '22023';
  end if;
  update public.futebol_state
  set payload = snapshot, revision = revision + 1, updated_at = now()
  where owner_id = auth.uid() and revision = expected_revision
  returning revision into next_revision;
  return next_revision;
end;
$$;

revoke all on function futebol_private.save_state(integer, jsonb) from public, anon, authenticated;
grant execute on function futebol_private.save_state(integer, jsonb) to authenticated;

create function public.futebol_save_state(expected_revision integer, snapshot jsonb)
returns integer
language sql security invoker set search_path = ''
as $$
  select futebol_private.save_state(expected_revision, snapshot);
$$;

revoke all on function public.futebol_save_state(integer, jsonb) from public, anon, authenticated;
grant execute on function public.futebol_save_state(integer, jsonb) to authenticated;