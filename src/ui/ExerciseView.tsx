import { useMemo, useState } from 'react';
import type { MoveFacts } from '../analysis/analyze';
import { KEY_QUESTION, reasonText } from '../analysis/explain';
import { CATEGORY_BY_ID, type Exercise, type ExerciseResult } from '../exercises/exercises';
import { BLACK, applyMove, generateMoves, moveToString, parseFEN, type Move } from '../engine';
import { XP_EXERCISE } from '../progress/xp';
import { Board } from './Board';
import { Icon } from './icons';
import { sideName } from './labels';
import { clickSquare, movableSquares, pendingCaptures, targetSquares, type Selection } from './selection';

type Phase = 'play' | 'judging' | 'success' | 'fail' | 'solution';

export interface ExerciseViewProps {
  title: string;
  queue: Exercise[];
  results: ReadonlyMap<string, ExerciseResult>;
  /** Juge un coup avec le moteur (Web Worker). */
  judge: (fen: string, move: string) => Promise<MoveFacts | null>;
  onResult: (id: string, success: boolean) => void;
  onClose: () => void;
}

const NO_SQUARES = new Set<number>();

/** Un coup est réussi s'il est le meilleur, juste (écart minime) ou forcé. */
export const isSuccess = (f: MoveFacts) => f.verdict === 'best' || f.verdict === 'good' || f.verdict === 'forced';

