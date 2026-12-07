import { describe, expect, it } from 'vitest';
import { LEVELS, LEVEL_ORDER, MAX_THINK_MS, chooseMove } from '../src/ai/levels';
import { Searcher } from '../src/ai/search';
import { Game, generateMoves, parseFEN } from '../src/engine';

/** Une position de milieu de partie, riche en coups (réflexion longue). */
function midgame(): Game {
  const g = new Game();
  const rand = (() => {
    let a = 7;
    return () => ((a = (a * 16807) % 2147483647) / 2147483647);
  })();
  for (let i = 0; i < 24 && g.status().kind === 'ongoing'; i++) {
    const legal = g.legalMoves();
    g.play(legal[Math.floor(rand() * legal.length)]);
  }
  return g;
}

describe('temps de réflexion de l’ordinateur', () => {
  it('chaque niveau est réglé sous la limite de 1,5 s par coup', () => {
    for (const level of LEVEL_ORDER) expect(LEVELS[level].timeMs).toBeLessThanOrEqual(MAX_THINK_MS);
    expect(MAX_THINK_MS).toBe(1500);
  });

  it('chaque niveau rend un coup légal dans le temps imparti, même en milieu de partie', () => {
    const g = midgame();
    const legal = generateMoves(g.position);
    for (const level of LEVEL_ORDER) {
      const t0 = performance.now();
      const choice = chooseMove(g.position, level);
      const ms = performance.now() - t0;
      expect(legal.some((m) => m.from === choice.move.from && m.to === choice.move.to)).toBe(true);
      // Marge pour la machine de test : la limite se vérifie tous les 1 024 nœuds.
      expect(ms).toBeLessThan(LEVELS[level].timeMs + 400);
    }
  });

  it('le plafond de temps coupe vraiment la recherche (profondeur progressive : on garde le dernier niveau terminé)', () => {
    const g = midgame();
    const t0 = performance.now();
    const scored = new Searcher().scoreAllMoves(g.position, 30, 60);
    const ms = performance.now() - t0;
    expect(ms).toBeLessThan(60 + 250);
    expect(scored.length).toBe(generateMoves(g.position).length);
  });

  it('sans temps donné, les anciens résultats sont inchangés (profondeur complète)', () => {
    const pos = parseFEN('W:W32,35:B27,17,30');
    const a = new Searcher().scoreAllMoves(pos, 4);
    const b = new Searcher().scoreAllMoves(pos, 4, 5000);
    expect(b.map((s) => s.score)).toEqual(a.map((s) => s.score));
  });
});
