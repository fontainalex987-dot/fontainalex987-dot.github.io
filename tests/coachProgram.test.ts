import { describe, expect, it } from 'vitest';
import { summarize, type GameAnalysis, type MoveAnalysis, type Reason } from '../src/analysis/analyze';
import { buildExercises, type ExerciseResult } from '../src/exercises/exercises';
import { WHITE } from '../src/engine';
import {
  buildProgram,
  checkObjective,
  lastObjective,
  measureGame,
  measures,
  objectiveFor,
  objectiveResultText,
  objectiveText,
  skillProfile,
  themesOf,
  weakestTheme,
} from '../src/progress/coachProgram';
import type { SavedGame } from '../src/storage/games';

let n = 0;
function move(over: Partial<MoveAnalysis>): MoveAnalysis {
  return {
    ply: n++ * 2,
    moveNumber: n,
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

const good = () => move({});
const bad = (...reasons: Reason[]) => move({ verdict: 'instinctive', loss: 150, reasons });
const hanging: Reason = { code: 'loses-material', pieces: 1, reply: '23x32' };
const trap: Reason = { code: 'loses-material', pieces: 2 };
const alone: Reason = { code: 'unsupported', square: 28 };
const missed: Reason = { code: 'best-wins-material', pieces: 1 };

function game(id: string, day: number, moves: MoveAnalysis[]): SavedGame {
  const analysis: GameAnalysis = { version: 1, rules: 2, sides: [WHITE], moves, summary: summarize(moves) };
  const date = `2026-12-${String(day).padStart(2, '0')}T10:00:00.000Z`;
  return {
    id,
    version: 1,
    createdAt: date,
    updatedAt: date,
    mode: 'ai',
    level: 'facile',
    humanSide: WHITE,
    startFen: 'W:W31-50:B1-20',
    moves: ['32-28'],
    status: 'finished',
    result: { kind: 'win', winner: WHITE, reason: 'no-moves' },
    hintsUsed: 0,
    analysis,
  };
}

/** n bons coups puis les erreurs données. */
const withErrors = (id: string, day: number, goodMoves: number, errors: MoveAnalysis[]) =>
  game(id, day, [...Array.from({ length: goodMoves }, good), ...errors]);

const noResults = new Map<string, ExerciseResult>();

describe('profil de compétences', () => {
  it('reconnaît le défaut de chaque coup', () => {
    expect(themesOf(bad(hanging))).toEqual(['reply']);
    expect(themesOf(bad(trap))).toEqual(['combination']);
    expect(themesOf(bad({ code: 'loses-game' }))).toEqual(['combination']);
    expect(themesOf(bad(alone, missed))).toEqual(['support', 'gain']);
    expect(themesOf(good())).toEqual([]);
  });

  it('mesure une partie', () => {
    const m = measureGame(withErrors('a', 1, 8, [bad(hanging), bad(hanging), bad(alone)]))!;
    expect(m.moves).toBe(11);
    expect(m.counts).toEqual({ reply: 2, combination: 0, support: 1, gain: 0 });
    expect(m.instinctive).toBe(3);
    expect(m.accuracy).toBe(Math.round((100 * 8) / 11));
  });

  it('ignore les parties à deux et les parties non analysées', () => {
    expect(measureGame({ ...withErrors('a', 1, 5, []), mode: 'pvp' })).toBeNull();
    expect(measureGame({ ...withErrors('a', 1, 5, []), analysis: undefined })).toBeNull();
  });

  it('trouve le point le plus faible', () => {
    const games = [withErrors('a', 1, 10, [bad(hanging), bad(hanging), bad(alone)]), withErrors('b', 2, 10, [bad(hanging)])];
    const p = skillProfile(measures(games));
    expect(p.games).toBe(2);
    expect(weakestTheme(p)).toBe('reply');
    expect(p.themes.find((t) => t.theme === 'reply')!.errors).toBe(3);
  });

  it('voit les progrès : moins d’erreurs dans les dernières parties', () => {
    const old = [1, 2, 3].map((d) => withErrors(`o${d}`, d, 10, [bad(hanging), bad(hanging), bad(hanging)]));
    const recent = [4, 5, 6].map((d) => withErrors(`r${d}`, d, 12, []));
    const p = skillProfile(measures([...old, ...recent]));
    expect(p.themes.find((t) => t.theme === 'reply')!.trend).toBe('better');
  });

  it('pas de tendance avec trop peu de parties', () => {
    const p = skillProfile(measures([withErrors('a', 1, 10, [bad(hanging)])]));
    expect(p.themes[0].trend).toBeNull();
  });
});

describe('programme de la séance suivante', () => {
  it('sans partie analysée : programme de démarrage', () => {
    const prog = buildProgram({ games: [], exercises: [], results: noResults, level: 'facile' });
    expect(prog.focus).toBe('start');
    expect(prog.afterGameId).toBeNull();
    expect(objectiveText(prog.objective)).toContain('jusqu’au bout');
  });

  it('cible le défaut le plus fréquent, avec ses exercices et un objectif chiffré', () => {
    const games = [
      withErrors('a', 1, 10, [bad(hanging), bad(hanging), bad(alone)]),
      withErrors('b', 2, 10, [bad(hanging), bad(hanging)]),
    ];
    const exercises = buildExercises(games);
    const prog = buildProgram({ games, exercises, results: noResults, level: 'moyen' });
    expect(prog.focus).toBe('reply');
    expect(prog.afterGameId).toBe('b');
    expect(prog.why).toContain('4 prises immédiates laissées à l’ordinateur');
    expect(prog.exercises.length).toBe(3);
    expect(prog.exercises.every((e) => !e.id.endsWith(':' + games[0].analysis!.moves[12].ply))).toBe(true); // pas l'exercice du pion sans appui
    expect(prog.exercisesOtherTheme).toBe(false);
    expect(prog.game).toEqual({ level: 'moyen', coached: true });
    // 2 erreurs par partie en moyenne → objectif : au plus 1.
    expect(prog.objective).toEqual({ kind: 'max-errors', theme: 'reply', max: 1 });
    expect(objectiveText(prog.objective)).toBe('Pas plus de 1 prise immédiate laissée à l’ordinateur dans la partie.');
  });

  it('exercices déjà réussis : passe aux exercices d’un autre point', () => {
    const games = [withErrors('a', 1, 10, [bad(hanging), bad(alone)])];
    const exercises = buildExercises(games);
    const replyEx = exercises.find((e) => e.id.endsWith(':' + games[0].analysis!.moves[10].ply))!;
    const results = new Map([[replyEx.id, { id: replyEx.id, attempts: 1, solved: true, updatedAt: '' }]]);
    const prog = buildProgram({ games, exercises, results, level: 'facile' });
    expect(prog.focus).toBe('reply');
    expect(prog.exercisesOtherTheme).toBe(true);
    expect(prog.exercises[0].id).not.toBe(replyEx.id);
  });

  it('aucune erreur grave : on travaille la précision', () => {
    const games = [withErrors('a', 1, 10, [move({ verdict: 'inaccuracy', loss: 40 })])];
    const prog = buildProgram({ games, exercises: [], results: noResults, level: 'facile' });
    expect(prog.focus).toBe('precision');
    expect(prog.objective).toEqual({ kind: 'min-accuracy', min: 90 });
  });

  it('suit le point choisi par Claude', () => {
    const games = [withErrors('a', 1, 10, [bad(hanging), bad(hanging), bad(alone)])];
    const prog = buildProgram({ games, exercises: buildExercises(games), results: noResults, level: 'facile', focus: 'support' });
    expect(prog.focus).toBe('support');
    expect(prog.objective).toEqual({ kind: 'max-errors', theme: 'support', max: 0 });
    expect(objectiveText(prog.objective)).toBe('Ne laisse aucun pion sans appui.');
  });
});

describe('objectif de la dernière partie', () => {
  it('objectif atteint', () => {
    const list = measures([
      withErrors('a', 1, 10, [bad(hanging), bad(hanging), bad(hanging)]),
      withErrors('b', 2, 10, [bad(hanging)]),
    ]);
    const last = lastObjective(list)!;
    expect(last.gameId).toBe('b');
    expect(last.objective).toEqual({ kind: 'max-errors', theme: 'reply', max: 2 });
    expect(last.check).toEqual({ met: true, value: 1 });
    expect(objectiveResultText(last)).toBe('Objectif atteint : 1 prise immédiate laissée à l’ordinateur. Bravo !');
  });

  it('objectif manqué', () => {
    const list = measures([withErrors('a', 1, 10, [bad(alone)]), withErrors('b', 2, 10, [bad(alone), bad(alone)])]);
    const last = lastObjective(list)!;
    expect(last.check.met).toBe(false);
    expect(objectiveResultText(last)).toContain('Objectif manqué : 2 pions laissés sans appui');
  });

  it('rien à vérifier après la toute première partie', () => {
    expect(lastObjective(measures([withErrors('a', 1, 10, [])]))).toBeNull();
  });

  it('précision', () => {
    const m = measureGame(withErrors('a', 1, 9, [move({ verdict: 'inaccuracy', loss: 40 })]))!;
    expect(checkObjective({ kind: 'min-accuracy', min: 85 }, m)).toEqual({ met: true, value: 90 });
    expect(objectiveFor('precision', skillProfile([m]))).toEqual({ kind: 'min-accuracy', min: 90 });
  });
});
