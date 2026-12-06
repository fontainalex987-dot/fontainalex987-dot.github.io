import { useMemo } from 'react';
import guirlandeSrc from '../assets/guirlande.png';
import type { CategoryId } from '../exercises/exercises';
import { CATEGORY_BY_ID } from '../exercises/exercises';
import type { ServerProgress } from '../storage/cloud';
import type { SavedGame } from '../storage/games';
import {
  SKILL_HELP,
  SKILL_LABELS,
  frequentErrors,
  gameStats,
  skills as computeSkills,
  type ErrorId,
  type SkillId,
} from '../progress/stats';
import { levelInfo } from '../progress/xp';
import { LevelRing, xpText } from './components';

/** Exercices conseillés pour chaque type d'erreur fréquente. */
const ADVICE: Record<ErrorId, CategoryId[]> = {
  instinctive: ['traps', 'reply'],
  'missed-capture': ['traps', 'reply'],
  'missed-combination': ['reply', 'traps'],
  unsupported: ['defense', 'traps'],
  'missed-gain': ['captures', 'reply'],
};

const DAY_LABELS = ['Dim', 'Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam'];

function dayLabel(day: string): string {
  const [y, m, d] = day.split('-').map(Number);
  return DAY_LABELS[new Date(y, m - 1, d).getDay()];
}

/** Radar des 4 compétences (losange de la maquette) avec les vraies valeurs. */
function SkillsRadar({ values }: { values: Record<SkillId, number> | null }) {
  const cx = 140;
  const cy = 120;
  const R = 80;
  // Vision en haut, Anticipation à droite, Stratégie en bas, Décision à gauche.
  const pt = (id: SkillId, scale: number): string => {
    const k = (scale * R) / 100;
    switch (id) {
      case 'vision':
        return `${cx},${cy - k}`;
      case 'anticipation':
        return `${cx + k},${cy}`;
      case 'strategy':
        return `${cx},${cy + k}`;
      case 'decision':
        return `${cx - k},${cy}`;
    }
  };
  const ids: SkillId[] = ['vision', 'anticipation', 'strategy', 'decision'];
  const ring = (p: number) => ids.map((id) => pt(id, p)).join(' ');
  return (
    <svg width="100%" height="240" viewBox="0 0 280 240" role="img" aria-label="Radar des compétences">
      <g fill="none" stroke="#7A5A24" strokeWidth="1">
        <polygon points={ring(100)} />
        <polygon points={ring(66)} />
        <polygon points={ring(33)} />
        <path d={`M${cx} ${cy - R}V${cy + R}M${cx - R} ${cy}H${cx + R}`} />
      </g>
      {values && (
        <polygon
          points={ids.map((id) => pt(id, values[id])).join(' ')}
          fill="rgba(232,198,118,.3)"
          stroke="#E8C676"
          strokeWidth="2"
        />
      )}
      <g fontFamily="Inter,system-ui,sans-serif" fontSize="12" fill="#F1E6D6" textAnchor="middle">
        <text x={cx} y={cy - R - 10}>
          Vision {values ? values.vision : ''}
        </text>
        <text x={cx + R + 26} y={cy + 4}>
          Anticipation
        </text>
        <text x={cx + R + 26} y={cy + 20} fill="#E8C676">
          {values ? values.anticipation : ''}
        </text>
        <text x={cx} y={cy + R + 20}>
          Stratégie {values ? values.strategy : ''}
        </text>
        <text x={cx - R - 22} y={cy + 4}>
          Décision
        </text>
        <text x={cx - R - 22} y={cy + 20} fill="#E8C676">
          {values ? values.decision : ''}
        </text>
      </g>
    </svg>
  );
}

export interface ProgressViewProps {
  games: SavedGame[];
  progress: ServerProgress | null;
  signedIn: boolean;
  playerName: string;
  /** Parties terminées en attente d'analyse (calculée en arrière-plan). */
  pendingAnalyses: number;
  onOpenCategory: (id: CategoryId) => void;
  onOpenHistory: () => void;
}

