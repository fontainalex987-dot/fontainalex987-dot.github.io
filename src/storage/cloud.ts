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

// ---------- Progression V3 calculée par le serveur (Fleurs, Étoiles, Rang) et amis ----------
// Le navigateur n'écrit jamais un compteur : il signale « leçon terminée », « épreuve », « mission faite » à des
// fonctions SQL qui valident les valeurs et posent les dates, puis il relit les compteurs calculés par le serveur.

const localTz = () => Intl.DateTimeFormat().resolvedOptions().timeZone || 'Europe/Paris';

export interface ServerCounters {
  fleurs: number;
  weekFlowers: number;
  streak: number;
  lessons: number;
  stars: number;
  /** Chapitres dont l'épreuve est réussie. */
  exams: number[];
  rankIndex: number;
  wins: { facile: number; moyenLast3: number; difficileLast3: number; difficileLast4: number };
}

export async function fetchCounters(sb: SupabaseClient): Promise<ServerCounters> {
  const { data, error } = await sb.rpc('my_counters', { p_tz: localTz() });
  if (error) throw error;
  const d = data as Record<string, unknown> & { wins: Record<string, number>; exams: number[] };
  return {
    fleurs: Number(d.fleurs) || 0,
    weekFlowers: Number(d.week_flowers) || 0,
    streak: Number(d.streak) || 0,
    lessons: Number(d.lessons) || 0,
    stars: Number(d.stars) || 0,
    exams: (d.exams ?? []).map(Number),
    rankIndex: Number(d.rank_index) || 0,
    wins: {
      facile: Number(d.wins.facile) || 0,
      moyenLast3: Number(d.wins.moyen_last3) || 0,
      difficileLast3: Number(d.wins.difficile_last3) || 0,
      difficileLast4: Number(d.wins.difficile_last4) || 0,
    },
  };
}

/** Une ligne du classement entre amis : prénom et fleurs de la semaine. */
export interface FriendRow {
  name: string;
  flowers: number;
  me: boolean;
}

export async function fetchFriends(sb: SupabaseClient): Promise<FriendRow[]> {
  const { data, error } = await sb.rpc('friends_week', { p_tz: localTz() });
  if (error) throw error;
  return ((data ?? []) as { name: string; flowers: number; me: boolean }[]).map((r) => ({ name: r.name, flowers: Number(r.flowers) || 0, me: Boolean(r.me) }));
}

export interface InviteInfo {
  displayName: string | null;
  code: string;
}

/** Crée le profil (prénom affiché aux amis, code d'invitation) s'il n'existe pas encore. */
export async function ensureProfile(sb: SupabaseClient, name: string | null): Promise<InviteInfo> {
  const { data, error } = await sb.rpc('ensure_profile', { p_name: name });
  if (error) throw error;
  const d = data as { display_name: string | null; invite_code: string };
  return { displayName: d.display_name, code: d.invite_code };
}

/** Ajoute un ami avec son code d'invitation ; renvoie son prénom. */
export async function addFriend(sb: SupabaseClient, code: string): Promise<string> {
  const { data, error } = await sb.rpc('add_friend', { p_code: code });
  if (error) throw error;
  return String(data);
}

/** Ce que le navigateur signale au serveur (idempotent : on peut le renvoyer sans risque). */
export type ProgressOp =
  | { t: 'lesson'; ref: string; stars: number }
  | { t: 'exam'; chapter: number; score: number; passed: boolean }
  | { t: 'mission'; mission: 'learn' | 'review' };

export async function runOp(sb: SupabaseClient, op: ProgressOp): Promise<void> {
  const p_tz = localTz();
  const { error } =
    op.t === 'lesson'
      ? await sb.rpc('record_lesson', { p_ref: op.ref, p_stars: op.stars, p_tz })
      : op.t === 'exam'
        ? await sb.rpc('record_exam', { p_chapter: op.chapter, p_score: op.score, p_passed: op.passed, p_tz })
        : await sb.rpc('complete_mission', { p_mission: op.mission, p_tz });
  if (error) throw error;
}

/** Erreur d'ami traduite (codes inconnus, propre code). */
export function friendError(err: unknown): string {
  const msg = err instanceof Error ? err.message : String((err as { message?: string })?.message ?? err);
  if (msg.includes('Code inconnu')) return 'Ce code ne correspond à personne. Vérifie-le avec ton ami.';
  if (msg.includes('propre code')) return 'C’est ton propre code : envoie-le à ton ami.';
  return frenchAuthError(err);
}
