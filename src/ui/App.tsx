import { useCallback, useEffect, useMemo, useReducer, useRef, useState, type ReactElement } from 'react';
import bouquetSrc from '../assets/fleurs-bouquet.png';
import flowerSrc from '../assets/fleur-seule.png';
import { AiClient } from '../ai/client';
import { LEVELS, type Level } from '../ai/levels';
import { BLACK, Game, WHITE, countMaterial, moveToString, parseFEN, parseMove, toFEN, type Move, type Side } from '../engine';
import type { GameAnalysis, MoveAnalysis } from '../analysis/analyze';
import { dangerMarks, moveFeedback, type MoveFeedback } from '../analysis/feedback';
import { CATEGORY_BY_ID, buildExercises, categoryQueue, exerciseFromMove, type CategoryId, type Exercise } from '../exercises/exercises';
import { dayKey, dayStreaks } from '../progress/stats';
import { START_LEVEL, dailyPlan, levelAdvice } from '../progress/coachPlan';
import { todayItems } from '../progress/today';
import { buildProgram, lastObjective, measures, themesWithExercises } from '../progress/coachProgram';
import { COACH_NOTE, coachPayload, requestCoach, savedCoach, type CoachResponse } from '../coach/claudeCoach';
import { supabase } from '../storage/cloud';
import { ProfileStore, type Experience, type Profile } from '../storage/profile';
import { levelInfo } from '../progress/xp';
import { ExerciseStore } from '../storage/exercises';
import { exportGames, downloadText } from '../storage/export';
import { PrefsStore, type Prefs } from '../storage/prefs';
import { GardenStore, type Garden } from '../progress/garden';
import { ReviewStore } from '../learn/review';
import { ExerciseView } from './ExerciseView';
import { LearnView } from './LearnView';
import { ProfileView } from './ProfileView';
import { PrefsContext } from './prefs';
import { HomeView } from './HomeView';
import { RulesView } from './RulesView';
import { WelcomeView, type WelcomeStart } from './WelcomeView';
import { ProgressView } from './ProgressView';
import type { SyncResult } from '../storage/sync';
import { AccountDialog } from './AccountDialog';
import { AnalysisView, type AnalysisProgress } from './AnalysisView';
import { Board, type BoardArrow } from './Board';
import { coachView } from './coach';
import {
  Brand,
  CoachCard,
  CoachPanel,
  HistoryCard,
  LevelRing,
  PlayHelp,
  PlayerCard,
  Players,
  Rail,
  TabBar,
  type GameActions,
  type MoveDot,
  type PlayerInfo,
  type ScreenId,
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
  /** Partie coachée (retour du moteur après chaque coup) ou libre. */
  coached: boolean;
}

const HINTS_PER_GAME = 3;

const store = new GameStore(browserStorage() ?? new MemoryStorage());
const exerciseStore = new ExerciseStore(browserStorage() ?? new MemoryStorage());
const profileStore = new ProfileStore(browserStorage() ?? new MemoryStorage());
const prefsStore = new PrefsStore(browserStorage() ?? new MemoryStorage());
const gardenStore = new GardenStore(browserStorage() ?? new MemoryStorage());
const reviewStore = new ReviewStore(browserStorage() ?? new MemoryStorage());

/** Une partie compte pour la mission « Jouer » : contre l'ordinateur, d'au moins 10 demi-coups, pas une position rejouée. */
const countsForGarden = (saved: Pick<SavedGame, 'mode' | 'moves' | 'replayOf'>) =>
  saved.mode === 'ai' && saved.moves.length >= 10 && !saved.replayOf;

/** Séance d'exercices en cours (Académie). */
interface ExerciseSession {
  queue: Exercise[];
  title: string;
}

/** Camps analysés : le joueur contre l'ordinateur, les deux camps à deux joueurs. */
const sidesOf = (saved: SavedGame): Side[] => (saved.mode === 'ai' ? [saved.humanSide] : [WHITE, BLACK]);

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
  return { mode: meta.mode, level: meta.level, color: meta.humanSide === WHITE ? 'white' : 'black', coached: meta.coached !== false };
}

