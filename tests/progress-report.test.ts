import { describe, expect, it } from 'vitest';
import { analyzeMove, summarize, type GameAnalysis, type MoveAnalysis } from '../src/analysis/analyze';
import { ENDGAME_PIECES, LOSS_CAP, measureAnalysis, phaseOf } from '../src/analysis/measures';
import { WHITE, parseFEN, parseMove } from '../src/engine';
import { MIN_GAMES_FOR_TREND, measuresOf, progressReport, trendOf, trendText } from '../src/progress/report';
import { GameStore, MemoryStorage, type SavedGame } from '../src/storage/games';

const OPTS = { maxDepth: 6, minDepth: 4 };
const moveOf = (fen: string, move: string, ply: number): MoveAnalysis => {
  const pos = parseFEN(fen);
  return { ...analyzeMove(pos, parseMove(pos, move)!, OPTS), ply, moveNumber: Math.floor(ply / 2) + 1 };
};
const analysisOf = (moves: MoveAnalysis[]): GameAnalysis => ({ version: 1, rules: 2, sides: [WHITE], moves, summary: summarize(moves) });

const BLUNDER = moveOf('W:W32,45:B5,23', '32-28', 0); // pion laissé en prise
const GOOD = moveOf('W:W32,45:B5,23', '32-27', 2);

describe('mesures d’une partie', () => {
  it('perte moyenne, gaffes, type et phase', () => {
    const m = measureAnalysis(analysisOf([BLUNDER, GOOD]));
    expect(m.moves).toBe(2);
    expect(m.blunders).toBe(1);
    expect(m.byType.hanging ?? m.byType.other).toBe(1);
    expect(m.loss).toBeGreaterThan(0);
    // Position à 4 pièces : c'est une finale.
    expect(m.byPhase.endgame.moves).toBe(2);
  });

  it('une perte énorme (partie perdue) ne fausse pas la moyenne', () => {
    const huge = { ...BLUNDER, loss: 50_000 };
    expect(measureAnalysis(analysisOf([huge])).loss).toBe(LOSS_CAP);
  });

  it('phases : ouverture les 10 premiers coups, finale à 12 pièces ou moins', () => {
    const start = 'W:W31,32,33,34,35,36,37,38,39,40,41,42,43,44,45,46,47,48,49,50:B1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18,19,20';
    expect(phaseOf({ moveNumber: 3, fenBefore: start })).toBe('opening');
    expect(phaseOf({ moveNumber: 20, fenBefore: start })).toBe('middle');
    expect(phaseOf({ moveNumber: 3, fenBefore: 'W:W32,45:B5,23' })).toBe('endgame');
    expect(ENDGAME_PIECES).toBe(12);
  });
});

function game(i: number, a: GameAnalysis, win = i % 2 === 0, level: SavedGame['level'] = 'moyen'): SavedGame {
  const at = `2026-11-${String(10 + i).padStart(2, '0')}T10:00:00Z`;
  return {
    id: `g${i}`,
    version: 1,
    createdAt: at,
    updatedAt: at,
    mode: 'ai',
    level,
    humanSide: 1,
    hintsUsed: 0,
    startFen: 'W:W31:B20',
    moves: ['31-26'],
    status: 'finished',
    result: win ? { kind: 'win', winner: 1, reason: 'no-moves' } : { kind: 'win', winner: -1, reason: 'no-moves' },
    analysis: a,
  } as SavedGame;
}

describe('progression : tendance fiable', () => {
  it('moins de 15 parties analysées : pas de tendance, un message honnête', () => {
    const games = Array.from({ length: 6 }, (_, i) => game(i, analysisOf([GOOD, GOOD])));
    const r = progressReport(games);
    expect(r.analyzed).toBe(6);
    expect(r.reliable).toBe(false);
    expect(r.trend).toBeNull();
    expect(trendText(r)).toContain('Pas encore assez de parties pour une tendance fiable');
    expect(MIN_GAMES_FOR_TREND).toBe(15);
  });

  it('à partir de 15 parties : « en progrès » quand les gaffes baissent nettement', () => {
    // 10 parties récentes sans gaffe, 8 anciennes avec une gaffe sur deux coups.
    const recent = Array.from({ length: 10 }, (_, i) => game(20 + i, analysisOf([GOOD, GOOD])));
    const old = Array.from({ length: 8 }, (_, i) => game(i, analysisOf([BLUNDER, GOOD])));
    const r = progressReport([...old, ...recent]);
    expect(r.reliable).toBe(true);
    expect(r.recent.blundersPer100).toBe(0);
    expect(r.before?.blundersPer100).toBe(50);
    expect(r.trend).toBe('better');
    expect(trendText(r)).toContain('En progrès');
  });

  it('un petit écart reste « stable »', () => {
    expect(trendOf({ games: 10, moves: 100, avgLoss: 0.1, blundersPer100: 10 }, { games: 10, moves: 100, avgLoss: 0.1, blundersPer100: 10.5 })).toBe('same');
    expect(trendOf({ games: 10, moves: 100, avgLoss: 0.1, blundersPer100: 15 }, { games: 10, moves: 100, avgLoss: 0.1, blundersPer100: 8 })).toBe('worse');
  });

  it('résultats par niveau d’adversaire', () => {
    const r = progressReport([game(0, analysisOf([GOOD]), true, 'facile'), game(1, analysisOf([GOOD]), false, 'facile'), game(2, analysisOf([GOOD]), true, 'moyen')]);
    expect(r.byLevel.facile).toMatchObject({ played: 2, wins: 1, losses: 1 });
    expect(r.byLevel.moyen).toMatchObject({ played: 1, wins: 1 });
    expect(r.byLevel.difficile.played).toBe(0);
  });
});

describe('mesures gardées avec la partie', () => {
  it('l’analyse jointe à une partie enregistre aussi ses mesures', () => {
    const store = new GameStore(new MemoryStorage());
    const g = game(1, analysisOf([GOOD]));
    store.save({ ...g, analysis: undefined });
    store.attachAnalysis(g.id, analysisOf([BLUNDER, GOOD]));
    const saved = store.get(g.id)!;
    expect(saved.measures?.blunders).toBe(1);
    expect(measuresOf(saved)?.moves).toBe(2);
  });
});
