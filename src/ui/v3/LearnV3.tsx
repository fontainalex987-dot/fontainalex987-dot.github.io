import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import marbleSrc from '../../assets/marbre-clair.jpg';
import type { ChapterStatus, StepState, Totals } from '../../learn/progress';
import { Hib, Icon, Medal, Star, Stars, c } from './kit';

export interface MapStep {
  title: string;
  state: StepState;
  stars: number;
}

export interface LearnV3Props {
  statuses: ChapterStatus[];
  totals: Totals;
  /** Chapitre affiché (index dans `statuses`). */
  current: number;
  onChapter: (index: number) => void;
  steps: MapStep[];
  /** Étape sélectionnée (null = celle en cours). */
  selected: number | null;
  onSelect: (index: number) => void;
  /** Ouvre la leçon ou l'épreuve de l'étape. */
  onOpen: (index: number) => void;
  /** « Je connais déjà : passer l'épreuve directement ». */
  onSkipToExam: () => void;
  reviewCount: number;
  onReview: () => void;
  mobile: boolean;
}

const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII'];

function rng(seed: number): () => number {
  let s = seed * 9301 + 49297;
  return () => {
    s = (s * 9301 + 49297) % 233280;
    return s / 233280;
  };
}

function catmull(p: { x: number; y: number }[]): string {
  let d = `M${p[0].x.toFixed(1)} ${p[0].y.toFixed(1)}`;
  for (let i = 0; i < p.length - 1; i++) {
    const p0 = p[i - 1] ?? p[i];
    const p1 = p[i];
    const p2 = p[i + 1];
    const p3 = p[i + 2] ?? p2;
    d += ` C${(p1.x + (p2.x - p0.x) / 6).toFixed(1)} ${(p1.y + (p2.y - p0.y) / 6).toFixed(1)} ${(p2.x - (p3.x - p1.x) / 6).toFixed(1)} ${(p2.y - (p3.y - p1.y) / 6).toFixed(1)} ${p2.x.toFixed(1)} ${p2.y.toFixed(1)}`;
  }
  return d;
}

const NOW: StepState[] = ['now'];

interface Layout {
  W: number;
  H: number;
  P: { x: number; y: number }[];
  d: string;
  lit: string | null;
  RW: number;
  nowIndex: number;
  aurora: { x: number; y: number; r: number; gold: boolean }[];
  deco: { x: number; y: number; size: number; far: boolean; rot: number }[];
}

/** Calcule le tracé de la carte : même dessin pour un chapitre donné (une graine par chapitre). */
function layoutOf(steps: MapStep[], chapter: number, width: number, mobile: boolean, locked: boolean, examDone: boolean): Layout {
  const n = steps.length;
  const R = rng(chapter * 7 + 3);
  const W = Math.min(width || 600, mobile ? 560 : 760);
  const step = mobile ? 116 : 128;
  const topPad = mobile ? 190 : 220;
  const botPad = mobile ? 170 : 130;
  const H = topPad + (n - 1) * step + botPad;
  const amp = Math.min(W * 0.2, mobile ? 90 : 140);
  const ph = R() * 6;
  const P = steps.map((_, i) => ({ x: W / 2 + amp * Math.sin(i * 1.0 + ph), y: H - botPad - i * step }));
  P[n - 1].x = W / 2;
  const road = [{ x: P[0].x + (P[0].x < W / 2 ? -30 : 30), y: H + 40 }, ...P, { x: W / 2, y: P[n - 1].y - 60 }];
  const d = catmull(road);
  const RW = mobile ? 38 : 48;
  const done = steps.filter((s) => s.state === 'done').length;
  const nowIndex = locked ? 0 : Math.min(steps.findIndex((s) => NOW.includes(s.state)) >= 0 ? steps.findIndex((s) => NOW.includes(s.state)) : done, n - 1);
  const doneN = locked ? 0 : examDone ? n : nowIndex;
  const litPts = [road[0], ...P.slice(0, doneN + (examDone ? 0 : 1))];
  const lit = litPts.length > 1 ? catmull(litPts) : null;

  const aurora: Layout['aurora'] = [];
  for (let i = 0; i < Math.ceil(n / 2) + 2; i++) aurora.push({ x: R() * W, y: R() * H, r: 180 + R() * 200, gold: !(R() < 0.7) });

  // Hibiscus en décor, loin du chemin et des étiquettes.
  const samp: { x: number; y: number }[] = [];
  if (typeof document !== 'undefined') {
    const tmp = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    tmp.setAttribute('d', d);
    const total = tmp.getTotalLength();
    for (let l = 0; l < total; l += 24) {
      const q = tmp.getPointAtLength(l);
      samp.push({ x: q.x, y: q.y });
    }
  }
  const boxes = steps.map((s, i) => {
    const p = P[i];
    const right = s.state.startsWith('exam') || p.x <= W / 2;
    return right ? { x1: p.x, x2: p.x + 250, y1: p.y - 50, y2: p.y + 50 } : { x1: p.x - 250, x2: p.x, y1: p.y - 50, y2: p.y + 50 };
  });
  const deco: Layout['deco'] = [];
  for (let k = 0; k < n * 10; k++) {
    const x = R() * W;
    const y = topPad * 0.6 + R() * (H - topPad * 0.6);
    const dd = samp.length ? Math.min(...samp.map((q) => Math.hypot(q.x - x, q.y - y))) : 999;
    if (dd < RW + 60 || deco.some((p) => Math.hypot(p.x - x, p.y - y) < 100) || boxes.some((b) => x > b.x1 - 30 && x < b.x2 + 30 && y > b.y1 - 30 && y < b.y2 + 30) || y < 130) continue;
    const far = R() < 0.4;
    deco.push({ x, y, far, size: far ? (mobile ? 26 : 34) + R() * 14 : (mobile ? 40 : 56) + R() * 30, rot: R() * 80 - 40 });
  }
  return { W, H, P, d, lit, RW, nowIndex, aurora, deco };
}

