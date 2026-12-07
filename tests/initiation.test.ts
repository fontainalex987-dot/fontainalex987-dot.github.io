import { describe, expect, it } from 'vitest';
import { applyMove, coordToSquare, generateMoves, parseFEN } from '../src/engine';

const sq = (r: number, c: number) => coordToSquare(r, c);

describe('initiation : les trois mini-leçons se jouent avec le moteur', () => {
  it('leçon 1 : après ton coup, le pion noir se colle à toi et tu dois prendre', () => {
    const start = parseFEN('W:W32:B18');
    const moves = generateMoves(start);
    expect(moves.map((m) => m.to).sort()).toEqual([27, 28]);
    for (const white of moves) {
      const after = applyMove(start, white);
      const col = white.to === 27 ? 2 : 4;
      const target = sq(4, col + 1);
      const reply = generateMoves(after).find((m) => m.to === target);
      expect(reply, `réponse noire après ${white.to}`).toBeDefined();
      const forced = generateMoves(applyMove(after, reply!));
      expect(forced).toHaveLength(1);
      expect(forced[0].captures).toHaveLength(1); // prise obligatoire
    }
  });

  it('leçon 2 : une seule rafle de deux pions, de la case 41 à la case 23', () => {
    const moves = generateMoves(parseFEN('W:W41:B37,28,9,5'));
    expect(moves).toHaveLength(1);
    expect(moves[0].path).toEqual([41, 32, 23]);
    expect(moves[0].captures).toHaveLength(2);
  });

  it('leçon 3 : la case 28 se fait prendre, la case 29 est sûre (essai-erreur sans pénalité)', () => {
    const start = parseFEN('W:W33:B22,10,1');
    const unsafe = applyMove(start, generateMoves(start).find((m) => m.to === 28)!);
    const answer = generateMoves(unsafe);
    expect(answer).toHaveLength(1);
    expect(answer[0].captures).toEqual([28]);

    const safe = applyMove(start, generateMoves(start).find((m) => m.to === 29)!);
    const replies = generateMoves(safe);
    expect(replies.every((m) => m.captures.length === 0)).toBe(true);
    expect(replies.some((m) => m.to === 27)).toBe(true);
  });
});
