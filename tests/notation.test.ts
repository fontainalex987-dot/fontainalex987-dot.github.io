import { describe, expect, it } from 'vitest';
import {
  BLACK,
  BLACK_KING,
  WHITE_MAN,
  initialPosition,
  moveToString,
  parseFEN,
  parseMove,
  toFEN,
  type Move,
} from '../src/engine';

describe('FEN', () => {
  it('écrit la position de départ', () => {
    const white = Array.from({ length: 20 }, (_, i) => i + 31).join(',');
    const black = Array.from({ length: 20 }, (_, i) => i + 1).join(',');
    expect(toFEN(initialPosition())).toBe(`W:W${white}:B${black}`);
  });

  it('lit les plages de cases', () => {
    expect(toFEN(parseFEN('W:W31-50:B1-20'))).toBe(toFEN(initialPosition()));
  });

  it('lit les dames et le trait', () => {
    const pos = parseFEN('B:W10,20:BK1');
    expect(pos.turn).toBe(BLACK);
    expect(pos.board[10]).toBe(WHITE_MAN);
    expect(pos.board[1]).toBe(BLACK_KING);
    expect(toFEN(pos)).toBe('B:W10,20:BK1');
  });

  it('aller-retour sans perte', () => {
    const fen = 'W:WK3,28,33,K49:B7,K12,24';
    expect(toFEN(parseFEN(fen))).toBe(fen);
  });

  it('refuse les FEN invalides', () => {
    expect(() => parseFEN('X:W1:B2')).toThrow();
    expect(() => parseFEN('W:W51:B2')).toThrow();
    expect(() => parseFEN('W:W1:B1')).toThrow();
  });
});

describe('notation des coups', () => {
  it('écrit coups simples et prises', () => {
    expect(moveToString({ from: 32, to: 28, path: [32, 28], captures: [] })).toBe('32-28');
    expect(moveToString({ from: 28, to: 17, path: [28, 17], captures: [22] })).toBe('28x17');
  });

  it('écrit toute la rafle quand deux prises ont même départ et même arrivée', () => {
    const a: Move = { from: 23, to: 3, path: [23, 12, 3], captures: [18, 8] };
    const b: Move = { from: 23, to: 3, path: [23, 14, 3], captures: [19, 9] };
    expect(moveToString(a, [a, b])).toBe('23x12x3');
    expect(moveToString(b, [a, b])).toBe('23x14x3');
    expect(moveToString(a, [a])).toBe('23x3');
  });

  it('lit un coup légal et refuse un coup illégal', () => {
    const pos = initialPosition();
    expect(parseMove(pos, '32-28')).toMatchObject({ from: 32, to: 28 });
    expect(parseMove(pos, ' 32 - 27 ')).toMatchObject({ from: 32, to: 27 });
    expect(parseMove(pos, '32-23')).toBeNull();
    expect(parseMove(pos, '17-21')).toBeNull();
    expect(parseMove(pos, 'n’importe quoi')).toBeNull();
  });

  it('lit une rafle courte ou complète', () => {
    const pos = parseFEN('W:W32,35:B27,17,30');
    expect(parseMove(pos, '32x12')?.captures.length).toBe(2);
    expect(parseMove(pos, '32x21x12')?.captures.length).toBe(2);
    expect(parseMove(pos, '35x24')).toBeNull(); // pas majoritaire
  });
});
