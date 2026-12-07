import { describe, expect, it } from 'vitest';
import { analyzeMove } from '../src/analysis/analyze';
import { VERDICT_LABELS, captureExplanation, dangerMarks, moveFeedback } from '../src/analysis/feedback';
import { CHECK_LOSS, ERROR_LOSS, liveVerdict } from '../src/analysis/thresholds';
import { BLACK, WHITE, applyMove, generateMoves, parseFEN, parseMove, type GameStatus, type PlayedMove } from '../src/engine';
import { START_HELP, coachView, type CoachInput } from '../src/ui/coach';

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
  it('erreur : pion laissé en prise, la phrase, la raison et le meilleur coup', () => {
    const f = facts(HANGING, '32-28');
    const fb = moveFeedback(f);
    expect(fb.kind).toBe('error');
    expect(fb.case).toBe('hanging');
    expect(fb.title).toBe('Ton pion 28 peut être pris.');
    expect(fb.reason).toBe(`L’ordinateur peut jouer 23x32 (case rouge), et tu ne pourras pas reprendre. Il fallait jouer ${f.best}.`);
    expect(fb.danger).toEqual({ pieces: [28], landing: 32, reply: '23x32' });
    expect(fb.best).toBe(f.best);
    expect(fb.best).not.toBe('32-28');
    expect(fb.allowsCapture).toBe('23x32');
    expect(fb.piecesLost).toBe(1);
  });

  it('bon coup : il dit pourquoi, sans meilleur coup', () => {
    const fb = moveFeedback(facts(HANGING, '32-27'));
    expect(fb.kind).toBe('good');
    expect(['Bon coup', 'Bien joué', 'Coup solide']).toContain(fb.title);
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
    expect(view.feedback).toMatchObject({ tone: 'error', label: 'Attention !', played: '32-28', title: 'Ton pion 28 peut être pris.', highlight: '23x32' });
    expect(view.feedback!.lines[0]).toContain(`Il fallait jouer ${fb.best}.`);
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
  it('une petite perte (sous 0,3 pion) reste un bon coup, sans reproche', () => {
    const f = { ...facts(HANGING, '32-27'), verdict: 'inaccuracy' as const, loss: 15, best: '45-40', reasons: [] };
    const fb = moveFeedback(f);
    expect(fb).toMatchObject({ kind: 'good', title: 'Coup correct' });
    expect(fb.reason).toBe('Pas d’erreur. L’ordinateur préférait 45-40, de peu.');
    expect(fb.best).toBeUndefined();
  });
});

describe('coach en direct : trois verdicts et cas nommés', () => {
  it('seuils : bon sous 0,3 pion, à vérifier jusqu’à 0,8, erreur au-delà', () => {
    expect([0, 29, 30, 79, 80, 500].map(liveVerdict)).toEqual(['good', 'good', 'check', 'check', 'error', 'error']);
    expect(CHECK_LOSS).toBe(30);
    expect(ERROR_LOSS).toBe(80);
  });

  it('à vérifier : petite perte (0,3 pion)', () => {
    const fb = moveFeedback(facts('W:W24,31,33,36,37,41,44,46,47,49,50:B1,2,3,4,5,6,7,8,10,15,16,17,22,45', '31-26'));
    expect(fb.kind).toBe('check');
    expect(VERDICT_LABELS[fb.kind]).toBe('Correct, il y avait mieux');
  });

  it('mauvaise prise : la rafle choisie se fait reprendre', () => {
    const fb = moveFeedback(facts('W:W32:B27,28,16', '32x21'));
    expect(fb.case).toBe('bad-capture');
    expect(fb.title).toBe('Mauvaise prise.');
    expect(fb.reason).toBe('Après ta prise, l’ordinateur reprend en jouant 16x27 (case rouge) et gagne la partie. Il fallait prendre avec 32x23.');
    expect(fb.danger).toMatchObject({ reply: '16x27', landing: 27 });
  });

  it('échange défavorable : il prend, tu reprends, mais tu perds au bout', () => {
    const fb = moveFeedback(facts('B:W21,26,34,35,36,37,39,41,42,44,45,46,48,49,50:B4,5,6,7,8,9,10,11,12,14,15,20,22,28', '28-32'));
    expect(fb.kind).toBe('error');
    expect(fb.case).toBe('bad-exchange');
    expect(fb.title).toBe('Échange défavorable.');
    expect(fb.reason).toContain('Tu reprends une pièce, mais il en prend 2');
  });

  it('gain manqué : un autre coup gagnait un pion', () => {
    const fb = moveFeedback(facts('W:W26,30,32,34,36,38,39,40,41,42,43,44,45,46,47,48,49,50:B1,2,3,4,5,6,7,8,9,10,11,13,14,15,17,20,21,23', '30-25'));
    expect(fb.case).toBe('missed-gain');
    expect(fb.reason).toContain('Avec 32-28, tu gagnais une pièce.');
  });

  it('marques sur le plateau : seulement tant que la pièce est encore là', () => {
    const fb = moveFeedback(facts(HANGING, '32-28'));
    const start = parseFEN(HANGING);
    const afterHuman = applyMove(start, parseMove(start, '32-28')!);
    expect(dangerMarks(fb.danger, afterHuman.board, WHITE)).toEqual({ pieces: [28], landing: 32 });
    const afterReply = applyMove(afterHuman, generateMoves(afterHuman)[0]);
    expect(dangerMarks(fb.danger, afterReply.board, WHITE)).toEqual({ pieces: [], landing: null });
  });

  it('début de partie : le coach explique comment jouer', () => {
    const view = coachView({
      status: { kind: 'ongoing' },
      turn: WHITE,
      mode: 'ai',
      humanSide: WHITE,
      thinking: false,
      mustCapture: false,
      selection: null,
      legal: generateMoves(parseFEN('W:W31,32,33:B18,19,20')),
      lastMove: null,
      hintSquare: null,
      plies: 0,
    });
    expect(view.text).toBe(START_HELP);
    expect(START_HELP).toBe('Touche un de tes pions, puis la case où il va.');
  });
});
