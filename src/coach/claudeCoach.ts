import type { SupabaseClient } from '@supabase/supabase-js';
import { LEVELS, type Level } from '../ai/levels';
import { reasonText, lossText } from '../analysis/explain';
import {
  THEMES,
  THEME_TITLES,
  objectiveFor,
  objectiveText,
  themesOf,
  type FocusId,
  type GameMeasure,
  type LastObjective,
  type SkillProfile,
  type ThemeId,
} from '../progress/coachProgram';
import type { SavedGame } from '../storage/games';
import type { Experience } from '../storage/profile';

/**
 * Le coach Claude : après chaque partie analysée, les mesures du moteur sont envoyées à la
 * fonction Supabase « coach-program », qui demande à Claude un bilan et le programme de la
 * séance suivante. La clé Claude est sur le serveur (jamais dans le navigateur) et le serveur
 * applique le plafond mensuel. Sans clé, ou au-delà du plafond, l'appli garde le programme
 * calculé par le moteur (src/progress/coachProgram.ts).
 */

/** Clé de la réponse du coach Claude dans SavedGame.claudeNotes (synchronisée avec la partie). */
export const COACH_NOTE = 'coach-program';

/** Ce que Claude renvoie (format imposé par la fonction serveur). */
export interface ClaudeCoach {
  /** Point choisi pour la prochaine séance. */
  focus: Exclude<FocusId, 'start'>;
  /** Bilan de la partie, personnel, en quelques phrases. */
  message: string;
  /** Pourquoi ce point. */
  why: string;
  /** Méthode : 2 ou 3 conseils concrets. */
  method: string[];
}

const FOCUSES: ClaudeCoach['focus'][] = [...THEMES, 'precision'];

export function isClaudeCoach(x: unknown): x is ClaudeCoach {
  const c = x as Partial<ClaudeCoach> | null;
  return (
    !!c &&
    FOCUSES.includes(c.focus as ClaudeCoach['focus']) &&
    typeof c.message === 'string' &&
    typeof c.why === 'string' &&
    Array.isArray(c.method) &&
    c.method.every((m) => typeof m === 'string')
  );
}

