import type { CSSProperties } from 'react';
import { initialPosition } from '../../engine';
import { MISSION_LABELS, type Mission } from '../../progress/garden';
import { Board } from '../Board';
import { Hib, Flame, Icon, c } from './kit';

export interface NextLesson {
  chapterRoman: string;
  chapterTitle: string;
  lessonN: number;
  lessonTitle: string;
  objective: string;
  /** Leçons terminées / total du chapitre. */
  done: number;
  total: number;
}

export interface CoachRemark {
  text: string;
  lessonId: string;
  lessonTitle: string;
}

export interface HomeV3Props {
  name: string;
  /** Jours d'affilée avec au moins une mission. */
  streak: number;
  /** Missions du jardin faites aujourd'hui. */
  garden: Record<Mission, boolean>;
  /** Prochaine leçon ; null quand tout le programme est fait. */
  next: NextLesson | null;
  /** Exercices à revoir aujourd'hui (révision espacée). */
  reviewCount: number;
  /** Une partie est commencée. */
  ongoing: boolean;
  /** Défi du jour (position vérifiée par le moteur) ; null s'il n'y en a pas. */
  challenge: { title: string; goal: string; done: boolean } | null;
  remark: CoachRemark | null;
  onContinue: () => void;
  onLearn: () => void;
  onReview: () => void;
  onPlay: () => void;
  onResume: () => void;
  onChallenge: () => void;
  onLesson: (id: string) => void;
  onInvite: () => void;
  invited: boolean;
}

const MINI_BOARD = { '--board': '210px' } as CSSProperties;
const NO = new Set<number>();

function greeting(): string {
  const h = new Date().getHours();
  return h < 5 || h >= 18 ? 'Bonsoir,' : 'Bonjour,';
}

