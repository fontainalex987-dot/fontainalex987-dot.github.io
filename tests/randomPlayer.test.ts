// Sévérité de l'analyse : un joueur qui joue au hasard doit obtenir moins de 40 % de « coups justes »,
// alors qu'un joueur fort (l'ordinateur à profondeur 5) doit rester largement au-dessus.
import { describe, expect, it } from 'vitest';
import { chooseMove } from '../src/ai/levels';
import {
  ANALYSIS_RULES,
  analyzeGame,
  countsForAccuracy,
  summarize,
  upgradeAnalysis,
  type GameAnalysis,
  type MoveAnalysis,
} from '../src/analysis/analyze';
import { Game, WHITE, toFEN, type Move, type Position } from '../src/engine';

function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), a | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type Picker = (pos: Position, legal: Move[], rand: () => number) => Move;
const randomPlayer: Picker = (_pos, legal, rand) => legal[Math.floor(rand() * legal.length)];
const strongPlayer: Picker = (pos, _legal, rand) => chooseMove(pos, 'difficile', rand, { depth: 5, timeMs: 10_000 }).move;

/** Score de coups justes des Blancs (joueur testé) contre l'ordinateur Moyen, sur quelques parties. */
function accuracyOf(pick: Picker, seeds: number[]): { good: number; analyzed: number; pct: number } {
  let good = 0;
  let analyzed = 0;
  for (const seed of seeds) {
    const game = new Game();
    const rand = seeded(seed);
    const startFen = toFEN(game.position);
    for (let ply = 0; ply < 50 && game.status().kind === 'ongoing'; ply++) {
      const legal = game.legalMoves();
      game.play(game.turn === WHITE ? pick(game.position, legal, rand) : chooseMove(game.position, 'moyen', rand).move);
    }
    const moves = game.history.map((h) => h.move.path.join(h.move.captures.length ? 'x' : '-'));
    // Profondeur fixe : résultat reproductible.
    const a = analyzeGame(startFen, moves, { sides: [WHITE], maxDepth: 4, minDepth: 4 });
    good += a.summary.good;
    analyzed += a.summary.analyzed;
  }
  return { good, analyzed, pct: (100 * good) / analyzed };
}

describe('sévérité de l’analyse', () => {
  it('un joueur qui joue au hasard obtient moins de 40 % de coups justes', { timeout: 120_000 }, () => {
    const r = accuracyOf(randomPlayer, [1, 2, 3]);
    console.log(`Joueur au hasard : ${r.good} coups justes sur ${r.analyzed} (${r.pct.toFixed(0)} %)`);
    expect(r.analyzed).toBeGreaterThan(30);
    expect(r.pct).toBeLessThan(40);
  });

  it('un joueur fort garde un bon score', { timeout: 120_000 }, () => {
    const r = accuracyOf(strongPlayer, [1, 2]);
    console.log(`Joueur fort : ${r.good} coups justes sur ${r.analyzed} (${r.pct.toFixed(0)} %)`);
    expect(r.pct).toBeGreaterThan(70);
  });
});

function move(over: Partial<MoveAnalysis>): MoveAnalysis {
  return {
    ply: 0,
    moveNumber: 1,
    side: WHITE,
    fenBefore: 'W:W31-50:B1-20',
    played: '32-28',
    playedPath: [32, 28],
    best: '32-28',
    bestPath: [32, 28],
    scoreBest: 0,
    scorePlayed: 0,
    loss: 0,
    verdict: 'best',
    legalCount: 9,
    depth: 4,
    reply: [],
    bestLine: [],
    materialPlayed: 0,
    materialBest: 0,
    reasons: [],
    ...over,
  };
}

// Position où la prise est obligatoire : 32x21 (le pion noir en 27 doit être pris).
const CAPTURE_FEN = 'W:W32,45:B5,27,28';

describe('prises obligatoires et anciennes analyses', () => {
  it('une prise obligatoire bien jouée ne compte pas comme un coup juste', () => {
    const capture = move({ fenBefore: CAPTURE_FEN, played: '32x21', verdict: 'best', legalCount: 2 });
    const quiet = move({ verdict: 'inaccuracy', loss: 20 });
    expect(countsForAccuracy(capture)).toBe(false);
    const s = summarize([capture, quiet]);
    expect(s).toMatchObject({ analyzed: 1, captures: 1, good: 0, accuracy: 0 });
  });

  it('une erreur dans le choix d’une prise compte comme une erreur', () => {
    const badCapture = move({ fenBefore: CAPTURE_FEN, played: '32x23', verdict: 'instinctive', loss: 200, legalCount: 2 });
    expect(countsForAccuracy(badCapture)).toBe(true);
    expect(summarize([badCapture])).toMatchObject({ analyzed: 1, instinctive: 1, accuracy: 0 });
  });

  it('une analyse enregistrée avec l’ancien seuil est rejugée', () => {
    const old: GameAnalysis = {
      version: 1,
      sides: [WHITE],
      moves: [move({ verdict: 'good', loss: 20 }), move({ verdict: 'best', loss: 0 })],
      summary: { analyzed: 2, forced: 0, good: 2, inaccuracies: 0, instinctive: 0, accuracy: 100 },
    };
    const up = upgradeAnalysis(old);
    expect(up.rules).toBe(ANALYSIS_RULES);
    expect(up.moves.map((m) => m.verdict)).toEqual(['inaccuracy', 'best']);
    expect(up.summary.accuracy).toBe(50);
    expect(upgradeAnalysis(up)).toBe(up);
  });
});
