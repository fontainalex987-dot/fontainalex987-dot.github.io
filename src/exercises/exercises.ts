import type { MoveAnalysis } from '../analysis/analyze';
import { isKing, parseFEN, type Side } from '../engine';
import type { SavedGame } from '../storage/games';

/**
 * Exercices ciblés (étape 9) : chaque coup instinctif d'une partie analysée devient une position
 * à rejouer. Le joueur doit trouver un coup juste (verdict du moteur « meilleur » ou « juste »).
 */

export type CategoryId = 'traps' | 'reply' | 'captures' | 'defense' | 'endgame' | 'opening';

export interface Category {
  id: CategoryId;
  title: string;
  text: string;
}

/** Les thèmes de la maquette Académie, dans son ordre. */
export const CATEGORIES: Category[] = [
  { id: 'traps', title: 'Repérer les pièges', text: 'Trouve le coup qui évite une prise adverse.' },
  { id: 'reply', title: 'Réponse adverse', text: 'Avant de jouer, liste ce que l’adversaire peut prendre.' },
  { id: 'captures', title: 'Prises multiples', text: 'Rafles et prise majoritaire obligatoire.' },
  { id: 'defense', title: 'Positions défensives', text: 'Garder sa structure quand l’adversaire attaque.' },
  { id: 'endgame', title: 'Finales', text: 'Dames volantes, finales gagnées et nulles.' },
  { id: 'opening', title: 'Ouvertures', text: 'Les premiers coups sans se retrouver coincé.' },
];

export const CATEGORY_BY_ID = Object.fromEntries(CATEGORIES.map((c) => [c.id, c])) as Record<CategoryId, Category>;

export interface Exercise {
  /** « <id de la partie>:<demi-coup> » */
  id: string;
  gameId: string;
  ply: number;
  moveNumber: number;
  fen: string;
  side: Side;
  /** Coup joué dans la partie (l'erreur). */
  played: string;
  /** Meilleur coup trouvé par le moteur lors de l'analyse. */
  best: string;
  loss: number;
  category: CategoryId;
  createdAt: string;
}

/** Thème d'une erreur, du plus parlant au plus général. */
export function categoryOf(m: MoveAnalysis): CategoryId {
  const has = (code: string) => m.reasons.some((r) => r.code === code);
  const bestCapturesSeveral = m.best.includes('x') && m.bestPath.length >= 3;
  if (bestCapturesSeveral || has('best-wins-material')) return 'captures';
  if (m.reasons.some((r) => r.code === 'loses-material' && r.reply !== undefined)) return 'traps';
  if (has('loses-game') || has('loses-material')) return 'reply';
  const pos = parseFEN(m.fenBefore);
  let pieces = 0;
  let kings = false;
  for (let sq = 1; sq <= 50; sq++) {
    if (pos.board[sq] !== 0) pieces++;
    if (isKing(pos.board[sq])) kings = true;
  }
  if (kings || pieces <= 12) return 'endgame';
  if (m.moveNumber <= 10) return 'opening';
  return 'defense';
}

export const exerciseId = (gameId: string, ply: number) => `${gameId}:${ply}`;

/** Exercice tiré d'un coup d'une partie (aussi utilisé par « En faire un exercice » dans l'analyse). */
export function exerciseFromMove(g: Pick<SavedGame, 'id' | 'createdAt'>, m: MoveAnalysis): Exercise {
  return {
    id: exerciseId(g.id, m.ply),
    gameId: g.id,
    ply: m.ply,
    moveNumber: m.moveNumber,
    fen: m.fenBefore,
    side: m.side,
    played: m.played,
    best: m.best,
    loss: m.loss,
    category: categoryOf(m),
    createdAt: g.createdAt,
  };
}

/** Tous les exercices tirés des parties analysées, les plus récents d'abord. */
export function buildExercises(games: readonly SavedGame[]): Exercise[] {
  const out: Exercise[] = [];
  const sorted = [...games].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  for (const g of sorted) {
    if (!g.analysis) continue;
    for (const m of g.analysis.moves) {
      if (m.verdict === 'instinctive') out.push(exerciseFromMove(g, m));
    }
  }
  return out;
}

export interface ExerciseResult {
  id: string;
  attempts: number;
  solved: boolean;
  solvedAt?: string;
  updatedAt: string;
}

export interface CategoryProgress {
  category: Category;
  total: number;
  solved: number;
}

export function categoryProgress(exercises: readonly Exercise[], results: ReadonlyMap<string, ExerciseResult>): CategoryProgress[] {
  return CATEGORIES.map((category) => {
    const list = exercises.filter((e) => e.category === category.id);
    return { category, total: list.length, solved: list.filter((e) => results.get(e.id)?.solved).length };
  });
}

export const DAILY_SIZE = 5;

export interface DailySet {
  category: Category;
  /** Nombre d'exercices non réussis dans ce thème (ce qui a motivé le choix). */
  open: number;
  exercises: Exercise[];
}

/**
 * Exercice du jour : le thème qui a le plus d'erreurs non encore corrigées,
 * ses positions les plus coûteuses d'abord (complété par d'autres thèmes s'il en manque).
 */
export function dailySet(exercises: readonly Exercise[], results: ReadonlyMap<string, ExerciseResult>): DailySet | null {
  const open = exercises.filter((e) => !results.get(e.id)?.solved);
  if (!open.length) return null;
  const counts = CATEGORIES.map((c) => ({ c, n: open.filter((e) => e.category === c.id).length }));
  const top = counts.reduce((a, b) => (b.n > a.n ? b : a));
  const byLoss = (a: Exercise, b: Exercise) => b.loss - a.loss || b.createdAt.localeCompare(a.createdAt);
  const main = open.filter((e) => e.category === top.c.id).sort(byLoss);
  const rest = open.filter((e) => e.category !== top.c.id).sort(byLoss);
  return { category: top.c, open: top.n, exercises: [...main, ...rest].slice(0, DAILY_SIZE) };
}

/** Exercices d'un thème à travailler : non réussis d'abord, puis les réussis (pour réviser). */
export function categoryQueue(
  exercises: readonly Exercise[],
  results: ReadonlyMap<string, ExerciseResult>,
  category: CategoryId,
): Exercise[] {
  const list = exercises.filter((e) => e.category === category);
  const solved = (e: Exercise) => (results.get(e.id)?.solved ? 1 : 0);
  return [...list].sort((a, b) => solved(a) - solved(b) || b.loss - a.loss);
}

/** Fusion de deux états d'un même exercice (PC et téléphone) : réussi si l'un l'a réussi, tentatives max. */
export function mergeResults(a: ExerciseResult, b: ExerciseResult): ExerciseResult {
  const solved = a.solved || b.solved;
  const solvedAt = [a.solvedAt, b.solvedAt].filter((x): x is string => !!x).sort()[0];
  return {
    id: a.id,
    attempts: Math.max(a.attempts, b.attempts),
    solved,
    ...(solved && solvedAt ? { solvedAt } : {}),
    updatedAt: a.updatedAt > b.updatedAt ? a.updatedAt : b.updatedAt,
  };
}

export function sameResult(a: ExerciseResult, b: ExerciseResult): boolean {
  return a.attempts === b.attempts && a.solved === b.solved && (a.solvedAt ?? '') === (b.solvedAt ?? '');
}
