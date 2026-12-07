import type { Level } from '../ai/levels';
import { upgradeAnalysis, type GameAnalysis } from '../analysis/analyze';
import { measureAnalysis, type GameMeasures } from '../analysis/measures';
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
  /** false = partie libre (sans retour du coach ni indices). Absent = partie coachée. */
  coached?: boolean;
  /** Analyse après partie (calculée une seule fois, à la demande). */
  analysis?: GameAnalysis;
  /** Mesures du moteur gardées avec la partie : perte moyenne, gaffes pour 100 coups, erreurs par type et par phase. */
  measures?: GameMeasures;
  /**
   * Réponses de Claude recollées par le joueur (mode copier-coller).
   * Clé : « game » pour le bilan de la partie, ou le numéro du demi-coup (ply) pour un coup précis.
   */
  claudeNotes?: Record<string, string>;
  /** Partie commencée depuis une position d'une autre partie (« Rejouer cette position ») : id de la partie d'origine. */
  replayOf?: string;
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
    return (data.filter(isSavedGame) as SavedGame[])
      .map((g) => {
        if (!g.analysis) return g;
        const analysis = upgradeAnalysis(g.analysis); // anciennes règles de jugement
        return analysis === g.analysis ? g : { ...g, analysis, measures: undefined }; // mesures à recalculer
      })
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  get(id: string): SavedGame | undefined {
    return this.list().find((g) => g.id === id);
  }

  /** La partie en cours la plus récente, s'il y en a une. */
  current(): SavedGame | undefined {
    return this.list().find((g) => g.status === 'ongoing');
  }

  /**
   * Enregistre une partie. Une analyse déjà calculée est conservée tant que les coups n'ont pas changé.
   * Si rien n'a changé (mêmes coups, même état, mêmes indices), l'enregistrement existant est gardé
   * tel quel : sa date de mise à jour reste celle du dernier vrai changement (utile pour la synchronisation).
   * Renvoie vrai si quelque chose a été modifié.
   */
  save(game: SavedGame): boolean {
    const all = this.list();
    const previous = all.find((g) => g.id === game.id);
    let record = game;
    // L'analyse et les réponses de Claude restent attachées tant que les coups ne changent pas.
    if (previous && sameMoves(previous.moves, game.moves)) {
      if (!record.analysis && previous.analysis) record = { ...record, analysis: previous.analysis, measures: previous.measures };
      if (!record.claudeNotes && previous.claudeNotes) record = { ...record, claudeNotes: previous.claudeNotes };
    }
    if (previous && sameContent(previous, record)) return false;
    this.write([record, ...all.filter((g) => g.id !== game.id)]);
    this.forgetDeletion(game.id);
    return true;
  }

  /** Ajoute l'analyse à une partie enregistrée. */
  attachAnalysis(id: string, analysis: GameAnalysis, now: Date = new Date()): void {
    const saved = this.get(id);
    if (saved) this.save({ ...saved, analysis, measures: measureAnalysis(analysis), updatedAt: now.toISOString() });
  }

  /** Enregistre (ou efface si text est vide) une réponse de Claude recollée par le joueur. */
  setClaudeNote(id: string, key: string, text: string, now: Date = new Date()): SavedGame | undefined {
    const saved = this.get(id);
    if (!saved) return undefined;
    const notes = { ...saved.claudeNotes };
    const clean = text.trim();
    if (clean) notes[key] = clean;
    else delete notes[key];
    // Objet vide plutôt qu'absent : sinon save() reprendrait les anciennes réponses.
    this.save({ ...saved, claudeNotes: notes, updatedAt: now.toISOString() });
    return this.get(id);
  }

  /** Supprime une partie et garde une trace de la suppression (pour la propager aux autres appareils). */
  remove(id: string, now: Date = new Date()): void {
    const all = this.list();
    if (!all.some((g) => g.id === id)) return;
    this.write(all.filter((g) => g.id !== id));
    const deletions = this.deletions().filter((d) => d.id !== id);
    this.writeDeletions([...deletions, { id, deletedAt: now.toISOString() }]);
  }

  // ---------- Utilisé par la synchronisation ----------

  /** Écrit une partie telle quelle (venue d'un autre appareil), sans changer sa date. */
  put(game: SavedGame): void {
    this.write([game, ...this.list().filter((g) => g.id !== game.id)]);
    this.forgetDeletion(game.id);
  }

  /** Retire une partie supprimée sur un autre appareil (sans créer de trace locale). */
  drop(id: string): void {
    this.write(this.list().filter((g) => g.id !== id));
  }

  /** Parties supprimées sur cet appareil et pas encore signalées au serveur. */
  deletions(): Deletion[] {
    try {
      const data: unknown = JSON.parse(this.storage.getItem(this.deletedKey) ?? '[]');
      if (!Array.isArray(data)) return [];
      return data.filter(
        (d): d is Deletion => !!d && typeof d.id === 'string' && typeof d.deletedAt === 'string',
      );
    } catch {
      return [];
    }
  }

  forgetDeletions(ids: readonly string[]): void {
    if (ids.length) this.writeDeletions(this.deletions().filter((d) => !ids.includes(d.id)));
  }

  private forgetDeletion(id: string) {
    const deletions = this.deletions();
    if (deletions.some((d) => d.id === id)) this.writeDeletions(deletions.filter((d) => d.id !== id));
  }

  private get deletedKey() {
    return `${this.key}.deleted`;
  }

  private write(games: SavedGame[]) {
    this.storage.setItem(this.key, JSON.stringify(games));
  }

  private writeDeletions(list: Deletion[]) {
    if (list.length) this.storage.setItem(this.deletedKey, JSON.stringify(list));
    else this.storage.removeItem(this.deletedKey);
  }
}

export interface Deletion {
  id: string;
  deletedAt: string;
}

function sameMoves(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((m, i) => m === b[i]);
}

/** Même contenu, à la date de mise à jour près (l'ordre des clés ne compte pas : le serveur le change). */
function sameContent(a: SavedGame, b: SavedGame): boolean {
  return stableJson({ ...a, updatedAt: '' }) === stableJson({ ...b, updatedAt: '' });
}

function stableJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableJson).join(',')}]`;
  if (value && typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, v]) => v !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${stableJson(v)}`).join(',')}}`;
  }
  return JSON.stringify(value) ?? 'null';
}

export function isValidSavedGame(x: unknown): x is SavedGame {
  return isSavedGame(x);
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
  replayOf?: string;
  createdAt: string;
  mode: GameMode;
  level: Level;
  humanSide: Side;
  hintsUsed: number;
  /** false = partie libre. Absent = partie coachée. */
  coached?: boolean;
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
    ...(meta.replayOf ? { replayOf: meta.replayOf } : {}),
    ...(meta.coached === false ? { coached: false } : {}),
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
    ...(saved.replayOf ? { replayOf: saved.replayOf } : {}),
    ...(saved.coached === false ? { coached: false } : {}),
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
