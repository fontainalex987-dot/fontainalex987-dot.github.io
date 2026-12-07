import { useCallback, useEffect, useMemo, useReducer, useRef, useState, type ReactElement } from 'react';
import bouquetSrc from '../assets/fleurs-bouquet.png';
import { AiClient } from '../ai/client';
import { LEVELS, LEVEL_ORDER, type Level } from '../ai/levels';
import { BLACK, Game, WHITE, countMaterial, moveToString, parseFEN, parseMove, toFEN, type Move, type Side } from '../engine';
import type { GameAnalysis, MoveAnalysis } from '../analysis/analyze';
import { dangerMarks, moveFeedback, type MoveFeedback } from '../analysis/feedback';
import { adviceFor } from '../analysis/review';
import { CATEGORY_BY_ID, buildExercises, categoryQueue, exerciseFromMove, type CategoryId, type Exercise } from '../exercises/exercises';
import { countedGames, dayKey } from '../progress/stats';
import { START_LEVEL, levelAdvice } from '../progress/coachPlan';
import { buildProgram, lastObjective, measures, objectiveText, themesWithExercises } from '../progress/coachProgram';
import { COACH_NOTE, coachPayload, requestCoach, savedCoach, type CoachResponse } from '../coach/claudeCoach';
import { supabase } from '../storage/cloud';
import { ProfileStore, type Experience, type Profile } from '../storage/profile';
import { outcomeOf } from '../progress/xp';
import { ExerciseStore } from '../storage/exercises';
import { exportGames, downloadText } from '../storage/export';
import { PrefsStore, type Prefs } from '../storage/prefs';
import { applyAudioSettings, startMusic } from '../audio/sfx';
import { GardenStore, streak as gardenStreak, totalFlowers, type Garden, type Mission } from '../progress/garden';
import { ReviewStore } from '../learn/review';
import { CHAPTERS } from '../learn/curriculum';
import { LearnStore, allStatuses, chapterStatus, nextStep, stepsOf, totals as learnTotals } from '../learn/progress';
import { challengeAsExercise, challengeOfDay } from '../learn/challenges';
import { PHASE_LABELS, PHASES } from '../analysis/measures';
import { ERROR_TYPE_LABELS, progressReport, trendText } from '../progress/report';
import { rankFromFacts, rankOf, strengthOf, themeScores, trophiesOf, weakestTheme } from '../progress/counters';
import { ExerciseView } from './ExerciseView';
import { PrefsContext } from './prefs';
import { RulesView } from './RulesView';
import { Initiation } from './Initiation';

/** Où l'on atterrit après l'initiation. */
type WelcomeStart = 'rules' | 'play' | 'home';
import type { SyncResult } from '../storage/sync';
import { AccountDialog } from './AccountDialog';
import { AnalysisView, type AnalysisProgress } from './AnalysisView';
import { Board, type BoardArrow } from './Board';
import { coachView } from './coach';
import {
  CoachCard,
  CoachPanel,
  HistoryCard,
  PlayHelp,
  PlayerCard,
  Players,
  type GameActions,
  type MoveDot,
  type PlayerInfo,
} from './components';
import { gameDetail, historyRows, opponentLabel, resultLabel } from './labels';
import type { NewGameChoice } from './choice';
import { HomeV3 } from './v3/HomeV3';
import { LearnV3 } from './v3/LearnV3';
import { LessonPlayer } from './v3/LessonPlayer';
import { solutionOf, type LessonExercise } from '../learn/gen';
import { MeV3, type SettingRow } from './v3/MeV3';
import { PlayV3, type LevelRecord } from './v3/PlayV3';
import { Icon as V3Icon, Shell, c, useIsMobile, type Tab } from './v3/kit';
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
import { readInviteFromUrl } from '../storage/pending';
import type { ProgressOp } from '../storage/cloud';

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
const learnStore = new LearnStore(browserStorage() ?? new MemoryStorage());

