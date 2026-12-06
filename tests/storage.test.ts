import { ANALYSIS_RULES } from '../src/analysis/analyze';
import { describe, expect, it } from 'vitest';
import { BLACK, Game, WHITE, parseFEN, toFEN } from '../src/engine';
import {
  GAMES_KEY,
  GameStore,
  MemoryStorage,
  newId,
  restore,
  snapshot,
  type GameMeta,
} from '../src/storage/games';

const meta = (over: Partial<GameMeta> = {}): GameMeta => ({
  id: newId(),
  createdAt: '2026-12-06T10:00:00.000Z',
  mode: 'ai',
  level: 'moyen',
  humanSide: WHITE,
  hintsUsed: 0,
  ...over,
});

describe('sauvegarde des parties', () => {
  it('photographie et restaure une partie avec prises', () => {
    const game = new Game();
    for (const m of ['32-28', '19-23', '28x19', '14x23']) game.play(m);
    const saved = snapshot(game, meta());
    expect(saved.moves).toEqual(['32-28', '19-23', '28x19', '14x23']);
    expect(saved.status).toBe('ongoing');
    const back = restore(saved);
    expect(toFEN(back.position)).toBe(toFEN(game.position));
    expect(back.history.map((h) => h.notation)).toEqual(game.history.map((h) => h.notation));
  });

  it('garde le chemin complet des rafles', () => {
    const game = new Game(parseFEN('W:WK46:B28,24'));
    game.play('46x30');
    const saved = snapshot(game, meta());
    expect(saved.moves).toEqual(['46x19x30']);
    expect(saved.startFen).toBe('W:WK46:B24,28');
    expect(toFEN(restore(saved).position)).toBe(toFEN(game.position));
  });

  it('restaure un abandon', () => {
    const game = new Game();
    game.play('32-28');
    game.resign(BLACK);
    const saved = snapshot(game, meta());
    expect(saved.status).toBe('finished');
    expect(saved.result).toEqual({ kind: 'win', winner: WHITE, reason: 'resignation' });
    expect(restore(saved).status()).toEqual({ kind: 'win', winner: WHITE, reason: 'resignation' });
  });

  it('enregistre, met à jour, liste et retrouve la partie en cours', () => {
    const store = new GameStore(new MemoryStorage());
    const game = new Game();
    const m = meta();
    store.save(snapshot(game, m, new Date('2026-12-06T10:00:00Z')));
    game.play('32-28');
    store.save(snapshot(game, m, new Date('2026-12-06T10:01:00Z')));
    expect(store.list()).toHaveLength(1);
    expect(store.current()?.moves).toEqual(['32-28']);

    const other = snapshot(new Game(), meta({ mode: 'pvp' }), new Date('2026-12-06T11:00:00Z'));
    store.save({ ...other, status: 'abandoned' });
    expect(store.list().map((g) => g.mode)).toEqual(['pvp', 'ai']); // la plus récente d'abord
    expect(store.current()?.id).toBe(m.id); // une partie abandonnée n'est pas « en cours »

    store.remove(m.id);
    expect(store.current()).toBeUndefined();
  });

  it('garde l’analyse tant que les coups ne changent pas', () => {
    const store = new GameStore(new MemoryStorage());
    const game = new Game();
    game.play('32-28');
    const m = meta();
    store.save(snapshot(game, m));
    const analysis = {
      version: 1 as const,
      rules: ANALYSIS_RULES,
      sides: [WHITE],
      moves: [],
      summary: { analyzed: 0, forced: 0, good: 0, inaccuracies: 0, instinctive: 0, accuracy: 0 },
    };
    store.attachAnalysis(m.id, analysis);
    store.save(snapshot(game, { ...m, hintsUsed: 1 })); // nouvel enregistrement, mêmes coups
    expect(store.get(m.id)?.analysis).toEqual(analysis);
    game.undo();
    game.play('33-28');
    store.save(snapshot(game, m)); // coups différents : l'analyse n'est plus valable
    expect(store.get(m.id)?.analysis).toBeUndefined();
  });

  it('résiste à un contenu abîmé', () => {
    const storage = new MemoryStorage();
    storage.setItem(GAMES_KEY, '{pas du json');
    expect(new GameStore(storage).list()).toEqual([]);
    storage.setItem(GAMES_KEY, JSON.stringify([{ n: 'importe quoi' }, 42]));
    expect(new GameStore(storage).list()).toEqual([]);
  });

  it('crée des identifiants uniques au format UUID', () => {
    const ids = new Set(Array.from({ length: 50 }, newId));
    expect(ids.size).toBe(50);
    for (const id of ids) expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  });
});
