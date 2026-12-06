// Positions connues : le moteur doit trouver le bon coup.
// Chaque réponse a été vérifiée à la main (le raisonnement est noté) ET par une recherche profonde.
// Le coach et le bilan s'appuient sur ce moteur : s'il se trompe ici, ses conseils seraient faux.
import { describe, expect, it } from 'vitest';
import { chooseMove } from '../src/ai/levels';
import { Searcher, WIN_SCORE } from '../src/ai/search';
import { analyzeMove } from '../src/analysis/analyze';
import { generateMoves, parseFEN, parseMove, type Move, type Position } from '../src/engine';

function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), a | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Clé d'un coup indépendante de la notation de la rafle : départ, arrivée, pièces prises. */
function key(m: Move): string {
  return `${m.from}-${m.to}:${[...m.captures].sort((a, b) => a - b).join(',')}`;
}

function keysOf(pos: Position, texts: string[]): string[] {
  return texts.map((t) => {
    const m = parseMove(pos, t);
    expect(m, `${t} doit être légal`).toBeTruthy();
    return key(m!);
  });
}

interface Known {
  name: string;
  fen: string;
  /** Coups acceptés (souvent un seul). */
  good: string[];
  /** Coup tentant mais mauvais, s'il y en a un (le bilan doit le classer « à revoir »). */
  bad?: string;
  /** Le bon coup gagne la partie de force. */
  wins?: boolean;
  /** Les règles ne laissent que les coups « good » (prise obligatoire, prise majoritaire). */
  forced?: boolean;
  /** Le niveau Moyen (profondeur 4) doit aussi le trouver. */
  moyen?: boolean;
}

const KNOWN: Known[] = [
  {
    name: 'prise obligatoire : prendre le bon pion',
    // 32x21 prend 27 mais 16x27 reprend aussitôt (les Blancs n'ont plus rien). 32x23 garde le pion.
    fen: 'W:W32:B27,28,16',
    good: ['32x23'],
    bad: '32x21',
    moyen: true,
  },
  {
    name: 'prise majoritaire : seule la prise de 2 pions est permise',
    // 32 peut prendre 27 (un pion) ou 28 puis 18 (deux pions) : la règle impose la rafle de deux.
    fen: 'W:W32,37:B28,27,18,9',
    good: ['32x23x12'],
    forced: true,
    moyen: true,
  },
  {
    name: 'prise majoritaire : la dame qui prend 3 pions passe avant le pion qui en prend 1',
    fen: 'W:W33,K46:B28,37,19',
    good: ['46x32x23x14', '46x32x23x10', '46x32x23x5'],
    forced: true,
    wins: true,
    moyen: true,
  },
  {
    name: 'rafle : choisir la bonne case d’arrivée',
    // Deux rafles de 3 pions : finir en 27 laisse 22x31 et perd ; finir en 7 gagne.
    fen: 'W:W38:B33,22,23,12',
    good: ['38x29x18x7'],
    bad: '38x29x18x27',
    wins: true,
    moyen: true,
  },
  {
    name: 'combinaison : donner un pion pour en prendre deux',
    // 33-28 ! 23x32 forcé, puis 38x27x16 : les Noirs n'ont plus de pièces.
    fen: 'W:W33,38,43:B21,23',
    good: ['33-28'],
    wins: true,
    moyen: true,
  },
  {
    name: 'dame volante : prendre de loin et s’arrêter sur la bonne case',
    // 1x18 : de 18, la dame prendra le pion dès qu'il avance (26-31, puis 18x36).
    fen: 'W:WK1:B12,26',
    good: ['1x18'],
    wins: true,
    moyen: true,
  },
  {
    name: 'dame volante : rafle de loin vers la case gagnante',
    fen: 'W:WK2:B11,15,38',
    good: ['2x16x43'],
    bad: '2x16x49',
    wins: true,
    moyen: true,
  },
  {
    name: 'dame volante : ne pas s’arrêter là où elle se fait prendre',
    fen: 'W:WK19:B14,39,41',
    good: ['19x46'],
    bad: '19x5',
    moyen: true,
  },
  {
    name: 'finale : la dame attend le pion sur sa diagonale',
    // 1-23 : le pion noir n'a que 36-41, et la dame prend 23x46.
    fen: 'W:WK1:B36',
    good: ['1-23'],
    wins: true,
  },
  {
    name: 'finale : la dame ne se met pas en prise',
    // 47-41 ? se fait prendre ; 47-42 tient.
    fen: 'W:WK47:B36,31',
    good: ['47-42'],
    bad: '47-41',
  },
  {
    name: 'finale : deux pions contre un, le moteur trouve le gain',
    fen: 'W:W38,39:B13',
    good: ['38-33', '39-33'],
    wins: true,
  },
];

describe('positions connues : le moteur trouve le bon coup', () => {
  for (const k of KNOWN) {
    it(k.name, () => {
      const pos = parseFEN(k.fen);
      const good = keysOf(pos, k.good);
      if (k.forced) expect(generateMoves(pos).map(key).sort()).toEqual([...good].sort());

      // Recherche du bilan et du coach (profondeur 8).
      const r = new Searcher().search(pos, { maxDepth: 8 });
      expect(good, 'recherche profondeur 8').toContain(key(r.move!));
      if (k.wins) expect(r.score).toBeGreaterThan(WIN_SCORE - 100);

      // Niveau Difficile.
      expect(good, 'Difficile').toContain(key(chooseMove(pos, 'difficile', seeded(1), { timeMs: 2000 }).move));

      // Niveau Moyen, sur plusieurs tirages (il a une part de hasard).
      if (k.moyen) {
        for (let seed = 1; seed <= 10; seed++) {
          expect(good, `Moyen, tirage ${seed}`).toContain(key(chooseMove(pos, 'moyen', seeded(seed)).move));
        }
      }

      // Le bilan classe le mauvais coup « à revoir » et propose le bon.
      if (k.bad) {
        const m = parseMove(pos, k.bad);
        expect(m, `${k.bad} doit être légal`).toBeTruthy();
        const an = analyzeMove(pos, m!, { maxDepth: 8, minDepth: 6 });
        expect(['instinctive', 'inaccuracy']).toContain(an.verdict);
        expect(good).toContain(key(parseMove(pos, an.best)!));
      }
    });
  }
});
