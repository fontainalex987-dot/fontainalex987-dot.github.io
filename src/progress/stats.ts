import { countsForAccuracy, type MoveAnalysis } from '../analysis/analyze';
import type { SavedGame } from '../storage/games';
import { countsForStats, outcomeOf } from './xp';

/**
 * Statistiques de progression calculées à partir des vraies parties enregistrées
 * (aucun chiffre inventé : sans données, les valeurs restent vides).
 */

/** Jour local « AAAA-MM-JJ » d'une date ISO. */
export function dayKey(iso: string | Date): string {
  const d = typeof iso === 'string' ? new Date(iso) : iso;
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function previousDay(key: string): string {
  const [y, m, d] = key.split('-').map(Number);
  return dayKey(new Date(y, m - 1, d - 1, 12));
}

export interface GameStats {
  played: number;
  wins: number;
  draws: number;
  losses: number;
  /** Pourcentage de victoires (null sans partie). */
  winRate: number | null;
  /** Victoires d'affilée en partant de la dernière partie. */
  winStreak: number;
}

/** Parties qui comptent, de la plus récente à la plus ancienne. */
export function countedGames(games: readonly SavedGame[]): SavedGame[] {
  return games.filter(countsForStats).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export function gameStats(games: readonly SavedGame[]): GameStats {
  const list = countedGames(games);
  let wins = 0;
  let draws = 0;
  let losses = 0;
  for (const g of list) {
    const o = outcomeOf(g);
    if (o === 'win') wins++;
    else if (o === 'draw') draws++;
    else losses++;
  }
  let winStreak = 0;
  for (const g of list) {
    if (outcomeOf(g) !== 'win') break;
    winStreak++;
  }
  return {
    played: list.length,
    wins,
    draws,
    losses,
    winRate: list.length ? Math.round((100 * wins) / list.length) : null,
    winStreak,
  };
}

export interface DayStreaks {
  /** Jours d'affilée avec une partie ou un exercice, jusqu'à aujourd'hui (ou hier). */
  current: number;
  record: number;
}

/** Séries de jours d'activité (jours au format dayKey). */
export function dayStreaks(days: Iterable<string>, today: string = dayKey(new Date())): DayStreaks {
  const set = new Set(days);
  let record = 0;
  for (const day of set) {
    if (set.has(previousDay(day))) continue; // pas le début d'une série
    let n = 0;
    let d = day;
    // On avance jour après jour tant que la série continue.
    for (;;) {
      n++;
      const [y, m, dd] = d.split('-').map(Number);
      const next = dayKey(new Date(y, m - 1, dd + 1, 12));
      if (!set.has(next)) break;
      d = next;
    }
    record = Math.max(record, n);
  }
  let start = set.has(today) ? today : set.has(previousDay(today)) ? previousDay(today) : null;
  let current = 0;
  while (start && set.has(start)) {
    current++;
    start = previousDay(start);
  }
  return { current, record };
}

/** Coups du joueur analysés (hors coups forcés) dans les parties qui comptent, les plus récentes d'abord. */
export function analyzedMoves(games: readonly SavedGame[], maxGames = 30): MoveAnalysis[] {
  return countedGames(games)
    .filter((g) => g.analysis)
    .slice(0, maxGames)
    .flatMap((g) => g.analysis!.moves.filter((m) => m.verdict !== 'forced'));
}

export type SkillId = 'vision' | 'anticipation' | 'strategy' | 'decision';

export const SKILL_LABELS: Record<SkillId, string> = {
  vision: 'Vision du plateau',
  anticipation: 'Anticipation',
  strategy: 'Stratégie',
  decision: 'Prise de décision',
};

export const SKILL_HELP: Record<SkillId, string> = {
  vision: 'coups qui ne laissent pas une prise immédiate à l’adversaire',
  anticipation: 'coups qui ne font pas perdre de pions quelques coups plus tard',
  strategy: 'coups qui ne laissent pas de pion sans appui',
  decision: 'coups justes (proches du meilleur coup)',
};

/** En dessous, les compétences ne sont pas affichées (pas assez de données pour être parlantes). */
export const MIN_MOVES_FOR_SKILLS = 10;

export interface Skills {
  values: Record<SkillId, number> | null;
  moves: number;
}

const hasReason = (m: MoveAnalysis, test: (r: MoveAnalysis['reasons'][number]) => boolean) => m.reasons.some(test);

/** Compétences : pourcentage de coups sans le défaut correspondant. */
export function skills(games: readonly SavedGame[]): Skills {
  const moves = analyzedMoves(games);
  const n = moves.length;
  if (n < MIN_MOVES_FOR_SKILLS) return { values: null, moves: n };
  const rate = (bad: number) => Math.round(100 * (1 - bad / n));
  const immediate = moves.filter((m) => hasReason(m, (r) => r.code === 'loses-material' && r.reply !== undefined)).length;
  const delayed = moves.filter((m) =>
    hasReason(m, (r) => r.code === 'loses-game' || (r.code === 'loses-material' && r.reply === undefined)),
  ).length;
  const unsupported = moves.filter((m) => hasReason(m, (r) => r.code === 'unsupported')).length;
  // Décision = score de coups justes, calculé comme dans le bilan (prises obligatoires bien jouées exclues).
  const counted = moves.filter(countsForAccuracy);
  const good = counted.filter((m) => m.verdict === 'best' || m.verdict === 'good').length;
  return {
    values: {
      vision: rate(immediate),
      anticipation: rate(delayed),
      strategy: rate(unsupported),
      decision: counted.length ? Math.round((100 * good) / counted.length) : 0,
    },
    moves: n,
  };
}

export type ErrorId = 'instinctive' | 'missed-capture' | 'missed-combination' | 'unsupported' | 'missed-gain';

export const ERROR_LABELS: Record<ErrorId, string> = {
  instinctive: 'Coups joués trop vite, sans regarder la réponse adverse',
  'missed-capture': 'Prises adverses non anticipées',
  'missed-combination': 'Combinaisons adverses non vues',
  unsupported: 'Pions laissés sans appui',
  'missed-gain': 'Pions à gagner que tu n’as pas vus',
};

export interface FrequentError {
  id: ErrorId;
  label: string;
  count: number;
}

/** Erreurs fréquentes : le total des coups instinctifs, puis les deux causes les plus courantes. */
export function frequentErrors(games: readonly SavedGame[]): FrequentError[] {
  const bad = analyzedMoves(games).filter((m) => m.verdict === 'instinctive');
  if (!bad.length) return [];
  const count = (test: (r: MoveAnalysis['reasons'][number]) => boolean) => bad.filter((m) => hasReason(m, test)).length;
  const causes: FrequentError[] = (
    [
      ['missed-capture', count((r) => r.code === 'loses-material' && r.reply !== undefined)],
      ['missed-combination', count((r) => r.code === 'loses-game' || (r.code === 'loses-material' && r.reply === undefined))],
      ['unsupported', count((r) => r.code === 'unsupported')],
      ['missed-gain', count((r) => r.code === 'best-wins-material')],
    ] as [ErrorId, number][]
  )
    .filter(([, n]) => n > 0)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 2)
    .map(([id, n]) => ({ id, label: ERROR_LABELS[id], count: n }));
  return [{ id: 'instinctive', label: ERROR_LABELS.instinctive, count: bad.length }, ...causes];
}
