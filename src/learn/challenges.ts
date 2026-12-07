import { coordToSquare } from '../engine';
import type { Exercise } from '../exercises/exercises';
import verified from './data/verified.json';

/**
 * Défis : positions « les Blancs jouent et gagnent » trouvées automatiquement puis vérifiées par le moteur
 * (docs/outils/exercices-verifies.jsonl ; la vérification est rejouée dans tests/challenges.test.ts).
 * Aucune position n'est publiée sans cette validation.
 */
export interface Challenge {
  id: string;
  title: string;
  goal: string;
  fen: string;
  /** Coup juste et suite forcée attendue. */
  line: string[];
  /** Pions gagnés. */
  gain: number;
  level: 'Facile' | 'Moyen' | 'Difficile';
}

interface Raw {
  pos: Record<string, 'w' | 'b'>;
  gain: number;
  line: string[];
  n: number;
}

function fenOf(pos: Raw['pos']): string {
  const white: number[] = [];
  const black: number[] = [];
  for (const [key, side] of Object.entries(pos)) {
    const [r, c] = key.split(',').map(Number);
    (side === 'w' ? white : black).push(coordToSquare(r, c));
  }
  const list = (a: number[]) => a.sort((x, y) => x - y).join(',');
  return `W:W${list(white)}:B${list(black)}`;
}

const TITLES = ['Donne pour mieux prendre', 'La grande rafle', 'Un pion pour deux', 'Le sacrifice qui ouvre', 'Une prise qui en cache une autre'];

/**
 * Positions écartées par le moteur de l'appli (tests/challenges-verify.test.ts) : leur meilleur coup n'a pas au moins
 * un pion d'avance sur le suivant (défi 7 : 0,9 pion ; défi 8 : écart instable, 0,94 à 0,97 pion selon la profondeur ; défi 14 : 0,1 pion). Elles ne sont jamais proposées.
 */
const REJECTED = new Set([7, 8, 14]);

export const CHALLENGES: Challenge[] = (verified as unknown as Raw[])
  .map((r, i) => ({ r, n: i + 1 }))
  .filter(({ n }) => !REJECTED.has(n))
  .map(({ r, n }) => ({
  id: `defi.${n}`,
  title: TITLES[(n - 1) % TITLES.length],
  goal: r.gain > 1 ? `Les Blancs jouent et gagnent ${r.gain} pions.` : 'Les Blancs jouent et gagnent un pion.',
  fen: fenOf(r.pos),
  line: r.line,
  gain: r.gain,
  level: r.gain >= 3 ? 'Difficile' as const : r.gain === 2 ? 'Moyen' as const : 'Facile' as const,
}));

/** Défi du jour : change chaque jour, le même pour tous les appareils. */
export function challengeOfDay(day: string): Challenge {
  const n = day.split('-').reduce((a, b) => a * 31 + Number(b), 7);
  return CHALLENGES[Math.abs(n) % CHALLENGES.length];
}

/** Un défi sous la forme d'un exercice, pour l'écran d'exercice (le moteur juge le coup). */
export function challengeAsExercise(ch: Challenge, now: string = new Date().toISOString()): Exercise {
  return {
    id: ch.id,
    gameId: 'defi',
    ply: 0,
    moveNumber: 1,
    fen: ch.fen,
    side: 1,
    played: '',
    best: ch.line[0],
    loss: ch.gain * 100,
    category: 'traps',
    createdAt: now,
  };
}

