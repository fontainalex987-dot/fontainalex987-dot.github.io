import { describe, expect, it } from 'vitest';
import { analyzeMove } from '../src/analysis/analyze';
import { captureExplanation, moveFeedback } from '../src/analysis/feedback';
import { BLACK, WHITE, applyMove, generateMoves, parseFEN, parseMove, type GameStatus, type PlayedMove } from '../src/engine';
import { coachView, type CoachInput } from '../src/ui/coach';

const OPTS = { maxDepth: 6, minDepth: 4 };

function facts(fen: string, move: string) {
  const pos = parseFEN(fen);
  const m = parseMove(pos, move);
  if (!m) throw new Error(`coup ${move} illégal`);
  return analyzeMove(pos, m, OPTS);
}

// Blancs 32 et 45, Noirs 23 et 5 : 32-28 laisse prendre 23x32 sans reprise possible.
const HANGING = 'W:W32,45:B5,23';

describe('retour du coach après un coup (partie coachée)', () => {
  it('coup à revoir : la raison en une phrase et le meilleur coup', () => {
    const f = facts(HANGING, '32-28');
    const fb = moveFeedback(f);
    expect(fb.kind).toBe('review');
    expect(fb.title).toBe('Coup à revoir');
    expect(fb.reason).toBe('L’ordinateur peut prendre tout de suite en jouant 23x32 et gagner une pièce.');
    expect(fb.best).toBe(f.best);
    expect(fb.best).not.toBe('32-28');
    expect(fb.allowsCapture).toBe('23x32');
    expect(fb.piecesLost).toBe(1);
  });

  it('bon coup : il dit pourquoi, sans meilleur coup', () => {
    const fb = moveFeedback(facts(HANGING, '32-27'));
    expect(fb.kind).toBe('good');
    expect(fb.title).toBe('Bon coup');
    expect(fb.reason).toContain('tu l');
    expect(fb.best).toBeUndefined();
  });

  it('coup forcé', () => {
    const fb = moveFeedback(facts('W:W28:B23,5', '28x19'));
    expect(fb).toMatchObject({ kind: 'forced', title: 'Coup forcé' });
  });

  it('signale un pion laissé sans appui, même sur un bon coup', () => {
    const fb = moveFeedback(facts('W:W33:B5', '33-28'));
    expect(fb.kind).toBe('good');
    expect(fb.watch).toBe('Attention : ton pion en 28 n’a plus de pion derrière lui pour le protéger.');
  });

  it('explique une prise de l’ordinateur par le coup du joueur', () => {
    const fb = moveFeedback(facts(HANGING, '32-28'));
    const text = captureExplanation('23x32', 1, fb);
    expect(text).toContain('L’ordinateur a pris une pièce (23x32).');
    expect(text).toContain('Ton coup 32-28 l’a permis');
    expect(text).toContain(`Il fallait jouer ${fb.best}.`);
  });

  it('une prise après un bon coup est présentée comme un échange', () => {
    const fb = moveFeedback(facts(HANGING, '32-27'));
    expect(captureExplanation('22x31', 1, fb)).toContain('n’était pas une erreur');
  });
});

describe('panneau du coach en partie coachée', () => {
  const ongoing: GameStatus = { kind: 'ongoing' };
  // Après 32-28, l'ordinateur (Noirs) a pris 23x32.
  const start = parseFEN(HANGING);
  const human = parseMove(start, '32-28')!;
  const afterHuman = applyMove(start, human);
  const reply = generateMoves(afterHuman)[0];
  const afterReply = applyMove(afterHuman, reply);
  const lastMove: PlayedMove = { move: reply, notation: '23x32', side: BLACK, byKing: false };
  const fb = moveFeedback(facts(HANGING, '32-28'));

  function input(over: Partial<CoachInput>): CoachInput {
    return {
      status: ongoing,
      turn: WHITE,
      mode: 'ai',
      humanSide: WHITE,
      thinking: false,
      mustCapture: false,
      selection: null,
      legal: generateMoves(afterReply),
      lastMove,
      hintSquare: null,
      plies: 2,
      ...over,
    };
  }

  it('affiche le retour sur le dernier coup et explique la prise', () => {
    const view = coachView(input({ coached: true, feedback: fb }));
    expect(view.feedback).toMatchObject({ tone: 'review', title: 'Coup à revoir (32-28)' });
    expect(view.feedback!.lines).toContain(`Meilleur coup : ${fb.best}.`);
    expect(view.text).toContain('Ton coup 32-28 l’a permis');
    expect(view.text).not.toContain('Choisis une pièce');
  });

  it('montre que le coup est en cours d’analyse', () => {
    const view = coachView(input({ coached: true, feedback: null, feedbackPending: true }));
    expect(view.feedback).toMatchObject({ tone: 'neutral', title: 'J’analyse ton coup…' });
  });

  it('partie libre : aucun retour', () => {
    const view = coachView(input({ coached: false, feedback: fb }));
    expect(view.feedback).toBeUndefined();
    expect(view.text).toBe('L’ordinateur a joué 23x32. Choisis une pièce.');
  });
});

describe('coup correct', () => {
  it('une petite perte n’est ni un bon coup ni un coup à revoir', () => {
    const f = { ...facts(HANGING, '32-27'), verdict: 'inaccuracy' as const, loss: 15, best: '45-40', reasons: [] };
    const fb = moveFeedback(f);
    expect(fb).toMatchObject({ kind: 'ok', title: 'Coup correct' });
    expect(fb.reason).toContain('Le meilleur coup était 45-40.');
    expect(fb.best).toBeUndefined();
  });
});
