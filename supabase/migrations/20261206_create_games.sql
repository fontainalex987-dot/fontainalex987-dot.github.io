-- Appliquée au projet Supabase « Dames » (ykfzpsfqpdbbrzfjmxmz) le 2026-12-06.
-- Parties sauvegardées de l'appli de dames (une ligne par partie et par compte).
create table public.games (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id uuid not null,
  updated_at timestamptz not null,
  deleted boolean not null default false,
  data jsonb,
  primary key (user_id, id)
);

comment on table public.games is 'Parties de dames (format SavedGame de l''appli, dans data). deleted = partie supprimée sur un appareil.';

create index games_user_updated_idx on public.games (user_id, updated_at desc);

alter table public.games enable row level security;

create policy "Lire ses parties" on public.games
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "Ajouter ses parties" on public.games
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "Modifier ses parties" on public.games
  for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "Supprimer ses parties" on public.games
  for delete to authenticated using ((select auth.uid()) = user_id);

revoke all on public.games from anon;
grant select, insert, update, delete on public.games to authenticated;
