import { useState, type ReactNode } from 'react';
import pieceBlack from '../../assets/piece-noir.png';
import pieceGold from '../../assets/piece-or.png';
import { LEVELS, LEVEL_ORDER, type Level } from '../../ai/levels';
import { Icon, c, type IconName } from './kit';

export interface PlayChoice {
  mode: 'ai' | 'pvp';
  level: Level;
  color: 'white' | 'black';
  coached: boolean;
}

export interface LevelRecord {
  wins: number;
  losses: number;
  draws: number;
}

export interface RecentGame {
  id: string;
  /** V, D ou N. */
  tone: 'v' | 'd' | 'n';
  title: string;
  detail: string;
}

export interface PlayV3Props {
  choice: PlayChoice;
  onChoice: (next: PlayChoice) => void;
  records: Record<Level, LevelRecord>;
  /** Niveau conseillé par le coach. */
  advised: Level;
  recent: RecentGame[];
  ongoing: boolean;
  /** Objectif mesuré de la prochaine partie (point faible n° 1 du coach), s'il y en a un. */
  focus?: string;
  onResume: () => void;
  onStart: () => void;
  onBilan: (id: string) => void;
  mobile: boolean;
}

const LEVEL_TEXT: Record<Level, string> = {
  facile: 'Il fait des erreurs. Parfait pour essayer une idée.',
  moyen: 'Il ne laisse rien passer de simple.',
  difficile: 'Il calcule loin. Prépare-toi à souffrir.',
};

function recordText(r: LevelRecord): string {
  if (r.wins + r.losses + r.draws === 0) return 'Pas encore joué';
  if (r.wins === 0) return 'Pas encore gagné';
  const parts = [`${r.wins} victoire${r.wins > 1 ? 's' : ''}`];
  if (r.losses) parts.push(`${r.losses} défaite${r.losses > 1 ? 's' : ''}`);
  return `Toi : ${parts.join(' · ')}`;
}

function Opt(props: { on: boolean; onClick: () => void; icon: ReactNode; title: string; sub: string; extra?: ReactNode; soon?: boolean; disabled?: boolean }) {
  return (
    <button type="button" className={c(`opt${props.on ? ' on' : ''}`)} onClick={props.onClick} disabled={props.disabled} aria-pressed={props.on}>
      {props.soon && <span className={c('soon')}>bientôt</span>}
      <span className={c('oi')}>{props.icon}</span>
      <span className={c('stack')} style={{ gap: 4 }}>
        <b>{props.title}</b>
        <small>{props.sub}</small>
        {props.extra}
      </span>
    </button>
  );
}

const Piece = ({ src }: { src: string }) => (
  <span className={c('pl')}>
    <img src={src} alt="" width={28} height={28} style={{ borderRadius: '50%' }} />
  </span>
);

const Bars = ({ n }: { n: number }) => (
  <span className={c('lv')}>
    {[0, 1, 2].map((i) => (
      <i key={i} className={i < n ? 'v3-f' : ''} />
    ))}
  </span>
);

function Question({ n, title, children }: { n: number; title: string; children: ReactNode }) {
  return (
    <div className={c('qs')}>
      <div className={c('q')}>
        <span>{n}</span>
        <h3 className={c('t cz')}>{title}</h3>
      </div>
      <div className={c('opts')}>{children}</div>
    </div>
  );
}

function History({ games, onBilan, mobile }: { games: RecentGame[]; onBilan: (id: string) => void; mobile: boolean }) {
  if (games.length === 0) return null;
  return (
    <>
      <h3 className={c('t cz')} style={{ margin: `${mobile ? 28 : 40}px 0 14px` }}>
        Tes dernières parties
      </h3>
      <div className={c('hist')}>
        {games.map((g) => (
          <div key={g.id} className={c('hr')}>
            <span className={c(`rs ${g.tone}`)}>{g.tone.toUpperCase()}</span>
            <div>
              <b>{g.title}</b>
              <small>{g.detail}</small>
            </div>
            <button type="button" className={c('btn ghost')} onClick={() => onBilan(g.id)}>
              Bilan
            </button>
          </div>
        ))}
      </div>
    </>
  );
}

const colorName = (color: PlayChoice['color']) => (color === 'white' ? 'Tu joues les dorés' : 'Tu joues les noirs');