export function ExerciseView({ title, queue, results, judge, onResult, onClose }: ExerciseViewProps) {
  const [index, setIndex] = useState(0);
  const [selection, setSelection] = useState<Selection | null>(null);
  const [phase, setPhase] = useState<Phase>('play');
  const [facts, setFacts] = useState<MoveFacts | null>(null);
  const [tried, setTried] = useState<Move | null>(null);
  const [message, setMessage] = useState<string | undefined>();
  const [score, setScore] = useState({ ok: 0, done: 0 });
  const [error, setError] = useState<string | null>(null);
  /** Une erreur (ou la solution) sur la position en cours : elle ne compte plus comme « réussie du premier coup ». */
  const [missed, setMissed] = useState(false);

  const ex = queue[index];
  const start = useMemo(() => (ex ? parseFEN(ex.fen) : null), [ex]);
  const legal = useMemo(() => (start ? generateMoves(start) : []), [start]);

  if (!ex || !start) {
    return (
      <div className="page exercise-page">
        <header className="an-header">
          <button type="button" className="chip-btn" onClick={onClose}>
            <Icon name="back" size={18} color="#E8C676" />
            Retour à l’Académie
          </button>
          <h1>SÉANCE TERMINÉE</h1>
        </header>
        <section className="an-card ex-done">
          <p>
            {score.ok} position{score.ok > 1 ? 's' : ''} réussie{score.ok > 1 ? 's' : ''} du premier coup sur {score.done}.
          </p>
          <button type="button" className="start-btn" onClick={onClose}>
            Retour à l’Académie
          </button>
        </section>
      </div>
    );
  }

  const position = (phase === 'success' || phase === 'fail') && tried ? applyMove(start, tried) : start;
  const already = results.get(ex.id)?.solved;
  const category = CATEGORY_BY_ID[ex.category];

  const marks = new Map<number, string>();
  if (phase === 'solution' && facts) {
    for (const sq of facts.bestPath) marks.set(sq, 'mark-best');
  } else if ((phase === 'success' || phase === 'fail') && tried) {
    for (const sq of tried.path) marks.set(sq, phase === 'success' ? 'mark-best' : 'mark-played bad');
  }

  const play = (move: Move) => {
    setTried(move);
    setSelection(null);
    setMessage(undefined);
    setPhase('judging');
    setError(null);
    judge(ex.fen, moveToString(move, legal))
      .then((f) => {
        if (!f) return;
        setFacts(f);
        const ok = isSuccess(f);
        onResult(ex.id, ok);
        if (ok && !missed) setScore((s) => ({ ...s, ok: s.ok + 1 }));
        if (!ok) setMissed(true);
        setPhase(ok ? 'success' : 'fail');
      })
      .catch((err: unknown) => {
        setError(String(err));
        setPhase('play');
      });
  };

  const onSquareClick = (sq: number) => {
    if (phase !== 'play') return;
    const r = clickSquare(start, legal, selection, sq);
    if (r.kind === 'play') play(r.move);
    else {
      setSelection(r.selection);
      setMessage(r.message);
    }
  };

  const retry = () => {
    setPhase('play');
    setTried(null);
  };

  const showSolution = () => {
    setMissed(true);
    setPhase('solution');
  };

  const next = () => {
    setScore((s) => ({ ...s, done: s.done + 1 }));
    setIndex((i) => i + 1);
    setPhase('play');
    setTried(null);
    setFacts(null);
    setSelection(null);
    setMessage(undefined);
    setMissed(false);
  };

  return (
    <div className="page exercise-page">
      <header className="an-header">
        <button type="button" className="chip-btn" onClick={onClose}>
          <Icon name="back" size={18} color="#E8C676" />
          Académie
        </button>
        <h1>EXERCICE</h1>
        <span className="an-sub">
          {title} · {index + 1} / {queue.length}
        </span>
      </header>

      <div className="an-body">
        <div className="an-board">
          <Board
            position={position}
            selectedPath={selection?.path ?? []}
            targets={phase === 'play' ? targetSquares(legal, selection) : NO_SQUARES}
            pendingCaptures={phase === 'play' ? pendingCaptures(legal, selection) : NO_SQUARES}
            mustCaptureFrom={phase === 'play' && legal[0]?.captures.length ? movableSquares(legal) : NO_SQUARES}
            hintSquare={null}
            lastMove={null}
            flipped={ex.side === BLACK}
            showNumbers
            disabled={phase !== 'play'}
            onSquareClick={onSquareClick}
            marks={marks}
          />
        </div>

        <div className="an-col">
          <section className="an-card ex-panel">
            <span className="pr-tile-label">{category.title}</span>
            <h2>
              Trouve un bon coup pour les {sideName(ex.side)}
              {already ? ' (déjà réussi)' : ''}
            </h2>
            <p>
              Dans ta partie, au coup {ex.moveNumber}, tu avais joué <b className="tone-loss">{ex.played}</b>, un coup joué trop vite.
              {' '}{category.text}
            </p>
            <p className="ex-question">
              <b className="tone-tip">Avant de jouer :</b> {KEY_QUESTION.charAt(0).toLowerCase() + KEY_QUESTION.slice(1)}
            </p>
            {message && <p className="an-meta">{message}</p>}
            {error && <p className="tone-loss">L’ordinateur n’a pas pu vérifier ce coup : {error}</p>}

            {phase === 'judging' && <p className="an-meta">L’ordinateur vérifie ton coup…</p>}

            {phase === 'success' && facts && (
              <div className="ex-result ok">
                <p>
                  <b className="tone-win">Bravo !</b> {facts.played} est {facts.verdict === 'best' ? 'le meilleur coup' : 'un coup juste'}
                  {facts.verdict === 'good' ? ` (l’ordinateur préférait ${facts.best}, l’écart est minime)` : ''}. +{XP_EXERCISE} XP si
                  c’est ta première réussite.
                </p>
                {facts.reply.length > 0 && <p className="an-meta">Suite attendue : {facts.reply.join(', ')}.</p>}
                <button type="button" className="start-btn" onClick={next}>
                  {index + 1 < queue.length ? 'Position suivante' : 'Terminer'}
                </button>
              </div>
            )}

            {phase === 'fail' && facts && (
              <div className="ex-result bad">
                <p>
                  <b className="tone-loss">Pas encore.</b> Avec {facts.played} :
                </p>
                {facts.reasons.map((r, i) => (
                  <p key={i}>{reasonText(r, facts)}</p>
                ))}
                {facts.reply.length > 0 && <p className="an-meta">Suite attendue : {facts.reply.join(', ')}.</p>}
                <div className="an-actions">
                  <button type="button" className="start-btn" onClick={retry}>
                    Réessayer
                  </button>
                  <button type="button" className="gold-btn" onClick={showSolution}>
                    Voir la solution
                  </button>
                </div>
              </div>
            )}

            {phase === 'solution' && facts && (
              <div className="ex-result">
                <p>
                  La solution : <b className="tone-win">{facts.best}</b>
                  {facts.bestLine.length > 1 ? ` (suite : ${facts.bestLine.join(', ')})` : ''}.
                </p>
                <div className="an-actions">
                  <button type="button" className="gold-btn" onClick={retry}>
                    La jouer moi-même
                  </button>
                  <button type="button" className="start-btn" onClick={next}>
                    {index + 1 < queue.length ? 'Position suivante' : 'Terminer'}
                  </button>
                </div>
              </div>
            )}

            {phase === 'play' && (
              <button type="button" className="link-btn" onClick={next}>
                Passer cette position
              </button>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
