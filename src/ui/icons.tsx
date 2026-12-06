// Icônes reprises des maquettes (design/reference).
export const ICONS = {
  home: 'M3 11l9-7 9 7M5 9.5V20h5v-6h4v6h5V9.5',
  play: 'M4 4l16 16M20 4L4 20',
  academy: 'M3 5h7a2 2 0 012 2v12a2 2 0 00-2-2H3V5zM21 5h-7a2 2 0 00-2 2v12a2 2 0 012-2h7V5z',
  coach: 'M12 3a5 5 0 00-5 5v1a4 4 0 000 8 4 4 0 005 4zM12 3a5 5 0 015 5v1a4 4 0 010 8 4 4 0 01-5 4zM12 3v18',
  progress: 'M5 20V12M12 20V5M19 20V9',
  history: 'M12 3a9 9 0 100 18 9 9 0 000-18zM12 7v5l3 2',
  profile: 'M12 12a4 4 0 100-8 4 4 0 000 8zM4 21a8 8 0 0116 0',
  settings:
    'M12 9a3 3 0 100 6 3 3 0 000-6zM12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M19 5l-2 2M7 17l-2 2',
  check: 'M8 12l3 3 5-6',
  bulb: 'M9 18h6M10 21h4M12 3a6 6 0 00-4 10.5c.7.7 1 1.5 1 2.5h6c0-1 .3-1.8 1-2.5A6 6 0 0012 3z',
  flag: 'M5 21V4M5 4h11l-2 4 2 4H5',
  undo: 'M9 14L4 9l5-5M4 9h10a6 6 0 010 12h-3',
  plus: 'M12 5v14M5 12h14',
  back: 'M15 6l-6 6 6 6',
  close: 'M6 6l12 12M18 6L6 18',
  hourglass: 'M7 3h10M7 21h10M8 3c0 5 8 6 8 9s-8 4-8 9M16 3c0 5-8 6-8 9s8 4 8 9',
  alert: 'M12 3l9 16H3L12 3zM12 10v4M12 17v.5',
} as const;

export type IconName = keyof typeof ICONS;

export function Icon({
  name,
  size = 20,
  strokeWidth = 1.8,
  circle = false,
  color = 'currentColor',
}: {
  name: IconName;
  size?: number;
  strokeWidth?: number;
  /** Ajoute un cercle autour (icône « validé »). */
  circle?: boolean;
  color?: string;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke={color}
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {circle && <circle cx="12" cy="12" r="9" />}
      <path d={ICONS[name]} />
    </svg>
  );
}

export const NAV_ITEMS: { id: string; label: string; short: string; icon: IconName; mobile: boolean }[] = [
  { id: 'home', label: 'Accueil', short: 'Accueil', icon: 'home', mobile: true },
  { id: 'play', label: 'Jouer', short: 'Jouer', icon: 'play', mobile: true },
  { id: 'academy', label: 'Académie', short: 'Académie', icon: 'academy', mobile: true },
  { id: 'coach', label: 'Bilan de partie', short: 'Bilan', icon: 'coach', mobile: false },
  { id: 'progress', label: 'Progression', short: 'Progrès', icon: 'progress', mobile: true },
  { id: 'history', label: 'Historique', short: 'Historique', icon: 'history', mobile: false },
  { id: 'profile', label: 'Profil', short: 'Profil', icon: 'profile', mobile: true },
  { id: 'settings', label: 'Paramètres', short: 'Paramètres', icon: 'settings', mobile: false },
];
