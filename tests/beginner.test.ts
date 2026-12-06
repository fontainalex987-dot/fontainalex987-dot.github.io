import { describe, expect, it } from 'vitest';
import { WHITE, WHITE_KING, applyMove, countMaterial, generateMoves, parseFEN } from '../src/engine';
import { LESSONS, lessonSolved } from '../src/learn/rules';
import { levelAdvice, dailyPlan } from '../src/progress/coachPlan';
import { MemoryStorage, type SavedGame } from '../src/storage/games';
import { ProfileStore, cleanName } from '../src/storage/profile';

describe('guide des règles', () => {
  it('chaque leçon a une position valide, aux Blancs de jouer', () => {
    for (const l of LESSONS) {
      const pos = parseFEN(l.fen);
      expect(pos.turn).toBe(WHITE);
      expect(generateMoves(pos).length).toBeGreaterThan(0);
    }
  });

  it('le coup demandé est possible et reconnu', () => {
    for (const l of LESSONS.filter((x) => x.task !== 'look')) {
      const pos = parseFEN(l.fen);
      const ok = generateMoves(pos).filter((m) => lessonSolved(l, pos, m));
      expect(ok.length, `leçon ${l.n}`).toBeGreaterThan(0);
    }
  });

  it('leçon 4 : seule la rafle de 2 pions est permise', () => {
    const l = LESSONS.find((x) => x.n === 4)!;
    const moves = generateMoves(parseFEN(l.fen));
    expect(moves.length).toBe(1);
    expect(moves[0].captures.length).toBe(2);
  });

  it('leçon 5 : le pion devient dame', () => {
    const l = LESSONS.find((x) => x.n === 5)!;
    const pos = parseFEN(l.fen);
    const m = generateMoves(pos).find((x) => lessonSolved(l, pos, x))!;
    expect(applyMove(pos, m).board[m.to]).toBe(WHITE_KING);
  });

  it('leçon 7 : la prise gagne la partie', () => {
    const l = LESSONS.find((x) => x.n === 7)!;
    const pos = parseFEN(l.fen);
    const after = applyMove(pos, generateMoves(pos)[0]);
    const black = countMaterial(after, -1);
    expect(black.men + black.kings).toBe(0);
  });
});

function game(level: SavedGame['level'], win: boolean, day: string): SavedGame {
  return {
    id: `${level}-${day}-${win}`,
    createdAt: `${day}T10:00:00.000Z`,
    updatedAt: `${day}T10:30:00.000Z`,
    mode: 'ai',
    level,
    humanSide: WHITE,
    hintsUsed: 0,
    startFen: 'W:W31:B20',
    moves: ['31-26'],
    status: 'finished',
    result: win ? { kind: 'win', winner: WHITE, reason: 'no-moves' } : { kind: 'win', winner: -1, reason: 'no-moves' },
  } as SavedGame;
}

describe('niveau conseillé', () => {
  it('part du niveau choisi au premier lancement', () => {
    expect(levelAdvice([], 'new').level).toBe('facile');
    expect(levelAdvice([], 'regular').level).toBe('moyen');
  });

  it('passe au niveau au-dessus après 3 victoires sur les 5 dernières parties', () => {
    const two = [game('facile', true, '2026-12-01'), game('facile', true, '2026-12-02'), game('facile', false, '2026-12-03')];
    expect(levelAdvice(two, 'new')).toMatchObject({ level: 'facile', wins: 2, played: 3, next: 'moyen' });
    const three = [...two, game('facile', true, '2026-12-04')];
    expect(levelAdvice(three, 'new')).toMatchObject({ level: 'moyen', wins: 0, played: 0 });
  });
});

describe('entraînement du jour', () => {
  it('coche la partie jouée aujourd’hui', () => {
    const plan = dailyPlan([game('facile', true, '2026-12-06')], new Map(), false, '2026-12-06');
    expect(plan.played).toBe(true);
    expect(plan.exercise).toBe(false);
  });
});

describe('profil', () => {
  it('garde le prénom nettoyé et les leçons lues', () => {
    const store = new ProfileStore(new MemoryStorage());
    expect(store.get()).toBeNull();
    store.save({ name: '  Théo   Martin ', experience: 'new', lessonsDone: [], createdAt: '2026-12-06T10:00:00.000Z' });
    expect(store.get()?.name).toBe('Théo Martin');
    store.lessonDone(3);
    store.lessonDone(1);
    store.lessonDone(3);
    expect(store.get()?.lessonsDone).toEqual([1, 3]);
    expect(cleanName('x'.repeat(40)).length).toBe(24);
  });
});
