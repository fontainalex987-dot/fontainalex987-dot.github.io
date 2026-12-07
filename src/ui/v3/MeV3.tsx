import { useState, type ReactNode } from 'react';
import { Avatar, Flame, Hib, Icon, Medal, Star, c } from './kit';

export interface RankCriterion {
  label: string;
  done: number;
  need: number;
}

export interface RankInfo {
  names: string[];
  /** Rang actuel (index dans `names`). */
  index: number;
  /** Critères pour le rang suivant (vide au rang maximal). */
  criteria: RankCriterion[];
}

export interface ThemeBar {
  label: string;
  /** Pourcentage de réussite, null quand il n'y a pas assez de données. */
  pct: number | null;
}

export interface Trophy {
  id: string;
  title: string;
  sub: string;
  earned: boolean;
}

export interface SettingRow {
  id: string;
  title: string;
  sub: string;
  control: ReactNode;
}

export interface MeasuresView {
  /** « Pas encore assez de parties pour une tendance fiable » ou la tendance chiffrée. */
  trendText: string;
  analyzed: number;
  /** Perte moyenne par coup (pions) et gaffes pour 100 coups sur les 10 dernières parties ; null sans partie analysée. */
  avgLoss: number | null;
  blundersPer100: number | null;
  phases: { label: string; per100: number | null }[];
  types: { label: string; count: number }[];
  levels: { label: string; played: number; wins: number; draws: number; losses: number }[];
}

export interface MeV3Props {
  measures: MeasuresView;
  name: string;
  streak: number;
  fleurs: number;
  stars: number;
  starsMax: number;
  rank: RankInfo;
  /** Force estimée (parties contre l'ordinateur et épreuves) : valeur actuelle et suite de valeurs dans le temps. */
  strength: { value: number; series: number[]; note: string } | null;
  themes: ThemeBar[];
  /** Bouton d'entraînement sur le point le plus faible. */
  train: { label: string; onClick: () => void } | null;
  themesNote: string;
  trophies: Trophy[];
  settings: SettingRow[];
  /** Carte « frères » : invitation. */
  invite: { url: string; copied: boolean; onCopy: () => void };
  mobile: boolean;
}

