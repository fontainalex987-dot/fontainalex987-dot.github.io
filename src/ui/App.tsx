import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import bouquetSrc from '../assets/fleurs-bouquet.png';
import flowerSrc from '../assets/fleur-seule.png';
import { AiClient } from '../ai/client';
import { LEVELS, type Level } from '../ai/levels';
import { BLACK, Game, WHITE, countMaterial, type Side } from '../engine';
import type { GameAnalysis } from '../analysis/analyze';
import type { SyncResult } from '../storage/sync';
import { AccountDialog } from './AccountDialog';
import { AnalysisView, type AnalysisProgress } from './AnalysisView';
import { Board } from './Board';
import { coachView } from './coach';
import {
  ActionBar,
  Brand,
  CoachCard,
  CoachPanel,
  HistoryCard,
  LevelCard,
  LevelRing,
  Players,
  Rail,
  SkillsCard,
  TabBar,
  type GameActions,
  type PlayerInfo,
} from './components';
import { Icon } from './icons';
import { historyRows } from './labels';
import { NewGameDialog, type NewGameChoice } from './NewGameDialog';
import {
  GameStore,
  MemoryStorage,
  browserStorage,
  metaOf,
  newId,
  restore,
  snapshot,
  type GameMeta,
  type SavedGame,
} from '../storage/games';
import { clickSquare, movableSquares, pendingCaptures, targetSquares, type Selection } from './selection';
import { useCloud } from './useCloud';

type Mode = 'ai' | 'pvp';

interface Settings {
  mode: Mode;
  level: Level;
  humanSide: Side;
}

const HINTS_PER_GAME = 3;
const PLAYER_NAME = 'Alexandre';

const store = new GameStore(browserStorage() ?? new MemoryStorage());

/** État de l'écran d'analyse : la partie analysée et le résultat (ou l'avancement). */
interface AnalysisState {
  saved: SavedGame;
  analysis: GameAnalysis | null;
  progress: AnalysisProgress | null;
  error?: string;
}

const movesKey = (saved: SavedGame) => saved.moves.join(' ');

/** Au démarrage : reprend la dernière partie en cours, s'il y en a une. */
function loadCurrentGame(): { game: Game; meta: GameMeta } | null {
  const saved = store.current();
  if (!saved) return null;
  try {
    return { game: restore(saved), meta: metaOf(saved) };
  } catch {
    // Sauvegarde illisible (format changé, coup refusé) : on la met de côté.
    store.save({ ...saved, status: 'abandoned', updatedAt: new Date().toISOString() });
    return null;
  }
}

function choiceOf(meta: GameMeta): NewGameChoice {
  return { mode: meta.mode, level: meta.level, color: meta.humanSide === WHITE ? 'white' : 'black' };
}

