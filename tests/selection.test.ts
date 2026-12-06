import { describe, expect, it } from 'vitest';
import { generateMoves, initialPosition, parseFEN, type Move, type Position } from '../src/engine';
import {
  MSG_AMBIGUOUS,
  MSG_MUST_CAPTURE,
  MSG_STUCK,
  clickSquare,
  pendingCaptures,
  targetSquares,
  type ClickResult,
  type Selection,
} from '../src/ui/selection';

/** Enchaîne des clics et renvoie le dernier résultat. */
function clicks(pos: Position, squares: number[], legal: Move[] = generateMoves(pos)): ClickResult {
  let sel: Selection | null = null;
  let result: ClickResult = { kind: 'select', selection: null };
  for (const sq of squares) {
    result = clickSquare(pos, legal, sel, sq);
    if (result.kind === 'play') return result;
    sel = result.selection;
  }
  return result;
}

function played(result: ClickResult): string {
  if (result.kind !== 'play') throw new Error('aucun coup joué');
  return result.move.path.join(result.move.captures.length ? 'x' : '-');
}

describe('sélection au clic', () => {
  it('sélectionne une pièce puis joue sur une case d’arrivée', () => {
    const pos = initialPosition();
    const legal = generateMoves(pos);
    const first = clickSquare(pos, legal, null, 32);
    expect(first).toEqual({ kind: 'select', selection: { from: 32, path: [32] } });
    expect([...targetSquares(legal, { from: 32, path: [32] })].sort()).toEqual([27, 28]);
    expect(played(clicks(pos, [32, 28]))).toBe('32-28');
  });

  it('change de pièce en cliquant une autre pièce jouable', () => {
    const result = clicks(initialPosition(), [32, 33]);
    expect(result).toEqual({ kind: 'select', selection: { from: 33, path: [33] } });
  });

  it('désélectionne en cliquant une case sans coup', () => {
    expect(clicks(initialPosition(), [32, 23])).toEqual({ kind: 'select', selection: null });
  });

  it('explique pourquoi une pièce bloquée ne se sélectionne pas', () => {
    expect(clicks(initialPosition(), [46])).toMatchObject({ selection: null, message: MSG_STUCK });
  });

  it('rappelle la prise obligatoire', () => {
    const pos = parseFEN('W:W28,45:B33');
    expect(clicks(pos, [45])).toMatchObject({ selection: null, message: MSG_MUST_CAPTURE });
    expect(played(clicks(pos, [28, 39]))).toBe('28x39');
  });

  it('joue une rafle en cliquant directement l’arrivée', () => {
    const pos = parseFEN('W:W32,35:B27,17,30');
    expect(played(clicks(pos, [32, 12]))).toBe('32x21x12');
  });

  it('joue une rafle case par case', () => {
    const pos = parseFEN('W:W32,35:B27,17,30');
    expect(clicks(pos, [32, 21])).toMatchObject({ selection: { path: [32, 21] } });
    expect(played(clicks(pos, [32, 21, 12]))).toBe('32x21x12');
  });

  it('montre les pièces qui vont être prises', () => {
    const pos = parseFEN('W:W32,35:B27,17,30');
    expect([...pendingCaptures(generateMoves(pos), { from: 32, path: [32] })].sort()).toEqual([17, 27]);
  });

  it('dame : la case intermédiaire puis l’arrivée', () => {
    const pos = parseFEN('W:WK46:B28,24');
    expect([...targetSquares(generateMoves(pos), { from: 46, path: [46] })].sort()).toEqual([19, 30, 35]);
    expect(played(clicks(pos, [46, 19, 35]))).toBe('46x19x35');
  });

  it('rafle qui revient sur sa case de départ', () => {
    const pos = parseFEN('W:W33:B28,27,37,38');
    const result = clicks(pos, [33, 33]);
    expect(result.kind).toBe('play');
    if (result.kind === 'play') expect(result.move.captures).toHaveLength(4);
  });

  it('rafles ambiguës : il faut préciser le chemin', () => {
    const pos = parseFEN('W:W23:B18,8,19,9');
    const a: Move = { from: 23, to: 3, path: [23, 12, 3], captures: [18, 8] };
    const b: Move = { from: 23, to: 3, path: [23, 14, 3], captures: [19, 9] };
    const legal = [a, b];
    expect(clicks(pos, [23, 3], legal)).toMatchObject({
      selection: { from: 23, path: [23] },
      message: MSG_AMBIGUOUS,
    });
    expect(clicks(pos, [23, 3, 14, 3], legal)).toEqual({ kind: 'play', move: b });
    expect(clicks(pos, [23, 12, 3], legal)).toEqual({ kind: 'play', move: a });
  });
});
