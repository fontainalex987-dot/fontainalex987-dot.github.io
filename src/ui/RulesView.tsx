import { useMemo, useState } from 'react';
import guirlandeSrc from '../assets/guirlande.png';
import { applyMove, generateMoves, parseFEN, type Move } from '../engine';
import { LESSONS, lessonSolved } from '../learn/rules';
import { Board } from './Board';
import { Icon } from './icons';
import { clickSquare, movableSquares, pendingCaptures, targetSquares, type Selection } from './selection';

const NO_SQUARES = new Set<number>();

export interface RulesViewProps {
  lessonsDone: readonly number[];
  onLessonDone: (n: number) => void;
  /** Fin du guide : première partie conseillée. */
  onPlay: () => void;
  onClose: () => void;
}

/** Guide des règles : une leçon à la fois, avec un essai sur le damier. */
export function RulesView({ lessonsDone, onLessonDone, onPlay, onClose }: RulesViewProps) {
  const firstTodo = LESSONS.findIndex((l) => !lessonsDone.includes(l.n));
  const [index, setIndex] = useState(firstTodo === -1 ? 0 : firstTodo);
  const [played, setPlayed] = useState<Move | null>(null);
  const [selection, setSelection] = useState<Selection | null>(null);
  const [message, setMessage] = useState<string | undefined>();
  const [wrong, setWrong] = useState(false);

  const lesson = LESSONS[index];
  const start = useMemo(() => parseFEN(lesson.fen), [lesson]);
  const legal = useMemo(() => generateMoves(start), [start]);
  const solved = lesson.task === 'look' || played !== null;
  const position = played ? applyMove(start, played) : start;
  const last = index === LESSONS.length - 1;

  const marks = new Map<number, string>();
  if (played) for (const sq of played.path) marks.set(sq, 'mark-best');
  else if (!selection) for (const sq of lesson.highlight ?? []) marks.set(sq, 'mark-best');

  const goTo = (i: number) => {
    setIndex(i);
    setPlayed(null);
    setSelection(null);
    setMessage(undefined);
    setWrong(false);
    window.scrollTo(0, 0);
  };

  const next = () => {
    onLessonDone(lesson.n);
    if (last) onPlay();
    else goTo(index + 1);
  };

  const onSquareClick = (sq: number) => {
    if (solved) return;
    const r = clickSquare(start, legal, selection, sq);
    if (r.kind === 'play') {
      setSelection(null);
      if (lessonSolved(lesson, start, r.move)) {
        setPlayed(r.move);
        onLessonDone(lesson.n);
        setMessage(undefined);
        setWrong(false);
      } else {
        setWrong(true);
        setMessage('Pas tout à fait : relis la consigne et réessaie.');
      }
    } else {
      setSelection(r.selection);
      setMessage(r.message);
    }
  };

  return (
    <div className="page rules-page">
      <header className="an-header">
        <button type="button" className="chip-btn" onClick={onClose}>
          <Icon name="back" size={18} color="#E8C676" />
          Accueil
        </button>
        <h1>APPRENDRE LES RÈGLES</h1>
        <span className="an-sub">
          Leçon {index + 1} sur {LESSONS.length} · {lesson.title}
        </span>
        <img className="an-garland" src={guirlandeSrc} alt="" />
      </header>

      <div className="rules-steps" aria-label="Leçons">
        {LESSONS.map((l, i) => (
          <button
            key={l.n}
            type="button"
            className={`rules-step ${i === index ? 'current' : ''} ${lessonsDone.includes(l.n) ? 'done' : ''}`}
            onClick={() => goTo(i)}
            aria-label={`Leçon ${i + 1} : ${l.title}`}
            aria-current={i === index ? 'step' : undefined}
          >
            {lessonsDone.includes(l.n) ? '✓' : i + 1}
          </button>
        ))}
      </div>

      <div className="an-body">
        <div className="an-board">
          <Board
            position={position}
            selectedPath={selection?.path ?? []}
            targets={solved ? NO_SQUARES : targetSquares(legal, selection)}
            pendingCaptures={solved ? NO_SQUARES : pendingCaptures(legal, selection)}
            mustCaptureFrom={!solved && legal[0]?.captures.length ? movableSquares(legal) : NO_SQUARES}
            hintSquare={null}
            lastMove={null}
            flipped={false}
            showNumbers={false}
            disabled={solved}
            onSquareClick={onSquareClick}
            marks={marks}
          />
        </div>

        <div className="an-col">
          <section className="an-card rules-card">
            <h2>{lesson.title}</h2>
            {lesson.text.map((t, i) => (
              <p key={i}>{t}</p>
            ))}
            <p className="rules-goal">
              <b className="tone-tip">{lesson.task === 'look' ? 'Regarde :' : 'À toi :'}</b> {lesson.goal}
            </p>
            {message && <p className={wrong ? 'tone-loss' : 'an-meta'}>{message}</p>}
            {played && <p className="rules-success tone-win">{lesson.success}</p>}
            <div className="an-actions">
              {index > 0 && (
                <button type="button" className="gold-btn" onClick={() => goTo(index - 1)}>
                  Précédent
                </button>
              )}
              {played && (
                <button type="button" className="gold-btn" onClick={() => goTo(index)}>
                  Recommencer
                </button>
              )}
              <button type="button" className="start-btn" onClick={next} disabled={!solved}>
                {last ? 'Jouer ma première partie' : 'Leçon suivante'}
              </button>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
