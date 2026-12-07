import { categoryQueue, type CategoryId, type Exercise, type ExerciseResult } from '../exercises/exercises';
import { LESSONS, type Lesson } from './rules';

/**
 * Parcours « Apprendre » en 6 étapes : les règles, puis cinq thèmes d'exercices tirés des propres
 * erreurs du joueur. Les positions d'ouverture sont rangées avec la défense : elles se jouent
 * avec le même réflexe (garder ses pions groupés).
 */
export type PathStepId = 'rules' | 'traps' | 'reply' | 'captures' | 'defense' | 'endgame';

export interface PathStepInfo {
  id: PathStepId;
  title: string;
  text: string;
  /** Thèmes d'exercices de l'étape (vide pour les règles). */
  categories: CategoryId[];
}

export const PATH: PathStepInfo[] = [
  { id: 'rules', title: 'Les règles', text: 'Le damier, la prise, la dame : des leçons avec le damier à toucher.', categories: [] },
  { id: 'traps', title: 'Repérer les pièges', text: 'Trouve le coup qui évite une prise.', categories: ['traps'] },
  { id: 'reply', title: 'Réponse adverse', text: 'Liste ce que l’adversaire peut prendre.', categories: ['reply'] },
  { id: 'captures', title: 'Prises multiples', text: 'Rafles et prise majoritaire.', categories: ['captures'] },
  { id: 'defense', title: 'Défense', text: 'Garder sa structure sous pression, dès l’ouverture.', categories: ['defense', 'opening'] },
  { id: 'endgame', title: 'Finales', text: 'Dames volantes, finales gagnées.', categories: ['endgame'] },
];

export interface PathStep extends PathStepInfo {
  /** Nombre de leçons ou de positions de l'étape. */
  total: number;
  /** Leçons terminées ou positions réussies. */
  done: number;
}

/** Première leçon du guide pas encore terminée (null quand toutes le sont). */
export function nextLesson(lessonsDone: readonly number[]): Lesson | null {
  return LESSONS.find((l) => !lessonsDone.includes(l.n)) ?? null;
}

/** Avancement de chaque étape du parcours. */
export function pathProgress(
  exercises: readonly Exercise[],
  results: ReadonlyMap<string, ExerciseResult>,
  lessonsDone: readonly number[],
): PathStep[] {
  return PATH.map((step) => {
    if (step.id === 'rules') return { ...step, total: LESSONS.length, done: LESSONS.filter((l) => lessonsDone.includes(l.n)).length };
    const list = exercises.filter((e) => step.categories.includes(e.category));
    return { ...step, total: list.length, done: list.filter((e) => results.get(e.id)?.solved).length };
  });
}

/** Positions d'une étape à travailler : non réussies d'abord, puis les réussies (pour réviser). */
export function stepQueue(
  step: PathStepInfo,
  exercises: readonly Exercise[],
  results: ReadonlyMap<string, ExerciseResult>,
): Exercise[] {
  const all = step.categories.flatMap((c) => categoryQueue(exercises, results, c));
  const solved = (e: Exercise) => (results.get(e.id)?.solved ? 1 : 0);
  return all.sort((a, b) => solved(a) - solved(b) || b.loss - a.loss);
}

/** Étape à mettre en avant : les règles tant qu'elles ne sont pas finies, sinon la première étape commencée à finir. */
export function currentStep(steps: readonly PathStep[]): PathStepId {
  const rules = steps.find((s) => s.id === 'rules');
  if (rules && rules.done < rules.total) return 'rules';
  const started = steps.find((s) => s.id !== 'rules' && s.total > 0 && s.done < s.total);
  return started?.id ?? 'rules';
}
