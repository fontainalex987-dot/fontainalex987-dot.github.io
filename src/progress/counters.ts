import type { Level } from '../ai/levels';
import { isMandatoryCapture, type MoveAnalysis } from '../analysis/analyze';
import { Game, rowOf, WHITE, type Side } from '../engine';
import type { LearnState } from '../learn/progress';
import { restore, type SavedGame } from '../storage/games';
import type { Garden } from './garden';
import { countedGames, dayKey } from './stats';
import { outcomeOf } from './xp';

/**
 * Les trois compteurs de la V3 (docs/MAQUETTE-V3.md) :
 *  - Fleurs = régularité (voir garden.ts) ;
 *  - Étoiles = compréhension (voir learn/progress.ts) ;
 *  - Rang = vraie force : il ne monte qu'avec des critères concrets, jamais avec le temps passé.
 * Ce fichier calcule le rang, la force (courbe), les points forts et faibles et les trophées.
 */

export const RANK_NAMES = ['Apprenti', 'Joueur', 'Confirmé', 'Expert', 'Maître'] as const;

export interface RankCriterion {
  label: string;
  done: number;
  need: number;
}

/** Dernières parties finies contre l'ordinateur à un niveau, les plus récentes d'abord. */
function recentAt(games: readonly SavedGame[], level: Level, n: number): SavedGame[] {
  return countedGames(games)
    .filter((g) => g.level === level)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, n);
}

const wins = (list: readonly SavedGame[]) => list.filter((g) => outcomeOf(g) === 'win').length;

/** Faits qui décident du rang : épreuves réussies et victoires récentes. Identiques côté serveur (fonction SQL my_counters). */
export interface RankFacts {
  /** Chapitres dont l'épreuve est réussie. */
  exams: readonly number[];
  winsFacile: number;
  moyenLast3: number;
  difficileLast3: number;
  difficileLast4: number;
}

export function rankFactsOf(games: readonly SavedGame[], learn: LearnState): RankFacts {
  return {
    exams: Object.entries(learn.exams)
      .filter(([, e]) => e.passed)
      .map(([k]) => Number(k)),
    winsFacile: Math.min(1, wins(recentAt(games, 'facile', 50))),
    moyenLast3: wins(recentAt(games, 'moyen', 3)),
    difficileLast3: wins(recentAt(games, 'difficile', 3)),
    difficileLast4: wins(recentAt(games, 'difficile', 4)),
  };
}

/** Critères pour passer du rang `from` au suivant (un tableau vide au rang maximal). */
export function criteriaFromFacts(from: number, f: RankFacts): RankCriterion[] {
  const exam = (n: number) => (f.exams.includes(n) ? 1 : 0);
  switch (from) {
    case 0:
      return [
        { label: 'réussis l’épreuve du chapitre I', done: exam(1), need: 1 },
        { label: 'gagne 1 partie contre Facile', done: Math.min(1, f.winsFacile), need: 1 },
      ];
    case 1:
      return [
        { label: 'gagne 2 parties sur 3 contre Moyen', done: f.moyenLast3, need: 2 },
        { label: 'réussis l’épreuve du chapitre III', done: exam(3), need: 1 },
      ];
    case 2:
      return [
        { label: 'gagne 2 parties sur 3 contre Difficile', done: f.difficileLast3, need: 2 },
        { label: 'réussis l’épreuve du chapitre V', done: exam(5), need: 1 },
      ];
    case 3:
      return [
        { label: 'gagne 3 parties sur 4 contre Difficile', done: f.difficileLast4, need: 3 },
        { label: 'réussis les épreuves des chapitres VI et VII', done: exam(6) + exam(7), need: 2 },
      ];
    default:
      return [];
  }
}

export function criteriaFor(from: number, games: readonly SavedGame[], learn: LearnState): RankCriterion[] {
  return criteriaFromFacts(from, rankFactsOf(games, learn));
}

export interface RankInfo {
  names: string[];
  index: number;
  /** Critères du rang suivant, avec l'avancement. */
  criteria: RankCriterion[];
}