function Spark({ series }: { series: number[] }) {
  if (series.length < 2) return null;
  const W = 400;
  const H = 120;
  const min = Math.min(...series);
  const max = Math.max(...series);
  const span = Math.max(1, max - min);
  const pts = series.map((v, i) => [(i / (series.length - 1)) * W, H - 10 - ((v - min) / span) * (H - 24)] as const);
  const line = pts.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`).join(' ');
  return (
    <svg className={c('spark')} viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img" aria-label="Courbe de ta force">
      <defs>
        <linearGradient id="sparkfill" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#E8C676" stopOpacity=".4" />
          <stop offset="1" stopColor="#E8C676" stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={`${line} L${W} ${H} L0 ${H} Z`} fill="url(#sparkfill)" />
      <path d={line} fill="none" stroke="#F0D58E" strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

type Sub = 'progress' | 'trophies' | 'settings';

/** « Moi » : profil, les 3 compteurs, ta force, points forts et faibles, trophées, frères, réglages. */
export function MeV3(p: MeV3Props) {
  const [sub, setSub] = useState<Sub>('progress');
  const show = (s: Sub) => !p.mobile || sub === s;
  const rankName = p.rank.names[p.rank.index];
  const nextName = p.rank.names[p.rank.index + 1];

  return (
    <div className={c('wv')}>
      <div className={c('prof')} style={{ marginBottom: 22 }}>
        <Avatar letter={p.name} />
        <div className={c('stack')} style={{ gap: 8 }}>
          <h1 className={c('t cz')}>{p.name}</h1>
          <div className={c('row')} style={{ gap: 10 }}>
            <span className={c('rank')}>{rankName}</span>
            <span className={c('pill')} style={{ height: 32 }}>
              <Flame size={18} />
              {p.streak} jour{p.streak > 1 ? 's' : ''}
            </span>
          </div>
        </div>
      </div>

      {p.mobile && (
        <div className={c('seg subt')} style={{ marginBottom: 16 }} role="tablist">
          {(
            [
              ['progress', 'Progrès'],
              ['trophies', 'Trophées'],
              ['settings', 'Réglages'],
            ] as const
          ).map(([id, label]) => (
            <button key={id} type="button" role="tab" aria-selected={sub === id} className={sub === id ? 'v3-on' : ''} onClick={() => setSub(id)}>
              {label}
            </button>
          ))}
        </div>
      )}

      {show('progress') && (
        <>
          <h3 className={c('t cz')} style={{ margin: '0 0 12px' }}>
            Tes 3 compteurs
          </h3>
          <div className={c('three')}>
            <section className={c('card glass')}>
              <span className={c('ic')}>
                <Hib size={46} />
              </span>
              <div>
                <b className={c('v')}>{p.fleurs}</b>
                <br />
                <b style={{ color: 'var(--v3-ink)' }}>Fleurs</b>
              </div>
              <small>Ta régularité. Une par mission du jardin. Ça ne mesure pas ta force.</small>
            </section>
            <section className={c('card glass')}>
              <span className={c('ic')}>
                <Star size={46} />
              </span>
              <div>
                <b className={c('v')}>
                  {p.stars} <span style={{ fontSize: 15, color: 'var(--v3-mute)' }}>/ {p.starsMax}</span>
                </b>
                <br />
                <b style={{ color: 'var(--v3-ink)' }}>Étoiles</b>
              </div>
              <small>Ta compréhension. Gagnées dans les leçons, de 1 à 3.</small>
            </section>
            <section className={c('card glass')}>
              <span className={c('ic')}>
                <Medal kind="now">
                  <b style={{ fontSize: 18 }}>{p.rank.index + 1}</b>
                </Medal>
              </span>
              <div>
                <b className={c('v')} style={{ fontSize: 22 }}>
                  {rankName}
                </b>
                <br />
                <b style={{ color: 'var(--v3-ink)' }}>Rang</b>
              </div>
              <small>Ta vraie force. Il monte seulement en battant l’ordinateur et en réussissant les épreuves.</small>
            </section>
          </div>

          <div className={c('grid2')} style={{ marginTop: 18 }}>
            <section className={c('card glass stack')} style={{ gap: 12 }}>
              <div className={c('row')} style={{ justifyContent: 'space-between' }}>
                <h3 className={c('t cz')}>Ta force</h3>
                {p.strength && <span className={c('pill')} style={{ height: 32 }}>{p.strength.value}</span>}
              </div>
              {p.strength ? (
                <>
                  <Spark series={p.strength.series} />
                  <p className={c('s')} style={{ fontSize: 13.5 }}>
                    {p.strength.note}
                  </p>
                </>
              ) : (
                <p className={c('s')}>Joue quelques parties contre l’ordinateur : ta force apparaîtra ici, calculée sur tes résultats, pas sur le temps passé.</p>
              )}
              {nextName ? (
                <div className={c('goal')}>
                  <b style={{ color: 'var(--v3-gold)' }}>Prochain rang : {nextName}.</b>{' '}
                  {p.rank.criteria.map((k, i) => (
                    <span key={i}>
                      {i > 0 ? ' et ' : ''}
                      {k.label} ({Math.min(k.done, k.need)} / {k.need})
                    </span>
                  ))}
                  .
                </div>
              ) : (
                <div className={c('goal')}>Tu as atteint le rang le plus haut. Bravo.</div>
              )}
            </section>

            <section className={c('card glass stack')} style={{ gap: 12 }}>
              <h3 className={c('t cz')}>Tes points forts et faibles</h3>
              <div className={c('thm')}>
                {p.themes.map((t) => (
                  <div key={t.label} className={c('r')}>
                    <span>{t.label}</span>
                    <div className={c('bar')}>
                      <i className={t.pct === null ? '' : t.pct < 40 ? 'v3-lo' : t.pct < 70 ? 'v3-mid' : ''} style={{ width: `${t.pct ?? 0}%` }} />
                    </div>
                    <b>{t.pct === null ? '–' : `${t.pct}%`}</b>
                  </div>
                ))}
              </div>
              <p className={c('s')} style={{ fontSize: 13.5 }}>
                {p.themesNote}
              </p>
              {p.train && (
                <button type="button" className={c('btn ghost full')} onClick={p.train.onClick}>
                  {p.train.label}
                </button>
              )}
            </section>
          </div>
        </>
      )}

      {show('progress') && (
        <section className={c('card glass stack')} style={{ gap: 12, marginTop: 18 }}>
          <h3 className={c('t cz')}>Ta progression, mesurée</h3>
          <p className={c('s')}>{p.measures.trendText}</p>
          {p.measures.avgLoss !== null && p.measures.blundersPer100 !== null && (
            <div className={c('tiles')}>
              <div>
                <b>{p.measures.avgLoss.toFixed(2).replace('.', ',')}</b>
                <span>pion perdu par coup</span>
              </div>
              <div>
                <b>{p.measures.blundersPer100.toString().replace('.', ',')}</b>
                <span>gaffes pour 100 coups</span>
              </div>
              <div>
                <b>{p.measures.analyzed}</b>
                <span>parties analysées</span>
              </div>
            </div>
          )}
          <div className={c('grid2')}>
            <div className={c('stack')} style={{ gap: 8 }}>
              <b>Par phase de la partie</b>
              {p.measures.phases.map((ph) => (
                <div key={ph.label} className={c('row')} style={{ justifyContent: 'space-between' }}>
                  <span>{ph.label}</span>
                  <b style={{ color: 'var(--v3-gold)' }}>{ph.per100 === null ? '–' : `${ph.per100.toString().replace('.', ',')} pour 100 coups`}</b>
                </div>
              ))}
              {p.measures.types.length > 0 && <b style={{ marginTop: 8 }}>Tes erreurs, par type</b>}
              {p.measures.types.map((t) => (
                <div key={t.label} className={c('row')} style={{ justifyContent: 'space-between' }}>
                  <span>{t.label}</span>
                  <b style={{ color: 'var(--v3-gold)' }}>{t.count}</b>
                </div>
              ))}
            </div>
            <div className={c('stack')} style={{ gap: 8 }}>
              <b>Résultats par niveau</b>
              {p.measures.levels.map((l) => (
                <div key={l.label} className={c('row')} style={{ justifyContent: 'space-between' }}>
                  <span>{l.label}</span>
                  <b style={{ color: 'var(--v3-gold)' }}>
                    {l.played === 0 ? 'pas encore joué' : `${l.wins} V · ${l.draws} N · ${l.losses} D`}
                  </b>
                </div>
              ))}
            </div>
          </div>
        </section>
      )}

      {show('trophies') && (
        <>
          <h3 className={c('t cz')} style={{ margin: '28px 0 12px' }}>
            Trophées
          </h3>
          <div className={c('troph')}>
            {p.trophies.map((t) => (
              <div key={t.id} className={c(`tr glass${t.earned ? '' : ' lk'}`)}>
                <span className={c('md')} style={{ width: 54, height: 54 }}>
                  <Medal kind={t.earned ? 'done' : 'lock'}>{t.earned ? <Icon name="check" /> : <Icon name="lock" />}</Medal>
                </span>
                <b>{t.title}</b>
                <small>{t.sub}</small>
              </div>
            ))}
          </div>
        </>
      )}

      {show('settings') && (
        <>
          <section className={c('card glass stack')} style={{ gap: 10, marginTop: 28 }}>
            <h3 className={c('t cz')}>Tes frères</h3>
            <p className={c('s')}>Chacun joue sur son téléphone avec son compte et sa progression. Le classement compte les fleurs de la semaine, pas la force.</p>
            <div className={c('row')} style={{ gap: 10 }}>
              <input className={c('inp')} style={{ height: 46, textAlign: 'left', fontSize: 15, flex: 1, minWidth: 0 }} readOnly value={p.invite.url} aria-label="Adresse de l’application" onFocus={(e) => e.currentTarget.select()} />
              <button type="button" className={c('btn ghost')} style={{ height: 46 }} onClick={p.invite.onCopy}>
                {p.invite.copied ? 'Lien copié' : 'Copier le lien'}
              </button>
            </div>
          </section>

          <section className={c('card glass')} style={{ marginTop: 18 }}>
            <h3 className={c('t cz')} style={{ marginBottom: 6 }}>
              Réglages
            </h3>
            <div className={c('set')}>
              {p.settings.map((s) => (
                <div key={s.id} className={c('r')}>
                  <div>
                    <b>{s.title}</b>
                    <small>{s.sub}</small>
                  </div>
                  {s.control}
                </div>
              ))}
            </div>
          </section>
        </>
      )}
    </div>
  );
}
