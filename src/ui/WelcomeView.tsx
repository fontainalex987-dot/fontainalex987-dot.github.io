import { useEffect, useRef, useState, type FormEvent } from 'react';
import garlandSrc from '../assets/guirlande.png';
import pieceBlack from '../assets/piece-noir.png';
import pieceGold from '../assets/piece-or.png';
import { MAX_NAME_LENGTH, cleanName, type Experience } from '../storage/profile';

const EXPERIENCES: { id: Experience; title: string; text: string }[] = [
  { id: 'new', title: 'Je n’ai jamais joué', text: 'On commence par les règles, pas à pas, avec des essais sur le damier.' },
  { id: 'rules', title: 'Je connais les règles', text: 'Tu joues tout de suite contre un adversaire facile, avec des conseils.' },
  { id: 'regular', title: 'Je joue déjà souvent', text: 'Tu commences contre un adversaire moyen.' },
];

export interface WelcomeViewProps {
  initialName?: string;
  onDone: (name: string, experience: Experience) => void;
  onAccount: () => void;
}

/** Premier lancement : prénom puis expérience, pour adapter l'appli au joueur. */
export function WelcomeView({ initialName = '', onDone, onAccount }: WelcomeViewProps) {
  const [step, setStep] = useState<'name' | 'level'>('name');
  const [name, setName] = useState(initialName);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (step === 'name') inputRef.current?.focus();
  }, [step]);

  const submitName = (e: FormEvent) => {
    e.preventDefault();
    if (cleanName(name)) setStep('level');
  };

  return (
    <div className="welcome" role="dialog" aria-modal="true" aria-labelledby="welcome-title">
      <div className="welcome-box glass">
        <div className="welcome-pieces" aria-hidden="true">
          <img src={pieceGold} alt="" />
          <img src={pieceBlack} alt="" />
        </div>
        <h1 id="welcome-title">{step === 'name' ? 'BIENVENUE' : `ENCHANTÉ, ${cleanName(name).toUpperCase()}`}</h1>
        <img className="welcome-garland" src={garlandSrc} alt="" />

        {step === 'name' ? (
          <form className="welcome-form" onSubmit={submitName}>
            <p>Ici, tu apprends à jouer aux dames avec un coach qui t’explique tes coups. Pour commencer :</p>
            <label>
              Comment tu t’appelles ?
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
        ) : (
          <div className="welcome-form">
            <p>Tu connais déjà les dames ? Choisis ce qui te ressemble.</p>
            <div className="welcome-choices">
              {EXPERIENCES.map((x) => (
                <button key={x.id} type="button" className="welcome-choice" onClick={() => onDone(cleanName(name), x.id)}>
                  <strong>{x.title}</strong>
                  <span>{x.text}</span>
                </button>
              ))}
            </div>
            <button type="button" className="link-btn" onClick={() => setStep('name')}>
              Changer de prénom
            </button>
          </div>
        )}

        <button type="button" className="link-btn welcome-account" onClick={onAccount}>
          J’ai déjà un compte : retrouver mes parties
        </button>
      </div>
    </div>
  );
}
