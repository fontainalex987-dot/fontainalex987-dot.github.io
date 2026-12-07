import type { StorageLike } from '../storage/games';
import { dayKey } from './stats';

/**
 * Le jardin du jour : trois missions (Apprendre, Réviser, Jouer). Chaque mission faite fait éclore une fleur.
 * Fleurs = régularité : une seule mission suffit pour garder la série. Aucune boutique, aucune monnaie.
 */
export type Mission = 'learn' | 'review' | 'play';
export const MISSIONS: Mission[] = ['learn', 'review', 'play'];

export const MISSION_LABELS: Record<Mission, string> = { learn: 'Apprendre', review: 'Réviser', play: 'Jouer' };

/** Missions faites, par jour (AAAA-MM-JJ, heure locale). `play` garde l'identifiant de la partie qui l'a validée. */
export interface Garden {
  days: Record<string, { learn?: boolean; review?: boolean; play?: string }>;
}

export const GARDEN_KEY = 'dames.garden.v1';

export const EMPTY_GARDEN: Garden = { days: {} };

/** Missions faites un jour donné. */
export function missionsDone(g: Garden, day: string): Mission[] {
  const d = g.days[day];
  return d ? MISSIONS.filter((m) => Boolean(d[m])) : [];
}

/** Nombre total de fleurs écloses depuis le début. */
export function totalFlowers(g: Garden): number {
  return Object.keys(g.days).reduce((n, day) => n + missionsDone(g, day).length, 0);
}

function shiftDay(day: string, delta: number): string {
  const [y, m, d] = day.split('-').map(Number);
  return dayKey(new Date(y, m - 1, d + delta, 12));
}

/** Fleurs de la semaine (les 7 derniers jours, aujourd'hui compris) : sert au classement entre frères. */
export function weekFlowers(g: Garden, today: string = dayKey(new Date())): number {
  let n = 0;
  for (let i = 0; i < 7; i++) n += missionsDone(g, shiftDay(today, -i)).length;
  return n;
}

/**
 * Série : jours d'affilée avec au moins une mission. Elle tient encore si rien n'a été fait aujourd'hui
 * mais qu'il y avait une mission hier (la journée n'est pas finie).
 */
export function streak(g: Garden, today: string = dayKey(new Date())): number {
  let day = missionsDone(g, today).length ? today : shiftDay(today, -1);
  let n = 0;
  while (missionsDone(g, day).length) {
    n++;
    day = shiftDay(day, -1);
  }
  return n;
}

export class GardenStore {
  constructor(private readonly storage: StorageLike) {}

  get(): Garden {
    try {
      const raw = this.storage.getItem(GARDEN_KEY);
      if (!raw) return EMPTY_GARDEN;
      const p = JSON.parse(raw) as Partial<Garden>;
      return p.days && typeof p.days === 'object' ? { days: p.days } : EMPTY_GARDEN;
    } catch {
      return EMPTY_GARDEN;
    }
  }

  /**
   * Valide une mission pour aujourd'hui. Renvoie le jardin et `bloomed` : vrai si une fleur vient d'éclore
   * (la mission n'était pas déjà faite aujourd'hui).
   */
  complete(mission: Mission, gameId?: string, today: string = dayKey(new Date())): { garden: Garden; bloomed: boolean } {
    const garden = this.get();
    const day = garden.days[today] ?? {};
    if (day[mission]) return { garden, bloomed: false };
    const next: Garden = {
      days: { ...garden.days, [today]: { ...day, [mission]: mission === 'play' ? (gameId ?? 'partie') : true } },
    };
    try {
      this.storage.setItem(GARDEN_KEY, JSON.stringify(next));
    } catch {
      // stockage plein : la fleur compte pour cette session seulement
    }
    return { garden: next, bloomed: true };
  }
}
