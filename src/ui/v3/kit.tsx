import { useEffect, useState, type ReactNode } from 'react';

/**
 * Éléments de l'interface V3 repris de docs/prototypes/maquette-complete.html : icônes, hibiscus,
 * médaillons, coque avec la navigation à 4 onglets. Les classes CSS sont celles de la maquette, préfixées « v3- ».
 */

/** « card glass » -> « v3-card v3-glass ». */
export const c = (names: string): string =>
  names
    .split(/\s+/)
    .filter(Boolean)
    .map((n) => (n.startsWith('v3') || n === 'm' ? n : `v3-${n}`))
    .join(' ');

export type Tab = 'home' | 'learn' | 'play' | 'me';

export const TABS: { id: Tab; label: string; icon: IconName }[] = [
  { id: 'home', label: 'Accueil', icon: 'home' },
  { id: 'learn', label: 'Apprendre', icon: 'learn' },
  { id: 'play', label: 'Jouer', icon: 'play' },
  { id: 'me', label: 'Moi', icon: 'me' },
];

const PATHS = {
  home: '<path d="M3.5 11L12 4l8.5 7"/><path d="M5.5 9.5V20h5v-5.5h3V20h5V9.5"/>',
  learn: '<circle cx="5" cy="18.5" r="2.2"/><circle cx="12.5" cy="12" r="2.2"/><circle cx="19" cy="5.5" r="2.2"/><path d="M7 17c2.5-.5 2.7-3 4-3.8M14.4 10.6c1.2-1 1.6-3 3-3.6"/>',
  play: '<ellipse cx="12" cy="16" rx="8" ry="3.4"/><path d="M4 16v-3.2C4 10.9 7.6 9.4 12 9.4s8 1.5 8 3.4V16"/><ellipse cx="12" cy="12.8" rx="8" ry="3.4"/>',
  me: '<circle cx="12" cy="8" r="4"/><path d="M4.5 20.5c1.2-4.2 4.3-6.5 7.5-6.5s6.3 2.3 7.5 6.5"/>',
  back: '<path d="M15 5l-7 7 7 7"/>',
  close: '<path d="M6 6l12 12M18 6L6 18"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  lock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 018 0v3"/>',
  bulb: '<path d="M9 18h6M10 21h4"/><path d="M12 3a6 6 0 00-3.6 10.8c.7.6 1.1 1.4 1.1 2.2h5c0-.8.4-1.6 1.1-2.2A6 6 0 0012 3z"/>',
  undo: '<path d="M9 14L4 9l5-5"/><path d="M4 9h10a6 6 0 010 12h-3"/>',
  flag: '<path d="M5 21V4M5 4h11l-2 4 2 4H5"/>',
  cpu: '<rect x="5" y="5" width="14" height="14" rx="3"/><path d="M9 2v3M15 2v3M9 19v3M15 19v3M2 9h3M2 15h3M19 9h3M19 15h3"/><circle cx="12" cy="12" r="2.5"/>',
  users: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.9-3.6 3.6-5.5 6.5-5.5s5.6 1.9 6.5 5.5"/><circle cx="17" cy="8.5" r="2.8"/><path d="M17.5 14.6c2 .4 3.5 2 4 4.6"/>',
  phone: '<rect x="6.5" y="2.5" width="11" height="19" rx="2.5"/><path d="M10.5 18.5h3"/>',
  sound: '<path d="M4 9.5v5h3.5L12 19V5L7.5 9.5z"/><path d="M15.5 9a4 4 0 010 6M18 6.5a7.5 7.5 0 010 11"/>',
  eye: '<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  replay: '<path d="M4 12a8 8 0 108-8H8"/><path d="M10 1L7 4l3 3"/><path d="M10.5 9v6l4.5-3z"/>',
  target: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.5"/>',
  arrow: '<path d="M5 12h14M13 6l6 6-6 6"/>',
} as const;

export type IconName = keyof typeof PATHS;

export function Icon({ name, size, strokeWidth, className = '' }: { name: IconName; size?: number; strokeWidth?: number; className?: string }) {
  return (
    <svg
      className={`v3-i ${className}`}
      viewBox="0 0 24 24"
      style={size || strokeWidth ? { width: size, height: size, strokeWidth } : undefined}
      aria-hidden="true"
      dangerouslySetInnerHTML={{ __html: PATHS[name] }}
    />
  );
}

/** Dégradés et symbole d'hibiscus partagés par tous les écrans V3 (à rendre une seule fois). */
export function Defs() {
  return (
    <svg width="0" height="0" style={{ position: 'absolute' }} aria-hidden="true">
      <defs>
        <radialGradient id="pg" cx="0" cy="0" r="62" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#4A0310" />
          <stop offset=".3" stopColor="#A80E28" />
          <stop offset=".75" stopColor="#E02E48" />
          <stop offset="1" stopColor="#FF6F80" />
        </radialGradient>
        <symbol id="hib" viewBox="-64 -64 128 128">
          <g id="pv">
            <path d="M0 0C-30-8-36-46-16-58C-9-62-4-55 0-59C4-55 9-62 16-58C36-46 30-8 0 0Z" fill="url(#pg)" stroke="#8C0C22" strokeWidth=".8" />
            <path d="M0 0L-9-48M0 0L0-54M0 0L9-48" stroke="#4A0310" strokeOpacity=".4" strokeWidth="1" fill="none" />
          </g>
          <use href="#pv" transform="rotate(72)" />
          <use href="#pv" transform="rotate(144)" />
          <use href="#pv" transform="rotate(216)" />
          <use href="#pv" transform="rotate(288)" />
          <circle r="7" fill="#5A0614" />
          <path d="M0 0C6-12 12-22 22-34" stroke="#F2B544" strokeWidth="2.6" fill="none" strokeLinecap="round" />
          <g fill="#FFD166">
            <circle cx="22" cy="-34" r="3" />
            <circle cx="17" cy="-32" r="2.4" />
            <circle cx="26" cy="-30" r="2.4" />
            <circle cx="20" cy="-39" r="2.4" />
          </g>
        </symbol>
        <linearGradient id="gstar" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#FFF0C2" />
          <stop offset="1" stopColor="#C99A45" />
        </linearGradient>
        <linearGradient id="gflame" x1="0" y1="1" x2="0" y2="0">
          <stop offset="0" stopColor="#E02E48" />
          <stop offset=".6" stopColor="#FF9A4A" />
          <stop offset="1" stopColor="#FFE08A" />
        </linearGradient>
      </defs>
    </svg>
  );
}

