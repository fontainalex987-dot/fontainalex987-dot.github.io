import { describe, expect, it } from 'vitest';
import { analyzeGame, type GameAnalysis, type MoveAnalysis } from '../src/analysis/analyze';
import {
  buildExercises,
  categoryOf,
  categoryProgress,
  dailySet,
  mergeResults,
  type ExerciseResult,
} from '../src/exercises/exercises';
import { WHITE, BLACK } from '../src/engine';
import { dayKey, dayStreaks, frequentErrors, gameStats, skills } from '../src/progress/stats';
import { countsForStats, gameXp, levelInfo, xpForLevel } from '../src/progress/xp';
import { ExerciseStore, syncExercises, type ExerciseRemote, type ExerciseRow } from '../src/storage/exercises';
import { MemoryStorage, newId, type SavedGame } from '../src/storage/games';

const summary = (analyzed: number, accuracy: number, instinctive = 0) => ({
  analyzed,
  forced: 0,
  good: Math.round((analyzed * accuracy) / 100),
  inaccuracies: 0,
  instinctive,
  accuracy,
});

function game(over: Partial<SavedGame> = {}): SavedGame {
  return {
    id: newId(),
    version: 1,
    createdAt: '2026-12-06T10:00:00.000Z',
    updatedAt: '2026-12-06T10:30:00.000Z',
    mode: 'ai',
    level: 'moyen',
    humanSide: WHITE,
    startFen: 'W:W31-50:B1-20',
    moves: ['32-28'],
    status: 'finished',
    result: { kind: 'win', winner: WHITE, reason: 'no-moves' },
    hintsUsed: 0,
    ...over,
  };
}

const win = { kind: 'win', winner: WHITE, reason: 'no-moves' } as const;
const loss = { kind: 'win', winner: BLACK, reason: 'resignation' } as const;
const draw = { kind: 'draw', reason: 'threefold-repetition' } as const;

describe('XP (mêmes règles que la fonction SQL my_progress)', () => {
  it('dépend du résultat et du niveau', () => {
    expect(gameXp(game({ result: win, level: 'facile' }))).toBe(20);
    expect(gameXp(game({ result: win, level: 'difficile' }))).toBe(70);
    expect(gameXp(game({ result: draw, level: 'moyen' }))).toBe(20);
    expect(gameXp(game({ result: loss, level: 'moyen' }))).toBe(10);
    // Joueur avec les Noirs : la victoire des Noirs est sa victoire.
    expect(gameXp(game({ humanSide: BLACK, result: loss, level: 'moyen' }))).toBe(40);
  });

  it('ajoute un bonus de précision à partir de 5 coups analysés', () => {
    const analysis = (analyzed: number, accuracy: number): GameAnalysis => ({ version: 1, sides: [WHITE], moves: [], summary: summary(analyzed, accuracy) });
    expect(gameXp(game({ result: win, analysis: analysis(12, 87) }))).toBe(40 + 16);
    expect(gameXp(game({ result: win, analysis: analysis(4, 100) }))).toBe(40);
  });

  it('ne compte ni les parties à deux, ni les parties en cours ou laissées, ni les positions rejouées', () => {
    expect(gameXp(game({ mode: 'pvp' }))).toBe(0);
    expect(gameXp(game({ status: 'ongoing', result: undefined }))).toBe(0);
    expect(gameXp(game({ status: 'abandoned', result: undefined }))).toBe(0);
    expect(gameXp(game({ replayOf: newId() }))).toBe(0);
    expect(countsForStats(game())).toBe(true);
  });

  it('calcule le niveau', () => {
    expect([1, 2, 3, 4, 5].map(xpForLevel)).toEqual([0, 100, 300, 600, 1000]);
    expect(levelInfo(0)).toEqual({ level: 1, inLevel: 0, span: 100, toNext: 100 });
    expect(levelInfo(99).level).toBe(1);
    expect(levelInfo(100)).toEqual({ level: 2, inLevel: 0, span: 200, toNext: 200 });
    expect(levelInfo(3250)).toEqual({ level: 8, inLevel: 450, span: 800, toNext: 350 });
  });
});

