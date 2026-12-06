import type { Level } from '../ai/levels';
import type { SavedGame } from '../storage/games';

/**
 * Règles d'XP. LA SOURCE DE VÉRITÉ EST LE SERVEUR : la fonction SQL public.my_progress
 * (supabase/migrations/20261206_progress.sql) calcule l'XP à partir des parties et des exercices
 * enregistrés ; l'XP n'est stockée nulle part et ne peut pas être modifiée depuis le navigateur.
 * Ce fichier reprend les mêmes règles pour les tester et les expliquer à l'écran.
 * Toute modification doit être faite aux DEUX endroits.
 */

export const XP_WIN: Record<Level, number> = { facile: 20, moyen: 40, difficile: 70 };
export const XP_DRAW: Record<Level, number> = { facile: 10, moyen: 20, difficile: 35 };
export const XP_LOSS: Record<Level, number> = { facile: 5, moyen: 10, difficile: 15 };
/** Bonus de précision : 2 XP par tranche de 10 % de coups justes, si au moins 5 coups analysés. */
export const XP_ACCURACY_STEP = 2;
export const XP_ACCURACY_MIN_MOVES = 5;
/** Exercice réussi (une seule fois par exercice). */
export const XP_EXERCISE = 10;

/** La partie compte-t-elle pour l'XP et les statistiques ? (contre l'ordinateur, terminée, pas une position rejouée) */
export function countsForStats(g: SavedGame): boolean {
  return g.status === 'finished' && g.mode === 'ai' && g.result !== undefined && !g.replayOf;
}

export type Outcome = 'win' | 'draw' | 'loss';

export function outcomeOf(g: SavedGame): Outcome | null {
  if (!g.result) return null;
  if (g.result.kind === 'draw') return 'draw';
  return g.result.winner === g.humanSide ? 'win' : 'loss';
}

export function gameXp(g: SavedGame): number {
  if (!countsForStats(g)) return 0;
  const outcome = outcomeOf(g);
  const base = outcome === 'win' ? XP_WIN[g.level] : outcome === 'draw' ? XP_DRAW[g.level] : XP_LOSS[g.level];
  const s = g.analysis?.summary;
  const bonus = s && s.analyzed >= XP_ACCURACY_MIN_MOVES ? Math.floor(s.accuracy / 10) * XP_ACCURACY_STEP : 0;
  return base + bonus;
}

/** XP totale nécessaire pour atteindre le niveau n : 0, 100, 300, 600, 1000… */
export function xpForLevel(n: number): number {
  return 50 * n * (n - 1);
}

export interface LevelInfo {
  level: number;
  /** XP gagnée depuis le début du niveau. */
  inLevel: number;
  /** XP du niveau entier (du début au niveau suivant). */
  span: number;
  /** XP qui manque pour le niveau suivant. */
  toNext: number;
}

export function levelInfo(xp: number): LevelInfo {
  const total = Math.max(0, Math.floor(xp));
  let level = Math.max(1, Math.floor((1 + Math.sqrt(1 + (8 * total) / 100)) / 2));
  while (xpForLevel(level + 1) <= total) level++;
  while (level > 1 && xpForLevel(level) > total) level--;
  const start = xpForLevel(level);
  const span = xpForLevel(level + 1) - start;
  return { level, inLevel: total - start, span, toNext: span - (total - start) };
}
