import { describe, expect, it } from 'vitest';
import { starsFor, type ExerciseResult } from '../src/ui/v3/ExercisePlayer';
import { lessonPassed, lessonStars, CATCHUP_EXERCISES, EXAM_EXERCISES, LESSON_EXERCISES } from '../src/ui/v3/LessonPlayer';

const r = (stars: number, opts: Partial<ExerciseResult> = {}): ExerciseResult => ({
  exercise: {} as ExerciseResult['exercise'],
  stars,
  errors: 0,
  hinted: false,
  solved: true,
  ...opts,
});

describe('étoiles et réussite d’une leçon', () => {
  it('3 étoiles du premier coup, une de moins par erreur ou par indice, jamais moins de 1', () => {
    expect(starsFor(0, false)).toBe(3);
    expect(starsFor(1, false)).toBe(2);
    expect(starsFor(0, true)).toBe(2);
    expect(starsFor(1, true)).toBe(1);
    expect(starsFor(5, true)).toBe(1);
  });

  it('leçon réussie : 3 exercices sur 4 au moins (2 étoiles ou plus), au plus un indice', () => {
    expect(LESSON_EXERCISES).toBe(4);
    expect(lessonPassed([r(3), r(3), r(2), r(1)])).toBe(true);
    expect(lessonPassed([r(3), r(2), r(1), r(1)])).toBe(false);
    expect(lessonPassed([r(3), r(3), r(3), r(3, { solved: false })])).toBe(true);
    expect(lessonPassed([r(2, { hinted: true }), r(2, { hinted: true }), r(3), r(3)])).toBe(false);
  });

  it('étoiles de la leçon : la moyenne, de 1 à 3', () => {
    expect(lessonStars([r(3), r(3), r(3), r(3)])).toBe(3);
    expect(lessonStars([r(3), r(2), r(2), r(2)])).toBe(2);
    expect(lessonStars([r(1), r(1), r(2), r(1, { solved: false })])).toBe(1);
  });

  it('épreuve : 10 exercices ; rattrapage de 3 exercices', () => {
    expect(EXAM_EXERCISES).toBe(10);
    expect(CATCHUP_EXERCISES).toBe(3);
  });
});
