import { NUM_SQUARES, applyMove, generateMoves, type Move, type Position } from '../engine';
import { evaluate as defaultEvaluate } from './evaluate';

/** Score d'une victoire (diminué du nombre de demi-coups pour préférer la plus rapide). */
export const WIN_SCORE = 1_000_000;
const WIN_THRESHOLD = WIN_SCORE - 10_000;
const INF = 2 * WIN_SCORE;
const MAX_PLY = 96;

export interface SearchOptions {
  /** Profondeur maximale (en demi-coups) de l'approfondissement itératif. */
  maxDepth: number;
  /** Temps maximal en millisecondes (la dernière profondeur complète est gardée). */
  timeMs?: number;
  /** Fonction d'évaluation (par défaut : evaluate). */
  evaluate?: (pos: Position) => number;
}

export interface ScoredMove {
  move: Move;
  score: number;
}

export interface SearchResult {
  move: Move | null;
  /** Score du point de vue du camp qui a le trait. */
  score: number;
  /** Dernière profondeur entièrement terminée. */
  depth: number;
  nodes: number;
  /** Variante principale attendue. */
  pv: Move[];
}

const Bound = { Exact: 0, Lower: 1, Upper: 2 } as const;
type Bound = (typeof Bound)[keyof typeof Bound];

interface TTEntry {
  depth: number;
  score: number;
  bound: Bound;
  best: string | null;
}

/** Identifiant stable d'un coup (pour la table de transposition et les coups « killer »). */
export function moveId(m: Move): string {
  return m.path.join(m.captures.length ? 'x' : '-');
}

// ---------- Hachage de Zobrist ----------
function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return (t ^ (t >>> 14)) >>> 0;
  };
}
const rnd = mulberry32(0xda3e5);
const Z1: number[][] = [];
const Z2: number[][] = [];
for (let sq = 0; sq <= NUM_SQUARES; sq++) {
  Z1.push([rnd(), rnd(), rnd(), rnd(), rnd()]);
  Z2.push([rnd(), rnd(), rnd(), rnd(), rnd()]);
}
const Z_TURN1 = rnd();
const Z_TURN2 = rnd();

export function hashPosition(pos: Position): number {
  let h1 = pos.turn === 1 ? Z_TURN1 : 0;
  let h2 = pos.turn === 1 ? Z_TURN2 : 0;
  const b = pos.board;
  for (let sq = 1; sq <= NUM_SQUARES; sq++) {
    const p = b[sq];
    if (p !== 0) {
      h1 ^= Z1[sq][p + 2];
      h2 ^= Z2[sq][p + 2];
    }
  }
  // 52 bits : entier exact en JavaScript.
  return (h1 >>> 0) * 1048576 + (h2 >>> 12);
}

/** Moteur de recherche alpha-bêta (négamax) avec approfondissement itératif. */
export class Searcher {
  nodes = 0;
  private readonly evaluate: (pos: Position) => number;
  private readonly tt = new Map<number, TTEntry>();
  private readonly killers: (string | null)[][] = Array.from({ length: MAX_PLY + 1 }, () => [null, null]);
  private readonly history = new Map<string, number>();
  private deadline = Infinity;
  private stopped = false;

  private readonly useTT: boolean;

  /** L’option useTT: false désactive la table de transposition (utile pour vérifier la recherche). */
  constructor(evaluate: (pos: Position) => number = defaultEvaluate, options: { useTT?: boolean } = {}) {
    this.evaluate = evaluate;
    this.useTT = options.useTT ?? true;
  }

