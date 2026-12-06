import { useMemo } from 'react';
import guirlandeSrc from '../assets/guirlande.png';
import {
  categoryProgress,
  categoryQueue,
  dailySet,
  type CategoryId,
  type Exercise,
  type ExerciseResult,
} from '../exercises/exercises';
import { XP_EXERCISE } from '../progress/xp';

export interface AcademyViewProps {
  exercises: Exercise[];
  results: ReadonlyMap<string, ExerciseResult>;
  pendingAnalyses: number;
  /** Thème mis en avant (venu de « Exercices conseillés »). */
  focus?: CategoryId | null;
  onStart: (queue: Exercise[], title: string) => void;
  onPlay: () => void;
}

export function AcademyView({ exercises, results, pendingAnalyses, focus, onStart, onPlay }: AcademyViewProps) {
  const daily = useMemo(() => dailySet(exercises, results), [exercises, results]);
  const progress = useMemo(() => categoryProgress(exercises, results), [exercises, results]);

  return (
    <div className="page academy-page">
      <header className="an-header">
        <h1>ACADÉMIE</h1>
        <span className="an-sub">Rejoue les positions où tu t’es trompé</span>
        <img className="an-garland" src={guirlandeSrc} alt="" />
      </header>

      <section className="an-card ac-daily">
        <span className="pr-tile-label">Exercice du jour</span>
        {daily ? (
          <>
            <h2>{daily.category.title}</h2>
            <p>
              {daily.exercises.length} position{daily.exercises.length > 1 ? 's' : ''} · environ {daily.exercises.length * 2} minutes
              · choisi car c’est ta première source de coups perdus ({daily.open} coup{daily.open > 1 ? 's' : ''} trop rapide
              {daily.open > 1 ? 's' : ''} à corriger).
            </p>
            <span className="ac-xp">+{XP_EXERCISE} XP par position réussie (jusqu’à +{XP_EXERCISE * daily.exercises.length} XP)</span>
            <button type="button" className="start-btn" onClick={() => onStart(daily.exercises, `Exercice du jour · ${daily.category.title}`)}>
              Commencer
            </button>
          </>
        ) : exercises.length ? (
          <p>Bravo : toutes les positions tirées de tes erreurs sont réussies. Joue une partie pour en trouver de nouvelles.</p>
        ) : (
          <>
            <p>
              Les exercices viennent des coups joués trop vite dans tes parties : tu rejoues la position pour trouver le bon coup.
              {pendingAnalyses > 0
                ? ` ${pendingAnalyses} partie${pendingAnalyses > 1 ? 's' : ''} en cours d’analyse…`
                : ' Aucun pour l’instant : joue une partie contre l’ordinateur.'}
            </p>
            <button type="button" className="start-btn" onClick={onPlay}>
              Jouer une partie
            </button>
          </>
        )}
      </section>

      <div className="ac-grid">
        {progress.map(({ category, total, solved }) => (
          <section key={category.id} className={`an-card ac-cat ${focus === category.id ? 'focus' : ''}`}>
            <h2>{category.title}</h2>
            <p>{category.text}</p>
            <div className="pr-xpbar small">
              <div style={{ width: `${total ? (100 * solved) / total : 0}%` }} />
            </div>
            <span className="an-meta">
              {total ? `${solved} / ${total} réussi${solved > 1 ? 's' : ''}` : 'Aucune position de ce type dans tes erreurs'}
            </span>
            <button
              type="button"
              className="gold-btn"
              disabled={!total}
              onClick={() => onStart(categoryQueue(exercises, results, category.id), category.title)}
            >
              {solved === 0 ? 'Commencer' : solved === total ? 'Réviser' : 'Continuer'}
            </button>
          </section>
        ))}
      </div>

      <section className="an-card ac-method">
        <h2>Ma méthode avant chaque coup</h2>
        <ol>
          <li>
            <b>Que peut prendre l’adversaire ?</b> Regarde chaque pion que ton coup laisse sans appui.
          </li>
          <li>
            <b>Ai-je une prise obligatoire ?</b> Vérifie la prise majoritaire avant de choisir.
          </li>
          <li>
            <b>Et après sa réponse ?</b> Imagine sa meilleure réponse, puis ton coup suivant.
          </li>
        </ol>
      </section>
    </div>
  );
}
