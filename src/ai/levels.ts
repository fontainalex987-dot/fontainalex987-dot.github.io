import { generateMoves, type Move, type Position } from '../engine';
import { Searcher, type ScoredMove } from './search';

export type Level = 'facile' | 'moyen' | 'difficile';

export interface LevelConfig {
  label: string;
  /** Profondeur de recherche (demi-coups). */
  depth: number;
  /** Temps maximal de réflexion (ms). */
  timeMs: number;
  /**
   * « Bruit » : l'ordinateur choisit au hasard parmi les coups dont le score est à moins de
   * `margin` centièmes de pion du meilleur. 0 = toujours le meilleur coup.
   */
  margin: number;
  /** Probabilité de jouer un coup totalement au hasard (erreur grossière volontaire). */
  blunderChance: number;
}

/** Temps maximal de réflexion de l'ordinateur et du coach pour un coup (le calcul tourne dans le Web Worker). */
export const MAX_THINK_MS = 1500;

export const LEVELS: Record<Level, LevelConfig> = {
  facile: { label: 'Facile', depth: 2, timeMs: 400, margin: 120, blunderChance: 0.1 },
  moyen: { label: 'Moyen', depth: 4, timeMs: 1000, margin: 35, blunderChance: 0 },
  difficile: { label: 'Difficile', depth: 20, timeMs: 1500, margin: 0, blunderChance: 0 },
};

export const LEVEL_ORDER: Level[] = ['facile', 'moyen', 'difficile'];

export interface AiChoice {
  move: Move;
  /** Score du coup choisi, du point de vue de l'ordinateur. */
  score: number;
  depth: number;
  nodes: number;
  /** Vrai si c'était le seul coup légal. */
  forced: boolean;
}

/**
 * Choisit le coup de l'ordinateur pour un niveau donné.
 * `random` est injectable pour rendre les tests reproductibles.
 */
export function chooseMove(
  pos: Position,
  level: Level,
  random: () => number = Math.random,
  overrides: Partial<LevelConfig> = {},
): AiChoice {
  const cfg = { ...LEVELS[level], ...overrides };
  const legal = generateMoves(pos);
  if (legal.length === 0) throw new Error('Aucun coup possible.');
  if (legal.length === 1) return { move: legal[0], score: 0, depth: 0, nodes: 0, forced: true };

  const searcher = new Searcher();

  if (cfg.margin <= 0) {
    const r = searcher.search(pos, { maxDepth: cfg.depth, timeMs: cfg.timeMs });
    return { move: r.move ?? legal[0], score: r.score, depth: r.depth, nodes: r.nodes, forced: false };
  }

  if (random() < cfg.blunderChance) {
    const move = legal[Math.floor(random() * legal.length)];
    return { move, score: NaN, depth: 0, nodes: 0, forced: false };
  }

  const scored = searcher.scoreAllMoves(pos, cfg.depth, cfg.timeMs);
  const pick = pickWithinMargin(scored, cfg.margin, random);
  return { move: pick.move, score: pick.score, depth: cfg.depth, nodes: searcher.nodes, forced: false };
}

/** Tire au hasard parmi les coups proches du meilleur (les meilleurs ont plus de chances). */
export function pickWithinMargin(scored: ScoredMove[], margin: number, random: () => number): ScoredMove {
  const best = scored[0].score;
  const pool = scored.filter((s) => s.score >= best - margin);
  const weights = pool.map((s) => 1 + (margin - (best - s.score)) / margin);
  const total = weights.reduce((a, b) => a + b, 0);
  let x = random() * total;
  for (let i = 0; i < pool.length; i++) {
    x -= weights[i];
    if (x <= 0) return pool[i];
  }
  return pool[pool.length - 1];
}
