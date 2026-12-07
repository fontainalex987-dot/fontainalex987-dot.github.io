import guirlandeSrc from '../assets/guirlande.png';
import { LEVELS } from '../ai/levels';
import type { ClaudeCoach } from '../coach/claudeCoach';
import { PROMOTE_WINDOW, PROMOTE_WINS, type LevelAdvice } from '../progress/coachPlan';
import { objectiveResultText, objectiveText, type LastObjective, type Program } from '../progress/coachProgram';
import type { TodayItem } from '../progress/today';
import type { LevelInfo } from '../progress/xp';
import type { SavedGame } from '../storage/games';
import { LevelRing, xpText } from './components';
import { gameDetail, opponentLabel, resultLabel } from './labels';

export interface HomeViewProps {
  name: string;
  level: LevelInfo | null;
  advice: LevelAdvice;
  /** Le joueur a déjà joué au moins une partie. */
  hasGames: boolean;
  program: Program;
  /** Programme réécrit par Claude pour la dernière partie (null sinon). */
  claude: ClaudeCoach | null;
  /** Objectif fixé avant la dernière partie, et s'il est atteint. */
  lastObjective: LastObjective | null;
  /** Le coach Claude prépare le bilan de la dernière partie. */
  claudeLoading: boolean;
  /** Jours d'affilée avec une partie ou un exercice. */
  streak: number;
  /** « Aujourd'hui · 1 sur 3 ». */
  today: TodayItem[];
  /** Une partie est commencée et pas terminée. */
  ongoing: boolean;
  lastGame?: SavedGame;
  onContinue: () => void;
  onPlayAdvised: () => void;
  onChooseGame: () => void;
  /** Ouvre la prochaine leçon du guide des règles. */
  onLesson: () => void;
  /** Lance les positions tirées des erreurs du joueur. */
  onExercises: () => void;
  onLastGame: () => void;
  /** Ouvre le Profil (créer son compte pour garder sa progression). */
  onProfile: () => void;
}

const DEFAULT_REMINDER = 'Avant chaque coup, regarde ce que l’adversaire peut prendre juste après.';

/** Pourquoi cet adversaire, en une phrase. */
export function adviceReason(a: LevelAdvice, hasGames: boolean): string {
  if (!hasGames) return 'Pour commencer, le coach te propose cet adversaire. Il commente chacun de tes coups.';
  if (!a.next) return 'Tu affrontes l’adversaire le plus fort. Le coach commente chacun de tes coups.';
  if (a.played === 0) return 'D’après tes dernières parties, le coach te propose cet adversaire. Il commente chacun de tes coups.';
  const left = PROMOTE_WINS - a.wins;
  return `Gagne ${PROMOTE_WINS} de tes ${PROMOTE_WINDOW} dernières parties à ce niveau pour passer au suivant : encore ${left} victoire${left > 1 ? 's' : ''}.`;
}

function TodayRow({ done, title, text, action, onClick }: { done: boolean; title: string; text: string; action: string; onClick: () => void }) {
  return (
    <div className={`today-row ${done ? 'done' : ''}`}>
      <span className="home-check" aria-hidden="true">
        {done ? '✓' : ''}
      </span>
      <span className="home-step-text">
        <b>{title}</b>
        <span>{text}</span>
      </span>
      {!done && (
        <button type="button" className="gold-btn" onClick={onClick}>
          {action}
        </button>
      )}
    </div>
  );
}

