import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { Game } from '../engine';
import { Board } from './Board';
import { historyRows, statusText } from './labels';
import {
  clickSquare,
  movableSquares,
  pendingCaptures,
  targetSquares,
  type Selection,
} from './selection';

export function App() {
  const gameRef = useRef<Game>(new Game());
  const [version, refresh] = useReducer((n: number) => n + 1, 0);
  const [selection, setSelection] = useState<Selection | null>(null);
  const [message, setMessage] = useState<string | undefined>();
  const [flipped, setFlipped] = useState(false);
  const [showNumbers, setShowNumbers] = useState(true);
  const historyEndRef = useRef<HTMLDivElement>(null);

  const game = gameRef.current;
  // `version` change à chaque coup : on recalcule l'état dérivé de la partie.
  const view = useMemo(() => {
    const legal = game.legalMoves();
    const status = game.status();
    return {
      position: game.position,
      legal,
      status,
      mustCapture: legal.length > 0 && legal[0].captures.length > 0,
      history: [...game.history],
    };
  }, [game, version]);

  const over = view.status.kind !== 'ongoing';
  const lastMove = view.history.length ? view.history[view.history.length - 1].move : null;

  const onSquareClick = useCallback(
    (sq: number) => {
      if (over) return;
      const result = clickSquare(view.position, view.legal, selection, sq);
      if (result.kind === 'play') {
        game.play(result.move);
        setSelection(null);
        setMessage(undefined);
        refresh();
      } else {
        setSelection(result.selection);
        setMessage(result.message);
      }
    },
    [game, over, selection, view],
  );

  const undo = useCallback(() => {
    if (game.undo()) {
      setSelection(null);
      setMessage(undefined);
      refresh();
    }
  }, [game]);

  const newGame = useCallback(() => {
    if (game.history.length > 0 && !over && !window.confirm('Abandonner la partie en cours et recommencer ?')) {
      return;
    }
    gameRef.current = new Game();
    setSelection(null);
    setMessage(undefined);
    refresh();
  }, [game, over]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        undo();
      } else if (e.key === 'Escape') {
        setSelection(null);
        setMessage(undefined);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [undo]);

  useEffect(() => {
    historyEndRef.current?.scrollIntoView({ block: 'nearest' });
  }, [view.history.length]);

  const rows = historyRows(view.history);

  return (
    <div className="app">
      <header className="top">
        <h1>Dames</h1>
        <span className="subtitle">Partie à deux sur le même écran</span>
      </header>

      <main className="layout">
        <section className="board-wrap">
          <Board
            position={view.position}
            selectedPath={selection?.path ?? []}
            targets={targetSquares(view.legal, selection)}
            pendingCaptures={pendingCaptures(view.legal, selection)}
            mustCaptureFrom={view.mustCapture ? movableSquares(view.legal) : new Set()}
            lastMove={lastMove}
            flipped={flipped}
            showNumbers={showNumbers}
            disabled={over}
            onSquareClick={onSquareClick}
          />
        </section>

        <aside className="panel">
          <div className={`status ${over ? 'over' : ''}`} role="status" aria-live="polite">
            {!over && <span className={`turn-dot ${view.position.turn === 1 ? 'white' : 'black'}`} />}
            {statusText(view.status, view.position.turn, view.mustCapture)}
          </div>
          {message && <div className="hint">{message}</div>}

          <div className="actions">
            <button type="button" onClick={undo} disabled={view.history.length === 0} title="Annuler le dernier coup (Ctrl+Z)">
              Annuler
            </button>
            <button type="button" onClick={newGame}>
              Nouvelle partie
            </button>
            <button type="button" onClick={() => setFlipped((f) => !f)}>
              Retourner le plateau
            </button>
            <label className="toggle">
              <input type="checkbox" checked={showNumbers} onChange={(e) => setShowNumbers(e.target.checked)} />
              Numéros des cases
            </label>
          </div>

          <h2>Historique</h2>
          <div className="history">
            {rows.length === 0 && <p className="empty">Aucun coup joué.</p>}
            <ol>
              {rows.map((row) => (
                <li key={row.number}>
                  <span className="n">{row.number}.</span>
                  <span className="mv">{row.white ?? '…'}</span>
                  <span className="mv">{row.black ?? ''}</span>
                </li>
              ))}
            </ol>
            <div ref={historyEndRef} />
          </div>
        </aside>
      </main>
    </div>
  );
}