/** Réponse du coach Claude enregistrée avec une partie (null s'il n'y en a pas). */
export function savedCoach(g: SavedGame | undefined): ClaudeCoach | null {
  const raw = g?.claudeNotes?.[COACH_NOTE];
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as unknown;
    return isClaudeCoach(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

/** Nombre maximal de coups à revoir envoyés à Claude (les plus coûteux). */
export const MAX_ERRORS_SENT = 10;

export interface CoachPayloadInput {
  name: string;
  experience: Experience;
  level: Level;
  game: SavedGame;
  measure: GameMeasure;
  /** Mesures des parties précédentes (la plus récente d'abord, sans la partie du jour). */
  history: readonly GameMeasure[];
  profile: SkillProfile;
  lastObjective: LastObjective | null;
  /** Points pour lesquels il reste des exercices à faire. */
  exercisesFor: ReadonlySet<ThemeId>;
}

const OUTCOME_FR = { win: 'victoire', draw: 'nul', loss: 'défaite' } as const;
const TREND_FR = { better: 'en progrès', worse: 'plus fréquent qu’avant', same: 'stable' } as const;
const EXPERIENCE_FR: Record<Experience, string> = {
  new: 'débutant complet (vient d’apprendre les règles)',
  rules: 'connaît les règles, joue peu',
  regular: 'joue régulièrement',
};

/** Données envoyées à la fonction serveur : uniquement des faits mesurés par le moteur. */
export function coachPayload(i: CoachPayloadInput) {
  const errors = (i.game.analysis?.moves ?? [])
    .filter((m) => m.verdict === 'instinctive' || m.verdict === 'inaccuracy')
    .filter((m) => themesOf(m).length > 0 || m.verdict === 'instinctive')
    .sort((a, b) => b.loss - a.loss)
    .slice(0, MAX_ERRORS_SENT)
    .sort((a, b) => a.ply - b.ply)
    .map((m) => ({
      coup: m.moveNumber,
      joue: m.played,
      meilleur: m.best,
      perte: lossText(m.loss),
      points: themesOf(m).map((t) => THEME_TITLES[t]),
      faits: m.reasons.map((r) => reasonText(r, m)),
    }));
  return {
    gameId: i.game.id,
    joueur: { prenom: i.name, experience: EXPERIENCE_FR[i.experience], adversaire_conseille: LEVELS[i.level].label },
    partie: {
      adversaire: LEVELS[i.measure.level].label,
      resultat: OUTCOME_FR[i.measure.outcome],
      coups_joues: i.measure.moves,
      coups_justes_pourcent: i.measure.accuracy,
      coups_trop_rapides: i.measure.instinctive,
      erreurs_par_point: Object.fromEntries(THEMES.map((t) => [THEME_TITLES[t], i.measure.counts[t]])),
      coups_a_revoir: errors,
    },
    objectif_de_cette_partie: i.lastObjective ? { objectif: i.lastObjective.text, atteint: i.lastObjective.check.met } : null,
    profil: {
      parties: i.profile.games,
      coups: i.profile.moves,
      coups_justes_pourcent: i.profile.accuracy,
      evolution_coups_justes: i.profile.accuracyHistory,
      points: i.profile.themes.map((t) => ({
        id: t.theme,
        titre: THEME_TITLES[t.theme],
        erreurs: t.errors,
        pour_10_coups: t.per10,
        tendance: t.trend ? TREND_FR[t.trend] : 'pas assez de parties',
      })),
    },
    parties_precedentes: i.history.slice(0, 7).map((m) => ({
      resultat: OUTCOME_FR[m.outcome],
      adversaire: LEVELS[m.level].label,
      coups_justes_pourcent: m.accuracy,
      erreurs: m.counts,
    })),
    choix_possibles: FOCUSES.filter((f) => f === 'precision' || i.profile.themes.find((t) => t.theme === f)!.errors > 0).map((f) => ({
      id: f,
      titre: THEME_TITLES[f],
      objectif_de_la_prochaine_partie: objectiveText(objectiveFor(f, i.profile)),
      exercices_disponibles: f !== 'precision' && i.exercisesFor.has(f),
    })),
  };
}

export type CoachPayload = ReturnType<typeof coachPayload>;

export interface CoachUsage {
  /** Dépensé ce mois-ci (euros, approximatif). */
  spentEur: number;
  /** Plafond mensuel (euros). */
  capEur: number;
}

export type CoachResponse =
  | ({ status: 'ok'; coach: ClaudeCoach; cached: boolean } & CoachUsage)
  /** Clé Claude pas encore installée sur le serveur. */
  | { status: 'not-configured' }
  | ({ status: 'cap-reached' } & CoachUsage)
  /** La même partie est déjà en cours de traitement (autre appareil). */
  | { status: 'pending' }
  | { status: 'error'; message: string };

export type CoachStatus = ({ status: 'ready' } & CoachUsage) | { status: 'not-configured' } | { status: 'error'; message: string };

export const COACH_FUNCTION = 'coach-program';

async function invoke<T>(sb: SupabaseClient, body: Record<string, unknown>): Promise<T | { status: 'error'; message: string }> {
  try {
    const { data, error } = await sb.functions.invoke(COACH_FUNCTION, { body });
    if (error) return { status: 'error', message: error.message };
    return data as T;
  } catch (e) {
    return { status: 'error', message: e instanceof Error ? e.message : String(e) };
  }
}

export async function requestCoach(sb: SupabaseClient, payload: CoachPayload): Promise<CoachResponse> {
  const r = await invoke<CoachResponse>(sb, { action: 'program', payload });
  if (r.status === 'ok' && !isClaudeCoach(r.coach)) return { status: 'error', message: 'Réponse du coach illisible.' };
  return r;
}

export async function coachStatus(sb: SupabaseClient): Promise<CoachStatus> {
  return invoke<CoachStatus>(sb, { action: 'status' });
}

export function euros(n: number): string {
  return `${n.toFixed(2).replace('.', ',')} €`;
}
