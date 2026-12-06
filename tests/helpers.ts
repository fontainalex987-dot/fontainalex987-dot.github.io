import { generateMoves, moveToString, parseFEN, type Move } from '../src/engine';

/** Coups légaux d'une position FEN, en notation courte, triés. */
export function legal(fen: string): string[] {
  return notations(generateMoves(parseFEN(fen)));
}

export function notations(moves: Move[]): string[] {
  return moves.map((m) => moveToString(m, moves)).sort();
}

export function sorted(ns: number[]): number[] {
  return [...ns].sort((a, b) => a - b);
}