describe('statistiques', () => {
  it('compte victoires, nuls, défaites et la série de victoires en cours', () => {
    const games = [
      game({ createdAt: '2026-12-01T10:00:00Z', result: loss }),
      game({ createdAt: '2026-12-02T10:00:00Z', result: draw }),
      game({ createdAt: '2026-12-03T10:00:00Z', result: win }),
      game({ createdAt: '2026-12-04T10:00:00Z', result: win }),
      game({ createdAt: '2026-12-05T10:00:00Z', mode: 'pvp' }),
    ];
    expect(gameStats(games)).toEqual({ played: 4, wins: 2, draws: 1, losses: 1, winRate: 50, winStreak: 2 });
    expect(gameStats([])).toEqual({ played: 0, wins: 0, draws: 0, losses: 0, winRate: null, winStreak: 0 });
  });

  it('calcule les séries de jours', () => {
    const days = ['2026-11-20', '2026-11-21', '2026-11-22', '2026-12-04', '2026-12-05'];
    expect(dayStreaks(days, '2026-12-06')).toEqual({ current: 2, record: 3 }); // hier compte encore
    expect(dayStreaks(days, '2026-12-08')).toEqual({ current: 0, record: 3 });
    expect(dayStreaks([], '2026-12-08')).toEqual({ current: 0, record: 0 });
    expect(dayStreaks(['2026-11-30', '2026-12-01'], '2026-12-01').current).toBe(2); // changement de mois
    expect(dayKey(new Date(2026, 0, 5, 12))).toBe('2026-01-05');
  });
});

/** Coup analysé minimal pour les tests. */
function move(over: Partial<MoveAnalysis>): MoveAnalysis {
  return {
    ply: 0,
    moveNumber: 1,
    side: WHITE,
    fenBefore: 'W:W31-50:B1-20',
    played: '32-28',
    playedPath: [32, 28],
    best: '33-28',
    bestPath: [33, 28],
    scoreBest: 0,
    scorePlayed: 0,
    loss: 0,
    verdict: 'best',
    legalCount: 9,
    depth: 6,
    reply: [],
    bestLine: [],
    materialPlayed: 0,
    materialBest: 0,
    reasons: [],
    ...over,
  };
}

function analyzed(moves: MoveAnalysis[]): GameAnalysis {
  return { version: 1, sides: [WHITE], moves, summary: summary(moves.length, 0) };
}

describe('compétences et erreurs fréquentes', () => {
  it('restent vides sans assez de coups analysés', () => {
    const g = game({ analysis: analyzed([move({}), move({})]) });
    expect(skills([g])).toEqual({ values: null, moves: 2 });
    expect(frequentErrors([g])).toEqual([]);
  });

  it('se calculent sur les vrais coups', () => {
    const bad = (reasons: MoveAnalysis['reasons']) => move({ verdict: 'instinctive', loss: 150, reasons });
    const moves = [
      ...Array.from({ length: 6 }, () => move({ verdict: 'best' })),
      bad([{ code: 'loses-material', pieces: 1, reply: '23x32' }, { code: 'unsupported', square: 28 }]),
      bad([{ code: 'loses-material', pieces: 1, reply: '19x28' }]),
      bad([{ code: 'loses-game' }]),
      move({ verdict: 'forced' }), // ignoré
      move({ verdict: 'good' }),
    ];
    const g = game({ analysis: analyzed(moves) });
    const s = skills([g]);
    expect(s.moves).toBe(10);
    expect(s.values).toEqual({ vision: 80, anticipation: 90, strategy: 90, decision: 70 });
    expect(frequentErrors([g])).toEqual([
      { id: 'instinctive', label: 'Coups joués trop vite, sans regarder la réponse adverse', count: 3 },
      { id: 'missed-capture', label: 'Prises adverses non anticipées', count: 2 },
      { id: 'missed-combination', label: 'Combinaisons adverses non vues', count: 1 },
    ]);
  });
});

