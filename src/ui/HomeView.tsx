import guirlandeSrc from '../assets/guirlande.png';
import { LEVELS } from '../ai/levels';
import { LESSONS } from '../learn/rules';
import { PROMOTE_WINDOW, PROMOTE_WINS, type DailyPlan, type LevelAdvice } from '../progress/coachPlan';
import type { LevelInfo } from '../progress/xp';
import { outcomeOf } from '../progress/xp';
import type { SavedGame } from '../storage/games';
import { GENERAL_TIPS } from './coach';
import { LevelRing, xpText } from './components';

export interface HomeViewProps {
  name: string;
  level: LevelInfo | null;
  advice: LevelAdvice;
  plan: DailyPlan;
  /** Jours d'affilée avec une partie ou un exercice. */
  streak: number;
  lessonsDone: number;
  /** Une partie est commencée et pas terminée. */
  ongoing: boolean;
  lastGame?: SavedGame;
  onContinue: () => void;
  onPlayAdvised: () => void;
  onChooseGame: () => void;
  onDailyExercise: () => void;
  onRules: () => void;
  onLastGame: () => void;
}

function lastGameText(g: SavedGame): string {
  if (g.mode === 'pvp') return 'Partie à deux joueurs';
  const o = outcomeOf(g);
  const level = LEVELS[g.level].label.toLowerCase();
  if (o === 'win') return `Victoire contre l’ordinateur (${level})`;
  if (o === 'draw') return `Match nul contre l’ordinateur (${level})`;
  return `Défaite contre l’ordinateur (${level})`;
}

function adviceText(a: LevelAdvice): string {
  if (!a.next) return 'Tu affrontes l’adversaire le plus fort. Continue à t’entraîner pour gagner plus souvent !';
  const left = PROMOTE_WINS - a.wins;
  return `Gagne ${PROMOTE_WINS} de tes ${PROMOTE_WINDOW} dernières parties pour passer au niveau ${LEVELS[a.next].label}. Encore ${left} victoire${left > 1 ? 's' : ''} !`;
}

function Step({ done, title, text, action, onClick }: { done: boolean; title: string; text: string; action?: string; onClick?: () => void }) {
  return (
    <div className={`home-step ${done ? 'done' : ''}`}>
      <span className="home-check" aria-hidden="true">
        {done ? '✓' : ''}
      </span>
      <span className="home-step-text">
        <b>{title}</b>
        <span>{text}</span>
      </span>
      {!done && action && onClick && (
        <button type="button" className="gold-btn" onClick={onClick}>
          {action}
        </button>
      )}
    </div>
  );
}

/** Page d'accueil : ce qu'il y a à faire aujourd'hui, en un coup d'œil. */
export function HomeView(p: HomeViewProps) {
  const rulesDone = p.lessonsDone >= LESSONS.length;
  const steps = [!rulesDone, true, p.plan.exerciseAvailable].filter(Boolean).length;
  const done = (p.plan.played ? 1 : 0) + (p.plan.exerciseAvailable && p.plan.exercise ? 1 : 0);
  const tip = GENERAL_TIPS[new Date().getDate() % GENERAL_TIPS.length];

  return (
    <div className="page home-page">
      <header className="an-header home-header">
        <h1>BONJOUR {p.name.toUpperCase()}</h1>
        <span className="an-sub">
          {p.streak > 0 ? `${p.streak} jour${p.streak > 1 ? 's' : ''} d’entraînement de suite, bravo !` : 'Prêt pour ton entraînement ?'}
        </span>
        <img className="an-garland" src={guirlandeSrc} alt="" />
      </header>

      <section className="an-card home-hero">
        {p.ongoing ? (
          <>
            <span className="pr-tile-label">Ta partie t’attend</span>
            <h2>Reprends là où tu t’étais arrêté</h2>
            <button type="button" className="start-btn" onClick={p.onContinue}>
              Continuer la partie
            </button>
          </>
        ) : (
          <>
            <span className="pr-tile-label">Jouer</span>
            <h2>Une partie contre l’ordinateur</h2>
            <p>
              Adversaire conseillé pour toi : <b>{LEVELS[p.advice.level].label}</b>. Le coach te donne des conseils pendant la partie,
              puis un bilan à la fin.
            </p>
            <button type="button" className="start-btn" onClick={p.onPlayAdvised}>
              Jouer
            </button>
          </>
        )}
        <button type="button" className="link-btn" onClick={p.onChooseGame}>
          Choisir un autre adversaire, ou jouer à deux
        </button>
      </section>

      <div className="home-grid">
        <section className="an-card home-today">
          <h2>Ton entraînement du jour</h2>
          <span className="an-meta">
            {done} sur {steps} fait{done > 1 ? 's' : ''} aujourd’hui
          </span>
          {!rulesDone && (
            <Step
              done={false}
              title="Apprendre les règles"
              text={`${p.lessonsDone} leçon${p.lessonsDone > 1 ? 's' : ''} sur ${LESSONS.length} · environ 5 minutes`}
              action={p.lessonsDone ? 'Continuer' : 'Commencer'}
              onClick={p.onRules}
            />
          )}
          <Step
            done={p.plan.played}
            title="Jouer une partie"
            text={p.plan.played ? 'Fait ! Regarde le bilan pour voir ce que tu peux améliorer.' : 'Contre l’ordinateur, à ton niveau.'}
            action="Jouer"
            onClick={p.ongoing ? p.onContinue : p.onPlayAdvised}
          />
          {p.plan.exerciseAvailable ? (
            <Step
              done={p.plan.exercise}
              title="Réussir un exercice"
              text={p.plan.exercise ? 'Fait ! Tu as corrigé une de tes erreurs.' : 'Une position tirée de tes propres erreurs : trouve le bon coup.'}
              action="S’entraîner"
              onClick={p.onDailyExercise}
            />
          ) : (
            <Step
              done={false}
              title="Réussir un exercice"
              text="Les exercices apparaissent après tes premières parties : ils viennent de tes propres erreurs."
            />
          )}
        </section>

        <section className="an-card home-level">
          <h2>Ton niveau</h2>
          <div className="home-level-row">
            <LevelRing size={64} stroke={6} label={p.level ? String(p.level.level) : '–'} fraction={p.level ? p.level.inLevel / p.level.span : 0} />
            <p>
              {p.level
                ? `Niveau ${p.level.level} · encore ${xpText(p.level.toNext)} points d’expérience pour le niveau ${p.level.level + 1}.`
                : 'Ton niveau monte à chaque partie et à chaque exercice réussi (crée ton compte dans Profil pour le voir).'}
            </p>
          </div>
          <p className="an-meta">{adviceText(p.advice)}</p>
        </section>

        <section className="an-card home-last">
          <h2>Ta dernière partie</h2>
          {p.lastGame ? (
            <>
              <p>{lastGameText(p.lastGame)}</p>
              <button type="button" className="gold-btn" onClick={p.onLastGame}>
                Voir le bilan avec le coach
              </button>
            </>
          ) : (
            <p className="an-empty">Pas encore de partie terminée.</p>
          )}
        </section>

        <section className="an-card home-tip">
          <h2>Le conseil du jour</h2>
          <p>{tip}</p>
          {rulesDone && (
            <button type="button" className="link-btn" onClick={p.onRules}>
              Revoir les règles du jeu
            </button>
          )}
        </section>
      </div>
    </div>
  );
}