/** Page d'accueil : une seule action dominante (jouer), le rappel du coach, trois petites cartes. */
export function HomeView(p: HomeViewProps) {
  const prog = p.program;
  const reminder = p.claude?.message ?? (p.claude?.method.length ? p.claude.method[0] : prog.method[0]) ?? DEFAULT_REMINDER;
  const objective = p.lastObjective && p.lastObjective.gameId === prog.afterGameId ? p.lastObjective : null;
  const doneCount = p.today.filter((t) => t.done).length;
  const exercises = prog.exercises.length;

  return (
    <div className="page home-page">
      <header className="an-header home-header">
        <h1>BONJOUR {p.name.toUpperCase()}</h1>
        <span className="an-sub">
          {p.streak > 1 ? `${p.streak} jours d’entraînement de suite, bravo !` : p.hasGames ? 'Une chose à faire : jouer.' : 'On commence par une partie.'}
        </span>
        <img className="an-garland" src={guirlandeSrc} alt="" />
      </header>

      <section className="an-card home-hero">
        <span className="pr-tile-label">{p.ongoing ? 'Ta partie t’attend' : 'Prochaine étape'}</span>
        {p.ongoing ? (
          <>
            <h2>Reprends là où tu t’étais arrêté</h2>
            <div className="home-hero-actions">
              <button type="button" className="start-btn" onClick={p.onContinue}>
                Continuer la partie
              </button>
              <button type="button" className="link-btn" onClick={p.onChooseGame}>
                Commencer une autre partie
              </button>
            </div>
          </>
        ) : (
          <>
            <h2>Une partie contre {LEVELS[p.advice.level].label}</h2>
            <p>{adviceReason(p.advice, p.hasGames)}</p>
            <div className="home-hero-actions">
              <button type="button" className="start-btn" onClick={p.onPlayAdvised}>
                Jouer
              </button>
              <button type="button" className="link-btn" onClick={p.onChooseGame}>
                Choisir un autre adversaire
              </button>
            </div>
          </>
        )}

        <blockquote className="coach-reminder">
          <span className="pr-tile-label">Le coach te rappelle</span>
          <p>« {reminder} »</p>
          {p.claudeLoading && <span className="an-meta">Le coach prépare le bilan de ta dernière partie…</span>}
          {objective && <span className={`an-meta ${objective.check.met ? 'tone-win' : 'tone-loss'}`}>{objectiveResultText(objective)}</span>}
        </blockquote>
      </section>

      <div className="home-grid">
        <section className="an-card home-today">
          <h2>
            Aujourd’hui · {doneCount} sur {p.today.length}
          </h2>
          {p.today.map((t) => {
            if (t.id === 'lesson' && t.lesson)
              return (
                <TodayRow
                  key="lesson"
                  done={t.done}
                  title={`Leçon ${t.lesson.n} : ${t.lesson.title}`}
                  text={t.done ? '5 minutes · terminée' : '5 minutes, avec le damier à toucher'}
                  action="Lancer"
                  onClick={p.onLesson}
                />
              );
            if (t.id === 'exercise')
              return (
                <TodayRow
                  key="exercise"
                  done={t.done}
                  title="Un exercice"
                  text={t.done ? 'Réussi aujourd’hui' : `Corriger tes erreurs · ${exercises} position${exercises > 1 ? 's' : ''}`}
                  action="Lancer"
                  onClick={p.onExercises}
                />
              );
            return (
              <TodayRow
                key="game"
                done={t.done}
                title="Une partie coachée"
                text={t.done ? 'Jouée aujourd’hui' : `Contre ${LEVELS[p.advice.level].label} · objectif : ${objectiveText(prog.objective)}`}
                action={p.ongoing ? 'Continuer' : 'Jouer'}
                onClick={p.ongoing ? p.onContinue : p.onPlayAdvised}
              />
            );
          })}
        </section>

        {p.level ? (
          <section className="an-card home-level">
            <h2>Ton niveau</h2>
            <div className="home-level-row">
              <LevelRing size={72} stroke={7} label={String(p.level.level)} fraction={p.level.inLevel / p.level.span} />
              <p>
                <b>Niveau {p.level.level}</b>
                <br />
                Encore {xpText(p.level.toNext)} XP pour le niveau {p.level.level + 1}. Chaque partie et chaque exercice réussi en rapportent.
              </p>
            </div>
          </section>
        ) : (
          p.hasGames && (
            <section className="an-card home-level">
              <h2>Garde ta progression</h2>
              <p>Crée ton compte pour voir ton niveau et retrouver tes parties sur le PC et le téléphone.</p>
              <button type="button" className="gold-btn" onClick={p.onProfile}>
                Ouvrir mon profil
              </button>
            </section>
          )
        )}

        {p.lastGame && (
          <section className="an-card home-last">
            <h2>Dernière partie</h2>
            <p className="home-last-line">
              <span className={`pill tone-${resultLabel(p.lastGame).tone}`}>{resultLabel(p.lastGame).text}</span>
              <span>
                {gameDetail(p.lastGame).split(' · ')[0]} · {opponentLabel(p.lastGame)}
              </span>
            </p>
            <p className="an-meta">
              {p.lastGame.analysis
                ? p.lastGame.analysis.summary.instinctive > 0
                  ? `${p.lastGame.analysis.summary.instinctive} coup${p.lastGame.analysis.summary.instinctive > 1 ? 's' : ''} à revoir : le coach t’a préparé le détail.`
                  : 'Aucun coup à revoir : belle partie.'
                : 'Le coach analyse la partie…'}
            </p>
            <button type="button" className="gold-btn" onClick={p.onLastGame}>
              Voir le bilan
            </button>
          </section>
        )}
      </div>
    </div>
  );
}
