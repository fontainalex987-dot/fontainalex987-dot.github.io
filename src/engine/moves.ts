import { BLACK_FORWARD, NEIGHBOR, NUM_SQUARES, RAYS, WHITE_FORWARD, rowOf } from './board';
import {
  BLACK,
  BLACK_KING,
  BLACK_MAN,
  EMPTY,
  WHITE,
  WHITE_KING,
  WHITE_MAN,
  isKing,
  type Position,
  type Side,
} from './position';
import { INTERNATIONAL, type Rules } from './rules';

export interface Move {
  from: number;
  to: number;
  /** Cases visitées, départ et arrivée compris (une case par saut pour une rafle). */
  path: number[];
  /** Cases des pièces prises, dans l'ordre de la rafle. Vide pour un coup simple. */
  captures: number[];
}

export function isCaptureMove(move: Move): boolean {
  return move.captures.length > 0;
}

/** Deux coups sont identiques s'ils ont même départ, même arrivée et prennent les mêmes pièces. */
export function sameMove(a: Move, b: Move): boolean {
  return a.from === b.from && a.to === b.to && captureKey(a) === captureKey(b);
}

function captureKey(m: Move): string {
  return [...m.captures].sort((x, y) => x - y).join(',');
}

/**
 * Tous les coups légaux du camp qui a le trait.
 * Prise obligatoire, et (règles internationales) parmi les prises, prise du plus grand nombre de pièces
 * (pions et dames comptent pareil).
 */
export function generateMoves(pos: Position, rules: Readonly<Rules> = INTERNATIONAL): Move[] {
  const captures = generateCaptures(pos, rules);
  return captures.length > 0 ? captures : generateQuietMoves(pos, rules);
}

export function generateCaptures(pos: Position, rules: Readonly<Rules> = INTERNATIONAL): Move[] {
  const board = pos.board.slice();
  let best = 0;
  let result: Move[] = [];
  let seen = new Set<string>();
  for (let sq = 1; sq <= NUM_SQUARES; sq++) {
    const p = board[sq];
    if (p === EMPTY || Math.sign(p) !== pos.turn) continue;
    for (const m of capturesFrom(board, sq, pos.turn, rules)) {
      const n = m.captures.length;
      if (rules.majorityCapture && n < best) continue;
      if (rules.majorityCapture && n > best) {
        best = n;
        result = [];
        seen = new Set();
      }
      // Une même rafle peut être trouvée par plusieurs chemins (ordre différent) : on la garde une fois.
      const key = `${m.from}-${m.to}-${captureKey(m)}`;
      if (seen.has(key)) continue;
      seen.add(key);
      result.push(m);
    }
  }
  return result;
}

/** Rangée de promotion : 0 pour les Blancs (en haut), 9 pour les Noirs (en bas). */
const promotionRow = (side: Side) => (side === WHITE ? 0 : 9);

/**
 * Rafles complètes depuis une case.
 * Les pièces prises restent sur le plateau jusqu'à la fin de la rafle :
 * elles bloquent le passage et ne peuvent pas être prises deux fois (règle du coup turc).
 * La case de départ est considérée comme vide pendant la rafle.
 */
