import { useEffect, useMemo, useState } from 'react';
import type { GameAnalysis, MoveAnalysis, MoveFacts } from '../analysis/analyze';
import { moveFeedback } from '../analysis/feedback';
import { criticalMoments, questionFor, reasonWithoutBoard } from '../analysis/review';
import { CHECK_LOSS } from '../analysis/thresholds';
import {
  applyMove,
  generateMoves,
  initialPosition,
  moveToString,
  parseFEN,
  parseMove,
  sameMove,
  toFEN,
  type Move,
  type Position,
} from '../engine';
import type { SavedGame } from '../storage/games';
import { Board } from './Board';
import { clickSquare, pendingCaptures, targetSquares, type Selection } from './selection';

/**
 * Rejeu automatique : le moteur rejoue la partie et s'arrête avant chaque erreur du joueur.
 * Le joueur cherche le coup ; puis le bon coup et sa suite (2 à 3 coups) sont montrés sur le plateau.
 */
export interface GameReplayProps {
  saved: SavedGame;
  analysis: GameAnalysis;
  flipped: boolean;
  /** Juge un coup proposé (moteur, dans le Web Worker). */
  onJudge: (fen: string, move: string) => Promise<MoveFacts | null>;
  onExit: () => void;
  /** Un seul moment (« Retrouve le bon coup ») au lieu de tout le rejeu. */
  onlyMoment?: MoveAnalysis;
  /** Un moment est terminé : trouvé ou non, et du premier coup ou pas. Sert à la révision espacée. */
  onTried?: (m: MoveAnalysis, found: boolean, firstTry: boolean) => void;
}

/** Délai entre deux coups pendant le rejeu, et pendant la suite du bon coup. */
export const REPLAY_STEP_MS = 650;
export const LINE_STEP_MS = 1000;
/** Nombre de coups montrés après le bon coup (lui compris). */
export const LINE_LENGTH = 3;

type Phase = 'auto' | 'ask' | 'judging' | 'wrong' | 'line' | 'done';

const NO_SQUARES = new Set<number>();

/** Positions successives de la partie (index = nombre de demi-coups joués) et coups joués. */
export function gamePositions(saved: SavedGame): { positions: Position[]; moves: Move[] } {
  let pos = saved.startFen ? parseFEN(saved.startFen) : initialPosition();
  const positions = [pos];
  const moves: Move[] = [];
  for (const text of saved.moves) {
    const m = parseMove(pos, text);
    if (!m) break;
    moves.push(m);
    pos = applyMove(pos, m);
    positions.push(pos);
  }
  return { positions, moves };
}

/** Suite du bon coup : positions et coups (le bon coup puis la suite attendue). */
export function bestLinePositions(m: MoveAnalysis, length = LINE_LENGTH): { positions: Position[]; moves: Move[] } {
  let pos = parseFEN(m.fenBefore);
  const positions = [pos];
  const moves: Move[] = [];
  for (const text of m.bestLine.slice(0, length)) {
    const mv = parseMove(pos, text);
    if (!mv) break;
    moves.push(mv);
    pos = applyMove(pos, mv);
    positions.push(pos);
  }
  return { positions, moves };
}

/** Pourquoi le coup joué dans la partie était une erreur (sans renvoi aux marques du plateau). */
export const gameMoveWhy = (m: MoveFacts): string => reasonWithoutBoard(m);