/** Une partie compte pour la mission « Jouer » : contre l'ordinateur, d'au moins 10 demi-coups, pas une position rejouée. */
const countsForGarden = (saved: Pick<SavedGame, 'mode' | 'moves' | 'replayOf'>) =>
  saved.mode === 'ai' && saved.moves.length >= 10 && !saved.replayOf;

/** Séance d'exercices en cours (Académie). */
interface ExerciseSession {
  queue: Exercise[];
  title: string;
  /** « review » : révision espacée ; « challenge » : défi du jour. */
  kind?: 'review' | 'challenge';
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
  const [tab, setTab] = useState<Tab>('home');
  /** Partie affichée en plein écran (sans navigation). */
  const [inGame, setInGame] = useState(false);
  const [learn, setLearn] = useState(() => learnStore.get());
  const [learnCh, setLearnCh] = useState<number | null>(null);
  const [learnSel, setLearnSel] = useState<number | null>(null);
  const [lessonId, setLessonId] = useState<string | null>(null);
  const [examChapter, setExamChapter] = useState<number | null>(null);
  const [reviewTick, bumpReview] = useReducer((n: number) => n + 1, 0);
  const [invited, setInvited] = useState(false);
  /** Initiation rejouée depuis Moi. */
  const [replayInitiation, setReplayInitiation] = useState(false);
  /** Ce qui s'est passé pendant la séance d'exercices en cours (pour les fleurs et la révision). */
  const sessionLog = useRef({ answered: new Set<string>(), solved: false });
  const [session, setSession] = useState<ExerciseSession | null>(null);
  /** Page Apprendre : le guide des règles est ouvert (sinon, la page d'ensemble). */
  const [lessonsOpen, setLessonsOpen] = useState(false);
  const [prefs, setPrefs] = useState<Prefs>(() => prefsStore.get());
  const [garden, setGarden] = useState<Garden>(() => gardenStore.get());
  // Sons : les réglages de l'appareil s'appliquent tout de suite ; la musique démarre au premier geste (règle des navigateurs).
  useEffect(() => {
    applyAudioSettings(prefs);
    if (!prefs.music) return;
    const go = () => startMusic();
    window.addEventListener('pointerdown', go, { once: true });
    window.addEventListener('keydown', go, { once: true });
    startMusic();
    return () => {
      window.removeEventListener('pointerdown', go);
      window.removeEventListener('keydown', go);
    };
  }, [prefs]);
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

  const cloud = useCloud(store, exerciseStore, onPulled, bumpData, {
    name: profile?.name ?? null,
    backfill: () => {
      const l = learnStore.get();
      const ops: ProgressOp[] = [];
      for (const [ref, v] of Object.entries(l.lessons)) ops.push({ t: 'lesson', ref, stars: v.stars });
      for (const [ch, e] of Object.entries(l.exams)) ops.push({ t: 'exam', chapter: Number(ch), score: e.best, passed: e.passed });
      return ops;
    },
  });
  const reportOp = cloud.report;