/** La carte du parcours : ruban de marbre, médaillons, rubis « Tu es ici », épreuve en losange. */
function PathMap(props: {
  chapter: number;
  roman: string;
  title: string;
  done: number;
  total: number;
  locked: boolean;
  examDone: boolean;
  prevRoman: string;
  steps: MapStep[];
  selected: number | null;
  onSelect: (i: number) => void;
  mobile: boolean;
}) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);

  useLayoutEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const on = () => setWidth(el.clientWidth);
    on();
    const ro = new ResizeObserver(on);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const L = useMemo(
    () => layoutOf(props.steps, props.chapter, width, props.mobile, props.locked, props.examDone),
    [props.steps, props.chapter, width, props.mobile, props.locked, props.examDone],
  );

  // Le chemin se dessine à l'ouverture (1,5 s), sauf si l'animation est réduite.
  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene) return;
    if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      scene.querySelectorAll<SVGPathElement>('path.v3-rd').forEach((p) => {
        const len = p.getTotalLength();
        p.style.transition = 'none';
        p.style.strokeDasharray = String(len);
        p.style.strokeDashoffset = String(len);
        p.getBoundingClientRect();
        p.style.transition = 'stroke-dashoffset 1.5s cubic-bezier(.4,0,.2,1)';
        p.style.strokeDashoffset = '0';
      });
    }
    const wrap = wrapRef.current;
    if (wrap) wrap.scrollTop = Math.max(0, L.P[L.nowIndex].y - wrap.clientHeight * 0.55);
  }, [props.chapter, L.W, L.H, L.P, L.nowIndex]);

  const { W, H, P, RW } = L;
  const n = props.steps.length;

  return (
    <div ref={wrapRef} className={c('mapwrap')}>
      <div ref={sceneRef} className={c('scene')} style={{ width: W, height: H }}>
        <svg className={c('bg')} width={W} height={H} aria-hidden="true">
          <defs>
            <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="#3B0B19" />
              <stop offset=".25" stopColor="#22060F" />
              <stop offset="1" stopColor="#0E0307" />
            </linearGradient>
            <radialGradient id="aur">
              <stop offset="0" stopColor="#9C2236" stopOpacity=".5" />
              <stop offset="1" stopColor="#9C2236" stopOpacity="0" />
            </radialGradient>
            <radialGradient id="aurg">
              <stop offset="0" stopColor="#E8B04A" stopOpacity=".25" />
              <stop offset="1" stopColor="#E8B04A" stopOpacity="0" />
            </radialGradient>
            <linearGradient id="edge" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0" stopColor="#9C7428" />
              <stop offset=".5" stopColor="#FFEDB5" />
              <stop offset="1" stopColor="#9C7428" />
            </linearGradient>
            <pattern id="mb" patternUnits="userSpaceOnUse" width="220" height="220">
              <image href={marbleSrc} width="220" height="220" />
            </pattern>
            <filter id="b60" x="-50%" y="-50%" width="200%" height="200%">
              <feGaussianBlur stdDeviation="50" />
            </filter>
            <filter id="b16" x="-30%" y="-30%" width="160%" height="160%">
              <feGaussianBlur stdDeviation="14" />
            </filter>
          </defs>
          <rect width={W} height={H} fill="url(#sky)" />
          {L.aurora.map((a, i) => (
            <circle key={i} cx={a.x} cy={a.y} r={a.r} fill={`url(#${a.gold ? 'aurg' : 'aur'})`} />
          ))}
          <path d={L.d} fill="none" stroke="#C25A5A" strokeOpacity=".2" strokeWidth={RW * 5} strokeLinecap="round" filter="url(#b60)" />
          <path d={L.d} fill="none" stroke="#000" strokeOpacity=".6" strokeWidth={RW + 18} strokeLinecap="round" filter="url(#b16)" transform="translate(0 10)" />
          <path className="v3-rd" d={L.d} fill="none" stroke="#2A0A10" strokeWidth={RW + 8} strokeLinecap="round" />
          <path className="v3-rd" d={L.d} fill="none" stroke="url(#edge)" strokeWidth={RW + 4} strokeLinecap="round" />
          <path className="v3-rd" d={L.d} fill="none" stroke="url(#mb)" strokeWidth={RW} strokeLinecap="round" />
          <path className="v3-rd" d={L.d} fill="none" stroke="#F2B6BE" strokeOpacity=".14" strokeWidth={RW} strokeLinecap="round" />
          {L.lit && (
            <>
              <path d={L.lit} fill="none" stroke="#FFD98A" strokeOpacity=".45" strokeWidth="14" strokeLinecap="round" filter="url(#b16)" />
              <path className={c('flow')} d={L.lit} fill="none" stroke="#FFF7DE" strokeWidth="3.5" strokeLinecap="round" strokeDasharray="2 26" />
            </>
          )}
        </svg>

        {L.deco.map((p, i) => (
          <svg
            key={i}
            className={c('deco')}
            width={p.size}
            height={p.size}
            aria-hidden="true"
            style={{
              left: p.x - p.size / 2,
              top: p.y - p.size / 2,
              transform: `rotate(${p.rot}deg)`,
              filter: p.far ? 'blur(1.5px) brightness(.45)' : 'drop-shadow(0 10px 14px rgba(0,0,0,.6)) brightness(.78) saturate(.85)',
              opacity: p.far ? 0.7 : undefined,
            }}
          >
            <use href="#hib" width={p.size} height={p.size} />
          </svg>
        ))}

        {props.steps.map((s, i) => {
          const p = P[i];
          const exam = s.state.startsWith('exam');
          const delay = 0.15 + i * 0.08;
          const size = Math.round((s.state === 'now' ? 90 : s.state === 'done' ? 62 : exam ? 64 : 52) * (props.mobile ? 0.84 : 1));
          const right = exam || p.x <= W / 2;
          const off = size / 2 + (s.state === 'now' ? 30 : 18);
          const labelState = exam ? (s.state === 'examlock' ? 'lock' : 'now') : s.state;
          return (
            <div key={i}>
              <button
                type="button"
                className={c(`node ${exam ? 'exam' : s.state}${exam && s.state !== 'examlock' ? ' now' : ''}${props.selected === i ? ' sel' : ''}`)}
                style={{ left: p.x, top: p.y, width: size, height: size, animationDelay: `${delay.toFixed(2)}s` }}
                aria-label={s.title}
                onClick={() => props.onSelect(i)}
              >
                {s.state === 'done' && (
                  <>
                    <span className={c('ring')} />
                    <Medal kind="done">
                      <Icon name="check" className="" />
                    </Medal>
                  </>
                )}
                {s.state === 'now' && (
                  <>
                    <span className={c('halo')} />
                    <span className={c('rip')} />
                    <span className={c('rip b')} />
                    <Medal kind="now">
                      <b>{i + 1}</b>
                    </Medal>
                  </>
                )}
                {exam && (
                  <>
                    <span className={c(`gem${s.state === 'examdone' ? ' done' : s.state === 'exam' ? '' : ' lock'}`)}>
                      <span className={c('in')}>
                        <Hib size={60} />
                      </span>
                    </span>
                    {s.state === 'examdone' && (
                      <span className={c('chk')}>
                        <Icon name="check" size={13} strokeWidth={3.4} />
                      </span>
                    )}
                  </>
                )}
                {(s.state === 'todo' || s.state === 'lock') && (
                  <>
                    <span className={c('ring')} />
                    <Medal kind="lock">
                      <Icon name="lock" />
                    </Medal>
                  </>
                )}
              </button>
              {s.state === 'now' && (
                <span className={c('here')} style={{ left: p.x, top: p.y - size / 2 - 14 }}>
                  Tu es ici
                </span>
              )}
              <div
                className={c(`lbl ${labelState}`)}
                style={{
                  top: p.y,
                  animationDelay: `${(delay + 0.2).toFixed(2)}s`,
                  ...(right ? { left: p.x + off, alignItems: 'flex-start' } : { right: W - p.x + off, alignItems: 'flex-end', textAlign: 'right' }),
                }}
              >
                <small>{exam ? 'Épreuve' : `Leçon ${i + 1}`}</small>
                <b>{s.title}</b>
                {s.state === 'done' && (
                  <span className={c('st')}>
                    {'★'.repeat(s.stars)}
                    <i>{'★'.repeat(3 - s.stars)}</i>
                  </span>
                )}
              </div>
            </div>
          );
        })}

        <div className={c('plq')}>
          <div className={c('glass')}>
            <small>
              CHAPITRE {props.roman} · {Math.min(props.done, props.total)} / {props.total}
            </small>
            <h2 className={c('cz')}>{props.title}</h2>
            <div className={c('bar')}>
              <i style={{ width: `${props.total ? (props.done / props.total) * 100 : 0}%` }} />
            </div>
          </div>
        </div>

        {props.locked && (
          <div className={c('lockveil')}>
            <div className={c('glass')}>
              <b className={c('cz')} style={{ fontSize: 18, color: '#F3DDA6' }}>
                Chapitre fermé
              </b>
              <p className={c('s')} style={{ marginTop: 8 }}>
                Réussis l’épreuve du chapitre {props.prevRoman} pour l’ouvrir.
              </p>
            </div>
          </div>
        )}
        <div style={{ position: 'absolute', left: 0, top: n * 0, width: 0, height: 0 }} />
      </div>
    </div>
  );
}

