import { mergeResults, sameResult, type ExerciseResult } from '../exercises/exercises';
import type { StorageLike } from './games';

export const EXERCISES_KEY = 'dames.exercises.v1';

/** Résultats des exercices sur l'appareil (localStorage), synchronisés comme les parties. */
export class ExerciseStore {
  constructor(private readonly storage: StorageLike) {}

  all(): Map<string, ExerciseResult> {
    try {
      const raw = JSON.parse(this.storage.getItem(EXERCISES_KEY) ?? '[]') as unknown;
      if (!Array.isArray(raw)) return new Map();
      return new Map(raw.filter(isResult).map((r) => [r.id, r]));
    } catch {
      return new Map();
    }
  }

  private write(map: Map<string, ExerciseResult>) {
    this.storage.setItem(EXERCISES_KEY, JSON.stringify([...map.values()]));
  }

  get(id: string): ExerciseResult | undefined {
    return this.all().get(id);
  }

  /** Enregistre une tentative ; renvoie le nouvel état. */
  record(id: string, success: boolean, now: Date = new Date()): ExerciseResult {
    const map = this.all();
    const prev = map.get(id);
    const at = now.toISOString();
    const next: ExerciseResult = {
      id,
      attempts: (prev?.attempts ?? 0) + 1,
      solved: (prev?.solved ?? false) || success,
      ...(prev?.solvedAt ? { solvedAt: prev.solvedAt } : success ? { solvedAt: at } : {}),
      updatedAt: at,
    };
    map.set(id, next);
    this.write(map);
    return next;
  }

  /** Fusionne des résultats venus du serveur ; renvoie ceux qui ont changé ici. */
  merge(remote: ExerciseResult[]): string[] {
    const map = this.all();
    const changed: string[] = [];
    for (const r of remote) {
      const mine = map.get(r.id);
      const merged = mine ? mergeResults(mine, r) : r;
      if (!mine || !sameResult(mine, merged)) {
        map.set(r.id, merged);
        changed.push(r.id);
      }
    }
    if (changed.length) this.write(map);
    return changed;
  }
}

function isResult(x: unknown): x is ExerciseResult {
  const r = x as Partial<ExerciseResult> | null;
  return !!r && typeof r.id === 'string' && typeof r.attempts === 'number' && typeof r.solved === 'boolean' && typeof r.updatedAt === 'string';
}

/** Ligne de la table exercise_results. */
export interface ExerciseRow {
  id: string;
  updated_at: string;
  solved: boolean;
  attempts: number;
  solved_at: string | null;
}

export interface ExerciseRemote {
  all(): Promise<ExerciseRow[]>;
  upsert(rows: ExerciseRow[]): Promise<void>;
}

const toResult = (r: ExerciseRow): ExerciseResult => ({
  id: r.id,
  attempts: r.attempts,
  solved: r.solved,
  ...(r.solved_at ? { solvedAt: new Date(r.solved_at).toISOString() } : {}),
  updatedAt: new Date(r.updated_at).toISOString(),
});

const toRow = (r: ExerciseResult): ExerciseRow => ({
  id: r.id,
  updated_at: r.updatedAt,
  solved: r.solved,
  attempts: r.attempts,
  solved_at: r.solvedAt ?? null,
});

/** Synchronise les résultats : fusion des deux côtés (aucun résultat ne se perd). Renvoie le nombre d'envois. */
export async function syncExercises(store: ExerciseStore, remote: ExerciseRemote): Promise<{ pulled: number; pushed: number }> {
  const rows = (await remote.all()).map(toResult);
  const pulled = store.merge(rows).length;
  const remoteById = new Map(rows.map((r) => [r.id, r]));
  const push = [...store.all().values()].filter((r) => {
    const theirs = remoteById.get(r.id);
    return !theirs || !sameResult(theirs, r);
  });
  if (push.length) await remote.upsert(push.map(toRow));
  return { pulled, pushed: push.length };
}
