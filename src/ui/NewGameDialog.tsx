import { useEffect, useRef, useState } from 'react';
import garlandSrc from '../assets/guirlande.png';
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
  facile: { text: 'Il joue vite et se trompe souvent. Tu gagnes en comprenant les bases.', badge: 'Pour t’échauffer' },
  moyen: { text: 'Il voit les prises simples, mais tombe dans les pièges à deux coups.', badge: 'Pour progresser' },
  difficile: { text: 'Il punit chaque coup joué sans regarder la réponse.', badge: 'Pour t’éprouver' },
};

const COLOR_TEXT: Record<ColorChoice, string> = {
  white: 'Tu joues les Blancs (pions dorés)',
  black: 'Tu joues les Noirs',
  random: 'Ta couleur est tirée au hasard',
};

/** Fenêtre « Nouvelle partie » : trois choix, puis on joue. Couleur et partie à deux : « Changer ces réglages ». */
export function NewGameDialog({
  initial,
  advised,
  hints,
  canClose,
  onStart,
  onClose,
}: {
  initial: NewGameChoice;
  /** Adversaire conseillé pour ce joueur. */
  advised: Level;
  /** Indices permis par partie (rappelé dans le résumé). */
  hints: number;
  canClose: boolean;
  onStart: (choice: NewGameChoice) => void;
  onClose: () => void;
}) {
  const [choice, setChoice] = useState<NewGameChoice>(initial);
  const [more, setMore] = useState(false);
  const startRef = useRef<HTMLButtonElement>(null);
  const coached = choice.coached !== false;

  useEffect(() => {
    startRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && canClose) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [canClose, onClose]);

  const summary =
    choice.mode === 'pvp'
      ? 'Deux joueurs sur le même écran · sans limite de temps'
      : `${COLOR_TEXT[choice.color]} · sans limite de temps${coached ? ` · ${hints} indices` : ''}`;

  return (
    <div className="dialog-backdrop" role="presentation">
      <div className="dialog glass newgame" role="dialog" aria-modal="true" aria-labelledby="new-game-title">
        {canClose && (
          <button type="button" className="dialog-close" onClick={onClose} aria-label="Fermer">
            <Icon name="close" />
          </button>
        )}
        <div className="dialog-head">
          <h1 id="new-game-title">NOUVELLE PARTIE</h1>
          <span>Trois choix, puis on joue.</span>
          <img src={garlandSrc} alt="" />
        </div>

        {choice.mode === 'ai' ? (
          <>
            <h2>Contre qui veux-tu jouer ?</h2>
            <div className="choice-grid three" role="radiogroup" aria-label="Adversaire">
              {LEVEL_ORDER.map((level) => (
                <button
                  key={level}
                  type="button"
                  role="radio"
                  aria-checked={choice.level === level}
                  className={`choice-card ${choice.level === level ? 'on' : ''}`}
                  onClick={() => setChoice({ ...choice, level })}
                >
                  {level === advised && <span className="advised">Conseillé pour toi</span>}
                  <strong>{LEVELS[level].label}</strong>
                  <span className="badge">{LEVEL_TEXT[level].badge}</span>
                  <span className="choice-text">{LEVEL_TEXT[level].text}</span>
                </button>
              ))}
            </div>

            <h2>Comment veux-tu jouer ?</h2>
            <div className="choice-grid two" role="radiogroup" aria-label="Mode de jeu">
              {(
                [
                  [true, 'Partie coachée', 'Le coach te prévient quand un coup est dangereux.'],
                  [false, 'Partie libre', 'Aucun commentaire. Le bilan arrive à la fin.'],
                ] as const
              ).map(([value, title, text]) => (
                <button
                  key={title}
                  type="button"
                  role="radio"
                  aria-checked={coached === value}
                  className={`choice-card mode ${coached === value ? 'on' : ''}`}
                  onClick={() => setChoice({ ...choice, coached: value })}
                >
                  <span className="radio" />
                  <span className="mode-text">
                    <strong>{title}</strong>
                    <span className="choice-text">{text}</span>
                  </span>
                </button>
              ))}
            </div>
          </>
        ) : (
          <p className="coach-mode-note">Les deux joueurs jouent à tour de rôle sur le même écran, sans coach.</p>
        )}

        <div className="newgame-settings">
          <span className="newgame-summary">{summary}</span>
          <button type="button" className="link-btn" aria-expanded={more} onClick={() => setMore(!more)}>
            {more ? 'Masquer les réglages' : 'Changer ces réglages'}
          </button>
        </div>

        {more && (
          <div className="newgame-more">
            <h2>Adversaire</h2>
            <div className="segmented" role="radiogroup" aria-label="Type d’adversaire">
              {(
                [
                  ['ai', 'L’ordinateur'],
                  ['pvp', 'Un ami sur cet écran'],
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
          </div>
        )}

        <div className="ready">
          <button ref={startRef} type="button" className="start-btn" onClick={() => onStart(choice)}>
            Commencer la partie
          </button>
        </div>
      </div>
    </div>
  );
}
