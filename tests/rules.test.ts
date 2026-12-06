import { describe, expect, it } from 'vitest';
import {
  BLACK_KING,
  BLACK_MAN,
  EMPTY,
  WHITE_KING,
  WHITE_MAN,
  applyMove,
  generateMoves,
  initialPosition,
  parseFEN,
  parseMove,
} from '../src/engine';
import { legal, sorted } from './helpers';

describe('position de départ', () => {
  it('a 20 pions de chaque côté et les Blancs ont 9 coups', () => {
    const pos = initialPosition();
    expect(pos.board.filter((p) => p === WHITE_MAN).length).toBe(20);
    expect(pos.board.filter((p) => p === BLACK_MAN).length).toBe(20);
    expect(generateMoves(pos).map((m) => `${m.from}-${m.to}`).sort()).toEqual(
      ['31-26', '31-27', '32-27', '32-28', '33-28', '33-29', '34-29', '34-30', '35-30'].sort(),
    );
  });

  it('les Noirs ont aussi 9 coups après 32-28', () => {
    const pos = initialPosition();
    const after = applyMove(pos, parseMove(pos, '32-28')!);
    expect(generateMoves(after).length).toBe(9);
    expect(generateMoves(after).every((m) => m.from >= 16 && m.from <= 20)).toBe(true);
  });
});

describe('déplacements des pions', () => {
  it('un pion blanc avance en diagonale vers le haut', () => {
    expect(legal('W:W33:B')).toEqual(['33-28', '33-29']);
  });

  it('un pion noir avance vers le bas', () => {
    expect(legal('B:W50:B18')).toEqual(['18-22', '18-23']);
  });

  it('un pion sur le bord n’a qu’une diagonale', () => {
    expect(legal('W:W36:B')).toEqual(['36-31']);
  });

  it('un pion ne recule pas sans prendre', () => {
    expect(legal('W:W28:B1')).toEqual(['28-22', '28-23']);
  });
});

describe('prises des pions', () => {
  it('prise vers l’avant', () => {
    expect(legal('W:W28:B22')).toEqual(['28x17']);
  });

  it('prise vers l’arrière', () => {
    expect(legal('W:W28:B33')).toEqual(['28x39']);
  });

  it('la prise est obligatoire : aucun coup simple quand une prise existe', () => {
    // Le pion 45 pourrait avancer, mais 28 doit prendre.
    expect(legal('W:W28,45:B33')).toEqual(['28x39']);
  });

  it('pas de prise si la case d’arrivée est occupée', () => {
    expect(legal('W:W28,17:B22')).toEqual(['17-11', '17-12', '28-23']);
  });

  it('pas de prise de deux pièces collées', () => {
    expect(legal('W:W28:B22,17')).toEqual(['28-23']);
  });

  it('rafle multiple avec changement de direction', () => {
    const moves = generateMoves(parseFEN('W:W32,35:B27,17,30'));
    expect(moves).toHaveLength(1);
    expect(moves[0].path).toEqual([32, 21, 12]);
    expect(sorted(moves[0].captures)).toEqual([17, 27]);
  });
});

describe('prise majoritaire', () => {
  it('il faut prendre le plus grand nombre de pièces', () => {
    // 32 peut prendre 2 pièces (27 puis 17), 35 une seule (30).
    expect(legal('W:W32,35:B27,17,30')).toEqual(['32x12']);
  });

  it('une dame compte comme un pion (quantité, pas qualité)', () => {
    // Prendre la dame 30 ne vaut qu'une pièce : on doit prendre les deux pions.
    expect(legal('W:W32,35:B27,17,K30')).toEqual(['32x12']);
  });

  it('à égalité, le joueur choisit', () => {
    expect(legal('W:W32,35:B27,30')).toEqual(['32x21', '35x24']);
  });
});

