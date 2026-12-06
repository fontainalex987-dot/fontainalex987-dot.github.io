import { describe, expect, it } from 'vitest';
import { analyzeGame } from '../src/analysis/analyze';
import { boardDiagram, gamePrompt, movePrompt, movesText, piecesList, type PromptGame } from '../src/analysis/claudePrompt';
import { BLACK, Game, WHITE, initialPosition, parseFEN } from '../src/engine';
import { GameStore, MemoryStorage, newId, snapshot } from '../src/storage/games';

const OPTS = { maxDepth: 4, minDepth: 4 };
// 32-28 laisse prendre 23x32 sans reprise : coup instinctif.
const HANGING = 'W:W32,45:B5,23';

describe('texte pour Claude (copier-coller)', () => {
  it('dessine le damier côté Noirs en haut', () => {
    const lines = boardDiagram(initialPosition()).split('\n');
    expect(lines).toHaveLength(10);
    expect(lines[0]).toBe('  x   x   x   x   x   cases 1 à 5');
    expect(lines[1]).toBe('x   x   x   x   x     cases 6 à 10');
    expect(lines[4]).toBe('  .   .   .   .   .   cases 21 à 25');
    expect(lines[9]).toBe('o   o   o   o   o     cases 46 à 50');
  });

  it('liste les pièces de chaque camp, dames comprises', () => {
    const pos = parseFEN('W:W32,K45:B5,23');
    expect(piecesList(pos, WHITE)).toBe('pions 32 ; dames 45');
    expect(piecesList(pos, BLACK)).toBe('pions 5, 23');
    expect(piecesList(parseFEN('W:WK1:B2'), WHITE)).toBe('pions aucun ; dames 1');
  });

  it('numérote les coups, y compris quand les Noirs commencent', () => {
    expect(movesText('W:W31-50:B1-20', ['32-28', '19-23', '28x19'])).toBe('1. 32-28 19-23 2. 28x19');
    expect(movesText('B:W32:B5', ['5-10', '32-28', '10-14'])).toBe('1... 5-10 2. 32-28 10-14');
    expect(movesText('W:W32:B5', [])).toBe('(aucun coup)');
  });

  const game: PromptGame = { mode: 'ai', level: 'moyen', humanSide: WHITE, startFen: HANGING, moves: ['32-28', '23x32'] };

  it('le texte d’un coup contient la position, le coup joué, le meilleur coup et la suite du moteur', () => {
    const analysis = analyzeGame(HANGING, game.moves, { ...OPTS, sides: [WHITE] });
    const m = analysis.moves[0];
    expect(m.verdict).toBe('instinctive');
    const text = movePrompt(game, m);
    expect(text).toContain('Je joue les Blancs contre un ordinateur (niveau Moyen)');
    expect(text).toContain('Position avant mon coup 1 (Blancs au trait)');
    expect(text).toContain('Blancs : pions 32, 45.');
    expect(text).toContain('Noirs : pions 5, 23.');
    expect(text).toContain(`FEN : ${HANGING}`);
    expect(text).toContain('Coup joué : 32-28');
    expect(text).toContain(`Meilleur coup selon le moteur : ${m.best}`);
    expect(text).toContain('Suite attendue après le coup joué : 23x32');
    expect(text).toContain('coup instinctif');
    expect(text).toContain('n’invente pas d’autres variantes');
  });

  it('le bilan reprend la partie et ses coups à revoir', () => {
    const analysis = analyzeGame(HANGING, game.moves, { ...OPTS, sides: [WHITE] });
    const text = gamePrompt(game, analysis, 'défaite');
    expect(text).toContain('Résultat : défaite.');
    expect(text).toContain('Coups : 1. 32-28 23x32');
    expect(text).toContain('Erreur 1 : coup 1 (Blancs)');
    expect(text).toContain('Le point commun entre ces erreurs');
  });
});

describe('réponses de Claude gardées avec la partie', () => {
  const meta = () => ({ id: newId(), createdAt: '2026-12-06T10:00:00.000Z', mode: 'ai' as const, level: 'moyen' as const, humanSide: WHITE, hintsUsed: 0 });

  it('enregistre, garde au réenregistrement, puis efface une réponse', () => {
    const store = new GameStore(new MemoryStorage());
    const g = new Game();
    g.play('32-28');
    const m = meta();
    store.save(snapshot(g, m, new Date('2026-12-06T10:00:00Z')));

    const saved = store.setClaudeNote(m.id, 'game', '  Bilan de Claude  ', new Date('2026-12-06T10:05:00Z'));
    expect(saved?.claudeNotes).toEqual({ game: 'Bilan de Claude' });
    expect(saved?.updatedAt).toBe('2026-12-06T10:05:00.000Z');

    // L'appli réenregistre la partie (mêmes coups) : la réponse reste.
    store.save(snapshot(g, m, new Date('2026-12-06T10:06:00Z')));
    expect(store.get(m.id)?.claudeNotes).toEqual({ game: 'Bilan de Claude' });

    store.setClaudeNote(m.id, '0', 'Coup 1');
    store.setClaudeNote(m.id, 'game', '');
    expect(store.get(m.id)?.claudeNotes).toEqual({ '0': 'Coup 1' });
    store.setClaudeNote(m.id, '0', '');
    // Effacer la dernière réponse ne la fait pas revenir au prochain enregistrement.
    store.save(snapshot(g, m));
    expect(store.get(m.id)?.claudeNotes ?? {}).toEqual({});
  });
});