  /** Recherche le meilleur coup. */
  search(pos: Position, options: SearchOptions): SearchResult {
    const start = now();
    this.deadline = options.timeMs !== undefined ? start + options.timeMs : Infinity;
    this.stopped = false;
    this.nodes = 0;

    const moves = generateMoves(pos);
    if (moves.length === 0) return { move: null, score: -WIN_SCORE, depth: 0, nodes: 0, pv: [] };
    if (moves.length === 1) {
      const score = this.quickScore(pos, moves[0], Math.min(options.maxDepth, 4));
      return { move: moves[0], score, depth: 0, nodes: this.nodes, pv: [moves[0]] };
    }

    let best: ScoredMove = { move: moves[0], score: -INF };
    let completed = 0;
    for (let depth = 1; depth <= options.maxDepth; depth++) {
      const result = this.searchRoot(pos, moves, depth);
      if (this.stopped) break;
      best = result;
      completed = depth;
      // On place le meilleur coup en tête pour l'itération suivante.
      moves.sort((a, b) => (a === best.move ? -1 : b === best.move ? 1 : 0));
      if (Math.abs(best.score) >= WIN_THRESHOLD) break; // gain ou perte forcés trouvés
    }
    return {
      move: best.move,
      score: best.score,
      depth: completed,
      nodes: this.nodes,
      pv: this.principalVariation(pos, completed + 12),
    };
  }

  /**
   * Score exact de chaque coup à la racine (sert aux niveaux avec « bruit »).
   * Approfondissement progressif : si `timeMs` est écoulé en cours de route, on garde les scores
   * du dernier niveau de profondeur terminé (jamais un résultat à moitié calculé).
   */
  scoreAllMoves(pos: Position, depth: number, timeMs?: number): ScoredMove[] {
    this.deadline = timeMs !== undefined ? now() + timeMs : Infinity;
    this.stopped = false;
    this.nodes = 0;
    const moves = generateMoves(pos);
    let done: ScoredMove[] = moves.map((move) => ({ move, score: 0 }));
    for (let d = 1; d <= depth; d++) {
      const out: ScoredMove[] = [];
      for (const move of moves) {
        const score = -this.negamax(applyMove(pos, move), d - 1, -INF, INF, 1);
        if (this.stopped) break;
        out.push({ move, score });
      }
      if (this.stopped) break;
      done = out;
    }
    return done.sort((a, b) => b.score - a.score);
  }

  /** Score d’N coup précis (du point de vue du camp qui le joue), à la profondeur donnée. */
  scoreMove(pos: Position, move: Move, depth: number): number {
    this.deadline = Infinity;
    this.stopped = false;
    return this.quickScore(pos, move, depth);
  }

  private quickScore(pos: Position, move: Move, depth: number): number {
    return -this.negamax(applyMove(pos, move), depth - 1, -INF, INF, 1);
  }

  private searchRoot(pos: Position, moves: Move[], depth: number): ScoredMove {
    let alpha = -INF;
    const beta = INF;
    let best: ScoredMove = { move: moves[0], score: -INF };
    for (const move of moves) {
      const score = -this.negamax(applyMove(pos, move), depth - 1, -beta, -alpha, 1);
      if (this.stopped) return best;
      if (score > best.score) {
        best = { move, score };
        if (score > alpha) alpha = score;
      }
    }
    this.tt.set(hashPosition(pos), { depth, score: best.score, bound: Bound.Exact, best: moveId(best.move) });
    return best;
  }

