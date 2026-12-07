import { describe, expect, it } from 'vitest';
import {
  DECISIVE,
  OK_LOSS,
  analyzeGame,
  analyzeMove,
  clipScore,
  isUnsupported,
  toReview,
  verdictFor,
  wellPlayed,
} from '../src/analysis/analyze';
import { explainMove, lossText } from '../src/analysis/explain';
import { WIN_SCORE } from '../src/ai/search';
import { BLACK, WHITE, applyMove, parseFEN, parseMove } from '../src/engine';

const OPTS = { maxDepth: 4, minDepth: 4 };

function analyze(fen: string, move: string) {
  const pos = parseFEN(fen);
  const m = parseMove(pos, move);
  if (!m) throw new Error(`coup ${move} illégal`);
  return analyzeMove(pos, m, OPTS);
}

// Blancs 32 et 45, Noirs 23 et 5 : 32-28 laisse prendre 23x32 sans reprise possible.
const HANGING = 'W:W32,45:B5,23';

describe('analyse des coups', () => {
  it('borne les scores et classe les pertes', () => {
    expect(clipScore(WIN_SCORE - 3)).toBe(DECISIVE);
    expect(clipScore(-(WIN_SCORE - 3))).toBe(-DECISIVE);
    expect(clipScore(42)).toBe(42);
    expect(verdictFor(0)).toBe('good');
    expect(verdictFor(50)).toBe('inaccuracy');
    expect(verdictFor(120)).toBe('instinctive');
  });

  it('un coup forcé n’est pas jugé', () => {
    const a = analyze('W:W28:B23,5', '28x19');
    expect(a.verdict).toBe('forced');
    expect(a.loss).toBe(0);
  });

  it('repère un coup qui laisse prendre une pièce (coup instinctif)', () => {
    const a = analyze(HANGING, '32-28');
    expect(a.verdict).toBe('instinctive');
    expect(a.loss).toBeGreaterThanOrEqual(80);
    expect(a.best).not.toBe('32-28');
    expect(a.reply[0]).toBe('23x32');
    expect(a.materialPlayed).toBe(-1);
    expect(a.reasons).toContainEqual({ code: 'loses-material', pieces: 1, reply: '23x32' });
    expect(a.reasons).toContainEqual({ code: 'unsupported', square: 28 });
  });

  it('félicite un coup juste qui évite la prise', () => {
    const a = analyze(HANGING, '32-27');
    expect(a.loss).toBeLessThan(OK_LOSS);
    const avoided = a.reasons.find((r) => r.code === 'avoided-capture');
    expect(avoided).toMatchObject({ code: 'avoided-capture', pieces: 1 });
  });

  it('détecte un gain de matériel manqué', () => {
    // Coup de 33-28 : les Blancs gagnent du matériel (cf. tests de l'IA). 43-39 passe à côté.
    const a = analyze('W:W33,38,43:B21,23', '43-39');
    expect(a.best).toBe('33-28');
    expect(a.verdict).toBe('instinctive');
    expect(a.materialBest).toBeGreaterThan(0);
    expect(a.reasons.some((r) => r.code === 'best-wins-material')).toBe(true);
  });

  it('pion sans appui : uniquement hors des bords et sans pièce amie derrière', () => {
    const pos = parseFEN('W:W32,33,45:B5');
    const support = parseMove(pos, '32-28')!;
    expect(isUnsupported(applyMove(pos, support), support, WHITE)).toBe(false); // 33 soutient 28
    const pos2 = parseFEN('W:W31,33,45:B5');
    const lone = parseMove(pos2, '33-28')!;
    expect(isUnsupported(applyMove(pos2, lone), lone, WHITE)).toBe(true);
    const edge = parseMove(pos2, '31-26')!; // 26 est sur le bord
    expect(isUnsupported(applyMove(pos2, edge), edge, WHITE)).toBe(false);
  });
});

describe('analyse d’une partie', () => {
  it('analyse seulement le camp demandé, numérote les coups et résume', () => {
    const moves = ['32-28', '19-23', '28x19', '14x23', '37-32', '20-24'];
    let progress = 0;
    const analysis = analyzeGame('W:W31-50:B1-20', moves, {
      ...OPTS,
      sides: [WHITE],
      onProgress: (done, total) => {
        progress = done;
        expect(total).toBe(3);
      },
    });
    expect(progress).toBe(3);
    expect(analysis.moves.map((m) => m.played)).toEqual(['32-28', '28x19', '37-32']);
    expect(analysis.moves.map((m) => m.moveNumber)).toEqual([1, 2, 3]);
    expect(analysis.moves[1].verdict).toBe('forced');
    const s = analysis.summary;
    expect(s.forced + s.analyzed + (s.captures ?? 0)).toBe(3);
    expect(s.good).toBeLessThanOrEqual(s.analyzed);
    expect(s.accuracy).toBeGreaterThanOrEqual(0);
    expect(s.accuracy).toBeLessThanOrEqual(100);
  });

  it('numérote correctement quand les Noirs commencent', () => {
    const analysis = analyzeGame('B:W32,45:B5,23', ['23-28', '32x23'], { ...OPTS, sides: [BLACK, WHITE] });
    expect(analysis.moves.map((m) => [m.moveNumber, m.side])).toEqual([
      [1, BLACK],
      [2, WHITE],
    ]);
  });

  it('classe « bien joué » et « à revoir »', () => {
    const analysis = analyzeGame(HANGING, ['32-27', '5-10', '27-21', '23-28'], { maxDepth: 6, minDepth: 4, sides: [WHITE] });
    expect(wellPlayed(analysis).map((m) => m.played)).toContain('32-27');
    expect(toReview(analysis).every((m) => m.verdict === 'instinctive')).toBe(true);
  });

  it('refuse un coup illégal', () => {
    expect(() => analyzeGame('W:W31-50:B1-20', ['32-27', '32-28'])).toThrow();
  });
});

describe('textes de l’analyse', () => {
  it('formate la perte et explique le coup instinctif', () => {
    expect(lossText(180)).toBe('-1,8 pion');
    expect(lossText(DECISIVE)).toBe('coup perdant');
    expect(lossText(DECISIVE - 10)).toBe('coup perdant'); // meilleur coup +10, coup joué perdant
    const lines = explainMove(analyze(HANGING, '32-28'));
    expect(lines[0]).toBe('Tu as joué 32-28.');
    expect(lines.join(' ')).toContain('23x32');
    expect(lines.join(' ')).toContain('sans appui');
    expect(lines.join(' ')).toMatch(/meilleur coup était/);
  });
});
