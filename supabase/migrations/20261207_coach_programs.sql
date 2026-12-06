-- Coach Claude : une ligne par partie envoyée à Claude (réponse + coût).
-- Écrite UNIQUEMENT par la fonction coach-program (clé de service) : le navigateur peut lire
-- ses lignes, mais pas les modifier (le plafond mensuel ne peut donc pas être contourné).
create table if not exists public.coach_programs (
  user_id uuid not null references auth.users (id) on delete cascade,
  game_id text not null check (char_length(game_id) between 3 and 100),
  status text not null default 'pending' check (status in ('pending', 'done', 'failed')),
  created_at timestamptz not null default now(),
  model text,
  input_tokens integer not null default 0,
  output_tokens integer not null default 0,
  cost_usd numeric(10, 6) not null default 0,
  result jsonb,
  primary key (user_id, game_id)
);

create index if not exists coach_programs_user_month on public.coach_programs (user_id, created_at);

alter table public.coach_programs enable row level security;

create policy "coach_programs: lecture de ses lignes" on public.coach_programs
  for select to authenticated using ((select auth.uid()) = user_id);

revoke all on public.coach_programs from anon, authenticated;
grant select on public.coach_programs to authenticated;