/** « Jouer » : contre qui, niveau (avec ton bilan), couleur, coach. Sur téléphone, une carte « Partie rapide ». */
export function PlayV3(p: PlayV3Props) {
  const [open, setOpen] = useState(false);
  const { choice } = p;
  const set = (patch: Partial<PlayChoice>) => p.onChoice({ ...choice, ...patch });
  const ai = choice.mode === 'ai';

  if (p.mobile && !open) {
    return (
      <div className={c('wv')}>
        <h1 className={c('t cz')} style={{ marginBottom: 16 }}>
          Jouer
        </h1>
        {p.ongoing && (
          <section className={c('card glass row')} style={{ gap: 14, marginBottom: 14 }}>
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
        <section className={c('card glass stack quick')}>
          <span className={c('kick')}>Partie rapide</span>
          <div className={c('row')}>
            <span className={c('pl')}>
              <img src={choice.color === 'white' ? pieceGold : pieceBlack} alt="" width={40} height={40} style={{ borderRadius: '50%' }} />
            </span>
            <div>
              <h2 className={c('t cz')} style={{ fontSize: 21 }}>
                {ai ? `Ordinateur · ${LEVELS[choice.level].label}` : 'À deux, sur cet écran'}
              </h2>
              <p className={c('s')} style={{ fontSize: 14 }}>
                {ai ? `${colorName(choice.color)} · coach ${choice.coached ? 'avec aide' : 'sans aide'}` : 'Chacun votre tour, sans coach'}
              </p>
            </div>
          </div>
          <button type="button" className={c('btn big full')} onClick={p.onStart}>
            Jouer <Icon name="arrow" />
          </button>
          <button type="button" className={c('btn ghost full')} onClick={() => setOpen(true)}>
            Changer les réglages
          </button>
        </section>
        <History games={p.recent} onBilan={p.onBilan} mobile />
      </div>
    );
  }

  const base = ai ? 3 : 2;
  const iconOf = (name: IconName) => <Icon name={name} />;
  return (
    <div className={c('wv')}>
      {p.mobile && (
        <button type="button" className={c('btn ghost')} style={{ height: 40, padding: '0 14px', marginBottom: 14 }} onClick={() => setOpen(false)}>
          <Icon name="back" /> Partie rapide
        </button>
      )}
      <h1 className={c('t cz')} style={{ marginBottom: 6 }}>
        Jouer
      </h1>
      <p className={c('s')} style={{ marginBottom: 26 }}>
        Choisis, puis lance la partie. Le coach regarde chaque coup.
      </p>

      {p.ongoing && !p.mobile && (
        <section className={c('card glass row')} style={{ gap: 14, marginBottom: 22 }}>
          <div style={{ flex: 1 }}>
            <b>Ta partie t’attend</b>
            <p className={c('s')} style={{ fontSize: 14 }}>
              Reprends là où tu t’étais arrêté, ou commence-en une autre ci-dessous (elle sera laissée de côté).
            </p>
          </div>
          <button type="button" className={c('btn ghost')} style={{ height: 44 }} onClick={p.onResume}>
            Reprendre
          </button>
        </section>
      )}

      <Question n={1} title="Contre qui ?">
        <Opt on={ai} onClick={() => set({ mode: 'ai' })} icon={iconOf('cpu')} title="L’ordinateur" sub="Toujours prêt, au niveau que tu veux." />
        <Opt on={false} onClick={() => {}} icon={iconOf('users')} title="Un frère" sub="Il reçoit une invitation sur son téléphone." soon disabled />
        <Opt on={!ai} onClick={() => set({ mode: 'pvp' })} icon={iconOf('phone')} title="À deux ici" sub="Vous jouez chacun votre tour sur le même écran." />
      </Question>

      {ai && (
        <Question n={2} title="Quel niveau ?">
          {LEVEL_ORDER.map((level, i) => (
            <Opt
              key={level}
              on={choice.level === level}
              onClick={() => set({ level })}
              icon={<Bars n={i + 1} />}
              title={LEVELS[level].label}
              sub={LEVEL_TEXT[level]}
              extra={
                <>
                  <span className={c('rec')}>{recordText(p.records[level])}</span>
                  {level === p.advised && <span className={c('rec')}>Conseillé pour toi</span>}
                </>
              }
            />
          ))}
        </Question>
      )}

      {ai && (
        <>
          <Question n={base + 1} title="Ta couleur">
            <Opt on={choice.color === 'white'} onClick={() => set({ color: 'white' })} icon={<Piece src={pieceGold} />} title="Les dorés" sub="Tu commences." />
            <Opt on={choice.color === 'black'} onClick={() => set({ color: 'black' })} icon={<Piece src={pieceBlack} />} title="Les noirs" sub="Il commence." />
          </Question>
          <Question n={base + 2} title="Le coach">
            <Opt on={choice.coached} onClick={() => set({ coached: true })} icon={iconOf('bulb')} title="Avec aide" sub="Il te prévient après chaque coup. Tu peux reprendre une erreur." />
            <Opt on={!choice.coached} onClick={() => set({ coached: false })} icon={iconOf('eye')} title="Sans aide" sub="Il se tait pendant la partie et te fait le bilan à la fin." />
          </Question>
        </>
      )}

      {p.focus && (
        <div className={c('goal')} style={{ margin: '4px 0 18px' }}>
          <b style={{ color: 'var(--v3-gold)' }}>Focus de cette partie :</b> {p.focus}
        </div>
      )}
      <button type="button" className={c(`btn big${p.mobile ? ' full' : ''}`)} onClick={p.onStart}>
        Commencer la partie <Icon name="arrow" />
      </button>
      {!p.mobile && <History games={p.recent} onBilan={p.onBilan} mobile={false} />}
    </div>
  );
}
