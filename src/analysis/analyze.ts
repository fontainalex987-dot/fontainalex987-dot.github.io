import { Searcher, WIN_SCORE, moveId } from '../ai/search';
import {
  BLACK,
  NEIGHBOR,
  WHITE,
  applyMove,
  generateMoves,
  isKing,
  moveToString,
  parseFEN,
  parseMove,
  sameMove,
  sideOf,
  squareToCoord,
  toFEN,
  type Move,
  type Position,
  type Side,
} from '../engine';

/**
 * Analyse après partie : pour chaque coup du joueur, le moteur compare le coup joué au meilleur
 * coup qu'il trouve. Une perte d'évaluation importante = coup « instinctif » (à revoir).
 * Les scores sont en centièmes de pion (pion = 100), du point de vue du camp qui joue.
 */

/**
 * En dessous de cette perte, le coup est « juste ».
 * Mesuré (tests/randomPlayer.test.ts) : un joueur fort reste quasiment toujours sous 8 centièmes
 * du meilleur coup, alors qu'un joueur qui joue au hasard n'y est qu'une fois sur trois. L'ancien
 * seuil (30) comptait 75 % des coups joués au hasard comme « justes ».
 */
export const GOOD_LOSS = 5;
/**
 * En dessous de cette perte, le coup est « correct » : il n'est pas compté comme juste, mais ce
 * n'est pas une erreur (pas de reproche ; on peut le féliciter d'avoir évité une prise).
 */
export const OK_LOSS = 30;
/** Version des règles de jugement : une analyse plus ancienne est rejugée à la lecture. */
export const ANALYSIS_RULES = 2;
/** À partir de cette perte (≈ un pion), le coup est « instinctif » : il figure dans « À revoir ». */
export const INSTINCTIVE_LOSS = 80;
/** Valeur plafond d'un gain ou d'une perte forcés (évite des écarts démesurés). */
export const DECISIVE = 3000;
const WIN_THRESHOLD = WIN_SCORE - 10_000;

export type Verdict = 'forced' | 'best' | 'good' | 'inaccuracy' | 'instinctive';

export type Reason =
  /** Le coup perd la partie de force alors que le meilleur coup ne la perdait pas. */
  | { code: 'loses-game' }
  /** L'adversaire gagne du matériel ; `reply` = sa réponse si elle est une prise immédiate. */
  | { code: 'loses-material'; pieces: number; reply?: string }
  /** Le pion arrive sur une case sans pièce amie derrière lui. */
  | { code: 'unsupported'; square: number }
  /** Le meilleur coup gagnait du matériel. */
  | { code: 'best-wins-material'; pieces: number }
  /** D'autres coups laissaient l'adversaire prendre et gagner du matériel ; celui-ci l'évite. */
  | { code: 'avoided-capture'; traps: number; pieces: number }
  /** Le coup gagne du matériel. */
  | { code: 'wins-material'; pieces: number }
  /** C'est le coup préféré du moteur. */
  | { code: 'best-move' };

export interface MoveAnalysis {
  /** Indice du coup dans la partie (0 = premier demi-coup). */
  ply: number;
  /** Numéro du coup tel qu'on le compte aux dames (1, 2, 3… un par paire de demi-coups). */
  moveNumber: number;
  side: Side;
  /** Position avant le coup. */
  fenBefore: string;
  played: string;
  playedPath: number[];
  best: string;
  bestPath: number[];
  scoreBest: number;
  scorePlayed: number;
  /** Perte par rapport au meilleur coup (≥ 0). */
  loss: number;
  verdict: Verdict;
  legalCount: number;
  /** Profondeur de recherche utilisée. */
  depth: number;
  /** Suite attendue après le coup joué (réponse de l'adversaire en premier). */
  reply: string[];
  /** Suite attendue après le meilleur coup (meilleur coup compris). */
  bestLine: string[];
  /** Bilan matériel de la suite du coup joué (pièces, du point de vue du joueur). */
  materialPlayed: number;
  /** Bilan matériel de la suite du meilleur coup. */
  materialBest: number;
  reasons: Reason[];
}

/** Analyse d'un coup sans sa place dans la partie. */
export type MoveFacts = Omit<MoveAnalysis, 'ply' | 'moveNumber'>;

