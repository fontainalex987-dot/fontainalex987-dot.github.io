import { LEVEL_ORDER, type Level } from '../ai/levels';
import type { ExerciseResult } from '../exercises/exercises';
import type { SavedGame } from '../storage/games';
import type { Experience } from '../storage/profile';
import { dayKey } from './stats';
import { countsForStats, outcomeOf } from './xp';

/**
 * Niveau d'adversaire conseillé et entraînement du jour, à partir des vraies parties.
 * Règle simple et lisible pour un débutant : on part du niveau choisi au premier lancement,
 * et on conseille le niveau au-dessus dès que le joueur gagne 3 de ses 5 dernières parties
 * à ce niveau.
 */
export const PROMOTE_WINDOW = 5;
export const PROMOTE_WINS = 3;

export const START_LEVEL: Record<Experience, Level> = { new: 'facile', rules: 'facile', regular: 'moyen' };

export interface LevelAdvice {
  level: Level;
  /** Victoires parmi les dernières parties à ce niveau (au plus PROMOTE_WINDOW). */
  wins: number;
  /** Parties prises en compte à ce niveau. */
  played: number;
  /** Niveau au-dessus (null au plus haut). */
  next: Level | null;
}

function recentAt(games: readonly SavedGame[], level: Level): SavedGame[] {
  return games
    .filter((g) => countsForStats(g) && g.level === level)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, PROMOTE_WINDOW);
}

const winsIn = (list: SavedGame[]) => list.filter((g) => outcomeOf(g) === 'win').length;

export function levelAdvice(games: readonly SavedGame[], experience: Experience): LevelAdvice {
  let i = LEVEL_ORDER.indexOf(START_LEVEL[experience]);
  while (i < LEVEL_ORDER.length - 1 && winsIn(recentAt(games, LEVEL_ORDER[i])) >= PROMOTE_WINS) i++;
  const level = LEVEL_ORDER[i];
  const recent = recentAt(games, level);
  return { level, wins: winsIn(recent), played: recent.length, next: LEVEL_ORDER[i + 1] ?? null };
}

export interface DailyPlan {
  /** Une partie terminée aujourd'hui (contre l'ordinateur ou à deux). */
  played: boolean;
  /** Un exercice réussi aujourd'hui. */
  exercise: boolean;
  /** Il existe des exercices à faire (sinon l'étape n'est pas proposée). */
  exerciseAvailable: boolean;
}

export function dailyPlan(
  games: readonly SavedGame[],
  results: ReadonlyMap<string, ExerciseResult>,
  exerciseAvailable: boolean,
  today: string = dayKey(new Date()),
): DailyPlan {
  return {
    played: games.some((g) => g.status === 'finished' && g.moves.length > 0 && dayKey(g.updatedAt) === today),
    exercise: [...results.values()].some((r) => r.solvedAt && dayKey(r.solvedAt) === today),
    exerciseAvailable,
  };
}