const STATE_LABEL: Record<StepState, (i: number) => string> = {
  done: () => 'Terminée',
  now: (i) => `Leçon ${i + 1} · 6 min`,
  todo: (i) => `Leçon ${i + 1} · à venir`,
  lock: () => 'Fermée',
  exam: () => 'Épreuve · prête',
  examdone: () => 'Épreuve réussie',
  examlock: () => 'Épreuve · fermée',
};

const STATE_TEXT: Record<StepState, string> = {
  done: 'Rejoue-la quand tu veux pour gagner les étoiles qui manquent.',
  now: 'Le coach te montre l’idée sur le plateau, puis tu la trouves toi-même dans 3 exercices.',
  todo: 'Termine la leçon d’avant pour l’ouvrir.',
  lock: 'Ce chapitre s’ouvre quand tu réussis l’épreuve du chapitre d’avant.',
  exam: '10 exercices mélangés, sans indice. Réussis-en assez pour ouvrir le chapitre suivant.',
  examdone: 'Tu as prouvé que tu as compris ce chapitre.',
  examlock: 'Elle s’ouvre quand toutes les leçons du chapitre sont finies.',
};

const STATE_BUTTON: Partial<Record<StepState, string>> = { now: 'Commencer la leçon', done: 'Rejouer', exam: 'Passer l’épreuve', examdone: 'Revoir l’épreuve' };