describe('rafles : règle du coup turc et case de départ', () => {
  it('un pion peut repasser par sa case de départ, sans reprendre une pièce', () => {
    // Boucle en losange 33x22x31x42x33 : 4 pièces, retour sur 33, puis stop
    // (28 déjà prise ne peut pas être reprise).
    const moves = generateMoves(parseFEN('W:W33:B28,27,37,38'));
    expect(moves).toHaveLength(1);
    expect(moves[0].from).toBe(33);
    expect(moves[0].to).toBe(33);
    expect(sorted(moves[0].captures)).toEqual([27, 28, 37, 38]);
  });

  it('les pièces prises restent sur le plateau jusqu’à la fin et bloquent la dame', () => {
    // Dame 39 : prend 28, puis 12, puis 13 et arrive sur la diagonale 19-23-28.
    // La pièce 28 (déjà prise) bloque encore le passage : la dame ne peut pas aller prendre 37.
    const moves = generateMoves(parseFEN('W:WK39:B28,12,13,37'));
    expect(moves.map((m) => m.to).sort((a, b) => a - b)).toEqual([19, 24, 30, 35]);
    for (const m of moves) {
      expect(sorted(m.captures)).toEqual([12, 13, 28]);
      expect(m.captures).not.toContain(37);
    }
  });

  it('les pièces prises sont retirées en fin de rafle', () => {
    const pos = parseFEN('W:W32,35:B27,17,30');
    const after = applyMove(pos, generateMoves(pos)[0]);
    expect(after.board[27]).toBe(EMPTY);
    expect(after.board[17]).toBe(EMPTY);
    expect(after.board[32]).toBe(EMPTY);
    expect(after.board[12]).toBe(WHITE_MAN);
    expect(after.board[30]).toBe(BLACK_MAN);
  });
});

describe('promotion', () => {
  it('un pion blanc arrivé sur la première rangée devient dame', () => {
    const pos = parseFEN('W:W7:B50');
    expect(legal('W:W7:B50')).toEqual(['7-1', '7-2']);
    const after = applyMove(pos, parseMove(pos, '7-1')!);
    expect(after.board[1]).toBe(WHITE_KING);
  });

  it('un pion noir arrivé sur la dernière rangée devient dame', () => {
    const pos = parseFEN('B:W1:B44');
    const after = applyMove(pos, parseMove(pos, '44-49')!);
    expect(after.board[49]).toBe(BLACK_KING);
  });

  it('une prise qui finit sur la dernière rangée donne une dame', () => {
    const pos = parseFEN('W:W13:B8');
    const after = applyMove(pos, parseMove(pos, '13x2')!);
    expect(after.board[2]).toBe(WHITE_KING);
  });

  it('un pion qui ne fait que passer par la dernière rangée pendant une rafle reste pion', () => {
    const pos = parseFEN('W:W13:B8,7');
    const moves = generateMoves(pos);
    expect(moves).toHaveLength(1);
    expect(moves[0].path).toEqual([13, 2, 11]);
    const after = applyMove(pos, moves[0]);
    expect(after.board[11]).toBe(WHITE_MAN);
  });
});

describe('dames volantes', () => {
  it('une dame se déplace de plusieurs cases', () => {
    expect(legal('W:WK46:B').length).toBe(9);
  });

  it('une dame prend à distance et choisit sa case d’arrivée', () => {
    expect(legal('W:WK46:B28')).toEqual(['46x10', '46x14', '46x19', '46x23', '46x5']);
  });

  it('la case d’arrivée est imposée si elle permet de continuer la rafle', () => {
    // Après 28, seule l’arrivée en 19 permet de prendre aussi 24.
    expect(legal('W:WK46:B28,24')).toEqual(['46x30', '46x35']);
  });

  it('une dame ne saute pas deux pièces collées', () => {
    expect(legal('W:WK46:B28,23')).toEqual(['46-32', '46-37', '46-41']);
  });

  it('une dame est bloquée par ses propres pièces', () => {
    expect(legal('W:WK46,37:B1')).toEqual(['37-31', '37-32', '46-41']);
  });

  it('une dame noire prend aussi à distance', () => {
    expect(legal('B:W23:BK5')).toEqual(['5x28', '5x32', '5x37', '5x41', '5x46']);
  });
});
