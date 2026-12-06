import type { Level } from '../ai/levels';
import type { GameAnalysis } from '../analysis/analyze';
import { Game, initialPosition, parseFEN, toFEN, type GameStatus, type Side } from '../engine';

/**
 * Sauvegarde des parties sur l'appareil (localStorage).
 * Le format est pensé pour être synchronisé plus tard avec Supabase : identifiant unique,
 * dates de création et de mise à jour, coups en notation complète (rejouables sans ambiguïté).
 */
export type GameMode = 'ai' | 'pvp';

export type SavedResult =
  | { kind: 'win'; winner: Side; reason: 'no-moves' | 'resignation' }
  | { kind: 'draw'; reason: string };

export interface SavedGame {
  id: string;
  version: 1;
  createdAt: string;
  updatedAt: string;
  mode: GameMode;
  level: Level;
  humanSide: Side;
  startFen: string;
  /** Coups en notation complète, rafles comprises (« 32-28 », « 28x19x10 »). */
  moves: string[];
  /** ongoing : en cours ; finished : terminée ; abandoned : laissée de côté pour en commencer une autre. */
  status: 'ongoing' | 'finished' | 'abandoned';
  result?: SavedResult;
  hintsUsed: number;
  /** Analyse après partie (calculée une seule fois, à la demande). */
  analysis?: GameAnalysis;
}

/** Sous-ensemble de l'API localStorage (remplaçable dans les tests). */
export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export const GAMES_KEY = 'dames.games.v1';

export class GameStore {
  constructor(
    private readonly storage: StorageLike,
    private readonly key = GAMES_KEY,
  ) {}

  /** Toutes les parties, les plus récentes d'abord. Un contenu illisible donne une liste vide. */
  list(): SavedGame[] {
    let data: unknown;
    try {
      data = JSON.parse(this.storage.getItem(this.key) ?? '[]');
    } catch {
      return [];
    }
    if (!Array.isArray(data)) return [];
    return (data.filter(isSavedGame) as SavedGame[]).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  get(id: string): SavedGame | undefined {
    return this.list().find((g) => g.id === id);
  }

  /** La partie en cours la plus récente, s'il y en a une. */
  current(): SavedGame | undefined {
    return this.list().find((g) => g.status === 'ongoing');
  }

  /** Enregistre une partie. Une analyse déjà calculée est conservée tant que les coups n'ont pas changé. */
  save(game: SavedGame): void {
    const all = this.list();
    const previous = all.find((g) => g.id === game.id);
    let record = game;
    if (!game.analysis && previous?.analysis && sameMoves(previous.moves, game.moves)) {
      record = { ...game, analysis: previous.analysis };
    }
    this.write([record, ...all.filter((g) => g.id !== game.id)]);
  }

  /** Ajoute l'analyse à une partie enregistrée. */
  attachAnalysis(id: string, analysis: GameAnalysis): void {
    const saved = this.get(id);
    if (saved) this.save({ ...saved, analysis });
  }

  remove(id: string): void {
    this.write(this.list().filter((g) => g.id !== id));
  }

  private write(games: SavedGame[]) {
    this.storage.setItem(this.key, JSON.stringify(games));
  }
}

function sameMoves(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((m, i) => m === b[i]);
}

function isSavedGame(x: unknown): boolean {
  if (!x || typeof x !== 'object') return false;
  const g = x as Partial<SavedGame>;
  return (
    g.version === 1 &&
    typeof g.id === 'string' &&
    typeof g.updatedAt === 'string' &&
    typeof g.startFen === 'string' &&
    Array.isArray(g.moves) &&
    (g.mode === 'ai' || g.mode === 'pvp')
  );
}

/** Identifiant unique (crypto.randomUUID n'existe pas hors HTTPS, d'où la solution de repli). */
export function newId(): string {
  const c = globalThis.crypto as Crypto | undefined;
  if (c && typeof c.randomUUID === 'function') return c.randomUUID();
  const bytes = new Uint8Array(16);
  if (c?.getRandomValues) c.getRandomValues(bytes);
  else for (let i = 0; i < 16; i++) bytes[i] = Math.floor(Math.random() * 256);
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export interface GameMeta {
  id: string;
  createdAt: string;
  mode: GameMode;
  level: Level;
  humanSide: Side;
  hintsUsed: number;
}

/** Photographie d'une partie, prête à être enregistrée. */
export function snapshot(game: Game, meta: GameMeta, now: Date = new Date()): SavedGame {
  const status = game.status();
  return {
    id: meta.id,
    version: 1,
    createdAt: meta.createdAt,
    updatedAt: now.toISOString(),
    mode: meta.mode,
    level: meta.level,
    humanSide: meta.humanSide,
    startFen: toFEN(game.startPosition),
    moves: game.history.map((h) => h.move.path.join(h.move.captures.length ? 'x' : '-')),
    status: status.kind === 'ongoing' ? 'ongoing' : 'finished',
    result: toSavedResult(status),
    hintsUsed: meta.hintsUsed,
  };
}

function toSavedResult(status: GameStatus): SavedResult | undefined {
  if (status.kind === 'win') return { kind: 'win', winner: status.winner, reason: status.reason };
  if (status.kind === 'draw') return { kind: 'draw', reason: status.reason };
  return undefined;
}

/** Recrée la partie à partir d'une sauvegarde (rejoue tous les coups). */
export function restore(saved: SavedGame): Game {
  const game = new Game(saved.startFen ? parseFEN(saved.startFen) : initialPosition());
  for (const m of saved.moves) game.play(m);
  if (saved.result?.kind === 'win' && saved.result.reason === 'resignation' && game.status().kind === 'ongoing') {
    game.resign(saved.result.winner === 1 ? -1 : 1);
  }
  return game;
}

export function metaOf(saved: SavedGame): GameMeta {
  return {
    id: saved.id,
    createdAt: saved.createdAt,
    mode: saved.mode,
    level: saved.level,
    humanSide: saved.humanSide,
    hintsUsed: saved.hintsUsed,
  };
}

/** localStorage du navigateur, ou null s'il est indisponible (navigation privée stricte, tests). */
export function browserStorage(): StorageLike | null {
  try {
    const s = globalThis.localStorage;
    const probe = '__dames_probe__';
    s.setItem(probe, '1');
    s.removeItem(probe);
    return s;
  } catch {
    return null;
  }
}

/** Stockage en mémoire (tests, ou repli si localStorage est indisponible). */
export class MemoryStorage implements StorageLike {
  private readonly map = new Map<string, string>();
  getItem(key: string) {
    return this.map.get(key) ?? null;
  }
  setItem(key: string, value: string) {
    this.map.set(key, value);
  }
  removeItem(key: string) {
    this.map.delete(key);
  }
}