function capturesFrom(board: Int8Array, from: number, turn: Side, rules: Readonly<Rules>): Move[] {
  const piece = board[from];
  const out: Move[] = [];
  const path: number[] = [from];
  const captured: number[] = [];
  const isEnemy = (p: number) => p !== EMPTY && Math.sign(p) === -turn;
  const forward: readonly number[] = turn === WHITE ? WHITE_FORWARD : BLACK_FORWARD;

  board[from] = EMPTY;

  // `king` : la pièce se comporte en dame à ce stade (dame au départ, ou promue pendant la rafle si les règles le permettent).
  const search = (sq: number, king: boolean) => {
    let extended = false;
    for (let d = 0; d < 4; d++) {
      if (king && rules.flyingKings) {
        const ray = RAYS[sq][d];
        let i = 0;
        while (i < ray.length && board[ray[i]] === EMPTY) i++;
        if (i >= ray.length) continue;
        const target = ray[i];
        if (!isEnemy(board[target]) || captured.includes(target)) continue;
        for (let j = i + 1; j < ray.length && board[ray[j]] === EMPTY; j++) {
          captured.push(target);
          path.push(ray[j]);
          search(ray[j], true);
          path.pop();
          captured.pop();
          extended = true;
        }
      } else {
        // Pion, ou dame « courte » : on saute une pièce collée, vers la case vide juste derrière.
        if (!king && !rules.menCaptureBackward && !forward.includes(d)) continue;
        const over = NEIGHBOR[sq][d];
        if (!over || !isEnemy(board[over]) || captured.includes(over)) continue;
        const land = NEIGHBOR[over][d];
        if (!land || board[land] !== EMPTY) continue;
        captured.push(over);
        path.push(land);
        search(land, king || (rules.promoteDuringCapture && rowOf(land) === promotionRow(turn)));
        path.pop();
        captured.pop();
        extended = true;
      }
    }
    if (!extended && captured.length > 0) {
      out.push({ from, to: sq, path: [...path], captures: [...captured] });
    }
  };

  search(from, isKing(piece));
  board[from] = piece;
  return out;
}

export function generateQuietMoves(pos: Position, rules: Readonly<Rules> = INTERNATIONAL): Move[] {
  const { board, turn } = pos;
  const moves: Move[] = [];
  const forward = turn === WHITE ? WHITE_FORWARD : BLACK_FORWARD;
  for (let sq = 1; sq <= NUM_SQUARES; sq++) {
    const p = board[sq];
    if (p === EMPTY || Math.sign(p) !== turn) continue;
    if (isKing(p)) {
      for (let d = 0; d < 4; d++) {
        for (const to of RAYS[sq][d]) {
          if (board[to] !== EMPTY) break;
          moves.push({ from: sq, to, path: [sq, to], captures: [] });
          if (!rules.flyingKings) break; // dame courte : une seule case
        }
      }
    } else {
      for (const d of forward) {
        const to = NEIGHBOR[sq][d];
        if (to && board[to] === EMPTY) moves.push({ from: sq, to, path: [sq, to], captures: [] });
      }
    }
  }
  return moves;
}

/**
 * Joue un coup et renvoie la nouvelle position (la position d'origine n'est pas modifiée).
 * Le coup est supposé légal. Un pion n'est promu que s'il TERMINE son coup sur la dernière rangée
 * (règles internationales) ; avec `promoteDuringCapture`, il est aussi promu s'il y est passé pendant une rafle.
 */
export function applyMove(pos: Position, move: Move, rules: Readonly<Rules> = INTERNATIONAL): Position {
  const board = pos.board.slice();
  let piece = board[move.from];
  board[move.from] = EMPTY;
  for (const sq of move.captures) board[sq] = EMPTY;
  const last = promotionRow(pos.turn);
  const reachedLast = rowOf(move.to) === last || (rules.promoteDuringCapture && move.path.some((sq) => rowOf(sq) === last));
  if (piece === WHITE_MAN && reachedLast && pos.turn === WHITE) piece = WHITE_KING;
  else if (piece === BLACK_MAN && reachedLast && pos.turn === BLACK) piece = BLACK_KING;
  board[move.to] = piece;
  return { board, turn: pos.turn === WHITE ? -1 : 1 };
}

/** Nombre de positions atteintes après `depth` demi-coups (sert à valider le générateur). */
export function perft(pos: Position, depth: number, rules: Readonly<Rules> = INTERNATIONAL): number {
  if (depth === 0) return 1;
  const moves = generateMoves(pos, rules);
  if (depth === 1) return moves.length;
  let total = 0;
  for (const m of moves) total += perft(applyMove(pos, m, rules), depth - 1, rules);
  return total;
}
