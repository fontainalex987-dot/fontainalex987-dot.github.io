import type { Level } from '../ai/levels';
import { LEVEL_ORDER } from '../ai/levels';
import { PHASES, measureAnalysis, type ErrorType, type GameMeasures, type Phase } from '../analysis/measures';
import type { SavedGame } from '../storage/games';
import { countedGames } from './stats';
import { outcomeOf } from './xp';

/**
 * Progression réelle (étape 5) : des mesures du moteur, pas des chiffres superficiels.
 * Tendance sur les 10 dernières parties, et seulement à partir de 15 parties analysées :
 * en dessous, on dit « pas encore assez de parties pour une tendance fiable ».
 */
export const MIN_GAMES_FOR_TREND = 15;
export const TREND_WINDOW = 10;

/** Mesures d'une partie : celles gardées avec la partie, sinon recalculées depuis son analyse. */
export function measuresOf(g: SavedGame): GameMeasures | null {
  if (!g.analysis) return null;
  return g.measures ?? measureAnalysis(g.analysis);
}

export interface Aggregate {
  games: number;
  moves: number;
  /** Perte moyenne par coup, en pions. */
  avgLoss: number;
  /** Gaffes (coups à revoir) pour 100 coups. */
  blundersPer100: number;
}

function aggregate(list: readonly GameMeasures[]): Aggregate {
  const moves = list.reduce((n, m) => n + m.moves, 0);
  const loss = list.reduce((n, m) => n + m.loss, 0);
  const blunders = list.reduce((n, m) => n + m.blunders, 0);
  return {
    games: list.length,
    moves,
    avgLoss: moves ? Math.round(loss / moves) / 100 : 0,
    blundersPer100: moves ? Math.round((1000 * blunders) / moves) / 10 : 0,
  };
}

export type Trend = 'better' | 'worse' | 'same';

export interface LevelResult {
  played: number;
  wins: number;
  draws: number;
  losses: number;
}

export interface ProgressReport {
  /** Parties analysées. */
  analyzed: number;
  /** Assez de parties pour parler de tendance. */
  reliable: boolean;
  /** Les 10 dernières parties analysées. */
  recent: Aggregate;
  /** Les 10 précédentes (null s'il y en a moins de 5). */
  before: Aggregate | null;
  trend: Trend | null;
  byType: { type: ErrorType; count: number }[];
  byPhase: Record<Phase, { moves: number; blunders: number; per100: number }>;
  byLevel: Record<Level, LevelResult>;
}

/** Évolution : on parle de mieux ou de moins bien seulement si les gaffes pour 100 coups bougent d'au moins 20 % et 1 point. */
export function trendOf(recent: Aggregate, before: Aggregate): Trend {
  const d = recent.blundersPer100 - before.blundersPer100;
  if (Math.abs(d) < 1 || Math.abs(d) < 0.2 * Math.max(recent.blundersPer100, before.blundersPer100)) return 'same';
  return d < 0 ? 'better' : 'worse';
}

export function progressReport(games: readonly SavedGame[]): ProgressReport {
  const counted = countedGames(games).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const analyzed = counted.map((g) => ({ g, m: measuresOf(g) })).filter((x): x is { g: SavedGame; m: GameMeasures } => x.m !== null);
  const recentList = analyzed.slice(0, TREND_WINDOW).map((x) => x.m);
  const beforeList = analyzed.slice(TREND_WINDOW, 2 * TREND_WINDOW).map((x) => x.m);
  const recent = aggregate(recentList);
  const before = beforeList.length >= 5 ? aggregate(beforeList) : null;
  const reliable = analyzed.length >= MIN_GAMES_FOR_TREND;

  const types = new Map<ErrorType, number>();
  const phases = Object.fromEntries(PHASES.map((p) => [p, { moves: 0, blunders: 0, per100: 0 }])) as ProgressReport['byPhase'];
  for (const m of recentList) {
    for (const [t, n] of Object.entries(m.byType)) types.set(t as ErrorType, (types.get(t as ErrorType) ?? 0) + (n ?? 0));
    for (const p of PHASES) {
      phases[p].moves += m.byPhase[p].moves;
      phases[p].blunders += m.byPhase[p].blunders;
    }
  }
  for (const p of PHASES) phases[p].per100 = phases[p].moves ? Math.round((1000 * phases[p].blunders) / phases[p].moves) / 10 : 0;

  const byLevel = Object.fromEntries(LEVEL_ORDER.map((l) => [l, { played: 0, wins: 0, draws: 0, losses: 0 }])) as Record<Level, LevelResult>;
  for (const g of counted) {
    const r = byLevel[g.level];
    r.played++;
    const o = outcomeOf(g);
    if (o === 'win') r.wins++;
    else if (o === 'draw') r.draws++;
    else r.losses++;
  }

  return {
    analyzed: analyzed.length,
    reliable,
    recent,
    before,
    trend: reliable && before ? trendOf(recent, before) : null,
    byType: [...types.entries()].map(([type, count]) => ({ type, count })).sort((a, b) => b.count - a.count),
    byPhase: phases,
    byLevel,
  };
}

export const ERROR_TYPE_LABELS: Record<ErrorType, string> = {
  hanging: 'Pion laissé en prise',
  unsupported: 'Pion avancé sans appui',
  'bad-capture': 'Mauvaise prise',
  'bad-exchange': 'Échange défavorable',
  'missed-gain': 'Gain manqué',
  'loses-game': 'Coup qui perd la partie',
  'loses-later': 'Coup qui coûte cher plus tard',
  weaker: 'Coup moins bon',
  other: 'Autre',
};

/** Phrase d'état : jamais de tendance trompeuse avec trop peu de parties. */
export function trendText(r: ProgressReport): string {
  if (!r.reliable) return `Pas encore assez de parties pour une tendance fiable (${r.analyzed} analysée${r.analyzed > 1 ? 's' : ''} sur ${MIN_GAMES_FOR_TREND}).`;
  if (!r.before || !r.trend) return 'Continue : la tendance se précisera avec tes prochaines parties.';
  if (r.trend === 'better') return `En progrès : ${r.recent.blundersPer100} gaffes pour 100 coups, contre ${r.before.blundersPer100} avant.`;
  if (r.trend === 'worse') return `Plus de gaffes qu’avant : ${r.recent.blundersPer100} pour 100 coups, contre ${r.before.blundersPer100}.`;
  return `Stable : environ ${r.recent.blundersPer100} gaffes pour 100 coups.`;
}
