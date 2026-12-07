import { LESSONS, type Lesson } from '../learn/rules';
import { nextLesson } from '../learn/path';
import type { DailyPlan } from './coachPlan';

/**
 * « Aujourd'hui · 1 sur 3 » (page Accueil) : une leçon, des positions tirées de ses erreurs,
 * une partie coachée. Une étape qui n'a rien à proposer n'est pas affichée.
 */
export interface TodayItem {
  id: 'lesson' | 'exercise' | 'game';
  done: boolean;
  /** Leçon du jour (terminée aujourd'hui, ou la prochaine à faire). */
  lesson?: Lesson;
}

export interface TodayInput {
  lessonsDone: readonly number[];
  /** Jour où chaque leçon a été terminée (numéro de leçon → AAAA-MM-JJ). */
  lessonDays: Readonly<Record<string, string>>;
  today: string;
  plan: DailyPlan;
}

export function todayItems(input: TodayInput): TodayItem[] {
  const items: TodayItem[] = [];
  // Une leçon par jour : celle terminée aujourd'hui reste cochée jusqu'à demain.
  const doneToday = LESSONS.find((l) => input.lessonDays[l.n] === input.today);
  if (doneToday) items.push({ id: 'lesson', done: true, lesson: doneToday });
  else {
    const next = nextLesson(input.lessonsDone);
    if (next) items.push({ id: 'lesson', done: false, lesson: next });
  }
  if (input.plan.exercise) items.push({ id: 'exercise', done: true });
  else if (input.plan.exerciseAvailable) items.push({ id: 'exercise', done: false });
  items.push({ id: 'game', done: input.plan.played });
  return items;
}
