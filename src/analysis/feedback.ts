import { applyMove, generateMoves, isKing, parseFEN, parseMove, sideOf, type Move, type Position } from '../engine';
import { isUnsupported, type MoveFacts, type Reason } from './analyze';
import { piecesText } from './explain';
import { GOOD_LOSS, liveVerdict, type LiveVerdict } from './thresholds';

/**
 * Coach en direct : après chaque coup du joueur en partie coachée, le moteur compare le coup
 * joué au meilleur coup et rend un verdict (bon / à vérifier / erreur) avec une phrase claire
 * et la raison. Modèles de phrases : instantané, gratuit, sans Claude (CLAUDE.md).
 */

/** Cas fréquents nommés par le coach. */
export type MistakeCase =
  /** Le coup perd la partie de force. */
  | 'loses-game'
  /** Une pièce peut être prise tout de suite, sans reprise. */
  | 'hanging'
  /** Plusieurs prises possibles : celle choisie se fait reprendre ou rapporte moins. */
  | 'bad-capture'
  /** L'adversaire prend, le joueur reprend, mais le bilan est négatif. */
  | 'bad-exchange'
  /** Un autre coup gagnait du matériel (combinaison, pion à prendre). */
  | 'missed-gain'
  /** L'adversaire gagne du matériel plus tard dans la suite. */
  | 'loses-later'
  /** Pion avancé sans appui, devenu une cible. */
  | 'unsupported'
  /** Position simplement moins bonne. */
  | 'weaker';

/** Prise adverse possible juste après le coup : montrée sur le plateau. */
export interface Danger {
  /** Pièces du joueur que l'adversaire peut prendre (cercle rouge). */
  pieces: number[];
  /** Case d'arrivée de la prise adverse (losange rouge). */
  landing: number;
  /** La prise adverse, en notation (« 22x31 »). */
  reply: string;
}

export interface MoveFeedback {
  /** Verdict du coup, ou « forced » s'il n'y avait qu'un coup possible. */
  kind: LiveVerdict | 'forced';
  played: string;
  /** La phrase principale (« Ton pion 27 peut être pris. »). */
  title: string;
  /** Pourquoi, en une ou deux phrases. */
  reason: string;
  /** Meilleur coup, seulement si le coup est à vérifier ou une erreur. */
  best?: string;
  /** Avertissement secondaire pour un bon coup (pion laissé sans appui). */
  watch?: string;
  /** Cas reconnu (coups à vérifier et erreurs). */
  case?: MistakeCase;
  /** Prise adverse immédiate (coups à vérifier et erreurs). */
  danger?: Danger;
  /** L'adversaire peut prendre juste après (sa réponse) : sert à expliquer sa prise. */
  allowsCapture?: string;
  /** Pièces que l'adversaire gagne dans la suite (0 si aucune). */
  piecesLost: number;
}

/** Étiquette du verdict, affichée en petites capitales au-dessus de la phrase. */
export const VERDICT_LABELS: Record<MoveFeedback['kind'], string> = {
  good: 'Bon coup',
  check: 'Correct, il y avait mieux',
  error: 'Attention !',
  forced: 'Coup forcé',
};

function has<C extends Reason['code']>(f: MoveFacts, code: C): Extract<Reason, { code: C }> | undefined {
  return f.reasons.find((r) => r.code === code) as Extract<Reason, { code: C }> | undefined;
}

interface Replayed {
  before: Position;
  move: Move;
  after: Position;
}

/** Rejoue le coup du joueur depuis la position d'avant (null si la position est illisible). */
function replay(f: MoveFacts): Replayed | null {
  try {
    const before = parseFEN(f.fenBefore);
    const move = generateMoves(before).find(
      (m) => m.path.length === f.playedPath.length && m.path.every((sq, i) => sq === f.playedPath[i]),
    );
    if (!move) return null;
    return { before, move, after: applyMove(before, move) };
  } catch {
    return null;
  }
}

/** Prises de chaque camp dans la suite attendue après le coup (réponse adverse en premier). */
function exchangeCounts(r: Replayed, line: readonly string[]): { mine: number; theirs: number } {
  let pos = r.after;
  let mine = 0;
  let theirs = 0;
  for (const text of line) {
    const m = parseMove(pos, text);
    if (!m) break;
    if (pos.turn === r.before.turn) mine += m.captures.length;
    else theirs += m.captures.length;
    pos = applyMove(pos, m);
  }
  return { mine, theirs };
}

function dangerOf(r: Replayed, reply: string | undefined): Danger | undefined {
  if (!reply) return undefined;
  const m = parseMove(r.after, reply);
  if (!m || m.captures.length === 0) return undefined;
  return { pieces: [...m.captures], landing: m.to, reply };
}

