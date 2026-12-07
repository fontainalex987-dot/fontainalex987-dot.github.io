import { describe, expect, it } from 'vitest';
import { generateMoves, parseFEN } from '../src/engine';
import { CHAPTERS } from '../src/learn/curriculum';
import { CHALLENGES, challengeAsExercise, challengeOfDay } from '../src/learn/challenges';
import { EMPTY_LEARN, LearnStore, allStatuses, chapterStatus, nextStep, stepsOf, totals } from '../src/learn/progress';
import { RANK_NAMES, bestStreak, criteriaFor, rankOf, strengthOf, themeScores, trophiesOf } from '../src/progress/counters';
import { GardenStore } from '../src/progress/garden';
import { MemoryStorage, type SavedGame } from '../src/storage/games';

const game = (level: SavedGame['level'], win: boolean, at: string): SavedGame =>
  ({
    id: `${level}-${at}-${win}`,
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
  }) as SavedGame;

describe('progression dans le programme', () => {
  it('au départ : chapitre I ouvert, les autres fermés, première leçon à faire', () => {
    const st = allStatuses(EMPTY_LEARN);
    expect(st.map((s) => s.locked)).toEqual([false, true, true, true, true, true, true]);
    const n = nextStep(EMPTY_LEARN);
    expect(n?.lesson?.id).toBe('1.1');
    expect(stepsOf(EMPTY_LEARN, CHAPTERS[0])[0].state).toBe('now');
    expect(stepsOf(EMPTY_LEARN, CHAPTERS[1])[0].state).toBe('lock');
  });

  it('on garde la meilleure note d’étoiles ; une épreuve réussie ouvre le chapitre suivant', () => {
    const store = new LearnStore(new MemoryStorage());
    store.completeLesson('1.1', 2);
    store.completeLesson('1.1', 1); // rejouer ne fait jamais perdre d'étoile
    expect(store.get().lessons['1.1'].stars).toBe(2);
    for (const l of CHAPTERS[0].lessons) store.completeLesson(l.id, 3);
    let state = store.get();
    expect(chapterStatus(state, CHAPTERS[0]).lessonsDone).toBe(true);
    expect(stepsOf(state, CHAPTERS[0]).at(-1)?.state).toBe('exam');
    expect(nextStep(state)?.exam).toBe(true);
    expect(chapterStatus(state, CHAPTERS[1]).locked).toBe(true);
    state = store.completeExam(1, 9, true);
    expect(chapterStatus(state, CHAPTERS[1]).locked).toBe(false);
    expect(nextStep(state)?.lesson?.id).toBe('2.1');
    expect(totals(state).stars).toBe(24);
  });
});

describe('rang : critères concrets', () => {
  it('Apprenti tant que l’épreuve I et une victoire contre Facile manquent', () => {
    expect(rankOf([], EMPTY_LEARN).index).toBe(0);
    const learn = new LearnStore(new MemoryStorage()).completeExam(1, 9, true);
    expect(rankOf([], learn).index).toBe(0);
    expect(rankOf([game('facile', true, '2026-12-01T10:00:00Z')], learn).index).toBe(1);
    expect(RANK_NAMES[1]).toBe('Joueur');
  });

  it('Confirmé demande 2 victoires sur les 3 dernières parties contre Moyen et l’épreuve III', () => {
    const store = new LearnStore(new MemoryStorage());
    store.completeExam(1, 9, true);
    const learn = store.completeExam(3, 8, true);
    const games = [game('facile', true, '2026-12-01T10:00:00Z'), game('moyen', true, '2026-12-02T10:00:00Z'), game('moyen', false, '2026-12-03T10:00:00Z'), game('moyen', true, '2026-12-04T10:00:00Z')];
    expect(criteriaFor(1, games, learn).map((k) => k.done)).toEqual([2, 1]);
    expect(rankOf(games, learn).index).toBe(2);
  });
});

describe('force et trophées', () => {
  it('la force monte quand on gagne, descend quand on perd, et ne dépend pas du temps passé', () => {
    expect(strengthOf([], EMPTY_LEARN)).toBeNull();
    const up = strengthOf([game('moyen', true, '2026-12-01T10:00:00Z'), game('moyen', true, '2026-12-02T10:00:00Z')], EMPTY_LEARN)!;
    const down = strengthOf([game('moyen', false, '2026-12-01T10:00:00Z')], EMPTY_LEARN)!;
    expect(up.value).toBeGreaterThan(400);
    expect(down.value).toBeLessThan(400);
    expect(up.series).toHaveLength(3);
  });

  it('thèmes : pas de chiffre sans assez de coups mesurés', () => {
    expect(themeScores([]).every((t) => t.pct === null)).toBe(true);
  });

  it('trophées : victoire par niveau, série de 7 jours', () => {
    const store = new GardenStore(new MemoryStorage());
    for (let d = 1; d <= 7; d++) store.complete('learn', undefined, `2026-12-0${d}`);
    const garden = store.get();
    expect(bestStreak(garden)).toBe(7);
    const trophies = trophiesOf([game('moyen', true, '2026-12-01T10:00:00Z')], EMPTY_LEARN, garden);
    const earned = Object.fromEntries(trophies.map((t) => [t.id, t.earned]));
    expect(earned).toMatchObject({ win: true, 'win-moyen': true, 'win-difficile': false, streak: true, rules: false });
    expect(trophies).toHaveLength(8);
  });
});

describe('défis vérifiés', () => {
  it('chaque défi est une position légale où les Blancs ont des coups ; le premier coup de la solution est légal', () => {
    expect(CHALLENGES).toHaveLength(18);
    for (const ch of CHALLENGES) {
      const pos = parseFEN(ch.fen);
      const legal = generateMoves(pos);
      expect(legal.length, ch.id).toBeGreaterThan(0);
      expect(legal.some((m) => m.from === Number(ch.line[0].split(/[-x]/)[0]) && m.to === Number(ch.line[0].split(/[-x]/).at(-1))), ch.id).toBe(true);
    }
  });

  it('le défi du jour est stable dans la journée et se transforme en exercice', () => {
    expect(challengeOfDay('2026-12-07').id).toBe(challengeOfDay('2026-12-07').id);
    const ex = challengeAsExercise(challengeOfDay('2026-12-07'));
    expect(ex.best).toBe(challengeOfDay('2026-12-07').line[0]);
  });
});
