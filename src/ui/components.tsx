import type { ReactNode } from 'react';
import flowerSrc from '../assets/fleur-seule.png';
import pieceBlack from '../assets/piece-noir.png';
import pieceGold from '../assets/piece-or.png';
import { WHITE, type Side } from '../engine';
import { SKILL_HELP, SKILL_LABELS, type SkillId, type Skills } from '../progress/stats';
import type { LevelInfo } from '../progress/xp';
import type { CoachFeedbackView, CoachView } from './coach';
import type { CloudStatus } from './useCloud';
import { Icon, NAV_ITEMS } from './icons';
import type { HistoryRow } from './labels';

const SOON = 'Bientôt disponible';

/** Le guide des règles est ouvert depuis l'Accueil : l'icône Accueil reste allumée. */
const navCurrent = (nav: NavProps, id: ScreenId) => nav.current === id || (id === 'home' && nav.current === 'rules');

export type ScreenId = 'home' | 'rules' | 'play' | 'academy' | 'coach' | 'progress' | 'history' | 'profile' | 'settings';

/** Navigation entre les écrans. « Profil » ouvre la fenêtre Compte ; « Entraîneur IA » la dernière analyse. */
export interface NavProps {
  current: ScreenId;
  onNavigate: (id: ScreenId) => void;
  /** « Entraîneur IA » n'est actif que s'il y a une partie terminée à analyser. */
  canCoach: boolean;
  /** État de la synchronisation (pastille sur l'icône Profil). */
  syncStatus: CloudStatus;
}

const SYNC_LABEL: Record<CloudStatus, string> = {
  'signed-out': 'non connecté',
  syncing: 'synchronisation…',
  synced: 'synchronisé',
  offline: 'hors connexion',
  error: 'erreur de synchronisation',
};

const NAV_TITLES: Partial<Record<ScreenId, string>> = {
  home: 'Accueil',
  play: 'Jouer',
  academy: 'Académie : exercices tirés de tes erreurs',
  coach: 'Bilan de ta dernière partie avec le coach',
  progress: 'Progression',
  history: 'Historique des parties',
};

function navState(id: string, nav: NavProps) {
  const sid = id as ScreenId;
  const onClick = () => nav.onNavigate(sid);
  if (sid === 'profile')
    return { current: false, enabled: true, onClick, title: `Profil et synchronisation (${SYNC_LABEL[nav.syncStatus]})` };
  if (sid === 'settings') return { current: false, enabled: false, onClick: undefined, title: '' };
  if (sid === 'coach' && !nav.canCoach)
    return { current: false, enabled: false, onClick: undefined, title: 'Bilan : disponible après ta première partie terminée' };
  return { current: navCurrent(nav, sid), enabled: true, onClick, title: NAV_TITLES[sid] ?? '' };
}

/** Rail d'icônes à gauche (PC). */
export function Rail(nav: NavProps) {
  return (
    <nav className="rail" aria-label="Navigation principale">
      <img className="rail-logo" src={flowerSrc} alt="" />
      {NAV_ITEMS.map((item) => {
        const st = navState(item.id, nav);
        return (
          <button
            key={item.id}
            type="button"
            className={`rail-btn ${st.current ? 'current' : ''}`}
            aria-label={st.title || item.label}
            aria-current={st.current ? 'page' : undefined}
            aria-disabled={!st.enabled}
            title={st.title || `${item.label} · ${SOON}`}
            onClick={st.onClick}
          >
            <Icon name={item.icon} size={22} />
            {item.id === 'profile' && <span className={`sync-badge status-${nav.syncStatus}`} aria-hidden="true" />}
          </button>
        );
      })}
    </nav>
  );
}

/** Barre d'onglets en bas (mobile). */
export function TabBar(nav: NavProps) {
  return (
    <nav className="tabbar" aria-label="Navigation principale">
      {NAV_ITEMS.filter((i) => i.mobile).map((item) => {
        const st = navState(item.id, nav);
        return (
          <button
            key={item.id}
            type="button"
            className={st.current ? 'current' : ''}
            aria-current={st.current ? 'page' : undefined}
            aria-disabled={!st.enabled}
            title={st.title || `${item.label} · ${SOON}`}
            onClick={st.onClick}
          >
            <span className="tab-icon">
              <Icon name={item.icon} size={24} />
              {item.id === 'profile' && <span className={`sync-badge status-${nav.syncStatus}`} aria-hidden="true" />}
            </span>
            {item.short}
          </button>
        );
      })}
    </nav>
  );
}

export function Brand({ compact = false }: { compact?: boolean }) {
  return (
    <div className={`brand ${compact ? 'compact' : ''}`}>
      <span className="brand-title">CHECKERS COACH</span>
      {!compact && <span className="brand-sub">Dames internationales (10 × 10)</span>}
    </div>
  );
}

export interface PlayerInfo {
  name: string;
  detail: string;
  side: Side;
  pieces: number;
  active: boolean;
}