export function GameReplay({ saved, analysis, flipped, onJudge, onExit, onlyMoment, onTried }: GameReplayProps) {
  const game = useMemo(() => gamePositions(saved), [saved]);
  const moments = useMemo(() => (onlyMoment ? [onlyMoment] : criticalMoments(analysis)), [analysis, onlyMoment]);
  const [ply, setPly] = useState(onlyMoment ? onlyMoment.ply : 0);
  const [index, setIndex] = useState(0);
  const [phase, setPhase] = useState<Phase>(onlyMoment ? 'ask' : moments.length ? 'auto' : 'done');
  const [selection, setSelection] = useState<Selection | null>(null);
  const [message, setMessage] = useState<string | undefined>();
  const [tries, setTries] = useState(0);
  const [found, setFound] = useState(0);
  /** Le joueur a trouvé (true) ou a demandé la solution (false). */
  const [success, setSuccess] = useState(false);
  const [lineStep, setLineStep] = useState(0);

  const moment = moments[index] as MoveAnalysis | undefined;
  const line = useMemo(() => (moment ? bestLinePositions(moment) : null), [moment]);

  // Rejeu automatique jusqu'au prochain moment critique.
  useEffect(() => {
    if (phase !== 'auto') return;
    if (moment && ply >= moment.ply) {
      setPly(moment.ply);
      setPhase('ask');
      return;
    }
    if (ply >= game.moves.length) {
      setPhase('done');
      return;
    }
    const t = setTimeout(() => setPly((p) => p + 1), REPLAY_STEP_MS);
    return () => clearTimeout(t);
  }, [phase, ply, moment, game.moves.length]);

  // Suite du bon coup, montrée coup par coup.
  useEffect(() => {
    if (phase !== 'line' || !line || lineStep >= line.moves.length) return;
    const t = setTimeout(() => setLineStep((s) => s + 1), LINE_STEP_MS);
    return () => clearTimeout(t);
  }, [phase, line, lineStep]);

  const askPosition = moment ? game.positions[moment.ply] : null;
  const legal = useMemo(() => (askPosition ? generateMoves(askPosition) : []), [askPosition]);

  const showLine = (won: boolean) => {
    if (moment) onTried?.(moment, won, won && tries === 0);
    setSuccess(won);
    if (won) setFound((n) => n + 1);
    setSelection(null);
    setLineStep(0);
    setPhase('line');
  };

  const attempt = (move: Move) => {
    if (!moment || !askPosition) return;
    setSelection(null);
    const best = parseMove(askPosition, moment.best);
    if (best && sameMove(best, move)) {
      setMessage('C’est le meilleur coup.');
      showLine(true);
      return;
    }
    const text = moveToString(move, legal);
    setTries((n) => n + 1);
    if (text === moment.played) {
      setMessage('C’est le coup joué dans la partie : cherche autre chose.');
      setPhase('wrong');
      return;
    }
    setPhase('judging');
    onJudge(toFEN(askPosition), text)
      .then((facts) => {
        if (!facts) {
          setMessage('Je n’ai pas pu juger ce coup. Réessaie.');
          setPhase('wrong');
        } else if (facts.loss < CHECK_LOSS) {
          setMessage(`${text} est bon aussi. L’ordinateur préférait ${moment.best}.`);
          showLine(true);
        } else {
          setMessage(`${text} : ${moveFeedback(facts).title} ${gameMoveWhy(facts)}`);
          setPhase('wrong');
        }
      })
      .catch(() => {
        setMessage('Je n’ai pas pu juger ce coup. Réessaie.');
        setPhase('wrong');
      });
  };

  const onSquareClick = (sq: number) => {
    if ((phase !== 'ask' && phase !== 'wrong') || !askPosition) return;
    const r = clickSquare(askPosition, legal, selection, sq);
    if (r.kind === 'play') attempt(r.move);
    else {
      setSelection(r.selection);
      if (r.message) setMessage(r.message);
      if (phase === 'wrong') setPhase('ask');
    }
  };

  const next = () => {
    if (!moment) return;
    if (onlyMoment) {
      onExit();
      return;
    }
    setPly(moment.ply + 1); // on reprend la vraie partie, après le coup réellement joué
    setIndex((i) => i + 1);
    setTries(0);
    setMessage(undefined);
    setPhase(index + 1 < moments.length ? 'auto' : 'done');
  };

  const skipToMoment = () => {
    if (moment) setPly(moment.ply);
  };

  // Position et marques affichées.
  let position: Position = game.positions[Math.min(ply, game.positions.length - 1)];
  const marks = new Map<number, string>();
  let lastMove: Move | null = ply > 0 ? game.moves[ply - 1] ?? null : null;
  if ((phase === 'ask' || phase === 'wrong' || phase === 'judging') && askPosition) {
    position = askPosition;
    lastMove = moment && moment.ply > 0 ? game.moves[moment.ply - 1] : null;
  }
  if (phase === 'line' && line) {
    position = line.positions[lineStep];
    lastMove = lineStep > 0 ? line.moves[lineStep - 1] : null;
    if (lineStep === 0 && line.moves[0]) for (const sq of line.moves[0].path) marks.set(sq, 'mark-best');
    if (lineStep === 1 && line.moves[0]) for (const sq of line.moves[0].path) marks.set(sq, 'mark-best');
  }
  const interactive = phase === 'ask' || phase === 'wrong';

  const moveNo = moment?.moveNumber;
  return (
    <div className="an-replay">
      <div className="an-board">
        <Board
          position={position}
          selectedPath={interactive ? selection?.path ?? [] : []}
          targets={interactive ? targetSquares(legal, selection) : NO_SQUARES}
          pendingCaptures={interactive ? pendingCaptures(legal, selection) : NO_SQUARES}
          mustCaptureFrom={NO_SQUARES}
          hintSquare={null}
          lastMove={lastMove}
          flipped={flipped}
          showNumbers
          disabled={!interactive}
          onSquareClick={onSquareClick}
          marks={marks}
        />
      </div>

      <section className="an-card an-replay-panel" aria-live="polite">
        <span className="an-moment-label">
          Rejeu · {moments.length === 0 ? 'aucune erreur' : `moment ${Math.min(index + 1, moments.length)} sur ${moments.length}`}
        </span>

        {phase === 'auto' && (
          <>
            <h2 className="an-moment-title">L’ordinateur rejoue ta partie…</h2>
            <p>
              Coup {Math.floor(ply / 2) + 1}. Il s’arrêtera {moment ? `au coup ${moment.moveNumber}` : 'à la fin'} pour te demander de trouver
              le bon coup.
            </p>
            {moment && (
              <button type="button" className="gold-btn" onClick={skipToMoment}>
                Aller au coup {moment.moveNumber}
              </button>
            )}
          </>
        )}

        {(phase === 'ask' || phase === 'wrong' || phase === 'judging') && moment && (
          <>
            <h2 className="an-moment-title">Coup {moveNo} : trouve le coup.</h2>
            <p>
              Dans la partie, tu as joué <b>{moment.played}</b> et ce n’était pas le bon. Joue mieux sur le plateau.
            </p>
            <p className="an-moment-question">
              <b>Avant de jouer :</b> {questionFor(moment)}
            </p>
            {phase === 'judging' && <p className="an-meta">Je regarde ton coup…</p>}
            {message && phase !== 'judging' && <p className={phase === 'wrong' ? 'tone-loss' : 'an-meta'}>{message}</p>}
            {phase === 'wrong' && (
              <div className="an-actions">
                <button type="button" className="gold-btn" onClick={() => setPhase('ask')}>
                  Réessayer
                </button>
                <button type="button" className="gold-btn" onClick={() => showLine(false)}>
                  Voir la solution
                </button>
              </div>
            )}
            {phase === 'ask' && tries > 0 && (
              <button type="button" className="gold-btn" onClick={() => showLine(false)}>
                Voir la solution
              </button>
            )}
          </>
        )}

        {phase === 'line' && moment && (
          <>
            <h2 className={`an-moment-title ${success ? 'tone-win' : ''}`}>{success ? 'Trouvé !' : `La solution : ${moment.best}`}</h2>
            {message && success && <p>{message}</p>}
            {onTried && <p className="an-meta">Ce moment est ajouté à ta révision : tu le reverras demain.</p>}
            <p>
              La suite : <b>{moment.bestLine.slice(0, LINE_LENGTH).join(', ')}</b>
              {line && lineStep < line.moves.length ? ' …' : '.'}
            </p>
            <p>
              Ton coup dans la partie, <b>{moment.played}</b> : {gameMoveWhy(moment)}
            </p>
            <div className="an-actions">
              <button type="button" className="gold-btn" onClick={() => setLineStep(0)} disabled={!line || lineStep < line.moves.length}>
                Revoir la suite
              </button>
              <button type="button" className="start-btn" onClick={next}>
                {index + 1 < moments.length ? 'Continuer le rejeu' : 'Terminer'}
              </button>
            </div>
          </>
        )}

        {phase === 'done' && (
          <>
            <h2 className="an-moment-title">Rejeu terminé</h2>
            <p>
              {moments.length === 0
                ? 'Aucune erreur à retravailler dans cette partie.'
                : `Tu as trouvé ${found} coup${found > 1 ? 's' : ''} sur ${moments.length}.`}
            </p>
          </>
        )}

        <button type="button" className="chip-btn an-replay-exit" onClick={onExit}>
          Revenir au bilan
        </button>
      </section>
    </div>
  );
}