/** « 27 », « 27 et 31 », « 22, 27 et 31 ». */
function joinNumbers(items: readonly number[]): string {
  const s = [...items].sort((a, b) => a - b).map(String);
  return s.length <= 1 ? s.join('') : `${s.slice(0, -1).join(', ')} et ${s[s.length - 1]}`;
}

/** « Ton pion 27 peut être pris. », « Ta dame 27 peut être prise. », « Tes pions 27 et 31 peuvent être pris. » */
export function canBeTakenText(pos: Position, squares: readonly number[]): string {
  const kings = squares.filter((sq) => isKing(pos.board[sq])).length;
  if (squares.length === 1) return kings ? `Ta dame ${squares[0]} peut être prise.` : `Ton pion ${squares[0]} peut être pris.`;
  if (kings === 0) return `Tes pions ${joinNumbers(squares)} peuvent être pris.`;
  return `Tes ${kings === squares.length ? 'dames' : 'pièces'} ${joinNumbers(squares)} peuvent être prises.`;
}

/** Choix déterministe d'une formulation (varie d'un coup à l'autre, sans hasard dans les tests). */
function pick<T>(items: readonly T[], seed: string): T {
  let h = 0;
  for (const ch of seed) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return items[h % items.length];
}

const GOOD_TITLES = ['Bon coup', 'Bien joué', 'Coup solide'];

function goodFeedback(f: MoveFacts, r: Replayed | null, base: Pick<MoveFeedback, 'played' | 'piecesLost'>): MoveFeedback {
  const avoided = has(f, 'avoided-capture');
  const wins = has(f, 'wins-material');
  const isBest = f.verdict === 'best' || f.verdict === 'good';
  let title: string;
  let reason: string;
  if (wins) {
    title = 'Bien vu';
    reason = `Tu gagnes ${piecesText(wins.pieces)}.`;
  } else if (avoided && f.loss < GOOD_LOSS) {
    // Seulement pour un coup vraiment juste, avec des formulations variées (pas de « prise évitée » à chaque coup).
    title = pick(GOOD_TITLES, f.played);
    reason =
      f.legalCount > 2 && avoided.traps >= f.legalCount - 1
        ? 'C’était le seul coup qui ne lui donnait rien à prendre.'
        : avoided.traps === 1
          ? pick(['Un autre coup laissait l’ordinateur te prendre des pions : tu l’as évité.', 'Tu as vérifié sa réponse : un autre coup lui offrait une prise.'], f.fenBefore)
          : pick([`${avoided.traps} autres coups laissaient l’ordinateur te prendre des pions : tu les as évités.`, `Bien vu : ${avoided.traps} coups sur ${f.legalCount} lui offraient une prise.`], f.fenBefore);
  } else if (f.verdict === 'best') {
    title = pick(GOOD_TITLES, f.played);
    reason = pick(['C’est le coup que l’ordinateur aurait joué.', 'L’ordinateur aurait joué la même chose.'], f.fenBefore);
  } else if (isBest) {
    title = pick(GOOD_TITLES, f.played);
    reason = `L’ordinateur préférait ${f.best}, mais l’écart est minime.`;
  } else {
    title = 'Coup correct';
    reason = `Pas d’erreur. L’ordinateur préférait ${f.best}, de peu.`;
  }
  const watch =
    r && isUnsupported(r.after, r.move, r.before.turn)
      ? `Attention : ton pion en ${r.move.to} n’a plus de pion derrière lui pour le protéger.`
      : undefined;
  return { ...base, kind: 'good', title, reason, ...(watch ? { watch } : {}) };
}

