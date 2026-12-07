import { describe, expect, it } from 'vitest';
import { analyzeGame, analyzeMove, summarize, type GameAnalysis, type MoveAnalysis } from '../src/analysis/analyze';
import {
  criticalMoments,
  decisiveMoment,
  dotTone,
  goodMoveLabel,
  momentShort,
  momentTitle,
  otherMistakes,
  questionFor,
  timeline,
  wellPlayedMoves,
} from '../src/analysis/review';
import { WHITE, parseFEN, parseMove } from '../src/engine';
import { bestLinePositions, gameMoveWhy, gamePositions } from '../src/ui/GameReplay';
import type { SavedGame } from '../src/storage/games';

const OPTS = { maxDepth: 6, minDepth: 4 };

function analyzed(fen: string, move: string, ply: number): MoveAnalysis {
  const pos = parseFEN(fen);
  const f = analyzeMove(pos, parseMove(pos, move)!, OPTS);
  return { ...f, ply, moveNumber: Math.floor(ply / 2) + 1 };
}

function gameOf(moves: MoveAnalysis[]): GameAnalysis {
  return { version: 1, rules: 2, sides: [WHITE], moves, summary: summarize(moves) };
}

// Pion laissé en prise (erreur d'un pion) et coup qui perd la partie (prendre du mauvais côté).
const HANGING = analyzed('W:W32,45:B5,23', '32-28', 0);
const GOOD = analyzed('W:W32,45:B5,23', '32-27', 2);
const LOSING = analyzed('W:W32:B27,28,16', '32x21', 4);
const FORCED = analyzed('W:W28:B23,5', '28x19', 6);

describe('bilan : frise et moment décisif', () => {
  it('un point par coup, coloré comme le coach en direct', () => {
    const dots = timeline(gameOf([LOSING, HANGING, GOOD, FORCED]));
    expect(dots.map((d) => d.ply)).toEqual([0, 2, 4, 6]);
    expect(dots.map((d) => d.tone)).toEqual(['error', 'good', 'error', 'forced']);
    expect(dotTone(GOOD)).toBe('good');
  });

  it('le moment décisif est le coup qui perd la partie, même s’il coûte moins cher qu’une autre erreur', () => {
    const big = { ...HANGING, loss: 5000 };
    expect(decisiveMoment(gameOf([big, GOOD, LOSING]))?.ply).toBe(4);
  });

  it('sinon, l’erreur la plus coûteuse', () => {
    const small = { ...HANGING, ply: 8, loss: 90 };
    expect(decisiveMoment(gameOf([small, HANGING, GOOD]))?.ply).toBe(0);
    expect(otherMistakes(gameOf([small, HANGING, GOOD]), decisiveMoment(gameOf([small, HANGING, GOOD]))).map((m) => m.ply)).toEqual([8]);
  });

  it('pas de moment décisif sans erreur', () => {
    expect(decisiveMoment(gameOf([GOOD, FORCED]))).toBeNull();
  });

  it('textes du moment : ce qui a été joué, le meilleur coup, la question à se poser', () => {
    expect(momentTitle(HANGING)).toBe(`Tu as joué 32-28. Le meilleur coup était ${HANGING.best}.`);
    expect(momentShort(HANGING)).toBe('tu perds une pièce');
    expect(questionFor(HANGING)).toBe('si je joue ça, que peut prendre l’adversaire juste après ?');
    expect(momentShort(LOSING)).toBe('mauvaise prise');
    expect(questionFor(LOSING)).toContain('où ma pièce atterrit-elle');
  });
});

describe('bilan : ce que tu as bien joué', () => {
  it('ne félicite que les coups vraiment justes qui ont compté', () => {
    const correctOnly = { ...GOOD, ply: 10, verdict: 'inaccuracy' as const, loss: 20 };
    const list = wellPlayedMoves(gameOf([GOOD, correctOnly, HANGING]));
    expect(list.map((m) => m.ply)).toEqual([2]);
  });

  it('varie les formulations d’un coup à l’autre', () => {
    const labels = new Set([0, 1, 2, 3].map((i) => goodMoveLabel({ ...GOOD, legalCount: 9 }, i)));
    expect(labels.size).toBeGreaterThan(2);
    expect([...labels]).not.toContain('Prise adverse évitée');
  });
});

describe('rejeu', () => {
  const saved = {
    startFen: 'W:W32,45:B5,23',
    moves: ['32-28', '23x32', '45-40'],
  } as unknown as SavedGame;

  it('reconstruit les positions de la partie', () => {
    const g = gamePositions(saved);
    expect(g.positions).toHaveLength(4);
    expect(g.moves).toHaveLength(3);
  });

  it('montre le bon coup et sa suite (3 coups au plus)', () => {
    const line = bestLinePositions(HANGING);
    expect(line.moves.length).toBeGreaterThan(0);
    expect(line.moves.length).toBeLessThanOrEqual(3);
    expect(line.positions).toHaveLength(line.moves.length + 1);
  });

  it('explique le coup de la partie sans renvoyer à une case rouge absente du plateau', () => {
    const why = gameMoveWhy(HANGING);
    expect(why.length).toBeGreaterThan(10);
    expect(why).not.toContain('case rouge');
    expect(why).not.toContain('Il fallait jouer');
  });

  it('s’arrête à chaque erreur, dans l’ordre de la partie', () => {
    const a = analyzeGame('W:W32,45:B5,23', ['32-28', '23x32', '45-40'], { ...OPTS, sides: [WHITE] });
    expect(criticalMoments(a).map((m) => m.played)).toEqual(['32-28']);
  });
});