/** Hibiscus (le symbole est défini par <Defs />). */
export function Hib({ size = 24, className = '', style }: { size?: number; className?: string; style?: React.CSSProperties }) {
  return (
    <svg className={`v3-hib ${className}`} width={size} height={size} style={style} aria-hidden="true">
      <use href="#hib" width={size} height={size} />
    </svg>
  );
}

export function Flame({ size = 22 }: { size?: number }) {
  return (
    <svg viewBox="0 0 24 24" className="v3-flame" width={size} height={size} aria-hidden="true">
      <path d="M12 2.5c.5 3.2 4.8 5.2 4.8 10.3A4.8 4.8 0 0112 18a4.8 4.8 0 01-4.8-5.2c0-2.3 1.1-3.6 2.2-4.8.2 1.6.9 2.6 1.9 3.1-.2-3.2.4-5.9.7-8.6z" fill="url(#gflame)" />
    </svg>
  );
}

export function Star({ filled = true, size = 20 }: { filled?: boolean; size?: number }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true">
      <path d="M12 2l2.9 6.6 7.1.6-5.4 4.7 1.6 7L12 17.3 5.8 21l1.6-7L2 9.2l7.1-.6z" fill={filled ? 'url(#gstar)' : 'transparent'} stroke="#C99A45" strokeWidth="1.2" />
    </svg>
  );
}

/** 0 à 3 étoiles. */
export function Stars({ n, size = 30 }: { n: number; size?: number }) {
  return (
    <div className="v3-sb" role="img" aria-label={`${n} étoile${n > 1 ? 's' : ''} sur 3`}>
      {[0, 1, 2].map((i) => (
        <Star key={i} filled={i < n} size={size} />
      ))}
    </div>
  );
}

/** Médaillon du parcours (or émaillé, rubis, verre fumé) : volontairement différent des pions. */
export function Medal({ kind, children }: { kind: 'done' | 'now' | 'lock'; children?: ReactNode }) {
  return (
    <span className={c(`md ${kind}`)}>
      <span className={c('in')}>{children}</span>
    </span>
  );
}

export function Avatar({ letter, className = '' }: { letter: string; className?: string }) {
  return <span className={`${c('av')} ${className}`}>{letter.slice(0, 1).toUpperCase()}</span>;
}

/** Vrai sur téléphone (la maquette passe en mise en page « m » sous 900 px). */
export function useIsMobile(breakpoint = 900): boolean {
  const query = `(max-width: ${breakpoint}px)`;
  const [mobile, setMobile] = useState(() => typeof window !== 'undefined' && window.matchMedia(query).matches);
  useEffect(() => {
    const mq = window.matchMedia(query);
    const on = () => setMobile(mq.matches);
    on();
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, [query]);
  return mobile;
}

export interface ShellProps {
  tab: Tab;
  onTab: (tab: Tab) => void;
  name: string;
  /** Sous le prénom, en bas de la navigation : « Joueur · 6 jours ». */
  subtitle: string;
  mobile: boolean;
  /** Plein écran (leçon, partie, bilan) : pas de navigation. */
  fullscreen?: ReactNode;
  /** Contenu de l'onglet courant. */
  children: ReactNode;
  /** Remplit la zone sans défilement (carte du parcours). */
  fill?: boolean;
}

/** Coque : navigation à gauche (PC) ou en bas (téléphone), contenu, écran plein cadre par-dessus. */
export function Shell({ tab, onTab, name, subtitle, mobile, fullscreen, children, fill }: ShellProps) {
  return (
    <div className={`v3 ${mobile ? 'm' : ''}`}>
      <Defs />
      <nav className={c('side')} aria-label="Navigation principale">
        <div className={c('brand')}>
          <Hib size={44} />
          <b>
            CHECKERS
            <br />
            COACH
          </b>
        </div>
        {TABS.map((t) => (
          <button key={t.id} type="button" className={c(`nv${tab === t.id ? ' on' : ''}`)} aria-current={tab === t.id ? 'page' : undefined} onClick={() => onTab(t.id)}>
            <Icon name={t.icon} />
            {t.label}
          </button>
        ))}
        <button type="button" className={c('memini')} onClick={() => onTab('me')} aria-label="Mon profil">
          <Avatar letter={name} />
          <span>
            <b>{name}</b>
            <small>{subtitle}</small>
          </span>
        </button>
      </nav>
      <main className={c(`view${fill ? ' fill' : ''}`)}>{children}</main>
      <nav className={c('tabs')} aria-label="Navigation principale">
        {TABS.map((t) => (
          <button key={t.id} type="button" className={c(`tb${tab === t.id ? ' on' : ''}`)} aria-current={tab === t.id ? 'page' : undefined} onClick={() => onTab(t.id)}>
            <Icon name={t.icon} />
            {t.label}
          </button>
        ))}
      </nav>
      {fullscreen}
    </div>
  );
}