export interface AnalysisSummary {
  /** Coups qui comptent pour le score : un vrai choix, hors coups forcés et hors prises obligatoires. */
  analyzed: number;
  forced: number;
  /** Prises obligatoires bien jouées : ni comptées comme coups justes, ni dans le score. */
  captures?: number;
  /** Coups justes (perte < GOOD_LOSS) parmi les coups qui comptent. */
  good: number;
  inaccuracies: number;
  instinctive: number;
  /** Pourcentage de coups justes parmi les coups qui comptent (0 s'il n'y en a aucun). */
  accuracy: number;
}

export interface GameAnalysis {
  version: 1;
  /** Règles de jugement utilisées (absent = anciennes règles, seuil à 30). */
  rules?: number;
  sides: Side[];
  moves: MoveAnalysis[];
  summary: AnalysisSummary;
}

export interface AnalyzeOptions {
  /** Camps à analyser (par défaut les deux). */
  sides?: Side[];
  /** Temps de recherche par position (ms). Sans limite si absent. */
  timeMs?: number;
  /** Profondeur maximale. */
  maxDepth?: number;
  /** Profondeur minimale garantie même si le temps est écoulé. */
  minDepth?: number;
  onProgress?: (done: number, total: number) => void;
}

const DEFAULTS = { maxDepth: 8, minDepth: 4 };

/** Score borné : un gain forcé vaut DECISIVE. */
export function clipScore(score: number): number {
  if (score >= WIN_THRESHOLD) return DECISIVE;
  if (score <= -WIN_THRESHOLD) return -DECISIVE;
  return Math.max(-DECISIVE, Math.min(DECISIVE, score));
}

export function verdictFor(loss: number): Exclude<Verdict, 'forced' | 'best'> {
  if (loss < GOOD_LOSS) return 'good';
  if (loss < INSTINCTIVE_LOSS) return 'inaccuracy';
  return 'instinctive';
}

/** Pièces du camp moins pièces adverses. */
function balance(pos: Position, side: Side): number {
  let n = 0;
  for (let sq = 1; sq <= 50; sq++) {
    const s = sideOf(pos.board[sq]);
    if (s === side) n++;
    else if (s !== 0) n--;
  }
  return n;
}

/**
 * Suit une variante et donne le bilan matériel à son terme : au moins `minPlies` demi-coups,
 * puis tant que des prises sont en cours (au plus 12 demi-coups).
 */
export function lineMaterial(
  pos: Position,
  line: readonly Move[],
  side: Side,
  minPlies = 6,
): { pieces: number; notation: string[] } {
  const start = balance(pos, side);
  let current = pos;
  const notation: string[] = [];
  for (let i = 0; i < line.length && i < 12; i++) {
    const legal = generateMoves(current);
    if (i >= minPlies && (legal.length === 0 || legal[0].captures.length === 0)) break;
    const move = legal.find((m) => moveId(m) === moveId(line[i]));
    if (!move) break;
    notation.push(moveToString(move, legal));
    current = applyMove(current, move);
  }
  return { pieces: balance(current, side) - start, notation };
}

/** Pion arrivé sur une case sans pièce amie juste derrière lui (hors bords, où il ne peut pas être pris). */
export function isUnsupported(after: Position, move: Move, side: Side): boolean {
  if (move.captures.length > 0) return false;
  const piece = after.board[move.to];
  if (isKing(piece)) return false;
  const { c } = squareToCoord(move.to);
  if (c === 0 || c === 9) return false;
  const back = side === WHITE ? [2, 3] : [0, 1];
  const neighbors = back.map((d) => NEIGHBOR[move.to][d]).filter((sq) => sq !== 0);
  if (neighbors.length === 0) return false; // dernière rangée : rien derrière
  return neighbors.every((sq) => sideOf(after.board[sq]) !== side);
}

