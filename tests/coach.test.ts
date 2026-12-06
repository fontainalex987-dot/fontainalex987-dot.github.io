import { describe, expect, it } from 'vitest';
import { BLACK, WHITE, generateMoves, initialPosition, parseFEN, type GameStatus } from '../src/engine';
import { coachView, joinFr, selectionText, type CoachInput } from '../src/ui/coach';

const ongoing: GameStatus = { kind: 'ongoing' };

function input(over: Partial<CoachInput> = {}): CoachInput {
  return {
    status: ongoing,
    turn: WHITE,
    mode: 'ai',
    humanSide: WHITE,
    thinking: false,
    mustCapture: false,
    selection: null,
    legal: generateMoves(initialPosition()),
    lastMove: null,
    hintSquare: null,
    plies: 0,
    ...over,
  };
}

describe('textes du coach', () => {
  it('liste les cases en français', () => {
    expect(joinFr([26])).toBe('26');
    expect(joinFr([26, 27])).toBe('26 et 27');
    expect(joinFr([26, 27, 28])).toBe('26, 27 et 28');
  });

  it('décrit la pièce sélectionnée (comme dans la maquette)', () => {
    const legal = generateMoves(initialPosition());
    expect(selectionText(legal, { from: 31, path: [31] })).toBe(
      'Pièce 31 sélectionnée : 2 coups possibles (26 et 27).',
    );
  });

  it('décrit une prise obligatoire', () => {
    const legal = generateMoves(parseFEN('W:W32,35:B27,17,30'));
    expect(selectionText(legal, { from: 32, path: [32] })).toBe(
      'Pièce 32 sélectionnée : prise obligatoire de 2 pièces (arrivée en 12).',
    );
  });

  it('rappelle de vérifier la réponse adverse avant un coup', () => {
    const pos = parseFEN('W:W36:B1');
    const view = coachView(input({ legal: generateMoves(pos), selection: { from: 36, path: [36] } }));
    expect(view.tip).toBe('Avant de jouer le 36-31, demande-toi : que peut prendre l’adversaire juste après ?');
  });

  it('annonce la réflexion de l’ordinateur', () => {
    expect(coachView(input({ thinking: true })).title).toBe('L’ordinateur réfléchit…');
  });

  it('annonce victoire, défaite et abandon du point de vue du joueur', () => {
    const win = coachView(input({ status: { kind: 'win', winner: WHITE, reason: 'no-moves' } }));
    expect(win).toMatchObject({ tone: 'win', title: 'Victoire !' });
    const loss = coachView(input({ status: { kind: 'win', winner: BLACK, reason: 'resignation' } }));
    expect(loss).toMatchObject({ tone: 'loss', title: 'Défaite' });
    expect(loss.text).toContain('les Blancs ont abandonné');
  });

  it('montre l’indice comme une case à surveiller', () => {
    expect(coachView(input({ hintSquare: 32 })).tip).toBe(
      'Indice : regarde la pièce en 32. Que se passe-t-il si elle bouge ?',
    );
  });

  it('en partie à deux, indique qui doit jouer', () => {
    expect(coachView(input({ mode: 'pvp', turn: BLACK })).title).toBe('Aux Noirs de jouer');
  });
});
