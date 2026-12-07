import { describe, expect, it } from 'vitest';
import { analyzeMove, summarize, type GameAnalysis, type MoveAnalysis } from '../src/analysis/analyze';
import { adviceFor } from '../src/analysis/review';
import { WHITE, parseFEN, parseMove } from '../src/engine';
import { CHAPTERS, LESSON_COUNT, allLessons, lessonById, lessonForMistake } from '../src/learn/curriculum';
import { REVIEW_KEY, ReviewStore, addDays } from '../src/learn/review';
import { GARDEN_KEY, GardenStore, missionsDone, streak, totalFlowers, weekFlowers } from '../src/progress/garden';
import { MemoryStorage } from '../src/storage/games';

describe('programme Apprendre', () => {
  it('7 chapitres et 47 leçons, comme dans PROGRAMME-APPRENDRE.md', () => {
    expect(CHAPTERS.map((c) => c.lessons.length)).toEqual([8, 6, 6, 8, 8, 5, 6]);
    expect(LESSON_COUNT).toBe(47);
    expect(CHAPTERS.map((c) => c.roman)).toEqual(['I', 'II', 'III', 'IV', 'V', 'VI', 'VII']);
  });

  it('chaque leçon a un identifiant unique, un objectif, un « à retenir » et des exercices', () => {
    const ids = allLessons().map((l) => l.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const l of allLessons()) {
      expect(l.objective.length).toBeGreaterThan(10);
      expect(l.retain.length).toBeGreaterThan(10);
      expect(l.kinds.length).toBeGreaterThan(0);
    }
    expect(lessonById('2.2')?.lesson.title).toBe('Regarder la réponse adverse');
  });

  it('une erreur renvoie vers la leçon qui y répond', () => {
    expect(lessonForMistake('unsupported').id).toBe('2.1');
    expect(lessonForMistake('bad-capture').id).toBe('2.4');
    expect(lessonForMistake('hanging').id).toBe('2.2');
    expect(lessonForMistake(undefined).id).toBe('2.2');
  });
});

describe('révision espacée', () => {
  const item = { id: 'g1:8', fen: 'W:W32,45:B5,23', best: '32-27', source: 'game' as const, ref: 'g1' };

  it('une position ratée revient le lendemain, puis 3 jours et 7 jours plus tard', () => {
    const store = new ReviewStore(new MemoryStorage());
    store.add(item, '2026-12-07');
    expect(store.due('2026-12-07')).toHaveLength(0);
    expect(store.due('2026-12-08')).toHaveLength(1);
    store.answer(item.id, true, '2026-12-08'); // 1er rappel réussi
    expect(store.all()[0].due).toBe('2026-12-11');
    store.answer(item.id, true, '2026-12-11'); // 2e
    expect(store.all()[0].due).toBe('2026-12-18');
  });

  it('elle sort de la liste quand elle est trouvée du premier coup après le dernier rappel', () => {
    const store = new ReviewStore(new MemoryStorage());
    store.add(item, '2026-12-07');
    store.answer(item.id, true, '2026-12-08');
    store.answer(item.id, true, '2026-12-11');
    store.answer(item.id, true, '2026-12-18');
    expect(store.all()).toHaveLength(0);
  });

  it('un échec la renvoie au lendemain, sans pénalité', () => {
    const store = new ReviewStore(new MemoryStorage());
    store.add(item, '2026-12-07');
    store.answer(item.id, true, '2026-12-08');
    store.answer(item.id, false, '2026-12-11');
    expect(store.all()[0]).toMatchObject({ box: 0, due: '2026-12-12' });
  });

  it('une même position ajoutée deux fois reste unique ; un stockage abîmé ne casse rien', () => {
    const storage = new MemoryStorage();
    const store = new ReviewStore(storage);
    store.add(item, '2026-12-07');
    store.add(item, '2026-12-09');
    expect(store.all()).toHaveLength(1);
    storage.setItem(REVIEW_KEY, 'pas du json');
    expect(new ReviewStore(storage).all()).toEqual([]);
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
  });
});

describe('le jardin : fleurs, série', () => {
  it('chaque mission faite fait éclore une fleur, une seule fois par jour', () => {
    const store = new GardenStore(new MemoryStorage());
    expect(store.complete('learn', undefined, '2026-12-07').bloomed).toBe(true);
    expect(store.complete('learn', undefined, '2026-12-07').bloomed).toBe(false);
    const { garden } = store.complete('play', 'g1', '2026-12-07');
    expect(missionsDone(garden, '2026-12-07')).toEqual(['learn', 'play']);
    expect(totalFlowers(garden)).toBe(2);
    expect(garden.days['2026-12-07'].play).toBe('g1');
  });

  it('une seule mission suffit pour garder la série ; elle tient jusqu’à la fin de la journée', () => {
    const store = new GardenStore(new MemoryStorage());
    store.complete('review', undefined, '2026-12-05');
    store.complete('learn', undefined, '2026-12-06');
    const garden = store.get();
    expect(streak(garden, '2026-12-06')).toBe(2);
    expect(streak(garden, '2026-12-07')).toBe(2); // rien aujourd'hui, mais la journée n'est pas finie
    expect(streak(garden, '2026-12-08')).toBe(0);
    expect(weekFlowers(garden, '2026-12-07')).toBe(2);
    expect(weekFlowers(garden, '2026-12-20')).toBe(0);
  });

  it('un stockage abîmé redonne un jardin vide', () => {
    const storage = new MemoryStorage();
    storage.setItem(GARDEN_KEY, '{oups');
    expect(new GardenStore(storage).get().days).toEqual({});
  });
});

describe('bilan : conseil final', () => {
  const OPTS = { maxDepth: 6, minDepth: 4 };
  const analyzed = (fen: string, move: string, ply: number): MoveAnalysis => {
    const pos = parseFEN(fen);
    return { ...analyzeMove(pos, parseMove(pos, move)!, OPTS), ply, moveNumber: Math.floor(ply / 2) + 1 };
  };
  const gameOf = (moves: MoveAnalysis[]): GameAnalysis => ({ version: 1, rules: 2, sides: [WHITE], moves, summary: summarize(moves) });

  it('sans erreur : pas de leçon, on renvoie vers le niveau au-dessus', () => {
    const a = adviceFor(gameOf([analyzed('W:W32,45:B5,23', '32-27', 0)]));
    expect(a.lesson).toBeNull();
    expect(a.text).toContain('niveau au-dessus');
  });

  it('avec des pions laissés en prise : la leçon « Regarder la réponse adverse »', () => {
    const a = adviceFor(gameOf([analyzed('W:W32,45:B5,23', '32-28', 0)]));
    expect(a.lesson?.id).toBe('2.2');
    expect(a.text).toContain('Regarder la réponse adverse');
    expect(a.text).toContain('1 fois');
  });
});
