import { describe, expect, it } from 'vitest';
import { initialPosition, perft } from '../src/engine';

// Valeurs de référence publiées pour les dames internationales depuis la position de départ
// (nombre de positions après N demi-coups). Si le générateur de coups se trompe sur une seule
// règle, ces totaux divergent très vite.
const REFERENCE = [9, 81, 658, 4265, 27117, 167140];

describe('perft depuis la position de départ', () => {
  REFERENCE.forEach((expected, i) => {
    const depth = i + 1;
    it(`profondeur ${depth} = ${expected}`, () => {
      expect(perft(initialPosition(), depth)).toBe(expected);
    });
  });
});
