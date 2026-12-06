-- Étapes 8 et 9 : résultats des exercices + calcul de l'XP côté serveur.
-- L'XP n'est stockée nulle part : public.my_progress la recalcule à partir des parties et des
-- exercices du compte connecté. Règles identiques à src/progress/xp.ts (à modifier aux deux endroits).

create table if not exists public.exercise_results (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id text not null check (char_length(id) between 3 and 100),
  updated_at timestamptz not null,
  solved boolean not null default false,
  attempts integer not null default 0 check (attempts >= 0 and attempts < 100000),
  solved_at timestamptz,
  primary key (user_id, id)
);

alter table public.exercise_results enable row level security;

create policy "exercise_results: lecture de ses résultats" on public.exercise_results
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "exercise_results: ajout de ses résultats" on public.exercise_results
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "exercise_results: modification de ses résultats" on public.exercise_results
  for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "exercise_results: suppression de ses résultats" on public.exercise_results
  for delete to authenticated using ((select auth.uid()) = user_id);

revoke all on public.exercise_results from anon;
grant select, insert, update, delete on public.exercise_results to authenticated;

-- XP du compte connecté (sécurité de l'appelant : les règles RLS ne laissent voir que ses lignes).
create or replace function public.my_progress(tz text default 'Europe/Paris')
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  with games as (
    select g.data, (g.data->>'createdAt')::timestamptz as at
    from public.games g
    where not g.deleted
      and g.data->>'status' = 'finished'
      and g.data->>'mode' = 'ai'
      and g.data->'result' is not null
      and g.data->>'replayOf' is null
  ),
  game_xp as (
    select at,
      (case
        when data->'result'->>'kind' = 'draw' then
          case data->>'level' when 'facile' then 10 when 'moyen' then 20 else 35 end
        when data->'result'->>'winner' = data->>'humanSide' then
          case data->>'level' when 'facile' then 20 when 'moyen' then 40 else 70 end
        else
          case data->>'level' when 'facile' then 5 when 'moyen' then 10 else 15 end
      end)
      + case
          when coalesce((data->'analysis'->'summary'->>'analyzed')::int, 0) >= 5
          then (floor(coalesce((data->'analysis'->'summary'->>'accuracy')::numeric, 0) / 10))::int * 2
          else 0
        end as xp
    from games
  ),
  exercise_xp as (
    select e.solved_at as at, 10 as xp
    from public.exercise_results e
    where e.solved and e.solved_at is not null
  ),
  all_xp as (
    select at, xp from game_xp
    union all
    select at, xp from exercise_xp
  ),
  days as (
    select d::date as day
    from generate_series((now() at time zone tz)::date - 6, (now() at time zone tz)::date, interval '1 day') d
  )
  select jsonb_build_object(
    'xp', coalesce((select sum(xp) from all_xp), 0),
    'days', (
      select jsonb_agg(
        jsonb_build_object('day', days.day, 'xp', coalesce((select sum(a.xp) from all_xp a where (a.at at time zone tz)::date = days.day), 0))
        order by days.day
      )
      from days
    )
  );
$$;

revoke all on function public.my_progress(text) from public, anon;
grant execute on function public.my_progress(text) to authenticated;
