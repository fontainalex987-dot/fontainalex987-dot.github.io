import { describe, expect, it } from 'vitest';
import { Game, WHITE } from '../src/engine';
import { GameStore, MemoryStorage, newId, snapshot, type GameMeta, type SavedGame } from '../src/storage/games';
import { syncGames, type Remote, type RemoteRow, type RemoteUpsert } from '../src/storage/sync';

/** Serveur en mémoire. Comme Postgres, il ne garde pas l'ordre des clés du JSON. */
class FakeRemote implements Remote {
  rows = new Map<string, RemoteRow>();
  upserts = 0;
  async index() {
    return [...this.rows.values()].map(({ id, updated_at, deleted }) => ({ id, updated_at, deleted }));
  }
  async fetch(ids: string[]) {
    return ids.flatMap((id) => {
      const r = this.rows.get(id);
      return r ? [{ ...r, data: shuffleKeys(r.data) }] : [];
    });
  }
  async upsert(rows: RemoteUpsert[]) {
    this.upserts += rows.length;
    for (const r of rows) this.rows.set(r.id, { ...r, data: JSON.parse(JSON.stringify(r.data)) });
  }
}

function shuffleKeys(x: unknown): unknown {
  if (!x || typeof x !== 'object' || Array.isArray(x)) return x;
  return Object.fromEntries(Object.entries(x).reverse());
}

const meta = (): GameMeta => ({
  id: newId(),
  createdAt: '2026-12-06T10:00:00.000Z',
  mode: 'ai',
  level: 'moyen',
  humanSide: WHITE,
  hintsUsed: 0,
});

function play(moves: string[], m: GameMeta, at: string): SavedGame {
  const g = new Game();
  for (const mv of moves) g.play(mv);
  return snapshot(g, m, new Date(at));
}

describe('synchronisation entre appareils', () => {
  it('envoie les parties locales puis les reçoit sur l’autre appareil', async () => {
    const server = new FakeRemote();
    const pc = new GameStore(new MemoryStorage());
    const phone = new GameStore(new MemoryStorage());
    const m = meta();
    pc.save(play(['32-28'], m, '2026-12-06T10:00:00Z'));

    expect(await syncGames(pc, server)).toEqual({ pulled: [], dropped: [], pushed: 1 });
    const r = await syncGames(phone, server);
    expect(r.pulled).toEqual([m.id]);
    expect(phone.get(m.id)?.moves).toEqual(['32-28']);
    expect(phone.get(m.id)?.updatedAt).toBe('2026-12-06T10:00:00.000Z');

    // Rien de neuf : aucune donnée échangée.
    expect(await syncGames(phone, server)).toEqual({ pulled: [], dropped: [], pushed: 0 });
    expect(await syncGames(pc, server)).toEqual({ pulled: [], dropped: [], pushed: 0 });
  });

  it('la version la plus récente gagne', async () => {
    const server = new FakeRemote();
    const pc = new GameStore(new MemoryStorage());
    const phone = new GameStore(new MemoryStorage());
    const m = meta();
    pc.save(play(['32-28'], m, '2026-12-06T10:00:00Z'));
    await syncGames(pc, server);
    await syncGames(phone, server);

    phone.save(play(['32-28', '19-23'], m, '2026-12-06T10:05:00Z'));
    await syncGames(phone, server);
    const r = await syncGames(pc, server);
    expect(r.pulled).toEqual([m.id]);
    expect(pc.get(m.id)?.moves).toEqual(['32-28', '19-23']);

    // Une version plus ancienne envoyée en retard ne remplace pas la plus récente.
    const stale = new GameStore(new MemoryStorage());
    stale.save(play(['33-29'], m, '2026-12-06T09:00:00Z'));
    await syncGames(stale, server);
    expect(stale.get(m.id)?.moves).toEqual(['32-28', '19-23']);
    expect((server.rows.get(m.id)?.data as SavedGame).moves).toEqual(['32-28', '19-23']);
  });

  it('une partie reçue puis réenregistrée sans changement ne repart pas (pas de ping-pong)', async () => {
    const server = new FakeRemote();
    const pc = new GameStore(new MemoryStorage());
    const phone = new GameStore(new MemoryStorage());
    const m = meta();
    pc.save(play(['32-28'], m, '2026-12-06T10:00:00Z'));
    await syncGames(pc, server);
    await syncGames(phone, server);
    // L'appli réenregistre la partie reçue (clés dans un autre ordre, nouvelle date) : rien ne change.
    expect(phone.save(play(['32-28'], m, '2026-12-06T12:00:00Z'))).toBe(false);
    expect((await syncGames(phone, server)).pushed).toBe(0);
  });

  it('propage les suppressions', async () => {
    const server = new FakeRemote();
    const pc = new GameStore(new MemoryStorage());
    const phone = new GameStore(new MemoryStorage());
    const m = meta();
    pc.save(play(['32-28'], m, '2026-12-06T10:00:00Z'));
    await syncGames(pc, server);
    await syncGames(phone, server);

    pc.remove(m.id, new Date('2026-12-06T10:10:00Z'));
    expect(pc.deletions()).toHaveLength(1);
    expect((await syncGames(pc, server)).pushed).toBe(1);
    expect(pc.deletions()).toHaveLength(0);
    expect(server.rows.get(m.id)?.deleted).toBe(true);

    const r = await syncGames(phone, server);
    expect(r.dropped).toEqual([m.id]);
    expect(phone.get(m.id)).toBeUndefined();
    // Et la partie ne revient pas sur le PC.
    expect((await syncGames(pc, server)).pulled).toEqual([]);
  });

  it('une partie modifiée ailleurs après sa suppression ici est récupérée', async () => {
    const server = new FakeRemote();
    const pc = new GameStore(new MemoryStorage());
    const phone = new GameStore(new MemoryStorage());
    const m = meta();
    pc.save(play(['32-28'], m, '2026-12-06T10:00:00Z'));
    await syncGames(pc, server);
    await syncGames(phone, server);
    pc.remove(m.id, new Date('2026-12-06T10:01:00Z'));
    phone.save(play(['32-28', '19-23'], m, '2026-12-06T10:02:00Z'));
    await syncGames(phone, server);
    const r = await syncGames(pc, server);
    expect(r.pulled).toEqual([m.id]);
    expect(pc.get(m.id)?.moves).toEqual(['32-28', '19-23']);
    expect(pc.deletions()).toHaveLength(0);
  });

  it('ignore une ligne illisible du serveur', async () => {
    const server = new FakeRemote();
    const id = newId();
    server.rows.set(id, { id, updated_at: '2026-12-06T10:00:00Z', deleted: false, data: { n: 'importe quoi' } });
    const pc = new GameStore(new MemoryStorage());
    expect((await syncGames(pc, server)).pulled).toEqual([]);
    expect(pc.list()).toEqual([]);
  });
});
