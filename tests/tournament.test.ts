// Mini-tournoi entre niveaux. Lent : ne tourne que si TOURNOI=1.
//   PowerShell : $env:TOURNOI=1; npx vitest run tests/tournament.test.ts
import { describe, expect, it } from 'vitest';
import { chooseMove, type Level, type LevelConfig } from '../src/ai/levels';
import { Searcher } from '../src/ai/search';
import { Game, WHITE, initialPosition } from '../src/engine';

const ENABLED = !!(globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env.TOURNOI;

function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), a | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface Player {
  level: Level;
  overrides?: Partial<LevelConfig>;
}

function playGame(white: Player, black: Player, seed: number): 'white' | 'black' | 'draw' {
  const game = new Game();
  const rand = seeded(seed);
  for (let ply = 0; ply < 240; ply++) {
    const status = game.status();
    if (status.kind === 'win') return status.winner === WHITE ? 'white' : 'black';
    if (status.kind === 'draw') return 'draw';
    const p = game.turn === WHITE ? white : black;
    game.play(chooseMove(game.position, p.level, rand, p.overrides).move);
  }
  return 'draw';
}

function match(a: Player, b: Player, games: number) {
  const score = { a: 0, b: 0, draws: 0 };
  for (let g = 0; g < games; g++) {
    const aWhite = g % 2 === 0;
    const r = aWhite ? playGame(a, b, 1000 + g) : playGame(b, a, 1000 + g);
    if (r === 'draw') score.draws++;
    else if ((r === 'white') === aWhite) score.a++;
    else score.b++;
  }
  return score;
}

describe.skipIf(!ENABLED)('tournoi entre niveaux', () => {
  it('profondeur atteinte par Difficile au départ', () => {
    const r = new Searcher().search(initialPosition(), { maxDepth: 30, timeMs: 1500 });
    console.log(`Difficile, position de départ : profondeur ${r.depth}, ${r.nodes} positions en 1,5 s`);
    expect(r.depth).toBeGreaterThan(4);
  });

  it('Moyen contre Facile', () => {
    const s = match({ level: 'moyen' }, { level: 'facile' }, 10);
    console.log(`Moyen ${s.a} – Facile ${s.b} (nulles : ${s.draws})`);
    expect(s.a).toBeGreaterThan(s.b);
  }, 600_000);

  it('Difficile (300 ms par coup) contre Moyen', () => {
    const s = match({ level: 'difficile', overrides: { timeMs: 300 } }, { level: 'moyen' }, 6);
    console.log(`Difficile ${s.a} – Moyen ${s.b} (nulles : ${s.draws})`);
    expect(s.a).toBeGreaterThan(s.b);
  }, 1_200_000);
});