export function PlayerCard({ player, compact = false }: { player: PlayerInfo; compact?: boolean }) {
  return (
    <div className={`player-card ${player.active ? 'active' : ''} ${compact ? 'compact' : ''}`}>
      <img className="avatar" src={player.side === WHITE ? pieceGold : pieceBlack} alt="" />
      <div className="player-text">
        <span className="player-name">{player.name}</span>
        <span className="player-detail">{compact ? `${player.pieces} pièces` : player.detail}</span>
      </div>
      {!compact && (
        <span className="chip" title="Pièces restantes">
          <svg width="14" height="14" viewBox="0 0 24 24" aria-hidden="true">
            <circle cx="12" cy="12" r="8" fill="none" stroke="currentColor" strokeWidth="2" />
            <circle cx="12" cy="12" r="3.5" fill="currentColor" />
          </svg>
          {player.pieces}
        </span>
      )}
    </div>
  );
}

export function Players({ left, right, compact = false }: { left: PlayerInfo; right: PlayerInfo; compact?: boolean }) {
  return (
    <div className={`players ${compact ? 'compact' : ''}`}>
      <PlayerCard player={left} compact={compact} />
      <div className="vs">VS</div>
      <PlayerCard player={right} compact={compact} />
    </div>
  );
}

const TONE_ICON = { turn: 'check', wait: 'hourglass', win: 'check', loss: 'alert', draw: 'check' } as const;

function CoachStatus({ view }: { view: CoachView }) {
  return (
    <div className="coach-box">
      <span className={`coach-title tone-${view.tone}`}>
        <Icon name={TONE_ICON[view.tone]} size={18} strokeWidth={2.2} circle={view.tone === 'turn' || view.tone === 'win'} />
        {view.title}
      </span>
      <p>{view.text}</p>
    </div>
  );
}

const FEEDBACK_TONE = { good: 'win', ok: 'tip', review: 'loss', neutral: 'wait' } as const;

/** Retour du coach sur le dernier coup du joueur (partie coachée). */
function CoachFeedback({ feedback, compact = false }: { feedback: CoachFeedbackView; compact?: boolean }) {
  return (
    <div className={`coach-box coach-feedback fb-${feedback.tone} ${compact ? 'compact' : ''}`} aria-live="polite">
      <span className={`coach-title tone-${FEEDBACK_TONE[feedback.tone]}`}>
        <Icon name={feedback.tone === 'review' ? 'alert' : feedback.tone === 'neutral' ? 'hourglass' : 'check'} size={18} strokeWidth={2.2} circle={feedback.tone === 'good'} />
        {feedback.title}
      </span>
      {feedback.lines.map((line, i) => (
        <p key={i}>{line}</p>
      ))}
    </div>
  );
}

function CoachHeading({ small = false }: { small?: boolean }) {
  return (
    <div className="coach-heading">
      <span className={`coach-icon ${small ? 'small' : ''}`}>
        <Icon name="coach" size={small ? 16 : 20} color="#E8C676" />
      </span>
      <h2>Ton coach</h2>
    </div>
  );
}

/** Panneau coach à gauche du plateau (PC). */
export function CoachPanel({ view, onAnalyze }: { view: CoachView; onAnalyze?: () => void }) {
  return (
    <section className="glass coach-panel">
      <CoachHeading />
      {view.feedback && <CoachFeedback feedback={view.feedback} />}
      <CoachStatus view={view} />
      <div className="coach-box">
        <span className="coach-title tone-tip">
          <Icon name="bulb" size={18} strokeWidth={2} />
          Conseil
        </span>
        <p>{view.tip}</p>
      </div>
      <button
        type="button"
        className="gold-btn"
        onClick={onAnalyze}
        disabled={!onAnalyze}
        title={onAnalyze ? undefined : 'Disponible à la fin de la partie'}
      >
        <Icon name="progress" size={18} strokeWidth={2} />
        Analyse complète
      </button>
    </section>
  );
}

export interface GameActions {
  canUndo: boolean;
  canResign: boolean;
  canHint: boolean;
  hintsLeft: number;
  onUndo: () => void;
  onResign: () => void;
  onHint: () => void;
  /** Analyse après partie (seulement quand la partie est terminée). */
  onAnalyze?: () => void;
}

/** Carte du coach sous le plateau (mobile) : message + Indice / Annuler / Abandon. */
export function CoachCard({ view, actions }: { view: CoachView; actions: GameActions }) {
  return (
    <section className="glass coach-card">
      <CoachHeading small />
      <p className="coach-line">
        <strong className={`tone-${view.tone}`}>{view.title}.</strong> {view.text}
      </p>
      {view.feedback && <CoachFeedback feedback={view.feedback} compact />}
      <p className="coach-tip">{view.tip}</p>
      <div className="coach-actions">
        <button type="button" className="gold-btn" onClick={actions.onHint} disabled={!actions.canHint}>
          <Icon name="bulb" size={18} strokeWidth={1.9} />
          Indice ({actions.hintsLeft})
        </button>
        <button type="button" className="gold-btn" onClick={actions.onUndo} disabled={!actions.canUndo}>
          <Icon name="undo" size={18} strokeWidth={1.9} />
          Annuler
        </button>
        {actions.onAnalyze ? (
          <button type="button" className="gold-btn" onClick={actions.onAnalyze}>
            <Icon name="progress" size={18} strokeWidth={1.9} />
            Analyse
          </button>
        ) : (
          <button type="button" className="gold-btn" onClick={actions.onResign} disabled={!actions.canResign}>
            <Icon name="flag" size={18} strokeWidth={1.9} />
            Abandon
          </button>
        )}
      </div>
    </section>
  );
}

