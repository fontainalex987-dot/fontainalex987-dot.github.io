import type { StorageLike } from '../storage/games';
import { CHAPTERS, LESSON_COUNT, type ChapterDef, type LessonDef } from './curriculum';

/**
 * Progression dans le programme : leçons terminées (avec leurs étoiles) et épreuves réussies.
 * Un chapitre s'ouvre quand l'épreuve du précédent est réussie (docs/LECONS-ET-EPREUVES.md).
 */
export interface LearnState {
  lessons: Record<string, { stars: number; done: string }>;
  exams: Record<string, { passed: boolean; best: number; done?: string }>;
}

export const LEARN_KEY = 'dames.learn.v1';
export const EMPTY_LEARN: LearnState = { lessons: {}, exams: {} };

export class LearnStore {
  constructor(private readonly storage: StorageLike) {}

  get(): LearnState {
    try {
      const raw = this.storage.getItem(LEARN_KEY);
      if (!raw) return EMPTY_LEARN;
      const p = JSON.parse(raw) as Partial<LearnState>;
      return { lessons: p.lessons ?? {}, exams: p.exams ?? {} };
    } catch {
      return EMPTY_LEARN;
    }
  }

  private save(state: LearnState): LearnState {
    try {
      this.storage.setItem(LEARN_KEY, JSON.stringify(state));
    } catch {
      // stockage plein : la progression compte pour cette session seulement
    }
    return state;
  }

  /** Leçon terminée. On garde la meilleure note d'étoiles (rejouer ne fait jamais perdre d'étoile). */
  completeLesson(id: string, stars: number, today: string = new Date().toISOString()): LearnState {
    const state = this.get();
    const best = Math.max(stars, state.lessons[id]?.stars ?? 0);
    return this.save({ ...state, lessons: { ...state.lessons, [id]: { stars: Math.min(3, Math.max(1, best)), done: state.lessons[id]?.done ?? today } } });
  }

  /** Épreuve : on garde le meilleur score ; réussie une fois, elle le reste. */
  completeExam(chapter: number, score: number, passed: boolean, today: string = new Date().toISOString()): LearnState {
    const state = this.get();
    const key = String(chapter);
    const before = state.exams[key];
    return this.save({
      ...state,
      exams: { ...state.exams, [key]: { passed: Boolean(before?.passed) || passed, best: Math.max(score, before?.best ?? 0), done: before?.done ?? (passed ? today : undefined) } },
    });
  }
}

export type StepState = 'done' | 'now' | 'todo' | 'lock' | 'exam' | 'examdone' | 'examlock';

export interface ChapterStatus {
  chapter: ChapterDef;
  /** Leçons terminées. */
  done: number;
  total: number;
  locked: boolean;
  examDone: boolean;
  /** Toutes les leçons sont faites (l'épreuve est ouverte si le chapitre l'est). */
  lessonsDone: boolean;
}

export function chapterStatus(state: LearnState, chapter: ChapterDef): ChapterStatus {
  const done = chapter.lessons.filter((l) => state.lessons[l.id]).length;
  const prev = CHAPTERS.find((c) => c.n === chapter.n - 1);
  const locked = Boolean(prev) && !state.exams[String(prev!.n)]?.passed;
  return { chapter, done, total: chapter.lessons.length, locked, examDone: Boolean(state.exams[String(chapter.n)]?.passed), lessonsDone: done >= chapter.lessons.length };
}

export function allStatuses(state: LearnState): ChapterStatus[] {
  return CHAPTERS.map((c) => chapterStatus(state, c));
}

/** Étapes d'un chapitre dans l'ordre : ses leçons, puis l'épreuve. */
export function stepsOf(state: LearnState, chapter: ChapterDef): { title: string; state: StepState; stars: number; lesson?: LessonDef }[] {
  const st = chapterStatus(state, chapter);
  const firstTodo = chapter.lessons.findIndex((l) => !state.lessons[l.id]);
  const steps = chapter.lessons.map((lesson, i) => {
    const s: StepState = st.locked ? 'lock' : state.lessons[lesson.id] ? 'done' : i === firstTodo ? 'now' : 'todo';
    return { title: lesson.title, state: s, stars: state.lessons[lesson.id]?.stars ?? 0, lesson };
  });
  const exam: StepState = st.examDone ? 'examdone' : !st.locked && st.lessonsDone ? 'exam' : 'examlock';
  return [...steps, { title: chapter.exam.title.replace(/^Épreuve : /, 'Épreuve du chapitre'), state: exam, stars: 0 }];
}

/** Ce que « Continuer » ouvre : la première leçon pas faite du premier chapitre ouvert, sinon l'épreuve. */
export interface NextStep {
  chapter: ChapterDef;
  lesson?: LessonDef;
  /** Index dans `stepsOf` (l'épreuve est la dernière étape). */
  index: number;
  exam: boolean;
}

export function nextStep(state: LearnState): NextStep | null {
  for (const chapter of CHAPTERS) {
    const st = chapterStatus(state, chapter);
    if (st.locked) return null;
    const i = chapter.lessons.findIndex((l) => !state.lessons[l.id]);
    if (i >= 0) return { chapter, lesson: chapter.lessons[i], index: i, exam: false };
    if (!st.examDone) return { chapter, index: chapter.lessons.length, exam: true };
  }
  return null;
}

export interface Totals {
  lessonsDone: number;
  lessonsTotal: number;
  stars: number;
  starsMax: number;
}

export function totals(state: LearnState): Totals {
  const list = Object.values(state.lessons);
  return { lessonsDone: list.length, lessonsTotal: LESSON_COUNT, stars: list.reduce((n, l) => n + l.stars, 0), starsMax: LESSON_COUNT * 3 };
}
