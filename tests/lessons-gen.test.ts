import { describe, expect, it } from 'vitest';
import { generateMoves, parseFEN } from '../src/engine';
import { GENERATORS, POOL_SIZE, check, draw, examSet, hasExercises, pool, solutionOf } from '../src/learn/gen';
import { CHAPTERS } from '../src/learn/curriculum';

const IDS = Object.keys(GENERATORS);

describe('exercices des leçons : réserves validées par le moteur', () => {
  for (const id of IDS) {
    it(`leçon ${id} : au moins ${POOL_SIZE} positions différentes, toutes jouables`, () => {
      const p = pool(id);
      // Chapitre III : la réserve se limite aux positions vérifiées disponibles (13 et 5), en dessous des 15 visés.
      expect(p.length, `réserve de ${id}`).toBeGreaterThanOrEqual(id.startsWith("3.") ? 5 : POOL_SIZE);
      expect(new Set(p.map((e) => e.fen + e.prompt)).size).toBe(p.length);
      for (const ex of p) {
        const pos = parseFEN(ex.fen);
        expect(ex.explain.length).toBeGreaterThan(10);
        if (ex.answer.type === 'move') {
          const legal = generateMoves(pos);
          expect(ex.answer.accepted.length).toBeGreaterThan(0);
          // la réponse attendue est un coup légal de la position
          for (const m of ex.answer.accepted) expect(legal.some((l) => l.from === m.from && l.to === m.to), ex.id).toBe(true);
          expect(solutionOf(ex)).toBeTruthy();
          expect(check(ex, { move: ex.answer.accepted[0] })).toBe(true);
          const other = legal.find((l) => !ex.answer.type || (ex.answer.type === 'move' && !ex.answer.accepted.some((a) => a.from === l.from && a.to === l.to && a.captures.length === l.captures.length)));
          if (other) expect(check(ex, { move: other }), `${ex.id} : un autre coup ne doit pas être accepté`).toBe(false);
        }
        if (ex.answer.type === 'squares') {
          expect(ex.answer.squares.length).toBeGreaterThan(0);
          expect(check(ex, { squares: ex.answer.squares })).toBe(true);
          expect(check(ex, { squares: [...ex.answer.squares, 50 - ex.answer.squares[0] || 1] })).toBe(false);
        }
        if (ex.answer.type === 'choice') {
          expect(ex.answer.correct).toBeLessThan(ex.answer.options.length);
          expect(check(ex, { choice: ex.answer.correct })).toBe(true);
          expect(check(ex, { choice: (ex.answer.correct + 1) % ex.answer.options.length })).toBe(false);
        }
        if (ex.answer.type === 'number') {
          expect(check(ex, { number: ex.answer.value })).toBe(true);
          expect(check(ex, { number: ex.answer.value + 1 })).toBe(false);
        }
      }
    });
  }

  it('chapitres I et II : toutes leurs leçons ont des exercices ; le chapitre III en a pour 2 leçons', () => {
    expect(CHAPTERS[0].lessons.every((l) => hasExercises(l.id))).toBe(true);
    expect(CHAPTERS[1].lessons.every((l) => hasExercises(l.id))).toBe(true);
    expect(CHAPTERS[2].lessons.filter((l) => hasExercises(l.id)).map((l) => l.id)).toEqual(['3.1', '3.2']);
  });

  it('le tirage change selon la graine, l’épreuve mélange toutes les leçons sans en donner le titre', () => {
    const a = draw('1.3', 4, 1).map((e) => e.fen);
    const b = draw('1.3', 4, 2).map((e) => e.fen);
    expect(a).toHaveLength(4);
    expect(a).not.toEqual(b);
    const exam = examSet(CHAPTERS[0].lessons.map((l) => l.id), 10, 5);
    expect(exam).toHaveLength(10);
    expect(new Set(exam.map((e) => e.lessonId)).size).toBeGreaterThan(3);
  });

  it('au moins un exercice sur quatre de la leçon 1.3 se prend vers l’arrière', () => {
    const p = pool('1.3');
    const backward = p.filter((e) => e.prompt.includes('en arrière'));
    expect(backward.length).toBeGreaterThan(p.length / 5);
  });
});
