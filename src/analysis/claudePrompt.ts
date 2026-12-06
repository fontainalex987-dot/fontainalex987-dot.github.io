import { LEVELS, type Level } from '../ai/levels';
import { BLACK, WHITE, coordToSquare, parseFEN, type Position, type Side } from '../engine';
import { toReview, type GameAnalysis, type MoveAnalysis } from './analyze';
import { KEY_QUESTION, lossText, reasonText } from './explain';

/**
 * Étape 7, mode « copier-coller » : l'appli prépare un texte que le joueur colle dans sa propre
 * conversation Claude. Aucun appel à l'API, aucun coût, aucune clé dans le navigateur.
 * Les suites de coups viennent du moteur : on demande à Claude de s'appuyer dessus
 * plutôt que de calculer lui-même (il peut se tromper sur un damier 10×10).
 */

/** Ce dont le texte a besoin à propos de la partie (sous-ensemble de SavedGame). */
export interface PromptGame {
  mode: 'ai' | 'pvp';
  level: Level;
  humanSide: Side;
  startFen: string;
  moves: readonly string[];
}

/** Clé de la réponse de Claude pour le bilan de toute la partie. */
export const GAME_NOTE = 'game';

/** Longueur maximale d'une réponse recollée (largement assez pour une explication). */
export const MAX_NOTE_LENGTH = 12_000;

const sideName = (s: Side) => (s === WHITE ? 'Blancs' : 'Noirs');

const PIECE: Record<number, string> = { 1: 'o', 2: 'O', [-1]: 'x', [-2]: 'X' };

/** Damier en texte, côté Noirs en haut (cases 1 à 5 sur la première ligne). */
export function boardDiagram(pos: Position): string {
  const rows: string[] = [];
  for (let r = 0; r < 10; r++) {
    const cells: string[] = [];
    for (let c = 0; c < 10; c++) {
      const sq = coordToSquare(r, c);
      cells.push(sq ? (PIECE[pos.board[sq]] ?? '.') : ' ');
    }
    const first = r * 5 + 1;
    rows.push(`${cells.join(' ')}   cases ${first} à ${first + 4}`);
  }
  return rows.join('\n');
}

/** « pions 31, 32 ; dames 45 » pour un camp. */
export function piecesList(pos: Position, side: Side): string {
  const men: number[] = [];
  const kings: number[] = [];
  for (let sq = 1; sq <= 50; sq++) {
    if (pos.board[sq] === side) men.push(sq);
    else if (pos.board[sq] === 2 * side) kings.push(sq);
  }
  const parts = [`pions ${men.length ? men.join(', ') : 'aucun'}`];
  if (kings.length) parts.push(`dames ${kings.join(', ')}`);
  return parts.join(' ; ');
}

/** Coups de la partie numérotés : « 1. 32-28 19-23 2. … ». */
export function movesText(startFen: string, moves: readonly string[]): string {
  if (!moves.length) return '(aucun coup)';
  let turn = parseFEN(startFen).turn;
  let n = 1;
  const out: string[] = [];
  moves.forEach((mv, i) => {
    if (turn === WHITE) out.push(`${n}. ${mv}`);
    else out.push(i === 0 ? `${n}... ${mv}` : mv);
    if (turn === BLACK) n++;
    turn = turn === WHITE ? BLACK : WHITE;
  });
  return out.join(' ');
}

function intro(game: PromptGame): string {
  const who =
    game.mode === 'ai'
      ? `Je joue les ${sideName(game.humanSide)} contre un ordinateur (niveau ${LEVELS[game.level].label}).`
      : 'C’est une partie à deux joueurs sur le même écran ; analyse les coups du camp indiqué.';
  return [
    'Tu es mon entraîneur de dames internationales (damier 10×10, règles FMJD : prise obligatoire et majoritaire, les pions prennent aussi en arrière, dames volantes).',
    'Notation officielle : cases foncées numérotées de 1 à 50, case 1 en haut à gauche côté Noirs ; les Blancs montent vers les petits numéros. « 32-28 » = déplacement, « 28x19 » = prise.',
    who,
    `Mon objectif : arrêter de jouer des coups instinctifs. Avant chaque coup, je veux me demander : « ${KEY_QUESTION} »`,
  ].join('\n');
}

