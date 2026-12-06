import { useEffect, useState, type FormEvent } from 'react';
import { MAX_NAME_LENGTH, cleanName } from '../storage/profile';
import { Icon } from './icons';
import type { Cloud } from './useCloud';

const STATUS_TEXT = {
  'signed-out': 'Non connecté : les parties restent sur cet appareil.',
  syncing: 'Synchronisation en cours…',
  synced: 'Parties synchronisées.',
  offline: 'Hors connexion : la synchronisation reprendra au retour du réseau.',
  error: 'La synchronisation a échoué.',
} as const;

function timeText(d: Date | null): string {
  return d ? d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }) : '';
}

/** Fenêtre « Compte et synchronisation » (Profil). */
export function AccountDialog({
  cloud,
  playerName,
  onRename,
  onClose,
}: {
  cloud: Cloud;
  /** Prénom du joueur sur cet appareil (null avant le premier lancement). */
  playerName: string | null;
  onRename: (name: string) => void;
  onClose: () => void;
}) {
  const { state } = cloud;
  const [name, setName] = useState(playerName ?? '');
  const [renamed, setRenamed] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const submit = async (e: FormEvent, mode: 'in' | 'up') => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setInfo(null);
    if (mode === 'in') {
      const err = await cloud.signIn(email, password);
      setError(err);
    } else {
      const r = await cloud.signUp(email, password);
      setError(r.error);
      if (!r.error && r.needsConfirmation) {
        setInfo('Compte créé. Ouvre le lien reçu par e-mail pour confirmer ton adresse, puis connecte-toi ici.');
      }
    }
    setBusy(false);
  };

  return (
    <div className="dialog-backdrop above" role="presentation" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="dialog glass account" role="dialog" aria-modal="true" aria-labelledby="account-title">
        <button type="button" className="dialog-close" onClick={onClose} aria-label="Fermer">
          <Icon name="close" />
        </button>
        <div className="dialog-head">
          <h1 id="account-title">PROFIL</h1>
          <span>Ton prénom et la sauvegarde de tes parties</span>
        </div>

        {playerName !== null && (
          <form
            className="account-body account-name"
            onSubmit={(e) => {
              e.preventDefault();
              if (!cleanName(name)) return;
              onRename(cleanName(name));
              setRenamed(true);
            }}
          >
            <label>
              Ton prénom
              <input
                type="text"
                maxLength={MAX_NAME_LENGTH}
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                  setRenamed(false);
                }}
              />
            </label>
            <button type="submit" className="gold-btn" disabled={!cleanName(name) || cleanName(name) === playerName}>
              Enregistrer
            </button>
            {renamed && <p className="account-info">C’est noté !</p>}
          </form>
        )}

        <h2 className="account-sub">Sauvegarde en ligne</h2>
        <p className="account-note">
          Avec un compte, tes parties sont gardées en sécurité et tu les retrouves sur le PC et le téléphone. Chaque joueur crée son propre compte.
        </p>

        <p className={`sync-line status-${state.status}`}>
          <span className="sync-dot" aria-hidden="true" />
          {STATUS_TEXT[state.status]}
          {state.status === 'synced' && state.lastSync ? ` Dernière fois à ${timeText(state.lastSync)}.` : ''}
        </p>
        {state.error && <p className="account-error">{state.error}</p>}

        {state.email ? (
          <div className="account-body">
            <p>
              Connecté avec <b>{state.email}</b>.
            </p>
            <div className="account-actions">
              <button
                type="button"
                className="start-btn"
                onClick={() => void cloud.syncNow()}
                disabled={state.status === 'syncing'}
              >
                Synchroniser maintenant
              </button>
              <button type="button" className="gold-btn" onClick={() => void cloud.signOut()}>
                Se déconnecter
              </button>
            </div>
            <p className="account-note">
              Tes parties restent aussi enregistrées sur cet appareil, même sans connexion.
            </p>
          </div>
        ) : (
          <form className="account-body" onSubmit={(e) => void submit(e, 'in')}>
            <label>
              Adresse e-mail
              <input
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </label>
            <label>
              Mot de passe
              <input
                type="password"
                autoComplete="current-password"
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </label>
            {error && <p className="account-error">{error}</p>}
            {info && <p className="account-info">{info}</p>}
            <div className="account-actions">
              <button type="submit" className="start-btn" disabled={busy}>
                Se connecter
              </button>
              <button
                type="button"
                className="gold-btn"
                disabled={busy}
                onClick={(e) => {
                  const form = (e.currentTarget as HTMLButtonElement).form;
                  if (form && !form.reportValidity()) return;
                  void submit(e as unknown as FormEvent, 'up');
                }}
              >
                Créer mon compte
              </button>
            </div>
            <p className="account-note">
              Un seul compte suffit : utilise le même e-mail et le même mot de passe sur le PC et sur le téléphone.
            </p>
          </form>
        )}
      </div>
    </div>
  );
}
