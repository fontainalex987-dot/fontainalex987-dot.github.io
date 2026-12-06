import { isValidSavedGame, type GameStore, type SavedGame } from './games';

/**
 * Synchronisation des parties entre appareils (PC, téléphone) via un serveur distant (Supabase).
 * Règle simple, suffisante pour un seul joueur : pour chaque partie, la version modifiée
 * le plus récemment gagne. Une suppression est propagée comme une partie « deleted ».
 * Le serveur est abstrait (interface Remote) pour pouvoir tester sans réseau.
 */

export interface RemoteIndexRow {
  id: string;
  updated_at: string;
  deleted: boolean;
}

export interface RemoteRow extends RemoteIndexRow {
  data: unknown;
}

export interface RemoteUpsert {
  id: string;
  updated_at: string;
  deleted: boolean;
  data: SavedGame | null;
}

export interface Remote {
  /** Liste légère de toutes les parties du compte (sans leur contenu). */
  index(): Promise<RemoteIndexRow[]>;
  /** Contenu complet de certaines parties. */
  fetch(ids: string[]): Promise<RemoteRow[]>;
  upsert(rows: RemoteUpsert[]): Promise<void>;
}

export interface SyncResult {
  /** Parties reçues ou mises à jour depuis le serveur. */
  pulled: string[];
  /** Parties retirées car supprimées sur un autre appareil. */
  dropped: string[];
  /** Nombre de parties (ou suppressions) envoyées. */
  pushed: number;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function time(iso: string): number {
  const t = Date.parse(iso);
  return Number.isNaN(t) ? 0 : t;
}

export async function syncGames(store: GameStore, remote: Remote): Promise<SyncResult> {
  const index = await remote.index();
  const remoteById = new Map(index.map((r) => [r.id, r]));
  const local = store.list();
  const localById = new Map(local.map((g) => [g.id, g]));
  const deletions = store.deletions();
  const deletedLocally = new Map(deletions.map((d) => [d.id, time(d.deletedAt)]));

  const toFetch: string[] = [];
  const dropped: string[] = [];
  for (const row of index) {
    const mine = localById.get(row.id);
    const rowTime = time(row.updated_at);
    if (row.deleted) {
      if (mine && rowTime >= time(mine.updatedAt)) {
        store.drop(row.id);
        dropped.push(row.id);
      }
      continue;
    }
    const deletedAt = deletedLocally.get(row.id);
    if (deletedAt !== undefined && deletedAt >= rowTime) continue; // supprimée ici après la dernière modification
    if (!mine || rowTime > time(mine.updatedAt)) toFetch.push(row.id);
  }

  const pulled: string[] = [];
  if (toFetch.length) {
    for (const row of await remote.fetch(toFetch)) {
      if (row.deleted || !isValidSavedGame(row.data) || row.data.id !== row.id) continue;
      // La date de la ligne fait foi (elle a servi à la comparaison).
      store.put({ ...row.data, updatedAt: new Date(time(row.updated_at)).toISOString() });
      pulled.push(row.id);
    }
  }

  const upserts: RemoteUpsert[] = [];
  for (const game of store.list()) {
    if (!UUID.test(game.id)) continue;
    const row = remoteById.get(game.id);
    if (!row || time(game.updatedAt) > time(row.updated_at)) {
      upserts.push({ id: game.id, updated_at: game.updatedAt, deleted: false, data: game });
    }
  }
  for (const d of deletions) {
    const row = remoteById.get(d.id);
    if (row && !row.deleted && time(d.deletedAt) >= time(row.updated_at) && UUID.test(d.id)) {
      upserts.push({ id: d.id, updated_at: d.deletedAt, deleted: true, data: null });
    }
  }
  if (upserts.length) await remote.upsert(upserts);
  // Toutes les suppressions ont été traitées (envoyées, inutiles, ou annulées par une version plus récente).
  store.forgetDeletions(deletions.map((d) => d.id));

  return { pulled, dropped, pushed: upserts.length };
}
