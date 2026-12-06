import { describe, expect, it } from 'vitest';
import {
  BLACK,
  Game,
  WHITE,
  applyMove,
  endgameLimit,
  generateCaptures,
  initialPosition,
  isKing,
  parseFEN,
  positionKey,
  toFEN,
} from '../src/engine';

/**
 * Fait jouer uniquement des coups de dame, sans prise, en évitant toute position déjà vue
 * et toute position où l'adversaire aurait une prise. Sert à tester les règles de nulle.
 */
function kingWalk(game: Game, plies: number, onPly?: (ply: number) => void) {
  const seen = new Set<string>([positionKey(game.position)]);
  for (let ply = 1; ply <= plies; ply++) {
    const pos = game.position;
    const move = game.legalMoves().find((m) => {
      if (m.captures.length > 0 || !isKing(pos.board[m.from])) return false;
      const next = applyMove(pos, m);
      return !seen.has(positionKey(next)) && generateCaptures(next).length === 0;
    });
    if (!move) throw new Error(`Aucun coup de dame disponible au demi-coup ${ply}`);
    game.play(move);
    seen.add(positionKey(game.position));
    onPly?.(ply);
  }
}

describe('déroulement d’une partie', () => {
  it('joue, garde l’historique et annule', () => {
    const game = new Game();
    expect(game.turn).toBe(WHITE);
    game.play('32-28');
    game.play('19-23');
    expect(game.history.map((h) => h.notation)).toEqual(['32-28', '19-23']);
    expect(game.turn).toBe(WHITE);
    // Prise obligatoire : 28x19 est le seul coup.
    expect(game.legalMoves().map((m) => `${m.from}x${m.to}`)).toEqual(['28x19']);
    game.play('28x19');
    expect(game.history[2].notation).toBe('28x19');

    expect(game.undo()?.notation).toBe('28x19');
    expect(game.undo()?.notation).toBe('19-23');
    expect(game.undo()?.notation).toBe('32-28');
    expect(game.undo()).toBeUndefined();
    expect(toFEN(game.position)).toBe(toFEN(initialPosition()));
  });

  it('refuse un coup illégal', () => {
    const game = new Game();
    expect(() => game.play('32-23')).toThrow(/illégal/);
    expect(() => game.play('19-23')).toThrow(/illégal/); // pas le trait
    game.play('32-28');
    game.play('19-23');
    expect(() => game.play('31-27')).toThrow(/illégal/); // prise obligatoire oubliée
  });

  it('accepte un objet coup', () => {
    const game = new Game();
    const move = game.legalMoves()[0];
    expect(game.play(move).move.from).toBe(move.from);
  });
});

describe('fin de partie', () => {
  it('perd celui qui n’a plus de pièces', () => {
    const game = new Game(parseFEN('W:W28:B22'));
    game.play('28x17');
    expect(game.status()).toEqual({ kind: 'win', winner: WHITE, reason: 'no-moves' });
    expect(() => game.play('17-11')).toThrow(/terminée/);
  });

  it('perd celui qui est bloqué', () => {
    // Pion noir 36 : 41 occupé, et pas de prise possible (47 occupé).
    const game = new Game(parseFEN('B:W41,47:B36'));
    expect(game.status()).toEqual({ kind: 'win', winner: WHITE, reason: 'no-moves' });
  });

  it('la partie continue normalement au départ', () => {
    expect(new Game().status()).toEqual({ kind: 'ongoing' });
  });
});

describe('nulles', () => {
  it('triple répétition de la même position', () => {
    // Deux dames font des allers-retours sans pouvoir se prendre.
    const game = new Game(parseFEN('W:WK50:BK1'));
    const cycle = ['50-45', '1-6', '45-50', '6-1'];
    for (const m of cycle) game.play(m);
    expect(game.status()).toEqual({ kind: 'ongoing' }); // 2e apparition
    for (const m of cycle.slice(0, 3)) game.play(m);
    expect(game.status()).toEqual({ kind: 'ongoing' });
    game.play('6-1');
    expect(game.status()).toEqual({ kind: 'draw', reason: 'threefold-repetition' });
  });

  it('une dame contre une dame : nulle après 5 coups de chaque camp', () => {
    const game = new Game(parseFEN('W:WK47:BK4'));
    expect(endgameLimit(game.position)).toBe(5);
    const moves = ['47-41', '4-9', '41-46', '9-3', '46-37', '3-8', '37-42', '8-2', '42-48'];
    for (const m of moves) {
      game.play(m);
      expect(game.status()).toEqual({ kind: 'ongoing' });
    }
    game.play('2-7');
    expect(game.status()).toEqual({ kind: 'draw', reason: 'endgame-5' });
  });

  it('trois dames contre une dame : nulle après 16 coups de chaque camp', () => {
    const game = new Game(parseFEN('W:WK45,K46,K50:BK3'));
    expect(endgameLimit(game.position)).toBe(16);
    kingWalk(game, 31, () => expect(game.status()).toEqual({ kind: 'ongoing' }));
    kingWalk(game, 1);
    expect(game.status()).toEqual({ kind: 'draw', reason: 'endgame-16' });
  });

  it('25 coups de chaque camp avec seulement des dames : nulle', () => {
    const game = new Game(parseFEN('W:WK46,K50:BK1,K5'));
    expect(endgameLimit(game.position)).toBe(0);
    kingWalk(game, 49, () => expect(game.status()).toEqual({ kind: 'ongoing' }));
    kingWalk(game, 1);
    expect(game.status()).toEqual({ kind: 'draw', reason: 'twenty-five-moves' });
  });

  it('classe correctement les finales réglementées', () => {
    expect(endgameLimit(parseFEN('W:WK1,K2,10:BK50'))).toBe(16); // 2 dames + 1 pion
    expect(endgameLimit(parseFEN('W:WK1,10,11:BK50'))).toBe(16); // 1 dame + 2 pions
    expect(endgameLimit(parseFEN('W:WK1,10:BK50'))).toBe(5); // dame + pion
    expect(endgameLimit(parseFEN('B:WK1:BK50,K49'))).toBe(5); // côté noir attaquant
    expect(endgameLimit(parseFEN('W:W1,10,11:BK50'))).toBe(0); // pas de dame en attaque
    expect(endgameLimit(parseFEN('W:WK1,K2,K3,K4:BK50'))).toBe(0); // 4 pièces
    expect(endgameLimit(parseFEN('W:WK1,K2:BK50,45'))).toBe(0); // la défense a un pion
    expect(BLACK).toBe(-1);
  });
});

describe('abandon', () => {
  it('l’adversaire gagne, plus aucun coup n’est accepté', () => {
    const game = new Game();
    game.play('32-28');
    game.resign(BLACK);
    expect(game.status()).toEqual({ kind: 'win', winner: WHITE, reason: 'resignation' });
    expect(() => game.play('19-23')).toThrow(/terminée/);
    expect(() => game.resign(WHITE)).toThrow(/terminée/);
  });

  it('on peut retirer un abandon sans perdre de coup', () => {
    const game = new Game();
    game.play('32-28');
    game.resign(BLACK);
    expect(game.cancelResignation()).toBe(true);
    expect(game.status()).toEqual({ kind: 'ongoing' });
    expect(game.history).toHaveLength(1);
    expect(game.cancelResignation()).toBe(false);
  });

  it('annuler efface aussi l’abandon', () => {
    const game = new Game();
    game.play('32-28');
    game.resign(BLACK);
    game.undo();
    expect(game.status()).toEqual({ kind: 'ongoing' });
    expect(game.history).toHaveLength(0);
  });
});