export function App() {
  const [boot] = useState(loadCurrentGame);
  const gameRef = useRef<Game>(boot?.game ?? new Game());
  const metaRef = useRef<GameMeta | null>(boot?.meta ?? null);
  const aiRef = useRef<AiClient | null>(null);
  const hintAiRef = useRef<AiClient | null>(null);
  const analysisAiRef = useRef<AiClient | null>(null);
  const [analysisOpen, setAnalysisOpen] = useState(false);
  const [analysisState, setAnalysisState] = useState<AnalysisState | null>(null);
  const [accountOpen, setAccountOpen] = useState(false);
  const [version, refresh] = useReducer((n: number) => n + 1, 0);
  const [settings, setSettings] = useState<Settings>(
    boot ? { mode: boot.meta.mode, level: boot.meta.level, humanSide: boot.meta.humanSide } : { mode: 'ai', level: 'moyen', humanSide: WHITE },
  );
  const [lastChoice, setLastChoice] = useState<NewGameChoice>(
    boot ? choiceOf(boot.meta) : { mode: 'ai', level: 'moyen', color: 'white' },
  );
  const [dialogOpen, setDialogOpen] = useState(!boot);
  const [selection, setSelection] = useState<Selection | null>(null);
  const [message, setMessage] = useState<string | undefined>(
    boot && boot.game.history.length > 0 ? 'Partie reprise là où tu l’avais laissée.' : undefined,
  );
  const [thinking, setThinking] = useState(false);
  const [aiInfo, setAiInfo] = useState<string | undefined>();
  const [hintSquare, setHintSquare] = useState<number | null>(null);
  const [hintsLeft, setHintsLeft] = useState(HINTS_PER_GAME - (boot?.meta.hintsUsed ?? 0));
  const [hintLoading, setHintLoading] = useState(false);
  const [overlayDismissed, setOverlayDismissed] = useState(false);
  const historyEndRef = useRef<HTMLDivElement>(null);

  /** Reprend une partie enregistrée (venue par exemple de l'autre appareil). */
  const adopt = useCallback((saved: SavedGame, note?: string) => {
    let restored: Game;
    try {
      restored = restore(saved);
    } catch {
      return;
    }
    aiRef.current?.cancelAll();
    hintAiRef.current?.cancelAll();
    const meta = metaOf(saved);
    if (metaRef.current?.id !== meta.id) setAnalysisOpen(false);
    gameRef.current = restored;
    metaRef.current = meta;
    setSettings({ mode: meta.mode, level: meta.level, humanSide: meta.humanSide });
    setLastChoice(choiceOf(meta));
    setHintsLeft(HINTS_PER_GAME - meta.hintsUsed);
    setSelection(null);
    setHintSquare(null);
    setHintLoading(false);
    setAiInfo(undefined);
    setOverlayDismissed(false);
    setDialogOpen(false);
    setMessage(note);
    refresh();
  }, []);

  /** Après une synchronisation : on suit la partie la plus récente, quel que soit l'appareil. */
  const onPulled = useCallback(
    (result: SyncResult) => {
      const meta = metaRef.current;
      const mine = meta ? store.get(meta.id) : undefined;
      const newest = store.current();
      if (newest && newest.id !== meta?.id && (!mine || newest.updatedAt > mine.updatedAt)) {
        adopt(newest, 'Partie reprise depuis ton autre appareil.');
        return;
      }
      if (meta && result.pulled.includes(meta.id) && mine) {
        adopt(mine, 'Partie mise à jour depuis ton autre appareil.');
      }
    },
    [adopt],
  );

  const cloud = useCloud(store, onPulled);
  const { requestSync } = cloud;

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

  // Sauvegarde automatique après chaque coup, annulation, abandon ou indice.
  useEffect(() => {
    const meta = metaRef.current;
    if (!meta) return;
    if (game.history.length === 0 && game.status().kind === 'ongoing') {
      if (store.get(meta.id)) {
        store.remove(meta.id); // partie vide : rien à garder
        requestSync();
      }
      return;
    }
    try {
      if (store.save(snapshot(game, { ...meta, hintsUsed: HINTS_PER_GAME - hintsLeft }))) requestSync();
    } catch (err) {
      console.warn('Sauvegarde impossible', err);
    }
  }, [game, version, hintsLeft, requestSync]);

  const over = view.status.kind !== 'ongoing';
  const aiTurn = settings.mode === 'ai' && !over && view.position.turn !== settings.humanSide;
  const lastPlayed = view.history.length ? view.history[view.history.length - 1] : null;
  const flipped = settings.mode === 'ai' && settings.humanSide === BLACK;

  const clearTransient = () => {
    setSelection(null);
    setMessage(undefined);
    setHintSquare(null);
  };

  useEffect(() => {
    aiRef.current = new AiClient();
    hintAiRef.current = new AiClient();
    analysisAiRef.current = new AiClient();
    return () => {
      aiRef.current?.dispose();
      hintAiRef.current?.dispose();
      analysisAiRef.current?.dispose();
    };
  }, []);

  // Tour de l'ordinateur : on lui demande un coup dans le Web Worker.
  useEffect(() => {
    if (!aiTurn || dialogOpen || !aiRef.current) return;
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
        clearTransient();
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
  }, [aiTurn, dialogOpen, game, settings.level, view.position]);

  const onSquareClick = useCallback(
    (sq: number) => {
      if (over || aiTurn) return;
      const result = clickSquare(view.position, view.legal, selection, sq);
      if (result.kind === 'play') {
        game.play(result.move);
        clearTransient();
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
    hintAiRef.current?.cancelAll();
    setHintLoading(false);
    if (game.cancelResignation()) {
      clearTransient();
      setOverlayDismissed(false);
      refresh();
      return;
    }
    if (!game.undo()) return;
    // Contre l'ordinateur, on revient jusqu'au dernier coup du joueur.
    if (settings.mode === 'ai') {
      while (game.history.length > 0 && game.turn !== settings.humanSide) game.undo();
    }
    clearTransient();
    setAiInfo(undefined);
    setOverlayDismissed(false);
    refresh();
  }, [game, settings]);

  const resign = useCallback(() => {
    if (over || !window.confirm('Abandonner la partie ?')) return;
    aiRef.current?.cancelAll();
    game.resign(settings.mode === 'ai' ? settings.humanSide : game.turn);
    clearTransient();
    refresh();
  }, [game, over, settings]);

  const hint = useCallback(() => {
    if (over || aiTurn || hintsLeft <= 0 || hintLoading || !hintAiRef.current) return;
    setHintLoading(true);
    const posAtRequest = game.position;
    hintAiRef.current
      .think(posAtRequest, 'difficile', { timeMs: 800 })
      .then((result) => {
        if (!result || game.position !== posAtRequest) return;
        // L'indice montre une case à surveiller, pas le coup complet.
        setHintSquare(result.move.from);
        setHintsLeft((n) => n - 1);
      })
      .catch((err: unknown) => setMessage(`Indice indisponible : ${String(err)}`))
      .finally(() => setHintLoading(false));
  }, [aiTurn, game, hintLoading, hintsLeft, over]);

  const startGame = useCallback((choice: NewGameChoice) => {
    aiRef.current?.cancelAll();
    hintAiRef.current?.cancelAll();
    const humanSide: Side =
      choice.color === 'white' ? WHITE : choice.color === 'black' ? BLACK : Math.random() < 0.5 ? WHITE : BLACK;
    const previous = metaRef.current && store.get(metaRef.current.id);
    if (previous && previous.status === 'ongoing') {
      store.save({ ...previous, status: 'abandoned', updatedAt: new Date().toISOString() });
      requestSync();
    }
    metaRef.current = {
      id: newId(),
      createdAt: new Date().toISOString(),
      mode: choice.mode,
      level: choice.level,
      humanSide,
      hintsUsed: 0,
    };
    gameRef.current = new Game();
    setLastChoice(choice);
    setSettings({ mode: choice.mode, level: choice.level, humanSide });
    setSelection(null);
    setMessage(undefined);
    setHintSquare(null);
    setHintsLeft(HINTS_PER_GAME);
    setHintLoading(false);
    setAiInfo(undefined);
    setOverlayDismissed(false);
    setDialogOpen(false);
    refresh();
  }, [requestSync]);

  const openNewGame = useCallback(() => {
    setAnalysisOpen(false);
    setDialogOpen(true);
  }, []);

  /** Réponse de Claude recollée dans l'analyse : gardée avec la partie et synchronisée. */
  const saveClaudeNote = useCallback(
    (key: string, text: string) => {
      const id = analysisState?.saved.id;
      const updated = id ? store.setClaudeNote(id, key, text) : undefined;
      if (!updated) return;
      setAnalysisState((st) => (st && st.saved.id === id ? { ...st, saved: updated } : st));
      requestSync();
    },
    [analysisState, requestSync],
  );

  /** Ouvre l'analyse de la partie terminée (calculée une seule fois, puis gardée avec la partie). */
  const openAnalysis = useCallback(() => {
    const meta = metaRef.current;
    if (!meta) return;
    let saved = store.get(meta.id);
    if (!saved || movesKey(saved) !== movesKey(snapshot(game, meta))) {
      saved = snapshot(game, { ...meta, hintsUsed: HINTS_PER_GAME - hintsLeft });
      store.save(saved);
    }
    setAnalysisOpen(true);
    window.scrollTo(0, 0);
    if (saved.analysis) {
      setAnalysisState({ saved, analysis: saved.analysis, progress: null });
      return;
    }
    // Analyse déjà en cours pour cette même partie : on la laisse continuer.
    if (analysisState && analysisState.saved.id === saved.id && movesKey(analysisState.saved) === movesKey(saved)) {
      if (!analysisState.error) return;
    }
    const target = saved;
    const key = movesKey(target);
    const sides: Side[] = target.mode === 'ai' ? [target.humanSide] : [WHITE, BLACK];
    setAnalysisState({ saved: target, analysis: null, progress: null });
    const sameTarget = (st: AnalysisState | null) => st !== null && st.saved.id === target.id && movesKey(st.saved) === key;
    analysisAiRef.current?.cancelAll();
    analysisAiRef.current
      ?.analyze(target.startFen, target.moves, sides, (done, total) =>
        setAnalysisState((st) => (sameTarget(st) ? { ...st!, progress: { done, total } } : st)),
      )
      .then((analysis) => {
        if (!analysis) return;
        const current = store.get(target.id);
        if (current && movesKey(current) === key) {
          store.attachAnalysis(target.id, analysis);
          requestSync();
        }
        setAnalysisState((st) => (sameTarget(st) ? { ...st!, analysis, progress: null } : st));
      })
      .catch((err: unknown) =>
        setAnalysisState((st) => (sameTarget(st) ? { ...st!, error: String(err) } : st)),
      );
  }, [analysisState, game, hintsLeft, requestSync]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (dialogOpen || analysisOpen || accountOpen) return;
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
  }, [accountOpen, analysisOpen, dialogOpen, undo]);

  useEffect(() => {
    historyEndRef.current?.scrollIntoView({ block: 'nearest' });
  }, [view.history.length]);

  // ---------- Données d'affichage ----------
  const coach = coachView({
    status: view.status,
    turn: view.position.turn,
    mode: settings.mode,
    humanSide: settings.humanSide,
    thinking: thinking || hintLoading,
    mustCapture: view.mustCapture,
    selection,
    legal: view.legal,
    message,
    lastMove: lastPlayed,
    hintSquare,
    plies: view.history.length,
  });
  if (hintLoading && !thinking) {
    coach.title = 'Je cherche un indice…';
    coach.text = 'Un instant.';
  }

  const pieces = (side: Side) => {
    const m = countMaterial(view.position, side);
    return m.men + m.kings;
  };
  const player = (side: Side, isHuman: boolean): PlayerInfo => {
    const color = side === WHITE ? 'Blancs' : 'Noirs';
    if (settings.mode === 'pvp') {
      return { name: color, detail: side === WHITE ? 'Joueur 1' : 'Joueur 2', side, pieces: pieces(side), active: !over && view.position.turn === side };
    }
    return {
      name: isHuman ? PLAYER_NAME : 'Ordinateur',
      detail: isHuman ? `${color} · toi` : `${color} · ${LEVELS[settings.level].label}`,
      side,
      pieces: pieces(side),
      active: !over && view.position.turn === side,
    };
  };
  const leftSide: Side = settings.mode === 'ai' ? settings.humanSide : WHITE;
  const rightSide: Side = leftSide === WHITE ? BLACK : WHITE;
  const left = player(leftSide, true);
  const right = player(rightSide, false);

  const actions: GameActions = {
    canUndo: view.history.length > 0 || view.status.kind === 'win' && view.status.reason === 'resignation',
    canResign: !over && !dialogOpen,
    canHint: !over && !aiTurn && hintsLeft > 0 && !hintLoading && view.legal.length > 1,
    hintsLeft,
    onUndo: undo,
    onResign: resign,
    onHint: hint,
    onAnalyze: over && view.history.length > 0 && metaRef.current ? openAnalysis : undefined,
  };

  const overlay =
    over && !overlayDismissed ? (
      <div className="end-overlay" role="alertdialog" aria-labelledby="end-title">
        <div className="end-box glass">
          <h2 id="end-title" className={`tone-${coach.tone}`}>
            {coach.title}
          </h2>
          <p>{coach.text}</p>
          <div className="end-actions">
            {actions.onAnalyze && (
              <button type="button" className="start-btn" onClick={actions.onAnalyze}>
                Voir l’analyse
              </button>
            )}
            <button type="button" className={actions.onAnalyze ? 'gold-btn' : 'start-btn'} onClick={openNewGame}>
              Nouvelle partie
            </button>
            <button type="button" className="gold-btn" onClick={() => setOverlayDismissed(true)}>
              Voir le plateau
            </button>
          </div>
        </div>
      </div>
    ) : null;

  return (
    <div className="screen">
      <Rail onProfile={() => setAccountOpen(true)} syncStatus={cloud.state.status} />
      <div className="main">
        <img className="bouquet left" src={bouquetSrc} alt="" />
        <img className="bouquet right" src={bouquetSrc} alt="" />
        {analysisOpen && analysisState ? (
          <AnalysisView
            key={analysisState.saved.id}
            saved={analysisState.saved}
            analysis={analysisState.analysis}
            progress={analysisState.progress}
            error={analysisState.error}
            flipped={analysisState.saved.mode === 'ai' && analysisState.saved.humanSide === BLACK}
            onClose={() => setAnalysisOpen(false)}
            onNewGame={openNewGame}
            onSaveNote={saveClaudeNote}
          />
        ) : (
          <>
            <header className="topbar">
              <Brand />
              <Players left={left} right={right} />
              <button type="button" className="chip-btn" onClick={openNewGame}>
                <Icon name="plus" size={18} color="#E8C676" />
                Nouvelle partie
              </button>
            </header>

            <header className="m-header">
              <img src={flowerSrc} alt="" />
              <Brand compact />
              <button type="button" className="chip-btn small" onClick={openNewGame} aria-label="Nouvelle partie">
                <Icon name="plus" size={16} color="#E8C676" />
                Partie
              </button>
              <LevelRing size={44} stroke={4} />
            </header>
            <div className="m-players">
              <Players left={left} right={right} compact />
            </div>

            <div className="play">
              <aside className="coach-col">
                <CoachPanel view={coach} onAnalyze={actions.onAnalyze} />
              </aside>

              <section className="board-col">
                <Board
                  position={view.position}
                  selectedPath={selection?.path ?? []}
                  targets={targetSquares(view.legal, selection)}
                  pendingCaptures={pendingCaptures(view.legal, selection)}
                  mustCaptureFrom={view.mustCapture && !aiTurn ? movableSquares(view.legal) : new Set()}
                  hintSquare={hintSquare}
                  lastMove={lastPlayed?.move ?? null}
                  flipped={flipped}
                  showNumbers
                  disabled={over || aiTurn}
                  onSquareClick={onSquareClick}
                  overlay={overlay}
                />
                <ActionBar actions={actions} />
              </section>

              <aside className="right-col">
                <LevelCard />
                <SkillsCard />
                <HistoryCard rows={historyRows(view.history)}>
                  {aiInfo && settings.mode === 'ai' && <p className="ai-info">{aiInfo}</p>}
                  <div ref={historyEndRef} />
                </HistoryCard>
              </aside>
            </div>

            <div className="m-coach">
              <CoachCard view={coach} actions={actions} />
            </div>
          </>
        )}
      </div>
      <TabBar onProfile={() => setAccountOpen(true)} syncStatus={cloud.state.status} />
      {accountOpen && <AccountDialog cloud={cloud} onClose={() => setAccountOpen(false)} />}

      {dialogOpen && (
        <NewGameDialog
          initial={lastChoice}
          canClose={metaRef.current !== null}
          onStart={startGame}
          onClose={() => setDialogOpen(false)}
          onAccount={() => setAccountOpen(true)}
          signedIn={cloud.state.email !== null}
        />
      )}
    </div>
  );
}
