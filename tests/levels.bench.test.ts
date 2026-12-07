// Mesure des niveaux par parties automatiques (lent : ne tourne que si BENCH est défini).
// Un duel par lancement, pour pouvoir en lancer plusieurs en parallèle :
//   BENCH=moyen:facile GAMES=20 npx vitest run tests/levels.bench.test.ts
// Joueurs : random, facile, moyen, difficile. Réglages d'essai : OVERRIDES_A / OVERRIDES_B (JSON).
// Résultat : une ligne JSON dans le fichier OUT (s'il est donné) et dans la console.
import { appendFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { chooseMove, type Level, type LevelConfig } from '../src/ai/levels';
import { Game, WHITE, type Move } from '../src/engine';

const env = (globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env ?? {};

function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), a | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type Who = Level | 'random';
interface Player {
  who: Who;
  overrides?: Partial<LevelConfig>;
}

/** Au-delà, la partie est comptée nulle (ne se produit pas en pratique : les règles de nulle arrivent avant). */
const MAX_PLIES = 400;

function pick(p: Player, game: Game, rand: () => number): Move {
  const legal = game.legalMoves();
  if (p.who === 'random') return legal[Math.floor(rand() * legal.length)];
  return chooseMove(game.position, p.who, rand, p.overrides).move;
}

interface GameResult {
  winner: 'white' | 'black' | 'draw';
  plies: number;
  /** Pièces restantes de chaque camp à la fin. */
  white: number;
  black: number;
}

function remaining(game: Game): { white: number; black: number } {
  let white = 0;
  let black = 0;
  for (let sq = 1; sq <= 50; sq++) {
    const p = game.position.board[sq];
    if (p > 0) white++;
    else if (p < 0) black++;
  }
  return { white, black };
}

function playGame(white: Player, black: Player, seed: number, ms: { a: number[]; b: number[] }, aWhite: boolean): GameResult {
  const game = new Game();
  const rand = seeded(seed);
  for (let ply = 0; ply < MAX_PLIES; ply++) {
    const status = game.status();
    if (status.kind === 'win') return { winner: status.winner === WHITE ? 'white' : 'black', plies: ply, ...remaining(game) };
    if (status.kind === 'draw') return { winner: 'draw', plies: ply, ...remaining(game) };
    const whiteToPlay = game.turn === WHITE;
    const t0 = performance.now();
    game.play(pick(whiteToPlay ? white : black, game, rand));
    (whiteToPlay === aWhite ? ms.a : ms.b).push(performance.now() - t0);
  }
  return { winner: 'draw', plies: MAX_PLIES, ...remaining(game) };
}

const parse = (s: string | undefined) => (s ? (JSON.parse(s) as Partial<LevelConfig>) : undefined);

describe.skipIf(!env.BENCH)('mesure des niveaux', () => {
  it(`duel ${env.BENCH}`, () => {
    const [aName, bName] = env.BENCH!.split(':') as [Who, Who];
    const a: Player = { who: aName, overrides: parse(env.OVERRIDES_A) };
    const b: Player = { who: bName, overrides: parse(env.OVERRIDES_B) };
    const games = Number(env.GAMES ?? 20);
    const base = Number(env.SEED_BASE ?? 1000);
    const r = { a: 0, b: 0, draws: 0, winPlies: [] as number[], allPlies: [] as number[], lostA: [] as number[] };
    const ms = { a: [] as number[], b: [] as number[] };
    for (let g = 0; g < games; g++) {
      const aWhite = g % 2 === 0; // couleurs alternées
      const res = aWhite ? playGame(a, b, base + g, ms, true) : playGame(b, a, base + g, ms, false);
      r.allPlies.push(res.plies);
      r.lostA.push(20 - (aWhite ? res.white : res.black));
      if (res.winner === 'draw') r.draws++;
      else if ((res.winner === 'white') === aWhite) {
        r.a++;
        r.winPlies.push(res.plies);
      } else r.b++;
    }
    const avg = (l: number[]) => (l.length ? Math.round((10 * l.reduce((x, y) => x + y, 0)) / l.length) / 10 : null);
    const line = {
      duel: env.BENCH,
      label: env.LABEL ?? '',
      overridesA: a.overrides ?? null,
      overridesB: b.overrides ?? null,
      games,
      winsA: r.a,
      draws: r.draws,
      winsB: r.b,
      winPctA: Math.round((100 * r.a) / games),
      scorePctA: Math.round((100 * (r.a + r.draws / 2)) / games),
      // Coups du gagnant A (un « coup » = un demi-coup de chaque camp) quand A gagne.
      avgMovesWhenAWins: r.winPlies.length ? Math.round(avg(r.winPlies)! / 2) : null,
      avgMovesPerGame: Math.round(avg(r.allPlies)! / 2),
      // Pièces que A a perdues par partie (en moyenne) : mesure à quel point A « écrase » B.
      avgPiecesLostA: avg(r.lostA),
      msPerMoveA: avg(ms.a),
      msPerMoveB: avg(ms.b),
      // Temps du coup le plus long (ms) : doit rester sous 1,5 s.
      maxMsA: ms.a.length ? Math.round(Math.max(...ms.a)) : null,
      maxMsB: ms.b.length ? Math.round(Math.max(...ms.b)) : null,
    };
    console.log(JSON.stringify(line));
    if (env.OUT) appendFileSync(env.OUT, JSON.stringify(line) + '\n');
    expect(r.a + r.b + r.draws).toBe(games);
  }, 6 * 3600_000);
});