/** Rang atteint : on monte tant que tous les critères du rang courant sont remplis. */
export function rankFromFacts(f: RankFacts): RankInfo {
  let index = 0;
  while (index < RANK_NAMES.length - 1) {
    const crit = criteriaFromFacts(index, f);
    if (!crit.every((k) => k.done >= k.need)) break;
    index++;
  }
  return { names: [...RANK_NAMES], index, criteria: criteriaFromFacts(index, f) };
}

export function rankOf(games: readonly SavedGame[], learn: LearnState): RankInfo {
  return rankFromFacts(rankFactsOf(games, learn));
}

// ---------- Force : courbe calculée sur les résultats ----------

const OPPONENT: Record<Level, number> = { facile: 500, moyen: 800, difficile: 1100 };
export const START_STRENGTH = 400;
const K = 24;
const EXAM_BONUS = 20;

export interface Strength {
  value: number;
  /** Valeur après chaque résultat (partie ou épreuve), du plus ancien au plus récent, départ compris. */
  series: number[];
  /** Variation depuis le premier résultat. */
  delta: number;
  results: number;
}

/**
 * Force estimée, façon Elo : chaque partie contre l'ordinateur compte selon le niveau de l'adversaire,
 * chaque épreuve réussie ajoute un peu. Le temps passé ne compte jamais. Null s'il n'y a aucun résultat.
 */
export function strengthOf(games: readonly SavedGame[], learn: LearnState): Strength | null {
  type Event = { at: string; kind: 'game'; g: SavedGame } | { at: string; kind: 'exam' };
  const events: Event[] = [
    ...countedGames(games).map((g) => ({ at: g.createdAt, kind: 'game' as const, g })),
    ...Object.values(learn.exams)
      .filter((e) => e.passed && e.done)
      .map((e) => ({ at: e.done!, kind: 'exam' as const })),
  ].sort((a, b) => a.at.localeCompare(b.at));
  if (events.length === 0) return null;
  let value = START_STRENGTH;
  const series = [value];
  for (const ev of events) {
    if (ev.kind === 'game') {
      const score = outcomeOf(ev.g) === 'win' ? 1 : outcomeOf(ev.g) === 'draw' ? 0.5 : 0;
      const expected = 1 / (1 + 10 ** ((OPPONENT[ev.g.level] - value) / 400));
      value += K * (score - expected);
    } else value += EXAM_BONUS;
    series.push(Math.round(value));
  }
  const first = series[1];
  return { value: Math.round(value), series, delta: Math.round(value) - first, results: events.length };
}

// ---------- Points forts et faibles ----------

export interface ThemeScore {
  id: 'captures' | 'safety' | 'tactics' | 'endgames';
  label: string;
  /** Réussite en % ; null s'il n'y a pas assez de coups mesurés. */
  pct: number | null;
  /** Nombre de coups mesurés. */
  samples: number;
}

export const THEME_LABELS: Record<ThemeScore['id'], string> = {
  captures: 'Prises et rafles',
  safety: 'Ne pas perdre de pions',
  tactics: 'Tactique',
  endgames: 'Finales',
};

export const MIN_THEME_MOVES = 8;

const countPieces = (fen: string) => (fen.match(/\d+/g) ?? []).length;

/** Thèmes mesurés sur les coups analysés des 10 dernières parties (docs/MAQUETTE-V3.md : points forts et faibles). */
export function themeScores(games: readonly SavedGame[]): ThemeScore[] {
  const moves: MoveAnalysis[] = countedGames(games)
    .filter((g) => g.analysis)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, 10)
    .flatMap((g) => g.analysis!.moves);
  const good = (m: MoveAnalysis) => m.verdict !== 'instinctive';
  const lostMaterial = (m: MoveAnalysis) => m.reasons.some((r) => r.code === 'loses-material' || r.code === 'loses-game');
  const pct = (ok: number, n: number) => (n >= MIN_THEME_MOVES ? Math.round((100 * ok) / n) : null);

  const captures = moves.filter((m) => m.verdict !== 'forced' && (m.best.includes('x') || isMandatoryCapture(m)));
  const safety = moves.filter((m) => m.verdict !== 'forced');
  const tactics = moves.filter((m) => m.reasons.some((r) => r.code === 'best-wins-material'));
  const endgames = moves.filter((m) => m.verdict !== 'forced' && countPieces(m.fenBefore) <= 12);
  return [
    { id: 'captures', label: THEME_LABELS.captures, pct: pct(captures.filter(good).length, captures.length), samples: captures.length },
    { id: 'safety', label: THEME_LABELS.safety, pct: pct(safety.filter((m) => !lostMaterial(m)).length, safety.length), samples: safety.length },
    { id: 'tactics', label: THEME_LABELS.tactics, pct: pct(tactics.filter(good).length, tactics.length), samples: tactics.length },
    { id: 'endgames', label: THEME_LABELS.endgames, pct: pct(endgames.filter(good).length, endgames.length), samples: endgames.length },
  ];
}