describe('exercices tirés des erreurs', () => {
  it('classe les erreurs par thème', () => {
    expect(categoryOf(move({ best: '28x19x10', bestPath: [28, 19, 10] }))).toBe('captures');
    expect(categoryOf(move({ reasons: [{ code: 'loses-material', pieces: 1, reply: '23x32' }] }))).toBe('traps');
    expect(categoryOf(move({ reasons: [{ code: 'loses-game' }] }))).toBe('reply');
    expect(categoryOf(move({ fenBefore: 'W:W32,K45:B5,23' }))).toBe('endgame');
    expect(categoryOf(move({ moveNumber: 4 }))).toBe('opening');
    expect(categoryOf(move({ moveNumber: 25 }))).toBe('defense');
  });

  it('crée un exercice par coup instinctif réel et choisit l’exercice du jour', () => {
    // Vraie partie analysée : 32-28 laisse prendre 23x32.
    const a = analyzeGame('W:W32,45:B5,23', ['32-28', '23x32'], { maxDepth: 4, minDepth: 4, sides: [WHITE] });
    const g = game({ startFen: 'W:W32,45:B5,23', moves: ['32-28', '23x32'], analysis: a });
    const list = buildExercises([g]);
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ id: `${g.id}:0`, fen: 'W:W32,45:B5,23', side: WHITE, played: '32-28', category: 'traps' });

    const none = new Map<string, ExerciseResult>();
    expect(dailySet(list, none)?.category.id).toBe('traps');
    const solved = new Map([[list[0].id, { id: list[0].id, attempts: 2, solved: true, updatedAt: 'x' }]]);
    expect(dailySet(list, solved)).toBeNull();
    expect(categoryProgress(list, solved).find((c) => c.category.id === 'traps')).toMatchObject({ total: 1, solved: 1 });
  });
});

describe('résultats des exercices', () => {
  it('enregistre les tentatives et la première réussite', () => {
    const store = new ExerciseStore(new MemoryStorage());
    store.record('a:1', false, new Date('2026-12-06T10:00:00Z'));
    const r = store.record('a:1', true, new Date('2026-12-06T10:01:00Z'));
    expect(r).toEqual({ id: 'a:1', attempts: 2, solved: true, solvedAt: '2026-12-06T10:01:00.000Z', updatedAt: '2026-12-06T10:01:00.000Z' });
    // Un échec plus tard ne retire pas la réussite.
    expect(store.record('a:1', false, new Date('2026-12-06T11:00:00Z'))).toMatchObject({ solved: true, attempts: 3, solvedAt: '2026-12-06T10:01:00.000Z' });
  });

  it('fusionne PC et téléphone sans rien perdre', () => {
    const pc = { id: 'x', attempts: 3, solved: false, updatedAt: '2026-12-06T10:00:00.000Z' };
    const phone = { id: 'x', attempts: 1, solved: true, solvedAt: '2026-12-06T09:00:00.000Z', updatedAt: '2026-12-06T09:00:00.000Z' };
    expect(mergeResults(pc, phone)).toEqual({ id: 'x', attempts: 3, solved: true, solvedAt: '2026-12-06T09:00:00.000Z', updatedAt: '2026-12-06T10:00:00.000Z' });
  });

  it('se synchronise entre appareils', async () => {
    const rows = new Map<string, ExerciseRow>();
    const remote: ExerciseRemote = {
      all: async () => [...rows.values()],
      upsert: async (list) => list.forEach((r) => rows.set(r.id, { ...r })),
    };
    const pc = new ExerciseStore(new MemoryStorage());
    const phone = new ExerciseStore(new MemoryStorage());
    pc.record('g:3', true, new Date('2026-12-06T10:00:00Z'));
    expect(await syncExercises(pc, remote)).toEqual({ pulled: 0, pushed: 1 });
    expect(await syncExercises(phone, remote)).toEqual({ pulled: 1, pushed: 0 });
    expect(phone.get('g:3')).toMatchObject({ solved: true, attempts: 1 });
    phone.record('g:3', false, new Date('2026-12-06T11:00:00Z'));
    await syncExercises(phone, remote);
    expect(await syncExercises(pc, remote)).toEqual({ pulled: 1, pushed: 0 });
    expect(pc.get('g:3')).toMatchObject({ solved: true, attempts: 2 });
    // Plus rien à échanger.
    expect(await syncExercises(pc, remote)).toEqual({ pulled: 0, pushed: 0 });
  });
});