  // Lien d'invitation d'un ami (?ami=CODE) : on garde le code jusqu'à la connexion et on nettoie l'adresse.
  useEffect(() => {
    if (readInviteFromUrl(localStorage, window.location.href)) {
      const url = new URL(window.location.href);
      url.searchParams.delete('ami');
      window.history.replaceState(null, '', url.pathname + url.search + url.hash);
    }
  }, []);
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
    if (!aiTurn || !aiRef.current) return;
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
  }, [aiTurn, game, settings.level, view.position]);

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
    setInGame(true);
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
    refresh();
  }, [requestSync]);

  /** « Nouvelle partie » : retour à l'onglet Jouer (les réglages s'y choisissent). */
  const openNewGame = useCallback(() => {
    setAnalysisOpen(false);
    setInGame(false);
    setSession(null);
    setTab('play');
  }, []);

  /** Reprend la partie en cours, en plein écran. */
  const resumeGame = useCallback(() => {
    setAnalysisOpen(false);
    setInGame(true);
  }, []);

  /** Flèche retour de la partie : la partie reste en cours (elle se reprend depuis l'Accueil ou Jouer). */
  const leaveGame = useCallback(() => {
    setInGame(false);
    setTab(game.status().kind === 'ongoing' ? 'play' : 'home');
  }, [game]);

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
  /** Parties terminées pas encore analysées (analysées une à une en arrière-plan). */
  const pending = useMemo(
    () => games.filter((g) => g.status === 'finished' && g.moves.length > 0 && !g.analysis),
    [games],
  );

  // Analyse en arrière-plan : nourrit compétences, erreurs fréquentes et exercices.
  // Pas pendant une partie en cours (le téléphone garde toute sa puissance pour l'ordinateur adverse).
  const playingNow = inGame && !analysisOpen && game.status().kind === 'ongoing' && game.history.length > 0;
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
  const [, setCoachCall] = useState<CoachResponse['status'] | 'loading' | 'idle'>('idle');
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
        setTab('learn');
        setLessonsOpen(true);
      } else setTab('home');
      window.scrollTo(0, 0);
    },
    [startGame],
  );

  const renamePlayer = useCallback((name: string) => {
    const current = profileStore.get();
    if (current) setProfile(profileStore.save({ ...current, name }));
  }, []);

  const lessonDone = useCallback((n: number) => setProfile(profileStore.lessonDone(n)), []);

  const navigate = useCallback((id: Tab) => {
    setAnalysisOpen(false);
    setSession(null);
    setLessonsOpen(false);
    setInGame(false);
    setTab(id);
    window.scrollTo(0, 0);
  }, []);


  const startSession = useCallback((queue: Exercise[], title: string, kind?: ExerciseSession['kind']) => {
    if (!queue.length) return;
    setAnalysisOpen(false);
    setLessonsOpen(false);
    sessionLog.current = { answered: new Set(), solved: false };
    setSession({ queue, title, kind });
    window.scrollTo(0, 0);
  }, []);

  /** Révision du jour : les positions dues (demain, 3 et 7 jours après une erreur). */
  const startReview = useCallback(() => {
    const due = reviewStore.due();
    const queue: Exercise[] = due.map((item, i) => ({
      id: item.id,
      gameId: item.ref,
      ply: i,
      moveNumber: 1,
      fen: item.fen,
      side: parseFEN(item.fen).turn,
      played: item.played ?? '',
      best: item.best,
      loss: 100,
      category: 'reply',
      createdAt: item.addedAt,
    }));
    startSession(queue, 'Révision du jour', 'review');
  }, [startSession]);

  /** Défi du jour : une position vérifiée par le moteur. */
  const startChallenge = useCallback(() => {
    startSession([challengeAsExercise(challengeOfDay(dayKey(new Date())))], 'Défi du jour', 'challenge');
  }, [startSession]);

  /** Fin d'une séance : les missions du jardin (Réviser, ou Apprendre pour le défi) font éclore leur fleur. */
  const closeSession = useCallback(() => {
    const kind = session?.kind;
    if (kind === 'review' && sessionLog.current.answered.size > 0) {
      setGarden(gardenStore.complete('review').garden);
      reportOp({ t: 'mission', mission: 'review' });
    }
    if (kind === 'challenge' && sessionLog.current.solved) {
      setGarden(gardenStore.complete('learn').garden);
      reportOp({ t: 'mission', mission: 'learn' });
    }
    bumpReview();
    setLearn(learnStore.get());
    setSession(null);
  }, [session, reportOp]);

  /** Un exercice de leçon raté (ou réussi avec indice ou erreur) : il revient demain, puis 3 et 7 jours plus tard. */
  const missedExercise = useCallback((ex: LessonExercise) => {
    const best = solutionOf(ex);
    if (!best) return; // seuls les exercices « joue le coup » se rejouent dans la révision
    reviewStore.add({ id: ex.id, fen: ex.fen, best, source: 'lesson', ref: ex.lessonId });
    bumpReview();
  }, []);

  const inviteCode = cloud.state.invite?.code ?? null;
  const inviteUrl = inviteCode ? `${window.location.origin}/?ami=${inviteCode}` : null;
  const copyInvite = useCallback(() => {
    const url = inviteUrl ?? window.location.origin + '/';
    void navigator.clipboard?.writeText(url).catch(() => undefined);
    setInvited(true);
    setTimeout(() => setInvited(false), 2500);
  }, [inviteUrl]);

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

  const exportNow = useCallback(() => {
    const e = exportGames(store.list());
    downloadText(e.filename, e.text);
  }, []);

  const updatePrefs = useCallback((next: Prefs) => setPrefs(prefsStore.save(next)), []);

  const recordExercise = useCallback(
    (id: string, success: boolean) => {
      const log = sessionLog.current;
      if (!log.answered.has(id)) {
        log.answered.add(id);
        if (session?.kind === 'review') reviewStore.answer(id, success);
      }
      if (success) log.solved = true;
      exerciseStore.record(id, success);
      bumpData();
      requestSync();
    },
    [requestSync, session],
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
      if (analysisOpen || accountOpen || !inGame) return;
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
  }, [accountOpen, analysisOpen, inGame, undo]);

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
    canResign: !over,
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

  // ---------- Écrans V3 : les 4 onglets et les écrans plein cadre ----------
  const mobile = useIsMobile();
  const todayKey = dayKey(new Date());
  const learnStatuses = allStatuses(learn);
  const next = nextStep(learn);
  const autoChapter = next ? next.chapter.n - 1 : CHAPTERS.length - 1;
  const chapterIndex = Math.min(learnCh ?? autoChapter, CHAPTERS.length - 1);
  const chapterSteps = stepsOf(learn, CHAPTERS[chapterIndex]);
  // Connecté : Fleurs, Étoiles et Rang viennent du serveur (le navigateur ne peut pas les écrire) ; sinon calcul local.
  const sc = signedIn ? cloud.state.counters : null;
  const rank = sc ? rankFromFacts({ ...sc.wins, exams: sc.exams, winsFacile: Math.min(1, sc.wins.facile), moyenLast3: sc.wins.moyenLast3, difficileLast3: sc.wins.difficileLast3, difficileLast4: sc.wins.difficileLast4 }) : rankOf(games, learn);
  const shownStreak = sc ? sc.streak : gardenStreak(garden);
  const shownFleurs = sc ? sc.fleurs : totalFlowers(garden);
  const friendsCard = {
    signedIn,
    rows: cloud.state.friends,
    inviteUrl,
    copied: invited,
    onCopy: copyInvite,
    onAdd: cloud.addFriendByCode,
    onAccount: () => setAccountOpen(true),
    notice: cloud.state.notice,
    invitePending: !signedIn && Boolean(localStorage.getItem('dames.v3.invite')),
  };
  const missions: Record<Mission, boolean> = {
    learn: Boolean(garden.days[todayKey]?.learn),
    review: Boolean(garden.days[todayKey]?.review),
    play: Boolean(garden.days[todayKey]?.play),
  };
  const dueReviews = reviewStore.due(todayKey);
  void reviewTick;

  /** Remarque du coach : l'erreur la plus fréquente de tes 3 dernières parties analysées. */
  const remark = (() => {
    const recent = countedGames(games)
      .filter((g) => g.analysis)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .slice(0, 3);
    if (!recent.length) return null;
    const advice = adviceFor({ ...recent[0].analysis!, moves: recent.flatMap((g) => g.analysis!.moves) });
    if (!advice.lesson) return null;
    return {
      text: `Dans tes ${recent.length} dernière${recent.length > 1 ? 's' : ''} partie${recent.length > 1 ? 's' : ''} : ${advice.text}`,
      lessonId: advice.lesson.id,
      lessonTitle: advice.lesson.title,
    };
  })();

  const challenge = challengeOfDay(todayKey);
  const ongoing = metaRef.current !== null && !over && view.history.length > 0;

  const goToLesson = (index: number) => {
    const chapter = CHAPTERS[chapterIndex];
    if (index < chapter.lessons.length) setLessonId(chapter.lessons[index].id);
    else setExamChapter(chapter.n);
  };

  const report = progressReport(games);
  const hasRealStrength = strengthOf(games, learn);
  const themes = themeScores(games);
  const weakest = weakestTheme(themes);
  const TRAIN: Record<string, CategoryId[]> = {
    captures: ['captures', 'reply'],
    safety: ['reply', 'traps'],
    tactics: ['captures', 'traps'],
    endgames: ['endgame', 'defense'],
  };
  const lt = learnTotals(learn);
  const strengthNote = hasRealStrength
    ? `${hasRealStrength.delta >= 0 ? '+' : ''}${hasRealStrength.delta} depuis ton premier résultat. Calculée sur tes parties contre l’ordinateur et tes épreuves, pas sur le temps passé.`
    : '';

  const settingRows: SettingRow[] = [
    {
      id: 'numbers',
      title: 'Numéros des cases',
      sub: 'Affiche 1 à 50 sur le plateau pour noter et analyser.',
      control: (
        <button type="button" role="switch" aria-checked={prefs.showNumbers} aria-label="Numéros des cases" className={c(`tg${prefs.showNumbers ? ' on' : ''}`)} onClick={() => updatePrefs({ ...prefs, showNumbers: !prefs.showNumbers })} />
      ),
    },
    {
      id: 'sound',
      title: 'Sons',
      sub: 'Pose des pions, prises, dame.',
      control: (
        <span className={c('row')} style={{ gap: 10 }}>
          <input type="range" min={0} max={100} value={prefs.fxVolume} aria-label="Volume des effets" onChange={(e) => updatePrefs({ ...prefs, fxVolume: Number(e.target.value) })} style={{ width: 90 }} />
          <button type="button" role="switch" aria-checked={prefs.sound} aria-label="Sons" className={c(`tg${prefs.sound ? ' on' : ''}`)} onClick={() => updatePrefs({ ...prefs, sound: !prefs.sound })} />
        </span>
      ),
    },
    {
      id: 'music',
      title: 'Musique d’ambiance',
      sub: 'Douce, générée en direct. Désactivée par défaut.',
      control: (
        <span className={c('row')} style={{ gap: 10 }}>
          <input type="range" min={0} max={100} value={prefs.musicVolume} aria-label="Volume de la musique" onChange={(e) => updatePrefs({ ...prefs, musicVolume: Number(e.target.value) })} style={{ width: 90 }} />
          <button type="button" role="switch" aria-checked={prefs.music} aria-label="Musique d’ambiance" className={c(`tg${prefs.music ? ' on' : ''}`)} onClick={() => updatePrefs({ ...prefs, music: !prefs.music })} />
        </span>
      ),
    },
    {
      id: 'vibration',
      title: 'Vibration',
      sub: 'Une courte vibration à la prise et à la dame (téléphone).',
      control: (
        <button type="button" role="switch" aria-checked={prefs.vibration} aria-label="Vibration" className={c(`tg${prefs.vibration ? ' on' : ''}`)} onClick={() => updatePrefs({ ...prefs, vibration: !prefs.vibration })} />
      ),
    },
    {
      id: 'account',
      title: signedIn ? 'Compte' : 'Compte (facultatif)',
      sub: signedIn ? `${cloud.state.email} · progression sauvegardée sur tous tes appareils.` : 'Sans compte, tout reste sur cet appareil. Un compte garde tes parties et les retrouve sur le téléphone.',
      control: (
        <button type="button" className={c('btn ghost')} style={{ height: 40, padding: '0 14px' }} onClick={() => setAccountOpen(true)}>
          {signedIn ? 'Gérer' : 'Se connecter'}
        </button>
      ),
    },
    {
      id: 'name',
      title: 'Prénom',
      sub: playerName,
      control: (
        <button type="button" className={c('btn ghost')} style={{ height: 40, padding: '0 14px' }} onClick={() => setAccountOpen(true)}>
          Modifier
        </button>
      ),
    },
    {
      id: 'initiation',
      title: 'Revoir l’initiation',
      sub: 'Les trois petits moments du premier lancement.',
      control: (
        <button type="button" className={c('btn ghost')} style={{ height: 40, padding: '0 14px' }} onClick={() => setReplayInitiation(true)}>
          Revoir
        </button>
      ),
    },
    {
      id: 'export',
      title: 'Exporter mes parties',
      sub: games.some((g) => g.moves.length > 0) ? 'Un fichier avec toutes tes parties.' : 'Disponible après ta première partie.',
      control: games.some((g) => g.moves.length > 0) ? (
        <button type="button" className={c('btn ghost')} style={{ height: 40, padding: '0 14px' }} onClick={exportNow}>
          Exporter
        </button>
      ) : null,
    },
    {
      id: 'claude',
      title: 'Explications détaillées de Claude',
      sub: 'Optionnel. Chaque explication coûte quelques centimes, payés à l’usage, avec un plafond mensuel.',
      control: (
        <button type="button" className={c('btn ghost')} style={{ height: 40, padding: '0 14px' }} onClick={() => setAccountOpen(true)}>
          Voir
        </button>
      ),
    },
  ];

  const recentGames = games
    .filter((g) => g.moves.length > 0 && g.status !== 'ongoing')
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, 5)
    .map((g) => {
      const r = resultLabel(g);
      return {
        id: g.id,
        tone: (r.tone === 'win' ? 'v' : r.tone === 'loss' ? 'd' : 'n') as 'v' | 'd' | 'n',
        title: `${g.mode === 'ai' ? 'Contre l’ordinateur' : 'À deux'} · ${opponentLabel(g)}`,
        detail: `${new Date(g.createdAt).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })} · ${gameDetail(g)}`,
      };
    });
  const records = Object.fromEntries(
    LEVEL_ORDER.map((lv) => {
      const list = countedGames(games).filter((g) => g.level === lv);
      return [lv, { wins: list.filter((g) => outcomeOf(g) === 'win').length, losses: list.filter((g) => outcomeOf(g) === 'loss').length, draws: list.filter((g) => outcomeOf(g) === 'draw').length }];
    }),
  ) as Record<Level, LevelRecord>;

  let tabContent: ReactElement;
  if (tab === 'home') {
    tabContent = (
      <HomeV3
        name={playerName}
        streak={shownStreak}
        garden={missions}
        next={
          next
            ? {
                chapterRoman: next.chapter.roman,
                chapterTitle: next.chapter.title,
                lessonN: next.lesson ? next.index + 1 : 0,
                lessonTitle: next.lesson ? next.lesson.title : next.chapter.exam.title,
                objective: next.lesson ? next.lesson.objective : 'Dix exercices mélangés, sans indice : prouve que tu as compris le chapitre.',
                done: chapterStatus(learn, next.chapter).done,
                total: next.chapter.lessons.length,
              }
            : null
        }
        reviewCount={dueReviews.length}
        ongoing={ongoing}
        challenge={{ title: challenge.title, goal: challenge.goal, done: Boolean(results.get(challenge.id)?.solved) }}
        remark={remark}
        onContinue={() => {
          if (!next) return startGame(lastChoice);
          setLearnCh(next.chapter.n - 1);
          if (next.lesson) setLessonId(next.lesson.id);
          else setExamChapter(next.chapter.n);
        }}
        onLearn={() => navigate('learn')}
        onReview={startReview}
        onPlay={() => (ongoing ? resumeGame() : startGame(lastChoice))}
        onResume={resumeGame}
        onChallenge={startChallenge}
        onLesson={(id) => setLessonId(id)}
        friends={friendsCard}
      />
    );
  } else if (tab === 'learn') {
    tabContent = (
      <LearnV3
        statuses={learnStatuses}
        totals={lt}
        current={chapterIndex}
        onChapter={(i) => {
          setLearnCh(i);
          setLearnSel(null);
        }}
        steps={chapterSteps.map((s) => ({ title: s.title, state: s.state, stars: s.stars }))}
        selected={learnSel}
        onSelect={setLearnSel}
        onOpen={goToLesson}
        onSkipToExam={() => setExamChapter(CHAPTERS[chapterIndex].n)}
        reviewCount={dueReviews.length}
        onReview={startReview}
        mobile={mobile}
      />
    );
  } else if (tab === 'play') {
    tabContent = (
      <PlayV3
        choice={{ mode: lastChoice.mode, level: lastChoice.level, color: lastChoice.color === 'black' ? 'black' : 'white', coached: lastChoice.coached !== false }}
        onChoice={(c) => setLastChoice({ mode: c.mode, level: c.level, color: c.color, coached: c.coached })}
        records={records}
        advised={advice.level}
        focus={program.profile.games > 0 ? objectiveText(program.objective) : undefined}
        recent={recentGames}
        ongoing={ongoing}
        onResume={resumeGame}
        onStart={() => startGame(lastChoice.color === 'random' ? { ...lastChoice, color: 'white' } : lastChoice)}
        onBilan={analyzeById}
        mobile={mobile}
      />
    );
  } else {
    tabContent = (
      <MeV3
        measures={{
          trendText: trendText(report),
          analyzed: report.analyzed,
          avgLoss: report.analyzed ? report.recent.avgLoss : null,
          blundersPer100: report.analyzed ? report.recent.blundersPer100 : null,
          phases: PHASES.map((ph) => ({ label: PHASE_LABELS[ph], per100: report.byPhase[ph].moves >= 10 ? report.byPhase[ph].per100 : null })),
          types: report.byType.slice(0, 4).map((t) => ({ label: ERROR_TYPE_LABELS[t.type], count: t.count })),
          levels: LEVEL_ORDER.map((lv) => ({ label: LEVELS[lv].label, ...report.byLevel[lv] })),
        }}
        name={playerName}
        streak={shownStreak}
        fleurs={shownFleurs}
        stars={sc ? sc.stars : lt.stars}
        starsMax={lt.starsMax}
        rank={rank}
        strength={hasRealStrength ? { value: hasRealStrength.value, series: hasRealStrength.series, note: strengthNote } : null}
        themes={themes.map((t) => ({ label: t.label, pct: t.pct }))}
        themesNote={
          themes.every((t) => t.pct === null)
            ? 'Mesuré sur tes 10 dernières parties analysées : pas encore assez de coups pour te donner un chiffre juste.'
            : 'Mesuré sur tes 10 dernières parties. « – » = pas encore assez de coups.'
        }
        train={weakest ? { label: `S’entraîner : ${weakest.label.toLowerCase()}`, onClick: () => train(TRAIN[weakest.id]) } : null}
        trophies={trophiesOf(games, learn, garden)}
        settings={settingRows}
        friends={friendsCard}
        mobile={mobile}
      />
    );
  }

  // Écran plein cadre (sans navigation) : bilan, exercices, leçon, épreuve, partie.
  const legacy = (page: ReactElement) => (
    <div className="screen legacy-focus">
      <div className="main">
        <img className="bouquet left" src={bouquetSrc} alt="" />
        <img className="bouquet right" src={bouquetSrc} alt="" />
        {page}
      </div>
    </div>
  );

  let focus: ReactElement | null = null;
  if (analysisOpen && analysisState) {
    focus = legacy(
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
        onReplay={(m) => replayPosition(analysisState.saved, m)}
        onExercise={(m) => startSession([exerciseFromMove(analysisState.saved, m)], `Coup ${m.moveNumber} de ta partie`)}
        onJudge={judge}
        onTried={momentTried}
        onOpenLesson={(id) => {
          setAnalysisOpen(false);
          setLessonId(id);
        }}
        flower={garden.days[dayKey(analysisState.saved.updatedAt)]?.play === analysisState.saved.id}
      />,
    );
  } else if (session) {
    focus = legacy(
      <ExerciseView
        key={session.title + session.queue[0]?.id}
        title={session.title}
        queue={session.queue}
        results={results}
        judge={judge}
        onResult={recordExercise}
        onClose={closeSession}
      />,
    );
  } else if (lessonId || examChapter) {
    focus = (
      <PrefsContext.Provider value={{ ...prefs, showNumbers: true }}>
      <LessonPlayer
        key={lessonId ?? `exam${examChapter}`}
        mode={lessonId ? { type: 'lesson', lessonId } : { type: 'exam', chapter: examChapter! }}
        judge={judge}
        onClose={() => {
          setLessonId(null);
          setExamChapter(null);
        }}
        onLessonDone={(id, stars) => {
          setLearn(learnStore.completeLesson(id, stars));
          setGarden(gardenStore.complete('learn').garden);
          reportOp({ t: 'lesson', ref: id, stars });
        }}
        onExamDone={(chapter, score, passed) => {
          setLearn(learnStore.completeExam(chapter, score, passed));
          if (passed) setGarden(gardenStore.complete('learn').garden);
          reportOp({ t: 'exam', chapter, score, passed });
        }}
        onMissed={missedExercise}
      />
      </PrefsContext.Provider>
    );
  } else if (lessonsOpen) {
    focus = legacy(
      <RulesView
        lessonsDone={profile?.lessonsDone ?? []}
        onLessonDone={lessonDone}
        onPlay={() => startGame({ mode: 'ai', level: advice.level, color: 'white' })}
        onClose={() => setLessonsOpen(false)}
      />,
    );
  } else if (inGame) {
    focus = legacy(
      <>
        <div className={c('ftop')}>
          <button type="button" className={c('icb')} aria-label="Retour" onClick={leaveGame}>
            <V3Icon name="back" />
          </button>
          <div className={c('ftitle')}>
            <small>{settings.mode === 'ai' ? `Partie · coach ${settings.coached ? 'avec aide' : 'sans aide'}` : 'Partie à deux'}</small>
            <b>{settings.mode === 'ai' ? `Contre l’ordinateur · ${LEVELS[settings.level].label}` : gameTitle}</b>
          </div>
          <span className="game-sub">{gameSub}</span>
          <button type="button" className={c('icb')} aria-label={prefs.sound ? 'Couper le son' : 'Remettre le son'} aria-pressed={!prefs.sound} style={{ opacity: prefs.sound ? 1 : 0.45 }} onClick={() => updatePrefs({ ...prefs, sound: !prefs.sound })}>
            <V3Icon name="sound" />
          </button>
        </div>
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
              effectKey={view.history.length}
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
      </>,
    );
  }

  return (
    <PrefsContext.Provider value={prefs}>
      <Shell
        tab={tab}
        onTab={navigate}
        name={playerName}
        subtitle={`${rank.names[rank.index]} · ${shownStreak} jour${shownStreak > 1 ? 's' : ''}`}
        mobile={mobile}
        fill={tab === 'learn'}
        fullscreen={focus ? <div className={`${c('focus on')} app-focus`}>{focus}</div> : null}
      >
        {tabContent}
      </Shell>
      {!profile && <Initiation onDone={finishWelcome} onAccount={() => setAccountOpen(true)} />}
      {profile && replayInitiation && <Initiation replay initialName={profile.name} onDone={() => setReplayInitiation(false)} onClose={() => setReplayInitiation(false)} />}
      {accountOpen && (
        <AccountDialog cloud={cloud} playerName={profile?.name ?? null} onRename={renamePlayer} onClose={() => setAccountOpen(false)} />
      )}
    </PrefsContext.Provider>
  );
}
