import { describe, expect, it } from 'vitest';
import { Searcher } from '../src/ai/search';
import { generateMoves, moveToString, parseFEN } from '../src/engine';
import { CHALLENGES } from '../src/learn/challenges';

/** Règle : aucun exercice publié sans validation par le moteur de l'app (meilleur coup unique, gain confirmé plus profond). */
describe('défis : validation par le moteur de l’appli', () => {
  it('le coup de la solution est le seul meilleur coup, avec au moins un pion d’avance sur le suivant', { timeout: 240_000 }, () => {
    const report: string[] = [];
    for (const ch of CHALLENGES) {
      const pos = parseFEN(ch.fen);
      const legal = generateMoves(pos);
      const scored = new Searcher().scoreAllMoves(pos, 10, 4000);
      const best = scored[0];
      const bestText = moveToString(best.move, legal);
      const second = scored[1]?.score ?? -Infinity;
      report.push(`${ch.id} ${bestText}/${ch.line[0]} écart ${Math.round(best.score - second)}`);
      expect(bestText, ch.id).toBe(ch.line[0]);
      expect(best.score - second, ch.id).toBeGreaterThanOrEqual(100);
    }
    console.log(report.join('\n'));
  });
});
