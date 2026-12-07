import type { StorageLike } from './games';

/**
 * Réglages de l'appareil (onglet Moi). Chaque interrupteur fait vraiment quelque chose.
 */
export const PREFS_KEY = 'dames.prefs.v1';

export interface Prefs {
  /** Affiche les numéros 1 à 50 sur les cases du plateau. */
  showNumbers: boolean;
  /** Effets sonores (déplacement, prise, dame). */
  sound: boolean;
  /** Musique d'ambiance (désactivée par défaut). */
  music: boolean;
  /** Courte vibration sur téléphone à la prise et à la dame. */
  vibration: boolean;
  /** Volumes de 0 à 100. */
  fxVolume: number;
  musicVolume: number;
}

export const DEFAULT_PREFS: Prefs = { showNumbers: true, sound: true, music: false, vibration: true, fxVolume: 80, musicVolume: 50 };

const bool = (v: unknown, d: boolean) => (typeof v === 'boolean' ? v : d);
const vol = (v: unknown, d: number) => (typeof v === 'number' && v >= 0 && v <= 100 ? Math.round(v) : d);

export class PrefsStore {
  constructor(private readonly storage: StorageLike) {}

  get(): Prefs {
    try {
      const raw = this.storage.getItem(PREFS_KEY);
      if (!raw) return DEFAULT_PREFS;
      const p = JSON.parse(raw) as Partial<Record<keyof Prefs, unknown>>;
      return {
        showNumbers: bool(p.showNumbers, DEFAULT_PREFS.showNumbers),
        sound: bool(p.sound, DEFAULT_PREFS.sound),
        music: bool(p.music, DEFAULT_PREFS.music),
        vibration: bool(p.vibration, DEFAULT_PREFS.vibration),
        fxVolume: vol(p.fxVolume, DEFAULT_PREFS.fxVolume),
        musicVolume: vol(p.musicVolume, DEFAULT_PREFS.musicVolume),
      };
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