/** Barre d'actions sous le plateau (PC). */
export function ActionBar({ actions }: { actions: GameActions }) {
  return (
    <div className="action-bar">
      <button type="button" onClick={actions.onResign} disabled={!actions.canResign}>
        <Icon name="flag" color="#E8C676" />
        Abandonner
      </button>
      <button type="button" onClick={actions.onHint} disabled={!actions.canHint}>
        <Icon name="bulb" color="#E8C676" />
        Indice ({actions.hintsLeft})
      </button>
      <button type="button" onClick={actions.onUndo} disabled={!actions.canUndo} title="Ctrl+Z">
        <Icon name="undo" color="#E8C676" />
        Annuler le coup
      </button>
    </div>
  );
}

/** Anneau de niveau : l'arc doré montre l'avancement vers le niveau suivant. */
export function LevelRing({
  size = 76,
  stroke = 7,
  label = '–',
  fraction = 0,
}: {
  size?: number;
  stroke?: number;
  label?: string;
  fraction?: number;
}) {
  const r = size / 2 - stroke + 1;
  const len = 2 * Math.PI * r;
  const f = Math.max(0, Math.min(1, fraction));
  return (
    <div className="level-ring" style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="#14040A" strokeWidth={stroke} />
        {f > 0 && (
          <circle
            cx={size / 2}
            cy={size / 2}
            r={r}
            fill="none"
            stroke="#E8C676"
            strokeWidth={stroke}
            strokeLinecap="round"
            strokeDasharray={`${(f * len).toFixed(1)} ${len.toFixed(1)}`}
            transform={`rotate(-90 ${size / 2} ${size / 2})`}
          />
        )}
      </svg>
      <span style={{ fontSize: size * 0.34 }}>{label}</span>
    </div>
  );
}

/** XP formatée à la française : « 3 250 ». */
export const xpText = (n: number) => n.toLocaleString('fr-FR');

export function LevelCard({ level, signedIn }: { level: LevelInfo | null; signedIn: boolean }) {
  return (
    <section className="glass level-card">
      <LevelRing label={level ? String(level.level) : '–'} fraction={level ? level.inLevel / level.span : 0} />
      <div className="level-text">
        <span className="level-title">Niveau {level ? level.level : ''}</span>
        {level ? (
          <>
            <span className="level-sub">
              {xpText(level.inLevel)} / {xpText(level.span)} XP
            </span>
            <span className="level-note">Plus que {xpText(level.toNext)} XP avant le niveau {level.level + 1}.</span>
          </>
        ) : (
          <>
            <span className="level-sub">Pas encore calculé</span>
            <span className="level-note">
              {signedIn ? 'Calcul en cours…' : 'Crée ton compte (Profil) pour suivre ton niveau.'}
            </span>
          </>
        )}
      </div>
    </section>
  );
}

const SKILL_ORDER: SkillId[] = ['vision', 'anticipation', 'strategy', 'decision'];

export function SkillsCard({ skills }: { skills: Skills }) {
  const v = skills.values;
  return (
    <section className="glass skills-card">
      <h2>Compétences</h2>
      {SKILL_ORDER.map((id) => (
        <div key={id} className="skill" title={`% de ${SKILL_HELP[id]}`}>
          <div className="skill-row">
            <span>{SKILL_LABELS[id]}</span>
            <span className="skill-val">{v ? v[id] : '–'}</span>
          </div>
          <div className="skill-bar">
            <div style={{ width: `${v ? v[id] : 0}%` }} />
          </div>
        </div>
      ))}
      <p className="skills-note">
        {v
          ? `Sur tes ${skills.moves} derniers coups analysés.`
          : `Calculées à partir de l’analyse de tes parties (${skills.moves} coup${skills.moves > 1 ? 's' : ''} analysé${skills.moves > 1 ? 's' : ''} sur 10 nécessaires).`}
      </p>
    </section>
  );
}

export function HistoryCard({ rows, children }: { rows: HistoryRow[]; children?: ReactNode }) {
  return (
    <section className="glass history-card">
      <h2>Coups joués</h2>
      <div className="history">
        {rows.length === 0 && <p className="empty">Aucun coup joué.</p>}
        <ol>
          {rows.map((row) => (
            <li key={row.number}>
              <span className="n">{row.number}.</span>
              <span>{row.white ?? '…'}</span>
              <span>{row.black ?? ''}</span>
            </li>
          ))}
        </ol>
        {children}
      </div>
    </section>
  );
}
