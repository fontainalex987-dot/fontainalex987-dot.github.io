import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { AiClient } from '../ai/client';
import { LEVELS, LEVEL_ORDER, type Level } from '../ai/levels';
import { BLACK, Game, WHITE, type Side } from '../engine';
import { Board } from './Board';
import { historyRows, sideName, statusText } from './labels';
import {
  clickSquare,
  movableSquares,
  pendingCaptures,
  targetSquares,
  type Selection,
} from './selection';

type Mode = 'ai' | 'pvp';

interface Settings {
  mode: Mode;
  level: Level;
  humanSide: Side;
}

const DEFAULT_SETTINGS: Settings = { mode: 'ai', level: 'moyen', humanSide: WHITE };

export function App() {
  const gameRef = useRef<Game>(new Game());
  const aiRef = useRef<AiClient | null>(null);
  const [version, refresh] = useReducer((n: number) => n + 1, 0);
  const [selection, setSelection] = useState<Selection | null>(null);
  const [message, setMessage] = useState<string | undefined>();
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const [draft, setDraft] = useState<Settings>(DEFAULT_SETTINGS);
  const [flipped, setFlipped] = useState(false);
  const [showNumbers, setShowNumbers] = useState(true);
  const [thinking, setThinking] = useState(false);
  const [aiInfo, setAiInfo] = useState<string | undefined>();
  const historyEndRef = useRef<HTMLDivElement>(null);

  const game = gameRef.current;
  // `version` change à chaque coup : on recalcule l'état dérivé de la partie.
  const view = useMemo(() => {
    const legal = game.legalMoves();
    return {
      position: game.position,
      legal,
      status: game.status(),
      mustCapture: legal.length > 0 && legal[0].captures.length > 0,
      history: [...game.history],
    };
  }, [game, version]);

  const over = view.status.kind !== 'ongoing';
  const aiTurn = settings.mode === 'ai' && !over && view.position.turn !== settings.humanSide;
  const lastMove = view.history.length ? view.history[view.history.length - 1].move : null;

  useEffect(() => {
    aiRef.current = new AiClient();
    return () => aiRef.current?.dispose();
  }, []);

  // Tour de l'ordinateur : on lui demande un coup dans le Web Worker.
  useEffect(() => {
    if (!aiTurn || !aiRef.current) return;
    let cancelled = false;
    setThinking(true);
    const minDelay = new Promise((r) => setTimeout(r, 350)); // laisse le temps de voir le coup précédent
    Promise.all([aiRef.current.think(view.position, settings.level), minDelay])
      .then(([result]) => {
        if (cancelled || !result) return;
        game.play(result.move);
        setAiInfo(
          result.forced
            ? 'Ordinateur : coup forcé'
            : `Ordinateur : profondeur ${result.depth}, ${result.nodes.toLocaleString('fr-FR')} positions, ${result.ms} ms`,
        );
        setSelection(null);
        refresh();
      })
      .catch((err: unknown) => {
        if (!cancelled) setMessage(`Erreur de l’ordinateur : ${String(err)}`);
      })
      .finally(() => {
        if (!cancelled) setThinking(false);
      });
    return () => {
      cancelled = true;
      aiRef.current?.cancelAll();
      setThinking(false);
    };
  }, [aiTurn, game, settings.level, view.position]);

  const onSquareClick = useCallback(
    (sq: number) => {
      if (over || aiTurn) return;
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
    [aiTurn, game, over, selection, view],
  );

  const undo = useCallback(() => {
    aiRef.current?.cancelAll();
    if (!game.undo()) return;
    // Contre l'ordinateur, on revient jusqu'au dernier coup du joueur.
    if (settings.mode === 'ai') {
      while (game.history.length > 0 && game.turn !== settings.humanSide) game.undo();
    }
    setSelection(null);
    setMessage(undefined);
    setAiInfo(undefined);
    refresh();
  }, [game, settings]);

  const newGame = useCallback(() => {
    if (game.history.length > 0 && !over && !window.confirm('Abandonner la partie en cours et recommencer ?')) {
      return;
    }
    aiRef.current?.cancelAll();
    gameRef.current = new Game();
    setSettings(draft);
    setFlipped(draft.mode === 'ai' && draft.humanSide === BLACK);
    setSelection(null);
    setMessage(undefined);
    setAiInfo(undefined);
    refresh();
  }, [draft, game, over]);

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
  const opponent =
    settings.mode === 'ai'
      ? `Contre l’ordinateur (${LEVELS[settings.level].label}) · vous jouez les ${sideName(settings.humanSide)}`
      : 'Deux joueurs sur le même écran';
  const draftChanged =
    draft.mode !== settings.mode || draft.level !== settings.level || draft.humanSide !== settings.humanSide;

  return (
    <div className="app">
      <header className="top">
        <h1>Dames</h1>
        <span className="subtitle">{opponent}</span>
      </header>

      <main className="layout">
        <section className="board-wrap">
          <Board
            position={view.position}
            selectedPath={selection?.path ?? []}
            targets={targetSquares(view.legal, selection)}
            pendingCaptures={pendingCaptures(view.legal, selection)}
            mustCaptureFrom={view.mustCapture && !aiTurn ? movableSquares(view.legal) : new Set()}
            lastMove={lastMove}
            flipped={flipped}
            showNumbers={showNumbers}
            disabled={over || aiTurn}
            onSquareClick={onSquareClick}
          />
        </section>

        <aside className="panel">
          <div className={`status ${over ? 'over' : ''}`} role="status" aria-live="polite">
            {!over && <span className={`turn-dot ${view.position.turn === WHITE ? 'white' : 'black'}`} />}
            {thinking ? 'L’ordinateur réfléchit…' : statusText(view.status, view.position.turn, view.mustCapture)}
          </div>
          {message && <div className="hint">{message}</div>}
          {aiInfo && settings.mode === 'ai' && <div className="ai-info">{aiInfo}</div>}

          <div className="actions">
            <button type="button" onClick={undo} disabled={view.history.length === 0} title="Annuler le dernier coup (Ctrl+Z)">
              Annuler
            </button>
            <button type="button" onClick={() => setFlipped((f) => !f)}>
              Retourner le plateau
            </button>
            <label className="toggle">
              <input type="checkbox" checked={showNumbers} onChange={(e) => setShowNumbers(e.target.checked)} />
              Numéros des cases
            </label>
          </div>

          <fieldset className="setup">
            <legend>Nouvelle partie</legend>
            <label>
              Adversaire
              <select value={draft.mode} onChange={(e) => setDraft({ ...draft, mode: e.target.value as Mode })}>
                <option value="ai">Ordinateur</option>
                <option value="pvp">Deux joueurs</option>
              </select>
            </label>
            {draft.mode === 'ai' && (
              <>
                <label>
                  Niveau
                  <select value={draft.level} onChange={(e) => setDraft({ ...draft, level: e.target.value as Level })}>
                    {LEVEL_ORDER.map((l) => (
                      <option key={l} value={l}>
                        {LEVELS[l].label}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Je joue
                  <select
                    value={draft.humanSide}
                    onChange={(e) => setDraft({ ...draft, humanSide: Number(e.target.value) as Side })}
                  >
                    <option value={WHITE}>les Blancs (je commence)</option>
                    <option value={BLACK}>les Noirs</option>
                  </select>
                </label>
              </>
            )}
            <button type="button" className={draftChanged ? 'primary' : ''} onClick={newGame}>
              Commencer
            </button>
          </fieldset>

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
