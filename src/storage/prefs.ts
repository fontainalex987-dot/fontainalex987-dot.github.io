import type { StorageLike } from './games';

/**
 * Réglages de l'appareil (page Profil). Seuls les réglages qui font vraiment quelque chose y sont :
 * pas d'interrupteur pour des sons ou des rappels qui n'existent pas encore.
 */
export const PREFS_KEY = 'dames.prefs.v1';

export interface Prefs {
  /** Affiche les numéros 1 à 50 sur les cases du plateau. */
  showNumbers: boolean;
}

export const DEFAULT_PREFS: Prefs = { showNumbers: true };

export class PrefsStore {
  constructor(private readonly storage: StorageLike) {}

  get(): Prefs {
    try {
      const raw = this.storage.getItem(PREFS_KEY);
      if (!raw) return DEFAULT_PREFS;
      const p = JSON.parse(raw) as Partial<Prefs>;
      return { showNumbers: typeof p.showNumbers === 'boolean' ? p.showNumbers : DEFAULT_PREFS.showNumbers };
    } catch {
      return DEFAULT_PREFS;
    }
  }

  save(prefs: Prefs): Prefs {
    try {
      this.storage.setItem(PREFS_KEY, JSON.stringify(prefs));
    } catch {
      // stockage plein ou refusé : le réglage vaut pour cette session seulement
    }
    return prefs;
  }
}
