import { NUM_SQUARES } from './board';
import { INTERNATIONAL, type Rules } from './rules';

/** Camp : 1 = Blancs (joueur du bas, cases 31-50 au départ), -1 = Noirs. */
export type Side = 1 | -1;
export const WHITE: Side = 1;
export const BLACK: Side = -1;

/** Contenu d'une case. Le signe donne le camp, la valeur absolue 2 = dame. */
export const EMPTY = 0;
export const WHITE_MAN = 1;
export const WHITE_KING = 2;
export const BLACK_MAN = -1;
export const BLACK_KING = -2;

export interface Position {
  /** Index 1..50 (l'index 0 est inutilisé). */
  board: Int8Array;
  /** Camp qui a le trait. */
  turn: Side;
}

export function emptyBoard(): Int8Array {
  return new Int8Array(NUM_SQUARES + 1);
}

export function initialPosition(rules: Readonly<Rules> = INTERNATIONAL): Position {
  const board = emptyBoard();
  for (let sq = 1; sq <= 20; sq++) board[sq] = BLACK_MAN;
  for (let sq = 31; sq <= 50; sq++) board[sq] = WHITE_MAN;
  return { board, turn: rules.firstSide };
}

export function clonePosition(pos: Position): Position {
  return { board: pos.board.slice(), turn: pos.turn };
}

export function isKing(piece: number): boolean {
  return piece === WHITE_KING || piece === BLACK_KING;
}

export function sideOf(piece: number): Side | 0 {
  return piece > 0 ? WHITE : piece < 0 ? BLACK : 0;
}

/** Clé unique d'une position (plateau + trait), utilisée pour la répétition. */
export function positionKey(pos: Position): string {
  let key = pos.turn === WHITE ? 'W' : 'B';
  for (let sq = 1; sq <= NUM_SQUARES; sq++) key += String.fromCharCode(67 + pos.board[sq]);
  return key;
}

export interface Material {
  men: number;
  kings: number;
}

export function countMaterial(pos: Position, side: Side): Material {
  let men = 0;
  let kings = 0;
  for (let sq = 1; sq <= NUM_SQUARES; sq++) {
    const p = pos.board[sq];
    if (p === side) men++;
    else if (p === 2 * side) kings++;
  }
  return { men, kings };
}

/**
 * Lecture d'une position au format FEN des dames (PDN), par exemple :
 *   "W:W31-50:B1-20"  ou  "B:WK10,20:BK1,5"
 * Le premier champ est le trait (W/B), puis la liste des pièces blanches et noires.
 * « K » devant un numéro = dame. Les plages « 31-35 » sont acceptées.
 */
export function parseFEN(fen: string): Position {
  const text = fen.trim().replace(/\.$/, '');
  const parts = text.split(':');
  const turnChar = parts[0]?.trim().toUpperCase();
  if (turnChar !== 'W' && turnChar !== 'B') {
    throw new Error(`FEN invalide (trait) : ${fen}`);
  }
  const board = emptyBoard();
  for (const rawPart of parts.slice(1)) {
    const part = rawPart.trim();
    if (!part) continue;
    const color = part[0].toUpperCase();
    if (color !== 'W' && color !== 'B') throw new Error(`FEN invalide (couleur) : ${fen}`);
    const side: Side = color === 'W' ? WHITE : BLACK;
    const list = part.slice(1).trim();
    if (!list) continue;
    for (const rawItem of list.split(',')) {
      let item = rawItem.trim();
      if (!item) continue;
      let king = false;
      if (item[0].toUpperCase() === 'K') {
        king = true;
        item = item.slice(1);
      }
      const range = item.split('-').map((s) => Number(s.trim()));
      const [a, b = a] = range;
      if (range.length > 2 || !isValidSquare(a) || !isValidSquare(b) || b < a) {
        throw new Error(`FEN invalide (case « ${rawItem} ») : ${fen}`);
      }
      for (let sq = a; sq <= b; sq++) {
        if (board[sq] !== EMPTY) throw new Error(`FEN invalide (case ${sq} en double) : ${fen}`);
        board[sq] = (king ? 2 : 1) * side;
      }
    }
  }
  return { board, turn: turnChar === 'W' ? WHITE : BLACK };
}

export function toFEN(pos: Position): string {
  const list = (side: Side) => {
    const items: string[] = [];
    for (let sq = 1; sq <= NUM_SQUARES; sq++) {
      const p = pos.board[sq];
      if (p === side) items.push(String(sq));
      else if (p === 2 * side) items.push(`K${sq}`);
    }
    return items.join(',');
  };
  return `${pos.turn === WHITE ? 'W' : 'B'}:W${list(WHITE)}:B${list(BLACK)}`;
}

function isValidSquare(n: number): boolean {
  return Number.isInteger(n) && n >= 1 && n <= NUM_SQUARES;
}