/** Thème le plus faible parmi ceux qui sont mesurés (null si rien n'est mesuré). */
export function weakestTheme(scores: readonly ThemeScore[]): ThemeScore | null {
  const measured = scores.filter((s) => s.pct !== null);
  return measured.length ? measured.reduce((a, b) => (b.pct! < a.pct! ? b : a)) : null;
}

// ---------- Trophées ----------

export interface Trophy {
  id: string;
  title: string;
  sub: string;
  earned: boolean;
}

/** Meilleure série de jours d'affilée avec au moins une mission. */
export function bestStreak(garden: Garden): number {
  const days = Object.keys(garden.days)
    .filter((d) => Object.keys(garden.days[d]).length)
    .sort();
  let best = 0;
  let run = 0;
  let prev = '';
  for (const d of days) {
    const [y, m, dd] = d.split('-').map(Number);
    const before = prev ? dayKey(new Date(y, m - 1, dd - 1, 12)) : '';
    run = prev && before === prev ? run + 1 : 1;
    best = Math.max(best, run);
    prev = d;
  }
  return best;
}

interface Firsts {
  capture: boolean;
  rafle: boolean;
  king: boolean;
}

/** Première prise, rafle et dame du joueur, en rejouant ses parties (coups du joueur seulement). */
export function firstsOf(games: readonly SavedGame[]): Firsts {
  const out: Firsts = { capture: false, rafle: false, king: false };
  for (const saved of games) {
    if (saved.mode !== 'ai' || out.capture && out.rafle && out.king) continue;
    let game: Game;
    try {
      game = restore(saved);
    } catch {
      continue;
    }
    const mine: Side = saved.humanSide;
    for (const h of game.history) {
      if (h.side !== mine) continue;
      if (h.move.captures.length >= 1) out.capture = true;
      if (h.move.captures.length >= 2) out.rafle = true;
      if (!h.byKing && rowOf(h.move.to) === (mine === WHITE ? 0 : 9)) out.king = true;
    }
  }
  return out;
}

export function trophiesOf(games: readonly SavedGame[], learn: LearnState, garden: Garden): Trophy[] {
  const firsts = firstsOf(games);
  const counted = countedGames(games);
  const wonAt = (level: Level) => counted.some((g) => g.level === level && outcomeOf(g) === 'win');
  return [
    { id: 'capture', title: 'Première prise', sub: 'Tu as pris un pion adverse.', earned: firsts.capture },
    { id: 'rafle', title: 'Première rafle', sub: 'Deux pions d’un seul coup.', earned: firsts.rafle },
    { id: 'king', title: 'Première dame', sub: 'Un pion est arrivé au bout.', earned: firsts.king },
    { id: 'rules', title: 'Les règles', sub: 'Épreuve du chapitre I réussie.', earned: Boolean(learn.exams['1']?.passed) },
    { id: 'win', title: 'Première victoire', sub: 'Contre l’ordinateur.', earned: counted.some((g) => outcomeOf(g) === 'win') },
    { id: 'win-moyen', title: 'Victoire sur Moyen', sub: 'Il ne laisse rien passer de simple.', earned: wonAt('moyen') },
    { id: 'win-difficile', title: 'Victoire sur Difficile', sub: 'Il calcule loin, tu as gagné.', earned: wonAt('difficile') },
    { id: 'streak', title: 'Série de 7 jours', sub: 'Une mission par jour, sept jours de suite.', earned: bestStreak(garden) >= 7 },
  ];
}