/** Analyse un coup joué dans une position. */
export function analyzeMove(
  pos: Position,
  played: Move,
  options: Omit<AnalyzeOptions, 'sides' | 'onProgress'> = {},
): MoveFacts {
  const side = pos.turn;
  const legal = generateMoves(pos);
  const playedMove = legal.find((m) => sameMove(m, played));
  if (!playedMove) throw new Error('Coup illégal dans la position analysée.');
  const playedText = moveToString(playedMove, legal);
  const base = {
    side,
    fenBefore: toFEN(pos),
    played: playedText,
    playedPath: [...playedMove.path],
    legalCount: legal.length,
  };

  if (legal.length === 1) {
    return {
      ...base,
      best: playedText,
      bestPath: [...playedMove.path],
      scoreBest: 0,
      scorePlayed: 0,
      loss: 0,
      verdict: 'forced',
      depth: 0,
      reply: [],
      bestLine: [playedText],
      materialPlayed: 0,
      materialBest: 0,
      reasons: [],
    };
  }

  const maxDepth = options.maxDepth ?? DEFAULTS.maxDepth;
  const minDepth = Math.min(options.minDepth ?? DEFAULTS.minDepth, maxDepth);
  const searcher = new Searcher();
  let result = searcher.search(pos, { maxDepth, timeMs: options.timeMs });
  if (result.depth < minDepth) result = searcher.search(pos, { maxDepth: minDepth });
  const depth = Math.max(result.depth, 1);
  const bestMove = legal.find((m) => result.move && sameMove(m, result.move)) ?? legal[0];
  const bestPv = result.pv.length && sameMove(result.pv[0], bestMove) ? result.pv : [bestMove];

  const isBest = sameMove(playedMove, bestMove);
  let scoreBest = clipScore(result.score);
  const scorePlayed = isBest ? scoreBest : clipScore(searcher.scoreMove(pos, playedMove, depth));
  // Rare incohérence de la recherche : le coup joué ressort meilleur, il est alors « le meilleur ».
  if (scorePlayed > scoreBest) scoreBest = scorePlayed;
  const loss = scoreBest - scorePlayed;

  const after = applyMove(pos, playedMove);
  const playedPv = isBest ? bestPv : [playedMove, ...searcher.principalVariation(after, depth + 8)];
  const bestLine = lineMaterial(pos, bestPv, side);
  const playedLine = isBest ? bestLine : lineMaterial(pos, playedPv, side);

  const verdict: Verdict = isBest && loss < GOOD_LOSS ? 'best' : verdictFor(loss);
  const reasons: Reason[] = [];

  if (loss >= OK_LOSS) {
    if (scorePlayed <= -DECISIVE && scoreBest > -DECISIVE) reasons.push({ code: 'loses-game' });
    if (playedLine.pieces < 0 && playedLine.pieces < bestLine.pieces) {
      const replies = generateMoves(after);
      const reply = replies.length && replies[0].captures.length ? playedLine.notation[1] : undefined;
      reasons.push({ code: 'loses-material', pieces: -playedLine.pieces, ...(reply ? { reply } : {}) });
    }
    if (isUnsupported(after, playedMove, side)) reasons.push({ code: 'unsupported', square: playedMove.to });
    if (bestLine.pieces > 0 && bestLine.pieces > playedLine.pieces) {
      reasons.push({ code: 'best-wins-material', pieces: bestLine.pieces });
    }
  } else {
    if (isBest) reasons.push({ code: 'best-move' });
    if (playedLine.pieces > 0) reasons.push({ code: 'wins-material', pieces: playedLine.pieces });
    // Prises adverses évitées : les autres coups qui laissaient une prise gagnante à l'adversaire.
    let traps = 0;
    let worst = 0;
    for (const alt of legal) {
      if (sameMove(alt, playedMove)) continue;
      const altPos = applyMove(pos, alt);
      const replies = generateMoves(altPos);
      if (!replies.length || !replies[0].captures.length) continue;
      const altScore = clipScore(searcher.scoreMove(pos, alt, Math.min(depth, 4)));
      if (altScore > scorePlayed - INSTINCTIVE_LOSS) continue;
      const altLine = lineMaterial(pos, [alt, ...searcher.principalVariation(altPos, 12)], side);
      if (altLine.pieces >= 0 || altLine.pieces >= playedLine.pieces) continue;
      traps++;
      worst = Math.max(worst, playedLine.pieces - altLine.pieces);
    }
    if (traps > 0) reasons.push({ code: 'avoided-capture', traps, pieces: worst });
  }

  return {
    ...base,
    best: moveToString(bestMove, legal),
    bestPath: [...bestMove.path],
    scoreBest,
    scorePlayed,
    loss,
    verdict,
    depth,
    reply: playedLine.notation.slice(1, 5),
    bestLine: bestLine.notation.slice(0, 5),
    materialPlayed: playedLine.pieces,
    materialBest: bestLine.pieces,
    reasons,
  };
}