export function ProgressView(props: ProgressViewProps) {
  const { games, progress } = props;
  const stats = useMemo(() => gameStats(games), [games]);
  const sk = useMemo(() => computeSkills(games), [games]);
  const errors = useMemo(() => frequentErrors(games), [games]);
  const level = progress ? levelInfo(progress.xp) : null;
  const maxDay = Math.max(1, ...(progress?.days.map((d) => d.xp) ?? [0]));
  const advice = ADVICE[errors[1]?.id ?? errors[0]?.id ?? 'instinctive'];

  return (
    <div className="page progress-page">
      <header className="an-header">
        <h1>PROGRESSION</h1>
        <span className="an-sub">Ton évolution au fil des parties</span>
        <img className="an-garland" src={guirlandeSrc} alt="" />
      </header>

      <section className="an-card pr-hero">
        <LevelRing size={150} stroke={10} label={level ? String(level.level) : '–'} fraction={level ? level.inLevel / level.span : 0} />
        <div className="pr-hero-text">
          <span className="pr-name">{props.playerName}</span>
          <div className="pr-xpbar">
            <div style={{ width: `${level ? (100 * level.inLevel) / level.span : 0}%` }} />
          </div>
          {level ? (
            <>
              <span className="pr-xp">
                {xpText(progress!.xp)} XP · niveau {level.level} · plus que {xpText(level.toNext)} XP avant le niveau {level.level + 1}
              </span>
              <span className="an-meta">
                XP calculée par le serveur à partir de tes parties contre l’ordinateur et de tes exercices réussis.
              </span>
            </>
          ) : (
            <span className="pr-xp">
              {props.signedIn
                ? 'Calcul de ton XP sur le serveur…'
                : 'Connecte-toi (Profil) pour calculer ton XP : elle est calculée sur le serveur, pas dans le navigateur.'}
            </span>
          )}
        </div>
        <div className="pr-streak">
          <span className="pr-chip">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#FF8A4C" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M12 3c1 4 5 5 5 10a5 5 0 01-10 0c0-2 1-3 2-4 0 2 1 3 2 3 0-3-1-6 1-9z" />
            </svg>
            Série : {stats.winStreak} victoire{stats.winStreak > 1 ? 's' : ''}
          </span>
          <button type="button" className="link-btn" onClick={props.onOpenHistory}>
            Voir l’historique
          </button>
        </div>
      </section>

      <div className="pr-tiles">
        {(
          [
            ['Parties', stats.played],
            ['Victoires', stats.wins],
            ['Nuls', stats.draws],
            ['Défaites', stats.losses],
            ['Taux de victoire', stats.winRate === null ? '–' : `${stats.winRate} %`],
          ] as const
        ).map(([label, value]) => (
          <div key={label} className="an-card pr-tile">
            <span className="pr-tile-label">{label}</span>
            <span className="pr-tile-value">{value}</span>
          </div>
        ))}
      </div>
      {props.pendingAnalyses > 0 && (
        <p className="an-meta pr-pending">
          Analyse de {props.pendingAnalyses} partie{props.pendingAnalyses > 1 ? 's' : ''} en cours : compétences et erreurs se
          mettent à jour…
        </p>
      )}

      <div className="pr-grid">
        <section className="an-card pr-week">
          <h2>Activité de la semaine</h2>
          {progress ? (
            <div className="pr-bars">
              {progress.days.map((d) => (
                <div key={d.day} className="pr-bar">
                  <span className="pr-bar-v">{d.xp}</span>
                  <div className="pr-bar-fill" style={{ height: `${Math.max(4, Math.round((d.xp / maxDay) * 140))}px` }} />
                  <span className="pr-bar-d">{dayLabel(d.day)}</span>
                </div>
              ))}
            </div>
          ) : (
            <p className="an-empty">Disponible une fois connecté : l’XP vient du serveur.</p>
          )}
          <span className="an-meta">XP gagnés par jour</span>
        </section>

        <section className="an-card pr-skills">
          <h2>Compétences</h2>
          <SkillsRadar values={sk.values} />
          <span className="an-meta">
            {sk.values
              ? `Sur tes ${sk.moves} derniers coups analysés.`
              : `Il faut au moins 10 coups analysés (${sk.moves} pour l’instant).`}
          </span>
          {sk.values && (
            <ul className="pr-skill-help">
              {(Object.keys(SKILL_LABELS) as SkillId[]).map((id) => (
                <li key={id}>
                  <b>{SKILL_LABELS[id]}</b> : % de {SKILL_HELP[id]}
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="an-card pr-errors">
          <h2>Erreurs fréquentes</h2>
          {errors.length === 0 ? (
            <p className="an-empty">Aucune erreur relevée pour l’instant dans tes parties analysées.</p>
          ) : (
            errors.map((e) => (
              <div key={e.id} className="pr-error">
                <span>{e.label}</span>
                <span className="pr-count">{e.count}</span>
              </div>
            ))
          )}
          <span className="pr-tile-label">Exercices conseillés</span>
          <div className="pr-advice">
            {advice.map((id) => (
              <button key={id} type="button" className="gold-btn" onClick={() => props.onOpenCategory(id)}>
                {CATEGORY_BY_ID[id].title}
              </button>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
