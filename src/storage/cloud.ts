import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { ExerciseRemote, ExerciseRow } from './exercises';
import type { Remote, RemoteIndexRow, RemoteRow, RemoteUpsert } from './sync';

/**
 * Connexion au projet Supabase « Dames ».
 * La clé ci-dessous est la clé PUBLIQUE (« publishable ») : elle est prévue pour être dans le navigateur.
 * Les données sont protégées par les règles de sécurité de la table (chaque compte ne voit que ses parties).
 * Aucune clé secrète ne doit jamais apparaître ici (cf. CLAUDE.md).
 */
export const SUPABASE_URL = 'https://ykfzpsfqpdbbrzfjmxmz.supabase.co';
export const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_iJqXNT9FWSxVyGTWX6-J2w_XRHkpTG7';

let client: SupabaseClient | null = null;

export function supabase(): SupabaseClient {
  client ??= createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
    auth: { storageKey: 'dames.auth', persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
  });
  return client;
}

const PAGE = 1000;
const CHUNK = 50;

function chunks<T>(list: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size));
  return out;
}

/** Table « games » de Supabase, vue par le compte connecté. */
export class SupabaseRemote implements Remote {
  constructor(
    private readonly sb: SupabaseClient,
    private readonly userId: string,
  ) {}

  async index(): Promise<RemoteIndexRow[]> {
    const out: RemoteIndexRow[] = [];
    for (let from = 0; ; from += PAGE) {
      const { data, error } = await this.sb
        .from('games')
        .select('id, updated_at, deleted')
        .order('id')
        .range(from, from + PAGE - 1);
      if (error) throw error;
      out.push(...(data as RemoteIndexRow[]));
      if (data.length < PAGE) return out;
    }
  }

  async fetch(ids: string[]): Promise<RemoteRow[]> {
    const out: RemoteRow[] = [];
    for (const part of chunks(ids, CHUNK)) {
      const { data, error } = await this.sb.from('games').select('id, updated_at, deleted, data').in('id', part);
      if (error) throw error;
      out.push(...(data as RemoteRow[]));
    }
    return out;
  }

  async upsert(rows: RemoteUpsert[]): Promise<void> {
    for (const part of chunks(rows, CHUNK)) {
      const { error } = await this.sb
        .from('games')
        .upsert(
          part.map((r) => ({ ...r, user_id: this.userId })),
          { onConflict: 'user_id,id' },
        );
      if (error) throw error;
    }
  }
}

/** Table « exercise_results » du compte connecté. */
export class SupabaseExerciseRemote implements ExerciseRemote {
  constructor(
    private readonly sb: SupabaseClient,
    private readonly userId: string,
  ) {}

  async all(): Promise<ExerciseRow[]> {
    const out: ExerciseRow[] = [];
    for (let from = 0; ; from += PAGE) {
      const { data, error } = await this.sb
        .from('exercise_results')
        .select('id, updated_at, solved, attempts, solved_at')
        .order('id')
        .range(from, from + PAGE - 1);
      if (error) throw error;
      out.push(...(data as ExerciseRow[]));
      if (data.length < PAGE) return out;
    }
  }

  async upsert(rows: ExerciseRow[]): Promise<void> {
    for (const part of chunks(rows, CHUNK * 4)) {
      const { error } = await this.sb
        .from('exercise_results')
        .upsert(
          part.map((r) => ({ ...r, user_id: this.userId })),
          { onConflict: 'user_id,id' },
        );
      if (error) throw error;
    }
  }
}

/** XP calculée par le serveur (fonction SQL my_progress). */
export interface ServerProgress {
  xp: number;
  /** XP gagnée chacun des 7 derniers jours (le dernier = aujourd'hui). */
  days: { day: string; xp: number }[];
  /** Moment du calcul. */
  at: string;
}

export async function fetchProgress(sb: SupabaseClient): Promise<ServerProgress> {
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || 'Europe/Paris';
  const { data, error } = await sb.rpc('my_progress', { tz });
  if (error) throw error;
  const d = data as { xp: number; days: { day: string; xp: number }[] | null };
  return { xp: Number(d.xp) || 0, days: (d.days ?? []).map((x) => ({ day: x.day, xp: Number(x.xp) || 0 })), at: new Date().toISOString() };
}

/** Messages d'erreur Supabase traduits pour l'écran de connexion. */
export function frenchAuthError(err: unknown): string {
  const msg = err instanceof Error ? err.message : String((err as { message?: string })?.message ?? err);
  const m = msg.toLowerCase();
  if (m.includes('invalid login credentials')) return 'E-mail ou mot de passe incorrect.';
  if (m.includes('email not confirmed')) return 'Confirme d’abord ton adresse e-mail (lien reçu par e-mail).';
  if (m.includes('already registered') || m.includes('already been registered'))
    return 'Ce compte existe déjà : connecte-toi.';
  if (m.includes('password should be at least') || m.includes('weak password'))
    return 'Mot de passe trop faible : 6 caractères minimum.';
  if (m.includes('rate limit') || m.includes('too many')) return 'Trop de tentatives : réessaie dans quelques minutes.';
  if (m.includes('invalid email') || m.includes('unable to validate email')) return 'Adresse e-mail invalide.';
  if (m.includes('signups not allowed') || m.includes('signup is disabled'))
    return 'La création de compte est désactivée sur ce projet.';
  if (m.includes('failed to fetch') || m.includes('network')) return 'Pas de connexion à Internet.';
  return msg;
}
