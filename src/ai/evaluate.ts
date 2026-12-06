import {
  BLACK_KING,
  BLACK_MAN,
  NEIGHBOR,
  NUM_SQUARES,
  WHITE,
  WHITE_KING,
  WHITE_MAN,
  squareToCoord,
  type Position,
} from '../engine';

/**
 * Évaluation statique d'une position, en centièmes de pion, du point de vue du camp qui a le trait
 * (positif = bon pour lui). Volontairement simple et symétrique :
 * - matériel : pion 100, dame 320 ;
 * - avancée des pions (un pion proche de la promotion vaut plus) ;
 * - occupation du centre ;
 * - pions soutenus par un pion ami placé derrière (structure compacte) ;
 * - garde de la dernière rangée tant qu'il reste beaucoup de pièces ;
 * - léger malus pour les pions sur les bords.
 */
export const MAN_VALUE = 100;
export const KING_VALUE = 320;

const ADVANCE_BONUS = [0, 2, 4, 6, 9, 12, 16, 22, 30, 0]; // index = rangées avancées (0..9)
const CENTER_BONUS = 5;
const SUPPORT_BONUS = 4;
const BACK_RANK_BONUS = 6;
const EDGE_MALUS = 4;

// Tables précalculées pour les Blancs ; les Noirs utilisent la case miroir (51 - case).
const WHITE_MAN_TABLE = new Int16Array(NUM_SQUARES + 1);
for (let sq = 1; sq <= NUM_SQUARES; sq++) {
  const { r, c } = squareToCoord(sq);
  let v = ADVANCE_BONUS[9 - r];
  if (r >= 3 && r <= 6 && c >= 3 && c <= 6) v += CENTER_BONUS;
  if (c === 0 || c === 9) v -= EDGE_MALUS;
  WHITE_MAN_TABLE[sq] = v;
}

// Cases « derrière » un pion (d'où vient le soutien) : bas-gauche et bas-droite pour les Blancs.
const BEHIND_WHITE = [2, 3];
const BEHIND_BLACK = [0, 1];

/** Évaluation du point de vue des Blancs. */
export function evaluateWhite(pos: Position): number {
  const b = pos.board;
  let score = 0;
  let pieces = 0;
  for (let sq = 1; sq <= NUM_SQUARES; sq++) if (b[sq] !== 0) pieces++;
  const opening = pieces >= 24;

  for (let sq = 1; sq <= NUM_SQUARES; sq++) {
    const p = b[sq];
    if (p === 0) continue;
    if (p === WHITE_MAN) {
      score += MAN_VALUE + WHITE_MAN_TABLE[sq];
      for (const d of BEHIND_WHITE) {
        const n = NEIGHBOR[sq][d];
        if (n && b[n] > 0) score += SUPPORT_BONUS;
      }
      if (opening && sq >= 47 && sq <= 49) score += BACK_RANK_BONUS;
    } else if (p === BLACK_MAN) {
      score -= MAN_VALUE + WHITE_MAN_TABLE[51 - sq];
      for (const d of BEHIND_BLACK) {
        const n = NEIGHBOR[sq][d];
        if (n && b[n] < 0) score -= SUPPORT_BONUS;
      }
      if (opening && sq >= 2 && sq <= 4) score -= BACK_RANK_BONUS;
    } else if (p === WHITE_KING) {
      score += KING_VALUE;
    } else if (p === BLACK_KING) {
      score -= KING_VALUE;
    }
  }
  return score;
}

export function evaluate(pos: Position): number {
  const s = evaluateWhite(pos);
  return pos.turn === WHITE ? s : -s;
}

/** Bilan matériel simple (pions 100, dames 320) du point de vue des Blancs. */
export function materialWhite(pos: Position): number {
  let s = 0;
  for (let sq = 1; sq <= NUM_SQUARES; sq++) {
    const p = pos.board[sq];
    if (p === WHITE_MAN) s += MAN_VALUE;
    else if (p === BLACK_MAN) s -= MAN_VALUE;
    else if (p === WHITE_KING) s += KING_VALUE;
    else if (p === BLACK_KING) s -= KING_VALUE;
  }
  return s;
}