  private negamax(pos: Position, depth: number, alpha: number, beta: number, ply: number): number {
    this.nodes++;
    if ((this.nodes & 1023) === 0 && now() > this.deadline) this.stopped = true;
    if (this.stopped) return 0;

    const moves = generateMoves(pos);
    if (moves.length === 0) return -(WIN_SCORE - ply);
    const capturing = moves[0].captures.length > 0;

    // Feuille : on évalue seulement une position calme. S'il y a une prise, elle est obligatoire,
    // donc on continue à chercher (recherche de quiescence) jusqu'à la fin des échanges.
    if ((depth <= 0 && !capturing) || ply >= MAX_PLY) return this.evaluate(pos);

    const key = hashPosition(pos);
    const entry = this.useTT ? this.tt.get(key) : undefined;
    let ttBest: string | null = null;
    if (entry) {
      ttBest = entry.best;
      if (entry.depth >= depth && depth > 0) {
        const s = fromTT(entry.score, ply);
        if (entry.bound === Bound.Exact) return s;
        if (entry.bound === Bound.Lower && s >= beta) return s;
        if (entry.bound === Bound.Upper && s <= alpha) return s;
      }
    }

    // Un seul coup possible : on ne consomme pas de profondeur (coup forcé).
    const nextDepth = moves.length === 1 ? depth : depth - 1;
    this.orderMoves(moves, ttBest, ply);

    const alphaStart = alpha;
    let bestScore = -INF;
    let bestId: string | null = null;
    for (const move of moves) {
      const score = -this.negamax(applyMove(pos, move), nextDepth, -beta, -alpha, ply + 1);
      if (this.stopped) return 0;
      if (score > bestScore) {
        bestScore = score;
        bestId = moveId(move);
      }
      if (score > alpha) alpha = score;
      if (alpha >= beta) {
        if (!move.captures.length && bestId) {
          const k = this.killers[ply];
          if (k[0] !== bestId) {
            k[1] = k[0];
            k[0] = bestId;
          }
          this.history.set(bestId, (this.history.get(bestId) ?? 0) + depth * depth);
        }
        break;
      }
    }

    // Les nœuds de quiescence (profondeur ≤ 0) sont aussi notés, sans écraser une entrée plus
    // profonde : ils ne servent qu'à ordonner les coups et à reconstituer la variante principale.
    if (this.useTT && (depth > 0 || !entry)) {
      const bound = bestScore <= alphaStart ? Bound.Upper : bestScore >= beta ? Bound.Lower : Bound.Exact;
      if (this.tt.size > 2_000_000) this.tt.clear();
      this.tt.set(key, { depth: Math.max(depth, 0), score: toTT(bestScore, ply), bound, best: bestId });
    }
    return bestScore;
  }

  private orderMoves(moves: Move[], ttBest: string | null, ply: number) {
    if (moves.length < 2) return;
    const [k0, k1] = this.killers[ply] ?? [null, null];
    const scored = moves.map((m) => {
      const id = moveId(m);
      let s = this.history.get(id) ?? 0;
      if (id === ttBest) s += 1e9;
      else if (id === k0) s += 1e8;
      else if (id === k1) s += 1e7;
      return { m, s };
    });
    scored.sort((a, b) => b.s - a.s);
    for (let i = 0; i < moves.length; i++) moves[i] = scored[i].m;
  }

  /** Variante principale enregistrée dans la table de transposition à partir de cette position. */
  principalVariation(pos: Position, maxLen: number): Move[] {
    const pv: Move[] = [];
    let current = pos;
    const seen = new Set<number>();
    for (let i = 0; i < Math.max(maxLen, 1); i++) {
      const key = hashPosition(current);
      if (seen.has(key)) break;
      seen.add(key);
      const entry = this.tt.get(key);
      if (!entry?.best) break;
      const move = generateMoves(current).find((m) => moveId(m) === entry.best);
      if (!move) break;
      pv.push(move);
      current = applyMove(current, move);
    }
    return pv;
  }
}

function toTT(score: number, ply: number): number {
  if (score >= WIN_THRESHOLD) return score + ply;
  if (score <= -WIN_THRESHOLD) return score - ply;
  return score;
}

function fromTT(score: number, ply: number): number {
  if (score >= WIN_THRESHOLD) return score - ply;
  if (score <= -WIN_THRESHOLD) return score + ply;
  return score;
}

function now(): number {
  return typeof performance !== 'undefined' ? performance.now() : Date.now();
}

/** Raccourci : recherche avec un moteur neuf. */
export function search(pos: Position, options: SearchOptions): SearchResult {
  return new Searcher(options.evaluate).search(pos, options);
}
