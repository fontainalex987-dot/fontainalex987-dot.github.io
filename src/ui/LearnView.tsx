import { useMemo } from 'react';
import guirlandeSrc from '../assets/guirlande.png';
import { dailySet, type Exercise, type ExerciseResult } from '../exercises/exercises';
import { currentStep, nextLesson, pathProgress, stepQueue, type PathStep } from '../learn/path';
import { LESSONS } from '../learn/rules';
import { XP_EXERCISE } from '../progress/xp';

export interface LearnViewProps {
  exercises: Exercise[];
  results: ReadonlyMap<string, ExerciseResult>;
  lessonsDone: readonly number[];
  /** Parties terminées en attente d'analyse (les exercices en viennent). */
  pendingAnalyses: number;
  /** Ouvre le guide des règles à la prochaine leçon. */
  onLessons: () => void;
  onStart: (queue: Exercise[], title: string) => void;
  onPlay: () => void;
}

const METHOD = [
  'Que peut prendre l’adversaire ?',
  'Ai-je une prise obligatoire ?',
  'Et après sa réponse ?',
];

/** Texte de l'avancement d'une étape (« 7 leçons · 3 faites », « 2 / 5 réussies »). */
function progressText(step: PathStep, lessonsDone: readonly number[]): string {
  if (step.id === 'rules') {
    const next = nextLesson(lessonsDone);
    const base = `${step.total} leçons · ${step.done} faite${step.done > 1 ? 's' : ''}`;
    return next ? `${base} · reprends à la ${next.n}` : `${base} · terminé`;
  }
  if (step.total === 0) return 'Les positions viendront de tes parties';
  return `${step.done} / ${step.total} réussie${step.total > 1 ? 's' : ''}`;
}

/** « Apprendre » : la prochaine leçon, le parcours en 6 étapes et la méthode avant chaque coup. */
export function LearnView({ exercises, results, lessonsDone, pendingAnalyses, onLessons, onStart, onPlay }: LearnViewProps) {
  const steps = useMemo(() => pathProgress(exercises, results, lessonsDone), [exercises, results, lessonsDone]);
  const current = currentStep(steps);
  const daily = useMemo(() => dailySet(exercises, results), [exercises, results]);
  const lesson = nextLesson(lessonsDone);

  return (
    <div className="page learn-page">
      <header className="an-header">
        <h1>APPRENDRE</h1>
        <span className="an-sub">Un pas après l’autre : suis le parcours</span>
        <img className="an-garland" src={guirlandeSrc} alt="" />
      </header>

      <section className="an-card learn-hero">
        <span className="pr-tile-label">Reprends ici</span>
        {lesson ? (
          <>
            <h2>
              Leçon {lesson.n} · {lesson.title}
            </h2>
            <p>{lesson.text[0]} 5 minutes, avec le damier à toucher.</p>
            <button type="button" className="start-btn" onClick={onLessons}>
              {lessonsDone.length ? 'Continuer la leçon' : 'Commencer la première leçon'}
            </button>
          </>
        ) : daily ? (
          <>
            <h2>Exercice du jour · {daily.category.title}</h2>
            <p>
              {daily.exercises.length} position{daily.exercises.length > 1 ? 's' : ''} tirée{daily.exercises.length > 1 ? 's' : ''} de tes
              parties · environ {daily.exercises.length * 2} minutes · +{XP_EXERCISE} XP par position réussie.
            </p>
            <button type="button" className="start-btn" onClick={() => onStart(daily.exercises, `Exercice du jour · ${daily.category.title}`)}>
              Commencer
            </button>
          </>
        ) : (
          <>
            <h2>Joue une partie pour trouver tes exercices</h2>
            <p>
              {exercises.length
                ? 'Bravo : toutes les positions tirées de tes erreurs sont réussies. Une nouvelle partie en apportera d’autres.'
                : pendingAnalyses > 0
                  ? `${pendingAnalyses} partie${pendingAnalyses > 1 ? 's' : ''} en cours d’analyse : les positions où tu t’es trompé arrivent.`
                  : 'Les exercices sont les positions de tes parties où tu as joué trop vite : tu cherches le bon coup.'}
            </p>
            <button type="button" className="start-btn" onClick={onPlay}>
              Jouer une partie
            </button>
          </>
        )}
        {lesson && lessonsDone.length > 0 && (
          <span className="an-meta">
            {lessonsDone.length} leçon{lessonsDone.length > 1 ? 's' : ''} sur {LESSONS.length} terminée{lessonsDone.length > 1 ? 's' : ''}.
          </span>
        )}
      </section>

      <section className="an-card learn-path">
        <h2>Ton parcours</h2>
        <ol className="path-steps">
          {steps.map((step, i) => {
            const queue = step.id === 'rules' ? [] : stepQueue(step, exercises, results);
            const action =
              step.id === 'rules' ? onLessons : queue.length ? () => onStart(queue, step.title) : undefined;
            const body = (
              <>
                <span className="path-num">{step.total > 0 && step.done === step.total ? '✓' : i + 1}</span>
                <strong>{step.title}</strong>
                <span className="path-text">{step.text}</span>
                <span className="path-progress">{progressText(step, lessonsDone)}</span>
              </>
            );
            return (
              <li key={step.id}>
                {action ? (
                  <button type="button" className={`path-step ${step.id === current ? 'current' : ''}`} onClick={action}>
                    {body}
                  </button>
                ) : (
                  <div className={`path-step ${step.id === current ? 'current' : ''}`}>{body}</div>
                )}
              </li>
            );
          })}
        </ol>
      </section>

      <section className="an-card learn-method">
        <h2>Ma méthode avant chaque coup</h2>
        <ol>
          {METHOD.map((m, i) => (
            <li key={m}>
              <span className="path-num gold">{i + 1}</span>
              {m}
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}
