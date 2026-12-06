import { describe, expect, it } from 'vitest';
import { NEIGHBOR, RAYS, coordToSquare, squareToCoord } from '../src/engine';

describe('numérotation du damier', () => {
  it('place les cases de référence', () => {
    expect(squareToCoord(1)).toEqual({ r: 0, c: 1 });
    expect(squareToCoord(5)).toEqual({ r: 0, c: 9 });
    expect(squareToCoord(6)).toEqual({ r: 1, c: 0 });
    expect(squareToCoord(46)).toEqual({ r: 9, c: 0 });
    expect(squareToCoord(50)).toEqual({ r: 9, c: 8 });
  });

  it('suit la formule numéro = r*5 + floor(c/2) + 1 sur les cases sombres', () => {
    const seen = new Set<number>();
    for (let r = 0; r < 10; r++) {
      for (let c = 0; c < 10; c++) {
        const sq = coordToSquare(r, c);
        if ((r + c) % 2 === 1) {
          expect(sq).toBe(r * 5 + Math.floor(c / 2) + 1);
          expect(squareToCoord(sq)).toEqual({ r, c });
          seen.add(sq);
        } else {
          expect(sq).toBe(0);
        }
      }
    }
    expect(seen.size).toBe(50);
  });

  it('refuse les cases hors damier', () => {
    expect(coordToSquare(-1, 0)).toBe(0);
    expect(coordToSquare(10, 1)).toBe(0);
    expect(() => squareToCoord(0)).toThrow();
    expect(() => squareToCoord(51)).toThrow();
  });

  it('calcule voisins et diagonales', () => {
    // 33 = (6,5) : haut-gauche 28, haut-droite 29, bas-gauche 38, bas-droite 39
    expect(NEIGHBOR[33]).toEqual([28, 29, 38, 39]);
    // 46 est un coin : une seule diagonale, la grande diagonale 46-5
    expect(NEIGHBOR[46]).toEqual([0, 41, 0, 0]);
    expect(RAYS[46][1]).toEqual([41, 37, 32, 28, 23, 19, 14, 10, 5]);
  });
});