export function App() {
  const [boot] = useState(loadCurrentGame);
  const gameRef = useRef<Game>(boot?.game ?? new Game());
  const metaRef = useRef<GameMeta | null>(boot?.meta ?? null);
  const aiRef = useRef<AiClient | null>(null);
  const hintAiRef = useRef<AiClient | null>(null);
  const analysisAiRef = useRef<AiClient | null>(null);
  /** Analyse de chaque coup du joueur en partie coachée. */
  const coachAiRef = useRef<AiClient | null>(null);
  /** Retour du coach sur un coup du joueur (ply = indice du coup ; fb null pendant l'analyse). */
  const [feedback, setFeedback] = useState<{ ply: number; fb: MoveFeedback | null } | null>(null);
  /** Verdict du coach pour chaque coup du joueur (liste « Coups »), par indice de demi-coup. */
  const [verdicts, setVerdicts] = useState<Record<number, MoveDot>>({});
  /**
   * Partie coachée : le verdict du dernier coup du joueur, attendu par l'ordinateur avant de répondre.
   * Si le coup laisse une prise, l'ordinateur garde sa réponse (held) : le joueur voit les cases
   * rouges et choisit de reprendre son coup ou de le laisser jouer.
   */
  const verdictGateRef = useRef<{ ply: number; verdict: Promise<MoveFeedback | null> } | null>(null);
  const [held, setHeld] = useState<{ move: Move; forced: boolean } | null>(null);
  const [analysisOpen, setAnalysisOpen] = useState(false);
  const [analysisState, setAnalysisState] = useState<AnalysisState | null>(null);
  const [accountOpen, setAccountOpen] = useState(false);
  const [profile, setProfile] = useState<Profile | null>(() => profileStore.get());
  const [screen, setScreen] = useState<ScreenId>('home');
  const [session, setSession] = useState<ExerciseSession | null>(null);
  /** Page Apprendre : le guide des règles est ouvert (sinon, la page d'ensemble). */
  const [lessonsOpen, setLessonsOpen] = useState(false);
  const [prefs, setPrefs] = useState<Prefs>(() => prefsStore.get());
  const [garden, setGarden] = useState<Garden>(() => gardenStore.get());
  /** Change quand les parties ou les exercices enregistrés changent (analyse, synchro, exercice). */
  const [dataVersion, bumpData] = useReducer((n: number) => n + 1, 0);
  const backgroundAiRef = useRef<AiClient | null>(null);
  const exerciseAiRef = useRef<AiClient | null>(null);
  const [backgroundId, setBackgroundId] = useState<string | null>(null);
  const [version, refresh] = useReducer((n: number) => n + 1, 0);
  const [settings, setSettings] = useState<Settings>(
    boot
      ? { mode: boot.meta.mode, level: boot.meta.level, humanSide: boot.meta.humanSide, coached: boot.meta.coached !== false }
      : { mode: 'ai', level: 'moyen', humanSide: WHITE, coached: true },
  );
  const [lastChoice, setLastChoice] = useState<NewGameChoice>(
    boot ? choiceOf(boot.meta) : { mode: 'ai', level: 'moyen', color: 'white' },
  );
  const [dialogOpen, setDialogOpen] = useState(false);
  /** Flèche verte du coup plus sûr, montrée après « Reprendre ». */
  const [arrow, setArrow] = useState<BoardArrow | null>(null);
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
    setSettings({ mode: meta.mode, level: meta.level, humanSide: meta.humanSide, coached: meta.coached !== false });
    setLastChoice(choiceOf(meta));
    coachAiRef.current?.cancelAll();
    setFeedback(null);
    setVerdicts({});
    setHeld(null);
    verdictGateRef.current = null;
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
      bumpData();
    },
    [adopt],
  );

  const cloud = useCloud(store, exerciseStore, onPulled, bumpData);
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
  useEffect(() => {
    const meta = metaRef.current;
    if (!over || !meta || !countsForGarden({ mode: meta.mode, moves: game.history.map(() => ''), replayOf: meta.replayOf })) return;
    const { garden: next, bloomed } = gardenStore.complete('play', meta.id);
    if (bloomed) setGarden(next);
  }, [over, game, version]);
  const aiTurn = settings.mode === 'ai' && !over && view.position.turn !== settings.humanSide;
  const lastPlayed = view.history.length ? view.history[view.history.length - 1] : null;
  const flipped = settings.mode === 'ai' && settings.humanSide === BLACK;

  const clearTransient = () => {
    setArrow(null);
    setSelection(null);
    setMessage(undefined);
    setHintSquare(null);
  };

  useEffect(() => {
    aiRef.current = new AiClient();
    hintAiRef.current = new AiClient();
    analysisAiRef.current = new AiClient();
    backgroundAiRef.current = new AiClient();
    exerciseAiRef.current = new AiClient();
    coachAiRef.current = new AiClient();
    return () => {
      coachAiRef.current?.dispose();
      aiRef.current?.dispose();
      hintAiRef.current?.dispose();
      analysisAiRef.current?.dispose();
      backgroundAiRef.current?.dispose();
      exerciseAiRef.current?.dispose();
    };
  }, []);

  // Tour de l'ordinateur : on lui demande un coup dans le Web Worker.
  useEffect(() => {
    if (!aiTurn || dialogOpen || !aiRef.current) return;
    let cancelled = false;
    setThinking(true);
    const minDelay = new Promise((r) => setTimeout(r, 350)); // laisse le temps de voir le coup précédent
    const gate = verdictGateRef.current;
    const verdict = gate && gate.ply === game.history.length - 1 ? gate.verdict : Promise.resolve(null);
    Promise.all([aiRef.current.think(view.position, settings.level), minDelay, verdict])
      .then(([result, , fb]) => {
        if (cancelled || !result) return;
        verdictGateRef.current = null;
        if (fb?.danger && (fb.kind === 'check' || fb.kind === 'error')) {
          setHeld({ move: result.move, forced: result.forced });
          return;
        }
        game.play(result.move);
        setAiInfo(result.forced ? 'L’ordinateur n’avait qu’un seul coup possible.' : undefined);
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
        // Partie coachée : le moteur juge le coup du joueur pendant que l'ordinateur réfléchit.
        if (settings.mode === 'ai' && settings.coached && coachAiRef.current) {
          const ply = game.history.length;
          const fen = toFEN(view.position);
          const text = moveToString(result.move, view.legal);
          setFeedback({ ply, fb: null });
          setVerdicts((v) => {
            const { [ply]: _old, ...rest } = v;
            return rest;
          });
          const verdict = coachAiRef.current
            .judge(fen, text, 900)
            .then((facts) => {
              if (!facts) return null;
              const fb = moveFeedback(facts);
              setFeedback((cur) => (cur && cur.ply === ply ? { ply, fb } : cur));
              setVerdicts((v) => ({ ...v, [ply]: fb.kind }));
              return fb;
            })
            .catch((err: unknown) => {
              console.warn('Retour du coach impossible', err);
              setFeedback((cur) => (cur && cur.ply === ply ? null : cur));
              return null;
            });
          verdictGateRef.current = { ply, verdict };
        }
        game.play(result.move);
        clearTransient();
        refresh();
      } else {
        setSelection(result.selection);
        setMessage(result.message);
      }
    },
    [aiTurn, game, over, selection, settings, view],
  );

  const undo = useCallback(() => {
    aiRef.current?.cancelAll();
    hintAiRef.current?.cancelAll();
    setHeld(null);
    verdictGateRef.current = null;
    setHintLoading(false);
    if (game.cancelResignation()) {
      clearTransient();
      setOverlayDismissed(false);
      refresh();
      return;
    }
    // « Reprendre » après une alerte du coach : on montre ensuite un coup plus sûr (flèche verte).
    const saferMove = held && feedback?.fb?.best ? feedback.fb.best : null;
    if (!game.undo()) return;
    coachAiRef.current?.cancelAll();
    setFeedback(null);
    // Contre l'ordinateur, on revient jusqu'au dernier coup du joueur.
    if (settings.mode === 'ai') {
      while (game.history.length > 0 && game.turn !== settings.humanSide) game.undo();
    }
    clearTransient();
    const safer = saferMove ? parseMove(game.position, saferMove) : null;
    if (safer) {
      setArrow({ path: safer.path, kind: 'ok' });
      setMessage('Essaie mieux : la flèche verte montre un coup plus sûr. Tu peux le jouer ou en trouver un autre.');
    }
    setAiInfo(undefined);
    setOverlayDismissed(false);
    refresh();
  }, [feedback, game, held, settings]);

  /** L'ordinateur joue la réponse qu'il gardait (le joueur garde son coup). */
  const release = useCallback(() => {
    if (!held) return;
    setHeld(null);
    game.play(held.move);
    setAiInfo(held.forced ? 'L’ordinateur n’avait qu’un seul coup possible.' : undefined);
    clearTransient();
    refresh();
  }, [game, held]);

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

  const startGame = useCallback((choice: NewGameChoice, from?: { fen: string; replayOf: string }) => {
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
      ...(from ? { replayOf: from.replayOf } : {}),
      ...(choice.coached === false ? { coached: false } : {}),
    };
    gameRef.current = from ? new Game(parseFEN(from.fen)) : new Game();
    coachAiRef.current?.cancelAll();
    setFeedback(null);
    setVerdicts({});
    setHeld(null);
    verdictGateRef.current = null;
    setScreen('play');
    setAnalysisOpen(false);
    setLastChoice(choice);
    setSettings({ mode: choice.mode, level: choice.level, humanSide, coached: choice.coached !== false });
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

  /** Ouvre l'analyse d'une partie enregistrée (calculée une seule fois, puis gardée avec la partie). */
  const showAnalysis = useCallback((saved: SavedGame) => {
    setDialogOpen(false);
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
    const sides = sidesOf(target);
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
          bumpData();
        }
        const updated = store.get(target.id);
        setAnalysisState((st) =>
          sameTarget(st) ? { ...st!, saved: updated && movesKey(updated) === key ? updated : st!.saved, analysis, progress: null } : st,
        );
      })
      .catch((err: unknown) =>
        setAnalysisState((st) => (sameTarget(st) ? { ...st!, error: String(err) } : st)),
      );
  }, [analysisState, requestSync]);

  /** Analyse de la partie en cours (terminée). */
  const openAnalysis = useCallback(() => {
    const meta = metaRef.current;
    if (!meta) return;
    let saved = store.get(meta.id);
    if (!saved || movesKey(saved) !== movesKey(snapshot(game, meta))) {
      saved = snapshot(game, { ...meta, hintsUsed: HINTS_PER_GAME - hintsLeft });
      store.save(saved);
    }
    showAnalysis(saved);
  }, [game, hintsLeft, showAnalysis]);

  const analyzeById = useCallback(
    (id: string) => {
      const saved = store.get(id);
      if (saved) showAnalysis(saved);
    },
    [showAnalysis],
  );

  // ---------- Données de progression ----------
  const games = useMemo(() => store.list(), [dataVersion, version, analysisState]);
  const results = useMemo(() => exerciseStore.all(), [dataVersion]);
  const exercises = useMemo(() => buildExercises(games), [games]);
  const level = cloud.state.progress ? levelInfo(cloud.state.progress.xp) : null;
  const exerciseDays = useMemo(
    () => [...results.values()].filter((r) => r.solvedAt).map((r) => dayKey(r.solvedAt!)),
    [results],
  );
  const lastFinished = useMemo(
    () => games.filter((g) => g.status === 'finished' && g.moves.length > 0).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0],
    [games],
  );
  /** Parties terminées pas encore analysées (analysées une à une en arrière-plan). */
  const pending = useMemo(
    () => games.filter((g) => g.status === 'finished' && g.moves.length > 0 && !g.analysis),
    [games],
  );

  // Analyse en arrière-plan : nourrit compétences, erreurs fréquentes et exercices.
  // Pas pendant une partie en cours (le téléphone garde toute sa puissance pour l'ordinateur adverse).
  const playingNow = screen === 'play' && !analysisOpen && game.status().kind === 'ongoing' && game.history.length > 0;
  useEffect(() => {
    if (backgroundId || playingNow || !backgroundAiRef.current) return;
    const target = pending.find((g) => !(analysisState && analysisState.saved.id === g.id && !analysisState.analysis));
    if (!target) return;
    const key = movesKey(target);
    setBackgroundId(target.id);
    backgroundAiRef.current
      .analyze(target.startFen, target.moves, sidesOf(target))
      .then((analysis) => {
        if (!analysis) return;
        const current = store.get(target.id);
        if (current && movesKey(current) === key && !current.analysis) {
          store.attachAnalysis(target.id, analysis);
          requestSync();
        }
      })
      .catch((err: unknown) => console.warn('Analyse en arrière-plan impossible', err))
      .finally(() => {
        setBackgroundId(null);
        bumpData();
      });
  }, [analysisState, backgroundId, pending, playingNow, requestSync]);

  useEffect(() => {
    if (playingNow && backgroundId) backgroundAiRef.current?.cancelAll();
  }, [playingNow, backgroundId]);

  // ---------- Profil et accueil ----------
  const playerName = profile?.name ?? 'Toi';
  const advice = useMemo(() => levelAdvice(games, profile?.experience ?? 'rules'), [games, profile]);
  const streak = useMemo(
    () => dayStreaks([...games.filter((g) => g.moves.length > 0).map((g) => dayKey(g.createdAt)), ...exerciseDays]).current,
    [games, exerciseDays],
  );

  // ---------- Le coach : profil mesuré, programme de la séance, coach Claude ----------
  const measureList = useMemo(() => measures(games), [games]);
  const latestMeasured = useMemo(() => (measureList[0] ? games.find((g) => g.id === measureList[0].gameId) : undefined), [games, measureList]);
  const claudeNow = useMemo(() => savedCoach(latestMeasured), [latestMeasured]);
  const claudeBefore = useMemo(
    () => (measureList[1] ? savedCoach(games.find((g) => g.id === measureList[1].gameId)) : null),
    [games, measureList],
  );
  const program = useMemo(
    () => buildProgram({ games, exercises, results, level: advice.level, focus: claudeNow?.focus }, measureList),
    [games, exercises, results, advice.level, claudeNow, measureList],
  );
  const lastObj = useMemo(() => lastObjective(measureList, claudeBefore?.focus), [measureList, claudeBefore]);
  const [coachCall, setCoachCall] = useState<CoachResponse['status'] | 'loading' | 'idle'>('idle');
  const coachTried = useRef(new Set<string>());
  const signedIn = cloud.state.email !== null;
  // Après chaque nouvelle partie analysée : le coach Claude écrit le bilan et le programme
  // (une seule fois par partie ; sans clé sur le serveur ou au-delà du plafond, rien n'est facturé).
  useEffect(() => {
    if (!signedIn || !latestMeasured || claudeNow || cloud.state.status === 'offline') return;
    if (coachTried.current.has(latestMeasured.id)) return;
    coachTried.current.add(latestMeasured.id);
    const gameId = latestMeasured.id;
    const payload = coachPayload({
      name: playerName,
      experience: profile?.experience ?? 'rules',
      level: advice.level,
      game: latestMeasured,
      measure: measureList[0],
      history: measureList.slice(1),
      profile: program.profile,
      lastObjective: lastObj,
      exercisesFor: themesWithExercises(games, exercises, results),
    });
    setCoachCall('loading');
    void requestCoach(supabase(), payload).then((r) => {
      setCoachCall(r.status);
      if (r.status !== 'ok') {
        if (r.status === 'error') console.warn('Coach Claude :', r.message);
        return;
      }
      store.setClaudeNote(gameId, COACH_NOTE, JSON.stringify(r.coach));
      requestSync();
      bumpData();
    });
  }, [signedIn, latestMeasured, claudeNow, cloud.state.status, playerName, profile, advice.level, measureList, program.profile, lastObj, games, exercises, results, requestSync]);

  const finishWelcome = useCallback(
    (name: string, experience: Experience, start: WelcomeStart) => {
      const before = profileStore.get();
      const saved = profileStore.save({
        name,
        experience,
        lessonsDone: before?.lessonsDone ?? [],
        lessonDays: before?.lessonDays ?? {},
        createdAt: new Date().toISOString(),
      });
      setProfile(saved);
      if (start === 'play') {
        startGame({ mode: 'ai', level: levelAdvice(store.list(), experience).level ?? START_LEVEL[experience], color: 'white' });
      } else if (start === 'rules') {
        setScreen('learn');
        setLessonsOpen(true);
      } else setScreen('home');
      window.scrollTo(0, 0);
    },
    [startGame],
  );

  const renamePlayer = useCallback((name: string) => {
    const current = profileStore.get();
    if (current) setProfile(profileStore.save({ ...current, name }));
  }, []);

  const lessonDone = useCallback((n: number) => setProfile(profileStore.lessonDone(n)), []);

  const navigate = useCallback((id: ScreenId) => {
    setAnalysisOpen(false);
    setSession(null);
    setLessonsOpen(false);
    // La fenêtre Nouvelle partie n'a de sens que sur l'écran de jeu ; sans partie, on la rouvre en y revenant.
    setDialogOpen(id === 'play' && metaRef.current === null);
    setScreen(id);
    window.scrollTo(0, 0);
  }, []);

  /** Ouvre le guide des règles (page Apprendre). */
  const openLessons = useCallback(() => {
    setAnalysisOpen(false);
    setSession(null);
    setDialogOpen(false);
    setScreen('learn');
    setLessonsOpen(true);
    window.scrollTo(0, 0);
  }, []);

  const startSession = useCallback((queue: Exercise[], title: string) => {
    if (!queue.length) return;
    setAnalysisOpen(false);
    setLessonsOpen(false);
    setSession({ queue, title });
    setScreen('learn');
    window.scrollTo(0, 0);
  }, []);

  /** « S'entraîner sur le point n° 1 » : les exercices du premier thème qui en a, sinon la page Apprendre. */
  const train = useCallback(
    (ids: CategoryId[]) => {
      const id = ids.find((c) => categoryQueue(exercises, results, c).length > 0);
      if (id) startSession(categoryQueue(exercises, results, id), CATEGORY_BY_ID[id].title);
      else navigate('learn');
    },
    [exercises, navigate, results, startSession],
  );

  /** Un moment du bilan est terminé : la position part dans la révision espacée (demain, puis 3 et 7 jours). */
  const momentTried = useCallback(
    (m: MoveAnalysis, found: boolean, firstTry: boolean) => {
      const id = analysisState?.saved.id;
      if (!id) return;
      void found;
      void firstTry;
      reviewStore.add({ id: id + ':' + m.ply, fen: m.fenBefore, best: m.best, played: m.played, source: 'game', ref: id });
    },
    [analysisState],
  );

  /** « Ouvrir la leçon » (conseil du bilan). Provisoire : ouvre le guide des règles ; le lecteur de leçons du programme complet arrive à l'étape 6 ter. */
  const openLesson = useCallback(
    (lessonId: string) => {
      void lessonId;
      openLessons();
    },
    [openLessons],
  );

  const exportNow = useCallback(() => {
    const e = exportGames(store.list());
    downloadText(e.filename, e.text);
  }, []);

  const updatePrefs = useCallback((next: Prefs) => setPrefs(prefsStore.save(next)), []);

  const recordExercise = useCallback(
    (id: string, success: boolean) => {
      exerciseStore.record(id, success);
      bumpData();
      requestSync();
    },
    [requestSync],
  );

  const judge = useCallback(
    (fen: string, move: string) => exerciseAiRef.current?.judge(fen, move) ?? Promise.resolve(null),
    [],
  );

  /** « Rejouer cette position » : nouvelle partie contre l'ordinateur depuis la position d'avant l'erreur. */
  const replayPosition = useCallback(
    (saved: SavedGame, m: MoveAnalysis) => {
      startGame(
        { mode: 'ai', level: saved.mode === 'ai' ? saved.level : lastChoice.level, color: m.side === WHITE ? 'white' : 'black' },
        { fen: m.fenBefore, replayOf: saved.id },
      );
      setMessage('Position rejouée : trouve mieux que la dernière fois. Cette partie ne compte pas dans tes statistiques.');
    },
    [lastChoice.level, startGame],
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (dialogOpen || analysisOpen || accountOpen || screen !== 'play') return;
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
  }, [accountOpen, analysisOpen, dialogOpen, screen, undo]);

  useEffect(() => {
    historyEndRef.current?.scrollIntoView({ block: 'nearest' });
  }, [view.history.length]);

  // ---------- Données d'affichage ----------
  // Le retour affiché porte sur le dernier coup du joueur (même si l'ordinateur a répondu depuis).
  let lastHumanPly = -1;
  for (let i = view.history.length - 1; i >= 0; i--) {
    if (view.history[i].side === settings.humanSide) {
      lastHumanPly = i;
      break;
    }
  }
  const shownFeedback = feedback && feedback.ply === lastHumanPly ? feedback : null;
  const coach = coachView({
    coached: settings.coached,
    feedback: shownFeedback?.fb ?? null,
    feedbackPending: shownFeedback !== null && shownFeedback.fb === null,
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
  // Plateau : pièce en danger (cercle rouge) et arrivée de la prise adverse (losange rouge).
  const danger = settings.coached && settings.mode === 'ai' ? dangerMarks(shownFeedback?.fb?.danger, view.position.board, settings.humanSide) : null;
  const dangerSquares = new Map<number, string>();
  danger?.pieces.forEach((sq) => dangerSquares.set(sq, 'danger'));
  if (danger?.landing) dangerSquares.set(danger.landing, 'threat');
  // Flèche rouge sur la réponse dangereuse tant que l'ordinateur attend ; flèche verte après « Reprendre ».
  const dangerReply = held && shownFeedback?.fb?.danger ? parseMove(view.position, shownFeedback.fb.danger.reply) : null;
  const boardArrows: BoardArrow[] = [...(dangerReply ? [{ path: dangerReply.path, kind: 'bad' as const }] : []), ...(arrow ? [arrow] : [])];
  const dotOf = (row: { whitePly?: number; blackPly?: number }): MoveDot | undefined => {
    if (settings.mode !== 'ai' || !settings.coached) return undefined;
    const ply = settings.humanSide === WHITE ? row.whitePly : row.blackPly;
    return ply !== undefined && ply < view.history.length ? verdicts[ply] : undefined;
  };
  const moveNumber = Math.floor(view.history.length / 2) + 1;
  const gameTitle = settings.mode === 'ai' ? `Partie contre ${LEVELS[settings.level].label}` : 'Partie à deux';
  const gameSub = over
    ? 'Partie terminée'
    : settings.mode === 'pvp'
      ? `Coup n° ${moveNumber}`
      : `Coup n° ${moveNumber} · ${settings.coached ? 'le coach regarde chaque coup' : 'partie libre, bilan à la fin'}`;

  if (held) {
    coach.tone = 'wait';
    coach.title = 'L’ordinateur attend';
    coach.text = 'Regarde la flèche rouge : c’est la prise que tu laisses. Tu peux reprendre ton coup, ou continuer.';
  }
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
      name: isHuman ? playerName : 'Ordinateur',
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
    canHint: settings.coached && !over && !aiTurn && hintsLeft > 0 && !hintLoading && view.legal.length > 1,
    hintsLeft,
    onUndo: undo,
    onResign: resign,
    onHint: hint,
    onAnalyze: over && view.history.length > 0 && metaRef.current ? openAnalysis : undefined,
    ...(held ? { onRelease: release } : {}),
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

  const nav = {
    current: screen,
    onNavigate: navigate,
    syncStatus: cloud.state.status,
  };

  // « Aujourd'hui · 1 sur 3 » : leçon du jour, exercices du programme, partie coachée.
  const today = todayItems({
    lessonsDone: profile?.lessonsDone ?? [],
    lessonDays: profile?.lessonDays ?? {},
    today: dayKey(new Date()),
    plan: dailyPlan(games, results, program.exercises.length > 0),
  });
  const hasGames = games.some((g) => g.moves.length > 0);

  let page: ReactElement | null = null;
  if (analysisOpen && analysisState) {
    page = (
      <AnalysisView
        key={analysisState.saved.id}
        saved={analysisState.saved}
        analysis={analysisState.analysis}
        progress={analysisState.progress}
        error={analysisState.error}
        flipped={analysisState.saved.mode === 'ai' && analysisState.saved.humanSide === BLACK}
        onClose={() => {
          setAnalysisOpen(false);
          if (screen === 'play' && metaRef.current === null) setDialogOpen(true);
        }}
        onNewGame={openNewGame}
        onSaveNote={saveClaudeNote}
        onReplay={(m) => replayPosition(analysisState.saved, m)}
        onExercise={(m) => startSession([exerciseFromMove(analysisState.saved, m)], `Coup ${m.moveNumber} de ta partie`)}
        onJudge={judge}
        onTried={momentTried}
        onOpenLesson={openLesson}
        flower={garden.days[dayKey(analysisState.saved.updatedAt)]?.play === analysisState.saved.id}
      />
    );
  } else if (screen === 'home') {
    page = (
      <HomeView
        name={playerName}
        level={level}
        advice={advice}
        hasGames={hasGames}
        program={program}
        claude={claudeNow}
        lastObjective={lastObj}
        claudeLoading={coachCall === 'loading'}
        streak={streak}
        today={today}
        ongoing={metaRef.current !== null && !over && view.history.length > 0}
        lastGame={lastFinished}
        onContinue={() => navigate('play')}
        onPlayAdvised={() => startGame({ mode: 'ai', level: advice.level, color: lastChoice.mode === 'ai' ? lastChoice.color : 'white' })}
        onChooseGame={openNewGame}
        onLesson={openLessons}
        onExercises={() => startSession(program.exercises, `Ton programme · ${program.title}`)}
        onLastGame={() => lastFinished && showAnalysis(lastFinished)}
        onProfile={() => navigate('profile')}
      />
    );
  } else if (screen === 'learn') {
    page = session ? (
      <ExerciseView
        key={session.title + session.queue[0]?.id}
        title={session.title}
        queue={session.queue}
        results={results}
        judge={judge}
        onResult={recordExercise}
        onClose={() => setSession(null)}
      />
    ) : lessonsOpen ? (
      <RulesView
        lessonsDone={profile?.lessonsDone ?? []}
        onLessonDone={lessonDone}
        onPlay={() => startGame({ mode: 'ai', level: advice.level, color: 'white' })}
        onClose={() => setLessonsOpen(false)}
      />
    ) : (
      <LearnView
        exercises={exercises}
        results={results}
        lessonsDone={profile?.lessonsDone ?? []}
        pendingAnalyses={pending.length}
        onLessons={openLessons}
        onStart={startSession}
        onPlay={() => navigate('play')}
      />
    );
  } else if (screen === 'progress') {
    page = (
      <ProgressView
        games={games}
        progress={cloud.state.progress}
        signedIn={cloud.state.email !== null}
        streak={streak}
        pendingAnalyses={pending.length}
        onAnalyze={analyzeById}
        onTrain={train}
        onPlay={() => navigate('play')}
        onProfile={() => navigate('profile')}
      />
    );
  } else if (screen === 'profile') {
    page = (
      <ProfileView
        name={playerName}
        level={level}
        xp={cloud.state.progress?.xp ?? null}
        cloud={cloud}
        prefs={prefs}
        onPrefs={updatePrefs}
        onAccount={() => setAccountOpen(true)}
        onExport={exportNow}
        gameCount={games.filter((g) => g.moves.length > 0).length}
        inviteUrl={`${window.location.origin}/`}
      />
    );
  }

  return (
    <PrefsContext.Provider value={prefs}>
    <div className="screen">
      <Rail {...nav} />
      <div className="main">
        <img className="bouquet left" src={bouquetSrc} alt="" />
        <img className="bouquet right" src={bouquetSrc} alt="" />
        {page ?? (
          <>
            <header className="game-head">
              <h1 className="game-title">{gameTitle}</h1>
              <span className="game-sub">{gameSub}</span>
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
              {level && <LevelRing size={44} stroke={4} label={String(level.level)} fraction={level.inLevel / level.span} />}
            </header>
            <div className="m-players">
              <Players left={left} right={right} compact />
            </div>

            <div className="play">
              <aside className="coach-col">
                <CoachPanel view={coach} actions={actions} coached={settings.coached && settings.mode === 'ai'} />
                <PlayHelp gold={settings.mode === 'pvp' ? view.position.turn === WHITE : settings.humanSide === WHITE} />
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
                  marks={dangerSquares}
                  arrows={boardArrows}
                />
              </section>

              <aside className="right-col">
                <PlayerCard player={right} />
                <HistoryCard rows={historyRows(view.history)} dotOf={dotOf} legend={settings.mode === 'ai' && settings.coached}>
                  {aiInfo && settings.mode === 'ai' && <p className="ai-info">{aiInfo}</p>}
                  <div ref={historyEndRef} />
                </HistoryCard>
                <div className="right-col-foot">
                  <PlayerCard player={left} />
                  <button type="button" className="gold-btn resign-btn" onClick={actions.onResign} disabled={!actions.canResign}>
                    Abandonner
                  </button>
                </div>
              </aside>
            </div>

            <div className="m-coach">
              <CoachCard view={coach} actions={actions} />
            </div>
          </>
        )}
      </div>
      <TabBar {...nav} />
      {!profile && <WelcomeView onDone={finishWelcome} onAccount={() => setAccountOpen(true)} />}
      {accountOpen && (
        <AccountDialog cloud={cloud} playerName={profile?.name ?? null} onRename={renamePlayer} onClose={() => setAccountOpen(false)} />
      )}

      {dialogOpen && (
        <NewGameDialog
          initial={metaRef.current ? lastChoice : { ...lastChoice, level: advice.level }}
          canClose={metaRef.current !== null}
          onStart={startGame}
          onClose={() => setDialogOpen(false)}
          advised={advice.level}
          hints={HINTS_PER_GAME}
        />
      )}
    </div>
    </PrefsContext.Provider>
  );
}
