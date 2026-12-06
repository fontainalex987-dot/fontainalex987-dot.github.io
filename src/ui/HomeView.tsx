import guirlandeSrc from '../assets/guirlande.png';
import { LEVELS } from '../ai/levels';
import { LESSONS } from '../learn/rules';
import type { ClaudeCoach } from '../coach/claudeCoach';
import type { ExerciseResult } from '../exercises/exercises';
import { PROMOTE_WINDOW, PROMOTE_WINS, type LevelAdvice } from '../progress/coachPlan';
import {
  THEME_TITLES,
  objectiveResultText,
  objectiveText,
  themeCount,
  type LastObjective,
  type Program,
} from '../progress/coachProgram';
import type { LevelInfo } from '../progress/xp';
import { outcomeOf } from '../progress/xp';
import type { SavedGame } from '../storage/games';
import { GENERAL_TIPS } from './coach';
import { LevelRing, xpText } from './components';

export interface HomeViewProps {
  name: string;
  level: LevelInfo | null;
  advice: LevelAdvice;
  program: Program;
  /** Programme réécrit par Claude pour la dernière partie (null sinon). */
  claude: ClaudeCoach | null;
  /** Objectif fixé avant la dernière partie, et s'il est atteint. */
  lastObjective: LastObjective | null;
  /** Le coach Claude prépare le bilan de la dernière partie. */
  claudeLoading: boolean;
  results: ReadonlyMap<string, ExerciseResult>;
  /** Jours d'affilée avec une partie ou un exercice. */
  streak: number;
  lessonsDone: number;
  /** Une partie est commencée et pas terminée. */
  ongoing: boolean;
  lastGame?: SavedGame;
  onContinue: () => void;
  onPlayAdvised: () => void;
  onChooseGame: () => void;
  onProgramExercises: () => void;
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

const TREND_TEXT = { better: 'en progrès', worse: 'plus fréquent', same: 'stable' } as const;

/** Le programme de la prochaine séance, préparé par le coach après chaque partie. */
function ProgramCard(p: HomeViewProps & { rulesDone: boolean }) {
  const prog = p.program;
  const why = p.claude?.why ?? prog.why;
  const method = p.claude?.method.length ? p.claude.method : prog.method;
  const solved = prog.exercises.filter((e) => p.results.get(e.id)?.solved).length;
  const objective = p.lastObjective && p.lastObjective.gameId === prog.afterGameId ? p.lastObjective : null;
  const measured = prog.profile.themes.filter((t) => t.errors > 0);
  const n = prog.exercises.length;

  return (
    <section className="an-card home-program">
      <span className="pr-tile-label">Ton programme</span>
      <h2>{prog.title}</h2>
      {objective && <p className={`program-result ${objective.check.met ? 'tone-win' : 'tone-loss'}`}>{objectiveResultText(objective)}</p>}
      {p.claude ? (
        <div className="program-coach">
          <b>Le mot du coach</b>
          <p>{p.claude.message}</p>
        </div>
      ) : (
        p.claudeLoading && <p className="an-meta">Le coach Claude prépare le bilan de ta dernière partie…</p>
      )}
      <p>{why}</p>

      <div className="program-steps">
        {!p.rulesDone && (
          <Step
            done={false}
            title="Apprendre les règles"
            text={`${p.lessonsDone} leçon${p.lessonsDone > 1 ? 's' : ''} sur ${LESSONS.length} · environ 5 minutes`}
            action={p.lessonsDone ? 'Continuer' : 'Commencer'}
            onClick={p.onRules}
          />
        )}
        <Step
          done={n > 0 && solved === n}
          title="1. Corrige tes propres erreurs"
          text={
            n === 0
              ? 'Les exercices apparaissent après tes parties : ce sont les positions où tu t’es trompé.'
              : solved === n
                ? 'Fait ! Tous les exercices de la séance sont réussis.'
                : `${n} position${n > 1 ? 's' : ''} tirée${n > 1 ? 's' : ''} de tes parties${prog.exercisesOtherTheme ? '' : ' sur ce point'} · ${solved} réussie${solved > 1 ? 's' : ''}`
          }
          action="S’entraîner"
          onClick={n > 0 ? p.onProgramExercises : undefined}
        />
        <div className="home-step">
          <span className="home-check" aria-hidden="true" />
          <span className="home-step-text">
            <b>2. La méthode à appliquer</b>
            <ul className="program-method">
              {method.map((m, i) => (
                <li key={i}>{m}</li>
              ))}
            </ul>
          </span>
        </div>
        <Step
          done={false}
          title="3. Ta prochaine partie"
          text={`Objectif : ${objectiveText(prog.objective)} Adversaire : ${LEVELS[prog.game.level].label}, partie coachée.`}
          action={p.ongoing ? 'Continuer' : 'Jouer'}
          onClick={p.ongoing ? p.onContinue : p.onPlayAdvised}
        />
      </div>

      {prog.profile.games > 0 && (
        <details className="program-measured">
          <summary>
            Ce que le coach a mesuré ({prog.profile.games} partie{prog.profile.games > 1 ? 's' : ''})
          </summary>
          <ul>
            <li>{prog.profile.accuracy} % de coups justes en moyenne</li>
            {measured.length ? (
              measured.map((t) => (
                <li key={t.theme}>
                  {THEME_TITLES[t.theme]} : {themeCount(t.theme, t.errors)}
                  {t.trend ? ` · ${TREND_TEXT[t.trend]}` : ''}
                </li>
              ))
            ) : (
              <li>Aucune erreur grave mesurée.</li>
            )}
          </ul>
        </details>
      )}
    </section>
  );
}

/** Page d'accueil : ce qu'il y a à faire aujourd'hui, en un coup d'œil. */
export function HomeView(p: HomeViewProps) {
  const rulesDone = p.lessonsDone >= LESSONS.length;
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
        <ProgramCard {...p} rulesDone={rulesDone} />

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
