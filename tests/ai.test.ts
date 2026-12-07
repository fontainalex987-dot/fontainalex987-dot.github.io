import { describe, expect, it } from 'vitest';
import { chooseMove, pickWithinMargin } from '../src/ai/levels';
import { evaluate, materialWhite } from '../src/ai/evaluate';
import { Searcher, WIN_SCORE, moveId } from '../src/ai/search';
import {
  Game,
  WHITE,
  applyMove,
  emptyBoard,
  generateMoves,
  initialPosition,
  parseFEN,
  type Position,
} from '../src/engine';

/** Générateur pseudo-aléatoire reproductible. */
function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), a | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Positions variées obtenues par des coups au hasard depuis le départ. */
function randomPositions(count: number, plies: number, seed: number): Position[] {
  const rand = seeded(seed);
  const out: Position[] = [];
  while (out.length < count) {
    let pos = initialPosition();
    for (let i = 0; i < plies; i++) {
      const moves = generateMoves(pos);
      if (moves.length === 0) break;
      pos = applyMove(pos, moves[Math.floor(rand() * moves.length)]);
    }
    if (generateMoves(pos).length > 1) out.push(pos);
  }
  return out;
}

/** Position miroir : plateau retourné de 180° et couleurs inversées. */
function mirror(pos: Position): Position {
  const board = emptyBoard();
  for (let sq = 1; sq <= 50; sq++) board[51 - sq] = -pos.board[sq];
  return { board, turn: pos.turn === WHITE ? -1 : 1 };
}

/** Minimax naïf, sans élagage : sert de référence pour vérifier l'alpha-bêta. */
function naive(pos: Position, depth: number, ply: number, evalFn: (p: Position) => number): number {
  const moves = generateMoves(pos);
  if (moves.length === 0) return -(WIN_SCORE - ply);
  if (depth <= 0 && moves[0].captures.length === 0) return evalFn(pos);
  const next = moves.length === 1 ? depth : depth - 1;
  let best = -Infinity;
  for (const m of moves) best = Math.max(best, -naive(applyMove(pos, m), next, ply + 1, evalFn));
  return best;
}

const materialEval = (p: Position) => (p.turn === WHITE ? materialWhite(p) : -materialWhite(p));

describe('évaluation', () => {
  it('vaut 0 au départ', () => {
    expect(evaluate(initialPosition())).toBe(0);
  });

  it('est symétrique (position miroir = même score)', () => {
    for (const pos of randomPositions(40, 30, 7)) {
      expect(evaluate(mirror(pos))).toBe(evaluate(pos));
    }
  });

  it('préfère avoir un pion de plus', () => {
    expect(evaluate(parseFEN('W:W31-50:B1-19'))).toBeGreaterThan(50);
    expect(evaluate(parseFEN('B:W31-50:B1-19'))).toBeLessThan(-50);
  });
});

describe('recherche alpha-bêta', () => {
  it('donne exactement le même score qu’un minimax sans élagage', { timeout: 60_000 }, () => {
    for (const pos of randomPositions(12, 16, 11)) {
      for (const depth of [1, 2, 3]) {
        const searcher = new Searcher(materialEval, { useTT: false });
        const scored = searcher.scoreAllMoves(pos, depth);
        for (const { move, score } of scored) {
          expect(score).toBe(-naive(applyMove(pos, move), depth - 1, 1, materialEval));
        }
        const best = new Searcher(materialEval, { useTT: false }).search(pos, { maxDepth: depth });
        expect(best.score).toBe(naive(pos, depth, 0, materialEval));
      }
    }
  });

  it('trouve une combinaison gagnante (sacrifice d’un pion pour en prendre deux)', () => {
    // 33-28 ! 23x32 forcé, puis 38x27x16 : les Noirs n'ont plus de pièces.
    const pos = parseFEN('W:W33,38,43:B21,23');
    const result = new Searcher().search(pos, { maxDepth: 6 });
    expect(moveId(result.move!)).toBe('33-28');
    expect(result.score).toBeGreaterThan(WIN_SCORE - 100);
    expect(result.pv.map(moveId).slice(0, 3)).toEqual(['33-28', '23x32', '38x27x16']);
  });

  it('ne laisse pas prendre un pion gratuitement', () => {
    // 28-22 ? perd un pion (18x27). 33-29 ou 28-23 (échange) sont corrects.
    const pos = parseFEN('W:W28,33:B18');
    const result = new Searcher().search(pos, { maxDepth: 6 });
    expect(moveId(result.move!)).not.toBe('28-22');
  });

  it('respecte la limite de temps', () => {
    const start = performance.now();
    const result = new Searcher().search(initialPosition(), { maxDepth: 50, timeMs: 150 });
    expect(performance.now() - start).toBeLessThan(1500);
    expect(result.depth).toBeGreaterThanOrEqual(3);
    expect(generateMoves(initialPosition()).some((m) => moveId(m) === moveId(result.move!))).toBe(true);
  });
});

describe('niveaux', () => {
  it('Moyen et Difficile trouvent la combinaison gagnante', () => {
    const pos = parseFEN('W:W33,38,43:B21,23');
    for (let seed = 1; seed <= 5; seed++) {
      expect(moveId(chooseMove(pos, 'moyen', seeded(seed)).move)).toBe('33-28');
    }
    expect(moveId(chooseMove(pos, 'difficile', seeded(1), { timeMs: 1000 }).move)).toBe('33-28');
  });

  it('Moyen ne donne pas de pion gratuitement', () => {
    const pos = parseFEN('W:W28,33:B18');
    for (let seed = 1; seed <= 20; seed++) {
      expect(moveId(chooseMove(pos, 'moyen', seeded(seed)).move)).not.toBe('28-22');
    }
  });

  it('Facile joue toujours un coup légal, et pas toujours le même', () => {
    const pos = initialPosition();
    const legal = generateMoves(pos).map(moveId);
    const chosen = new Set<string>();
    for (let seed = 1; seed <= 30; seed++) {
      const id = moveId(chooseMove(pos, 'facile', seeded(seed)).move);
      expect(legal).toContain(id);
      chosen.add(id);
    }
    expect(chosen.size).toBeGreaterThan(2);
  });

  it('le tirage reste dans la marge autour du meilleur score', () => {
    const scored = [100, 90, 60, -50].map((score, i) => ({
      move: { from: i, to: i, path: [i, i], captures: [] },
      score,
    }));
    const rand = seeded(3);
    for (let i = 0; i < 200; i++) {
      expect(pickWithinMargin(scored, 45, rand).score).toBeGreaterThanOrEqual(55);
    }
  });

  it('une partie complète ordinateur contre ordinateur se déroule sans coup illégal', () => {
    const game = new Game();
    const rand = seeded(42);
    let plies = 0;
    while (game.status().kind === 'ongoing' && plies < 160) {
      const level = game.turn === WHITE ? 'moyen' : 'facile';
      const choice = chooseMove(game.position, level, rand, { depth: level === 'moyen' ? 3 : 2 });
      game.play(choice.move); // lève une erreur si le coup est illégal
      plies++;
    }
    expect(plies).toBeGreaterThan(10);
  }, 60_000);
});
