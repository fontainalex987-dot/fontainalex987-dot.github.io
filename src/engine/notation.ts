import { generateMoves, sameMove, type Move } from './moves';
import type { Position } from './position';

/**
 * Notation officielle : « 32-28 » pour un coup simple, « 28x17 » pour une prise.
 * Si deux prises différentes ont même départ et même arrivée, on écrit toute la rafle : « 28x19x10 ».
 */
export function moveToString(move: Move, legalMoves?: readonly Move[]): string {
  if (move.captures.length === 0) return `${move.from}-${move.to}`;
  const ambiguous = legalMoves?.some(
    (m) => m.from === move.from && m.to === move.to && !sameMove(m, move),
  );
  return ambiguous ? move.path.join('x') : `${move.from}x${move.to}`;
}

/**
 * Retrouve le coup légal correspondant à un texte (« 32-28 », « 28x17 », « 28x19x10 »).
 * Renvoie null si le coup n'est pas légal ou s'il reste ambigu.
 */
export function parseMove(pos: Position, text: string): Move | null {
  const nums = text
    .trim()
    .split(/\s*[-x×:]\s*/i)
    .filter((s) => s.length > 0)
    .map(Number);
  if (nums.length < 2 || nums.some((n) => !Number.isInteger(n))) return null;
  const from = nums[0];
  const to = nums[nums.length - 1];
  const middle = nums.slice(1, -1);
  const candidates = generateMoves(pos).filter(
    (m) => m.from === from && m.to === to && isSubsequence(middle, m.path.slice(1, -1)),
  );
  return candidates.length === 1 ? candidates[0] : null;
}

function isSubsequence(needle: number[], haystack: number[]): boolean {
  let i = 0;
  for (const x of haystack) if (i < needle.length && x === needle[i]) i++;
  return i === needle.length;
}