/** Analyse toute une partie (coups en notation complète, comme dans les sauvegardes). */
export function analyzeGame(startFen: string, moves: readonly string[], options: AnalyzeOptions = {}): GameAnalysis {
  const sides = options.sides ?? [WHITE, BLACK];
  let pos = parseFEN(startFen);
  const offset = pos.turn === BLACK ? 1 : 0;
  const positions: { pos: Position; move: Move; ply: number }[] = [];
  for (let ply = 0; ply < moves.length; ply++) {
    const move = parseMove(pos, moves[ply]);
    if (!move) throw new Error(`Coup illisible ou illégal : ${moves[ply]}`);
    if (sides.includes(pos.turn)) positions.push({ pos, move, ply });
    pos = applyMove(pos, move);
  }

  const out: MoveAnalysis[] = [];
  positions.forEach((p, i) => {
    const a = analyzeMove(p.pos, p.move, options);
    out.push({ ply: p.ply, moveNumber: Math.floor((p.ply + offset) / 2) + 1, ...a });
    options.onProgress?.(i + 1, positions.length);
  });
  return { version: 1, rules: ANALYSIS_RULES, sides, moves: out, summary: summarize(out) };
}

/** La prise était obligatoire dans la position (tous les coups possibles sont des prises). */
export function isMandatoryCapture(m: Pick<MoveAnalysis, 'fenBefore'>): boolean {
  try {
    const legal = generateMoves(parseFEN(m.fenBefore));
    return legal.length > 0 && legal[0].captures.length > 0;
  } catch {
    return false;
  }
}

const isGood = (m: MoveAnalysis) => m.verdict === 'best' || m.verdict === 'good';

/**
 * Le coup compte-t-il pour le score de coups justes ? Non pour un coup forcé, ni pour une prise
 * obligatoire bien jouée (prendre quand c'est obligatoire n'est pas un mérite). Une erreur dans le
 * choix d'une prise compte, elle, comme une erreur.
 */
export function countsForAccuracy(m: MoveAnalysis): boolean {
  if (m.verdict === 'forced') return false;
  return !(isMandatoryCapture(m) && isGood(m));
}

export function summarize(moves: readonly MoveAnalysis[]): AnalysisSummary {
  const forced = moves.filter((m) => m.verdict === 'forced').length;
  const counted = moves.filter(countsForAccuracy);
  const good = counted.filter(isGood).length;
  const inaccuracies = moves.filter((m) => m.verdict === 'inaccuracy').length;
  const instinctive = moves.filter((m) => m.verdict === 'instinctive').length;
  const analyzed = counted.length;
  return {
    analyzed,
    forced,
    captures: moves.length - forced - analyzed,
    good,
    inaccuracies,
    instinctive,
    accuracy: analyzed ? Math.round((100 * good) / analyzed) : 0,
  };
}

/** « Bien joué » : coups justes ou corrects qui ont évité une prise adverse ou gagné du matériel (les plus marquants d'abord). */
export function wellPlayed(analysis: GameAnalysis, limit = 5): MoveAnalysis[] {
  const weight = (m: MoveAnalysis) =>
    m.reasons.reduce((w, r) => (r.code === 'avoided-capture' || r.code === 'wins-material' ? w + r.pieces : w), 0);
  return analysis.moves
    .filter((m) => m.verdict !== 'forced' && m.loss < OK_LOSS && weight(m) > 0)
    .sort((a, b) => weight(b) - weight(a) || a.ply - b.ply)
    .slice(0, limit);
}

/** « À revoir » : les coups instinctifs, du plus coûteux au moins coûteux. */
export function toReview(analysis: GameAnalysis): MoveAnalysis[] {
  return analysis.moves.filter((m) => m.verdict === 'instinctive').sort((a, b) => b.loss - a.loss || a.ply - b.ply);
}

/**
 * Analyse enregistrée avec d'anciennes règles (seuil « juste » à 30) : on rejuge chaque coup
 * à partir de sa perte, déjà calculée, et on refait le bilan. Pas besoin de relancer le moteur.
 */
export function upgradeAnalysis(a: GameAnalysis): GameAnalysis {
  if (a.rules === ANALYSIS_RULES) return a;
  const moves = a.moves.map((m) => {
    if (m.verdict === 'forced') return m;
    const verdict: Verdict = m.verdict === 'best' && m.loss < GOOD_LOSS ? 'best' : verdictFor(m.loss);
    return verdict === m.verdict ? m : { ...m, verdict };
  });
  return { ...a, rules: ANALYSIS_RULES, moves, summary: summarize(moves) };
}