export function moveFeedback(f: MoveFacts): MoveFeedback {
  const base = { played: f.played, piecesLost: Math.max(0, -f.materialPlayed) };

  if (f.verdict === 'forced') {
    return { ...base, kind: 'forced', title: 'Coup forcé', reason: `${f.played} était le seul coup possible.` };
  }

  const r = replay(f);
  const kind = f.verdict === 'best' || f.verdict === 'good' ? 'good' : liveVerdict(f.loss);
  if (kind === 'good') return goodFeedback(f, r, base);

  const lost = has(f, 'loses-material');
  const bestWins = has(f, 'best-wins-material');
  // Prise adverse immédiate : celle de la suite attendue (même si l'échange s'équilibre ensuite).
  const danger = r ? dangerOf(r, lost?.reply ?? f.reply[0]) : undefined;
  const ex = r && danger ? exchangeCounts(r, f.reply) : { mine: 0, theirs: 0 };
  const allLegalCapture = r ? generateMoves(r.before).every((m) => m.captures.length > 0) : false;
  const isCaptureChoice = r !== null && r.move.captures.length > 0 && allLegalCapture && f.legalCount > 1;
  const redSquare = danger ? ` (case rouge)` : '';

  let mistake: MistakeCase;
  let title: string;
  let reason: string;
  if (isCaptureChoice) {
    mistake = 'bad-capture';
    title = 'Mauvaise prise.';
    reason = danger
      ? `Après ta prise, l’ordinateur reprend en jouant ${danger.reply}${redSquare}${has(f, 'loses-game') ? ' et gagne la partie' : ''}. Il fallait prendre avec ${f.best}.`
      : bestWins
        ? `Avec ${f.best}, ta prise rapportait plus : ${piecesText(bestWins.pieces)} gagnée${bestWins.pieces > 1 ? 's' : ''}.`
        : `Plusieurs prises étaient possibles : ${f.best} laissait une meilleure position.`;
  } else if (has(f, 'loses-game')) {
    mistake = 'loses-game';
    title = 'Ce coup perd la partie.';
    reason = danger
      ? `L’ordinateur peut jouer ${danger.reply}${redSquare}, et il a ensuite une suite gagnante. Il fallait jouer ${f.best}.`
      : `L’ordinateur a maintenant une suite gagnante. Il fallait jouer ${f.best}.`;
  } else if (danger && lost && ex.mine > 0) {
    mistake = 'bad-exchange';
    title = 'Échange défavorable.';
    reason = `L’ordinateur prend en jouant ${danger.reply}${redSquare}. Tu reprends ${piecesText(ex.mine)}, mais il en prend ${ex.theirs} : au bout, tu perds ${piecesText(lost.pieces)}. Il fallait jouer ${f.best}.`;
  } else if (danger && lost && r) {
    mistake = 'hanging';
    title = canBeTakenText(r.after, danger.pieces);
    reason = `L’ordinateur peut jouer ${danger.reply}${redSquare}, et tu ne pourras pas reprendre. Il fallait jouer ${f.best}.`;
  } else if (lost) {
    mistake = 'loses-later';
    title = `L’ordinateur va gagner ${piecesText(lost.pieces)}.`;
    reason = `Ce n’est pas immédiat : la suite probable est ${f.reply.slice(0, 3).join(', ')}. Il fallait jouer ${f.best}.`;
  } else if (bestWins) {
    mistake = 'missed-gain';
    title = 'Gain manqué.';
    reason = `Avec ${f.best}, tu gagnais ${piecesText(bestWins.pieces)}. Avant de jouer, cherche si un coup force l’adversaire à te donner des pions.`;
  } else if (has(f, 'unsupported')) {
    mistake = 'unsupported';
    title = `Ton pion ${has(f, 'unsupported')!.square} reste sans appui.`;
    reason = `Il n’a plus de pion derrière lui : il devient une cible. Il fallait jouer ${f.best}.`;
  } else {
    mistake = 'weaker';
    title = 'Il y avait mieux.';
    reason = `Ta position devient moins bonne qu’avec ${f.best}.`;
  }

  return {
    ...base,
    kind,
    title,
    reason,
    best: f.best,
    case: mistake,
    ...(danger ? { danger } : {}),
    ...(lost?.reply ? { allowsCapture: lost.reply } : {}),
  };
}

/**
 * Pièces en danger encore sur le plateau (cercle rouge) et case d'arrivée de la prise adverse
 * (losange rouge). Rien si l'adversaire a déjà joué autre chose ou déjà pris.
 */
export function dangerMarks(danger: Danger | undefined, board: ArrayLike<number>, side: number): { pieces: number[]; landing: number | null } {
  if (!danger) return { pieces: [], landing: null };
  const pieces = danger.pieces.filter((sq) => sideOf(board[sq]) === side);
  if (pieces.length === 0) return { pieces: [], landing: null };
  return { pieces, landing: board[danger.landing] === 0 ? danger.landing : null };
}

/**
 * L'ordinateur vient de prendre des pièces : pourquoi le coup du joueur l'a permis.
 * `feedback` = retour sur le coup du joueur juste avant (null s'il n'est pas encore calculé).
 */
export function captureExplanation(computerMove: string, captured: number, feedback: MoveFeedback | null): string {
  const head = `L’ordinateur a pris ${piecesText(captured)} (${computerMove}).`;
  if (!feedback) return `${head} Je regarde pourquoi ton coup l’a permis…`;
  const mistake = feedback.kind === 'check' || feedback.kind === 'error';
  if (mistake && feedback.piecesLost > 0) {
    return `${head} Ton coup ${feedback.played} l’a permis. Il fallait jouer ${feedback.best}.`;
  }
  if (mistake) return `${head} Ton coup ${feedback.played} n’était pas le meilleur : il fallait jouer ${feedback.best}.`;
  if (feedback.kind === 'forced') return `${head} Tu n’avais pas le choix au coup précédent : cette prise était inévitable.`;
  return `${head} Ton coup ${feedback.played} n’était pas une erreur : c’est un échange, ou cette prise était inévitable.`;
}
