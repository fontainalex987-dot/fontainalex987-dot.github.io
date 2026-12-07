import { useEffect, useRef, useState, type FormEvent } from 'react';
import garlandSrc from '../assets/guirlande.png';
import pieceBlack from '../assets/piece-noir.png';
import pieceGold from '../assets/piece-or.png';
import { LEVELS } from '../ai/levels';
import { START_LEVEL } from '../progress/coachPlan';
import { MAX_NAME_LENGTH, cleanName, type Experience } from '../storage/profile';

const EXPERIENCES: { id: Experience; title: string; text: string }[] = [
  { id: 'new', title: 'Je n’ai jamais joué', text: 'On commence par les règles, pas à pas, avec des essais sur le damier.' },
  { id: 'rules', title: 'Je connais les règles', text: 'Tu joues tout de suite contre un adversaire facile, avec des conseils.' },
  { id: 'regular', title: 'Je joue déjà souvent', text: 'Tu commences contre un adversaire moyen.' },
];

/** Où l'on atterrit après la bienvenue. */
export type WelcomeStart = 'rules' | 'play' | 'home';

export interface WelcomeViewProps {
  initialName?: string;
  onDone: (name: string, experience: Experience, start: WelcomeStart) => void;
  onAccount: () => void;
}

const STEPS = ['1. Ton prénom', '2. Ton niveau', '3. Ta 1re partie'] as const;

/** Premier lancement : prénom, niveau, première partie. Pas d'e-mail pour commencer. */
export function WelcomeView({ initialName = '', onDone, onAccount }: WelcomeViewProps) {
  const [step, setStep] = useState<0 | 1 | 2>(0);
  const [name, setName] = useState(initialName);
  const [experience, setExperience] = useState<Experience>('rules');
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (step === 0) inputRef.current?.focus();
  }, [step]);

  const submitName = (e: FormEvent) => {
    e.preventDefault();
    if (cleanName(name)) setStep(1);
  };

  const first = experience === 'new' ? 'rules' : 'play';
  const opponent = LEVELS[START_LEVEL[experience]].label;

  return (
    <div className="welcome" role="dialog" aria-modal="true" aria-labelledby="welcome-title">
      <div className="welcome-box glass">
        <div className="welcome-pieces" aria-hidden="true">
          <img src={pieceGold} alt="" />
          <img src={pieceBlack} alt="" />
        </div>
        <h1 id="welcome-title">{step === 0 ? 'BIENVENUE' : step === 1 ? `ENCHANTÉ, ${cleanName(name).toUpperCase()}` : 'TA PREMIÈRE PARTIE'}</h1>
        <img className="welcome-garland" src={garlandSrc} alt="" />

        <ol className="welcome-steps" aria-label="Étapes">
          {STEPS.map((label, i) => (
            <li key={label} className={i === step ? 'current' : i < step ? 'done' : ''} aria-current={i === step ? 'step' : undefined}>
              <span className="welcome-bar" />
              {label}
            </li>
          ))}
        </ol>

        {step === 0 && (
          <form className="welcome-form" onSubmit={submitName}>
            <p>
              <b>Apprends à ne plus perdre de pions bêtement.</b> Tu joues contre l’ordinateur, un coach te prévient quand un coup est dangereux, et
              t’explique après la partie.
            </p>
            <label>
              Comment doit-on t’appeler ?
              <input
                ref={inputRef}
                type="text"
                autoComplete="given-name"
                maxLength={MAX_NAME_LENGTH}
                placeholder="Ton prénom"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </label>
            <button type="submit" className="start-btn" disabled={!cleanName(name)}>
              Continuer
            </button>
          </form>
        )}

        {step === 1 && (
          <div className="welcome-form">
            <p>Tu connais déjà les dames ? Choisis ce qui te ressemble.</p>
            <div className="welcome-choices">
              {EXPERIENCES.map((x) => (
                <button
                  key={x.id}
                  type="button"
                  className="welcome-choice"
                  onClick={() => {
                    setExperience(x.id);
                    setStep(2);
                  }}
                >
                  <strong>{x.title}</strong>
                  <span>{x.text}</span>
                </button>
              ))}
            </div>
            <button type="button" className="link-btn" onClick={() => setStep(0)}>
              Changer de prénom
            </button>
          </div>
        )}

        {step === 2 && (
          <div className="welcome-form">
            <p>
              {first === 'rules'
                ? 'On commence par les règles : sept petites leçons de cinq minutes, avec le damier à toucher. Ta première partie viendra ensuite.'
                : `Ta première partie sera contre ${opponent}. Le coach te prévient quand un coup est dangereux, puis te fait un bilan.`}
            </p>
            <button type="button" className="start-btn" onClick={() => onDone(cleanName(name), experience, first)}>
              {first === 'rules' ? 'Commencer les règles' : 'Jouer ma première partie'}
            </button>
            <button type="button" className="link-btn" onClick={() => onDone(cleanName(name), experience, 'home')}>
              Voir l’accueil d’abord
            </button>
            <button type="button" className="link-btn" onClick={() => setStep(1)}>
              Changer de niveau
            </button>
          </div>
        )}

        <p className="welcome-note">Pas besoin d’e-mail pour commencer. Tu pourras créer un compte plus tard pour garder ta progression.</p>
        <button type="button" className="link-btn welcome-account" onClick={onAccount}>
          J’ai déjà un compte : retrouver mes parties
        </button>
      </div>
    </div>
  );
}
