import type { StorageLike } from './games';

/**
 * Profil du joueur sur cet appareil : prénom, expérience déclarée au premier lancement
 * et leçons du guide des règles déjà lues. Chaque personne qui utilise l'appli sur son
 * propre appareil a donc son prénom et son parcours.
 */
export const PROFILE_KEY = 'dames.profile.v1';

/** Ce que le joueur a répondu à « Tu connais les dames ? ». */
export type Experience = 'new' | 'rules' | 'regular';

export interface Profile {
  name: string;
  experience: Experience;
  /** Numéros des leçons du guide des règles terminées. */
  lessonsDone: number[];
  createdAt: string;
}

export const MAX_NAME_LENGTH = 24;

export function cleanName(name: string): string {
  return name.replace(/\s+/g, ' ').trim().slice(0, MAX_NAME_LENGTH);
}

export class ProfileStore {
  constructor(private readonly storage: StorageLike) {}

  get(): Profile | null {
    try {
      const raw = this.storage.getItem(PROFILE_KEY);
      if (!raw) return null;
      const p = JSON.parse(raw) as Partial<Profile>;
      if (typeof p.name !== 'string' || !p.name) return null;
      return {
        name: p.name,
        experience: p.experience === 'new' || p.experience === 'regular' ? p.experience : 'rules',
        lessonsDone: Array.isArray(p.lessonsDone) ? p.lessonsDone.filter((n) => typeof n === 'number') : [],
        createdAt: typeof p.createdAt === 'string' ? p.createdAt : new Date().toISOString(),
      };
    } catch {
      return null;
    }
  }

  save(profile: Profile): Profile {
    const clean = { ...profile, name: cleanName(profile.name) };
    this.storage.setItem(PROFILE_KEY, JSON.stringify(clean));
    return clean;
  }

  /** Marque une leçon du guide comme terminée. */
  lessonDone(n: number): Profile | null {
    const p = this.get();
    if (!p || p.lessonsDone.includes(n)) return p;
    return this.save({ ...p, lessonsDone: [...p.lessonsDone, n].sort((a, b) => a - b) });
  }
}