function positionBlock(m: MoveAnalysis): string {
  const pos = parseFEN(m.fenBefore);
  return [
    '```',
    boardDiagram(pos),
    '```',
    'Légende : o = pion blanc, O = dame blanche, x = pion noir, X = dame noire, . = case vide.',
    `Blancs : ${piecesList(pos, WHITE)}.`,
    `Noirs : ${piecesList(pos, BLACK)}.`,
    `FEN : ${m.fenBefore}`,
  ].join('\n');
}

function factsBlock(m: MoveAnalysis): string {
  const lines = [`- Coup joué : ${m.played}`];
  if (m.verdict === 'forced') {
    lines.push('- C’était le seul coup possible.');
    return lines.join('\n');
  }
  if (m.best === m.played) {
    lines.push('- C’est aussi le coup préféré du moteur.');
  } else {
    const follow = m.bestLine.length > 1 ? ` (suite attendue : ${m.bestLine.join(', ')})` : '';
    lines.push(`- Meilleur coup selon le moteur : ${m.best}${follow}`);
  }
  if (m.reply.length) lines.push(`- Suite attendue après le coup joué : ${m.reply.join(', ')}`);
  if (m.loss > 0 && m.best !== m.played) {
    const label = m.verdict === 'instinctive' ? 'coup instinctif' : m.verdict === 'inaccuracy' ? 'imprécision' : 'écart minime';
    lines.push(`- Écart avec le meilleur coup : ${lossText(m.loss)} (${label})`);
  }
  const reasons = m.reasons.map((r) => reasonText(r, m));
  if (reasons.length) lines.push(`- Constats du moteur : ${reasons.join(' ')}`);
  return lines.join('\n');
}

const TRUST_ENGINE =
  'Les suites ci-dessus ont été calculées par un moteur de recherche et sont fiables : appuie-toi dessus et n’invente pas d’autres variantes. Si un point de la position n’est pas clair, dis-le plutôt que de deviner.';

/** Texte à coller dans Claude pour comprendre une erreur précise (coup à revoir). */
export function movePrompt(game: PromptGame, m: MoveAnalysis): string {
  const ask = [
    'Explique-moi en français simple, en 10 lignes maximum :',
    '1. Pourquoi ce coup a pu me sembler naturel.',
    '2. Ce qu’il permettait concrètement à l’adversaire (en t’appuyant sur la suite du moteur).',
    '3. Pourquoi le meilleur coup est meilleur.',
    '4. Un réflexe simple à retenir pour ne plus refaire cette erreur.',
  ];
  return [
    intro(game),
    '',
    `## Position avant mon coup ${m.moveNumber} (${sideName(m.side)} au trait)`,
    positionBlock(m),
    '',
    '## Ce que dit le moteur',
    factsBlock(m),
    '',
    '## Ce que je te demande',
    ...ask,
    '',
    TRUST_ENGINE,
  ].join('\n');
}

/** Coups repris dans le bilan (les plus coûteux d'abord). */
export const GAME_PROMPT_LIMIT = 5;

/** Texte à coller dans Claude pour le bilan de toute la partie (une fois par partie). */
export function gamePrompt(game: PromptGame, analysis: GameAnalysis, result: string): string {
  const review = toReview(analysis).slice(0, GAME_PROMPT_LIMIT);
  const s = analysis.summary;
  const blocks = review.map((m, i) =>
    [`### Erreur ${i + 1} : coup ${m.moveNumber} (${sideName(m.side)})`, positionBlock(m), factsBlock(m)].join('\n'),
  );
  const more = toReview(analysis).length - review.length;
  return [
    intro(game),
    '',
    '## La partie',
    `Résultat : ${result}.`,
    `Coups : ${movesText(game.startFen, game.moves)}`,
    `Analyse du moteur : ${s.analyzed} coups avec un vrai choix, ${s.accuracy} % de coups justes, ${s.instinctive} coup${s.instinctive > 1 ? 's' : ''} instinctif${s.instinctive > 1 ? 's' : ''}.`,
    '',
    `## Les coups à revoir${more > 0 ? ` (les ${review.length} plus coûteux, ${more} autre${more > 1 ? 's' : ''} non repris)` : ''}`,
    blocks.join('\n\n'),
    '',
    '## Ce que je te demande',
    'Fais-moi un bilan en français simple :',
    '1. Pour chaque erreur, 3 ou 4 lignes : ce que je n’ai pas vu et la bonne idée.',
    '2. Le point commun entre ces erreurs (ma mauvaise habitude).',
    '3. Un seul réflexe concret à travailler pendant mes prochaines parties.',
    '',
    TRUST_ENGINE,
  ].join('\n');
}
