import { useRef, useState } from 'react';
import guirlandeSrc from '../assets/guirlande.png';
import pieceGold from '../assets/piece-or.png';
import type { LevelInfo } from '../progress/xp';
import type { Prefs } from '../storage/prefs';
import { CoachClaudeStatus } from './AccountDialog';
import { xpText } from './components';
import type { Cloud } from './useCloud';

export interface ProfileViewProps {
  name: string;
  level: LevelInfo | null;
  /** XP totale (calculée par le serveur), null sans compte. */
  xp: number | null;
  cloud: Cloud;
  prefs: Prefs;
  onPrefs: (prefs: Prefs) => void;
  /** Ouvre la fenêtre Compte (prénom, connexion, déconnexion). */
  onAccount: () => void;
  /** Télécharge les parties de cet appareil. */
  onExport: () => void;
  /** Nombre de parties qui seraient exportées. */
  gameCount: number;
  /** Adresse à envoyer à un proche. */
  inviteUrl: string;
}

const SYNC_PILL = {
  syncing: 'Synchronisation…',
  synced: 'Synchronisé',
  offline: 'Hors connexion',
  error: 'Erreur',
  'signed-out': '',
} as const;

function Switch({ on, label, onChange }: { on: boolean; label: string; onChange: (on: boolean) => void }) {
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={label} className={`switch ${on ? 'on' : ''}`} onClick={() => onChange(!on)}>
      <span />
    </button>
  );
}

/** « Profil » : ton compte, tes réglages, tes proches. */
export function ProfileView(p: ProfileViewProps) {
  const { state } = p.cloud;
  const signedIn = state.email !== null;
  const [copied, setCopied] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(p.inviteUrl);
    } catch {
      inputRef.current?.select();
      document.execCommand('copy');
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 2500);
  };

  return (
    <div className="page profile-page">
      <header className="an-header">
        <h1>PROFIL</h1>
        <span className="an-sub">Ton compte, tes réglages, tes proches</span>
        <img className="an-garland" src={guirlandeSrc} alt="" />
      </header>

      <div className="pf-grid">
        <div className="pf-col">
          <section className="an-card pf-id">
            <img className="pf-avatar" src={pieceGold} alt="" />
            <div className="pf-id-text">
              <h2>{p.name}</h2>
              <span>{p.level && p.xp !== null ? `Niveau ${p.level.level} · ${xpText(p.xp)} XP` : 'Pas encore de niveau : crée ton compte pour le suivre.'}</span>
            </div>
            <button type="button" className="gold-btn" onClick={p.onAccount}>
              Modifier
            </button>
          </section>

          <section className="an-card pf-row">
            <div className="pf-row-text">
              <h3>Compte</h3>
              <span>
                {signedIn
                  ? `${state.email} · ta progression est sauvegardée sur tous tes appareils.`
                  : 'Pas de compte : tes parties restent sur cet appareil. Un compte les garde en sécurité et les retrouve sur le PC et le téléphone.'}
              </span>
            </div>
            {signedIn ? (
              <span className={`pill sync-${state.status}`}>{SYNC_PILL[state.status]}</span>
            ) : (
              <button type="button" className="gold-btn" onClick={p.onAccount}>
                Se connecter
              </button>
            )}
          </section>

          <section className="an-card pf-row">
            <div className="pf-row-text">
              <h3>Exporter mes parties</h3>
              <span>
                {p.gameCount > 0
                  ? `Un fichier avec tes ${p.gameCount} partie${p.gameCount > 1 ? 's' : ''}.`
                  : 'Un fichier avec toutes tes parties. Il sera disponible après ta première partie.'}
              </span>
            </div>
            {p.gameCount > 0 && (
              <button type="button" className="gold-btn" onClick={p.onExport}>
                Exporter
              </button>
            )}
          </section>

          <section className="an-card pf-invite">
            <h2>Inviter un frère</h2>
            <p>Chacun joue sur son téléphone avec son propre compte et sa propre progression. Envoie-lui ce lien : il s’installe comme une appli.</p>
            <div className="pf-invite-row">
              <input ref={inputRef} type="text" readOnly value={p.inviteUrl} aria-label="Adresse de l’application" onFocus={(e) => e.currentTarget.select()} />
              <button type="button" className="gold-btn" onClick={() => void copy()}>
                {copied ? 'Lien copié' : 'Copier le lien'}
              </button>
            </div>
          </section>
        </div>

        <section className="an-card pf-settings">
          <h2>Réglages</h2>
          <div className="pf-setting">
            <div className="pf-row-text">
              <h3>Numéros des cases</h3>
              <span>Affiche 1 à 50 sur le plateau pour noter et analyser.</span>
            </div>
            <Switch on={p.prefs.showNumbers} label="Numéros des cases" onChange={(showNumbers) => p.onPrefs({ ...p.prefs, showNumbers })} />
          </div>
          <div className="pf-setting column">
            <div className="pf-row-text">
              <h3>Explications détaillées de Claude</h3>
              <span>Optionnel. Chaque explication coûte quelques centimes, payés à l’usage, avec un plafond mensuel.</span>
            </div>
            {signedIn ? <CoachClaudeStatus /> : <p className="account-note">Disponible une fois ton compte créé.</p>}
          </div>
        </section>
      </div>
    </div>
  );
}