/** Écran « Apprendre » : liste des chapitres, carte du parcours, fiche de l'étape. */
export function LearnV3(p: LearnV3Props) {
  const status = p.statuses[p.current];
  const steps = p.steps;
  const nowIndex = steps.findIndex((s) => s.state === 'now' || s.state === 'exam');
  const index = p.selected ?? (status.locked ? 0 : nowIndex >= 0 ? nowIndex : Math.min(status.done, steps.length - 1));
  const step = steps[index];
  const label = STATE_LABEL[step.state](index);
  const button = STATE_BUTTON[step.state];
  const canSkip = step.state === 'examlock' && !status.locked && !status.examDone;

  const item = (s: ChapterStatus, i: number) => {
    const cls = s.locked ? 'lock' : s.done >= s.total && s.examDone ? 'done' : '';
    return (
      <button key={s.chapter.n} type="button" className={c(`chi ${cls}${i === p.current ? ' on' : ''}`)} onClick={() => p.onChapter(i)}>
        <span className={c('med')}>
          <Medal kind={s.locked ? 'lock' : 'done'}>{s.locked ? <Icon name="lock" /> : <span className={c('rn')}>{ROMAN[i]}</span>}</Medal>
        </span>
        <span>
          <b>{s.chapter.title}</b>
          <small>{s.locked ? 'Verrouillé' : cls === 'done' ? 'Terminé' : `${s.done} / ${s.total} leçons`}</small>
        </span>
      </button>
    );
  };

  const details = (
    <div className={c('card glass det')}>
      <span className={c('kick')}>{label}</span>
      <h3 className={c('t cz')} style={{ fontSize: 22 }}>
        {step.title}
      </h3>
      {step.state === 'done' && <Stars n={step.stars} />}
      <p className={c('s')}>{STATE_TEXT[step.state]}</p>
      {step.state === 'now' && (
        <ul>
          <li>Une phrase à retenir</li>
          <li>Démonstration en 3 temps</li>
          <li>3 exercices, jusqu’à 3 étoiles</li>
          <li>Le coach t’explique chaque erreur</li>
        </ul>
      )}
      {button ? (
        <button type="button" className={c('btn full')} onClick={() => p.onOpen(index)}>
          {button}
        </button>
      ) : (
        <button type="button" className={c('btn full')} disabled>
          <Icon name="lock" /> Pas encore
        </button>
      )}
      {canSkip && (
        <button type="button" className={c('btn ghost full')} onClick={p.onSkipToExam}>
          Je connais déjà : passer l’épreuve
        </button>
      )}
    </div>
  );

  return (
    <div className={c('learn')}>
      <aside className={c('l')}>
        <h1 className={c('t cz')} style={{ fontSize: 28 }}>
          Apprendre
        </h1>
        <div className={c('tot')}>
          <div className={c('glass')}>
            <b>
              {p.totals.lessonsDone} / {p.totals.lessonsTotal}
            </b>
            <span>leçons</span>
          </div>
          <div className={c('glass')}>
            <b>{p.totals.stars}</b>
            <span>étoiles</span>
          </div>
        </div>
        <div className={c('stack')} style={{ gap: 4 }}>
          {p.statuses.map(item)}
          <div className={c('chi')} style={{ opacity: 0.55, cursor: 'default' }}>
            <span className={c('med')} style={{ border: '1px dashed rgba(240,213,142,.5)', borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', font: '700 11px Cinzel,serif', color: '#C99A45' }}>
              VIII
            </span>
            <span>
              <b>Autres dames</b>
              <small>Bientôt : brésiliennes, russes, américaines</small>
            </span>
          </div>
        </div>
      </aside>

      <div className={c('lhead')}>
        <h1 className={c('t cz')}>Apprendre</h1>
        <span className={c('pill')}>
          <Star size={20} />
          {p.totals.stars}
        </span>
      </div>
      <div className={c('mchips')}>{p.statuses.map(item)}</div>

      <PathMap
        chapter={p.current}
        roman={ROMAN[p.current]}
        title={status.chapter.title}
        done={status.done}
        total={status.total}
        locked={status.locked}
        examDone={status.examDone}
        prevRoman={ROMAN[p.current - 1] ?? ''}
        steps={steps}
        selected={p.selected}
        onSelect={p.onSelect}
        mobile={p.mobile}
      />

      <aside className={c('r')}>
        {details}
        <div className={c('card glass row')} style={{ gap: 14 }}>
          <div style={{ flex: 1 }}>
            <b style={{ fontSize: 15 }}>Révision du jour</b>
            <p className={c('s')} style={{ fontSize: 13.5 }}>
              {p.reviewCount > 0 ? `${p.reviewCount} exercice${p.reviewCount > 1 ? 's' : ''} à revoir · 2 min` : 'Rien à revoir aujourd’hui'}
            </p>
          </div>
          {p.reviewCount > 0 && (
            <button type="button" className={c('btn ghost')} style={{ height: 40, padding: '0 14px' }} onClick={p.onReview}>
              Réviser
            </button>
          )}
        </div>
      </aside>

      <div className={`${c('msticky')} ${c('glass')}`}>
        <div>
          <small>{label}</small>
          <b>{step.title}</b>
        </div>
        <button type="button" className={c('btn')} disabled={!button} onClick={() => p.onOpen(index)}>
          {step.state === 'now' ? 'Continuer' : button ? 'Ouvrir' : 'Fermé'}
        </button>
      </div>
    </div>
  );
}
