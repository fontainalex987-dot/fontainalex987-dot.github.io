import { Fragment, useEffect, useRef, useState, type ReactNode } from 'react';
import { MAX_NOTE_LENGTH } from '../analysis/claudePrompt';

/** Adresse d'une nouvelle conversation Claude (aucune donnée transmise dans le lien). */
const CLAUDE_URL = 'https://claude.ai/new';

/** **gras** → <b>, le reste en texte brut (pas de HTML injecté). */
function inline(text: string): ReactNode[] {
  return text.split(/(\*\*[^*]+\*\*)/g).map((part, i) =>
    part.startsWith('**') && part.endsWith('**') && part.length > 4 ? <b key={i}>{part.slice(2, -2)}</b> : <Fragment key={i}>{part}</Fragment>,
  );
}

/** Affichage simple de la réponse de Claude (titres, listes, gras). */
export function NoteText({ text }: { text: string }) {
  const lines = text.split(/\r?\n/).map((l) => l.trimEnd());
  return (
    <div className="claude-note">
      {lines.map((line, i) => {
        if (!line.trim()) return null;
        const heading = /^#{1,6}\s+(.*)$/.exec(line);
        if (heading) return <p key={i} className="claude-note-title">{inline(heading[1].replace(/\*\*/g, ''))}</p>;
        const item = /^\s*(?:[-*•]|\d+[.)])\s+/.test(line);
        return (
          <p key={i} className={item ? 'claude-note-item' : undefined}>
            {inline(line.replace(/^\s*[-*•]\s+/, '• '))}
          </p>
        );
      })}
    </div>
  );
}

type CopyState = 'idle' | 'copied' | 'manual';

export interface ClaudeBoxProps {
  /** Libellé du bouton (« Expliquer ce coup avec Claude »…). */
  askLabel: string;
  /** Fabrique le texte à coller dans Claude. */
  prompt: () => string;
  note?: string;
  onSave: (text: string) => void;
}

/**
 * Mode copier-coller (étape 7) : copie un texte prêt à coller dans la conversation Claude du joueur,
 * puis accueille la réponse recollée pour la garder avec la partie (synchronisée comme le reste).
 */
export function ClaudeBox({ askLabel, prompt, note, onSave }: ClaudeBoxProps) {
  const [open, setOpen] = useState(false);
  const [copy, setCopy] = useState<CopyState>('idle');
  const [text, setText] = useState('');
  const [draft, setDraft] = useState('');
  const manualRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (copy === 'manual') manualRef.current?.select();
  }, [copy]);

  const ask = async () => {
    const value = prompt();
    setText(value);
    setDraft(note ?? '');
    setOpen(true);
    try {
      await navigator.clipboard.writeText(value);
      setCopy('copied');
    } catch {
      setCopy('manual'); // presse-papiers refusé : le joueur copie lui-même
    }
  };

  const edit = () => {
    setDraft(note ?? '');
    setText('');
    setCopy('idle');
    setOpen(true);
  };

  const save = () => {
    onSave(draft.slice(0, MAX_NOTE_LENGTH));
    setOpen(false);
  };

  return (
    <div className="claude-box">
      {note && !open && (
        <>
          <NoteText text={note} />
          <div className="claude-note-actions">
            <button type="button" className="link-btn" onClick={edit}>
              Modifier la réponse
            </button>
            <button type="button" className="link-btn" onClick={() => onSave('')}>
              Effacer
            </button>
          </div>
        </>
      )}

      {!open && (
        <button type="button" className="gold-btn claude-ask" onClick={() => void ask()}>
          {note ? 'Recopier la question pour Claude' : askLabel}
        </button>
      )}

      {open && (
        <div className="claude-steps">
          {copy === 'copied' && (
            <p className="claude-step">
              <b>1.</b> Texte copié. Colle-le dans ta conversation Claude{' '}
              <a href={CLAUDE_URL} target="_blank" rel="noopener noreferrer">
                (ouvrir Claude)
              </a>
              .
            </p>
          )}
          {copy === 'manual' && (
            <>
              <p className="claude-step">
                <b>1.</b> Copie ce texte et colle-le dans ta conversation Claude{' '}
                <a href={CLAUDE_URL} target="_blank" rel="noopener noreferrer">
                  (ouvrir Claude)
                </a>
                .
              </p>
              <textarea ref={manualRef} className="claude-text" readOnly value={text} rows={6} />
            </>
          )}
          <p className="claude-step">
            <b>{copy === 'idle' ? '' : '2. '}</b>
            Recolle ici la réponse de Claude pour la garder avec la partie (facultatif).
          </p>
          <textarea
            className="claude-text"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            rows={6}
            maxLength={MAX_NOTE_LENGTH}
            placeholder="Réponse de Claude…"
            aria-label="Réponse de Claude"
          />
          <div className="claude-note-actions">
            <button type="button" className="start-btn" onClick={save} disabled={!draft.trim() && !note}>
              Enregistrer la réponse
            </button>
            <button type="button" className="link-btn" onClick={() => setOpen(false)}>
              Fermer
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
