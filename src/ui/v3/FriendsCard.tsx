import { useState } from 'react';
import type { FriendRow } from '../../storage/cloud';
import { Avatar, Hib, c } from './kit';

export interface FriendsCardProps {
  signedIn: boolean;
  /** Classement de la semaine (toi compris), du plus de fleurs au moins. */
  rows: FriendRow[];
  /** Lien à envoyer à un ami ; null tant que le compte n'est pas prêt. */
  inviteUrl: string | null;
  copied: boolean;
  onCopy: () => void;
  onAdd: (code: string) => Promise<{ ok: boolean; message: string }>;
  onAccount: () => void;
  /** Un lien d'invitation a été ouvert mais personne n'est connecté. */
  invitePending?: boolean;
  /** Message d'un ajout fait par lien. */
  notice: string | null;
  /** Version courte (Accueil) : sans saisie de code. */
  compact?: boolean;
}

/** Tes amis : classement des fleurs de la semaine, lien d'invitation, ajout par code. Sans compte : explication. */
export function FriendsCard(p: FriendsCardProps) {
  const [code, setCode] = useState('');
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const add = async () => {
    if (!code.trim() || busy) return;
    setBusy(true);
    const r = await p.onAdd(code);
    setBusy(false);
    setMsg({ ok: r.ok, text: r.message });
    if (r.ok) setCode('');
  };

  // Même classement à égalité : l'ordre du serveur (plus de fleurs d'abord).
  const rows = [...p.rows].sort((a, b) => b.flowers - a.flowers);
  const alone = rows.length <= 1;

  return (
    <section className={c('card glass stack')} style={{ gap: 10 }}>
      <h3 className={c('t cz')}>{p.compact ? 'Tes amis cette semaine' : 'Tes amis'}</h3>
      {p.notice && <p className={c('s')} style={{ color: 'var(--v3-gold)' }}>{p.notice}</p>}

      {!p.signedIn ? (
        <>
          {p.invitePending && <p className={c('s')} style={{ color: 'var(--v3-gold)' }}>Un ami t’a invité. Crée ton compte ou connecte-toi : il sera ajouté tout seul.</p>}
          <p className={c('s')}>
            Avec un compte, tes amis te retrouvent avec leur code et vous comparez vos fleurs de la semaine : l’effort, pas la force. Chacun garde sa propre progression.
          </p>
          <div>
            <button type="button" className={c('btn ghost')} style={{ height: 44 }} onClick={p.onAccount}>
              Créer ou ouvrir mon compte
            </button>
          </div>
        </>
      ) : (
        <>
          <div className={c('lb')}>
            {rows.map((r, i) => (
              <div key={`${r.name}${i}`} className={c(r.me ? 'lbr me' : 'lbr')}>
                <span className={c('rk')}>{i + 1}</span>
                <Avatar letter={(r.name || '?').slice(0, 1).toUpperCase()} />
                <div>
                  <b>{r.me ? `${r.name} (toi)` : r.name}</b>
                  {i === 0 && r.flowers > 0 && <small>En tête</small>}
                </div>
                <span className={c('v')}>
                  <Hib size={20} />
                  {r.flowers}
                </span>
              </div>
            ))}
          </div>
          <p className={c('s')} style={{ fontSize: 13.5 }}>
            {alone
              ? 'Tu n’as pas encore d’ami ici. Envoie ton lien : dès qu’il crée son compte, vous apparaissez l’un chez l’autre.'
              : 'Le classement compte les fleurs des 7 derniers jours : celui qui s’entraîne le plus gagne, même s’il débute.'}
          </p>
          {p.inviteUrl && (
            <div className={c('row')} style={{ gap: 10 }}>
              <input
                className={c('inp')}
                style={{ height: 46, textAlign: 'left', fontSize: 15, flex: 1, minWidth: 0 }}
                readOnly
                value={p.inviteUrl}
                aria-label="Ton lien d’invitation"
                onFocus={(e) => e.currentTarget.select()}
              />
              <button type="button" className={c('btn ghost')} style={{ height: 46 }} onClick={p.onCopy}>
                {p.copied ? 'Lien copié' : 'Copier le lien'}
              </button>
            </div>
          )}
          {!p.compact && (
            <>
              <div className={c('row')} style={{ gap: 10 }}>
                <input
                  className={c('inp')}
                  style={{ height: 46, textAlign: 'left', fontSize: 15, flex: 1, minWidth: 0 }}
                  value={code}
                  placeholder="Code d’un ami"
                  aria-label="Code d’un ami"
                  autoCapitalize="none"
                  autoCorrect="off"
                  onChange={(e) => setCode(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && void add()}
                />
                <button type="button" className={c('btn ghost')} style={{ height: 46 }} disabled={!code.trim() || busy} onClick={() => void add()}>
                  Ajouter
                </button>
              </div>
              {p.inviteUrl && (
                <p className={c('s')} style={{ fontSize: 13 }}>
                  Ton code : <b>{p.inviteUrl.split('ami=')[1]}</b>
                </p>
              )}
              {msg && (
                <p className={c('s')} style={{ color: msg.ok ? 'var(--v3-gold)' : 'var(--v3-bad)' }}>
                  {msg.text}
                </p>
              )}
            </>
          )}
        </>
      )}
    </section>
  );
}