/** Accueil V3 : une seule action dominante (Continuer), puis le jardin du jour. */
export function HomeV3(p: HomeV3Props) {
  const done = (Object.keys(p.garden) as Mission[]).filter((m) => p.garden[m]).length;
  const pct = p.next && p.next.total ? (100 * p.next.done) / p.next.total : 0;

  return (
    <div className={c('wv')}>
      <div className={c('hello')}>
        <div>
          <small>{greeting()}</small>
          <h1 className={c('t cz')}>{p.name}</h1>
        </div>
        <div className={c('row')} style={{ gap: 10 }}>
          <span className={c('pill')} title="Jours d'affilée avec au moins une mission">
            <Flame />
            {p.streak} jour{p.streak > 1 ? 's' : ''}
          </span>
          <span className={c('pill')} title="Fleurs écloses aujourd'hui">
            <Hib size={22} />
            {done}/3
          </span>
        </div>
      </div>

      <section className={c('hero card glass')}>
        <div className={c('stack')} style={{ gap: 14 }}>
          {p.next ? (
            <>
              <span className={c('kick')}>
                Continuer · Chapitre {p.next.chapterRoman} · Leçon {p.next.lessonN}
              </span>
              <h2 className={c('t cz')} style={{ fontSize: 30 }}>
                {p.next.lessonTitle}
              </h2>
              <p className={c('s')}>
                {p.next.objective} Démonstration puis 3 exercices, environ <span className={c('plong')}>6 minutes</span>
                <span className={c('mshort')}>6 min</span>.
              </p>
              <div className={c('chapbar')}>
                <span>{p.next.chapterTitle}</span>
                <div className={c('bar')}>
                  <i style={{ width: `${pct}%` }} />
                </div>
                <span>
                  {p.next.done} / {p.next.total}
                </span>
              </div>
              <div>
                <button type="button" className={c('btn big')} onClick={p.onContinue}>
                  Continuer <Icon name="arrow" />
                </button>
              </div>
            </>
          ) : (
            <>
              <span className={c('kick')}>Programme terminé</span>
              <h2 className={c('t cz')} style={{ fontSize: 30 }}>
                Joue contre le niveau au-dessus
              </h2>
              <p className={c('s')}>Tu as fini toutes les leçons. Le meilleur entraînement, maintenant, c’est une partie avec le coach.</p>
              <div>
                <button type="button" className={c('btn big')} onClick={p.onPlay}>
                  Jouer <Icon name="arrow" />
                </button>
              </div>
            </>
          )}
        </div>
        <div className={c('bhost')} style={MINI_BOARD} aria-hidden="true">
          <Board
            position={initialPosition()}
            selectedPath={[]}
            targets={NO}
            pendingCaptures={NO}
            mustCaptureFrom={NO}
            hintSquare={null}
            lastMove={null}
            flipped={false}
            showNumbers={false}
            disabled
            onSquareClick={() => {}}
          />
        </div>
      </section>

      <section className={c('card glass')} style={{ marginTop: 18 }}>
        <h3 className={c('t cz')}>Ton jardin du jour</h3>
        <p className={c('s')} style={{ margin: '4px 0 14px' }}>
          Fais fleurir les 3 hibiscus. Un seul suffit pour garder ta série.
        </p>
        <div className={c('garden')}>
          <Gd mission="learn" on={p.garden.learn} sub="1 leçon ou le défi" action="Commencer" onClick={p.onLearn} />
          <Gd
            mission="review"
            on={p.garden.review}
            sub={p.reviewCount > 0 ? `${p.reviewCount} exercice${p.reviewCount > 1 ? 's' : ''} à revoir · 2 min` : 'Rien à revoir aujourd’hui'}
            action={p.reviewCount > 0 ? 'Réviser' : undefined}
            onClick={p.onReview}
          />
          <Gd mission="play" on={p.garden.play} sub="1 partie avec le coach" action="Jouer" onClick={p.onPlay} />
        </div>
      </section>

      {p.ongoing && (
        <section className={c('card glass row')} style={{ marginTop: 18, gap: 14 }}>
          <div style={{ flex: 1 }}>
            <b>Ta partie t’attend</b>
            <p className={c('s')} style={{ fontSize: 14 }}>
              Reprends là où tu t’étais arrêté.
            </p>
          </div>
          <button type="button" className={c('btn ghost')} style={{ height: 44 }} onClick={p.onResume}>
            Reprendre
          </button>
        </section>
      )}

      <div className={c('grid2')} style={{ marginTop: 18 }}>
        {p.challenge && (
          <section className={c('card glass row')} style={{ gap: 18, alignItems: 'center' }}>
            <div className={c('stack')} style={{ gap: 8, flex: 1 }}>
              <span className={c('kick')}>Défi du jour</span>
              <h3 className={c('t cz')}>{p.challenge.title}</h3>
              <p className={c('s')}>{p.challenge.goal}</p>
              <div>
                <button type="button" className={c('btn ghost')} style={{ height: 44 }} onClick={p.onChallenge}>
                  {p.challenge.done ? 'Refaire' : 'Relever'}
                </button>
              </div>
            </div>
          </section>
        )}
        <section className={c('card glass stack')} style={{ gap: 10 }}>
          <h3 className={c('t cz')}>Tes frères cette semaine</h3>
          <p className={c('s')}>Chacun joue avec son compte. Le classement compte les fleurs de la semaine : l’effort, pas la force.</p>
          <div>
            <button type="button" className={c('btn ghost')} style={{ height: 44 }} onClick={p.onInvite}>
              {p.invited ? 'Lien copié' : 'Inviter un frère'}
            </button>
          </div>
        </section>
      </div>

      {p.remark && (
        <section className={c('card glass row')} style={{ marginTop: 18, gap: 16, alignItems: 'flex-start' }}>
          <Hib size={38} />
          <div className={c('stack')} style={{ gap: 8, flex: 1 }}>
            <span className={c('kick')}>Ton coach a remarqué</span>
            <p className={c('s')} style={{ color: 'var(--v3-ink)' }}>
              {p.remark.text}
            </p>
            <div>
              <button type="button" className={c('btn ghost')} style={{ height: 44 }} onClick={() => p.onLesson(p.remark!.lessonId)}>
                Revoir « {p.remark.lessonTitle} »
              </button>
            </div>
          </div>
        </section>
      )}
    </div>
  );
}

function Gd({ mission, on, sub, action, onClick }: { mission: Mission; on: boolean; sub: string; action?: string; onClick: () => void }) {
  return (
    <div className={c(`gd ${on ? 'on' : 'off'}`)}>
      <svg className="v3-f" viewBox="0 0 64 64" aria-hidden="true" width="62" height="62">
        <use href="#hib" width="64" height="64" />
      </svg>
      <b>{MISSION_LABELS[mission]}</b>
      <small>{sub}</small>
      {on ? (
        <span className={c('ok')}>Fleuri ✓</span>
      ) : (
        action && (
          <button type="button" className={c('btn ghost')} onClick={onClick}>
            {action}
          </button>
        )
      )}
    </div>
  );
}
