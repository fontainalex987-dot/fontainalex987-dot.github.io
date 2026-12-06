import { useEffect, useRef, useState } from 'react';
import garlandSrc from '../assets/guirlande.png';
import pieceBlack from '../assets/piece-noir.png';
import pieceGold from '../assets/piece-or.png';
import { LEVELS, LEVEL_ORDER, type Level } from '../ai/levels';
import { Icon } from './icons';

export type ColorChoice = 'white' | 'black' | 'random';

export interface NewGameChoice {
  mode: 'ai' | 'pvp';
  level: Level;
  color: ColorChoice;
  /** false = partie libre (sans aide). Par défaut : partie coachée. */
  coached?: boolean;
}

const LEVEL_TEXT: Record<Level, { text: string; badge: string }> = {
  facile: { text: 'Il fait souvent des erreurs. Idéal pour débuter.', badge: 'Débutant' },
  moyen: { text: 'Il voit les prises simples, mais tombe dans les petits pièges.', badge: 'Intermédiaire' },
  difficile: { text: 'Il profite de chaque coup joué trop vite.', badge: 'Confirmé' },
};

/** Fenêtre « Nouvelle partie » (version simple ; l'écran complet de la maquette viendra plus tard). */
export function NewGameDialog({
  initial,
  canClose,
  onStart,
  onClose,
  onAccount,
  signedIn,
}: {
  initial: NewGameChoice;
  canClose: boolean;
  onStart: (choice: NewGameChoice) => void;
  onClose: () => void;
  /** Ouvre la fenêtre Compte (la fenêtre Nouvelle partie masque le menu Profil). */
  onAccount: () => void;
  signedIn: boolean;
}) {
  const [choice, setChoice] = useState<NewGameChoice>(initial);
  const startRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    startRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && canClose) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [canClose, onClose]);

  const summary =
    choice.mode === 'ai'
      ? `${LEVELS[choice.level].label} · ${choice.color === 'white' ? 'Blancs' : choice.color === 'black' ? 'Noirs' : 'couleur au hasard'} · ${choice.coached !== false ? 'avec le coach' : 'partie libre'}`
      : 'Deux joueurs sur le même écran';

  return (
    <div className="dialog-backdrop" role="presentation">
      <div className="dialog glass" role="dialog" aria-modal="true" aria-labelledby="new-game-title">
        {canClose && (
          <button type="button" className="dialog-close" onClick={onClose} aria-label="Fermer">
            <Icon name="close" />
          </button>
        )}
        <div className="dialog-head">
          <h1 id="new-game-title">NOUVELLE PARTIE</h1>
          <span>Choisis ton adversaire</span>
          <img src={garlandSrc} alt="" />
        </div>

        <div className="segmented" role="radiogroup" aria-label="Adversaire">
          {(
            [
              ['ai', 'Contre l’ordinateur'],
              ['pvp', 'Deux joueurs'],
            ] as const
          ).map(([mode, label]) => (
            <button
              key={mode}
              type="button"
              role="radio"
              aria-checked={choice.mode === mode}
              className={choice.mode === mode ? 'on' : ''}
              onClick={() => setChoice({ ...choice, mode })}
            >
              {label}
            </button>
          ))}
        </div>

        {choice.mode === 'ai' && (
          <>
            <h2>Niveau de l’adversaire</h2>
            <div className="level-list" role="radiogroup" aria-label="Niveau">
              {LEVEL_ORDER.map((level) => (
                <button
                  key={level}
                  type="button"
                  role="radio"
                  aria-checked={choice.level === level}
                  className={`level-option ${choice.level === level ? 'on' : ''}`}
                  onClick={() => setChoice({ ...choice, level })}
                >
                  <span className="radio" />
                  <span className="level-option-text">
                    <strong>{LEVELS[level].label}</strong>
                    <span>{LEVEL_TEXT[level].text}</span>
                  </span>
                  <span className="badge">{LEVEL_TEXT[level].badge}</span>
                </button>
              ))}
            </div>

            <h2>Le coach</h2>
            <div className="segmented" role="radiogroup" aria-label="Le coach">
              {(
                [
                  [true, 'Partie coachée'],
                  [false, 'Partie libre'],
                ] as const
              ).map(([coached, label]) => (
                <button
                  key={label}
                  type="button"
                  role="radio"
                  aria-checked={(choice.coached !== false) === coached}
                  className={(choice.coached !== false) === coached ? 'on' : ''}
                  onClick={() => setChoice({ ...choice, coached })}
                >
                  {label}
                </button>
              ))}
            </div>
            <p className="coach-mode-note">
              {choice.coached !== false
                ? 'Après chacun de tes coups, le coach te dit si c’était un bon coup et pourquoi.'
                : 'Aucune aide pendant la partie (ni retour du coach, ni indice). Le bilan reste disponible à la fin.'}
            </p>

            <h2>Ta couleur</h2>
            <div className="segmented" role="radiogroup" aria-label="Ta couleur">
              {(
                [
                  ['white', 'Blancs'],
                  ['black', 'Noirs'],
                  ['random', 'Au hasard'],
                ] as const
              ).map(([color, label]) => (
                <button
                  key={color}
                  type="button"
                  role="radio"
                  aria-checked={choice.color === color}
                  className={choice.color === color ? 'on' : ''}
                  onClick={() => setChoice({ ...choice, color })}
                >
                  {label}
                </button>
              ))}
            </div>
          </>
        )}

        <div className="ready">
          <div className="ready-pieces">
            <img src={pieceGold} alt="" />
            <span>VS</span>
            <img src={pieceBlack} alt="" />
          </div>
          <span className="ready-summary">{summary}</span>
          <button ref={startRef} type="button" className="start-btn" onClick={() => onStart(choice)}>
            Commencer la partie
          </button>
          <span className="ready-reminder">Rappel du coach : avant chaque coup, que peut prendre l’adversaire juste après ?</span>
          <button type="button" className="link-btn" onClick={onAccount}>
            {signedIn ? "Compte et synchronisation" : "Déjà un compte ? Connecte-toi pour retrouver tes parties"}
          </button>
        </div>
      </div>
    </div>
  );
}
