import { describe, expect, it } from 'vitest';
import {
  BLACK,
  Game,
  INTERNATIONAL,
  WHITE_KING,
  WHITE_MAN,
  applyMove,
  generateMoves,
  initialPosition,
  parseFEN,
  perft,
  type Rules,
} from '../src/engine';
import { notations } from './helpers';

const legalWith = (fen: string, rules: Partial<Rules>) => notations(generateMoves(parseFEN(fen), { ...INTERNATIONAL, ...rules }));

describe('objet « règles » du moteur', () => {
  it('les règles internationales sont celles par défaut', () => {
    expect(INTERNATIONAL).toMatchObject({
      size: 10,
      majorityCapture: true,
      flyingKings: true,
      menCaptureBackward: true,
      promoteDuringCapture: false,
      firstSide: 1,
    });
    // Mêmes résultats avec ou sans l'objet passé explicitement (valeurs publiées de la position initiale).
    const start = initialPosition();
    expect(perft(start, 4)).toBe(4265);
    expect(perft(start, 4, INTERNATIONAL)).toBe(4265);
  });

  it('prise majoritaire désactivée : on choisit parmi toutes les prises', () => {
    expect(legalWith('W:W32,35:B27,17,30', {})).toEqual(['32x12']);
    expect(legalWith('W:W32,35:B27,17,30', { majorityCapture: false })).toEqual(['32x12', '35x24']);
  });

  it('dame courte : une case à la fois, et prise seulement d’une pièce collée', () => {
    expect(legalWith('W:WK28:B17', {})).toEqual(['28x11', '28x6']);
    expect(legalWith('W:WK28:B17', { flyingKings: false })).toEqual(['28-22', '28-23', '28-32', '28-33']);
    // Collée : la prise reste possible.
    expect(legalWith('W:WK28:B22', { flyingKings: false })).toEqual(['28x17']);
  });

  it('pions qui ne prennent pas vers l’arrière', () => {
    expect(legalWith('W:W28:B33', {})).toEqual(['28x39']);
    expect(legalWith('W:W28:B33', { menCaptureBackward: false })).toEqual(['28-22', '28-23']);
  });

  it('promotion pendant la rafle : le pion devient dame et continue', () => {
    const fen = 'W:W13:B8,7';
    const pos = parseFEN(fen);
    const international = generateMoves(pos);
    expect(international).toHaveLength(1);
    expect(applyMove(pos, international[0]).board[international[0].to]).toBe(WHITE_MAN);

    const rules: Rules = { ...INTERNATIONAL, promoteDuringCapture: true };
    const russian = generateMoves(pos, rules);
    expect(russian.length).toBeGreaterThan(0);
    for (const m of russian) expect(applyMove(pos, m, rules).board[m.to]).toBe(WHITE_KING);
  });

  it('le camp qui commence est un réglage', () => {
    expect(initialPosition({ ...INTERNATIONAL, firstSide: BLACK }).turn).toBe(BLACK);
    expect(initialPosition().turn).toBe(1);
  });

  it('une partie garde ses règles ; un damier 8 × 8 est refusé tant que la géométrie ne le gère pas', () => {
    const game = new Game(parseFEN('W:W32,35:B27,17,30'), { ...INTERNATIONAL, majorityCapture: false });
    expect(game.legalMoves()).toHaveLength(2);
    expect(() => new Game(undefined, { ...INTERNATIONAL, size: 8 })).toThrow(/10 × 10/);
  });
});
