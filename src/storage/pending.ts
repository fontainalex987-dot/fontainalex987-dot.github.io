import type { ProgressOp } from './cloud';
import type { StorageLike } from './games';

/**
 * File d'attente des signalements de progression (leçon, épreuve, mission) quand on est hors connexion ou
 * pas encore connecté : ils partent au prochain envoi. Chaque signalement est idempotent côté serveur.
 */
export const PENDING_KEY = 'dames.v3.pending';

export class PendingOps {
  constructor(private readonly storage: StorageLike) {}

  all(): ProgressOp[] {
    try {
      const list = JSON.parse(this.storage.getItem(PENDING_KEY) ?? '[]') as ProgressOp[];
      return Array.isArray(list) ? list : [];
    } catch {
      return [];
    }
  }

  private write(list: ProgressOp[]) {
    try {
      this.storage.setItem(PENDING_KEY, JSON.stringify(list.slice(-200)));
    } catch {
      /* stockage plein : tant pis */
    }
  }

  add(op: ProgressOp) {
    this.write([...this.all(), op]);
  }

  clear() {
    this.write([]);
  }
}

/** Code d'invitation reçu par le lien (?ami=CODE), gardé jusqu'à la connexion. */
export const INVITE_KEY = 'dames.v3.invite';

export function readInviteFromUrl(storage: StorageLike, href: string): string | null {
  try {
    const code = new URL(href).searchParams.get('ami');
    if (code && /^[a-z0-9]{6,16}$/i.test(code)) {
      storage.setItem(INVITE_KEY, code.toLowerCase());
      return code.toLowerCase();
    }
  } catch {
    /* adresse illisible */
  }
  return null;
}

export const pendingInvite = (storage: StorageLike): string | null => storage.getItem(INVITE_KEY);
export const clearInvite = (storage: StorageLike) => storage.removeItem(INVITE_KEY);
